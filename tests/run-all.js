'use strict';

/**
 * tests/run-all.js
 * -----------------------------------------------------------------------------
 * Menjalankan seluruh test dengan database temporary masing-masing.
 * Tidak memerlukan dependency tambahan.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const TESTS = [
  'test-commands.js',
  'test-interaction-router.js',
  'test-db-backup.js',
  'test-stockpanel.js',
  'test-addbalance.js',
  'test-profile.js',
  'test-railway.js',
];

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'iky-tests-'));
let passed = 0;
let failed = 0;

for (const file of TESTS) {
  const name = file.replace(/^test-|\.js$/g, '');
  const env = {
    ...process.env,
    IKY_DB_FILE: path.join(TMP, `${name}-${Date.now()}.sqlite`),
    IKY_DB_BACKUP_DIR: path.join(TMP, `${name}-backups`),
  };
  delete env.IKY_DB_BACKUP_KEEP;
  delete env.IKY_DB_BACKUP_INTERVAL_HOURS;

  const result = spawnSync(process.execPath, [path.join(__dirname, file)], {
    cwd: path.join(__dirname, '..'),
    env,
    encoding: 'utf8',
  });
  const output = (result.stdout || '') + (result.stderr || '');
  process.stdout.write(`\n──── ${file} ────\n${output.trimEnd()}\n`);

  if (result.status === 0) passed += 1;
  else failed += 1;
}

try {
  fs.rmSync(TMP, { recursive: true, force: true });
} catch {
  /* abaikan */
}

console.log(`\n════ RINGKASAN: ${passed} file lulus, ${failed} file gagal ════`);
process.exit(failed ? 1 : 0);
