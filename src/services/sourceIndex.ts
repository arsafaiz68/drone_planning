import type { LocalTeam, NormalizedSource, SourceDronePool, SourceLocation, SourcePerson, SourceTeam, TeamComposition } from '@/types';

/** Indeks pencarian cepat atas data sumber (read-only). */
export interface SourceIndex {
  locations: SourceLocation[];
  locationById: Map<string, SourceLocation>;
  personById: Map<string, SourcePerson>;
  poolById: Map<string, SourceDronePool>;
  /** fingerprint → id lokasi (untuk rekonsiliasi ID bila nomor baris bergeser). */
  idByFingerprint: Map<string, string>;
  /** Tim Drone otomatis: satu per baris lokasi spreadsheet. */
  sourceTeams: SourceTeam[];
  sourceTeamById: Map<string, SourceTeam>;
}

export const SOURCE_TEAM_SUFFIX = '::team';
export const sourceTeamId = (locationId: string) => `${locationId}${SOURCE_TEAM_SUFFIX}`;
export const isSourceTeamId = (id: string | null | undefined) => !!id && id.endsWith(SOURCE_TEAM_SUFFIX);

/**
 * Setiap baris spreadsheet = Tim Drone yang bertugas di lokasi tersebut.
 * Komposisi diambil apa adanya dari slot Pilot 1/2, VO 1/2 dan pool drone baris itu.
 */
export function buildSourceTeam(loc: SourceLocation, duplicateName = false): SourceTeam {
  const by = (role: string) => loc.personnel.find((p) => p.role === role)?.id ?? null;
  const pilot1 = by('pilot1');
  const pilot2 = by('pilot2');
  const vo1 = by('vo1');
  const vo2 = by('vo2');
  // pilot utama: Pilot 1, atau Pilot 2 bila slot Pilot 1 kosong
  const primaryPilotId = pilot1 ?? pilot2;
  const secondPilotId = pilot1 ? pilot2 : null;
  const pool = loc.dronePool;
  const qty = pool.airworthyUnits ?? 0;
  const drones = qty > 0 ? [{ poolId: pool.id, typeLabel: pool.types[0] ?? '', quantity: qty }] : [];
  const gaps: string[] = [];
  if (!primaryPilotId) gaps.push('Tanpa data pilot individual');
  if (!vo1 && !vo2) gaps.push('Tanpa VO');
  if (!drones.length) gaps.push('Tanpa drone layak pakai');
  const base = loc.name || loc.unitKerja || `Baris ${loc.rowNumber}`;
  return {
    id: sourceTeamId(loc.id),
    locationId: loc.id,
    rowNumber: loc.rowNumber,
    teamName: `Tim ${base}${duplicateName ? ` (baris ${loc.rowNumber})` : ''}`,
    primaryPilotId,
    secondPilotId,
    vo1Id: vo1 ?? vo2,
    vo2Id: vo1 ? vo2 : null,
    drones,
    gaps,
  };
}

/** Salinan komposisi (tanpa metadata) dari tim sumber / tim lokal. */
export function teamComposition(t: TeamComposition | SourceTeam | LocalTeam): TeamComposition {
  return {
    teamName: t.teamName,
    primaryPilotId: t.primaryPilotId,
    secondPilotId: t.secondPilotId,
    vo1Id: t.vo1Id,
    vo2Id: t.vo2Id,
    drones: t.drones.map((d) => ({ ...d })),
  };
}

export function buildSourceIndex(src: NormalizedSource | null): SourceIndex {
  const locations = src?.locations ?? [];
  const nameCount = new Map<string, number>();
  for (const l of locations) {
    const k = l.name.trim().toLowerCase();
    nameCount.set(k, (nameCount.get(k) ?? 0) + 1);
  }
  const sourceTeams = locations.map((l) => buildSourceTeam(l, (nameCount.get(l.name.trim().toLowerCase()) ?? 0) > 1));
  return {
    sourceTeams,
    sourceTeamById: new Map(sourceTeams.map((t) => [t.id, t])),
    locations,
    locationById: new Map(locations.map((l) => [l.id, l])),
    personById: new Map((src?.people ?? []).map((p) => [p.id, p])),
    poolById: new Map((src?.dronePools ?? []).map((p) => [p.id, p])),
    idByFingerprint: new Map(locations.map((l) => [l.fingerprint, l.id])),
  };
}

export const ROLE_LABEL: Record<string, string> = {
  pilot1: 'Pilot 1',
  pilot2: 'Pilot 2',
  vo1: 'VO 1',
  vo2: 'VO 2',
};

export function personLabel(p: SourcePerson | undefined, idx?: SourceIndex): string {
  if (!p) return '(personel tidak ditemukan di data sumber)';
  const loc = idx?.locationById.get(p.locationId);
  return `${p.name} — ${ROLE_LABEL[p.role]}${loc ? ` · ${loc.name}` : ''}`;
}

export function poolLabel(pool: SourceDronePool | undefined, idx?: SourceIndex): string {
  if (!pool) return '(pool drone tidak ditemukan)';
  const loc = idx?.locationById.get(pool.locationId);
  return `${pool.types.join(' / ') || 'Tipe tidak diisi'}${loc ? ` · ${loc.name}` : ''}`;
}
