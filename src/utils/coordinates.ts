import { INDONESIA_BOUNDS } from '@/constants';
import type { Coordinate } from '@/types';
import { cleanText } from './text';

export function isWithinIndonesia(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= INDONESIA_BOUNDS.minLat &&
    lat <= INDONESIA_BOUNDS.maxLat &&
    lon >= INDONESIA_BOUNDS.minLon &&
    lon <= INDONESIA_BOUNDS.maxLon
  );
}

export function validateLatLon(lat: number, lon: number): string | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return 'Latitude dan longitude harus berupa angka.';
  if (lat < -90 || lat > 90) return 'Latitude harus di antara -90 dan 90.';
  if (lon < -180 || lon > 180) return 'Longitude harus di antara -180 dan 180.';
  if (!isWithinIndonesia(lat, lon)) return 'Koordinat berada di luar cakupan wilayah Indonesia.';
  return null;
}

/** Parse input manual "lat, lon" atau dua angka terpisah. */
export function parseLatLonInput(text: string): { lat: number; lon: number } | null {
  const m = cleanText(text).match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  return { lat: Number(m[1]), lon: Number(m[2]) };
}

function dmsToDecimal(deg: string, min: string, sec: string, hemi: string): number {
  const v = Number(deg) + Number(min || 0) / 60 + Number((sec || '0').replace(',', '.')) / 3600;
  const h = hemi.toUpperCase();
  return h === 'S' || h === 'B' || h === 'W' || h === 'LS' ? -v : v;
}

interface Found {
  lat: number;
  lon: number;
  index: number;
  raw: string;
}

/**
 * Ekstrak koordinat yang DITULIS EKSPLISIT di teks bebas (mis. kolom Deskripsi Titik LOT).
 * Tidak melakukan geocoding / perkiraan. Yang dikenali:
 *  1) Pasangan desimal dengan titik desimal: "-8.493188, 119.876491", "-5.870136°\n105.754547°"
 *  2) Derajat-menit-detik dengan arah: 5° 52′ 14″ S, 105° 45′ 16″ E  /  5°43'29.5"S 105°40'07.5"E
 * Pasangan di luar cakupan Indonesia, atau format ambigu seperti "-8774879, 131,2467125"
 * (tanpa titik desimal), diabaikan.
 */
export function extractCoordinatesFromText(text: string): { coords: Coordinate[]; hadCandidate: boolean } {
  const src = cleanText(text);
  if (!src) return { coords: [], hadCandidate: false };
  const found: Found[] = [];

  // 1) DMS
  const dms =
    /(\d{1,2})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:[.,]\d+)?)?\s*(?:["″”]|'')?\s*(LU|LS|[NSU])\b[\s,;]*(\d{1,3})\s*[°º]\s*(\d{1,2})\s*['′’]\s*(\d{1,2}(?:[.,]\d+)?)?\s*(?:["″”]|'')?\s*(BT|BB|[EWTB])\b/gi;
  for (const m of src.matchAll(dms)) {
    const latH = m[4].toUpperCase() === 'LU' ? 'N' : m[4].toUpperCase() === 'U' ? 'N' : m[4];
    const lonH = m[8].toUpperCase() === 'BT' ? 'E' : m[8].toUpperCase() === 'BB' ? 'W' : m[8].toUpperCase() === 'T' ? 'E' : m[8];
    const lat = dmsToDecimal(m[1], m[2], m[3] ?? '0', latH);
    const lon = dmsToDecimal(m[5], m[6], m[7] ?? '0', lonH);
    found.push({ lat, lon, index: m.index ?? 0, raw: m[0] });
  }

  // 2) Desimal (wajib ada titik desimal pada keduanya)
  const dec = /(-?\d{1,2}\.\d{3,})\s*°?\s*[,;\s]\s*(-?\d{2,3}\.\d{3,})\s*°?/g;
  for (const m of src.matchAll(dec)) {
    const idx = m.index ?? 0;
    if (found.some((f) => idx >= f.index && idx < f.index + f.raw.length)) continue;
    found.push({ lat: Number(m[1]), lon: Number(m[2]), index: idx, raw: m[0] });
  }

  const hadCandidate = found.length > 0 || /-?\d{5,}\s*,\s*\d{3},\d+/.test(src) || /[A-Z0-9]{4}\+[A-Z0-9]{2,}/.test(src);

  const coords = found
    .sort((a, b) => a.index - b.index)
    .filter((f) => isWithinIndonesia(f.lat, f.lon))
    .map<Coordinate>((f) => {
      // label = teks sebelum koordinat (setelah pemisah terakhir), mis. "Plaza Pelabuhan Labuan Bajo"
      const before = src.slice(0, f.index).split(/[;\n)]/).pop() ?? '';
      const label = before.replace(/[(:]+\s*$/, '').trim();
      return {
        lat: Number(f.lat.toFixed(6)),
        lon: Number(f.lon.toFixed(6)),
        source: 'lot-text',
        rawText: f.raw.trim(),
        label: label || undefined,
      };
    });
  return { coords, hadCandidate };
}

export function formatLatLon(lat: number, lon: number): string {
  return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}
