/**
 * Logika bisnis perencanaan: validasi rencana, status marker, koordinat efektif, statistik.
 */
import { ACTIVE_STATUSES, COMMITTED_STATUSES, PLANNING_STATUSES } from '@/constants';
import type {
  ConflictInfo,
  Coordinate,
  DeploymentPlan,
  MarkerStatus,
  PlanningData,
  PlanStatus,
  PlanValidation,
  ReadinessResult,
  ReadinessRuleConfig,
  SourceLocation,
  UserPreferences,
} from '@/types';
import { PLAN_STATUSES } from '@/types';
import { validateSchedule } from '@/utils/time';
import { planConflicts, planPeople } from './conflictService';
import { evaluatePlanReadiness, evaluateSourceReadiness } from './readinessService';
import type { SourceIndex } from './sourceIndex';

export function isMultiTeamAllowed(locationId: string, prefs: UserPreferences): boolean {
  return prefs.allowMultiTeamGlobal || prefs.multiTeamLocationIds.includes(locationId);
}

/**
 * Validasi rencana (tambah/edit/pindah/duplikasi).
 * - errors   : hal yang membuat rencana tidak boleh berstatus Ready/Deployed (atau tidak bisa disimpan sama sekali).
 * - conflicts: konflik jadwal/personel/drone.
 * - allowedStatuses: bila ada error/konflik, hanya Draft (serta Completed/Cancelled) yang diizinkan.
 */
export function validatePlan(plan: DeploymentPlan, allPlans: DeploymentPlan[], idx: SourceIndex, prefs: UserPreferences): PlanValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const blocking: string[] = []; // tidak dapat disimpan sama sekali

  const loc = idx.locationById.get(plan.locationId);
  if (!plan.locationId) blocking.push('Lokasi pantauan wajib dipilih.');
  else if (!loc) blocking.push('Lokasi tidak ditemukan pada data sumber.');
  if (!plan.name.trim()) blocking.push('Nama penempatan wajib diisi.');

  const schedErrors = validateSchedule(plan.schedule);
  errors.push(...schedErrors);

  const people = planPeople(plan, idx);
  for (const p of people) {
    if (!p.person) errors.push(`${p.roleLabel}: personel tidak ditemukan di data sumber.`);
    else if ((p.field === 'primaryPilotId' || p.field === 'secondPilotId') && p.person.kind !== 'pilot')
      errors.push(`${p.roleLabel} harus dipilih dari data pilot.`);
    else if ((p.field === 'vo1Id' || p.field === 'vo2Id') && p.person.kind !== 'vo') errors.push(`${p.roleLabel} harus dipilih dari data VO.`);
  }
  if (!plan.team.primaryPilotId) errors.push('Pilot utama wajib dipilih untuk rencana yang siap dilaksanakan.');
  if (!plan.team.vo1Id && !plan.team.vo2Id) warnings.push('Tim belum memiliki Visual Observer (VO).');
  if (plan.team.secondPilotId && !plan.team.primaryPilotId) warnings.push('Pilot pendamping dipilih tanpa pilot utama.');
  const pilots = people.filter((p) => p.person?.kind === 'pilot');
  if (pilots.length && !pilots.some((p) => p.person?.hasCertificate)) warnings.push('Tidak ada pilot terpilih yang memiliki nomor SIDOPI.');

  for (const d of plan.team.drones) {
    const pool = idx.poolById.get(d.poolId);
    if (!pool) errors.push('Pool drone terpilih tidak ditemukan di data sumber.');
    else {
      if ((pool.airworthyUnits ?? 0) <= 0) errors.push(`Pool drone ${pool.types.join('/') || ''} tidak memiliki unit layak pakai.`);
      if (d.typeLabel && pool.types.length && !pool.types.includes(d.typeLabel)) warnings.push(`Tipe "${d.typeLabel}" tidak terdaftar pada pool drone.`);
      if (pool.airworthiness === 'TIDAK_LAIK') warnings.push(`Status kelaikan pool drone "${pool.types.join('/')}" tercatat "Tidak laik".`);
    }
  }
  if (!plan.team.drones.length) warnings.push('Belum ada drone dialokasikan.');

  // satu rencana utama per lokasi (kecuali multi-tim diaktifkan)
  if (loc && ACTIVE_STATUSES.includes(plan.status) && !isMultiTeamAllowed(plan.locationId, prefs)) {
    const other = allPlans.find((o) => o.id !== plan.id && o.locationId === plan.locationId && ACTIVE_STATUSES.includes(o.status));
    if (other)
      blocking.push(
        `Lokasi "${loc.name}" sudah memiliki rencana aktif "${other.name}". Edit rencana tersebut, ubah statusnya, atau aktifkan opsi multi-tim untuk lokasi ini.`,
      );
  }

  const conflicts: ConflictInfo[] = plan.locationId ? planConflicts(plan, allPlans, idx) : [];

  let allowedStatuses: PlanStatus[];
  if (blocking.length) allowedStatuses = [];
  else if (conflicts.length || errors.length) allowedStatuses = ['Draft', 'Completed', 'Cancelled'];
  else allowedStatuses = [...PLAN_STATUSES];
  // Planned hanya butuh jadwal valid & tanpa konflik
  if (!blocking.length && !conflicts.length && !schedErrors.length && !allowedStatuses.includes('Planned')) allowedStatuses.splice(1, 0, 'Planned');

  return { errors: [...blocking, ...errors], warnings, conflicts, allowedStatuses };
}

