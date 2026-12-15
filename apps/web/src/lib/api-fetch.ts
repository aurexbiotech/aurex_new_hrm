import 'server-only';
export async function apiFetch(path: string, options: RequestInit = {}) {
  if (process.env.DEPLOYMENT_PROFILE === 'hostinger') {
    const { dispatch } = await import('@aurex/api');
    return dispatch(`/api/v1/${path}`, options);
  }
  return fetch(`${process.env.API_URL}/api/v1/${path}`, { ...options, cache: 'no-store' });
}
