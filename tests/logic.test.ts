/**
 * Uji logika inti (vitest). Data di bawah adalah DATA UJI SINTETIS
 * (bukan data asli) hanya untuk memverifikasi perilaku fungsi.
 */
import { describe, expect, it } from 'vitest';
import { normalizeApiResponse, mapReadiness, mapStreamTest } from '../src/services/normalizationService';
import { buildSourceIndex } from '../src/services/sourceIndex';
import { computeAllConflicts } from '../src/services/conflictService';
import { validatePlan } from '../src/services/planningService';
import { emptyPlanningData, validatePlanningData } from '../src/services/localStorageService';
import { fetchRemote, mergePlanningData, pushRemote, sharedFetch, sharedPush } from '../src/services/githubSyncService';
import { handlePlanning } from '../server/planningHandler';
import { extractCoordinatesFromText } from '../src/utils/coordinates';
import { findOverlap } from '../src/utils/time';
import { isPlaceholder, normalizeHeader, normalizePhone, parseUploadMbps, splitSubLocations } from '../src/utils/text';
import { DEFAULT_PREFERENCES } from '../src/constants';
import { classifyLocation } from '../src/utils/locationCategory';
import { buildQueries, geocodeLocation, regionFromUnit, scoreResult } from '../src/services/geocodeService';
import type { ApiResponse, DeploymentPlan, PlanningData } from '../src/types';

const H = [
  'Timestamp', 'Unit Kerja / UPT', 'Nama Lokasi Pantau Utama ', 'Nama Pilot 1', 'Nomor Sertifikat SIDOPI Pilot 1', 'Nomor Kontak Pilot 1 (WA Aktif)',
  'Nama Lengkap VO 1', 'Nomor Kontak VO 1 (WA Aktif)', 'Jumlah Drone', 'Jumlah Drone Layak Pakai', 'Merk dan Tipe',
  'Jumlah Pilot Bersertifikat', 'Deskripsi Titik LOT (Take-off/Landing) Utama', 'Status Kesiapan Operasional Pantauan Drone  ',
];
const row = (n: number, vals: string[]) => Object.fromEntries([['_rowNumber', n], ...H.map((h, i) => [h.trim().replace(/\s+/g, ' '), vals[i] ?? ''])]);
const resp: ApiResponse = {
  success: true,
  timestamp: '2026-01-01T00:00:00Z',
  sheets: [
    {
      sheetName: 'Uji',
      headers: H,
      headerKeys: H.map((h) => h.trim().replace(/\s+/g, ' ')),
      totalRows: 3,
      rows: [
        row(2, ['1/1/2026 10:00:00', 'Unit Uji A', 'Lokasi Alfa', 'Pilot Satu', 'RPC-000-TEST', '0811000001', 'VO Satu', '0811000002', '2', '1', 'Drone Uji X', '3', 'Titik (-6.200000, 106.800000)', 'Siap operasional']),
        row(3, ['1/1/2026 11:00:00', 'Unit Uji B', 'Lokasi Beta', 'Pilot Satu', '-', '+62811000001', '-', '', '1', '1', 'Drone Uji Y', '0', '-8774879, 131,2467125', 'Belum siap operasional']),
        row(4, ['1/1/2026 12:00:00', 'Unit Uji B', 'lokasi alfa', '', '', '', '', '', '1', '0', 'Drone Uji Z', '', '', 'Siap operasional dengan catatan']),
      ],
    },
  ],
};

const src = normalizeApiResponse(resp, { useLotTextCoordinates: true });
const idx = buildSourceIndex(src);

const plan = (id: string, locIdx: number, pilotId: string | null, s: DeploymentPlan['schedule'], status: DeploymentPlan['status'] = 'Ready'): DeploymentPlan => ({
  id, name: id, locationId: src.locations[locIdx].id, locationNameSnapshot: '', unitKerjaSnapshot: '', schedule: s, shiftPattern: '', priority: 'Sedang', status, notes: '',
  team: { teamName: '', primaryPilotId: pilotId, secondPilotId: null, vo1Id: null, vo2Id: null, drones: [] }, teamTemplateId: null, createdAt: '', updatedAt: '', version: 1, history: [],
});

