import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
if (Number(process.versions.node.split('.')[0]) !== 24)
  throw new Error('Use Node.js 24 before running pnpm run setup.');
await mkdir('.data', { recursive: true });
await writeFile('.data/runtime.json', JSON.stringify({ node: process.execPath }, null, 2));
if (!existsSync('.env')) {
  const password = randomBytes(24).toString('hex');
  await writeFile(
    '.env',
    `NODE_ENV=development\nAUTH_MODE=local\nAPI_HOST=127.0.0.1\nAPI_PORT=4000\nAPI_URL=http://127.0.0.1:4000\nAPP_ORIGIN=http://127.0.0.1:3000\nDATABASE_URL=mysql://aurex:${password}@127.0.0.1:3306/aurex\nLOCAL_JWT_SECRET=${randomBytes(32).toString('hex')}\nSESSION_KEY=${randomBytes(32).toString('hex')}\nDATA_DIR=${resolve('.data').replaceAll('\\', '/')}\nQUEUE_MODE=database\nSTORAGE_MODE=local\nCLAMAV_HOST=127.0.0.1\nCLAMAV_PORT=3310\nAWS_REGION=ap-south-1\n`,
    { mode: 0o600, flag: 'wx' },
  );
}
if (!existsSync('.data/dev-credentials.json'))
  await writeFile(
    '.data/dev-credentials.json',
    JSON.stringify(
      {
        users: [
          ['owner', 'Aurex Administrator', 'admin'],
          ['director', 'Company Director', 'director'],
          ['reviewer', 'Operations Manager', 'reviewer'],
          ['operator', 'Operations Specialist', 'operator'],
          ['auditor', 'Read-only Auditor', 'auditor'],
        ].map(([name, title, role]) => ({
          email: `${name}@aurex.local`,
          name: title,
          role,
          password: randomBytes(15).toString('base64url'),
        })),
      },
      null,
      2,
    ),
    { mode: 0o600, flag: 'wx' },
  );
console.log(
  'Local configuration created. Sign-in details: .data/dev-credentials.json (not committed).',
);
