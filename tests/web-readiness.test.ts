import { describe, it, expect, vi } from 'vitest';
import { webConfigurationIssues, webReadiness } from '../apps/web/src/lib/deployment-status.ts';

const configured = {
  NODE_ENV: 'production',
  AUTH_MODE: 'cognito',
  APP_ORIGIN: 'https://web.fixture.invalid',
  API_URL: 'https://api.fixture.invalid',
  DATABASE_URL: 'postgresql://fixture:private-password@db.internal/aurex',
  SESSION_KEY: 'a'.repeat(64),
  COGNITO_CLIENT_ID: 'fixture',
  COGNITO_ISSUER: 'https://identity.fixture.invalid/pool',
  COGNITO_DOMAIN: 'https://identity.fixture.invalid',
};
describe('web deployment readiness', () => {
  it('rejects missing identity configuration before probing dependencies', async () => {
    const database = vi.fn();
    const api = vi.fn();
    const result = await webReadiness({ ...configured, COGNITO_DOMAIN: '' }, { database, api });
    expect(result.status).toBe('not_ready');
    expect(database).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
  });
  it('rejects placeholders and production local authentication', () => {
    expect(
      webConfigurationIssues({ ...configured, API_URL: 'https://REPLACE_API_HOST' }),
    ).toContain('API_URL');
    expect(webConfigurationIssues({ ...configured, AUTH_MODE: 'local' })).toContain('AUTH_MODE');
  });
  it('reports dependency failures without exposing credentials or exception content', async () => {
    const result = await webReadiness(configured, {
      database: async () => {
        throw new Error(configured.DATABASE_URL);
      },
      api: async () => false,
    });
    expect(result.status).toBe('not_ready');
    expect(result.checks).toMatchObject({ database: 'unavailable', api: 'unavailable' });
    expect(JSON.stringify(result)).not.toContain('private-password');
  });
  it('requires both API and database readiness', async () => {
    const result = await webReadiness(configured, {
      database: async () => null,
      api: async () => true,
    });
    expect(result.status).toBe('ready');
  });
});
