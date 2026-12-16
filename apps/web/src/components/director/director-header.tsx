'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, RefreshCw, ShieldCheck } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { Actor, DirectorShellSummary } from '@aurex/contracts';
import { formatISTDate } from '@/lib/format';
import { DateRangeFilter } from './date-range-filter';
import { DirectorMobileMenuButton } from './director-sidebar';

export function DirectorHeader({
  actor,
  onOpenMobileMenu,
}: {
  actor: Actor;
  onOpenMobileMenu: () => void;
}) {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const { data: notifData, refetch } = useQuery({
    queryKey: ['director-header-notifications'],
    queryFn: async ({ signal }) => {
      const res = await fetch('/api/v1/director/overview?preset=this_month', {
        cache: 'no-store',
        signal,
      });
      if (!res.ok) return null;
      return (await res.json()) as DirectorShellSummary;
    },
    staleTime: 30_000,
  });

  const alertCount = notifData?.alerts.length ?? 0;

  const handleRefresh = () => {
    setRefreshing(true);
    router.refresh();
    void refetch().finally(() => {
      setTimeout(() => setRefreshing(false), 350);
    });
  };

  return (
    <header className="dir-header">
      <div className="dir-header-left">
        <DirectorMobileMenuButton onClick={onOpenMobileMenu} />
        <div>
          <div className="dir-header-eyebrow">
            EXECUTIVE OVERVIEW · {formatISTDate()}
          </div>
          <div className="dir-header-title-row">
            <h1>Director Dashboard</h1>
            <span className="dir-role-chip">
              <ShieldCheck size={13} />
              Director
            </span>
          </div>
          <p className="dir-header-welcome">
            Welcome back, {actor.name.split(' ')[0]}. Live organizational summary across active AUREX modules.
          </p>
        </div>
      </div>

      <div className="dir-header-controls">
        <Suspense fallback={<div className="dir-date-skeleton">This month</div>}>
          <DateRangeFilter />
        </Suspense>

        <button
          type="button"
          className="dir-header-btn"
          onClick={handleRefresh}
          aria-label="Refresh dashboard"
          title="Refresh dashboard"
        >
          <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
          <span>Refresh</span>
        </button>

        <div className="dir-notif-wrap">
          <button
            type="button"
            className="dir-header-btn dir-notif-btn"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Business alerts and notifications"
            aria-expanded={notifOpen}
          >
            <Bell size={15} />
            {alertCount > 0 && <span className="dir-notif-count">{alertCount}</span>}
          </button>

          {notifOpen && (
            <div className="dir-notif-popover" role="region" aria-label="Notifications">
              <div className="dir-notif-pop-head">
                <strong>Alerts &amp; Updates</strong>
                <Link href="/director#business-alerts" onClick={() => setNotifOpen(false)}>
                  View all
                </Link>
              </div>
              {notifData?.alerts.length ? (
                <ul className="dir-notif-pop-list">
                  {notifData.alerts.slice(0, 4).map((a) => (
                    <li key={a.id}>
                      <Link href={a.href} onClick={() => setNotifOpen(false)}>
                        <span className={`dir-pop-dot ${a.severity}`} />
                        <div>
                          <strong>{a.title}</strong>
                          <small>{a.detail}</small>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="dir-notif-empty">No urgent operational alerts right now.</p>
              )}
            </div>
          )}
        </div>

        <div className="dir-header-profile" title={actor.email}>
          <div className="dir-header-avatar">{actor.name.charAt(0)}</div>
          <div className="dir-header-profile-text">
            <strong>{actor.name}</strong>
            <small>Director</small>
          </div>
        </div>
      </div>
    </header>
  );
}
