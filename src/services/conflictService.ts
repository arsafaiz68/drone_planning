/**
 * Deteksi konflik penugasan berbasis TANGGAL + JAM.
 * - Personel dicocokkan via identityKey (nomor WA ternormalisasi / nama), sehingga orang yang sama
 *   yang muncul di beberapa baris sumber tetap terdeteksi bentrok.
 * - Drone dicocokkan per pool (baris lokasi). Kapasitas = "Jumlah Drone Layak Pakai".
 */
import { ACTIVE_STATUSES } from '@/constants';
import type { ConflictInfo, DeploymentPlan, LocalAssignment, SourcePerson } from '@/types';
import { findOverlap, minutesToLabel } from '@/utils/time';
import { ROLE_LABEL, type SourceIndex, poolLabel } from './sourceIndex';

export const PLAN_ROLE_LABEL = {
  primaryPilotId: 'Pilot utama',
  secondPilotId: 'Pilot pendamping',
  vo1Id: 'VO 1',
  vo2Id: 'VO 2',
} as const;

type RoleField = keyof typeof PLAN_ROLE_LABEL;
const ROLE_FIELDS = Object.keys(PLAN_ROLE_LABEL) as RoleField[];

export interface PlanPerson {
  field: RoleField;
  roleLabel: string;
  personId: string;
  person: SourcePerson | undefined;
  identityKey: string;
}

export function planPeople(plan: Pick<DeploymentPlan, 'team'>, idx: SourceIndex): PlanPerson[] {
  const out: PlanPerson[] = [];
  for (const f of ROLE_FIELDS) {
    const id = plan.team[f];
    if (!id) continue;
    const person = idx.personById.get(id);
    out.push({ field: f, roleLabel: PLAN_ROLE_LABEL[f], personId: id, person, identityKey: person?.identityKey ?? `missing:${id}` });
  }
  return out;
}

export function isActive(plan: Pick<DeploymentPlan, 'status'>): boolean {
  return ACTIVE_STATUSES.includes(plan.status);
}

/** Konflik internal rencana (tanpa membandingkan rencana lain). */
export function internalConflicts(plan: Pick<DeploymentPlan, 'team'>, idx: SourceIndex): ConflictInfo[] {
  const out: ConflictInfo[] = [];
  const people = planPeople(plan, idx);
  const seen = new Map<string, PlanPerson>();
  for (const p of people) {
    const prev = seen.get(p.identityKey);
    if (prev) {
      out.push({
        resourceType: 'person',
        resourceLabel: p.person?.name ?? p.personId,
        message: `Orang yang sama dipilih sebagai ${prev.roleLabel} dan ${p.roleLabel}.`,
      });
    } else seen.set(p.identityKey, p);
  }
  const perPool = new Map<string, number>();
  for (const d of plan.team.drones) perPool.set(d.poolId, (perPool.get(d.poolId) ?? 0) + d.quantity);
  for (const [poolId, qty] of perPool) {
    const pool = idx.poolById.get(poolId);
    const cap = pool?.airworthyUnits ?? 0;
    if (qty > cap) {
      out.push({
        resourceType: 'drone',
        resourceLabel: poolLabel(pool, idx),
        message: `Jumlah drone dipilih (${qty}) melebihi drone layak pakai yang tersedia (${cap}).`,
      });
    }
  }
  return out;
}

