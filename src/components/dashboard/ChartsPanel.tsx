/**
 * Panel grafik dashboard.
 * Setiap kartu hanya menampilkan 5 data teratas (pie/donut: 5 teratas + "Lainnya" agar total tetap utuh).
 * Klik kartu → pop-up berisi grafik lengkap beserta tabel datanya.
 */
import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Maximize2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Derived } from '@/hooks/useDerived';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/primitives';
import { Dialog } from '@/components/ui/overlay';
import { READINESS_LABEL } from '@/services/normalizationService';
import { MARKER_COLORS, MARKER_LABELS, ACTIVE_STATUSES } from '@/constants';
import type { MarkerStatus, SourceReadiness } from '@/types';
import { placementStatus } from '@/utils/filters';

const NAVY = '#13315c';
const GREEN = '#16a34a';
const AMBER = '#f59e0b';
const RED = '#dc2626';
const GRAY = '#94a3b8';
const OTHER = '#cbd5e1';

/** Jumlah data yang ditampilkan pada kartu (sisanya di pop-up). */
const TOP_N = 5;

/** Singkat nama unit kerja untuk sumbu grafik (nama lengkap tetap di tooltip). */
function shortUnit(u: string): string {
  return u
    .replace(/Kantor Kesyahbandaran dan Otoritas Pelabuhan/i, 'KSOP')
    .replace(/Kantor Unit Penyelenggara Pelabuhan/i, 'UPP')
    .replace(/Balai Pengelola Transportasi Darat/i, 'BPTD')
    .replace(/Balai Teknik Perkeretaapian/i, 'BTP')
    .replace(/Balai Pengujian Laik Jalan dan Sertifikasi Kendaraan Bermotor/i, 'BPLJSKB')
    .replace(/Kelas\s+/gi, 'Kls ')
    .trim();
}

/** Urutkan menurun lalu ambil N teratas. */
function topBy<T>(rows: T[], value: (r: T) => number, n = TOP_N): T[] {
  return [...rows].sort((a, b) => value(b) - value(a)).slice(0, n);
}

interface Slice {
  name: string;
  value: number;
  color: string;
}

/** Pie/donut: N irisan terbesar + "Lainnya" (gabungan sisa) agar persentase tetap benar. */
function topSlices(items: Slice[], n = TOP_N): Slice[] {
  if (items.length <= n) return items;
  const sorted = [...items].sort((a, b) => b.value - a.value);
  const rest = sorted.slice(n);
  return [...sorted.slice(0, n), { name: `Lainnya (${rest.length})`, value: rest.reduce((s, x) => s + x.value, 0), color: OTHER }];
}

