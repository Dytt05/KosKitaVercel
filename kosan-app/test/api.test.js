// Pengujian API otomatis. Jalankan: npm test
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const { open } = require('../db');
const { seed } = require('../db/seed');
const { createApp } = require('../server');

let server, base, db;
test.before(async () => {
  db = open(':memory:');
  seed(db);
  const app = createApp(db, { secret: 'test', uploadDir: path.join(os.tmpdir(), 'kos-test-uploads') });
  await new Promise((r) => { server = app.listen(0, r); });
  base = 'http://localhost:' + server.address().port;
});
test.after(() => server.close());

async function call(method, url, body, token) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}
const login = async (email, password) => (await call('POST', '/api/auth/login', { email, password })).data.token;

test('login berhasil dan gagal', async () => {
  const ok = await call('POST', '/api/auth/login', { email: 'admin@kos.id', password: 'admin12345' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, 'Admin');
  assert.equal(ok.data.user.password_hash, undefined);
  const no = await call('POST', '/api/auth/login', { email: 'admin@kos.id', password: 'salah' });
  assert.equal(no.status, 401);
});

test('kata sandi tersimpan sebagai hash bcrypt', () => {
  const row = db.prepare("SELECT password_hash FROM users WHERE email='admin@kos.id'").get();
  assert.ok(row.password_hash.startsWith('$2'));
});

test('endpoint tanpa token ditolak', async () => {
  assert.equal((await call('GET', '/api/complaints')).status, 401);
});

test('penghuni tidak bisa mengakses fitur admin', async () => {
  const t = await login('budi@kos.id', 'penghuni123');
  assert.equal((await call('GET', '/api/residents', null, t)).status, 403);
  assert.equal((await call('POST', '/api/rooms', { room_number: '999', monthly_price: 1 }, t)).status, 403);
  assert.equal((await call('PATCH', '/api/complaints/1', { status: 'Selesai' }, t)).status, 403);
});

test('penghuni hanya melihat laporan dan tagihan miliknya', async () => {
  const t = await login('budi@kos.id', 'penghuni123');
  const c = await call('GET', '/api/complaints', null, t);
  assert.ok(c.data.length >= 1 && c.data.every((x) => x.user_name === 'Budi Santoso'));
  const b = await call('GET', '/api/bills', null, t);
  assert.ok(b.data.every((x) => x.user_id === 2));
});

test('penghuni mengirim laporan dengan status awal Pending', async () => {
  const t = await login('sari@kos.id', 'penghuni123');
  const fd = new FormData();
  fd.append('title', 'WiFi mati');
  fd.append('description', 'Tidak ada sinyal sejak pagi');
  const res = await fetch(base + '/api/complaints', { method: 'POST', headers: { Authorization: 'Bearer ' + t }, body: fd });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.status, 'Pending');
  const empty = new FormData(); empty.append('title', 'x');
  const r2 = await fetch(base + '/api/complaints', { method: 'POST', headers: { Authorization: 'Bearer ' + t }, body: empty });
  assert.equal(r2.status, 400);
});

test('admin mengubah status pengaduan dan tanggal selesai terisi', async () => {
  const t = await login('admin@kos.id', 'admin12345');
  const r = await call('PATCH', '/api/complaints/1', { status: 'Selesai', admin_note: 'AC sudah diservis' }, t);
  assert.equal(r.data.status, 'Selesai');
  assert.ok(r.data.resolved_at);
  const bad = await call('PATCH', '/api/complaints/1', { status: 'Ngawur' }, t);
  assert.equal(bad.status, 400);
});

test('tagihan ganda untuk penghuni dan bulan yang sama ditolak', async () => {
  const t = await login('admin@kos.id', 'admin12345');
  const a = await call('POST', '/api/bills', { user_id: 3, bill_month: '2026-12' }, t);
  assert.equal(a.status, 201);
  assert.equal(a.data.total, 850000);
  assert.equal((await call('POST', '/api/bills', { user_id: 3, bill_month: '2026-12' }, t)).status, 409);
  assert.equal((await call('POST', '/api/bills', { user_id: 3, bill_month: '12-2026' }, t)).status, 400);
});

