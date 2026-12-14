'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { Plus, Search, X, ArrowRight, Pencil, Building2 } from 'lucide-react';
import { schemas, type Actor, type MasterKind } from '@aurex/contracts';
import { mutate } from './api';
type Row = Record<string, unknown> & { id: string; name: string; version: number; status?: string };
type Field = { name: string; label: string; type?: string; options?: string[] };
export const fieldConfig: Record<MasterKind, Field[]> = {
  departments: [
    { name: 'name', label: 'Department name' },
    { name: 'description', label: 'Description' },
  ],
  locations: [
    { name: 'name', label: 'Location name' },
    { name: 'code', label: 'Location code' },
    { name: 'address', label: 'Address' },
  ],
  vendors: [
    { name: 'name', label: 'Vendor name' },
    { name: 'type', label: 'Vendor type', options: ['DOMESTIC', 'OVERSEAS'] },
    { name: 'country', label: 'Country code (IN, US...)' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'phone', label: 'Phone' },
    { name: 'address', label: 'Address' },
    { name: 'paymentTerms', label: 'Payment terms' },
  ],
  products: [
    { name: 'name', label: 'Product name' },
    { name: 'sku', label: 'SKU' },
    { name: 'category', label: 'Category', options: ['INSTRUMENT', 'SPARE_PART', 'REAGENT'] },
    { name: 'brand', label: 'Brand' },
    { name: 'unit', label: 'Base unit (piece, pack...)' },
    { name: 'tracking', label: 'Tracking method', options: ['SERIAL', 'BATCH', 'QUANTITY'] },
    { name: 'expiryManaged', label: 'Track expiry dates', type: 'checkbox' },
  ],
  customers: [
    { name: 'name', label: 'Customer name' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'phone', label: 'Phone' },
    { name: 'address', label: 'Address' },
    { name: 'isDistributor', label: 'Distributor account', type: 'checkbox' },
  ],
  employees: [
    { name: 'name', label: 'Full name' },
    { name: 'email', label: 'Work email', type: 'email' },
    { name: 'departmentId', label: 'Department' },
    { name: 'territory', label: 'Territory' },
    { name: 'responsibilities', label: 'Responsibilities' },
  ],
};
export function Directory({
  kind,
  data,
  actor,
  departments,
}: {
  kind: MasterKind;
  data: { items: Row[]; total: number; page: number };
  actor: Actor;
  departments: Row[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Row | null | undefined>();
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const mutation = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => mutate(path, body),
    onSuccess: () => {
      setMessage('');
      router.refresh();
    },
    onError: (e: Error) => setMessage(e.message),
  });
  const title =
    kind === 'products' ? 'Product catalog' : kind.charAt(0).toUpperCase() + kind.slice(1);
  const writable = actor.permissions.includes('masters.write');
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">SHARED BUSINESS RECORDS</div>
          <h1>{title}</h1>
          <p>
            {kind === 'vendors'
              ? 'Build trusted partnerships with independent review and a shared vendor register.'
              : 'A single, consistent source for your team’s operational records.'}
          </p>
        </div>
        {writable && (
          <button className="button primary" onClick={() => setEditing(null)}>
            <Plus size={16} /> Add{' '}
            {kind === 'employees' ? 'person' : kind === 'products' ? 'product' : kind.slice(0, -1)}
          </button>
        )}
      </div>
      <section className="panel table-panel">
        <div className="table-toolbar">
          <h2>
            All {kind} <span className="count">{data.total}</span>
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              router.push(`/directory/${kind}?search=${encodeURIComponent(search)}`);
            }}
            className="search"
          >
            <Search size={16} />
            <input
              aria-label={`Search ${kind}`}
              placeholder="Search by name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </form>
        </div>
        {message && (
          <p className="error" role="alert">
            {message}
          </p>
        )}
        {data.items.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>
                    {kind === 'vendors'
                      ? 'Type / country'
                      : kind === 'products'
                        ? 'SKU / category'
                        : 'Details'}
                  </th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="record-name">
                        <span className="record-icon">
                          <Building2 size={16} />
                        </span>
                        {row.name}
                      </span>
                    </td>
                    <td>
                      {String(
                        row.sku ?? row.email ?? row.code ?? row.description ?? row.type ?? '',
                      )}
                      {row.country ? ` · ${row.country}` : ''}
                    </td>
                    <td>
                      <span className={'status ' + (row.status ?? 'active').toLowerCase()}>
                        {row.status ?? 'ACTIVE'}
                      </span>
                    </td>
                    <td>
                      <div className="row-actions">
                        {writable &&
                          (!row.status || ['DRAFT', 'REJECTED'].includes(row.status)) && (
                            <button
                              className="icon-button"
                              aria-label={`Edit ${row.name}`}
                              onClick={() => setEditing(row)}
                            >
                              <Pencil size={15} />
                            </button>
                          )}
                        {kind === 'vendors' &&
                          writable &&
                          ['DRAFT', 'REJECTED'].includes(row.status!) && (
                            <button
                              className="small-button"
                              disabled={mutation.isPending}
                              onClick={() =>
                                mutation.mutate({
                                  path: `masters/vendors/${row.id}/submit`,
                                  body: { version: row.version },
                                })
                              }
                            >
                              Submit <ArrowRight size={12} />
                            </button>
                          )}
                        {kind === 'vendors' &&
                          row.status === 'SUBMITTED' &&
                          actor.permissions.includes('vendors.review') && (
                            <>
                              <button
                                className="small-button"
                                disabled={mutation.isPending}
                                onClick={() =>
                                  mutation.mutate({
                                    path: `masters/vendors/${row.id}/review`,
                                    body: {
                                      version: row.version,
                                      decision: 'APPROVED',
                                      reason: 'Reviewed and approved by operations.',
                                    },
                                  })
                                }
                              >
                                Approve
                              </button>
                              <button
                                className="small-button"
                                disabled={mutation.isPending}
                                onClick={() => {
                                  const reason = prompt('Reason for rejection');
                                  if (reason)
                                    mutation.mutate({
                                      path: `masters/vendors/${row.id}/review`,
                                      body: { version: row.version, decision: 'REJECTED', reason },
                                    });
                                }}
                              >
                                Reject
                              </button>
                            </>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <Building2 size={32} />
            <h3>No {kind} yet.</h3>
            <p>Add your first record to establish a shared foundation for your operations.</p>
            {writable && (
              <button className="button secondary" onClick={() => setEditing(null)}>
                <Plus size={15} /> Create a record
              </button>
            )}
          </div>
        )}
        <div className="table-pagination">
          <span>
            {data.total} records · page {data.page}
          </span>
          <div>
            <button
              className="small-button"
              disabled={data.page === 1}
              onClick={() => router.push(`/directory/${kind}?page=${data.page - 1}`)}
            >
              Previous
            </button>
            <button
              className="small-button"
              disabled={data.page * 25 >= data.total}
              onClick={() => router.push(`/directory/${kind}?page=${data.page + 1}`)}
            >
              Next
            </button>
          </div>
        </div>
      </section>
      {editing !== undefined && (
        <RecordForm
          key={editing?.id ?? 'new'}
          kind={kind}
          row={editing}
          departments={departments}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  );
}
function RecordForm({
  kind,
  row,
  departments,
  onClose,
}: {
  kind: MasterKind;
  row: Row | null;
  departments: Row[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const defaults = Object.fromEntries(
    fieldConfig[kind].map((f) => [
      f.name,
      row?.[f.name] ??
        (f.type === 'checkbox'
          ? false
          : (f.options?.[0] ?? (f.name === 'country' ? 'IN' : f.name === 'unit' ? 'piece' : ''))),
    ]),
  );
  const { register, handleSubmit } = useForm<Record<string, unknown>>({ defaultValues: defaults });
  const save = useMutation({
    mutationFn: async (values: Record<string, unknown>) => {
      const valid = schemas[kind].safeParse(values);
      if (!valid.success)
        throw new Error(
          valid.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' '),
        );
      return mutate(
        `masters/${kind}${row ? '/' + row.id : ''}`,
        row ? { version: row.version, data: valid.data } : valid.data,
        row ? 'PATCH' : 'POST',
        key,
      );
    },
    onSuccess: () => {
      router.refresh();
      onClose();
    },
    onError: (e: Error) => setError(e.message),
  });
  return (
    <div className="modal-backdrop">
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="form-title">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">{row ? 'UPDATE RECORD' : 'NEW RECORD'}</span>
            <h2 id="form-title">
              {row ? 'Edit' : 'Add'} {kind === 'employees' ? 'person' : kind.slice(0, -1)}
            </h2>
          </div>
          <button className="icon-button" aria-label="Close form" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <form
          onSubmit={handleSubmit((values) => {
            setError('');
            save.mutate(values);
          })}
        >
          <div className="form-grid">
            {fieldConfig[kind].map((f) => (
              <label key={f.name} className={f.type === 'checkbox' ? 'checkbox-label' : ''}>
                {f.type !== 'checkbox' && f.label}
                {f.name === 'departmentId' ? (
                  <select {...register(f.name)}>
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                ) : f.options ? (
                  <select {...register(f.name)}>
                    {f.options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <input type={f.type ?? 'text'} {...register(f.name)} />
                )}
                {f.type === 'checkbox' && f.label}
              </label>
            ))}
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="button primary" disabled={save.isPending}>
              {save.isPending ? 'Saving...' : 'Save record'}
              <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
