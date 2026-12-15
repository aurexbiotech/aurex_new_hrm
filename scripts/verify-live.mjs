import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

const base = process.env.APP_ORIGIN;
if (!base || new URL(base).protocol !== 'https:') throw new Error('Provide the HTTPS APP_ORIGIN.');
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD)
  throw new Error('Provide private acceptance credentials through the environment.');
const headers = { Origin: base, 'Content-Type': 'application/json' };
async function signIn(email, password) {
  const response = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, 'Production login');
  const cookie = response.headers.get('set-cookie');
  assert.ok(cookie?.includes('HttpOnly') && cookie.includes('Secure'));
  return cookie.split(';')[0];
}
function client(cookie) {
  return async (path, method = 'GET', body, expected = 200, key = randomUUID()) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...headers, Cookie: cookie, 'Idempotency-Key': key },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
    });
    assert.equal(response.status, expected, `${method} ${path}`);
    if (response.headers.get('content-type')?.includes('application/json')) return response.json();
    return response.text();
  };
}
const ready = await fetch(base + '/api/health/ready', { signal: AbortSignal.timeout(20000) });
assert.equal(ready.status, 200);
assert.equal((await ready.json()).status, 'ready');
const loginPage = await fetch(base + '/login');
const html = await loginPage.text();
assert.equal(loginPage.status, 200);
assert.ok(html.includes('Your workspace awaits.'));
const assets = [
  ...new Set(
    [...html.matchAll(/(?:src|href)="([^\"]+\.(?:css|js)(?:\?[^\"]*)?)"/g)].map((match) =>
      match[1].replaceAll('&amp;', '&'),
    ),
  ),
];
assert.ok(assets.length > 0);
for (const asset of assets)
  assert.equal((await fetch(new URL(asset, base))).status, 200, 'Browser asset');
