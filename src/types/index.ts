/* =====================================================================
 * Tipe data aplikasi.
 * - Source*   : data hasil baca Google Spreadsheet (read-only).
 * - Local*    : data perencanaan yang dibuat pengguna (Local Storage).
 * ===================================================================== */

// ---------------------------------------------------------------- API
export interface ApiSheetRow {
  _rowNumber: number;
  [headerKey: string]: string | number;
}

export interface ApiSheet {
  sheetName: string;
  headers: string[];
  normalizedHeaders?: string[];
  headerKeys?: string[];
  totalRows: number;
  rows: ApiSheetRow[];
  warnings?: string[];
}

export interface ApiResponse {
  success: boolean;
  timestamp: string;
  spreadsheetName?: string;
  readOnly?: boolean;
  sheets: ApiSheet[];
  error?: string;
  message?: string;
}

export type SourceOrigin = 'api' | 'cache' | 'file';

// ------------------------------------------------------ Normalisasi
export type SourceReadiness = 'READY' | 'READY_WITH_NOTES' | 'NOT_READY' | 'UNKNOWN';
export type StreamTestStatus = 'SUCCESS' | 'ISSUE' | 'NOT_TESTED' | 'CANNOT' | 'UNKNOWN';
export type TakeoffCondition = 'SAFE' | 'NEEDS_STERILIZATION' | 'UNKNOWN' | 'OTHER';
export type VlosCondition = 'ADEQUATE' | 'PARTIAL' | 'UNKNOWN' | 'OTHER';
export type CoordinationStatus = 'DONE' | 'IN_PROGRESS' | 'NOT_DONE' | 'NOT_REQUIRED' | 'UNKNOWN';
export type DroneAirworthiness = 'LAIK' | 'TIDAK_LAIK' | 'UNKNOWN' | 'OTHER';

export type CoordinateSource = 'sheet-column' | 'lot-text' | 'manual';

export interface Coordinate {
  lat: number;
  lon: number;
  source: CoordinateSource;
  /** Teks asli tempat koordinat dibaca (untuk lot-text). */
  rawText?: string;
  label?: string;
}

export interface FieldValue {
  /** Nilai asli (display value) dari spreadsheet, tidak diubah. */
  raw: string;
  /** Nilai setelah dibersihkan (trim, spasi ganda, placeholder "-" dianggap kosong). */
  clean: string;
  isEmpty: boolean;
}

export type RoleKey = 'pilot1' | 'pilot2' | 'vo1' | 'vo2';

export interface SourcePerson {
  /** ID unik per slot sumber: `${locationId}::${role}` */
  id: string;
  /** Kunci identitas lintas baris (nomor WA ternormalisasi atau nama). */
  identityKey: string;
  locationId: string;
  role: RoleKey;
  kind: 'pilot' | 'vo';
  name: string;
  phoneRaw: string;
  phoneNormalized: string;
  /** Hanya untuk pilot. */
  sidopiRaw?: string;
  sidopiNumber?: string;
  /** Pilot dengan nomor SIDOPI terisi pada data individual. */
  hasCertificate?: boolean;
}

export interface SourceDronePool {
  /** = locationId (satu pool drone per baris lokasi). */
  id: string;
  locationId: string;
  types: string[];
  totalUnits: number | null;
  airworthyUnits: number | null;
  airworthinessRaw: string;
  airworthiness: DroneAirworthiness;
}

