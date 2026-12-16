'use client';

import { ErrorState } from '@/components/director/states';

export default function DirectorError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <section className="dir-panel">
      <ErrorState
        title="Could not load Director Dashboard"
        message={
          error.message.includes('permission')
            ? 'Your account does not have permission to view the Director Dashboard.'
            : 'The analytics service is temporarily unavailable. Please try again.'
        }
        onRetry={reset}
      />
    </section>
  );
}
