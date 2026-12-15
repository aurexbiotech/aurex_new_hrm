import { requireActor, serverApi } from '@/lib/session';
import { Documents } from '@/components/documents';
export default async function DocumentsPage() {
  const [actor, items] = await Promise.all([requireActor(), serverApi<any>('documents')]);
  return (
    <>
      <Documents
        items={items}
        writable={
          actor.permissions.includes('documents.write') && process.env.UPLOADS_ENABLED !== 'false'
        }
      />
      {process.env.UPLOADS_ENABLED === 'false' && (
        <p className="muted">
          Document uploads will be available after file scanning is configured.
        </p>
      )}
    </>
  );
}