export interface SourceLocation {
  id: string;
  /** Sidik jari stabil (tanpa nomor baris) untuk rekonsiliasi bila baris bergeser. */
  fingerprint: string;
  sheetName: string;
  rowNumber: number;
  timestamp: string;
  unitKerja: string;
  name: string;
  /** Beberapa respons berisi lebih dari satu titik dalam satu sel. */
  subLocations: string[];
  /**
   * ID lokasi bagian pertama dari baris spreadsheet ini. Personel & pool drone baris dimiliki ID ini.
   * Sama dengan `id` untuk baris yang tidak dipecah.
   */
  rowGroupId: string;
  /** Nama lokasi asli di sel spreadsheet (sebelum dipecah). */
  rowName: string;
  /** Urutan bagian (0 = bagian pertama) bila satu baris dipecah menjadi beberapa lokasi. */
  partIndex: number;
  /** Jumlah lokasi hasil pemecahan baris ini (1 = tidak dipecah). */
  partCount: number;
  statusLokasi: string;
  polaShift: string;
  koordinatorName: string;
  koordinatorPhone: string;
  koordinatorPhoneNormalized: string;
  youtubeRaw: string;
  youtubeUrl: string | null;
  pilotCount: number | null;
  certifiedPilotCountDeclared: number | null;
  personnel: SourcePerson[];
  voCount: number;
  dronePool: SourceDronePool;
  batteryCount: number | null;
  batteryEnduranceRaw: string;
  encoder: string;
  internetPrimary: string;
  internetBackup: string;
  uploadSpeedRaw: string;
  uploadSpeedMbps: number | null;
  streamResolution: string;
  streamResolutionCannot: boolean;
  streamTestRaw: string;
  streamTest: StreamTestStatus;
  lotDescription: string;
  takeoffRaw: string;
  takeoff: TakeoffCondition;
  vlosRaw: string;
  vlos: VlosCondition;
  risks: string;
  restrictedArea: string;
  coordinationRaw: string;
  coordination: CoordinationStatus;
  coordinatedParties: string;
  readinessRaw: string;
  readiness: SourceReadiness;
  pendingComponents: string[];
  pendingComponentsRaw: string;
  constraints: string;
  provinsi: string;
  /** Koordinat dari kolom spreadsheet (jika ada) atau dari teks Deskripsi LOT. */
  sourceCoordinate: Coordinate | null;
  /** Koordinat tambahan yang terbaca dari teks LOT (titik ke-2 dst). */
  extraCoordinates: Coordinate[];
  coordinateIssue: string | null;
  /** Seluruh nilai mentah per header (read-only, untuk tampilan "data asli"). */
  rawFields: { header: string; value: string }[];
  qualityWarnings: string[];
  isLikelyInvalid: boolean;
}

export interface ColumnMappingResult {
  field: string;
  label: string;
  matchedHeader: string | null;
}

export interface DuplicateGroup {
  key: string;
  reason: string;
  locationIds: string[];
}

export interface NormalizedSource {
  locations: SourceLocation[];
  people: SourcePerson[];
  dronePools: SourceDronePool[];
  columnMapping: ColumnMappingResult[];
  unmappedHeaders: string[];
  duplicates: DuplicateGroup[];
  warnings: string[];
  sheetNames: string[];
}

// ------------------------------------------------------ Perencanaan lokal
export const PLAN_STATUSES = ['Draft', 'Planned', 'Ready', 'Deployed', 'Completed', 'Cancelled'] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export const PRIORITIES = ['Rendah', 'Sedang', 'Tinggi', 'Kritis'] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface DroneAllocation {
  /** ID pool drone (= ID lokasi sumber). */
  poolId: string;
  /** Merk/tipe yang dipilih dari daftar tipe pool tersebut. */
  typeLabel: string;
  quantity: number;
}

export interface TeamComposition {
  teamName: string;
  primaryPilotId: string | null;
  secondPilotId: string | null;
  vo1Id: string | null;
  vo2Id: string | null;
  drones: DroneAllocation[];
}

export interface Schedule {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm (<= startTime berarti melewati tengah malam)
}

export interface DeploymentPlan {
  id: string;
  name: string;
  locationId: string;
  /** Salinan nama/unit saat disimpan, untuk tampilan bila lokasi sumber hilang. */
  locationNameSnapshot: string;
  unitKerjaSnapshot: string;
  schedule: Schedule;
  shiftPattern: string;
  priority: Priority;
  status: PlanStatus;
  notes: string;
  team: TeamComposition;
  /** Referensi ke template tim tersimpan (opsional). */
  teamTemplateId: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  history: PlanHistoryEntry[];
}

export interface PlanHistoryEntry {
  at: string;
  action: 'created' | 'updated' | 'moved' | 'duplicated' | 'status';
  detail: string;
}

/**
 * Tim Drone yang terdeteksi otomatis dari satu baris spreadsheet
 * (satu baris = satu tim yang bertugas di lokasi tersebut). Read-only.
 */
