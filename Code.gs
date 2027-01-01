/** Code.gs — pintu masuk WebApp */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.v) return halamanVerifikasi_(p.v, p.r);
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle(APP.NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

// Dibuka lewat scan QR. Hanya menampilkan identitas dokumen, tanpa hasil uji.
function halamanVerifikasi_(id, peran) {
  const t = HtmlService.createTemplateFromFile('Verify');
  const r = SheetRepo.findOne('Laporan_Header', 'report_id', id);
  const nip = r && (peran === 'penyelia' ? r.penyelia_nip : r.penguji_nip);
  const user = nip && SheetRepo.findOne('Users', 'nip', nip);
  t.sah = Boolean(r && user && r.status === STATUS.SELESAI);
  t.data = t.sah ? [
    ['Nomor Kode Sampel', r.kode_sampel], ['Nama Contoh', r.nama_contoh],
    [peran === 'penyelia' ? 'Diperiksa oleh (Penyelia)' : 'Penguji', user.nama],
    ['Tanggal Pelaporan', tanggal_(r.tgl_lapor)], ['Tanggal Persetujuan', tanggal_(r.tgl_verif)]
  ] : [];
  return t.evaluate().setTitle('Verifikasi ' + APP.NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}