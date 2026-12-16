'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CreditCard,
  LoaderCircle,
  Network,
  Search,
  ShoppingCart,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  directorDetailQuerySchema,
  type DirectorDatePreset,
  type DirectorDistributorsResponse,
} from '@aurex/contracts';
import { formatCount, formatISTDateTime } from '@/lib/format';
import { KpiCard } from './kpi-card';
import { KpiUnavailableCard } from './kpi-unavailable-card';
import { ChartCard, DonutBreakdown, HorizontalBarList } from './chart-card';
import { EmptyState, ErrorState } from './states';

function DistributorsDetailInner({
  initialData,
}: {
  initialData: DirectorDistributorsResponse;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const rawPreset = (searchParams.get('preset') as DirectorDatePreset | null) ?? initialData.range.preset;
  const rawFrom = searchParams.get('from') ?? undefined;
  const rawTo = searchParams.get('to') ?? undefined;
  const rawPage = searchParams.get('page') ?? '1';
  const rawSearch = searchParams.get('search') ?? '';

  const parsed = directorDetailQuerySchema.safeParse({
    preset: rawPreset,
    ...(rawFrom ? { from: rawFrom } : {}),
    ...(rawTo ? { to: rawTo } : {}),
    page: rawPage,
    search: rawSearch,
  });

  const q = parsed.success
    ? parsed.data
    : {
        preset: initialData.range.preset,
        page: 1,
        pageSize: 20,
        search: '',
      };

  const [searchInput, setSearchInput] = useState(q.search);

  const updateParams = (updates: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const matchesInitial =
    q.preset === initialData.range.preset &&
    q.page === initialData.pagination.page &&
    q.search === '' &&
    (q.preset !== 'custom' || (q.from === initialData.range.from && q.to === initialData.range.to));

  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: [
      'director-distributors',
      q.preset,
      q.from ?? '',
      q.to ?? '',
      q.page,
      q.search,
    ],
    queryFn: async ({ signal }) => {
      const qs = new URLSearchParams({
        preset: q.preset,
        page: String(q.page),
        pageSize: String(q.pageSize),
      });
      if (q.from) qs.set('from', q.from);
      if (q.to) qs.set('to', q.to);
      if (q.search) qs.set('search', q.search);
      const res = await fetch(`/api/v1/director/distributors?${qs.toString()}`, {
        cache: 'no-store',
        signal,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not load distributor analytics.');
      }
      return (await res.json()) as DirectorDistributorsResponse;
    },
    initialData: matchesInitial ? initialData : undefined,
    staleTime: 15_000,
    retry: 1,
  });

  if (isError && !data) {
    return (
      <section className="dir-panel">
        <ErrorState
          title="Unable to load Distributor Analytics"
          message={error instanceof Error ? error.message : 'Request failed.'}
          onRetry={() => void refetch()}
        />
      </section>
    );
  }

  const view = data ?? initialData;
  const totalPages = Math.max(1, Math.ceil(view.pagination.total / view.pagination.pageSize));
  const periodTag = `${view.range.label} (${view.range.from} – ${view.range.to})`;

  return (
    <div className="dir-dashboard">
      <section className="dir-section">
        <div className="dir-exec-banner">
          <div>
            <Link href="/director" className="dir-back-link">
              <ArrowLeft size={14} /> Back to Executive Overview
            </Link>
            <span className="dir-eyebrow">DISTRIBUTOR ANALYTICS · {view.organizationName}</span>
            <h2>Distributor Network &amp; Activity</h2>
            <p className="dir-page-subtitle">
              Registered channel distributor accounts alongside pending order, sales, and payment
              tracking modules.
            </p>
          </div>
          <div className="dir-banner-status">
            {isFetching && (
              <span className="dir-updating-pill" role="status">
                <LoaderCircle size={13} className="spin" /> Updating…
              </span>
            )}
            <span className="dir-period-chip">{periodTag}</span>
            <Link href="/directory/customers" className="button secondary">
              Open Customer register
            </Link>
          </div>
        </div>

        <div className="dir-kpi-grid-3">
          <KpiCard
            title="Registered Distributors"
            value={formatCount(view.summary.registeredDistributors)}
            subtitle="Accounts flagged as distributors"
            tooltip="Derived from Customer records where isDistributor = true. Active status requires the Distributor workflow."
            freshness="snapshot"
            icon={<Network size={17} />}
            tone="teal"
          />
          <KpiCard
            title="Registered in Period"
            value={formatCount(view.summary.addedInPeriod)}
            subtitle={view.range.label}
            freshness="period_total"
            icon={<UserPlus size={17} />}
            tone="blue"
          />
          <KpiCard
            title="Total Customer Accounts"
            value={formatCount(view.summary.totalCustomers)}
            subtitle={`${formatCount(view.summary.registeredDistributors)} distributors · ${formatCount(view.summary.directCustomers)} direct`}
            freshness="snapshot"
            icon={<Users size={17} />}
            tone="neutral"
          />
        </div>

        <div className="dir-kpi-grid-3">
          <KpiUnavailableCard
            title="Distributor Orders"
            statusLabel="Module Pending"
            reason="Distributor order management is scheduled for the Sales & Distribution phase."
            icon={<ShoppingCart size={17} />}
            href="/roadmap"
          />
          <KpiUnavailableCard
            title="Distributor Sales (INR)"
            statusLabel="Module Pending"
            reason="Requires Distributor Sales & Invoice transaction records."
            icon={<TrendingUp size={17} />}
            href="/roadmap"
          />
          <KpiUnavailableCard
            title="Distributor Payments & Pending"
            statusLabel="Module Pending"
            reason="Pending payment balances require Finance Receivables & Payment receipts."
            icon={<CreditCard size={17} />}
            href="/roadmap"
          />
        </div>
      </section>

      <section className="dir-section">
        <div className="dir-two-col">
          <ChartCard
            title="Customer Account Mix"
            subtitle="Registered distributors vs. direct customer accounts"
            periodLabel="Current snapshot"
            empty={view.summary.totalCustomers === 0}
            emptyTitle="No customer accounts yet"
            emptyDescription="Add distributor or direct customer accounts in the Customer directory."
          >
            <DonutBreakdown
              centerLabel="Customers"
              centerValue={formatCount(view.summary.totalCustomers)}
              formatValue={(v) => `${formatCount(v)} accounts`}
              segments={[
                {
                  label: 'Distributors',
                  value: view.summary.registeredDistributors,
                  color: '#087f7c',
                },
                {
                  label: 'Direct Customers',
                  value: view.summary.directCustomers,
                  color: '#1d6fa5',
                },
              ]}
            />
          </ChartCard>

          <ChartCard
            title="Distributor Onboarding Trend"
            subtitle="New distributor registrations within the selected reporting period"
            periodLabel={view.range.label}
            empty={view.registrationTrend.length === 0}
            emptyTitle="No distributor registrations in this period"
            emptyDescription="Distributor accounts added within the selected date range will appear here."
          >
            <HorizontalBarList
              items={view.registrationTrend
                .filter((p) => p.count > 0)
                .map((p) => ({
                  label: p.label,
                  value: p.count,
                  color: '#087f7c',
                }))}
              formatValue={(v) => `${formatCount(v)} added`}
            />
          </ChartCard>
        </div>
      </section>

      <section className="dir-section">
        <div className="dir-panel dir-table-card">
          <div className="dir-table-toolbar">
            <h3>
              Registered Distributors <span className="dir-table-count">{view.pagination.total}</span>
            </h3>
            <form
              className="dir-table-search"
              onSubmit={(e) => {
                e.preventDefault();
                updateParams({ search: searchInput.trim() || undefined, page: '1' });
              }}
            >
              <Search size={14} />
              <input
                type="search"
                aria-label="Search distributors"
                placeholder="Search name, email, phone…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </form>
          </div>

          {view.items.length ? (
            <>
              <div className="table-scroll">
                <table className="dir-table">
                  <thead>
                    <tr>
                      <th>Distributor</th>
                      <th>Contact</th>
                      <th>Address</th>
                      <th>Orders / Sales / Payments</th>
                      <th>Registered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.items.map((dist) => (
                      <tr key={dist.id}>
                        <td>
                          <strong>{dist.name}</strong>
                        </td>
                        <td>
                          <div>{dist.email || '—'}</div>
                          <small style={{ color: '#74818c' }}>{dist.phone || ''}</small>
                        </td>
                        <td>{dist.address || '—'}</td>
                        <td>
                          <span className="dir-avail-pill pending">Module Pending</span>
                        </td>
                        <td>{formatISTDateTime(dist.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="dir-table-pagination">
                <span>
                  Page {view.pagination.page} of {totalPages} · {view.pagination.total} matching
                </span>
                <div className="dir-table-page-actions">
                  <button
                    type="button"
                    className="small-button"
                    disabled={view.pagination.page <= 1}
                    onClick={() => updateParams({ page: String(view.pagination.page - 1) })}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="small-button"
                    disabled={view.pagination.page >= totalPages}
                    onClick={() => updateParams({ page: String(view.pagination.page + 1) })}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          ) : (
            <EmptyState
              title="No matching distributors"
              description="No distributor accounts match your search filter."
            />
          )}
        </div>
      </section>
    </div>
  );
}

export function DirectorDistributorsView({
  initialData,
}: {
  initialData: DirectorDistributorsResponse;
}) {
  return (
    <Suspense fallback={<div className="dir-panel">Loading distributor analytics…</div>}>
      <DistributorsDetailInner initialData={initialData} />
    </Suspense>
  );
}
