# 🤖 Iky Store — Bot Discord Iky Store

Bot Discord private untuk server jual-beli produk Roblox (Robux via Username, Item Gift In-Game, Gamepass, Group Payout). Dibangun dengan **discord.js v14** + **Node.js** + **SQLite (better-sqlite3)**, modular, dan semua teks berbahasa Indonesia.

---

## ✨ Fitur

| # | Fitur | Keterangan |
|---|-------|-----------|
| 1 | **Live Stock** | Embed stock di `#informasi-stock` yang di-edit otomatis (status + jumlah Robux, mis. **R$ 10.000**) + tombol 🔔 reminder + DM saat restock |
| 2 | **Ticketing Private** | Panel di `#belanja`, channel ticket private `ticket-{user}-{nomor}` di kategori `🎫 OPEN TICKET ORDER` + tombol 🙋 claim & 🔒 tutup (admin) |
| 3 | **Payment Admin** | `/payment add` · `update` · `delete` · `list` |
| 4 | **Alur Robux via Username** | Form username + jumlah → ringkasan + konfirmasi |
| 5 | **Alur Item Gift** | Form username, game, item, private server → ringkasan + catatan "stay" |
| 6 | **Link Group** | Kelola banyak link via `/setgroup atur\|tambah\|hapus\|daftar\|kosongkan`; tampil sebagai daftar link di embed stock (tanpa tombol tambahan) |
| 7 | **Rating Otomatis** | DM tombol 1–5 ⭐ saat ticket ditutup + channel dihapus |
| 8 | **Rating & Feedback** | Feedback opsional → embed ke `#rating` + rating manual oleh admin via `/rating` |
| 9 | **Pengumuman Restock** | Tag role otomatis saat stock Robux tersedia, `/setstockrole` |
| 10 | **Calculator** | `.calc <robux> [type]` & `.calc <rp>rp [type]` + `/setrate` |
| 11 | **Riwayat Belanja** | Log transaksi permanen ke `#riwayat-belanja` |
| 12 | **Checker Username Roblox** | Validasi real-time via Roblox API (avatar, User ID, tanggal dibuat) |
| 13 | **Auto Role Level Pembelian** | Role otomatis dari total pembelian (100K s/d 500JT), semua level disimpan, backfill saat bot start |
| 14 | **Backup Auto Role** | Dokumen `.md` + `.csv` via `/backuprole`, otomatis tersimpan di `backups/` setiap bot start |
| 15 | **Guardian Channel** | Channel jebakan: siapa pun yang mengetik di sana langsung dihapus pesannya + di-kick + **DM peringatan**, log ke channel khusus |
| 16 | **Backup Database** | Snapshot `db.sqlite` otomatis saat start + harian, manual via `/backupdb`, retensi 14 file |
| 17 | **Panel Informasi Stock** | `/stockpanel pasang` — pasang / perbarui panel stock live (pilih channel, pin, kirim ulang); `/stockpanel lihat` untuk melihat kapan saja; `/stockpanel status` untuk cek kondisi panel |
| 18 | **Saldo Pembelian Manual** | `/addbalance` — tambah / kurangi saldo member; total otomatis masuk perhitungan auto role level |
| 19 | **Profil Member** | `/profile` — nama Discord, status role/level, total belanja (ticket + manual), dan tanggal join; admin bisa cek member lain |

---

## 🚀 Setup (langkah demi langkah)

