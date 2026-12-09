'use strict';

/**
 * index.js
 * -----------------------------------------------------------------------------
 * Entry point bot Iky Store.
 * - Memuat .env (token & ID)
 * - Inisialisasi database SQLite
 * - Memuat commands & events secara modular
 * - Menangani error agar bot tidak crash
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { Client, Collection, GatewayIntentBits, Partials } = require('discord.js');
const config = require('./config.json');
const db = require('./util-database');
const dbBackup = require('./util-db-backup');
const health = require('./util-health');
const { isHarmlessInteractionError } = require('./util-error');

// Inisialisasi database (buat tabel + seed data awal).
db.init();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel],
});

client.commands = new Collection();

/** Muat semua command (file `cmd-*.js`) dari folder yang sama. */
function loadCommands() {
  const files = fs.readdirSync(__dirname).filter((f) => f.startsWith('cmd-') && f.endsWith('.js'));
  for (const file of files) {
    const cmd = require(path.join(__dirname, file));
    if (cmd && cmd.data && cmd.data.name && typeof cmd.execute === 'function') {
      client.commands.set(cmd.data.name, cmd);
    }
  }
}
loadCommands();

/** Muat semua event (file `event-*.js`) dari folder yang sama. */
function loadEvents() {
  const files = fs.readdirSync(__dirname).filter((f) => f.startsWith('event-') && f.endsWith('.js'));
  for (const file of files) {
    const event = require(path.join(__dirname, file));
    if (!event || !event.name) continue;
    if (event.once) client.once(event.name, (...args) => event.execute(...args, client));
    else client.on(event.name, (...args) => event.execute(...args, client));
  }
}
loadEvents();

// Endpoint health hanya aktif bila PORT/IKY_HEALTH_PORT diisi (Railway, dll).
health.startHealthServer(client);

// --- Error handling global ---------------------------------------------------
// Error interaksi kedaluwarsa (10062) / sudah dijawab (40060) tidak boleh
// mematikan bot: token Discord hanya berlaku 3 detik dan sering kedaluwarsa
// saat bot restart atau jaringan lambat.
process.on('unhandledRejection', (err) => {
  if (isHarmlessInteractionError(err)) {
    console.warn('[unhandledRejection] Interaksi Discord kedaluwarsa, diabaikan.');
    return;
  }
  console.error('[unhandledRejection]', err);
});
process.on('uncaughtException', (err) => {
  if (isHarmlessInteractionError(err)) {
    console.warn('[uncaughtException] Interaksi Discord kedaluwarsa, diabaikan (bot tetap jalan).');
    return;
  }
  console.error('[uncaughtException]', err);
  // Keluar agar process manager (PM2/systemd) menyalakan ulang bot dari kondisi bersih.
  shutdown('uncaughtException');
});

// Jangan sampai error WebSocket/REST sementara menjadi uncaughtException.
client.on('error', (err) => console.error('[client error]', err.message));

// --- Graceful shutdown -------------------------------------------------------
let shuttingDown = false;

async function shutdown(signal = 'SIGTERM') {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[shutdown] ${signal} diterima — menutup bot...`);

  const forceExit = setTimeout(() => {
    console.error('[shutdown] Waktu habis, keluar paksa.');
    process.exit(1);
  }, 10000);
  if (typeof forceExit.unref === 'function') forceExit.unref();

  try {
    health.stopHealthServer();
  } catch {
    /* lewati */
  }
  try {
    dbBackup.stopAutoBackup();
  } catch {
    /* lewati */
  }
  try {
    await client.destroy();
  } catch (e) {
    console.warn('[shutdown] Gagal menutup client Discord:', e.message);
  }
  try {
    db.close?.();
  } catch (e) {
    console.warn('[shutdown] Gagal menutup database:', e.message);
  }

  clearTimeout(forceExit);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// --- Login -------------------------------------------------------------------
const token = process.env.TOKEN || config.token;
if (!token || token === 'BOT_TOKEN') {
  console.error('❌ Token bot belum diisi. Isi di file .env (TOKEN=...) atau config.json.');
  process.exit(1);
}

/** Login dengan retry otomatis (untuk jaringan tidak stabil). */
(async function loginWithRetry(attempt = 1) {
  try {
    await client.login(token);
  } catch (err) {
    const wait = Math.min(attempt * 15, 60);
    console.error(`[login] Gagal (percobaan ${attempt}): ${err.message}`);
    console.error(`[login] Coba lagi dalam ${wait} detik... (Ctrl+C untuk berhenti)`);
    setTimeout(() => loginWithRetry(attempt + 1), wait * 1000);
  }
})();
