'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  LoaderCircle,
  MapPin,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  directorDetailQuerySchema,
  type DirectorDatePreset,
  type DirectorEmployeesResponse,
} from '@aurex/contracts';
import { formatCount, formatISTDateTime } from '@/lib/format';
import { KpiCard } from './kpi-card';
import { KpiUnavailableCard } from './kpi-unavailable-card';
import { ChartCard, HorizontalBarList } from './chart-card';
import { EmptyState, ErrorState } from './states';

function EmployeesDetailInner({ initialData }: { initialData: DirectorEmployeesResponse }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const rawPreset = (searchParams.get('preset') as DirectorDatePreset | null) ?? initialData.range.preset;
  const rawFrom = searchParams.get('from') ?? undefined;
  const rawTo = searchParams.get('to') ?? undefined;
  const rawPage = searchParams.get('page') ?? '1';
  const rawSearch = searchParams.get('search') ?? '';
  const rawDept = searchParams.get('departmentId') ?? undefined;

  const parsed = directorDetailQuerySchema.safeParse({
    preset: rawPreset,
    ...(rawFrom ? { from: rawFrom } : {}),
    ...(rawTo ? { to: rawTo } : {}),
    page: rawPage,
    search: rawSearch,
    ...(rawDept ? { departmentId: rawDept } : {}),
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
    !q.departmentId &&
    (q.preset !== 'custom' || (q.from === initialData.range.from && q.to === initialData.range.to));

  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: [
      'director-employees',
      q.preset,
      q.from ?? '',
      q.to ?? '',
      q.page,
      q.search,
      q.departmentId ?? '',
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
      if (q.departmentId) qs.set('departmentId', q.departmentId);
      const res = await fetch(`/api/v1/director/employees?${qs.toString()}`, {
        cache: 'no-store',
        signal,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not load employee analytics.');
      }
      return (await res.json()) as DirectorEmployeesResponse;
    },
    initialData: matchesInitial ? initialData : undefined,
    staleTime: 15_000,
    retry: 1,
  });

  if (isError && !data) {
    return (
      <section className="dir-panel">
        <ErrorState
          title="Unable to load Employee Analytics"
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
            <span className="dir-eyebrow">EMPLOYEE ANALYTICS · {view.organizationName}</span>
            <h2>Employee Data &amp; Performance</h2>
            <p className="dir-page-subtitle">
              Organization-wide headcount across departments and territories, alongside readiness for
              functional categories and performance tracking.
            </p>
          </div>
          <div className="dir-banner-status">
            {isFetching && (
              <span className="dir-updating-pill" role="status">
                <LoaderCircle size={13} className="spin" /> Updating…
              </span>
            )}
            <span className="dir-period-chip">{periodTag}</span>
            <Link href="/directory/employees" className="button secondary">
              Open People directory
            </Link>
          </div>
        </div>

        <div className="dir-kpi-grid-4">
          <KpiCard
            title="Total Employees"
            value={formatCount(view.summary.totalEmployees)}
            subtitle="All registered staff"
            freshness="snapshot"
            icon={<Users size={17} />}
            tone="blue"
          />
          <KpiCard
            title="Added in Period"
            value={formatCount(view.summary.addedInPeriod)}
            subtitle={view.range.label}
            freshness="period_total"
            icon={<UserPlus size={17} />}
            tone="teal"
          />
          <KpiCard
            title="Staffed Departments"
            value={`${formatCount(view.summary.staffedDepartments)} / ${formatCount(view.summary.totalDepartments)}`}
            subtitle="Departments with ≥1 employee"
            freshness="snapshot"
            icon={<Building2 size={17} />}
            tone="green"
          />
          <KpiCard
            title="Assigned Territories"
            value={formatCount(view.summary.distinctTerritories)}
            subtitle="Distinct non-empty territories"
            freshness="snapshot"
            icon={<MapPin size={17} />}
            tone="blue"
          />
        </div>

        <div className="dir-kpi-grid-2">
          <KpiUnavailableCard
            title="Sales / Service / Admin Category Split"
            statusLabel="Data Not Available Yet"
            reason="Department records do not yet carry a standardized Sales, Service, or Administration category field."
          />
          <KpiUnavailableCard
            title="Employee Performance Indicator"
            statusLabel="Module Pending"
            reason="No performance target, sales achievement, or service-ticket KPI model exists yet; artificial scores are never shown."
          />
        </div>
      </section>

      <section className="dir-section">
        <div className="dir-two-col">
          <ChartCard
            title="Employees by Department"
            subtitle="Includes all registered departments in the organization"
            periodLabel="Current snapshot"
            empty={view.byDepartment.length === 0}
            emptyTitle="No departments found"
            emptyDescription="Create departments in the directory to track team staffing."
          >
            <HorizontalBarList
              items={view.byDepartment.map((d) => ({
                label: d.departmentName,
                value: d.count,
                color: d.count === 0 ? '#cbd5dc' : '#1d6fa5',
              }))}
              formatValue={(v) => `${formatCount(v)} staff`}
            />
          </ChartCard>

          <ChartCard
            title="Employees by Territory"
            subtitle="Geographic/operational coverage based on Employee.territory"
            periodLabel="Current snapshot"
            empty={view.byTerritory.length === 0}
            emptyTitle="No employees registered yet"
            emptyDescription="Register employees with territories to inspect regional coverage."
          >
            <HorizontalBarList
              items={view.byTerritory.map((t) => ({
                label: t.territory,
                value: t.count,
                color: t.territory === 'Unspecified territory' ? '#94a3b8' : '#087f7c',
              }))}
              formatValue={(v) => `${formatCount(v)} staff`}
            />
          </ChartCard>
        </div>
      </section>

      <section className="dir-section">
        <div className="dir-panel dir-table-card">
          <div className="dir-table-toolbar">
            <h3>
              Employee Directory <span className="dir-table-count">{view.pagination.total}</span>
            </h3>
            <div className="dir-detail-filters">
              <select
                aria-label="Filter by department"
                className="dir-filter-select"
                value={q.departmentId ?? ''}
                onChange={(e) =>
                  updateParams({ departmentId: e.target.value || undefined, page: '1' })
                }
              >
                <option value="">All departments</option>
                {view.byDepartment
                  .filter((d) => d.departmentId !== 'unassigned')
                  .map((d) => (
                    <option key={d.departmentId} value={d.departmentId}>
                      {d.departmentName} ({d.count})
                    </option>
                  ))}
              </select>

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
                  aria-label="Search employees"
                  placeholder="Search name, email, territory…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </form>
            </div>
          </div>

          {view.items.length ? (
            <>
              <div className="table-scroll">
                <table className="dir-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Department</th>
                      <th>Territory</th>
                      <th>Responsibilities</th>
                      <th>Added</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.items.map((emp) => (
                      <tr key={emp.id}>
                        <td>
                          <strong>{emp.name}</strong>
                          <small style={{ display: 'block', color: '#74818c' }}>{emp.email}</small>
                        </td>
                        <td>{emp.departmentName}</td>
                        <td>{emp.territory || '—'}</td>
                        <td>{emp.responsibilities || '—'}</td>
                        <td>{formatISTDateTime(emp.createdAt)}</td>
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
              title="No matching employees"
              description="No employee records match your current department or search filter."
            />
          )}
        </div>
      </section>
    </div>
  );
}

export function DirectorEmployeesView({
  initialData,
}: {
  initialData: DirectorEmployeesResponse;
}) {
  return (
    <Suspense fallback={<div className="dir-panel">Loading employee analytics…</div>}>
      <EmployeesDetailInner initialData={initialData} />
    </Suspense>
  );
}
