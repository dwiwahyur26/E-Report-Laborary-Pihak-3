/** PdfService.gs — isi template Google Docs di folder Templates, simpan PDF di Laporan_PDF */

const TEMPLATE_PDF = {
  'HPLC': { cari: 'hplc', halaman: 5 },
  'Reaksi Warna': { cari: 'reaksi', halaman: 1 },
  'KLT': { cari: 'klt', halaman: 1 }
};
const GAMBAR_PDF = { baku: 'IMG_BAKU', sampel: 'IMG_SAMPEL', similarity: 'IMG_SIMILARITY', spike: 'IMG_SPIKE', reaksi: 'IMG_REAKSI', klt: 'IMG_KLT' };
const BARIS_REAKSI = ['BAKU', 'ZATUJI', 'KONTROL', 'SPIKE'];
// Tabel di template statis: tiap kolom isian punya satu tanda per baris
const TABEL_STATIS = {
  'HPLC': { awalan: 'HPLC', data: 'puncak', baris: ['BAKU', 'UJI', 'SPIKE'], kolom: ['wadah_zat', 'wadah_sisa', 'bobot', 'faktor', 'volume', 'rt', 'respon', 'lambda'] },
  'KLT': { awalan: 'KLT', data: 'rf', baris: ['BAKU', 'UJI1', 'UJI2', 'SPIKE'], kolom: ['wadah_zat', 'wadah_sisa', 'bobot', 'pengenceran', 'volume', 'rf1', 'rf2', 'rf3'] }
};
const BARIS_GRADIEN = 6;
const CENTANG_KLT = {
  KACA: ['lempeng', 'Kaca'], ALUMUNIUM: ['lempeng', 'Alumunium'], MENAIK: ['teknik', 'Menaik', 'Menarik'],
  JENUH: ['teknik', 'Jenuh'], IMPREGNASI: ['teknik', 'Impregnasi'], TAMPAK: ['pengamatan', 'Cahaya Tampak'],
  UV254: ['pengamatan', 'UV 254 nm'], UV366: ['pengamatan', 'UV 366 nm']
};

function pasangQr_(body, kunci, blob) {
  const par = tempat_(body, kunci);
  if (par) par.appendInlineImage(blob).setWidth(70).setHeight(70);
}

function alamatApp_() {
  const url = getProp_('APP_URL');
  if (!url || !/\/exec$/.test(url)) throw new Error('Isi Script Property APP_URL dengan alamat web app yang berakhiran /exec.');
  return url;
}

function buatQr_(reportId, peran) {
  const qr = muatQr_()(0, 'M');
  qr.addData(alamatApp_() + '?v=' + reportId + '&r=' + peran);
  qr.make();
  const base64 = qr.createDataURL(6, 12).split(',')[1];
  return Utilities.newBlob(Utilities.base64Decode(base64), 'image/gif', 'qr.gif');
}

// Jalankan dari editor: memberi izin Google Docs dan memeriksa template
function cekTemplate() {
  Object.keys(TEMPLATE_PDF).forEach(function (jenis) {
    const file = cariTemplate_(jenis);
    const teks = DocumentApp.openById(file.getId()).getBody().getText();
    Logger.log(jenis + ': ' + file.getName() + ' | tanda isian: ' + (teks.match(/\{\{[^}]*\}\}/g) || []).length);
    const rusak = teks.replace(/\{\{[^{}]*\}\}/g, '').match(/.{0,20}(\{|\}).{0,20}/g);
    if (rusak) Logger.log('  PERBAIKI kurung kurawal di dekat: ' + rusak.join(' | '));
  });
}

function cariTemplate_(jenis) {
  const files = DriveApp.getFolderById(getProp_('FOLDER_TEMPLATES')).getFilesByType('application/vnd.google-apps.document');
  while (files.hasNext()) {
    const f = files.next();
    if (!f.isTrashed() && f.getName().toLowerCase().indexOf(TEMPLATE_PDF[jenis].cari) !== -1) return f;
  }
  throw new Error('Template Google Docs untuk ' + jenis + ' belum ada di folder Templates.');
}

