/** Export laporan & data perencanaan (CSV, Excel, JSON) — seluruhnya di browser. */

export type Row = Record<string, string | number | null | undefined>;

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // cegah CSV/formula injection saat dibuka di Excel
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: Row[], columns?: string[]): string {
  const cols = columns ?? [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const lines = [cols.map(csvEscape).join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))];
  return '﻿' + lines.join('\r\n'); // BOM agar Excel membaca UTF-8
}

export function downloadCsv(rows: Row[], filename: string, columns?: string[]) {
  triggerDownload(new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' }), filename);
}

export function downloadJson(data: unknown, filename: string) {
  triggerDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
}

export interface SheetSpec {
  name: string;
  rows: Row[];
  columns?: string[];
}

export async function downloadXlsx(sheets: SheetSpec[], filename: string) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const s of sheets) {
    const cols = s.columns ?? [...new Set(s.rows.flatMap((r) => Object.keys(r)))];
    const aoa = [cols, ...s.rows.map((r) => cols.map((c) => r[c] ?? ''))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = cols.map((c) => ({ wch: Math.min(60, Math.max(10, c.length + 2, ...s.rows.slice(0, 200).map((r) => String(r[c] ?? '').length + 1))) }));
    let name = s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet';
    let i = 2;
    while (used.has(name)) name = `${name.slice(0, 28)} ${i++}`;
    used.add(name);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  XLSX.writeFile(wb, filename);
}

export async function readTextFile(file: File): Promise<string> {
  return file.text();
}
