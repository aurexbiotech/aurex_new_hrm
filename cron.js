import { homedir } from 'node:os';
import { join } from 'node:path';
const domain = process.argv[2];
if (!domain || !/^[a-z0-9.-]+$/.test(domain)) throw new Error('Pass the Hostinger website domain.');
process.loadEnvFile(join(homedir(), 'domains', domain, 'hbuilds/config/.env'));
const response = await fetch(`${process.env.APP_ORIGIN}/api/cron`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
  signal: AbortSignal.timeout(90000),
});
if (!response.ok) throw new Error(`Scheduled job returned HTTP ${response.status}.`);
console.log(JSON.stringify(await response.json()));
