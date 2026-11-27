/**
 * Penyimpanan perencanaan lokal (Local Storage, namespace drone_management_planning_v1).
 * Data ini TIDAK pernah dikirim ke Google Spreadsheet.
 */
import {
  DEFAULT_PREFERENCES,
  DEFAULT_READINESS_RULES,
  SOURCE_CACHE_KEY,
  STORAGE_NAMESPACE,
  STORAGE_SCHEMA_VERSION,
  STORAGE_SOFT_LIMIT_BYTES,
  STORAGE_WARN_RATIO,
} from '@/constants';
import type {
  DeploymentPlan,
  DroneAllocation,
  LocalCoordinate,
  LocalNote,
  LocalTeam,
  PlanningData,
  PlanStatus,
  Priority,
  TeamComposition,
  UserPreferences,
} from '@/types';
import { PLAN_STATUSES, PRIORITIES } from '@/types';

export function emptyPlanningData(): PlanningData {
  const now = new Date().toISOString();
  return {
    version: STORAGE_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    deploymentPlans: [],
    localTeams: [],
    localAssignments: [],
    localCoordinates: {},
    localNotes: {},
    userPreferences: structuredClone(DEFAULT_PREFERENCES),
  };
}

// ------------------------------------------------------------ validasi
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function sanitizeDrones(v: unknown): DroneAllocation[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .map((d) => ({ poolId: str(d.poolId), typeLabel: str(d.typeLabel), quantity: Math.max(1, Math.round(num(d.quantity, 1))) }))
    .filter((d) => d.poolId);
}

function sanitizeTeam(v: unknown): TeamComposition {
  const t = isObj(v) ? v : {};
  return {
    teamName: str(t.teamName),
    primaryPilotId: strOrNull(t.primaryPilotId),
    secondPilotId: strOrNull(t.secondPilotId),
    vo1Id: strOrNull(t.vo1Id),
    vo2Id: strOrNull(t.vo2Id),
    drones: sanitizeDrones(t.drones),
  };
}

function sanitizePlan(v: unknown, issues: string[]): DeploymentPlan | null {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.locationId !== 'string') {
    issues.push('Satu rencana penempatan diabaikan karena tidak memiliki ID/lokasi.');
    return null;
  }
  const s = isObj(v.schedule) ? v.schedule : {};
  const status = PLAN_STATUSES.includes(v.status as PlanStatus) ? (v.status as PlanStatus) : 'Draft';
  const priority = PRIORITIES.includes(v.priority as Priority) ? (v.priority as Priority) : 'Sedang';
  const now = new Date().toISOString();
  return {
    id: v.id,
    name: str(v.name, 'Penempatan tanpa nama'),
    locationId: v.locationId,
    locationNameSnapshot: str(v.locationNameSnapshot),
    unitKerjaSnapshot: str(v.unitKerjaSnapshot),
    schedule: { startDate: str(s.startDate), endDate: str(s.endDate), startTime: str(s.startTime), endTime: str(s.endTime) },
    shiftPattern: str(v.shiftPattern),
    priority,
    status,
    notes: str(v.notes),
    team: sanitizeTeam(v.team),
    teamTemplateId: strOrNull(v.teamTemplateId),
    createdAt: str(v.createdAt, now),
    updatedAt: str(v.updatedAt, now),
    version: Math.max(1, Math.round(num(v.version, 1))),
    history: Array.isArray(v.history)
      ? v.history.filter(isObj).map((h) => ({
          at: str(h.at, now),
          action: (['created', 'updated', 'moved', 'duplicated', 'status'].includes(str(h.action)) ? h.action : 'updated') as DeploymentPlan['history'][number]['action'],
          detail: str(h.detail),
        }))
      : [],
  };
}

