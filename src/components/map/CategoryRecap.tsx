import { useMemo, useState } from 'react';
import { Bus, ChevronDown, ChevronUp, Coffee, MapPin, Plane, Route, Ship, Signpost, TrainFront, type LucideIcon } from 'lucide-react';
import type { Derived } from '@/hooks/useDerived';
import type { SourceLocation } from '@/types';
import { CATEGORY_LABEL, CATEGORY_ORDER, classifyLocation, type LocationCategory } from '@/utils/locationCategory';
import { cn } from '@/utils/cn';

export const CATEGORY_ICON: Record<LocationCategory, LucideIcon> = {
  pelabuhan: Ship,
  bandara: Plane,
  stasiun: TrainFront,
  terminal: Bus,
  rest_area: Coffee,
  jalan_tol: Route,
  jalan_arteri: Signpost,
  lainnya: MapPin,
};

interface Row {
  cat: LocationCategory;
  lokasi: number;
  tanpaKoordinat: number;
  drone: number;
  aktif: number;
  siap: number;
}

/** Rekap lokasi per jenis (pelabuhan, bandara, ...). Klik baris untuk memfilter peta. */
export function CategoryRecap({
  d,
  locations,
  active,
  onSelect,
}: {
  d: Derived;
  /** Lokasi sesuai filter lain (tanpa filter jenis). */
  locations: SourceLocation[];
  active: LocationCategory | '';
  onSelect: (c: LocationCategory | '') => void;
}) {
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 1024px)').matches);

  const { rows, total } = useMemo(() => {
    const m = new Map<LocationCategory, Row & { pools: Set<string> }>();
    const allPools = new Map<string, number>();
    for (const l of locations) {
      const cat = classifyLocation(l);
      const r = m.get(cat) ?? { cat, lokasi: 0, tanpaKoordinat: 0, drone: 0, aktif: 0, siap: 0, pools: new Set<string>() };
      r.lokasi++;
      if (!d.coordById.get(l.id)) r.tanpaKoordinat++;
      const st = d.stateById.get(l.id);
      if (st?.activePlans.length) r.aktif++;
      if (st?.markerStatus === 'green') r.siap++;
      // pool drone dipakai bersama oleh lokasi pecahan dari baris yang sama → hitung sekali
      if (!r.pools.has(l.dronePool.id)) {
        r.pools.add(l.dronePool.id);
        r.drone += l.dronePool.airworthyUnits ?? 0;
      }
      allPools.set(l.dronePool.id, l.dronePool.airworthyUnits ?? 0);
      m.set(cat, r);
    }
    const rows = CATEGORY_ORDER.map((c) => m.get(c)).filter((r): r is Row & { pools: Set<string> } => !!r && (r.cat !== 'lainnya' || r.lokasi > 0));
    const total = {
      lokasi: locations.length,
      tanpaKoordinat: rows.reduce((a, r) => a + r.tanpaKoordinat, 0),
      drone: [...allPools.values()].reduce((a, n) => a + n, 0),
      aktif: rows.reduce((a, r) => a + r.aktif, 0),
    };
    return { rows, total };
  }, [locations, d]);

  return (
    <div className="glass pointer-events-auto rounded-[20px] text-xs">
      <button className="flex w-full items-center justify-between gap-3 px-4 py-2.5 font-semibold text-navy-900" onClick={() => setOpen((v) => !v)}>
        Rekap per jenis lokasi {open ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
      </button>
      {open && (
        <div className="px-2 pb-2.5">
          <table className="w-full tabular-nums">
            <thead>
              <tr className="text-[10px] text-slate-500">
                <th className="px-2 pb-1 text-left font-medium">Jenis</th>
                <th className="px-1 pb-1 text-right font-medium" title="Jumlah lokasi pantauan">
                  Lokasi
                </th>
                <th className="px-1 pb-1 text-right font-medium" title="Unit drone layak pakai">
                  Drone
                </th>
                <th className="px-1 pb-1 text-right font-medium" title="Lokasi dengan rencana penempatan aktif">
                  Aktif
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const Icon = CATEGORY_ICON[r.cat];
                const selected = active === r.cat;
                return (
                  <tr
                    key={r.cat}
                    className={cn('press cursor-pointer rounded-lg', selected ? 'bg-navy-900 text-white' : 'hover:bg-ios-fill')}
                    onClick={() => onSelect(selected ? '' : r.cat)}
                    title={`${r.lokasi} lokasi · ${r.tanpaKoordinat} tanpa koordinat · ${r.siap} siap (hijau). Klik untuk memfilter peta.`}
                  >
                    <td className="rounded-l-lg px-2 py-1">
                      <span className="flex items-center gap-1.5">
                        <Icon className={cn('size-3.5 shrink-0', selected ? 'text-white' : 'text-navy-700')} />
                        <span className="truncate">{CATEGORY_LABEL[r.cat]}</span>
                        {r.tanpaKoordinat > 0 && (
                          <span className={cn('text-[10px]', selected ? 'text-white/70' : 'text-amber-700')} title={`${r.tanpaKoordinat} lokasi tanpa koordinat`}>
                            ({r.tanpaKoordinat} tanpa titik)
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-1 py-1 text-right font-semibold">{r.lokasi}</td>
                    <td className="px-1 py-1 text-right">{r.drone}</td>
                    <td className="rounded-r-lg px-1 py-1 text-right">{r.aktif}</td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={4} className="px-2 py-2 text-slate-500">
                    Belum ada lokasi.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="border-t border-ios-separator font-semibold text-navy-900">
                  <td className="px-2 pt-1.5">Total</td>
                  <td className="px-1 pt-1.5 text-right">{total.lokasi}</td>
                  <td className="px-1 pt-1.5 text-right">{total.drone}</td>
                  <td className="px-1 pt-1.5 text-right">{total.aktif}</td>
                </tr>
              </tfoot>
            )}
          </table>
          <p className="px-2 pt-1.5 text-[10px] text-slate-500">
            Jenis ditentukan dari nama lokasi. Drone = unit layak pakai (pool yang dipakai bersama dihitung sekali).{active ? ' Klik lagi untuk membatalkan filter.' : ''}
          </p>
        </div>
      )}
    </div>
  );
}
