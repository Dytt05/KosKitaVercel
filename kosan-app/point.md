# Catatan Diskusi KosKita (point.md)

Dicatat: 9 Desember 2026. Gunakan file ini untuk melanjutkan di akun/chat lain.

## Project
- Zip: `koskita-siap-deploy-v1_1.zip` berisi folder `kosan-app`
- Stack: Node.js >=22.9, Express 4, better-sqlite3 (SQLite), JWT, bcryptjs, multer (upload foto ke disk)
- Frontend statis di `public/index.html`; API di `server.js` (`createApp(db, opts)`), DB di `db/`
- Sudah ada: Dockerfile, render.yaml (Render + disk persisten), DEPLOY.md, test (19 lulus)

## Permintaan
- Buat file yang diperlukan agar project bisa dideploy lewat Vercel.

## Yang dikerjakan
- Ditambahkan `api/index.js`, `vercel.json`, `.vercelignore`, `VERCEL.md`. `server.js` tidak diubah.
- `api/index.js`: DB di `/tmp/kos.db`, foto di `/tmp/uploads`, admin awal dibuat dari env `ADMIN_EMAIL`/`ADMIN_PASSWORD`.
- `vercel.json`: rewrite `/api/*` dan `/healthz` ke function, `includeFiles: db/schema.sql`, header keamanan/CSP, `outputDirectory: public`.
- Diuji lokal: `/healthz` OK, login admin 200, `npm test` 19 lulus. Belum diuji di Vercel asli.

## Keterbatasan (penting)
- Vercel tidak punya disk persisten, jadi SQLite dan foto di `/tmp` bersifat sementara (demo saja).
- Rencana jika butuh produksi di Vercel: ganti SQLite ke Turso (libSQL) atau Postgres, foto ke Vercel Blob. Ini perlu mengubah `db/` dan `server.js` (query jadi async).
- Alternatif tanpa ubah kode: Render (sudah siap) atau VPS.

## Env var di Vercel
JWT_SECRET, ADMIN_PASSWORD, ADMIN_EMAIL, APP_TZ=Asia/Jakarta. Node.js Version: 22.x.

## Langkah berikutnya
- Putuskan: tetap demo di Vercel, atau migrasi ke Turso + Vercel Blob untuk data permanen.
