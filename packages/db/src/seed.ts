import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createDb } from './index.ts';
import { hashPassword } from '@aurex/domain';
import { operationalPermissions } from '@aurex/contracts';
if (process.env.NODE_ENV === 'production')
  throw new Error('Development seed is forbidden in production.');
const db = createDb();
try {
  const credentials = JSON.parse(
    await readFile(resolve(process.env.DATA_DIR ?? '.data', 'dev-credentials.json'), 'utf8'),
  ) as { users: { email: string; password: string; name: string; role: string }[] };
  const org = await db.organization.upsert({
    where: { id: '11111111-1111-4111-8111-111111111111' },
    update: {},
    create: { id: '11111111-1111-4111-8111-111111111111', name: 'AUREX' },
  });
  const configs = [
    ['admin', 'Administrator', [...operationalPermissions]],
    [
      'reviewer',
      'Operations manager',
      operationalPermissions.filter((p) => p !== 'users.manage'),
    ],
    [
      'operator',
      'Operations specialist',
      operationalPermissions.filter(
        (p) => !['users.manage', 'vendors.review', 'purchases.approve', 'audit.read'].includes(p),
      ),
    ],
    ['auditor', 'Auditor', ['workspace.read', 'masters.read', 'audit.read', 'documents.read']],
    [
      'director',
      'Director',
      ['director.read', 'workspace.read', 'masters.read', 'audit.read', 'documents.read'],
    ],
  ] as const;
  for (const [code, name, allowed] of configs)
    await db.role.upsert({
      where: { code },
      update: { permissions: [...allowed] },
      create: { code, name, permissions: [...allowed] },
    });
  for (const c of credentials.users) {
    const user = await db.user.upsert({
      where: { email: c.email },
      update: {},
      create: {
        orgId: org.id,
        email: c.email,
        name: c.name,
        passwordHash: hashPassword(c.password),
      },
    });
    const role = await db.role.findUniqueOrThrow({ where: { code: c.role } });
    await db.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
    });
  }
  console.log('Development organization and four role accounts are ready.');
} finally {
  await db.$disconnect();
}
