import pg from 'pg';
// Run only as the migration identity after migrations; never print SQL or passwords.
if (process.env.NODE_ENV !== 'production') throw new Error('Production environment required.');
const name = process.env.APP_DB_NAME || 'aurex';
if (!/^[a-z][a-z0-9_]{0,40}$/.test(name)) throw new Error('Invalid APP_DB_NAME.');
if (!process.env.DATABASE_URL) throw new Error('Migration DATABASE_URL is required.');
let target;
try {
  target = new URL(process.env.DATABASE_URL);
} catch {
  throw new Error('Invalid database URL.');
}
if (!['postgres:', 'postgresql:'].includes(target.protocol) || target.pathname !== `/${name}`)
  throw new Error('Migration DATABASE_URL must match APP_DB_NAME.');
const credentials = ['API', 'WEB', 'WORKER'].map((service) => {
  const secret = process.env[`${service}_DB_PASSWORD`];
  if (!/^[a-f0-9]{64}$/.test(secret ?? ''))
    throw new Error(`${service}_DB_PASSWORD must be 64 hex characters.`);
  return { role: `${name}_${service.toLowerCase()}`, secret };
});
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');
  for (const { role, secret } of credentials) {
    const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [role]);
    // Both role and password have strict allowlists above; no external SQL fragments.
    if (!exists.rowCount) await client.query(`CREATE ROLE "${role}" LOGIN PASSWORD '${secret}'`);
    else await client.query(`ALTER ROLE "${role}" PASSWORD '${secret}'`);
    await client.query(`GRANT CONNECT ON DATABASE "${name}" TO "${role}"`);
    await client.query(`GRANT USAGE ON SCHEMA public TO "${role}"`);
  }
  await client.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${name}_api"`,
  );
  await client.query(`REVOKE ALL ON "_prisma_migrations" FROM "${name}_api"`);
  await client.query(`REVOKE UPDATE, DELETE ON "AuditEvent" FROM "${name}_api"`);
  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "WebSession" TO "${name}_web"`);
  await client.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON "OutboxEvent", "ProcessedEvent", "Notification", "Document", "WebSession" TO "${name}_worker"`,
  );
  await client.query('COMMIT');
  console.log('Runtime database roles provisioned.');
} catch {
  await client.query('ROLLBACK');
  throw new Error('Database role provisioning failed.');
} finally {
  await client.end();
}
