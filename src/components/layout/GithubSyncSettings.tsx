import { useState } from 'react';
import { CloudUpload, ExternalLink, PlugZap, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, Badge, Field, Input, Select, Switch } from '@/components/ui/primitives';
import { useSyncStore, type SyncStatus } from '@/stores/syncStore';
import { toast } from '@/stores/uiStore';
import { isConfigured, testRepo, type GithubSyncConfig, type RepoInfo, type SyncMode } from '@/services/githubSyncService';
import { formatDateTime } from '@/utils/text';
import { cn } from '@/utils/cn';

export const SYNC_STATUS_LABEL: Record<SyncStatus, string> = {
  off: 'Hanya lokal',
  idle: 'Tersinkron',
  pending: 'Menunggu kirim…',
  syncing: 'Menyinkronkan…',
  error: 'Gagal sinkron',
  unavailable: 'Server sinkron tidak tersedia',
};

const MODE_LABEL: Record<SyncMode, string> = {
  shared: 'Bersama (semua pengunjung website) — disarankan',
  token: 'Repo GitHub pribadi (token di perangkat ini)',
  off: 'Hanya lokal di perangkat ini',
};

/** Isi bagian "Sinkronisasi" di halaman Pengaturan. */
export function GithubSyncSettings() {
  const { config, status, error, lastSyncAt, lastResult, sharedInfo, setConfig } = useSyncStore();
  const [draft, setDraft] = useState<GithubSyncConfig>(config);
  const [testing, setTesting] = useState(false);
  const [repo, setRepo] = useState<RepoInfo | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);
  const ready = isConfigured(draft);
  const set = <K extends keyof GithubSyncConfig>(k: K, v: GithubSyncConfig[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const test = async () => {
    setTesting(true);
    try {
      const info = await testRepo(draft);
      setRepo(info);
      if (!info.canPush) toast.error('Token tidak bisa menulis ke repo', 'Beri izin "Contents: Read and write" pada token.');
      else toast.success('Koneksi GitHub OK', `${info.fullName} (${info.private ? 'privat' : 'publik'}) · branch utama ${info.defaultBranch}`);
    } catch (e) {
      setRepo(null);
      toast.error('Koneksi GitHub gagal', (e as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const saveAndSync = async () => {
    setConfig(draft);
    if (draft.mode === 'off') return toast.info('Sinkronisasi dimatikan di perangkat ini', 'Data tetap tersimpan lokal.');
    const ok = await useSyncStore.getState().syncNow();
    const st = useSyncStore.getState();
    if (ok) toast.success('Sinkronisasi aktif', st.lastResult ?? undefined);
    else toast.error('Sinkronisasi gagal', st.error ?? undefined);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span>Status:</span>
        <Badge variant={status === 'idle' ? 'success' : status === 'error' ? 'danger' : status === 'off' || status === 'unavailable' ? 'muted' : 'info'}>{SYNC_STATUS_LABEL[status]}</Badge>
        {lastSyncAt && status !== 'off' && <span className="text-slate-500">Terakhir: {formatDateTime(lastSyncAt)}</span>}
        {lastResult && status === 'idle' && <span className="text-slate-500">· {lastResult}</span>}
      </div>
      {error && (status === 'error' || status === 'unavailable') && <Alert tone={status === 'error' ? 'danger' : 'warning'}>{error}</Alert>}

      <Field label="Mode sinkronisasi">
        <Select value={draft.mode} onChange={(e) => set('mode', e.target.value as SyncMode)}>
          {(Object.keys(MODE_LABEL) as SyncMode[]).map((m) => (
            <option key={m} value={m}>
              {MODE_LABEL[m]}
            </option>
          ))}
        </Select>
      </Field>

      {draft.mode === 'shared' && (
        <div className="space-y-2 text-xs text-slate-600">
          <p>
            Semua orang yang membuka website ini melihat dan dapat mengubah data perencanaan yang sama (rencana, tim lokal, koordinat manual, catatan, aturan kesiapan). Data disimpan sebagai{' '}
            <code>{sharedInfo?.path || 'planning.json'}</code> di repo GitHub {sharedInfo?.repo ? <code>{sharedInfo.repo}</code> : 'yang diatur pemilik website'}. Spreadsheet sumber tetap read-only.
          </p>
          {sharedInfo?.htmlUrl && (
            <a href={sharedInfo.htmlUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-navy-700 hover:underline">
              <ExternalLink className="size-3.5" /> Riwayat perubahan di GitHub (untuk memulihkan versi lama)
            </a>
          )}
          <Field label="Nama Anda / perangkat (opsional)" hint="Dicantumkan di riwayat perubahan, mis. Faiz - Laptop Kantor.">
            <Input value={draft.deviceName} onChange={(e) => set('deviceName', e.target.value)} placeholder="Nama / perangkat" autoComplete="off" />
          </Field>
        </div>
      )}

      {draft.mode === 'token' && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Pemilik repo (username/organisasi)" required>
            <Input value={draft.owner} onChange={(e) => set('owner', e.target.value.trim())} placeholder="username GitHub" autoComplete="off" />
          </Field>
          <Field label="Nama repo data" required>
            <Input value={draft.repo} onChange={(e) => set('repo', e.target.value.trim())} placeholder="drone_planning_data" autoComplete="off" />
          </Field>
          <Field label="Branch">
            <Input value={draft.branch} onChange={(e) => set('branch', e.target.value.trim())} placeholder="main" autoComplete="off" />
          </Field>
          <Field label="Path file">
            <Input value={draft.path} onChange={(e) => set('path', e.target.value.trim())} placeholder="planning.json" autoComplete="off" />
          </Field>
          <Field label="Token GitHub (fine-grained)" required hint="Disimpan hanya di browser perangkat ini. Tidak ikut ke file yang disinkron.">
            <Input type="password" value={draft.token} onChange={(e) => set('token', e.target.value.trim())} placeholder="github_pat_…" autoComplete="off" />
          </Field>
          <Field label="Nama perangkat (opsional)" hint="Dipakai di pesan commit.">
            <Input value={draft.deviceName} onChange={(e) => set('deviceName', e.target.value)} placeholder="Laptop Kantor" autoComplete="off" />
          </Field>
          {repo && (
            <p className={cn('text-xs sm:col-span-2', repo.canPush ? 'text-emerald-700' : 'text-red-700')}>
              {repo.fullName}: {repo.private ? 'privat' : 'publik'} · {repo.canPush ? 'token bisa menulis' : 'token TIDAK bisa menulis'}
            </p>
          )}
        </div>
      )}

      {draft.mode !== 'off' && <Switch checked={draft.auto} onChange={(v) => set('auto', v)} label="Sinkron otomatis (setiap ada perubahan, tiap 1 menit, dan saat aplikasi dibuka)" />}

      <div className="flex flex-wrap gap-2">
        {draft.mode === 'token' && (
          <Button variant="outline" onClick={test} disabled={!ready || testing}>
            <PlugZap /> {testing ? 'Menguji…' : 'Uji koneksi'}
          </Button>
        )}
        <Button onClick={saveAndSync} disabled={(draft.mode !== 'off' && !ready) || status === 'syncing' || (!dirty && draft.mode === 'off')}>
          {dirty ? <CloudUpload /> : <RefreshCw className={cn(status === 'syncing' && 'animate-spin')} />} {dirty ? 'Simpan' : 'Sinkronkan sekarang'}
        </Button>
      </div>

      <details className="rounded-xl bg-ios-fill/60 px-3 py-2 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-slate-800">Untuk pemilik website: menyiapkan mode bersama (sekali saja)</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-4">
          <li>
            Buat repo GitHub khusus data, mis. <code>drone_planning_data</code> (boleh publik), centang &quot;Add a README&quot;. Jangan pakai repo kode: setiap simpan akan memicu deploy ulang.
          </li>
          <li>
            Buat <b>fine-grained token</b>: Repository access = <i>Only select repositories</i> → repo data saja; Permissions › Repository › <b>Contents: Read and write</b>.
          </li>
          <li>
            Di dashboard hosting (Netlify: Site configuration › Environment variables; Vercel: Settings › Environment Variables) isi <code>GITHUB_DATA_TOKEN</code> = token,{' '}
            <code>GITHUB_DATA_REPO</code> = <code>username/drone_planning_data</code>. Opsional: <code>GITHUB_DATA_BRANCH</code>, <code>GITHUB_DATA_PATH</code>. Lalu deploy ulang.
          </li>
        </ol>
        <p className="mt-2">
          Token hanya ada di server hosting dan tidak pernah dikirim ke browser. Server hanya bisa menulis satu file data itu. Bila ada yang merusak data, versi lama bisa dipulihkan dari riwayat
          commit repo data. Jangan menaruh token di <code>.env</code> / variabel <code>VITE_*</code>.
        </p>
      </details>
    </div>
  );
}
