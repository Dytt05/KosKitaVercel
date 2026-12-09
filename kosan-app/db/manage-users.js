// Kelola akun dari terminal (jalankan dari folder kosan-app):
//   node db/manage-users.js list
//   node db/manage-users.js reset email@kos.id KataSandiBaru123
//   node db/manage-users.js admin "Nama Admin" email@kos.id KataSandiBaru123
const path = require('path');
const bcrypt = require('bcryptjs');
try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch (e) { /* .env opsional */ }
const { open } = require('./index');

const [cmd, ...a] = process.argv.slice(2);
const db = open(process.env.DB_FILE || path.join(__dirname, 'kos.db'));
const die = (m) => { console.error('GAGAL: ' + m); process.exit(1); };
const needPw = (pw) => { if (!pw || pw.length < 8) die('kata sandi minimal 8 karakter'); return bcrypt.hashSync(pw, 10); };

if (cmd === 'list') {
  console.table(db.prepare('SELECT u.id, u.name, u.email, u.role, u.status, r.room_number AS kamar FROM users u LEFT JOIN rooms r ON r.id=u.room_id ORDER BY u.role, u.id').all());
} else if (cmd === 'reset') {
  const [email, pw] = a;
  if (!email) die('format: reset <email> <kata-sandi-baru>');
  const r = db.prepare('UPDATE users SET password_hash=? WHERE email=?').run(needPw(pw), email.toLowerCase());
  console.log(r.changes ? 'Kata sandi untuk ' + email + ' sudah diganti.' : 'Email tidak ditemukan. Cek daftar dengan: node db/manage-users.js list');
} else if (cmd === 'admin') {
  const [name, email, pw] = a;
  if (!name || !email) die('format: admin "<nama>" <email> <kata-sandi>');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email.toLowerCase())) die('email sudah terdaftar (pakai perintah reset untuk mengganti kata sandi)');
  db.prepare("INSERT INTO users (name,email,password_hash,phone,role) VALUES (?,?,?,'','Admin')").run(name, email.toLowerCase(), needPw(pw));
  console.log('Admin dibuat: ' + email);
} else {
  console.log('Perintah: list | reset <email> <kata-sandi> | admin "<nama>" <email> <kata-sandi>');
}
