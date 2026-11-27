import { useMemo, useState } from 'react';
import { useDerived } from '@/hooks/useDerived';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge, Input, PageHeader, Progress } from '@/components/ui/primitives';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { ACTIVE_STATUSES } from '@/constants';
import { nameKey } from '@/utils/text';
import type { SourceDronePool } from '@/types';

export default function DronesPage() {
  const d = useDerived();
  const [q, setQ] = useState('');
  const pools = useMemo(() => [...d.idx.poolById.values()], [d.idx]);

  /** total unit dialokasikan per pool pada rencana aktif (tanpa memperhitungkan waktu) */
  const allocated = useMemo(() => {
    const m = new Map<string, { qty: number; plans: string[] }>();
    for (const p of d.data.deploymentPlans) {
      if (!ACTIVE_STATUSES.includes(p.status)) continue;
      for (const dr of p.team.drones) {
        const cur = m.get(dr.poolId) ?? { qty: 0, plans: [] };
        cur.qty += dr.quantity;
        cur.plans.push(`${p.name} (${dr.quantity})`);
        m.set(dr.poolId, cur);
      }
    }
    return m;
  }, [d.data.deploymentPlans]);

  const rows = pools.filter((p) => {
    const l = d.idx.locationById.get(p.locationId);
    return !q || nameKey(`${p.types.join(' ')} ${l?.rowName} ${l?.unitKerja}`).includes(nameKey(q));
  });

  const columns: Column<SourceDronePool>[] = [
    {
      key: 'loc',
      header: 'Lokasi / unit',
      sortValue: (p) => d.idx.locationById.get(p.locationId)?.rowName ?? '',
      cell: (p) => {
        const l = d.idx.locationById.get(p.locationId);
        return (
          <div className="min-w-[180px] text-xs">
            <p className="font-medium text-slate-900">{l?.rowName}</p>
            <p className="text-slate-500">{l?.unitKerja}</p>
          </div>
        );
      },
    },
    { key: 'type', header: 'Merk dan tipe', sortValue: (p) => p.types.join(' '), cell: (p) => <span className="text-xs whitespace-pre-line">{p.types.join('\n') || '-'}</span> },
    {
      key: 'kelaikan',
      header: 'Status kelaikan',
      sortValue: (p) => p.airworthiness,
      cell: (p) => <Badge variant={p.airworthiness === 'LAIK' ? 'success' : p.airworthiness === 'TIDAK_LAIK' ? 'danger' : 'muted'}>{p.airworthinessRaw || 'Tidak diisi'}</Badge>,
    },
    { key: 'total', header: 'Jumlah', sortValue: (p) => p.totalUnits ?? -1, cell: (p) => p.totalUnits ?? '-' },
    { key: 'layak', header: 'Layak pakai', sortValue: (p) => p.airworthyUnits ?? -1, cell: (p) => p.airworthyUnits ?? '-' },
    {
      key: 'alloc',
      header: 'Dialokasikan (rencana aktif)',
      sortValue: (p) => allocated.get(p.id)?.qty ?? 0,
      cell: (p) => {
        const a = allocated.get(p.id);
        const cap = p.airworthyUnits ?? 0;
        const qty = a?.qty ?? 0;
        return (
          <div className="min-w-[160px] space-y-1 text-xs">
            <div className="flex justify-between">
              <span>
                {qty} unit-rencana / {cap} layak
              </span>
            </div>
            <Progress value={cap ? (qty / cap) * 100 : qty ? 100 : 0} tone={qty > cap ? 'red' : qty === cap && cap ? 'amber' : 'green'} />
            {a && <p className="text-[10px] text-slate-500">{a.plans.join('; ')}</p>}
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Inventaris Drone"
        description={`${d.stats.totalDrones} drone tercatat, ${d.stats.totalAirworthyDrones} layak pakai, ${d.stats.allocatedDrones} unit dialokasikan pada rencana aktif.`}
      />
      <SourceNotice />
      <p className="mb-3 text-xs text-slate-500">
        Spreadsheet mencatat drone per lokasi (jumlah, jumlah layak pakai, merk/tipe 1 & 2, satu status kelaikan) tanpa nomor seri unit. Karena itu alokasi dilakukan per pool lokasi; batas alokasi pada waktu yang bersamaan = jumlah drone layak pakai. Kolom "dialokasikan" menjumlahkan semua rencana aktif tanpa melihat waktu — konflik berbasis waktu dicek di Jadwal Penugasan.
      </p>
      <Input placeholder="Cari tipe / lokasi" value={q} onChange={(e) => setQ(e.target.value)} className="mb-3 max-w-sm" />
      <DataTable rows={rows} columns={columns} rowKey={(p) => p.id} pageSize={25} />
    </div>
  );
}
