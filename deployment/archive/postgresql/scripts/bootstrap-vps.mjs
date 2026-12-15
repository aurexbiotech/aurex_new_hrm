import { run, tsxCli } from './commands.mjs';
await run(['scripts/deploy-database.mjs']);
await run(['scripts/provision-db-roles.mjs']);
await run([tsxCli, 'packages/db/src/bootstrap.ts']);
