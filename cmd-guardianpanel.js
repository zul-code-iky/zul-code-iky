'use strict';

/**
 * cmd-guardianpanel.js
 * -----------------------------------------------------------------------------
 * Pasang / perbarui embed peringatan di channel guardian.
 * Embed di-pin agar member bisa membacanya tanpa risiko mengetik.
 */

const { SlashCommandBuilder } = require('discord.js');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const guardian = require('./handler-guardian');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('guardianpanel')
    .setDescription('Pasang / perbarui embed peringatan di channel guardian (khusus admin)'),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const status = guardian.getStatus();
    if (!status.channelId) {
      await interaction.reply({
        content: '❌ Channel guardian belum diatur. Jalankan `/setguardian` terlebih dahulu.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const result = await guardian.postGuardianPanel(interaction.client, interaction.guild);
      if (!result.ok) {
        await interaction.editReply({ content: `❌ ${result.reason}` });
        return;
      }

      const url =
        result.message?.url ||
        `https://discord.com/channels/${interaction.guildId}/${result.channel.id}/${result.message.id}`;

      await interaction.editReply({
        embeds: [
          emb
            .baseEmbed()
            .setTitle(
              result.created
                ? '📌 Panel Guardian Dipasang'
                : '♻️ Panel Guardian Diperbarui'
            )
            .setDescription(
              `Panel peringatan ${result.created ? 'dibuat' : 'diperbarui'} di ${result.channel}.\n` +
                `Pesan sudah **di-pin** agar member selalu melihatnya.\n\n` +
                `🔗 ${url}\n\n` +
                'Member **aman** membaca channel ini — hanya mengetik yang memicu kick.'
            )
            .setFooter({ text: 'Iky Store • Auto Guardian' }),
        ],
      });
    } catch (e) {
      console.error('[guardianpanel] Gagal memasang panel:', e);
      await interaction.editReply({ content: `❌ Gagal memasang panel: ${e.message}` }).catch(() => {});
    }
  },
};
