/**
 * Pemetaan kolom spreadsheet → field aplikasi.
 *
 * `headers` berisi nama header acuan (dari skema yang diberikan pengguna dan
 * hasil analisis file Excel "Form Responses 1"). Pencocokan dilakukan setelah
 * normalisasi header (spasi ganda, non-breaking space, baris baru, huruf besar/kecil),
 * sehingga "Nama Lokasi Pantau Utama " (spasi di akhir) dan
 * " Status Kelaikan/Sertifikasi Drone" (spasi di awal) tetap cocok.
 *
 * Kolom tambahan yang tidak termasuk 42 kolom acuan tetapi ditemukan di file Excel:
 *  - "Timestamp" (cap waktu Google Form) — dipakai sebagai bagian identitas baris.
 *  - "Tanda Tangan Koordinator Lapangan" — hanya ditampilkan di data asli.
 *
 * Kolom koordinat TIDAK ditemukan di file Excel. Alias koordinat di bawah hanya
 * dipakai bila suatu saat kolom tersebut ditambahkan ke spreadsheet.
 */
export interface ColumnDef {
  field: string;
  label: string;
  group: string;
  headers: string[];
  optional?: boolean;
}

export const COLUMN_DEFS: ColumnDef[] = [
  { field: 'timestamp', label: 'Timestamp', group: 'Meta', headers: ['Timestamp', 'Cap waktu'], optional: true },
  // A. Identitas Lokasi
  { field: 'unitKerja', label: 'Unit Kerja / UPT', group: 'A. Identitas Lokasi', headers: ['Unit Kerja / UPT', 'Unit Kerja/UPT', 'Unit Kerja'] },
  { field: 'name', label: 'Nama Lokasi Pantau Utama', group: 'A. Identitas Lokasi', headers: ['Nama Lokasi Pantau Utama', 'Nama Lokasi'] },
  { field: 'statusLokasi', label: 'Status Lokasi', group: 'A. Identitas Lokasi', headers: ['Status Lokasi'] },
  // B. Koordinasi Lapangan
  { field: 'polaShift', label: 'Pola Penugasan/Shift', group: 'B. Koordinasi Lapangan', headers: ['Pola Penugasan/Shift', 'Pola Penugasan / Shift'] },
  { field: 'koordinatorName', label: 'Nama Koordinator Lapangan', group: 'B. Koordinasi Lapangan', headers: ['Nama Koordinator Lapangan'] },
  { field: 'koordinatorPhone', label: 'Nomor Kontak Koordinator (WA Aktif)', group: 'B. Koordinasi Lapangan', headers: ['Nomor Kontak Koordinator (WA Aktif)'] },
  { field: 'youtube', label: 'Link Akun Youtube Untuk Live Streaming', group: 'B. Koordinasi Lapangan', headers: ['Link Akun Youtube Untuk Live Streaming'] },
  // C. Data Pilot
  { field: 'pilotCount', label: 'Jumlah Pilot', group: 'C. Data Pilot', headers: ['Jumlah Pilot'] },
  { field: 'certifiedPilotCount', label: 'Jumlah Pilot Bersertifikat', group: 'C. Data Pilot', headers: ['Jumlah Pilot Bersertifikat'] },
  { field: 'pilot1Name', label: 'Nama Pilot 1', group: 'C. Data Pilot', headers: ['Nama Pilot 1', 'Nama Lengkap Pilot 1'] },
  { field: 'pilot1Sidopi', label: 'Nomor Sertifikat SIDOPI Pilot 1', group: 'C. Data Pilot', headers: ['Nomor Sertifikat SIDOPI Pilot 1'] },
  { field: 'pilot1Phone', label: 'Nomor Kontak Pilot 1 (WA Aktif)', group: 'C. Data Pilot', headers: ['Nomor Kontak Pilot 1 (WA Aktif)'] },
  { field: 'pilot2Name', label: 'Nama Lengkap Pilot 2', group: 'C. Data Pilot', headers: ['Nama Lengkap Pilot 2', 'Nama Pilot 2'] },
  { field: 'pilot2Sidopi', label: 'Nomor Sertifikat SIDOPI Pilot 2', group: 'C. Data Pilot', headers: ['Nomor Sertifikat SIDOPI Pilot 2'] },
  { field: 'pilot2Phone', label: 'Nomor Kontak Pilot 2 (WA Aktif)', group: 'C. Data Pilot', headers: ['Nomor Kontak Pilot 2 (WA Aktif)'] },
  // D. Visual Observer
  { field: 'vo1Name', label: 'Nama Lengkap VO 1', group: 'D. Data Visual Observer', headers: ['Nama Lengkap VO 1', 'Nama VO 1'] },
  { field: 'vo1Phone', label: 'Nomor Kontak VO 1 (WA Aktif)', group: 'D. Data Visual Observer', headers: ['Nomor Kontak VO 1 (WA Aktif)'] },
  { field: 'vo2Name', label: 'Nama Lengkap VO 2', group: 'D. Data Visual Observer', headers: ['Nama Lengkap VO 2', 'Nama VO 2'] },
  { field: 'vo2Phone', label: 'Nomor Kontak VO 2 (WA Aktif)', group: 'D. Data Visual Observer', headers: ['Nomor Kontak VO 2 (WA Aktif)'] },
  // E. Inventaris Drone
  { field: 'droneCount', label: 'Jumlah Drone', group: 'E. Inventaris Drone', headers: ['Jumlah Drone'] },
  { field: 'droneAirworthyCount', label: 'Jumlah Drone Layak Pakai', group: 'E. Inventaris Drone', headers: ['Jumlah Drone Layak Pakai'] },
  { field: 'droneType1', label: 'Merk dan Tipe', group: 'E. Inventaris Drone', headers: ['Merk dan Tipe', 'Merk dan Tipe 1'] },
  { field: 'droneAirworthiness', label: 'Status Kelaikan/Sertifikasi Drone', group: 'E. Inventaris Drone', headers: ['Status Kelaikan/Sertifikasi Drone'] },
  { field: 'droneType2', label: 'Merk dan Tipe 2', group: 'E. Inventaris Drone', headers: ['Merk dan Tipe 2'] },
  // F. Perlengkapan Operasional
  { field: 'batteryCount', label: 'Jumlah Total Baterai Drone yang Siap Pakai', group: 'F. Perlengkapan Operasional', headers: ['Jumlah Total Baterai Drone yang Siap Pakai'] },
  { field: 'batteryEndurance', label: 'Daya Tahan Baterai', group: 'F. Perlengkapan Operasional', headers: ['Daya Tahan Baterai'] },
  { field: 'encoder', label: 'Perangkat Encoder (Streaming) yang Digunakan', group: 'F. Perlengkapan Operasional', headers: ['Perangkat Encoder (Streaming) yang Digunakan'] },
  // G. Konektivitas
  { field: 'internetPrimary', label: 'Provider Internet Utama', group: 'G. Konektivitas Internet', headers: ['Provider Internet Utama'] },
  { field: 'internetBackup', label: 'Provider Internet Cadangan', group: 'G. Konektivitas Internet', headers: ['Provider Internet Cadangan'] },
  { field: 'uploadSpeed', label: 'Kecepatan Upload Internet', group: 'G. Konektivitas Internet', headers: ['Kecepatan Upload Internet'] },
  { field: 'streamResolution', label: 'Kualitas/Resolusi Live Streaming yang Dapat Digunakan', group: 'G. Konektivitas Internet', headers: ['Kualitas/Resolusi Live Streaming yang Dapat Digunakan'] },
  // H. Live Streaming
  { field: 'streamTest', label: 'Status Uji Coba Live Streaming', group: 'H. Kesiapan Live Streaming', headers: ['Status Uji Coba Live Streaming'] },
  // I. Lokasi Penerbangan
  { field: 'lotDescription', label: 'Deskripsi Titik LOT (Take-off/Landing) Utama', group: 'I. Kesiapan Lokasi Penerbangan', headers: ['Deskripsi Titik LOT (Take-off/Landing) Utama'] },
  { field: 'takeoff', label: 'Kondisi Titik Take-off/Landing', group: 'I. Kesiapan Lokasi Penerbangan', headers: ['Kondisi Titik Take-off/Landing'] },
  { field: 'vlos', label: 'Kondisi Visual Line of Sight (VLOS)', group: 'I. Kesiapan Lokasi Penerbangan', headers: ['Kondisi Visual Line of Sight (VLOS)'] },
  // J. Risiko & Koordinasi
  { field: 'risks', label: 'Identifikasi Potensi Hambatan/Risiko di Lokasi', group: 'J. Risiko dan Koordinasi', headers: ['Identifikasi Potensi Hambatan/Risiko di Lokasi'] },
  { field: 'restrictedArea', label: 'Area Terlarang (Restricted Area) Terdekat', group: 'J. Risiko dan Koordinasi', headers: ['Area Terlarang (Restricted Area) Terdekat'] },
  { field: 'coordination', label: 'Status Koordinasi dengan Pihak Terkait', group: 'J. Risiko dan Koordinasi', headers: ['Status Koordinasi dengan Pihak Terkait'] },
  { field: 'coordinatedParties', label: 'Pihak yang Telah Dikoordinasikan', group: 'J. Risiko dan Koordinasi', headers: ['Pihak yang Telah Dikoordinasikan'] },
  // K. Kesiapan Operasional
  { field: 'readiness', label: 'Status Kesiapan Operasional Pantauan Drone', group: 'K. Kesiapan Operasional', headers: ['Status Kesiapan Operasional Pantauan Drone'] },
  { field: 'pendingComponents', label: 'Komponen yang Masih Memerlukan Pemenuhan/Penanganan', group: 'K. Kesiapan Operasional', headers: ['Komponen yang Masih Memerlukan Pemenuhan/Penanganan'] },
  { field: 'constraints', label: 'Uraian Kendala/Kebutuhan yang Masih Harus Dipenuhi', group: 'K. Kesiapan Operasional', headers: ['Uraian Kendala/Kebutuhan yang Masih Harus Dipenuhi'] },
  // Opsional (tidak ada di file saat ini)
  { field: 'provinsi', label: 'Provinsi', group: 'Opsional', headers: ['Provinsi', 'Province'], optional: true },
  { field: 'latitude', label: 'Latitude', group: 'Opsional', headers: ['Latitude', 'Lat', 'Lintang'], optional: true },
  { field: 'longitude', label: 'Longitude', group: 'Opsional', headers: ['Longitude', 'Lon', 'Lng', 'Long', 'Bujur'], optional: true },
  { field: 'coordinates', label: 'Koordinat', group: 'Opsional', headers: ['Koordinat', 'Koordinat Lokasi', 'Titik Koordinat', 'Coordinates'], optional: true },
];

export const REQUIRED_FIELDS = COLUMN_DEFS.filter((c) => !c.optional).map((c) => c.field);
