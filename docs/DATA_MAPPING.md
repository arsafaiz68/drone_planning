# Dokumentasi Analisis & Pemetaan Data

Sumber analisis: `Persiapan_Pantauan_Drone_Angkutan_Natal_dan_Tahun_Baru_2026_2027_Jawaban.xlsx` (respons Google Form).

## 1. Ringkasan struktur file

| Item | Hasil |
|---|---|
| Jumlah worksheet | **1** — `Form Responses 1` |
| Jumlah kolom | **44** = 42 kolom acuan + `Timestamp` (kolom 1) + `Tanda Tangan Koordinator Lapangan` (kolom 44) |
| Jumlah baris data | **28** (baris 2–29) |
| Kolom koordinat | **Tidak ada** (tidak ada Latitude/Longitude/Koordinat) |
| Kolom provinsi | **Tidak ada** → filter Provinsi dinonaktifkan otomatis |
| ID lokasi | **Tidak ada** → dibuat ID internal di frontend |

### Header yang memerlukan normalisasi

| Header asli (persis) | Masalah |
|---|---|
| `Nama Lokasi Pantau Utama ` | spasi di akhir |
| `Pola Penugasan/Shift ` | spasi di akhir |
| ` Status Kelaikan/Sertifikasi Drone` | spasi di awal |
| `Kualitas/Resolusi Live Streaming yang Dapat Digunakan  ` | 2 spasi di akhir |
| `Status Kesiapan Operasional Pantauan Drone  ` | 2 spasi di akhir |
| `Uraian Kendala/Kebutuhan yang Masih Harus Dipenuhi  ` | 2 spasi di akhir |
| ` Tanda Tangan Koordinator Lapangan` | spasi di awal (kolom tambahan) |

Normalisasi (Apps Script `normalizeHeader_` & frontend `normalizeHeader`): NBSP/zero-width → spasi, baris baru → spasi, spasi ganda dirapatkan, trim. Header asli tetap dikembalikan di `headers`; kunci objek baris memakai `headerKeys` (header ternormalisasi, unik).

## 2. Tipe & variasi data yang ditemukan

| Kolom | Temuan | Penanganan |
|---|---|---|
| Jumlah Pilot/Drone/Baterai | angka (di Excel terbaca `2.0`), `getDisplayValues` → `2` | `parseCount` |
| Kecepatan Upload | teks bebas: `10 Mbps`, `10MBPS`, `+100 mbps`, `2 Mbps - 17 Mbps`, `12`, `-` | `parseUploadMbps` (angka terkecil pada rentang); nilai asli tetap ditampilkan |
| Daya Tahan Baterai | angka tanpa satuan: `0`…`45`, `3850` | ditampilkan apa adanya; satuan tidak diasumsikan |
| Nomor WA | `0853…`, `+62821…`, `6281344508755.0`, `89674039954` | `normalizePhone` → `62…` hanya untuk pencocokan & tautan wa.me |
| Placeholder kosong | `-`, `"-"`, `_`, `"_"`, `+`, `0`, `   -` | `isPlaceholder` → dianggap kosong |
| Nama lokasi multi-tempat | `Pelabuhan Ciwandan, Pelabuhan BBJ`, `Pelabuhan Labuan Bajo; Terminal Multipurpose`, `"Pelabuhan bulang linggi", "Pelabuhan ASDP"` | **dipecah otomatis** menjadi beberapa lokasi (lihat §5a); tim & drone baris tetap satu. Dapat dimatikan di Pengaturan › Lokasi multi-tempat |
| Status Lokasi | `Reguler`, `Strategis (24 Jam)`, kosong pada 21 baris | kosong → "(Tidak diisi)" |
| Status Kesiapan | `Siap operasional`, `Siap operasional dengan catatan`, `Belum siap operasional` | `READY` / `READY_WITH_NOTES` / `NOT_READY` |
| Uji Live Streaming | `Sudah diuji dan berhasil`, `Sudah diuji tetapi masih terdapat kendala`, `Belum dilakukan pengujian`, `Tidak dapat melakukan live streaming` | `SUCCESS` / `ISSUE` / `NOT_TESTED` / `CANNOT` |
| Take-off/Landing | `Aman dan siap digunakan`, `Tersedia, tetapi perlu sterilisasi/pengamanan area` | `SAFE` / `NEEDS_STERILIZATION` |
| VLOS | `Memadai`, `Sebagian terhalang` | `ADEQUATE` / `PARTIAL` |
| Koordinasi | `Sudah dilakukan`, `Sedang dalam proses`, `Belum dilakukan`, `Tidak diperlukan` | `DONE` / `IN_PROGRESS` / `NOT_DONE` / `NOT_REQUIRED` |
| Kelaikan Drone | `Laik`, `Tidak laik` | `LAIK` / `TIDAK_LAIK` |
| Komponen perlu dipenuhi | daftar dipisah koma (`Pilot, Drone, Baterai…`) | dipecah menjadi daftar; `Tidak ada kendala` diabaikan |

