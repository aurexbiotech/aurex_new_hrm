export function webConfigurationIssues(env: NodeJS.ProcessEnv): string[] {
  const issues: string[] = [];
  const required = (key: string) => {
    const value = env[key];
    if (!value || /REPLACE_|CHANGE_ME|GENERATE_|<[^>]+>/i.test(value)) issues.push(key);
  };
  const url = (key: string, protocols: string[]) => {
    required(key);
    try {
      if (!protocols.includes(new URL(env[key]!).protocol)) issues.push(key);
    } catch {
      issues.push(key);
    }
  };
  url('DATABASE_URL', ['mysql:']);
  url('APP_ORIGIN', env.NODE_ENV === 'production' ? ['https:'] : ['http:', 'https:']);
  try {
    if (new URL(env.APP_ORIGIN!).origin !== env.APP_ORIGIN) issues.push('APP_ORIGIN');
  } catch {}
  if (env.DEPLOYMENT_PROFILE !== 'hostinger') url('API_URL', ['http:', 'https:']);
  required('SESSION_KEY');
  if (!/^[a-f0-9]{64}$/i.test(env.SESSION_KEY ?? '')) issues.push('SESSION_KEY');
  if (env.AUTH_MODE === 'cognito') {
    url('COGNITO_DOMAIN', ['https:']);
    url('COGNITO_ISSUER', ['https:']);
    required('COGNITO_CLIENT_ID');
  } else if (env.AUTH_MODE === 'password') {
    if (!['single-node', 'hostinger'].includes(env.DEPLOYMENT_PROFILE ?? ''))
      issues.push('DEPLOYMENT_PROFILE');
  } else if (env.AUTH_MODE !== 'local' || env.NODE_ENV === 'production') {
    issues.push('AUTH_MODE');
  }
  return [...new Set(issues)];
}

export async function webReadiness(
  env: NodeJS.ProcessEnv,
  probes: { database: () => Promise<unknown>; api: () => Promise<boolean> },
) {
  const configured = webConfigurationIssues(env).length === 0;
  if (!configured) {
    return {
      status: 'not_ready',
      service: 'web',
      checks: {
        configuration: 'not_configured',
        database: 'not_checked',
        api: 'not_checked',
      },
    };
  }
  const [database, api] = await Promise.allSettled([
    Promise.resolve().then(probes.database),
    Promise.resolve().then(probes.api),
  ]);
  const databaseOk = database.status === 'fulfilled';
  const apiOk = api.status === 'fulfilled' && api.value;
  return {
    status: databaseOk && apiOk ? 'ready' : 'not_ready',
    service: 'web',
    checks: {
      configuration: 'ok',
      database: databaseOk ? 'ok' : 'unavailable',
      api: apiOk ? 'ok' : 'unavailable',
    },
  };
}
