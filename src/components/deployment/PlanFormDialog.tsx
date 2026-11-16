/**
 * Form Tambah / Edit / Duplikasi rencana penempatan.
 * - Edit mempertahankan ID yang sama (tidak membuat duplikat).
 * - Duplikasi membuat ID baru, menyalin komposisi tim & drone; lokasi dan jadwal wajib ditentukan ulang.
 * - Validasi ulang komposisi + konflik jadwal (tanggal & jam) setiap perubahan.
 * - Bila ada konflik/kesalahan, hanya status Draft (atau Completed/Cancelled) yang dapat disimpan.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import { Dialog } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Alert, Field, Input, Select, Switch, Textarea } from '@/components/ui/primitives';
import { TeamComposer, emptyTeam } from '@/components/teams/TeamComposer';
import { ConflictList } from './ConflictList';
import { CategoryBadge, SourceReadinessBadge, StreamBadge } from '@/components/readiness/StatusBadges';
import { useUiStore, toast } from '@/stores/uiStore';
import { usePlanningStore } from '@/stores/planningStore';
import { useDerived } from '@/hooks/useDerived';
import { validatePlan } from '@/services/planningService';
import { evaluatePlanReadiness } from '@/services/readinessService';
import { PLAN_STATUSES, PRIORITIES, type DeploymentPlan, type PlanStatus } from '@/types';
import { uniqueSorted } from '@/utils/filters';
import { isSourceTeamId, sourceTeamId, teamComposition } from '@/services/sourceIndex';

type Draft = Omit<DeploymentPlan, 'createdAt' | 'updatedAt' | 'version' | 'history'> & Partial<Pick<DeploymentPlan, 'createdAt' | 'updatedAt' | 'version' | 'history'>>;

function blankDraft(): Draft {
  return {
    id: '__new__',
    name: '',
    locationId: '',
    locationNameSnapshot: '',
    unitKerjaSnapshot: '',
    schedule: { startDate: '', endDate: '', startTime: '', endTime: '' },
    shiftPattern: '',
    priority: 'Sedang',
    status: 'Draft',
    notes: '',
    team: emptyTeam(),
    teamTemplateId: null,
  };
}

export function PlanFormDialog() {
  const form = useUiStore((s) => s.planForm);
  const close = useUiStore((s) => s.openPlanForm);
  const confirm = useUiStore((s) => s.confirm);
  const d = useDerived();
  const createPlan = usePlanningStore((s) => s.createPlan);
  const updatePlan = usePlanningStore((s) => s.updatePlan);
  const saveTeam = usePlanningStore((s) => s.saveTeam);
  const updatePreferences = usePlanningStore((s) => s.updatePreferences);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [unitFilter, setUnitFilter] = useState('');
  const [saveAsTeam, setSaveAsTeam] = useState(false);
  const [original, setOriginal] = useState<DeploymentPlan | null>(null);

  // inisialisasi draft saat form dibuka
  useEffect(() => {
    if (!form) return;
    const plans = usePlanningStore.getState().data.deploymentPlans;
    const teams = usePlanningStore.getState().data.localTeams;
    setSaveAsTeam(false);
    if (form.mode === 'edit' && form.planId) {
      const p = plans.find((x) => x.id === form.planId);
      if (!p) {
        toast.error('Rencana tidak ditemukan');
        close(null);
        return;
      }
      setOriginal(p);
      setDraft(structuredClone(p));
      setUnitFilter('');
    } else if (form.mode === 'duplicate' && form.planId) {
      const p = plans.find((x) => x.id === form.planId);
      if (!p) return close(null);
      setOriginal(p);
      setDraft({
        ...structuredClone(p),
        id: '__new__',
        name: `${p.name} (salinan)`,
        locationId: '',
        locationNameSnapshot: '',
        unitKerjaSnapshot: '',
        schedule: { startDate: '', endDate: '', startTime: p.schedule.startTime, endTime: p.schedule.endTime },
        status: 'Draft',
      });
      setUnitFilter('');
    } else {
      setOriginal(null);
      const b = blankDraft();
      let locationId = form.locationId;
      if (form.teamTemplateId) {
        const t = teams.find((x) => x.id === form.teamTemplateId);
        const st = d.idx.sourceTeamById.get(form.teamTemplateId);
        if (t) {
          b.team = teamComposition(t);
          b.teamTemplateId = t.id;
          if (t.homeLocationId) locationId = locationId ?? t.homeLocationId;
        } else if (st) {
          b.team = teamComposition(st);
          b.teamTemplateId = st.id;
          locationId = locationId ?? st.locationId;
        }
      } else if (locationId) {
        // Tim Drone yang bertugas di lokasi = isian baris spreadsheet tersebut
        const st = d.idx.sourceTeamById.get(sourceTeamId(locationId));
        if (st) {
          b.team = teamComposition(st);
          b.teamTemplateId = st.id;
        }
      }
      if (locationId) {
        const loc = d.idx.locationById.get(locationId);
        if (loc) {
          b.locationId = loc.id;
          b.locationNameSnapshot = loc.name;
          b.unitKerjaSnapshot = loc.unitKerja;
          b.name = `Penempatan ${loc.name}`;
          b.shiftPattern = loc.polaShift;
        }
      }
      setDraft(b);
      setUnitFilter('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  const plans = d.data.deploymentPlans;
  const prefs = d.data.userPreferences;
  const loc = draft.locationId ? d.idx.locationById.get(draft.locationId) : undefined;
  const fullDraft: DeploymentPlan = useMemo(
    () => ({ createdAt: '', updatedAt: '', version: 1, history: [], ...draft }) as DeploymentPlan,
    [draft],
  );
  const validation = useMemo(() => validatePlan(fullDraft, plans, d.idx, prefs), [fullDraft, plans, d.idx, prefs]);
  const readiness = useMemo(
    () => (loc ? evaluatePlanReadiness(fullDraft, d.idx, validation.conflicts, prefs.readinessRules) : null),
    [loc, fullDraft, d.idx, validation.conflicts, prefs.readinessRules],
  );

  const units = useMemo(() => uniqueSorted(d.idx.locations.map((l) => l.unitKerja)), [d.idx]);
  const locationOptions = useMemo(
    () =>
      d.idx.locations
        .filter((l) => !unitFilter || l.unitKerja === unitFilter)
        .map((l) => {
          const st = d.stateById.get(l.id);
          return {
            value: l.id,
            label: l.name,
            description: `${l.unitKerja || '-'} · baris ${l.rowNumber}${st?.activePlans.length ? ` · ${st.activePlans.length} rencana aktif` : ''}`,
            group: l.unitKerja || '(Unit tidak diisi)',
          };
        })
        .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label)),
    [d.idx, d.stateById, unitFilter],
  );

  if (!form) return null;
  const isEdit = form.mode === 'edit';
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((x) => ({ ...x, [k]: v }));
  const setSchedule = (k: keyof Draft['schedule'], v: string) => setDraft((x) => ({ ...x, schedule: { ...x.schedule, [k]: v } }));
  const statusAllowed = (s: PlanStatus) => validation.allowedStatuses.includes(s);
  const blocking = validation.allowedStatuses.length === 0;
  const multiTeam = !!loc && (prefs.allowMultiTeamGlobal || prefs.multiTeamLocationIds.includes(loc.id));

  const selectLocation = (id: string | null) => {
    const l = id ? d.idx.locationById.get(id) : undefined;
    setDraft((x) => {
      // Ganti otomatis ke Tim Drone baris lokasi baru bila tim masih kosong / masih tim otomatis lokasi sebelumnya.
      const t = x.team;
      const teamEmpty = !t.primaryPilotId && !t.secondPilotId && !t.vo1Id && !t.vo2Id && !t.drones.length;
      const prevAuto = isSourceTeamId(x.teamTemplateId) ? d.idx.sourceTeamById.get(x.teamTemplateId!) : undefined;
      const untouchedAuto = !!prevAuto && JSON.stringify(teamComposition(prevAuto)) === JSON.stringify(teamComposition(t));
      const nextAuto = l ? d.idx.sourceTeamById.get(sourceTeamId(l.id)) : undefined;
      const autoTeam = !isEdit && (teamEmpty || untouchedAuto);
      return {
      ...x,
      ...(autoTeam ? { team: nextAuto ? teamComposition(nextAuto) : emptyTeam(), teamTemplateId: nextAuto?.id ?? null } : {}),
      locationId: l?.id ?? '',
      locationNameSnapshot: l?.name ?? '',
      unitKerjaSnapshot: l?.unitKerja ?? '',
      name: !x.name || x.name.startsWith('Penempatan ') ? (l ? `Penempatan ${l.name}` : '') : x.name,
      shiftPattern: x.shiftPattern || l?.polaShift || '',
      };
    });
  };

  const doSave = async (forceDraft: boolean) => {
    let status: PlanStatus = forceDraft ? 'Draft' : draft.status;
    if (blocking) {
      toast.error('Rencana belum dapat disimpan', validation.errors[0]);
      return;
    }
    if (!statusAllowed(status)) {
      const ok = await confirm({
        title: `Status "${status}" belum dapat digunakan`,
        description: `Validasi belum terpenuhi:\n• ${[...validation.errors, ...validation.conflicts.map((c) => `${c.resourceLabel}: ${c.message}`)].slice(0, 6).join('\n• ')}\n\nSimpan rencana sebagai Draft?`,
        confirmLabel: 'Simpan sebagai Draft',
      });
      if (!ok) return;
      status = 'Draft';
    }
    const payload = { ...draft, status, name: draft.name.trim() };
    let teamTemplateId = payload.teamTemplateId;
    if (saveAsTeam) {
      const t = saveTeam({ ...payload.team, teamName: payload.team.teamName || payload.name, homeLocationId: payload.locationId, description: `Dibuat dari rencana "${payload.name}"` });
      teamTemplateId = t.id;
    }
    if (isEdit && original) {
      const changes: string[] = [];
      if (original.locationId !== payload.locationId) changes.push('lokasi');
      if (JSON.stringify(original.team) !== JSON.stringify(payload.team)) changes.push('komposisi tim');
      if (JSON.stringify(original.schedule) !== JSON.stringify(payload.schedule)) changes.push('jadwal');
      if (original.status !== status) changes.push(`status ${original.status}→${status}`);
      updatePlan({ ...original, ...payload, teamTemplateId, id: original.id } as DeploymentPlan, changes.length ? `Diubah: ${changes.join(', ')}` : 'Disimpan tanpa perubahan inti');
      toast.success('Perubahan penempatan disimpan', `${payload.name} · ${status}`);
    } else {
      const { id: _omit, createdAt: _c, updatedAt: _u, version: _v, history: _h, ...rest } = payload;
      void _omit; void _c; void _u; void _v; void _h;
      createPlan(
        { ...rest, teamTemplateId },
        form.mode === 'duplicate' && original ? `Diduplikasi dari "${original.name}"` : 'Rencana dibuat',
        form.mode === 'duplicate' ? 'duplicated' : 'created',
      );
      toast.success(form.mode === 'duplicate' ? 'Rencana hasil duplikasi disimpan' : 'Rencana penempatan dibuat', `${payload.name} · ${status}`);
    }
    close(null);
  };

  const title = isEdit ? 'Edit Penempatan' : form.mode === 'duplicate' ? 'Duplikasi Rencana Penempatan' : 'Rencanakan Penempatan';

  return (
    <Dialog
      open
      size="xl"
      onClose={() => close(null)}
      title={title}
      description={
        isEdit
          ? `ID ${draft.id} dipertahankan · versi ${original?.version ?? 1}`
          : form.mode === 'duplicate'
            ? 'Komposisi tim dan drone disalin. Tentukan lokasi dan jadwal baru.'
            : 'Data master lokasi ditampilkan read-only dari spreadsheet.'
      }
      footer={
        <>
          <Button variant="outline" onClick={() => close(null)}>
            Batal
          </Button>
          <Button variant="secondary" onClick={() => doSave(true)} disabled={blocking}>
            Simpan sebagai Draft
          </Button>
          <Button onClick={() => doSave(false)} disabled={blocking}>
            <Save /> {isEdit ? 'Simpan Perubahan' : 'Simpan'}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          <section className="space-y-3">
            <h3 className="text-xs font-semibold tracking-wide text-navy-800 uppercase">A. Informasi penempatan</h3>
            <Field label="Nama penempatan" required>
              <Input value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="Nama rencana penempatan" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Unit Kerja / UPT (dari spreadsheet)" hint="Menyaring daftar lokasi.">
                <Select value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)}>
                  <option value="">Semua unit kerja</option>
                  {units.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Lokasi pantauan" required>
                <Combobox options={locationOptions} value={draft.locationId || null} onChange={selectLocation} placeholder="Pilih lokasi dari spreadsheet" searchPlaceholder="Cari lokasi…" />
              </Field>
            </div>
            {loc && (
              <div className="rounded-2xl bg-ios-fill p-3 text-xs">
                <p className="mb-1 font-semibold text-slate-700">Informasi master (read-only)</p>
                <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  <span>
                    <span className="text-slate-500">Unit kerja:</span> {loc.unitKerja || '-'}
                  </span>
                  <span>
                    <span className="text-slate-500">Status lokasi:</span> {loc.statusLokasi || '-'}
                  </span>
                  <span>
                    <span className="text-slate-500">Pola shift sumber:</span> {loc.polaShift || '-'}
                  </span>
                  <span>
                    <span className="text-slate-500">Koordinator:</span> {loc.koordinatorName || '-'} {loc.koordinatorPhone && `(${loc.koordinatorPhone})`}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="text-slate-500">Kesiapan:</span> <SourceReadinessBadge value={loc.readiness} raw={loc.readinessRaw} />
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="text-slate-500">Streaming:</span> <StreamBadge value={loc.streamTest} />
                  </span>
                </div>
                <div className="mt-2">
                  <Switch
                    checked={multiTeam}
                    disabled={prefs.allowMultiTeamGlobal}
                    onChange={(v) =>
                      updatePreferences({
                        multiTeamLocationIds: v ? [...prefs.multiTeamLocationIds, loc.id] : prefs.multiTeamLocationIds.filter((x) => x !== loc.id),
                      })
                    }
                    label={prefs.allowMultiTeamGlobal ? 'Multi-tim aktif untuk semua lokasi (Pengaturan)' : 'Izinkan lebih dari satu tim aktif di lokasi ini'}
                  />
                </div>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Tanggal mulai" required>
                <Input type="date" value={draft.schedule.startDate} onChange={(e) => {
                  const v = e.target.value;
                  setDraft((x) => ({ ...x, schedule: { ...x.schedule, startDate: v, endDate: x.schedule.endDate && x.schedule.endDate >= v ? x.schedule.endDate : v } }));
                }} />
              </Field>
              <Field label="Tanggal selesai" required>
                <Input type="date" value={draft.schedule.endDate} min={draft.schedule.startDate || undefined} onChange={(e) => setSchedule('endDate', e.target.value)} />
              </Field>
              <Field label="Jam mulai" required>
                <Input type="time" value={draft.schedule.startTime} onChange={(e) => setSchedule('startTime', e.target.value)} />
              </Field>
              <Field label="Jam selesai" required hint="≤ jam mulai = melewati tengah malam.">
                <Input type="time" value={draft.schedule.endTime} onChange={(e) => setSchedule('endTime', e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Pola shift">
                <Input value={draft.shiftPattern} onChange={(e) => set('shiftPattern', e.target.value)} placeholder="Mis. Tim A 08:00-20:00" />
              </Field>
              <Field label="Prioritas">
                <Select value={draft.priority} onChange={(e) => set('priority', e.target.value as Draft['priority'])}>
                  {PRIORITIES.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Status penempatan">
                <Select value={draft.status} onChange={(e) => set('status', e.target.value as PlanStatus)}>
                  {PLAN_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                      {!statusAllowed(s) ? ' (validasi belum terpenuhi)' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Catatan">
              <Textarea value={draft.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Catatan perencanaan (disimpan lokal)" />
            </Field>
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold tracking-wide text-navy-800 uppercase">B. Komposisi tim</h3>
              {(d.data.localTeams.length > 0 || d.idx.sourceTeams.length > 0) && (
                <Select
                  className="h-8 w-auto max-w-[260px] text-xs"
                  value=""
                  onChange={(e) => {
                    const t = d.data.localTeams.find((x) => x.id === e.target.value) ?? d.idx.sourceTeamById.get(e.target.value);
                    if (!t) return;
                    setDraft((x) => ({ ...x, teamTemplateId: t.id, team: teamComposition(t) }));
                  }}
                >
                  <option value="">Muat tim lain…</option>
                  {d.idx.sourceTeams.length > 0 && (
                    <optgroup label="Tim Drone dari spreadsheet">
                      {d.idx.sourceTeams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.teamName}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {d.data.localTeams.length > 0 && (
                    <optgroup label="Tim tersimpan (lokal)">
                      {d.data.localTeams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.teamName || t.id}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </Select>
              )}
            </div>
            {isSourceTeamId(draft.teamTemplateId) && d.idx.sourceTeamById.has(draft.teamTemplateId!) && (
              <p className="text-xs text-slate-500">
                Terisi otomatis dari Tim Drone baris {d.idx.sourceTeamById.get(draft.teamTemplateId!)!.rowNumber} spreadsheet (personel & drone yang bertugas di lokasi). Komposisi tetap dapat diubah.
              </p>
            )}
            <TeamComposer
              value={draft.team}
              onChange={(t) => set('team', t)}
              idx={d.idx}
              locationId={draft.locationId || null}
              schedule={draft.schedule}
              otherPlans={plans}
              currentPlanId={isEdit ? draft.id : undefined}
            />
            <Switch checked={saveAsTeam} onChange={setSaveAsTeam} label="Simpan komposisi ini sebagai tim di modul Tim Drone" />
          </section>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-0 lg:self-start">
          <div className="rounded-2xl border border-black/[0.06] bg-white/50 p-3">
            <p className="mb-2 text-xs font-semibold text-slate-700">Hasil validasi</p>
            {validation.errors.length === 0 && validation.conflicts.length === 0 ? (
              <Alert tone="success">Komposisi & jadwal valid. Semua status dapat dipilih.</Alert>
            ) : (
              <Alert tone={blocking ? 'danger' : 'warning'} title={blocking ? 'Belum dapat disimpan' : 'Hanya dapat disimpan sebagai Draft'}>
                <ul className="list-disc pl-4">
                  {validation.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </Alert>
            )}
            {validation.warnings.length > 0 && (
              <ul className="mt-2 space-y-1">
                {validation.warnings.map((w, i) => (
                  <li key={i} className="flex gap-1.5 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <ConflictList conflicts={validation.conflicts} />
          {readiness && (
            <div className="rounded-2xl border border-black/[0.06] bg-white/50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700">Kesiapan rencana</p>
                <CategoryBadge category={readiness.category} />
              </div>
              <ul className="space-y-1 text-xs">
                {readiness.actionItems.slice(0, 8).map((a, i) => (
                  <li key={i} className={a.severity === 'fail' ? 'text-red-700' : 'text-amber-800'}>
                    • <b>{a.component}</b>: {a.reason}
                  </li>
                ))}
                {!readiness.actionItems.length && <li className="text-emerald-700">Semua komponen terpenuhi.</li>}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </Dialog>
  );
}