## 3. Koordinat

Tidak ada kolom koordinat. Namun kolom **Deskripsi Titik LOT** pada sebagian respons memuat koordinat yang ditulis eksplisit oleh responden. Aplikasi membaca **hanya** pola berikut (opsi dapat dimatikan di Pengaturan):

* pasangan desimal dengan titik desimal: `-8.142966,114.400149`, `(-7.196420, 112.734244)`, `-5.870136°\n105.754547°`
* derajat-menit-detik dengan arah: `5° 52′ 14″ S, 105° 45′ 16″ E`, `5°43'29.5"S 105°40'07.5"E`
* harus berada di dalam batas wilayah Indonesia (lat −11.5…6.5, lon 94…141.5)

Hasil pada file ini: **12 dari 28 lokasi** memiliki koordinat yang terbaca. Yang **tidak** dibaca dan ditandai "perlu input manual":

* baris 5 & 13 (Sorong): `-8774879, 131,2467125` — tanpa titik desimal, ambigu
* baris 6 (Baubau): Plus Code `GJV6+Q38` — butuh geocoding/referensi, tidak dikira-kira

Lokasi lain hanya berisi deskripsi tempat (mis. "Lapangan Parkir Mobil") → tidak ada marker; tersedia input manual / pilih di peta / import CSV (disimpan di `localCoordinates`, Local Storage).

## 4. Duplikat & data bermasalah (tidak digabung otomatis)

| Grup | Baris | Alasan |
|---|---|---|
| Pelabuhan Gilimanuk | 3, 26 | nama lokasi sama |
| Pelabuhan Belawan | 16, 17 | nama lokasi sama (koordinator sama, isian berbeda) |
| Bakauheni | 7, 15 | unit kerja & nomor koordinator sama |
| Tanjung Perak | 8, 12 | unit kerja & nomor koordinator sama |
| Baris 14 (BTP Bandung) | 14 | hampir semua sel berisi `1` → ditandai "data tidak valid", tetap ditampilkan |

Temuan lain yang diperingatkan per baris:

* Kolom **Jumlah Pilot Bersertifikat** sering tidak sesuai jumlah nomor SIDOPI individual (contoh: kolom menyatakan 9, namun SIDOPI Pilot 1 & 2 kosong). Status sertifikasi pilot **selalu** dari nomor SIDOPI individual.
* Orang yang sama di dua slot pada baris yang sama (mis. Pilot 1 = VO 1).
* Jumlah drone layak pakai melebihi jumlah drone (bila terjadi).

## 5. Identitas internal (tidak ditulis ke spreadsheet)

```
ID lokasi   = loc_<slug-worksheet>_r<nomor-baris>_<fingerprint>
fingerprint = FNV-1a( worksheet | Timestamp | Unit Kerja | Nama Lokasi )
ID personel = <ID lokasi>::pilot1 | pilot2 | vo1 | vo2
ID pool drone = <ID lokasi>
ID tim drone  = <ID lokasi>::team   (otomatis, 1 baris spreadsheet = 1 Tim Drone)
identityKey personel = tel:<nomor WA ternormalisasi>  (atau name:<nama> bila nomor kosong)
```

Bila baris bergeser (mis. ada baris disisipkan), referensi lokal dicocokkan ulang lewat `fingerprint` (`reconcileLocationIds`). `identityKey` dipakai untuk mendeteksi orang yang sama di beberapa baris (contoh nyata: pilot yang sama tercatat di baris 7 dan 15).

