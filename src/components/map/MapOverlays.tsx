import { useState } from 'react';
import { ChevronDown, ChevronUp, Layers, MapPinOff, Maximize2, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/primitives';
import { MARKER_COLORS, MARKER_LABELS } from '@/constants';
import type { MarkerStatus, SourceLocation } from '@/types';
import { EMPTY_FILTERS, countActiveFilters, uniqueSorted, type LocationFilters } from '@/utils/filters';
import { cn } from '@/utils/cn';
import { READINESS_LABEL, STREAM_LABEL } from '@/services/normalizationService';
import { CATEGORY_LABEL, CATEGORY_ORDER, type LocationCategory } from '@/utils/locationCategory';

export function MapLegend({ counts }: { counts: Record<MarkerStatus, number> }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="glass pointer-events-auto rounded-[20px] text-xs">
      <button className="flex w-full items-center justify-between gap-3 px-4 py-2.5 font-semibold text-navy-900" onClick={() => setOpen((v) => !v)}>
        Legenda status penempatan {open ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
      </button>
      {open && (
        <ul className="space-y-1 px-4 pb-3">
          {(Object.keys(MARKER_LABELS) as MarkerStatus[]).map((s) => (
            <li key={s} className="flex items-center gap-2">
              <span className="size-3 rounded-full ring-2 ring-white shadow" style={{ background: MARKER_COLORS[s] }} />
              <span className="flex-1 text-slate-700">{MARKER_LABELS[s]}</span>
              <span className="font-semibold text-slate-900">{counts[s]}</span>
            </li>
          ))}
          <li className="pt-1 text-[10px] text-slate-500">Warna = status rencana lokal, bukan status kesiapan spreadsheet. Garis putus = koordinat manual.</li>
        </ul>
      )}
    </div>
  );
}

export function MapToolbar({
  basemap,
  onBasemap,
  onReset,
  filterOpen,
  onToggleFilter,
  activeFilters,
  onToggleNoCoord,
  noCoordCount,
}: {
  basemap: 'osm' | 'esri';
  onBasemap: (b: 'osm' | 'esri') => void;
  onReset: () => void;
  filterOpen: boolean;
  onToggleFilter: () => void;
  activeFilters: number;
  onToggleNoCoord: () => void;
  noCoordCount: number;
}) {
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
      <Button size="sm" variant={filterOpen ? 'default' : 'outline'} onClick={onToggleFilter}>
        <SlidersHorizontal /> Filter
        {activeFilters > 0 && <span className="rounded-full bg-ios-orange px-1.5 text-[10px] text-white">{activeFilters}</span>}
      </Button>
      <div className="glass-thin flex items-center gap-0.5 rounded-full p-0.5" role="group" aria-label="Basemap">
        <span className="grid place-items-center pr-1 pl-2 text-slate-500">
          <Layers className="size-4" />
        </span>
        {(['osm', 'esri'] as const).map((b) => (
          <button key={b} onClick={() => onBasemap(b)} className={cn('press rounded-full px-3 py-1.5 text-xs font-semibold', basemap === b ? 'bg-white text-slate-900 shadow-[0_3px_8px_-2px_rgb(0_0_0/0.18)]' : 'text-slate-600 hover:text-slate-900')}>
            {b === 'osm' ? 'OSM' : 'Satelit'}
          </button>
        ))}
      </div>
      <Button size="sm" variant="outline" onClick={onReset} title="Kembali ke cakupan seluruh Indonesia">
        <Maximize2 /> Indonesia
      </Button>
      <Button size="sm" variant="outline" onClick={onToggleNoCoord}>
        <MapPinOff /> Tanpa koordinat
        <span className="rounded-full bg-ios-fill px-1.5 text-[10px]">{noCoordCount}</span>
      </Button>
    </div>
  );
}

