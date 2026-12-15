import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
try {
  const { timestamp } = JSON.parse(
    await readFile(resolve(process.env.DATA_DIR || '/data', 'worker-health.json'), 'utf8'),
  );
  if (!Number.isFinite(timestamp) || Date.now() - timestamp > 45000) process.exitCode = 1;
} catch {
  process.exitCode = 1;
}
