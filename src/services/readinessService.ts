/**
 * Evaluasi kesiapan — dua lapis yang DIPISAH:
 *  1) Kesiapan sumber lokasi  : dihitung dari kolom spreadsheet (tidak mengubah kolom "Status Kesiapan").
 *  2) Kesiapan rencana lokal   : komposisi tim, drone, jadwal, konflik + kondisi lokasi sumber.
 * Ambang/aturan tidak ditetapkan sebagai standar teknis; seluruhnya dapat diubah di Pengaturan
 * (ReadinessRuleConfig) dan disimpan di Local Storage.
 */
import type {
  ConflictInfo,
  DeploymentPlan,
  ReadinessCategory,
  ReadinessItem,
  ReadinessResult,
  ReadinessRuleConfig,
  Severity,
  SourceLocation,
} from '@/types';
import { isScheduleValid } from '@/utils/time';
import { planPeople } from './conflictService';
import type { SourceIndex } from './sourceIndex';

function categorize(items: ReadinessItem[]): ReadinessCategory {
  if (items.some((i) => i.severity === 'fail')) return 'Not Ready';
  if (items.some((i) => i.severity === 'warn')) return 'Partially Ready';
  return 'Ready';
}

function result(items: ReadinessItem[]): ReadinessResult {
  return { category: categorize(items), items, actionItems: items.filter((i) => i.severity !== 'ok') };
}

/** Komponen lokasi (perlengkapan, lapangan, konektivitas, koordinasi, risiko). */
function locationEnvironmentItems(loc: SourceLocation, r: ReadinessRuleConfig): ReadinessItem[] {
  const items: ReadinessItem[] = [];
  const push = (component: string, severity: Severity, reason: string) => items.push({ component, severity, reason });

  // Baterai
  if (loc.batteryCount === null) push('Baterai', r.unknownValue, 'Jumlah baterai siap pakai tidak diisi.');
  else if (loc.batteryCount < r.minBatteries)
    push('Baterai', 'fail', `Baterai siap pakai ${loc.batteryCount} unit (minimum konfigurasi: ${r.minBatteries}).`);
  else push('Baterai', 'ok', `${loc.batteryCount} baterai siap pakai.`);

  // Take-off/landing
  if (loc.takeoff === 'SAFE') push('Titik take-off/landing', 'ok', loc.takeoffRaw);
  else if (loc.takeoff === 'NEEDS_STERILIZATION') push('Titik take-off/landing', r.takeoffNeedsSterilization, loc.takeoffRaw);
  else push('Titik take-off/landing', r.unknownValue, loc.takeoffRaw ? `Kondisi tidak dikenali: "${loc.takeoffRaw}".` : 'Kondisi titik take-off/landing tidak diisi.');

  // VLOS
  if (loc.vlos === 'ADEQUATE') push('VLOS', 'ok', loc.vlosRaw);
  else if (loc.vlos === 'PARTIAL') push('VLOS', r.vlosPartial, loc.vlosRaw);
  else push('VLOS', r.unknownValue, loc.vlosRaw ? `Kondisi tidak dikenali: "${loc.vlosRaw}".` : 'Kondisi VLOS tidak diisi.');

  // Internet
  if (!loc.internetPrimary) push('Konektivitas internet', r.unknownValue, 'Provider internet utama tidak diisi.');
  else if (r.minUploadMbps !== null && loc.uploadSpeedMbps !== null && loc.uploadSpeedMbps < r.minUploadMbps)
    push('Konektivitas internet', 'warn', `Upload ${loc.uploadSpeedRaw} di bawah ambang konfigurasi ${r.minUploadMbps} Mbps.`);
  else if (r.minUploadMbps !== null && loc.uploadSpeedMbps === null)
    push('Konektivitas internet', r.unknownValue, `Kecepatan upload tidak dapat dibaca ("${loc.uploadSpeedRaw || 'kosong'}").`);
  else
    push(
      'Konektivitas internet',
      'ok',
      `Utama: ${loc.internetPrimary}${loc.internetBackup ? `; cadangan: ${loc.internetBackup}` : ''}${loc.uploadSpeedRaw ? `; upload ${loc.uploadSpeedRaw}` : ''}.`,
    );

  // Streaming
  switch (loc.streamTest) {
    case 'SUCCESS':
      push('Uji coba live streaming', loc.streamResolutionCannot ? r.streamIssue : 'ok', loc.streamTestRaw + (loc.streamResolutionCannot ? `; resolusi: ${loc.streamResolution}` : ''));
      break;
    case 'ISSUE':
      push('Uji coba live streaming', r.streamIssue, loc.streamTestRaw);
      break;
    case 'NOT_TESTED':
      push('Uji coba live streaming', r.streamNotTested, loc.streamTestRaw);
      break;
    case 'CANNOT':
      push('Uji coba live streaming', r.streamCannot, loc.streamTestRaw);
      break;
    default:
      push('Uji coba live streaming', r.unknownValue, 'Status uji coba live streaming tidak diisi.');
  }

  // Koordinasi
  switch (loc.coordination) {
    case 'DONE':
    case 'NOT_REQUIRED':
      push('Koordinasi pihak terkait', 'ok', loc.coordinationRaw + (loc.coordinatedParties ? ` (${loc.coordinatedParties})` : ''));
      break;
    case 'IN_PROGRESS':
      push('Koordinasi pihak terkait', r.coordinationInProgress, loc.coordinationRaw);
      break;
    case 'NOT_DONE':
      push('Koordinasi pihak terkait', r.coordinationNotDone, loc.coordinationRaw);
      break;
    default:
      push('Koordinasi pihak terkait', r.unknownValue, 'Status koordinasi tidak diisi.');
  }

  // Risiko & restricted area
  if (loc.restrictedArea && !/^jauh$/i.test(loc.restrictedArea))
    push('Risiko & restricted area', r.restrictedAreaPresent, `Restricted area terdekat: ${loc.restrictedArea}.${loc.risks ? ` Risiko: ${loc.risks}` : ''}`);
  else push('Risiko & restricted area', 'ok', loc.risks ? `Tidak ada restricted area tercatat. Risiko: ${loc.risks}` : 'Tidak ada restricted area tercatat.');

  return items;
}

