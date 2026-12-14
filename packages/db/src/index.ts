import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../generated/client.ts';
export { PrismaClient, Prisma };
export type Transaction = Prisma.TransactionClient;
export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL is required.');
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url,
      max: 8,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
    }),
  });
}
const globalDb = globalThis as unknown as { aurexDb?: PrismaClient };
export function database() {
  return (globalDb.aurexDb ??= createDb());
}
