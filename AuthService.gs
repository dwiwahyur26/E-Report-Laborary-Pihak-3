/** AuthService.gs — akun, password, sesi. Fungsi berakhiran _ tidak bisa dipanggil dari browser. */

function hashPassword_(password, salt) {
  let bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + password, Utilities.Charset.UTF_8);
  for (let i = 0; i < 1000; i++) {
    bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  }
  return Utilities.base64Encode(bytes);
}

function newPasswordFields_(password) {
  if (String(password || '').length < 8) throw new Error('Password minimal 8 karakter.');
  const salt = Utilities.getUuid();
  return { salt: salt, password_hash: hashPassword_(password, salt) };
}

function createUserRecord_(data, roles, status) {
  const nip = String(data.nip || '').replace(/\s/g, '');
  const nama = String(data.nama || '').trim();
  if (!/^\d{8,20}$/.test(nip)) throw new Error('NIP harus angka, 8-20 digit.');
  if (!nama) throw new Error('Nama wajib diisi.');
  const pass = newPasswordFields_(data.password);
  return withLock_(function () {
    if (SheetRepo.findOne('Users', 'nip', nip)) throw new Error('NIP sudah terdaftar.');
    SheetRepo.insert('Users', {
      user_id: Utilities.getUuid(),
      nip: nip,
      nama: nama,
      email: String(data.email || '').trim(),
      password_hash: pass.password_hash,
      salt: pass.salt,
      roles_json: JSON.stringify(roles),
      status: status,
      created_at: new Date().toISOString()
    });
    return nip;
  });
}

function publicUser_(user) {
  return { nip: user.nip, nama: user.nama, email: user.email, roles: JSON.parse(user.roles_json) };
}

function audit_(nip, action, detail) {
  SheetRepo.insert('Audit_Log', {
    log_id: Utilities.getUuid(),
    timestamp: new Date().toISOString(),
    user_nip: nip,
    action: action,
    detail: detail || ''
  });
}

// Wajib dipanggil di awal setiap fungsi server yang butuh login
function requireSession_(token, allowedRoles) {
  const raw = CacheService.getScriptCache().get('session_' + token);
  if (!raw) throw new Error('SESI_HABIS');
  const session = JSON.parse(raw);
  const user = SheetRepo.findOne('Users', 'nip', session.nip);
  if (!user || user.status !== USER_STATUS.AKTIF) throw new Error('SESI_HABIS');
  const roles = JSON.parse(user.roles_json);
  if (roles.indexOf(session.role) === -1) throw new Error('SESI_HABIS');
  if (allowedRoles && session.role !== ROLES.ADMIN && allowedRoles.indexOf(session.role) === -1) {
    throw new Error('Anda tidak punya akses.');
  }
  return { user: user, role: session.role };
}

/* ---------- Dipanggil dari browser ---------- */

function apiRegister(data) {
  // Daftar mandiri selalu Penguji dan menunggu persetujuan
  const nip = createUserRecord_(data, [ROLES.PENGUJI], USER_STATUS.MENUNGGU);
  audit_(nip, 'REGISTER');
  return 'Akun dibuat. Tunggu persetujuan Penyelia.';
}

function apiLogin(nip, password, role) {
  nip = String(nip || '').replace(/\s/g, '');
  const cache = CacheService.getScriptCache();
  const failKey = 'fail_' + nip;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= 5) throw new Error('Terlalu banyak percobaan. Coba lagi 15 menit.');

  const user = SheetRepo.findOne('Users', 'nip', nip);
  if (!user || hashPassword_(String(password), user.salt) !== user.password_hash) {
    cache.put(failKey, String(fails + 1), 900);
    throw new Error('NIP atau password salah.');
  }
  if (user.status !== USER_STATUS.AKTIF) throw new Error('Akun belum disetujui atau ditolak.');
  cache.remove(failKey);

  const roles = JSON.parse(user.roles_json);
  if (!role && roles.length > 1) return { chooseRole: roles };
  const active = role || roles[0];
  if (roles.indexOf(active) === -1) throw new Error('Role tidak dimiliki.');

  const token = Utilities.getUuid() + Utilities.getUuid();
  cache.put('session_' + token, JSON.stringify({ nip: nip, role: active }), SESSION_SECONDS);
  audit_(nip, 'LOGIN', active);
  return { token: token, user: publicUser_(user), role: active };
}

function apiMe(token) {
  const s = requireSession_(token);
  return { token: token, user: publicUser_(s.user), role: s.role };
}

function apiLogout(token) {
  CacheService.getScriptCache().remove('session_' + token);
}

function apiChangePassword(token, oldPassword, newPassword) {
  const s = requireSession_(token);
  if (hashPassword_(String(oldPassword), s.user.salt) !== s.user.password_hash) {
    throw new Error('Password lama salah.');
  }
  const pass = newPasswordFields_(newPassword);
  withLock_(function () { SheetRepo.update('Users', 'nip', s.user.nip, pass); });
  audit_(s.user.nip, 'GANTI_PASSWORD');
  return 'Password diganti.';
}

function apiListPending(token) {
  requireSession_(token, [ROLES.PENYELIA]);
  return SheetRepo.findAll('Users')
    .filter(function (u) { return u.status === USER_STATUS.MENUNGGU; })
    .map(publicUser_);
}

function apiDecideUser(token, nip, approve) {
  const s = requireSession_(token, [ROLES.PENYELIA]);
  withLock_(function () {
    const target = SheetRepo.findOne('Users', 'nip', nip);
    if (!target || target.status !== USER_STATUS.MENUNGGU) throw new Error('Akun sudah diproses.');
    SheetRepo.update('Users', 'nip', nip, { status: approve ? USER_STATUS.AKTIF : USER_STATUS.DITOLAK });
  });
  audit_(s.user.nip, approve ? 'SETUJUI_AKUN' : 'TOLAK_AKUN', nip);
}

// Admin menambah Penyelia (bisa juga merangkap Penguji)
function apiAdminAddPenyelia(token, data, alsoPenguji) {
  const s = requireSession_(token, [ROLES.ADMIN]);
  const roles = alsoPenguji ? [ROLES.PENYELIA, ROLES.PENGUJI] : [ROLES.PENYELIA];
  const nip = createUserRecord_(data, roles, USER_STATUS.AKTIF);
  audit_(s.user.nip, 'TAMBAH_PENYELIA', nip);
  return 'Penyelia ditambahkan.';
}

/* ---------- Jalankan sekali dari editor ---------- */

// Isi dulu Script Properties: ADMIN_NIP, ADMIN_NAMA, ADMIN_PASSWORD
function buatAdminPertama() {
  const exists = SheetRepo.findAll('Users').some(function (u) {
    return u.roles_json.indexOf(ROLES.ADMIN) !== -1;
  });
  if (exists) throw new Error('Admin sudah ada.');
  createUserRecord_(
    { nip: getProp_('ADMIN_NIP'), nama: getProp_('ADMIN_NAMA'), password: getProp_('ADMIN_PASSWORD') },
    [ROLES.ADMIN], USER_STATUS.AKTIF);
  PropertiesService.getScriptProperties().deleteProperty('ADMIN_PASSWORD');
  Logger.log('Admin dibuat.');
}