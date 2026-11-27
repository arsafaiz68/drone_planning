import { useState } from 'react';
import { CloudUpload, Link2Off, PlugZap, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, Badge, Field, Input, Switch } from '@/components/ui/primitives';
import { useSyncStore, type SyncStatus } from '@/stores/syncStore';
import { toast } from '@/stores/uiStore';
import { isConfigured, testRepo, type RepoInfo } from '@/services/githubSyncService';
import { formatDateTime } from '@/utils/text';
import { cn } from '@/utils/cn';

export const SYNC_STATUS_LABEL: Record<SyncStatus, string> = {
  off: 'Belum diatur',
  idle: 'Tersinkron',
  pending: 'Menunggu kirim…',
  syncing: 'Menyinkronkan…',
  error: 'Gagal sinkron',
};

/** Isi bagian "Sinkronisasi GitHub" di halaman Pengaturan. */
export function GithubSyncSettings() {
  const { config, status, error, lastSyncAt, lastResult, setConfig, disconnect } = useSyncStore();
  const [draft, setDraft] = useState(config);
  const [testing, setTesting] = useState(false);
  const [repo, setRepo] = useState<RepoInfo | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);
  const ready = isConfigured(draft);

  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const test = async () => {
    setTesting(true);
    try {
      const info = await testRepo(draft);
      setRepo(info);
      if (!info.canPush) toast.error('Token tidak bisa menulis ke repo', 'Beri izin "Contents: Read and write" pada token.');
      else if (!info.private) toast.warning('Repo ini PUBLIK', 'Data perencanaan akan bisa dibaca siapa saja. Gunakan repo privat.');
      else toast.success('Koneksi GitHub OK', `${info.fullName} (privat) · branch utama ${info.defaultBranch}`);
    } catch (e) {
      setRepo(null);
      toast.error('Koneksi GitHub gagal', (e as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const saveAndSync = async () => {
    setConfig(draft);
    const ok = await useSyncStore.getState().syncNow();
    const st = useSyncStore.getState();
    if (ok) toast.success('Sinkronisasi GitHub aktif', st.lastResult ?? undefined);
    else toast.error('Sinkronisasi gagal', st.error ?? undefined);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span>Status:</span>
        <Badge variant={status === 'idle' ? 'success' : status === 'error' ? 'danger' : status === 'off' ? 'muted' : 'info'}>{SYNC_STATUS_LABEL[status]}</Badge>
        {lastSyncAt && <span className="text-slate-500">Terakhir: {formatDateTime(lastSyncAt)}</span>}
        {lastResult && status === 'idle' && <span className="text-slate-500">· {lastResult}</span>}
      </div>
      {error && status === 'error' && <Alert tone="danger">{error}</Alert>}

      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Pemilik repo (username/organisasi)" required>
          <Input value={draft.owner} onChange={(e) => set('owner', e.target.value.trim())} placeholder="username GitHub" autoComplete="off" />
        </Field>
        <Field label="Nama repo data (privat)" required>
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
        <Field label="Nama perangkat (opsional)" hint="Dipakai di pesan commit, mis. Laptop Kantor.">
          <Input value={draft.deviceName} onChange={(e) => set('deviceName', e.target.value)} placeholder="Laptop Kantor" autoComplete="off" />
        </Field>
      </div>
      <Switch checked={draft.auto} onChange={(v) => set('auto', v)} label="Sinkron otomatis (setiap ada perubahan, tiap 1 menit, dan saat aplikasi dibuka)" />

      {repo && (
        <p className={cn('text-xs', repo.private && repo.canPush ? 'text-emerald-700' : 'text-red-700')}>
          {repo.fullName}: {repo.private ? 'privat' : 'PUBLIK — jangan dipakai untuk data ini'} · {repo.canPush ? 'token bisa menulis' : 'token TIDAK bisa menulis'}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={test} disabled={!ready || testing}>
          <PlugZap /> {testing ? 'Menguji…' : 'Uji koneksi'}
        </Button>
        <Button onClick={saveAndSync} disabled={!ready || status === 'syncing'}>
          {dirty ? <CloudUpload /> : <RefreshCw className={cn(status === 'syncing' && 'animate-spin')} />} {dirty ? 'Simpan & sinkronkan' : 'Sinkronkan sekarang'}
        </Button>
        {isConfigured(config) && (
          <Button
            variant="outline"
            onClick={() => {
              disconnect();
              setDraft({ ...useSyncStore.getState().config });
              toast.info('Sinkronisasi GitHub diputus di perangkat ini', 'Token dihapus dari perangkat ini. Data lokal & file di GitHub tidak dihapus.');
            }}
          >
            <Link2Off /> Putuskan
          </Button>
        )}
      </div>

      <details className="rounded-xl bg-ios-fill/60 px-3 py-2 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-slate-800">Cara menyiapkan (sekali saja)</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-4">
          <li>
            Buat repo baru yang <b>Private</b> di GitHub, mis. <code>drone_planning_data</code> (centang &quot;Add a README&quot;). Jangan pakai repo kode aplikasi: repo itu publik dan setiap simpan
            akan memicu deploy ulang.
          </li>
          <li>
            Buat token di GitHub › Settings › Developer settings › <b>Fine-grained tokens</b>: Repository access = <i>Only select repositories</i> → repo data saja; Permissions › Repository ›{' '}
            <b>Contents: Read and write</b>.
          </li>
          <li>Isi form di atas, klik &quot;Uji koneksi&quot;, lalu &quot;Simpan &amp; sinkronkan&quot;. Ulangi langkah 3 di setiap perangkat (boleh token yang sama).</li>
        </ol>
        <p className="mt-2">
          Bila dua perangkat mengubah data bersamaan, perubahan digabung per rencana/tim/koordinat/catatan (yang terbaru menang). Preferensi peta (basemap, tampilan statistik) tetap per perangkat.
          Jangan pernah menaruh token di file <code>.env</code> / variabel <code>VITE_*</code> karena nilainya ikut ke website publik.
        </p>
      </details>
    </div>
  );
}
