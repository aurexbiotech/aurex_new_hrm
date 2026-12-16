'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Clock } from 'lucide-react';

export function KpiUnavailableCard({
  title,
  statusLabel = 'Module Pending',
  reason,
  icon,
  href,
}: {
  title: string;
  statusLabel?: 'Module Pending' | 'Data Not Available Yet';
  reason: string;
  icon?: ReactNode;
  href?: string;
}) {
  return (
    <article className="dir-kpi-card dir-kpi-unavailable">
      <div className="dir-kpi-top">
        <span className="dir-kpi-title">{title}</span>
        <span className="dir-kpi-icon muted">{icon ?? <Clock size={16} />}</span>
      </div>
      <div className="dir-unavailable-badge">
        <Clock size={12} />
        {statusLabel}
      </div>
      <p className="dir-unavailable-reason">{reason}</p>
      {href && (
        <Link href={href} className="dir-unavailable-link">
          View phase status →
        </Link>
      )}
    </article>
  );
}
