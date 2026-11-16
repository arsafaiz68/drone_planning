import { useNavigate } from 'react-router-dom';
import { CalendarPlus, Eye, MapPin, Pencil, Users } from 'lucide-react';
import { Sheet } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { Alert, Badge, InfoRow } from '@/components/ui/primitives';
import { CategoryBadge, MarkerDot, PlanStatusBadge, SourceReadinessBadge, StreamBadge } from '@/components/readiness/StatusBadges';
import { useUiStore } from '@/stores/uiStore';
import { useDerived } from '@/hooks/useDerived';
import { formatLatLon } from '@/utils/coordinates';
import { scheduleLabel } from '@/utils/time';
import { planPeople } from '@/services/conflictService';
import { isMultiTeamAllowed } from '@/services/planningService';

/** Drawer kanan saat marker/lokasi diklik. */
export function LocationDrawer() {
  const id = useUiStore((s) => s.drawerLocationId);
  const close = useUiStore((s) => s.openDrawer);
  const openPlanForm = useUiStore((s) => s.openPlanForm);
  const openCoordinate = useUiStore((s) => s.openCoordinate);
  const d = useDerived();
  const navigate = useNavigate();
  const loc = id ? d.idx.locationById.get(id) : undefined;
  if (!loc) return null;
  const st = d.stateById.get(loc.id)!;
  const coord = d.coordById.get(loc.id);
  const srcReady = d.sourceReadinessById.get(loc.id)!;
  const pilots = loc.personnel.filter((p) => p.kind === 'pilot');
  const hasPlan = st.activePlans.length > 0;
  const primary = st.activePlans[0];
  const canAddMore = isMultiTeamAllowed(loc.id, d.data.userPreferences);

  return (
    <Sheet
      open
      modal={false}
      onClose={() => close(null)}
      title={loc.name}
      subtitle={loc.unitKerja || 'Unit kerja tidak diisi'}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={() => navigate(`/lokasi/${encodeURIComponent(loc.id)}`)}>
            <Eye /> Lihat Detail
          </Button>
          {hasPlan ? (
            <>
              <Button size="sm" variant="outline" onClick={() => navigate(`/lokasi/${encodeURIComponent(loc.id)}?tab=tim`)}>
                <Users /> Detail Tim
              </Button>
              <Button size="sm" onClick={() => openPlanForm({ mode: 'edit', planId: primary.id })}>
                <Pencil /> Edit Penempatan
              </Button>
              {canAddMore && (
                <Button size="sm" variant="secondary" onClick={() => openPlanForm({ mode: 'create', locationId: loc.id })}>
                  <CalendarPlus /> Tim tambahan
                </Button>
              )}
            </>
          ) : (
            <Button size="sm" onClick={() => openPlanForm({ mode: 'create', locationId: loc.id })}>
              <CalendarPlus /> Rencanakan Penempatan
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <MarkerDot status={st.markerStatus} />
          <span className="text-sm font-medium text-slate-800">{st.placementLabel}</span>
          {st.planReadiness && <CategoryBadge category={st.planReadiness.category} prefix="Rencana" />}
          {st.conflictCount > 0 && <Badge variant="danger">{st.conflictCount} konflik</Badge>}
        </div>

        <dl>
          <InfoRow label="Status lokasi" value={loc.statusLokasi} />
          <InfoRow label="Kesiapan (spreadsheet)" value={<SourceReadinessBadge value={loc.readiness} raw={loc.readinessRaw} />} />
          <InfoRow label="Evaluasi sumber (lokal)" value={<CategoryBadge category={srcReady.category} />} />
          <InfoRow label="Jumlah pilot" value={`${loc.pilotCount ?? '-'} (nama tercatat: ${pilots.length})`} />
          <InfoRow
            label="Pilot bersertifikat"
            value={`${loc.certifiedPilotCountDeclared ?? '-'} menurut kolom · ${pilots.filter((p) => p.hasCertificate).length} ber-SIDOPI individual`}
          />
          <InfoRow label="Jumlah VO" value={loc.voCount} />
          <InfoRow label="Jumlah drone" value={loc.dronePool.totalUnits ?? '-'} />
          <InfoRow label="Drone layak pakai" value={loc.dronePool.airworthyUnits ?? '-'} />
          <InfoRow label="Uji live streaming" value={<StreamBadge value={loc.streamTest} />} />
          <InfoRow label="Kendala utama" value={loc.constraints || loc.pendingComponents.join(', ')} />
          <InfoRow
            label="Koordinat"
            value={
              coord ? (
                <span>
                  {formatLatLon(coord.lat, coord.lon)}{' '}
                  <span className="text-[11px] text-slate-500">({coord.source === 'manual' ? 'manual/lokal' : coord.source === 'lot-text' ? 'dari teks LOT' : 'kolom sheet'})</span>
                </span>
              ) : (
                <span className="text-slate-500">Belum tersedia</span>
              )
            }
          />
        </dl>
        <Button size="sm" variant="outline" onClick={() => openCoordinate(loc.id)}>
          <MapPin /> {coord ? 'Ubah koordinat (lokal)' : 'Input koordinat manual'}
        </Button>

        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Tim yang ditugaskan</p>
          {!st.activePlans.length && <Alert tone="warning">Belum ada rencana penempatan aktif untuk lokasi ini.</Alert>}
          <div className="space-y-2">
            {st.activePlans.map((p) => (
              <div key={p.id} className="rounded-2xl border border-black/[0.06] bg-white/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{p.team.teamName || p.name}</p>
                  <PlanStatusBadge status={p.status} />
                </div>
                <p className="text-xs text-slate-500">{scheduleLabel(p.schedule)}</p>
                <ul className="mt-1.5 space-y-0.5 text-xs text-slate-700">
                  {planPeople(p, d.idx).map((pp) => (
                    <li key={pp.field}>
                      <span className="text-slate-500">{pp.roleLabel}:</span> {pp.person?.name ?? '(tidak ditemukan)'}
                      {pp.person?.hasCertificate && <Badge variant="success" className="ml-1">SIDOPI</Badge>}
                    </li>
                  ))}
                  {p.team.drones.map((dr, i) => (
                    <li key={i}>
                      <span className="text-slate-500">Drone:</span> {dr.typeLabel || 'Drone'} × {dr.quantity}
                    </li>
                  ))}
                </ul>
                {(d.conflictsByPlan.get(p.id)?.length ?? 0) > 0 && <p className="mt-1 text-xs text-red-600">{d.conflictsByPlan.get(p.id)!.length} konflik — buka Jadwal Penugasan.</p>}
                <Button size="sm" variant="link" className="h-auto" onClick={() => openPlanForm({ mode: 'edit', planId: p.id })}>
                  Edit penempatan ini
                </Button>
              </div>
            ))}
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
      </div>
    </Sheet>
  );
}
