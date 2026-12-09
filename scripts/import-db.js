'use strict';

/**
 * scripts/import-db.js
 * -----------------------------------------------------------------------------
 * Import snapshot SQLite ke lokasi database produksi (dipakai Railway).
 *
 * Dipanggil otomatis sebagai pre-deploy command. Aman dijalankan berulang:
 * - tanpa IKY_IMPORT_FILE -> lewati;
 * - file sumber tidak ada -> lewati;
 * - database tujuan sudah ada -> lewati (pakai IKY_IMPORT_FORCE=1 untuk timpa).
 *
 * Cara pakai sekali pakai di Railway:
 *   1. scp snapshot.sqlite <service-instance>@ssh.railway.com:/data/import.sqlite
 *   2. set IKY_IMPORT_FILE=/data/import.sqlite di Railway Variables
 *   3. deploy ulang, lalu hapus variabel IKY_IMPORT_FILE
 */

const fs = require('fs');
const path = require('path');

const rawSource = process.env.IKY_IMPORT_FILE || process.env.YAMAS_IMPORT_FILE || process.argv[2] || '';
const target = (process.env.IKY_DB_FILE || process.env.YAMAS_DB_FILE) ? path.resolve(process.env.IKY_DB_FILE || process.env.YAMAS_DB_FILE) : '';
const force = (process.env.IKY_IMPORT_FORCE || process.env.YAMAS_IMPORT_FORCE) === '1';

function skip(message) {
  console.log(`[import-db] ${message} — lewati.`);
  process.exit(0);
}

function isSqlite(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const header = Buffer.alloc(16);
    fs.readSync(fd, header, 0, 16, 0);
    fs.closeSync(fd);
    return header.toString('utf8', 0, 15) === 'SQLite format 3';
  } catch {
    return false;
  }
}

if (!rawSource) skip('IKY_IMPORT_FILE tidak diisi');
if (!target) skip('IKY_DB_FILE belum diisi');

const source = path.resolve(rawSource);
if (!fs.existsSync(source)) skip(`file sumber tidak ditemukan (${source})`);
if (!isSqlite(source)) {
  console.error(`[import-db] File sumber bukan database SQLite: ${source}`);
  process.exit(1);
}
if (source === target) skip('file sumber sama dengan database tujuan');

if (fs.existsSync(target) && !force) {
  skip(`database tujuan sudah ada (${target})`);
}

try {
  fs.mkdirSync(path.dirname(target), { recursive: true });

  if (fs.existsSync(target) && force) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = `${target}.pre-import-${stamp}`;
    fs.copyFileSync(target, backup);
    console.log(`[import-db] Database lama disimpan: ${backup}`);
  }

  fs.copyFileSync(source, target);

  // WAL/SHM lama bisa merusak database baru — hapus setelah copy.
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const sidecar = target + suffix;
    if (fs.existsSync(sidecar)) {
      fs.unlinkSync(sidecar);
      console.log(`[import-db] Sidecar lama dihapus: ${sidecar}`);
    }
  }

  if (!isSqlite(target)) throw new Error('file hasil import tidak valid');

  const size = (fs.statSync(target).size / 1024).toFixed(1);
  console.log(`[import-db] ✅ Database berhasil diimpor: ${target} (${size} KB)`);
} catch (err) {
  console.error('[import-db] Gagal mengimpor database:', err.message);
  process.exit(1);
}
