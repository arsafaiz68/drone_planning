/**
 * =====================================================================
 *  Drone Deployment Management Dashboard — READ-ONLY API
 *  Google Apps Script Web App
 * =====================================================================
 *
 *  Skrip ini HANYA MEMBACA Google Spreadsheet dan mengembalikan JSON.
 *  - Tidak ada doPost().
 *  - Tidak ada appendRow / setValue / setValues / deleteRow / insertRow /
 *    clear / setFormula atau fungsi penulisan lainnya.
 *  - Manifest (appsscript.json) membatasi OAuth scope ke
 *    https://www.googleapis.com/auth/spreadsheets.readonly sehingga
 *    Google sendiri akan menolak setiap upaya menulis ke spreadsheet.
 *
 *  KONFIGURASI
 *  1. Spreadsheet ID: isi Script Property "SPREADSHEET_ID"
 *     (Project Settings › Script properties) ATAU ubah DEFAULT_SPREADSHEET_ID di bawah.
 *     ID = bagian URL di antara /d/ dan /edit:
 *     https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit
 *  2. (Opsional) Script Property "SHEET_NAMES" = daftar worksheet dipisah koma
 *     yang boleh dibaca. Kosong = semua worksheet yang tidak tersembunyi.
 *     Data saat ini berada di worksheet "Form Responses 1".
 *  3. (Opsional) Script Property "API_KEY" = kunci sederhana. Bila diisi, setiap
 *     permintaan wajib menyertakan ?key=<API_KEY>.
 *
 *  ENDPOINT (GET)
 *   <WEB_APP_URL>?action=data                 → seluruh worksheet yang diizinkan
 *   <WEB_APP_URL>?action=data&sheets=A,B      → hanya worksheet A dan B (harus termasuk yang diizinkan)
 *   <WEB_APP_URL>?action=health               → status & daftar worksheet (tanpa isi)
 * =====================================================================
 */

var DEFAULT_SPREADSHEET_ID = ''; // ← boleh diisi langsung bila tidak memakai Script Properties
var DEFAULT_SHEET_NAMES = [];    // ← mis. ['Form Responses 1']; kosong = semua worksheet
var INCLUDE_HIDDEN_SHEETS = false;
var API_VERSION = '1.0.0';

/** Satu-satunya entry point HTTP. */
function doGet(e) {
  var started = Date.now();
  try {
    var params = (e && e.parameter) || {};
    checkApiKey_(params.key);
    var action = String(params.action || 'data').toLowerCase();
    var ss = openSpreadsheet_();
    var allowed = resolveSheets_(ss, params.sheets);

    if (action === 'health') {
      return json_({
        success: true,
        readOnly: true,
        version: API_VERSION,
        timestamp: new Date().toISOString(),
        spreadsheetName: ss.getName(),
        sheetNames: allowed.map(function (s) { return s.getName(); }),
        elapsedMs: Date.now() - started
      });
    }
    if (action !== 'data') {
      throw apiError_('BAD_ACTION', 'Parameter action tidak dikenal: "' + action + '". Gunakan action=data atau action=health.');
    }

    var sheets = allowed.map(readSheet_);
    return json_({
      success: true,
      readOnly: true,
      version: API_VERSION,
      timestamp: new Date().toISOString(),
      spreadsheetName: ss.getName(),
      totalSheets: sheets.length,
      sheets: sheets,
      elapsedMs: Date.now() - started
    });
  } catch (err) {
    return json_({
      success: false,
      readOnly: true,
      timestamp: new Date().toISOString(),
      error: (err && err.code) || 'INTERNAL_ERROR',
      message: (err && err.message) || String(err)
    });
  }
}

// --------------------------------------------------------------------- helpers

function getProp_(key) {
  try {
    return PropertiesService.getScriptProperties().getProperty(key) || '';
  } catch (e) {
    return '';
  }
}

function apiError_(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}

function checkApiKey_(provided) {
  var expected = getProp_('API_KEY');
  if (!expected) return; // API key tidak diaktifkan
  if (String(provided || '') !== expected) {
    throw apiError_('UNAUTHORIZED', 'API key tidak valid atau tidak disertakan (parameter ?key=).');
  }
}

function openSpreadsheet_() {
  var id = (getProp_('SPREADSHEET_ID') || DEFAULT_SPREADSHEET_ID || '').trim();
  if (!id) {
    throw apiError_('NOT_CONFIGURED', 'Spreadsheet ID belum dikonfigurasi. Isi Script Property "SPREADSHEET_ID" atau DEFAULT_SPREADSHEET_ID.');
  }
  try {
    return SpreadsheetApp.openById(id);
  } catch (e) {
    throw apiError_('SPREADSHEET_NOT_ACCESSIBLE', 'Spreadsheet tidak dapat dibuka. Periksa ID dan pastikan akun deployer memiliki akses baca. Detail: ' + e.message);
  }
}