### Tim Drone otomatis (`SourceTeam`, `buildSourceTeam`)

Setiap baris = Tim Drone yang bertugas di lokasi baris tersebut. Komposisinya diambil apa adanya:
pilot utama = Pilot 1 (atau Pilot 2 bila Pilot 1 kosong), pilot pendamping = Pilot 2, VO 1/VO 2,
drone = pool baris itu sebanyak `Jumlah Drone Layak Pakai` (tipe pertama). Nama: `Tim <Nama Lokasi>`,
ditambah `(baris N)` bila nama lokasi kembar. Kekurangan (tanpa pilot individual / tanpa VO / tanpa
drone layak) ditampilkan sebagai catatan. Tim ini read-only; untuk mengubahnya gunakan "Salin & ubah"
(menjadi tim lokal) atau ubah komposisi langsung di form penempatan.

### 5a. Baris multi-tempat (`splitRowLocation`)

Satu kantor/UPT bisa mengisi beberapa tempat dalam satu baris (mis. KSOP Banten: `Pelabuhan Ciwandan, Pelabuhan BBJ`).
Nama dipisah pada `;` / baris baru, atau pada koma, `dan`, `serta`, `&`, `+` yang diikuti kata tempat
(Pelabuhan, Terminal, Stasiun, Bandara, Dermaga, Rest Area, Gerbang/Pintu Tol, KM, Pos, Jembatan, Halte, dll.).
Awalan `"KSOP Banten: ..."` dibuang. Koma biasa (`Terminal Kampung Rambutan, Jakarta Timur`) tidak memecah.

```
bagian 1 : ID = ID baris (tidak berubah → rencana lama tetap terhubung)
bagian n : ID = <ID baris>-p<n>, fingerprint = <fingerprint>-p<n>
rowGroupId = ID baris · rowName = nama asli sel · partIndex / partCount
```

* Personel & pool drone **tidak diduplikasi**: dimiliki bagian 1 (`<ID baris>::pilot1`, pool `<ID baris>`) dan dipakai bersama,
  sehingga tim yang sama di dua lokasi pecahan pada jam yang sama tetap terdeteksi bentrok, dan kapasitas drone layak pakai dibagi.
* Tim Drone otomatis tetap **satu per baris** (`locationIds` berisi semua lokasi pecahan); `sourceTeamId(<id pecahan>)` adalah alias ke tim itu.
* Koordinat teks LOT dibagi per lokasi bila labelnya cocok dengan nama tempat (atau jumlahnya sama dengan jumlah tempat, berdasarkan urutan); bila tidak dapat dipastikan, hanya bagian 1 yang mewarisi dan bagian lain ditandai perlu input manual.
* Pecahan dari baris yang sama tidak dianggap duplikat.

## 6. Pemetaan kolom → model aplikasi

