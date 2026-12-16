'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Network,
  TrendingUp,
  Wrench,
  Landmark,
  Boxes,
  Briefcase,
  FolderKanban,
  Building2,
  Layers,
  FileBarChart2,
  Settings,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import type { Actor } from '@aurex/contracts';

type NavEntry = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: 'Pending' | 'Partial';
  visible: boolean;
};

export function DirectorSidebar({
  actor,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
}: {
  actor: Actor;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const canMasters = actor.permissions.includes('masters.read');
  const settingsHref = actor.permissions.includes('users.manage')
    ? '/users'
    : actor.permissions.includes('audit.read')
      ? '/audit'
      : '/documents';

  const navItems: NavEntry[] = [
    { href: '/director', label: 'Overview', icon: LayoutDashboard, visible: true },
    { href: '/director#employees', label: 'Employees', icon: Users, badge: 'Partial', visible: true },
    {
      href: '/director#distributors',
      label: 'Distributors',
      icon: Network,
      badge: 'Partial',
      visible: true,
    },
    { href: '/director#sales', label: 'Sales', icon: TrendingUp, badge: 'Pending', visible: true },
    { href: '/director#service', label: 'Service', icon: Wrench, badge: 'Pending', visible: true },
    { href: '/director#finance', label: 'Finance', icon: Landmark, badge: 'Partial', visible: true },
    { href: '/director#inventory', label: 'Inventory', icon: Boxes, visible: true },
    {
      href: '/director#planned-modules',
      label: 'Investors',
      icon: Briefcase,
      badge: 'Pending',
      visible: true,
    },
    {
      href: '/director#planned-modules',
      label: 'Projects',
      icon: FolderKanban,
      badge: 'Pending',
      visible: true,
    },
    { href: '/directory/vendors', label: 'Vendors', icon: Building2, visible: canMasters },
    { href: '/directory/departments', label: 'Departments', icon: Layers, visible: canMasters },
    {
      href: '/director#planned-modules',
      label: 'Reports',
      icon: FileBarChart2,
      badge: 'Pending',
      visible: true,
    },
    { href: settingsHref, label: 'Settings', icon: Settings, visible: true },
  ];

  const signOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="dir-sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`dir-sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
        aria-label="Director navigation"
      >
        <div className="dir-sidebar-brand">
          <Link href="/director" className="wordmark" onClick={onCloseMobile}>
            <span className="brand-icon">A</span>
            {!collapsed && (
              <span>
                AUREX<span className="brand-dot">®</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            className="dir-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
          <button
            type="button"
            className="dir-mobile-close"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

        {!collapsed && <div className="dir-sidebar-label">DIRECTOR DASHBOARD</div>}

        <nav className="dir-nav">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const Icon = item.icon;
              const isOverview = item.href === '/director' && pathname === '/director';
              const isActive =
                isOverview || (item.href !== '/director' && !item.href.includes('#') && pathname === item.href);
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`dir-nav-link ${isActive ? 'active' : ''}`}
                  title={collapsed ? item.label : undefined}
                  onClick={onCloseMobile}
                >
                  <Icon size={17} />
                  {!collapsed && (
                    <>
                      <span className="dir-nav-text">{item.label}</span>
                      {item.badge && (
                        <span className={`dir-nav-badge ${item.badge.toLowerCase()}`}>
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </Link>
              );
            })}
        </nav>

        <div className="dir-sidebar-bottom">
          <Link
            href="/"
            className="dir-workspace-switch"
            title={collapsed ? 'Operations Workspace' : undefined}
            onClick={onCloseMobile}
          >
            <ArrowLeft size={15} />
            {!collapsed && <span>Operations workspace</span>}
          </Link>

          <div className="dir-sidebar-profile">
            <div className="avatar" aria-hidden="true">
              {actor.name.charAt(0)}
            </div>
            {!collapsed && (
              <div className="dir-profile-meta">
                <strong>{actor.name}</strong>
                <small>Role: Director</small>
              </div>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="Sign out"
              title="Sign out"
              onClick={signOut}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

export function DirectorMobileMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="dir-mobile-trigger"
      onClick={onClick}
      aria-label="Open Director navigation"
    >
      <Menu size={18} />
    </button>
  );
}
