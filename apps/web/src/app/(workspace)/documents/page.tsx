import { requireActor, serverApi } from '@/lib/session';
import { Documents } from '@/components/documents';
export default async function DocumentsPage() {
  const [actor, items] = await Promise.all([requireActor(), serverApi<any>('documents')]);
  return <Documents items={items} writable={actor.permissions.includes('documents.write')} />;
}
