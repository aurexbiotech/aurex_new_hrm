import 'dotenv/config';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile } from 'node:fs/promises';
import { startDatabase } from './local-db.mjs';
import { prepareDatabase } from './commands.mjs';

const url = new URL(process.env.DATABASE_URL);
url.pathname = '/aurex_built_' + Date.now();
process.env.DATABASE_URL = url.toString();
process.env.API_PORT = '4012';
process.env.API_HOST = '127.0.0.1';
const stopDatabase = await startDatabase();
const children = [];
await mkdir('.data/built-smoke', { recursive: true });
const log = await open('.data/built-smoke/services.log', 'w');
async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    try {
      if (await check()) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(
    'Compiled service verification timed out. Inspect .data/built-smoke/services.log.',
  );
}
try {
  await prepareDatabase();
  for (const file of ['apps/api/dist/main.js', 'apps/worker/dist/main.js'])
    children.push(
      spawn(process.execPath, [file], { env: process.env, stdio: ['ignore', log.fd, log.fd] }),
    );
  const base = 'http://127.0.0.1:4012/api/v1/';
  await waitFor(async () => (await fetch(base + 'health/ready')).ok);
  const credentials = JSON.parse(await readFile('.data/dev-credentials.json', 'utf8')).users.find(
    (user) => user.role === 'admin',
  );
  const login = await fetch(base + 'auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: credentials.email, password: credentials.password }),
  });
  assert.equal(login.status, 201);
  const { accessToken } = await login.json();
  const headers = {
    Authorization: 'Bearer ' + accessToken,
    'Content-Type': 'application/json',
    'Idempotency-Key': randomUUID(),
  };
  const created = await fetch(base + 'masters/departments', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Compiled build check', description: 'Isolated smoke fixture' }),
  });
  assert.equal(created.status, 201);
  await waitFor(async () => {
    const response = await fetch(base + 'workspace', { headers });
    const workspace = await response.json();
    return workspace.counts?.departments === 1 && workspace.notifications?.length === 1;
  });
  console.log(
    'PASS compiled API startup, authentication, database write and worker event handling.',
  );
} finally {
  for (const child of children) child.kill('SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await log.close();
  await stopDatabase();
}
