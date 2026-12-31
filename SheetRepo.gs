/** SheetRepo.gs — CRUD berbasis nama header, bukan nomor kolom */

const SheetRepo = {
  sheet_: function (name) {
    const sheet = SpreadsheetApp.openById(getProp_('DB_ID')).getSheetByName(name);
    if (!sheet) throw new Error('Sheet tidak ada: ' + name + '. Jalankan setup().');
    return sheet;
  },

  // Cegah teks dari pengguna dijalankan sebagai rumus
  safe_: function (value) {
    if (value === undefined || value === null) return '';
    const text = String(value);
    return /^[=+]/.test(text) ? "'" + text : text;
  },

  findAll: function (name) {
    const values = this.sheet_(name).getDataRange().getValues();
    const headers = values.shift();
    return values.map(function (row, i) {
      const obj = { _row: i + 2 };
      headers.forEach(function (h, c) { obj[h] = String(row[c]); });
      return obj;
    });
  },

  findOne: function (name, key, value) {
    return this.findAll(name).filter(function (r) { return r[key] === String(value); })[0] || null;
  },

  insert: function (name, obj) {
    const sheet = this.sheet_(name);
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const row = sheet.getLastRow() + 1;
    if (row > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());
    const self = this;
    sheet.getRange(row, 1, 1, headers.length)
      .setNumberFormat('@')
      .setValues([headers.map(function (h) { return self.safe_(obj[h]); })]);
    return obj;
  },

  deleteWhere: function (name, key, value) {
    const sheet = this.sheet_(name);
    this.findAll(name)
      .filter(function (r) { return r[key] === String(value); })
      .reverse() // hapus dari bawah supaya nomor baris tidak bergeser
      .forEach(function (r) { sheet.deleteRow(r._row); });
  },

  update: function (name, key, value, changes) {
    const current = this.findOne(name, key, value);
    if (!current) throw new Error('Data tidak ditemukan.');
    const sheet = this.sheet_(name);
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const self = this;
    Object.keys(changes).forEach(function (field) {
      const col = headers.indexOf(field);
      if (col !== -1) sheet.getRange(current._row, col + 1).setValue(self.safe_(changes[field]));
    });
  }
};

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}