/**
 * Endpoint SINKRON BERSAMA data perencanaan: GET /api/planning, PUT /api/planning.
 *
 *  - Siapa pun yang membuka website boleh membaca & mengubah data PERENCANAAN (proyek open source).
 *  - Token GitHub hanya ada di server (variabel lingkungan hosting), tidak pernah dikirim ke browser.
 *  - Endpoint ini hanya bisa menulis SATU file JSON (GITHUB_DATA_PATH) di SATU repo (GITHUB_DATA_REPO).
 *  - Tidak ada akses ke Google Spreadsheet sama sekali — data sumber tetap read-only.
 *
 * Variabel lingkungan:
 *   GITHUB_DATA_TOKEN   fine-grained token, akses hanya ke repo data, izin Contents: Read and write
 *   GITHUB_DATA_REPO    "owner/nama-repo", mis. "arsafaiz68/drone_planning_data"
 *   GITHUB_DATA_BRANCH  default "main"
 *   GITHUB_DATA_PATH    default "planning.json"
 */

const GITHUB_API = 'https://api.github.com';
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const APP_ID = 'drone-deployment-management-dashboard';

export interface PlanningEnv {
  token: string;
  repo: string;
  branch: string;
  path: string;
}

export function envFromProcess(): PlanningEnv {
  const e = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
  return {
    token: (e.GITHUB_DATA_TOKEN ?? '').trim(),
    repo: (e.GITHUB_DATA_REPO ?? '').trim(),
    branch: (e.GITHUB_DATA_BRANCH ?? '').trim() || 'main',
    path: (e.GITHUB_DATA_PATH ?? '').trim() || 'planning.json',
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

const enc = (p: string) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/');

function gh(env: PlanningEnv, extra: Record<string, string> = {}): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${env.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'drone-planning-sync',
    ...extra,
  };
}

const b64encode = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const b64decode = (s: string) => Buffer.from(s, 'base64').toString('utf8');

// cache instance hangat: permintaan bersyarat (304) tidak dihitung ke rate limit GitHub
let cache: { etag: string; sha: string; content: string } | null = null;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validasi minimal bentuk data; validasi lengkap tetap dilakukan aplikasi saat membaca. */
function sanitizePayload(p: unknown): Record<string, unknown> | null {
  if (!isObj(p) || p.app !== APP_ID || !isObj(p.data)) return null;
  const d = p.data;
  if (!Array.isArray(d.deploymentPlans) || !Array.isArray(d.localTeams) || !isObj(d.localCoordinates) || !isObj(d.localNotes) || !isObj(d.userPreferences)) return null;
  const keep = ['version', 'createdAt', 'updatedAt', 'deploymentPlans', 'localTeams', 'localCoordinates', 'localNotes', 'userPreferences'];
  return {
    app: APP_ID,
    namespace: typeof p.namespace === 'string' ? p.namespace : '',
    exportedAt: new Date().toISOString(),
    data: { ...Object.fromEntries(keep.filter((k) => k in d).map((k) => [k, d[k]])), localAssignments: [] },
  };
}

export async function handlePlanning(req: Request, env: PlanningEnv = envFromProcess()): Promise<Response> {
  const configured = !!(env.token && /^[\w.-]+\/[\w.-]+$/.test(env.repo));
  const info = { configured, repo: env.repo, branch: env.branch, path: env.path, htmlUrl: configured ? `https://github.com/${env.repo}/commits/${env.branch}/${env.path}` : '' };
  const url = `${GITHUB_API}/repos/${env.repo}/contents/${enc(env.path)}`;

  try {
    if (req.method === 'GET') {
      if (!configured) return json(info);
      const res = await fetch(`${url}?ref=${encodeURIComponent(env.branch)}`, { headers: gh(env, cache ? { 'If-None-Match': cache.etag } : {}) });
      if (res.status === 304 && cache) return json({ ...info, exists: true, sha: cache.sha, content: cache.content });
      if (res.status === 404) {
        cache = null;
        return json({ ...info, exists: false });
      }
      if (!res.ok) return json({ ...info, error: `GitHub HTTP ${res.status}` }, 502);
      const j = (await res.json()) as { sha: string; content?: string; encoding?: string };
      let content: string;
      if (j.encoding === 'base64' && j.content) content = b64decode(j.content);
      else {
        const raw = await fetch(`${url}?ref=${encodeURIComponent(env.branch)}`, { headers: gh(env, { Accept: 'application/vnd.github.raw+json' }) });
        if (!raw.ok) return json({ ...info, error: `GitHub HTTP ${raw.status}` }, 502);
        content = await raw.text();
      }
      const etag = res.headers.get('etag');
      cache = etag ? { etag, sha: j.sha, content } : null;
      return json({ ...info, exists: true, sha: j.sha, content });
    }

    if (req.method === 'PUT') {
      if (!configured) return json({ ...info, error: 'Server sinkron belum dikonfigurasi.' }, 501);
      const len = Number(req.headers.get('content-length') ?? 0);
      if (len > MAX_BODY_BYTES) return json({ error: 'Data terlalu besar.' }, 413);
      const text = await req.text();
      if (text.length > MAX_BODY_BYTES) return json({ error: 'Data terlalu besar.' }, 413);
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return json({ error: 'Body bukan JSON.' }, 400);
      }
      if (!isObj(body)) return json({ error: 'Body tidak valid.' }, 400);
      const payload = sanitizePayload(body.payload);
      if (!payload) return json({ error: 'Format data perencanaan tidak valid.' }, 400);
      const sha = typeof body.sha === 'string' && body.sha ? body.sha : undefined;
      const device = typeof body.device === 'string' ? body.device.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40).trim() : '';
      const res = await fetch(url, {
        method: 'PUT',
        headers: gh(env, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          message: `Pembaruan data perencanaan${device ? ` (${device})` : ''}`,
          content: b64encode(JSON.stringify(payload, null, 2)),
          branch: env.branch,
          ...(sha ? { sha } : {}),
        }),
      });
      cache = null;
      if (res.status === 409 || res.status === 422) return json({ error: 'Data sudah diubah perangkat lain. Muat ulang lalu gabungkan.' }, 409);
      if (!res.ok) return json({ error: `GitHub HTTP ${res.status}` }, 502);
      const j = (await res.json()) as { content: { sha: string } };
      return json({ sha: j.content.sha });
    }

    return json({ error: 'Metode tidak didukung.' }, 405);
  } catch (e) {
    return json({ error: `Gagal menghubungi GitHub: ${(e as Error).message}` }, 502);
  }
}
