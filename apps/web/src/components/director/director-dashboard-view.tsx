'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  Network,
  TrendingUp,
  ShoppingBag,
  Landmark,
  Boxes,
  Wrench,
  Package,
  Globe,
  Home,
  AlertTriangle,
  Briefcase,
  FolderKanban,
  FileBarChart2,
  LoaderCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  directorQuerySchema,
  type DirectorDatePreset,
  type DirectorOverview,
  type InventoryUnitStock,
} from '@aurex/contracts';
import { formatCount, formatINR, formatINRCompact } from '@/lib/format';
import { KpiCard } from './kpi-card';
import { KpiUnavailableCard } from './kpi-unavailable-card';
import { SectionHeader } from './section-header';
import { ChartCard, DonutBreakdown, HorizontalBarList } from './chart-card';
import { PurchaseTrendChart } from './purchase-trend-chart';
import { BusinessAlert } from './business-alert';
import { RecentActivity } from './recent-activity';
import { DataTable, type DataTableColumn } from './data-table';
import { ErrorState } from './states';

type DeptRow = {
  id: string;
  departmentName: string;
  count: number;
};

type StockUnitRow = InventoryUnitStock & { id: string };

const deptColumns: DataTableColumn<DeptRow>[] = [
  {
    key: 'department',
    header: 'Department',
    render: (row) => <strong>{row.departmentName}</strong>,
  },
  {
    key: 'headcount',
    header: 'Employees',
    align: 'right',
    render: (row) => formatCount(row.count),
  },
];

const categoryLabels: Record<InventoryUnitStock['category'], string> = {
  INSTRUMENT: 'Instruments',
  SPARE_PART: 'Spare Parts',
  REAGENT: 'Reagents',
};

const stockUnitColumns: DataTableColumn<StockUnitRow>[] = [
  {
    key: 'category',
    header: 'Category',
    render: (row) => <strong>{categoryLabels[row.category]}</strong>,
  },
  {
    key: 'unit',
    header: 'Unit',
    render: (row) => row.unit,
  },
  {
    key: 'skus',
    header: 'SKUs',
    align: 'right',
    render: (row) => formatCount(row.skuCount),
  },
  {
    key: 'qty',
    header: 'On hand',
    align: 'right',
    render: (row) => `${formatCount(row.quantity)} ${row.unit}`,
  },
];

function formatInventoryPreview(rows: InventoryUnitStock[]): string {
  if (!rows.length) return 'No stock movements posted yet';
  return rows
    .slice(0, 2)
    .map((r) => `${formatCount(r.quantity)} ${r.unit} (${categoryLabels[r.category]})`)
    .join(' · ');
}

