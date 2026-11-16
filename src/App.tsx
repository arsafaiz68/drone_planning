import { lazy, Suspense, type ComponentType } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { EmptyState } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

const MapPage = lazy(() => import('@/pages/MapPage'));
const LocationsPage = lazy(() => import('@/pages/LocationsPage'));
const LocationDetailPage = lazy(() => import('@/pages/LocationDetailPage'));
const TeamsPage = lazy(() => import('@/pages/TeamsPage'));
const PersonnelPage = lazy(() => import('@/pages/PersonnelPage'));
const DronesPage = lazy(() => import('@/pages/DronesPage'));
const DeploymentPage = lazy(() => import('@/pages/DeploymentPage'));
const SchedulePage = lazy(() => import('@/pages/SchedulePage'));
const ReadinessPage = lazy(() => import('@/pages/ReadinessPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

function Loading() {
  return <div className="grid h-full place-items-center p-10 text-sm text-slate-500">Memuat…</div>;
}

function NotFound() {
  return (
    <EmptyState
      title="Halaman tidak ditemukan"
      action={
        <Link to="/">
          <Button variant="outline">Kembali ke peta</Button>
        </Link>
      }
    />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          {(
            [
            ['/', MapPage],
            ['/lokasi', LocationsPage],
            ['/lokasi/:id', LocationDetailPage],
            ['/tim', TeamsPage],
            ['/personel', PersonnelPage],
            ['/drone', DronesPage],
            ['/penempatan', DeploymentPage],
            ['/jadwal', SchedulePage],
            ['/kesiapan', ReadinessPage],
            ['/laporan', ReportsPage],
            ['/pengaturan', SettingsPage],
            ] as [string, ComponentType][]
          ).map(([path, Page]) => (
            <Route
              key={path}
              path={path}
              element={
                <Suspense fallback={<Loading />}>
                  <Page />
                </Suspense>
              }
            />
          ))}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