export function FilterPanel({
  filters,
  onChange,
  locations,
  onClose,
  resultCount,
}: {
  filters: LocationFilters;
  onChange: (f: LocationFilters) => void;
  locations: SourceLocation[];
  onClose?: () => void;
  resultCount: number;
}) {
  const set = <K extends keyof LocationFilters>(k: K, v: LocationFilters[K]) => onChange({ ...filters, [k]: v });
  const units = uniqueSorted(locations.map((l) => l.unitKerja));
  const provinces = uniqueSorted(locations.map((l) => l.provinsi));
  const statuses = uniqueSorted(locations.map((l) => l.statusLokasi || '(Tidak diisi)'));
  return (
    <div className="glass-strong animate-in pointer-events-auto flex max-h-full w-full flex-col overflow-hidden rounded-[24px] sm:w-72">
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
        <p className="text-sm font-semibold text-navy-900">Filter lokasi</p>
        <div className="flex items-center gap-1">
          <button className="text-xs text-navy-700 hover:underline disabled:opacity-40" disabled={!countActiveFilters(filters)} onClick={() => onChange(EMPTY_FILTERS)}>
            Reset
          </button>
          {onClose && (
            <button onClick={onClose} className="rounded p-1 hover:bg-slate-100" aria-label="Tutup filter">
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>
      <div className="space-y-2.5 overflow-y-auto p-3">
        <Field label="Cari nama lokasi">
          <Input value={filters.search} onChange={(e) => set('search', e.target.value)} placeholder="Nama lokasi / unit / koordinator" />
        </Field>
        <Field label="Jenis lokasi">
          <Select value={filters.category} onChange={(e) => set('category', e.target.value as LocationCategory | '')}>
            <option value="">Semua jenis</option>
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unit Kerja / UPT">
          <Select value={filters.unitKerja} onChange={(e) => set('unitKerja', e.target.value)}>
            <option value="">Semua unit</option>
            {units.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Provinsi" hint={provinces.length ? undefined : 'Kolom provinsi tidak tersedia di data sumber.'}>
          <Select value={filters.provinsi} onChange={(e) => set('provinsi', e.target.value)} disabled={!provinces.length}>
            <option value="">Semua provinsi</option>
            {provinces.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status lokasi">
          <Select value={filters.statusLokasi} onChange={(e) => set('statusLokasi', e.target.value)}>
            <option value="">Semua</option>
            {statuses.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Kesiapan operasional (spreadsheet)">
          <Select value={filters.readiness} onChange={(e) => set('readiness', e.target.value as LocationFilters['readiness'])}>
            <option value="">Semua</option>
            {Object.entries(READINESS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status penempatan (lokal)">
          <Select value={filters.placement} onChange={(e) => set('placement', e.target.value as LocationFilters['placement'])}>
            <option value="">Semua</option>
            <option value="has-team">Memiliki rencana aktif</option>
            <option value="no-team">Belum memiliki rencana aktif</option>
            <option value="green">Hijau — siap operasional</option>
            <option value="yellow">Kuning — masih ada kekurangan</option>
            <option value="blue">Biru — proses perencanaan</option>
            <option value="red">Merah — belum ada tim / belum siap</option>
            <option value="gray">Koordinat belum tersedia</option>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Pilot bersertifikat">
            <Select value={filters.certifiedPilot} onChange={(e) => set('certifiedPilot', e.target.value as LocationFilters['certifiedPilot'])}>
              <option value="">Semua</option>
              <option value="yes">Ada</option>
              <option value="no">Tidak ada</option>
            </Select>
          </Field>
          <Field label="Drone layak pakai">
            <Select value={filters.airworthyDrone} onChange={(e) => set('airworthyDrone', e.target.value as LocationFilters['airworthyDrone'])}>
              <option value="">Semua</option>
              <option value="yes">Ada</option>
              <option value="no">Tidak ada</option>
            </Select>
          </Field>
        </div>
        <Field label="Status live streaming">
          <Select value={filters.stream} onChange={(e) => set('stream', e.target.value as LocationFilters['stream'])}>
            <option value="">Semua</option>
            {Object.entries(STREAM_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">{resultCount} lokasi sesuai filter</div>
    </div>
  );
}
