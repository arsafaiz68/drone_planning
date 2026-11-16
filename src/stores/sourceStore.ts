/**
 * State DATA SUMBER (spreadsheet) — terpisah dari state perencanaan lokal.
 * Hanya berisi respons API mentah + status koneksi. Normalisasi dilakukan di hook useSource().
 */
import { create } from 'zustand';
import type { ApiResponse, SourceOrigin } from '@/types';
import { ApiError, fetchSpreadsheet, readSourceCache, resolveApiConfig, isApiConfigured, writeSourceCache, clearSourceCache } from '@/services/spreadsheetApi';
import { readSourceFile } from '@/services/fileImportService';

export type ConnectionState = 'unknown' | 'connecting' | 'online' | 'offline' | 'not-configured';

interface SourceState {
  response: ApiResponse | null;
  origin: SourceOrigin | null;
  originLabel: string;
  lastSync: string | null;
  loading: boolean;
  error: string | null;
  connection: ConnectionState;
  initialized: boolean;
  init: (apiUrlOverride: string, sheetNames: string) => Promise<void>;
  refresh: (apiUrlOverride: string, sheetNames: string) => Promise<boolean>;
  loadFile: (file: File) => Promise<void>;
  clearCache: () => void;
}

export const useSourceStore = create<SourceState>()((set, get) => ({
  response: null,
  origin: null,
  originLabel: '',
  lastSync: null,
  loading: false,
  error: null,
  connection: 'unknown',
  initialized: false,

  init: async (apiUrlOverride, sheetNames) => {
    if (get().initialized) return;
    set({ initialized: true });
    const cache = readSourceCache();
    if (cache) {
      set({
        response: cache.response,
        origin: 'cache',
        originLabel: `Cache (${cache.originLabel})`,
        lastSync: cache.savedAt,
      });
    }
    const cfg = resolveApiConfig(apiUrlOverride, sheetNames);
    if (!isApiConfigured(cfg)) {
      set({ connection: 'not-configured', error: cache ? null : 'URL API belum dikonfigurasi.' });
      return;
    }
    await get().refresh(apiUrlOverride, sheetNames);
  },

  refresh: async (apiUrlOverride, sheetNames) => {
    const cfg = resolveApiConfig(apiUrlOverride, sheetNames);
    if (!isApiConfigured(cfg)) {
      set({ connection: 'not-configured', error: 'URL API Google Apps Script belum dikonfigurasi. Atur VITE_APPS_SCRIPT_URL atau isi URL di Pengaturan.' });
      return false;
    }
    set({ loading: true, error: null, connection: 'connecting' });
    try {
      const response = await fetchSpreadsheet(cfg);
      const now = new Date().toISOString();
      writeSourceCache({ savedAt: now, origin: 'api', originLabel: 'Google Apps Script', response });
      set({ response, origin: 'api', originLabel: 'Google Apps Script', lastSync: now, loading: false, connection: 'online', error: null });
      return true;
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(String(e), 'network');
      set({
        loading: false,
        error: err.message + (get().response ? ' Menampilkan data cache terakhir.' : ''),
        connection: err.kind === 'not-configured' ? 'not-configured' : 'offline',
      });
      return false;
    }
  },

  loadFile: async (file) => {
    set({ loading: true, error: null });
    try {
      const response = await readSourceFile(file);
      const now = new Date().toISOString();
      writeSourceCache({ savedAt: now, origin: 'file', originLabel: `File: ${file.name}`, response });
      set({ response, origin: 'file', originLabel: `File: ${file.name}`, lastSync: now, loading: false });
    } catch (e) {
      set({ loading: false, error: (e as Error).message });
      throw e;
    }
  },

  clearCache: () => {
    clearSourceCache();
    set({ response: null, origin: null, originLabel: '', lastSync: null });
  },
}));
