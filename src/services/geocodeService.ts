/**
 * Deteksi koordinat otomatis lewat OpenStreetMap Nominatim (GET, tanpa API key).
 * Hasilnya hanya USULAN — koordinat baru tersimpan setelah disetujui pengguna.
 * Yang dikirim ke Nominatim hanya nama tempat publik (+ wilayah dari nama unit kerja), tidak ada data personel.
 * Kebijakan Nominatim: maks. 1 permintaan/detik, tanpa autocomplete → antrean berurutan dengan jeda.
 */
import type { SourceLocation } from '@/types';
import { isWithinIndonesia } from '@/utils/coordinates';
import { classifyLocation, type LocationCategory } from '@/utils/locationCategory';
import { nameKey } from '@/utils/text';

export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
export const NOMINATIM_DELAY_MS = 1100;

export type GeocodeConfidence = 'high' | 'medium' | 'low';

export interface GeocodeCandidate {
  lat: number;
  lon: number;
  displayName: string;
  osmClass: string;
  osmType: string;
  score: number;
  confidence: GeocodeConfidence;
  query: string;
  /** Hasil pencarian kata pembeda saja (mis. kecamatan) — perkiraan area, bukan titik tempatnya. */
  approximate?: boolean;
}

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
  category?: string;
  class?: string;
  type?: string;
  importance?: number;
}

/** Kata umum yang tidak membedakan tempat (diabaikan saat mencocokkan nama). */
const STOPWORDS = new Set(
  'pelabuhan pel dermaga penyeberangan bandara bandar udara internasional stasiun st terminal tipe a b c rest area km tol gerbang gt pintu jalan jl jln raya arteri simpang kawasan titik lokasi pantau utama pos dan di kota kabupaten kab provinsi'.split(' '),
);

const tokens = (s: string) =>
  nameKey(s)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));

