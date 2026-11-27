# Drone Deployment Management Dashboard

Dashboard *map-first* untuk merencanakan penempatan tim pilot drone, VO, dan drone pada lokasi pemantauan operasional transportasi di seluruh Indonesia.

> **Prinsip utama:** Google Spreadsheet adalah **master data read-only**. Seluruh perencanaan penempatan dikelola **lokal** di browser (Local Storage) dan **tidak pernah** dikirim ke spreadsheet.

```
Google Spreadsheet ──(read-only)──► Apps Script Web App (GET, JSON) ──► React + Vite
                                                                          │
                                   Local Storage: drone_management_planning_v1 ◄─┘
                                   (rencana, tim, koordinat manual, catatan, preferensi)
```

## Fitur

| Modul | Isi |
|---|---|
| **Overview / Peta** | Peta Indonesia (OSM / Esri Satellite), marker clustering, legenda, tombol "Indonesia", floating stat cards, panel filter, drawer detail saat marker diklik, **rekap per jenis lokasi** (Pelabuhan, Bandara, Stasiun, Jalan Tol, Jalan Arteri, Rest Area, Terminal — klik untuk filter), panel lokasi tanpa koordinat dengan **deteksi koordinat otomatis** (usulan OSM Nominatim, perlu disetujui), mode "pilih koordinat di peta", grafik ringkasan (Recharts) |
| **Lokasi Pantauan** | Tabel seluruh baris spreadsheet: cari, filter, sorting, pagination; detail 7 tab (Overview, Tim, Drone, Streaming, Kondisi Lapangan, Kebutuhan, Penempatan) + tab Data asli. Tidak ada tombol edit data master |
| **Tim Drone** | Bentuk/edit/hapus template tim (pilot utama, pendamping, VO 1/2, drone) dari personel sumber |
| **Pilot dan VO** | Daftar personel dengan status sertifikasi dari nomor SIDOPI individual, kontak WA, penugasan lokal |
| **Inventaris Drone** | Pool drone per lokasi: jumlah, layak pakai, tipe, kelaikan, unit dialokasikan |
| **Perencanaan Penempatan** | Tambah, **Edit** (ID tetap, tanpa duplikat), **Pindah lokasi**, **Duplikasi** (ID baru), **Hapus** (konfirmasi) |
| **Jadwal Penugasan** | Linimasa per hari, daftar konflik (personel/drone, lokasi, tanggal, jam bentrok), personel multi-penugasan |
| **Kesiapan Operasional** | Evaluasi Ready / Partially Ready / Not Ready dengan alasan spesifik — terpisah untuk sumber lokasi vs rencana lokal; daftar komponen tindak lanjut |
| **Laporan** | 10 jenis laporan, filter (unit, lokasi, status penempatan, status kesiapan, rentang tanggal), export **Excel / CSV / JSON**, Excel lengkap semua laporan |
| **Pengaturan** | URL API & worksheet, uji koneksi, muat sumber dari file, export/import JSON perencanaan, import/export koordinat CSV, aturan kesiapan yang dapat diubah, multi-tim, kualitas data & pemetaan kolom, kapasitas Local Storage |

### Sinkronisasi data perencanaan (banyak perangkat)

Proyek ini open source: **siapa pun yang membuka website boleh melihat & mengubah data perencanaan** (rencana, tim lokal, koordinat manual, catatan, aturan kesiapan). **Spreadsheet sumber tetap read-only** dan tidak pernah disentuh.

**Mode bersama (bawaan)** — semua pengunjung berbagi satu file `planning.json` di repo GitHub khusus data, lewat endpoint server `GET/PUT /api/planning` ([server/planningHandler.ts](server/planningHandler.ts), dibungkus [netlify/functions/planning.mts](netlify/functions/planning.mts) dan [api/planning.ts](api/planning.ts) untuk Vercel).

Penyiapan oleh pemilik website (sekali saja):

1. Buat repo khusus data, mis. `drone_planning_data` (boleh publik), centang "Add a README". Jangan pakai repo kode — setiap simpan akan memicu deploy ulang.
2. Buat *fine-grained token*: akses hanya ke repo data, izin **Contents: Read and write**.
3. Di dashboard hosting isi variabel lingkungan lalu deploy ulang:

| Variabel | Isi |
|---|---|
| `GITHUB_DATA_TOKEN` | token dari langkah 2 |
| `GITHUB_DATA_REPO` | `username/drone_planning_data` |
| `GITHUB_DATA_BRANCH` | opsional, default `main` |
| `GITHUB_DATA_PATH` | opsional, default `planning.json` |

