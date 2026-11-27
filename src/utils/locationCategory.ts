/** Klasifikasi jenis lokasi pantauan dari nama lokasi (fallback: unit kerja). */
import type { SourceLocation } from '@/types';

export type LocationCategory = 'pelabuhan' | 'bandara' | 'stasiun' | 'terminal' | 'rest_area' | 'jalan_tol' | 'jalan_arteri' | 'lainnya';

export const CATEGORY_ORDER: LocationCategory[] = ['pelabuhan', 'bandara', 'stasiun', 'jalan_tol', 'jalan_arteri', 'rest_area', 'terminal', 'lainnya'];

export const CATEGORY_LABEL: Record<LocationCategory, string> = {
  pelabuhan: 'Pelabuhan',
  bandara: 'Bandara',
  stasiun: 'Stasiun',
  terminal: 'Terminal',
  rest_area: 'Rest Area',
  jalan_tol: 'Jalan Tol',
  jalan_arteri: 'Jalan Arteri',
  lainnya: 'Lainnya',
};

/**
 * Urutan pengecekan penting: "Rest Area KM 57 Tol Jakarta–Cikampek" → Rest Area (bukan Jalan Tol),
 * "Terminal Penumpang Pelabuhan X" → Pelabuhan, "Terminal 3 Bandara Soetta" → Bandara.
 */
const RULES: [LocationCategory, RegExp][] = [
  ['rest_area', /\brest\s*area\b|\btempat\s+istirahat(?:\s+dan\s+pelayanan)?\b|\b(?:tip|rea)\s*(?:km\s*)?\d/i],
  ['bandara', /\bbandara\b|\bbandar\s+udara\b|\bairport\b|\blanud\b|\bupbu\b|\bavsec\b/i],
  ['pelabuhan', /\bpelabuhan\b|\bpel\.\s|\bdermaga\b|\bpenyeberangan\b|\bferry\b|\bseaport\b|\bport\b|\bharbou?r\b|\basdp\b|\bksop\b|\bkupp?\b|\bsyahbandar\b|\bmarina\b/i],
  ['stasiun', /\bstasiun\b|\bst\.\s|\bstation\b|\bkrl\b|\blrt\b|\bmrt\b|\bkereta\b|\bdaop\b|\bdivre\b/i],
  ['terminal', /\bterminal\b|\bhalte\b|\bbus\s*station\b/i],
  ['jalan_tol', /\btol\b|\bgerbang\s+tol\b|\bgt\.?\s|\bpintu\s+tol\b|\bexit\s+tol\b|\binterchange\b|\bsimpang\s+susun\b|\bkm\s*\d+/i],
  ['jalan_arteri', /\bjalan\b|\bjl\.?\s|\bjln\.?\s|\barteri\b|\bjalur\b|\bpantura\b|\bpansela\b|\blintas\b|\bruas\b|\bsimpang\b|\bpersimpangan\b|\bperempatan\b|\bbundaran\b|\bjembatan\b|\bflyover\b|\bunderpass\b|\bpos\s+(?:pam|yan|pantau)/i],
];

export function classifyText(text: string): LocationCategory {
  const t = text ?? '';
  for (const [cat, re] of RULES) if (re.test(t)) return cat;
  return 'lainnya';
}

/** Kategori lokasi: dari nama lokasi; bila tidak dikenali, dari nama asli baris lalu unit kerja. */
export function classifyLocation(loc: Pick<SourceLocation, 'name' | 'rowName' | 'unitKerja'>): LocationCategory {
  const own = classifyText(loc.name);
  // "Terminal Multipurpose" milik KSOP / "Terminal 2" milik UPBU → terminal pelabuhan/bandara, bukan terminal bus
  if (own === 'terminal') {
    const ctx = classifyText(`${loc.rowName} ${loc.unitKerja}`.replace(/\bterminal\b/gi, ' '));
    if (ctx === 'pelabuhan' || ctx === 'bandara' || ctx === 'stasiun') return ctx;
  }
  if (own !== 'lainnya') return own;
  for (const t of [loc.rowName, loc.unitKerja]) {
    const c = classifyText(t);
    if (c !== 'lainnya') return c;
  }
  return 'lainnya';
}
