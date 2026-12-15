import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import type { Actor, Permission } from '@aurex/contracts';
import { isAbsolute } from 'node:path';
export function can(actor: Actor, permission: Permission) {
  return actor.permissions.includes(permission);
}
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function verifyPassword(password: string, hash: string) {
  const [salt, stored] = hash.split(':');
  if (!salt || !stored) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(stored, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
export function seal(value: string, key: string) {
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error('SESSION_KEY must be a 32-byte hex key.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
export function unseal(value: string, key: string) {
  const data = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}
export function assertRuntime(env: NodeJS.ProcessEnv) {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required. Run pnpm run setup.');
  if (!env.SESSION_KEY || !/^[a-f0-9]{64}$/i.test(env.SESSION_KEY))
    throw new Error('Valid SESSION_KEY is required.');
  if (!['local', 'password', 'cognito'].includes(env.AUTH_MODE ?? ''))
    throw new Error('AUTH_MODE must be local, password or cognito.');
  if (env.NODE_ENV === 'production' && env.AUTH_MODE === 'local')
    throw new Error('Local authentication is forbidden in production.');
  if (env.AUTH_MODE === 'password') {
    if (!['single-node', 'hostinger'].includes(env.DEPLOYMENT_PROFILE ?? ''))
      throw new Error('Password authentication requires a supported deployment profile.');
    if (!/^[a-f0-9]{64}$/i.test(env.JWT_SECRET ?? ''))
      throw new Error('JWT_SECRET must be a 32-byte hex key.');
    if (env.JWT_SECRET === env.SESSION_KEY)
      throw new Error('JWT_SECRET and SESSION_KEY must be independent.');
  }
  if (env.AUTH_MODE === 'local' && (!env.LOCAL_JWT_SECRET || env.LOCAL_JWT_SECRET.length < 32))
    throw new Error('Local JWT secret must have at least 32 characters.');
  if (env.AUTH_MODE === 'cognito' && (!env.COGNITO_ISSUER || !env.COGNITO_CLIENT_ID))
    throw new Error('Cognito issuer and client ID are required.');
  if (env.NODE_ENV === 'production') {
    if (!env.APP_ORIGIN?.startsWith('https://'))
      throw new Error('Production APP_ORIGIN must use HTTPS.');
    if (env.DEPLOYMENT_PROFILE === 'hostinger') {
      if (
        !/^[a-f0-9]{64}$/i.test(env.CRON_SECRET ?? '') ||
        [env.SESSION_KEY, env.JWT_SECRET].includes(env.CRON_SECRET)
      )
        throw new Error('CRON_SECRET must be an independent 32-byte hex key.');
      if (
        env.AUTH_MODE !== 'password' ||
        env.STORAGE_MODE !== 'local' ||
        env.QUEUE_MODE !== 'database'
      )
        throw new Error(
          'Hostinger requires password authentication, local private storage and a database queue.',
        );
      if (!env.DATA_DIR || !isAbsolute(env.DATA_DIR))
        throw new Error('An absolute private DATA_DIR is required.');
      if (env.UPLOADS_ENABLED !== 'false' && !env.CLAMAV_HOST)
        throw new Error('Configure a scanner before enabling uploads.');
      return;
    }
    if (env.DEPLOYMENT_PROFILE === 'single-node') {
      if (
        env.AUTH_MODE !== 'password' ||
        env.STORAGE_MODE !== 'local' ||
        env.QUEUE_MODE !== 'database'
      )
        throw new Error(
          'Single-node production requires password auth, local storage and database queue.',
        );
      if (!env.DATA_DIR || !isAbsolute(env.DATA_DIR) || !env.CLAMAV_HOST)
        throw new Error('Single-node production requires an absolute DATA_DIR and a scanner host.');
      return;
    }
    if (env.AUTH_MODE !== 'cognito') throw new Error('AWS production requires Cognito.');
    if (env.STORAGE_MODE !== 's3' || env.QUEUE_MODE !== 'sqs')
      throw new Error('Production requires S3 and SQS.');
    for (const key of ['S3_QUARANTINE_BUCKET', 'S3_CLEAN_BUCKET', 'SQS_QUEUE_URL', 'CLAMAV_HOST'])
      if (!env[key]) throw new Error(`${key} is required in production.`);
  }
}

export function passwordLoginEnabled(env: NodeJS.ProcessEnv) {
  return (
    (env.AUTH_MODE === 'local' && env.NODE_ENV !== 'production') ||
    (env.AUTH_MODE === 'password' &&
      ['single-node', 'hostinger'].includes(env.DEPLOYMENT_PROFILE ?? ''))
  );
}

export function passwordTokenConfig(env: NodeJS.ProcessEnv) {
  return env.AUTH_MODE === 'password'
    ? { issuer: 'aurex-password', secret: env.JWT_SECRET }
    : { issuer: 'aurex-local', secret: env.LOCAL_JWT_SECRET };
}
