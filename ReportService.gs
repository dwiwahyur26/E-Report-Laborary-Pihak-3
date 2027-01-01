/** ReportService.gs — data ringkasan Beranda */

function apiDashboard(token) {
  const s = requireSession_(token);
  let list = SheetRepo.findAll('Laporan_Header');
  if (s.role === ROLES.PENGUJI) {
    list = list.filter(function (r) { return r.penguji_nip === s.user.nip; });
  }

  if (s.role === ROLES.PENYELIA) {
    list = list.filter(function (r) { return r.status !== STATUS.DRAFT; });
  }

  const count = { DRAFT: 0, DIAJUKAN: 0, REVISI: 0, SELESAI: 0 };
  list.forEach(function (r) {
    // Penyelia hanya "menunggu tindakan" untuk laporan yang ditujukan kepadanya
    if (s.role === ROLES.PENYELIA && r.status === STATUS.DIAJUKAN && r.penyelia_nip !== s.user.nip) return;
    if (r.status in count) count[r.status]++;
  });

  const now = new Date();
  const trend = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
    trend.push({
      month: key,
      total: list.filter(function (r) { return String(r.tgl_mulai).indexOf(key) === 0; }).length
    });
  }

  const pendingUsers = s.role === ROLES.PENGUJI ? 0 : SheetRepo.findAll('Users')
    .filter(function (u) { return u.status === USER_STATUS.MENUNGGU; }).length;

  const recent = list.slice(-10).reverse().map(function (r) {
    return { kode: r.kode_sampel, nama: r.nama_contoh, tanggal: r.tgl_mulai, status: r.status };
  });

  return { total: list.length, count: count, trend: trend, recent: recent, pendingUsers: pendingUsers };
}