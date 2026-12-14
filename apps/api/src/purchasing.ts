import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { database, Prisma } from '@aurex/db';
import { purchaseSchema, receiveSchema, mutationSchema } from '@aurex/contracts';
import { z } from 'zod';
import { Permit } from './auth.ts';
import { Mutations, parse, type AuthRequest } from './core.ts';
@Controller()
export class PurchasingController {
  constructor(@Inject(Mutations) private mutations: Mutations) {}
  @Get('purchase-orders') @Permit('masters.read') async list(@Req() req: AuthRequest) {
    return database().purchaseOrder.findMany({
      where: { orgId: req.actor.orgId },
      include: { lines: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Post('purchase-orders') @Permit('purchases.write') async create(
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    const input = parse(purchaseSchema, body);
    if (input.lines.some((x) => new Prisma.Decimal(x.quantity).lte(0)))
      throw new BadRequestException('Purchase quantities must be positive.');
    return this.mutations.run(
      req.actor,
      key,
      'purchases.created',
      input,
      req.requestId,
      async (tx) => {
        const [vendor, location, products] = await Promise.all([
          tx.vendor.findFirst({
            where: { id: input.vendorId, orgId: req.actor.orgId, status: 'APPROVED' },
          }),
          tx.location.findFirst({ where: { id: input.locationId, orgId: req.actor.orgId } }),
          tx.product.count({
            where: {
              id: { in: [...new Set(input.lines.map((x) => x.productId))] },
              orgId: req.actor.orgId,
            },
          }),
        ]);
        if (!vendor || !location || products !== new Set(input.lines.map((x) => x.productId)).size)
          throw new BadRequestException(
            'Use an approved vendor and products/location in your organization.',
          );
        const number = await tx.numberSequence.upsert({
          where: { orgId_kind: { orgId: req.actor.orgId, kind: 'PO' } },
          update: { value: { increment: 1 } },
          create: { orgId: req.actor.orgId, kind: 'PO', value: 1 },
        });
        const order = await tx.purchaseOrder.create({
          data: {
            orgId: req.actor.orgId,
            vendorId: input.vendorId,
            locationId: input.locationId,
            currency: input.currency,
            notes: input.notes,
            createdBy: req.actor.id,
            number: `PO-${String(number.value).padStart(6, '0')}`,
            lines: { create: input.lines },
          },
          include: { lines: true },
        });
        return { response: order, entityId: order.id };
      },
    );
  }
  @Post('purchase-orders/:id/approve') @Permit('purchases.approve') async approve(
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
      `purchases.approved:${id}`,
      input,
      req.requestId,
      async (tx) => {
        const order = await tx.purchaseOrder.findFirst({ where: { id, orgId: req.actor.orgId } });
        if (!order) throw new NotFoundException('Purchase order not found.');
        if (order.createdBy === req.actor.id)
          throw new ForbiddenException('Another approver must approve this order.');
        if (
          !(await tx.vendor.findFirst({
            where: { id: order.vendorId, orgId: req.actor.orgId, status: 'APPROVED' },
          }))
        )
          throw new ConflictException('Vendor is no longer approved.');
        const result = await tx.purchaseOrder.updateMany({
          where: { id, orgId: req.actor.orgId, version: input.version, status: 'DRAFT' },
          data: { status: 'APPROVED', approvedBy: req.actor.id, version: { increment: 1 } },
        });
        if (!result.count) throw new ConflictException('Order changed or is not a draft.');
        return {
          response: await tx.purchaseOrder.findUnique({ where: { id }, include: { lines: true } }),
          entityId: id,
        };
      },
    );
  }
  @Post('purchase-orders/:id/receive') @Permit('inventory.write') async receive(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    parse(z.uuid(), id);
    const input = parse(receiveSchema, body);
    if (new Set(input.lines.map((x) => x.lineId)).size !== input.lines.length)
      throw new BadRequestException('Each order line may appear only once per receipt.');
    return this.mutations.run(
      req.actor,
      key,
      `purchases.received:${id}`,
      input,
      req.requestId,
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id=${id}::uuid AND "orgId"=${req.actor.orgId}::uuid FOR UPDATE`;
        const order = await tx.purchaseOrder.findFirst({
          where: { id, orgId: req.actor.orgId },
          include: { lines: true },
        });
        if (!order) throw new NotFoundException('Order not found.');
        if (!['APPROVED', 'PART_RECEIVED'].includes(order.status))
          throw new ConflictException('Order is not open for receiving.');
        for (const receipt of input.lines) {
          const line = order.lines.find((x) => x.id === receipt.lineId);
          if (!line) throw new BadRequestException('Receipt contains an unknown order line.');
          const qty = new Prisma.Decimal(receipt.quantity);
          if (qty.lte(0) || line.received.add(qty).gt(line.quantity))
            throw new ConflictException('Receipt quantity exceeds the remaining order quantity.');
          const product = await tx.product.findFirstOrThrow({
            where: { id: line.productId, orgId: req.actor.orgId },
          });
          if (
            product.tracking === 'SERIAL' &&
            (!qty.isInteger() ||
              qty.toNumber() !== receipt.serials.length ||
              new Set(receipt.serials).size !== receipt.serials.length)
          )
            throw new BadRequestException(
              'Provide one unique serial number for each instrument received.',
            );
          if (product.tracking !== 'SERIAL' && receipt.serials.length)
            throw new BadRequestException('This product does not use serial tracking.');
          if (product.tracking === 'BATCH' && !receipt.batch)
            throw new BadRequestException('A batch/lot number is required.');
          if (
            product.expiryManaged &&
            (!receipt.expiry || receipt.expiry < new Date().toISOString().slice(0, 10))
          )
            throw new BadRequestException('Provide an unexpired batch expiry date.');
          const base = {
            orgId: req.actor.orgId,
            productId: product.id,
            locationId: order.locationId,
            reference: order.number,
            actorId: req.actor.id,
            batch: receipt.batch || null,
            expiry: receipt.expiry ? new Date(receipt.expiry + 'T00:00:00Z') : null,
          };
          if (product.tracking === 'SERIAL')
            for (const serial of receipt.serials) {
              const movement = await tx.stockMovement.create({
                data: { ...base, quantity: 1, serial },
              });
              await tx.stockSerial.create({
                data: {
                  orgId: req.actor.orgId,
                  productId: product.id,
                  serial,
                  movementId: movement.id,
                },
              });
            }
          else await tx.stockMovement.create({ data: { ...base, quantity: qty } });
          await tx.purchaseLine.update({
            where: { id: line.id },
            data: { received: { increment: qty } },
          });
        }
        const lines = await tx.purchaseLine.findMany({ where: { orderId: id } });
        const complete = lines.every((x) => x.received.equals(x.quantity));
        const updated = await tx.purchaseOrder.update({
          where: { id },
          data: { status: complete ? 'RECEIVED' : 'PART_RECEIVED', version: { increment: 1 } },
          include: { lines: true },
        });
        return { response: updated, entityId: id, event: 'goods.received' };
      },
    );
  }
  @Get('inventory') @Permit('masters.read') async inventory(@Req() req: AuthRequest) {
    const movements = await database().stockMovement.findMany({
      where: { orgId: req.actor.orgId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const balances = await database().stockMovement.groupBy({
      by: ['productId', 'locationId'],
      where: { orgId: req.actor.orgId },
      _sum: { quantity: true },
    });
    return { balances, movements };
  }
}
