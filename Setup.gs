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