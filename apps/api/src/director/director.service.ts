import { Injectable } from '@nestjs/common';
import { database } from '@aurex/db';
import type {
  Actor,
  DirectorActivityItem,
  DirectorAlertItem,
  DirectorDatePreset,
  DirectorDetailQuery,
  DirectorDistributorsResponse,
  DirectorEmployeesResponse,
  DirectorOverview,
  DirectorQuery,
  InventoryUnitStock,
  PurchaseTrendGranularity,
  PurchaseTrendPoint,
} from '@aurex/contracts';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

export function parseExpiryThresholds(raw = process.env.DIRECTOR_EXPIRY_ALERT_DAYS): number[] {
  if (!raw) return [30, 60, 90];
  const parsed = raw
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((num) => Number.isInteger(num) && num > 0 && num <= 3650);
  const unique = [...new Set(parsed)].sort((a, b) => a - b);
  return unique.length ? unique : [30, 60, 90];
}

function istDayBounds(date: Date) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const d = ist.getUTCDate();
  const start = new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - IST_OFFSET_MS);
  const end = new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - IST_OFFSET_MS);
  const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { y, m, d, start, end, iso };
}

function fromIsoDateStart(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, 0, 0, 0, 0) - IST_OFFSET_MS);
}

function fromIsoDateEnd(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, 23, 59, 59, 999) - IST_OFFSET_MS);
}

export function chooseTrendGranularity(fromIso: string, toIso: string): PurchaseTrendGranularity {
  const spanDays = Math.round(
    (Date.parse(toIso + 'T00:00:00Z') - Date.parse(fromIso + 'T00:00:00Z')) / DAY_MS,
  );
  if (spanDays <= 35) return 'day';
  if (spanDays <= 120) return 'week';
  return 'month';
}

