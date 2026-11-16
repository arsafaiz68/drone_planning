import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDerived } from '@/hooks/useDerived';
import { Tabs } from '@/components/ui/tabs';
import { Badge, Card, CardContent, Input, PageHeader, Progress, Select } from '@/components/ui/primitives';
import { CategoryBadge, PlanStatusBadge, ReadinessList, SourceReadinessBadge } from '@/components/readiness/StatusBadges';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { evaluatePlanReadiness } from '@/services/readinessService';
import type { ReadinessCategory } from '@/types';
import { nameKey } from '@/utils/text';
import { ACTIVE_STATUSES } from '@/constants';

export default function ReadinessPage() {
  const d = useDerived();
  const [tab, setTab] = useState('source');
  const [cat, setCat] = useState<'' | ReadinessCategory>('');
  const [q, setQ] = useState('');
  const rules = d.data.userPreferences.readinessRules;

  const planEvals = useMemo(
    () =>
      d.data.deploymentPlans
        .filter((p) => ACTIVE_STATUSES.includes(p.status))
        .map((p) => ({ plan: p, result: evaluatePlanReadiness(p, d.idx, d.conflictsByPlan.get(p.id) ?? [], rules) })),
    [d.data.deploymentPlans, d.idx, d.conflictsByPlan, rules],
  );

  const srcRows = d.idx.locations
    .map((l) => ({ loc: l, result: d.sourceReadinessById.get(l.id)! }))
    .filter((r) => (!cat || r.result.category === cat) && (!q || nameKey(`${r.loc.name} ${r.loc.unitKerja}`).includes(nameKey(q))));

  const actionSummary = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of d.idx.locations) for (const a of d.sourceReadinessById.get(l.id)!.actionItems) m.set(a.component, (m.get(a.component) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [d]);

  const counts = (list: { result: { category: ReadinessCategory } }[]) => ({
    Ready: list.filter((x) => x.result.category === 'Ready').length,
    'Partially Ready': list.filter((x) => x.result.category === 'Partially Ready').length,
    'Not Ready': list.filter((x) => x.result.category === 'Not Ready').length,
  });
  const srcCounts = counts(d.idx.locations.map((l) => ({ result: d.sourceReadinessById.get(l.id)! })));
  const total = d.idx.locations.length || 1;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Kesiapan Operasional"
        description="Evaluasi lokal yang memisahkan kesiapan sumber lokasi (spreadsheet) dan kesiapan rencana penempatan (Local Storage). Status pada spreadsheet tidak diubah."
      />
      <SourceNotice />
      <div className="grid gap-3 sm:grid-cols-3">
        {(['Ready', 'Partially Ready', 'Not Ready'] as ReadinessCategory[]).map((c) => (
          <Card key={c}>
            <CardContent className="pt-4">
              <div className="flex items-center justify-between">
                <CategoryBadge category={c} />
                <span className="text-2xl font-bold">{srcCounts[c]}</span>
              </div>
              <Progress className="mt-2" value={(srcCounts[c] / total) * 100} tone={c === 'Ready' ? 'green' : c === 'Partially Ready' ? 'amber' : 'red'} />
              <p className="mt-1 text-[11px] text-slate-500">lokasi (evaluasi sumber)</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        Aturan penilaian (ambang baterai, kecepatan upload, bobot status) dapat diubah di <Link className="text-navy-700 underline" to="/pengaturan">Pengaturan</Link>. Aplikasi tidak menetapkan standar teknis penerbangan di luar data dan konfigurasi tersebut.
      </p>

      <Tabs
        items={[
          { id: 'source', label: 'Kesiapan sumber lokasi', badge: <Badge variant="muted">{d.idx.locations.length}</Badge> },
          { id: 'plan', label: 'Kesiapan rencana penempatan', badge: <Badge variant="muted">{planEvals.length}</Badge> },
          { id: 'actions', label: 'Komponen perlu tindak lanjut' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'source' && (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <Input placeholder="Cari lokasi" value={q} onChange={(e) => setQ(e.target.value)} />
            <Select value={cat} onChange={(e) => setCat(e.target.value as typeof cat)}>
              <option value="">Semua kategori</option>
              <option>Ready</option>
              <option>Partially Ready</option>
              <option>Not Ready</option>
            </Select>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {srcRows.map(({ loc, result }) => (
              <Card key={loc.id}>
                <CardContent className="space-y-2 pt-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link to={`/lokasi/${encodeURIComponent(loc.id)}?tab=kebutuhan`} className="font-semibold text-slate-900 hover:underline">
                        {loc.name}
                      </Link>
                      <p className="text-xs text-slate-500">{loc.unitKerja}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <CategoryBadge category={result.category} prefix="Evaluasi" />
                      <SourceReadinessBadge value={loc.readiness} raw={loc.readinessRaw} />
                    </div>
                  </div>
                  <ReadinessList result={result} onlyActions />
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      {tab === 'plan' && (
        <div className="grid gap-3 lg:grid-cols-2">
          {!planEvals.length && <p className="text-sm text-slate-500">Belum ada rencana aktif.</p>}
          {planEvals.map(({ plan, result }) => (
            <Card key={plan.id}>
              <CardContent className="space-y-2 pt-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{plan.name}</p>
                    <p className="text-xs text-slate-500">{d.idx.locationById.get(plan.locationId)?.name ?? plan.locationNameSnapshot}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <PlanStatusBadge status={plan.status} />
                    <CategoryBadge category={result.category} />
                  </div>
                </div>
                <ReadinessList result={result} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === 'actions' && (
        <Card>
          <CardContent className="pt-4">
            <p className="mb-3 text-xs text-slate-500">Jumlah lokasi yang masih memerlukan tindak lanjut per komponen (evaluasi sumber).</p>
            <ul className="space-y-2">
              {actionSummary.map(([comp, n]) => (
                <li key={comp}>
                  <div className="flex justify-between text-sm">
                    <span>{comp}</span>
                    <span className="font-semibold">{n} lokasi</span>
                  </div>
                  <Progress value={(n / total) * 100} tone="amber" />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
