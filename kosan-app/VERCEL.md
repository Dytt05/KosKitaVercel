# Deploy KosKita ke Vercel

## Peringatan penting
Vercel menjalankan aplikasi sebagai *serverless function*. Filesystem-nya hanya sementara (hanya `/tmp` yang bisa ditulis), sehingga:
- Database SQLite dan foto pengaduan **hilang** saat function di-restart/cold start atau dijalankan di instance lain.
- Akun, tagihan, dan laporan yang dibuat bisa menghilang kapan saja.

Konfigurasi ini cocok untuk **demo/presentasi**. Untuk data permanen gunakan Render (sudah ada `render.yaml`), VPS, atau ganti database ke Turso/Postgres dan foto ke Vercel Blob.

## File yang ditambahkan
| File | Fungsi |
|---|---|
| `api/index.js` | Entry point serverless; membungkus `server.js`, DB & foto di `/tmp` |
| `vercel.json` | Rewrite `/api/*` dan `/healthz` ke function, header keamanan, folder static `public` |
| `.vercelignore` | Mengecualikan file yang tidak perlu (Docker, test, DB lokal) |

## Langkah deploy
1. Unggah folder `kosan-app` ke repositori GitHub.
2. Di vercel.com: **Add New > Project**, pilih repositori. Framework Preset: **Other**. Biarkan Build/Output command kosong.
3. Di **Settings > General > Node.js Version** pilih **22.x**.
4. Di **Environment Variables** isi:
   - `JWT_SECRET`: string acak panjang (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `ADMIN_PASSWORD`: kata sandi admin awal yang kuat
   - `ADMIN_EMAIL`: mis. `admin@kos.id`
   - `APP_TZ`: `Asia/Jakarta`
5. Klik **Deploy**.

Atau lewat CLI: `npm i -g vercel && vercel --prod`.

## Setelah deploy
- Cek `https://<nama-proyek>.vercel.app/healthz` harus mengembalikan `{"ok":true}`.
- Login dengan `ADMIN_EMAIL` + `ADMIN_PASSWORD`.
- Batas request body Vercel 4,5 MB, aman untuk foto maks. 3 MB.
