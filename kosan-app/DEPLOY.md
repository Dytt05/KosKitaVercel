# Panduan Deploy KosKita

Aplikasi ini perlu hosting yang menjalankan Node.js 22+ dan **penyimpanan persisten** (untuk file database SQLite dan folder foto).

## Variabel lingkungan wajib
| Variabel | Isi |
|---|---|
| `NODE_ENV` | `production` |
| `JWT_SECRET` | string acak panjang (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `ADMIN_PASSWORD` | kata sandi admin awal yang kuat (dipakai hanya saat database masih kosong) |
| `DB_FILE` | mis. `/var/data/kos.db` (di penyimpanan persisten) |
| `UPLOAD_DIR` | mis. `/var/data/uploads` (di penyimpanan persisten) |
| `APP_TZ` | `Asia/Jakarta` |

Dalam mode production, server menolak berjalan tanpa `JWT_SECRET` dan `ADMIN_PASSWORD`.

## Opsi 1: Render.com (Docker)
1. Unggah folder proyek ke repositori GitHub. `.gitignore` sudah mengecualikan `node_modules`, database, dan foto.
2. Di Render: **New > Blueprint**, pilih repositori. `render.yaml` dan `Dockerfile` mengatur semuanya, termasuk disk `/data` untuk database dan foto.
3. Isi `ADMIN_PASSWORD` saat diminta, lalu deploy. Alamat publik berbentuk `https://koskita.onrender.com` (HTTPS otomatis).
4. Disk persisten hanya ada di plan berbayar. Di plan gratis, data hilang saat layanan restart, jadi hanya cocok untuk demo singkat.
5. Untuk reset kata sandi atau membuat admin di server: buka tab **Shell** di Render, lalu jalankan `node db/manage-users.js list` (atau `reset`, `admin`).

## Opsi 2: VPS (Ubuntu)
```bash
git clone <repo> && cd kosan-app && npm install
export NODE_ENV=production JWT_SECRET=... ADMIN_PASSWORD=... APP_TZ=Asia/Jakarta
npm install -g pm2 && pm2 start server.js --name koskita
```
Pasang Nginx atau Caddy sebagai reverse proxy dengan HTTPS (Let's Encrypt) di depan port 3000.

## Setelah deploy
- Buka alamatnya, login `ADMIN_EMAIL` + `ADMIN_PASSWORD`, lalu ganti kata sandi lewat kartu Ganti kata sandi.
- Pemeriksaan kesehatan: `GET /healthz` mengembalikan `{"ok":true}`.
- Cadangkan file database dan folder foto secara berkala.

## Docker di komputer sendiri
```bash
docker build -t koskita .
docker run -p 3000:3000 -v koskita-data:/data -e JWT_SECRET=... -e ADMIN_PASSWORD=... koskita
```
