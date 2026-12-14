import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import supertest from 'supertest';
import { database } from '../packages/db/src/index.ts';
import { createApp } from '../apps/api/src/app.ts';
import { processEvent, scanBuffer } from '../apps/worker/src/jobs.ts';
import { hashPassword } from '../packages/domain/src/index.ts';
if (!new URL(process.env.DATABASE_URL!).pathname.startsWith('/aurex_test_'))
  throw new Error('Integration tests require an isolated test database.');
const app = await createApp(false);
const api = supertest(app.getHttpServer());
const db = database();
let passed = 0;
async function check(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`PASS ${name}`);
}
const credentials = JSON.parse(
  await readFile(resolve(process.env.DATA_DIR!, 'dev-credentials.json'), 'utf8'),
) as { users: { email: string; password: string; role: string }[] };
async function login(role: string) {
  const c = credentials.users.find((x) => x.role === role)!;
  const r = await api.post('/api/v1/auth/login').send({ email: c.email, password: c.password });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.accessToken as string;
}
try {
  const owner = await login('admin');
  const reviewer = await login('reviewer');
  const operator = await login('operator');
  const auditor = await login('auditor');
  const post = (path: string, token: string, data: unknown, key = randomUUID()) =>
    api
      .post('/api/v1/' + path)
      .set('Authorization', 'Bearer ' + token)
      .set('Idempotency-Key', key)
      .send(data as Record<string, unknown>);
  const get = (path: string, token: string) =>
    api.get('/api/v1/' + path).set('Authorization', 'Bearer ' + token);
  await check('unauthenticated requests are denied', async () => {
    assert.equal((await api.get('/api/v1/masters/vendors')).status, 401);
  });
  await check('audit is not available to operators', async () => {
    assert.equal((await get('audit', operator)).status, 403);
  });
  await check('read-only accounts cannot write', async () => {
    assert.equal(
      (await post('masters/departments', auditor, { name: 'Forbidden', description: '' })).status,
      403,
    );
  });
  const input = {
    name: 'Test Vendor',
    type: 'DOMESTIC',
    country: 'IN',
    email: 'vendor@example.test',
  };
  const key = randomUUID();
  let vendor: any;
  await check('simultaneous idempotent writes create one record and audit event', async () => {
    const results = await Promise.all([
      post('masters/vendors', owner, input, key),
      post('masters/vendors', owner, input, key),
    ]);
    assert.deepEqual(
      results.map((x) => x.status),
      [201, 201],
    );
    assert.equal(results[0]!.body.id, results[1]!.body.id);
    vendor = results[0]!.body;
    assert.equal(await db.vendor.count(), 1);
    assert.equal(await db.auditEvent.count({ where: { entityId: vendor.id } }), 1);
    assert.equal(await db.outboxEvent.count({ where: { type: 'record.changed' } }), 1);
  });
  await check('a changed payload cannot reuse an idempotency key', async () => {
    assert.equal(
      (await post('masters/vendors', owner, { ...input, name: 'Different' }, key)).status,
      409,
    );
  });
  await check('status fields cannot be supplied to bypass review', async () => {
    assert.equal(
      (await post('masters/vendors', owner, { ...input, name: 'Injected', status: 'APPROVED' }))
        .status,
      400,
    );
  });
  await check('stale record updates are rejected', async () => {
    const r = await api
      .patch('/api/v1/masters/vendors/' + vendor.id)
      .set('Authorization', 'Bearer ' + owner)
      .set('Idempotency-Key', randomUUID())
      .send({ version: 99, data: input });
    assert.equal(r.status, 409);
  });
  await check('submission and independent review preserve version history', async () => {
    const submitted = await post(`masters/vendors/${vendor.id}/submit`, owner, { version: 1 });
    assert.equal(submitted.status, 201);
    assert.equal(
      (
        await post(`masters/vendors/${vendor.id}/review`, owner, {
          version: 2,
          decision: 'APPROVED',
          reason: 'Self approval attempt',
        })
      ).status,
      403,
    );
    const reviewed = await post(`masters/vendors/${vendor.id}/review`, reviewer, {
      version: 2,
      decision: 'APPROVED',
      reason: 'Independent review passed',
    });
    assert.equal(reviewed.status, 201);
    assert.equal(reviewed.body.status, 'APPROVED');
  });
  let foreignToken: string;
  await check('lists and detail routes isolate organizations', async () => {
    const org = await db.organization.create({ data: { name: 'Other organization' } });
    const user = await db.user.create({
      data: {
        orgId: org.id,
        email: 'foreign@example.test',
        name: 'Foreign User',
        passwordHash: hashPassword('foreign-test-password'),
      },
    });
    const role = await db.role.findUniqueOrThrow({ where: { code: 'admin' } });
    await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
    const r = await api
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: 'foreign-test-password' });
    foreignToken = r.body.accessToken;
    assert.equal((await get('masters/vendors', foreignToken)).body.total, 0);
    assert.equal((await get('masters/vendors/' + vendor.id, foreignToken)).status, 404);
  });
  const createMaster = async (kind: string, input: unknown) => {
    const r = await post('masters/' + kind, owner, input);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };
  const location = await createMaster('locations', { name: 'Main warehouse', code: 'MAIN' });
  const product = await createMaster('products', {
    name: 'Analyzer',
    sku: 'AN-1',
    category: 'INSTRUMENT',
    unit: 'piece',
    tracking: 'SERIAL',
  });
  let order: any;
  await check('purchase references cannot cross organization boundaries', async () => {
    const r = await post('purchase-orders', foreignToken!, {
      vendorId: vendor.id,
      locationId: location.id,
      currency: 'INR',
      lines: [{ productId: product.id, quantity: '2', unitPrice: '100.00' }],
    });
    assert.equal(r.status, 400);
  });
  await check('purchase orders need independent approval', async () => {
    const r = await post('purchase-orders', owner, {
      vendorId: vendor.id,
      locationId: location.id,
      currency: 'INR',
      lines: [{ productId: product.id, quantity: '2', unitPrice: '100.00' }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    order = r.body;
    assert.equal(
      (await post(`purchase-orders/${order.id}/approve`, owner, { version: 1 })).status,
      403,
    );
    assert.equal(
      (await post(`purchase-orders/${order.id}/approve`, reviewer, { version: 1 })).status,
      201,
    );
  });
  await check('concurrent receipts cannot exceed the order quantity', async () => {
    const results = await Promise.all([
      post(`purchase-orders/${order.id}/receive`, operator, {
        lines: [{ lineId: order.lines[0].id, quantity: '2', serials: ['SER-1', 'SER-2'] }],
      }),
      post(`purchase-orders/${order.id}/receive`, operator, {
        lines: [{ lineId: order.lines[0].id, quantity: '2', serials: ['SER-3', 'SER-4'] }],
      }),
    ]);
    assert.deepEqual(results.map((x) => x.status).sort(), [201, 409]);
    assert.equal(await db.stockMovement.count(), 2);
    assert.equal(await db.stockSerial.count(), 2);
    assert.equal((await get('inventory', owner)).body.balances[0]._sum.quantity, '2');
  });
  await check('database rejects invalid stock and immutable audit changes', async () => {
    await assert.rejects(
      db.$executeRaw`UPDATE "PurchaseLine" SET received=quantity+1 WHERE id=${order.lines[0].id}::uuid`,
    );
    const event = await db.auditEvent.findFirstOrThrow();
    await assert.rejects(
      db.auditEvent.update({ where: { id: event.id }, data: { action: 'tampered' } }),
    );
  });
  let doc: any;
  await check('uploaded files are quarantined and cross-user download is denied', async () => {
    const r = await api
      .post('/api/v1/documents')
      .set('Authorization', 'Bearer ' + owner)
      .set('Idempotency-Key', randomUUID())
      .attach('file', Buffer.from('%PDF-1.4\nTest fixture'), 'fixture.pdf');
    assert.equal(r.status, 201, JSON.stringify(r.body));
    doc = r.body;
    assert.equal(doc.status, 'QUARANTINED');
    assert.equal((await get(`documents/${doc.id}/download`, owner)).status, 404);
    assert.equal((await get(`documents/${doc.id}/download`, reviewer)).status, 404);
  });
  await check('an unavailable scanner never makes a file downloadable', async () => {
    const event = await db.outboxEvent.findFirstOrThrow({ where: { type: 'document.scan' } });
    await assert.rejects(
      processEvent(event, async () => {
        throw new Error('unavailable');
      }),
    );
    assert.equal(
      (await db.document.findUniqueOrThrow({ where: { id: doc.id } })).status,
      'SCAN_FAILED',
    );
    assert.equal((await get(`documents/${doc.id}/download`, owner)).status, 404);
  });
  await check('clean scan and retried events produce one notification', async () => {
    const event = await db.outboxEvent.findFirstOrThrow({ where: { type: 'document.scan' } });
    await processEvent(event, async () => 'CLEAN');
    await processEvent(event, async () => 'CLEAN');
    assert.equal((await get(`documents/${doc.id}/download`, owner)).status, 200);
    assert.equal((await get(`documents/${doc.id}/download`, reviewer)).status, 404);
    assert.equal(await db.notification.count({ where: { eventId: event.id } }), 1);
  });
  await check('disabling an account invalidates an already-issued access token', async () => {
    const user = await db.user.findUniqueOrThrow({
      where: { email: credentials.users.find((x) => x.role === 'operator')!.email },
    });
    await db.user.update({ where: { id: user.id }, data: { active: false } });
    assert.equal((await get('me', operator)).status, 401);
  });
  await check(
    'account administration is restricted and cannot disable its own administrator',
    async () => {
      assert.equal((await get('users', auditor)).status, 403);
      const created = await post('users', owner, {
        name: 'Provisioned Auditor',
        email: 'provisioned@example.test',
        active: true,
        roles: ['auditor'],
        password: 'temporary-test-password',
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.passwordHash, undefined);
      const me = await get('me', owner);
      const denied = await api
        .patch('/api/v1/users/' + me.body.id)
        .set('Authorization', 'Bearer ' + owner)
        .set('Idempotency-Key', randomUUID())
        .send({ name: me.body.name, roles: ['admin'], active: false, version: 1 });
      assert.equal(denied.status, 403);
    },
  );
  await check('exhausted jobs can be replayed only by an administrator', async () => {
    const me = await get('me', owner);
    const event = await db.outboxEvent.create({
      data: {
        orgId: me.body.orgId,
        type: 'record.changed',
        payload: { action: 'test.retry' },
        attempts: 5,
        lastError: 'HANDLER_FAILED',
      },
    });
    assert.equal((await post(`jobs/${event.id}/retry`, reviewer, {})).status, 403);
    assert.equal((await post(`jobs/${event.id}/retry`, owner, {})).status, 201);
    assert.equal((await db.outboxEvent.findUniqueOrThrow({ where: { id: event.id } })).attempts, 0);
  });
  await check('scanner protocol distinguishes clean and infected content', async () => {
    let verdict = 'stream: OK\0';
    const server = createServer((socket) => {
      let received = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        received = Buffer.concat([received, chunk]);
        if (received.length > 14 && received.subarray(-4).equals(Buffer.alloc(4)))
          socket.end(verdict);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const previous = process.env.CLAMAV_PORT;
    try {
      process.env.CLAMAV_PORT = String((server.address() as { port: number }).port);
      assert.equal(await scanBuffer(Buffer.from('example-content')), 'CLEAN');
      verdict = 'stream: Test-Signature FOUND\0';
      assert.equal(await scanBuffer(Buffer.from('example-content')), 'REJECTED');
    } finally {
      process.env.CLAMAV_PORT = previous;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
  console.log(`Integration checks passed: ${passed}`);
} finally {
  await app.close();
  await db.$disconnect();
}
