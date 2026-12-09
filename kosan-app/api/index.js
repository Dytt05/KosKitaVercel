// Entry point Vercel (serverless function). Membungkus Express app dari server.js.
// PERHATIAN: filesystem Vercel bersifat sementara (hanya /tmp yang bisa ditulis),
// jadi database SQLite & foto TIDAK permanen. Cocok untuk demo, bukan produksi.
// Untuk data permanen: pindahkan DB ke Turso/Postgres dan foto ke Vercel Blob.
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const { open } = require('../db');
const { createApp } = require('../server');

const tmp = os.tmpdir();
const dbFile = process.env.DB_FILE || path.join(tmp, 'kos.db');
process.env.UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(tmp, 'uploads');
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

if (!process.env.ADMIN_PASSWORD && !process.env.JWT_SECRET)
  console.error('GAGAL: JWT_SECRET dan ADMIN_PASSWORD wajib diatur di Vercel > Settings > Environment Variables.');

const db = open(dbFile);
if (!db.prepare('SELECT 1 FROM users').get()) {
  const email = process.env.ADMIN_EMAIL || 'admin@kos.id';
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) throw new Error('ADMIN_PASSWORD wajib diatur pada mode production');
  db.prepare("INSERT INTO users (name,email,password_hash,phone,role) VALUES ('Pemilik Kos',?,?,'','Admin')")
    .run(email, bcrypt.hashSync(pw, 10));
  console.log('Akun admin awal dibuat: ' + email);
}

module.exports = createApp(db);
