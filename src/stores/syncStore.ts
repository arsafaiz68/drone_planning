/**
 * Status & orkestrasi sinkronisasi GitHub. Konfigurasi (termasuk token) hanya disimpan di perangkat ini.
 */
import { create } from 'zustand';
import type { PlanningData } from '@/types';
import { usePlanningStore } from '@/stores/planningStore';
import {
  contentKey,
  DEFAULT_SYNC_CONFIG,
  fetchRemote,
  GithubError,
  isConfigured,
  mergePlanningData,
  pushRemote,
  type GithubSyncConfig,
} from '@/services/githubSyncService';

export const SYNC_CONFIG_KEY = 'drone_management_github_sync_config_v1';
export const SYNC_STATE_KEY = 'drone_management_github_sync_state_v1';

const AUTO_PUSH_DELAY_MS = 3000;
const POLL_INTERVAL_MS = 60_000;

interface PersistedState {
  sha: string | null;
  /** Data hasil sinkron terakhir (base untuk merge 3 arah). */
  base: PlanningData | null;
  lastSyncAt: string | null;
  lastKey: string | null;
  /** owner/repo/branch/path saat base dibuat — base diabaikan bila target berubah. */
  target: string | null;
}

export type SyncStatus = 'off' | 'idle' | 'pending' | 'syncing' | 'error';

interface SyncState extends PersistedState {
  config: GithubSyncConfig;
  status: SyncStatus;
  error: string | null;
  lastResult: string | null;
  setConfig: (patch: Partial<GithubSyncConfig>) => void;
  disconnect: () => void;
  syncNow: () => Promise<boolean>;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage penuh/diblokir */
  }
}

const EMPTY_STATE: PersistedState = { sha: null, base: null, lastSyncAt: null, lastKey: null, target: null };
const targetOf = (c: GithubSyncConfig) => `${c.owner.trim()}/${c.repo.trim()}@${c.branch.trim()}:${c.path.trim()}`.toLowerCase();

let inflight: Promise<boolean> | null = null;
export const isSyncing = () => inflight !== null;

export const useSyncStore = create<SyncState>((set, get) => {
  const initialConfig = read(SYNC_CONFIG_KEY, DEFAULT_SYNC_CONFIG);
  const persist = (s: Partial<PersistedState>) => {
    set(s);
    const { sha, base, lastSyncAt, lastKey, target } = get();
    write(SYNC_STATE_KEY, { sha, base, lastSyncAt, lastKey, target });
  };

  const runOnce = async (): Promise<string> => {
    const c = get().config;
    const target = targetOf(c);
    const base = get().target === target ? get().base : null;
    const remote = await fetchRemote(c);
    const local = usePlanningStore.getState().data;
    const merged = remote ? mergePlanningData(base, local, remote.data) : local;
    const changedLocal = contentKey(merged) !== contentKey(local);
    if (changedLocal) usePlanningStore.getState().replaceAll(merged);
    const finalData = usePlanningStore.getState().data;
    const key = contentKey(finalData);
    let sha = remote?.sha ?? null;
    const needPush = !remote || key !== contentKey(remote.data);
    if (needPush) sha = await pushRemote(c, finalData, sha);
    persist({ sha, base: structuredClone(finalData), lastSyncAt: new Date().toISOString(), lastKey: key, target });
    return !remote ? 'File data dibuat di GitHub.' : changedLocal && needPush ? 'Perubahan digabung & dikirim.' : changedLocal ? 'Perubahan dari perangkat lain diterima.' : needPush ? 'Perubahan dikirim.' : 'Sudah sinkron.';
  };

  return {
    config: initialConfig,
    ...read(SYNC_STATE_KEY, EMPTY_STATE),
    status: isConfigured(initialConfig) ? 'idle' : 'off',
    error: null,
    lastResult: null,

    setConfig: (patch) => {
      const config = { ...get().config, ...patch };
      write(SYNC_CONFIG_KEY, config);
      set({ config, status: isConfigured(config) ? (get().status === 'off' ? 'idle' : get().status) : 'off' });
    },

    disconnect: () => {
      const config = { ...get().config, token: '' };
      write(SYNC_CONFIG_KEY, config);
      persist(EMPTY_STATE);
      set({ config, status: 'off', error: null, lastResult: null });
    },

    syncNow: async () => {
      if (!isConfigured(get().config)) return false;
      if (inflight) return inflight;
      let ok = false;
      inflight = (async () => {
        set({ status: 'syncing', error: null });
        try {
          let msg = '';
          for (let attempt = 0; ; attempt++) {
            try {
              msg = await runOnce();
              break;
            } catch (e) {
              // file diubah perangkat lain di antara baca & tulis → baca ulang lalu gabung lagi
              if (e instanceof GithubError && (e.status === 409 || e.status === 422) && attempt < 2) continue;
              throw e;
            }
          }
          set({ status: 'idle', lastResult: msg });
          ok = true;
          return true;
        } catch (e) {
          const offline = typeof navigator !== 'undefined' && !navigator.onLine;
          set({ status: 'error', error: offline ? 'Perangkat offline. Perubahan tetap tersimpan lokal dan dikirim saat online.' : (e as Error).message });
          return false;
        } finally {
          inflight = null;
          // ada perubahan lokal selama sinkron berjalan → kirim lagi (hanya bila sinkron barusan berhasil)
          const c = get().config;
          if (ok && c.auto && contentKey(usePlanningStore.getState().data) !== get().lastKey) setTimeout(() => void get().syncNow(), AUTO_PUSH_DELAY_MS);
        }
      })();
      return inflight;
    },
  };
});

let started = false;
/** Pasang sinkron otomatis: saat mulai, setelah perubahan lokal (debounce), berkala & saat tab aktif/online lagi. */
export function startGithubSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const s = useSyncStore;
  const autoOn = () => isConfigured(s.getState().config) && s.getState().config.auto;
  let timer: ReturnType<typeof setTimeout> | null = null;

  if (autoOn()) void s.getState().syncNow();

  usePlanningStore.subscribe((st, prev) => {
    if (st.data === prev.data || !autoOn() || isSyncing()) return; // perubahan selama sinkron ditangani di akhir syncNow
    if (contentKey(st.data) === s.getState().lastKey) return; // perubahan dari sinkron itu sendiri / tanpa isi baru
    if (timer) clearTimeout(timer);
    if (s.getState().status !== 'syncing') s.setState({ status: 'pending' });
    timer = setTimeout(() => void s.getState().syncNow(), AUTO_PUSH_DELAY_MS);
  });

  setInterval(() => {
    if (autoOn() && document.visibilityState === 'visible' && navigator.onLine) void s.getState().syncNow();
  }, POLL_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && autoOn()) void s.getState().syncNow();
  });
  window.addEventListener('online', () => autoOn() && void s.getState().syncNow());
}
