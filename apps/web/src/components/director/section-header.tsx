'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export function SectionHeader({
  number,
  title,
  subtitle,
  availability,
  actionHref,
  actionLabel = 'View details',
}: {
  number: string;
  title: string;
  subtitle: string;
  availability: 'live' | 'partial' | 'pending';
  actionHref?: string;
  actionLabel?: string;
}) {
  const badgeText =
    availability === 'live'
      ? 'Live Data'
      : availability === 'partial'
        ? 'Partial Data'
        : 'Module Pending';

  return (
    <div className="dir-section-head">
      <div className="dir-section-title-group">
        <span className="dir-section-num">{number}</span>
        <div>
          <div className="dir-section-title-row">
            <h2>{title}</h2>
            <span className={`dir-avail-pill ${availability}`}>{badgeText}</span>
          </div>
          <p>{subtitle}</p>
        </div>
      </div>
      {actionHref && (
        <Link href={actionHref} className="dir-section-action">
          {actionLabel} <ArrowRight size={14} />
        </Link>
      )}
    </div>
  );
}
