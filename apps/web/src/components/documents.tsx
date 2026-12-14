'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload, RefreshCw } from 'lucide-react';
export function Documents({
  items,
  writable,
}: {
  items: { id: string; filename: string; size: number; status: string; scanError?: string }[];
  writable: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">PRIVATE FILES</div>
          <h1>Your documents, protected.</h1>
          <p>Files become available only after the malware scanner approves them.</p>
        </div>
        <button className="button secondary" onClick={() => router.refresh()}>
          <RefreshCw size={14} />
          Refresh status
        </button>
      </div>
      {writable && (
        <form
          className="upload-area"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              const data = new FormData(e.currentTarget);
              const response = await fetch('/api/v1/documents', {
                method: 'POST',
                headers: { 'Idempotency-Key': crypto.randomUUID() },
                body: data,
              });
              const body = await response.json();
              if (!response.ok) throw new Error(body.message ?? 'Upload failed.');
              router.refresh();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Upload failed.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Upload a document
            <input type="file" name="file" accept="application/pdf,image/png,image/jpeg" required />
          </label>
          <p>PDF, PNG or JPEG · maximum 5 MB · visible only to your account</p>
          <button className="button primary" disabled={busy}>
            <Upload size={15} />
            {busy ? 'Uploading...' : 'Upload for scanning'}
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section className="panel table-panel">
        <div className="table-toolbar">
          <h2>
            My documents <span className="count">{items.length}</span>
          </h2>
        </div>
        {items.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Size</th>
                  <th>Status</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d.id}>
                    <td>
                      {d.filename}
                      {d.scanError && (
                        <p className="muted" style={{ fontSize: 10, marginBottom: 0 }}>
                          {d.scanError}
                        </p>
                      )}
                    </td>
                    <td>{(d.size / 1024).toFixed(1)} KB</td>
                    <td>
                      <span className={'status ' + d.status.toLowerCase()}>
                        {d.status.replaceAll('_', ' ')}
                      </span>
                    </td>
                    <td>
                      {d.status === 'CLEAN' ? (
                        <a className="text-link" href={`/api/v1/documents/${d.id}/download`}>
                          Download
                        </a>
                      ) : (
                        <span className="muted">Download blocked</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <h3>No documents yet.</h3>
            <p>Upload your first file to keep it securely connected to your account.</p>
          </div>
        )}
      </section>
    </>
  );
}
