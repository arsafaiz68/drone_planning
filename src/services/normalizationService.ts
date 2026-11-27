/**
 * Lapisan normalisasi: ApiResponse (display values spreadsheet) → NormalizedSource.
 * Prinsip:
 *  - Nilai asli selalu disimpan (rawFields, *Raw) — tidak ada data yang dihapus.
 *  - Nama lokasi tidak dianggap unik; ID lokal = worksheet + nomor baris + sidik jari isi baris.
 *  - Duplikat hanya DIPERINGATKAN, tidak digabung otomatis.
 *  - Sertifikasi pilot dinilai dari nomor SIDOPI individual, BUKAN dari kolom "Jumlah Pilot Bersertifikat".
 */
import { COLUMN_DEFS, REQUIRED_FIELDS } from '@/constants/columns';
import type {
  ApiResponse,
  ApiSheet,
  ApiSheetRow,
  ColumnMappingResult,
  CoordinateSource,
  Coordinate,
  CoordinationStatus,
  DroneAirworthiness,
  DuplicateGroup,
  NormalizedSource,
  RoleKey,
  SourceDronePool,
  SourceLocation,
  SourcePerson,
  SourceReadiness,
  StreamTestStatus,
  TakeoffCondition,
  VlosCondition,
} from '@/types';
import { extractCoordinatesFromText, isWithinIndonesia, parseLatLonInput } from '@/utils/coordinates';
import {
  cleanText,
  headerMatchKey,
  isPlaceholder,
  isValidPersonName,
  nameKey,
  normalizeHeader,
  normalizePhone,
  parseCount,
  parseUploadMbps,
  shortHash,
  slugify,
  splitList,
  splitSubLocations,
  toYoutubeUrl,
  valueOrEmpty,
} from '@/utils/text';

// ------------------------------------------------------------ status mapping
const lc = (v: string) => cleanText(v).toLowerCase();

export function mapReadiness(v: string): SourceReadiness {
  const s = lc(v);
  if (!s || isPlaceholder(s)) return 'UNKNOWN';
  if (/belum\s*siap|tidak\s*siap/.test(s)) return 'NOT_READY';
  if (/siap.*(catatan|syarat|kendala)/.test(s)) return 'READY_WITH_NOTES';
  if (/siap/.test(s)) return 'READY';
  return 'UNKNOWN';
}

export function mapStreamTest(v: string): StreamTestStatus {
  const s = lc(v);
  if (!s || isPlaceholder(s)) return 'UNKNOWN';
  if (/tidak\s*(dapat|bisa)/.test(s)) return 'CANNOT';
  if (/belum/.test(s)) return 'NOT_TESTED';
  if (/kendala|gagal|masalah/.test(s)) return 'ISSUE';
  if (/berhasil|sukses|lancar/.test(s)) return 'SUCCESS';
  return 'UNKNOWN';
}

export function mapTakeoff(v: string): TakeoffCondition {
  const s = lc(v);
  if (!s || isPlaceholder(s)) return 'UNKNOWN';
  if (/steril|pengamanan|perlu/.test(s)) return 'NEEDS_STERILIZATION';
  if (/aman|siap/.test(s)) return 'SAFE';
  return 'OTHER';
}

export function mapVlos(v: string): VlosCondition {
  const s = lc(v);
  if (!s || isPlaceholder(s)) return 'UNKNOWN';
  if (/sebagian|terhalang|terbatas/.test(s)) return 'PARTIAL';
  if (/memadai|baik|jelas/.test(s)) return 'ADEQUATE';
  return 'OTHER';
}

export function mapCoordination(v: string): CoordinationStatus {
  const s = lc(v);
  if (!s || isPlaceholder(s)) return 'UNKNOWN';
  if (/tidak\s*diperlukan/.test(s)) return 'NOT_REQUIRED';
  if (/belum/.test(s)) return 'NOT_DONE';
  if (/proses|sedang/.test(s)) return 'IN_PROGRESS';
  if (/sudah|telah/.test(s)) return 'DONE';
  return 'UNKNOWN';
}

