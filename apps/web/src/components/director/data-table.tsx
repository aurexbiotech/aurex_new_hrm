'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { EmptyState } from './states';

export type DataTableColumn<T> = {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => ReactNode;
};

export function DataTable<T extends { id?: string }>({
  title,
  rows,
  columns,
  searchPlaceholder = 'Filter records…',
  searchText,
  pageSize = 8,
  emptyTitle = 'No records found',
  emptyDescription = 'No matching entries exist for the current filter.',
}: {
  title?: string;
  rows: T[];
  columns: DataTableColumn<T>[];
  searchPlaceholder?: string;
  searchText?: (row: T) => string;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !searchText) return rows;
    return rows.filter((row) => searchText(row).toLowerCase().includes(q));
  }, [query, rows, searchText]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="dir-panel dir-table-card">
      {(title || searchText) && (
        <div className="dir-table-toolbar">
          {title && (
            <h3>
              {title} <span className="dir-table-count">{filtered.length}</span>
            </h3>
          )}
          {searchText && (
            <label className="dir-table-search">
              <Search size={14} />
              <input
                type="search"
                value={query}
                placeholder={searchPlaceholder}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </label>
          )}
        </div>
      )}

      {paged.length ? (
        <>
          <div className="table-scroll">
            <table className="dir-table">
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th key={col.key} style={{ textAlign: col.align ?? 'left' }}>
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paged.map((row, idx) => (
                  <tr key={row.id ?? String(idx)}>
                    {columns.map((col) => (
                      <td key={col.key} style={{ textAlign: col.align ?? 'left' }}>
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="dir-table-pagination">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <div className="dir-table-page-actions">
                <button
                  type="button"
                  className="small-button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="small-button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      )}
    </div>
  );
}
