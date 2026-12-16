import { describe, it, expect } from 'vitest';
import {
  directorDetailQuerySchema,
  directorQuerySchema,
  operationalPermissions,
  permissions,
} from '../packages/contracts/src/index.ts';
import { formatINR, formatINRCompact } from '../apps/web/src/lib/format.ts';
import {
  bucketExpiringBatches,
  buildContinuousTrendSeries,
  chooseTrendGranularity,
  parseExpiryThresholds,
  resolveDirectorDateRange,
} from '../apps/api/src/director/director.service.ts';

describe('Director permissions and contracts', () => {
  it('keeps director.read excluded from default operationalPermissions', () => {
    expect(permissions).toContain('director.read');
    expect(operationalPermissions).not.toContain('director.read');
  });

  it('validates date-range queries and rejects invalid custom ranges', () => {
    expect(directorQuerySchema.safeParse({ preset: 'this_month' }).success).toBe(true);
    expect(directorQuerySchema.safeParse({ preset: 'custom' }).success).toBe(false);
    expect(
      directorQuerySchema.safeParse({
        preset: 'custom',
        from: '2026-12-10',
        to: '2026-12-01',
      }).success,
    ).toBe(false);
    expect(
      directorQuerySchema.safeParse({
        preset: 'custom',
        from: '2026-12-01',
        to: '2026-12-10',
      }).success,
    ).toBe(true);

    expect(
      directorDetailQuerySchema.safeParse({
        preset: 'this_month',
        page: '2',
        pageSize: '20',
        search: 'Rohan',
        departmentId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(true);
    expect(
      directorDetailQuerySchema.safeParse({
        preset: 'this_month',
        departmentId: 'not-a-uuid',
      }).success,
    ).toBe(false);
    expect(
      directorDetailQuerySchema.safeParse({
        preset: 'this_month',
        pageSize: '500',
      }).success,
    ).toBe(false);
  });
});

describe('Director INR formatting and date utilities', () => {
  it('formats Indian currency using lakhs and crores accurately', () => {
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINR(1250000)).toBe('₹12,50,000');
    expect(formatINRCompact(125000)).toBe('₹1.25 L');
    expect(formatINRCompact(12500000)).toBe('₹1.25 Cr');
    expect(formatINRCompact(95000)).toBe('₹95,000');
  });

  it('parses configurable expiry alert thresholds safely', () => {
    expect(parseExpiryThresholds(undefined)).toEqual([30, 60, 90]);
    expect(parseExpiryThresholds('15, 45, 90, 45')).toEqual([15, 45, 90]);
    expect(parseExpiryThresholds('invalid, -5')).toEqual([30, 60, 90]);
  });

  it('resolves date presets consistently with IST day boundaries', () => {
    const fixed = new Date('2026-12-16T06:30:00.000Z');
    const today = resolveDirectorDateRange('today', undefined, undefined, fixed);
    expect(today.from).toBe('2026-12-16');
    expect(today.to).toBe('2026-12-16');
    expect(today.start.toISOString()).toBe('2026-12-15T18:30:00.000Z');
    expect(today.end.toISOString()).toBe('2026-12-16T18:29:59.999Z');
    expect(today.granularity).toBe('day');

    const last7 = resolveDirectorDateRange('last_7_days', undefined, undefined, fixed);
    expect(last7.from).toBe('2026-12-10');
    expect(last7.to).toBe('2026-12-16');
    expect(last7.granularity).toBe('day');

    const thisYear = resolveDirectorDateRange('this_year', undefined, undefined, fixed);
    expect(thisYear.granularity).toBe('month');

    expect(chooseTrendGranularity('2026-10-01', '2026-12-16')).toBe('week');

    const custom = resolveDirectorDateRange('custom', '2026-11-01', '2026-11-15', fixed);
    expect(custom.from).toBe('2026-11-01');
    expect(custom.to).toBe('2026-11-15');
    expect(custom.start.getTime()).toBeLessThan(custom.end.getTime());
  });

  it('builds continuous trend series and handles empty datasets cleanly', () => {
    expect(buildContinuousTrendSeries('2026-12-01', '2026-12-03', 'day', [])).toEqual([]);
    const series = buildContinuousTrendSeries('2026-12-01', '2026-12-03', 'day', [
      { bucket: '2026-12-01', approvedInr: '1000.00', receivedInr: '500.00', orderCount: 1 },
      { bucket: '2026-12-03', approvedInr: '2500.00', receivedInr: '2500.00', orderCount: 2 },
    ]);
    expect(series).toHaveLength(3);
    expect(series[1]!.bucket).toBe('2026-12-02');
    expect(series[1]!.approvedInr).toBe('0');
    expect(series[2]!.orderCount).toBe(2);
  });

  it('assigns expiring batches into disjoint buckets without duplicate counts', () => {
    const today = new Date('2026-12-16T00:00:00.000Z');
    const result = bucketExpiringBatches(
      [
        { expiry: new Date('2026-12-10T00:00:00.000Z'), qty: '2' }, // expired
        { expiry: new Date('2026-12-30T00:00:00.000Z'), qty: '5' }, // 14d -> 0-30d only
        { expiry: new Date('2027-01-30T00:00:00.000Z'), qty: '3' }, // 45d -> 31-60d only
        { expiry: new Date('2027-03-01T00:00:00.000Z'), qty: '1' }, // 75d -> 61-90d only
        { expiry: new Date('2027-06-01T00:00:00.000Z'), qty: '4' }, // >90d -> excluded
      ],
      [30, 60, 90],
      today,
    );
    expect(result.expiredBatchesCount).toBe(1);
    expect(result.expiringBatches).toEqual([
      { days: 30, windowLabel: '0–30d', batchCount: 1 },
      { days: 60, windowLabel: '31–60d', batchCount: 1 },
      { days: 90, windowLabel: '61–90d', batchCount: 1 },
    ]);
  });
});