/** Kesiapan sumber lokasi (personel & drone dari baris spreadsheet + lingkungan). */
export function evaluateSourceReadiness(loc: SourceLocation, r: ReadinessRuleConfig): ReadinessResult {
  const items: ReadinessItem[] = [];
  const pilots = loc.personnel.filter((p) => p.kind === 'pilot');
  const vos = loc.personnel.filter((p) => p.kind === 'vo');
  const certified = pilots.filter((p) => p.hasCertificate);

  if (pilots.length) items.push({ component: 'Pilot', severity: 'ok', reason: `${pilots.length} pilot tercatat (${pilots.map((p) => p.name).join(', ')}).` });
  else if ((loc.pilotCount ?? 0) > 0)
    items.push({ component: 'Pilot', severity: 'warn', reason: `Jumlah Pilot = ${loc.pilotCount}, tetapi nama pilot individual tidak diisi.` });
  else items.push({ component: 'Pilot', severity: 'fail', reason: 'Tidak ada pilot tercatat.' });

  if (certified.length) items.push({ component: 'Pilot bersertifikat', severity: 'ok', reason: `${certified.length} pilot memiliki nomor SIDOPI.` });
  else
    items.push({
      component: 'Pilot bersertifikat',
      severity: r.noCertifiedPilot,
      reason: `Tidak ada nomor SIDOPI pada data pilot individual${loc.certifiedPilotCountDeclared ? ` (kolom jumlah bersertifikat menyatakan ${loc.certifiedPilotCountDeclared})` : ''}.`,
    });

  if (vos.length) items.push({ component: 'Visual Observer', severity: 'ok', reason: `${vos.length} VO tercatat.` });
  else items.push({ component: 'Visual Observer', severity: r.noVo, reason: 'Tidak ada VO tercatat.' });

  const aw = loc.dronePool.airworthyUnits;
  if (aw === null) items.push({ component: 'Drone layak pakai', severity: r.unknownValue, reason: 'Jumlah drone layak pakai tidak diisi.' });
  else if (aw <= 0) items.push({ component: 'Drone layak pakai', severity: 'fail', reason: `Tidak ada drone layak pakai (total drone: ${loc.dronePool.totalUnits ?? '-'}).` });
  else if (loc.dronePool.airworthiness === 'TIDAK_LAIK')
    items.push({ component: 'Drone layak pakai', severity: 'warn', reason: `${aw} unit layak pakai, namun status kelaikan/sertifikasi: "${loc.dronePool.airworthinessRaw}".` });
  else items.push({ component: 'Drone layak pakai', severity: 'ok', reason: `${aw} dari ${loc.dronePool.totalUnits ?? '-'} drone layak pakai.` });

  items.push(...locationEnvironmentItems(loc, r));
  return result(items);
}

