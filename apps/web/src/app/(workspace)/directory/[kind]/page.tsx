import { notFound } from 'next/navigation';
import { masterKindSchema } from '@aurex/contracts';
import { serverApi, requireActor } from '@/lib/session';
import { Directory } from '@/components/directory';
export default async function DirectoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams: Promise<{ page?: string; search?: string }>;
}) {
  const parsed = masterKindSchema.safeParse((await params).kind);
  if (!parsed.success) notFound();
  const kind = parsed.data;
  const query = await searchParams;
  const search = new URLSearchParams({ page: query.page ?? '1', search: query.search ?? '' });
  const [data, actor, departments] = await Promise.all([
    serverApi<any>(`masters/${kind}?${search}`),
    requireActor(),
    kind === 'employees' ? serverApi<any>('masters/departments') : Promise.resolve({ items: [] }),
  ]);
  return <Directory kind={kind} data={data} actor={actor} departments={departments.items} />;
}
