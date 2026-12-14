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
  Query,
  Req,
} from '@nestjs/common';
import { database, type Transaction } from '@aurex/db';
import {
  schemas,
  masterKindSchema,
  reviewSchema,
  mutationSchema,
  type MasterKind,
} from '@aurex/contracts';
import { Permit } from './auth.ts';
import { Mutations, parse, type AuthRequest } from './core.ts';
import { z } from 'zod';
export function masterTable(tx: Transaction, kind: MasterKind) {
  // The closed allowlist never accepts a model name from the client.
  const map = {
    departments: tx.department,
    locations: tx.location,
    vendors: tx.vendor,
    products: tx.product,
    customers: tx.customer,
    employees: tx.employee,
  };
  return map[kind] as unknown as {
    findMany: (args: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
    count: (args: Record<string, unknown>) => Promise<number>;
    findFirst: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
    create: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
    updateMany: (args: Record<string, unknown>) => Promise<{ count: number }>;
  };
}
@Controller('masters')
export class MastersController {
  constructor(@Inject(Mutations) private mutations: Mutations) {}
  @Get(':kind') @Permit('masters.read') async list(
    @Param('kind') raw: string,
    @Query() query: Record<string, string>,
    @Req() req: AuthRequest,
  ) {
    const kind = parse(masterKindSchema, raw);
    const { page, search } = parse(
      z.object({
        page: z.coerce.number().int().min(1).max(100000).default(1),
        search: z.string().max(100).default(''),
      }),
      query,
    );
    const model = masterTable(database(), kind);
    const where = {
      orgId: req.actor.orgId,
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      model.findMany({ where, orderBy: { createdAt: 'desc' }, take: 25, skip: (page - 1) * 25 }),
      model.count({ where }),
    ]);
    return { items, total, page, pageSize: 25 };
  }
  @Get(':kind/:id') @Permit('masters.read') async detail(
    @Param('kind') raw: string,
    @Param('id') id: string,
    @Req() req: AuthRequest,
  ) {
    const kind = parse(masterKindSchema, raw);
    parse(z.uuid(), id);
    const item = await masterTable(database(), kind).findFirst({
      where: { id, orgId: req.actor.orgId },
    });
    if (!item) throw new NotFoundException('Record not found.');
    return item;
  }
  @Post(':kind') @Permit('masters.write') async create(
    @Param('kind') raw: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    const kind = parse(masterKindSchema, raw);
    const data = parse(schemas[kind], body);
    return this.mutations.run(
      req.actor,
      key,
      `${kind}.created`,
      data,
      req.requestId,
      async (tx) => {
        if (
          kind === 'employees' &&
          'departmentId' in data &&
          !(await tx.department.findFirst({
            where: { id: data.departmentId, orgId: req.actor.orgId },
          }))
        )
          throw new NotFoundException('Department not found.');
        const item = await masterTable(tx, kind).create({
          data: {
            ...data,
            orgId: req.actor.orgId,
            ...(kind === 'vendors' ? { createdBy: req.actor.id } : {}),
          },
        });
        return { response: item, entityId: String(item.id) };
      },
    );
  }
  @Patch(':kind/:id') @Permit('masters.write') async update(
    @Param('kind') raw: string,
    @Param('id') id: string,
    @Body() rawBody: unknown,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    const kind = parse(masterKindSchema, raw);
    parse(z.uuid(), id);
    const input = parse(
      z.object({ version: z.number().int().positive(), data: z.unknown() }).strict(),
      rawBody,
    );
    const data = parse(schemas[kind], input.data);
    return this.mutations.run(
      req.actor,
      key,
      `${kind}.updated:${id}`,
      input,
      req.requestId,
      async (tx) => {
        const model = masterTable(tx, kind);
        const existing = await model.findFirst({ where: { id, orgId: req.actor.orgId } });
        if (!existing) throw new NotFoundException('Record not found.');
        if (kind === 'vendors' && !['DRAFT', 'REJECTED'].includes(String(existing.status)))
          throw new ConflictException('Only draft or rejected vendors may be edited.');
        if (
          kind === 'employees' &&
          'departmentId' in data &&
          !(await tx.department.findFirst({
            where: { id: data.departmentId, orgId: req.actor.orgId },
          }))
        )
          throw new NotFoundException('Department not found.');
        const result = await model.updateMany({
          where: { id, orgId: req.actor.orgId, version: input.version },
          data: { ...data, version: { increment: 1 } },
        });
        if (!result.count)
          throw new ConflictException('This record changed. Refresh it before saving.');
        return {
          response: await model.findFirst({ where: { id, orgId: req.actor.orgId } }),
          entityId: id,
        };
      },
    );
  }
  @Post('vendors/:id/submit') @Permit('masters.write') async submit(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    parse(z.uuid(), id);
    const input = parse(mutationSchema, body);
    return this.mutations.run(
      req.actor,
      key,
      `vendors.submitted:${id}`,
      input,
      req.requestId,
      async (tx) => {
        const result = await tx.vendor.updateMany({
          where: {
            id,
            orgId: req.actor.orgId,
            version: input.version,
            status: { in: ['DRAFT', 'REJECTED'] },
          },
          data: {
            status: 'SUBMITTED',
            submittedBy: req.actor.id,
            reviewReason: null,
            version: { increment: 1 },
          },
        });
        if (!result.count)
          throw new ConflictException('Vendor is unavailable, changed, or already submitted.');
        return {
          response: await tx.vendor.findFirst({ where: { id, orgId: req.actor.orgId } }),
          entityId: id,
          event: 'vendor.submitted',
        };
      },
    );
  }
  @Post('vendors/:id/review') @Permit('vendors.review') async review(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    parse(z.uuid(), id);
    const input = parse(reviewSchema, body);
    return this.mutations.run(
      req.actor,
      key,
      `vendors.reviewed:${id}`,
      input,
      req.requestId,
      async (tx) => {
        const vendor = await tx.vendor.findFirst({ where: { id, orgId: req.actor.orgId } });
        if (!vendor) throw new NotFoundException('Vendor not found.');
        if (vendor.createdBy === req.actor.id || vendor.submittedBy === req.actor.id)
          throw new ForbiddenException('Another reviewer must review this vendor.');
        const result = await tx.vendor.updateMany({
          where: { id, orgId: req.actor.orgId, version: input.version, status: 'SUBMITTED' },
          data: { status: input.decision, reviewReason: input.reason, version: { increment: 1 } },
        });
        if (!result.count) throw new ConflictException('Vendor changed or is not awaiting review.');
        return {
          response: await tx.vendor.findFirst({ where: { id, orgId: req.actor.orgId } }),
          entityId: id,
          event: 'vendor.reviewed',
        };
      },
    );
  }
}
