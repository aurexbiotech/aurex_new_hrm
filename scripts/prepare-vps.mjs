import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

const domain = process.argv[2];
const email = process.argv[3];
if (!domain || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain))
  throw new Error('Usage: node scripts/prepare-vps.mjs <domain> <admin-email>');
if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  throw new Error('Provide a valid administrator email.');
const hex = () => randomBytes(32).toString('hex');
const values = {
  APP_DOMAIN: domain,
  ADMIN_EMAIL: email,
  POSTGRES_PASSWORD: hex(),
  API_DB_PASSWORD: hex(),
  WEB_DB_PASSWORD: hex(),
  WORKER_DB_PASSWORD: hex(),
  SESSION_KEY: hex(),
  JWT_SECRET: hex(),
  BOOTSTRAP_ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
};
const directory = resolve('.data/vps');
await mkdir(directory, { recursive: true });
await writeFile(
  resolve(directory, '.env'),
  Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n') + '\n',
  { mode: 0o600, flag: 'wx' },
);
console.log(
  'Private VPS configuration written to .data/vps/.env. No secret values printed. Existing files are never overwritten.',
);
