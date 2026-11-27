import type { Derived } from '@/hooks/useDerived';
import type { MarkerStatus, SourceLocation, SourceReadiness, StreamTestStatus } from '@/types';
import { nameKey } from './text';
import { classifyLocation, type LocationCategory } from './locationCategory';

export interface LocationFilters {
  search: string;
  unitKerja: string;
  provinsi: string;
  statusLokasi: string;
  readiness: '' | SourceReadiness;
  placement: '' | MarkerStatus | 'no-team' | 'has-team';
  certifiedPilot: '' | 'yes' | 'no';
  airworthyDrone: '' | 'yes' | 'no';
  stream: '' | StreamTestStatus;
  category: '' | LocationCategory;
}

export const EMPTY_FILTERS: LocationFilters = {
  search: '',
  unitKerja: '',
  provinsi: '',
  statusLokasi: '',
  readiness: '',
  placement: '',
  certifiedPilot: '',
  airworthyDrone: '',
  stream: '',
  category: '',
};

export function countActiveFilters(f: LocationFilters): number {
  return Object.values(f).filter((v) => v !== '').length;
}

/** Status penempatan untuk filter, tanpa memperhitungkan ketersediaan koordinat. */
export function placementStatus(d: Derived, locId: string): MarkerStatus {
  const st = d.stateById.get(locId);
  if (!st) return 'red';
  if (st.markerStatus !== 'gray') return st.markerStatus;
  // marker abu-abu karena koordinat; hitung status penempatan sebenarnya
  if (st.activePlans.some((p) => p.status === 'Ready' || p.status === 'Deployed')) {
    return st.planReadiness?.category === 'Ready' ? 'green' : st.planReadiness?.category === 'Partially Ready' ? 'yellow' : 'red';
  }
  if (st.activePlans.length) return 'blue';
  return 'red';
}

export function applyLocationFilters(locs: SourceLocation[], f: LocationFilters, d: Derived): SourceLocation[] {
  const q = nameKey(f.search);
  return locs.filter((l) => {
    if (q && !nameKey(`${l.name} ${l.unitKerja} ${l.subLocations.join(' ')} ${l.koordinatorName}`).includes(q)) return false;
    if (f.unitKerja && l.unitKerja !== f.unitKerja) return false;
    if (f.category && classifyLocation(l) !== f.category) return false;
    if (f.provinsi && l.provinsi !== f.provinsi) return false;
    if (f.statusLokasi && (l.statusLokasi || '(Tidak diisi)') !== f.statusLokasi) return false;
    if (f.readiness && l.readiness !== f.readiness) return false;
    if (f.stream && l.streamTest !== f.stream) return false;
    if (f.certifiedPilot) {
      const has = l.personnel.some((p) => p.hasCertificate);
      if ((f.certifiedPilot === 'yes') !== has) return false;
    }
    if (f.airworthyDrone) {
      const has = (l.dronePool.airworthyUnits ?? 0) > 0;
      if ((f.airworthyDrone === 'yes') !== has) return false;
    }
    if (f.placement) {
      const st = d.stateById.get(l.id);
      const hasActive = !!st?.activePlans.length;
      if (f.placement === 'no-team' && hasActive) return false;
      if (f.placement === 'has-team' && !hasActive) return false;
      if (f.placement === 'gray' && d.coordById.get(l.id)) return false;
      if (['green', 'yellow', 'red', 'blue'].includes(f.placement) && placementStatus(d, l.id) !== f.placement) return false;
    }
    return true;
  });
}

export function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
}