Catatan keamanan & perilaku:

* Token hanya ada di server hosting, tidak pernah dikirim ke browser, dan **jangan** ditaruh di `.env`/`VITE_*` (nilai `VITE_*` masuk ke bundle publik). Endpoint hanya bisa menulis satu file JSON itu, dengan validasi bentuk data & batas ukuran 2 MB.
* Bila data dirusak, versi lama bisa dipulihkan dari riwayat commit repo data (tautan tersedia di Pengaturan).
* Sinkron otomatis: saat aplikasi dibuka, ±3 detik setelah ada perubahan, tiap 1 menit, dan saat tab aktif/online kembali. Perubahan bersamaan digabung per rencana/tim/koordinat/catatan (merge 3 arah, yang terbaru menang; penghapusan ikut tersinkron).
* Basemap, tampilan statistik, **URL API & nama worksheet** tetap per perangkat — sumber data spreadsheet tidak bisa dialihkan lewat data bersama.
* Saat dijalankan lokal (`npm run dev`) endpoint tidak tersedia; aplikasi otomatis memakai data lokal saja.

**Mode lain** (Pengaturan › Sinkronisasi): *Repo GitHub pribadi* (token di perangkat sendiri) atau *Hanya lokal*.

`npm run check:readonly` hanya mengizinkan metode tulis di `src/services/githubSyncService.ts` dan endpoint server, dan hanya ke `api.github.com`.

### Aturan penting yang diimplementasikan

* **Status marker = status perencanaan lokal** (hijau/kuning/merah/biru/abu-abu), dibedakan dari kolom "Status Kesiapan" spreadsheet.
* **Koordinat tidak pernah dikarang.** File Excel tidak memiliki kolom koordinat; aplikasi hanya membaca koordinat yang ditulis eksplisit di kolom *Deskripsi Titik LOT* (bisa dimatikan). Sisanya: input manual / klik di peta / import CSV / **deteksi otomatis** → disimpan di `localCoordinates`. Deteksi otomatis mencari nama lokasi di OpenStreetMap Nominatim (hanya nama tempat + wilayah dari unit kerja yang dikirim, ±1 permintaan/detik) dan hanya menghasilkan *usulan* berkeyakinan tinggi/sedang/rendah; koordinat baru tersimpan setelah disetujui. Usulan disimpan terpisah di `drone_management_geocode_suggestions_v1`.
* **Sertifikasi pilot** dari nomor SIDOPI masing-masing pilot, **bukan** dari kolom "Jumlah Pilot Bersertifikat".
* **Konflik** dicek berbasis **tanggal + jam** (termasuk shift melewati tengah malam). Personel dikenali lintas baris via nomor WA ternormalisasi. Drone dibatasi "Jumlah Drone Layak Pakai" per pool pada waktu yang bersamaan.
* Bila ada konflik/kesalahan validasi, rencana **hanya dapat disimpan sebagai Draft** (Ready/Deployed diblokir).
* Rencana *Draft* melihat bentrok dengan semua rencana aktif, tetapi tidak menurunkan status rencana Planned/Ready/Deployed yang sudah ada.
* Default **1 rencana aktif per lokasi**; multi-tim dapat diaktifkan per lokasi atau global.
* Duplikat sumber diperingatkan, tidak digabung otomatis. Lihat [docs/DATA_MAPPING.md](docs/DATA_MAPPING.md).

## Struktur project

```
apps-script/
  Code.gs              ← API read-only (doGet saja)
  appsscript.json      ← manifest: scope spreadsheets.readonly
docs/DATA_MAPPING.md   ← hasil analisis Excel & pemetaan kolom
scripts/check-readonly.mjs
src/
  components/{layout,map,dashboard,locations,teams,personnel,drones,deployment,readiness,ui}
  pages/               ← 10 halaman + detail lokasi
  hooks/useDerived.ts  ← model turunan (sumber + lokal) yang konsisten untuk semua komponen
  services/
    spreadsheetApi.ts        ← fetch GET, timeout, retry, validasi respons, cache sumber
    normalizationService.ts  ← normalisasi header/nilai/status, ID stabil, duplikat, koordinat
    localStorageService.ts   ← load/validasi/migrasi/simpan, export/import, kapasitas
    conflictService.ts       ← konflik jadwal personel & drone, localAssignments
    readinessService.ts      ← evaluasi kesiapan sumber & rencana
    planningService.ts       ← validasi rencana, status marker, koordinat efektif
    reportService.ts / exportService.ts / fileImportService.ts
  stores/              ← Zustand: sourceStore (spreadsheet) TERPISAH dari planningStore (lokal), uiStore
  types/ utils/ constants/
tests/logic.test.ts    ← uji logika (vitest)
```

