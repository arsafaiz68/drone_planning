/** Utilitas teks & angka untuk data yang berasal dari Excel/Google Form. */

const HIDDEN_SPACES = /[   -​  　﻿]/g;

/** Normalisasi nama header: NBSP/zero-width → spasi, baris baru → spasi, spasi ganda dirapatkan, trim. */
export function normalizeHeader(header: string): string {
  return String(header ?? '')
    .replace(HIDDEN_SPACES, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Kunci pembanding header (huruf kecil, spasi di sekitar "/" dirapatkan). */
export function headerMatchKey(header: string): string {
  return normalizeHeader(header)
    .toLowerCase()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s*\)\s*/g, ')')
    .trim();
}

/** Rapikan nilai sel tanpa mengubah maknanya. */
export function cleanText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(HIDDEN_SPACES, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

const PLACEHOLDER_WORDS = new Set(['n/a', 'na', 'none', 'null', 'nil', 'tidak ada', 'belum ada', 'kosong', 'tidak tersedia']);

/**
 * True bila nilai merupakan placeholder kosong yang umum di form:
 * "", "-", "\"-\"", "_", "+", "0", "  -", dsb.
 */
export function isPlaceholder(value: unknown): boolean {
  const v = cleanText(value).replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  if (!v) return true;
  if (/^[-_+.\s0]+$/.test(v)) return true;
  return PLACEHOLDER_WORDS.has(v.toLowerCase());
}

/** Nilai tampilan: '' bila placeholder, selain itu teks yang sudah dirapikan. */
export function valueOrEmpty(value: unknown): string {
  return isPlaceholder(value) ? '' : cleanText(value);
}

/** Nama orang dianggap valid bila mengandung huruf dan bukan placeholder. */
export function isValidPersonName(value: unknown): boolean {
  const v = valueOrEmpty(value);
  return v.length > 0 && /[A-Za-zÀ-ÿ]/.test(v);
}

/**
 * Parse angka dari teks: "2", "2.0", "12 Mbps", "+100 mbps", "3,5".
 * Mengembalikan null bila tidak ada angka.
 */
export function parseNumber(value: unknown): number | null {
  const v = cleanText(value);
  if (!v) return null;
  const m = v.match(/-?\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Parse bilangan bulat non-negatif (jumlah pilot, drone, baterai). */
export function parseCount(value: unknown): number | null {
  const n = parseNumber(value);
  if (n === null || n < 0) return null;
  return Math.round(n);
}

/** Parse kecepatan upload. Rentang "2 Mbps - 17 Mbps" → angka terkecil (konservatif). */
export function parseUploadMbps(value: unknown): number | null {
  const v = cleanText(value).toLowerCase();
  if (!v || isPlaceholder(v)) return null;
  const nums = [...v.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(',', '.')));
  if (!nums.length) return null;
  let n = Math.min(...nums);
  if (/kbps/.test(v)) n = n / 1000;
  if (/gbps/.test(v)) n = n * 1000;
  return n;
}

/** Normalisasi nomor WA ke format 62xxxxxxxx (hanya untuk pencocokan & tautan). */
export function normalizePhone(value: unknown): string {
  let v = cleanText(value);
  if (!v || isPlaceholder(v)) return '';
  v = v.replace(/\.0+$/, ''); // "6281344508755.0" dari format angka
  let digits = v.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  else if (digits.startsWith('8')) digits = '62' + digits;
  return digits.length >= 9 ? digits : '';
}

export function waLink(normalizedPhone: string): string | null {
  return normalizedPhone ? `https://wa.me/${normalizedPhone}` : null;
}

/** Kunci pembanding nama (huruf kecil, tanpa tanda baca & spasi ganda). */
export function nameKey(value: unknown): string {
  return cleanText(value)
    .toLowerCase()
    .replace(/[^a-z0-9à-ÿ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Hash deterministik pendek (FNV-1a 32-bit, base36). */
export function shortHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, '0');
}

export function slugify(value: string): string {
  return (
    cleanText(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'sheet'
  );
}

/** Pisahkan daftar dipisah koma/titik koma (untuk "Komponen yang Masih Memerlukan..."). */
export function splitList(value: unknown): string[] {
  const v = valueOrEmpty(value);
  if (!v) return [];
  return v
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s && !isPlaceholder(s));
}

/** Pecah nama lokasi yang berisi beberapa titik ("A; B", "A, B"). Tidak menggabungkan/menghapus nilai asli. */
/** Kata awal yang menandai nama tempat baru (dipakai agar koma/"dan" biasa tidak ikut memecah). */
const PLACE_KEYWORDS =
  'pelabuhan|pel\\.|stasiun|st\\.|terminal|dermaga|bandara|bandar udara|bundaran|simpang|gerbang tol|gerbang|pintu tol|exit tol|tol|rest area|gt|km|pos|jembatan|halte|pantai|alun-alun';

const SPLIT_RE = new RegExp(
  // ; atau baris baru selalu memisah. Koma, "&", "dan", "serta" hanya bila diikuti kata tempat.
  `\\s*[;\\n]\\s*|\\s*(?:,|&|\\+|\\bdan\\b|\\bserta\\b)\\s*(?=["“]?(?:\\d+[.)]\\s*)?(?:${PLACE_KEYWORDS})(?:\\s|$))`,
  'i',
);

/**
 * Pecah nama lokasi yang berisi lebih dari satu tempat.
 * Contoh: "Pelabuhan Ciwandan, Pelabuhan BBJ" → ["Pelabuhan Ciwandan", "Pelabuhan BBJ"].
 * Awalan "KSOP Banten: ..." dibuang bila sisanya berisi beberapa tempat.
 * Mengembalikan [] bila hanya ada satu tempat.
 */
export function splitSubLocations(value: unknown): string[] {
  const v = valueOrEmpty(value);
  if (!v) return [];
  const clean = (s: string) =>
    s
      .replace(/^\s*(?:\d+[.)]|[-•*])\s*/, '') // penomoran "1." / "2)" / bullet
      .replace(/^["“”']+|["“”']+$/g, '')
      .replace(/[.,]+$/, '')
      .trim();
  const split = (s: string) => s.split(SPLIT_RE).map(clean).filter((x) => x && /[A-Za-zÀ-ÿ]/.test(x));
  let parts = split(v);
  // "KSOP Banten: Pelabuhan Ciwandan, Pelabuhan BBJ" → buang awalan sebelum ":"
  const m = /^([^:\n]{2,80}):\s*([\s\S]+)$/.exec(v);
  if (m) {
    const rest = split(m[2]);
    if (rest.length > 1) parts = rest;
  }
  const unique = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  return unique.length > 1 ? unique : [];
}

export function uid(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return `${prefix}_${rand}`;
}

/** Ubah handle/ID YouTube menjadi URL bila bentuknya jelas; selain itu null. */
export function toYoutubeUrl(value: unknown): string | null {
  const v = valueOrEmpty(value).replace(/^["']|["']$/g, '');
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  if (/^(www\.|m\.)?youtu(be\.com|\.be)\//i.test(v)) return `https://${v}`;
  if (/^@[\w.-]+$/.test(v)) return `https://www.youtube.com/${v}`;
  if (/^UC[\w-]{20,}$/.test(v)) return `https://www.youtube.com/channel/${v}`;
  return null;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(ymd: string | null | undefined): string {
  if (!ymd) return '-';
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function display(value: string | number | null | undefined, fallback = '-'): string {
  if (value === null || value === undefined) return fallback;
  const s = String(value).trim();
  return s ? s : fallback;
}