export function mapAirworthiness(v: string): DroneAirworthiness {
  const s = lc(v);
  if (!s || isPlaceholder(s)) return 'UNKNOWN';
  if (/tidak\s*laik|tidak\s*layak/.test(s)) return 'TIDAK_LAIK';
  if (/laik|layak/.test(s)) return 'LAIK';
  return 'OTHER';
}

export const READINESS_LABEL: Record<SourceReadiness, string> = {
  READY: 'Siap operasional',
  READY_WITH_NOTES: 'Siap operasional dengan catatan',
  NOT_READY: 'Belum siap operasional',
  UNKNOWN: 'Tidak diisi',
};

export const STREAM_LABEL: Record<StreamTestStatus, string> = {
  SUCCESS: 'Sudah diuji dan berhasil',
  ISSUE: 'Sudah diuji, masih ada kendala',
  NOT_TESTED: 'Belum dilakukan pengujian',
  CANNOT: 'Tidak dapat live streaming',
  UNKNOWN: 'Tidak diisi',
};

// ------------------------------------------------------------ header mapping
export interface HeaderIndex {
  /** field → headerKey yang dipakai pada objek baris */
  fieldToKey: Record<string, string>;
  mapping: ColumnMappingResult[];
  unmapped: string[];
}

export function buildHeaderIndex(sheet: ApiSheet): HeaderIndex {
  const keys = sheet.headerKeys && sheet.headerKeys.length === sheet.headers.length ? sheet.headerKeys : sheet.headers.map(normalizeHeader);
  const byMatch = new Map<string, string>();
  keys.forEach((k, i) => {
    const mk = headerMatchKey(sheet.headers[i] ?? k);
    if (!byMatch.has(mk)) byMatch.set(mk, k);
  });
  const fieldToKey: Record<string, string> = {};
  const used = new Set<string>();
  const mapping: ColumnMappingResult[] = COLUMN_DEFS.map((def) => {
    let matched: string | null = null;
    for (const h of def.headers) {
      const k = byMatch.get(headerMatchKey(h));
      if (k && !used.has(k)) {
        matched = k;
        break;
      }
    }
    if (matched) {
      fieldToKey[def.field] = matched;
      used.add(matched);
    }
    return { field: def.field, label: def.label, matchedHeader: matched };
  });
  const unmapped = keys.filter((k) => !used.has(k));
  return { fieldToKey, mapping, unmapped };
}

function getter(row: ApiSheetRow, idx: HeaderIndex) {
  return (field: string): string => {
    const key = idx.fieldToKey[field];
    if (!key) return '';
    const v = row[key];
    return v === undefined || v === null ? '' : String(v);
  };
}

// ------------------------------------------------------------ person helpers
function makePerson(
  locationId: string,
  role: RoleKey,
  nameRaw: string,
  phoneRaw: string,
  sidopiRaw?: string,
): SourcePerson | null {
  if (!isValidPersonName(nameRaw)) return null;
  const name = valueOrEmpty(nameRaw);
  const phoneNormalized = normalizePhone(phoneRaw);
  const kind = role.startsWith('pilot') ? 'pilot' : 'vo';
  const person: SourcePerson = {
    id: `${locationId}::${role}`,
    identityKey: phoneNormalized ? `tel:${phoneNormalized}` : `name:${nameKey(name)}`,
    locationId,
    role,
    kind,
    name,
    phoneRaw: cleanText(phoneRaw),
    phoneNormalized,
  };
  if (kind === 'pilot') {
    const raw = cleanText(sidopiRaw ?? '');
    const num = valueOrEmpty(raw).replace(/^nomor\s*[:.]?\s*/i, '').trim();
    person.sidopiRaw = raw;
    person.sidopiNumber = num && /[A-Za-z0-9]{3,}/.test(num) ? num : '';
    person.hasCertificate = Boolean(person.sidopiNumber);
  }
  return person;
}

// ------------------------------------------------------------ main
export interface NormalizeOptions {
  useLotTextCoordinates: boolean;
  /** Pecah baris yang mengisi beberapa tempat menjadi lokasi terpisah (default true). */
  splitMultiLocationRows?: boolean;
}

