'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Building2,
  Package,
  Users,
  MapPin,
  ShoppingBag,
  Boxes,
  FileText,
  ShieldCheck,
  Route,
  LogOut,
  ChevronRight,
} from 'lucide-react';
import type { Actor } from '@aurex/contracts';
const items = [
  ['/', 'Overview', LayoutDashboard],
  ['/director', 'Director Dashboard', ShieldCheck],
  ['/directory/vendors', 'Vendors', Building2],
  ['/directory/products', 'Product catalog', Package],
  ['/directory/customers', 'Customers', Users],
  ['/directory/departments', 'Departments', Building2],
  ['/directory/employees', 'People', Users],
  ['/directory/locations', 'Locations', MapPin],
  ['/purchasing', 'Purchasing', ShoppingBag],
  ['/inventory', 'Inventory', Boxes],
  ['/documents', 'Documents', FileText],
  ['/audit', 'Audit trail', ShieldCheck],
  ['/roadmap', 'Development phases', Route],
  ['/users', 'Account access', Users],
  ['/jobs', 'Background jobs', Route],
] as const;
export function Shell({ actor, children }: { actor: Actor; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="wordmark">
          <span className="brand-icon">A</span>AUREX<span className="brand-dot">®</span>
        </Link>
        <div className="org-label">OPERATIONS WORKSPACE</div>
        <nav aria-label="Main navigation">
          {items
            .filter(
              ([url]) =>
                (url !== '/director' || actor.permissions.includes('director.read')) &&
                (url !== '/audit' || actor.permissions.includes('audit.read')) &&
                (!['/users', '/jobs'].includes(url) || actor.permissions.includes('users.manage')),
            )
            .map(([url, label, Icon]) => (
              <Link key={url} href={url} className={'nav-link ' + (path === url ? 'active' : '')}>
                <Icon size={17} />
                {label}
                {path === url && <ChevronRight size={14} className="nav-chevron" />}
              </Link>
            ))}
        </nav>
        <div className="sidebar-footer">
          <div className="avatar">{actor.name.charAt(0)}</div>
          <div>
            <strong>{actor.name}</strong>
            <small>{actor.roles.join(', ')}</small>
          </div>
          <button
            className="icon-button"
            aria-label="Sign out"
            onClick={async () => {
              await fetch('/api/auth/logout', { method: 'POST' });
              router.push('/login');
              router.refresh();
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <span>
            Workspace <ChevronRight size={13} />{' '}
            <b>{items.find((x) => x[0] === path)?.[1] ?? 'Records'}</b>
          </span>
          <span className="workspace-state">
            <i />
            Private workspace
          </span>
          <button
            className="icon-button mobile-signout"
            aria-label="Sign out"
            onClick={async () => {
              await fetch('/api/auth/logout', { method: 'POST' });
              router.push('/login');
              router.refresh();
            }}
          >
            <LogOut size={16} />
          </button>
        </header>
        <main>{children}</main>
        <footer className="main-footer">
          AUREX Management System <span>One workspace. Connected operations.</span>
        </footer>
      </div>
    </div>
  );
}