function tanggal_(v) {
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split('-').reverse().join('-');
  return Utilities.formatDate(new Date(v), 'Asia/Jakarta', 'dd-MM-yyyy');
}

function polaTanda_(kunci) {
  return '\\{\\{' + kunci.replace(/\./g, '\\.') + '\\}\\}';
}

// Ganti satu tanda {{kunci}}; centang dicetak kecil di samping nilai. false bila tidak ada lagi.
function gantiSatu_(body, kunci, nilai, dicek) {
  const temu = body.findText(polaTanda_(kunci));
  if (!temu) return false;
  const teks = temu.getElement().asText();
  const awal = temu.getStartOffset();
  // Catat gaya tanda isian dulu; Google Docs membuang gaya bila teksnya dihapus semua
  const ukuran = teks.getFontSize(awal);
  const huruf = teks.getFontFamily(awal);
  const tebal = teks.isBold(awal);
  teks.deleteText(awal, temu.getEndOffsetInclusive());
  const isi = String(nilai === undefined || nilai === null ? '' : nilai) + (dicek ? ' ✓' : '');
  if (isi) {
    teks.insertText(awal, isi);
    const akhir = awal + isi.length - 1;
    if (ukuran) teks.setFontSize(awal, akhir, ukuran);
    if (huruf) teks.setFontFamily(awal, akhir, huruf);
    teks.setBold(awal, akhir, tebal === true);
  }
  if (dicek) teks.setFontSize(awal + isi.length - 1, awal + isi.length - 1, 6);
  return true;
}

function ganti_(body, kunci, nilai, dicek) {
  let n = 0;
  while (n < 30 && gantiSatu_(body, kunci, nilai, dicek)) n++;
}

// Kosongkan paragraf berisi tanda, kembalikan paragrafnya
function tempat_(body, kunci) {
  const temu = body.findText(polaTanda_(kunci));
  if (!temu) return null;
  const par = temu.getElement().getParent().asParagraph();
  temu.getElement().asText().deleteText(temu.getStartOffset(), temu.getEndOffsetInclusive());
  return par;
}

function pasangGambar_(body, kunci, fileId, lebarMaks, tinggiMaks) {
  const par = tempat_(body, kunci);
  if (!par || !fileId) return;
  const img = par.appendInlineImage(DriveApp.getFileById(fileId).getBlob());
  const skala = Math.min(lebarMaks / img.getWidth(), tinggiMaks / img.getHeight());
  img.setWidth(Math.round(img.getWidth() * skala)).setHeight(Math.round(img.getHeight() * skala));
}

