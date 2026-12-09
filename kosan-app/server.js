const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { open } = require('./db');

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const TZ = process.env.APP_TZ || 'Asia/Jakarta'; // tanggal mengikuti WIB, bukan UTC
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;

// Periksa isi file (bukan hanya label dari browser): JPEG, PNG, atau WebP
function isRealImage(file) {
  const b = Buffer.alloc(12), fd = fs.openSync(file, 'r');
  fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  return (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
    b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ||
    (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP');
}

function createApp(db, opts = {}) {
  const prod = process.env.NODE_ENV === 'production';
  const SECRET = opts.secret || process.env.JWT_SECRET || (prod ? null : 'dev-secret-ganti-di-produksi');
  if (!SECRET) throw new Error('JWT_SECRET wajib diatur pada mode production');
  const uploadDir = opts.uploadDir || process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  db.function('today', () => today());

  const upload = multer({
    storage: multer.diskStorage({ destination: uploadDir, filename: (req, file, cb) => cb(null, crypto.randomUUID() + EXT[file.mimetype]) }),
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter: (req, file, cb) => cb(EXT[file.mimetype] ? null : new Error('Foto harus berformat JPG, PNG, atau WebP'), !!EXT[file.mimetype]),
  });

  const app = express();
  app.disable('x-powered-by');
  if (prod || process.env.TRUST_PROXY) app.set('trust proxy', 1); // IP asli di belakang proxy hosting
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:",
    });
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  // ---------- Middleware & helper ----------
  const auth = (...roles) => (req, res, next) => {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) return res.status(401).json({ error: 'Silakan masuk terlebih dahulu' });
    try {
      const p = jwt.verify(h.slice(7), SECRET);
      const u = db.prepare('SELECT id,name,email,phone,role,room_id,status FROM users WHERE id=?').get(p.id);
      if (!u || u.status !== 'Aktif') return res.status(401).json({ error: 'Akun tidak aktif' });
      if (roles.length && !roles.includes(u.role)) return res.status(403).json({ error: 'Anda tidak punya akses ke fitur ini' });
      req.user = u;
      next();
    } catch (e) {
      res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir' });
    }
  };
  const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  const refreshRoom = (id) => {
    if (!id) return;
    const n = db.prepare('SELECT COUNT(*) c FROM users WHERE room_id=?').get(id).c;
    db.prepare('UPDATE rooms SET status=? WHERE id=?').run(n ? 'Terisi' : 'Kosong', id);
  };
  const token = (u) => jwt.sign({ id: u.id }, SECRET, { expiresIn: '8h' });
  const PUBLIC_USER = 'id,name,email,phone,role,room_id,status';

  // Pembatasan percobaan login: maks. N gagal per (IP + email), lalu dikunci 10 menit
  const fails = new Map(), MAXF = opts.maxLoginFails || 5, LOCK = 10 * 60 * 1000;

  function createResident(b, status) {
    const name = str(b.name), email = str(b.email).toLowerCase(), phone = str(b.phone), pw = typeof b.password === 'string' ? b.password : '';
    const roomId = Number(b.room_id);
    if (!name || !email || !phone) return { err: 'Nama, email, dan nomor HP wajib diisi' };
    if (!/^\S+@\S+\.\S+$/.test(email)) return { err: 'Format email tidak valid' };
    if (pw.length < 8) return { err: 'Kata sandi minimal 8 karakter' };
    if (!db.prepare('SELECT 1 FROM rooms WHERE id=?').get(roomId)) return { err: 'Kamar tidak ditemukan' };
    if (db.prepare('SELECT 1 FROM users WHERE room_id=?').get(roomId)) return { err: 'Kamar sudah terisi', code: 409 };
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return { err: 'Email sudah terdaftar', code: 409 };
    const r = db.prepare('INSERT INTO users (name,email,password_hash,phone,role,room_id,status) VALUES (?,?,?,?,?,?,?)')
      .run(name, email, bcrypt.hashSync(pw, 10), phone, 'Penghuni', roomId, status);
    refreshRoom(roomId);
    return { user: db.prepare(`SELECT ${PUBLIC_USER} FROM users WHERE id=?`).get(r.lastInsertRowid) };
  }

  // ---------- Auth ----------
  app.post('/api/auth/login', (req, res) => {
    const email = str(req.body.email).toLowerCase(), k = req.ip + '|' + email, f = fails.get(k);
    if (f && f.until > Date.now()) return bad(res, 'Terlalu banyak percobaan gagal. Coba lagi dalam beberapa menit.', 429);
    const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!u || !bcrypt.compareSync(String(req.body.password || ''), u.password_hash)) {
      const e = f || { n: 0, until: 0 };
      if (++e.n >= MAXF) { e.until = Date.now() + LOCK; e.n = 0; }
      fails.set(k, e);
      return bad(res, 'Email atau kata sandi salah', 401);
    }
    fails.delete(k);
    if (u.status !== 'Aktif') return bad(res, u.status === 'Menunggu' ? 'Akun Anda menunggu persetujuan pemilik kos' : 'Akun ini sudah dinonaktifkan', 403);
    const { password_hash, ...safe } = u;
    res.json({ token: token(u), user: safe });
  });
  // Daftar mandiri: akun berstatus Menunggu sampai disetujui admin
  app.post('/api/auth/register', (req, res) => {
    const r = createResident(req.body, 'Menunggu');
    r.err ? bad(res, r.err, r.code) : res.status(201).json({ user: r.user, message: 'Pendaftaran terkirim, menunggu persetujuan pemilik kos' });
  });
  app.get('/api/auth/me', auth(), (req, res) => res.json({ user: req.user }));
  app.post('/api/auth/password', auth(), (req, res) => {
    const nw = typeof req.body.new_password === 'string' ? req.body.new_password : '';
    const cur = db.prepare('SELECT password_hash FROM users WHERE id=?').get(req.user.id);
    if (!bcrypt.compareSync(String(req.body.old_password || ''), cur.password_hash)) return bad(res, 'Kata sandi lama salah', 401);
    if (nw.length < 8) return bad(res, 'Kata sandi baru minimal 8 karakter');
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(nw, 10), req.user.id);
    res.json({ ok: true });
  });

  // ---------- Kamar ----------
  app.get('/api/rooms/available', (req, res) =>
    res.json(db.prepare("SELECT id,room_number,monthly_price FROM rooms WHERE status='Kosong' ORDER BY room_number").all()));
  app.get('/api/rooms', auth('Admin'), (req, res) =>
    res.json(db.prepare('SELECT r.*, u.name AS resident_name FROM rooms r LEFT JOIN users u ON u.room_id=r.id ORDER BY r.room_number').all()));
  app.post('/api/rooms', auth('Admin'), (req, res) => {
    const no = str(req.body.room_number), price = Number(req.body.monthly_price);
    if (!no || !Number.isInteger(price) || price < 0) return bad(res, 'Nomor kamar dan harga bulanan (angka bulat) wajib diisi');
    if (db.prepare('SELECT 1 FROM rooms WHERE room_number=?').get(no)) return bad(res, 'Nomor kamar sudah ada', 409);
    const r = db.prepare('INSERT INTO rooms (room_number,monthly_price) VALUES (?,?)').run(no, price);
    res.status(201).json(db.prepare('SELECT * FROM rooms WHERE id=?').get(r.lastInsertRowid));
  });
  app.patch('/api/rooms/:id', auth('Admin'), (req, res) => {
    const r = db.prepare('SELECT * FROM rooms WHERE id=?').get(req.params.id);
    if (!r) return bad(res, 'Kamar tidak ditemukan', 404);
    const no = req.body.room_number === undefined ? r.room_number : str(req.body.room_number);
    const price = req.body.monthly_price === undefined ? r.monthly_price : Number(req.body.monthly_price);
    if (!no || !Number.isInteger(price) || price < 0) return bad(res, 'Nomor kamar dan harga bulanan (angka bulat) tidak valid');
    if (db.prepare('SELECT 1 FROM rooms WHERE room_number=? AND id!=?').get(no, r.id)) return bad(res, 'Nomor kamar sudah ada', 409);
    db.prepare('UPDATE rooms SET room_number=?, monthly_price=? WHERE id=?').run(no, price, r.id);
    res.json(db.prepare('SELECT * FROM rooms WHERE id=?').get(r.id));
  });
  app.delete('/api/rooms/:id', auth('Admin'), (req, res) => {
    if (db.prepare('SELECT 1 FROM users WHERE room_id=?').get(req.params.id)) return bad(res, 'Kamar masih dihuni dan tidak bisa dihapus', 409);
    const r = db.prepare('DELETE FROM rooms WHERE id=?').run(req.params.id);
    r.changes ? res.json({ ok: true }) : bad(res, 'Kamar tidak ditemukan', 404);
  });

  // ---------- Penghuni (dikelola admin) ----------
  app.get('/api/residents', auth('Admin'), (req, res) =>
    res.json(db.prepare("SELECT u.id,u.name,u.email,u.phone,u.status,u.room_id,r.room_number FROM users u LEFT JOIN rooms r ON r.id=u.room_id WHERE u.role='Penghuni' AND u.status!='Nonaktif' ORDER BY u.status DESC, r.room_number").all()));
  app.post('/api/residents', auth('Admin'), (req, res) => {
    const r = createResident(req.body, 'Aktif');
    r.err ? bad(res, r.err, r.code) : res.status(201).json(r.user);
  });
  const findRes = (id) => db.prepare("SELECT * FROM users WHERE id=? AND role='Penghuni' AND status!='Nonaktif'").get(id);
  app.post('/api/residents/:id/approve', auth('Admin'), (req, res) => {
    const u = findRes(req.params.id);
    if (!u || u.status !== 'Menunggu') return bad(res, 'Tidak ada pendaftaran yang menunggu untuk penghuni ini', 404);
    db.prepare("UPDATE users SET status='Aktif' WHERE id=?").run(u.id);
    res.json({ ok: true });
  });
  app.patch('/api/residents/:id', auth('Admin'), (req, res) => {
    const u = findRes(req.params.id);
    if (!u) return bad(res, 'Penghuni tidak ditemukan', 404);
    const name = req.body.name === undefined ? u.name : str(req.body.name), phone = req.body.phone === undefined ? u.phone : str(req.body.phone);
    if (!name) return bad(res, 'Nama tidak boleh kosong');
    let roomId = u.room_id;
    if (req.body.room_id !== undefined && Number(req.body.room_id) !== u.room_id) {
      roomId = Number(req.body.room_id);
      if (!db.prepare('SELECT 1 FROM rooms WHERE id=?').get(roomId)) return bad(res, 'Kamar tidak ditemukan', 404);
      if (db.prepare('SELECT 1 FROM users WHERE room_id=?').get(roomId)) return bad(res, 'Kamar tujuan sudah terisi', 409);
    }
    db.prepare('UPDATE users SET name=?, phone=?, room_id=? WHERE id=?').run(name, phone, roomId, u.id);
    refreshRoom(u.room_id); refreshRoom(roomId);
    res.json(db.prepare(`SELECT ${PUBLIC_USER} FROM users WHERE id=?`).get(u.id));
  });
  // "Hapus" = nonaktifkan: kamar dibebaskan, riwayat laporan dan tagihan tetap tersimpan
  app.delete('/api/residents/:id', auth('Admin'), (req, res) => {
    const u = findRes(req.params.id);
    if (!u) return bad(res, 'Penghuni tidak ditemukan', 404);
    db.prepare("UPDATE users SET status='Nonaktif', room_id=NULL WHERE id=?").run(u.id);
    refreshRoom(u.room_id);
    res.json({ ok: true });
  });

  // ---------- Pengaduan ----------
  const CQ = 'SELECT c.*, u.name AS user_name, r.room_number FROM complaints c JOIN users u ON u.id=c.user_id LEFT JOIN rooms r ON r.id=u.room_id';
  app.get('/api/complaints', auth(), (req, res) => {
    const where = [], args = [];
    if (req.user.role !== 'Admin') { where.push('c.user_id=?'); args.push(req.user.id); }
    if (['Pending', 'Proses', 'Selesai'].includes(req.query.status)) { where.push('c.status=?'); args.push(req.query.status); }
    res.json(db.prepare(`${CQ} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.id DESC`).all(...args));
  });
  app.post('/api/complaints', auth('Penghuni'), (req, res) => {
    upload.single('photo')(req, res, (err) => {
      if (err) return bad(res, err.code === 'LIMIT_FILE_SIZE' ? 'Ukuran foto maksimal 3 MB' : err.message);
      const drop = () => req.file && fs.unlink(req.file.path, () => {});
      const title = str(req.body.title), desc = str(req.body.description);
      if (!title || !desc) { drop(); return bad(res, 'Judul dan deskripsi wajib diisi'); }
      if (req.file && !isRealImage(req.file.path)) { drop(); return bad(res, 'Isi file bukan gambar JPG, PNG, atau WebP yang valid'); }
      const r = db.prepare('INSERT INTO complaints (user_id,title,description,photo_path,created_at) VALUES (?,?,?,?,?)')
        .run(req.user.id, title, desc, req.file ? '/uploads/' + req.file.filename : null, today());
      res.status(201).json(db.prepare(`${CQ} WHERE c.id=?`).get(r.lastInsertRowid));
    });
  });
  // Foto hanya untuk pemilik laporan dan admin
  app.get('/api/complaints/:id/photo', auth(), (req, res) => {
    const c = db.prepare('SELECT user_id, photo_path FROM complaints WHERE id=?').get(req.params.id);
    if (!c || !c.photo_path || (req.user.role !== 'Admin' && c.user_id !== req.user.id)) return bad(res, 'Foto tidak ditemukan', 404);
    const file = path.join(uploadDir, path.basename(c.photo_path));
    fs.existsSync(file) ? res.sendFile(file) : bad(res, 'Foto tidak ditemukan', 404);
  });
  app.patch('/api/complaints/:id', auth('Admin'), (req, res) => {
    const c = db.prepare('SELECT * FROM complaints WHERE id=?').get(req.params.id);
    if (!c) return bad(res, 'Pengaduan tidak ditemukan', 404);
    const status = req.body.status === undefined ? c.status : req.body.status;
    if (!['Pending', 'Proses', 'Selesai'].includes(status)) return bad(res, 'Status harus Pending, Proses, atau Selesai');
    const note = req.body.admin_note === undefined ? c.admin_note : str(req.body.admin_note);
    const resolved = status === 'Selesai' ? (c.resolved_at || today()) : null;
    db.prepare('UPDATE complaints SET status=?, admin_note=?, resolved_at=? WHERE id=?').run(status, note, resolved, c.id);
    res.json(db.prepare(`${CQ} WHERE c.id=?`).get(c.id));
  });

  // ---------- Tagihan ----------
  const BQ = `SELECT b.*, u.name AS user_name, r.room_number,
    CASE WHEN b.status='Belum Lunas' AND b.due_date < today() THEN 1 ELSE 0 END AS overdue
    FROM bills b JOIN users u ON u.id=b.user_id LEFT JOIN rooms r ON r.id=u.room_id`;
  app.get('/api/bills', auth(), (req, res) => {
    const own = req.user.role !== 'Admin';
    res.json(db.prepare(`${BQ} ${own ? 'WHERE b.user_id=?' : ''} ORDER BY b.bill_month DESC, b.id DESC`).all(...(own ? [req.user.id] : [])));
  });
  app.post('/api/bills', auth('Admin'), (req, res) => {
    const u = db.prepare("SELECT u.*, r.monthly_price FROM users u LEFT JOIN rooms r ON r.id=u.room_id WHERE u.id=? AND u.role='Penghuni' AND u.status='Aktif'").get(Number(req.body.user_id));
    const month = str(req.body.bill_month);
    if (!u) return bad(res, 'Penghuni aktif tidak ditemukan', 404);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return bad(res, 'Bulan tagihan harus berformat YYYY-MM');
    const total = req.body.total === undefined || req.body.total === '' ? u.monthly_price : Number(req.body.total);
    if (!Number.isInteger(total) || total < 0) return bad(res, 'Total tagihan harus berupa angka bulat');
    const due = str(req.body.due_date) || month + '-10';
    if (!isDate(due)) return bad(res, 'Tanggal jatuh tempo harus berformat YYYY-MM-DD yang valid');
    if (db.prepare('SELECT 1 FROM bills WHERE user_id=? AND bill_month=?').get(u.id, month)) return bad(res, 'Tagihan bulan itu sudah ada untuk penghuni ini', 409);
    const r = db.prepare('INSERT INTO bills (user_id,bill_month,total,due_date) VALUES (?,?,?,?)').run(u.id, month, total, due);
    res.status(201).json(db.prepare(`${BQ} WHERE b.id=?`).get(r.lastInsertRowid));
  });
  app.patch('/api/bills/:id', auth('Admin'), (req, res) => {
    const b = db.prepare('SELECT * FROM bills WHERE id=?').get(req.params.id);
    if (!b) return bad(res, 'Tagihan tidak ditemukan', 404);
    const paid = !!req.body.paid;
    db.prepare('UPDATE bills SET status=?, paid_date=? WHERE id=?').run(paid ? 'Lunas' : 'Belum Lunas', paid ? today() : null, b.id);
    res.json(db.prepare(`${BQ} WHERE b.id=?`).get(b.id));
  });

  // ---------- Dashboard ----------
  app.get('/api/dashboard', auth(), (req, res) => {
    const one = (sql, ...a) => db.prepare(sql).get(...a);
    const counts = (rows) => rows.reduce((o, r) => { o[r.status] = r.n; return o; }, { Pending: 0, Proses: 0, Selesai: 0 });
    if (req.user.role === 'Admin') {
      const r = one("SELECT COUNT(*) total, COALESCE(SUM(status='Terisi'),0) occupied FROM rooms");
      const b = one("SELECT COUNT(*) unpaid, COALESCE(SUM(due_date < today()),0) overdue, COALESCE(SUM(total),0) outstanding FROM bills WHERE status='Belum Lunas'");
      const waiting = one("SELECT COUNT(*) n FROM users WHERE status='Menunggu'").n;
      return res.json({ role: 'Admin', rooms: { total: r.total, occupied: r.occupied, vacant: r.total - r.occupied }, waiting,
        complaints: counts(db.prepare('SELECT status, COUNT(*) n FROM complaints GROUP BY status').all()), bills: b });
    }
    res.json({
      role: 'Penghuni',
      room: req.user.room_id ? one('SELECT room_number, monthly_price FROM rooms WHERE id=?', req.user.room_id) : null,
      complaints: counts(db.prepare('SELECT status, COUNT(*) n FROM complaints WHERE user_id=? GROUP BY status').all(req.user.id)),
      latest_bill: one(`${BQ} WHERE b.user_id=? ORDER BY b.bill_month DESC, b.id DESC LIMIT 1`, req.user.id) || null,
      unpaid: one("SELECT COUNT(*) n FROM bills WHERE user_id=? AND status='Belum Lunas'", req.user.id).n,
    });
  });

  app.use('/api', (req, res) => bad(res, 'Endpoint tidak ditemukan', 404));
  app.use((err, req, res, next) => { console.error(err); bad(res, 'Terjadi kesalahan pada server', 500); });
  return app;
}

