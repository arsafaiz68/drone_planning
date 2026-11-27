import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarPlus, Copy, ExternalLink, MapPin, MoveRight, Pencil, Trash2 } from 'lucide-react';
import { useDerived } from '@/hooks/useDerived';
import { Tabs } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, InfoRow, Textarea } from '@/components/ui/primitives';
import { CategoryBadge, MarkerDot, PlanStatusBadge, ReadinessList, SourceReadinessBadge, StreamBadge } from '@/components/readiness/StatusBadges';
import { ConflictList } from '@/components/deployment/ConflictList';
import { usePlanActions } from '@/components/deployment/usePlanActions';
import { useUiStore, toast } from '@/stores/uiStore';
import { usePlanningStore } from '@/stores/planningStore';
import { ROLE_LABEL } from '@/services/sourceIndex';
import { planPeople } from '@/services/conflictService';
import { evaluatePlanReadiness } from '@/services/readinessService';
import { formatLatLon } from '@/utils/coordinates';
import { scheduleLabel } from '@/utils/time';
import { formatDateTime, waLink } from '@/utils/text';
import type { SourcePerson } from '@/types';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'tim', label: 'Tim' },
  { id: 'drone', label: 'Drone' },
  { id: 'streaming', label: 'Streaming' },
  { id: 'lapangan', label: 'Kondisi Lapangan' },
  { id: 'kebutuhan', label: 'Kebutuhan' },
  { id: 'penempatan', label: 'Penempatan' },
  { id: 'asli', label: 'Data asli' },
];

function Phone({ raw, normalized }: { raw: string; normalized: string }) {
  if (!raw) return <span className="text-slate-400">-</span>;
  const href = waLink(normalized);
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className="text-navy-700 hover:underline">
      {raw}
    </a>
  ) : (
    <span>{raw}</span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl>{children}</dl>
      </CardContent>
    </Card>
  );
}

function PersonRow({ p }: { p: SourcePerson }) {
  return (
    <tr className="border-b border-slate-100 last:border-0">
      <td className="py-2 pr-3 text-xs text-slate-500">{ROLE_LABEL[p.role]}</td>
      <td className="py-2 pr-3 font-medium">{p.name}</td>
      <td className="py-2 pr-3 text-xs">{p.kind === 'pilot' ? p.sidopiNumber || <span className="text-slate-400">{p.sidopiRaw ? `(${p.sidopiRaw})` : '-'}</span> : '—'}</td>
      <td className="py-2 pr-3 text-xs">
        {p.kind === 'pilot' ? p.hasCertificate ? <Badge variant="success">Ada nomor SIDOPI</Badge> : <Badge variant="muted">Tanpa nomor SIDOPI</Badge> : <Badge variant="outline">VO</Badge>}
      </td>
      <td className="py-2 text-xs">
        <Phone raw={p.phoneRaw} normalized={p.phoneNormalized} />
      </td>
    </tr>
  );
}