describe('normalisasi', () => {
  it('menormalkan header dan placeholder', () => {
    expect(normalizeHeader(' Status Kelaikan/Sertifikasi  Drone\n')).toBe('Status Kelaikan/Sertifikasi Drone');
    expect(isPlaceholder('"-"')).toBe(true);
    expect(isPlaceholder('_')).toBe(true);
    expect(isPlaceholder('Telkomsel')).toBe(false);
    expect(normalizePhone('0811000001')).toBe('62811000001');
    expect(normalizePhone('6281344508755.0')).toBe('6281344508755');
    expect(parseUploadMbps('2 Mbps - 17 Mbps')).toBe(2);
  });
  it('memetakan status', () => {
    expect(mapReadiness('Siap operasional dengan catatan')).toBe('READY_WITH_NOTES');
    expect(mapReadiness('Belum siap operasional')).toBe('NOT_READY');
    expect(mapStreamTest('Sudah diuji tetapi masih terdapat kendala')).toBe('ISSUE');
  });
  it('membuat ID stabil & tidak menganggap nama unik', () => {
    expect(src.locations).toHaveLength(3);
    expect(new Set(src.locations.map((l) => l.id)).size).toBe(3);
    expect(src.duplicates.some((d) => d.locationIds.length === 2)).toBe(true);
    const again = normalizeApiResponse(resp, { useLotTextCoordinates: true });
    expect(again.locations.map((l) => l.id)).toEqual(src.locations.map((l) => l.id));
  });
  it('sertifikasi dari data individual, bukan kolom jumlah', () => {
    const beta = src.locations[1];
    expect(beta.personnel.find((p) => p.role === 'pilot1')?.hasCertificate).toBe(false);
    expect(src.locations[0].personnel.find((p) => p.role === 'pilot1')?.hasCertificate).toBe(true);
    expect(src.locations[0].qualityWarnings.some((w) => w.includes('Jumlah Pilot Bersertifikat'))).toBe(true);
  });
  it('koordinat hanya dari teks eksplisit yang valid', () => {
    expect(src.locations[0].sourceCoordinate).toMatchObject({ lat: -6.2, lon: 106.8, source: 'lot-text' });
    expect(src.locations[1].sourceCoordinate).toBeNull();
    expect(src.locations[1].coordinateIssue).toBeTruthy();
    expect(extractCoordinatesFromText(`REST AREA (5°43'29.5"S 105°40'07.5"E)`).coords[0].lat).toBeCloseTo(-5.72486, 4);
    expect(extractCoordinatesFromText('Lapangan Parkir Mobil').coords).toHaveLength(0);
  });
});

describe('konflik jadwal', () => {
  it('memakai tanggal + jam, termasuk melewati tengah malam', () => {
    const night = { startDate: '2026-12-20', endDate: '2026-12-21', startTime: '20:00', endTime: '08:00' };
    expect(findOverlap(night, { startDate: '2026-12-22', endDate: '2026-12-22', startTime: '06:00', endTime: '07:00' })).not.toBeNull();
    expect(findOverlap(night, { startDate: '2026-12-22', endDate: '2026-12-22', startTime: '09:00', endTime: '17:00' })).toBeNull();
  });
  it('mendeteksi orang yang sama lintas baris (nomor WA sama)', () => {
    const pa = src.locations[0].personnel.find((p) => p.role === 'pilot1')!.id;
    const pb = src.locations[1].personnel.find((p) => p.role === 'pilot1')!.id;
    const s = { startDate: '2026-12-20', endDate: '2026-12-20', startTime: '08:00', endTime: '12:00' };
    const plans = [plan('a', 0, pa, s), plan('b', 1, pb, { ...s, startTime: '11:00', endTime: '15:00' })];
    const c = computeAllConflicts(plans, idx);
    expect(c.get('a')?.length).toBe(1);
    const v = validatePlan(plans[1], plans, idx, DEFAULT_PREFERENCES);
    expect(v.allowedStatuses).not.toContain('Ready');
    expect(v.allowedStatuses).toContain('Draft');
  });
  it('drone tidak boleh melebihi unit layak pakai', () => {
    const p = plan('c', 2, null, { startDate: '2026-12-20', endDate: '2026-12-20', startTime: '08:00', endTime: '12:00' });
    p.team.drones = [{ poolId: src.locations[2].id, typeLabel: 'Drone Uji Z', quantity: 1 }];
    const v = validatePlan(p, [p], idx, DEFAULT_PREFERENCES);
    expect(v.conflicts.some((x) => x.resourceType === 'drone')).toBe(true);
  });
  it('satu rencana aktif per lokasi kecuali multi-tim', () => {
    const s = { startDate: '2026-12-20', endDate: '2026-12-20', startTime: '08:00', endTime: '12:00' };
    const a = plan('a', 0, null, s, 'Draft');
    const b = plan('b', 0, null, { ...s, startDate: '2026-12-25', endDate: '2026-12-25' }, 'Draft');
    expect(validatePlan(b, [a, b], idx, DEFAULT_PREFERENCES).allowedStatuses).toHaveLength(0);
    expect(validatePlan(b, [a, b], idx, { ...DEFAULT_PREFERENCES, allowMultiTeamGlobal: true }).allowedStatuses.length).toBeGreaterThan(0);
  });
});