/** Koordinat efektif: koordinat manual (Local Storage) > kolom koordinat sheet > teks LOT (jika diaktifkan). */
export function effectiveCoordinate(loc: SourceLocation, data: Pick<PlanningData, 'localCoordinates'>): Coordinate | null {
  const local = data.localCoordinates[loc.id];
  if (local) return { lat: local.lat, lon: local.lon, source: 'manual', label: local.note || undefined };
  return loc.sourceCoordinate;
}

export interface LocationPlanState {
  activePlans: DeploymentPlan[];
  allPlans: DeploymentPlan[];
  markerStatus: MarkerStatus;
  placementLabel: string;
  planReadiness: ReadinessResult | null;
  conflictCount: number;
}

/**
 * Warna marker (status perencanaan lokal, BUKAN status kesiapan spreadsheet):
 *  - gray  : koordinat belum tersedia
 *  - red   : belum ada rencana aktif, atau tim ditempatkan namun hasil evaluasi Not Ready
 *  - blue  : hanya ada rencana Draft/Planned
 *  - green : ada rencana Ready/Deployed dan evaluasi rencana = Ready
 *  - yellow: ada rencana Ready/Deployed namun masih ada kekurangan (Partially Ready)
 */
export function computeLocationPlanState(
  loc: SourceLocation,
  plans: DeploymentPlan[],
  hasCoordinate: boolean,
  idx: SourceIndex,
  conflictsByPlan: Map<string, ConflictInfo[]>,
  rules: ReadinessRuleConfig,
): LocationPlanState {
  const allPlans = plans.filter((p) => p.locationId === loc.id);
  const activePlans = allPlans.filter((p) => ACTIVE_STATUSES.includes(p.status));
  const committed = activePlans.filter((p) => COMMITTED_STATUSES.includes(p.status));
  const planning = activePlans.filter((p) => PLANNING_STATUSES.includes(p.status));

  let planReadiness: ReadinessResult | null = null;
  let markerStatus: MarkerStatus;
  let placementLabel: string;
  const conflictCount = activePlans.reduce((s, p) => s + (conflictsByPlan.get(p.id)?.length ?? 0), 0);

  if (committed.length) {
    const evals = committed.map((p) => evaluatePlanReadiness(p, idx, conflictsByPlan.get(p.id) ?? [], rules));
    const rank = { Ready: 0, 'Partially Ready': 1, 'Not Ready': 2 } as const;
    planReadiness = evals.sort((a, b) => rank[b.category] - rank[a.category])[0];
    if (planReadiness.category === 'Ready') {
      markerStatus = 'green';
      placementLabel = 'Tim ditempatkan, siap operasional';
    } else if (planReadiness.category === 'Partially Ready') {
      markerStatus = 'yellow';
      placementLabel = 'Tim ditempatkan, masih ada kekurangan';
    } else {
      markerStatus = 'red';
      placementLabel = 'Tim ditempatkan, belum siap';
    }
  } else if (planning.length) {
    planReadiness = evaluatePlanReadiness(planning[0], idx, conflictsByPlan.get(planning[0].id) ?? [], rules);
    markerStatus = 'blue';
    placementLabel = 'Dalam proses perencanaan';
  } else {
    markerStatus = 'red';
    placementLabel = allPlans.length ? 'Tidak ada rencana aktif' : 'Belum ada tim penugasan';
  }
  if (!hasCoordinate) markerStatus = 'gray';
  return { activePlans, allPlans, markerStatus, placementLabel, planReadiness, conflictCount };
}

export { evaluateSourceReadiness };

/** Lokasi "sudah memiliki tim" = punya rencana aktif dengan minimal satu personel. */
export function hasTeam(state: LocationPlanState): boolean {
  return state.activePlans.some((p) => p.team.primaryPilotId || p.team.secondPilotId || p.team.vo1Id || p.team.vo2Id);
}