function splitNames_(value) {
  return String(value || '')
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length > 0; });
}

/** Worksheet yang boleh dibaca = konfigurasi server ∩ permintaan klien. */
function resolveSheets_(ss, requested) {
  var configured = splitNames_(getProp_('SHEET_NAMES'));
  if (!configured.length) configured = DEFAULT_SHEET_NAMES.slice();
  var all = ss.getSheets().filter(function (s) { return INCLUDE_HIDDEN_SHEETS || !s.isSheetHidden(); });
  var allowed = configured.length
    ? all.filter(function (s) { return configured.indexOf(s.getName()) !== -1; })
    : all;
  if (configured.length && !allowed.length) {
    throw apiError_('SHEET_NOT_FOUND', 'Tidak ada worksheet yang cocok dengan konfigurasi SHEET_NAMES: ' + configured.join(', '));
  }
  var req = splitNames_(requested);
  if (!req.length) return allowed;
  var picked = allowed.filter(function (s) { return req.indexOf(s.getName()) !== -1; });
  if (!picked.length) {
    throw apiError_('SHEET_NOT_FOUND', 'Worksheet yang diminta tidak ditemukan atau tidak diizinkan: ' + req.join(', '));
  }
  return picked;
}

/**
 * Normalisasi nama header: NBSP / zero-width space → spasi, baris baru → spasi,
 * spasi ganda dirapatkan, trim. Header asli tetap dikembalikan di "headers".
 */
function normalizeHeader_(h) {
  return String(h == null ? '' : h)
    .replace(/[   -​  　﻿]/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Baca satu worksheet dengan getDataRange().getDisplayValues() — tidak ada operasi tulis. */
function readSheet_(sheet) {
  var name = sheet.getName();
  var warnings = [];
  var values = sheet.getDataRange().getDisplayValues();

  if (!values.length || (values.length === 1 && values[0].every(function (v) { return String(v).trim() === ''; }))) {
    return { sheetName: name, headers: [], normalizedHeaders: [], headerKeys: [], totalRows: 0, rows: [], warnings: ['Worksheet kosong.'] };
  }

  var headers = values[0].map(function (h) { return String(h); });
  var normalized = headers.map(normalizeHeader_);
  var seen = {};
  var headerKeys = normalized.map(function (h, i) {
    var base = h || ('Kolom ' + (i + 1));
    if (!h) warnings.push('Header kolom ke-' + (i + 1) + ' kosong; dinamai "' + base + '".');
    seen[base] = (seen[base] || 0) + 1;
    if (seen[base] > 1) {
      warnings.push('Header "' + base + '" muncul lebih dari sekali; salinan ke-' + seen[base] + ' dinamai "' + base + ' (' + seen[base] + ')".');
      return base + ' (' + seen[base] + ')';
    }
    return base;
  });

  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var line = values[r];
    var empty = true;
    for (var c = 0; c < line.length; c++) {
      if (String(line[c]).trim() !== '') { empty = false; break; }
    }
    if (empty) continue; // baris kosong dilewati, nomor baris asli tetap dicatat pada baris lain
    var obj = { _rowNumber: r + 1 };
    for (var k = 0; k < headerKeys.length; k++) {
      obj[headerKeys[k]] = k < line.length ? String(line[k]) : '';
    }
    rows.push(obj);
  }

  return {
    sheetName: name,
    headers: headers,
    normalizedHeaders: normalized,
    headerKeys: headerKeys,
    totalRows: rows.length,
    rows: rows,
    warnings: warnings
  };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// --------------------------------------------------------------------- pengujian manual

/** Jalankan dari editor Apps Script (Run › testReadSpreadsheet) untuk menguji pembacaan. */
function testReadSpreadsheet() {
  var out = JSON.parse(doGet({ parameter: { action: 'data' } }).getContent());
  if (!out.success) {
    Logger.log('GAGAL: ' + out.error + ' — ' + out.message);
    return;
  }
  Logger.log('Spreadsheet: ' + out.spreadsheetName + ' | worksheet: ' + out.totalSheets);
  out.sheets.forEach(function (s) {
    Logger.log('- ' + s.sheetName + ': ' + s.headers.length + ' kolom, ' + s.totalRows + ' baris data' + (s.warnings.length ? ' | peringatan: ' + s.warnings.join(' ') : ''));
  });
}

function testHealth() {
  Logger.log(doGet({ parameter: { action: 'health' } }).getContent());
}