describe('local storage', () => {
  it('memvalidasi & membersihkan data rusak', () => {
    const { data, issues } = validatePlanningData({ version: 1, deploymentPlans: [{ id: 'x', locationId: 'l', status: 'Aneh' }, { foo: 1 }], localCoordinates: { l: { lat: 'a' } } });
    expect(data.deploymentPlans).toHaveLength(1);
    expect(data.deploymentPlans[0].status).toBe('Draft');
    expect(Object.keys(data.localCoordinates)).toHaveLength(0);
    expect(issues.length).toBeGreaterThan(0);
  });
});

describe('tim drone otomatis dari baris spreadsheet', () => {
  it('satu baris = satu tim, berisi personel & drone baris itu', () => {
    expect(idx.sourceTeams).toHaveLength(src.locations.length);
    const t = idx.sourceTeamById.get(`${src.locations[0].id}::team`)!;
    expect(t.teamName).toContain('Lokasi Alfa');
    expect(t.teamName).toContain('(baris 2)'); // nama lokasi kembar → diberi nomor baris
    expect(idx.personById.get(t.primaryPilotId!)?.name).toBe('Pilot Satu');
    expect(idx.personById.get(t.vo1Id!)?.name).toBe('VO Satu');
    expect(t.drones).toEqual([{ poolId: src.locations[0].id, typeLabel: 'Drone Uji X', quantity: 1 }]);
    expect(t.gaps).toEqual([]);
  });
  it('menandai komposisi yang belum lengkap', () => {
    const t = idx.sourceTeams[2];
    expect(t.primaryPilotId).toBeNull();
    expect(t.drones).toEqual([]);
    expect(t.gaps).toContain('Tanpa VO');
    expect(t.gaps).toContain('Tanpa drone layak pakai');
  });
});