function sanitizeTeamTemplate(v: unknown, issues: string[]): LocalTeam | null {
  if (!isObj(v) || typeof v.id !== 'string') {
    issues.push('Satu tim lokal diabaikan karena tidak memiliki ID.');
    return null;
  }
  const now = new Date().toISOString();
  return {
    ...sanitizeTeam(v),
    id: v.id,
    homeLocationId: strOrNull(v.homeLocationId),
    description: str(v.description),
    createdAt: str(v.createdAt, now),
    updatedAt: str(v.updatedAt, now),
    version: Math.max(1, Math.round(num(v.version, 1))),
  };
}

function sanitizeRecord<T>(v: unknown, map: (x: Record<string, unknown>) => T | null): Record<string, T> {
  const out: Record<string, T> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    if (!isObj(x)) continue;
    const m = map(x);
    if (m) out[k] = m;
  }
  return out;
}

function sanitizePrefs(v: unknown): UserPreferences {
  const p = isObj(v) ? v : {};
  const rules = isObj(p.readinessRules) ? p.readinessRules : {};
  const mergedRules = { ...DEFAULT_READINESS_RULES };
  for (const k of Object.keys(DEFAULT_READINESS_RULES) as (keyof typeof DEFAULT_READINESS_RULES)[]) {
    const val = rules[k];
    const def = DEFAULT_READINESS_RULES[k];
    if (typeof def === 'boolean' && typeof val === 'boolean') (mergedRules as Record<string, unknown>)[k] = val;
    else if (typeof def === 'number' && typeof val === 'number') (mergedRules as Record<string, unknown>)[k] = val;
    else if (k === 'minUploadMbps' && (val === null || typeof val === 'number')) mergedRules.minUploadMbps = val as number | null;
    else if (typeof def === 'string' && (val === 'ok' || val === 'warn' || val === 'fail')) (mergedRules as Record<string, unknown>)[k] = val;
  }
  return {
    apiUrlOverride: str(p.apiUrlOverride),
    sheetNames: str(p.sheetNames),
    basemap: p.basemap === 'esri' ? 'esri' : 'osm',
    useLotTextCoordinates: typeof p.useLotTextCoordinates === 'boolean' ? p.useLotTextCoordinates : DEFAULT_PREFERENCES.useLotTextCoordinates,
    splitMultiLocationRows: typeof p.splitMultiLocationRows === 'boolean' ? p.splitMultiLocationRows : DEFAULT_PREFERENCES.splitMultiLocationRows,
    allowMultiTeamGlobal: typeof p.allowMultiTeamGlobal === 'boolean' ? p.allowMultiTeamGlobal : false,
    multiTeamLocationIds: Array.isArray(p.multiTeamLocationIds) ? p.multiTeamLocationIds.filter((x): x is string => typeof x === 'string') : [],
    readinessRules: mergedRules,
    showStatCards: typeof p.showStatCards === 'boolean' ? p.showStatCards : true,
  };
}

/** Validasi + migrasi struktur. Selalu mengembalikan data yang aman dipakai. */
export function validatePlanningData(raw: unknown): { data: PlanningData; issues: string[] } {
  const issues: string[] = [];
  const base = emptyPlanningData();
  if (!isObj(raw)) {
    if (raw !== null && raw !== undefined) issues.push('Data lokal tidak valid; memulai dengan data kosong.');
    return { data: base, issues };
  }
  const version = num(raw.version, 0);
  if (version > STORAGE_SCHEMA_VERSION) issues.push(`Data lokal berasal dari versi skema lebih baru (${version}). Beberapa field mungkin diabaikan.`);
  const plans = Array.isArray(raw.deploymentPlans) ? raw.deploymentPlans.map((p) => sanitizePlan(p, issues)).filter(Boolean) : [];
  const ids = new Set<string>();
  const uniquePlans = (plans as DeploymentPlan[]).filter((p) => {
    if (ids.has(p.id)) {
      issues.push(`Rencana dengan ID ganda "${p.id}" diabaikan.`);
      return false;
    }
    ids.add(p.id);
    return true;
  });
  const teams = Array.isArray(raw.localTeams) ? (raw.localTeams.map((t) => sanitizeTeamTemplate(t, issues)).filter(Boolean) as LocalTeam[]) : [];
  return {
    data: {
      version: STORAGE_SCHEMA_VERSION,
      createdAt: str(raw.createdAt, base.createdAt),
      updatedAt: str(raw.updatedAt, base.updatedAt),
      deploymentPlans: uniquePlans,
      localTeams: teams,
      localAssignments: [], // diturunkan ulang dari deploymentPlans oleh store
      localCoordinates: sanitizeRecord<LocalCoordinate>(raw.localCoordinates, (x) => {
        const lat = num(x.lat, NaN);
        const lon = num(x.lon, NaN);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
        return { lat, lon, note: str(x.note), createdAt: str(x.createdAt, base.createdAt), updatedAt: str(x.updatedAt, base.updatedAt) };
      }),
      localNotes: sanitizeRecord<LocalNote>(raw.localNotes, (x) =>
        typeof x.text === 'string' ? { text: x.text, createdAt: str(x.createdAt, base.createdAt), updatedAt: str(x.updatedAt, base.updatedAt) } : null,
      ),
      userPreferences: sanitizePrefs(raw.userPreferences),
    },
    issues,
  };
}

