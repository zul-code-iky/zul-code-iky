'use strict';

/** Test endpoint health dan skrip import database untuk Railway. */

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT, TMP, check, done } = require('./helpers');

const db = require(ROOT + '/util-database.js');
db.init();

function request(port, url) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: url }, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      })
      .on('error', reject);
  });
}

(async () => {
  // --- Health server ----------------------------------------------------------
  const port = 39000 + Math.floor(Math.random() * 1000);
  process.env.PORT = String(port);
  const health = require(ROOT + '/util-health.js');
  const client = { isReady: () => true };
  const server = health.startHealthServer(client);
  check(Boolean(server), 'health server aktif saat PORT diisi');
  if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));

  const h = await request(port, '/health');
  check(h.status === 200, '/health mengembalikan 200 saat DB sehat');
  const payload = JSON.parse(h.body);
  check(payload.ok === true && payload.database === 'ok', 'payload health menyatakan DB ok');
  check(payload.ready === true, 'payload health menyatakan client Discord ready');

  const root = await request(port, '/');
  check(root.status === 200 && root.body.includes('Iky Store'), 'root mengembalikan pesan aktif');
  const missing = await request(port, '/nope');
  check(missing.status === 404, 'path tidak dikenal mengembalikan 404');

  health.stopHealthServer();
  check(true, 'health server bisa ditutup');

  // --- Import database --------------------------------------------------------
  const source = path.join(TMP, 'source.sqlite');
  db.setSetting('group_link', 'https://contoh.example.com');
  db.backupTo(source);

  const target = path.join(TMP, 'imported', 'db.sqlite');
  const runImport = (extra = {}) =>
    spawnSync(process.execPath, [path.join(ROOT, 'scripts/import-db.js')], {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        IKY_IMPORT_FILE: source,
        IKY_DB_FILE: target,
        IKY_IMPORT_FORCE: '',
        ...extra,
      },
    });

  let result = runImport();
  check(result.status === 0, 'import ke database baru berhasil');
  check(fs.existsSync(target), 'file database hasil import dibuat');
  const header = fs.readFileSync(target).subarray(0, 15).toString('utf8');
  check(header === 'SQLite format 3', 'hasil import adalah SQLite valid');

  result = runImport();
  check(result.status === 0 && result.stdout.includes('sudah ada'), 'import ulang dilewati (idempoten)');

  result = spawnSync(process.execPath, [path.join(ROOT, 'scripts/import-db.js')], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, IKY_IMPORT_FILE: '', IKY_DB_FILE: target },
  });
  check(result.status === 0 && result.stdout.includes('tidak diisi'), 'tanpa file import skrip lewati dengan aman');

  done();
})().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});
