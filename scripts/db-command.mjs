import 'dotenv/config';
import { startDatabase } from './local-db.mjs';
import { run, prismaCli, tsxCli } from './commands.mjs';
const stop = await startDatabase();
try {
  if (process.argv[2] === 'seed') await run([tsxCli, 'packages/db/src/seed.ts']);
  else await run([prismaCli, 'migrate', 'deploy', '--config', 'packages/db/prisma.config.ts']);
} finally {
  await stop();
}
