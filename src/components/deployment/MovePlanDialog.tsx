/** Pindah lokasi: komposisi tim & drone dipertahankan, ID rencana tetap, validasi lokasi + konflik jadwal. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { Dialog } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Alert, Field, Input } from '@/components/ui/primitives';
import { ConflictList } from './ConflictList';
import { useUiStore, toast } from '@/stores/uiStore';
import { usePlanningStore } from '@/stores/planningStore';
import { useDerived } from '@/hooks/useDerived';
import { validatePlan } from '@/services/planningService';
import type { DeploymentPlan, PlanStatus } from '@/types';
import { scheduleLabel } from '@/utils/time';

export function MovePlanDialog() {
  const planId = useUiStore((s) => s.movePlanId);
  const close = useUiStore((s) => s.openMove);
  const d = useDerived();
  const updatePlan = usePlanningStore((s) => s.updatePlan);
  const plan = planId ? d.data.deploymentPlans.find((p) => p.id === planId) : undefined;
  const [target, setTarget] = useState<string | null>(null);
  const [schedule, setSchedule] = useState(plan?.schedule);

  useEffect(() => {
    setTarget(null);
    setSchedule(plan?.schedule);
  }, [planId]); // eslint-disable-line react-hooks/exhaustive-deps

  const candidate: DeploymentPlan | null = useMemo(() => {
    if (!plan || !target || !schedule) return null;
    const l = d.idx.locationById.get(target);
    return { ...plan, locationId: target, locationNameSnapshot: l?.name ?? '', unitKerjaSnapshot: l?.unitKerja ?? '', schedule };
  }, [plan, target, schedule, d.idx]);
  const validation = useMemo(
    () => (candidate ? validatePlan(candidate, d.data.deploymentPlans, d.idx, d.data.userPreferences) : null),
    [candidate, d.data.deploymentPlans, d.idx, d.data.userPreferences],
  );

  if (!plan || !schedule) return null;
  const from = d.idx.locationById.get(plan.locationId);
  const options = d.idx.locations
    .filter((l) => l.id !== plan.locationId)
    .map((l) => {
      const st = d.stateById.get(l.id);
      return { value: l.id, label: l.name, description: `${l.unitKerja} · ${st?.activePlans.length ? `${st.activePlans.length} rencana aktif` : 'belum ada rencana'}`, group: l.unitKerja || '-' };
    });

  const blocking = validation ? validation.allowedStatuses.length === 0 : true;
  const keepStatus = validation?.allowedStatuses.includes(plan.status);

  const save = () => {
    if (!candidate || !validation || blocking) return;
    const status: PlanStatus = keepStatus ? plan.status : 'Draft';
    const to = d.idx.locationById.get(candidate.locationId);
    updatePlan({ ...candidate, status }, `Dipindah dari "${from?.name ?? plan.locationNameSnapshot}" ke "${to?.name}"${status !== plan.status ? ` (status → ${status})` : ''}`, 'moved');
    toast.success('Tim dipindahkan', `${plan.name} → ${to?.name}${status !== plan.status ? ' (disimpan sebagai Draft karena validasi)' : ''}`);
    close(null);
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={() => close(null)}
      title="Pindah Lokasi Tim"
      description={`${plan.name} · ${plan.team.teamName || 'Tim'} · dari ${from?.name ?? plan.locationNameSnapshot}`}
      footer={
        <>
          <Button variant="outline" onClick={() => close(null)}>
            Batal
          </Button>
          <Button onClick={save} disabled={!target || blocking}>
            <ArrowRightLeft /> Pindahkan
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Alert tone="info">Komposisi tim dan drone dipertahankan. ID rencana tetap sama; hanya referensi lokasi (dan jadwal bila diubah) yang diperbarui.</Alert>
        <Field label="Lokasi tujuan" required>
          <Combobox options={options} value={target} onChange={setTarget} placeholder="Pilih lokasi tujuan" />
        </Field>
        <p className="text-xs text-slate-500">Jadwal saat ini: {scheduleLabel(plan.schedule)}</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Tanggal mulai">
            <Input type="date" value={schedule.startDate} onChange={(e) => setSchedule({ ...schedule, startDate: e.target.value })} />
          </Field>
          <Field label="Tanggal selesai">
            <Input type="date" value={schedule.endDate} onChange={(e) => setSchedule({ ...schedule, endDate: e.target.value })} />
          </Field>
          <Field label="Jam mulai">
            <Input type="time" value={schedule.startTime} onChange={(e) => setSchedule({ ...schedule, startTime: e.target.value })} />
          </Field>
          <Field label="Jam selesai">
            <Input type="time" value={schedule.endTime} onChange={(e) => setSchedule({ ...schedule, endTime: e.target.value })} />
          </Field>
        </div>
        {validation && (
          <>
            {validation.errors.length > 0 && (
              <Alert tone={blocking ? 'danger' : 'warning'} title={blocking ? 'Tidak dapat dipindahkan' : `Status akan diubah menjadi Draft`}>
                <ul className="list-disc pl-4">
                  {validation.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </Alert>
            )}
            <ConflictList conflicts={validation.conflicts} />
            {!blocking && keepStatus && <Alert tone="success">Lokasi tujuan tersedia dan tidak ada konflik. Status "{plan.status}" dipertahankan.</Alert>}
            {!blocking && !keepStatus && validation.errors.length === 0 && <Alert tone="warning">Terdapat konflik; rencana akan disimpan sebagai Draft.</Alert>}
          </>
        )}
      </div>
    </Dialog>
  );
}
