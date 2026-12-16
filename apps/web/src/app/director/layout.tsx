import type { ReactNode } from 'react';
import { requireActor } from '@/lib/session';
import { DirectorShell } from '@/components/director/director-shell';
import { ErrorState } from '@/components/director/states';
import './director.css';

export const dynamic = 'force-dynamic';

export default async function DirectorLayout({ children }: { children: ReactNode }) {
  const actor = await requireActor();
  if (!actor.permissions.includes('director.read')) {
    return (
      <main style={{ maxWidth: 640, margin: '80px auto', padding: '0 20px' }}>
        <section className="panel">
          <ErrorState
            title="Director access required"
            message="Your account does not hold the Director permission (director.read). Ask an authorized administrator to assign the Director role if required."
          />
        </section>
      </main>
    );
  }

  return <DirectorShell actor={actor}>{children}</DirectorShell>;
}
