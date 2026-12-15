import { describe, it, expect } from 'vitest';
import {
  assertRuntime,
  passwordLoginEnabled,
  passwordTokenConfig,
} from '../packages/domain/src/index.ts';
import { webConfigurationIssues } from '../apps/web/src/lib/deployment-status.ts';
import { resolve } from 'node:path';

const fixture = {
  NODE_ENV: 'production',
  DEPLOYMENT_PROFILE: 'single-node',
  AUTH_MODE: 'password',
  DATABASE_URL: 'postgresql://fixture:fixture@postgres/aurex',
  SESSION_KEY: 'a'.repeat(64),
  JWT_SECRET: 'b'.repeat(64),
  APP_ORIGIN: 'https://vps.fixture.invalid',
  API_URL: 'http://api:4000',
  STORAGE_MODE: 'local',
  QUEUE_MODE: 'database',
  DATA_DIR: resolve('.data/fixture'),
  CLAMAV_HOST: 'scanner',
};
describe('single-node production policy', () => {
  it('supports production password authentication without cloud identity settings', () => {
    expect(() => assertRuntime(fixture)).not.toThrow();
    expect(passwordLoginEnabled(fixture)).toBe(true);
    expect(webConfigurationIssues(fixture)).toEqual([]);
    expect(passwordTokenConfig(fixture).issuer).toBe('aurex-password');
  });
  it('does not enable development auth or password auth outside the selected profile', () => {
    expect(() => assertRuntime({ ...fixture, AUTH_MODE: 'local' })).toThrow(/forbidden/);
    expect(() => assertRuntime({ ...fixture, DEPLOYMENT_PROFILE: undefined })).toThrow(
      /single-node/,
    );
    expect(passwordLoginEnabled({ ...fixture, DEPLOYMENT_PROFILE: undefined })).toBe(false);
  });
  it('requires independent signing keys, persistent storage, HTTPS and a scanner', () => {
    for (const changes of [
      { JWT_SECRET: fixture.SESSION_KEY },
      { JWT_SECRET: 'short' },
      { DATA_DIR: 'relative-data' },
      { APP_ORIGIN: 'http://insecure.invalid' },
      { CLAMAV_HOST: '' },
      { QUEUE_MODE: 'sqs' },
    ])
      expect(() => assertRuntime({ ...fixture, ...changes })).toThrow();
  });
});
