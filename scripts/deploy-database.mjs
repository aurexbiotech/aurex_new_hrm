import { run, prismaCli } from './commands.mjs';

// Production migration job: never start a database daemon or seed development accounts.
if (process.env.NODE_ENV !== 'production')
  throw new Error('db:deploy requires NODE_ENV=production.');
if (!process.env.DATABASE_URL || /REPLACE_|CHANGE_ME/i.test(process.env.DATABASE_URL)) {
  throw new Error('Provide the real migration DATABASE_URL through the environment.');
}
let databaseUrl;
try {
  databaseUrl = new URL(process.env.DATABASE_URL);
} catch {
  throw new Error('DATABASE_URL must be a valid MySQL URL.');
}
if (databaseUrl.protocol !== 'mysql:') {
  throw new Error('DATABASE_URL must be a MySQL URL.');
}
await run([prismaCli, 'migrate', 'deploy', '--config', 'packages/db/prisma.config.ts']);
