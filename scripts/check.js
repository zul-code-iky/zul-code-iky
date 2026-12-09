'use strict';

/**
 * scripts/check.js
 * -----------------------------------------------------------------------------
 * Smoke check sebelum deploy: versi Node, rahasia, struktur file, dan sintaks.
 * Tidak pernah mencetak isi .env / token.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const problems = [];
const ok = [];

function check(condition, label) {
  (condition ? ok : problems).push(label);
}

// --- Versi Node --------------------------------------------------------------
const [major] = process.versions.node.split('.').map(Number);
check(major >= 20, `Node >= 20 (terdeteksi ${process.versions.node})`);

// --- Rahasia & konfigurasi ---------------------------------------------------
const configPath = path.join(ROOT, 'config.json');
let config = null;
try {
  const rawConfig = fs.readFileSync(configPath, 'utf8');
  config = JSON.parse(rawConfig);
  check(config.token === '', 'config.json tidak menyimpan token');
  check(!/\bMTA[A-Za-z0-9_-]{20,}/.test(rawConfig), 'tidak ada token lain di config.json');
  check(Boolean(config.clientId) && Boolean(config.guildId), 'config.json punya clientId & guildId');
} catch (e) {
  check(false, `config.json gagal dibaca: ${e.message}`);
}

const envPath = path.join(ROOT, '.env');
const envExample = fs.existsSync(path.join(ROOT, '.env.example'));
check(envExample, '.env.example tersedia sebagai template');
if (fs.existsSync(envPath)) {
  const env = fs.readFileSync(envPath, 'utf8');
  const vars = ['TOKEN', 'CLIENT_ID', 'GUILD_ID'];
  const missing = vars.filter((name) => !new RegExp(`^${name}=.+`, 'm').test(env));
  check(missing.length === 0, `.env berisi ${vars.join(', ')}` + (missing.length ? ` (kurang: ${missing.join(', ')})` : ''));
} else {
  ok.push('.env belum ada (normal di CI — isi sebelum menjalankan bot)');
}

// --- File inti ----------------------------------------------------------------
const required = [
  'index.js',
  'deploy-commands.js',
  'ecosystem.config.js',
  'util-database.js',
  'util-db-backup.js',
  'util-error.js',
  'event-interactionCreate.js',
  'tests/run-all.js',
];
check(
  required.every((file) => fs.existsSync(path.join(ROOT, file))),
  'file inti & test runner tersedia'
);

// --- Sintaks semua file JS ----------------------------------------------------
function jsFiles(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      if (['node_modules', '.git', 'backups', 'logs'].includes(entry.name)) return [];
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return jsFiles(full);
      return entry.name.endsWith('.js') ? [full] : [];
    });
}
let checked = 0;
let broken = [];
for (const file of jsFiles(ROOT)) {
  checked += 1;
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch {
    broken.push(path.relative(ROOT, file));
  }
}
check(broken.length === 0, `sintaks ${checked} file JS OK` + (broken.length ? ` (gagal: ${broken.join(', ')})` : ''));

// --- Scan rahasia pada file yang akan ter-commit ------------------------------
let tracked = [];
try {
  const out = execFileSync('git', ['ls-files', '-z'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  tracked = out.split('\0').filter(Boolean);
} catch {
  ok.push('git tidak tersedia — scan rahasia dilewati');
}
if (tracked.length) {
  const patterns = [
    { re: /\bMT[A-Za-z0-9_-]{30,}\b/, label: 'token Discord' },
    { re: /discord\.com\/api\/webhooks\//i, label: 'URL webhook' },
    { re: /-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----/, label: 'private key' },
  ];
  const hits = [];
  for (const rel of tracked) {
    let text;
    try {
      text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    } catch {
      continue; // file biner / sudah dihapus
    }
    for (const { re, label } of patterns) {
      if (re.test(text)) hits.push(`${rel} (${label})`);
    }
  }
  check(
    hits.length === 0,
    `scan rahasia ${tracked.length} file bersih` +
      (hits.length ? ` — temuan: ${hits.join(', ')}` : '')
  );
}

// --- Hasil --------------------------------------------------------------------
for (const line of ok) console.log('✅ ' + line);
for (const line of problems) console.log('❌ ' + line);
console.log(`\n=== check: ${ok.length} lulus, ${problems.length} gagal ===`);
process.exit(problems.length ? 1 : 0);
