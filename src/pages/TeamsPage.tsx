import { useMemo, useState } from 'react';
import { CalendarPlus, Copy, Pencil, Plus, Search, Sheet, Trash2, UsersRound } from 'lucide-react';
import { useDerived } from '@/hooks/useDerived';
import { usePlanningStore } from '@/stores/planningStore';
import { useUiStore, toast } from '@/stores/uiStore';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/overlay';
import { Combobox } from '@/components/ui/combobox';
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, Field, Input, PageHeader, Textarea } from '@/components/ui/primitives';
import { TeamComposer, emptyTeam } from '@/components/teams/TeamComposer';
import { PlanStatusBadge } from '@/components/readiness/StatusBadges';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { internalConflicts, planPeople } from '@/services/conflictService';
import { teamComposition } from '@/services/sourceIndex';
import type { LocalTeam, SourceTeam, TeamComposition } from '@/types';

interface TeamDraft extends TeamComposition {
  id?: string;
  homeLocationId: string | null;
  description: string;
}

function TeamFormDialog({ draft, onClose }: { draft: TeamDraft; onClose: () => void }) {
  const d = useDerived();
  const saveTeam = usePlanningStore((s) => s.saveTeam);
  const [t, setT] = useState<TeamDraft>(draft);
  const issues = useMemo(() => {
    const out: string[] = [];
    if (!t.teamName.trim()) out.push('Nama tim wajib diisi.');
    if (!t.primaryPilotId) out.push('Pilot utama belum dipilih (wajib saat tim dipakai pada rencana Ready/Deployed).');
    if (!t.vo1Id && !t.vo2Id) out.push('Tim belum memiliki VO.');
    for (const c of internalConflicts({ team: t }, d.idx)) out.push(`${c.resourceLabel}: ${c.message}`);
    return out;
  }, [t, d.idx]);
  const locOptions = d.idx.locations.map((l) => ({ value: l.id, label: l.name, description: l.unitKerja, group: l.unitKerja || '-' }));

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={t.id ? 'Edit Tim Drone' : 'Bentuk Tim Drone'}
      description="Tim disimpan lokal. Personel & drone hanya dapat dipilih dari data sumber spreadsheet."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            disabled={!t.teamName.trim()}
            onClick={() => {
              saveTeam(t);
              toast.success(t.id ? 'Tim diperbarui' : 'Tim dibentuk', t.teamName);
              onClose();
            }}
          >
            Simpan Tim
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Lokasi asal / homebase (opsional)" hint="Menyaring pilihan personel & drone.">
          <Combobox options={locOptions} value={t.homeLocationId} onChange={(v) => setT({ ...t, homeLocationId: v })} placeholder="Pilih lokasi" />
        </Field>
        <TeamComposer value={t} onChange={(c) => setT({ ...t, ...c })} idx={d.idx} locationId={t.homeLocationId} />
        <Field label="Deskripsi">
          <Textarea value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} />
        </Field>
        {issues.length > 0 && (
          <Alert tone="warning" title="Peringatan komposisi">
            <ul className="list-disc pl-4">
              {issues.map((i, k) => (
                <li key={k}>{i}</li>
              ))}
            </ul>
          </Alert>
        )}
      </div>
    </Dialog>
  );
}

