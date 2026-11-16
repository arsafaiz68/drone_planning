import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, Eye, SlidersHorizontal } from 'lucide-react';
import { useDerived } from '@/hooks/useDerived';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Button } from '@/components/ui/button';
import { Badge, PageHeader } from '@/components/ui/primitives';
import { FilterPanel } from '@/components/map/MapOverlays';
import { CategoryBadge, MarkerDot, SourceReadinessBadge, StreamBadge } from '@/components/readiness/StatusBadges';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { useUiStore } from '@/stores/uiStore';
import { applyLocationFilters, countActiveFilters, EMPTY_FILTERS, placementStatus, type LocationFilters } from '@/utils/filters';
import type { SourceLocation } from '@/types';

export default function LocationsPage() {
  const d = useDerived();
  const navigate = useNavigate();
  const openPlanForm = useUiStore((s) => s.openPlanForm);
  const [filters, setFilters] = useState<LocationFilters>(EMPTY_FILTERS);
  const [showFilter, setShowFilter] = useState(true);
  const rows = useMemo(() => applyLocationFilters(d.idx.locations, filters, d), [d, filters]);

  const columns: Column<SourceLocation>[] = [
    {
      key: 'name',
      header: 'Lokasi',
      sortValue: (l) => l.name,
      cell: (l) => (
        <div className="min-w-[200px]">
          <p className="font-medium text-slate-900">{l.name}</p>
          <p className="text-xs text-slate-500">
            {l.sheetName} · baris {l.rowNumber}
            {l.isLikelyInvalid && <Badge variant="danger" className="ml-1">data tidak valid</Badge>}
            {l.qualityWarnings.some((w) => w.startsWith('Kemungkinan duplikat')) && <Badge variant="warning" className="ml-1">duplikat?</Badge>}
          </p>
        </div>
      ),
    },
    { key: 'unit', header: 'Unit Kerja / UPT', sortValue: (l) => l.unitKerja, cell: (l) => <span className="text-xs">{l.unitKerja || '-'}</span>, className: 'max-w-[220px]' },
    { key: 'status', header: 'Status lokasi', sortValue: (l) => l.statusLokasi, cell: (l) => <span className="text-xs">{l.statusLokasi || '-'}</span> },
    { key: 'ready', header: 'Kesiapan (sheet)', sortValue: (l) => l.readiness, cell: (l) => <SourceReadinessBadge value={l.readiness} raw={l.readinessRaw} /> },
    { key: 'eval', header: 'Evaluasi sumber', sortValue: (l) => d.sourceReadinessById.get(l.id)?.category ?? '', cell: (l) => <CategoryBadge category={d.sourceReadinessById.get(l.id)!.category} /> },
    {
      key: 'placement',
      header: 'Penempatan',
      sortValue: (l) => placementStatus(d, l.id),
      cell: (l) => {
        const st = d.stateById.get(l.id)!;
        return (
          <span className="flex items-center gap-1.5 text-xs">
            <MarkerDot status={placementStatus(d, l.id)} /> {st.placementLabel}
          </span>
        );
      },
    },
    { key: 'pilot', header: 'Pilot', sortValue: (l) => l.pilotCount ?? -1, cell: (l) => <span className="text-xs">{l.pilotCount ?? '-'} ({l.personnel.filter((p) => p.hasCertificate).length} SIDOPI)</span> },
    { key: 'vo', header: 'VO', sortValue: (l) => l.voCount, cell: (l) => l.voCount },
    { key: 'drone', header: 'Drone (layak/total)', sortValue: (l) => l.dronePool.airworthyUnits ?? -1, cell: (l) => `${l.dronePool.airworthyUnits ?? '-'} / ${l.dronePool.totalUnits ?? '-'}` },
    { key: 'stream', header: 'Streaming', sortValue: (l) => l.streamTest, cell: (l) => <StreamBadge value={l.streamTest} /> },
    {
      key: 'act',
      header: '',
      cell: (l) => (
        <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="outline" onClick={() => navigate(`/lokasi/${encodeURIComponent(l.id)}`)}>
            <Eye /> Detail
          </Button>
          <Button size="sm" variant="secondary" onClick={() => openPlanForm({ mode: 'create', locationId: l.id })} title="Rencanakan penempatan tim">
            <CalendarPlus />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Lokasi Pantauan"
        description="Seluruh data lokasi dari Google Spreadsheet (read-only). Data master tidak dapat diubah dari aplikasi."
        actions={
          <Button variant="outline" onClick={() => setShowFilter((v) => !v)}>
            <SlidersHorizontal /> Filter {countActiveFilters(filters) > 0 && `(${countActiveFilters(filters)})`}
          </Button>
        }
      />
      <SourceNotice />
      {d.source && d.source.duplicates.length > 0 && (
        <p className="mb-3 text-xs text-amber-800">
          {d.source.duplicates.length} grup kemungkinan duplikat terdeteksi (tidak digabung otomatis). Lihat detail di Pengaturan › Kualitas data.
        </p>
      )}
      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start">
        {showFilter && (
          <div className="lg:sticky lg:top-0">
            <FilterPanel filters={filters} onChange={setFilters} locations={d.idx.locations} resultCount={rows.length} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <DataTable rows={rows} columns={columns} rowKey={(l) => l.id} onRowClick={(l) => navigate(`/lokasi/${encodeURIComponent(l.id)}`)} empty="Tidak ada lokasi sesuai filter." />
        </div>
      </div>
    </div>
  );
}
