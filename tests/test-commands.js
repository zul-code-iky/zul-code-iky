'use strict';

/** Test struktur command & konfigurasi (tanpa menyentuh DB asli). */

const fs = require('fs');
const { ROOT, check, done } = require('./helpers');

const config = JSON.parse(fs.readFileSync(require.resolve('../config.json'), 'utf8'));

check(config.token === '', 'config.json tidak menyimpan token');
check(Boolean(config.clientId) && Boolean(config.guildId), 'clientId & guildId terisi');

const files = fs
  .readdirSync(ROOT)
  .filter((f) => f.startsWith('cmd-') && f.endsWith('.js'))
  .sort();

const commands = files.map((file) => {
  const mod = require(require.resolve('../' + file));
  return { file, json: mod.data.toJSON() };
});

const names = commands.map((c) => c.json.name);
check(names.length === 22, `22 file command ditemukan (${names.length})`);
check(new Set(names).size === names.length, 'nama command unik');
check(
  commands.every((c) => c.json.name && c.json.description),
  'setiap command punya nama & deskripsi'
);

const byName = Object.fromEntries(commands.map((c) => [c.json.name, c.json]));
const expected = [
  'addbalance', 'backupdb', 'backuprole', 'calc', 'guardianpanel', 'guardiantoggle',
  'help', 'leaderboard', 'payment', 'profile', 'rating', 'setgroup', 'setguardian', 'setjumlah',
  'setrate', 'setstock', 'setstockrole', 'settier', 'setupstock', 'stockpanel',
  'syncrole', 'tickets',
];
check(expected.every((n) => byName[n]), 'semua command yang diharapkan terdaftar');

const sub = (json, name) => json.options?.find((o) => o.name === name);
const setgroupSubs = (byName.setgroup?.options || []).map((o) => o.name);
check(
  ['atur', 'tambah', 'hapus', 'daftar', 'kosongkan'].every((n) => setgroupSubs.includes(n)),
  '/setgroup punya subcommand atur/tambah/hapus/daftar/kosongkan'
);
const stockpanelSubs = (byName.stockpanel?.options || []).map((o) => o.name);
check(
  ['pasang', 'lihat', 'status'].every((n) => stockpanelSubs.includes(n)),
  '/stockpanel punya subcommand pasang/lihat/status'
);
check(Boolean(sub(byName.profile, 'member')), '/profile punya opsi member');
check(Boolean(sub(byName.profile, 'publik')), '/profile punya opsi publik');
check(Boolean(sub(byName.addbalance, 'jumlah')), '/addbalance punya opsi jumlah');
check(Boolean(sub(byName.addbalance, 'notifikasi')), '/addbalance punya opsi notifikasi');
check(Boolean(sub(byName.setupstock, 'channel')), '/setupstock menerima opsi channel');

done();
