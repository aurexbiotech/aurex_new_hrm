import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { startDatabase } from './local-db.mjs';
import { run, tsxCli } from './commands.mjs';
const { SignJWT } = await import(
  pathToFileURL(createRequire(new URL('../apps/api/package.json', import.meta.url)).resolve('jose'))
    .href
);

// Every write belongs to a uniquely named loopback-only verification database.
const name = `aurex_vps_${Date.now()}`;
const owner = new URL(process.env.DATABASE_URL);
owner.pathname = `/${name}`;
process.env.DATABASE_URL = owner.toString();
const stopDatabase = await startDatabase();
const hex = () => randomBytes(32).toString('hex');
const password = randomBytes(24).toString('base64url');
const directory = resolve('.data/vps-smoke');
await mkdir(directory, { recursive: true });
const log = await open(resolve(directory, 'services.log'), 'w');
const env = {
  ...process.env,
  NODE_ENV: 'production',
  DEPLOYMENT_PROFILE: 'single-node',
  AUTH_MODE: 'password',
  DATABASE_URL: owner.toString(),
  APP_DB_NAME: name,
  ADMIN_EMAIL: 'administrator@fixture.invalid',
  BOOTSTRAP_ADMIN_PASSWORD: password,
  API_DB_PASSWORD: hex(),
  WEB_DB_PASSWORD: hex(),
  WORKER_DB_PASSWORD: hex(),
  SESSION_KEY: hex(),
  JWT_SECRET: hex(),
  DATA_DIR: directory,
  STORAGE_MODE: 'local',
  QUEUE_MODE: 'database',
  APP_ORIGIN: 'https://vps.fixture.invalid',
  API_HOST: '127.0.0.1',
  API_PORT: '4013',
  API_URL: 'http://127.0.0.1:4013',
  CLAMAV_HOST: '127.0.0.1',
  PORT: '3013',
};
const children = [];
const connection = (service) => {
  const url = new URL(owner);
  url.username = `${name}_${service}`;
  url.password = env[`${service.toUpperCase()}_DB_PASSWORD`];
  return url.toString();
};
async function ready(check) {
  for (let i = 0; i < 150; i++) {
    try {
      if (await check()) return;
    } catch {}
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error('VPS profile check timed out. Inspect .data/vps-smoke/services.log.');
}
const api = 'http://127.0.0.1:4013/api/v1/';
const web = 'http://127.0.0.1:3013';
try {
  await run(['scripts/bootstrap-vps.mjs'], { env });
  for (const service of ['web', 'api', 'worker']) {
    await run(['scripts/check-deployment.mjs', service], {
      env: { ...env, DATABASE_URL: connection(service) },
    });
  }
  // Re-running bootstrap must not reset accounts or create duplicate users.
  await run([tsxCli, 'packages/db/src/bootstrap.ts'], {
    env: { ...env, BOOTSTRAP_ADMIN_PASSWORD: 'another-strong-fixture-password' },
  });
  for (const [file, service] of [
    ['apps/api/dist/main.js', 'api'],
    ['apps/worker/dist/main.js', 'worker'],
    ['server.js', 'web'],
  ]) {
    children.push(
      spawn(process.execPath, [file], {
        env: { ...env, DATABASE_URL: connection(service) },
        stdio: ['ignore', log.fd, log.fd],
      }),
    );
  }
  await ready(async () => (await fetch(web + '/api/health/ready')).status === 200);
  const login = await fetch(api + 'auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password }),
  });
  assert.equal(login.status, 201);
  const { accessToken } = await login.json();
  const legacy = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(randomUUID())
    .setIssuer('aurex-local')
    .setAudience('aurex-api')
    .setExpirationTime('15m')
    .sign(new TextEncoder().encode(env.JWT_SECRET));
  assert.equal(
    (await fetch(api + 'me', { headers: { Authorization: 'Bearer ' + legacy } })).status,
    401,
  );
  const browserLogin = await fetch(web + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: env.APP_ORIGIN },
    body: JSON.stringify({ email: env.ADMIN_EMAIL, password }),
  });
  assert.equal(browserLogin.status, 200);
  const setCookie = browserLogin.headers.get('set-cookie');
  assert.ok(setCookie?.includes('Secure') && setCookie.includes('HttpOnly'));
  const cookie = setCookie.split(';')[0];
  for (const page of [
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
    const response = await fetch(web + page, { headers: { Cookie: cookie }, redirect: 'manual' });
    assert.equal(response.status, 200, `Authenticated page failed: ${page}`);
    await response.text();
  }
  const created = await fetch(api + 'masters/departments', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({
      name: 'VPS production check',
      description: 'Isolated acceptance fixture',
    }),
  });
  assert.equal(created.status, 201);
  await ready(async () => {
    const response = await fetch(api + 'workspace', {
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    const body = await response.json();
    return body.counts?.departments === 1 && body.notifications?.length === 1;
  });
  for (const service of ['web', 'worker']) {
    const client = new pg.Client({ connectionString: connection(service) });
    await client.connect();
    try {
      await assert.rejects(client.query('SELECT * FROM "User"'), (error) => error.code === '42501');
    } finally {
      await client.end();
    }
  }
  const accounts = await (
    await fetch(api + 'users', { headers: { Authorization: 'Bearer ' + accessToken } })
  ).json();
  const administrator = accounts.find((account) => account.email === env.ADMIN_EMAIL);
  const changed = await fetch(api + 'users/' + administrator.id, {
    method: 'PATCH',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({
      name: 'Updated production administrator',
      active: true,
      roles: ['admin'],
      version: administrator.version,
    }),
  });
  assert.equal(changed.status, 200);
  assert.equal(
    (await fetch(api + 'me', { headers: { Authorization: 'Bearer ' + accessToken } })).status,
    401,
  );
  assert.equal(
    (await fetch(web + '/', { headers: { Cookie: cookie }, redirect: 'manual' })).status,
    307,
  );
  assert.equal(
    (
      await fetch(web + '/api/auth/logout', {
        method: 'POST',
        headers: { Origin: env.APP_ORIGIN, Cookie: cookie },
      })
    ).status,
    200,
  );
  console.log(
    'PASS production password login, bootstrap idempotence, all 14 authenticated pages, worker processing, cookie controls and database role isolation.',
  );
  let throttled = false;
  for (let i = 0; i < 10; i++) {
    const attempt = await fetch(web + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.APP_ORIGIN },
      body: JSON.stringify({ email: env.ADMIN_EMAIL, password }),
    });
    const result = await attempt.json();
    if (attempt.status === 429) {
      assert.match(result.message, /Too many sign-in attempts/);
      throttled = true;
      break;
    }
    assert.equal(attempt.status, 200);
  }
  assert.ok(throttled, 'Production login must enforce rate limits with a usable JSON response.');
  console.log('PASS account-change token/session revocation and login rate limiting.');
  console.log('Real ClamAV scanning and container/TLS startup require the VPS acceptance check.');
} finally {
  for (const child of children) child.kill('SIGTERM');
  await new Promise((done) => setTimeout(done, 1000));
  await log.close();
  const cleanupUrl = new URL(owner);
  cleanupUrl.pathname = '/postgres';
  const cleanup = new pg.Client({ connectionString: cleanupUrl.toString() });
  await cleanup.connect();
  try {
    if (!/^aurex_vps_\d+$/.test(name)) throw new Error('Refusing unsafe fixture cleanup.');
    await cleanup.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    for (const service of ['api', 'web', 'worker'])
      await cleanup.query(`DROP ROLE IF EXISTS "${name}_${service}"`);
  } finally {
    await cleanup.end();
    await stopDatabase();
  }
}