Komponen UI di `src/components/ui` mengikuti konvensi shadcn/ui (cva + tailwind-merge + `cn`) dan ditulis tanpa dependensi Radix agar ringan; Anda tetap dapat menambahkan komponen resmi dengan `npx shadcn@latest add <komponen>` bila diinginkan.

## 1. Instalasi lokal

Prasyarat: **Node.js 20+** dan npm.

```bash
npm install
cp .env.example .env        # lalu isi VITE_APPS_SCRIPT_URL (lihat langkah 2)
npm run dev                  # http://localhost:5173
```

Tanpa API pun aplikasi dapat diuji: buka **Pengaturan › Muat sumber dari file** dan pilih file `.xlsx` (dibaca di browser saja, tidak diunggah ke mana pun).

> Paket `xlsx` diambil dari CDN resmi SheetJS (`https://cdn.sheetjs.com/...`) karena versi di registry npm sudah usang. Bila jaringan kantor memblokir CDN tersebut, unduh tarball-nya lalu ubah entri di `package.json` menjadi `"xlsx": "file:./vendor/xlsx-0.20.3.tgz"`.

## 2. Konfigurasi Google Apps Script (API read-only)

1. Buka spreadsheet sumber → **Extensions › Apps Script**.
2. Ganti isi `Code.gs` dengan `apps-script/Code.gs`.
3. **Project Settings** → centang *Show "appsscript.json" manifest file in editor* → ganti isinya dengan `apps-script/appsscript.json` (scope dibatasi `spreadsheets.readonly`).
4. **Project Settings › Script properties** → tambahkan:
   * `SPREADSHEET_ID` = ID dari URL spreadsheet (`https://docs.google.com/spreadsheets/d/<ID>/edit`)
   * *(opsional)* `SHEET_NAMES` = `Form Responses 1` — membatasi worksheet yang diekspos
   * *(opsional)* `API_KEY` = string acak; lalu isi juga `VITE_API_KEY` di frontend
5. Uji di editor: pilih fungsi `testReadSpreadsheet` → **Run** → izinkan akses → lihat *Execution log* (harus menampilkan 44 kolom, 28 baris untuk file saat ini).
6. **Deploy › New deployment › Web app**:
   * *Execute as*: **Me**
   * *Who has access*: **Anyone**
7. Salin URL yang berakhiran `/exec` ke `VITE_APPS_SCRIPT_URL` (atau tempel di **Pengaturan** aplikasi).
8. Cek di browser: `<URL>/exec?action=health` harus mengembalikan `{"success":true,"readOnly":true,...}`.

Setiap kali `Code.gs` diubah, buat **versi deployment baru** (*Deploy › Manage deployments › Edit › New version*), kalau tidak URL lama tetap menjalankan kode lama.

### Akses Web App & konsekuensinya

| Pilihan | Dampak |
|---|---|
| **Anyone** (disarankan agar browser dapat membaca tanpa login) | Siapa pun yang mengetahui URL dapat membaca **seluruh isi** worksheet yang diekspos, termasuk **nama dan nomor WA personel**. Data tidak dapat diubah (skrip read-only + scope readonly), tetapi tetap merupakan paparan data pribadi. |
| **Anyone with Google account** / **Only myself** / **Anyone within [domain]** | Permintaan `fetch` lintas origin dari aplikasi biasanya **gagal** (dialihkan ke halaman login Google, respons HTML). Aplikasi akan menampilkan pesan bahwa respons bukan JSON. |

Mitigasi: batasi `SHEET_NAMES`, gunakan `API_KEY` (hanya penghalang ringan karena nilai `VITE_*` ikut masuk bundle frontend — **bukan** rahasia sungguhan), jangan sebarkan URL, dan nonaktifkan deployment bila tidak dipakai. Untuk proteksi nyata, letakkan API di belakang proxy ber-autentikasi.

Aplikasi **tidak menganggap API tersedia**: bila URL belum diatur, header menampilkan "API belum dikonfigurasi" dan halaman menampilkan petunjuk.

### Format respons

