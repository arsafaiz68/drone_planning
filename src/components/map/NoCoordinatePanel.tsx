import type { CSSProperties } from 'react';
import { Check, CheckCheck, Crosshair, Eye, Loader2, MapPin, RotateCcw, Sparkles, Square, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Select } from '@/components/ui/primitives';
import { MarkerDot } from '@/components/readiness/StatusBadges';
import type { Derived } from '@/hooks/useDerived';
import type { SourceLocation } from '@/types';
import { useGeocodeStore, type GeocodeSuggestion } from '@/stores/geocodeStore';
import { usePlanningStore } from '@/stores/planningStore';
import { toast } from '@/stores/uiStore';
import type { GeocodeCandidate, GeocodeConfidence } from '@/services/geocodeService';
import { placementStatus } from '@/utils/filters';
import { cn } from '@/utils/cn';

const CONF_LABEL: Record<GeocodeConfidence, string> = { high: 'Keyakinan tinggi', medium: 'Keyakinan sedang', low: 'Keyakinan rendah' };
const CONF_VARIANT: Record<GeocodeConfidence, 'success' | 'warning' | 'danger'> = { high: 'success', medium: 'warning', low: 'danger' };

export interface PreviewPoint {
  lat: number;
  lon: number;
  label: string;
  locationId: string;
}