describe('pemisahan baris multi-lokasi', () => {
  const multi: ApiResponse = {
    ...resp,
    sheets: [
      {
        ...resp.sheets[0],
        rows: [
          row(2, ['1/1/2026 10:00:00', 'KSOP Banten', 'Pelabuhan Ciwandan, Pelabuhan BBJ', 'Pilot Banten', 'RPC-1', '0811000009', 'VO Banten', '0811000010', '2', '2', 'Drone Uji', '1',
            'Ciwandan (-6.020000, 105.950000); BBJ (-5.990000, 106.000000)', 'Siap operasional']),
          row(3, ['1/1/2026 11:00:00', 'Unit Lain', 'Terminal Kampung Rambutan, Jakarta Timur', '', '', '', '', '', '', '', '', '', '', '']),
        ],
      },
    ],
  };
  const s2 = normalizeApiResponse(multi, { useLotTextCoordinates: true });
  const i2 = buildSourceIndex(s2);

  it('memecah nama lokasi menjadi beberapa lokasi', () => {
    expect(splitSubLocations('Pelabuhan Ciwandan, Pelabuhan BBJ')).toEqual(['Pelabuhan Ciwandan', 'Pelabuhan BBJ']);
    expect(splitSubLocations('KSOP Banten: Pelabuhan Ciwandan, Pelabuhan BBJ')).toEqual(['Pelabuhan Ciwandan', 'Pelabuhan BBJ']);
    expect(splitSubLocations('Pelabuhan Merak dan Pelabuhan Bakauheni')).toEqual(['Pelabuhan Merak', 'Pelabuhan Bakauheni']);
    expect(splitSubLocations('Terminal Kampung Rambutan, Jakarta Timur')).toEqual([]);
    expect(s2.locations.map((l) => l.name)).toEqual(['Pelabuhan Ciwandan', 'Pelabuhan BBJ', 'Terminal Kampung Rambutan, Jakarta Timur']);
  });
  it('bagian pertama mempertahankan ID baris; tim & drone dipakai bersama', () => {
    const [a, b] = s2.locations;
    expect(b.id).toBe(`${a.id}-p2`);
    expect(b.rowGroupId).toBe(a.id);
    expect(b.personnel).toBe(a.personnel);
    expect(b.dronePool.id).toBe(a.id);
    expect(s2.people.filter((p) => p.name === 'Pilot Banten')).toHaveLength(1);
    expect(s2.dronePools).toHaveLength(2);
    expect(s2.duplicates).toHaveLength(0);
    expect(i2.sourceTeams).toHaveLength(2);
    const t = i2.sourceTeamById.get(`${b.id}::team`)!;
    expect(t.id).toBe(`${a.id}::team`);
    expect(t.locationIds).toEqual([a.id, b.id]);
  });
  it('koordinat LOT dibagikan per lokasi sesuai label', () => {
    const [a, b] = s2.locations;
    expect(a.sourceCoordinate).toMatchObject({ lat: -6.02, lon: 105.95 });
    expect(b.sourceCoordinate).toMatchObject({ lat: -5.99, lon: 106 });
  });
  it('tim yang sama di dua lokasi pecahan tetap dicek bentrok', () => {
    const [a, b] = s2.locations;
    const pid = a.personnel[0].id;
    const s = { startDate: '2026-12-20', endDate: '2026-12-20', startTime: '08:00', endTime: '12:00' };
    const mk = (id: string, locId: string): DeploymentPlan => ({ ...plan(id, 0, pid, s), locationId: locId });
    const c = computeAllConflicts([mk('x', a.id), mk('y', b.id)], i2);
    expect(c.get('x')?.length).toBeGreaterThan(0);
  });
  it('dapat dimatikan', () => {
    const off = normalizeApiResponse(multi, { useLotTextCoordinates: true, splitMultiLocationRows: false });
    expect(off.locations).toHaveLength(2);
    expect(off.locations[0].subLocations).toEqual(['Pelabuhan Ciwandan', 'Pelabuhan BBJ']);
  });
});

describe('jenis lokasi', () => {
  const c = (name: string, unitKerja = '') => classifyLocation({ name, rowName: name, unitKerja });
  it('mengklasifikasikan dari nama', () => {
    expect(c('Pelabuhan Ciwandan')).toBe('pelabuhan');
    expect(c('Bandara Komodo')).toBe('bandara');
    expect(c('Stasiun Gambir')).toBe('stasiun');
    expect(c('Terminal Kampung Rambutan')).toBe('terminal');
    expect(c('Rest Area KM 57 Tol Jakarta-Cikampek')).toBe('rest_area');
    expect(c('Gerbang Tol Cikampek Utama')).toBe('jalan_tol');
    expect(c('Jalur Pantura Simpang Jomin')).toBe('jalan_arteri');
    expect(c('Terminal Penumpang Pelabuhan Tanjung Priok')).toBe('pelabuhan');
  });
  it('fallback ke unit kerja', () => {
    expect(c('Terminal Multipurpose', 'KSOP Labuan Bajo')).toBe('pelabuhan');
    expect(c('Terminal Kalideres', 'BPTD Kelas II DKI Jakarta')).toBe('terminal');
    expect(c('Merak', 'KSOP Kelas I Banten')).toBe('pelabuhan');
    expect(c('Lokasi X')).toBe('lainnya');
  });
});

describe('deteksi koordinat (penilaian usulan)', () => {
  const loc = { name: 'Pelabuhan Ciwandan', rowName: 'Pelabuhan Ciwandan', unitKerja: 'KSOP Kelas I Banten', provinsi: '' };
  it('membentuk kueri dengan wilayah dari unit kerja', () => {
    expect(regionFromUnit('KSOP Kelas I Banten')).toBe('Banten');
    expect(buildQueries(loc)).toEqual(['Pelabuhan Ciwandan, Banten', 'Pelabuhan Ciwandan']);
  });
  it('nama + jenis + wilayah cocok → keyakinan tinggi', () => {
    const r = scoreResult({ name: 'Pelabuhan Ciwandan', display_name: 'Pelabuhan Ciwandan, Cilegon, Banten, Indonesia', category: 'amenity', type: 'ferry_terminal' }, loc);
    expect(r.confidence).toBe('high');
  });
  it('nama berbeda → keyakinan rendah', () => {
    const r = scoreResult({ name: 'Jalan Raya Anyer', display_name: 'Jalan Raya Anyer, Cilegon, Banten, Indonesia', category: 'highway', type: 'primary' }, loc);
    expect(r.confidence).toBe('low');
  });
});

