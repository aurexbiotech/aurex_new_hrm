import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { createHash } from 'node:crypto';
import { PrismaClient, Prisma } from '../generated/client.ts';
export { PrismaClient, Prisma };
export type Transaction = Prisma.TransactionClient;
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL is required.');
  const connection = new URL(url);
  if (connection.protocol !== 'mysql:') throw new Error('A MySQL DATABASE_URL is required.');
  return new PrismaClient({
    adapter: new PrismaMariaDb({
      host: connection.hostname,
      port: Number(connection.port || 3306),
      user: decodeURIComponent(connection.username),
      password: decodeURIComponent(connection.password),
      database: connection.pathname.slice(1),
      connectionLimit: 4,
      connectTimeout: 5000,
      acquireTimeout: 10000,
      timezone: 'Z',
      initSql: 'SET time_zone = "+00:00"',
      ...(connection.searchParams.get('ssl') === 'true'
        ? { ssl: { rejectUnauthorized: true } }
        : {}),
    }),
  });
}
export async function lock(tx: Transaction, resource: string) {
  const key = createHash('sha256').update(resource).digest('hex');
  await tx.$executeRaw`INSERT INTO AppLock (\`key\`) VALUES (${key}) ON DUPLICATE KEY UPDATE \`key\`=\`key\``;
}
const globalDb = globalThis as unknown as { aurexDb?: PrismaClient };
export function database() {
  return (globalDb.aurexDb ??= createDb());
}
