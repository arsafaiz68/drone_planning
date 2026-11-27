import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  ClipboardCheck,
  Database,
  FileBarChart,
  Map as MapIcon,
  MapPin,
  Menu,
  MoreHorizontal,
  Plane,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
  UsersRound,
  Wifi,
  WifiOff,
  X,
  Cloud,
  CloudOff,
} from 'lucide-react';
import { startGithubSync, useSyncStore } from '@/stores/syncStore';
import { SYNC_STATUS_LABEL } from '@/components/layout/GithubSyncSettings';
import { useSourceStore } from '@/stores/sourceStore';
import { setIndexProvider, usePlanningStore } from '@/stores/planningStore';
import { toast, useUiStore } from '@/stores/uiStore';
import { computeSource, useDerived } from '@/hooks/useDerived';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Toaster } from '@/components/ui/feedback';
import { cn } from '@/utils/cn';
import { formatDateTime } from '@/utils/text';
import { APP_NAME } from '@/constants';
import { PlanFormDialog } from '@/components/deployment/PlanFormDialog';
import { MovePlanDialog } from '@/components/deployment/MovePlanDialog';
import { LocationDrawer } from '@/components/locations/LocationDrawer';
import { CoordinateDialog } from '@/components/map/CoordinateDialog';

export const NAV_ITEMS = [
  { to: '/', label: 'Overview / Peta', icon: MapIcon, end: true },
  { to: '/lokasi', label: 'Lokasi Pantauan', icon: MapPin },
  { to: '/tim', label: 'Tim Drone', icon: UsersRound },
  { to: '/personel', label: 'Pilot dan VO', icon: Users },
  { to: '/drone', label: 'Inventaris Drone', icon: Plane },
  { to: '/penempatan', label: 'Perencanaan Penempatan', icon: ClipboardCheck },
  { to: '/jadwal', label: 'Jadwal Penugasan', icon: CalendarClock },
  { to: '/kesiapan', label: 'Kesiapan Operasional', icon: ShieldCheck },
  { to: '/laporan', label: 'Laporan', icon: FileBarChart },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
];

function useBootstrap() {
  const init = useSourceStore((s) => s.init);
  const prefs = usePlanningStore((s) => s.data.userPreferences);
  const response = useSourceStore((s) => s.response);
  const loadIssues = usePlanningStore((s) => s.loadIssues);
  const reconcile = usePlanningStore((s) => s.reconcileLocationIds);
  const refreshAssignments = usePlanningStore((s) => s.refreshAssignments);
  const shownIssues = useRef(false);

  // index provider untuk store perencanaan (menurunkan localAssignments)
  useEffect(() => {
    setIndexProvider(() => {
      const p = usePlanningStore.getState().data.userPreferences;
      return computeSource(useSourceStore.getState().response, p.useLotTextCoordinates, p.splitMultiLocationRows).idx;
    });
  }, []);

  useEffect(() => startGithubSync(), []);

  useEffect(() => {
    void init(prefs.apiUrlOverride, prefs.sheetNames);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!response) return;
    const { idx } = computeSource(response, prefs.useLotTextCoordinates, prefs.splitMultiLocationRows);
    const n = reconcile(idx);
    if (n) toast.info('Referensi lokasi diperbarui', `${n} lokasi dicocokkan ulang karena nomor baris sumber bergeser.`);
    refreshAssignments();
  }, [response, prefs.useLotTextCoordinates, prefs.splitMultiLocationRows, reconcile, refreshAssignments]);

  useEffect(() => {
    if (shownIssues.current || !loadIssues.length) return;
    shownIssues.current = true;
    toast.warning('Validasi data lokal', loadIssues.slice(0, 3).join(' '));
  }, [loadIssues]);
}

function ConnectionIndicator() {
  const connection = useSourceStore((s) => s.connection);
  const origin = useSourceStore((s) => s.originLabel);
  const map = {
    unknown: { label: 'Belum terhubung', cls: 'bg-ios-gray', Icon: WifiOff },
    connecting: { label: 'Menghubungkan…', cls: 'bg-ios-orange animate-pulse', Icon: Wifi },
    online: { label: 'API terhubung', cls: 'bg-ios-green', Icon: Wifi },
    offline: { label: 'API gagal', cls: 'bg-ios-red', Icon: WifiOff },
    'not-configured': { label: 'API belum dikonfigurasi', cls: 'bg-ios-gray', Icon: WifiOff },
  }[connection];
  return (
    <div className="flex h-8 items-center gap-2 rounded-full bg-ios-fill px-3 text-xs font-medium text-slate-700" title={origin ? `Sumber data: ${origin}` : undefined}>
      <span className={cn('size-2 rounded-full shadow-[0_0_0_3px_rgb(255_255_255/0.6)]', map.cls)} />
      <span className="hidden md:inline">{map.label}</span>
    </div>
  );
}

