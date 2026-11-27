/**
 * Sinkronisasi DATA PERENCANAAN ke satu file JSON di repo GitHub milik pengguna (GitHub Contents API).
 *  - Hanya data perencanaan lokal (rencana, tim lokal, koordinat manual, catatan, preferensi).
 *    Google Spreadsheet tetap read-only dan tidak pernah disentuh modul ini.
 *  - Token disimpan per perangkat (Local Storage), TIDAK ikut ke file yang disinkron, TIDAK di bundle.
 *  - Konflik antar perangkat diselesaikan dengan merge 3 arah per record (base = versi sinkron terakhir).
 */
import type { PlanningData, UserPreferences } from '@/types';
import { buildPlanningExport, parsePlanningImport } from '@/services/localStorageService';
import { DEFAULT_PREFERENCES } from '@/constants';

export const GITHUB_API = 'https://api.github.com';

/**
 * shared = lewat endpoint server website (/api/planning) — semua pengunjung berbagi data yang sama, tanpa token.
 * token  = langsung ke repo GitHub pribadi dengan token di perangkat ini.
 * off    = hanya lokal di perangkat ini.
 */
export type SyncMode = 'shared' | 'token' | 'off';

export interface GithubSyncConfig {
  mode: SyncMode;
  owner: string;
  repo: string;
  branch: string;
  path: string;
  token: string;
  /** Sinkron otomatis saat ada perubahan & berkala. */
  auto: boolean;
  /** Label perangkat untuk pesan commit (opsional). */
  deviceName: string;
}

export const DEFAULT_SYNC_CONFIG: GithubSyncConfig = {
  mode: 'shared',
  owner: '',
  repo: 'drone_planning_data',
  branch: 'main',
  path: 'planning.json',
  token: '',
  auto: true,
  deviceName: '',
};

export const isTokenConfigured = (c: GithubSyncConfig) => !!(c.owner.trim() && c.repo.trim() && c.path.trim() && c.token.trim());
export const isConfigured = (c: GithubSyncConfig) => (c.mode === 'shared' ? true : c.mode === 'token' ? isTokenConfigured(c) : false);

export class GithubError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'GithubError';
  }
}

// ------------------------------------------------------------ HTTP
const enc = (p: string) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/');

function headers(c: GithubSyncConfig, accept = 'application/vnd.github+json'): HeadersInit {
  return { Accept: accept, Authorization: `Bearer ${c.token.trim()}`, 'X-GitHub-Api-Version': '2022-11-28' };
}