export function normalizeApiResponse(resp: ApiResponse, opts: NormalizeOptions): NormalizedSource {
  const locations: SourceLocation[] = [];
  const warnings: string[] = [];
  let mappingAll: ColumnMappingResult[] = [];
  const unmappedAll = new Set<string>();
  const sheetNames: string[] = [];

  for (const sheet of resp.sheets ?? []) {
    sheetNames.push(sheet.sheetName);
    if (!sheet.headers?.length) {
      warnings.push(`Worksheet "${sheet.sheetName}" kosong (tidak ada header).`);
      continue;
    }
    const idx = buildHeaderIndex(sheet);
    const missingRequired = idx.mapping.filter((m) => REQUIRED_FIELDS.includes(m.field) && !m.matchedHeader);
    // Worksheet tanpa kolom identitas lokasi dilewati (bukan data lokasi)
    if (!idx.fieldToKey.name && !idx.fieldToKey.unitKerja) {
      warnings.push(`Worksheet "${sheet.sheetName}" dilewati: kolom "Nama Lokasi Pantau Utama" / "Unit Kerja / UPT" tidak ditemukan.`);
      continue;
    }
    if (missingRequired.length) {
      warnings.push(
        `Worksheet "${sheet.sheetName}": ${missingRequired.length} kolom acuan tidak ditemukan (${missingRequired
          .map((m) => m.label)
          .join('; ')}).`,
      );
    }
    if (!mappingAll.length) mappingAll = idx.mapping;
    idx.unmapped.forEach((u) => unmappedAll.add(`${sheet.sheetName} › ${u}`));
    if (!sheet.rows?.length) warnings.push(`Worksheet "${sheet.sheetName}" tidak memiliki baris data.`);

    const sheetSlug = slugify(sheet.sheetName);
    for (const row of sheet.rows ?? []) {
      const loc = normalizeRow(row, sheet, idx, sheetSlug, opts);
      if (loc) locations.push(...(opts.splitMultiLocationRows === false ? [loc] : splitRowLocation(loc)));
    }
  }

  const duplicates = detectDuplicates(locations);
  for (const g of duplicates) {
    const ids = new Set(g.locationIds);
    for (const loc of locations) {
      if (ids.has(loc.id) || (g.key.startsWith('coord:') && ids.has(loc.rowGroupId))) loc.qualityWarnings.push(`Kemungkinan duplikat: ${g.reason}`);
    }
  }

  // lokasi hasil pemecahan baris memakai personel & pool drone yang sama → cukup sekali
  const people = locations.filter((l) => l.partIndex === 0).flatMap((l) => l.personnel);
  const dronePools = locations.filter((l) => l.partIndex === 0).map((l) => l.dronePool);
  return {
    locations,
    people,
    dronePools,
    columnMapping: mappingAll,
    unmappedHeaders: [...unmappedAll],
    duplicates,
    warnings,
    sheetNames,
  };
}

