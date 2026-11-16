import { ShieldAlert } from 'lucide-react';
import type { ConflictInfo } from '@/types';
import { scheduleLabel } from '@/utils/time';

export function ConflictList({ conflicts, compact }: { conflicts: ConflictInfo[]; compact?: boolean }) {
  if (!conflicts.length) return null;
  return (
    <div className="rounded-2xl border border-red-200/60 bg-red-50/70 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-red-800">
        <ShieldAlert className="size-4" /> {conflicts.length} konflik penugasan
      </p>
      <ul className="space-y-2">
        {conflicts.map((c, i) => (
          <li key={i} className="rounded-xl bg-white/70 p-2.5 text-xs text-slate-700 shadow-[0_1px_3px_rgb(0_0_0/0.06)]">
            <p className="font-semibold text-red-700">
              {c.resourceType === 'drone' ? 'Drone' : c.resourceType === 'vo' ? 'VO' : c.resourceType === 'pilot' ? 'Pilot' : 'Personel'}: {c.resourceLabel}
            </p>
            <p>{c.message}</p>
            {!compact && c.otherPlanName && (
              <dl className="mt-1 grid grid-cols-[110px_1fr] gap-x-2 text-[11px] text-slate-600">
                <dt>Penempatan</dt>
                <dd className="font-medium">{c.otherPlanName}</dd>
                <dt>Lokasi</dt>
                <dd>{c.otherLocationName}</dd>
                {c.otherSchedule && (
                  <>
                    <dt>Jadwal</dt>
                    <dd>{scheduleLabel(c.otherSchedule)}</dd>
                  </>
                )}
                {c.overlapStart && (
                  <>
                    <dt>Waktu bentrok</dt>
                    <dd>
                      {c.overlapStart} – {c.overlapEnd}
                    </dd>
                  </>
                )}
              </dl>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
