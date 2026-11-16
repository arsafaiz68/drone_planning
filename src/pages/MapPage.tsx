import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp, Crosshair, MapPin, X } from 'lucide-react';
import { DeploymentMap, type MapPoint } from '@/components/map/DeploymentMap';
import { FilterPanel, MapLegend, MapToolbar } from '@/components/map/MapOverlays';
import { StatCards } from '@/components/dashboard/StatCards';
import { ChartsPanel } from '@/components/dashboard/ChartsPanel';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { Sheet } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { MarkerDot } from '@/components/readiness/StatusBadges';
import { useDerived } from '@/hooks/useDerived';
import { useUiStore, toast } from '@/stores/uiStore';
import { usePlanningStore } from '@/stores/planningStore';
import { applyLocationFilters, countActiveFilters, EMPTY_FILTERS, placementStatus, type LocationFilters } from '@/utils/filters';
import type { MarkerStatus } from '@/types';
import { cn } from '@/utils/cn';
import { validateLatLon } from '@/utils/coordinates';

export default function MapPage() {
  const d = useDerived();
  const openDrawer = useUiStore((s) => s.openDrawer);
  const drawerId = useUiStore((s) => s.drawerLocationId);
  const openCoordinate = useUiStore((s) => s.openCoordinate);
  const pickFor = useUiStore((s) => s.pickCoordinateFor);
  const setPickFor = useUiStore((s) => s.setPickCoordinateFor);
  const setCoord = usePlanningStore((s) => s.setLocalCoordinate);
  const updatePreferences = usePlanningStore((s) => s.updatePreferences);
  const prefs = d.data.userPreferences;

  const [filters, setFilters] = useState<LocationFilters>(EMPTY_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [noCoordOpen, setNoCoordOpen] = useState(false);
  const [chartsOpen, setChartsOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [focus, setFocus] = useState<{ lat: number; lon: number; seq: number } | null>(null);

  const filtered = useMemo(() => applyLocationFilters(d.idx.locations, filters, d), [d, filters]);
  const points: MapPoint[] = useMemo(
    () =>
      filtered.flatMap((l) => {
        const c = d.coordById.get(l.id);
        if (!c) return [];
        const st = d.stateById.get(l.id)!;
        return [{ id: l.id, lat: c.lat, lon: c.lon, status: st.markerStatus, title: l.name, subtitle: `${l.unitKerja} · ${st.placementLabel}`, selected: l.id === drawerId, manual: c.source === 'manual' }];
      }),
    [filtered, d, drawerId],
  );
  const noCoord = filtered.filter((l) => !d.coordById.get(l.id));
  const counts = useMemo(() => {
    const c: Record<MarkerStatus, number> = { green: 0, yellow: 0, red: 0, blue: 0, gray: 0 };
    for (const l of filtered) {
      if (!d.coordById.get(l.id)) c.gray++;
      else c[d.stateById.get(l.id)!.markerStatus]++;
    }
    return c;
  }, [filtered, d]);

  const pickLoc = pickFor ? d.idx.locationById.get(pickFor) : undefined;

  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-0 z-0">
        <DeploymentMap
          points={points}
          basemap={prefs.basemap}
          onSelect={(id) => {
            openDrawer(id);
            const c = d.coordById.get(id);
            if (c) setFocus({ lat: c.lat, lon: c.lon, seq: Date.now() });
          }}
          pickActive={!!pickFor}
          onPick={(lat, lon) => {
            if (!pickFor) return;
            const err = validateLatLon(lat, lon);
            if (err) return toast.error('Koordinat tidak valid', err);
            setCoord(pickFor, lat, lon, 'Dipilih pada peta');
            toast.success('Koordinat tersimpan di perangkat ini', `${pickLoc?.name}: ${lat}, ${lon}`);
            setPickFor(null);
            openDrawer(pickFor);
          }}
          resetSignal={resetSignal}
          focus={focus}
        />
      </div>

      {/* Overlay atas: statistik + toolbar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] space-y-2 p-2.5 sm:p-3">
        {prefs.showStatCards && (
          <div className="pointer-events-auto">
            <StatCards stats={d.stats} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <MapToolbar
            basemap={prefs.basemap}
            onBasemap={(b) => updatePreferences({ basemap: b })}
            onReset={() => setResetSignal((n) => n + 1)}
            filterOpen={filterOpen}
            onToggleFilter={() => setFilterOpen((v) => !v)}
            activeFilters={countActiveFilters(filters)}
            onToggleNoCoord={() => setNoCoordOpen((v) => !v)}
            noCoordCount={noCoord.length}
          />
          <Button size="sm" variant="outline" className="pointer-events-auto" onClick={() => setChartsOpen(true)}>
            <BarChart3 /> Grafik
          </Button>
          <Button size="sm" variant="outline" className="pointer-events-auto" onClick={() => updatePreferences({ showStatCards: !prefs.showStatCards })}>
            {prefs.showStatCards ? <ChevronUp /> : <ChevronDown />} {prefs.showStatCards ? 'Sembunyikan' : 'Tampilkan'} statistik
          </Button>
        </div>
        {pickLoc && (
          <div className="glass pointer-events-auto flex max-w-xl items-center gap-2 rounded-full py-1.5 pr-1.5 pl-4 text-xs text-amber-900">
            <Crosshair className="size-4 shrink-0" />
            <span className="flex-1">
              Mode pilih koordinat: klik peta untuk menetapkan koordinat <b>{pickLoc.name}</b> (disimpan lokal).
            </span>
            <Button size="sm" variant="outline" onClick={() => setPickFor(null)}>
              Batal
            </Button>
          </div>
        )}
        <div className="pointer-events-auto max-w-xl">
          <SourceNotice compact />
        </div>
      </div>

      {/* Panel filter */}
      {filterOpen && (
        <div className={cn('pointer-events-none absolute bottom-24 left-2 z-[600] sm:left-3 lg:bottom-3', prefs.showStatCards ? 'top-[128px]' : 'top-[60px]')}>
          <FilterPanel filters={filters} onChange={setFilters} locations={d.idx.locations} onClose={() => setFilterOpen(false)} resultCount={filtered.length} />
        </div>
      )}

      {/* Panel lokasi tanpa koordinat */}
      {noCoordOpen && (
        <div className={cn('glass-strong animate-in absolute right-2 z-[600] flex w-[calc(100%-1rem)] flex-col overflow-hidden rounded-[24px] sm:right-3 sm:w-80', prefs.showStatCards ? 'top-[128px]' : 'top-[60px]')} style={{ maxHeight: 'calc(100% - 140px)' }}>
          <div className="flex items-center justify-between border-b border-ios-separator px-4 py-2.5">
            <p className="text-sm font-semibold text-navy-900">Lokasi tanpa koordinat ({noCoord.length})</p>
            <button onClick={() => setNoCoordOpen(false)} className="press grid size-7 place-items-center rounded-full bg-ios-fill text-slate-500" aria-label="Tutup">
              <X className="size-4" />
            </button>
          </div>
          <p className="px-3 pt-2 text-[11px] text-slate-500">Marker tidak ditampilkan tanpa koordinat valid. Koordinat tidak dikira-kira; input manual disimpan di Local Storage.</p>
          <ul className="flex-1 divide-y divide-ios-separator overflow-y-auto">
            {noCoord.map((l) => (
              <li key={l.id} className="flex items-start gap-2 px-3 py-2">
                <MarkerDot status={placementStatus(d, l.id)} className="mt-1" />
                <button className="min-w-0 flex-1 text-left" onClick={() => openDrawer(l.id)}>
                  <p className="truncate text-xs font-medium text-slate-800">{l.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{l.unitKerja}</p>
                  {l.coordinateIssue && <p className="text-[10px] text-amber-700">Format koordinat di teks LOT tidak dapat dipastikan</p>}
                </button>
                <Button size="icon-sm" variant="outline" onClick={() => openCoordinate(l.id)} title="Input koordinat">
                  <MapPin />
                </Button>
                <Button size="icon-sm" variant="outline" onClick={() => setPickFor(l.id)} title="Pilih di peta">
                  <Crosshair />
                </Button>
              </li>
            ))}
            {!noCoord.length && <li className="px-3 py-4 text-xs text-slate-500">Semua lokasi (sesuai filter) memiliki koordinat.</li>}
          </ul>
        </div>
      )}

      {/* Legenda */}
      <div className="pointer-events-none absolute bottom-24 left-2 z-[500] w-64 sm:left-3 lg:bottom-3">
        <MapLegend counts={counts} />
      </div>

      <Sheet open={chartsOpen} onClose={() => setChartsOpen(false)} title="Grafik ringkasan" subtitle="Dihitung dari data spreadsheet + perencanaan lokal" width="sm:w-[min(1100px,92vw)]">
        <div className="p-4">
          <ChartsPanel d={d} />
        </div>
      </Sheet>
    </div>
  );
}