function normalizeRow(
  row: ApiSheetRow,
  sheet: ApiSheet,
  idx: HeaderIndex,
  sheetSlug: string,
  opts: NormalizeOptions,
): SourceLocation | null {
  const g = getter(row, idx);
  const rowNumber = Number(row._rowNumber) || 0;
  const keys = sheet.headerKeys && sheet.headerKeys.length === sheet.headers.length ? sheet.headerKeys : sheet.headers.map(normalizeHeader);
  const rawFields = keys.map((k, i) => ({ header: normalizeHeader(sheet.headers[i] ?? k), value: row[k] === undefined ? '' : String(row[k]) }));
  if (rawFields.every((f) => !cleanText(f.value))) return null; // baris kosong

  const unitKerja = valueOrEmpty(g('unitKerja'));
  const nameRaw = cleanText(g('name'));
  const timestamp = cleanText(g('timestamp'));
  const fingerprint = shortHash([sheet.sheetName, timestamp, nameKey(unitKerja), nameKey(nameRaw)].join('|'));
  const id = `loc_${sheetSlug}_r${rowNumber}_${fingerprint}`;

  const qualityWarnings: string[] = [];
  const nameValid = isValidPersonName(nameRaw); // mengandung huruf
  if (!nameValid) qualityWarnings.push(`Nama lokasi tidak valid ("${nameRaw || 'kosong'}").`);

  const personnel = [
    makePerson(id, 'pilot1', g('pilot1Name'), g('pilot1Phone'), g('pilot1Sidopi')),
    makePerson(id, 'pilot2', g('pilot2Name'), g('pilot2Phone'), g('pilot2Sidopi')),
    makePerson(id, 'vo1', g('vo1Name'), g('vo1Phone')),
    makePerson(id, 'vo2', g('vo2Name'), g('vo2Phone')),
  ].filter((p): p is SourcePerson => p !== null);

  // orang yang sama di dua slot pada baris yang sama (mis. pilot 1 juga VO 1)
  const seen = new Map<string, string>();
  for (const p of personnel) {
    const prev = seen.get(p.identityKey);
    if (prev) qualityWarnings.push(`"${p.name}" tercatat sebagai ${prev} dan ${p.role.toUpperCase()} pada baris yang sama.`);
    else seen.set(p.identityKey, p.role.toUpperCase());
  }

  const pilotCount = parseCount(g('pilotCount'));
  const certifiedDeclared = parseCount(g('certifiedPilotCount'));
  const individualCert = personnel.filter((p) => p.kind === 'pilot' && p.hasCertificate).length;
  if (certifiedDeclared !== null && certifiedDeclared !== individualCert) {
    qualityWarnings.push(
      `Kolom "Jumlah Pilot Bersertifikat" = ${certifiedDeclared}, sedangkan nomor SIDOPI individual yang terisi = ${individualCert}. Status sertifikasi mengikuti data individual.`,
    );
  }

  const types = [g('droneType1'), g('droneType2')]
    .map(valueOrEmpty)
    .filter((t) => t && /[A-Za-z]/.test(t))
    .filter((t, i, arr) => arr.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
  const totalUnits = parseCount(g('droneCount'));
  const airworthyUnits = parseCount(g('droneAirworthyCount'));
  if (totalUnits !== null && airworthyUnits !== null && airworthyUnits > totalUnits) {
    qualityWarnings.push(`Jumlah drone layak pakai (${airworthyUnits}) melebihi jumlah drone (${totalUnits}).`);
  }
  const dronePool: SourceDronePool = {
    id,
    locationId: id,
    types,
    totalUnits,
    airworthyUnits,
    airworthinessRaw: cleanText(g('droneAirworthiness')),
    airworthiness: mapAirworthiness(g('droneAirworthiness')),
  };

  // ---- koordinat
  let sourceCoordinate: Coordinate | null = null;
  let extraCoordinates: Coordinate[] = [];
  let coordinateIssue: string | null = null;
  const latRaw = g('latitude');
  const lonRaw = g('longitude');
  const coordRaw = g('coordinates');
  const fromColumns = (lat: number, lon: number, src: CoordinateSource): Coordinate | null =>
    isWithinIndonesia(lat, lon) ? { lat, lon, source: src } : null;
  if (!isPlaceholder(latRaw) && !isPlaceholder(lonRaw)) {
    const lat = Number(cleanText(latRaw).replace(',', '.'));
    const lon = Number(cleanText(lonRaw).replace(',', '.'));
    sourceCoordinate = fromColumns(lat, lon, 'sheet-column');
    if (!sourceCoordinate) coordinateIssue = `Kolom Latitude/Longitude berisi nilai di luar wilayah Indonesia (${latRaw}, ${lonRaw}).`;
  } else if (!isPlaceholder(coordRaw)) {
    const p = parseLatLonInput(coordRaw);
    sourceCoordinate = p ? fromColumns(p.lat, p.lon, 'sheet-column') : null;
    if (!sourceCoordinate) coordinateIssue = `Kolom Koordinat tidak dapat dibaca ("${coordRaw}").`;
  }
  const lotDescription = cleanText(g('lotDescription'));
  if (!sourceCoordinate && opts.useLotTextCoordinates && lotDescription) {
    const { coords, hadCandidate } = extractCoordinatesFromText(lotDescription);
    if (coords.length) {
      sourceCoordinate = coords[0];
      extraCoordinates = coords.slice(1);
    } else if (hadCandidate) {
      coordinateIssue = 'Deskripsi LOT memuat koordinat dengan format yang tidak dapat dipastikan; perlu input koordinat manual.';
    }
  }

  const pending = splitList(g('pendingComponents'));
  const readinessRaw = cleanText(g('readiness'));
  const streamResolution = valueOrEmpty(g('streamResolution'));

  return {
    id,
    fingerprint,
    sheetName: sheet.sheetName,
    rowNumber,
    timestamp,
    unitKerja,
    name: nameValid ? valueOrEmpty(nameRaw) : nameRaw || '(tanpa nama)',
    subLocations: splitSubLocations(nameRaw),
    rowGroupId: id,
    rowName: nameValid ? valueOrEmpty(nameRaw) : nameRaw || '(tanpa nama)',
    partIndex: 0,
    partCount: 1,
    statusLokasi: valueOrEmpty(g('statusLokasi')),
    polaShift: valueOrEmpty(g('polaShift')),
    koordinatorName: valueOrEmpty(g('koordinatorName')),
    koordinatorPhone: valueOrEmpty(g('koordinatorPhone')).replace(/\.0+$/, ''),
    koordinatorPhoneNormalized: normalizePhone(g('koordinatorPhone')),
    youtubeRaw: valueOrEmpty(g('youtube')),
    youtubeUrl: toYoutubeUrl(g('youtube')),
    pilotCount,
    certifiedPilotCountDeclared: certifiedDeclared,
    personnel,
    voCount: personnel.filter((p) => p.kind === 'vo').length,
    dronePool,
    batteryCount: parseCount(g('batteryCount')),
    batteryEnduranceRaw: valueOrEmpty(g('batteryEndurance')),
    encoder: valueOrEmpty(g('encoder')),
    internetPrimary: valueOrEmpty(g('internetPrimary')),
    internetBackup: valueOrEmpty(g('internetBackup')),
    uploadSpeedRaw: valueOrEmpty(g('uploadSpeed')),
    uploadSpeedMbps: parseUploadMbps(g('uploadSpeed')),
    streamResolution,
    streamResolutionCannot: /tidak\s*(dapat|bisa)/i.test(streamResolution),
    streamTestRaw: cleanText(g('streamTest')),
    streamTest: mapStreamTest(g('streamTest')),
    lotDescription,
    takeoffRaw: cleanText(g('takeoff')),
    takeoff: mapTakeoff(g('takeoff')),
    vlosRaw: cleanText(g('vlos')),
    vlos: mapVlos(g('vlos')),
    risks: valueOrEmpty(g('risks')),
    restrictedArea: valueOrEmpty(g('restrictedArea')),
    coordinationRaw: cleanText(g('coordination')),
    coordination: mapCoordination(g('coordination')),
    coordinatedParties: valueOrEmpty(g('coordinatedParties')),
    readinessRaw,
    readiness: mapReadiness(readinessRaw),
    pendingComponents: pending.filter((p) => !/^tidak ada kendala$/i.test(p)),
    pendingComponentsRaw: cleanText(g('pendingComponents')),
    constraints: valueOrEmpty(g('constraints')),
    provinsi: valueOrEmpty(g('provinsi')),
    sourceCoordinate,
    extraCoordinates,
    coordinateIssue,
    rawFields,
    qualityWarnings,
    isLikelyInvalid: !nameValid,
  };
}

/** Suffix ID untuk bagian ke-n (n ≥ 2) dari baris yang dipecah. Bagian pertama memakai ID baris apa adanya. */
export const partSuffix = (n: number) => `-p${n}`;

/**
 * Satu baris yang mengisi beberapa tempat (mis. KSOP Banten: "Pelabuhan Ciwandan, Pelabuhan BBJ")
 * dipecah menjadi beberapa lokasi. Tim (personel) & pool drone tetap satu — dimiliki bagian pertama dan
 * dipakai bersama, sehingga pemeriksaan bentrok jadwal tetap berlaku antar lokasi pecahan.
 * Bagian pertama mempertahankan ID baris agar rencana lokal yang sudah ada tidak putus.
 */
export function splitRowLocation(loc: SourceLocation): SourceLocation[] {
  const parts = loc.isLikelyInvalid ? [] : loc.subLocations;
  if (parts.length < 2) return [loc];

  // koordinat dari teks LOT: cocokkan per bagian via label, lalu urutan bila jumlahnya sama
  const coords = loc.sourceCoordinate?.source === 'lot-text' ? [loc.sourceCoordinate, ...loc.extraCoordinates] : [];
  const assigned: (Coordinate | null)[] = parts.map(() => null);
  const used = new Set<number>();
  parts.forEach((p, i) => {
    const pk = nameKey(p);
    const j = coords.findIndex((c, k) => !used.has(k) && !!c.label && (nameKey(c.label).includes(pk) || pk.includes(nameKey(c.label))));
    if (j >= 0) {
      assigned[i] = coords[j];
      used.add(j);
    }
  });
  if (!used.size && coords.length === parts.length) coords.forEach((c, i) => (assigned[i] = c));
  const shareCoordFallback = !coords.length || (!used.size && coords.length !== parts.length);

  return parts.map((partName, i) => {
    const isFirst = i === 0;
    const id = isFirst ? loc.id : `${loc.id}${partSuffix(i + 1)}`;
    let sourceCoordinate: Coordinate | null;
    let extraCoordinates: Coordinate[];
    let coordinateIssue = loc.coordinateIssue;
    if (shareCoordFallback) {
      // koordinat tidak dapat dipastikan milik bagian mana → hanya bagian pertama yang mewarisi
      sourceCoordinate = isFirst ? loc.sourceCoordinate : null;
      extraCoordinates = isFirst ? loc.extraCoordinates : [];
      if (!isFirst && loc.sourceCoordinate) coordinateIssue = `Koordinat di Deskripsi LOT tidak dapat dipastikan untuk "${partName}"; perlu input koordinat manual.`;
    } else {
      sourceCoordinate = assigned[i];
      extraCoordinates = [];
      if (!sourceCoordinate) coordinateIssue = `Tidak ada koordinat di Deskripsi LOT untuk "${partName}"; perlu input koordinat manual.`;
    }
    return {
      ...loc,
      id,
      fingerprint: isFirst ? loc.fingerprint : `${loc.fingerprint}${partSuffix(i + 1)}`,
      name: partName,
      subLocations: [],
      rowGroupId: loc.id,
      rowName: loc.rowName,
      partIndex: i,
      partCount: parts.length,
      sourceCoordinate,
      extraCoordinates,
      coordinateIssue,
      qualityWarnings: [...loc.qualityWarnings],
    };
  });
}

/** Deteksi kemungkinan duplikat. Tidak menggabungkan data. */
export function detectDuplicates(locations: SourceLocation[]): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const byName = new Map<string, string[]>();
  for (const l of locations) {
    if (l.isLikelyInvalid) continue;
    const k = nameKey(l.name);
    if (!k) continue;
    byName.set(k, [...(byName.get(k) ?? []), l.id]);
  }
  for (const [k, ids] of byName) {
    if (ids.length > 1) groups.push({ key: `name:${k}`, reason: `nama lokasi sama ("${k}") pada ${ids.length} baris`, locationIds: ids });
  }
  const byCoord = new Map<string, string[]>();
  for (const l of locations) {
    // pecahan baris yang sama memang berbagi koordinator — hanya bagian pertama yang dibandingkan
    if (!l.koordinatorPhoneNormalized || l.isLikelyInvalid || l.partIndex > 0) continue;
    const k = `${nameKey(l.unitKerja)}|${l.koordinatorPhoneNormalized}`;
    byCoord.set(k, [...(byCoord.get(k) ?? []), l.id]);
  }
  for (const [k, ids] of byCoord) {
    if (ids.length < 2) continue;
    const already = groups.some((g) => ids.every((id) => g.locationIds.includes(id)));
    if (!already) groups.push({ key: `coord:${k}`, reason: `unit kerja & nomor koordinator sama pada ${ids.length} baris`, locationIds: ids });
  }
  return groups;
}