function isiDokumen_(body, ctx, d) {
  const s = JSON.parse(d.metode_snapshot_json || '{}');
  const data = JSON.parse(d.data_input_json || '{}');
  const cek = JSON.parse(d.checklist_verif_json || '{}');
  const params = s.params || {};
  const baku = s.baku || {};
  const lampiran = JSON.parse(d.lampiran_ids_json || '{}');

  ['kode_sampel', 'nama_contoh', 'no_bets', 'tgl_mulai', 'tgl_lapor'].forEach(function (f) {
    const v = /^tgl_/.test(f) ? tanggal_(ctx.header[f]) : ctx.header[f];
    ganti_(body, 'HEADER.' + f, v, ctx.cekHeader['h:' + f]);
  });
  ganti_(body, 'PENGUJI.nama', ctx.penguji);
  ganti_(body, 'PENYELIA.nama', ctx.penyelia);
  ganti_(body, 'TGL_TANDA_TANGAN', tanggal_(ctx.header.tgl_verif));

  const alat = SheetRepo.findOne('Instruments', 'instrument_id', data.instrument_id) || {};
  ganti_(body, 'INSTRUMENT.merk', alat.merk, cek['f:instrument_id']);
  ganti_(body, 'INSTRUMENT.tipe_seri', alat.tipe_seri);
  ['nama_metode', 'pustaka_metode', 'pustaka_persyaratan', 'syarat', 'lod', 'loq'].forEach(function (f) { ganti_(body, 'METODE.' + f, s[f] || '-'); });
  ['detektor', 'pelarut', 'kolom', 'fase_gerak'].forEach(function (f) { ganti_(body, 'METODE.params.' + f, params[f] || '-'); });
  ['nama_baku', 'no_kontrol', 'kadar', 'susut_pengeringan', 'kemurnian'].forEach(function (f) { ganti_(body, 'METODE.baku.' + f, baku[f] || '-'); });

  const suhu = String(data.suhu || '-');
  ganti_(body, 'METODE.data.suhu', /^\d/.test(suhu) ? suhu + ' °C' : suhu, cek['f:suhu']);
  if (s.jenis_analisa !== 'KLT') ganti_(body, 'METODE.data.kondisi', (data.kondisi || '-') + (String(data.penyesuaian || '').replace(/^[\s-]+$/, '') ? ' (' + data.penyesuaian + ')' : ''), cek['f:kondisi']);
  ['zat_diuji', 'laju_alir', 'lambda', 'hasil_pengamatan', 'hasil_uji', 'similarity', 'kesimpulan'].forEach(function (f) {
    ganti_(body, 'METODE.data.' + f, data[f] || '-', cek['f:' + f]);
  });

  const tabel = TABEL_STATIS[s.jenis_analisa];
  if (tabel) {
    tabel.baris.forEach(function (nama, i) {
      const r = (data[tabel.data] || [])[i] || {};
      tabel.kolom.forEach(function (c) {
        ganti_(body, tabel.awalan + '_' + nama + '_' + c.toUpperCase(), r[c] || '-', cek[['t', tabel.data, i, c].join(':')]);
      });
    });
  }
  if (s.jenis_analisa === 'HPLC') {
    const g = params.gradient || [];
    if (g.length > BARIS_GRADIEN) throw new Error('Program gradient maksimal ' + BARIS_GRADIEN + ' baris.');
    ganti_(body, 'GRAD_JUDUL', g.length ? 'Waktu (menit) / %A / %B / %C / %D' : '-');
    for (let i = 0; i < BARIS_GRADIEN; i++) {
      ['WAKTU', 'A', 'B', 'C', 'D'].forEach(function (c, j) {
        ganti_(body, 'GRAD' + (i + 1) + '_' + c, g[i] ? g[i][j] || '-' : '');
      });
    }
  }
  if (s.jenis_analisa === 'KLT') {
    ['fase_diam', 'ukuran_lempeng', 'jarak_rambat', 'penampak_bercak'].forEach(function (f) { ganti_(body, 'METODE.params.' + f, params[f] || '-'); });
    ganti_(body, 'METODE.data.penyesuaian', data.penyesuaian || '-', cek['f:penyesuaian']);
    ganti_(body, 'METODE.data.kondisi', data.penyesuaian ? 'Adjustment' : 'Sesuai prosedur');
    Object.keys(CENTANG_KLT).forEach(function (k) {
      const aturan = CENTANG_KLT[k];
      const pilihan = [].concat(params[aturan[0]] || []);
      ganti_(body, 'CEK_' + k, aturan.slice(1).some(function (v) { return pilihan.indexOf(v) !== -1; }) ? '√' : '-');
    });
  }
  if (s.jenis_analisa === 'Reaksi Warna') {
    BARIS_REAKSI.forEach(function (nama, i) {
      const r = (data.reaksi || [])[i] || {};
      ['pereaksi', 'pengamatan', 'hasil'].forEach(function (c) {
        ganti_(body, 'REAKSI_' + nama + '_' + c.toUpperCase(), r[c] || '-', cek['t:reaksi:' + i + ':' + c]);
      });
    });
  }

  Object.keys(GAMBAR_PDF).forEach(function (k) {
    const kecil = k === 'reaksi' || k === 'klt';
    pasangGambar_(body, GAMBAR_PDF[k], lampiran[k] && lampiran[k].id, kecil ? 300 : 480, kecil ? 230 : 600);
  });
  ['', '_BAKU', '_SAMPEL', '_SIM', '_SPIKE'].forEach(function (x) {
    pasangQr_(body, 'QR_PENGUJI' + x, ctx.qr.penguji);
    pasangQr_(body, 'QR_PENYELIA' + x, ctx.qr.penyelia);
  });
}