test('admin menandai tagihan lunas dan membatalkannya', async () => {
  const t = await login('admin@kos.id', 'admin12345');
  const p = await call('PATCH', '/api/bills/2', { paid: true }, t);
  assert.equal(p.data.status, 'Lunas');
  assert.ok(p.data.paid_date);
  const u = await call('PATCH', '/api/bills/2', { paid: false }, t);
  assert.equal(u.data.status, 'Belum Lunas');
  assert.equal(u.data.paid_date, null);
});

test('kamar: status otomatis, satu kamar satu penghuni, hapus kamar terisi ditolak', async () => {
  const t = await login('admin@kos.id', 'admin12345');
  const mk = { name: 'Dina', email: 'dina@kos.id', phone: '0812', password: 'rahasia123', room_id: 3 };
  assert.equal((await call('POST', '/api/residents', mk, t)).status, 201);
  assert.equal(db.prepare('SELECT status FROM rooms WHERE id=3').get().status, 'Terisi');
  assert.equal((await call('POST', '/api/residents', { ...mk, email: 'lain@kos.id' }, t)).status, 409);
  assert.equal((await call('DELETE', '/api/rooms/3', null, t)).status, 409);
  const id = db.prepare("SELECT id FROM users WHERE email='dina@kos.id'").get().id;
  assert.equal((await call('DELETE', '/api/residents/' + id, null, t)).status, 200);
  assert.equal(db.prepare('SELECT status FROM rooms WHERE id=3').get().status, 'Kosong');
});

test('registrasi mandiri: berstatus Menunggu, baru bisa login setelah disetujui admin', async () => {
  const body = { name: 'Eko', email: 'eko@kos.id', phone: '08', password: 'abc', room_id: 4 };
  assert.equal((await call('POST', '/api/auth/register', body)).status, 400);
  const ok = await call('POST', '/api/auth/register', { ...body, password: 'abcdefgh' });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.token, undefined);
  assert.equal(ok.data.user.status, 'Menunggu');
  assert.equal((await call('POST', '/api/auth/login', { email: 'eko@kos.id', password: 'abcdefgh' })).status, 403);
  assert.equal((await call('POST', '/api/auth/register', { ...body, room_id: 3, password: 'abcdefgh' })).status, 409);
  const t = await login('admin@kos.id', 'admin12345');
  assert.equal((await call('POST', '/api/residents/' + ok.data.user.id + '/approve', null, t)).status, 200);
  assert.equal((await call('POST', '/api/auth/login', { email: 'eko@kos.id', password: 'abcdefgh' })).status, 200);
});

test('dashboard admin menampilkan ringkasan seluruh kos', async () => {
  const t = await login('admin@kos.id', 'admin12345');
  const r = await call('GET', '/api/dashboard', null, t);
  assert.equal(r.status, 200);
  assert.equal(r.data.role, 'Admin');
  assert.equal(r.data.rooms.total, r.data.rooms.occupied + r.data.rooms.vacant);
  assert.ok(r.data.complaints.Pending >= 0 && r.data.bills.unpaid >= 0);
});

test('dashboard penghuni hanya berisi data miliknya', async () => {
  const t = await login('budi@kos.id', 'penghuni123');
  const r = await call('GET', '/api/dashboard', null, t);
  assert.equal(r.data.role, 'Penghuni');
  assert.equal(r.data.room.room_number, '101');
  assert.equal(r.data.rooms, undefined);
  assert.equal(r.data.latest_bill.user_id, 2);
  assert.equal((await call('GET', '/api/dashboard')).status, 401);
});

test('percobaan login gagal berulang dikunci (429)', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/auth/login', { email: 'nobody@kos.id', password: 'x' })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { email: 'nobody@kos.id', password: 'x' })).status, 429);
});

