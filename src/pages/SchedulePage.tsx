import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useDerived } from '@/hooks/useDerived';
import { Button } from '@/components/ui/button';
import { Alert, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader, Switch } from '@/components/ui/primitives';
import { PlanStatusBadge } from '@/components/readiness/StatusBadges';
import { ConflictList } from '@/components/deployment/ConflictList';
import { usePlanActions } from '@/components/deployment/usePlanActions';
import { ACTIVE_STATUSES } from '@/constants';
import { addDays, eachDay, isScheduleValid, scheduleLabel, todayYmd } from '@/utils/time';
import { cn } from '@/utils/cn';

const STATUS_BAR: Record<string, string> = {
  Draft: 'bg-slate-400',
  Planned: 'bg-blue-500',
  Ready: 'bg-emerald-500',
  Deployed: 'bg-indigo-600',
  Completed: 'bg-gray-300',
  Cancelled: 'bg-red-300',
};

export default function SchedulePage() {
  const d = useDerived();
  const actions = usePlanActions();
  const plansWithDates = d.data.deploymentPlans.filter((p) => isScheduleValid(p.schedule));
  const firstDate = useMemo(() => plansWithDates.map((p) => p.schedule.startDate).sort()[0] ?? todayYmd(), [plansWithDates]);
  const [from, setFrom] = useState(firstDate);
  const [span, setSpan] = useState(14);
  const [onlyActive, setOnlyActive] = useState(true);
  const days = eachDay(from, addDays(from, span - 1));
  const to = days[days.length - 1];

  const rows = plansWithDates
    .filter((p) => (!onlyActive || ACTIVE_STATUSES.includes(p.status)) && p.schedule.endDate >= from && p.schedule.startDate <= to)
    .sort((a, b) => `${a.schedule.startDate}${a.schedule.startTime}`.localeCompare(`${b.schedule.startDate}${b.schedule.startTime}`));
  const undated = d.data.deploymentPlans.filter((p) => !isScheduleValid(p.schedule));
  const conflictPlans = [...d.conflictsByPlan.entries()];

  return (
    <div className="space-y-4">
      <PageHeader title="Jadwal Penugasan" description="Linimasa rencana penempatan dan deteksi konflik berbasis tanggal + jam." />

      <Card>
        <CardHeader className="flex-row flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Mulai dari">
              <Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </Field>
            <Field label="Rentang">
              <select className="h-9 rounded-full border border-black/[0.06] bg-white/70 px-3 text-sm backdrop-blur" value={span} onChange={(e) => setSpan(Number(e.target.value))}>
                {[7, 14, 21, 31, 45].map((n) => (
                  <option key={n} value={n}>
                    {n} hari
                  </option>
                ))}
              </select>
            </Field>
            <Button variant="outline" size="icon" onClick={() => setFrom(addDays(from, -7))} aria-label="Mundur 7 hari">
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="icon" onClick={() => setFrom(addDays(from, 7))} aria-label="Maju 7 hari">
              <ChevronRight />
            </Button>
            <Button variant="ghost" onClick={() => setFrom(todayYmd())}>
              Hari ini
            </Button>
          </div>
          <Switch checked={onlyActive} onChange={setOnlyActive} label="Hanya rencana aktif" />
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {!rows.length ? (
            <p className="py-6 text-center text-sm text-slate-500">Tidak ada rencana dengan jadwal pada rentang ini.</p>
          ) : (
            <table className="w-full min-w-[720px] border-collapse text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 w-56 bg-white py-1 pr-2 text-left font-semibold text-slate-600">Penempatan</th>
                  {days.map((dy) => {
                    const dt = new Date(dy + 'T00:00:00');
                    const weekend = dt.getDay() === 0 || dt.getDay() === 6;
                    return (
                      <th key={dy} className={cn('min-w-[34px] border-l border-slate-100 py-1 text-center font-medium', weekend ? 'text-red-500' : 'text-slate-500')}>
                        <div>{dt.toLocaleDateString('id-ID', { weekday: 'short' })}</div>
                        <div>{dy.slice(8)}/{dy.slice(5, 7)}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const conflict = (d.conflictsByPlan.get(p.id)?.length ?? 0) > 0;
                  const loc = d.idx.locationById.get(p.locationId);
                  return (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="sticky left-0 z-10 bg-white py-1.5 pr-2">
                        <button className="text-left hover:underline" onClick={() => actions.edit(p)}>
                          <p className="font-medium text-slate-800">{p.name}</p>
                          <p className="text-[10px] text-slate-500">
                            {loc?.name ?? p.locationNameSnapshot} · {p.schedule.startTime}–{p.schedule.endTime}
                          </p>
                        </button>
                      </td>
                      {days.map((dy) => {
                        const on = dy >= p.schedule.startDate && dy <= p.schedule.endDate;
                        return (
                          <td key={dy} className="border-l border-slate-100 px-0.5 py-1.5">
                            {on && (
                              <div
                                className={cn('h-5 rounded-sm', STATUS_BAR[p.status], conflict && 'ring-2 ring-red-600 ring-offset-1')}
                                title={`${p.name} · ${scheduleLabel(p.schedule)} · ${p.status}${conflict ? ' · KONFLIK' : ''}`}
                              />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-600">
            {Object.entries(STATUS_BAR).map(([k, v]) => (
              <span key={k} className="flex items-center gap-1">
                <span className={cn('inline-block h-3 w-5 rounded-sm', v)} /> {k}
              </span>
            ))}
            <span className="flex items-center gap-1">
              <span className="inline-block h-3 w-5 rounded-sm bg-slate-200 ring-2 ring-red-600" /> Konflik
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Konflik penugasan ({d.stats.conflicts})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!conflictPlans.length && <Alert tone="success">Tidak ada konflik pada rencana aktif.</Alert>}
            {conflictPlans.map(([planId, conflicts]) => {
              const p = d.data.deploymentPlans.find((x) => x.id === planId)!;
              return (
                <div key={planId} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">
                      {p.name} <PlanStatusBadge status={p.status} />
                    </p>
                    <Button size="sm" variant="outline" onClick={() => actions.edit(p)}>
                      Perbaiki
                    </Button>
                  </div>
                  <ConflictList conflicts={conflicts} />
                </div>
              );
            })}
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Personel dengan lebih dari satu penugasan aktif</CardTitle>
            </CardHeader>
            <CardContent>
              {!d.multiAssigned.length ? (
                <p className="text-xs text-slate-500">Tidak ada.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {d.multiAssigned.map((m) => (
                    <li key={m.resourceId}>
                      <p className="font-semibold">{m.label}</p>
                      <ul className="pl-3 text-slate-600">
                        {m.planIds.map((id) => {
                          const p = d.data.deploymentPlans.find((x) => x.id === id);
                          return p ? <li key={id}>• {p.name} — {scheduleLabel(p.schedule)}</li> : null;
                        })}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          {undated.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Rencana tanpa jadwal lengkap ({undated.length})</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1 text-xs">
                  {undated.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <span>{p.name}</span>
                      <Button size="sm" variant="link" onClick={() => actions.edit(p)}>
                        Lengkapi jadwal
                      </Button>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
