'use client';

import Link from 'next/link';
import type { DirectorActivityItem } from '@aurex/contracts';
import { formatISTDateTime } from '@/lib/format';
import { EmptyState } from './states';

export function RecentActivity({ items }: { items: DirectorActivityItem[] }) {
  if (!items.length) {
    return (
      <EmptyState
        title="No recent activity"
        description="Operational actions and notifications will appear here once recorded."
      />
    );
  }

  return (
    <ul className="dir-activity-list">
      {items.map((item) => (
        <li key={item.id} className="dir-activity-item">
          <span className="dir-activity-dot" />
          <div className="dir-activity-content">
            <strong>{item.description}</strong>
            <div className="dir-activity-meta">
              <span className="dir-activity-module">{item.module}</span>
              <span>·</span>
              <span>{formatISTDateTime(item.timestamp)}</span>
              <span className="dir-activity-status">{item.status}</span>
            </div>
          </div>
          {item.href && (
            <Link href={item.href} className="dir-activity-link">
              View
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
