# 🚀 Iky Bot — Runbook Production

Panduan operasional setelah bot dipindahkan ke mode production. Semua perintah
dijalankan di **Windows PowerShell** dari folder proyek (mis. `C:\path\iky-bot`).

> ⚠️ Jangan jalankan `npm`, `npm ci`, atau bot dari terminal WSL/Linux.
> Folder `node_modules` dipakai bersama; binary `better-sqlite3` untuk Linux
> akan merusak bot Windows.

> ℹ️ **Tahap 1 (deployment readiness)** sudah siap: git repo + `.gitignore`,
> `engines.node >=20`, `npm run check`, `npm test` (6 file / 95 assertion dengan
> DB temporary), dan `ecosystem.config.js` dengan `env_production`.
> Untuk deploy cloud 24 jam lewat Railway, gunakan **[RAILWAY.md](RAILWAY.md)**.
> Panduan VPS/Linux menyusul kemudian.

---

## 1. Sebelum go-live

1. Matikan bot manual (Ctrl+C).
2. Pastikan `.env` berisi `TOKEN`, `CLIENT_ID`, `GUILD_ID`.
3. `config.json` **tidak lagi menyimpan token** (hanya ID channel/role).
4. Backup dulu:
   ```powershell
   Copy-Item db.sqlite       backups\db-sebelum-production.sqlite
   Copy-Item db.sqlite-wal   backups\db-sebelum-production.sqlite-wal
   Copy-Item db.sqlite-shm   backups\db-sebelum-production.sqlite-shm
   Copy-Item .env            backups\.env.backup
   Copy-Item config.json     backups\config.json.backup
   ```
5. Verifikasi persiapan deployment (dari PowerShell):
   ```powershell
   npm run check
   npm test
   ```
6. Install dependency (dari PowerShell):
   ```powershell
   npm ci
   ```

---

## 2. Backup database

### Otomatis
- Saat bot start.
- Setiap 24 jam.
- Disimpan di `backups/database/db-YYYYMMDD-HHmmss-*.sqlite`.
- Retensi default **14 file** terbaru.

Pengaturan lewat `.env` (opsional):
```env
IKY_DB_BACKUP_KEEP=14
IKY_DB_BACKUP_INTERVAL_HOURS=24
IKY_DB_BACKUP_DIR=D:\backup\iky
```

### Manual
Dari Discord (admin):
```
/backupdb
```

Dari PowerShell:
```powershell
npm run backup:db
```

> Backup memakai `VACUUM INTO`, jadi tetap konsisten walaupun bot sedang
> berjalan dan data masih ada di file WAL. Tetap salin hasil backup ke
> penyimpanan **di luar server** (Google Drive / HDD eksternal).

### Restore database
1. Stop bot:
   ```powershell
   pm2 stop iky-bot
   ```
2. Simpan file lama sebagai cadangan (rename).
3. Salin backup yang dipilih:
   ```powershell
   Copy-Item backups\database\db-XXXX.sqlite db.sqlite -Force
   ```
4. **Hapus** `db.sqlite-wal` dan `db.sqlite-shm` agar tidak ada WAL lama:
   ```powershell
   Remove-Item db.sqlite-wal, db.sqlite-shm -ErrorAction SilentlyContinue
   ```
5. Start lagi:
   ```powershell
   pm2 start iky-bot
   ```
6. Cek log: `pm2 logs iky-bot --lines 50`

---

## 3. Process manager (PM2 di Windows)

### Sekali saja
```powershell
powershell -ExecutionPolicy Bypass -File .\setup-pm2.ps1
```
Atau manual:
```powershell
npm install -g pm2 pm2-windows-startup
pm2 start ecosystem.config.js --env production
pm2 save
pm2-startup install
```

### Perintah harian
| Kebutuhan | Perintah |
|---|---|
| Lihat status | `pm2 status` |
| Lihat log | `pm2 logs iky-bot --lines 100` |
| Smoke check deploy | `npm run check` |
| Jalankan test | `npm test` |
| Restart | `pm2 restart iky-bot --update-env` |
| Stop | `pm2 stop iky-bot` |
| Start lagi | `pm2 start iky-bot` |
| Simpan daftar proses | `pm2 save` |
| Monitor | `pm2 monit` |

Log file:
- `logs/pm2-out.log`
- `logs/pm2-error.log`

### Error `10062: Unknown interaction`
Error ini berarti token interaksi sudah kedaluwarsa (Discord hanya memberi 3 detik
untuk membalas, misalnya saat bot sedang restart atau jaringan lambat). Bot
**tidak akan restart** karena ini — error dicatat sebagai peringatan dan diabaikan.
Bila muncul berulang tanpa bot restart, cek latensi jaringan/`pm2 logs` dan
pastikan command memanggil `deferReply()` lebih awal.

### Auto-start setelah reboot
`pm2-startup install` mendaftarkan PM2 ke startup Windows.
Jika tidak berhasil, jalankan PowerShell sebagai Administrator lalu ulangi.

### Alternatif Linux (systemd)
```ini
[Unit]
Description=Iky Bot
After=network.target

[Service]
Type=simple
User=iky
WorkingDirectory=/opt/iky-bot
EnvironmentFile=/opt/iky-bot/.env
Environment=NODE_ENV=production
Environment=TZ=Asia/Jakarta
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now iky-bot
sudo systemctl status iky-bot
```

---

## 4. Token & keamanan

- Token **hanya** disimpan di `.env`. Jangan pernah menaruhnya di `config.json`
  atau mengirimnya ke chat.
- Jika token pernah bocor/terkirim: reset di Discord Developer Portal →
  **Bot → Reset Token**, lalu update `.env` dan restart.
- Jangan commit `.env`, `db.sqlite`, atau `backups/` ke Git.
- Batasi permission bot sesuai kebutuhan (bukan Administrator).
- Channel `#guardian-log` sebaiknya private (admin + bot).

---

## 5. Setelah deploy

1. `pm2 status` → status `online`.
2. `pm2 logs iky-bot --lines 80` → cek:
   - `[database] Menggunakan better-sqlite3.`
   - `[ready] ... slash command didaftarkan`
   - `[backup] Database disimpan: backups/database/...`
   - `[ready] Panel guardian dibuat/diperbarui...`
3. Jalankan smoke test:
   - `/help`
   - `.calc 1000`
   - `/setupstock` (pastikan embed stock terpasang & ter-pin)
   - `/stockpanel status`
   - `/stockpanel lihat`
   - `/profile`
   - `/setgroup daftar`
   - `/guardianpanel`
   - `/backupdb`
   - buka 1 ticket uji lalu tutup.
4. Pastikan panel `#guardian-iky` ter-pin dan link group valid.

---

## 6. Rollback

1. `pm2 stop iky-bot`
2. Kembalikan folder kode versi sebelumnya (simpan salinan sebelum update).
3. Restore database dari `backups/database/` bila perlu.
4. `npm ci`
5. `pm2 start ecosystem.config.js --env production`

---

## 7. Checklist harian

- [ ] `pm2 status` online
- [ ] Tidak ada error berulang di log
- [ ] Backup database terbaru ada
- [ ] Disk server tidak penuh
- [ ] Salinan backup di luar server diperbarui
