'use strict';

/** Test database sementara, backup VACUUM INTO, retensi, dan validasi URL. */

const fs = require('fs');
const path = require('path');
const { ROOT, TMP, check, done } = require('./helpers');

process.env.IKY_DB_BACKUP_KEEP = '3';
process.env.IKY_DB_BACKUP_INTERVAL_HOURS = '24';

const db = require(ROOT + '/util-database.js');
const emb = require(ROOT + '/util-embed.js');
const backup = require(ROOT + '/util-db-backup.js');

// --- Database memakai file dari env (bukan db.sqlite asli) --------------------
check(
  !path.resolve(process.env.IKY_DB_FILE).startsWith(ROOT + path.sep),
  'database uji tidak menunjuk ke folder proyek'
);
db.init();
check(fs.existsSync(process.env.IKY_DB_FILE), 'file database uji dibuat di folder temporary');

db.setSetting('group_link', 'https://a.example.com, https://b.example.com');
check(db.getSetting('group_link').includes('https://b.example.com'), 'set/get setting berfungsi');

// --- Validasi URL group -------------------------------------------------------
check(emb.isValidHttpUrl('https://www.roblox.com/communities/1/Group') === true, 'URL https valid');
check(emb.isValidHttpUrl('http://example.com') === true, 'URL http valid');
check(emb.isValidHttpUrl('https://a.com, https://b.com') === false, 'dua URL dipisah koma ditolak');
check(emb.isValidHttpUrl('javascript:alert(1)') === false, 'skema berbahaya ditolak');
check(emb.isValidHttpUrl('https://localhost') === false, 'hostname tanpa titik ditolak');

const links = emb.parseHttpUrls('https://a.com, https://b.com, https://a.com, bukan-url');
check(links.length === 2, 'parseHttpUrls membuang duplikat & URL invalid');
check(emb.parseHttpUrls('').length === 0, 'parseHttpUrls menangani string kosong');
check(emb.MAX_GROUP_LINKS === 20, 'batas link group = 20');

// --- Backup VACUUM INTO -------------------------------------------------------
const snapshot = path.join(TMP, 'snapshot.sqlite');
db.backupTo(snapshot);
check(fs.existsSync(snapshot) && fs.statSync(snapshot).size > 0, 'VACUUM INTO menghasilkan file backup');
const header = fs.readFileSync(snapshot).subarray(0, 16).toString('utf8');
check(header.startsWith('SQLite format 3'), 'file backup adalah database SQLite valid');

// --- Backup otomatis + retensi ------------------------------------------------
check(backup.KEEP === 3, 'retensi mengikuti IKY_DB_BACKUP_KEEP');
check(backup.INTERVAL_HOURS === 24, 'interval mengikuti IKY_DB_BACKUP_INTERVAL_HOURS');
for (let i = 0; i < 5; i += 1) {
  const result = backup.backupDatabase({ label: 'test' + i });
  check(fs.existsSync(result.file), `backup ${i + 1} tersimpan`);
}
check(backup.listBackups().length === 3, 'retensi menyisakan 3 backup terbaru');
check(backup.listBackups().every((f) => /^db-.*\.sqlite$/.test(f)), 'nama file backup sesuai pola');
check(backup.formatBytes(2048) === '2.0 KB', 'formatBytes menampilkan ukuran dengan benar');

// --- Link group tidak menghasilkan tombol URL --------------------------------
const components = emb.buildStockComponents(db.getProducts(), links);
const json = components.map((row) => row.toJSON());
check(
  !JSON.stringify(json).includes('url'),
  'tombol stock hanya reminder, tidak ada tombol link group'
);

done();