interface Column {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

interface ChartCardProps {
  title: string;
  description?: string;
  /** Jumlah kategori total & yang tampil di kartu. */
  total: number;
  shown: number;
  /** Grafik ringkas (5 teratas) untuk kartu. */
  preview: ReactNode;
  /** Grafik lengkap untuk pop-up. */
  full: ReactNode;
  /** Tinggi grafik lengkap (px). */
  fullHeight?: number;
  columns: Column[];
  rows: Record<string, string | number>[];
}

function ChartCard({ title, description, total, shown, preview, full, fullHeight = 360, columns, rows }: ChartCardProps) {
  const [open, setOpen] = useState(false);
  const hidden = Math.max(0, total - shown);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setOpen(true);
    }
  };
  return (
    <>
      <Card
        role="button"
        tabIndex={0}
        onClick={() => setOpen(true)}
        onKeyDown={onKey}
        aria-label={`${title} — buka grafik lengkap`}
        className="group cursor-pointer transition-shadow hover:shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-navy-500/25"
      >
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <CardTitle>{title}</CardTitle>
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-ios-fill px-2 py-0.5 text-[11px] font-medium text-slate-600 group-hover:bg-navy-500/10 group-hover:text-navy-800">
              <Maximize2 className="size-3" /> {hidden > 0 ? 'Lihat semua' : 'Perbesar'}
            </span>
          </div>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="h-64">{preview}</CardContent>
        <p className="px-5 pb-4 text-[11px] text-slate-500">
          {hidden > 0 ? `Menampilkan ${shown} teratas dari ${total} · klik untuk melihat ${hidden} lainnya` : `Menampilkan seluruh ${total} kategori · klik untuk memperbesar`}
        </p>
      </Card>
      {open && (
        <Dialog open size="xl" onClose={() => setOpen(false)} title={title} description={description ? `${description} · ${total} kategori` : `${total} kategori`}>
          <div style={{ height: fullHeight }}>{full}</div>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-black/[0.06]">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {columns.map((c) => (
                    <th key={c.key} className={`px-3 py-2 ${c.align === 'right' ? 'text-right' : ''}`}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c.key} className={`px-3 py-1.5 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                        {r[c.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Dialog>
      )}
    </>
  );
}

const barHeight = (rows: number, series = 1) => Math.max(280, rows * (18 + series * 12) + 70);
const unitTooltip = (_: unknown, payload: { payload?: { unit?: string } }[]) => payload?.[0]?.payload?.unit ?? '';

/** Bar horizontal per unit kerja (satu atau beberapa seri). */
function UnitBars<T extends { label: string }>({ data, bars, full }: { data: T[]; bars: { key: string; name: string; color: string }[]; full?: boolean }) {
  return (
    <ResponsiveContainer>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }} barGap={2}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" allowDecimals={false} fontSize={11} />
        <YAxis type="category" dataKey="label" width={full ? 220 : 130} fontSize={full ? 11 : 10} interval={0} />
        <Tooltip labelFormatter={unitTooltip} cursor={{ fill: 'rgb(19 49 92 / 0.06)' }} />
        {bars.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
        {bars.map((b) => (
          <Bar key={b.key} dataKey={b.key} name={b.name} fill={b.color} radius={[0, 4, 4, 0]} maxBarSize={22} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

function Donut({ data, full }: { data: Slice[]; full?: boolean }) {
  return (
    <ResponsiveContainer>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={full ? 80 : 50} outerRadius={full ? 130 : 85} paddingAngle={2} stroke="#fff" strokeWidth={2} label>
          {data.map((r) => (
            <Cell key={r.name} fill={r.color} />
          ))}
        </Pie>
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

function StatusBars({ data, full }: { data: Slice[]; full?: boolean }) {
  return (
    <ResponsiveContainer>
      <BarChart data={data} margin={{ right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="name" fontSize={full ? 11 : 9} interval={0} tickFormatter={full ? undefined : (v: string) => v.split(',')[0].split(' ').slice(0, 2).join(' ')} />
        <YAxis allowDecimals={false} fontSize={11} />
        <Tooltip cursor={{ fill: 'rgb(19 49 92 / 0.06)' }} />
        <Bar dataKey="value" name="Lokasi" radius={[4, 4, 0, 0]} maxBarSize={64}>
          {data.map((r) => (
            <Cell key={r.name} fill={r.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

const pct = (v: number, total: number) => (total ? `${((v / total) * 100).toFixed(1)}%` : '-');
const sliceRows = (items: Slice[]) => {
  const total = items.reduce((s, x) => s + x.value, 0);
  return [...items].sort((a, b) => b.value - a.value).map((x) => ({ name: x.name, value: x.value, pct: pct(x.value, total) }));
};
const SLICE_COLS: Column[] = [
  { key: 'name', label: 'Kategori' },
  { key: 'value', label: 'Jumlah', align: 'right' },
  { key: 'pct', label: 'Persentase', align: 'right' },
];

export function ChartsPanel({ d }: { d: Derived }) {
  const locs = d.idx.locations;

  const byUnit = useMemo(() => {
    const m = new Map<string, { unit: string; lokasi: number; tim: number }>();
    for (const l of locs) {
      const k = l.unitKerja || '(Tidak diisi)';
      const cur = m.get(k) ?? { unit: k, lokasi: 0, tim: 0 };
      cur.lokasi++;
      m.set(k, cur);
    }
    for (const p of d.data.deploymentPlans) {
      if (!ACTIVE_STATUSES.includes(p.status)) continue;
      const l = d.idx.locationById.get(p.locationId);
      if (!l) continue;
      const k = l.unitKerja || '(Tidak diisi)';
      const cur = m.get(k);
      if (cur) cur.tim++;
    }
    return [...m.values()].map((x) => ({ ...x, label: shortUnit(x.unit) })).sort((a, b) => b.lokasi - a.lokasi || a.unit.localeCompare(b.unit));
  }, [locs, d.data.deploymentPlans, d.idx]);

  const readiness = useMemo(() => {
    const colors: Record<SourceReadiness, string> = { READY: GREEN, READY_WITH_NOTES: AMBER, NOT_READY: RED, UNKNOWN: GRAY };
    return (Object.keys(READINESS_LABEL) as SourceReadiness[])
      .map((k) => ({ name: READINESS_LABEL[k], value: locs.filter((l) => l.readiness === k).length, color: colors[k] }))
      .filter((x) => x.value > 0);
  }, [locs]);

  const drones = useMemo(
    () =>
      byUnit
        .map((u) => {
          const ls = locs.filter((l) => (l.unitKerja || '(Tidak diisi)') === u.unit);
          return {
            label: u.label,
            unit: u.unit,
            drone: ls.reduce((s, l) => s + (l.dronePool.totalUnits ?? 0), 0),
            layak: ls.reduce((s, l) => s + (l.dronePool.airworthyUnits ?? 0), 0),
          };
        })
        .sort((a, b) => b.drone - a.drone || b.layak - a.layak),
    [byUnit, locs],
  );

  const teams = useMemo(() => [...byUnit].sort((a, b) => b.tim - a.tim || b.lokasi - a.lokasi), [byUnit]);

  const pilots = useMemo(() => {
    const ps = d.source?.people.filter((p) => p.kind === 'pilot') ?? [];
    return [
      { name: 'Memiliki nomor SIDOPI', value: ps.filter((p) => p.hasCertificate).length, color: GREEN },
      { name: 'Tanpa nomor SIDOPI', value: ps.filter((p) => !p.hasCertificate).length, color: GRAY },
    ].filter((x) => x.value > 0);
  }, [d.source]);

  const placement = useMemo(() => {
    const counts: Record<MarkerStatus, number> = { green: 0, yellow: 0, blue: 0, red: 0, gray: 0 };
    for (const l of locs) counts[placementStatus(d, l.id)]++;
    return (['green', 'yellow', 'blue', 'red'] as MarkerStatus[]).map((k) => ({ name: MARKER_LABELS[k], value: counts[k], color: MARKER_COLORS[k] }));
  }, [locs, d]);

  if (!locs.length) return <p className="text-sm text-slate-500">Belum ada data sumber untuk divisualisasikan.</p>;

  const lokasiTop = topBy(byUnit, (x) => x.lokasi);
  const droneTop = drones.slice(0, TOP_N);
  const teamTop = teams.slice(0, TOP_N);
  const readinessTop = topSlices(readiness);
  const pilotsTop = topSlices(pilots);
  // status penempatan memakai urutan status tetap (warna mengikuti status, bukan peringkat)
  const placementTop = placement.length > TOP_N ? topBy(placement, (x) => x.value) : placement;

  const lokasiBar = [{ key: 'lokasi', name: 'Lokasi', color: NAVY }];
  const droneBar = [
    { key: 'drone', name: 'Jumlah drone', color: NAVY },
    { key: 'layak', name: 'Layak pakai', color: GREEN },
  ];
  const teamBar = [{ key: 'tim', name: 'Tim', color: AMBER }];

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <ChartCard
        title="Distribusi lokasi per unit kerja"
        description="Jumlah baris lokasi per Unit Kerja / UPT"
        total={byUnit.length}
        shown={lokasiTop.length}
        preview={<UnitBars data={lokasiTop} bars={lokasiBar} />}
        full={<UnitBars data={byUnit} bars={lokasiBar} full />}
        fullHeight={barHeight(byUnit.length)}
        columns={[
          { key: 'unit', label: 'Unit Kerja / UPT' },
          { key: 'lokasi', label: 'Lokasi', align: 'right' },
        ]}
        rows={byUnit}
      />
      <ChartCard
        title="Status kesiapan operasional"
        description="Nilai kolom spreadsheet (bukan evaluasi lokal)"
        total={readiness.length}
        shown={Math.min(readiness.length, TOP_N)}
        preview={<Donut data={readinessTop} />}
        full={<Donut data={readiness} full />}
        columns={SLICE_COLS}
        rows={sliceRows(readiness)}
      />
      <ChartCard
        title="Drone vs drone layak pakai"
        description="Per unit kerja"
        total={drones.length}
        shown={droneTop.length}
        preview={<UnitBars data={droneTop} bars={droneBar} />}
        full={<UnitBars data={drones} bars={droneBar} full />}
        fullHeight={barHeight(drones.length, 2)}
        columns={[
          { key: 'unit', label: 'Unit Kerja / UPT' },
          { key: 'drone', label: 'Jumlah drone', align: 'right' },
          { key: 'layak', label: 'Layak pakai', align: 'right' },
        ]}
        rows={drones}
      />
      <ChartCard
        title="Pilot bersertifikat vs belum"
        description="Berdasarkan nomor SIDOPI per pilot individual (Pilot 1 & 2)"
        total={pilots.length}
        shown={Math.min(pilots.length, TOP_N)}
        preview={<Donut data={pilotsTop} />}
        full={<Donut data={pilots} full />}
        columns={SLICE_COLS}
        rows={sliceRows(pilots)}
      />
      <ChartCard
        title="Lokasi per status penempatan"
        description="Status rencana lokal"
        total={placement.length}
        shown={placementTop.length}
        preview={<StatusBars data={placementTop} />}
        full={<StatusBars data={placement} full />}
        columns={SLICE_COLS}
        rows={sliceRows(placement)}
      />
      <ChartCard
        title="Distribusi tim per unit kerja"
        description="Rencana aktif (Draft–Deployed)"
        total={teams.length}
        shown={teamTop.length}
        preview={<UnitBars data={teamTop} bars={teamBar} />}
        full={<UnitBars data={teams} bars={teamBar} full />}
        fullHeight={barHeight(teams.length)}
        columns={[
          { key: 'unit', label: 'Unit Kerja / UPT' },
          { key: 'tim', label: 'Tim (rencana aktif)', align: 'right' },
          { key: 'lokasi', label: 'Lokasi', align: 'right' },
        ]}
        rows={teams}
      />
    </div>
  );
}