/** Kesiapan rencana penempatan lokal. */
export function evaluatePlanReadiness(
  plan: DeploymentPlan,
  idx: SourceIndex,
  conflicts: ConflictInfo[],
  r: ReadinessRuleConfig,
): ReadinessResult {
  const items: ReadinessItem[] = [];
  const loc = idx.locationById.get(plan.locationId);
  if (!loc) {
    return result([{ component: 'Lokasi', severity: 'fail', reason: 'Lokasi rencana tidak ditemukan pada data sumber saat ini.' }]);
  }
  const people = planPeople(plan, idx);
  const missing = people.filter((p) => !p.person);
  if (missing.length) items.push({ component: 'Data personel', severity: 'fail', reason: `${missing.length} personel terpilih tidak lagi ada di data sumber.` });

  const primary = people.find((p) => p.field === 'primaryPilotId')?.person;
  if (primary) items.push({ component: 'Pilot utama', severity: 'ok', reason: primary.name });
  else items.push({ component: 'Pilot utama', severity: 'fail', reason: 'Pilot utama belum dipilih.' });

  const pilots = people.filter((p) => p.person?.kind === 'pilot').map((p) => p.person!);
  const certified = pilots.filter((p) => p.hasCertificate);
  if (certified.length) items.push({ component: 'Pilot bersertifikat', severity: 'ok', reason: certified.map((p) => `${p.name} (${p.sidopiNumber})`).join(', ') });
  else
    items.push({
      component: 'Pilot bersertifikat',
      severity: r.planRequiresCertifiedPilot ? 'fail' : r.noCertifiedPilot,
      reason: pilots.length ? 'Pilot terpilih tidak memiliki nomor SIDOPI pada data individual.' : 'Belum ada pilot terpilih.',
    });

  const vos = people.filter((p) => p.person?.kind === 'vo');
  if (vos.length) items.push({ component: 'Visual Observer', severity: 'ok', reason: vos.map((v) => v.person!.name).join(', ') });
  else items.push({ component: 'Visual Observer', severity: r.planRequiresVo ? 'fail' : r.noVo, reason: 'Belum ada VO dalam tim.' });

  const droneQty = plan.team.drones.reduce((s, d) => s + d.quantity, 0);
  if (droneQty > 0) {
    const notAirworthy = plan.team.drones.filter((d) => idx.poolById.get(d.poolId)?.airworthiness === 'TIDAK_LAIK');
    items.push({
      component: 'Drone',
      severity: notAirworthy.length ? 'warn' : 'ok',
      reason: `${droneQty} unit dialokasikan${notAirworthy.length ? '; sebagian berasal dari pool berstatus "Tidak laik"' : ''}.`,
    });
  } else items.push({ component: 'Drone', severity: 'fail', reason: 'Belum ada drone dialokasikan.' });

  if (isScheduleValid(plan.schedule)) items.push({ component: 'Jadwal', severity: 'ok', reason: 'Tanggal & jam lengkap.' });
  else items.push({ component: 'Jadwal', severity: 'fail', reason: 'Tanggal/jam penempatan belum lengkap atau tidak valid.' });

  if (conflicts.length) items.push({ component: 'Konflik penugasan', severity: 'fail', reason: `${conflicts.length} konflik terdeteksi.` });
  else items.push({ component: 'Konflik penugasan', severity: 'ok', reason: 'Tidak ada konflik.' });

  items.push(...locationEnvironmentItems(loc, r));
  return result(items);
}

export const CATEGORY_STYLE: Record<ReadinessCategory, string> = {
  Ready: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Partially Ready': 'bg-amber-50 text-amber-800 border-amber-200',
  'Not Ready': 'bg-red-50 text-red-700 border-red-200',
};
