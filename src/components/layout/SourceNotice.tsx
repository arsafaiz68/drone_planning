import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { FileUp, RefreshCw, Settings } from 'lucide-react';
import { useSourceStore } from '@/stores/sourceStore';
import { usePlanningStore } from '@/stores/planningStore';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/primitives';
import { toast } from '@/stores/uiStore';

/** Ditampilkan bila data sumber belum tersedia / API gagal. */
export function SourceNotice({ compact }: { compact?: boolean }) {
  const response = useSourceStore((s) => s.response);
  const error = useSourceStore((s) => s.error);
  const loading = useSourceStore((s) => s.loading);
  const connection = useSourceStore((s) => s.connection);
  const refresh = useSourceStore((s) => s.refresh);
  const loadFile = useSourceStore((s) => s.loadFile);
  const prefs = usePlanningStore((s) => s.data.userPreferences);
  const fileRef = useRef<HTMLInputElement>(null);

  if (response && !error) return null;
  const notConfigured = connection === 'not-configured';
  return (
    <Alert tone={response ? 'warning' : notConfigured ? 'info' : 'danger'} title={notConfigured ? 'API Google Apps Script belum dikonfigurasi' : response ? 'Data sumber dari cache' : 'Data sumber belum tersedia'} className={compact ? '' : 'max-w-2xl'}>
      <p>{error ?? 'Memuat data…'}</p>
      {notConfigured && !compact && (
        <p>
          Isi <code>VITE_APPS_SCRIPT_URL</code> pada file <code>.env</code> / environment variable hosting, atau masukkan URL Web App di halaman Pengaturan. Untuk pengujian, Anda dapat memuat file Excel/CSV/JSON secara lokal (tidak diunggah ke mana pun).
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {!notConfigured && (
          <Button size="sm" variant="outline" disabled={loading} onClick={() => refresh(prefs.apiUrlOverride, prefs.sheetNames)}>
            <RefreshCw className={loading ? 'animate-spin' : ''} /> Coba lagi
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
          <FileUp /> Muat file .xlsx / .json
        </Button>
        <Link to="/pengaturan">
          <Button size="sm" variant="ghost">
            <Settings /> Pengaturan API
          </Button>
        </Link>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv,.json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              await loadFile(f);
              toast.success('Data sumber dimuat dari file', f.name);
            } catch (err) {
              toast.error('Gagal membaca file', (err as Error).message);
            }
          }}
        />
      </div>
    </Alert>
  );
}
