'use client';
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <section className="panel">
      <h1>We couldn’t open this page.</h1>
      <p className="muted">
        {error.message.includes('permission')
          ? 'Your account does not have access to this page.'
          : 'The workspace service may be unavailable. Try again shortly.'}
      </p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
