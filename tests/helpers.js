'use strict';

/**
 * tests/helpers.js
 * -----------------------------------------------------------------------------
 * Utilitas bersama untuk seluruh test.
 *
 * PENTING: environmentvariable DB di-set SEBELUM modul mana pun di-require,
 * supaya util-database.js tidak pernah membuka db.sqlite asli (khususnya dari
 * WSL, di mana file Windows bisa mengalami disk I/O error).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'iky-test-'));

if (!process.env.IKY_DB_FILE) process.env.IKY_DB_FILE = path.join(TMP, 'test.sqlite');
if (!process.env.IKY_DB_BACKUP_DIR) process.env.IKY_DB_BACKUP_DIR = path.join(TMP, 'backups');

let pass = 0;
let fail = 0;

function check(condition, label) {
  if (condition) pass += 1;
  else fail += 1;
  console.log((condition ? '✅ ' : '❌ ') + label);
  return Boolean(condition);
}

function done() {
  console.log(`\n=== ${pass} lulus, ${fail} gagal ===`);
  try {
    fs.rmSync(TMP, { recursive: true, force: true });
  } catch {
    /* abaikan */
  }
  process.exit(fail ? 1 : 0);
}

/** Pasang stub modul di require.cache (untuk mengisolasi handler). */
function stub(file, exports) {
  const target = path.join(ROOT, file);
  const resolved = require.resolve(target);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
}

module.exports = { ROOT, TMP, check, done, stub };