export interface SourceTeam extends TeamComposition {
  /** `${locationId}::team` */
  id: string;
  locationId: string;
  /** Semua lokasi yang dilayani tim ini (lebih dari satu bila baris spreadsheet dipecah). */
  locationIds: string[];
  rowNumber: number;
  /** Komposisi belum lengkap (mis. tanpa pilot individual / tanpa VO / tanpa drone layak). */
  gaps: string[];
}

export interface LocalTeam extends TeamComposition {
  id: string;
  homeLocationId: string | null;
  description: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/** Indeks penugasan per personel / drone — diturunkan dari deploymentPlans setiap kali disimpan. */
export interface LocalAssignment {
  id: string;
  planId: string;
  resourceType: 'pilot' | 'vo' | 'drone';
  resourceId: string; // identityKey personel atau poolId drone
  resourceLabel: string;
  role: string;
  quantity: number;
  locationId: string;
  schedule: Schedule;
  status: PlanStatus;
}

export interface LocalCoordinate {
  lat: number;
  lon: number;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalNote {
  text: string;
  createdAt: string;
  updatedAt: string;
}

export type Severity = 'ok' | 'warn' | 'fail';

export interface ReadinessRuleConfig {
  /** Jumlah baterai minimum agar dianggap tersedia. */
  minBatteries: number;
  /** Kecepatan upload minimum (Mbps). null = tidak dinilai dari angka. */
  minUploadMbps: number | null;
  noCertifiedPilot: Severity;
  noVo: Severity;
  takeoffNeedsSterilization: Severity;
  vlosPartial: Severity;
  streamIssue: Severity;
  streamNotTested: Severity;
  streamCannot: Severity;
  coordinationInProgress: Severity;
  coordinationNotDone: Severity;
  restrictedAreaPresent: Severity;
  unknownValue: Severity;
  /** Penempatan wajib memiliki minimal satu VO agar dinilai Ready. */
  planRequiresVo: boolean;
  /** Penempatan wajib pilot bersertifikat agar dinilai Ready. */
  planRequiresCertifiedPilot: boolean;
}

export interface UserPreferences {
  apiUrlOverride: string;
  sheetNames: string;
  basemap: 'osm' | 'esri';
  useLotTextCoordinates: boolean;
  /** Pecah baris yang mengisi beberapa tempat (mis. "Pelabuhan Ciwandan, Pelabuhan BBJ") menjadi lokasi terpisah. */
  splitMultiLocationRows: boolean;
  allowMultiTeamGlobal: boolean;
  multiTeamLocationIds: string[];
  readinessRules: ReadinessRuleConfig;
  showStatCards: boolean;
}

export interface PlanningData {
  version: number;
  createdAt: string;
  updatedAt: string;
  deploymentPlans: DeploymentPlan[];
  localTeams: LocalTeam[];
  localAssignments: LocalAssignment[];
  localCoordinates: Record<string, LocalCoordinate>;
  localNotes: Record<string, LocalNote>;
  userPreferences: UserPreferences;
}

// ------------------------------------------------------ Turunan
export type ReadinessCategory = 'Ready' | 'Partially Ready' | 'Not Ready';

export interface ReadinessItem {
  component: string;
  severity: Severity;
  reason: string;
}

export interface ReadinessResult {
  category: ReadinessCategory;
  items: ReadinessItem[];
  actionItems: ReadinessItem[];
}

export type MarkerStatus = 'green' | 'yellow' | 'red' | 'blue' | 'gray';

export interface ConflictInfo {
  resourceType: 'pilot' | 'vo' | 'drone' | 'person';
  resourceLabel: string;
  message: string;
  otherPlanId?: string;
  otherPlanName?: string;
  otherLocationName?: string;
  otherSchedule?: Schedule;
  overlapStart?: string;
  overlapEnd?: string;
}

export interface PlanValidation {
  errors: string[];
  warnings: string[];
  conflicts: ConflictInfo[];
  /** Status yang boleh dipilih berdasarkan hasil validasi. */
  allowedStatuses: PlanStatus[];
}
