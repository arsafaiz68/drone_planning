#!/usr/bin/env node
/**
 * Pemeriksa statis: memastikan tidak ada operasi tulis ke Google Spreadsheet.
 *  - apps-script/Code.gs tidak boleh memuat doPost / fungsi penulisan SpreadsheetApp.
 *  - Manifest Apps Script harus memakai scope spreadsheets.readonly.
 *  - Kode frontend tidak boleh melakukan fetch dengan method selain GET, kecuali
 *    src/services/githubSyncService.ts (sinkronisasi data PERENCANAAN ke repo GitHub pengguna,
 *    hanya ke api.github.com — bukan ke spreadsheet).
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
      const isGithubSync = p.replace(/\\/g, '/').endsWith('src/services/githubSyncService.ts');
      if (isGithubSync) {
        if (/script\.google|googleapis|spreadsheet/i.test(s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''))) errors.push(`${p}: modul sinkron GitHub tidak boleh menyentuh Google`);
        if (!/GITHUB_API = 'https:\/\/api\.github\.com'/.test(s)) errors.push(`${p}: tujuan tulis harus api.github.com`);
      } else if (/method\s*:\s*['"](POST|PUT|PATCH|DELETE)['"]/i.test(s)) errors.push(`${p}: fetch dengan method tulis`);
      if (/navigator\.sendBeacon|XMLHttpRequest/.test(s)) errors.push(`${p}: sendBeacon/XMLHttpRequest tidak diizinkan`);
    }
  }
}
walk('src');

// Endpoint server sinkron bersama: hanya boleh menulis ke api.github.com, tidak menyentuh Google
for (const f of ['server/planningHandler.ts', 'api/planning.ts', 'netlify/functions/planning.mts']) {
  let s = '';
  try {
    s = readFileSync(f, 'utf8');
  } catch {
    continue;
  }
  const code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  if (/script\.google|googleapis|SpreadsheetApp/i.test(code)) errors.push(`${f}: endpoint sinkron tidak boleh menyentuh Google`);
  if (f.startsWith('server/') && !/const GITHUB_API = 'https:\/\/api\.github\.com'/.test(s)) errors.push(`${f}: tujuan tulis harus api.github.com`);
}

if (errors.length) {
  console.error('❌ Pemeriksaan read-only GAGAL:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log('✅ Tidak ditemukan operasi tulis ke Google Spreadsheet (Code.gs, manifest, frontend).');
