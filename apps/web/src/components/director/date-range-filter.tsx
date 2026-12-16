'use client';

import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Calendar } from 'lucide-react';
import type { DirectorDatePreset } from '@aurex/contracts';

const presetOptions: { value: DirectorDatePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_quarter', label: 'This quarter' },
  { value: 'this_year', label: 'This year' },
  { value: 'custom', label: 'Custom range' },
];

export function DateRangeFilter() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentPreset = (searchParams.get('preset') as DirectorDatePreset | null) ?? 'this_month';
  const paramFrom = searchParams.get('from') ?? '';
  const paramTo = searchParams.get('to') ?? '';

  const [customFrom, setCustomFrom] = useState(paramFrom);
  const [customTo, setCustomTo] = useState(paramTo);
  const [showCustom, setShowCustom] = useState(currentPreset === 'custom');
  const [dateError, setDateError] = useState('');

  const navigate = (preset: DirectorDatePreset, from?: string, to?: string) => {
    setDateError('');
    const next = new URLSearchParams(searchParams.toString());
    next.set('preset', preset);
    if (preset === 'custom' && from && to) {
      next.set('from', from);
      next.set('to', to);
    } else {
      next.delete('from');
      next.delete('to');
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <div className="dir-date-filter" role="group" aria-label="Dashboard date range">
      <div className="dir-date-select-wrap">
        <Calendar size={14} />
        <select
          aria-label="Date range preset"
          value={showCustom ? 'custom' : currentPreset}
          onChange={(e) => {
            const value = e.target.value as DirectorDatePreset;
            if (value === 'custom') {
              setShowCustom(true);
            } else {
              setShowCustom(false);
              navigate(value);
            }
          }}
        >
          {presetOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {showCustom && (
        <form
          className="dir-custom-dates"
          onSubmit={(e) => {
            e.preventDefault();
            if (!customFrom || !customTo) {
              setDateError('Select both start and end dates.');
              return;
            }
            if (customFrom > customTo) {
              setDateError('End date must be on or after start date.');
              return;
            }
            navigate('custom', customFrom, customTo);
          }}
        >
          <input
            type="date"
            aria-label="Start date"
            value={customFrom}
            onChange={(e) => {
              setDateError('');
              setCustomFrom(e.target.value);
            }}
            required
          />
          <span>to</span>
          <input
            type="date"
            aria-label="End date"
            value={customTo}
            min={customFrom || undefined}
            onChange={(e) => {
              setDateError('');
              setCustomTo(e.target.value);
            }}
            required
          />
          <button type="submit" className="small-button">
            Apply
          </button>
        </form>
      )}
      {dateError && (
        <span className="dir-date-error" role="alert">
          {dateError}
        </span>
      )}
    </div>
  );
}
