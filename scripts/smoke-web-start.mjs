import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { access, readFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'dist/hostinger');

async function freePort() {
  const server = createServer();
  await new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', done);
  });
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  return port;
}

async function verify(entry, cwd, label, loader = false) {
  const port = await freePort();
  const args = loader ? ['--eval', 'require(process.argv[1])', entry] : [entry];
  const child = spawn(process.execPath, args, {
    cwd,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      AUTH_MODE: 'cognito',
      COGNITO_DOMAIN: '',
      PORT: String(port),
      // A hosting/container HOSTNAME must not accidentally become the bind address.
      HOSTNAME: 'not-a-valid-bind-host.invalid',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      logs = (logs + chunk.toString()).slice(-32000);
    });
  }
  const exited = new Promise((done) => child.once('exit', done));
  const base = `http://127.0.0.1:${port}`;
  try {
    let ready = false;
    for (let i = 0; i < 150; i++) {
      if (child.exitCode !== null) throw new Error(`${label} exited early:\n${logs}`);
      try {
        const health = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1000) });
        assert.equal(health.status, 200);
        assert.deepEqual(await health.json(), { status: 'ok', service: 'web' });
        ready = true;
        break;
      } catch {}
      await new Promise((done) => setTimeout(done, 100));
    }
    assert.ok(ready, `${label} did not become ready:\n${logs}`);
    const readiness = await fetch(`${base}/api/health/ready`);
    assert.equal(
      readiness.status,
      503,
      'Missing identity setup must not report application readiness.',
    );
    assert.equal((await readiness.json()).status, 'not_ready');
    const login = await fetch(`${base}/login`);
    assert.equal(login.status, 200);
    const html = await login.text();
    assert.ok(html.includes('Your workspace awaits.'));
    assert.ok(html.includes('Sign-in is being configured.'));
    const css = [...html.matchAll(/href="([^"]+\.css(?:\?[^"]*)?)"/g)].map((match) =>
      match[1].replaceAll('&amp;', '&'),
    );
    assert.ok(css.length, 'Login page must include stylesheet assets.');
    for (const path of css) {
      const response = await fetch(new URL(path, base));
      assert.equal(response.status, 200, `Stylesheet is unavailable: ${path}`);
      assert.ok(response.headers.get('content-type')?.includes('text/css'));
    }
    const js = [...html.matchAll(/src="([^"]+\.js(?:\?[^"]*)?)"/g)].map((match) =>
      match[1].replaceAll('&amp;', '&'),
    );
    assert.ok(js.length, 'Login page must include browser JavaScript.');
    for (const path of js) {
      assert.equal((await fetch(new URL(path, base))).status, 200, `Script unavailable: ${path}`);
    }
    assert.match(logs, /\[AUREX web\] Starting v24/);
    console.log(`PASS ${label}: startup logs, assigned port, health, login, CSS and JavaScript.`);
  } finally {
    child.kill('SIGTERM');
    await Promise.race([exited, new Promise((done) => setTimeout(done, 3000))]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}

const metadata = JSON.parse(await readFile(resolve(output, 'package.json'), 'utf8'));
assert.equal(metadata.main, 'server.js');
assert.equal(metadata.scripts.start, 'node server.js');
assert.equal(metadata.devDependencies, undefined);
await assert.rejects(access(resolve(output, '.env')));
await assert.rejects(access(resolve(output, 'apps/web/.env')));
await assert.rejects(access(resolve(output, 'standalone/.env')));
await assert.rejects(access(resolve(output, 'standalone/apps/web/.env')));
await access(resolve(output, 'standalone/server.js'));
await access(resolve(output, 'static'));
await verify(resolve(root, 'server.js'), root, 'Repository entry');

// Linux hosting artifacts must also run after extraction to another directory.
// Windows Next.js junctions are build-machine paths, as documented by Next.js.
if (process.platform === 'win32') {
  await verify(resolve(output, 'server.js'), output, 'Output-directory entry');
  await verify(
    resolve(output, 'standalone/server.js'),
    resolve(output, 'standalone'),
    'Next.js adapter entry',
  );
  await verify(
    resolve(output, 'standalone/server.js'),
    resolve(output, 'standalone'),
    'Hosting require() loader',
    true,
  );
} else {
  const relocated = resolve(root, `dist/hostinger-runtime-check-${process.pid}`);
  await rename(output, relocated);
  try {
    await verify(resolve(relocated, 'server.js'), relocated, 'Relocated output entry');
    await verify(
      resolve(relocated, 'standalone/server.js'),
      resolve(relocated, 'standalone'),
      'Relocated Next.js adapter entry',
    );
    await verify(
      resolve(relocated, 'standalone/server.js'),
      resolve(relocated, 'standalone'),
      'Relocated hosting require() loader',
      true,
    );
  } finally {
    await rename(relocated, output);
  }
}
