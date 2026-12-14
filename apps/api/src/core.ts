import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Injectable,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { Prisma, database, type Transaction } from '@aurex/db';
import { digest } from '@aurex/domain';
import type { Actor } from '@aurex/contracts';
import type { z } from 'zod';
export type AuthRequest = Request & { actor: Actor; requestId: string };
export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Check the submitted fields.',
      fieldErrors: result.error.flatten().fieldErrors,
    });
  return result.data;
}
export function requestId(req: Request, res: Response, next: () => void) {
  (req as AuthRequest).requestId = randomUUID();
  res.setHeader('X-Request-Id', (req as AuthRequest).requestId);
  next();
}
@Catch()
export class ApiErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<AuthRequest>();
    let status = 500;
    let body: Record<string, unknown> = {
      code: 'INTERNAL_ERROR',
      message: 'The request could not be completed.',
    };
    if (error instanceof HttpException) {
      status = error.getStatus();
      const value = error.getResponse();
      body = typeof value === 'string' ? { message: value } : (value as Record<string, unknown>);
    } else if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2003', 'P2025', 'P2034'].includes(error.code)
    ) {
      status = 409;
      body = {
        code: 'RECORD_CONFLICT',
        message: 'This record conflicts with existing data or changed during your request.',
      };
    }
    if (status === 500)
      console.error(
        JSON.stringify({
          level: 'error',
          requestId: req.requestId,
          error: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
    res.status(status).json({ ...body, statusCode: status, requestId: req.requestId });
  }
}
@Injectable()
export class Mutations {
  async run(
    actor: Actor,
    key: unknown,
    scope: string,
    body: unknown,
    reqId: string,
    work: (tx: Transaction) => Promise<{ response: unknown; entityId: string; event?: string }>,
  ) {
    if (typeof key !== 'string' || !/^[-a-zA-Z0-9_:]{16,128}$/.test(key))
      throw new BadRequestException('A 16-128 character Idempotency-Key is required.');
    const hash = digest(JSON.stringify({ scope, body }));
    const db = database();
    return db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${actor.orgId + ':' + actor.id + ':' + key},0))`;
        const existing = await tx.idempotencyKey.findUnique({
          where: { orgId_actorId_key: { orgId: actor.orgId, actorId: actor.id, key } },
        });
        if (existing) {
          if (existing.requestHash !== hash)
            throw new ConflictException(
              'Idempotency key was already used for a different request.',
            );
          return existing.response;
        }
        const result = await work(tx);
        const response = JSON.parse(JSON.stringify(result.response)) as Prisma.InputJsonValue;
        await tx.auditEvent.create({
          data: {
            orgId: actor.orgId,
            actorId: actor.id,
            action: scope,
            entityType: scope.split('.')[0]!,
            entityId: result.entityId,
            requestId: reqId,
            details: { fields: typeof body === 'object' && body ? Object.keys(body) : [] },
          },
        });
        await tx.outboxEvent.create({
          data: {
            orgId: actor.orgId,
            type: result.event ?? 'record.changed',
            payload: { entityId: result.entityId, action: scope, actorId: actor.id },
          },
        });
        await tx.idempotencyKey.create({
          data: { orgId: actor.orgId, actorId: actor.id, key, requestHash: hash, response },
        });
        return response;
      },
      { timeout: 15000 },
    );
  }
}