/** Wilayah dari nama unit kerja, mis. "KSOP Kelas I Banten" → "Banten". */
export function regionFromUnit(unit: string): string {
  return (unit || '')
    .replace(/\(.*?\)/g, ' ')
    .replace(
      /\b(kantor|ksop|ksu|kupp|upp|kantor unit penyelenggara pelabuhan|kesyahbandaran|otoritas|pelabuhan|utama|kelas|[ivx]+|bptd|balai|pengelola|transportasi|darat|wilayah|upbu|unit penyelenggara|bandar|udara|bandara|otban|btp|btp|perkeretaapian|daop|divre|ditjen|direktorat|jenderal|dinas|perhubungan|dishub|provinsi|kabupaten|kab|kota|polda|polres|satlantas|asdp|cabang|pt|persero|uptd|upt|tbk|dan)\b\.?/gi,
      ' ',
    )
    .replace(/[^A-Za-zÀ-ÿ\s-]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Nama lokasi yang dibersihkan untuk pencarian (tanpa isi kurung / keterangan "titik ..."). */
export function searchName(name: string): string {
  return (name || '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(titik|lokasi)\s+(pantau|pantauan|lot|take-?off)\b.*$/i, ' ')
    .replace(/["“”]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function buildQueries(loc: Pick<SourceLocation, 'name' | 'unitKerja' | 'provinsi'>): string[] {
  const n = searchName(loc.name);
  const region = loc.provinsi || regionFromUnit(loc.unitKerja);
  const qs = [region && !nameKey(n).includes(nameKey(region)) ? `${n}, ${region}` : '', n].filter(Boolean);
  return [...new Set(qs)];
}

const TYPE_MATCH: Record<LocationCategory, (cls: string, type: string, display: string) => boolean> = {
  pelabuhan: (c, t, d) =>
    ['ferry_terminal', 'harbour', 'port', 'pier', 'marina', 'dock', 'quay'].includes(t) || c === 'harbour' || /pelabuhan|dermaga|port/i.test(d),
  bandara: (c, t, d) => c === 'aeroway' || t === 'aerodrome' || /bandar(a| udara)|airport/i.test(d),
  stasiun: (c, t, d) => (c === 'railway' && ['station', 'halt', 'stop'].includes(t)) || /stasiun|station/i.test(d),
  terminal: (_c, t, d) => ['bus_station', 'station', 'bus_stop'].includes(t) || /terminal/i.test(d),
  rest_area: (_c, t, d) => ['rest_area', 'services'].includes(t) || /rest area/i.test(d),
  jalan_tol: (c, t, d) => (c === 'highway' && ['motorway', 'motorway_link', 'motorway_junction', 'toll_booth'].includes(t)) || t === 'toll_booth' || /\btol\b/i.test(d),
  jalan_arteri: (c, t) => c === 'highway' && ['trunk', 'primary', 'secondary', 'tertiary', 'trunk_link', 'primary_link'].includes(t),
  lainnya: () => false,
};

/** Skor 0..1: kecocokan nama (60%), jenis tempat (30%), wilayah (10%). */
export function scoreResult(
  r: Pick<NominatimResult, 'display_name' | 'name' | 'class' | 'category' | 'type'>,
  loc: Pick<SourceLocation, 'name' | 'rowName' | 'unitKerja' | 'provinsi'>,
): { score: number; confidence: GeocodeConfidence } {
  const want = tokens(searchName(loc.name));
  const haveName = new Set(tokens(`${r.name ?? ''}`));
  const haveAll = new Set(tokens(r.display_name));
  let nameScore: number;
  if (!want.length) nameScore = 0.3;
  else {
    const hitName = want.filter((t) => haveName.has(t)).length / want.length;
    const hitAll = want.filter((t) => haveAll.has(t)).length / want.length;
    nameScore = Math.max(hitName, hitAll * 0.8);
  }
  const cat = classifyLocation({ name: loc.name, rowName: loc.rowName, unitKerja: loc.unitKerja });
  const cls = r.class ?? r.category ?? '';
  const typeScore = cat === 'lainnya' ? 0.5 : TYPE_MATCH[cat](cls, r.type ?? '', `${r.name ?? ''} ${r.display_name}`) ? 1 : 0;
  const region = (loc.provinsi || regionFromUnit(loc.unitKerja)).toLowerCase();
  const regionScore = !region ? 0.5 : region.split(/\s+/).some((w) => w.length > 2 && r.display_name.toLowerCase().includes(w)) ? 1 : 0;
  const score = Number((nameScore * 0.6 + typeScore * 0.3 + regionScore * 0.1).toFixed(2));
  const confidence: GeocodeConfidence = score >= 0.75 && nameScore >= 0.99 ? 'high' : score >= 0.5 ? 'medium' : 'low';
  return { score, confidence };
}

export async function geocodeLocation(
  loc: Pick<SourceLocation, 'name' | 'rowName' | 'unitKerja' | 'provinsi'>,
  opts: { signal?: AbortSignal; wait?: () => Promise<void> } = {},
): Promise<GeocodeCandidate[]> {
  const queries = buildQueries(loc);
  // upaya terakhir: kata pembeda saja (mis. "Ciwandan, Banten") → hanya perkiraan area, selalu keyakinan rendah
  const distinct = tokens(searchName(loc.name)).join(' ');
  const region = loc.provinsi || regionFromUnit(loc.unitKerja);
  const fallback = distinct && nameKey(distinct) !== nameKey(searchName(loc.name)) ? (region ? `${distinct}, ${region}` : distinct) : '';
  if (fallback && !queries.includes(fallback)) queries.push(fallback);
  for (let i = 0; i < queries.length; i++) {
    const isFallback = queries[i] === fallback;
    if (i > 0 && opts.wait) await opts.wait();
    const q = queries[i];
    const url = `${NOMINATIM_URL}?${new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'id', limit: '5', 'accept-language': 'id' })}`;
    const res = await fetch(url, { signal: opts.signal, headers: { Accept: 'application/json' } });
    if (res.status === 429) throw new Error('Terlalu banyak permintaan ke Nominatim (429). Coba lagi beberapa menit lagi.');
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const data = (await res.json()) as NominatimResult[];
    const cands = data
      .map((r) => ({ r, lat: Number(r.lat), lon: Number(r.lon) }))
      .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon) && isWithinIndonesia(x.lat, x.lon))
      .map(({ r, lat, lon }) => ({
        lat: Number(lat.toFixed(6)),
        lon: Number(lon.toFixed(6)),
        displayName: r.display_name,
        osmClass: r.class ?? r.category ?? '',
        osmType: r.type ?? '',
        query: q,
        approximate: isFallback,
        ...(isFallback ? { score: Math.min(scoreResult(r, loc).score, 0.4), confidence: 'low' as const } : scoreResult(r, loc)),
      }))
      .sort((a, b) => b.score - a.score);
    if (cands.length) return cands.slice(0, 3);
  }
  return [];
}
