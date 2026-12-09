# Riwayat versi

## 1.1.0
**Keamanan**
- Mode production menolak berjalan tanpa `JWT_SECRET` dan `ADMIN_PASSWORD`.
- Login dibatasi: 5 kali gagal per IP + email, lalu dikunci 10 menit (IP asli dibaca di belakang proxy).
- Pendaftaran mandiri berstatus Menunggu sampai disetujui admin.
- Foto hanya bisa dilihat pemilik laporan dan admin; isi file diperiksa, bukan hanya labelnya.
- Header keamanan dan CSP; akun nonaktif langsung tidak bisa memakai token lama.

**Logika data**
- Tanggal memakai WIB (`APP_TZ`), bukan UTC. Tanggal jatuh tempo divalidasi.
- Penghuni dinonaktifkan, bukan dihapus permanen; riwayat laporan dan tagihan tetap utuh.
- Database lama dimigrasi otomatis (kolom `status` pada tabel `users`).

**Fitur**
- Dashboard Ringkasan untuk Admin dan Penghuni.
- Admin: ubah harga kamar, pindahkan penghuni, setujui atau tolak pendaftar.
- Semua pengguna: ganti kata sandi sendiri.
- Skrip `db/manage-users.js` untuk melihat akun, reset kata sandi, dan membuat admin dari terminal.
- Tampilan baru (tema pelat nomor kamar, menu bawah di HP, mode gelap).

**Deploy**
- Dockerfile dan `render.yaml` memakai penyimpanan persisten untuk database dan foto (`/data`).
- Endpoint `/healthz`, variabel `UPLOAD_DIR`, `.env` dibaca otomatis oleh `npm start`.
- 19 tes API otomatis.

## 1.0.0
Versi awal: pengaduan, tagihan, kelola kamar dan penghuni, REST API, login JWT.
