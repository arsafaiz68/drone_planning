/**
 * State PERENCANAAN LOKAL — disimpan otomatis ke Local Storage setiap ada perubahan.
 * Tidak ada satu pun aksi di sini yang mengirim data ke Google Spreadsheet.
 */
import { create } from 'zustand';
import type { DeploymentPlan, LocalTeam, PlanningData, PlanHistoryEntry, UserPreferences } from '@/types';
import {
  emptyPlanningData,
  getStorageUsage,
  loadPlanningData,
  savePlanningData,
  type StorageUsage,
} from '@/services/localStorageService';
import { deriveAssignments } from '@/services/conflictService';
import { buildSourceIndex, isSourceTeamId, type SourceIndex } from '@/services/sourceIndex';
import { uid } from '@/utils/text';

let indexProvider: () => SourceIndex = () => buildSourceIndex(null);
export function setIndexProvider(fn: () => SourceIndex) {
  indexProvider = fn;
}

interface PlanningState {
  data: PlanningData;
  loadIssues: string[];
  saveError: string | null;
  usage: StorageUsage;
  lastSavedAt: string | null;

  createPlan: (plan: Omit<DeploymentPlan, 'id' | 'createdAt' | 'updatedAt' | 'version' | 'history'>, historyDetail?: string, action?: PlanHistoryEntry['action']) => DeploymentPlan;
  updatePlan: (plan: DeploymentPlan, detail?: string, action?: PlanHistoryEntry['action']) => void;
  deletePlan: (id: string) => void;
  saveTeam: (team: Omit<LocalTeam, 'id' | 'createdAt' | 'updatedAt' | 'version'> & { id?: string }) => LocalTeam;
  deleteTeam: (id: string) => void;
  setLocalCoordinate: (locationId: string, lat: number, lon: number, note?: string) => void;
  removeLocalCoordinate: (locationId: string) => void;
  importCoordinates: (items: { locationId: string; lat: number; lon: number; note?: string }[]) => number;
  setNote: (locationId: string, text: string) => void;
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  replaceAll: (data: PlanningData) => void;
  mergeImport: (data: PlanningData) => { plans: number; teams: number };
  resetAll: () => void;
  refreshAssignments: () => void;
  reconcileLocationIds: (idx: SourceIndex) => number;
}

const initial = loadPlanningData();