// ------------------------------------------------------------ baca/tulis
export function loadPlanningData(): { data: PlanningData; issues: string[] } {
  try {
    const raw = localStorage.getItem(STORAGE_NAMESPACE);
    if (!raw) return { data: emptyPlanningData(), issues: [] };
    return validatePlanningData(JSON.parse(raw));
  } catch (e) {
    return { data: emptyPlanningData(), issues: [`Gagal membaca Local Storage: ${(e as Error).message}`] };
  }
}

export interface SaveResult {
  ok: boolean;
  error?: string;
  usage: StorageUsage;
}

export function savePlanningData(data: PlanningData): SaveResult {
  try {
    localStorage.setItem(STORAGE_NAMESPACE, JSON.stringify(data));
    return { ok: true, usage: getStorageUsage() };
  } catch (e) {
    const quota = e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22);
    return {
      ok: false,
      error: quota
        ? 'Kapasitas Local Storage penuh. Export data perencanaan (JSON) lalu hapus data yang tidak diperlukan.'
        : `Gagal menyimpan ke Local Storage: ${(e as Error).message}`,
      usage: getStorageUsage(),
    };
  }
}

export interface StorageUsage {
  planningBytes: number;
  cacheBytes: number;
  totalBytes: number;
  limitBytes: number;
  ratio: number;
  nearLimit: boolean;
}

export function getStorageUsage(): StorageUsage {
  let total = 0;
  let planning = 0;
  let cache = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? '';
      const v = localStorage.getItem(k) ?? '';
      const bytes = (k.length + v.length) * 2; // UTF-16
      total += bytes;
      if (k === STORAGE_NAMESPACE) planning = bytes;
      if (k === SOURCE_CACHE_KEY) cache = bytes;
    }
  } catch {
    /* abaikan */
  }
  const ratio = total / STORAGE_SOFT_LIMIT_BYTES;
  return { planningBytes: planning, cacheBytes: cache, totalBytes: total, limitBytes: STORAGE_SOFT_LIMIT_BYTES, ratio, nearLimit: ratio >= STORAGE_WARN_RATIO };
}

export function clearPlanningData() {
  localStorage.removeItem(STORAGE_NAMESPACE);
}

// ------------------------------------------------------------ export/import
export interface PlanningExport {
  app: 'drone-deployment-management-dashboard';
  namespace: string;
  exportedAt: string;
  data: PlanningData;
}

export function buildPlanningExport(data: PlanningData): PlanningExport {
  return { app: 'drone-deployment-management-dashboard', namespace: STORAGE_NAMESPACE, exportedAt: new Date().toISOString(), data };
}

export function parsePlanningImport(text: string): { data: PlanningData; issues: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('File bukan JSON yang valid.');
  }
  const payload = isObj(json) && isObj(json.data) ? json.data : json;
  if (!isObj(payload) || !('deploymentPlans' in payload)) throw new Error('File JSON tidak berisi data perencanaan (deploymentPlans).');
  return validatePlanningData(payload);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