export default function LocationDetailPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'overview';
  const d = useDerived();
  const navigate = useNavigate();
  const actions = usePlanActions();
  const openCoordinate = useUiStore((s) => s.openCoordinate);
  const setNote = usePlanningStore((s) => s.setNote);
  const loc = d.idx.locationById.get(decodeURIComponent(id));
  const [note, setNoteText] = useState('');
  useEffect(() => setNoteText(loc ? d.data.localNotes[loc.id]?.text ?? '' : ''), [loc, d.data.localNotes]);

  if (!loc) {
    return (
      <EmptyState
        title="Lokasi tidak ditemukan"
        description="Data sumber mungkin belum dimuat, atau baris lokasi sudah tidak ada di spreadsheet."
        action={
          <Link to="/lokasi">
            <Button variant="outline">
              <ArrowLeft /> Kembali ke daftar lokasi
            </Button>
          </Link>
        }
      />
    );
  }
  const st = d.stateById.get(loc.id)!;
  const coord = d.coordById.get(loc.id);
  const srcReady = d.sourceReadinessById.get(loc.id)!;
  const pilots = loc.personnel.filter((p) => p.kind === 'pilot');
  const vos = loc.personnel.filter((p) => p.kind === 'vo');
  const rules = d.data.userPreferences.readinessRules;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <button onClick={() => navigate(-1)} className="mb-1 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
            <ArrowLeft className="size-3" /> Kembali
          </button>
          <h1 className="text-xl font-semibold text-navy-900">{loc.name}</h1>
          <p className="text-sm text-slate-500">
            {loc.unitKerja || 'Unit tidak diisi'} · {loc.sheetName} baris {loc.rowNumber}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <MarkerDot status={st.markerStatus} />
            <span className="text-xs text-slate-700">{st.placementLabel}</span>
            <SourceReadinessBadge value={loc.readiness} raw={loc.readinessRaw} />
            <CategoryBadge category={srcReady.category} prefix="Evaluasi sumber" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => openCoordinate(loc.id)}>
            <MapPin /> Koordinat
          </Button>
          <Button onClick={() => actions.create(loc.id)}>
            <CalendarPlus /> Rencanakan Penempatan
          </Button>
        </div>
      </div>

      {loc.qualityWarnings.length > 0 && (
        <Alert tone="warning" title="Catatan kualitas data sumber">
          <ul className="list-disc pl-4">
            {loc.qualityWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}

      <Tabs items={TABS} value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} />

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Identitas & koordinasi">
            <InfoRow label="Nama lokasi" value={loc.name} />
            {loc.subLocations.length > 0 && <InfoRow label="Titik dalam sel" value={loc.subLocations.join('\n')} />}
            {loc.partCount > 1 && (
              <InfoRow
                label="Dipisah dari baris"
                value={`Baris ${loc.rowNumber} ("${loc.rowName}") berisi ${loc.partCount} lokasi. Tim & drone dipakai bersama dengan: ${(d.idx.siblingsById.get(loc.id) ?? [])
                  .filter((x) => x.id !== loc.id)
                  .map((x) => x.name)
                  .join(', ')}.`}
              />
            )}
            <InfoRow label="Unit kerja" value={loc.unitKerja} />
            <InfoRow label="Status lokasi" value={loc.statusLokasi} />
            <InfoRow label="Status kesiapan sumber" value={<SourceReadinessBadge value={loc.readiness} raw={loc.readinessRaw} />} />
            <InfoRow label="Status penempatan lokal" value={st.placementLabel} />
            <InfoRow label="Pola penugasan/shift" value={loc.polaShift} />
            <InfoRow label="Koordinator lapangan" value={loc.koordinatorName} />
            <InfoRow label="Kontak koordinator" value={<Phone raw={loc.koordinatorPhone} normalized={loc.koordinatorPhoneNormalized} />} />
            <InfoRow
              label="Link YouTube"
              value={
                loc.youtubeUrl ? (
                  <a href={loc.youtubeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-navy-700 hover:underline">
                    {loc.youtubeRaw} <ExternalLink className="size-3" />
                  </a>
                ) : (
                  loc.youtubeRaw
                )
              }
            />
            <InfoRow label="Timestamp form" value={loc.timestamp} />
          </Section>
          <Section title="Koordinat & catatan lokal">
            <InfoRow
              label="Koordinat efektif"
              value={coord ? `${formatLatLon(coord.lat, coord.lon)} (${coord.source === 'manual' ? 'manual/lokal' : coord.source === 'lot-text' ? 'terbaca dari teks Deskripsi LOT' : 'kolom sheet'})` : 'Belum tersedia'}
            />
            {loc.extraCoordinates.length > 0 && (
              <InfoRow label="Titik lain di teks LOT" value={loc.extraCoordinates.map((c) => `${c.label ? c.label + ': ' : ''}${formatLatLon(c.lat, c.lon)}`).join('\n')} />
            )}
            {loc.coordinateIssue && <InfoRow label="Catatan koordinat" value={loc.coordinateIssue} />}
            <div className="pt-3">
              <p className="mb-1 text-xs font-medium text-slate-700">Catatan lokal (tidak dikirim ke spreadsheet)</p>
              <Textarea value={note} onChange={(e) => setNoteText(e.target.value)} placeholder="Catatan perencanaan untuk lokasi ini" />
              <Button
                size="sm"
                className="mt-2"
                variant="outline"
                onClick={() => {
                  setNote(loc.id, note);
                  toast.success('Catatan disimpan di perangkat ini');
                }}
              >
                Simpan catatan
              </Button>
              {d.data.localNotes[loc.id] && <p className="mt-1 text-[11px] text-slate-500">Terakhir diubah {formatDateTime(d.data.localNotes[loc.id].updatedAt)}</p>}
            </div>
          </Section>
        </div>
      )}

      {tab === 'tim' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Personel dari data sumber</CardTitle>
              <p className="text-xs text-slate-500">
                Jumlah Pilot (kolom): {loc.pilotCount ?? '-'} · Jumlah Pilot Bersertifikat (kolom): {loc.certifiedPilotCountDeclared ?? '-'} · Status sertifikasi di bawah berdasarkan nomor SIDOPI individual.
              </p>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {loc.personnel.length ? (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-slate-500">
                    <tr>
                      <th className="pb-1">Peran</th>
                      <th className="pb-1">Nama</th>
                      <th className="pb-1">Sertifikat SIDOPI</th>
                      <th className="pb-1">Status</th>
                      <th className="pb-1">Kontak (WA)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...pilots, ...vos].map((p) => (
                      <PersonRow key={p.id} p={p} />
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-sm text-slate-500">Tidak ada nama pilot/VO yang diisi pada baris ini.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Tim yang ditugaskan & jadwal</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {!st.activePlans.length && <p className="text-sm text-slate-500">Belum ada tim yang ditugaskan.</p>}
              {st.activePlans.map((p) => (
                <div key={p.id} className="rounded-2xl border border-black/[0.06] bg-white/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{p.team.teamName || p.name}</p>
                    <PlanStatusBadge status={p.status} />
                  </div>
                  <p className="text-xs text-slate-500">{scheduleLabel(p.schedule)} · Shift: {p.shiftPattern || '-'}</p>
                  <ul className="mt-1 text-xs">
                    {planPeople(p, d.idx).map((pp) => (
                      <li key={pp.field}>
                        {pp.roleLabel}: <b>{pp.person?.name ?? '(tidak ditemukan)'}</b>
                        {pp.person && pp.person.locationId !== loc.id && <span className="text-slate-500"> — dari {d.idx.locationById.get(pp.person.locationId)?.name}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'drone' && (
        <Section title="Inventaris drone & perlengkapan">
          <InfoRow label="Jumlah drone" value={loc.dronePool.totalUnits ?? '-'} />
          <InfoRow label="Drone layak pakai" value={loc.dronePool.airworthyUnits ?? '-'} />
          <InfoRow label="Merk dan tipe" value={loc.dronePool.types.join('\n')} />
          <InfoRow label="Status kelaikan" value={loc.dronePool.airworthinessRaw} />
          <InfoRow label="Baterai siap pakai" value={loc.batteryCount ?? '-'} />
          <InfoRow label="Daya tahan baterai" value={loc.batteryEnduranceRaw ? `${loc.batteryEnduranceRaw} (nilai asli; satuan tidak dicantumkan di sumber)` : ''} />
        </Section>
      )}

      {tab === 'streaming' && (
        <Section title="Kesiapan live streaming">
          <InfoRow label="Encoder" value={loc.encoder} />
          <InfoRow label="Provider utama" value={loc.internetPrimary} />
          <InfoRow label="Provider cadangan" value={loc.internetBackup} />
          <InfoRow label="Kecepatan upload" value={loc.uploadSpeedRaw} />
          <InfoRow label="Resolusi streaming" value={loc.streamResolution} />
          <InfoRow label="Status uji coba" value={<StreamBadge value={loc.streamTest} />} />
          <InfoRow label="Link YouTube" value={loc.youtubeUrl ? <a className="text-navy-700 hover:underline" href={loc.youtubeUrl} target="_blank" rel="noreferrer">{loc.youtubeRaw}</a> : loc.youtubeRaw} />
        </Section>
      )}

      {tab === 'lapangan' && (
        <Section title="Kondisi lapangan">
          <InfoRow label="Titik LOT" value={loc.lotDescription} />
          <InfoRow label="Take-off/landing" value={loc.takeoffRaw} />
          <InfoRow label="VLOS" value={loc.vlosRaw} />
          <InfoRow label="Risiko" value={loc.risks} />
          <InfoRow label="Restricted area" value={loc.restrictedArea} />
          <InfoRow label="Status koordinasi" value={loc.coordinationRaw} />
          <InfoRow label="Pihak dikoordinasikan" value={loc.coordinatedParties} />
        </Section>
      )}

      {tab === 'kebutuhan' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Kebutuhan dari spreadsheet">
            <InfoRow label="Komponen yang perlu dipenuhi" value={loc.pendingComponents.length ? loc.pendingComponents.join('\n') : loc.pendingComponentsRaw} />
            <InfoRow label="Kendala/kebutuhan" value={loc.constraints} />
          </Section>
          <Card>
            <CardHeader>
              <CardTitle>Tindak lanjut (evaluasi lokal)</CardTitle>
              <div>
                <CategoryBadge category={srcReady.category} />
              </div>
            </CardHeader>
            <CardContent>
              <ReadinessList result={srcReady} onlyActions />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'penempatan' && (
        <div className="space-y-3">
          {!st.allPlans.length && <EmptyState title="Belum ada riwayat rencana penempatan" action={<Button onClick={() => actions.create(loc.id)}>Rencanakan Penempatan</Button>} />}
          {st.allPlans.map((p) => {
            const conflicts = d.conflictsByPlan.get(p.id) ?? [];
            const r = evaluatePlanReadiness(p, d.idx, conflicts, rules);
            return (
              <Card key={p.id}>
                <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{p.name}</CardTitle>
                    <p className="text-xs text-slate-500">
                      {p.team.teamName || '-'} · {scheduleLabel(p.schedule)} · Prioritas {p.priority}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <PlanStatusBadge status={p.status} />
                    <CategoryBadge category={r.category} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => actions.edit(p)}>
                      <Pencil /> Edit
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => actions.move(p)}>
                      <MoveRight /> Pindah lokasi
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => actions.duplicate(p)}>
                      <Copy /> Duplikasi
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => actions.remove(p)}>
                      <Trash2 /> Hapus
                    </Button>
                  </div>
                  <ConflictList conflicts={conflicts} compact />
                  <details className="text-xs">
                    <summary className="cursor-pointer text-slate-600">Riwayat ({p.history.length})</summary>
                    <ul className="mt-1 space-y-0.5 pl-4">
                      {p.history.map((h, i) => (
                        <li key={i}>
                          {formatDateTime(h.at)} — {h.detail}
                        </li>
                      ))}
                    </ul>
                  </details>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'asli' && (
        <Card>
          <CardHeader>
            <CardTitle>Seluruh nilai asli baris spreadsheet (read-only)</CardTitle>
          </CardHeader>
          <CardContent>
            <dl>
              {loc.rawFields.map((f, i) => (
                <InfoRow key={i} label={f.header} value={f.value} className="grid-cols-[220px_1fr]" />
              ))}
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
