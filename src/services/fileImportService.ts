/**
 * Mode sumber alternatif: membaca file .xlsx / .csv / .json (respons API) secara lokal di browser.
 * Berguna untuk pengujian sebelum Web App Apps Script di-deploy.
 * File TIDAK diunggah ke mana pun dan spreadsheet sumber TIDAK diubah.
 */
import type { ApiResponse, ApiSheetRow } from '@/types';
import { normalizeHeader } from '@/utils/text';
import { validateApiResponse } from './spreadsheetApi';

function uniqueKeys(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((h, i) => {
    const base = normalizeHeader(h) || `Kolom ${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
}

/** Ubah matriks display value (baris pertama = header) menjadi bentuk sheet API. */
export function matrixToSheet(sheetName: string, matrix: string[][]) {
  const headers = (matrix[0] ?? []).map((h) => String(h ?? ''));
  const headerKeys = uniqueKeys(headers);
  const rows: ApiSheetRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r] ?? [];
    if (cells.every((c) => !String(c ?? '').trim())) continue;
    const obj: ApiSheetRow = { _rowNumber: r + 1 };
    headerKeys.forEach((k, i) => (obj[k] = String(cells[i] ?? '')));
    rows.push(obj);
  }
  return { sheetName, headers, normalizedHeaders: headers.map(normalizeHeader), headerKeys, totalRows: rows.length, rows };
}

export async function readSourceFile(file: File): Promise<ApiResponse> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.json')) {
    return validateApiResponse(JSON.parse(await file.text()));
  }
  if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv')) {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
    const sheets = wb.SheetNames.map((sn: string) => {
      const ws = wb.Sheets[sn];
      // raw:false → teks terformat (setara getDisplayValues)
      const matrix: unknown = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true });
      return matrixToSheet(sn, matrix as string[][]);
    });
    return { success: true, timestamp: new Date().toISOString(), spreadsheetName: file.name, readOnly: true, sheets };
  }
  throw new Error('Format file tidak didukung. Gunakan .xlsx, .csv, atau .json (respons API).');
}
