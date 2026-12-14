import { serverApi } from '@/lib/session';
import Link from 'next/link';
export default async function Inventory() {
  const [stock, products, locations] = await Promise.all([
    serverApi<any>('inventory'),
    serverApi<any>('masters/products'),
    serverApi<any>('masters/locations'),
  ]);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">STOCK & TRACEABILITY</div>
          <h1>Know what’s on hand.</h1>
          <p>Posted receipts create stock. Every unit remains linked to its purchase.</p>
        </div>
        <Link href="/purchasing" className="button primary">
          Receive a purchase
        </Link>
      </div>
      <section className="panel table-panel">
        <div className="table-toolbar">
          <h2>Stock balances</h2>
        </div>
        {stock.balances.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Location</th>
                  <th>On hand</th>
                </tr>
              </thead>
              <tbody>
                {stock.balances.map((s: any) => (
                  <tr key={s.productId + s.locationId}>
                    <td>
                      {products.items.find((p: any) => p.id === s.productId)?.name ?? s.productId}
                    </td>
                    <td>
                      {locations.items.find((p: any) => p.id === s.locationId)?.name ??
                        s.locationId}
                    </td>
                    <td>{s._sum.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <h3>No stock movements yet.</h3>
            <p>Post a receipt against an approved purchase order to see your first balance.</p>
          </div>
        )}
      </section>
      <section className="panel table-panel" style={{ marginTop: 24 }}>
        <div className="table-toolbar">
          <h2>Recent movements</h2>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Quantity</th>
                <th>Serial / batch</th>
                <th>Recorded</th>
              </tr>
            </thead>
            <tbody>
              {stock.movements.map((m: any) => (
                <tr key={m.id}>
                  <td>{m.reference}</td>
                  <td>{m.quantity}</td>
                  <td>{m.serial ?? m.batch ?? '—'}</td>
                  <td>
                    {new Date(m.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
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
