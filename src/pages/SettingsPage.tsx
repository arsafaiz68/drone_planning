import { useRef, useState, type ReactNode } from 'react';
import { Download, FileUp, RefreshCw, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useDerived } from '@/hooks/useDerived';
import { usePlanningStore } from '@/stores/planningStore';
import { useSourceStore } from '@/stores/sourceStore';
import { toast, useUiStore } from '@/stores/uiStore';
import { Button } from '@/components/ui/button';
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, PageHeader, Progress, Select, Switch } from '@/components/ui/primitives';
import { buildPlanningExport, formatBytes, getStorageUsage, parsePlanningImport } from '@/services/localStorageService';
import { downloadCsv, downloadJson, stamp } from '@/services/exportService';
import { resolveApiConfig, isApiConfigured } from '@/services/spreadsheetApi';
import { DEFAULT_READINESS_RULES, ENV, STORAGE_NAMESPACE } from '@/constants';
import type { ReadinessRuleConfig, Severity } from '@/types';
import { validateLatLon } from '@/utils/coordinates';
import { formatDateTime } from '@/utils/text';
import { GithubSyncSettings } from '@/components/layout/GithubSyncSettings';
import { useSyncStore } from '@/stores/syncStore';

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

const SEVERITY_LABEL: Record<Severity, string> = { ok: 'Tidak dinilai (OK)', warn: 'Perhatian (Partially Ready)', fail: 'Kritis (Not Ready)' };

const RULE_FIELDS: { key: keyof ReadinessRuleConfig; label: string }[] = [
  { key: 'noCertifiedPilot', label: 'Tidak ada pilot dengan nomor SIDOPI' },
  { key: 'noVo', label: 'Tidak ada VO' },
  { key: 'takeoffNeedsSterilization', label: 'Titik take-off perlu sterilisasi/pengamanan' },
  { key: 'vlosPartial', label: 'VLOS sebagian terhalang' },
  { key: 'streamIssue', label: 'Uji streaming masih ada kendala' },
  { key: 'streamNotTested', label: 'Streaming belum diuji' },
  { key: 'streamCannot', label: 'Tidak dapat live streaming' },
  { key: 'coordinationInProgress', label: 'Koordinasi sedang dalam proses' },
  { key: 'coordinationNotDone', label: 'Koordinasi belum dilakukan' },
  { key: 'restrictedAreaPresent', label: 'Ada restricted area terdekat' },
  { key: 'unknownValue', label: 'Nilai tidak diisi / tidak dikenali' },
];

/** Parse CSV sederhana (koma/titik koma, mendukung tanda kutip). */
function parseCsv(text: string): string[][] {
  const delim = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.map((r) => r.map((x) => x.replace(/^﻿/, '').trim())).filter((r) => r.some(Boolean));
}

