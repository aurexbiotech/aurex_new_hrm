import 'reflect-metadata';
import { Controller, Get, Module, Req } from '@nestjs/common';
import { NestFactory, APP_GUARD } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { database } from '@aurex/db';
import { assertRuntime } from '@aurex/domain';
import { moduleRoadmap } from '@aurex/contracts';
import { AccessGuard, AuthController, Identity, Permit, Public } from './auth.ts';
import { ApiErrors, Mutations, requestId, type AuthRequest } from './core.ts';
import { MastersController } from './masters.ts';
import { PurchasingController } from './purchasing.ts';
import { DocumentsController } from './documents.ts';
import { UsersController } from './users.ts';
import { JobsController } from './jobs.ts';
import { DirectorModule } from './director/director.module.ts';
@Controller()
class PlatformController {
  @Public() @Get('health/live') live() {
    return { status: 'ok', service: 'api' };
  }
  @Public() @Get('health/ready') async ready() {
    await database().$queryRaw`SELECT 1`;
    return { status: 'ready', service: 'api' };
  }
  @Get('workspace') @Permit('workspace.read') async workspace(@Req() req: AuthRequest) {
    const db = database();
    const where = { orgId: req.actor.orgId };
    const [vendors, products, customers, departments, orders, notifications] = await Promise.all([
      db.vendor.count({ where }),
      db.product.count({ where }),
      db.customer.count({ where }),
      db.department.count({ where }),
      db.purchaseOrder.count({ where }),
      db.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 6 }),
    ]);
    return {
      organization: await db.organization.findUnique({
        where: { id: req.actor.orgId },
        select: { name: true },
      }),
      counts: { vendors, products, customers, departments, orders },
      notifications,
      roadmap: moduleRoadmap,
    };
  }
  @Get('audit') @Permit('audit.read') audit(@Req() req: AuthRequest) {
    return database().auditEvent.findMany({
      where: { orgId: req.actor.orgId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  @Get('roles') @Permit('users.manage') roles() {
    return database().role.findMany({ select: { code: true, name: true, permissions: true } });
  }
}
@Module({
  imports: [DirectorModule],
  controllers: [
    PlatformController,
    AuthController,
    MastersController,
    PurchasingController,
    DocumentsController,
    UsersController,
    JobsController,
  ],
  providers: [Identity, Mutations, { provide: APP_GUARD, useClass: AccessGuard }],
})
export class AppModule {}
export async function createApp(logging = true) {
  assertRuntime(process.env);
  const app = await NestFactory.create(AppModule, new ExpressAdapter(), {
    logger: logging ? ['error', 'warn', 'log'] : false,
  });
  app.use(helmet());
  app.use(requestId);
  app.use(
    '/api/v1/auth/login',
    rateLimit({
      windowMs: 60_000,
      limit: 8,
      standardHeaders: true,
      legacyHeaders: false,
      message: { message: 'Too many sign-in attempts. Try again in a minute.' },
    }),
  );
  app.useGlobalFilters(new ApiErrors());
  app.setGlobalPrefix('api/v1');
  if (process.env.NODE_ENV !== 'production') {
    const spec = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('AUREX platform API')
        .setVersion('0.1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('docs', app, spec);
  }
  app.enableShutdownHooks();
  await app.init();
  return app;
}