| # | Header spreadsheet | Field (`SourceLocation`) |
|---|---|---|
| – | Timestamp | `timestamp` (bagian fingerprint) |
| 1 | Unit Kerja / UPT | `unitKerja` |
| 2 | Nama Lokasi Pantau Utama | `name`, `subLocations` |
| 3 | Status Lokasi | `statusLokasi` |
| 4 | Pola Penugasan/Shift | `polaShift` (default pola shift saat membuat rencana) |
| 5 | Nama Koordinator Lapangan | `koordinatorName` |
| 6 | Nomor Kontak Koordinator (WA Aktif) | `koordinatorPhone`, `koordinatorPhoneNormalized` |
| 7 | Link Akun Youtube Untuk Live Streaming | `youtubeRaw`, `youtubeUrl` (hanya bila URL/@handle/ID channel jelas) |
| 8 | Jumlah Pilot | `pilotCount` |
| 9 | Jumlah Pilot Bersertifikat | `certifiedPilotCountDeclared` (informasi, bukan dasar sertifikasi) |
| 10–12 | Nama Pilot 1 / SIDOPI Pilot 1 / Kontak Pilot 1 | `personnel[role=pilot1]` |
| 13–15 | Nama Lengkap Pilot 2 / SIDOPI Pilot 2 / Kontak Pilot 2 | `personnel[role=pilot2]` |
| 16–17 | Nama Lengkap VO 1 / Kontak VO 1 | `personnel[role=vo1]` |
| 18–19 | Nama Lengkap VO 2 / Kontak VO 2 | `personnel[role=vo2]` |
| 20 | Jumlah Drone | `dronePool.totalUnits` |
| 21 | Jumlah Drone Layak Pakai | `dronePool.airworthyUnits` (batas alokasi pada waktu bersamaan) |
| 22, 24 | Merk dan Tipe, Merk dan Tipe 2 | `dronePool.types[]` |
| 23 | Status Kelaikan/Sertifikasi Drone | `dronePool.airworthinessRaw`, `airworthiness` |
| 25 | Jumlah Total Baterai Drone yang Siap Pakai | `batteryCount` |
| 26 | Daya Tahan Baterai | `batteryEnduranceRaw` |
| 27 | Perangkat Encoder (Streaming) | `encoder` |
| 28 | Provider Internet Utama | `internetPrimary` |
| 29 | Provider Internet Cadangan | `internetBackup` |
| 30 | Kecepatan Upload Internet | `uploadSpeedRaw`, `uploadSpeedMbps` |
| 31 | Kualitas/Resolusi Live Streaming | `streamResolution` |
| 32 | Status Uji Coba Live Streaming | `streamTestRaw`, `streamTest` |
| 33 | Deskripsi Titik LOT Utama | `lotDescription` (+ sumber koordinat eksplisit) |
| 34 | Kondisi Titik Take-off/Landing | `takeoffRaw`, `takeoff` |
| 35 | Kondisi VLOS | `vlosRaw`, `vlos` |
| 36 | Identifikasi Potensi Hambatan/Risiko | `risks` |
| 37 | Area Terlarang (Restricted Area) Terdekat | `restrictedArea` |
| 38 | Status Koordinasi dengan Pihak Terkait | `coordinationRaw`, `coordination` |
| 39 | Pihak yang Telah Dikoordinasikan | `coordinatedParties` |
| 40 | Status Kesiapan Operasional Pantauan Drone | `readinessRaw`, `readiness` (tidak pernah diubah) |
| 41 | Komponen yang Masih Memerlukan Pemenuhan | `pendingComponents[]`, `pendingComponentsRaw` |
| 42 | Uraian Kendala/Kebutuhan | `constraints` |
| – | Tanda Tangan Koordinator Lapangan | hanya di tab "Data asli" |

Alias header (mis. `Nama Pilot 2` ↔ `Nama Lengkap Pilot 2`, kolom Latitude/Longitude/Koordinat/Provinsi bila kelak ditambahkan) didefinisikan di `src/constants/columns.ts`. Hasil pemetaan aktual dapat dilihat di aplikasi: **Pengaturan › Kualitas data & pemetaan kolom**.

## 7. Struktur Local Storage (`drone_management_planning_v1`)

```jsonc
{
  "version": 1, "createdAt": "...", "updatedAt": "...",
  "deploymentPlans": [ /* DeploymentPlan: id, name, locationId, schedule{startDate,endDate,startTime,endTime},
                          shiftPattern, priority, status, notes, team{teamName, primaryPilotId, secondPilotId,
                          vo1Id, vo2Id, drones[{poolId,typeLabel,quantity}]}, teamTemplateId,
                          createdAt, updatedAt, version, history[] */ ],
  "localTeams": [ /* template tim: komposisi + homeLocationId + metadata */ ],
  "localAssignments": [ /* indeks penugasan per personel/drone — diturunkan ulang dari deploymentPlans */ ],
  "localCoordinates": { "<locationId>": { "lat": 0, "lon": 0, "note": "", "createdAt": "", "updatedAt": "" } },
  "localNotes": { "<locationId>": { "text": "", "createdAt": "", "updatedAt": "" } },
  "userPreferences": { /* URL API override, basemap, aturan kesiapan, multi-tim, dll. */ }
}
```

Cache data sumber disimpan terpisah di `drone_management_source_cache_v1` agar data spreadsheet dan data perencanaan tidak tercampur.
