/** Penyusun laporan: menggabungkan data sumber (read-only) dan perencanaan lokal. */
import type { Derived } from '@/hooks/useDerived';
import type { DeploymentPlan, PlanStatus, ReadinessCategory, SourceLocation } from '@/types';
import { ACTIVE_STATUSES } from '@/constants';
import { READINESS_LABEL, STREAM_LABEL } from './normalizationService';
import { planPeople } from './conflictService';
import { evaluatePlanReadiness } from './readinessService';
import { scheduleLabel, scheduleTouchesRange } from '@/utils/time';
import type { Row } from './exportService';
import { placementStatus } from '@/utils/filters';
import { MARKER_LABELS } from '@/constants';

export const REPORT_TYPES = [
  { id: 'all-locations', label: 'Daftar seluruh lokasi' },
  { id: 'with-team', label: 'Lokasi sudah memiliki tim' },
  { id: 'without-team', label: 'Lokasi belum memiliki tim' },
  { id: 'teams', label: 'Daftar tim yang dibentuk' },
  { id: 'pilots', label: 'Daftar pilot yang dialokasikan' },
  { id: 'vos', label: 'Daftar VO yang dialokasikan' },
  { id: 'drones', label: 'Daftar drone yang dialokasikan' },
  { id: 'schedule', label: 'Jadwal penempatan' },
  { id: 'not-ready', label: 'Lokasi yang belum siap' },
  { id: 'actions', label: 'Komponen yang masih memerlukan penanganan' },
] as const;
export type ReportType = (typeof REPORT_TYPES)[number]['id'];

export interface ReportFilters {
  unitKerja: string;
  locationId: string;
  planStatus: '' | PlanStatus;
  readiness: '' | ReadinessCategory;
  dateFrom: string;
  dateTo: string;
}

export const EMPTY_REPORT_FILTERS: ReportFilters = { unitKerja: '', locationId: '', planStatus: '', readiness: '', dateFrom: '', dateTo: '' };

function locMatches(l: SourceLocation, f: ReportFilters, d: Derived) {
  if (f.unitKerja && l.unitKerja !== f.unitKerja) return false;
  if (f.locationId && l.id !== f.locationId) return false;
  if (f.readiness && d.sourceReadinessById.get(l.id)?.category !== f.readiness) return false;
  return true;
}

function planMatches(p: DeploymentPlan, f: ReportFilters, d: Derived) {
  const l = d.idx.locationById.get(p.locationId);
  if (f.unitKerja && (l?.unitKerja ?? p.unitKerjaSnapshot) !== f.unitKerja) return false;
  if (f.locationId && p.locationId !== f.locationId) return false;
  if (f.planStatus && p.status !== f.planStatus) return false;
  if ((f.dateFrom || f.dateTo) && !scheduleTouchesRange(p.schedule, f.dateFrom, f.dateTo)) return false;
  if (f.readiness) {
    const r = evaluatePlanReadiness(p, d.idx, d.conflictsByPlan.get(p.id) ?? [], d.data.userPreferences.readinessRules);
    if (r.category !== f.readiness) return false;
  }
  return true;
}

function locationRow(l: SourceLocation, d: Derived): Row {
  const st = d.stateById.get(l.id)!;
  const c = d.coordById.get(l.id);
  const pilots = l.personnel.filter((p) => p.kind === 'pilot');
  return {
    'ID Lokal': l.id,
    Worksheet: l.sheetName,
    'Baris Sumber': l.rowNumber,
    'Unit Kerja / UPT': l.unitKerja,
    'Nama Lokasi': l.name,
    'Status Lokasi': l.statusLokasi,
    'Kesiapan (Spreadsheet)': READINESS_LABEL[l.readiness],
    'Evaluasi Sumber (Lokal)': d.sourceReadinessById.get(l.id)!.category,
    'Status Penempatan (Lokal)': MARKER_LABELS[placementStatus(d, l.id)],
    'Rencana Aktif': st.activePlans.length,
    'Jumlah Pilot': l.pilotCount ?? '',
    'Pilot dengan No. SIDOPI': pilots.filter((p) => p.hasCertificate).length,
    'Jumlah VO': l.voCount,
    'Jumlah Drone': l.dronePool.totalUnits ?? '',
    'Drone Layak Pakai': l.dronePool.airworthyUnits ?? '',
    'Status Uji Streaming': STREAM_LABEL[l.streamTest],
    Latitude: c?.lat ?? '',
    Longitude: c?.lon ?? '',
    'Sumber Koordinat': c ? (c.source === 'manual' ? 'Manual (lokal)' : c.source === 'lot-text' ? 'Teks Deskripsi LOT' : 'Kolom sheet') : 'Belum tersedia',
    'Kendala/Kebutuhan': l.constraints,
  };
}

function planBase(p: DeploymentPlan, d: Derived): Row {
  const l = d.idx.locationById.get(p.locationId);
  return {
    'ID Penempatan': p.id,
    'Nama Penempatan': p.name,
    'Unit Kerja / UPT': l?.unitKerja ?? p.unitKerjaSnapshot,
    Lokasi: l?.name ?? p.locationNameSnapshot,
    'Nama Tim': p.team.teamName,
    'Tanggal Mulai': p.schedule.startDate,
    'Tanggal Selesai': p.schedule.endDate,
    'Jam Mulai': p.schedule.startTime,
    'Jam Selesai': p.schedule.endTime,
    Status: p.status,
  };
}