// Isi template tiap metode, kembalikan daftar PDF (belum disimpan)
function buatBagianPdf_(report) {
  const details = getDetails_(report.report_id);
  let total = 0;
  details.forEach(function (d) {
    if (!TEMPLATE_PDF[d.jenis_analisa]) throw new Error('Template ' + d.jenis_analisa + ' belum ada.');
    total += TEMPLATE_PDF[d.jenis_analisa].halaman;
  });
  const nama = {};
  SheetRepo.findAll('Users').forEach(function (u) { nama[u.nip] = u.nama; });
  const ctx = {
    header: report, cekHeader: JSON.parse(report.checklist_json || '{}'),
    penguji: nama[report.penguji_nip] || report.penguji_nip, penyelia: nama[report.penyelia_nip] || report.penyelia_nip,
    qr: { penguji: buatQr_(report.report_id, 'penguji'), penyelia: buatQr_(report.report_id, 'penyelia') }
  };
  const tujuan = DriveApp.getFolderById(getProp_('FOLDER_LAPORAN_PDF'));
  let lembar = 0;

  return details.map(function (d) {
    const salinan = cariTemplate_(d.jenis_analisa).makeCopy('sementara ' + report.report_id, tujuan);
    try {
      const doc = DocumentApp.openById(salinan.getId());
      const body = doc.getBody();
      isiDokumen_(body, ctx, d);
      for (let n = 0; n < TEMPLATE_PDF[d.jenis_analisa].halaman; n++) {
        lembar++;
        gantiSatu_(body, 'LEMBAR_X', lembar);
      }
      ganti_(body, 'LEMBAR_Y', total);
      doc.saveAndClose();
      return salinan.getAs('application/pdf');
    } finally {
      salinan.setTrashed(true);
    }
  });
}

async function gabungPdf_(daftar) {
  if (daftar.length === 1) return daftar[0];
  const lib = muatPdfLib_();
  const hasil = await lib.PDFDocument.create();
  for (let i = 0; i < daftar.length; i++) {
    const sumber = await lib.PDFDocument.load(new Uint8Array(daftar[i].getBytes()), { parseSpeed: Infinity });
    const halaman = await hasil.copyPages(sumber, sumber.getPageIndices());
    halaman.forEach(function (h) { hasil.addPage(h); });
  }
  const bytes = await hasil.save({ objectsPerTick: Infinity });
  return Utilities.newBlob(Array.from(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length)), 'application/pdf');
}

async function apiPdf(token, id, ulang) {
  const s = requireSession_(token);
  const report = getReport_(id);
  if (!bolehLihat_(s, report)) throw new Error('Anda tidak punya akses.');
  if (report.status !== STATUS.SELESAI) throw new Error('PDF hanya untuk laporan yang sudah disetujui.');
  if (ulang && s.role !== ROLES.ADMIN) throw new Error('Hanya admin yang boleh membuat ulang.');

  const lama = report.pdf_file_id ? report.pdf_file_id.split(',') : [];
  let file;
  if (lama.length === 1 && !ulang) {
    file = DriveApp.getFileById(lama[0]);
  } else {
    // Tanpa kunci selama membuat PDF, supaya pengguna lain tetap bisa menyimpan
    const blob = await gabungPdf_(buatBagianPdf_(report));
    const nama = report.kode_sampel.replace(/[\\\/:*?"<>|]/g, '_') + '.pdf';
    file = DriveApp.getFolderById(getProp_('FOLDER_LAPORAN_PDF')).createFile(blob.setName(nama));
    withLock_(function () {
      SheetRepo.update('Laporan_Header', 'report_id', id, { pdf_file_id: file.getId(), pdf_url: file.getUrl() });
    });
    lama.forEach(function (f) { DriveApp.getFileById(f).setTrashed(true); });
    audit_(s.user.nip, 'BUAT_PDF', id);
  }
  return [{ name: file.getName(), data: Utilities.base64Encode(file.getBlob().getBytes()) }];
}