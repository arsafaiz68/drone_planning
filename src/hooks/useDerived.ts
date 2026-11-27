/**
 * Model turunan gabungan (data sumber + perencanaan lokal).
 * Dihitung sekali per perubahan input (memo tingkat modul) sehingga peta, statistik,
 * tabel, dan laporan selalu konsisten.
 */
import { useSourceStore } from '@/stores/sourceStore';
import { usePlanningStore } from '@/stores/planningStore';
import type { ApiResponse, ConflictInfo, Coordinate, NormalizedSource, PlanningData, ReadinessResult } from '@/types';
import { normalizeApiResponse } from '@/services/normalizationService';
import { buildSourceIndex, type SourceIndex } from '@/services/sourceIndex';
import { computeAllConflicts, multiAssignedPeople } from '@/services/conflictService';
import { computeLocationPlanState, effectiveCoordinate, evaluateSourceReadiness, hasTeam, type LocationPlanState } from '@/services/planningService';
import { ACTIVE_STATUSES } from '@/constants';

export interface Stats {
  totalLocations: number;
  withTeam: number;
  withoutTeam: number;
  sourceReady: number;
  sourceNotReady: number;
  sourceReadyWithNotes: number;
  sourceUnknown: number;
  totalPilots: number;
  totalCertifiedPilots: number;
  declaredPilots: number;
  declaredCertifiedPilots: number;
  totalVo: number;
  totalDrones: number;
  totalAirworthyDrones: number;
  allocatedDrones: number;
  teamsFormed: number;
  /** Tim Drone otomatis: 1 baris spreadsheet = 1 tim. */
  sourceTeams: number;
  /** Tim otomatis dengan pilot, VO, dan drone layak pakai lengkap. */
  sourceTeamsComplete: number;
  activePlans: number;
  conflicts: number;
  withCoordinates: number;
  withoutCoordinates: number;
}

export interface Derived {
  source: NormalizedSource | null;
  idx: SourceIndex;
  data: PlanningData;
  coordById: Map<string, Coordinate | null>;
  conflictsByPlan: Map<string, ConflictInfo[]>;
  sourceReadinessById: Map<string, ReadinessResult>;
  stateById: Map<string, LocationPlanState>;
  multiAssigned: ReturnType<typeof multiAssignedPeople>;
  stats: Stats;
}

let lastSrcKey: [ApiResponse | null, boolean, boolean] | null = null;
let lastSrc: { source: NormalizedSource | null; idx: SourceIndex } | null = null;

export function computeSource(response: ApiResponse | null, useLot: boolean, splitRows = true) {
  if (lastSrc && lastSrcKey && lastSrcKey[0] === response && lastSrcKey[1] === useLot && lastSrcKey[2] === splitRows) return lastSrc;
  const source = response ? normalizeApiResponse(response, { useLotTextCoordinates: useLot, splitMultiLocationRows: splitRows }) : null;
  lastSrcKey = [response, useLot, splitRows];
  lastSrc = { source, idx: buildSourceIndex(source) };
  return lastSrc;
}

let lastKey: [unknown, PlanningData] | null = null;
let lastDerived: Derived | null = null;

export function computeDerived(response: ApiResponse | null, data: PlanningData): Derived {
  const { source, idx } = computeSource(response, data.userPreferences.useLotTextCoordinates, data.userPreferences.splitMultiLocationRows);
  if (lastDerived && lastKey && lastKey[0] === idx && lastKey[1] === data) return lastDerived;
  const rules = data.userPreferences.readinessRules;
  const plans = data.deploymentPlans;
  const conflictsByPlan = computeAllConflicts(plans, idx);
  const coordById = new Map<string, Coordinate | null>();
  const sourceReadinessById = new Map<string, ReadinessResult>();
  const stateById = new Map<string, LocationPlanState>();

  for (const loc of idx.locations) {
    const c = effectiveCoordinate(loc, data);
    coordById.set(loc.id, c);
    sourceReadinessById.set(loc.id, evaluateSourceReadiness(loc, rules));
    stateById.set(loc.id, computeLocationPlanState(loc, plans, !!c, idx, conflictsByPlan, rules));
  }

  const people = source?.people ?? [];
  const pilots = people.filter((p) => p.kind === 'pilot');
  const activePlans = plans.filter((p) => ACTIVE_STATUSES.includes(p.status) && idx.locationById.has(p.locationId));
  const states = [...stateById.values()];
  const stats: Stats = {
    totalLocations: idx.locations.length,
    withTeam: states.filter(hasTeam).length,
    withoutTeam: states.filter((s) => !hasTeam(s)).length,
    sourceReady: idx.locations.filter((l) => l.readiness === 'READY').length,
    sourceReadyWithNotes: idx.locations.filter((l) => l.readiness === 'READY_WITH_NOTES').length,
    sourceNotReady: idx.locations.filter((l) => l.readiness === 'NOT_READY').length,
    sourceUnknown: idx.locations.filter((l) => l.readiness === 'UNKNOWN').length,
    totalPilots: pilots.length,
    totalCertifiedPilots: pilots.filter((p) => p.hasCertificate).length,
    declaredPilots: idx.locations.reduce((s, l) => s + (l.pilotCount ?? 0), 0),
    declaredCertifiedPilots: idx.locations.reduce((s, l) => s + (l.certifiedPilotCountDeclared ?? 0), 0),
    totalVo: people.filter((p) => p.kind === 'vo').length,
    totalDrones: idx.locations.reduce((s, l) => s + (l.dronePool.totalUnits ?? 0), 0),
    totalAirworthyDrones: idx.locations.reduce((s, l) => s + (l.dronePool.airworthyUnits ?? 0), 0),
    allocatedDrones: activePlans.reduce((s, p) => s + p.team.drones.reduce((x, d) => x + d.quantity, 0), 0),
    teamsFormed: activePlans.filter((p) => p.team.primaryPilotId || p.team.secondPilotId || p.team.vo1Id || p.team.vo2Id).length,
    sourceTeams: idx.sourceTeams.length,
    sourceTeamsComplete: idx.sourceTeams.filter((t) => !t.gaps.length).length,
    activePlans: activePlans.length,
    conflicts: [...conflictsByPlan.values()].reduce((s, c) => s + c.length, 0),
    withCoordinates: [...coordById.values()].filter(Boolean).length,
    withoutCoordinates: [...coordById.values()].filter((c) => !c).length,
  };

  lastKey = [idx, data];
  lastDerived = {
    source,
    idx,
    data,
    coordById,
    conflictsByPlan,
    sourceReadinessById,
    stateById,
    multiAssigned: multiAssignedPeople(data.localAssignments),
    stats,
  };
  return lastDerived;
}

export function useDerived(): Derived {
  const response = useSourceStore((s) => s.response);
  const data = usePlanningStore((s) => s.data);
  return computeDerived(response, data);
}