export function buildReport(type: ReportType, f: ReportFilters, d: Derived): { rows: Row[]; title: string } {
  const title = REPORT_TYPES.find((r) => r.id === type)!.label;
  const locs = d.idx.locations.filter((l) => locMatches(l, f, d));
  const plans = d.data.deploymentPlans.filter((p) => planMatches(p, f, d));
  const activePlans = plans.filter((p) => ACTIVE_STATUSES.includes(p.status));
  const rules = d.data.userPreferences.readinessRules;

  switch (type) {
    case 'all-locations':
      return { title, rows: locs.map((l) => locationRow(l, d)) };
    case 'with-team':
      return { title, rows: locs.filter((l) => (d.stateById.get(l.id)?.activePlans.length ?? 0) > 0).map((l) => locationRow(l, d)) };
    case 'without-team':
      return { title, rows: locs.filter((l) => !(d.stateById.get(l.id)?.activePlans.length ?? 0)).map((l) => locationRow(l, d)) };
    case 'teams':
      return {
        title,
        rows: plans.map((p) => {
          const people = planPeople(p, d.idx);
          const r = evaluatePlanReadiness(p, d.idx, d.conflictsByPlan.get(p.id) ?? [], rules);
          return {
            ...planBase(p, d),
            'Pilot Utama': people.find((x) => x.field === 'primaryPilotId')?.person?.name ?? '',
            'Pilot Pendamping': people.find((x) => x.field === 'secondPilotId')?.person?.name ?? '',
            'VO 1': people.find((x) => x.field === 'vo1Id')?.person?.name ?? '',
            'VO 2': people.find((x) => x.field === 'vo2Id')?.person?.name ?? '',
            Drone: p.team.drones.map((x) => `${x.typeLabel} x${x.quantity}`).join('; '),
            Prioritas: p.priority,
            'Kesiapan Rencana': r.category,
            Konflik: d.conflictsByPlan.get(p.id)?.length ?? 0,
            Catatan: p.notes,
          };
        }),
      };
    case 'pilots':
    case 'vos': {
      const kind = type === 'pilots' ? 'pilot' : 'vo';
      const rows: Row[] = [];
      for (const p of activePlans) {
        for (const pp of planPeople(p, d.idx)) {
          if (pp.person?.kind !== kind) continue;
          const home = d.idx.locationById.get(pp.person.locationId);
          rows.push({
            Nama: pp.person.name,
            'Peran di Tim': pp.roleLabel,
            ...(kind === 'pilot' ? { 'No. SIDOPI': pp.person.sidopiNumber ?? '', 'Status Sertifikasi': pp.person.hasCertificate ? 'Ada nomor SIDOPI' : 'Tanpa nomor SIDOPI' } : {}),
            'Kontak (WA)': pp.person.phoneRaw,
            'Lokasi Asal (Sumber)': home?.name ?? '',
            ...planBase(p, d),
          });
        }
      }
      return { title, rows };
    }
    case 'drones': {
      const rows: Row[] = [];
      for (const p of activePlans) {
        for (const dr of p.team.drones) {
          const pool = d.idx.poolById.get(dr.poolId);
          const home = pool ? d.idx.locationById.get(pool.locationId) : undefined;
          rows.push({
            'Merk dan Tipe': dr.typeLabel,
            Jumlah: dr.quantity,
            'Lokasi Pool (Sumber)': home?.rowName ?? '',
            'Status Kelaikan': pool?.airworthinessRaw ?? '',
            'Layak Pakai di Pool': pool?.airworthyUnits ?? '',
            ...planBase(p, d),
          });
        }
      }
      return { title, rows };
    }
    case 'schedule':
      return {
        title,
        rows: [...plans]
          .sort((a, b) => `${a.schedule.startDate}${a.schedule.startTime}`.localeCompare(`${b.schedule.startDate}${b.schedule.startTime}`))
          .map((p) => ({ ...planBase(p, d), Jadwal: scheduleLabel(p.schedule), 'Pola Shift': p.shiftPattern, Prioritas: p.priority, Konflik: d.conflictsByPlan.get(p.id)?.length ?? 0 })),
      };
    case 'not-ready':
      return {
        title,
        rows: locs
          .filter((l) => d.sourceReadinessById.get(l.id)!.category === 'Not Ready' || l.readiness === 'NOT_READY')
          .map((l) => ({
            ...locationRow(l, d),
            'Alasan (Evaluasi Lokal)': d.sourceReadinessById
              .get(l.id)!
              .actionItems.map((a) => `${a.component}: ${a.reason}`)
              .join(' | '),
          })),
      };
    case 'actions': {
      const rows: Row[] = [];
      for (const l of locs) {
        for (const a of d.sourceReadinessById.get(l.id)!.actionItems) {
          rows.push({
            'Unit Kerja / UPT': l.unitKerja,
            Lokasi: l.name,
            Komponen: a.component,
            Tingkat: a.severity === 'fail' ? 'Kritis' : 'Perhatian',
            Alasan: a.reason,
            'Komponen (Spreadsheet)': l.pendingComponents.join(', '),
            'Kendala (Spreadsheet)': l.constraints,
          });
        }
      }
      return { title, rows };
    }
  }
}