function SyncIndicator() {
  const status = useSyncStore((s) => s.status);
  const error = useSyncStore((s) => s.error);
  const lastSyncAt = useSyncStore((s) => s.lastSyncAt);
  if (status === 'off' || status === 'unavailable') return null;
  const dot = { idle: 'bg-ios-green', pending: 'bg-ios-orange', syncing: 'bg-ios-blue animate-pulse', error: 'bg-ios-red', off: 'bg-ios-gray', unavailable: 'bg-ios-gray' }[status];
  const Icon = status === 'error' ? CloudOff : Cloud;
  return (
    <NavLink
      to="/pengaturan"
      className="flex h-8 items-center gap-2 rounded-full bg-ios-fill px-3 text-xs font-medium text-slate-700"
      title={`Sinkronisasi GitHub: ${SYNC_STATUS_LABEL[status]}${lastSyncAt ? ` · terakhir ${formatDateTime(lastSyncAt)}` : ''}${error ? ` · ${error}` : ''}`}
    >
      <Icon className="size-3.5" />
      <span className={cn('size-2 rounded-full', dot)} />
      <span className="hidden md:inline">{SYNC_STATUS_LABEL[status]}</span>
    </NavLink>
  );
}

function Header() {
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);
  const loading = useSourceStore((s) => s.loading);
  const lastSync = useSourceStore((s) => s.lastSync);
  const originLabel = useSourceStore((s) => s.originLabel);
  const refresh = useSourceStore((s) => s.refresh);
  const prefs = usePlanningStore((s) => s.data.userPreferences);
  const syncOn = useSyncStore((s) => s.status !== 'off' && s.status !== 'unavailable');
  const loc = useLocation();
  const current = NAV_ITEMS.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)));

  const onRefresh = async () => {
    const ok = await refresh(prefs.apiUrlOverride, prefs.sheetNames);
    const err = useSourceStore.getState().error;
    if (ok) toast.success('Data spreadsheet diperbarui');
    else toast.error('Gagal memuat data', err ?? undefined);
  };

  return (
    <header className="glass glass-sheen flex h-14 shrink-0 items-center gap-2 rounded-[22px] px-2.5 sm:gap-3 sm:px-3">
      <button className="press grid size-9 place-items-center rounded-full bg-ios-fill text-slate-700 lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Buka menu">
        <Menu className="size-[18px]" />
      </button>
      <div className="min-w-0 flex-1 pl-1">
        <p className="truncate text-[15px] font-semibold tracking-[-0.02em] text-slate-900">
          <span className="lg:hidden">{current?.label ?? APP_NAME}</span>
          <span className="hidden lg:inline">{APP_NAME}</span>
        </p>
        <p className="hidden truncate text-[11px] text-slate-500 sm:block">
          Sinkronisasi terakhir: {formatDateTime(lastSync)}
          {originLabel ? ` · ${originLabel}` : ''} · Spreadsheet read-only · Perencanaan {syncOn ? 'tersinkron bersama' : 'tersimpan di perangkat ini'}
        </p>
      </div>
      <SyncIndicator />
      <ConnectionIndicator />
      <Button size="sm" onClick={onRefresh} disabled={loading}>
        <RefreshCw className={cn(loading && 'animate-spin')} />
        <span className="hidden sm:inline">Refresh Data</span>
      </Button>
    </header>
  );
}