describe('deteksi koordinat (alur pencarian)', () => {
  it('mencoba kueri berurutan dan menandai hasil kata pembeda sebagai perkiraan', async () => {
    const seen: string[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      const q = new URL(url).searchParams.get('q')!;
      seen.push(q);
      const body = q === 'ciwandan, Banten' ? [{ lat: '-6.03', lon: '106.0', display_name: 'Ciwandan, Cilegon, Banten, Indonesia', name: 'Ciwandan', category: 'boundary', type: 'administrative' }] : [];
      return new Response(JSON.stringify(body), { status: 200 });
    }) as typeof fetch;
    try {
      const r = await geocodeLocation({ name: 'Pelabuhan Ciwandan', rowName: 'Pelabuhan Ciwandan', unitKerja: 'KSOP Kelas I Banten', provinsi: '' }, { wait: async () => {} });
      expect(seen).toEqual(['Pelabuhan Ciwandan, Banten', 'Pelabuhan Ciwandan', 'ciwandan, Banten']);
      expect(r[0]).toMatchObject({ approximate: true, confidence: 'low', lat: -6.03 });
    } finally {
      globalThis.fetch = orig;
    }
  });
});

describe('sinkronisasi GitHub', () => {
  const mkPlan = (id: string, updatedAt: string, name = id): DeploymentPlan => ({ ...plan(id, 0, null, { startDate: '2026-12-20', endDate: '2026-12-20', startTime: '08:00', endTime: '12:00' }, 'Draft'), name, updatedAt });
  const data = (plans: DeploymentPlan[], extra: Partial<PlanningData> = {}): PlanningData => ({ ...emptyPlanningData(), deploymentPlans: plans, ...extra });

  it('merge 3 arah: edit terbaru menang, hapus ikut, data baru digabung', () => {
    const base = data([mkPlan('a', '1'), mkPlan('b', '1'), mkPlan('c', '1')]);
    const local = data([mkPlan('a', '2', 'A lokal'), mkPlan('c', '1'), mkPlan('l', '2')]); // edit a, hapus b, tambah l
    const remote = data([mkPlan('a', '1'), mkPlan('b', '1'), mkPlan('c', '3', 'C remote'), mkPlan('r', '2')]); // edit c, tambah r
    const m = mergePlanningData(base, local, remote);
    expect(Object.fromEntries(m.deploymentPlans.map((p) => [p.id, p.name]))).toEqual({ a: 'A lokal', c: 'C remote', l: 'l', r: 'r' });
  });
  it('hapus di satu perangkat tidak menang atas edit yang lebih baru di perangkat lain', () => {
    const base = data([mkPlan('a', '1')]);
    const m = mergePlanningData(base, data([]), data([mkPlan('a', '5', 'diedit')]));
    expect(m.deploymentPlans.map((p) => p.name)).toEqual(['diedit']);
  });
  it('perangkat baru mengambil pengaturan bersama, tetapi basemap tetap lokal', () => {
    const remote = data([mkPlan('a', '1')], { userPreferences: { ...DEFAULT_PREFERENCES, allowMultiTeamGlobal: true, basemap: 'esri' }, updatedAt: '2000-01-01' });
    const m = mergePlanningData(null, data([]), remote);
    expect(m.userPreferences.allowMultiTeamGlobal).toBe(true);
    expect(m.userPreferences.basemap).toBe('osm');
    expect(m.deploymentPlans).toHaveLength(1);
  });

  it('baca/tulis file via Contents API (UTF-8, sha, 409 bila basi)', async () => {
    let file: { sha: string; content: string } | null = null;
    let n = 0;
    const orig = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      calls.push(`${init?.method ?? 'GET'} ${u.pathname}`);
      if (!u.pathname.includes('/contents/')) return new Response(JSON.stringify({ full_name: 'o/r', private: true, default_branch: 'main', permissions: { push: true } }));
      if (!init?.method) return file ? new Response(JSON.stringify({ sha: file.sha, content: file.content, encoding: 'base64' })) : new Response('{}', { status: 404 });
      const body = JSON.parse(String(init.body));
      if ((file?.sha ?? undefined) !== body.sha) return new Response(JSON.stringify({ message: 'sha mismatch' }), { status: 409 });
      file = { sha: `s${++n}`, content: body.content };
      return new Response(JSON.stringify({ content: { sha: file.sha } }));
    }) as typeof fetch;
    try {
      const cfg = { owner: 'o', repo: 'r', branch: 'main', path: 'data/planning.json', token: 't', auto: true, deviceName: 'Uji' };
      expect(await fetchRemote(cfg)).toBeNull();
      const d = data([mkPlan('a', '1', 'Pelabuhan Ciwandan — “catatan” ✓')]);
      const sha1 = await pushRemote(cfg, d, null);
      const got = await fetchRemote(cfg);
      expect(got?.sha).toBe(sha1);
      expect(got?.data.deploymentPlans[0].name).toBe('Pelabuhan Ciwandan — “catatan” ✓');
      await pushRemote(cfg, d, sha1);
      await expect(pushRemote(cfg, d, sha1)).rejects.toMatchObject({ status: 409 });
      expect(calls.some((c) => c.includes('/contents/data/planning.json'))).toBe(true);
    } finally {
      globalThis.fetch = orig;
    }
  });
});

