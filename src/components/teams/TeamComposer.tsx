/** Editor komposisi tim (pilot utama/pendamping, VO 1/2, drone) — dipakai di form penempatan & tim. */
import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Combobox, type ComboOption } from '@/components/ui/combobox';
import { Button } from '@/components/ui/button';
import { Badge, Field, Input, Select, Switch } from '@/components/ui/primitives';
import type { DeploymentPlan, Schedule, SourcePerson, TeamComposition } from '@/types';
import type { SourceIndex } from '@/services/sourceIndex';
import { ROLE_LABEL } from '@/services/sourceIndex';
import { isActive, planPeople } from '@/services/conflictService';
import { findOverlap, isScheduleValid } from '@/utils/time';

export interface TeamComposerProps {
  value: TeamComposition;
  onChange: (t: TeamComposition) => void;
  idx: SourceIndex;
  /** Lokasi acuan untuk filter default personel & drone. */
  locationId: string | null;
  /** Untuk menandai personel yang sudah bertugas di waktu yang sama. */
  schedule?: Schedule;
  otherPlans?: DeploymentPlan[];
  currentPlanId?: string;
}

export function TeamComposer({ value, onChange, idx, locationId, schedule, otherPlans = [], currentPlanId }: TeamComposerProps) {
  const [allLocations, setAllLocations] = useState(false);
  const set = <K extends keyof TeamComposition>(k: K, v: TeamComposition[K]) => onChange({ ...value, [k]: v });

  /** identityKey → nama rencana lain yang bentrok jadwal */
  const busy = useMemo(() => {
    const m = new Map<string, string>();
    if (!schedule || !isScheduleValid(schedule)) return m;
    for (const p of otherPlans) {
      if (p.id === currentPlanId || !isActive(p) || !findOverlap(schedule, p.schedule)) continue;
      for (const pp of planPeople(p, idx)) if (!m.has(pp.identityKey)) m.set(pp.identityKey, p.name);
    }
    return m;
  }, [schedule, otherPlans, currentPlanId, idx]);

  const people = useMemo(() => [...idx.personById.values()], [idx]);
  // personel & drone dimiliki bagian pertama baris (lokasi hasil pemecahan memakai tim yang sama)
  const ownerId = locationId ? (idx.locationById.get(locationId)?.rowGroupId ?? locationId) : locationId;

  const options = (kind: 'pilot' | 'vo'): ComboOption[] => {
    const list = people.filter((p) => p.kind === kind && (allLocations || !locationId || p.locationId === ownerId));
    const selectedIds = [value.primaryPilotId, value.secondPilotId, value.vo1Id, value.vo2Id];
    // pastikan pilihan saat ini tetap tampil meskipun dari lokasi lain
    for (const id of selectedIds) {
      const p = id ? idx.personById.get(id) : undefined;
      if (p && p.kind === kind && !list.includes(p)) list.push(p);
    }
    return list.map((p: SourcePerson) => {
      const loc = idx.locationById.get(p.locationId);
      const conflict = busy.get(p.identityKey);
      return {
        value: p.id,
        label: p.name,
        description: `${ROLE_LABEL[p.role]} · ${loc?.rowName ?? ''}${p.kind === 'pilot' ? ` · ${p.sidopiNumber ? `SIDOPI ${p.sidopiNumber}` : 'tanpa nomor SIDOPI'}` : ''}${p.phoneRaw ? ` · ${p.phoneRaw}` : ''}`,
        group: loc ? `${loc.rowName}` : undefined,
        badge: conflict ? (
          <Badge variant="danger" title={`Bentrok dengan "${conflict}"`}>
            bentrok
          </Badge>
        ) : p.kind === 'pilot' && p.hasCertificate ? (
          <Badge variant="success">SIDOPI</Badge>
        ) : undefined,
      };
    });
  };

  const pools = useMemo(
    () => [...idx.poolById.values()].filter((p) => allLocations || !locationId || p.locationId === ownerId || value.drones.some((d) => d.poolId === p.id)),
    [idx, allLocations, locationId, ownerId, value.drones],
  );

  const pilotOptions = options('pilot');
  const voOptions = options('vo');
  const sourceLoc = locationId ? idx.locationById.get(locationId) : undefined;
  const noPilotsHere = !!sourceLoc && !sourceLoc.personnel.some((p) => p.kind === 'pilot');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Field label="Nama tim" className="min-w-[220px] flex-1">
          <Input value={value.teamName} onChange={(e) => set('teamName', e.target.value)} placeholder="Mis. Tim A Merak" />
        </Field>
        <Switch checked={allLocations} onChange={setAllLocations} label="Tampilkan personel & drone dari semua lokasi" />
      </div>
      {noPilotsHere && !allLocations && (
        <p className="text-xs text-amber-700">Lokasi ini tidak memiliki data pilot individual di spreadsheet. Aktifkan "semua lokasi" untuk memilih personel dari lokasi lain.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Pilot utama" hint="Wajib untuk status Ready/Deployed.">
          <Combobox options={pilotOptions} value={value.primaryPilotId} onChange={(v) => set('primaryPilotId', v)} placeholder="Pilih pilot utama" emptyText="Tidak ada pilot di data sumber." />
        </Field>
        <Field label="Pilot pendamping (opsional)">
          <Combobox options={pilotOptions} value={value.secondPilotId} onChange={(v) => set('secondPilotId', v)} placeholder="Tidak ada" emptyText="Tidak ada pilot di data sumber." />
        </Field>
        <Field label="VO 1">
          <Combobox options={voOptions} value={value.vo1Id} onChange={(v) => set('vo1Id', v)} placeholder="Pilih VO" emptyText="Tidak ada VO di data sumber." />
        </Field>
        <Field label="VO 2 (opsional)">
          <Combobox options={voOptions} value={value.vo2Id} onChange={(v) => set('vo2Id', v)} placeholder="Tidak ada" emptyText="Tidak ada VO di data sumber." />
        </Field>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <p className="text-xs font-medium text-slate-700">Drone yang digunakan</p>
          <Button
            size="sm"
            variant="outline"
            disabled={!pools.length}
            onClick={() => {
              const pool = pools.find((p) => (p.airworthyUnits ?? 0) > 0) ?? pools[0];
              if (pool) set('drones', [...value.drones, { poolId: pool.id, typeLabel: pool.types[0] ?? '', quantity: 1 }]);
            }}
          >
            <Plus /> Tambah drone
          </Button>
        </div>
        {!value.drones.length && <p className="text-xs text-slate-500">Belum ada drone dialokasikan.</p>}
        <div className="space-y-2">
          {value.drones.map((dr, i) => {
            const pool = idx.poolById.get(dr.poolId);
            const update = (patch: Partial<typeof dr>) => set('drones', value.drones.map((x, j) => (j === i ? { ...x, ...patch } : x)));
            return (
              <div key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-black/[0.06] bg-white/50 p-2 sm:grid-cols-[1fr_1fr_90px_auto]">
                <Select
                  value={dr.poolId}
                  onChange={(e) => {
                    const p = idx.poolById.get(e.target.value);
                    update({ poolId: e.target.value, typeLabel: p?.types[0] ?? '' });
                  }}
                  aria-label="Pool drone (lokasi)"
                >
                  {pools.map((p) => {
                    const l = idx.locationById.get(p.locationId);
                    return (
                      <option key={p.id} value={p.id}>
                        {l?.name ?? p.id} — layak {p.airworthyUnits ?? '-'} / {p.totalUnits ?? '-'}
                      </option>
                    );
                  })}
                </Select>
                <Select value={dr.typeLabel} onChange={(e) => update({ typeLabel: e.target.value })} aria-label="Merk dan tipe">
                  {(pool?.types.length ? pool.types : ['']).map((t) => (
                    <option key={t} value={t}>
                      {t || '(tipe tidak diisi)'}
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  min={1}
                  max={Math.max(1, pool?.airworthyUnits ?? 1)}
                  value={dr.quantity}
                  onChange={(e) => update({ quantity: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                  aria-label="Jumlah unit"
                />
                <Button variant="ghost" size="icon" onClick={() => set('drones', value.drones.filter((_, j) => j !== i))} aria-label="Hapus drone">
                  <Trash2 className="text-red-600" />
                </Button>
                {pool && (
                  <p className="text-[11px] text-slate-500 sm:col-span-4">
                    Status kelaikan: {pool.airworthinessRaw || '-'} · Layak pakai {pool.airworthyUnits ?? '-'} dari {pool.totalUnits ?? '-'} unit (data sumber)
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function emptyTeam(): TeamComposition {
  return { teamName: '', primaryPilotId: null, secondPilotId: null, vo1Id: null, vo2Id: null, drones: [] };
}
