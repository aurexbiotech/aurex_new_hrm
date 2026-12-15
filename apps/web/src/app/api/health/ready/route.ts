import { database } from '@aurex/db';
import { webReadiness } from '@/lib/deployment-status';
import { apiFetch } from '@/lib/api-fetch';

export const dynamic = 'force-dynamic';
export async function GET() {
  const result = await webReadiness(process.env, {
    // Confirms the session table exists and the web identity has read access.
    database: () => database().webSession.findFirst({ select: { id: true } }),
    api: async () => {
      const response = await apiFetch('health/ready', {
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return false;
      const body = await response.json();
      return body.service === 'api' && body.status === 'ready';
    },
  });
  return Response.json(result, {
    status: result.status === 'ready' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
