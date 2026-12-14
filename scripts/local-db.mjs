import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
export async function startDatabase() {
  const url = new URL(process.env.DATABASE_URL);
  if (!['127.0.0.1', 'localhost'].includes(url.hostname))
    throw new Error('Portable database may only use a loopback DATABASE_URL.');
  const name = url.pathname.slice(1);
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) throw new Error('Unsafe local database name.');
  const client = new pg.Client({
    connectionString: new URL('/postgres', url).toString(),
    connectionTimeoutMillis: 1500,
  });
  try {
    await client.connect();
    if (!(await client.query('SELECT 1 FROM pg_database WHERE datname=$1', [name])).rowCount)
      await client.query(`CREATE DATABASE "${name}"`);
    await client.end();
    return async () => {};
  } catch {
    await client.end().catch(() => {});
  }
  const directory = resolve('.data/postgres');
  const database = new EmbeddedPostgres({
    databaseDir: directory,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    port: Number(url.port),
    persistent: true,
    authMethod: 'scram-sha-256',
    postgresFlags: ['-h', '127.0.0.1'],
    autoRehydrateSymlinks: true,
    onLog: () => {},
    onError: () => {},
  });
  if (!existsSync(resolve(directory, 'PG_VERSION'))) await database.initialise();
  await database.start();
  const admin = new pg.Client({ connectionString: new URL('/postgres', url).toString() });
  await admin.connect();
  if (!(await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [name])).rowCount)
    await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  return () => database.stop();
}
