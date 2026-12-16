'use client';

import Link from 'next/link';
import { AlertTriangle, AlertCircle, Info, ChevronRight } from 'lucide-react';
import type { DirectorAlertItem } from '@aurex/contracts';
import { EmptyState } from './states';

export function BusinessAlert({ alerts }: { alerts: DirectorAlertItem[] }) {
  if (!alerts.length) {
    return (
      <EmptyState
        title="No active alerts"
        description="Pending approvals, unreviewed vendors, and batch expiry alerts will appear here when action is needed."
      />
    );
  }

  return (
    <ul className="dir-alert-list">
      {alerts.map((alert) => {
        const Icon =
          alert.severity === 'critical'
            ? AlertCircle
            : alert.severity === 'warning'
              ? AlertTriangle
              : Info;
        return (
          <li key={alert.id} className={`dir-alert-item severity-${alert.severity}`}>
            <div className="dir-alert-icon">
              <Icon size={17} />
            </div>
            <div className="dir-alert-body">
              <div className="dir-alert-meta">
                <span className="dir-alert-category">{alert.category}</span>
                {typeof alert.count === 'number' && (
                  <span className="dir-alert-count">{alert.count}</span>
                )}
              </div>
              <strong>{alert.title}</strong>
              <p>{alert.detail}</p>
            </div>
            <Link href={alert.href} className="dir-alert-link" aria-label={`Open ${alert.title}`}>
              Review <ChevronRight size={14} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
