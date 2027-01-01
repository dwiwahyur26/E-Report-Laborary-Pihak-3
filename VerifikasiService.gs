/** VerifikasiService.gs — verifikasi, rollback, dan persetujuan Penyelia */

const HEADER_DICEK = ['kode_sampel', 'nama_contoh', 'no_bets', 'tgl_mulai', 'tgl_lapor'];

function getReportUntukVerif_(s, id) {
  const report = getReport_(id);
  const tugasnya = s.role === ROLES.ADMIN || report.penyelia_nip === s.user.nip;
  if (!tugasnya) throw new Error('Anda tidak punya akses.');
  if (report.penguji_nip === s.user.nip) throw new Error('Tidak boleh memverifikasi laporan sendiri.');
  if (report.status !== STATUS.DIAJUKAN) throw new Error('Laporan ini tidak sedang menunggu verifikasi.');
  return report;
}

function terisi_(v) {
  return v !== '' && v !== null && v !== undefined;
}

// Daftar semua nilai yang wajib dicentang. Server yang menentukan, bukan browser.
function kunciHeader_(report) {
  return HEADER_DICEK.filter(function (f) { return terisi_(report[f]); }).map(function (f) { return 'h:' + f; });
}

function kunciDetail_(detail) {
  const data = JSON.parse(detail.data_input_json || '{}');
  const kunci = [];
  Object.keys(data).forEach(function (k) {
    if (Array.isArray(data[k])) {
      data[k].forEach(function (row, i) {
        Object.keys(row).forEach(function (c) {
          if (c !== 'nama' && terisi_(row[c])) kunci.push(['t', k, i, c].join(':'));
        });
      });
    } else if (terisi_(data[k])) kunci.push('f:' + k);
  });
  Object.keys(JSON.parse(detail.lampiran_ids_json || '{}')).forEach(function (k) { kunci.push('l:' + k); });
  return kunci;
}

// Simpan hanya kunci yang memang ada di laporan
function saring_(centang, kunci) {
  const hasil = {};
  kunci.forEach(function (k) { if (centang && centang[k] === true) hasil[k] = true; });
  return hasil;
}

function apiVerifList(token) {
  const s = requireSession_(token, [ROLES.PENYELIA]);
  const nama = {};
  SheetRepo.findAll('Users').forEach(function (u) { nama[u.nip] = u.nama; });
  return SheetRepo.findAll('Laporan_Header').filter(function (r) {
    return r.status === STATUS.DIAJUKAN && r.penguji_nip !== s.user.nip &&
      (s.role === ROLES.ADMIN || r.penyelia_nip === s.user.nip);
  }).map(function (r) {
    return { report_id: r.report_id, kode_sampel: r.kode_sampel, nama_contoh: r.nama_contoh, tgl_lapor: r.tgl_lapor, penguji: nama[r.penguji_nip] || r.penguji_nip };
  });
}

function apiVerifGet(token, id) {
  const s = requireSession_(token, [ROLES.PENYELIA]);
  const report = getReportUntukVerif_(s, id);
  return {
    header: report,
    kunci: kunciHeader_(report),
    centang: JSON.parse(report.checklist_json || '{}'),
    metode: getDetails_(id).map(function (d) {
      return {
        detail_id: d.detail_id,
        snapshot: JSON.parse(d.metode_snapshot_json || '{}'),
        data: JSON.parse(d.data_input_json || '{}'),
        lampiran: JSON.parse(d.lampiran_ids_json || '{}'),
        kunci: kunciDetail_(d),
        centang: JSON.parse(d.checklist_verif_json || '{}')
      };
    })
  };
}

// aksi: 'simpan' | 'revisi' | 'setuju'
function apiVerifSubmit(token, id, centang, aksi, catatan, versi) {
  const s = requireSession_(token, [ROLES.PENYELIA]);
  if (['simpan', 'revisi', 'setuju'].indexOf(aksi) === -1) throw new Error('Aksi tidak dikenal.');
  catatan = String(catatan || '').trim();
  if (aksi === 'revisi' && !catatan) throw new Error('Catatan revisi wajib diisi.');

  withLock_(function () {
    const report = getReportUntukVerif_(s, id);
    if (report.updated_at !== versi) throw new Error('Laporan sudah berubah. Buka ulang.');
    let belum = 0;
    const hKunci = kunciHeader_(report);
    const hCentang = saring_(centang.header, hKunci);
    belum += hKunci.length - Object.keys(hCentang).length;
    const simpanan = getDetails_(id).map(function (d) {
      const kunci = kunciDetail_(d);
      const hasil = saring_(centang[d.detail_id], kunci);
      belum += kunci.length - Object.keys(hasil).length;
      return { id: d.detail_id, json: JSON.stringify(hasil) };
    });
    if (aksi === 'setuju' && belum > 0) throw new Error('Masih ada ' + belum + ' nilai belum dicentang.');

    simpanan.forEach(function (x) {
      SheetRepo.update('Laporan_Detail_Metode', 'detail_id', x.id, { checklist_verif_json: x.json });
    });
    const changes = { checklist_json: JSON.stringify(hCentang) };
    if (aksi === 'revisi') { changes.status = STATUS.REVISI; changes.catatan_revisi = catatan; }
    if (aksi === 'setuju') { changes.status = STATUS.SELESAI; changes.tgl_verif = new Date().toISOString(); }
    SheetRepo.update('Laporan_Header', 'report_id', id, changes);
  });

  audit_(s.user.nip, 'CEK_' + aksi + '_' + getReport_(id).status, id);

  if (aksi !== 'simpan') audit_(s.user.nip, aksi === 'setuju' ? 'SETUJUI_LAPORAN' : 'ROLLBACK_LAPORAN', id);
  return { simpan: 'Centang disimpan.', revisi: 'Laporan dikembalikan ke Penguji.', setuju: 'Laporan disetujui.' }[aksi];
}