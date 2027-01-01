/** Config.gs — konstanta global & skema database */

const APP = {
  NAME: 'E-Lab Report',
  ROOT_FOLDER: 'Root_App_Laporan_Pihak_Ketiga',
  DB_NAME: 'DB_Laporan_Pengujian',
  SUBFOLDERS: ['Templates', 'Lampiran', 'Laporan_PDF']
};

const ROLES = { PENGUJI: 'penguji', PENYELIA: 'penyelia', ADMIN: 'admin' };

const USER_STATUS = { MENUNGGU: 'MENUNGGU', AKTIF: 'AKTIF', DITOLAK: 'DITOLAK' };

const SESSION_SECONDS = 21600; // 6 jam, batas maksimum CacheService

const STATUS = {
  DRAFT: 'DRAFT',
  DIAJUKAN: 'DIAJUKAN',
  REVISI: 'REVISI',
  SELESAI: 'SELESAI'
};

// Nama sheet -> header. Kolom baru cukup ditambah di sini, lalu jalankan setup() lagi.
const SCHEMA = {
  Users: ['user_id', 'nip', 'nama', 'email', 'password_hash', 'salt', 'roles_json', 'status', 'created_at'],
  Metode_Analisa: ['metode_id', 'nama_metode', 'jenis_analisa', 'pustaka_metode', 'pustaka_persyaratan', 'syarat', 'lod', 'loq', 'detail_params_json', 'is_active', 'updated_at'],
  Instruments: ['instrument_id', 'nama_alat', 'merk', 'tipe_seri', 'is_active'],
  Baku_Pembanding: ['baku_id', 'nama_baku', 'no_kontrol', 'kemurnian', 'kadar', 'susut_pengeringan', 'wadah_zat', 'wadah_sisa', 'bobot_otomatis', 'penimbang', 'tgl_pembuatan', 'is_active'],
  Laporan_Header: ['report_id', 'kode_sampel', 'nama_contoh', 'tgl_mulai', 'tgl_lapor', 'penguji_nip', 'penyelia_nip', 'status', 'catatan_revisi', 'tgl_submit', 'tgl_verif', 'pdf_file_id', 'pdf_url', 'updated_at', 'no_bets', 'checklist_json'],
  Laporan_Detail_Metode: ['detail_id', 'report_id', 'metode_id', 'jenis_analisa', 'data_input_json', 'checklist_verif_json', 'lampiran_ids_json', 'urutan', 'metode_snapshot_json'],
  Target_Tahunan: ['target_id', 'tahun', 'target_total', 'target_per_penguji_json'],
  Config_Templates: ['template_key', 'jenis_analisa', 'kategori', 'doc_file_id', 'updated_at'],
  Audit_Log: ['log_id', 'timestamp', 'user_nip', 'action', 'report_id', 'detail']
};

function getProp_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function setProp_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, value);
}