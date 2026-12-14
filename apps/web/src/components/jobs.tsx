'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { mutate } from './api';
export function Jobs({
  jobs,
}: {
  jobs: {
    id: string;
    type: string;
    attempts: number;
    processedAt: string | null;
    lastError: string | null;
    createdAt: string;
  }[];
}) {
  const router = useRouter();
  const [error, setError] = useState('');
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">PLATFORM OPERATIONS</div>
          <h1>Keep background work moving.</h1>
          <p>Review outbox delivery and retry exhausted jobs after fixing their cause.</p>
        </div>
        <button className="button secondary" onClick={() => router.refresh()}>
          Refresh
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      <section className="panel table-panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>Attempts</th>
                <th>Delivery status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>
                    {job.type}
                    <small style={{ display: 'block' }}>{job.id}</small>
                  </td>
                  <td>{job.attempts}</td>
                  <td>
                    <span className={'status ' + (job.processedAt ? 'active' : 'draft')}>
                      {job.processedAt ? 'DELIVERED' : job.attempts >= 5 ? 'EXHAUSTED' : 'PENDING'}
                    </span>
                  </td>
                  <td>
                    {!job.processedAt && job.attempts >= 5 && (
                      <button
                        className="small-button"
                        onClick={async () => {
                          try {
                            await mutate(`jobs/${job.id}/retry`, {});
                            router.refresh();
                          } catch (e) {
                            setError(e instanceof Error ? e.message : 'Retry failed.');
                          }
                        }}
                      >
                        Retry job
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
