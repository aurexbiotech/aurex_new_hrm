import { serverApi } from '@/lib/session';
export default async function Audit() {
  const events = await serverApi<any[]>('audit');
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ACCOUNTABILITY & HISTORY</div>
          <h1>A clear record of every change.</h1>
          <p>Business writes and their audit events are committed together.</p>
        </div>
        <span className="pill">Latest 100 events</span>
      </div>
      <section className="panel table-panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Action</th>
                <th>Record</th>
                <th>Request ID</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td>{e.action}</td>
                  <td>
                    {e.entityType}
                    <small style={{ display: 'block' }}>{e.entityId}</small>
                  </td>
                  <td>{e.requestId}</td>
                  <td>
                    {new Date(e.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!events.length && (
          <div className="empty-state">
            <h3>Your audit trail starts with the first change.</h3>
          </div>
        )}
      </section>
    </>
  );
}
