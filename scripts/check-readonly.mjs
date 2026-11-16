#!/usr/bin/env node
/**
 * Pemeriksa statis: memastikan tidak ada operasi tulis ke Google Spreadsheet.
 *  - apps-script/Code.gs tidak boleh memuat doPost / fungsi penulisan SpreadsheetApp.
 *  - Manifest Apps Script harus memakai scope spreadsheets.readonly.
 *  - Kode frontend tidak boleh melakukan fetch dengan method selain GET.
 * Jalankan: npm run check:readonly
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const errors = [];
const gas = readFileSync('apps-script/Code.gs', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const forbidden = [
  'doPost', 'appendRow', 'setValue', 'setValues', 'deleteRow', 'deleteRows', 'deleteColumn', 'insertRow', 'insertRows',
  'insertSheet', 'deleteSheet', 'clear(', 'clearContents', 'setFormula', 'setFormulas', 'setNote', 'setBackground',
  'getRange(', 'copyTo', 'moveTo', 'sort(', 'autoResize', 'setName', 'protect(', 'Sheets.Spreadsheets.Values',
];
for (const f of forbidden) if (gas.includes(f)) errors.push(`Code.gs memuat "${f}"`);

const manifest = JSON.parse(readFileSync('apps-script/appsscript.json', 'utf8'));
const scopes = manifest.oauthScopes ?? [];
if (scopes.length !== 1 || scopes[0] !== 'https://www.googleapis.com/auth/spreadsheets.readonly') errors.push('appsscript.json harus hanya memakai scope spreadsheets.readonly');

function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(n)) {
      const s = readFileSync(p, 'utf8');
      if (/method\s*:\s*['"](POST|PUT|PATCH|DELETE)['"]/i.test(s)) errors.push(`${p}: fetch dengan method tulis`);
      if (/navigator\.sendBeacon|XMLHttpRequest/.test(s)) errors.push(`${p}: sendBeacon/XMLHttpRequest tidak diizinkan`);
    }
  }
}
walk('src');

if (errors.length) {
  console.error('❌ Pemeriksaan read-only GAGAL:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log('✅ Tidak ditemukan operasi tulis ke Google Spreadsheet (Code.gs, manifest, frontend).');