function sameAssignments(a: PlanningData['localAssignments'], b: PlanningData['localAssignments']) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const usePlanningStore = create<PlanningState>()((set, get) => {
  /** Simpan perubahan: perbarui metadata, turunkan ulang localAssignments, autosave. */
  const commit = (mutate: (d: PlanningData) => PlanningData) => {
    const next = mutate(structuredClone(get().data));
    next.updatedAt = new Date().toISOString();
    next.localAssignments = deriveAssignments(next.deploymentPlans, indexProvider());
    const res = savePlanningData(next);
    set({
      data: next,
      saveError: res.ok ? null : res.error ?? 'Gagal menyimpan.',
      usage: res.usage,
      lastSavedAt: res.ok ? next.updatedAt : get().lastSavedAt,
    });
  };

  const historyEntry = (action: PlanHistoryEntry['action'], detail: string): PlanHistoryEntry => ({ at: new Date().toISOString(), action, detail });

  return {
    data: initial.data,
    loadIssues: initial.issues,
    saveError: null,
    usage: getStorageUsage(),
    lastSavedAt: initial.data.updatedAt,

    createPlan: (input, historyDetail = 'Rencana dibuat', action = 'created') => {
      const now = new Date().toISOString();
      const plan: DeploymentPlan = { ...input, id: uid('plan'), createdAt: now, updatedAt: now, version: 1, history: [historyEntry(action, historyDetail)] };
      commit((d) => ({ ...d, deploymentPlans: [...d.deploymentPlans, plan] }));
      return plan;
    },

    updatePlan: (plan, detail = 'Rencana diperbarui', action = 'updated') => {
      commit((d) => ({
        ...d,
        deploymentPlans: d.deploymentPlans.map((p) =>
          p.id === plan.id
            ? {
                ...plan,
                id: p.id, // ID dipertahankan
                createdAt: p.createdAt,
                updatedAt: new Date().toISOString(),
                version: p.version + 1,
                history: [...p.history, historyEntry(action, detail)].slice(-50),
              }
            : p,
        ),
      }));
    },

    deletePlan: (id) => commit((d) => ({ ...d, deploymentPlans: d.deploymentPlans.filter((p) => p.id !== id) })),

    saveTeam: (team) => {
      const now = new Date().toISOString();
      const existing = team.id ? get().data.localTeams.find((t) => t.id === team.id) : undefined;
      const saved: LocalTeam = existing
        ? { ...existing, ...team, id: existing.id, updatedAt: now, version: existing.version + 1 }
        : { ...team, id: uid('team'), createdAt: now, updatedAt: now, version: 1 };
      commit((d) => ({
        ...d,
        localTeams: existing ? d.localTeams.map((t) => (t.id === saved.id ? saved : t)) : [...d.localTeams, saved],
      }));
      return saved;
    },

    deleteTeam: (id) =>
      commit((d) => ({
        ...d,
        localTeams: d.localTeams.filter((t) => t.id !== id),
        deploymentPlans: d.deploymentPlans.map((p) => (p.teamTemplateId === id ? { ...p, teamTemplateId: null } : p)),
      })),

    setLocalCoordinate: (locationId, lat, lon, note = '') => {
      const now = new Date().toISOString();
      commit((d) => {
        const prev = d.localCoordinates[locationId];
        return { ...d, localCoordinates: { ...d.localCoordinates, [locationId]: { lat, lon, note, createdAt: prev?.createdAt ?? now, updatedAt: now } } };
      });
    },

    removeLocalCoordinate: (locationId) =>
      commit((d) => {
        const next = { ...d.localCoordinates };
        delete next[locationId];
        return { ...d, localCoordinates: next };
      }),

    importCoordinates: (items) => {
      const now = new Date().toISOString();
      commit((d) => {
        const next = { ...d.localCoordinates };
        for (const it of items) next[it.locationId] = { lat: it.lat, lon: it.lon, note: it.note ?? 'Import CSV', createdAt: next[it.locationId]?.createdAt ?? now, updatedAt: now };
        return { ...d, localCoordinates: next };
      });
      return items.length;
    },

    setNote: (locationId, text) => {
      const now = new Date().toISOString();
      commit((d) => {
        const next = { ...d.localNotes };
        if (!text.trim()) delete next[locationId];
        else next[locationId] = { text, createdAt: next[locationId]?.createdAt ?? now, updatedAt: now };
        return { ...d, localNotes: next };
      });
    },

    updatePreferences: (patch) => commit((d) => ({ ...d, userPreferences: { ...d.userPreferences, ...patch } })),

    replaceAll: (data) => commit(() => data),

    mergeImport: (incoming) => {
      let plans = 0;
      let teams = 0;
      commit((d) => {
        const planIds = new Set(d.deploymentPlans.map((p) => p.id));
        const teamIds = new Set(d.localTeams.map((t) => t.id));
        const newPlans = incoming.deploymentPlans.filter((p) => !planIds.has(p.id));
        const newTeams = incoming.localTeams.filter((t) => !teamIds.has(t.id));
        plans = newPlans.length;
        teams = newTeams.length;
        return {
          ...d,
          deploymentPlans: [...d.deploymentPlans, ...newPlans],
          localTeams: [...d.localTeams, ...newTeams],
          localCoordinates: { ...incoming.localCoordinates, ...d.localCoordinates },
          localNotes: { ...incoming.localNotes, ...d.localNotes },
        };
      });
      return { plans, teams };
    },

    resetAll: () => commit(() => emptyPlanningData()),

    refreshAssignments: () => {
      const d = get().data;
      const next = deriveAssignments(d.deploymentPlans, indexProvider());
      if (!sameAssignments(next, d.localAssignments)) commit((x) => x);
    },

    /**
     * Bila nomor baris sumber bergeser (mis. baris disisipkan), ID lokasi berubah namun fingerprint tetap.
     * Fungsi ini memetakan ulang referensi lokal ke ID baru berdasarkan fingerprint.
     */
    reconcileLocationIds: (idx) => {
      const d = get().data;
      const fpOf = (id: string) => id.split('_').pop() ?? '';
      const remap = new Map<string, string>();
      const collect = (id: string | null | undefined) => {
        if (!id) return;
        const locId = id.split('::')[0];
        if (idx.locationById.has(locId) || remap.has(locId)) return;
        const target = idx.idByFingerprint.get(fpOf(locId));
        if (target) remap.set(locId, target);
      };
      for (const p of d.deploymentPlans) {
        collect(p.locationId);
        if (isSourceTeamId(p.teamTemplateId)) collect(p.teamTemplateId);
        [p.team.primaryPilotId, p.team.secondPilotId, p.team.vo1Id, p.team.vo2Id].forEach(collect);
        p.team.drones.forEach((x) => collect(x.poolId));
      }
      for (const t of d.localTeams) {
        collect(t.homeLocationId);
        [t.primaryPilotId, t.secondPilotId, t.vo1Id, t.vo2Id].forEach(collect);
        t.drones.forEach((x) => collect(x.poolId));
      }
      Object.keys(d.localCoordinates).forEach(collect);
      Object.keys(d.localNotes).forEach(collect);
      if (!remap.size) return 0;
      const fix = (id: string | null): string | null => {
        if (!id) return id;
        const [loc, rest] = id.split('::');
        const to = remap.get(loc);
        return to ? (rest ? `${to}::${rest}` : to) : id;
      };
      const fixTeam = <T extends { primaryPilotId: string | null; secondPilotId: string | null; vo1Id: string | null; vo2Id: string | null; drones: { poolId: string; typeLabel: string; quantity: number }[] }>(t: T): T => ({
        ...t,
        primaryPilotId: fix(t.primaryPilotId),
        secondPilotId: fix(t.secondPilotId),
        vo1Id: fix(t.vo1Id),
        vo2Id: fix(t.vo2Id),
        drones: t.drones.map((x) => ({ ...x, poolId: fix(x.poolId) ?? x.poolId })),
      });
      const remapRecord = <V,>(r: Record<string, V>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [fix(k) ?? k, v]));
      commit((x) => ({
        ...x,
        deploymentPlans: x.deploymentPlans.map((p) => ({ ...p, locationId: fix(p.locationId) ?? p.locationId, teamTemplateId: fix(p.teamTemplateId), team: fixTeam(p.team) })),
        localTeams: x.localTeams.map((t) => ({ ...fixTeam(t), homeLocationId: fix(t.homeLocationId) })),
        localCoordinates: remapRecord(x.localCoordinates),
        localNotes: remapRecord(x.localNotes),
        userPreferences: { ...x.userPreferences, multiTeamLocationIds: x.userPreferences.multiTeamLocationIds.map((i) => fix(i) ?? i) },
      }));
      return remap.size;
    },
  };
});
