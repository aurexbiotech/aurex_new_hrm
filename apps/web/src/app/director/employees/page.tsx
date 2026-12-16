import { directorDetailQuerySchema, type DirectorEmployeesResponse } from '@aurex/contracts';
import { requireActor, serverApi } from '@/lib/session';
import { DirectorEmployeesView } from '@/components/director/director-employees-view';

export const dynamic = 'force-dynamic';

export default async function DirectorEmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    page?: string;
    search?: string;
    departmentId?: string;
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
    ...(raw.departmentId ? { departmentId: raw.departmentId } : {}),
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
  if (q.departmentId) qs.set('departmentId', q.departmentId);

  const initialData = await serverApi<DirectorEmployeesResponse>(`director/employees?${qs.toString()}`);
  return <DirectorEmployeesView initialData={initialData} />;
}
