/**
 * Antrean & usulan deteksi koordinat otomatis. Disimpan terpisah dari data perencanaan
 * (kunci sendiri di Local Storage) karena hanya usulan yang belum disetujui.
 */
import { create } from 'zustand';
import type { SourceLocation } from '@/types';
import { geocodeLocation, NOMINATIM_DELAY_MS, type GeocodeCandidate } from '@/services/geocodeService';

export const GEOCODE_STORAGE_KEY = 'drone_management_geocode_suggestions_v1';

export interface GeocodeSuggestion {
  locationId: string;
  /** Nama lokasi saat dicari — usulan diabaikan bila nama di sumber berubah. */
  name: string;
  status: 'found' | 'not-found' | 'error' | 'rejected';
  candidates: GeocodeCandidate[];
  selected: number;
  error?: string;
  checkedAt: string;
}

interface GeocodeState {
  suggestions: Record<string, GeocodeSuggestion>;
  running: boolean;
  progress: { done: number; total: number; current: string };
  run: (locations: Pick<SourceLocation, 'id' | 'name' | 'rowName' | 'unitKerja' | 'provinsi'>[], opts?: { force?: boolean }) => Promise<void>;
  cancel: () => void;
  choose: (locationId: string, index: number) => void;
  /** Tolak usulan: tidak dicari ulang kecuali "Cari ulang". */
  reject: (locationId: string) => void;
  /** Hapus usulan (mis. setelah disetujui). */
  remove: (locationIds: string[]) => void;
}

function load(): Record<string, GeocodeSuggestion> {
  try {
    const raw = localStorage.getItem(GEOCODE_STORAGE_KEY);
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function save(s: Record<string, GeocodeSuggestion>) {
  try {
    localStorage.setItem(GEOCODE_STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* kuota penuh / storage diblokir: usulan tetap ada selama sesi */
  }
}

let controller: AbortController | null = null;

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Dibatalkan', 'AbortError'));
    });
  });

export const useGeocodeStore = create<GeocodeState>((set, get) => {
  const commit = (fn: (s: Record<string, GeocodeSuggestion>) => Record<string, GeocodeSuggestion>) => {
    const next = fn(get().suggestions);
    save(next);
    set({ suggestions: next });
  };
  return {
    suggestions: load(),
    running: false,
    progress: { done: 0, total: 0, current: '' },

    run: async (locations, opts = {}) => {
      if (get().running) return;
      const existing = get().suggestions;
      const todo = locations.filter((l) => opts.force || !existing[l.id] || existing[l.id].name !== l.name || existing[l.id].status === 'error');
      if (!todo.length) return;
      controller = new AbortController();
      const signal = controller.signal;
      set({ running: true, progress: { done: 0, total: todo.length, current: '' } });
      const wait = () => sleep(NOMINATIM_DELAY_MS, signal);
      try {
        for (let i = 0; i < todo.length; i++) {
          const l = todo[i];
          set({ progress: { done: i, total: todo.length, current: l.name } });
          if (i > 0) await wait();
          let entry: GeocodeSuggestion;
          try {
            const candidates = await geocodeLocation(l, { signal, wait });
            entry = { locationId: l.id, name: l.name, status: candidates.length ? 'found' : 'not-found', candidates, selected: 0, checkedAt: new Date().toISOString() };
          } catch (e) {
            if ((e as Error).name === 'AbortError') throw e;
            entry = { locationId: l.id, name: l.name, status: 'error', candidates: [], selected: 0, error: (e as Error).message, checkedAt: new Date().toISOString() };
            commit((s) => ({ ...s, [l.id]: entry }));
            // 429 / jaringan putus: hentikan antrean, jangan membebani server
            if (/429|Failed to fetch|NetworkError/i.test(entry.error ?? '')) break;
            continue;
          }
          commit((s) => ({ ...s, [l.id]: entry }));
        }
      } catch {
        /* dibatalkan */
      } finally {
        controller = null;
        set((s) => ({ running: false, progress: { ...s.progress, done: s.progress.total, current: '' } }));
      }
    },

    cancel: () => controller?.abort(),

    choose: (locationId, index) => commit((s) => (s[locationId] ? { ...s, [locationId]: { ...s[locationId], selected: index } } : s)),

    reject: (locationId) => commit((s) => (s[locationId] ? { ...s, [locationId]: { ...s[locationId], status: 'rejected', candidates: [] } } : s)),

    remove: (ids) =>
      commit((s) => {
        const next = { ...s };
        for (const id of ids) delete next[id];
        return next;
      }),
  };
});