test('ganti kata sandi: lama salah ditolak, baru terlalu pendek ditolak, lalu berhasil', async () => {
  const t = await login('sari@kos.id', 'penghuni123');
  assert.equal((await call('POST', '/api/auth/password', { old_password: 'salah', new_password: 'baru12345' }, t)).status, 401);
  assert.equal((await call('POST', '/api/auth/password', { old_password: 'penghuni123', new_password: 'pendek' }, t)).status, 400);
  assert.equal((await call('POST', '/api/auth/password', { old_password: 'penghuni123', new_password: 'baru12345' }, t)).status, 200);
  assert.ok(await login('sari@kos.id', 'baru12345'));
});

test('ubah harga kamar dan pindahkan penghuni', async () => {
  const t = await login('admin@kos.id', 'admin12345');
  const mk = await call('POST', '/api/rooms', { room_number: '301', monthly_price: 700000 }, t);
  const edit = await call('PATCH', '/api/rooms/' + mk.data.id, { monthly_price: 750000 }, t);
  assert.equal(edit.data.monthly_price, 750000);
  assert.equal((await call('PATCH', '/api/rooms/' + mk.data.id, { room_number: '101' }, t)).status, 409);
  assert.equal((await call('PATCH', '/api/residents/2', { room_id: 2 }, t)).status, 409);
  assert.equal((await call('PATCH', '/api/residents/2', { room_id: mk.data.id }, t)).status, 200);
  assert.equal(db.prepare('SELECT status FROM rooms WHERE id=1').get().status, 'Kosong');
  assert.equal(db.prepare('SELECT status FROM rooms WHERE id=?').get(mk.data.id).status, 'Terisi');
  await call('PATCH', '/api/residents/2', { room_id: 1 }, t);
});

test('nonaktifkan penghuni: tidak bisa login, riwayat tagihan tetap ada', async () => {
  const t = await login('admin@kos.id', 'admin12345');
  const r = await call('POST', '/api/residents', { name: 'Fajar', email: 'fajar@kos.id', phone: '08', password: 'rahasia123', room_id: 3 }, t);
  const b = await call('POST', '/api/bills', { user_id: r.data.id, bill_month: '2026-11' }, t);
  assert.equal(b.status, 201);
  await call('DELETE', '/api/residents/' + r.data.id, null, t);
  assert.equal((await call('POST', '/api/auth/login', { email: 'fajar@kos.id', password: 'rahasia123' })).status, 403);
  const bills = await call('GET', '/api/bills', null, t);
  assert.ok(bills.data.some((x) => x.user_name === 'Fajar'));
  assert.equal((await call('POST', '/api/bills', { user_id: r.data.id, bill_month: '2026-12' }, t)).status, 404);
});

test('tanggal jatuh tempo tidak valid ditolak', async () => {
  const t = await login('admin@kos.id', 'admin12345');
  assert.equal((await call('POST', '/api/bills', { user_id: 2, bill_month: '2027-01', due_date: 'besok' }, t)).status, 400);
  assert.equal((await call('POST', '/api/bills', { user_id: 2, bill_month: '2027-01', due_date: '2027-02-30' }, t)).status, 400);
});

test('foto: hanya pemilik dan admin yang bisa melihat, file palsu ditolak', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const send = async (tk, data, type) => {
    const fd = new FormData();
    fd.append('title', 'Foto'); fd.append('description', 'Uji foto');
    fd.append('photo', new Blob([data], { type }), 'f.png');
    return fetch(base + '/api/complaints', { method: 'POST', headers: { Authorization: 'Bearer ' + tk }, body: fd });
  };
  const budi = await login('budi@kos.id', 'penghuni123'), sari = await login('sari@kos.id', 'baru12345'), admin = await login('admin@kos.id', 'admin12345');
  assert.equal((await send(budi, Buffer.from('ini bukan gambar'), 'image/png')).status, 400);
  const ok = await send(budi, png, 'image/png');
  assert.equal(ok.status, 201);
  const id = (await ok.json()).id, get = (tk) => fetch(base + '/api/complaints/' + id + '/photo', { headers: tk ? { Authorization: 'Bearer ' + tk } : {} });
  assert.equal((await get(null)).status, 401);
  assert.equal((await get(sari)).status, 404);
  assert.equal((await get(budi)).status, 200);
  assert.equal((await get(admin)).status, 200);
});
