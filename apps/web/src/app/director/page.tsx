import { directorQuerySchema, type DirectorShellSummary } from '@aurex/contracts';
import { requireActor, serverApi } from '@/lib/session';
import { DirectorDashboardView } from '@/components/director/director-dashboard-view';

export const dynamic = 'force-dynamic';

export default async function DirectorPage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string }>;
}) {
  const actor = await requireActor();
  if (!actor.permissions.includes('director.read')) {
    return null;
  }
  const raw = await searchParams;
  const parsed = directorQuerySchema.safeParse({
    preset: raw.preset ?? 'this_month',
    ...(raw.from ? { from: raw.from } : {}),
    ...(raw.to ? { to: raw.to } : {}),
  });
  const query = parsed.success ? parsed.data : { preset: 'this_month' as const };
  const qs = new URLSearchParams({ preset: query.preset });
  if (query.from) qs.set('from', query.from);
  if (query.to) qs.set('to', query.to);

  const summary = await serverApi<DirectorShellSummary>(`director/overview?${qs.toString()}`);
  return <DirectorDashboardView initialSummary={summary} />;
}
