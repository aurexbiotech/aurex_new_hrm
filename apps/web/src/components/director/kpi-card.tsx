'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowUpRight, Info } from 'lucide-react';
import type { MetricFreshness } from '@aurex/contracts';

const freshnessLabel: Record<MetricFreshness, string> = {
  period_total: 'Period total',
  point_in_time: 'Current balance',
  snapshot: 'Snapshot',
};

export function KpiCard({
  title,
  value,
  subtitle,
  tooltip,
  freshness,
  icon,
  href,
  tone = 'blue',
}: {
  title: string;
  value: string;
  subtitle?: string;
  tooltip?: string;
  freshness: MetricFreshness;
  icon: ReactNode;
  href?: string;
  tone?: 'blue' | 'teal' | 'green' | 'amber' | 'neutral';
}) {
  const inner = (
    <article className={`dir-kpi-card tone-${tone}`}>
      <div className="dir-kpi-top">
        <span className="dir-kpi-title">
          {title}
          {tooltip && (
            <span className="dir-tooltip-trigger" title={tooltip} aria-label={tooltip}>
              <Info size={13} />
            </span>
          )}
        </span>
        <span className="dir-kpi-icon">{icon}</span>
      </div>
      <div className="dir-kpi-value" title={tooltip ?? value}>
        {value}
      </div>
      <div className="dir-kpi-footer">
        <span className="dir-kpi-sub">{subtitle ?? freshnessLabel[freshness]}</span>
        <span className="dir-freshness-tag">{freshnessLabel[freshness]}</span>
        {href && <ArrowUpRight size={14} className="dir-kpi-arrow" />}
      </div>
    </article>
  );

  if (href) {
    return (
      <Link href={href} className="dir-kpi-link">
        {inner}
      </Link>
    );
  }
  return inner;
}
