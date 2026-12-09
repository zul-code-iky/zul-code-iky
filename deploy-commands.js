'use strict';

/**
 * deploy-commands.js
 * -----------------------------------------------------------------------------
 * Mendaftarkan slash command secara manual (opsional, karena bot juga
 * mendaftarkannya otomatis saat ready).
 *
 * Jalankan: npm run deploy
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');
const config = require('./config.json');

const commands = [];

/** Muat semua command (file `cmd-*.js`) dari folder yang sama. */
function loadCommands() {
  const files = fs.readdirSync(__dirname).filter((f) => f.startsWith('cmd-') && f.endsWith('.js'));
  for (const file of files) {
    const cmd = require(path.join(__dirname, file));
    if (cmd && cmd.data && cmd.data.name) commands.push(cmd.data.toJSON());
  }
}
loadCommands();

const token = process.env.TOKEN || config.token;
const clientId = process.env.CLIENT_ID || config.clientId;
const guildId = process.env.GUILD_ID || config.guildId;

const rest = new REST({ version: '10' }).setToken(token);

(async () => {
  try {
    if (guildId && !String(guildId).startsWith('GUILD_ID')) {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
      console.log(`✅ ${commands.length} slash command didaftarkan ke guild ${guildId}.`);
    } else {
      await rest.put(Routes.applicationCommands(clientId), { body: commands });
      console.log(`✅ ${commands.length} slash command didaftarkan secara global.`);
    }
  } catch (err) {
    console.error('❌ Gagal mendaftarkan command:', err);
  }
})();
