/** MasterService.gs — CRUD Metode Analisa, Instrument, Baku Pembanding */

const JENIS_ANALISA = ['HPLC', 'Reaksi Warna', 'KLT'];

const MASTER = {
  metode: {
    sheet: 'Metode_Analisa', key: 'metode_id', required: ['nama_metode', 'jenis_analisa'],
    fields: ['nama_metode', 'jenis_analisa', 'pustaka_metode', 'pustaka_persyaratan', 'syarat', 'lod', 'loq', 'detail_params_json']
  },
  instrument: {
    sheet: 'Instruments', key: 'instrument_id', required: ['nama_alat'],
    fields: ['nama_alat', 'merk', 'tipe_seri']
  },
  baku: {
    sheet: 'Baku_Pembanding', key: 'baku_id', required: ['nama_baku', 'no_kontrol'],
    fields: ['nama_baku', 'no_kontrol', 'kemurnian', 'kadar', 'susut_pengeringan', 'wadah_zat', 'wadah_sisa', 'penimbang', 'tgl_pembuatan']
  }
};

function masterConfig_(type) {
  if (!Object.prototype.hasOwnProperty.call(MASTER, type)) throw new Error('Jenis data tidak dikenal.');
  return MASTER[type];
}

function toNumber_(value) {
  const text = String(value || '').trim().replace(',', '.');
  return text === '' ? NaN : Number(text);
}

// Bobot selalu dihitung ulang di server, kiriman browser diabaikan
function hitungBobot_(data) {
  if (!data.wadah_zat && !data.wadah_sisa) return '';
  const zat = toNumber_(data.wadah_zat);
  const sisa = toNumber_(data.wadah_sisa);
  if (isNaN(zat) || isNaN(sisa)) throw new Error('Wadah + Zat dan Wadah + Sisa harus angka.');
  if (zat <= sisa) throw new Error('Wadah + Zat harus lebih besar dari Wadah + Sisa.');
  return String(Number((zat - sisa).toFixed(6)));
}

function apiMasterList(token, type) {
  requireSession_(token);
  const cfg = masterConfig_(type);
  return SheetRepo.findAll(cfg.sheet).filter(function (r) { return r.is_active !== 'FALSE' && r[cfg.key]; });
}

function apiMasterSave(token, type, data) {
  const s = requireSession_(token);
  const cfg = masterConfig_(type);
  const record = {};
  cfg.fields.forEach(function (f) {
    record[f] = String(data[f] === undefined || data[f] === null ? '' : data[f]).trim();
    if (record[f].length > 45000) throw new Error('Isian terlalu panjang: ' + f);
  });
  cfg.required.forEach(function (f) {
    if (!record[f]) throw new Error('Wajib diisi: ' + f.replace(/_/g, ' '));
  });
  if (type === 'metode') {
    if (JENIS_ANALISA.indexOf(record.jenis_analisa) === -1) throw new Error('Jenis analisa tidak dikenal.');
    record.detail_params_json = JSON.stringify(JSON.parse(record.detail_params_json || '{}'));
    record.updated_at = new Date().toISOString();
  }
  if (type === 'baku') record.bobot_otomatis = hitungBobot_(record);

  const id = String(data[cfg.key] || '');
  withLock_(function () {
    if (id) {
      SheetRepo.update(cfg.sheet, cfg.key, id, record);
    } else {
      record[cfg.key] = Utilities.getUuid();
      record.is_active = 'TRUE';
      SheetRepo.insert(cfg.sheet, record);
    }
  });
  audit_(s.user.nip, id ? 'UBAH_MASTER' : 'TAMBAH_MASTER', type + ' ' + (id || record[cfg.key]));
  return 'Data disimpan.';
}

// Hapus lunak: baris tetap ada supaya laporan lama tidak rusak
function apiMasterDelete(token, type, id) {
  const s = requireSession_(token);
  const cfg = masterConfig_(type);
  withLock_(function () { SheetRepo.update(cfg.sheet, cfg.key, id, { is_active: 'FALSE' }); });
  audit_(s.user.nip, 'HAPUS_MASTER', type + ' ' + id);
  return 'Data dihapus.';
}