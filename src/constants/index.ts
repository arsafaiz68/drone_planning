import type { MarkerStatus, PlanStatus, ReadinessRuleConfig, UserPreferences } from '@/types';

export const APP_NAME = 'Drone Deployment Management Dashboard';
export const STORAGE_NAMESPACE = 'drone_management_planning_v1';
export const SOURCE_CACHE_KEY = 'drone_management_source_cache_v1';
export const STORAGE_SCHEMA_VERSION = 1;
/** Perkiraan kapasitas Local Storage per origin (umumnya ~5 MB). */
export const STORAGE_SOFT_LIMIT_BYTES = 5 * 1024 * 1024;
export const STORAGE_WARN_RATIO = 0.8;

export const ENV = {
  apiUrl: (import.meta.env.VITE_APPS_SCRIPT_URL as string | undefined)?.trim() ?? '',
  apiKey: (import.meta.env.VITE_API_KEY as string | undefined)?.trim() ?? '',
  sheetNames: (import.meta.env.VITE_SHEET_NAMES as string | undefined)?.trim() ?? '',
  timeoutMs: Number(import.meta.env.VITE_API_TIMEOUT_MS) || 30000,
};

/** Batas kasar wilayah Indonesia untuk validasi koordinat. */
export const INDONESIA_BOUNDS = {
  minLat: -11.5,
  maxLat: 6.5,
  minLon: 94.0,
  maxLon: 141.5,
};
export const INDONESIA_CENTER: [number, number] = [-2.5, 118];
export const INDONESIA_LEAFLET_BOUNDS: [[number, number], [number, number]] = [
  [-11.2, 94.5],
  [6.3, 141.2],
];

/** Status yang dianggap "aktif" (mengikat personel & drone dan dihitung sebagai tim terpasang). */
export const ACTIVE_STATUSES: PlanStatus[] = ['Draft', 'Planned', 'Ready', 'Deployed'];
/** Status yang memerlukan validasi penuh (tanpa konflik, pilot utama terisi). */
export const COMMITTED_STATUSES: PlanStatus[] = ['Ready', 'Deployed'];
export const PLANNING_STATUSES: PlanStatus[] = ['Draft', 'Planned'];

export const MARKER_COLORS: Record<MarkerStatus, string> = {
  green: '#16a34a',
  yellow: '#eab308',
  red: '#dc2626',
  blue: '#2563eb',
  gray: '#9ca3af',
};

export const MARKER_LABELS: Record<MarkerStatus, string> = {
  green: 'Tim ditempatkan & siap operasional',
  yellow: 'Tim ditempatkan, masih ada kekurangan',
  red: 'Belum ada tim / belum siap',
  blue: 'Dalam proses perencanaan',
  gray: 'Koordinat belum tersedia',
};

export const DEFAULT_READINESS_RULES: ReadinessRuleConfig = {
  minBatteries: 1,
  minUploadMbps: null,
  noCertifiedPilot: 'warn',
  noVo: 'warn',
  takeoffNeedsSterilization: 'warn',
  vlosPartial: 'warn',
  streamIssue: 'warn',
  streamNotTested: 'warn',
  streamCannot: 'fail',
  coordinationInProgress: 'warn',
  coordinationNotDone: 'warn',
  restrictedAreaPresent: 'warn',
  unknownValue: 'warn',
  planRequiresVo: true,
  planRequiresCertifiedPilot: false,
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  apiUrlOverride: '',
  sheetNames: '',
  basemap: 'osm',
  useLotTextCoordinates: true,
  splitMultiLocationRows: true,
  allowMultiTeamGlobal: false,
  multiTeamLocationIds: [],
  readinessRules: DEFAULT_READINESS_RULES,
  showStatCards: true,
};

export const BASEMAPS = {
  osm: {
    name: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  esri: {
    name: 'Esri World Imagery (Satelit)',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    maxZoom: 19,
  },
} as const;

export const STATUS_BADGE: Record<PlanStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-300',
  Planned: 'bg-blue-50 text-blue-700 border-blue-200',
  Ready: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Deployed: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Completed: 'bg-gray-100 text-gray-600 border-gray-300',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};
