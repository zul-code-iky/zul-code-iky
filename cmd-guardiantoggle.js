'use strict';

/**
 * cmd-guardiantoggle.js
 * -----------------------------------------------------------------------------
 * Nyalakan / matikan fitur guardian tanpa restart.
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const guardian = require('./handler-guardian');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('guardiantoggle')
    .setDescription('Nyalakan atau matikan fitur guardian (khusus admin)')
    .addStringOption((o) =>
      o
        .setName('status')
        .setDescription('Status fitur guardian')
        .setRequired(true)
        .addChoices({ name: 'ON — aktif', value: 'ON' }, { name: 'OFF — nonaktif', value: 'OFF' })
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const status = interaction.options.getString('status');
    const before = guardian.getStatus();

    if (status === 'ON' && !before.configured) {
      await interaction.reply({
        content: '❌ Channel guardian belum diatur. Jalankan `/setguardian` terlebih dahulu.',
        ephemeral: true,
      });
      return;
    }

    db.setSetting(guardian.SETTING_ENABLED, status === 'ON' ? '1' : '0');
    const now = guardian.getStatus();

    await interaction.reply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle(now.enabled ? '🛡️ Guardian AKTIF' : '⏸️ Guardian NONAKTIF')
          .setDescription(
            `📥 Channel jebakan: ${now.channelId ? `<#${now.channelId}>` : '_belum diatur_'}\n` +
              `📝 Channel log: ${now.logChannelId ? `<#${now.logChannelId}>` : '_belum diatur (log ke console)_'}\n` +
              `📨 DM peringatan: ${now.dmWarning ? 'aktif' : 'nonaktif'}\n` +
              `⚙️ Mode: ${now.enabled ? 'setiap pesan diproses' : 'tidak ada aksi'}\n\n` +
              (now.enabled
                ? 'Siapa pun yang mengetik di channel jebakan akan dihapus pesannya + di-kick.\n' +
                  'Admin & owner dikecualikan (pesan tetap dihapus).'
                : 'Channel guardian tetap ada, tetapi tidak ada pesan yang dihapus/di-kick.')
          )
          .setFooter({ text: 'Iky Store • Auto Guardian' }),
      ],
      ephemeral: true,
    });
  },
};