function DirectorDashboardInner({ initialSummary }: { initialSummary: DirectorOverview }) {
  const searchParams = useSearchParams();
  const rawPreset = (searchParams.get('preset') as DirectorDatePreset | null) ?? initialSummary.range.preset;
  const rawFrom = searchParams.get('from') ?? undefined;
  const rawTo = searchParams.get('to') ?? undefined;

  const parsedQuery = directorQuerySchema.safeParse({
    preset: rawPreset,
    ...(rawFrom ? { from: rawFrom } : {}),
    ...(rawTo ? { to: rawTo } : {}),
  });

  const activePreset = parsedQuery.success ? parsedQuery.data.preset : initialSummary.range.preset;
  const activeFrom = parsedQuery.success ? parsedQuery.data.from : undefined;
  const activeTo = parsedQuery.success ? parsedQuery.data.to : undefined;

  const matchesInitial =
    activePreset === initialSummary.range.preset &&
    (activePreset !== 'custom' ||
      (activeFrom === initialSummary.range.from && activeTo === initialSummary.range.to));

  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['director-overview', activePreset, activeFrom ?? '', activeTo ?? ''],
    queryFn: async ({ signal }) => {
      const qs = new URLSearchParams({ preset: activePreset });
      if (activeFrom) qs.set('from', activeFrom);
      if (activeTo) qs.set('to', activeTo);
      const res = await fetch(`/api/v1/director/overview?${qs.toString()}`, {
        cache: 'no-store',
        signal,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not refresh Director analytics.');
      }
      return (await res.json()) as DirectorOverview;
    },
    initialData: matchesInitial ? initialSummary : undefined,
    staleTime: 15_000,
    retry: 1,
  });

  if (isError && !data) {
    return (
      <section className="dir-panel">
        <ErrorState
          title="Unable to load overview for selected period"
          message={error instanceof Error ? error.message : 'Request failed.'}
          onRetry={() => void refetch()}
        />
      </section>
    );
  }

  const summary = data ?? initialSummary;
  const importPurchaseNum = Number(summary.inventory.importPurchaseInr) || 0;
  const domesticPurchaseNum = Number(summary.inventory.domesticPurchaseInr) || 0;
  const totalPurchaseSplit = importPurchaseNum + domesticPurchaseNum;

  const totalCatalogSkus =
    summary.inventory.catalogByCategory.instrument +
    summary.inventory.catalogByCategory.sparePart +
    summary.inventory.catalogByCategory.reagent;

  const deptRows: DeptRow[] = summary.employees.byDepartment.map((d) => ({
    id: d.departmentId,
    departmentName: d.departmentName,
    count: d.count,
  }));

  const stockUnitRows: StockUnitRow[] = summary.inventory.onHandByCategoryUnit.map((r) => ({
    ...r,
    id: `${r.category}-${r.unit}`,
  }));

  const periodTag = `${summary.range.label} (${summary.range.from} – ${summary.range.to})`;
  const foreignExclusion = summary.finance.excludedForeignCurrencyOrders;

  return (
    <div className="dir-dashboard">
      {/* Executive Overview Strip */}
      <section aria-labelledby="exec-overview-heading" className="dir-section">
        <div className="dir-exec-banner">
          <div>
            <span className="dir-eyebrow">EXECUTIVE OVERVIEW · {summary.organizationName}</span>
            <h2 id="exec-overview-heading">Business Pulse</h2>
          </div>
          <div className="dir-banner-status">
            {isFetching && (
              <span className="dir-updating-pill" role="status">
                <LoaderCircle size={13} className="spin" /> Updating period…
              </span>
            )}
            <span className="dir-period-chip">{periodTag}</span>
          </div>
        </div>

        {foreignExclusion.count > 0 && (
          <div className="dir-currency-disclosure" role="note">
            <AlertTriangle size={15} />
            <span>
              {foreignExclusion.count} non-INR purchase{' '}
              {foreignExclusion.count === 1 ? 'order' : 'orders'} (
              {foreignExclusion.currencies.join(', ')}) excluded from INR financial totals because no
              FX conversion policy is configured.
            </span>
          </div>
        )}

        <div className="dir-kpi-grid-4">
          <KpiCard
            title="Total Employees"
            value={formatCount(summary.employees.total)}
            subtitle={`+${summary.employees.addedInPeriod} added in ${summary.range.label.toLowerCase()} · ${deptRows.length} depts`}
            freshness="snapshot"
            icon={<Users size={17} />}
            href="/director#employees"
            tone="blue"
          />
          <KpiCard
            title="Registered Distributors"
            value={formatCount(summary.distributors.total)}
            subtitle={`+${summary.distributors.addedInPeriod} registered in ${summary.range.label.toLowerCase()}`}
            tooltip="Count of customer accounts flagged as distributors. Active status and transaction totals require the Distributor module."
            freshness="snapshot"
            icon={<Network size={17} />}
            href="/director#distributors"
            tone="teal"
          />
          <KpiCard
            title="Approved Purchase Value"
            value={formatINRCompact(summary.finance.approvedPurchaseOrderInr)}
            tooltip={`Exact approved PO commitment (INR): ${formatINR(summary.finance.approvedPurchaseOrderInr)} across ${summary.finance.approvedOrderCount} orders. Period filter uses PurchaseOrder.createdAt (separate approval timestamps are not stored).`}
            subtitle={`${summary.finance.approvedOrderCount} approved POs (by PO created date) · ${summary.finance.draftOrderCount} draft`}
            freshness="period_total"
            icon={<ShoppingBag size={17} />}
            href="/director#finance"
            tone="blue"
          />
          <KpiCard
            title="Received Against Period POs"
            value={formatINRCompact(summary.finance.receivedGoodsInr)}
            tooltip={`Cumulative received value (PurchaseLine.received × unitPrice = ${formatINR(summary.finance.receivedGoodsInr)}) on approved INR POs created in this period. Individual receipt-date valuation is not tracked in the current schema; not treated as vendor payments or expenses.`}
            subtitle="Cumulative on period POs (not receipt-date)"
            freshness="point_in_time"
            icon={<CheckCircle2 size={17} />}
            href="/director#finance"
            tone="green"
          />
        </div>

        <div className="dir-kpi-grid-4">
          <KpiCard
            title="Inventory Overview"
            value={`${formatCount(summary.inventory.stockedSkuCount)} stocked SKUs`}
            tooltip="Units are tracked per product category and unit of measure; incompatible units are never summed together."
            subtitle={formatInventoryPreview(summary.inventory.onHandByCategoryUnit)}
            freshness="point_in_time"
            icon={<Boxes size={17} />}
            href="/director#inventory"
            tone="teal"
          />
          <KpiUnavailableCard
            title="Total Sales (INR)"
            statusLabel="Module Pending"
            reason="Sales Orders & Invoices module is not implemented yet."
            icon={<TrendingUp size={17} />}
            href="/roadmap"
          />
          <KpiUnavailableCard
            title="Total Expenses (INR)"
            statusLabel="Module Pending"
            reason="Expense accounting module is not implemented yet (PO commitments are not expenses)."
            icon={<Landmark size={17} />}
            href="/roadmap"
          />
          <KpiUnavailableCard
            title="Total Investments (INR)"
            statusLabel="Module Pending"
            reason="Investor Management module is scheduled for Phase 7."
            icon={<Briefcase size={17} />}
            href="/roadmap"
          />
        </div>
      </section>

      {/* Business Performance Overview Charts */}
      <section aria-labelledby="perf-overview-heading" className="dir-section">
        <div className="dir-section-head">
          <div className="dir-section-title-group">
            <span className="dir-section-num">★</span>
            <div>
              <div className="dir-section-title-row">
                <h2 id="perf-overview-heading">Business Performance Overview</h2>
                <span className="dir-avail-pill live">Server Aggregated</span>
              </div>
              <p>
                Interactive procurement trends, vendor origin mix, department headcount, and
                inventory distribution.
              </p>
            </div>
          </div>
        </div>

        <div className="dir-two-col">
          <ChartCard
            title="Purchase Trend (INR)"
            subtitle="Approved PO commitments (by PO creation date) vs. cumulative received value against those POs"
            periodLabel={summary.range.label}
            loading={isFetching && !data}
            empty={summary.finance.purchaseTrend.length === 0}
            emptyTitle="No approved purchases in this period"
            emptyDescription="Approve a purchase order within the selected dates to render the procurement trend."
          >
            <PurchaseTrendChart
              points={summary.finance.purchaseTrend}
              granularity={summary.range.granularity}
            />
          </ChartCard>

          <ChartCard
            title="Domestic vs. Overseas Procurement (INR)"
            subtitle={`Based on Vendor.type · Total included: ${formatINR(totalPurchaseSplit)}`}
            periodLabel={summary.range.label}
            loading={isFetching && !data}
            empty={totalPurchaseSplit === 0}
            emptyTitle="No procurement spend in this period"
            emptyDescription="Approve a domestic or overseas purchase order to view origin mix."
          >
            <DonutBreakdown
              centerLabel="Included INR"
              centerValue={formatINRCompact(totalPurchaseSplit)}
              formatValue={(v) => formatINRCompact(v)}
              segments={[
                { label: 'Domestic Vendors', value: domesticPurchaseNum, color: '#087f7c' },
                { label: 'Overseas (Import)', value: importPurchaseNum, color: '#1d6fa5' },
              ]}
            />
          </ChartCard>
        </div>

        <div className="dir-two-col">
          <ChartCard
            title="Employee Distribution by Department"
            subtitle="Includes all organization departments (zero-headcount departments included)"
            periodLabel="Current snapshot"
            empty={deptRows.length === 0}
            emptyTitle="No departments registered yet"
            emptyDescription="Create departments and register employees in the directory to see distribution."
          >
            <HorizontalBarList
              items={deptRows.map((d) => ({
                label: d.departmentName,
                value: d.count,
                color: d.count === 0 ? '#cbd5dc' : '#1d6fa5',
              }))}
              formatValue={(v) => `${formatCount(v)} staff`}
            />
          </ChartCard>

          <ChartCard
            title="Inventory Category Distribution"
            subtitle={`Catalog SKUs by category (${summary.inventory.trackingBreakdown.serialProducts} SERIAL · ${summary.inventory.trackingBreakdown.batchProducts} BATCH · ${summary.inventory.trackingBreakdown.quantityProducts} QUANTITY)`}
            periodLabel="Current snapshot"
            empty={totalCatalogSkus === 0}
            emptyTitle="No products registered yet"
            emptyDescription="Add Instruments, Spare Parts, or Reagents to the product catalog."
          >
            <DonutBreakdown
              centerLabel="Catalog SKUs"
              centerValue={formatCount(totalCatalogSkus)}
              formatValue={(v) => `${formatCount(v)} SKUs`}
              segments={[
                {
                  label: 'Instruments',
                  value: summary.inventory.catalogByCategory.instrument,
                  color: '#142d3c',
                },
                {
                  label: 'Spare Parts',
                  value: summary.inventory.catalogByCategory.sparePart,
                  color: '#1d6fa5',
                },
                {
                  label: 'Reagents',
                  value: summary.inventory.catalogByCategory.reagent,
                  color: '#087f7c',
                },
              ]}
            />
          </ChartCard>
        </div>
      </section>

      {/* Section 1: Employee Performance */}
      <section id="employees" className="dir-section">
        <SectionHeader
          number="01"
          title="Employee Data & Performance"
          subtitle="Headcount by department and readiness for Sales / Service / Admin performance tracking."
          availability="partial"
          actionHref="/directory/employees"
          actionLabel="Open People directory"
        />
        <div className="dir-kpi-grid-4">
          <KpiCard
            title="Total Employees"
            value={formatCount(summary.employees.total)}
            subtitle={`${deptRows.filter((d) => d.count > 0).length} of ${deptRows.length} departments staffed`}
            freshness="snapshot"
            icon={<Users size={17} />}
            href="/directory/employees"
            tone="blue"
          />
          <KpiCard
            title="Employees Added"
            value={formatCount(summary.employees.addedInPeriod)}
            subtitle={summary.range.label}
            freshness="period_total"
            icon={<Users size={17} />}
            tone="teal"
          />
          <KpiUnavailableCard
            title="Sales / Service / Admin Split"
            statusLabel="Data Not Available Yet"
            reason="Requires standardized department category mapping on Department records."
          />
          <KpiUnavailableCard
            title="Employee Performance Indicator"
            statusLabel="Module Pending"
            reason="No defined performance scoring formula or target tracking records exist yet."
          />
        </div>

        <DataTable
          title="Department Headcount Summary"
          rows={deptRows}
          columns={deptColumns}
          searchPlaceholder="Filter department…"
          searchText={(r) => r.departmentName}
          pageSize={6}
          emptyTitle="No departments created"
          emptyDescription="Create departments in the directory to track team staffing."
        />
      </section>

      {/* Section 2: Distributor Performance */}
      <section id="distributors" className="dir-section">
        <SectionHeader
          number="02"
          title="Distributor Data"
          subtitle="Registered distributor accounts alongside pending order, sales, and payment workflows."
          availability="partial"
          actionHref="/directory/customers"
          actionLabel="Open Customer / Distributor register"
        />
        <div className="dir-kpi-grid-4">
          <KpiCard
            title="Registered Distributors"
            value={formatCount(summary.distributors.total)}
            subtitle={`+${summary.distributors.addedInPeriod} added in ${summary.range.label.toLowerCase()}`}
            freshness="snapshot"
            icon={<Network size={17} />}
            href="/directory/customers"
            tone="teal"
          />
          <KpiUnavailableCard
            title="Distributor Orders"
            statusLabel="Module Pending"
            reason="Distributor order management is scheduled for the Sales & Distribution phase."
          />
          <KpiUnavailableCard
            title="Distributor Sales (INR)"
            statusLabel="Module Pending"
            reason="Requires Distributor Sales / Invoice records."
          />
          <KpiUnavailableCard
            title="Distributor Payments"
            statusLabel="Module Pending"
            reason="Pending and received distributor payment tracking requires Finance Receivables."
          />
        </div>
      </section>

      {/* Section 3: Sales Performance */}
      <section id="sales" className="dir-section">
        <SectionHeader
          number="03"
          title="Sales Data"
          subtitle="Product-category sales across Instruments, Spare Parts, and Reagents / Consumables."
          availability="pending"
          actionHref="/directory/products"
          actionLabel="View Product catalog"
        />
        <div className="dir-kpi-grid-4">
          <KpiUnavailableCard
            title="Instrument Sales (INR)"
            statusLabel="Module Pending"
            reason={`${summary.sales.catalogProductCounts.instrument} instruments in catalog. Sales revenue requires Sales Orders/Invoices.`}
            icon={<TrendingUp size={17} />}
          />
          <KpiUnavailableCard
            title="Parts Sales (INR)"
            statusLabel="Module Pending"
            reason={`${summary.sales.catalogProductCounts.sparePart} spare parts in catalog. Sales revenue requires Sales Orders/Invoices.`}
            icon={<Package size={17} />}
          />
          <KpiUnavailableCard
            title="Reagents / Consumables Sales"
            statusLabel="Module Pending"
            reason={`${summary.sales.catalogProductCounts.reagent} reagents in catalog. Inventory value is not counted as sales revenue.`}
            icon={<Boxes size={17} />}
          />
          <KpiCard
            title="Catalog Readiness"
            value={formatCount(totalCatalogSkus)}
            subtitle={`${summary.sales.catalogProductCounts.instrument} Instruments · ${summary.sales.catalogProductCounts.sparePart} Parts · ${summary.sales.catalogProductCounts.reagent} Reagents`}
            freshness="snapshot"
            icon={<Package size={17} />}
            href="/directory/products"
            tone="neutral"
          />
        </div>
      </section>

      {/* Section 4: Service Performance */}
      <section id="service" className="dir-section">
        <SectionHeader
          number="04"
          title="Service Data"
          subtitle="Field service tickets, engineer execution, and application support coverage."
          availability="pending"
          actionHref="/roadmap"
          actionLabel="View module roadmap"
        />
        <div className="dir-kpi-grid-2">
          <KpiUnavailableCard
            title="Service Details"
            statusLabel="Module Pending"
            reason="Service requests, completed/pending jobs, and engineer assignments are planned for Phase 5."
            icon={<Wrench size={17} />}
            href="/roadmap"
          />
          <KpiUnavailableCard
            title="Application Support Activity"
            statusLabel="Module Pending"
            reason="Application team tracking and installed-equipment visits require the Service Operations module."
            icon={<Wrench size={17} />}
            href="/roadmap"
          />
        </div>
      </section>

      {/* Section 5: Finance Overview */}
      <section id="finance" className="dir-section">
        <SectionHeader
          number="05"
          title="Finance Management (INR)"
          subtitle="Approved purchase commitments and received goods in INR alongside upcoming Sales, Expense, and Investment ledgers."
          availability="partial"
          actionHref="/purchasing"
          actionLabel="Open Purchasing"
        />
        <div className="dir-kpi-grid-4">
          <KpiCard
            title="Purchase INR (Approved POs)"
            value={formatINRCompact(summary.finance.approvedPurchaseOrderInr)}
            tooltip={`Exact PO commitment (by PO creation date): ${formatINR(summary.finance.approvedPurchaseOrderInr)} | Cumulative received against these POs: ${formatINR(summary.finance.receivedGoodsInr)}`}
            subtitle={`Received vs. POs: ${formatINRCompact(summary.finance.receivedGoodsInr)} · Not treated as expense`}
            freshness="period_total"
            icon={<Landmark size={17} />}
            href="/purchasing"
            tone="blue"
          />
          <KpiUnavailableCard
            title="Sales INR"
            statusLabel="Module Pending"
            reason="Requires Sales Invoices & Customer Receipts (Phase 4)."
            icon={<TrendingUp size={17} />}
          />
          <KpiUnavailableCard
            title="Expense in INR"
            statusLabel="Module Pending"
            reason="Requires Finance Expense ledger (purchase commitments are kept separate from expenses)."
            icon={<Landmark size={17} />}
          />
          <KpiUnavailableCard
            title="Investment in INR"
            statusLabel="Module Pending"
            reason="Requires Investor Management module (Phase 7)."
            icon={<Briefcase size={17} />}
          />
        </div>
      </section>

      {/* Section 6: Inventory Overview */}
      <section id="inventory" className="dir-section">
        <SectionHeader
          number="06"
          title="Inventory Data"
          subtitle="Import vs. Domestic purchase spend (INR), per-unit stock balances, and batch expiry readiness."
          availability="live"
          actionHref="/inventory"
          actionLabel="Open Inventory ledger"
        />
        <div className="dir-kpi-grid-4">
          <KpiCard
            title="Import Products Purchase (INR)"
            value={formatINRCompact(summary.inventory.importPurchaseInr)}
            tooltip={`Exact Import PO value (Overseas vendors): ${formatINR(summary.inventory.importPurchaseInr)} | Received: ${formatINR(summary.inventory.importReceivedInr)}`}
            subtitle={`Overseas vendors · Received ${formatINRCompact(summary.inventory.importReceivedInr)}`}
            freshness="period_total"
            icon={<Globe size={17} />}
            href="/purchasing"
            tone="blue"
          />
          <KpiCard
            title="Domestic Purchase (INR)"
            value={formatINRCompact(summary.inventory.domesticPurchaseInr)}
            tooltip={`Exact Domestic PO value: ${formatINR(summary.inventory.domesticPurchaseInr)} | Received: ${formatINR(summary.inventory.domesticReceivedInr)}`}
            subtitle={`Domestic vendors · Received ${formatINRCompact(summary.inventory.domesticReceivedInr)}`}
            freshness="period_total"
            icon={<Home size={17} />}
            href="/purchasing"
            tone="teal"
          />
          <KpiCard
            title="Expiring & Expired Batches"
            value={formatCount(
              summary.inventory.expiredBatchesCount +
                summary.inventory.expiringBatches.reduce((acc, b) => acc + b.batchCount, 0),
            )}
            tooltip="Disjoint expiry-managed batch counts with positive remaining stock; no batch is counted in more than one window."
            subtitle={`${summary.inventory.expiredBatchesCount} expired · ${summary.inventory.expiringBatches
              .map((b) => `${b.batchCount} (${b.windowLabel})`)
              .join(' · ')}`}
            freshness="point_in_time"
            icon={<AlertTriangle size={17} />}
            href="/inventory"
            tone={summary.inventory.expiredBatchesCount > 0 ? 'amber' : 'green'}
          />
          <KpiUnavailableCard
            title="Low-Stock & Stock Valuation"
            statusLabel="Data Not Available Yet"
            reason="Low-stock thresholds and inventory COGS valuation rules are not defined yet; purchase spend is reported separately."
            icon={<Boxes size={17} />}
          />
        </div>

        <DataTable
          title="On-Hand Stock Balances by Category & Unit"
          rows={stockUnitRows}
          columns={stockUnitColumns}
          searchPlaceholder="Filter category or unit…"
          searchText={(r) => `${categoryLabels[r.category]} ${r.unit}`}
          pageSize={6}
          emptyTitle="No stock on hand yet"
          emptyDescription="Post goods receipts against an approved PO to populate live stock balances."
        />
      </section>

      {/* Business Alerts & Recent Activity */}
      <section id="business-alerts" className="dir-section">
        <div className="dir-two-col">
          <div className="dir-panel">
            <div className="dir-panel-top">
              <div>
                <span className="dir-eyebrow">ATTENTION REQUIRED</span>
                <h3>Business Alerts</h3>
              </div>
              <span className="dir-period-chip">
                Expiry windows: {summary.expiryThresholdsDays.join('/')}d
              </span>
            </div>
            <BusinessAlert alerts={summary.alerts} />
          </div>

          <div className="dir-panel">
            <div className="dir-panel-top">
              <div>
                <span className="dir-eyebrow">LIVE FEED</span>
                <h3>Recent Business Activity</h3>
              </div>
              <Link href="/audit" className="dir-activity-link">
                Full log
              </Link>
            </div>
            <RecentActivity items={summary.recentActivity} />
          </div>
        </div>
      </section>

      {/* Planned Enterprise Modules */}
      <section id="planned-modules" className="dir-section">
        <SectionHeader
          number="07"
          title="Planned Enterprise Modules"
          subtitle="Additional management modules from the AUREX roadmap awaiting schema & workflow implementation."
          availability="pending"
          actionHref="/roadmap"
          actionLabel="Open full roadmap"
        />
        <div className="dir-kpi-grid-3">
          <KpiUnavailableCard
            title="Investors & Shareholding"
            statusLabel="Module Pending"
            reason="Investor profiles, lock-in periods (3/4/5 yrs), share certificates, and portal access are scheduled for Phase 7."
            icon={<Briefcase size={17} />}
            href="/roadmap"
          />
          <KpiUnavailableCard
            title="Projects & Turnkey Sites"
            statusLabel="Module Pending"
            reason="Construction/instrument integration projects, GPS site coordinates, quotes, and milestones are scheduled for Phase 6."
            icon={<FolderKanban size={17} />}
            href="/roadmap"
          />
          <KpiUnavailableCard
            title="Scheduled Executive Reports"
            statusLabel="Module Pending"
            reason="Automated PDF/CSV exports and scheduled Director reporting packs follow core financial reconciliation."
            icon={<FileBarChart2 size={17} />}
            href="/roadmap"
          />
        </div>
      </section>
    </div>
  );
}

export function DirectorDashboardView({ initialSummary }: { initialSummary: DirectorOverview }) {
  return (
    <Suspense fallback={<div className="dir-panel">Loading Director analytics…</div>}>
      <DirectorDashboardInner initialSummary={initialSummary} />
    </Suspense>
  );
}