/** Konflik terhadap rencana lain yang aktif dan jadwalnya beririsan. */
export function crossConflicts(plan: DeploymentPlan, allPlans: DeploymentPlan[], idx: SourceIndex): ConflictInfo[] {
  const out: ConflictInfo[] = [];
  const myPeople = planPeople(plan, idx);
  // Rencana Draft bersifat tentatif: Draft melihat bentrok dengan semua rencana aktif,
  // tetapi rencana Planned/Ready/Deployed tidak "dikalahkan" oleh Draft.
  const others = allPlans.filter((o) => o.id !== plan.id && isActive(o) && (plan.status === 'Draft' || o.status !== 'Draft'));
  const poolUse = new Map<string, { qty: number; with: string[] }>();

  for (const o of others) {
    const ov = findOverlap(plan.schedule, o.schedule);
    if (!ov) continue;
    const loc = idx.locationById.get(o.locationId);
    const base = {
      otherPlanId: o.id,
      otherPlanName: o.name,
      otherLocationName: loc?.name ?? o.locationNameSnapshot,
      otherSchedule: o.schedule,
      overlapStart: minutesToLabel(ov.start),
      overlapEnd: minutesToLabel(ov.end),
    };
    const theirPeople = planPeople(o, idx);
    for (const mine of myPeople) {
      const hit = theirPeople.find((t) => t.identityKey === mine.identityKey);
      if (hit) {
        out.push({
          ...base,
          resourceType: mine.person?.kind ?? 'person',
          resourceLabel: mine.person?.name ?? mine.personId,
          message: `${mine.person?.name ?? 'Personel'} (${mine.roleLabel}) juga bertugas sebagai ${hit.roleLabel} di "${o.name}" (${o.status}).`,
        });
      }
    }
    for (const d of o.team.drones) {
      const cur = poolUse.get(d.poolId) ?? { qty: 0, with: [] };
      cur.qty += d.quantity;
      cur.with.push(o.name);
      poolUse.set(d.poolId, cur);
    }
  }

  const myPerPool = new Map<string, number>();
  for (const d of plan.team.drones) myPerPool.set(d.poolId, (myPerPool.get(d.poolId) ?? 0) + d.quantity);
  for (const [poolId, myQty] of myPerPool) {
    const use = poolUse.get(poolId);
    if (!use) continue;
    const pool = idx.poolById.get(poolId);
    const cap = pool?.airworthyUnits ?? 0;
    if (use.qty + myQty > cap) {
      const overlappingPlans = others.filter((o) => findOverlap(plan.schedule, o.schedule) && o.team.drones.some((d) => d.poolId === poolId));
      for (const o of overlappingPlans) {
        const ov = findOverlap(plan.schedule, o.schedule)!;
        const loc = idx.locationById.get(o.locationId);
        out.push({
          resourceType: 'drone',
          resourceLabel: poolLabel(pool, idx),
          message: `Drone dari pool ini sudah dialokasikan ${use.qty} unit pada waktu yang sama; total ${use.qty + myQty} melebihi ${cap} unit layak pakai.`,
          otherPlanId: o.id,
          otherPlanName: o.name,
          otherLocationName: loc?.name ?? o.locationNameSnapshot,
          otherSchedule: o.schedule,
          overlapStart: minutesToLabel(ov.start),
          overlapEnd: minutesToLabel(ov.end),
        });
      }
    }
  }
  return out;
}

export function planConflicts(plan: DeploymentPlan, allPlans: DeploymentPlan[], idx: SourceIndex): ConflictInfo[] {
  return [...internalConflicts(plan, idx), ...crossConflicts(plan, allPlans, idx)];
}

/** Konflik untuk semua rencana aktif. */
export function computeAllConflicts(plans: DeploymentPlan[], idx: SourceIndex): Map<string, ConflictInfo[]> {
  const map = new Map<string, ConflictInfo[]>();
  for (const p of plans) {
    if (!isActive(p)) continue;
    const c = planConflicts(p, plans, idx);
    if (c.length) map.set(p.id, c);
  }
  return map;
}

/** Indeks penugasan (localAssignments) yang diturunkan dari deploymentPlans. */
export function deriveAssignments(plans: DeploymentPlan[], idx: SourceIndex): LocalAssignment[] {
  const out: LocalAssignment[] = [];
  for (const plan of plans) {
    for (const p of planPeople(plan, idx)) {
      out.push({
        id: `${plan.id}::${p.field}`,
        planId: plan.id,
        resourceType: p.person?.kind ?? 'pilot',
        resourceId: p.identityKey,
        resourceLabel: p.person ? `${p.person.name} (${ROLE_LABEL[p.person.role]})` : p.personId,
        role: p.roleLabel,
        quantity: 1,
        locationId: plan.locationId,
        schedule: plan.schedule,
        status: plan.status,
      });
    }
    plan.team.drones.forEach((d, i) => {
      out.push({
        id: `${plan.id}::drone${i}`,
        planId: plan.id,
        resourceType: 'drone',
        resourceId: d.poolId,
        resourceLabel: `${d.typeLabel || 'Drone'} · ${poolLabel(idx.poolById.get(d.poolId), idx)}`,
        role: 'Drone',
        quantity: d.quantity,
        locationId: plan.locationId,
        schedule: plan.schedule,
        status: plan.status,
      });
    });
  }
  return out;
}

/** Personel (identityKey) yang memiliki lebih dari satu penugasan aktif. */
export function multiAssignedPeople(assignments: LocalAssignment[]): { resourceId: string; label: string; planIds: string[] }[] {
  const map = new Map<string, { label: string; planIds: Set<string> }>();
  for (const a of assignments) {
    if (a.resourceType === 'drone' || !ACTIVE_STATUSES.includes(a.status)) continue;
    const cur = map.get(a.resourceId) ?? { label: a.resourceLabel, planIds: new Set<string>() };
    cur.planIds.add(a.planId);
    map.set(a.resourceId, cur);
  }
  return [...map.entries()]
    .filter(([, v]) => v.planIds.size > 1)
    .map(([resourceId, v]) => ({ resourceId, label: v.label, planIds: [...v.planIds] }));
}