### 1. Prasyarat
- **Node.js 20 LTS atau lebih baru** (cek: `node -v`)
- Bot Discord + token dari [Discord Developer Portal](https://discord.com/developers/applications)

### 2. Install dependency
```bash
cd iky-bot
npm install
```
> `better-sqlite3` adalah native module. Jika gagal build, install build tools:
> - Windows: `npm install --global windows-build-tools` (atau Visual Studio Build Tools)
> - Linux: `sudo apt install build-essential python3`
>
> **Tanpa compiler?** Bot tetap jalan: `better-sqlite3` diletakkan sebagai *optionalDependency*, dan bila tidak tersedia bot otomatis memakai modul bawaan Node.js **`node:sqlite`** (Node 22+). Tidak ada langkah tambahan — cukup `npm install` lalu `npm start`.

### 3. Aktifkan Privileged Intents
Di Developer Portal → **Bot** → aktifkan:
- ✅ **SERVER MEMBERS INTENT**
- ✅ **MESSAGE CONTENT INTENT**

### 4. Buat & isi konfigurasi
Salin `.env.example` menjadi `.env`, lalu isi:
```env
TOKEN=token_bot_kamu
CLIENT_ID=application_id_kamu
GUILD_ID=id_server_kamu
```

Lalu isi `config.json` dengan ID channel & role (token **hanya** di `.env`):
```json
{
  "prefix": ".",
  "channels": {
    "stock": "ID_#informasi-stock",
    "belanja": "ID_#belanja",
    "rating": "ID_#rating",
    "calculate": "ID_#calculate",
    "riwayat": "ID_#riwayat-belanja",
    "pengumuman": "ID_#pengumuman",
    "guardian": "ID_#guardian-iky",
    "guardianLog": "ID_#guardian-log"
  },
  "roles": {
    "admin": "ID_role_admin",
    "member": "ID_role_member",
    "stockNotif": "ID_role_notif_stock",
    "purchaseTiers": [
      { "minAmount": 100000, "label": "100K", "roleId": "", "roleName": "100K" },
      { "minAmount": 500000, "label": "500K", "roleId": "", "roleName": "500K" },
      { "minAmount": 1000000, "label": "1JT", "roleId": "", "roleName": "1JT" }
    ]
  }
}
```

> `purchaseTiers` berisi 11 level (100K s/d 500JT). `roleId` adalah **Role ID** Discord untuk tiap level; isi bila ingin binding permanen (nama role boleh berubah). Bila dikosongkan, bot mencari role dengan nama yang sama seperti `roleName`, atau hubungkan manual via `/settier <level> <role>`. Lihat daftar lengkap di `config.json`.

> Channel guardian & log juga bisa diatur langsung lewat `/setguardian` (disimpan di database, tanpa restart). Nilai di `config.json` hanya fallback.
>
> Blok `guardian` di `config.json`: `enabled` (aktif/mati), `exemptAdmins` (admin dikecualikan), `purgeLimit` (jumlah pesan lama dibersihkan), `cooldownMs` (anti-spam log), dan `dmWarning` (DM peringatan sebelum kick).

> **Tips:** aktifkan **Developer Mode** di Discord → klik kanan channel/role/server → *Copy ID*.

### 5. Undang bot ke server
Gunakan scope `bot` + `applications.commands`, dengan permission minimal:
`Manage Channels`, `Manage Roles`, `Send Messages`, `Embed Links`, `Read Message History`, `Attach Files`, `Use External Emojis`.

### 6. Jalankan bot
```bash
npm start
```
Slash command didaftarkan otomatis saat bot ready. Bot juga otomatis mengirim/memperbarui embed **stock** di `#informasi-stock` dan **panel** di `#belanja`.

> Butuh daftar command manual? Jalankan `npm run deploy`.

---

## 🧭 Cara Pakai

### Member
- Lihat stock di `#informasi-stock` (status + jumlah tersedia, mis. **R$ 10.000**). Klik tombol 🔔 untuk diingatkan lewat DM.
- Buka `#belanja` → pilih produk → ticket private otomatis dibuat di kategori `🎫 OPEN TICKET ORDER` → isi form di channel ticket → konfirmasi order.
- Setelah admin menutup ticket, cek DM untuk memberi rating 1–5 ⭐.
- Kalkulator di `#calculate`:
  ```
  .calc 1000              → semua tipe
  .calc 1000 vu           → Robux via Username
  .calc 110000rp group    → berapa Robux dari Rp110.000 (Group Payout)
  .calc 50000rp           → semua tipe
  ```

### Admin
| Command | Fungsi |
|---------|--------|
| `/payment add <metode> <nomor> <nama> [instruksi]` | Tambah metode pembayaran |
| `/payment update <id> <field> <nilai>` | Ubah metode pembayaran |
| `/payment delete <id>` | Hapus metode pembayaran |
| `/payment list` | Lihat semua metode pembayaran |
| `/stockpanel lihat [publik]` | Tampilkan panel informasi stock (default hanya untuk pengguna) |
| `/stockpanel pasang [channel] [pin] [baru]` | Pasang / perbarui panel stock live (khusus admin) |
| `/stockpanel status` | Cek channel, pin, dan kondisi panel stock (khusus admin) |
| `/profile [member] [publik]` | Lihat profil member: nama, status role, total belanja, dan member since |
| `/setupstock [channel] [pin] [baru]` | Alternatif setup panel stock — opsi sama dengan `/stockpanel pasang` |
| `/setstock <type> <status> [jumlah]` | Ubah status stock + jumlah tersedia (TERSEDIA/HABIS) |
| `/setjumlah <type> <jumlah>` | Atur jumlah stok/Robux tersedia (tanpa pengumuman) |
| `/setrate <type> <harga>` | Atur harga per Robux (IDR) |
| `/setgroup atur <link>` | Ganti semua link group (boleh beberapa, pisah koma) |
| `/setgroup tambah <link>` | Tambah link group tanpa menghapus yang lama (maks. 20) |
| `/setgroup hapus <link\|nomor>` | Hapus satu link group berdasarkan URL atau nomor urut |
| `/setgroup daftar` | Lihat semua link group aktif |
| `/setgroup kosongkan` | Hapus semua link group |
| `/setstockrole <@role>` | Atur role yang di-tag saat restock |
| `/calc <jumlah> [type]` | Kalkulator (versi slash) |
| `/tickets` | Lihat semua ticket terbuka + siapa yang handle |
| `/rating <member> <bintang> [produk] [feedback]` | Beri rating manual ke member (diposting ke `#rating`) |
| `/settier <level> <role>` | Hubungkan level pembelian ke role Discord |
| `/addbalance <member> <jumlah> [catatan]` | Tambah / kurangi saldo pembelian member (nominal negatif = kurangi) dan sinkronkan auto role |
| `/syncrole [member]` | Sinkronkan role level pembelian (satu member / semua) |
| `/backuprole` | Buat backup data auto role: dokumen `.md` + `.csv` (dikirim ke Discord & disimpan di `backups/`) |
| `/backupdb` | Buat backup database SQLite sekarang (snapshot konsisten, disimpan di `backups/database/`) |
| `/setguardian <channel> [log]` | Atur channel jebakan guardian + channel log kick |
| `/guardiantoggle <ON\|OFF>` | Nyalakan / matikan fitur guardian tanpa restart |
| `/guardianpanel` | Pasang / perbarui embed peringatan di channel guardian (di-pin otomatis) |
| `/help` | Bantuan cara pakai bot (bagian command admin hanya tampil untuk admin) |

**Alur ticket untuk admin:**
1. Buyer klik produk di `#belanja` → bot buat channel `ticket-{user}-{nomor}` di kategori `🎫 OPEN TICKET ORDER` (hanya buyer + admin yang bisa lihat; admin bisa melihat semua order). Kalau kategori penuh (batas Discord 50 channel), bot otomatis lanjut ke kategori `OPEN TICKET ORDER 2`, `3`, dst. dengan permission yang sama.
2. Buyer isi form → ringkasan + tombol ✅ Konfirmasi Order. Saat dikonfirmasi, ringkasan order **tetap tampil** (ditambah status ✅ DIKONFIRMASI) dan embed metode pembayaran dikirim di bawahnya.
3. Admin tekan **🙋 Claim Ticket** di dalam ticket → status jadi `HANDLED` (embed welcome ikut diperbarui, tombol claim mati).
4. Selesai → admin tekan **🔒 Tutup Ticket** → DM rating ke buyer + log ke `#riwayat-belanja` + **role level pembelian otomatis diberikan** + channel dihapus.
5. Buyer juga bisa menekan **🙏 Minta Tutup** di dalam ticket → admin di-ping untuk menutup (cooldown 5 menit).

### 🎖️ Level Pembelian (Auto Role)

Total pembelian dihitung **kumulatif** dari semua ticket berstatus `CLOSED` (harga order, bukan per transaksi). Semua level yang sudah dicapai **disimpan** — role level lama tidak dilepas.

| Total pembelian | Level |
|---|---|
| ≥ Rp 100.000 | 100K |
| ≥ Rp 500.000 | 500K |
| ≥ Rp 1.000.000 | 1JT |
| ≥ Rp 5.000.000 | 5JT |
| ≥ Rp 10.000.000 | 10JT |
| ≥ Rp 30.000.000 | 30JT |
| ≥ Rp 50.000.000 | 50JT |
| ≥ Rp 75.000.000 | 75JT |
| ≥ Rp 100.000.000 | 100JT |
| ≥ Rp 200.000.000 | 200JT |
| ≥ Rp 500.000.000 | 500JT |

**Cara kerja:**
- Role diambil dari **Role ID** di `config.json` (`roles.purchaseTiers[].roleId`) — sudah terisi untuk 11 level. Jadi nama role boleh diubah kapan saja tanpa memutus level.
- Urutan pencarian role: binding `/settier` → `roleId` di config → nama role (`roleName`). Bila Role ID kosong, bot mencocokkan nama (`100K`, `500K`, `1JT`, dst.) dengan mengabaikan huruf besar/kecil, spasi, dan titik.
- Setelah ticket ditutup, bot menghitung ulang total pembelian dan memberi semua role level yang belum dimiliki.
- Saat bot start, semua member yang punya riwayat pembelian disinkronkan otomatis (tanpa spam DM).
- `/syncrole` untuk sinkronisasi manual + melihat level mana yang belum terpetakan ke role.
- `/addbalance` untuk menambah saldo pembelian secara manual (mis. pembelian di luar ticket). Nominal negatif dipakai untuk mengurangi; riwayat perubahan tersimpan di database dan ikut tampil di `/backuprole`.
- Notifikasi 🎉 dikirim via **DM** dan **pesan di ticket** saat member naik level.
- Pastikan posisi role bot **di atas** semua role level dan bot punya permission **Manage Roles**.

**Backup data auto role:**
- `/backuprole` → membuat 2 dokumen: laporan `.md` (konfigurasi level + rekap member + catatan restore) dan `.csv` (data member untuk Excel). Keduanya dikirim sebagai lampiran dan disimpan di folder `backups/`.
- Setiap bot start setelah sinkronisasi, backup juga dibuat otomatis (tanpa notifikasi). Maksimal **20 backup terbaru** disimpan per format; file lama dihapus otomatis.
- Folder backup bisa dipindah lewat environment variable `IKY_BACKUP_DIR`.

### 🛡️ Guardian Channel (`#guardian-iky`)

Channel jebakan untuk scammer / penyebar link phishing. **Siapa pun** yang mengetik di channel ini akan langsung ditindak, tanpa memandang role (termasuk member maupun non-member).

**Alur:**
1. Pesan di channel guardian langsung **dihapus**.
2. Sebelum di-kick, pengirim menerima **DM peringatan** (penjelasan channel jebakan & konsekuensinya).
3. Pengirim **di-kick** dari server.
4. Maksimal **50 pesan lama** dari user yang sama di channel itu ikut dibersihkan.
5. Laporan dikirim ke **channel log** (embed): user, isi pesan (link di-defang), jumlah pesan dibersihkan, status DM, dan hasil kick.
6. Admin & server owner **dikecualikan** dari kick (pesan tetap dihapus, tanpa DM). Bot/webhook juga tidak bisa di-kick.

> DM dikirim **sebelum** kick karena setelah di-kick bot tidak lagi berbagi server dengan user. Bila DM user ditutup, kick tetap jalan dan log menandai `Gagal (DM ditutup?)`. Matikan DM lewat `guardian.dmWarning: false` di `config.json`.

**Setup:**
```
/setguardian channel:#guardian-iky log:#guardian-log
/guardiantoggle status:ON
/guardianpanel
```

**Permission yang dibutuhkan bot:**

| Permission | Lokasi | Fungsi |
|---|---|---|
| Kick Members | Server Settings → Roles → role bot | Menendang pengirim |
| Manage Messages | Channel guardian → Permissions | Menghapus pesan |
| Read Message History | Channel guardian → Permissions | Membersihkan pesan lama |
| View Channel, Send Messages, Embed Links | Channel log → Permissions | Mengirim laporan |

> Posisi role bot harus **di atas** role member. Channel guardian **jangan** dibuat read-only. Cooldown 10 detik mencegah log ganda saat spam. Pengaturan disimpan di database, jadi bisa diubah tanpa restart.

**Panel peringatan:** bot memasang embed merah **“🚨 CHANNEL GUARDIAN — JANGAN KETIK APA PUN”** di channel guardian dan **mem-pin**-nya, sehingga member bisa membaca aturannya tanpa harus mengetik. Panel dibuat otomatis saat bot start (bila guardian aktif) dan bisa diperbarui manual via `/guardianpanel`. Pesan panel memakai ID tersimpan (`guardian_panel_message`), jadi diperbarui di tempat — tidak menumpuk. Pesan milik bot sendiri dikecualikan dari guardian agar panel tidak menghapus dirinya sendiri.

---

## 🗄️ Struktur Database (SQLite)

File: `db.sqlite` (dibuat otomatis di folder yang sama)

| Tabel | Isi |
|-------|-----|
| `rates` | Harga per Robux tiap tipe |
| `products` | Nama produk & status stock |
| `payments` | Metode pembayaran |
| `tickets` | Data ticket + detail order + harga |
| `ratings` | Rating & feedback member |
| `reminders` | Preferensi reminder member |
| `settings` | Key/value (link group, role stock, ID pesan stock/panel, binding level pembelian) |

Data awal otomatis di-seed: rate default `username=15, group=14, item=18, gamepass=16` (IDR/Robux) dan semua produk berstatus `HABIS`. Ubah rate via `/setrate`.

---

## 🗂️ Struktur Proyek (satu folder)
```
iky-bot/
├── index.js                    # entry point
├── deploy-commands.js          # daftar slash command manual
├── config.json                 # ID channel & role
├── .env.example                # token & ID (salin ke .env)
├── package.json
├── db.sqlite                   # database (dibuat otomatis)
│
├── cmd-payment.js              # command admin
├── cmd-setstock.js
├── cmd-setrate.js
├── cmd-setgroup.js
├── cmd-setstockrole.js
├── cmd-rating.js
├── cmd-settier.js
├── cmd-syncrole.js
├── cmd-backuprole.js
├── cmd-setguardian.js
├── cmd-guardiantoggle.js
├── cmd-guardianpanel.js
├── cmd-backupdb.js
├── cmd-setupstock.js
├── cmd-stockpanel.js
├── cmd-profile.js
├── cmd-addbalance.js
├── cmd-calc.js                 # command public (prefix + slash)
│
├── event-ready.js              # event Discord
├── event-interactionCreate.js
├── event-messageCreate.js
│
├── handler-ticket.js           # logika fitur
├── handler-stock.js
├── handler-rating.js
├── handler-reminder.js
├── handler-roblox.js
├── handler-guardian.js
│
├── util-database.js            # utilitas
├── util-embed.js
├── util-role-tier.js
├── util-role-backup.js
├── util-db-backup.js
├── util-error.js               # klasifikasi error interaksi (10062/40060)
├── util-health.js              # endpoint /health untuk hosting (Railway, dll.)
├── util-robloxAPI.js
├── util-permissions.js
│
├── ecosystem.config.js         # konfigurasi PM2 (production)
├── railway.json                # konfigurasi deploy Railway
├── setup-pm2.ps1               # pemasangan PM2 otomatis (Windows)
├── scripts/
│   ├── check.js                # smoke check sebelum deploy
│   ├── export-db.js            # snapshot untuk migrasi ke hosting
│   └── import-db.js            # import snapshot saat pre-deploy
├── tests/
│   ├── run-all.js              # runner seluruh test (DB temporary)
│   ├── helpers.js
│   ├── test-commands.js
│   ├── test-interaction-router.js
│   ├── test-db-backup.js
│   ├── test-stockpanel.js
│   ├── test-addbalance.js
│   ├── test-profile.js
│   └── test-railway.js
├── PRODUCTION.md               # runbook production (Windows / PM2)
├── RAILWAY.md                  # runbook deploy Railway 24 jam
│
└── backups/                    # backup auto role (.md + .csv) + database/
```

> Semua file berada dalam **satu folder**. Command dikenali dari prefix nama `cmd-*.js` dan event dari `event-*.js` (dimuat otomatis oleh `index.js`), jadi tidak ada subfolder.

---

## 📦 Deployment readiness (Tahap 1)

Sebelum memindahkan bot ke hosting 24 jam, jalankan urutan ini:

```bash
# 1. Cek struktur, rahasia, dan sintaks (aman, tidak menyentuh DB asli)
npm run check

# 2. Jalankan seluruh otomatis test (memakai DB temporary)
npm test

# 3. Install dependency dari mesin target yang sudah benar (Windows ATAU Linux)
npm ci

# 4. Isi .env (TOKEN, CLIENT_ID, GUILD_ID) — jangan pernah commit file ini
cp .env.example .env

# 5. Daftarkan slash command ke guild
npm run deploy

# 6. Jalankan lewat PM2 (production)
npm run pm2:start
npm run pm2:save
```

Keseluruhan test: **7 file, 107 assertion**. Semua test memakai `IKY_DB_FILE`
di folder temporary, sehingga `db.sqlite` produksi tidak pernah disentuh.

### Git & rahasia
```bash
git status --short                 # pastikan .env / db.sqlite / logs / backups tidak muncul
git check-ignore -v .env db.sqlite logs/pm2-out.log backups
```

Remote repository **wajib private**. Token hanya ada di `.env`;
`config.json` harus tetap `token: ""`.

`config.json` sengaja ikut ter-commit karena berisi ID channel/role server yang
dibutuhkan bot saat start. ID tersebut **bukan kredensial**, tetapi tetap
menggambarkan struktur server privat — itulah sebabnya repo tidak boleh public.
Bila suatu hari repo ingin dibuka publik, sanitasi dulu semua nilai ID di
`config.json` lalu pindahkan ke `.env`.

> ⚠️ Jalankan `npm ci` **di mesin/hosting target**. Jangan menjalankannya dari
> WSL jika bot tetap dijalankan di Windows — binary `better-sqlite3` akan
> berbeda platform.

Untuk hosting 24 jam via Railway, ikuti **[RAILWAY.md](RAILWAY.md)** (volume
persisten, variables, healthcheck, dan migrasi database). Untuk Windows/PM2,
lihat **[PRODUCTION.md](PRODUCTION.md)**.

---

## 🔐 Catatan Keamanan
- Semua command admin divalidasi via role (`config.roles.admin`) / permission `Administrator`.
- Channel ticket hanya bisa dilihat member terkait + semua admin.
- `#riwayat-belanja` sebaiknya di-set **read-only** untuk @everyone (hanya bot yang menulis).
- Rating hanya bisa dikirim **sekali per ticket**.
- Username Roblox divalidasi real-time sebelum order dikonfirmasi.
- Semua handler dibungkus try/catch + global `unhandledRejection`/`uncaughtException` agar bot tidak crash.
- Guardian channel tetap bisa diketik (bukan read-only) — pesan langsung dihapus + pengirim di-kick. Log guardian sebaiknya **private** (hanya admin + bot).

---

## 🧩 Alias Tipe Kalkulator
| Tipe | Alias |
|------|-------|
| Robux via Username | `username`, `vu` |
| Group Payout | `group`, `gp`, `payout` |
| Item Gift In-Game | `item`, `gift`, `ingame` |
| Gamepass | `gamepass`, `pass` |

> Catatan: karena `gp` dipakai untuk Group Payout, Gamepass menggunakan `pass`/`gamepass`.
#   I k y - s t o r e - b o t  
 