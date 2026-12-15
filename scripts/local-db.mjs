import mysql from 'mysql2/promise';
export async function startDatabase() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Use the production migration command.');
  const url = new URL(process.env.DATABASE_URL);
  if (url.protocol !== 'mysql:' || !['127.0.0.1', 'localhost'].includes(url.hostname))
    throw new Error('Local tests require a loopback MySQL DATABASE_URL.');
  const name = url.pathname.slice(1);
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) throw new Error('Unsafe local database name.');
  const client = await mysql.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    connectTimeout: 5000,
  });
  try {
    await client.query(
      `CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await client.end();
  }
  return async () => {};
}
