import 'dotenv/config';
import { assertRuntime } from '../packages/domain/src/index.ts';
import { run, tsxCli } from './commands.mjs';
if (process.env.DEPLOYMENT_PROFILE === 'hostinger') {
  assertRuntime(process.env);
  await run(['scripts/deploy-database.mjs']);
  await run([tsxCli, 'packages/db/src/bootstrap.ts']);
  console.log('Hostinger MySQL schema and administrator bootstrap verified.');
}
