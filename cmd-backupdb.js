'use strict';

/**
 * cmd-backupdb.js
 * -----------------------------------------------------------------------------
 * Buat backup database SQLite secara manual (khusus admin).
 * Snapshot konsisten, aman dijalankan saat bot aktif.
 */

const { SlashCommandBuilder } = require('discord.js');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const dbBackup = require('./util-db-backup');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('backupdb')
    .setDescription('Buat backup database sekarang (khusus admin)'),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const result = dbBackup.backupDatabase({ label: 'manual' });
      await interaction.editReply({
        embeds: [
          emb
            .baseEmbed()
            .setTitle('💾 Backup Database Dibuat')
            .addFields(
              { name: '📄 File', value: `\`${result.relative}\``, inline: false },
              { name: '📦 Ukuran', value: dbBackup.formatBytes(result.size), inline: true },
              { name: '🧹 Retensi', value: `${dbBackup.KEEP} backup terbaru`, inline: true },
              {
                name: '📌 Catatan',
                value:
                  'File tersimpan di folder `backups/database/`. ' +
                  'Salin juga ke penyimpanan **di luar server** (Google Drive/eksternal) ' +
                  'agar aman bila server rusak.',
                inline: false,
              }
            )
            .setFooter({ text: 'Iky Store • Database Backup' }),
        ],
      });
    } catch (e) {
      console.error('[backupdb] Gagal membuat backup:', e);
      await interaction
        .editReply({ content: `❌ Gagal membuat backup: ${e.message}` })
        .catch(() => {});
    }
  },
};
