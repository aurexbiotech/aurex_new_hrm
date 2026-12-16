import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { startDatabase } from './local-db.mjs';
import { run, tsxCli } from './commands.mjs';

const name = `aurex_mysql_${Date.now()}`;
const url = new URL(process.env.DATABASE_URL);
url.pathname = '/' + name;
process.env.DATABASE_URL = url.toString();
await startDatabase();
const password = randomBytes(24).toString('base64url');
const env = {
  ...process.env,
  NODE_ENV: 'production',
  DEPLOYMENT_PROFILE: 'hostinger',
  AUTH_MODE: 'password',
  SESSION_KEY: randomBytes(32).toString('hex'),
  JWT_SECRET: randomBytes(32).toString('hex'),
  CRON_SECRET: randomBytes(32).toString('hex'),
  APP_ORIGIN: 'https://managed.fixture.invalid',
  API_URL: '',
  UPLOADS_ENABLED: 'false',
  STORAGE_MODE: 'local',
  QUEUE_MODE: 'database',
  DATA_DIR: resolve('.data/hostinger-smoke'),
  ADMIN_EMAIL: 'administrator@fixture.invalid',
  BOOTSTRAP_ADMIN_PASSWORD: password,
  PORT: '3013',
};
await mkdir(env.DATA_DIR, { recursive: true });
const log = await open(resolve(env.DATA_DIR, 'services.log'), 'w');
let child;
const base = 'http://127.0.0.1:3013';
try {
  await run(['scripts/deploy-database.mjs'], { env });
  await run([tsxCli, 'packages/db/src/bootstrap.ts'], { env });
  // Simulate an installed site upgrading from before the Director role existed.
  const upgradeFixture = await mysql.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: name,
  });
  try {
    await upgradeFixture.query("DELETE FROM Role WHERE code='director'");
  } finally {
    await upgradeFixture.end();
  }
  await run([tsxCli, 'packages/db/src/bootstrap.ts'], {
    env: { ...env, BOOTSTRAP_ADMIN_PASSWORD: 'different-fixture-password' },
  });
  child = spawn(process.execPath, ['server.js'], { env, stdio: ['ignore', log.fd, log.fd] });
  let ready = false;
  let readiness = '';
  for (let i = 0; i < 200; i++) {
    try {
      const probe = await fetch(base + '/api/health/ready', { signal: AbortSignal.timeout(5000) });
      readiness = await probe.text();
      if (probe.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.ok(ready, `Readiness: ${readiness}. Inspect .data/hostinger-smoke/services.log.`);
  const login = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: env.APP_ORIGIN },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password }),
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get('set-cookie');
  assert.ok(setCookie?.includes('Secure') && setCookie.includes('HttpOnly'));
  const cookie = setCookie.split(';')[0];
  const request = (path, options = {}) =>
    fetch(base + path, {
      ...options,
      headers: { Cookie: cookie, Origin: env.APP_ORIGIN, ...options.headers },
      redirect: 'manual',
    });
  const roles = await (await request('/api/v1/roles')).json();
  assert.ok(
    roles.some((role) => role.code === 'director' && role.permissions.includes('director.read')),
    'Upgrade must install missing built-in roles even when accounts already exist.',
  );
  const existingAccounts = await (await request('/api/v1/users')).json();
  assert.equal(existingAccounts.length, 1, 'Upgrade must preserve existing accounts.');
  assert.equal(
    (await request('/api/v1/director/overview')).status,
    403,
    'Installing the Director role must not grant it to existing administrators.',
  );
  for (const path of [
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
  ]) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    await response.text();
  }
  const writeHeaders = { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() };
  const department = await request('/api/v1/masters/departments', {
    method: 'POST',
    headers: writeHeaders,
    body: JSON.stringify({ name: 'Managed MySQL fixture', description: 'Isolated check' }),
  });
  assert.equal(department.status, 201);
  assert.equal((await fetch(base + '/api/cron', { method: 'POST' })).status, 401);
  const scheduled = await fetch(base + '/api/cron', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.CRON_SECRET },
  });
  assert.equal(scheduled.status, 200);
  assert.equal((await scheduled.json()).processed, 1);
  const workspace = await (await request('/api/v1/workspace')).json();
  assert.equal(workspace.counts.departments, 1);
  assert.equal(workspace.notifications.length, 1);
  const upload = new FormData();
  upload.set('file', new Blob(['%PDF-1.4\nfixture'], { type: 'application/pdf' }), 'fixture.pdf');
  assert.equal(
    (
      await request('/api/v1/documents', {
        method: 'POST',
        headers: { 'Idempotency-Key': randomUUID() },
        body: upload,
      })
    ).status,
    409,
  );
  assert.equal((await request('/api/v1/documents/' + randomUUID() + '/download')).status, 404);
  const accounts = await (await request('/api/v1/users')).json();
  const admin = accounts[0];
  const edit = await request('/api/v1/users/' + admin.id, {
    method: 'PATCH',
    headers: { ...writeHeaders, 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({
      name: 'Updated administrator',
      roles: ['admin'],
      active: true,
      version: admin.version,
    }),
  });
  assert.equal(edit.status, 200);
  assert.equal((await request('/')).status, 307);
  console.log(
    'PASS managed MySQL bootstrap, in-process API, all 14 pages, password sessions, mutations, cron authorization/processing, upload gate and account-session revocation.',
  );
} finally {
  if (child) {
    child.kill('SIGTERM');
    await new Promise((done) => setTimeout(done, 1000));
  }
  await log.close();
  const cleanup = await mysql.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
  });
  try {
    if (!/^aurex_mysql_\d+$/.test(name)) throw new Error('Unsafe fixture cleanup');
    await cleanup.query(`DROP DATABASE \`${name}\``);
  } finally {
    await cleanup.end();
  }
}
