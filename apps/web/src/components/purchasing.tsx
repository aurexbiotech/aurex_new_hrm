'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, ShoppingBag, X } from 'lucide-react';
import type { Actor } from '@aurex/contracts';
import { mutate } from './api';
type Master = {
  id: string;
  name: string;
  status?: string;
  sku?: string;
  tracking?: string;
  expiryManaged?: boolean;
};
type Line = {
  id: string;
  productId: string;
  quantity: string;
  received: string;
  unitPrice: string;
};
export type Order = {
  id: string;
  number: string;
  status: string;
  version: number;
  vendorId: string;
  locationId: string;
  createdBy: string;
  lines: Line[];
  createdAt: string;
};
export function Purchasing({
  orders,
  vendors,
  products,
  locations,
  actor,
}: {
  orders: Order[];
  vendors: Master[];
  products: Master[];
  locations: Master[];
  actor: Actor;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [receiving, setReceiving] = useState<Order | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const execute = async (path: string, body: unknown) => {
    setBusy(true);
    setError('');
    try {
      await mutate(path, body);
      setAdding(false);
      setReceiving(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">PROCUREMENT & RECEIVING</div>
          <h1>Purchase with a clear trail.</h1>
          <p>Approved partners, controlled orders and traceable stock receipts.</p>
        </div>
        {actor.permissions.includes('purchases.write') && (
          <button className="button primary" onClick={() => setAdding(true)}>
            <Plus size={16} /> New purchase order
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {orders.length ? (
        <div className="list-stack">
          {orders.map((order) => (
            <section className="panel" key={order.id}>
              <div className="order-head">
                <div>
                  <h2>{order.number}</h2>
                  <small>
                    {vendors.find((v) => v.id === order.vendorId)?.name ?? 'Vendor'} ·{' '}
                    {locations.find((l) => l.id === order.locationId)?.name ?? 'Location'}
                  </small>
                </div>
                <span className={'status ' + order.status.toLowerCase()}>
                  {order.status.replaceAll('_', ' ')}
                </span>
              </div>
              <div className="order-lines">
                {order.lines.map((line) => (
                  <div className="order-line" key={line.id}>
                    <strong>
                      {products.find((p) => p.id === line.productId)?.name ?? 'Product'}
                    </strong>
                    <span>
                      {line.received} / {line.quantity} received · ₹{line.unitPrice} per unit
                    </span>
                  </div>
                ))}
              </div>
              <div className="order-actions">
                {order.status === 'DRAFT' &&
                  actor.permissions.includes('purchases.approve') &&
                  order.createdBy !== actor.id && (
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        void execute(`purchase-orders/${order.id}/approve`, {
                          version: order.version,
                        })
                      }
                    >
                      Approve order
                    </button>
                  )}
                {['APPROVED', 'PART_RECEIVED'].includes(order.status) &&
                  actor.permissions.includes('inventory.write') && (
                    <button className="button primary" onClick={() => setReceiving(order)}>
                      Receive goods
                    </button>
                  )}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <section className="panel">
          <div className="empty-state">
            <ShoppingBag size={32} />
            <h3>Your first purchase starts here.</h3>
            <p>Approve a vendor, add products and set up a location before creating an order.</p>
          </div>
        </section>
      )}
      {adding && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="po-title">
            <div className="modal-heading">
              <h2 id="po-title">Create purchase order</h2>
              <button className="icon-button" aria-label="Close" onClick={() => setAdding(false)}>
                <X size={20} />
              </button>
            </div>
            <p className="muted">
              Start with one product line. More lines are supported by the API.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void execute('purchase-orders', {
                  vendorId: f.get('vendorId'),
                  locationId: f.get('locationId'),
                  currency: 'INR',
                  notes: f.get('notes'),
                  lines: [
                    {
                      productId: f.get('productId'),
                      quantity: f.get('quantity'),
                      unitPrice: f.get('unitPrice'),
                    },
                  ],
                });
              }}
            >
              <div className="form-grid">
                <label>
                  Approved vendor
                  <select name="vendorId" required>
                    <option value="">Select vendor</option>
                    {vendors
                      .filter((v) => v.status === 'APPROVED')
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Receiving location
                  <select name="locationId" required>
                    <option value="">Select location</option>
                    {locations.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Product
                  <select name="productId" required>
                    <option value="">Select product</option>
                    {products.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Quantity
                  <input name="quantity" type="number" step="0.001" min="0.001" required />
                </label>
                <label>
                  Unit price (INR)
                  <input name="unitPrice" type="number" step="0.01" min="0" required />
                </label>
                <label>
                  Notes
                  <input name="notes" />
                </label>
              </div>
              {error && <p className="error">{error}</p>}
              <div className="modal-actions">
                <button type="button" className="button secondary" onClick={() => setAdding(false)}>
                  Cancel
                </button>
                <button className="button primary" disabled={busy}>
                  Create order
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {receiving && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="receive-title"
          >
            <div className="modal-heading">
              <h2 id="receive-title">Receive {receiving.number}</h2>
              <button className="icon-button" aria-label="Close" onClick={() => setReceiving(null)}>
                <X size={20} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const lines = receiving.lines
                  .filter((l) => Number(f.get(l.id + ':qty')) > 0)
                  .map((l) => ({
                    lineId: l.id,
                    quantity: f.get(l.id + ':qty'),
                    serials: String(f.get(l.id + ':serials') ?? '')
                      .split('\n')
                      .map((x) => x.trim())
                      .filter(Boolean),
                    batch: String(f.get(l.id + ':batch') ?? ''),
                    ...(f.get(l.id + ':expiry') ? { expiry: f.get(l.id + ':expiry') } : {}),
                  }));
                void execute(`purchase-orders/${receiving.id}/receive`, { lines });
              }}
            >
              {receiving.lines
                .filter((l) => Number(l.quantity) > Number(l.received))
                .map((l) => {
                  const p = products.find((p) => p.id === l.productId);
                  return (
                    <div className="receipt-line" key={l.id}>
                      <h3>{p?.name}</h3>
                      <label>
                        Accepted quantity
                        <input
                          type="number"
                          name={l.id + ':qty'}
                          step="0.001"
                          min="0"
                          max={Number(l.quantity) - Number(l.received)}
                          defaultValue={Number(l.quantity) - Number(l.received)}
                        />
                      </label>
                      {p?.tracking === 'SERIAL' && (
                        <label>
                          Serial numbers (one per line)
                          <textarea name={l.id + ':serials'} required />
                        </label>
                      )}
                      {p?.tracking === 'BATCH' && (
                        <label>
                          Batch / lot number
                          <input name={l.id + ':batch'} required />
                        </label>
                      )}
                      {p?.expiryManaged && (
                        <label>
                          Expiry date
                          <input name={l.id + ':expiry'} type="date" required />
                        </label>
                      )}
                    </div>
                  );
                })}
              {error && <p className="error">{error}</p>}
              <div className="modal-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setReceiving(null)}
                >
                  Cancel
                </button>
                <button className="button primary" disabled={busy}>
                  Post goods receipt
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
