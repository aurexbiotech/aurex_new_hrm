'use client';

import type { ReactNode } from 'react';
import { EmptyState, LoadingState } from './states';

export function ChartCard({
  title,
  subtitle,
  periodLabel,
  loading = false,
  empty = false,
  emptyTitle = 'No data recorded',
  emptyDescription = 'Records will appear here once transactions exist in this period.',
  children,
}: {
  title: string;
  subtitle?: string;
  periodLabel?: string;
  loading?: boolean;
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children?: ReactNode;
}) {
  return (
    <section className="dir-panel dir-chart-card">
      <div className="dir-chart-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {periodLabel && <span className="dir-period-chip">{periodLabel}</span>}
      </div>
      <div className="dir-chart-body">
        {loading ? (
          <LoadingState label="Computing chart…" />
        ) : empty ? (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        ) : (
          children
        )}
      </div>
    </section>
  );
}

export function HorizontalBarList({
  items,
  formatValue = (v: number) => String(v),
}: {
  items: { label: string; value: number; color?: string; hint?: string }[];
  formatValue?: (value: number) => string;
}) {
  const max = Math.max(...items.map((x) => x.value), 1);
  return (
    <div className="dir-bar-list">
      {items.map((item) => {
        const pct = Math.max(4, Math.round((item.value / max) * 100));
        return (
          <div className="dir-bar-row" key={item.label}>
            <div className="dir-bar-meta">
              <span>{item.label}</span>
              <strong>
                {formatValue(item.value)}
                {item.hint ? <small> · {item.hint}</small> : null}
              </strong>
            </div>
            <div className="dir-bar-track">
              <div
                className="dir-bar-fill"
                style={{ width: `${item.value === 0 ? 0 : pct}%`, background: item.color ?? '#1d6fa5' }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DonutBreakdown({
  segments,
  centerLabel,
  centerValue,
  formatValue = (v: number) => String(v),
}: {
  segments: { label: string; value: number; color: string }[];
  centerLabel: string;
  centerValue: string;
  formatValue?: (value: number) => string;
}) {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="dir-donut-wrap">
      <svg viewBox="0 0 140 140" className="dir-donut-svg" role="img" aria-label={centerLabel}>
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#edf1f4" strokeWidth="18" />
        {total > 0 &&
          segments.map((seg) => {
            const fraction = Math.max(0, seg.value) / total;
            const dash = fraction * circumference;
            const strokeDasharray = `${dash} ${circumference - dash}`;
            const strokeDashoffset = -offset;
            offset += dash;
            return (
              <circle
                key={seg.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="18"
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
                transform="rotate(-90 70 70)"
              />
            );
          })}
        <text x="70" y="66" textAnchor="middle" className="dir-donut-center-value">
          {centerValue}
        </text>
        <text x="70" y="83" textAnchor="middle" className="dir-donut-center-label">
          {centerLabel}
        </text>
      </svg>
      <ul className="dir-donut-legend">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <li key={seg.label}>
              <span className="dir-legend-dot" style={{ background: seg.color }} />
              <span className="dir-legend-label">{seg.label}</span>
              <strong>{formatValue(seg.value)}</strong>
              <small>{pct}%</small>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
