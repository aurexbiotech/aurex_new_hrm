import { spawn } from 'node:child_process';
import { resolve, dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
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
// Resolve through Node, since managed hosts may hoist workspace dependencies.
const dbRequire = createRequire(resolve('packages/db/package.json'));
const rootRequire = createRequire(resolve('package.json'));
const prismaEntry = join(dirname(dbRequire.resolve('prisma/package.json')), 'build/index.js');
const splitPrismaCli = join(dirname(prismaEntry), 'cli.js');
export const prismaCli = existsSync(splitPrismaCli)
  ? splitPrismaCli
  : prismaEntry;
export const tsxCli = rootRequire.resolve('tsx/cli');
export const nextCli = resolve('apps/web/node_modules/next/dist/bin/next');
export async function prepareDatabase() {
  await run([prismaCli, 'migrate', 'deploy', '--config', 'packages/db/prisma.config.ts']);
  await run([tsxCli, 'packages/db/src/seed.ts']);
}