async function explain(res: Response, c: GithubSyncConfig): Promise<GithubError> {
  let msg = '';
  try {
    msg = ((await res.json()) as { message?: string }).message ?? '';
  } catch {
    /* bukan JSON */
  }
  const where = `${c.owner}/${c.repo}`;
  if (res.status === 401) return new GithubError('Token GitHub tidak valid atau kedaluwarsa.', 401);
  if (res.status === 403 && /rate limit/i.test(msg)) return new GithubError('Batas permintaan GitHub tercapai. Coba lagi nanti.', 403);
  if (res.status === 403) return new GithubError(`Token tidak punya izin menulis ke ${where} (butuh izin "Contents: Read and write").`, 403);
  if (res.status === 404) return new GithubError(`Repo/branch ${where}@${c.branch} tidak ditemukan, atau token tidak punya akses ke repo itu.`, 404);
  if (res.status === 409 || res.status === 422) return new GithubError(msg || 'Konflik versi file.', res.status);
  return new GithubError(`GitHub HTTP ${res.status}${msg ? `: ${msg}` : ''}`, res.status);
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromBase64(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

export interface RepoInfo {
  fullName: string;
  private: boolean;
  canPush: boolean;
  defaultBranch: string;
}

export async function testRepo(c: GithubSyncConfig): Promise<RepoInfo> {
  const res = await fetch(`${GITHUB_API}/repos/${enc(c.owner)}/${enc(c.repo)}`, { headers: headers(c), cache: 'no-store' });
  if (!res.ok) throw await explain(res, c);
  const j = (await res.json()) as { full_name: string; private: boolean; default_branch: string; permissions?: { push?: boolean } };
  return { fullName: j.full_name, private: j.private, canPush: !!j.permissions?.push, defaultBranch: j.default_branch };
}

export interface RemoteFile {
  sha: string;
  data: PlanningData;
  issues: string[];
}

/** Baca file data. null = file belum ada. */
export async function fetchRemote(c: GithubSyncConfig): Promise<RemoteFile | null> {
  const url = `${GITHUB_API}/repos/${enc(c.owner)}/${enc(c.repo)}/contents/${enc(c.path)}?ref=${encodeURIComponent(c.branch)}`;
  const res = await fetch(url, { headers: headers(c), cache: 'no-store' });
  if (res.status === 404) {
    // bedakan "file belum ada" dari "repo tidak ada / tanpa akses"
    await testRepo(c);
    return null;
  }
  if (!res.ok) throw await explain(res, c);
  const j = (await res.json()) as { sha: string; content?: string; encoding?: string };
  let text: string;
  if (j.encoding === 'base64' && j.content) text = fromBase64(j.content);
  else {
    // file > 1 MB: konten tidak disertakan → ambil versi raw
    const raw = await fetch(url, { headers: headers(c, 'application/vnd.github.raw+json'), cache: 'no-store' });
    if (!raw.ok) throw await explain(raw, c);
    text = await raw.text();
  }
  const { data, issues } = parsePlanningImport(text);
  return { sha: j.sha, data, issues };
}

/** Tulis file data. `sha` wajib bila file sudah ada (GitHub menolak dengan 409 bila sudah berubah). */
export async function pushRemote(c: GithubSyncConfig, data: PlanningData, sha: string | null): Promise<string> {
  const url = `${GITHUB_API}/repos/${enc(c.owner)}/${enc(c.repo)}/contents/${enc(c.path)}`;
  const body = {
    message: `Sinkronisasi data perencanaan${c.deviceName.trim() ? ` dari ${c.deviceName.trim()}` : ''}`,
    content: toBase64(JSON.stringify(buildPlanningExport({ ...data, localAssignments: [] }), null, 2)),
    branch: c.branch,
    ...(sha ? { sha } : {}),
  };
  const res = await fetch(url, { method: 'PUT', headers: { ...headers(c), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw await explain(res, c);
  const j = (await res.json()) as { content: { sha: string } };
  return j.content.sha;
}

// ------------------------------------------------------------ merge
/**
 * Preferensi yang hanya berlaku di perangkat ini (tidak ditimpa perangkat lain).
 * URL API & worksheet sengaja per perangkat: pada mode bersama siapa pun bisa mengubah data,
 * jadi sumber data spreadsheet tidak boleh bisa dialihkan lewat sinkronisasi.
 */
export const DEVICE_ONLY_PREFS: (keyof UserPreferences)[] = ['basemap', 'showStatCards', 'apiUrlOverride', 'sheetNames'];

/** Isi yang dibandingkan untuk menentukan perlu sinkron (tanpa metadata & data turunan). */
export function contentKey(d: PlanningData): string {
  const prefs = { ...d.userPreferences } as Record<string, unknown>;
  for (const k of DEVICE_ONLY_PREFS) delete prefs[k];
  const sortedRec = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b)));
  return JSON.stringify([
    [...d.deploymentPlans].sort((a, b) => a.id.localeCompare(b.id)),
    [...d.localTeams].sort((a, b) => a.id.localeCompare(b.id)),
    sortedRec(d.localCoordinates),
    sortedRec(d.localNotes),
    sortedRec(prefs),
  ]);
}

type Stamped = { updatedAt: string };
const newer = (a: Stamped, b: Stamped) => (a.updatedAt || '') > (b.updatedAt || '');
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Merge 3 arah per kunci.
 *  - ada di kedua sisi → yang `updatedAt`-nya lebih baru (seri → lokal)
 *  - hanya di satu sisi & ada di base → sisi lain menghapusnya; tetap dihapus kecuali diubah setelah base
 *  - hanya di satu sisi & tidak ada di base → data baru, dipertahankan
 */
function mergeKeyed<T extends Stamped>(base: Map<string, T> | null, local: Map<string, T>, remote: Map<string, T>, order: string[]): Map<string, T> {
  const out = new Map<string, T>();
  const keys = [...new Set([...order, ...local.keys(), ...remote.keys()])];
  for (const k of keys) {
    const l = local.get(k);
    const r = remote.get(k);
    const b = base?.get(k);
    if (l && r) out.set(k, newer(r, l) ? r : l);
    else if (l) {
      if (!(b && same(b, l))) out.set(k, l); // dihapus di remote hanya bila lokal tidak berubah sejak base
    } else if (r) {
      if (!(b && same(b, r))) out.set(k, r);
    }
  }
  return out;
}

const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
const byKey = <T,>(r: Record<string, T>) => new Map(Object.entries(r));

export function mergePlanningData(base: PlanningData | null, local: PlanningData, remote: PlanningData): PlanningData {
  const plans = mergeKeyed(base && byId(base.deploymentPlans), byId(local.deploymentPlans), byId(remote.deploymentPlans), local.deploymentPlans.map((p) => p.id));
  const teams = mergeKeyed(base && byId(base.localTeams), byId(local.localTeams), byId(remote.localTeams), local.localTeams.map((t) => t.id));
  const coords = mergeKeyed(base && byKey(base.localCoordinates), byKey(local.localCoordinates), byKey(remote.localCoordinates), []);
  const notes = mergeKeyed(base && byKey(base.localNotes), byKey(local.localNotes), byKey(remote.localNotes), []);

  // preferensi per kunci: yang berubah sejak base menang; tanpa base → sisi yang lebih baru
  const lp = local.userPreferences as unknown as Record<string, unknown>;
  const rp = remote.userPreferences as unknown as Record<string, unknown>;
  const bp = base?.userPreferences as unknown as Record<string, unknown> | undefined;
  const dp = DEFAULT_PREFERENCES as unknown as Record<string, unknown>;
  const prefs: Record<string, unknown> = { ...lp };
  for (const k of Object.keys({ ...lp, ...rp })) {
    if ((DEVICE_ONLY_PREFS as string[]).includes(k) || !(k in rp)) continue;
    if (bp) prefs[k] = same(lp[k], bp[k]) ? rp[k] : lp[k];
    // perangkat baru (belum pernah sinkron): nilai bawaan lokal tidak menimpa pengaturan bersama
    else if (same(lp[k], dp[k])) prefs[k] = rp[k];
    else prefs[k] = (remote.updatedAt || '') > (local.updatedAt || '') ? rp[k] : lp[k];
  }

  return {
    ...local,
    createdAt: [local.createdAt, remote.createdAt].filter(Boolean).sort()[0] ?? local.createdAt,
    updatedAt: [local.updatedAt, remote.updatedAt].sort().pop() ?? local.updatedAt,
    deploymentPlans: [...plans.values()],
    localTeams: [...teams.values()],
    localCoordinates: Object.fromEntries(coords),
    localNotes: Object.fromEntries(notes),
    userPreferences: prefs as unknown as UserPreferences,
  };
}

// ------------------------------------------------------------ mode bersama (endpoint server website)
export const SHARED_API = '/api/planning';

export interface SharedInfo {
  configured: boolean;
  repo: string;
  branch: string;
  path: string;
  /** Riwayat perubahan file di GitHub (untuk memulihkan versi lama). */
  htmlUrl: string;
}

/** Baca data bersama. remote null = file belum ada. */
export async function sharedFetch(): Promise<{ info: SharedInfo; remote: RemoteFile | null }> {
  let res: Response;
  try {
    res = await fetch(SHARED_API, { cache: 'no-store', headers: { Accept: 'application/json' } });
  } catch (e) {
    throw new GithubError(`Tidak dapat menghubungi server sinkron: ${(e as Error).message}`, 0);
  }
  if (!(res.headers.get('content-type') ?? '').includes('application/json')) {
    throw new GithubError('Server sinkron bersama tidak tersedia di alamat ini (mis. saat dijalankan lokal dengan "npm run dev").', 501);
  }
  const j = (await res.json()) as Partial<SharedInfo> & { exists?: boolean; sha?: string; content?: string; error?: string };
  if (!res.ok) throw new GithubError(j.error ?? `Server sinkron HTTP ${res.status}`, res.status);
  const info: SharedInfo = { configured: !!j.configured, repo: j.repo ?? '', branch: j.branch ?? '', path: j.path ?? '', htmlUrl: j.htmlUrl ?? '' };
  if (!info.configured) throw new GithubError('Server sinkron bersama belum dikonfigurasi di hosting (GITHUB_DATA_TOKEN & GITHUB_DATA_REPO).', 501);
  if (!j.exists || !j.content || !j.sha) return { info, remote: null };
  const { data, issues } = parsePlanningImport(j.content);
  return { info, remote: { sha: j.sha, data, issues } };
}

export async function sharedPush(data: PlanningData, sha: string | null, device: string): Promise<string> {
  const res = await fetch(SHARED_API, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sha, device, payload: buildPlanningExport({ ...data, localAssignments: [] }) }),
  });
  let j: { sha?: string; error?: string } = {};
  try {
    j = await res.json();
  } catch {
    /* bukan JSON */
  }
  if (!res.ok || !j.sha) throw new GithubError(j.error ?? `Server sinkron HTTP ${res.status}`, res.status);
  return j.sha;
}
