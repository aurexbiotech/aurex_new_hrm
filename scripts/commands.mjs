import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
export function run(args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit', env: process.env, ...options });
    child.once('error', reject);
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`Command failed (${code}): ${args.join(' ')}`)),
    );
  });
}
// The packaged CLI entry is index.js. Some workstation distributions split it
// into a small wrapper and cli.js; support both layouts without assuming OS.
const splitPrismaCli = 'packages/db/node_modules/prisma/build/cli.js';
export const prismaCli = existsSync(splitPrismaCli)
  ? splitPrismaCli
  : 'packages/db/node_modules/prisma/build/index.js';
export const tsxCli = 'node_modules/tsx/dist/cli.mjs';
export const nextCli = resolve('apps/web/node_modules/next/dist/bin/next');
export async function prepareDatabase() {
  await run([prismaCli, 'migrate', 'deploy', '--config', 'packages/db/prisma.config.ts']);
  await run([tsxCli, 'packages/db/src/seed.ts']);
}
