// Mengisi data contoh. Jalankan: npm run seed
const bcrypt = require('bcryptjs');
const { open } = require('./index');

function seed(db) {
  if (db.prepare('SELECT COUNT(*) c FROM users').get().c) return false;
  const h = (p) => bcrypt.hashSync(p, 10);
  const room = db.prepare('INSERT INTO rooms (room_number, monthly_price, status) VALUES (?,?,?)');
  room.run('101', 850000, 'Terisi'); room.run('102', 850000, 'Terisi');
  room.run('103', 900000, 'Kosong');  room.run('201', 1100000, 'Kosong');
  const user = db.prepare('INSERT INTO users (name,email,password_hash,phone,role,room_id) VALUES (?,?,?,?,?,?)');
  user.run('Bu Ratna (Pemilik)', 'admin@kos.id', h('admin12345'), '081200000001', 'Admin', null);
  user.run('Budi Santoso', 'budi@kos.id', h('penghuni123'), '081200000002', 'Penghuni', 1);
  user.run('Sari Wulandari', 'sari@kos.id', h('penghuni123'), '081200000003', 'Penghuni', 2);
  const c = db.prepare('INSERT INTO complaints (user_id,title,description,status,admin_note,created_at,resolved_at) VALUES (?,?,?,?,?,?,?)');
  c.run(2, 'AC tidak dingin', 'AC menyala tapi hanya keluar angin biasa sejak dua hari lalu.', 'Proses', 'Teknisi dijadwalkan Jumat.', '2026-11-20', null);
  c.run(3, 'Kran kamar mandi bocor', 'Kran wastafel menetes terus.', 'Selesai', 'Seal kran sudah diganti.', '2026-11-10', '2026-11-12');
  const b = db.prepare('INSERT INTO bills (user_id,bill_month,total,due_date,paid_date,status) VALUES (?,?,?,?,?,?)');
  b.run(2, '2026-10', 850000, '2026-10-10', '2026-10-08', 'Lunas');
  b.run(2, '2026-11', 850000, '2026-11-10', null, 'Belum Lunas');
  b.run(3, '2026-11', 850000, '2026-11-10', '2026-11-09', 'Lunas');
  return true;
}
module.exports = { seed };

if (require.main === module) {
  const db = open(process.env.DB_FILE || './db/kos.db');
  console.log(seed(db) ? 'Data contoh ditambahkan.' : 'Database sudah berisi data, seed dilewati.');
}
