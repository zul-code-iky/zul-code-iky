# 🚂 Panduan Deploy Railway — Iky Store

Panduan menjalankan bot 24 jam di Railway. Semua teks bot tetap bahasa Indonesia.

> ⚠️ **Jangan jalankan bot Windows (PM2) bersamaan dengan Railway.**
> Satu token Discord dipakai dua proses → ticket dobel, jawaban dobel, role salah.
> Matikan dulu: `pm2 stop iky-bot`.

---

## 1. Siapkan Volume (WAJIB)

Tanpa volume, database hilang setiap redeploy.

1. Di canvas project Railway, buat **Volume** baru.
2. Hubungkan ke service bot.
3. Set **Mount Path**: `/data`

Struktur yang dipakai:

| Path | Isi |
|---|---|
| `/data/db.sqlite` | Database utama (`IKY_DB_FILE`) |
| `/data/backups/` | Backup otomatis (`IKY_DB_BACKUP_DIR`) |
| `/data/import.sqlite` | File migrasi sekali pakai (boleh dihapus setelahnya) |

---

## 2. Variables Railway

Masukkan di **Service → Variables**:

```env
TOKEN=token_bot_discord_anda
CLIENT_ID=isi_client_id_bot_anda
GUILD_ID=isi_guild_id_server_anda

IKY_DB_FILE=/data/db.sqlite
IKY_DB_BACKUP_DIR=/data/backups
IKY_DB_BACKUP_KEEP=14
IKY_DB_BACKUP_INTERVAL_HOURS=24

TZ=Asia/Jakarta
NODE_ENV=production
NIXPACKS_NODE_VERSION=22
RAILPACK_NODE_VERSION=22
```

`TOKEN` **jangan** pernah ditaruh di `config.json`.

---

## 3. Build & Deploy

File `railway.json` sudah disiapkan berisi:

- **Start command**: `npm start`
- **Pre-deploy command**: `node scripts/import-db.js` (aman, otomatis lewati kalau tidak ada file import)
- **Healthcheck path**: `/health`
- **Restart**: `ON_FAILURE`, maksimal 10 kali

Di dashboard, pastikan juga:

- **Replicas = 1** (SQLite hanya satu writer; jangan scale up)
- Source: GitHub repo `zul-code-iky/zul-code-iky`, branch `main`
- Jika healthcheck tidak terisi otomatis, isi manual: path `/health`, timeout `300`

Endpoint yang tersedia:

| Path | Fungsi |
|---|---|
| `/health` | `200` bila DB bisa dibuka, `503` bila error. JSON berisi `ready` (status login Discord) |
| `/` | Pesan singkat "Iky Store aktif" |

---

## 4. Pindahkan database lama (sekali pakai)

Database lokal **tidak ikut ke GitHub** (sengaja di-ignore). Jadi lakukan ini kalau mau mempertahankan stok, saldo, ticket, dan pengaturan:

### 4.1 Buat snapshot di Windows
```powershell
npm run db:export
```
Hasil: `backups\database\export-railway.sqlite` (dibuat dengan `VACUUM INTO`, aman walau bot jalan).

### 4.2 Pasang Railway CLI, login, dan daftarkan SSH key
```powershell
npm install -g @railway/cli
railway login
railway link
ssh-keygen -t ed25519 -C iky-railway
railway ssh keys add
```
Operasi file volume (`upload`/`download`/`list`) memakai SSH — tanpa key, perintah
akan gagal dengan `No SSH keys found`.

### 4.3 Ambil Volume ID
```powershell
railway volume list --json
```
Pakai `id` volume yang ter-mount di `/data` pada perintah berikutnya.

### 4.4 Upload snapshot ke volume
Container service **harus dalam keadaan Online** (SSH/SFTP tidak aktif saat
container `exited`). Kalau crash, perbaiki variabel dulu lalu `railway redeploy
--from-source`.

```powershell
railway volume files --volume <VOLUME_ID> upload backups/database/export-railway.sqlite /import.sqlite --overwrite
```

### 4.5 Jalankan import
Pre-deploy command di `railway.json` kadang tidak tereksekusi, jadi jalankan
langsung di container (paling reliable):

```powershell
railway ssh 'IKY_IMPORT_FILE=/data/import.sqlite IKY_IMPORT_FORCE=1 node /app/scripts/import-db.js'
```

Skrip akan:
- menyimpan DB lama sebagai `db.sqlite.pre-import-<waktu>`;
- menghapus sidecar WAL/SHM lama;
- menyalin snapshot ke `/data/db.sqlite`.

Lalu deploy ulang supaya bot membuka DB baru:
```powershell
railway redeploy --yes
```

> `railway restart` **tidak** memakai variabel yang baru di-set. Setelah mengubah
> variabel, selalu pakai `railway redeploy --yes` (atau `--from-source` kalau
> kode juga berubah).

---

## 5. Verifikasi

Di **Deployments → Logs**, harus muncul:

```
[health] Endpoint /health aktif di port ...
[database] Menggunakan better-sqlite3.        (atau fallback node:sqlite)
✅ Login sebagai Iky Store#1143
[ready] 21 slash command didaftarkan ke guild 1432634137444880427.
[backup] Database disimpan: backups/database/db-...-startup.sqlite
```

Cek health lewat domain Railway:
```
https://<domain-service>.up.railway.app/health
```
Contoh respons: `{"ok":true,"ready":true,"database":"ok"}`

Cek di Discord:
- `/stockpanel lihat`
- `/setgroup daftar`
- `/profile`
- buat satu ticket uji lalu tutup

---

## 6. Catatan operasional

- Backup harian tetap jalan di dalam volume (`/data/backups`, retensi 14 file).
- Railway juga punya **Backups** untuk volume di tab service — aktifkan schedule harian sebagai lapisan kedua.
- Jangan pernah mengubah `IKY_DB_FILE` ke `/app/db.sqlite`.
- Kalau ada error `10062 Unknown interaction`, itu normal dan tidak mematikan bot.
- Untuk rotasi token: ubah `TOKEN` di Railway Variables → redeploy. Tidak perlu sentuh kode.

---

## 7. Status deploy saat ini

| Item | Nilai |
|---|---|
| Project | `pleasant-luck` (`219cf3c5-692d-4af5-8c7b-9426a2aeb1ac`) |
| Service | `ikybot` (`a77b9db7-5f03-490c-a22a-a7b03733f7a6`) |
| Environment | `production` |
| Volume | `ikybot-volume`, mount `/data` |
| Domain | `https://ikybot-production.up.railway.app` |
| Health | `https://ikybot-production.up.railway.app/health` → `200` |
| Data | 46 ticket, 3 payment, 43 saldo manual, 50 rating, 19 reminder, 60 setting |
| Bot Windows | `pm2 stop iky-bot` + `pm2 save` (jangan dinyalakan bersamaan) |

File `/data/import.sqlite` dan `/data/db.sqlite.pre-import-*` boleh dihapus
melalui **Volume → Browse** bila tidak dibutuhkan lagi; agent CLI otomatis
menolak penghapusan file, jadi lakukan dari dashboard atau terminal sendiri.
