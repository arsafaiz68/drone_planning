/**
 * Klien API Google Apps Script (READ-ONLY).
 * Hanya melakukan HTTP GET. Tidak ada fungsi yang mengirim data ke spreadsheet.
 */
import { ENV, SOURCE_CACHE_KEY } from '@/constants';
import type { ApiResponse, ApiSheet, SourceOrigin } from '@/types';

export class ApiError extends Error {
  constructor(
    message: string,
    public kind: 'not-configured' | 'network' | 'timeout' | 'http' | 'invalid' | 'server',
  ) {
    super(message);
  }
}

export interface ApiConfig {
  url: string;
  apiKey: string;
  sheetNames: string;
  timeoutMs: number;
}

export function resolveApiConfig(overrideUrl?: string, overrideSheets?: string): ApiConfig {
  return {
    url: (overrideUrl || ENV.apiUrl || '').trim(),
    apiKey: ENV.apiKey,
    sheetNames: (overrideSheets || ENV.sheetNames || '').trim(),
    timeoutMs: ENV.timeoutMs,
  };
}

export function isApiConfigured(cfg: ApiConfig): boolean {
  return /^https:\/\/script\.google(usercontent)?\.com\//.test(cfg.url) || /^https?:\/\//.test(cfg.url);
}

function buildUrl(cfg: ApiConfig, action: 'data' | 'health'): string {
  const u = new URL(cfg.url);
  u.searchParams.set('action', action);
  if (cfg.sheetNames) u.searchParams.set('sheets', cfg.sheetNames);
  if (cfg.apiKey) u.searchParams.set('key', cfg.apiKey);
  u.searchParams.set('_ts', String(Date.now())); // hindari cache browser
  return u.toString();
}

/** Validasi bentuk respons agar data rusak tidak masuk ke state. */
export function validateApiResponse(json: unknown): ApiResponse {
  if (!json || typeof json !== 'object') throw new ApiError('Respons API bukan JSON objek.', 'invalid');
  const r = json as Partial<ApiResponse>;
  if (r.success === false) throw new ApiError(r.message || r.error || 'Apps Script mengembalikan error.', 'server');
  if (!Array.isArray(r.sheets)) throw new ApiError('Respons API tidak memiliki daftar "sheets".', 'invalid');
  const sheets: ApiSheet[] = r.sheets.map((s, i) => {
    if (!s || typeof s !== 'object') throw new ApiError(`Sheet ke-${i + 1} tidak valid.`, 'invalid');
    return {
      sheetName: String(s.sheetName ?? `Sheet ${i + 1}`),
      headers: Array.isArray(s.headers) ? s.headers.map((h) => String(h ?? '')) : [],
      normalizedHeaders: Array.isArray(s.normalizedHeaders) ? s.normalizedHeaders.map(String) : undefined,
      headerKeys: Array.isArray(s.headerKeys) ? s.headerKeys.map(String) : undefined,
      totalRows: Number(s.totalRows) || 0,
      rows: Array.isArray(s.rows) ? s.rows.filter((row) => row && typeof row === 'object') : [],
      warnings: Array.isArray(s.warnings) ? s.warnings.map(String) : [],
    };
  });
  return {
    success: true,
    timestamp: String(r.timestamp ?? new Date().toISOString()),
    spreadsheetName: r.spreadsheetName,
    readOnly: r.readOnly,
    sheets,
  };
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // GET tanpa header kustom → "simple request", tidak memicu preflight CORS di Apps Script.
    return await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal, cache: 'no-store' });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new ApiError(`Permintaan melebihi batas waktu ${Math.round(timeoutMs / 1000)} detik.`, 'timeout');
    throw new ApiError('Tidak dapat terhubung ke API. Periksa URL Web App, akses deployment, dan koneksi internet.', 'network');
  } finally {
    clearTimeout(t);
  }
}

export async function fetchSpreadsheet(cfg: ApiConfig, retries = 2): Promise<ApiResponse> {
  if (!isApiConfigured(cfg)) {
    throw new ApiError('URL API Google Apps Script belum dikonfigurasi (VITE_APPS_SCRIPT_URL atau Pengaturan).', 'not-configured');
  }
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(buildUrl(cfg, 'data'), cfg.timeoutMs);
      if (!res.ok) throw new ApiError(`API merespons HTTP ${res.status}.`, 'http');
      const text = await res.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        const hint = /<html/i.test(text)
          ? ' Respons berupa halaman HTML — kemungkinan Web App belum diatur "Who has access: Anyone" atau memerlukan login Google.'
          : '';
        throw new ApiError('Respons API bukan JSON yang valid.' + hint, 'invalid');
      }
      return validateApiResponse(json);
    } catch (e) {
      lastErr = e;
      const kind = e instanceof ApiError ? e.kind : 'network';
      if (kind === 'invalid' || kind === 'server' || kind === 'not-configured') break; // tidak perlu retry
      if (attempt < retries) await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw lastErr instanceof ApiError ? lastErr : new ApiError(String(lastErr), 'network');
}

// ------------------------------------------------------------ cache sumber
export interface SourceCache {
  savedAt: string;
  origin: SourceOrigin;
  originLabel: string;
  response: ApiResponse;
}

export function readSourceCache(): SourceCache | null {
  try {
    const raw = localStorage.getItem(SOURCE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SourceCache;
    return { ...parsed, response: validateApiResponse(parsed.response) };
  } catch {
    return null;
  }
}

export function writeSourceCache(cache: SourceCache): boolean {
  try {
    localStorage.setItem(SOURCE_CACHE_KEY, JSON.stringify(cache));
    return true;
  } catch {
    return false;
  }
}

export function clearSourceCache() {
  try {
    localStorage.removeItem(SOURCE_CACHE_KEY);
  } catch {
    /* abaikan */
  }
}
