import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { database } from '@aurex/db';
import { hashPassword } from '@aurex/domain';
import { Permit } from './auth.ts';
import { Mutations, parse, type AuthRequest } from './core.ts';
const fields = {
  name: z.string().trim().min(2).max(120),
  roles: z
    .array(z.enum(['admin', 'reviewer', 'operator', 'auditor']))
    .min(1)
    .max(4),
  active: z.boolean(),
};
const createSchema = z
  .object({
    ...fields,
    email: z.email().max(254),
    subject: z.string().trim().min(1).max(200).optional(),
    password: z.string().min(14).max(200).optional(),
  })
  .strict();
const editSchema = z.object({ ...fields, version: z.number().int().positive() }).strict();
const selected = {
  id: true,
  name: true,
  email: true,
  active: true,
  version: true,
  createdAt: true,
  roles: { select: { role: { select: { code: true, name: true } } } },
} as const;
@Controller('users')
export class UsersController {
  constructor(@Inject(Mutations) private mutations: Mutations) {}
  @Get() @Permit('users.manage') list(@Req() req: AuthRequest) {
    return database().user.findMany({
      where: { orgId: req.actor.orgId },
      select: selected,
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }
  @Post() @Permit('users.manage') async create(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    const data = parse(createSchema, body);
    if (process.env.AUTH_MODE === 'cognito' && !data.subject)
      throw new ConflictException(
        'Provision the Cognito account and provide its verified subject first.',
      );
    if (['local', 'password'].includes(process.env.AUTH_MODE ?? '') && !data.password)
      throw new ConflictException('A temporary password of at least 14 characters is required.');
    return this.mutations.run(req.actor, key, 'users.created', data, req.requestId, async (tx) => {
      const roles = await tx.role.findMany({ where: { code: { in: [...new Set(data.roles)] } } });
      if (roles.length !== new Set(data.roles).size) throw new ConflictException('Unknown role.');
      const user = await tx.user.create({
        data: {
          orgId: req.actor.orgId,
          email: data.email.toLowerCase(),
          name: data.name,
          subject: data.subject,
          active: data.active,
          passwordHash: data.password ? hashPassword(data.password) : null,
          roles: { create: roles.map((role) => ({ roleId: role.id })) },
        },
        select: selected,
      });
      return { response: user, entityId: user.id };
    });
  }
  @Patch(':id') @Permit('users.manage') async edit(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    parse(z.uuid(), id);
    const data = parse(editSchema, body);
    return this.mutations.run(
      req.actor,
      key,
      `users.updated:${id}`,
      data,
      req.requestId,
      async (tx) => {
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${req.actor.orgId + ':administrators'},0))`;
        const user = await tx.user.findFirst({ where: { id, orgId: req.actor.orgId } });
        if (!user) throw new NotFoundException('User not found.');
        if (id === req.actor.id && (!data.active || !data.roles.includes('admin')))
          throw new ForbiddenException('You cannot disable your own administrator access.');
        const roles = await tx.role.findMany({ where: { code: { in: [...new Set(data.roles)] } } });
        const updated = await tx.user.updateMany({
          where: { id, orgId: req.actor.orgId, version: data.version },
          data: { name: data.name, active: data.active, version: { increment: 1 } },
        });
        if (!updated.count) throw new ConflictException('Account changed. Refresh and try again.');
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({
          data: roles.map((role) => ({ userId: id, roleId: role.id })),
        });
        // Removing a role or disabling a user invalidates every web session that has been associated with that account.
        await tx.webSession.deleteMany({ where: { userId: id } });
        return {
          response: await tx.user.findFirst({
            where: { id, orgId: req.actor.orgId },
            select: selected,
          }),
          entityId: id,
        };
      },
    );
  }
}