assert.equal((await fetch(base + '/api/v1/workspace', { redirect: 'manual' })).status, 401);
assert.equal((await fetch(base + '/api/cron', { method: 'POST' })).status, 401);
const cookie = await signIn(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
const admin = client(cookie);
const pages = [
  '/',
  '/directory/departments',
  '/directory/employees',
  '/directory/locations',
  '/directory/vendors',
  '/directory/products',
  '/directory/customers',
  '/purchasing',
  '/inventory',
  '/documents',
  '/jobs',
  '/audit',
  '/users',
  '/roadmap',
];
for (const page of pages) assert.ok((await admin(page)).includes('<html'), 'Rendered ' + page);
const reads = [
  'me',
  'workspace',
  'roles',
  'users',
  'audit',
  'jobs',
  'purchase-orders',
  'inventory',
  'documents',
  ...['departments', 'employees', 'locations', 'vendors', 'products', 'customers'].map(
    (kind) => 'masters/' + kind,
  ),
];
for (const path of reads) await admin('/api/v1/' + path);
console.log(
  `PASS HTTPS readiness, login, secure session, ${pages.length} pages, ${reads.length} API reads, ${assets.length} assets and unauthorized access rejection.`,
);
if (process.argv.includes('--verification-database')) {
  if (!process.env.CRON_SECRET)
    throw new Error('Provide the private cron secret for verification.');
  const suffix = Date.now().toString(36);
  const create = (path, body, expected = 201, key) =>
    admin('/api/v1/' + path, 'POST', body, expected, key);
  const newPassword = randomBytes(24).toString('base64url');
  const reviewerEmail = `reviewer-${suffix}@fixture.invalid`,
    auditorEmail = `auditor-${suffix}@fixture.invalid`;
  await create('users', {
    name: 'Acceptance reviewer',
    email: reviewerEmail,
    password: newPassword,
    roles: ['reviewer'],
    active: true,
  });
  await create('users', {
    name: 'Acceptance auditor',
    email: auditorEmail,
    password: newPassword,
    roles: ['auditor'],
    active: true,
  });
  const review = client(await signIn(reviewerEmail, newPassword)),
    audit = client(await signIn(auditorEmail, newPassword));
  await audit('/api/v1/users', 'GET', undefined, 403);
  await audit('/api/v1/masters/departments', 'POST', { name: 'Forbidden fixture' }, 403);
  const key = randomUUID(),
    input = { name: 'Acceptance department ' + suffix, description: 'Isolated live verification' };
  const [d1, d2] = await Promise.all([
    create('masters/departments', input, 201, key),
    create('masters/departments', input, 201, key),
  ]);
  assert.equal(d1.id, d2.id);
  await create('masters/departments', { ...input, description: 'Different' }, 409, key);
  await admin('/api/v1/masters/departments/' + d1.id, 'PATCH', {
    version: d1.version,
    data: { ...input, description: 'Updated' },
  });
  await admin(
    '/api/v1/masters/departments/' + d1.id,
    'PATCH',
    { version: d1.version, data: input },
    409,
  );
  await create('masters/employees', {
    name: 'Acceptance employee',
    email: `employee-${suffix}@fixture.invalid`,
    departmentId: d1.id,
  });
  await create('masters/customers', { name: 'Acceptance customer ' + suffix });
  const location = await create('masters/locations', {
    name: 'Acceptance location',
    code: 'QA' + suffix,
    address: 'Fixture',
  });
  const vendor = await create('masters/vendors', {
    name: 'Acceptance vendor ' + suffix,
    type: 'DOMESTIC',
    country: 'IN',
  });
  await create(`masters/vendors/${vendor.id}/submit`, { version: 1 });
  const approval = {
    version: 2,
    decision: 'APPROVED',
    reason: 'Live independent acceptance review',
  };
  await create(`masters/vendors/${vendor.id}/review`, approval, 403);
  await review(`/api/v1/masters/vendors/${vendor.id}/review`, 'POST', approval, 201);
  const product = await create('masters/products', {
    name: 'Acceptance serial product',
    sku: 'QA' + suffix,
    unit: 'piece',
    tracking: 'SERIAL',
    category: 'INSTRUMENT',
  });
  const order = await create('purchase-orders', {
    vendorId: vendor.id,
    locationId: location.id,
    currency: 'INR',
    lines: [{ productId: product.id, quantity: '2', unitPrice: '100.00' }],
  });
  await create(`purchase-orders/${order.id}/approve`, { version: 1 }, 403);
  await review(`/api/v1/purchase-orders/${order.id}/approve`, 'POST', { version: 1 }, 201);
  const receipt = await fetch(base + `/api/v1/purchase-orders/${order.id}/receive`, {
    method: 'POST',
    headers: { ...headers, Cookie: cookie, 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({
      lines: [
        { lineId: order.lines[0].id, quantity: '2', serials: ['QA1-' + suffix, 'QA2-' + suffix] },
      ],
    }),
  });
  assert.equal(receipt.status, 201);
  await create(
    `purchase-orders/${order.id}/receive`,
    { lines: [{ lineId: order.lines[0].id, quantity: '1', serials: ['QA3-' + suffix] }] },
    409,
  );
  const inventory = await admin('/api/v1/inventory');
  assert.ok(
    inventory.balances.some((row) => row.productId === product.id && row._sum.quantity === '2'),
  );
  const cron = await fetch(base + '/api/cron', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.CRON_SECRET },
    signal: AbortSignal.timeout(45000),
  });
  assert.equal(cron.status, 200);
  const outcome = await cron.json();
  assert.equal(outcome.failed, 0);
  const workspace = await admin('/api/v1/workspace');
  assert.ok(workspace.notifications.length > 0);
  const form = new FormData();
  form.set('file', new Blob(['%PDF-1.4\nfixture'], { type: 'application/pdf' }), 'fixture.pdf');
  assert.equal(
    (
      await fetch(base + '/api/v1/documents', {
        method: 'POST',
        headers: { Cookie: cookie, Origin: base, 'Idempotency-Key': randomUUID() },
        body: form,
      })
    ).status,
    409,
  );
  await admin('/api/v1/documents/' + randomUUID() + '/download', 'GET', undefined, 404);
  const foreign = await fetch(base + '/api/v1/masters/departments', {
    method: 'POST',
    headers: { ...headers, Origin: 'https://foreign.fixture.invalid', Cookie: cookie },
    body: JSON.stringify(input),
  });
  assert.equal(foreign.status, 403);
  const users = await admin('/api/v1/users'),
    reviewer = users.find((user) => user.email === reviewerEmail);
  await admin('/api/v1/users/' + reviewer.id, 'PATCH', {
    name: reviewer.name,
    roles: ['reviewer'],
    active: false,
    version: reviewer.version,
  });
  await review('/api/v1/me', 'GET', undefined, 401);
  console.log(
    'PASS live verification database: account roles/revocation, all directory creates, optimistic updates, idempotency, independent vendor/purchase approval, serial receipts, inventory, cron notifications, upload gate and origin protection.',
  );
}
await admin('/api/auth/logout', 'POST', {});
console.log('PASS sign-out.');
