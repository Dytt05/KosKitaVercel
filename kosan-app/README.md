# KosKita – Aplikasi Pengaduan & Fasilitas Penghuni Kos

Capstone Project Teknik Informatika, Universitas Muhammadiyah Tangerang (Pemrograman Web Lanjut).

## Teknologi
Node.js 18+ (diuji di 22) · Express · SQLite (better-sqlite3) · JWT · bcrypt (bcryptjs) · Multer · HTML/CSS/JS

## Menjalankan
```bash
npm install
npm run seed     # opsional: isi data contoh
npm start        # http://localhost:3000
npm test         # 19 tes API otomatis
```
Salin `.env.example` menjadi `.env` dan isi nilainya (dibaca otomatis oleh `npm start`, perlu Node 22.9+). Saat deploy, atur juga `NODE_ENV=production`: server menolak berjalan tanpa `JWT_SECRET` dan `ADMIN_PASSWORD`. Tanpa `npm run seed`, server membuat satu akun admin awal dari `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

**Akun contoh (setelah `npm run seed`):** `admin@kos.id` / `admin12345` · `budi@kos.id` / `penghuni123`

## Mengelola akun dari terminal
Kata sandi di-hash sehingga tidak bisa dilihat, tetapi bisa direset. Jalankan dari folder `kosan-app`:
```bash
node db/manage-users.js list                                   # lihat semua akun
node db/manage-users.js reset admin@kos.id KataSandiBaru123    # reset kata sandi
node db/manage-users.js admin "Nama Admin" email@kos.id KataSandiBaru123   # buat admin baru
```

## ERD
```mermaid
erDiagram
  rooms ||--o| users : "dihuni"
  users ||--o{ complaints : "melapor"
  users ||--o{ bills : "ditagih"
  rooms { int id PK
    text room_number UK
    int monthly_price
    text status "Kosong/Terisi" }
  users { int id PK
    text name
    text email UK
    text password_hash
    text phone
    text role "Admin/Penghuni"
    int room_id FK "NULL untuk Admin, unik" }
  complaints { int id PK
    int user_id FK
    text title
    text description
    text photo_path
    text status "Pending/Proses/Selesai"
    text admin_note
    text created_at
    text resolved_at }
  bills { int id PK
    int user_id FK
    text bill_month "YYYY-MM"
    int total
    text due_date
    text paid_date
    text status "Lunas/Belum Lunas" }
```
Aturan: satu kamar satu penghuni; satu tagihan per penghuni per bulan (`UNIQUE(user_id, bill_month)`). Skema lengkap: `db/schema.sql`.

## Fitur
- **Ringkasan (dashboard)** sebagai halaman awal untuk Admin dan Penghuni
- Penghuni: kirim laporan kerusakan + foto, pantau status, lihat tagihan, daftar mandiri
- Admin: kelola kamar dan penghuni, ubah status pengaduan + catatan, buat tagihan, tandai lunas

## Endpoint REST API
Semua kecuali yang bertanda *publik* memakai header `Authorization: Bearer <token>`.

| Method & path | Akses | Fungsi |
|---|---|---|
| POST `/api/auth/login` | publik | Masuk, mengembalikan token |
| POST `/api/auth/register` | publik | Daftar penghuni (pilih kamar kosong), status Menunggu sampai disetujui admin |
| POST `/api/auth/password` | login | Ganti kata sandi sendiri |
| GET `/api/auth/me` | login | Profil sendiri |
| GET `/api/rooms/available` | publik | Kamar kosong |
| GET `/api/dashboard` | login | Ringkasan: Admin (kamar, pengaduan, tagihan), Penghuni (kamar, laporan, tagihan terbaru) |
| GET/POST `/api/rooms`, PATCH/DELETE `/api/rooms/:id` | Admin | Kelola kamar (termasuk ubah harga) |
| GET/POST `/api/residents`, PATCH `/api/residents/:id` | Admin | Kelola penghuni, pindah kamar |
| POST `/api/residents/:id/approve` | Admin | Setujui pendaftaran mandiri |
| DELETE `/api/residents/:id` | Admin | Nonaktifkan penghuni (kamar bebas, riwayat tetap) |
| GET `/api/complaints/:id/photo` | Pemilik laporan / Admin | Foto bukti (wajib login) |
| GET `/api/complaints[?status=]` | login | Admin: semua. Penghuni: milik sendiri |
| POST `/api/complaints` (multipart: title, description, photo) | Penghuni | Kirim laporan |
| PATCH `/api/complaints/:id` | Admin | Ubah status dan catatan |
| GET `/api/bills` | login | Admin: semua. Penghuni: milik sendiri |
| POST `/api/bills` | Admin | Buat tagihan |
| PATCH `/api/bills/:id` `{paid: true/false}` | Admin | Tandai lunas / batalkan |

## Skenario uji (untuk QA)
Sebagian sudah otomatis di `test/api.test.js`. Uji manual di browser:
1. Penghuni kirim laporan dengan foto, lalu laporan muncul di halaman admin dengan status Pending.
2. Admin ubah status ke Proses lalu Selesai, dan penghuni melihat status serta catatan terbaru.
3. Penghuni tidak bisa melihat data penghuni lain (endpoint admin harus menjawab 403).
4. Admin buat tagihan dua kali untuk bulan yang sama, harus ditolak.
5. Tagihan lewat jatuh tempo dan belum lunas tampil "Terlambat".
6. Daftar dengan kamar yang sudah terisi atau kata sandi kurang dari 8 karakter, harus ditolak.

## Keamanan
- Kata sandi di-hash dengan bcrypt; token JWT berlaku 8 jam; akun yang dinonaktifkan langsung tidak bisa memakai token lama.
- Login dibatasi: 5 kali gagal per IP dan email, lalu dikunci 10 menit.
- Pendaftaran mandiri harus disetujui admin. Foto hanya bisa dibuka pemilik laporan dan admin, dan isi file diperiksa (bukan hanya labelnya).
- Tanggal memakai zona waktu WIB (ubah lewat `APP_TZ`). Header keamanan dan CSP dipasang.
- Penghuni tidak dihapus permanen, tetapi dinonaktifkan, supaya riwayat tagihan tetap utuh.

## Batasan yang masih ada
- Belum ada HTTPS bawaan: pasang di belakang reverse proxy (Nginx/Caddy) saat deploy. Tanpa HTTPS, email dan kata sandi lewat jaringan tanpa enkripsi.
- Pembatas login tersimpan di memori (hilang saat server restart).
- Belum ada reset kata sandi lewat email, notifikasi perubahan status, bukti transfer, atau pemesanan fasilitas bersama.
- File foto tidak dihapus otomatis dari disk.
- Cakupan sesuai kesepakatan tim: satu kos, tanpa pembayaran online, web saja.

## Deployment
Cocok di layanan yang menjalankan Node.js (Railway, Render, VPS). Atur `JWT_SECRET`, `ADMIN_PASSWORD`, `PORT`, dan simpan `db/kos.db` serta `uploads/` di penyimpanan persisten.
