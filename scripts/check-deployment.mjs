import { assertRuntime } from '../packages/domain/src/index.ts';

// Intentionally do not load the workstation's development .env.
// Use platform variables or node --env-file=<service.env> for a preflight.
const service = process.argv[2];
if (!['web', 'api', 'worker'].includes(service)) {
  console.error('Usage: pnpm check:deploy web|api|worker');
  process.exit(1);
}
const env = process.env;
const errors = [];
function required(key) {
  const value = env[key];
  if (!value || /REPLACE_|CHANGE_ME|GENERATE_/i.test(value)) {
    errors.push(`${key} is missing or contains a template placeholder.`);
  }
}
function url(key, protocols) {
  required(key);
  try {
    if (!protocols.includes(new URL(env[key]).protocol)) throw new Error();
  } catch {
    errors.push(`${key} must be a valid ${protocols.join('/')} URL.`);
  }
}
if (Number(process.versions.node.split('.')[0]) !== 24) errors.push('Node.js 24.x is required.');
if (env.NODE_ENV !== 'production') errors.push('NODE_ENV must be production.');
const singleNode = ['single-node', 'hostinger'].includes(env.DEPLOYMENT_PROFILE ?? '');
const hostinger = env.DEPLOYMENT_PROFILE === 'hostinger';
if (env.AUTH_MODE !== (singleNode ? 'password' : 'cognito'))
  errors.push(singleNode ? 'AUTH_MODE must be password.' : 'AUTH_MODE must be cognito.');
required('SESSION_KEY');
if (!/^[a-f0-9]{64}$/i.test(env.SESSION_KEY ?? '')) {
  errors.push('SESSION_KEY must contain exactly 64 hexadecimal characters.');
}
url('DATABASE_URL', ['mysql:']);
url('APP_ORIGIN', ['https:']);
try {
  if (new URL(env.APP_ORIGIN).origin !== env.APP_ORIGIN) {
    errors.push('APP_ORIGIN must be an origin without a path or trailing slash.');
  }
} catch {}
if (!singleNode) {
  url('COGNITO_ISSUER', ['https:']);
  required('COGNITO_CLIENT_ID');
}
if (service === 'web') {
  if (!hostinger) url('API_URL', ['https:', 'http:']);
  if (hostinger) {
    try {
      assertRuntime(env);
    } catch (error) {
      errors.push(error.message);
    }
  }
  if (!singleNode) url('COGNITO_DOMAIN', ['https:']);
} else {
  for (const key of singleNode
    ? [
        'JWT_SECRET',
        'DATA_DIR',
        ...(hostinger && env.UPLOADS_ENABLED === 'false' ? [] : ['CLAMAV_HOST']),
      ]
    : ['AWS_REGION', 'S3_QUARANTINE_BUCKET', 'S3_CLEAN_BUCKET', 'SQS_QUEUE_URL', 'CLAMAV_HOST'])
    required(key);
  if (!singleNode) url('SQS_QUEUE_URL', ['https:']);
  try {
    assertRuntime(env);
  } catch (error) {
    errors.push(error.message);
  }
  if (service === 'api' && !hostinger) {
    required('API_HOST');
    const port = Number(env.API_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      errors.push('API_PORT must be from 1 to 65535.');
  }
}
if (errors.length) {
  console.error(`Deployment configuration failed (${service}):`);
  for (const error of new Set(errors)) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`PASS ${service} production environment structure. Secret values were not printed.`);
  console.log(
    'This does not verify network access, database migrations, identity provisioning, or cloud permissions.',
  );
}