/** Panel "Lokasi tanpa koordinat" + deteksi otomatis (usulan yang perlu disetujui). */
export function NoCoordinatePanel({
  d,
  locations,
  className,
  style,
  preview,
  onPreview,
  onOpen,
  onInput,
  onPickOnMap,
  onClose,
}: {
  d: Derived;
  locations: SourceLocation[];
  className?: string;
  style?: CSSProperties;
  preview: PreviewPoint | null;
  onPreview: (p: PreviewPoint | null) => void;
  onOpen: (id: string) => void;
  onInput: (id: string) => void;
  onPickOnMap: (id: string) => void;
  onClose: () => void;
}) {
  const { suggestions, running, progress, run, cancel, choose, reject, remove } = useGeocodeStore();
  const setCoord = usePlanningStore((s) => s.setLocalCoordinate);

  const sugOf = (l: SourceLocation): GeocodeSuggestion | undefined => {
    const s = suggestions[l.id];
    return s && s.name === l.name ? s : undefined;
  };
  const candOf = (s: GeocodeSuggestion | undefined): GeocodeCandidate | undefined => (s?.status === 'found' ? s.candidates[s.selected] ?? s.candidates[0] : undefined);
  const unchecked = locations.filter((l) => !sugOf(l));
  const highConf = locations.filter((l) => candOf(sugOf(l))?.confidence === 'high');
  const foundCount = locations.filter((l) => candOf(sugOf(l))).length;

  const approve = (l: SourceLocation, c: GeocodeCandidate, quiet = false) => {
    setCoord(l.id, c.lat, c.lon, `Deteksi otomatis OSM Nominatim (disetujui): ${c.displayName}`);
    remove([l.id]);
    if (preview?.locationId === l.id) onPreview(null);
    if (!quiet) toast.success('Koordinat disetujui & disimpan lokal', `${l.name}: ${c.lat}, ${c.lon}`);
  };

  const approveAllHigh = () => {
    for (const l of highConf) approve(l, candOf(sugOf(l))!, true);
    toast.success(`${highConf.length} koordinat disetujui`, 'Hanya usulan berkeyakinan tinggi. Tersimpan di perangkat ini.');
  };

  return (
    <div className={cn('glass-strong animate-in flex flex-col overflow-hidden rounded-[24px]', className)} style={style}>
      <div className="flex items-center justify-between border-b border-ios-separator px-4 py-2.5">
        <p className="text-sm font-semibold text-navy-900">Lokasi tanpa koordinat ({locations.length})</p>
        <button onClick={onClose} className="press grid size-7 place-items-center rounded-full bg-ios-fill text-slate-500" aria-label="Tutup">
          <X className="size-4" />
        </button>
      </div>

      {/* Deteksi otomatis */}
      <div className="space-y-2 border-b border-ios-separator px-3 py-2.5">
        {running ? (
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <Loader2 className="size-4 shrink-0 animate-spin text-navy-700" />
            <span className="min-w-0 flex-1 truncate">
              Mencari {progress.done + 1}/{progress.total}: {progress.current}
            </span>
            <Button size="sm" variant="outline" onClick={cancel}>
              <Square /> Stop
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => void run(unchecked)} disabled={!unchecked.length} title="Cari koordinat lokasi yang belum dicek di OpenStreetMap">
              <Sparkles /> Deteksi otomatis{unchecked.length ? ` (${unchecked.length})` : ''}
            </Button>
            {highConf.length > 0 && (
              <Button size="sm" variant="outline" onClick={approveAllHigh} title="Setujui semua usulan berkeyakinan tinggi">
                <CheckCheck /> Setujui {highConf.length} keyakinan tinggi
              </Button>
            )}
          </div>
        )}
        <p className="text-[10px] leading-snug text-slate-500">
          Nama lokasi dicari di OpenStreetMap (Nominatim, © kontributor OSM), ±1 lokasi/detik. Hasilnya hanya <b>usulan</b> — klik <Eye className="inline size-3" /> untuk melihat
          titiknya di peta, lalu setujui. Koordinat tersimpan lokal setelah disetujui.
          {foundCount > 0 && ` ${foundCount} usulan menunggu persetujuan.`}
        </p>
      </div>

      <ul className="flex-1 divide-y divide-ios-separator overflow-y-auto">
        {locations.map((l) => {
          const s = sugOf(l);
          const c = candOf(s);
          const previewing = preview?.locationId === l.id;
          return (
            <li key={l.id} className={cn('px-3 py-2', previewing && 'bg-amber-50/60')}>
              <div className="flex items-start gap-2">
                <MarkerDot status={placementStatus(d, l.id)} className="mt-1" />
                <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(l.id)}>
                  <p className="truncate text-xs font-medium text-slate-800">{l.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{l.unitKerja}</p>
                  {l.coordinateIssue && <p className="text-[10px] text-amber-700">{l.coordinateIssue}</p>}
                </button>
                <Button size="icon-sm" variant="outline" onClick={() => onInput(l.id)} title="Input koordinat manual">
                  <MapPin />
                </Button>
                <Button size="icon-sm" variant="outline" onClick={() => onPickOnMap(l.id)} title="Pilih di peta">
                  <Crosshair />
                </Button>
              </div>

              {c && s && (
                <div className="mt-1.5 ml-4 space-y-1.5 rounded-xl bg-white/70 p-2 ring-1 ring-ios-separator">
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge variant={CONF_VARIANT[c.confidence]} className="text-[10px]">
                      {CONF_LABEL[c.confidence]}
                    </Badge>
                    {c.approximate && (
                      <Badge variant="muted" className="text-[10px]" title={`Tempatnya tidak ditemukan; hasil pencarian "${c.query}". Geser/pilih di peta bila perlu.`}>
                        Perkiraan area
                      </Badge>
                    )}
                    <span className="text-[10px] text-slate-500">
                      {c.osmClass}/{c.osmType} · skor {Math.round(c.score * 100)}%
                    </span>
                  </div>
                  {s.candidates.length > 1 ? (
                    <Select
                      className="h-auto py-1 text-[11px]"
                      value={String(s.selected)}
                      onChange={(e) => {
                        const i = Number(e.target.value);
                        choose(l.id, i);
                        const n = s.candidates[i];
                        if (previewing && n) onPreview({ lat: n.lat, lon: n.lon, label: l.name, locationId: l.id });
                      }}
                    >
                      {s.candidates.map((x, i) => (
                        <option key={i} value={i}>
                          {Math.round(x.score * 100)}% · {x.displayName}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <p className="line-clamp-2 text-[11px] text-slate-700" title={c.displayName}>
                      {c.displayName}
                    </p>
                  )}
                  <p className="text-[10px] text-slate-500 tabular-nums">
                    {c.lat}, {c.lon}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant={previewing ? 'default' : 'outline'} onClick={() => onPreview(previewing ? null : { lat: c.lat, lon: c.lon, label: l.name, locationId: l.id })}>
                      <Eye /> {previewing ? 'Sembunyikan' : 'Lihat'}
                    </Button>
                    <Button size="sm" onClick={() => approve(l, c)}>
                      <Check /> Setujui
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        reject(l.id);
                        if (previewing) onPreview(null);
                      }}
                    >
                      <X /> Tolak
                    </Button>
                  </div>
                </div>
              )}

              {s && s.status !== 'found' && (
                <div className="mt-1 ml-4 flex items-center gap-2 text-[10px] text-slate-500">
                  <span className="flex-1">
                    {s.status === 'not-found' && 'Tidak ditemukan di OpenStreetMap — gunakan input manual / pilih di peta.'}
                    {s.status === 'rejected' && 'Usulan ditolak.'}
                    {s.status === 'error' && <span className="text-red-700">Gagal: {s.error}</span>}
                  </span>
                  <button className="flex items-center gap-1 text-navy-700 hover:underline disabled:opacity-40" disabled={running} onClick={() => void run([l], { force: true })}>
                    <RotateCcw className="size-3" /> Cari ulang
                  </button>
                </div>
              )}
            </li>
          );
        })}
        {!locations.length && <li className="px-3 py-4 text-xs text-slate-500">Semua lokasi (sesuai filter) memiliki koordinat.</li>}
      </ul>
    </div>
  );
}
