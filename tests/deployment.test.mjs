import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const fixture = {
  NODE_ENV: 'production',
  AUTH_MODE: 'cognito',
  SESSION_KEY: 'a'.repeat(64),
  DATABASE_URL: 'mysql://fixture:fixture@db.internal:3306/aurex',
  APP_ORIGIN: 'https://web.fixture.invalid',
  API_URL: 'https://api.fixture.invalid',
  COGNITO_ISSUER: 'https://identity.fixture.invalid/pool',
  COGNITO_CLIENT_ID: 'fixture',
  COGNITO_DOMAIN: 'https://identity.fixture.invalid',
  AWS_REGION: 'ap-south-1',
  QUEUE_MODE: 'sqs',
  STORAGE_MODE: 's3',
  S3_QUARANTINE_BUCKET: 'fixture-quarantine',
  S3_CLEAN_BUCKET: 'fixture-clean',
  SQS_QUEUE_URL: 'https://queue.fixture.invalid/jobs',
  CLAMAV_HOST: 'scanner.internal',
  API_HOST: '0.0.0.0',
  API_PORT: '4000',
};
function check(service, overrides = {}) {
  return spawnSync(process.execPath, ['scripts/check-deployment.mjs', service], {
    env: { ...process.env, ...fixture, ...overrides },
    encoding: 'utf8',
  });
}
test('each service accepts a complete production configuration', () => {
  for (const service of ['web', 'api', 'worker']) assert.equal(check(service).status, 0);
});
test('missing configuration is rejected without printing secrets', () => {
  const result = check('web', { SESSION_KEY: '', API_URL: '' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /SESSION_KEY/);
  assert.match(result.stderr, /API_URL/);
  assert.ok(!result.stderr.includes(fixture.DATABASE_URL));
});
test('production rejects local authentication and unfinished templates', () => {
  assert.equal(check('web', { AUTH_MODE: 'local' }).status, 1);
  assert.equal(check('api', { S3_CLEAN_BUCKET: 'REPLACE_CLEAN_BUCKET' }).status, 1);
});
test('web does not require worker settings but validates its origin', () => {
  assert.equal(check('web', { SQS_QUEUE_URL: '', CLAMAV_HOST: '' }).status, 0);
  assert.equal(check('web', { APP_ORIGIN: 'https://web.fixture.invalid/' }).status, 1);
});

test('production migration refuses missing configuration before running Prisma', () => {
  for (const overrides of [{ NODE_ENV: 'development' }, { DATABASE_URL: '' }]) {
    const result = spawnSync(process.execPath, ['scripts/deploy-database.mjs'], {
      env: { ...process.env, ...fixture, ...overrides },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.ok(!result.stdout.includes('Datasource'));
    assert.ok(!result.stderr.includes(fixture.DATABASE_URL));
  }
});

test('managed Hostinger needs no external API or Cognito but requires independent cron authentication', () => {
  const managed = {
    DEPLOYMENT_PROFILE: 'hostinger',
    AUTH_MODE: 'password',
    API_URL: '',
    COGNITO_DOMAIN: '',
    COGNITO_ISSUER: '',
    COGNITO_CLIENT_ID: '',
    JWT_SECRET: 'b'.repeat(64),
    CRON_SECRET: 'c'.repeat(64),
    STORAGE_MODE: 'local',
    QUEUE_MODE: 'database',
    DATA_DIR: process.cwd(),
    UPLOADS_ENABLED: 'false',
    CLAMAV_HOST: '',
    API_HOST: '',
    API_PORT: '',
  };
  for (const service of ['web', 'api', 'worker']) assert.equal(check(service, managed).status, 0);
  assert.equal(check('web', { ...managed, CRON_SECRET: '' }).status, 1);
  assert.equal(check('web', { ...managed, CRON_SECRET: fixture.SESSION_KEY }).status, 1);
});
