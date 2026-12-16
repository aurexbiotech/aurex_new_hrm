import { directorDetailQuerySchema, type DirectorDistributorsResponse } from '@aurex/contracts';
import { requireActor, serverApi } from '@/lib/session';
import { DirectorDistributorsView } from '@/components/director/director-distributors-view';

export const dynamic = 'force-dynamic';

export default async function DirectorDistributorsPage({
  searchParams,
}: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    page?: string;
    search?: string;
  }>;
}) {
  const actor = await requireActor();
  if (!actor.permissions.includes('director.read')) {
    return null;
  }
  const raw = await searchParams;
  const parsed = directorDetailQuerySchema.safeParse({
    preset: raw.preset ?? 'this_month',
    ...(raw.from ? { from: raw.from } : {}),
    ...(raw.to ? { to: raw.to } : {}),
    ...(raw.page ? { page: raw.page } : {}),
    ...(raw.search ? { search: raw.search } : {}),
  });
  const q = parsed.success ? parsed.data : { preset: 'this_month' as const, page: 1, pageSize: 20, search: '' };
  const qs = new URLSearchParams({
    preset: q.preset,
    page: String(q.page),
    pageSize: String(q.pageSize),
  });
  if (q.from) qs.set('from', q.from);
  if (q.to) qs.set('to', q.to);
  if (q.search) qs.set('search', q.search);

  const initialData = await serverApi<DirectorDistributorsResponse>(
    `director/distributors?${qs.toString()}`,
  );
  return <DirectorDistributorsView initialData={initialData} />;
}
