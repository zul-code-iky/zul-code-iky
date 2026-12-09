'use strict';

/**
 * util-db-backup.js
 * -----------------------------------------------------------------------------
 * Backup database SQLite otomatis (snapshot konsisten) + retensi.
 *
 * - Snapshot dibuat dengan `VACUUM INTO` sehingga tetap aman saat bot berjalan
 *   dan menyertakan data yang masih berada di file WAL.
 * - Backup dijalankan saat bot start dan setiap 24 jam (bisa diatur via env).
 * - File lama dihapus otomatis agar disk tidak penuh.
 *
 * Lokasi default : backups/database/
 * Env opsional   : IKY_DB_BACKUP_DIR, IKY_DB_BACKUP_KEEP,
 *                  IKY_DB_BACKUP_INTERVAL_HOURS
 */

const fs = require('fs');
const path = require('path');
const db = require('./util-database');

const BACKUP_DIR = process.env.YAMAS_DB_BACKUP_DIR
  ? path.resolve(process.env.YAMAS_DB_BACKUP_DIR)
  : path.join(__dirname, 'backups', 'database');

const KEEP = Math.max(parseInt(process.env.IKY_DB_BACKUP_KEEP || process.env.YAMAS_DB_BACKUP_KEEP, 10) || 14, 1);
const INTERVAL_HOURS = Math.max(
  parseInt(process.env.IKY_DB_BACKUP_INTERVAL_HOURS || process.env.YAMAS_DB_BACKUP_INTERVAL_HOURS, 10) || 24,
  1
);
const INTERVAL_MS = INTERVAL_HOURS * 60 * 60 * 1000;

let timer = null;

function ensureDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  return BACKUP_DIR;
}

function timestamp(date = new Date()) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-` +
    `${pad(date.getMilliseconds(), 3)}`
  );
}

/** Daftar file backup, terbaru lebih dulu (berdasarkan waktu modifikasi). */
function listBackups() {
  try {
    return fs
      .readdirSync(BACKUP_DIR)
      .filter((file) => /^db-.*\.sqlite$/i.test(file))
      .map((file) => {
        let mtime = 0;
        try {
          mtime = fs.statSync(path.join(BACKUP_DIR, file)).mtimeMs;
        } catch {
          /* lewati */
        }
        return { file, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime || b.file.localeCompare(a.file))
      .map((entry) => entry.file);
  } catch {
    return [];
  }
}

/** Hapus backup lama, sisakan `keep` file terbaru. */
function pruneBackups(keep = KEEP) {
  const removed = [];
  const files = listBackups();
  for (const file of files.slice(Math.max(keep, 1))) {
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, file));
      removed.push(file);
    } catch (e) {
      console.warn(`[backup] Gagal menghapus backup lama ${file}: ${e.message}`);
    }
  }
  return removed;
}

/**
 * Buat backup database sekarang.
 * @param {{label?: string}} [options]
 * @returns {{file: string, relative: string, size: number, removed: string[]}}
 */
function backupDatabase({ label = 'auto' } = {}) {
  ensureDir();

  const safeLabel =
    String(label)
      .replace(/[^a-z0-9_-]/gi, '')
      .slice(0, 20) || 'auto';

  const base = `db-${timestamp()}-${safeLabel}`;
  let file = path.join(BACKUP_DIR, `${base}.sqlite`);
  let suffix = 1;
  while (fs.existsSync(file)) {
    file = path.join(BACKUP_DIR, `${base}-${suffix}.sqlite`);
    suffix += 1;
  }

  db.backupTo(file);
  const removed = pruneBackups();
  return {
    file,
    relative: path.relative(__dirname, file).split(path.sep).join('/'),
    size: fs.statSync(file).size,
    removed,
  };
}

/**
 * Jalankan backup saat start + jadwal berkala.
 * @returns {NodeJS.Timeout}
 */
function startAutoBackup() {
  if (timer) clearInterval(timer);

  try {
    const result = backupDatabase({ label: 'startup' });
    console.log(
      `[backup] Database disimpan: ${result.relative} (${formatBytes(result.size)})` +
        (result.removed.length ? `, ${result.removed.length} backup lama dihapus.` : '.')
    );
  } catch (e) {
    console.error('[backup] Gagal membuat backup database saat start:', e.message);
  }

  timer = setInterval(() => {
    try {
      const result = backupDatabase({ label: 'auto' });
      console.log(
        `[backup] Database disimpan: ${result.relative} (${formatBytes(result.size)})` +
          (result.removed.length ? `, ${result.removed.length} backup lama dihapus.` : '.')
      );
    } catch (e) {
      console.error('[backup] Gagal membuat backup database berkala:', e.message);
    }
  }, INTERVAL_MS);

  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

function stopAutoBackup() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

module.exports = {
  BACKUP_DIR,
  KEEP,
  INTERVAL_HOURS,
  backupDatabase,
  pruneBackups,
  listBackups,
  startAutoBackup,
  stopAutoBackup,
  formatBytes,
};