export default function TeamsPage() {
  const d = useDerived();
  const deleteTeam = usePlanningStore((s) => s.deleteTeam);
  const confirm = useUiStore((s) => s.confirm);
  const openPlanForm = useUiStore((s) => s.openPlanForm);
  const [editing, setEditing] = useState<TeamDraft | null>(null);
  const [query, setQuery] = useState('');
  const teams = d.data.localTeams;

  const plansByTeam = (t: LocalTeam | SourceTeam) => d.data.deploymentPlans.filter((p) => p.teamTemplateId === t.id);
  const sourceTeams = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return d.idx.sourceTeams;
    return d.idx.sourceTeams.filter((t) => {
      const loc = d.idx.locationById.get(t.locationId);
      const names = planPeople({ team: t }, d.idx).map((pp) => pp.person?.name ?? '');
      const locNames = t.locationIds.map((id) => d.idx.locationById.get(id)?.name ?? '');
      return [t.teamName, loc?.unitKerja ?? '', ...locNames, ...names].join(' ').toLowerCase().includes(q);
    });
  }, [d.idx, query]);
  // tim ad-hoc yang terbentuk langsung dari rencana (tanpa template)
  const adhoc = d.data.deploymentPlans.filter((p) => !p.teamTemplateId && (p.team.primaryPilotId || p.team.vo1Id || p.team.drones.length));

  return (
    <div>
      <PageHeader
        title="Tim Drone"
        description="Setiap baris spreadsheet otomatis terdeteksi sebagai Tim Drone yang bertugas di lokasinya. Tim tambahan dapat dibentuk dan disimpan lokal."
        actions={
          <Button onClick={() => setEditing({ ...emptyTeam(), homeLocationId: null, description: '' })} disabled={!d.idx.locations.length}>
            <Plus /> Bentuk tim
          </Button>
        }
      />
      <SourceNotice />

      <section className="mt-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
            <Sheet className="size-4" /> Tim Drone dari spreadsheet
            <Badge variant="info">{d.idx.sourceTeams.length} tim</Badge>
          </h2>
          {d.idx.sourceTeams.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400" />
              <Input className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari tim, lokasi, unit, personel…" aria-label="Cari tim" />
            </div>
          )}
        </div>
        {!d.idx.sourceTeams.length ? (
          <EmptyState icon={<UsersRound />} title="Belum ada data sumber" description="Tim Drone otomatis muncul setelah data spreadsheet dimuat (satu baris = satu tim)." />
        ) : !sourceTeams.length ? (
          <p className="text-xs text-slate-500">Tidak ada tim yang cocok dengan pencarian.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sourceTeams.map((t) => {
              const plans = plansByTeam(t);
              const loc = d.idx.locationById.get(t.locationId);
              return (
                <Card key={t.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="truncate" title={t.teamName}>
                          {t.teamName}
                        </CardTitle>
                        <p className="text-xs text-slate-500">
                          {loc?.unitKerja || '-'} · baris {t.rowNumber}
                        </p>
                        {t.locationIds.length > 1 && (
                          <p className="text-xs text-slate-600">
                            Bertugas di {t.locationIds.length} lokasi: {t.locationIds.map((id) => d.idx.locationById.get(id)?.name ?? id).join(', ')}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge variant="muted">Otomatis</Badge>
                        {plans.length > 0 && <Badge variant="info">{plans.length} rencana</Badge>}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <ul className="space-y-0.5 text-xs">
                      {planPeople({ team: t }, d.idx).map((pp) => (
                        <li key={pp.field}>
                          <span className="text-slate-500">{pp.roleLabel}:</span> {pp.person?.name ?? '-'}
                          {pp.person?.hasCertificate && <Badge variant="success" className="ml-1">SIDOPI</Badge>}
                        </li>
                      ))}
                      {t.drones.map((dr, i) => (
                        <li key={i}>
                          <span className="text-slate-500">Drone:</span> {loc?.dronePool.types.join(' / ') || dr.typeLabel || '-'} × {dr.quantity} layak pakai
                        </li>
                      ))}
                      {t.gaps.map((g) => (
                        <li key={g} className="text-amber-700">
                          {g}
                        </li>
                      ))}
                    </ul>
                    {plans.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {plans.map((p) => (
                          <span key={p.id} className="flex items-center gap-1 text-[11px] text-slate-600">
                            {p.name} <PlanStatusBadge status={p.status} />
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button size="sm" onClick={() => openPlanForm({ mode: 'create', teamTemplateId: t.id, locationId: t.locationId })}>
                        <CalendarPlus /> Tempatkan
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        title="Salin sebagai tim lokal agar komposisinya dapat diubah"
                        onClick={() => setEditing({ ...teamComposition(t), homeLocationId: t.locationId, description: `Disalin dari Tim Drone baris ${t.rowNumber} spreadsheet` })}
                      >
                        <Copy /> Salin &amp; ubah
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <h2 className="mt-6 mb-2 text-sm font-semibold text-navy-900">Tim tersimpan (lokal)</h2>
      {!teams.length && (
        <p className="text-xs text-slate-500">
          Belum ada tim lokal. Gunakan "Bentuk tim" atau "Salin &amp; ubah" pada tim spreadsheet untuk menyusun komposisi berbeda (mis. gabungan personel lintas lokasi).
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {teams.map((t) => {
          const plans = plansByTeam(t);
          const home = t.homeLocationId ? d.idx.locationById.get(t.homeLocationId) : undefined;
          return (
            <Card key={t.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{t.teamName}</CardTitle>
                    <p className="text-xs text-slate-500">{home ? `${home.name} · ${home.unitKerja}` : 'Tanpa homebase'}</p>
                  </div>
                  <Badge variant={plans.length ? 'info' : 'muted'}>{plans.length} rencana</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <ul className="space-y-0.5 text-xs">
                  {planPeople({ team: t }, d.idx).map((pp) => (
                    <li key={pp.field}>
                      <span className="text-slate-500">{pp.roleLabel}:</span> {pp.person?.name ?? <span className="text-red-600">(tidak ditemukan di sumber)</span>}
                      {pp.person?.hasCertificate && <Badge variant="success" className="ml-1">SIDOPI</Badge>}
                    </li>
                  ))}
                  {t.drones.map((dr, i) => (
                    <li key={i}>
                      <span className="text-slate-500">Drone:</span> {dr.typeLabel || '-'} × {dr.quantity}
                    </li>
                  ))}
                  {!t.primaryPilotId && <li className="text-amber-700">Pilot utama belum dipilih.</li>}
                </ul>
                {plans.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {plans.map((p) => (
                      <span key={p.id} className="flex items-center gap-1 text-[11px] text-slate-600">
                        {p.name} <PlanStatusBadge status={p.status} />
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" onClick={() => openPlanForm({ mode: 'create', teamTemplateId: t.id })}>
                    <CalendarPlus /> Tempatkan
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditing({ ...t })}>
                    <Pencil /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-600"
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Hapus tim?',
                        description: `Tim "${t.teamName}" dihapus dari Local Storage. Rencana yang memakai tim ini tetap ada (komposisinya sudah tersalin di rencana).`,
                        destructive: true,
                        confirmLabel: 'Hapus',
                      });
                      if (ok) {
                        deleteTeam(t.id);
                        toast.success('Tim dihapus');
                      }
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {adhoc.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-semibold text-navy-900">Tim yang dibentuk langsung di rencana penempatan</h2>
          <div className="overflow-x-auto rounded-2xl border border-ios-separator bg-white/50">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">Tim</th>
                  <th className="px-3 py-2">Rencana</th>
                  <th className="px-3 py-2">Lokasi</th>
                  <th className="px-3 py-2">Personel</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {adhoc.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-medium">{p.team.teamName || '-'}</td>
                    <td className="px-3 py-2">{p.name}</td>
                    <td className="px-3 py-2 text-xs">{d.idx.locationById.get(p.locationId)?.name ?? p.locationNameSnapshot}</td>
                    <td className="px-3 py-2 text-xs">{planPeople(p, d.idx).map((x) => x.person?.name ?? '?').join(', ') || '-'}</td>
                    <td className="px-3 py-2">
                      <PlanStatusBadge status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {editing && <TeamFormDialog draft={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
