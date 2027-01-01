/** LaporanService.gs — Lembar Pelaporan: draft, kirim, lampiran */

const KATEGORI_LAMPIRAN = ['baku', 'sampel', 'spike', 'similarity', 'reaksi', 'klt'];
const LAMPIRAN_WAJIB = { 'HPLC': ['baku', 'sampel', 'similarity', 'spike'], 'Reaksi Warna': ['reaksi'], 'KLT': ['klt'] };

function isPenulis_() { return [ROLES.PENGUJI]; }

function getReport_(id) {
  const report = SheetRepo.findOne('Laporan_Header', 'report_id', id);
  if (!report) throw new Error('Laporan tidak ditemukan.');
  return report;
}

function bolehLihat_(s, report) {
  if (s.role === ROLES.ADMIN || report.penguji_nip === s.user.nip) return true;
  // Penyelia memantau semua laporan yang sudah dikirim, draft tetap milik Penguji
  if (s.role === ROLES.PENYELIA) return report.status !== STATUS.DRAFT;
  return false;
}

function getDetails_(reportId) {
  return SheetRepo.findAll('Laporan_Detail_Metode')
    .filter(function (d) { return d.report_id === reportId; })
    .sort(function (a, b) { return Number(a.urutan) - Number(b.urutan); });
}

// Salinan metode disimpan di laporan, supaya perubahan master tidak mengubah laporan lama
function snapshotMetode_(metodeId) {
  const m = SheetRepo.findOne('Metode_Analisa', 'metode_id', metodeId);
  if (!m || m.is_active === 'FALSE') throw new Error('Metode tidak ditemukan.');
  const params = JSON.parse(m.detail_params_json || '{}');
  const baku = params.baku_id ? SheetRepo.findOne('Baku_Pembanding', 'baku_id', params.baku_id) : null;
  if (baku) delete baku._row;
  return {
    nama_metode: m.nama_metode, jenis_analisa: m.jenis_analisa, pustaka_metode: m.pustaka_metode,
    pustaka_persyaratan: m.pustaka_persyaratan, syarat: m.syarat, lod: m.lod, loq: m.loq,
    params: params, baku: baku
  };
}

function apiPenyeliaList(token) {
  requireSession_(token, isPenulis_());
  return SheetRepo.findAll('Users')
    .filter(function (u) { return u.status === USER_STATUS.AKTIF && u.roles_json.indexOf(ROLES.PENYELIA) !== -1; })
    .map(function (u) { return { nip: u.nip, nama: u.nama }; });
}

// Laporan milik sendiri yang masih bisa diubah
function apiDraftList(token) {
  const s = requireSession_(token, isPenulis_());
  return SheetRepo.findAll('Laporan_Header').filter(function (r) {
    return r.penguji_nip === s.user.nip && (r.status === STATUS.DRAFT || r.status === STATUS.REVISI);
  }).reverse();
}

function apiReportGet(token, id) {
  const s = requireSession_(token);
  const report = getReport_(id);
  if (!bolehLihat_(s, report)) throw new Error('Anda tidak punya akses.');
  return {
    header: report,
    metode: getDetails_(id).map(function (d) {
      return {
        detail_id: d.detail_id, metode_id: d.metode_id,
        snapshot: JSON.parse(d.metode_snapshot_json || '{}'),
        data: JSON.parse(d.data_input_json || '{}'),
        lampiran: JSON.parse(d.lampiran_ids_json || '{}')
      };
    })
  };
}

