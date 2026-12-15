import {
  Body,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Post,
  Req,
  SetMetadata,
  UnauthorizedException,
  type CanActivate,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import { database } from '@aurex/db';
import {
  hashPassword,
  verifyPassword,
  passwordLoginEnabled,
  passwordTokenConfig,
} from '@aurex/domain';
import { loginSchema, type Actor, type Permission } from '@aurex/contracts';
import { parse, type AuthRequest } from './core.ts';
export const Public = () => SetMetadata('public', true);
export const Permit = (permission: Permission) => SetMetadata('permission', permission);
const fallbackHash = hashPassword('never-a-valid-development-password');
@Injectable()
export class Identity {
  private jwks =
    process.env.AUTH_MODE === 'cognito' && process.env.COGNITO_ISSUER
      ? createRemoteJWKSet(new URL(process.env.COGNITO_ISSUER + '/.well-known/jwks.json'))
      : undefined;
  async authenticate(token: string): Promise<Actor> {
    try {
      let subject: string;
      let version: unknown;
      if (process.env.AUTH_MODE === 'cognito') {
        if (!this.jwks) throw new Error('Missing Cognito config');
        const { payload } = await jwtVerify(token, this.jwks, {
          issuer: process.env.COGNITO_ISSUER,
          algorithms: ['RS256'],
        });
        if (
          payload.token_use !== 'access' ||
          payload.client_id !== process.env.COGNITO_CLIENT_ID ||
          !payload.sub
        )
          throw new Error('Invalid access token');
        subject = payload.sub;
      } else {
        if (!passwordLoginEnabled(process.env)) throw new Error('Password auth unavailable');
        const config = passwordTokenConfig(process.env);
        const { payload } = await jwtVerify(token, new TextEncoder().encode(config.secret), {
          issuer: config.issuer,
          audience: 'aurex-api',
          algorithms: ['HS256'],
        });
        if (!payload.sub) throw new Error('Missing subject');
        subject = payload.sub;
        version = payload.version;
      }
      const user = await database().user.findFirst({
        where:
          process.env.AUTH_MODE === 'cognito'
            ? { subject, active: true }
            : { id: subject, active: true },
        include: { roles: { include: { role: true } } },
      });
      if (!user) throw new Error('Inactive account');
      if (process.env.AUTH_MODE === 'password' && version !== user.version)
        throw new Error('Account credentials or permissions changed');
      return {
        id: user.id,
        orgId: user.orgId,
        name: user.name,
        email: user.email,
        roles: user.roles.map((x) => x.role.code),
        permissions: [
          ...new Set(
            user.roles.flatMap((x) =>
              Array.isArray(x.role.permissions)
                ? x.role.permissions.filter((p): p is string => typeof p === 'string')
                : [],
            ),
          ),
        ],
      };
    } catch {
      throw new UnauthorizedException('Your session expired or this account is unavailable.');
    }
  }
  async login(input: unknown) {
    if (!passwordLoginEnabled(process.env))
      throw new ForbiddenException('Use the configured identity provider.');
    const data = parse(loginSchema, input);
    const user = await database().user.findUnique({ where: { email: data.email.toLowerCase() } });
    const valid = verifyPassword(data.password, user?.passwordHash ?? fallbackHash);
    if (
      !user?.active ||
      !valid ||
      (process.env.AUTH_MODE === 'password' && data.password.length < 14)
    )
      throw new UnauthorizedException('Email or password is incorrect.');
    const config = passwordTokenConfig(process.env);
    const accessToken = await new SignJWT({ version: user.version })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuer(config.issuer)
      .setAudience('aurex-api')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(config.secret));
    return { accessToken, expiresIn: 900 };
  }
}
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private reflector: Reflector,
    @Inject(Identity) private identity: Identity,
  ) {}
  async canActivate(context: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride<boolean>('public', [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Sign in to continue.');
    req.actor = await this.identity.authenticate(header.slice(7));
    const permission = this.reflector.getAllAndOverride<Permission>('permission', [
      context.getHandler(),
      context.getClass(),
    ]);
    if (permission && !req.actor.permissions.includes(permission))
      throw new ForbiddenException('You do not have permission for this action.');
    return true;
  }
}
@Controller()
export class AuthController {
  constructor(@Inject(Identity) private identity: Identity) {}
  @Public() @Post('auth/login') login(@Body() body: unknown) {
    return this.identity.login(body);
  }
  @Get('me') me(@Req() req: AuthRequest) {
    return req.actor;
  }
}
