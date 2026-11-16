/** Tabel data generik dengan sorting & pagination. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/utils/cn';
import { Button } from './button';
import { Select } from './primitives';

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number | null;
  className?: string;
  headerClassName?: string;
}

export interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  empty?: ReactNode;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  dense?: boolean;
}

export function DataTable<T>({ rows, columns, rowKey, onRowClick, pageSize: initialPageSize = 15, empty, initialSort, dense }: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(initialSort ?? null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const get = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (va === vb) return 0;
      if (va === null || va === undefined || va === '') return 1;
      if (vb === null || vb === undefined || vb === '') return -1;
      const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'id', { numeric: true });
      return sort.dir === 'asc' ? r : -r;
    });
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);
  const pageRows = sorted.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key: string) => {
    setSort((s) => (!s || s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : null));
  };

  return (
    <div className="glass overflow-hidden rounded-[22px]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={cn('border-b border-ios-separator px-4 py-2.5 font-semibold whitespace-nowrap', c.headerClassName)}>
                  {c.sortValue ? (
                    <button className="inline-flex items-center gap-1 hover:text-slate-800" onClick={() => toggleSort(c.key)}>
                      {c.header}
                      {sort?.key === c.key ? sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ios-separator">
            {pageRows.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-sm text-slate-500">
                  {empty ?? 'Tidak ada data.'}
                </td>
              </tr>
            )}
            {pageRows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn('transition-colors', onRowClick && 'cursor-pointer hover:bg-white/60 active:bg-navy-500/10')}>
                {columns.map((c) => (
                  <td key={c.key} className={cn('px-4 align-top', dense ? 'py-2' : 'py-3', c.className)}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ios-separator bg-white/30 px-4 py-2.5 text-xs text-slate-600">
        <span>
          {sorted.length === 0 ? '0 data' : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, sorted.length)} dari ${sorted.length} data`}
        </span>
        <div className="flex items-center gap-2">
          <Select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="h-7 w-auto py-0 text-xs"
            aria-label="Baris per halaman"
          >
            {[10, 15, 25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n} / hal
              </option>
            ))}
          </Select>
          <Button size="icon-sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Sebelumnya">
            <ChevronLeft />
          </Button>
          <span>
            {page} / {pages}
          </span>
          <Button size="icon-sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Berikutnya">
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
