import { useMemo, useState } from 'react';
import { Copy, MoveRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { useDerived } from '@/hooks/useDerived';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { Badge, Input, PageHeader, Select } from '@/components/ui/primitives';
import { CategoryBadge, PlanStatusBadge } from '@/components/readiness/StatusBadges';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { usePlanActions } from '@/components/deployment/usePlanActions';
import { evaluatePlanReadiness } from '@/services/readinessService';
import { planPeople } from '@/services/conflictService';
import { PLAN_STATUSES, type DeploymentPlan, type PlanStatus } from '@/types';
import { scheduleLabel } from '@/utils/time';
import { nameKey, formatDateTime } from '@/utils/text';
import { uniqueSorted } from '@/utils/filters';

export default function DeploymentPage() {
  const d = useDerived();
  const actions = usePlanActions();
  const [status, setStatus] = useState<'' | PlanStatus>('');
  const [unit, setUnit] = useState('');
  const [q, setQ] = useState('');
  const rules = d.data.userPreferences.readinessRules;

  const readiness = useMemo(() => {
    const m = new Map<string, ReturnType<typeof evaluatePlanReadiness>>();
    for (const p of d.data.deploymentPlans) m.set(p.id, evaluatePlanReadiness(p, d.idx, d.conflictsByPlan.get(p.id) ?? [], rules));
    return m;
  }, [d.data.deploymentPlans, d.idx, d.conflictsByPlan, rules]);

  const rows = d.data.deploymentPlans.filter((p) => {
    const l = d.idx.locationById.get(p.locationId);
    if (status && p.status !== status) return false;
    if (unit && (l?.unitKerja ?? p.unitKerjaSnapshot) !== unit) return false;
    if (q && !nameKey(`${p.name} ${p.team.teamName} ${l?.name ?? p.locationNameSnapshot}`).includes(nameKey(q))) return false;
    return true;
  });

  const columns: Column<DeploymentPlan>[] = [
    {
      key: 'name',
      header: 'Penempatan',
      sortValue: (p) => p.name,
      cell: (p) => (
        <div className="min-w-[180px]">
          <p className="font-medium text-slate-900">{p.name}</p>
          <p className="text-xs text-slate-500">{p.team.teamName || 'Tim tanpa nama'} · v{p.version}</p>
        </div>
      ),
    },
    {
      key: 'loc',
      header: 'Lokasi',
      sortValue: (p) => d.idx.locationById.get(p.locationId)?.name ?? p.locationNameSnapshot,
      cell: (p) => {
        const l = d.idx.locationById.get(p.locationId);
        return (
          <div className="text-xs">
            <p>{l?.name ?? p.locationNameSnapshot}</p>
            <p className="text-slate-500">{l?.unitKerja ?? p.unitKerjaSnapshot}</p>
            {!l && <Badge variant="danger">lokasi tidak ditemukan di sumber</Badge>}
          </div>
        );
      },
    },
    { key: 'sched', header: 'Jadwal', sortValue: (p) => `${p.schedule.startDate}${p.schedule.startTime}`, cell: (p) => <span className="text-xs">{scheduleLabel(p.schedule)}</span> },
    {
      key: 'team',
      header: 'Personel & drone',
      cell: (p) => (
        <div className="text-xs">
          {planPeople(p, d.idx).map((x) => (
            <p key={x.field}>
              <span className="text-slate-500">{x.roleLabel}:</span> {x.person?.name ?? '?'}
            </p>
          ))}
          {p.team.drones.length > 0 && <p className="text-slate-500">{p.team.drones.reduce((s, x) => s + x.quantity, 0)} drone</p>}
        </div>
      ),
    },
    { key: 'prio', header: 'Prioritas', sortValue: (p) => ['Rendah', 'Sedang', 'Tinggi', 'Kritis'].indexOf(p.priority), cell: (p) => <span className="text-xs">{p.priority}</span> },
    { key: 'status', header: 'Status', sortValue: (p) => PLAN_STATUSES.indexOf(p.status), cell: (p) => <PlanStatusBadge status={p.status} /> },
    {
      key: 'ready',
      header: 'Kesiapan',
      sortValue: (p) => readiness.get(p.id)?.category ?? '',
      cell: (p) => {
        const c = d.conflictsByPlan.get(p.id)?.length ?? 0;
        return (
          <div className="flex flex-col gap-1">
            <CategoryBadge category={readiness.get(p.id)!.category} />
            {c > 0 && <Badge variant="danger">{c} konflik</Badge>}
          </div>
        );
      },
    },
    { key: 'upd', header: 'Diubah', sortValue: (p) => p.updatedAt, cell: (p) => <span className="text-[11px] text-slate-500">{formatDateTime(p.updatedAt)}</span> },
    {
      key: 'act',
      header: 'Aksi',
      cell: (p) => (
        <div className="flex gap-1">
          <Button size="icon-sm" variant="outline" title="Edit" onClick={() => actions.edit(p)}>
            <Pencil />
          </Button>
          <Button size="icon-sm" variant="outline" title="Pindah lokasi" onClick={() => actions.move(p)}>
            <MoveRight />
          </Button>
          <Button size="icon-sm" variant="outline" title="Duplikasi" onClick={() => actions.duplicate(p)}>
            <Copy />
          </Button>
          <Button size="icon-sm" variant="outline" title="Hapus" className="text-red-600" onClick={() => actions.remove(p)}>
            <Trash2 />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Perencanaan Penempatan"
        description="Kelola rencana penempatan tim pilot drone. Seluruh perubahan disimpan otomatis di Local Storage."
        actions={
          <Button onClick={() => actions.create()} disabled={!d.idx.locations.length}>
            <Plus /> Tambah penempatan
          </Button>
        }
      />
      <SourceNotice />
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <Input placeholder="Cari penempatan / tim / lokasi" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="">Semua status</option>
          {PLAN_STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">Semua unit kerja</option>
          {uniqueSorted(d.idx.locations.map((l) => l.unitKerja)).map((u) => (
            <option key={u}>{u}</option>
          ))}
        </Select>
      </div>
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(p) => p.id}
        initialSort={{ key: 'sched', dir: 'asc' }}
        empty={d.data.deploymentPlans.length ? 'Tidak ada rencana sesuai filter.' : 'Belum ada rencana penempatan. Klik "Tambah penempatan" atau pilih lokasi di peta.'}
      />
    </div>
  );
}
