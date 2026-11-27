import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp, Crosshair } from 'lucide-react';
import { DeploymentMap, type MapPoint } from '@/components/map/DeploymentMap';
import { FilterPanel, MapLegend, MapToolbar } from '@/components/map/MapOverlays';
import { CategoryRecap } from '@/components/map/CategoryRecap';
import { NoCoordinatePanel, type PreviewPoint } from '@/components/map/NoCoordinatePanel';
import { StatCards } from '@/components/dashboard/StatCards';
import { ChartsPanel } from '@/components/dashboard/ChartsPanel';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { Sheet } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { useDerived } from '@/hooks/useDerived';
import { useUiStore, toast } from '@/stores/uiStore';
import { usePlanningStore } from '@/stores/planningStore';
import { applyLocationFilters, countActiveFilters, EMPTY_FILTERS, type LocationFilters } from '@/utils/filters';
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

  const [preview, setPreview] = useState<PreviewPoint | null>(null);

  const filtered = useMemo(() => applyLocationFilters(d.idx.locations, filters, d), [d, filters]);
  // basis rekap per jenis: semua filter lain tetap berlaku, filter jenis diabaikan
  const filteredAnyCategory = useMemo(() => applyLocationFilters(d.idx.locations, { ...filters, category: '' }, d), [d, filters]);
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
          preview={preview}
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

      {/* Panel lokasi tanpa koordinat + deteksi otomatis */}
      {noCoordOpen && (
        <NoCoordinatePanel
          d={d}
          locations={noCoord}
          className={cn('absolute right-2 z-[600] w-[calc(100%-1rem)] sm:right-3 sm:w-96', prefs.showStatCards ? 'top-[128px]' : 'top-[60px]')}
          style={{ maxHeight: 'calc(100% - 140px)' }}
          preview={preview}
          onPreview={(p) => {
            setPreview(p);
            if (p) setFocus({ lat: p.lat, lon: p.lon, seq: Date.now() });
          }}
          onOpen={openDrawer}
          onInput={openCoordinate}
          onPickOnMap={setPickFor}
          onClose={() => {
            setNoCoordOpen(false);
            setPreview(null);
          }}
        />
      )}

      {/* Rekap jenis lokasi + legenda */}
      <div className="pointer-events-none absolute bottom-24 left-2 z-[500] flex w-72 flex-col gap-2 sm:left-3 lg:bottom-3">
        <CategoryRecap d={d} locations={filteredAnyCategory} active={filters.category} onSelect={(c) => setFilters((f) => ({ ...f, category: c }))} />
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