export default function SettingsPage() {
  const d = useDerived();
  const prefs = d.data.userPreferences;
  const updatePreferences = usePlanningStore((s) => s.updatePreferences);
  const replaceAll = usePlanningStore((s) => s.replaceAll);
  const mergeImport = usePlanningStore((s) => s.mergeImport);
  const resetAll = usePlanningStore((s) => s.resetAll);
  const importCoordinates = usePlanningStore((s) => s.importCoordinates);
  const lastSavedAt = usePlanningStore((s) => s.lastSavedAt);
  const saveError = usePlanningStore((s) => s.saveError);
  const confirm = useUiStore((s) => s.confirm);
  const src = useSourceStore();
  const [url, setUrl] = useState(prefs.apiUrlOverride);
  const [sheets, setSheets] = useState(prefs.sheetNames);
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const jsonRef = useRef<HTMLInputElement>(null);
  const coordRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const usage = getStorageUsage();
  const cfg = resolveApiConfig(prefs.apiUrlOverride, prefs.sheetNames);
  const rules = prefs.readinessRules;
  const setRule = <K extends keyof ReadinessRuleConfig>(k: K, v: ReadinessRuleConfig[K]) => updatePreferences({ readinessRules: { ...rules, [k]: v } });

  const saveApi = async () => {
    const u = url.trim();
    if (u && !/^https:\/\//.test(u)) return toast.error('URL harus diawali https://');
    updatePreferences({ apiUrlOverride: u, sheetNames: sheets.trim() });
    const ok = await src.refresh(u, sheets.trim());
    if (ok) toast.success('Terhubung ke API', 'Data spreadsheet berhasil dimuat.');
    else toast.error('Gagal memuat dari API', useSourceStore.getState().error ?? undefined);
  };

  const onImportJson = async (file: File) => {
    try {
      const { data, issues } = parsePlanningImport(await file.text());
      if (importMode === 'replace') {
        const ok = await confirm({
          title: 'Ganti seluruh data perencanaan?',
          description: `Data lokal saat ini (${d.data.deploymentPlans.length} rencana, ${d.data.localTeams.length} tim) akan diganti dengan isi file (${data.deploymentPlans.length} rencana, ${data.localTeams.length} tim).\nDisarankan export cadangan terlebih dahulu.`,
          confirmLabel: 'Ganti data',
          destructive: true,
        });
        if (!ok) return;
        replaceAll(data);
        toast.success('Perencanaan dipulihkan dari file', issues.length ? issues.slice(0, 2).join(' ') : undefined);
      } else {
        const r = mergeImport(data);
        toast.success('Data digabungkan', `${r.plans} rencana & ${r.teams} tim baru ditambahkan (ID yang sudah ada dilewati).`);
      }
    } catch (e) {
      toast.error('Import gagal', (e as Error).message);
    }
  };

  const onImportCoords = async (file: File) => {
    const rows = parseCsv(await file.text());
    if (rows.length < 2) return toast.error('CSV kosong');
    const header = rows[0].map((h) => h.toLowerCase());
    const iId = header.findIndex((h) => h === 'id lokal' || h === 'id_lokal' || h === 'id');
    const iRow = header.findIndex((h) => h === 'baris sumber' || h === 'baris' || h === 'row');
    const iSheet = header.findIndex((h) => h === 'worksheet' || h === 'sheet');
    const iLat = header.findIndex((h) => ['latitude', 'lat', 'lintang'].includes(h));
    const iLon = header.findIndex((h) => ['longitude', 'lon', 'lng', 'bujur'].includes(h));
    if (iLat < 0 || iLon < 0 || (iId < 0 && iRow < 0)) return toast.error('Kolom CSV tidak lengkap', 'Butuh kolom "ID Lokal" (atau "Baris Sumber"), "Latitude", dan "Longitude".');
    const items: { locationId: string; lat: number; lon: number; note: string }[] = [];
    const errors: string[] = [];
    rows.slice(1).forEach((r, i) => {
      const latS = r[iLat];
      const lonS = r[iLon];
      if (!latS && !lonS) return;
      let loc = iId >= 0 ? d.idx.locationById.get(r[iId]) : undefined;
      if (!loc && iRow >= 0) loc = d.idx.locations.find((l) => String(l.rowNumber) === r[iRow] && (iSheet < 0 || !r[iSheet] || l.sheetName === r[iSheet]));
      if (!loc) return errors.push(`Baris CSV ${i + 2}: lokasi tidak ditemukan.`);
      const lat = Number(latS.replace(',', '.'));
      const lon = Number(lonS.replace(',', '.'));
      const err = validateLatLon(lat, lon);
      if (err) return errors.push(`Baris CSV ${i + 2}: ${err}`);
      items.push({ locationId: loc.id, lat, lon, note: 'Import CSV' });
    });
    if (items.length) importCoordinates(items);
    toast[errors.length ? 'warning' : 'success'](`${items.length} koordinat diimport (lokal)`, errors.slice(0, 3).join(' '));
  };

  const coordTemplate = () =>
    downloadCsv(
      d.idx.locations.map((l) => {
        const c = d.coordById.get(l.id);
        return {
          'ID Lokal': l.id,
          Worksheet: l.sheetName,
          'Baris Sumber': l.rowNumber,
          'Unit Kerja / UPT': l.unitKerja,
          'Nama Lokasi': l.name,
          Latitude: c?.lat ?? '',
          Longitude: c?.lon ?? '',
          'Sumber Koordinat Saat Ini': c ? c.source : '',
          'Deskripsi LOT (asli)': l.lotDescription,
        };
      }),
      `template-koordinat-${stamp()}.csv`,
    );

  return (
    <div className="space-y-4">
      <PageHeader title="Pengaturan" description="Konfigurasi API, data perencanaan lokal, koordinat, aturan kesiapan, dan kualitas data." />
      <div className="grid gap-4 xl:grid-cols-2">
        <Section
          title="Koneksi Google Apps Script (read-only)"
          description="Aplikasi hanya melakukan HTTP GET. Tidak ada fungsi yang menulis ke spreadsheet."
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span>Status:</span>
            <Badge variant={src.connection === 'online' ? 'success' : src.connection === 'offline' ? 'danger' : 'muted'}>{src.connection}</Badge>
            <span className="text-slate-500">Sinkron terakhir: {formatDateTime(src.lastSync)}</span>
            {src.originLabel && <span className="text-slate-500">· {src.originLabel}</span>}
          </div>
          <p className="text-xs text-slate-600">
            URL dari environment (<code>VITE_APPS_SCRIPT_URL</code>): {ENV.apiUrl ? <code className="break-all">{ENV.apiUrl}</code> : <b>belum diatur</b>}
          </p>
          <Field label="URL Web App (override lokal)" hint="Kosongkan untuk memakai VITE_APPS_SCRIPT_URL. Disimpan di Local Storage perangkat ini.">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" />
          </Field>
          <Field label="Nama worksheet (opsional, pisahkan koma)" hint='Kosong = semua worksheet. Data saat ini berada di "Form Responses 1".'>
            <Input value={sheets} onChange={(e) => setSheets(e.target.value)} placeholder="Form Responses 1" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button onClick={saveApi} disabled={src.loading}>
              <RefreshCw className={src.loading ? 'animate-spin' : ''} /> Simpan & uji koneksi
            </Button>
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <FileUp /> Muat sumber dari file
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                src.clearCache();
                toast.info('Cache data sumber dihapus');
              }}
            >
              Hapus cache sumber
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv,.json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) {
                  try {
                    await src.loadFile(f);
                    toast.success('Sumber dimuat dari file', f.name);
                  } catch (err) {
                    toast.error('Gagal', (err as Error).message);
                  }
                }
              }}
            />
          </div>
          {!isApiConfigured(cfg) && <Alert tone="info">API belum dikonfigurasi. Aplikasi tidak mengasumsikan URL API tersedia.</Alert>}
          {src.error && <Alert tone="danger">{src.error}</Alert>}
          <Alert tone="warning" title="Konsekuensi akses Web App">
            <p>
              Agar browser dapat membaca API tanpa login, Web App harus di-deploy dengan <i>Execute as: Me</i> dan <i>Who has access: Anyone</i>. Artinya siapa pun yang mengetahui URL dapat membaca seluruh isi worksheet yang diekspos (termasuk nama dan nomor WA personel). Batasi worksheet lewat konfigurasi <code>SHEET_NAMES</code>, gunakan <code>API_KEY</code> (hanya penghalang ringan karena ikut tersimpan di bundle frontend), dan jangan menyebarkan URL. Untuk akses terbatas domain organisasi, pilih <i>Anyone within [domain]</i> — namun permintaan lintas origin dari browser biasanya gagal karena memerlukan login Google.
            </p>
          </Alert>
        </Section>

        <Section
          title="Sinkronisasi data perencanaan (banyak perangkat)"
          description="Data perencanaan disimpan ke satu file JSON di GitHub sehingga bisa dibuka & diubah dari banyak perangkat tanpa export/import JSON. Spreadsheet sumber tetap read-only."
        >
          <GithubSyncSettings />
        </Section>

        <Section title="Data perencanaan lokal" description={`Namespace Local Storage: ${STORAGE_NAMESPACE}. Tanpa sinkronisasi GitHub, data hanya tersedia di browser & perangkat ini.`}>
          <div className="text-xs text-slate-600">
            <p>
              {d.data.deploymentPlans.length} rencana · {d.data.localTeams.length} tim · {Object.keys(d.data.localCoordinates).length} koordinat manual · {Object.keys(d.data.localNotes).length} catatan
            </p>
            <p>
              Dibuat {formatDateTime(d.data.createdAt)} · Autosave terakhir {formatDateTime(lastSavedAt)} · Skema v{d.data.version}
            </p>
          </div>
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span>Penggunaan Local Storage (perkiraan)</span>
              <span>
                {formatBytes(usage.totalBytes)} / ~{formatBytes(usage.limitBytes)}
              </span>
            </div>
            <Progress value={usage.ratio * 100} tone={usage.nearLimit ? 'red' : 'navy'} />
            <p className="mt-1 text-[11px] text-slate-500">
              Perencanaan {formatBytes(usage.planningBytes)} · cache sumber {formatBytes(usage.cacheBytes)}
            </p>
          </div>
          {saveError && <Alert tone="danger">{saveError}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => downloadJson(buildPlanningExport(d.data), `perencanaan-drone-${stamp()}.json`)}>
              <Download /> Export JSON
            </Button>
            <Select value={importMode} onChange={(e) => setImportMode(e.target.value as typeof importMode)} className="w-auto">
              <option value="replace">Import: ganti semua</option>
              <option value="merge">Import: gabungkan</option>
            </Select>
            <Button variant="outline" onClick={() => jsonRef.current?.click()}>
              <Upload /> Import JSON
            </Button>
            <input
              ref={jsonRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void onImportJson(f);
              }}
            />
            <Button
              variant="ghost"
              className="text-red-600"
              onClick={async () => {
                const ok = await confirm({
                  title: 'Hapus seluruh data perencanaan lokal?',
                  description:
                    !['off', 'unavailable'].includes(useSyncStore.getState().status)
                      ? 'Sinkronisasi AKTIF: semua rencana, tim, koordinat manual, dan catatan juga akan terhapus dari data bersama di GitHub — untuk SEMUA pengguna & perangkat. Untuk hanya berhenti sinkron di perangkat ini, pilih mode "Hanya lokal" di bagian Sinkronisasi. Spreadsheet tidak terpengaruh.'
                      : 'Semua rencana, tim, koordinat manual, catatan, dan preferensi di perangkat ini akan dihapus. Spreadsheet tidak terpengaruh.',
                  confirmLabel: 'Hapus semua',
                  destructive: true,
                });
                if (ok) {
                  resetAll();
                  toast.success('Data perencanaan lokal dikosongkan');
                }
              }}
            >
              <Trash2 /> Reset data lokal
            </Button>
          </div>
        </Section>

        <Section title="Lokasi multi-tempat" description="Satu kantor/UPT kadang mengisi beberapa tempat dalam satu baris, mis. KSOP Banten: Pelabuhan Ciwandan, Pelabuhan BBJ.">
          <Switch
            checked={prefs.splitMultiLocationRows}
            onChange={(v) => updatePreferences({ splitMultiLocationRows: v })}
            label="Pisahkan otomatis menjadi lokasi terpisah (tim & drone tetap satu, dipakai bersama)"
          />
          <p className="text-xs text-slate-500">
            Nama lokasi dipisah pada titik koma / baris baru, atau pada koma, &quot;dan&quot;, &quot;&amp;&quot; yang diikuti kata tempat (Pelabuhan, Terminal, Stasiun, Bandara, Dermaga, Rest Area, Gerbang Tol, KM, dll.).
            Tiap lokasi punya marker, koordinat, dan rencana penempatan sendiri; jadwal tim yang sama di dua lokasi tetap dicek bentrok. Saat ini{' '}
            {new Set(d.idx.locations.filter((l) => l.partCount > 1).map((l) => l.rowGroupId)).size} baris dipisah menjadi{' '}
            {d.idx.locations.filter((l) => l.partCount > 1).length} lokasi. Bila opsi ini dimatikan, rencana/koordinat pada lokasi pecahan ke-2 dst. tidak lagi terhubung.
          </p>
        </Section>

        <Section title="Koordinat lokasi" description="Spreadsheet tidak memiliki kolom koordinat. Koordinat tidak pernah dikira-kira.">
          <Switch
            checked={prefs.useLotTextCoordinates}
            onChange={(v) => updatePreferences({ useLotTextCoordinates: v })}
            label="Gunakan koordinat yang tertulis eksplisit di kolom Deskripsi Titik LOT"
          />
          <p className="text-xs text-slate-500">
            Hanya pasangan angka desimal (mis. -8.142966, 114.400149) atau format derajat-menit-detik dengan arah (5° 52′ 14″ S, 105° 45′ 16″ E) di dalam wilayah Indonesia yang dibaca. Format ambigu (tanpa titik desimal, Plus Code) diabaikan dan ditandai. Saat ini{' '}
            {d.idx.locations.filter((l) => l.sourceCoordinate).length} dari {d.idx.locations.length} lokasi memiliki koordinat sumber; {Object.keys(d.data.localCoordinates).length} koordinat manual.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={coordTemplate} disabled={!d.idx.locations.length}>
              <Download /> Template/Export koordinat (CSV)
            </Button>
            <Button variant="outline" onClick={() => coordRef.current?.click()} disabled={!d.idx.locations.length}>
              <Upload /> Import koordinat (CSV)
            </Button>
            <input
              ref={coordRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void onImportCoords(f);
              }}
            />
          </div>
        </Section>

        <Section title="Penempatan multi-tim">
          <Switch checked={prefs.allowMultiTeamGlobal} onChange={(v) => updatePreferences({ allowMultiTeamGlobal: v })} label="Izinkan lebih dari satu rencana aktif per lokasi (semua lokasi)" />
          <p className="text-xs text-slate-500">
            Default: satu lokasi memiliki satu rencana penempatan utama. Opsi per lokasi dapat diaktifkan di form penempatan ({prefs.multiTeamLocationIds.length} lokasi diizinkan multi-tim).
          </p>
        </Section>

        <Section title="Aturan evaluasi kesiapan (dapat disesuaikan)" description="Bukan standar teknis penerbangan — sesuaikan dengan ketentuan instansi Anda.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Minimum baterai siap pakai">
              <Input type="number" min={0} value={rules.minBatteries} onChange={(e) => setRule('minBatteries', Math.max(0, Number(e.target.value) || 0))} />
            </Field>
            <Field label="Minimum upload (Mbps)" hint="Kosong = tidak dinilai dari angka.">
              <Input
                type="number"
                min={0}
                value={rules.minUploadMbps ?? ''}
                onChange={(e) => setRule('minUploadMbps', e.target.value === '' ? null : Math.max(0, Number(e.target.value)))}
              />
            </Field>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {RULE_FIELDS.map((r) => (
              <Field key={r.key} label={r.label}>
                <Select value={rules[r.key] as Severity} onChange={(e) => setRule(r.key, e.target.value as never)}>
                  {(Object.keys(SEVERITY_LABEL) as Severity[]).map((s) => (
                    <option key={s} value={s}>
                      {SEVERITY_LABEL[s]}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
          </div>
          <div className="space-y-2">
            <Switch checked={rules.planRequiresVo} onChange={(v) => setRule('planRequiresVo', v)} label="Rencana wajib memiliki VO agar Ready" />
            <Switch checked={rules.planRequiresCertifiedPilot} onChange={(v) => setRule('planRequiresCertifiedPilot', v)} label="Rencana wajib memiliki pilot dengan nomor SIDOPI agar Ready" />
          </div>
          <Button variant="ghost" onClick={() => updatePreferences({ readinessRules: DEFAULT_READINESS_RULES })}>
            <RotateCcw /> Kembalikan aturan default
          </Button>
        </Section>
      </div>

      <Section title="Kualitas data & pemetaan kolom" description="Hasil normalisasi data sumber. Data asli tidak diubah atau dihapus.">
        {!d.source ? (
          <p className="text-sm text-slate-500">Data sumber belum dimuat.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-semibold">Worksheet: {d.source.sheetNames.join(', ')}</p>
              <div className="max-h-80 overflow-y-auto rounded-2xl border border-ios-separator bg-white/40">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-white/90 text-left backdrop-blur">
                    <tr>
                      <th className="px-2 py-1">Field aplikasi</th>
                      <th className="px-2 py-1">Header spreadsheet</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.source.columnMapping.map((m) => (
                      <tr key={m.field} className="border-t border-slate-100">
                        <td className="px-2 py-1">{m.label}</td>
                        <td className="px-2 py-1">{m.matchedHeader ?? <span className="text-slate-400">tidak ditemukan</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {d.source.unmappedHeaders.length > 0 && <p className="mt-1 text-[11px] text-slate-500">Header tidak dipetakan (tetap ditampilkan di Data asli): {d.source.unmappedHeaders.join('; ')}</p>}
            </div>
            <div className="space-y-2">
              {d.source.warnings.map((w, i) => (
                <Alert key={i} tone="warning">
                  {w}
                </Alert>
              ))}
              <p className="text-xs font-semibold">Kemungkinan duplikat ({d.source.duplicates.length}) — tidak digabung otomatis</p>
              <ul className="space-y-1 text-xs">
                {d.source.duplicates.map((g) => (
                  <li key={g.key} className="rounded-xl bg-amber-50/70 p-2.5">
                    <p className="text-amber-900">{g.reason}</p>
                    <p className="text-slate-600">
                      {g.locationIds
                        .map((id) => {
                          const l = d.idx.locationById.get(id);
                          return l ? `baris ${l.rowNumber}: ${l.name}` : id;
                        })
                        .join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-xs font-semibold">Baris kemungkinan tidak valid</p>
              <ul className="text-xs text-slate-600">
                {d.idx.locations.filter((l) => l.isLikelyInvalid).map((l) => (
                  <li key={l.id}>
                    Baris {l.rowNumber} ({l.unitKerja}): {l.qualityWarnings[0]}
                  </li>
                ))}
                {!d.idx.locations.some((l) => l.isLikelyInvalid) && <li>Tidak ada.</li>}
              </ul>
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}
