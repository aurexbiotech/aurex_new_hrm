import Link from 'next/link';
import {
  ArrowUpRight,
  Building2,
  Package,
  Users,
  ShoppingBag,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { requireActor, serverApi } from '@/lib/session';
type Workspace = {
  organization: { name: string };
  counts: {
    vendors: number;
    products: number;
    customers: number;
    departments: number;
    orders: number;
  };
  notifications: { id: string; message: string; createdAt: string }[];
};
export default async function Overview() {
  const [actor, data] = await Promise.all([requireActor(), serverApi<Workspace>('workspace')]);
  const cards = [
    ['Vendors', data.counts.vendors, Building2, '/directory/vendors'],
    ['Catalog products', data.counts.products, Package, '/directory/products'],
    ['Customers', data.counts.customers, Users, '/directory/customers'],
    ['Purchase orders', data.counts.orders, ShoppingBag, '/purchasing'],
  ] as const;
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR OPERATIONS, CONNECTED</div>
          <h1>Welcome back, {actor.name.split(' ')[0]}.</h1>
          <p>A clear view of the records that keep {data.organization.name} moving.</p>
        </div>
        <span className="pill">
          <i />
          Workspace overview
        </span>
      </div>
      <div className="stats-grid">
        {cards.map(([title, count, Icon, url]) => (
          <Link className="stat-card" href={url} key={title}>
            <div>
              <span>{title}</span>
              <Icon size={18} />
            </div>
            <strong>{count.toLocaleString()}</strong>
            <small>
              View records <ArrowUpRight size={13} />
            </small>
          </Link>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">START WITH THE FOUNDATIONS</span>
              <h2>Keep your business connected.</h2>
            </div>
            <span className="round-icon">
              <ArrowUpRight size={20} />
            </span>
          </div>
          <p className="muted">
            Set up your shared records, then move from approved partners to purchase orders and
            traceable stock.
          </p>
          <div className="steps-list">
            {[
              [
                '01',
                'Register your partners',
                'Create vendor records and submit them for independent review.',
                '/directory/vendors',
              ],
              [
                '02',
                'Organize your catalog',
                'Add instruments, spare parts and reagents with the right tracking.',
                '/directory/products',
              ],
              [
                '03',
                'Receive with confidence',
                'Record approved purchase receipts and follow every stock movement.',
                '/purchasing',
              ],
            ].map(([no, title, desc, url]) => (
              <Link href={url!} className="step-row" key={no}>
                <span>{no}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{desc}</p>
                </div>
                <ArrowRight size={17} />
              </Link>
            ))}
          </div>
        </section>
        <section className="panel activity-panel">
          <div className="eyebrow">LATEST UPDATES</div>
          <h2>Workspace activity</h2>
          {data.notifications.length ? (
            data.notifications.map((n) => (
              <div className="activity" key={n.id}>
                <span className="activity-dot" />
                <div>
                  <strong>{n.message}</strong>
                  <small>
                    {new Date(n.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </small>
                </div>
              </div>
            ))
          ) : (
            <div className="empty-state compact">
              <CheckCircle2 size={28} />
              <h3>A fresh start.</h3>
              <p>Your team’s activity will appear here as records are created and reviewed.</p>
            </div>
          )}
          <Link href="/roadmap" className="text-link">
            View development phases <ArrowRight size={14} />
          </Link>
        </section>
      </div>
    </>
  );
}