function Sidebar() {
  const open = useUiStore((s) => s.sidebarOpen);
  const setOpen = useUiStore((s) => s.setSidebarOpen);
  const { stats } = useDerived();
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname, setOpen]);

  const content = (
    <nav className="glass glass-sheen flex h-full flex-col overflow-hidden rounded-[28px] text-slate-700">
      <div className="flex items-center gap-3 px-4 pt-5 pb-3">
        <div className="grid size-10 place-items-center rounded-[12px] bg-gradient-to-b from-[#ffb340] to-[#ff9500] text-white shadow-[0_6px_14px_-4px_rgb(255_149_0/0.6),inset_0_1px_0_rgb(255_255_255/0.45)]">
          <Plane className="size-5" />
        </div>
        <div className="leading-tight">
          <p className="text-[17px] font-bold tracking-[-0.02em] text-slate-900">DroneOps</p>
          <p className="text-[11px] text-slate-500">Deployment Command Center</p>
        </div>
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-2 scrollbar-thin">
        {NAV_ITEMS.map((n) => (
          <li key={n.to}>
            <NavLink
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cn(
                  'press flex items-center gap-3 rounded-2xl px-3 py-2 text-[14px] font-medium',
                  isActive ? 'bg-ios-blue text-white shadow-[0_6px_16px_-6px_rgb(0_122_255/0.65),inset_0_1px_0_rgb(255_255_255/0.25)]' : 'text-slate-700 hover:bg-white/55',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cn('grid size-7 shrink-0 place-items-center rounded-[9px]', isActive ? 'bg-white/20' : 'bg-white/70 text-navy-700 shadow-[0_1px_2px_rgb(0_0_0/0.06)]')}>
                    <n.icon className="size-4" />
                  </span>
                  <span className="truncate">{n.label}</span>
                  {n.to === '/jadwal' && stats.conflicts > 0 && (
                    <span className="ml-auto min-w-5 rounded-full bg-ios-red px-1.5 text-center text-[11px] leading-5 font-semibold text-white">{stats.conflicts}</span>
                  )}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="m-2.5 rounded-2xl bg-white/45 p-3 text-[11px] text-slate-500">
        <div className="flex items-center gap-1.5">
          <Database className="size-3" /> Sumber: Google Spreadsheet (read-only)
        </div>
        <div className="mt-1">Perencanaan: Local Storage browser ini</div>
      </div>
    </nav>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 lg:block">{content}</aside>
      {open && (
        <div className="fixed inset-0 z-[1150] lg:hidden">
          <div className="animate-fade absolute inset-0 bg-black/20 backdrop-blur-[4px]" onClick={() => setOpen(false)} />
          <div className="animate-sheet-left absolute top-2 bottom-2 left-2 w-72">
            {content}
            <button className="press absolute top-4 right-4 grid size-8 place-items-center rounded-full bg-ios-fill text-slate-600" onClick={() => setOpen(false)} aria-label="Tutup menu">
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Tab bar mengambang ala iOS 26 (hanya layar kecil). */
const TAB_ITEMS = [
  { ...NAV_ITEMS[0], short: 'Peta' },
  { ...NAV_ITEMS[1], short: 'Lokasi' },
  { ...NAV_ITEMS[5], short: 'Penempatan' },
  { ...NAV_ITEMS[6], short: 'Jadwal' },
];

function MobileTabBar() {
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);
  const { stats } = useDerived();
  return (
    <nav className="glass-strong glass-sheen fixed inset-x-3 bottom-3 z-[1000] flex items-stretch justify-around gap-1 rounded-full p-1.5 lg:hidden" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
      {TAB_ITEMS.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          className={({ isActive }) =>
            cn('press relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold', isActive ? 'bg-ios-fill text-ios-blue' : 'text-slate-600')
          }
        >
          <n.icon className="size-[22px]" strokeWidth={2} />
          <span className="max-w-full truncate px-1">{n.short}</span>
          {n.to === '/jadwal' && stats.conflicts > 0 && <span className="absolute top-0.5 right-[calc(50%-18px)] min-w-4 rounded-full bg-ios-red px-1 text-[9px] leading-4 text-white">{stats.conflicts}</span>}
        </NavLink>
      ))}
      <button onClick={() => setSidebarOpen(true)} className="press flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold text-slate-600">
        <MoreHorizontal className="size-[22px]" />
        <span>Lainnya</span>
      </button>
    </nav>
  );
}

function StorageBanner() {
  const saveError = usePlanningStore((s) => s.saveError);
  const usage = usePlanningStore((s) => s.usage);
  if (!saveError && !usage.nearLimit) return null;
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-amber-200/60 bg-amber-50/75 px-4 py-2 text-xs text-amber-900 backdrop-blur">
      <AlertTriangle className="size-3.5 shrink-0" />
      {saveError ?? `Penggunaan Local Storage mendekati batas (${Math.round(usage.ratio * 100)}%). Export data perencanaan sebagai cadangan.`}
    </div>
  );
}

export function AppLayout() {
  useBootstrap();
  const loc = useLocation();
  const isMap = loc.pathname === '/';
  return (
    <div className="flex h-dvh gap-2.5 overflow-hidden p-2 sm:p-2.5">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <Header />
        <StorageBanner />
        <main
          className={cn(
            'relative min-h-0 flex-1',
            isMap ? 'overflow-hidden rounded-[28px] border border-white/60 shadow-[0_8px_32px_-8px_rgb(15_23_42/0.2)]' : 'overflow-y-auto px-1 pt-2 pb-28 sm:px-3 lg:pb-6',
          )}
        >
          <Outlet />
        </main>
      </div>
      <MobileTabBar />
      <LocationDrawer />
      <PlanFormDialog />
      <MovePlanDialog />
      <CoordinateDialog />
      <ConfirmDialog />
      <Toaster />
    </div>
  );
}