describe('sinkron bersama lewat endpoint server', () => {
  const env = { token: 'srv-token', repo: 'pemilik/drone_planning_data', branch: 'main', path: 'planning.json' };
  let file: { sha: string; content: string } | null = null;
  let n = 0;
  const ghAuth: string[] = [];
  const fakeFetch = (async (input: string, init?: RequestInit) => {
    if (input.startsWith('/api/planning')) {
      const cfg = (globalThis as { __env?: typeof env }).__env ?? env;
      return handlePlanning(new Request(`http://localhost${input}`, init), cfg);
    }
    const u = new URL(input);
    ghAuth.push(String((init?.headers as Record<string, string>)?.Authorization));
    expect(u.pathname).toBe('/repos/pemilik/drone_planning_data/contents/planning.json'); // hanya satu file
    if (!init?.method || init.method === 'GET') return file ? new Response(JSON.stringify({ sha: file.sha, content: file.content, encoding: 'base64' }), { headers: { etag: `"${file.sha}"` } }) : new Response('{}', { status: 404 });
    const body = JSON.parse(String(init.body));
    if ((file?.sha ?? undefined) !== body.sha) return new Response('{}', { status: 409 });
    file = { sha: `s${++n}`, content: body.content };
    return new Response(JSON.stringify({ content: { sha: file.sha } }));
  }) as typeof fetch;

  it('membaca, menulis, menolak sha basi & data tidak valid; token tidak pernah ke browser', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = fakeFetch;
    try {
      const first = await sharedFetch();
      expect(first.remote).toBeNull();
      expect(first.info.repo).toBe('pemilik/drone_planning_data');
      const d: PlanningData = { ...emptyPlanningData(), deploymentPlans: [{ ...plan('p1', 0, null, { startDate: '2026-12-20', endDate: '2026-12-20', startTime: '08:00', endTime: '12:00' }, 'Draft'), name: 'Rencana bersama ✓' }] };
      const sha1 = await sharedPush(d, null, 'Uji <script>');
      const got = await sharedFetch();
      expect(got.remote?.sha).toBe(sha1);
      expect(got.remote?.data.deploymentPlans[0].name).toBe('Rencana bersama ✓');
      await sharedPush(d, sha1, '');
      await expect(sharedPush(d, sha1, '')).rejects.toMatchObject({ status: 409 });
      const bad = await fetch('/api/planning', { method: 'PUT', body: JSON.stringify({ payload: { foo: 1 } }) });
      expect(bad.status).toBe(400);
      expect(JSON.stringify(await (await fetch('/api/planning')).json())).not.toContain('srv-token');
      expect(ghAuth.every((a) => a === 'Bearer srv-token')).toBe(true);
      (globalThis as { __env?: typeof env }).__env = { ...env, token: '' };
      await expect(sharedFetch()).rejects.toMatchObject({ status: 501 });
    } finally {
      delete (globalThis as { __env?: typeof env }).__env;
      globalThis.fetch = orig;
    }
  });
});
