'use client';

import { useState } from 'react';
import type { PurchaseTrendGranularity, PurchaseTrendPoint } from '@aurex/contracts';
import { formatINR, formatINRCompact } from '@/lib/format';

export function PurchaseTrendChart({
  points,
  granularity,
}: {
  points: PurchaseTrendPoint[];
  granularity: PurchaseTrendGranularity;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const width = 640;
  const height = 240;
  const pad = { top: 18, right: 20, bottom: 38, left: 68 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const parsed = points.map((p) => ({
    ...p,
    approved: Number(p.approvedInr) || 0,
    received: Number(p.receivedInr) || 0,
  }));

  const rawMax = Math.max(...parsed.flatMap((p) => [p.approved, p.received]), 0);
  const maxY = rawMax > 0 ? rawMax * 1.12 : 100;

  const xAt = (idx: number) =>
    parsed.length <= 1 ? pad.left + innerW / 2 : pad.left + (idx / (parsed.length - 1)) * innerW;
  const yAt = (val: number) => pad.top + innerH - (val / maxY) * innerH;

  const buildPath = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`).join(' ');

  const approvedPath = buildPath(parsed.map((p) => p.approved));
  const receivedPath = buildPath(parsed.map((p) => p.received));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    value: maxY * f,
    y: yAt(maxY * f),
  }));

  const labelStep = Math.max(1, Math.ceil(parsed.length / 6));
  const active = activeIndex !== null ? parsed[activeIndex] : null;

  return (
    <div className="dir-trend-wrap">
      <div className="dir-trend-toolbar">
        <div className="dir-trend-legend">
          <span>
            <i style={{ background: '#1d6fa5' }} /> Approved PO Value (by PO creation date)
          </span>
          <span>
            <i style={{ background: '#087f7c' }} /> Received Against Those POs (cumulative)
          </span>
        </div>
        <span className="dir-trend-granularity">Grouped by {granularity}</span>
      </div>

      {active ? (
        <div className="dir-trend-tooltip" role="status" aria-live="polite">
          <strong>{active.label}</strong>
          <span>
            Approved: <b>{formatINR(active.approved)}</b>
          </span>
          <span>
            Received vs. POs: <b>{formatINR(active.received)}</b>
          </span>
          <span>
            Orders: <b>{active.orderCount}</b>
          </span>
        </div>
      ) : (
        <div className="dir-trend-tooltip muted">
          Hover or focus a data point to inspect exact INR values.
        </div>
      )}

      <div className="dir-trend-svg-box">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="dir-trend-svg"
          role="img"
          aria-label={`Purchase trend chart grouped by ${granularity}`}
        >
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={t.y}
                y2={t.y}
                stroke="#e8edf1"
                strokeDasharray={i === 0 ? undefined : '3 3'}
              />
              <text
                x={pad.left - 8}
                y={t.y + 4}
                textAnchor="end"
                className="dir-axis-label"
              >
                {formatINRCompact(t.value)}
              </text>
            </g>
          ))}

          {parsed.length > 1 && (
            <>
              <path d={approvedPath} fill="none" stroke="#1d6fa5" strokeWidth="2.5" />
              <path
                d={receivedPath}
                fill="none"
                stroke="#087f7c"
                strokeWidth="2.5"
                strokeDasharray="5 3"
              />
            </>
          )}

          {parsed.map((p, idx) => {
            const x = xAt(idx);
            const showLabel = idx % labelStep === 0 || idx === parsed.length - 1;
            const isActive = activeIndex === idx;
            return (
              <g key={p.bucket}>
                {showLabel && (
                  <text x={x} y={height - 12} textAnchor="middle" className="dir-axis-label">
                    {p.label}
                  </text>
                )}
                {isActive && (
                  <line
                    x1={x}
                    x2={x}
                    y1={pad.top}
                    y2={pad.top + innerH}
                    stroke="#cbd5dc"
                    strokeWidth="1"
                  />
                )}
                <circle
                  cx={x}
                  cy={yAt(p.approved)}
                  r={isActive ? 5 : 3.5}
                  fill="#1d6fa5"
                  stroke="#fff"
                  strokeWidth="1.5"
                />
                <circle
                  cx={x}
                  cy={yAt(p.received)}
                  r={isActive ? 5 : 3.5}
                  fill="#087f7c"
                  stroke="#fff"
                  strokeWidth="1.5"
                />
                <rect
                  x={x - Math.max(10, innerW / Math.max(parsed.length, 2) / 2)}
                  y={pad.top}
                  width={Math.max(20, innerW / Math.max(parsed.length, 1))}
                  height={innerH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${p.label}: Approved ${formatINR(p.approved)}, Received ${formatINR(p.received)}, ${p.orderCount} orders`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onFocus={() => setActiveIndex(idx)}
                  onBlur={() => setActiveIndex(null)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
