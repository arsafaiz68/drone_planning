import { Activity, AlertOctagon, BadgeCheck, CheckCircle2, MapPin, Plane, ShieldAlert, Users, UsersRound, XCircle, Eye, PackageCheck, Sheet } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Stats } from '@/hooks/useDerived';
import { cn } from '@/utils/cn';

function Metric({ icon, label, value, sub, tone = 'navy' }: { icon: ReactNode; label: string; value: number | string; sub?: string; tone?: 'navy' | 'green' | 'red' | 'amber' | 'blue' }) {
  const toneCls = {
    navy: 'text-white bg-gradient-to-b from-[#3395ff] to-[#007aff]',
    green: 'text-white bg-gradient-to-b from-[#4cd964] to-[#34c759]',
    red: 'text-white bg-gradient-to-b from-[#ff6259] to-[#ff3b30]',
    amber: 'text-white bg-gradient-to-b from-[#ffb340] to-[#ff9500]',
    blue: 'text-white bg-gradient-to-b from-[#7a7aff] to-[#5856d6]',
  }[tone];
  return (
    <div className="glass flex min-w-[160px] shrink-0 items-center gap-3 rounded-[20px] px-3 py-2.5">
      <div className={cn('grid size-9 shrink-0 place-items-center rounded-[11px] shadow-[inset_0_1px_0_rgb(255_255_255/0.35)] [&_svg]:size-[18px]', toneCls)}>{icon}</div>
      <div className="min-w-0">
        <p className="text-xl leading-none font-bold tracking-[-0.03em] text-slate-900">{value}</p>
        <p className="mt-0.5 truncate text-[11px] text-slate-500" title={sub ? `${label} — ${sub}` : label}>
          {label}
        </p>
      </div>
    </div>
  );
}

export function StatCards({ stats, className }: { stats: Stats; className?: string }) {
  return (
    <div className={cn('flex gap-2 overflow-x-auto pb-1 scrollbar-thin', className)}>
      <Metric icon={<MapPin />} label="Total lokasi pantauan" value={stats.totalLocations} />
      <Metric icon={<Sheet />} label="Tim Drone (spreadsheet)" value={stats.sourceTeams} sub={`${stats.sourceTeamsComplete} lengkap (pilot, VO, drone layak) · ${stats.sourceTeams - stats.sourceTeamsComplete} belum lengkap`} tone="blue" />
      <Metric icon={<UsersRound />} label="Lokasi sudah memiliki tim" value={stats.withTeam} tone="green" />
      <Metric icon={<AlertOctagon />} label="Lokasi belum memiliki tim" value={stats.withoutTeam} tone="red" />
      <Metric icon={<CheckCircle2 />} label="Siap operasional (sheet)" value={stats.sourceReady + stats.sourceReadyWithNotes} sub={`${stats.sourceReadyWithNotes} di antaranya dengan catatan`} tone="green" />
      <Metric icon={<XCircle />} label="Belum siap operasional (sheet)" value={stats.sourceNotReady} sub={`${stats.sourceUnknown} lokasi tidak mengisi status`} tone="amber" />
      <Metric icon={<Users />} label="Total pilot (nama tercatat)" value={stats.totalPilots} sub={`Kolom "Jumlah Pilot" menyatakan total ${stats.declaredPilots}`} />
      <Metric icon={<BadgeCheck />} label="Pilot ber-SIDOPI (individual)" value={stats.totalCertifiedPilots} sub={`Kolom "Jumlah Pilot Bersertifikat" menyatakan total ${stats.declaredCertifiedPilots}`} tone="blue" />
      <Metric icon={<Eye />} label="Total VO" value={stats.totalVo} />
      <Metric icon={<Plane />} label="Total drone" value={stats.totalDrones} />
      <Metric icon={<PackageCheck />} label="Drone layak pakai" value={stats.totalAirworthyDrones} tone="green" />
      <Metric icon={<Activity />} label="Drone dialokasikan" value={stats.allocatedDrones} tone="blue" />
      <Metric icon={<UsersRound />} label="Tim terbentuk (rencana aktif)" value={stats.teamsFormed} tone="navy" />
      {stats.conflicts > 0 && <Metric icon={<ShieldAlert />} label="Konflik penugasan" value={stats.conflicts} tone="red" />}
    </div>
  );
}