```json
{
  "success": true, "readOnly": true, "version": "1.0.0",
  "timestamp": "2026-11-12T01:00:00.000Z", "spreadsheetName": "…",
  "totalSheets": 1,
  "sheets": [{
    "sheetName": "Form Responses 1",
    "headers": ["Timestamp", "Unit Kerja / UPT", "Nama Lokasi Pantau Utama ", "…"],
    "normalizedHeaders": ["Timestamp", "Unit Kerja / UPT", "Nama Lokasi Pantau Utama", "…"],
    "headerKeys": ["Timestamp", "Unit Kerja / UPT", "Nama Lokasi Pantau Utama", "…"],
    "totalRows": 28,
    "rows": [{ "_rowNumber": 2, "Timestamp": "9/24/2026 12:57:00", "Unit Kerja / UPT": "…" }],
    "warnings": []
  }]
}
```

Error: `{"success": false, "error": "NOT_CONFIGURED|UNAUTHORIZED|SHEET_NOT_FOUND|SPREADSHEET_NOT_ACCESSIBLE|BAD_ACTION|INTERNAL_ERROR", "message": "…"}`.

## 3. Pengujian

```bash
npm run typecheck        # TypeScript strict
npm test                 # vitest: normalisasi, koordinat, konflik jadwal, validasi, Local Storage
npm run check:readonly   # memastikan tidak ada operasi tulis (Code.gs, manifest, frontend)
npm run build            # tsc -b && vite build
npm run preview
```

Checklist uji manual (sesuai kriteria penerimaan):

1. **Pengaturan** → isi URL → *Simpan & uji koneksi* → toast "Terhubung ke API"; header menunjukkan "API terhubung" dan waktu sinkron.
2. Buka spreadsheet → **Version history** → pastikan tidak ada perubahan setelah memakai aplikasi.
3. Peta menampilkan lokasi berkoordinat; *Tanpa koordinat* menampilkan sisanya → input koordinat manual → marker muncul (garis putus = manual).
4. Klik marker → drawer → *Rencanakan Penempatan* → isi jadwal, pilih pilot utama, VO, drone → *Simpan* → warna marker berubah.
5. *Edit Penempatan* → ubah pilot/jadwal → *Simpan Perubahan* → ID & jumlah rencana tetap, versi bertambah.
6. Buat rencana kedua yang memakai pilot sama pada jam beririsan → status Ready/Deployed tidak dapat dipilih; konflik tampil dengan nama, penempatan, lokasi, tanggal, jam.
7. *Pindah lokasi*, *Duplikasi*, *Hapus* (dengan konfirmasi).
8. Refresh browser → seluruh data tetap ada.
9. **Pengaturan** → *Export JSON* → *Reset data lokal* → *Import JSON* → data pulih.
10. **Laporan** → export Excel/CSV/JSON.
11. Uji responsif dengan DevTools (mobile ≈ 375 px, tablet ≈ 768 px, desktop ≥ 1280 px).

## 4. Deployment frontend

### Vercel
1. Push repo ke GitHub → *Import Project* di Vercel (framework: **Vite**).
2. *Environment Variables*: `VITE_APPS_SCRIPT_URL` (dan opsional `VITE_API_KEY`, `VITE_SHEET_NAMES`).
3. Build command `npm run build`, output `dist`. `vercel.json` sudah berisi rewrite SPA.

### Netlify
1. *Add new site › Import from Git*. `netlify.toml` sudah mengatur build & redirect SPA.
2. *Site settings › Environment variables* → `VITE_APPS_SCRIPT_URL`, lalu *Trigger deploy*.

Variabel `VITE_*` dibaca saat **build**; setelah mengubahnya, lakukan deploy ulang. URL API juga dapat dioverride per perangkat lewat halaman Pengaturan.

## 5. Catatan Local Storage

* Namespace `drone_management_planning_v1`; cache sumber terpisah di `drone_management_source_cache_v1`.
* Autosave setiap perubahan; validasi & sanitasi saat aplikasi dibuka (data rusak dibersihkan dan diperingatkan).
* Data **hanya ada di browser & perangkat tempat dibuat** — tidak tersinkron ke perangkat/pengguna lain. Gunakan Export/Import JSON untuk memindahkan atau mencadangkan.
* Peringatan muncul bila penyimpanan gagal atau pemakaian mendekati ~5 MB.
* Mode *private/incognito* menghapus data saat jendela ditutup.

## 6. Hal yang perlu diputuskan instansi

Aturan kesiapan default (mis. VO wajib untuk Ready, minimum 1 baterai, ambang upload tidak dinilai) **bukan standar teknis penerbangan**. Sesuaikan di **Pengaturan › Aturan evaluasi kesiapan** sesuai ketentuan yang berlaku.