function apiReportSave(token, payload, kirim) {
  const s = requireSession_(token, isPenulis_());
  const h = payload.header || {};
  const record = {};
  ['kode_sampel', 'nama_contoh', 'no_bets', 'tgl_mulai', 'tgl_lapor', 'penyelia_nip'].forEach(function (f) {
    record[f] = String(h[f] || '').trim();
  });
  const items = payload.metode || [];
  if (!record.kode_sampel) throw new Error('Nomor kode sampel wajib diisi.');
  if (items.length > 10) throw new Error('Maksimal 10 metode.');

  if (kirim) {
    ['nama_contoh', 'tgl_mulai', 'tgl_lapor', 'penyelia_nip'].forEach(function (f) {
      if (!record[f]) throw new Error('Wajib diisi: ' + f.replace(/_/g, ' '));
    });
    if (record.tgl_lapor < record.tgl_mulai) throw new Error('Tanggal lapor tidak boleh sebelum tanggal mulai.');
    if (!items.length) throw new Error('Tambahkan minimal 1 metode.');
    items.forEach(function (m, i) {
      if (!(m.data && m.data.kesimpulan)) throw new Error('Kesimpulan metode ke-' + (i + 1) + ' belum dipilih.');
    });
    const penyelia = SheetRepo.findOne('Users', 'nip', record.penyelia_nip);
    if (!penyelia || penyelia.status !== USER_STATUS.AKTIF || penyelia.roles_json.indexOf(ROLES.PENYELIA) === -1) {
      throw new Error('Penyelia tidak valid.');
    }
    if (record.penyelia_nip === s.user.nip) throw new Error('Penyelia tidak boleh diri sendiri.');
  }

  const id = withLock_(function () {
    let reportId = String(h.report_id || '');
    let old = [];
    let status = STATUS.DRAFT;
    if (reportId) {
      const current = getReport_(reportId);
      if (current.penguji_nip !== s.user.nip) throw new Error('Ini bukan laporan Anda.');
      if (current.status !== STATUS.DRAFT && current.status !== STATUS.REVISI) throw new Error('Laporan sudah dikirim, tidak bisa diubah.');
      status = current.status;
      old = getDetails_(reportId);
    } else {
      reportId = Utilities.getUuid();
    }
    const kembar = SheetRepo.findAll('Laporan_Header').some(function (r) {
      return r.kode_sampel === record.kode_sampel && r.report_id !== reportId;
    });
    if (kembar) throw new Error('Nomor kode sampel sudah dipakai.');

    const rows = items.map(function (m, i) {
      const prev = old.filter(function (d) { return d.detail_id === m.detail_id; })[0];
      const snapshot = prev ? JSON.parse(prev.metode_snapshot_json) : snapshotMetode_(m.metode_id);
      const lampiran = cekLampiran_(m.lampiran || {}, prev, s.user.nip);
      const kurang = (LAMPIRAN_WAJIB[snapshot.jenis_analisa] || []).filter(function (k) { return !lampiran[k]; });
      if (kirim && kurang.length) throw new Error('Lampiran metode ke-' + (i + 1) + ' belum lengkap: ' + kurang.join(', '));
      const data = JSON.stringify(m.data || {});
      if (data.length > 45000) throw new Error('Isian metode terlalu panjang.');
      return {
        detail_id: prev ? prev.detail_id : Utilities.getUuid(), report_id: reportId,
        metode_id: prev ? prev.metode_id : m.metode_id, jenis_analisa: snapshot.jenis_analisa,
        data_input_json: data, checklist_verif_json: '{}', lampiran_ids_json: JSON.stringify(lampiran),
        urutan: i + 1, metode_snapshot_json: JSON.stringify(snapshot)
      };
    });

    record.status = kirim ? STATUS.DIAJUKAN : status;
    record.updated_at = new Date().toISOString();
    if (kirim) {
      record.tgl_submit = record.updated_at;
      record.catatan_revisi = '';
    }
    record.checklist_json = '{}'; // isi berubah, verifikasi diulang
    if (h.report_id) {
      SheetRepo.update('Laporan_Header', 'report_id', reportId, record);
    } else {
      record.report_id = reportId;
      record.penguji_nip = s.user.nip;
      SheetRepo.insert('Laporan_Header', record);
    }
    SheetRepo.deleteWhere('Laporan_Detail_Metode', 'report_id', reportId);
    rows.forEach(function (row) { SheetRepo.insert('Laporan_Detail_Metode', row); });
    return reportId;
  });

  audit_(s.user.nip, kirim ? 'KIRIM_LAPORAN' : 'SIMPAN_DRAFT', id);
  return { report_id: id, message: kirim ? 'Laporan dikirim ke Penyelia.' : 'Draft disimpan.' };
}

// Hanya terima file yang diunggah sendiri, atau yang sudah ada di laporan ini
function cekLampiran_(lampiran, prev, nip) {
  const lama = prev ? JSON.parse(prev.lampiran_ids_json || '{}') : {};
  const hasil = {};
  KATEGORI_LAMPIRAN.forEach(function (k) {
    const file = lampiran[k];
    if (!file || !file.id) return;
    const sudahAda = lama[k] && lama[k].id === file.id;
    if (!sudahAda && DriveApp.getFileById(file.id).getDescription() !== nip) throw new Error('Lampiran tidak valid.');
    hasil[k] = { id: String(file.id), name: String(file.name || k) };
  });
  return hasil;
}

function apiUploadLampiran(token, base64, name) {
  const s = requireSession_(token, isPenulis_());
  if (String(base64).length > 7000000) throw new Error('Gambar terlalu besar.');
  const bytes = Utilities.base64Decode(base64);
  const blob = Utilities.newBlob(bytes, 'image/jpeg', String(name).replace(/[^\w .-]/g, '_'));
  const file = DriveApp.getFolderById(getProp_('FOLDER_LAMPIRAN')).createFile(blob);
  file.setDescription(s.user.nip);
  return { id: file.getId(), name: file.getName() };
}

function apiLampiran(token, reportId, fileId) {
  const s = requireSession_(token);
  const report = getReport_(reportId);
  const ada = getDetails_(reportId).some(function (d) {
    const l = JSON.parse(d.lampiran_ids_json || '{}');
    return Object.keys(l).some(function (k) { return l[k].id === fileId; });
  });
  if (!bolehLihat_(s, report) || !ada) throw new Error('Anda tidak punya akses.');
  const blob = DriveApp.getFileById(fileId).getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

function apiHistory(token) {
  const s = requireSession_(token);
  const nama = {};
  SheetRepo.findAll('Users').forEach(function (u) { nama[u.nip] = u.nama; });
  return SheetRepo.findAll('Laporan_Header')
    .filter(function (r) { return bolehLihat_(s, r); })
    .reverse()
    .map(function (r) {
      const milikSaya = r.penguji_nip === s.user.nip;
      return {
        report_id: r.report_id, kode_sampel: r.kode_sampel, nama_contoh: r.nama_contoh, status: r.status,
        tanggal: r.tgl_mulai || String(r.updated_at).slice(0, 10), catatan: r.catatan_revisi,
        penguji: nama[r.penguji_nip] || r.penguji_nip, penyelia: nama[r.penyelia_nip] || '-',
        milikSaya: milikSaya,
        bisaPeriksa: r.status === STATUS.DIAJUKAN && !milikSaya && s.role !== ROLES.PENGUJI &&
          (s.role === ROLES.ADMIN || r.penyelia_nip === s.user.nip)
      };
    });
}