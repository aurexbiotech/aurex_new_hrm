import { createDb, lock, Prisma } from './index.ts';
import { hashPassword, assertRuntime } from '@aurex/domain';
import { operationalPermissions, loginSchema } from '@aurex/contracts';

assertRuntime(process.env);
if (
  process.env.NODE_ENV !== 'production' ||
  !['single-node', 'hostinger'].includes(process.env.DEPLOYMENT_PROFILE ?? '')
)
  throw new Error('Administrator bootstrap requires a production password deployment profile.');
const input = loginSchema.safeParse({
  email: process.env.ADMIN_EMAIL,
  password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
});
if (!input.success || input.data.password.length < 14)
  throw new Error('Provide ADMIN_EMAIL and a BOOTSTRAP_ADMIN_PASSWORD of at least 14 characters.');
const db = createDb();
try {
  await db.$transaction(async (tx) => {
    await lock(tx, 'aurex:initial-admin');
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
      await tx.role.upsert({
        where: { code },
        update: {},
        create: { code, name, permissions: [...allowed] },
      });
    // New built-in roles must also be installed on existing deployments. Keep
    // existing role permissions, account assignments and passwords unchanged.
    if (await tx.user.count()) {
      console.log(
        'Built-in roles verified; administrator bootstrap skipped: accounts already exist.',
      );
      return;
    }
    const org = await tx.organization.create({
      data: { name: process.env.ORGANIZATION_NAME || 'AUREX' },
    });
    const role = await tx.role.findUniqueOrThrow({ where: { code: 'admin' } });
    await tx.user.create({
      data: {
        orgId: org.id,
        name: 'AUREX Administrator',
        email: input.data.email.toLowerCase(),
        passwordHash: hashPassword(input.data.password),
        roles: { create: { roleId: role.id } },
      },
    });
    console.log(
      'Initial production administrator created. No demonstration accounts or business data inserted.',
    );
  });
} finally {
  await db.$disconnect();
}
