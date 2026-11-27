import { useMemo, useState } from 'react';
import { useDerived } from '@/hooks/useDerived';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge, Input, PageHeader, Select } from '@/components/ui/primitives';
import { PlanStatusBadge } from '@/components/readiness/StatusBadges';
import { SourceNotice } from '@/components/layout/SourceNotice';
import { ROLE_LABEL } from '@/services/sourceIndex';
import { ACTIVE_STATUSES } from '@/constants';
import { nameKey, waLink } from '@/utils/text';
import { uniqueSorted } from '@/utils/filters';
import type { SourcePerson } from '@/types';

export default function PersonnelPage() {
  const d = useDerived();
  const [kind, setKind] = useState<'' | 'pilot' | 'vo'>('');
  const [cert, setCert] = useState<'' | 'yes' | 'no'>('');
  const [unit, setUnit] = useState('');
  const [q, setQ] = useState('');
  const people = d.source?.people ?? [];

  const identityCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of people) m.set(p.identityKey, (m.get(p.identityKey) ?? 0) + 1);
    return m;
  }, [people]);

  const assignmentsByIdentity = useMemo(() => {
    const m = new Map<string, typeof d.data.localAssignments>();
    for (const a of d.data.localAssignments) {
      if (a.resourceType === 'drone') continue;
      m.set(a.resourceId, [...(m.get(a.resourceId) ?? []), a]);
    }
    return m;
  }, [d.data.localAssignments]);

  const rows = people.filter((p) => {
    const loc = d.idx.locationById.get(p.locationId);
    if (kind && p.kind !== kind) return false;
    if (cert && (p.kind !== 'pilot' || (cert === 'yes') !== !!p.hasCertificate)) return false;
    if (unit && loc?.unitKerja !== unit) return false;
    if (q && !nameKey(`${p.name} ${loc?.rowName}`).includes(nameKey(q))) return false;
    return true;
  });

  const columns: Column<SourcePerson>[] = [
    { key: 'name', header: 'Nama', sortValue: (p) => p.name, cell: (p) => <span className="font-medium">{p.name}</span> },
    { key: 'role', header: 'Peran sumber', sortValue: (p) => p.role, cell: (p) => <Badge variant={p.kind === 'pilot' ? 'default' : 'outline'}>{ROLE_LABEL[p.role]}</Badge> },
    {
      key: 'sidopi',
      header: 'Sertifikat SIDOPI',
      sortValue: (p) => (p.kind === 'pilot' ? (p.hasCertificate ? 1 : 0) : -1),
      cell: (p) =>
        p.kind !== 'pilot' ? (
          <span className="text-slate-400">—</span>
        ) : p.hasCertificate ? (
          <span className="text-xs">
            <Badge variant="success">Ada</Badge> {p.sidopiNumber}
          </span>
        ) : (
          <Badge variant="muted">Tidak ada nomor</Badge>
        ),
    },
    {
      key: 'phone',
      header: 'Kontak (WA)',
      cell: (p) =>
        p.phoneRaw ? (
          waLink(p.phoneNormalized) ? (
            <a className="text-xs text-navy-700 hover:underline" href={waLink(p.phoneNormalized)!} target="_blank" rel="noreferrer">
              {p.phoneRaw}
            </a>
          ) : (
            <span className="text-xs">{p.phoneRaw}</span>
          )
        ) : (
          '-'
        ),
    },
    {
      key: 'loc',
      header: 'Lokasi sumber',
      sortValue: (p) => d.idx.locationById.get(p.locationId)?.rowName ?? '',
      cell: (p) => {
        const l = d.idx.locationById.get(p.locationId);
        return (
          <div className="text-xs">
            <p>{l?.rowName}</p>
            <p className="text-slate-500">{l?.unitKerja}</p>
          </div>
        );
      },
    },
    {
      key: 'dup',
      header: 'Muncul di',
      sortValue: (p) => identityCount.get(p.identityKey) ?? 1,
      cell: (p) => {
        const n = identityCount.get(p.identityKey) ?? 1;
        return n > 1 ? <Badge variant="warning" title="Nomor WA/nama yang sama tercatat di beberapa slot/baris">{n} slot</Badge> : <span className="text-xs text-slate-400">1</span>;
      },
    },
    {
      key: 'assign',
      header: 'Penugasan lokal',
      sortValue: (p) => (assignmentsByIdentity.get(p.identityKey) ?? []).filter((a) => ACTIVE_STATUSES.includes(a.status)).length,
      cell: (p) => {
        const list = (assignmentsByIdentity.get(p.identityKey) ?? []).filter((a) => ACTIVE_STATUSES.includes(a.status));
        if (!list.length) return <span className="text-xs text-slate-400">Belum ditugaskan</span>;
        return (
          <div className="space-y-0.5">
            {list.map((a) => {
              const plan = d.data.deploymentPlans.find((x) => x.id === a.planId);
              return (
                <div key={a.id} className="flex items-center gap-1 text-[11px]">
                  {a.role} · {plan?.name} <PlanStatusBadge status={a.status} />
                </div>
              );
            })}
          </div>
        );
      },
    },
  ];

  const pilots = people.filter((p) => p.kind === 'pilot');
  return (
    <div>
      <PageHeader
        title="Pilot dan VO"
        description={`${pilots.length} pilot (${pilots.filter((p) => p.hasCertificate).length} dengan nomor SIDOPI) dan ${people.length - pilots.length} VO tercatat pada slot Pilot 1/2 dan VO 1/2.`}
      />
      <SourceNotice />
      <p className="mb-3 text-xs text-slate-500">
        Status sertifikasi ditentukan dari nomor SIDOPI masing-masing pilot, bukan dari kolom "Jumlah Pilot Bersertifikat". Personel yang sama di beberapa baris dikenali dari nomor WA (atau nama bila nomor kosong) untuk deteksi konflik.
      </p>
      <div className="mb-3 grid gap-2 sm:grid-cols-4">
        <Input placeholder="Cari nama / lokasi" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="">Semua peran</option>
          <option value="pilot">Pilot</option>
          <option value="vo">VO</option>
        </Select>
        <Select value={cert} onChange={(e) => setCert(e.target.value as typeof cert)}>
          <option value="">Semua sertifikasi</option>
          <option value="yes">Pilot dengan nomor SIDOPI</option>
          <option value="no">Pilot tanpa nomor SIDOPI</option>
        </Select>
        <Select value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="">Semua unit kerja</option>
          {uniqueSorted(d.idx.locations.map((l) => l.unitKerja)).map((u) => (
            <option key={u}>{u}</option>
          ))}
        </Select>
      </div>
      <DataTable rows={rows} columns={columns} rowKey={(p) => p.id} pageSize={25} />
    </div>
  );
}