export function resolveDirectorDateRange(
  preset: DirectorDatePreset,
  customFrom?: string,
  customTo?: string,
  now = new Date(),
) {
  const today = istDayBounds(now);
  const toIso = (dt: Date) => istDayBounds(dt).iso;

  let resolvedPreset: DirectorDatePreset = preset;
  let start: Date;
  let end: Date;
  let from: string;
  let to: string;
  let label: string;

  if (preset === 'custom' && customFrom && customTo) {
    start = fromIsoDateStart(customFrom);
    end = fromIsoDateEnd(customTo);
    from = customFrom;
    to = customTo;
    label = `${customFrom} to ${customTo}`;
  } else if (preset === 'today') {
    start = today.start;
    end = today.end;
    from = today.iso;
    to = today.iso;
    label = 'Today';
  } else if (preset === 'last_7_days') {
    start = new Date(today.start.getTime() - 6 * DAY_MS);
    end = today.end;
    from = toIso(start);
    to = today.iso;
    label = 'Last 7 days';
  } else if (preset === 'last_30_days') {
    start = new Date(today.start.getTime() - 29 * DAY_MS);
    end = today.end;
    from = toIso(start);
    to = today.iso;
    label = 'Last 30 days';
  } else if (preset === 'last_month') {
    start = new Date(Date.UTC(today.y, today.m - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
    end = new Date(Date.UTC(today.y, today.m, 0, 23, 59, 59, 999) - IST_OFFSET_MS);
    from = toIso(start);
    to = toIso(end);
    label = 'Last month';
  } else if (preset === 'this_quarter') {
    const qMonth = Math.floor(today.m / 3) * 3;
    start = new Date(Date.UTC(today.y, qMonth, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
    end = today.end;
    from = toIso(start);
    to = today.iso;
    label = 'This quarter';
  } else if (preset === 'this_year') {
    start = new Date(Date.UTC(today.y, 0, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
    end = today.end;
    from = toIso(start);
    to = today.iso;
    label = 'This year';
  } else {
    resolvedPreset = 'this_month';
    start = new Date(Date.UTC(today.y, today.m, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
    end = today.end;
    from = toIso(start);
    to = today.iso;
    label = 'This month';
  }

  return {
    preset: resolvedPreset,
    start,
    end,
    from,
    to,
    label,
    granularity: chooseTrendGranularity(from, to),
  };
}

function formatBucketLabel(bucket: string, granularity: PurchaseTrendGranularity): string {
  if (granularity === 'month') {
    const [y, m] = bucket.split('-').map(Number);
    return new Date(Date.UTC(y!, m! - 1, 1)).toLocaleDateString('en-IN', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  const dt = new Date(bucket + 'T00:00:00Z');
  const formatted = dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
  return granularity === 'week' ? `Wk ${formatted}` : formatted;
}

export function buildContinuousTrendSeries(
  fromIso: string,
  toIso: string,
  granularity: PurchaseTrendGranularity,
  rows: { bucket: string; approvedInr: string | null; receivedInr: string | null; orderCount: bigint | number }[],
): PurchaseTrendPoint[] {
  if (!rows.length) return [];

  const rowMap = new Map(
    rows.map((r) => [
      r.bucket,
      {
        approvedInr: String(r.approvedInr ?? '0'),
        receivedInr: String(r.receivedInr ?? '0'),
        orderCount: Number(r.orderCount ?? 0),
      },
    ]),
  );

  const buckets: string[] = [];
  if (granularity === 'day') {
    let cur = Date.parse(fromIso + 'T00:00:00Z');
    const end = Date.parse(toIso + 'T00:00:00Z');
    while (cur <= end && buckets.length < 40) {
      buckets.push(new Date(cur).toISOString().slice(0, 10));
      cur += DAY_MS;
    }
  } else if (granularity === 'week') {
    const startDt = new Date(fromIso + 'T00:00:00Z');
    const dayOfWeek = (startDt.getUTCDay() + 6) % 7; // Monday = 0
    let cur = startDt.getTime() - dayOfWeek * DAY_MS;
    const end = Date.parse(toIso + 'T00:00:00Z');
    while (cur <= end && buckets.length < 25) {
      buckets.push(new Date(cur).toISOString().slice(0, 10));
      cur += 7 * DAY_MS;
    }
  } else {
    const [sy, sm] = fromIso.split('-').map(Number);
    const [ey, em] = toIso.split('-').map(Number);
    let y = sy!;
    let m = sm!;
    while ((y < ey! || (y === ey! && m <= em!)) && buckets.length < 24) {
      buckets.push(`${y}-${String(m).padStart(2, '0')}`);
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  }

  // Ensure any DB bucket not generated (e.g., edge cases) is still preserved
  for (const key of rowMap.keys()) {
    if (!buckets.includes(key)) buckets.push(key);
  }
  buckets.sort();

  return buckets.map((bucket) => {
    const found = rowMap.get(bucket);
    return {
      bucket,
      label: formatBucketLabel(bucket, granularity),
      approvedInr: found?.approvedInr ?? '0',
      receivedInr: found?.receivedInr ?? '0',
      orderCount: found?.orderCount ?? 0,
    };
  });
}

export function bucketExpiringBatches(
  rows: { expiry: Date; qty: string }[],
  thresholdsDays: number[],
  todayDateOnly: Date,
) {
  let expiredBatchesCount = 0;
  const counts = thresholdsDays.map(() => 0);

  for (const row of rows) {
    const exp = new Date(row.expiry);
    if (exp < todayDateOnly) {
      expiredBatchesCount++;
      continue;
    }
    const diffDays = Math.floor((exp.getTime() - todayDateOnly.getTime()) / DAY_MS);
    const idx = thresholdsDays.findIndex((limit) => diffDays <= limit);
    if (idx !== -1) {
      counts[idx] = counts[idx]! + 1;
    }
  }

  const expiringBatches = thresholdsDays.map((days, idx) => {
    const prev = idx === 0 ? 0 : thresholdsDays[idx - 1]! + 1;
    return {
      days,
      windowLabel: `${prev}–${days}d`,
      batchCount: counts[idx]!,
    };
  });

  return { expiredBatchesCount, expiringBatches };
}

@Injectable()
export class DirectorService {
  async getOverview(actor: Actor, query: DirectorQuery): Promise<DirectorOverview> {
    const db = database();
    const orgId = actor.orgId;
    const range = resolveDirectorDateRange(query.preset, query.from, query.to);
    const expiryThresholdsDays = parseExpiryThresholds();
    const now = new Date();
    const todayDateOnly = new Date(istDayBounds(now).iso + 'T00:00:00.000Z');

    const trendQuery =
      range.granularity === 'month'
        ? db.$queryRaw<
            { bucket: string; approvedInr: string | null; receivedInr: string | null; orderCount: bigint | number }[]
          >`
            SELECT
              DATE_FORMAT(DATE_ADD(po.createdAt, INTERVAL 330 MINUTE), '%Y-%m') AS bucket,
              COALESCE(SUM(pl.quantity * pl.unitPrice), 0) AS approvedInr,
              COALESCE(SUM(pl.received * pl.unitPrice), 0) AS receivedInr,
              COUNT(DISTINCT po.id) AS orderCount
            FROM PurchaseOrder po
            INNER JOIN PurchaseLine pl ON pl.orderId = po.id
            WHERE po.orgId = ${orgId}
              AND po.currency = 'INR'
              AND po.status IN ('APPROVED', 'PART_RECEIVED', 'RECEIVED')
              AND po.createdAt >= ${range.start}
              AND po.createdAt <= ${range.end}
            GROUP BY bucket
            ORDER BY bucket ASC
          `
        : range.granularity === 'week'
          ? db.$queryRaw<
              { bucket: string; approvedInr: string | null; receivedInr: string | null; orderCount: bigint | number }[]
            >`
              SELECT
                DATE_FORMAT(
                  DATE_SUB(DATE(DATE_ADD(po.createdAt, INTERVAL 330 MINUTE)), INTERVAL WEEKDAY(DATE_ADD(po.createdAt, INTERVAL 330 MINUTE)) DAY),
                  '%Y-%m-%d'
                ) AS bucket,
                COALESCE(SUM(pl.quantity * pl.unitPrice), 0) AS approvedInr,
                COALESCE(SUM(pl.received * pl.unitPrice), 0) AS receivedInr,
                COUNT(DISTINCT po.id) AS orderCount
              FROM PurchaseOrder po
              INNER JOIN PurchaseLine pl ON pl.orderId = po.id
              WHERE po.orgId = ${orgId}
                AND po.currency = 'INR'
                AND po.status IN ('APPROVED', 'PART_RECEIVED', 'RECEIVED')
                AND po.createdAt >= ${range.start}
                AND po.createdAt <= ${range.end}
              GROUP BY bucket
              ORDER BY bucket ASC
            `
          : db.$queryRaw<
              { bucket: string; approvedInr: string | null; receivedInr: string | null; orderCount: bigint | number }[]
            >`
              SELECT
                DATE_FORMAT(DATE_ADD(po.createdAt, INTERVAL 330 MINUTE), '%Y-%m-%d') AS bucket,
                COALESCE(SUM(pl.quantity * pl.unitPrice), 0) AS approvedInr,
                COALESCE(SUM(pl.received * pl.unitPrice), 0) AS receivedInr,
                COUNT(DISTINCT po.id) AS orderCount
              FROM PurchaseOrder po
              INNER JOIN PurchaseLine pl ON pl.orderId = po.id
              WHERE po.orgId = ${orgId}
                AND po.currency = 'INR'
                AND po.status IN ('APPROVED', 'PART_RECEIVED', 'RECEIVED')
                AND po.createdAt >= ${range.start}
                AND po.createdAt <= ${range.end}
              GROUP BY bucket
              ORDER BY bucket ASC
            `;

    const [
      org,
      totalEmployees,
      employeesAddedInPeriod,
      departments,
      employeeGroups,
      totalDistributors,
      distributorsAddedInPeriod,
      productCategoryGroups,
      productTrackingGroups,
      draftOrdersCount,
      pendingVendorsCount,
      purchaseAgg,
      foreignCurrencyRows,
      purchaseTrendRows,
      stockByCategoryUnitRows,
      stockedSkuRows,
      batchStockRows,
      notifications,
      auditEvents,
    ] = await Promise.all([
      db.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
      db.employee.count({ where: { orgId } }),
      db.employee.count({
        where: { orgId, createdAt: { gte: range.start, lte: range.end } },
      }),
      db.department.findMany({
        where: { orgId },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      db.employee.groupBy({
        by: ['departmentId'],
        where: { orgId },
        _count: { _all: true },
      }),
      db.customer.count({ where: { orgId, isDistributor: true } }),
      db.customer.count({
        where: { orgId, isDistributor: true, createdAt: { gte: range.start, lte: range.end } },
      }),
      db.product.groupBy({
        by: ['category'],
        where: { orgId },
        _count: { _all: true },
      }),
      db.product.groupBy({
        by: ['tracking'],
        where: { orgId },
        _count: { _all: true },
      }),
      db.purchaseOrder.count({ where: { orgId, status: 'DRAFT' } }),
      db.vendor.count({ where: { orgId, status: 'SUBMITTED' } }),
      db.$queryRaw<
        {
          approvedOrderCount: bigint | number;
          approvedPurchaseInr: string | null;
          receivedGoodsInr: string | null;
          importPurchaseInr: string | null;
          importReceivedInr: string | null;
          domesticPurchaseInr: string | null;
          domesticReceivedInr: string | null;
        }[]
      >`
        SELECT
          COUNT(DISTINCT po.id) AS approvedOrderCount,
          COALESCE(SUM(pl.quantity * pl.unitPrice), 0) AS approvedPurchaseInr,
          COALESCE(SUM(pl.received * pl.unitPrice), 0) AS receivedGoodsInr,
          COALESCE(SUM(CASE WHEN v.type = 'OVERSEAS' THEN pl.quantity * pl.unitPrice ELSE 0 END), 0) AS importPurchaseInr,
          COALESCE(SUM(CASE WHEN v.type = 'OVERSEAS' THEN pl.received * pl.unitPrice ELSE 0 END), 0) AS importReceivedInr,
          COALESCE(SUM(CASE WHEN v.type = 'DOMESTIC' THEN pl.quantity * pl.unitPrice ELSE 0 END), 0) AS domesticPurchaseInr,
          COALESCE(SUM(CASE WHEN v.type = 'DOMESTIC' THEN pl.received * pl.unitPrice ELSE 0 END), 0) AS domesticReceivedInr
        FROM PurchaseOrder po
        INNER JOIN PurchaseLine pl ON pl.orderId = po.id
        INNER JOIN Vendor v ON v.id = po.vendorId AND v.orgId = po.orgId
        WHERE po.orgId = ${orgId}
          AND po.currency = 'INR'
          AND po.status IN ('APPROVED', 'PART_RECEIVED', 'RECEIVED')
          AND po.createdAt >= ${range.start}
          AND po.createdAt <= ${range.end}
      `,
      db.$queryRaw<{ currency: string; cnt: bigint | number }[]>`
        SELECT po.currency AS currency, COUNT(DISTINCT po.id) AS cnt
        FROM PurchaseOrder po
        WHERE po.orgId = ${orgId}
          AND po.currency <> 'INR'
          AND po.status IN ('APPROVED', 'PART_RECEIVED', 'RECEIVED')
          AND po.createdAt >= ${range.start}
          AND po.createdAt <= ${range.end}
        GROUP BY po.currency
      `,
      trendQuery,
      db.$queryRaw<
        { category: string; unit: string; totalQty: string | null; skuCount: bigint | number }[]
      >`
        SELECT
          p.category AS category,
          p.unit AS unit,
          COALESCE(SUM(sm.quantity), 0) AS totalQty,
          COUNT(DISTINCT p.id) AS skuCount
        FROM StockMovement sm
        INNER JOIN Product p ON p.id = sm.productId AND p.orgId = sm.orgId
        WHERE sm.orgId = ${orgId}
        GROUP BY p.category, p.unit
        HAVING SUM(sm.quantity) <> 0
        ORDER BY p.category ASC, p.unit ASC
      `,
      db.$queryRaw<{ stockedSkus: bigint | number }[]>`
        SELECT COUNT(*) AS stockedSkus
        FROM (
          SELECT sm.productId
          FROM StockMovement sm
          WHERE sm.orgId = ${orgId}
          GROUP BY sm.productId
          HAVING SUM(sm.quantity) > 0
        ) t
      `,
      db.$queryRaw<{ expiry: Date; qty: string }[]>`
        SELECT sm.expiry AS expiry, COALESCE(SUM(sm.quantity), 0) AS qty
        FROM StockMovement sm
        INNER JOIN Product p ON p.id = sm.productId AND p.orgId = sm.orgId
        WHERE sm.orgId = ${orgId}
          AND p.expiryManaged = true
          AND sm.batch IS NOT NULL
          AND sm.expiry IS NOT NULL
        GROUP BY sm.productId, sm.locationId, sm.batch, sm.expiry
        HAVING SUM(sm.quantity) > 0
      `,
      db.notification.findMany({
        where: { orgId },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      actor.permissions.includes('audit.read')
        ? db.auditEvent.findMany({
            where: { orgId },
            orderBy: { createdAt: 'desc' },
            take: 8,
            select: {
              id: true,
              action: true,
              entityType: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
    ]);

    // Include ALL departments (even 0-employee departments) plus any unassigned bucket
    const countByDept = new Map<string, number>();
    for (const g of employeeGroups) {
      countByDept.set(g.departmentId, g._count._all);
    }
    const knownDeptIds = new Set(departments.map((d) => d.id));
    const byDepartment = departments.map((d) => ({
      departmentId: d.id,
      departmentName: d.name,
      count: countByDept.get(d.id) ?? 0,
    }));
    let unassignedCount = 0;
    for (const [deptId, cnt] of countByDept.entries()) {
      if (!knownDeptIds.has(deptId)) unassignedCount += cnt;
    }
    if (unassignedCount > 0) {
      byDepartment.push({
        departmentId: 'unassigned',
        departmentName: 'Unassigned',
        count: unassignedCount,
      });
    }
    byDepartment.sort((a, b) => b.count - a.count || a.departmentName.localeCompare(b.departmentName));

    const catCount = (cat: string) =>
      productCategoryGroups.find((x) => x.category === cat)?._count._all ?? 0;
    const trackCount = (tr: string) =>
      productTrackingGroups.find((x) => x.tracking === tr)?._count._all ?? 0;

    const poSummary = purchaseAgg[0];
    const excludedForeignCount = foreignCurrencyRows.reduce((acc, r) => acc + Number(r.cnt), 0);
    const excludedCurrencies = foreignCurrencyRows.map((r) => r.currency);

    const onHandByCategoryUnit: InventoryUnitStock[] = stockByCategoryUnitRows
      .filter((r) => ['INSTRUMENT', 'SPARE_PART', 'REAGENT'].includes(r.category))
      .map((r) => ({
        category: r.category as InventoryUnitStock['category'],
        unit: r.unit,
        quantity: String(r.totalQty ?? '0'),
        skuCount: Number(r.skuCount ?? 0),
      }));

    const { expiredBatchesCount, expiringBatches } = bucketExpiringBatches(
      batchStockRows,
      expiryThresholdsDays,
      todayDateOnly,
    );

    const alerts: DirectorAlertItem[] = [];
    if (pendingVendorsCount > 0) {
      alerts.push({
        id: 'pending-vendor-reviews',
        severity: 'warning',
        category: 'Vendors',
        title: 'Vendor registrations awaiting review',
        detail: `${pendingVendorsCount} vendor ${pendingVendorsCount === 1 ? 'profile requires' : 'profiles require'} independent approval.`,
        href: '/directory/vendors',
        count: pendingVendorsCount,
      });
    }
    if (draftOrdersCount > 0) {
      alerts.push({
        id: 'draft-po-approvals',
        severity: 'info',
        category: 'Procurement',
        title: 'Draft purchase orders pending approval',
        detail: `${draftOrdersCount} draft purchase ${draftOrdersCount === 1 ? 'order is' : 'orders are'} waiting for independent approval.`,
        href: '/purchasing',
        count: draftOrdersCount,
      });
    }
    if (expiredBatchesCount > 0) {
      alerts.push({
        id: 'expired-batches',
        severity: 'critical',
        category: 'Inventory',
        title: 'Expired stock batches on hand',
        detail: `${expiredBatchesCount} expiry-managed batch ${expiredBatchesCount === 1 ? 'lot has' : 'lots have'} passed expiry date.`,
        href: '/inventory',
        count: expiredBatchesCount,
      });
    }
    const firstBucket = expiringBatches[0];
    if (firstBucket && firstBucket.batchCount > 0) {
      alerts.push({
        id: `expiring-${firstBucket.days}d`,
        severity: 'warning',
        category: 'Inventory',
        title: `Batches expiring within ${firstBucket.windowLabel}`,
        detail: `${firstBucket.batchCount} active batch ${firstBucket.batchCount === 1 ? 'lot expires' : 'lots expire'} in ${firstBucket.windowLabel}.`,
        href: '/inventory',
        count: firstBucket.batchCount,
      });
    }

    const recentActivity: DirectorActivityItem[] = auditEvents.length
      ? auditEvents.map((e) => ({
          id: e.id,
          description: e.action.split(':')[0]!.replaceAll('.', ' · '),
          module: e.entityType,
          timestamp: e.createdAt.toISOString(),
          status: 'Recorded',
          href: '/audit',
        }))
      : notifications.map((n) => ({
          id: n.id,
          description: n.message,
          module: 'Workspace',
          timestamp: n.createdAt.toISOString(),
          status: 'Notified',
        }));

    return {
      organizationName: org?.name ?? 'AUREX',
      generatedAt: now.toISOString(),
      range: {
        preset: range.preset,
        from: range.from,
        to: range.to,
        label: range.label,
        granularity: range.granularity,
      },
      expiryThresholdsDays,
      employees: {
        total: totalEmployees,
        addedInPeriod: employeesAddedInPeriod,
        byDepartment,
        categoryBreakdownAvailable: false,
        performanceAvailable: false,
      },
      distributors: {
        total: totalDistributors,
        addedInPeriod: distributorsAddedInPeriod,
        ordersAvailable: false,
        salesAvailable: false,
        paymentsAvailable: false,
      },
      sales: {
        moduleAvailable: false,
        catalogProductCounts: {
          instrument: catCount('INSTRUMENT'),
          sparePart: catCount('SPARE_PART'),
          reagent: catCount('REAGENT'),
        },
      },
      service: {
        moduleAvailable: false,
      },
      finance: {
        currency: 'INR',
        approvedPurchaseOrderInr: String(poSummary?.approvedPurchaseInr ?? '0'),
        receivedGoodsInr: String(poSummary?.receivedGoodsInr ?? '0'),
        approvedOrderCount: Number(poSummary?.approvedOrderCount ?? 0),
        draftOrderCount: draftOrdersCount,
        excludedForeignCurrencyOrders: {
          count: excludedForeignCount,
          currencies: excludedCurrencies,
        },
        purchaseTrend: buildContinuousTrendSeries(
          range.from,
          range.to,
          range.granularity,
          purchaseTrendRows,
        ),
        salesInrAvailable: false,
        expenseInrAvailable: false,
        investmentInrAvailable: false,
      },
      inventory: {
        importPurchaseInr: String(poSummary?.importPurchaseInr ?? '0'),
        domesticPurchaseInr: String(poSummary?.domesticPurchaseInr ?? '0'),
        importReceivedInr: String(poSummary?.importReceivedInr ?? '0'),
        domesticReceivedInr: String(poSummary?.domesticReceivedInr ?? '0'),
        onHandByCategoryUnit,
        stockedSkuCount: Number(stockedSkuRows[0]?.stockedSkus ?? 0),
        catalogByCategory: {
          instrument: catCount('INSTRUMENT'),
          sparePart: catCount('SPARE_PART'),
          reagent: catCount('REAGENT'),
        },
        trackingBreakdown: {
          serialProducts: trackCount('SERIAL'),
          batchProducts: trackCount('BATCH'),
          quantityProducts: trackCount('QUANTITY'),
        },
        expiringBatches,
        expiredBatchesCount,
        lowStockAvailable: false,
        valuationAvailable: false,
      },
      alerts,
      recentActivity,
    };
  }

  async getEmployeesAnalytics(
    actor: Actor,
    query: DirectorDetailQuery,
  ): Promise<DirectorEmployeesResponse> {
    const db = database();
    const orgId = actor.orgId;
    const range = resolveDirectorDateRange(query.preset, query.from, query.to);

    const listWhere = {
      orgId,
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { email: { contains: query.search } },
              { territory: { contains: query.search } },
              { responsibilities: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [
      org,
      totalEmployees,
      addedInPeriod,
      departments,
      deptGroups,
      territoryGroups,
      filteredTotal,
      rows,
    ] = await Promise.all([
      db.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
      db.employee.count({ where: { orgId } }),
      db.employee.count({ where: { orgId, createdAt: { gte: range.start, lte: range.end } } }),
      db.department.findMany({
        where: { orgId },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      db.employee.groupBy({
        by: ['departmentId'],
        where: { orgId },
        _count: { _all: true },
      }),
      db.employee.groupBy({
        by: ['territory'],
        where: { orgId },
        _count: { _all: true },
      }),
      db.employee.count({ where: listWhere }),
      db.employee.findMany({
        where: listWhere,
        select: {
          id: true,
          name: true,
          email: true,
          departmentId: true,
          territory: true,
          responsibilities: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'desc' }, { name: 'asc' }],
        take: query.pageSize,
        skip: (query.page - 1) * query.pageSize,
      }),
    ]);

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const countByDept = new Map(deptGroups.map((g) => [g.departmentId, g._count._all]));

    const byDepartment = departments.map((d) => ({
      departmentId: d.id,
      departmentName: d.name,
      count: countByDept.get(d.id) ?? 0,
    }));

    let unassigned = 0;
    for (const [deptId, cnt] of countByDept.entries()) {
      if (!deptMap.has(deptId)) unassigned += cnt;
    }
    if (unassigned > 0) {
      byDepartment.push({
        departmentId: 'unassigned',
        departmentName: 'Unassigned',
        count: unassigned,
      });
    }
    byDepartment.sort((a, b) => b.count - a.count || a.departmentName.localeCompare(b.departmentName));

    const byTerritory = territoryGroups
      .map((g) => ({
        territory: g.territory.trim() || 'Unspecified territory',
        count: g._count._all,
      }))
      .sort((a, b) => b.count - a.count || a.territory.localeCompare(b.territory));

    const distinctTerritories = territoryGroups.filter((g) => g.territory.trim().length > 0).length;
    const staffedDepartments = byDepartment.filter(
      (d) => d.departmentId !== 'unassigned' && d.count > 0,
    ).length;

    return {
      organizationName: org?.name ?? 'AUREX',
      range: {
        preset: range.preset,
        from: range.from,
        to: range.to,
        label: range.label,
      },
      summary: {
        totalEmployees,
        addedInPeriod,
        staffedDepartments,
        totalDepartments: departments.length,
        distinctTerritories,
        categoryBreakdownAvailable: false,
        performanceAvailable: false,
      },
      byDepartment,
      byTerritory,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total: filteredTotal,
      },
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        departmentId: r.departmentId,
        departmentName: deptMap.get(r.departmentId) ?? 'Unassigned',
        territory: r.territory,
        responsibilities: r.responsibilities,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async getDistributorsAnalytics(
    actor: Actor,
    query: DirectorDetailQuery,
  ): Promise<DirectorDistributorsResponse> {
    const db = database();
    const orgId = actor.orgId;
    const range = resolveDirectorDateRange(query.preset, query.from, query.to);

    const listWhere = {
      orgId,
      isDistributor: true,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { email: { contains: query.search } },
              { phone: { contains: query.search } },
              { address: { contains: query.search } },
            ],
          }
        : {}),
    };

    const trendQuery =
      range.granularity === 'month'
        ? db.$queryRaw<{ bucket: string; cnt: bigint | number }[]>`
            SELECT
              DATE_FORMAT(DATE_ADD(c.createdAt, INTERVAL 330 MINUTE), '%Y-%m') AS bucket,
              COUNT(*) AS cnt
            FROM Customer c
            WHERE c.orgId = ${orgId}
              AND c.isDistributor = true
              AND c.createdAt >= ${range.start}
              AND c.createdAt <= ${range.end}
            GROUP BY bucket
            ORDER BY bucket ASC
          `
        : range.granularity === 'week'
          ? db.$queryRaw<{ bucket: string; cnt: bigint | number }[]>`
              SELECT
                DATE_FORMAT(
                  DATE_SUB(DATE(DATE_ADD(c.createdAt, INTERVAL 330 MINUTE)), INTERVAL WEEKDAY(DATE_ADD(c.createdAt, INTERVAL 330 MINUTE)) DAY),
                  '%Y-%m-%d'
                ) AS bucket,
                COUNT(*) AS cnt
              FROM Customer c
              WHERE c.orgId = ${orgId}
                AND c.isDistributor = true
                AND c.createdAt >= ${range.start}
                AND c.createdAt <= ${range.end}
              GROUP BY bucket
              ORDER BY bucket ASC
            `
          : db.$queryRaw<{ bucket: string; cnt: bigint | number }[]>`
              SELECT
                DATE_FORMAT(DATE_ADD(c.createdAt, INTERVAL 330 MINUTE), '%Y-%m-%d') AS bucket,
                COUNT(*) AS cnt
              FROM Customer c
              WHERE c.orgId = ${orgId}
                AND c.isDistributor = true
                AND c.createdAt >= ${range.start}
                AND c.createdAt <= ${range.end}
              GROUP BY bucket
              ORDER BY bucket ASC
            `;

    const [
      org,
      registeredDistributors,
      addedInPeriod,
      totalCustomers,
      trendRows,
      filteredTotal,
      rows,
    ] = await Promise.all([
      db.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
      db.customer.count({ where: { orgId, isDistributor: true } }),
      db.customer.count({
        where: { orgId, isDistributor: true, createdAt: { gte: range.start, lte: range.end } },
      }),
      db.customer.count({ where: { orgId } }),
      trendQuery,
      db.customer.count({ where: listWhere }),
      db.customer.findMany({
        where: listWhere,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          address: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'desc' }, { name: 'asc' }],
        take: query.pageSize,
        skip: (query.page - 1) * query.pageSize,
      }),
    ]);

    const continuousTrend = buildContinuousTrendSeries(
      range.from,
      range.to,
      range.granularity,
      trendRows.map((r) => ({
        bucket: r.bucket,
        approvedInr: '0',
        receivedInr: '0',
        orderCount: r.cnt,
      })),
    ).map((pt) => ({
      bucket: pt.bucket,
      label: pt.label,
      count: pt.orderCount,
    }));

    return {
      organizationName: org?.name ?? 'AUREX',
      range: {
        preset: range.preset,
        from: range.from,
        to: range.to,
        label: range.label,
      },
      summary: {
        registeredDistributors,
        addedInPeriod,
        totalCustomers,
        directCustomers: Math.max(0, totalCustomers - registeredDistributors),
        ordersAvailable: false,
        salesAvailable: false,
        paymentsAvailable: false,
      },
      registrationTrend: continuousTrend,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total: filteredTotal,
      },
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        phone: r.phone,
        address: r.address,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }
}
