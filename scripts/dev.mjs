import 'dotenv/config';
import { spawn } from 'node:child_process';
import { startDatabase } from './local-db.mjs';
import { prepareDatabase, tsxCli, nextCli } from './commands.mjs';
if (process.env.NODE_ENV === 'production')
  throw new Error('Use production entrypoints, not the local development launcher.');
const stopDatabase = await startDatabase();
try {
  await prepareDatabase();
} catch (error) {
  await stopDatabase();
  throw error;
}
const webPort = new URL(process.env.APP_ORIGIN ?? 'http://127.0.0.1:3000').port || '3000';
const children = [
  spawn(
    process.execPath,
    [tsxCli, '--tsconfig', 'apps/api/tsconfig.json', 'apps/api/src/main.ts'],
    { stdio: 'inherit', env: process.env },
  ),
  spawn(process.execPath, [tsxCli, 'apps/worker/src/main.ts'], {
    stdio: 'inherit',
    env: process.env,
  }),
  spawn(
    process.execPath,
    [nextCli, 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', webPort],
    {
      cwd: 'apps/web',
      stdio: 'inherit',
      env: process.env,
    },
  ),
];
let closing = false;
async function close(code = 0) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill('SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await stopDatabase();
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void close());
for (const child of children) {
  child.on('error', (error) => {
    console.error(error.message);
    void close(1);
  });
  child.on('exit', (code) => {
    if (!closing) void close(code ?? 1);
  });
}
console.log(`AUREX web: ${process.env.APP_ORIGIN} | API docs: ${process.env.API_URL}/docs`);
