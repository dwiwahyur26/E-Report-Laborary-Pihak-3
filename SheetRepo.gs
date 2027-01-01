/** SheetRepo.gs — CRUD berbasis nama header + Caching untuk kecepatan maksimal */
const SheetRepo = {
  cache_: CacheService.getScriptCache(),
  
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

  // Fungsi untuk menghapus cache sheet tertentu saat ada data yang diubah
  clear_: function (name) {
    try { this.cache_.remove('sr_' + name); } catch (e) {}
  },

  findAll: function (name) {
    const key = 'sr_' + name;
    // 1. Cek apakah data ada di cache (memori cepat)
    const cached = this.cache_.get(key);
    if (cached) return JSON.parse(cached);

    // 2. Jika tidak, baca dari Google Sheets (lambat)
    const values = this.sheet_(name).getDataRange().getValues();
    const headers = values.shift();
    const result = values.map(function (row, i) {
      const obj = { _row: i + 2 };
      headers.forEach(function (h, c) { obj[h] = String(row[c]); });
      return obj;
    });

    // 3. Simpan ke cache selama 10 menit (600 detik) untuk akses berikutnya
    const json = JSON.stringify(result);
    if (json.length < 90000) { // Batas aman CacheService (maks 100KB)
      try { this.cache_.put(key, json, 600); } catch (e) {} 
    }
    return result;
  },

  findOne: function (name, key, value) {
    return this.findAll(name).filter(function (r) { return r[key] === String(value); })[0] || null;
  },

  insert: function (name, obj) {
    this.clear_(name); // Hapus cache lama agar data baru terbaca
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
    this.clear_(name);
    const sheet = this.sheet_(name);
    this.findAll(name)
      .filter(function (r) { return r[key] === String(value); })
      .reverse() // hapus dari bawah supaya nomor baris tidak bergeser
      .forEach(function (r) { sheet.deleteRow(r._row); });
  },

  update: function (name, key, value, changes) {
    this.clear_(name);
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