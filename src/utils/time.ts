import type { Schedule } from '@/types';

/** Interval waktu dalam menit sejak epoch (UTC naif — jam dinding lokal, tanpa konversi zona). */
export interface Interval {
  start: number;
  end: number;
}

const MAX_DAYS = 400;

export function isValidDate(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTime(hm: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(hm)) return false;
  const [h, m] = hm.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

function dayMinutes(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 60000;
}

function timeMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

export function validateSchedule(s: Schedule): string[] {
  const errors: string[] = [];
  if (!isValidDate(s.startDate)) errors.push('Tanggal mulai belum diisi/valid.');
  if (!isValidDate(s.endDate)) errors.push('Tanggal selesai belum diisi/valid.');
  if (!isValidTime(s.startTime)) errors.push('Jam mulai belum diisi/valid.');
  if (!isValidTime(s.endTime)) errors.push('Jam selesai belum diisi/valid.');
  if (errors.length) return errors;
  if (dayMinutes(s.endDate) < dayMinutes(s.startDate)) errors.push('Tanggal selesai tidak boleh sebelum tanggal mulai.');
  const days = (dayMinutes(s.endDate) - dayMinutes(s.startDate)) / 1440 + 1;
  if (days > MAX_DAYS) errors.push(`Rentang penempatan maksimal ${MAX_DAYS} hari.`);
  return errors;
}

export function isScheduleValid(s: Schedule): boolean {
  return validateSchedule(s).length === 0;
}

/**
 * Jadwal = jendela harian [jam mulai, jam selesai] pada setiap tanggal dari tanggal mulai s.d. selesai.
 * Bila jam selesai <= jam mulai, jendela melewati tengah malam (mis. 20:00–08:00 berakhir esok hari).
 * Bila jam mulai = jam selesai, dianggap 24 jam.
 */
export function scheduleIntervals(s: Schedule): Interval[] {
  if (!isScheduleValid(s)) return [];
  const startDay = dayMinutes(s.startDate);
  const endDay = dayMinutes(s.endDate);
  const st = timeMinutes(s.startTime);
  const et = timeMinutes(s.endTime);
  const duration = et > st ? et - st : 1440 - st + et; // st==et → 1440
  const out: Interval[] = [];
  for (let day = startDay; day <= endDay; day += 1440) {
    const start = day + st;
    out.push({ start, end: start + duration });
  }
  // gabungkan interval yang bersinggungan (jadwal 24 jam berurutan)
  const merged: Interval[] = [];
  for (const iv of out) {
    const last = merged[merged.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else merged.push({ ...iv });
  }
  return merged;
}

/** Overlap pertama antar dua jadwal (berbasis tanggal + jam), atau null. */
export function findOverlap(a: Schedule, b: Schedule): Interval | null {
  const A = scheduleIntervals(a);
  const B = scheduleIntervals(b);
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    const start = Math.max(A[i].start, B[j].start);
    const end = Math.min(A[i].end, B[j].end);
    if (start < end) return { start, end };
    if (A[i].end < B[j].end) i++;
    else j++;
  }
  return null;
}

export function minutesToLabel(min: number): string {
  const d = new Date(min * 60000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function scheduleLabel(s: Schedule): string {
  if (!s.startDate) return 'Jadwal belum diisi';
  const range = s.startDate === s.endDate ? s.startDate : `${s.startDate} s.d. ${s.endDate}`;
  const overnight = isValidTime(s.startTime) && isValidTime(s.endTime) && timeMinutes(s.endTime) <= timeMinutes(s.startTime);
  return `${range} · ${s.startTime || '--:--'}–${s.endTime || '--:--'}${overnight && s.startTime !== s.endTime ? ' (+1 hari)' : ''}`;
}

/** Apakah jadwal menyentuh rentang tanggal [from, to] (inklusif). */
export function scheduleTouchesRange(s: Schedule, from: string, to: string): boolean {
  if (!isValidDate(s.startDate) || !isValidDate(s.endDate)) return false;
  if (from && isValidDate(from) && s.endDate < from) return false;
  if (to && isValidDate(to) && s.startDate > to) return false;
  return true;
}

export function todayYmd(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  if (!isValidDate(from) || !isValidDate(to) || to < from) return out;
  let cur = from;
  while (cur <= to && out.length < MAX_DAYS) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}
