import { timingSafeEqual, createHash } from 'node:crypto';
import { runScheduledJobs } from '@aurex/worker';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  const hash = (value: string) => createHash('sha256').update(value).digest();
  if (!secret || !timingSafeEqual(hash(secret), hash(token)))
    return Response.json({ message: 'Unauthorized' }, { status: 401 });
  try {
    return Response.json(await runScheduledJobs(), { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json(
      { message: 'Scheduled processing is temporarily unavailable.' },
      { status: 503 },
    );
  }
}