module.exports = { createApp };

if (require.main === module) {
  const prod = process.env.NODE_ENV === 'production';
  if (prod && !process.env.JWT_SECRET) { console.error('GAGAL: JWT_SECRET wajib diatur pada mode production.'); process.exit(1); }
  if (!process.env.JWT_SECRET) console.warn('PERINGATAN: JWT_SECRET belum diatur (mode pengembangan). Wajib diatur sebelum deploy.');
  const db = open(process.env.DB_FILE || path.join(__dirname, 'db', 'kos.db'));
  if (!db.prepare('SELECT 1 FROM users').get()) {
    if (prod && !process.env.ADMIN_PASSWORD) { console.error('GAGAL: ADMIN_PASSWORD wajib diatur pada mode production.'); process.exit(1); }
    const email = process.env.ADMIN_EMAIL || 'admin@kos.id', pw = process.env.ADMIN_PASSWORD || 'admin12345';
    db.prepare("INSERT INTO users (name,email,password_hash,phone,role) VALUES ('Pemilik Kos',?,?,'','Admin')").run(email, bcrypt.hashSync(pw, 10));
    console.log('Akun admin awal dibuat: ' + email);
  }
  const port = process.env.PORT || 3000;
  createApp(db).listen(port, () => console.log('KosKita berjalan di http://localhost:' + port));
}
