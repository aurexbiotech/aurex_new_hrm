import {
  ConflictException,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { database } from '@aurex/db';
import { Permit } from './auth.ts';
import { Mutations, parse, type AuthRequest } from './core.ts';
@Controller('jobs')
export class JobsController {
  constructor(@Inject(Mutations) private mutations: Mutations) {}
  @Get() @Permit('users.manage') list(@Req() req: AuthRequest) {
    return database().outboxEvent.findMany({
      where: { orgId: req.actor.orgId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        type: true,
        attempts: true,
        availableAt: true,
        processedAt: true,
        lastError: true,
        createdAt: true,
      },
    });
  }
  @Post(':id/retry') @Permit('users.manage') retry(
    @Param('id') id: string,
    @Headers('idempotency-key') key: string,
    @Req() req: AuthRequest,
  ) {
    parse(z.uuid(), id);
    return this.mutations.run(
      req.actor,
      key,
      `jobs.retried:${id}`,
      {},
      req.requestId,
      async (tx) => {
        const result = await tx.outboxEvent.updateMany({
          where: { id, orgId: req.actor.orgId, processedAt: null, attempts: { gte: 5 } },
          data: { attempts: 0, availableAt: new Date(), lastError: null },
        });
        if (!result.count)
          throw new ConflictException('Only exhausted, unprocessed jobs may be retried.');
        return { response: { ok: true }, entityId: id };
      },
    );
  }
}
