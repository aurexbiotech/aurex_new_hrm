import 'dotenv/config';
import { startDatabase } from './local-db.mjs';
import { prepareDatabase, run, tsxCli } from './commands.mjs';
// The only database created for this run has a unique test-only name.
const url = new URL(process.env.DATABASE_URL);
url.pathname = '/aurex_test_' + Date.now();
process.env.DATABASE_URL = url.toString();
process.env.API_PORT = '0';
const stop = await startDatabase();
try {
  await prepareDatabase();
  await run([tsxCli, '--tsconfig', 'apps/api/tsconfig.json', 'tests/integration.ts']);
} finally {
  await stop();
}
