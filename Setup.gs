/** Setup.gs — jalankan setup() dari editor. Aman dijalankan berulang. */

function setup() {
  const root = getRootFolder_();
  APP.SUBFOLDERS.forEach(function (name) {
    setProp_('FOLDER_' + name.toUpperCase(), getOrCreateSubfolder_(root, name).getId());
  });
  const ss = getDatabase_(root);
  Object.keys(SCHEMA).forEach(function (name) {
    ensureSheet_(ss, name, SCHEMA[name]);
  });
  removeEmptyDefaultSheet_(ss);
  Logger.log('Folder  : ' + root.getUrl());
  Logger.log('Database: ' + ss.getUrl());
}

function getRootFolder_() {
  const id = getProp_('ROOT_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  const folder = DriveApp.createFolder(APP.ROOT_FOLDER);
  setProp_('ROOT_FOLDER_ID', folder.getId());
  return folder;
}

function getOrCreateSubfolder_(parent, name) {
  const found = parent.getFoldersByName(name);
  return found.hasNext() ? found.next() : parent.createFolder(name);
}

function getDatabase_(root) {
  const id = getProp_('DB_ID');
  if (id) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.create(APP.DB_NAME);
  ss.setSpreadsheetTimeZone('Asia/Jakarta');
  DriveApp.getFileById(ss.getId()).moveTo(root);
  setProp_('DB_ID', ss.getId());
  return ss;
}

function ensureSheet_(ss, name, headers) {
  const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  const lastCol = sheet.getLastColumn();
  const existing = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  const missing = headers.filter(function (h) { return existing.indexOf(h) === -1; });
  if (!missing.length) return;

  const needed = existing.length + missing.length;
  if (needed > sheet.getMaxColumns()) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), needed - sheet.getMaxColumns());
  }
  // Format teks: NIP 18 digit tidak boleh dibulatkan jadi angka
  sheet.getRange(1, existing.length + 1, sheet.getMaxRows(), missing.length).setNumberFormat('@');
  sheet.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
  sheet.getRange(1, 1, 1, needed).setFontWeight('bold').setBackground('#0B1F4D').setFontColor('#FFFFFF');
  sheet.setFrozenRows(1);
}

function removeEmptyDefaultSheet_(ss) {
  ss.getSheets().forEach(function (sheet) {
    if (!SCHEMA[sheet.getName()] && sheet.getLastRow() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sheet);
    }
  });
}

// Pakai spreadsheet tempat script ini dibuka
function pakaiSheetIni() {
  setProp_('DB_ID', SpreadsheetApp.getActiveSpreadsheet().getId());
  setup();
}

function isiDataAdmin() {
  PropertiesService.getScriptProperties().setProperties({
    ADMIN_NIP: '12345678',
    ADMIN_NAMA: 'ADMIN',
    ADMIN_PASSWORD: '87654321'
  });
}

function cekFolderLampiran() {
  const id = PropertiesService.getScriptProperties().getProperty('FOLDER_LAMPIRAN');
  const folder = DriveApp.getFolderById(id);
  Logger.log('Folder: ' + folder.getUrl());
  const files = folder.getFiles();
  let jumlah = 0;
  while (files.hasNext()) {
    const f = files.next();
    Logger.log(f.getName() + ' | ' + f.getUrl());
    jumlah++;
  }
  Logger.log('Jumlah file: ' + jumlah);
}

function pakaiFolderSheet() {
  const ssId = getProp_('DB_ID');
  const induk = DriveApp.getFileById(ssId).getParents();
  if (!induk.hasNext()) throw new Error('Folder spreadsheet tidak ditemukan.');
  const root = induk.next();
  setProp_('ROOT_FOLDER_ID', root.getId());

  APP.SUBFOLDERS.forEach(function (nama) {
    let folder = null;
    const ada = root.getFoldersByName(nama);
    while (ada.hasNext() && !folder) {
      const f = ada.next();
      if (!f.isTrashed()) folder = f;
    }
    folder = folder || root.createFolder(nama);
    setProp_('FOLDER_' + nama.toUpperCase(), folder.getId());
    Logger.log(nama + ': ' + folder.getUrl());
  });
}

function cekLaporan() {
  const kode = '26.089.11.16.06.0459rev';
  const rows = SheetRepo.findAll('Laporan_Header')
    .filter(function (r) { return r.kode_sampel.trim() === kode; });
  Logger.log('Jumlah baris: ' + rows.length);
  rows.forEach(function (r) {
    Logger.log('Baris ' + r._row + ' | ' + r.status + ' | tgl_verif: ' + r.tgl_verif);
    SheetRepo.findAll('Audit_Log')
      .filter(function (a) { return a.detail === r.report_id; })
      .forEach(function (a) { Logger.log(a.timestamp + ' ' + a.action); });
  });
}

function cekBaris() {
  const sheet = SheetRepo.sheet_('Laporan_Header');
  Logger.log('Kolom: ' + sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].join(', '));
  SheetRepo.findAll('Laporan_Header').forEach(function (r) {
    Logger.log('Baris ' + r._row + ' | id ' + r.report_id.slice(0, 8) + ' | ' + r.kode_sampel +
      ' | ' + r.status + ' | verif ' + r.tgl_verif);
  });
}

function cekWeb() {
  Logger.log('Database: ' + SpreadsheetApp.openById(getProp_('DB_ID')).getUrl());
  SheetRepo.findAll('Laporan_Header').forEach(function (r) {
    Logger.log('Baris ' + r._row + ' | ' + r.kode_sampel + ' | status=' + r.status + ' | verif=' + r.tgl_verif);
  });
  SheetRepo.findAll('Audit_Log').slice(-10).forEach(function (a) {
    Logger.log(a.timestamp + ' | ' + a.action + ' | ' + String(a.detail).slice(0, 8));
  });
}
