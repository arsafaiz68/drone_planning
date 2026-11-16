import { useMemo, useState } from 'react';
import { FileJson, FileSpreadsheet, FileText, Sheet as SheetIcon } from 'lucide-react';
import { useDerived } from '@/hooks/useDerived';
import { Button } from '@/components/ui/button';
import { Card, CardContent, Field, Input, PageHeader, Select } from '@/components/ui/primitives';
import { Combobox } from '@/components/ui/combobox';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { buildReport, EMPTY_REPORT_FILTERS, REPORT_TYPES, type ReportFilters, type ReportType } from '@/services/reportService';
import { downloadCsv, downloadJson, downloadXlsx, stamp, type Row } from '@/services/exportService';
import { uniqueSorted } from '@/utils/filters';
import { PLAN_STATUSES } from '@/types';
import { toast } from '@/stores/uiStore';

export default function ReportsPage() {
  const d = useDerived();
  const [type, setType] = useState<ReportType>('all-locations');
  const [f, setF] = useState<ReportFilters>(EMPTY_REPORT_FILTERS);
  const report = useMemo(() => buildReport(type, f, d), [type, f, d]);
  const cols = useMemo(() => [...new Set(report.rows.flatMap((r) => Object.keys(r)))], [report]);
  const set = <K extends keyof ReportFilters>(k: K, v: ReportFilters[K]) => setF((x) => ({ ...x, [k]: v }));
  const fileBase = `laporan-${type}-${stamp()}`;

  const exportAll = async () => {
    try {
      await downloadXlsx(
        REPORT_TYPES.map((r) => {
          const rep = buildReport(r.id, f, d);
          return { name: r.label, rows: rep.rows.length ? rep.rows : [{ Keterangan: 'Tidak ada data' } as Row] };
        }),
        `laporan-penempatan-lengkap-${stamp()}.xlsx`,
      );
      toast.success('Laporan Excel lengkap diunduh');
    } catch (e) {
      toast.error('Gagal membuat Excel', (e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Laporan"
        description="Gabungan data sumber spreadsheet dan perencanaan lokal. Export tidak mengubah sumber data."
        actions={
          <Button variant="outline" onClick={exportAll} disabled={!d.idx.locations.length}>
            <SheetIcon /> Excel semua laporan
          </Button>
        }
      />
      <SourceNotice />
      <Card>
        <CardContent className="grid gap-3 pt-4 md:grid-cols-3 lg:grid-cols-6">
          <Field label="Jenis laporan" className="lg:col-span-2">
            <Select value={type} onChange={(e) => setType(e.target.value as ReportType)}>
              {REPORT_TYPES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit kerja">
            <Select value={f.unitKerja} onChange={(e) => set('unitKerja', e.target.value)}>
              <option value="">Semua</option>
              {uniqueSorted(d.idx.locations.map((l) => l.unitKerja)).map((u) => (
                <option key={u}>{u}</option>
              ))}
            </Select>
          </Field>
          <Field label="Lokasi">
            <Combobox
              options={d.idx.locations.filter((l) => !f.unitKerja || l.unitKerja === f.unitKerja).map((l) => ({ value: l.id, label: l.name, description: l.unitKerja }))}
              value={f.locationId || null}
              onChange={(v) => set('locationId', v ?? '')}
              placeholder="Semua lokasi"
            />
          </Field>
          <Field label="Status penempatan">
            <Select value={f.planStatus} onChange={(e) => set('planStatus', e.target.value as ReportFilters['planStatus'])}>
              <option value="">Semua</option>
              {PLAN_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status kesiapan">
            <Select value={f.readiness} onChange={(e) => set('readiness', e.target.value as ReportFilters['readiness'])}>
              <option value="">Semua</option>
              <option>Ready</option>
              <option>Partially Ready</option>
              <option>Not Ready</option>
            </Select>
          </Field>
          <Field label="Tanggal dari">
            <Input type="date" value={f.dateFrom} onChange={(e) => set('dateFrom', e.target.value)} />
          </Field>
          <Field label="Tanggal sampai">
            <Input type="date" value={f.dateTo} onChange={(e) => set('dateTo', e.target.value)} />
          </Field>
          <div className="flex items-end gap-2 md:col-span-3 lg:col-span-4">
            <Button variant="ghost" onClick={() => setF(EMPTY_REPORT_FILTERS)}>
              Reset filter
            </Button>
            <p className="text-[11px] text-slate-500">Filter status penempatan & rentang tanggal berlaku untuk laporan berbasis rencana; filter kesiapan memakai evaluasi lokal.</p>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-navy-900">
          {report.title} <span className="font-normal text-slate-500">· {report.rows.length} baris</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!report.rows.length} onClick={() => downloadXlsx([{ name: report.title, rows: report.rows, columns: cols }], `${fileBase}.xlsx`)}>
            <FileSpreadsheet /> Excel
          </Button>
          <Button size="sm" variant="outline" disabled={!report.rows.length} onClick={() => downloadCsv(report.rows, `${fileBase}.csv`, cols)}>
            <FileText /> CSV
          </Button>
          <Button size="sm" variant="outline" disabled={!report.rows.length} onClick={() => downloadJson({ report: report.title, generatedAt: new Date().toISOString(), filters: f, rows: report.rows }, `${fileBase}.json`)}>
            <FileJson /> JSON
          </Button>
        </div>
      </div>
      <div className="glass overflow-x-auto rounded-[22px]">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              {cols.map((c) => (
                <th key={c} className="px-2 py-2 font-semibold whitespace-nowrap">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!report.rows.length && (
              <tr>
                <td className="px-3 py-6 text-center text-slate-500" colSpan={Math.max(1, cols.length)}>
                  Tidak ada data untuk laporan & filter ini.
                </td>
              </tr>
            )}
            {report.rows.slice(0, 300).map((r, i) => (
              <tr key={i}>
                {cols.map((c) => (
                  <td key={c} className="max-w-[260px] px-2 py-1.5 align-top">
                    {String(r[c] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {report.rows.length > 300 && <p className="px-3 py-2 text-[11px] text-slate-500">Pratinjau menampilkan 300 baris pertama; export memuat seluruh baris.</p>}
      </div>
    </div>
  );
}
