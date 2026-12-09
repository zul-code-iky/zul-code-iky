'use strict';

/**
 * events/ready.js
 * -----------------------------------------------------------------------------
 * Saat bot siap: daftarkan slash command, siapkan embed live stock & panel
 * belanja.
 */

const { REST, Routes, ActivityType } = require('discord.js');
const config = require('./config.json');
const stockHandler = require('./handler-stock');
const ticketHandler = require('./handler-ticket');
const roleTier = require('./util-role-tier');
const roleBackup = require('./util-role-backup');
const dbBackup = require('./util-db-backup');
const guardian = require('./handler-guardian');
const leaderboard = require('./handler-leaderboard');

/** Daftarkan seluruh slash command ke guild (atau global bila guildId kosong). */
async function registerCommands(client) {
  const token = process.env.TOKEN || config.token;
  const clientId = process.env.CLIENT_ID || config.clientId;
  const guildId = process.env.GUILD_ID || config.guildId;
  const body = client.commands.map((c) => c.data.toJSON());
  const rest = new REST({ version: '10' }).setToken(token);

  try {
    if (guildId && !String(guildId).startsWith('GUILD_ID')) {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
      console.log(`[ready] ${body.length} slash command didaftarkan ke guild ${guildId}.`);
    } else {
      await rest.put(Routes.applicationCommands(clientId), { body });
      console.log(`[ready] ${body.length} slash command didaftarkan secara global.`);
    }
  } catch (err) {
    console.error('[ready] Gagal mendaftarkan slash command:', err.message);
  }
}

module.exports = {
  name: 'clientReady',
  once: true,
  async execute(client) {
    console.log(`✅ Login sebagai ${client.user.tag}`);
    client.user.setPresence({
      activities: [{ name: 'Iky Store 🛒', type: ActivityType.Watching }],
      status: 'online',
    });

    await registerCommands(client);

    // Backup database saat start + jadwal harian (snapshot konsisten).
    try {
      dbBackup.startAutoBackup();
    } catch (e) {
      console.error('[ready] Gagal memulai backup database:', e.message);
    }

    try {
      await stockHandler.ensureStockMessage(client);
    } catch (e) {
      console.error('[ready] Gagal membuat embed stock:', e.message);
    }
    try {
      await ticketHandler.ensurePanel(client);
    } catch (e) {
      console.error('[ready] Gagal membuat panel belanja:', e.message);
    }
    try {
      await leaderboard.ensureLeaderboardMessage(client);
    } catch (e) {
      console.error('[ready] Gagal menyiapkan leaderboard:', e.message);
    }

    // Siapkan kategori utama OPEN TICKET ORDER sejak awal + pindahkan ticket
    // lama ke sana. (Kalau kategori penuh, kategori lanjutan "… 2" dibuat
    // otomatis oleh ensureTicketCategory saat channel ticket dibuat.)
    try {
      const guildId = String(process.env.GUILD_ID || config.guildId || '');
      const guild =
        guildId && !guildId.startsWith('GUILD_ID') ? client.guilds.cache.get(guildId) : null;
      if (guild) {
        const category = await ticketHandler.resolveTicketCategory(guild);
        if (category) {
          const moved = await ticketHandler.migrateOpenTicketsToCategory(client, category);
          if (moved > 0) {
            console.log(`[ready] ${moved} ticket lama dipindahkan ke kategori ${category.name}.`);
          }
        }

        // Backfill: beri role level pembelian ke member yang sudah pernah belanja.
        try {
          const tierStats = await roleTier.syncAllPurchaseRoles(guild);
          if (tierStats.checked > 0) {
            console.log(
              `[ready] Sinkronisasi role pembelian: ${tierStats.checked} member, ` +
                `${tierStats.added} role baru` +
                (tierStats.missingRoles.length
                  ? `, role belum terpetakan: ${tierStats.missingRoles.join(', ')}`
                  : '') +
                '.'
            );
          }
        } catch (e) {
          console.error('[ready] Gagal sinkronisasi role pembelian:', e.message);
        }

        // Backup otomatis data auto role ke folder backups/ setiap bot start.
        try {
          const data = await roleBackup.collectBackupData(guild);
          const saved = roleBackup.saveBackupFiles(data);
          if (saved) {
            console.log(`[ready] Backup auto role disimpan: backups/${saved.base}.md & .csv`);
          }
        } catch (e) {
          console.error('[ready] Gagal membuat backup auto role:', e.message);
        }

        // Pastikan panel peringatan di channel guardian selalu terpasang.
        try {
          const panel = await guardian.ensureGuardianPanel(client, guild);
          if (panel.ok) {
            console.log(
              `[ready] Panel guardian ${panel.created ? 'dibuat' : 'diperbarui'} di #${panel.channel.name}.`
            );
          }
        } catch (e) {
          console.error('[ready] Gagal menyiapkan panel guardian:', e.message);
        }
      }
    } catch (e) {
      console.error('[ready] Gagal menyiapkan kategori ticket:', e.message);
    }
  },
};
