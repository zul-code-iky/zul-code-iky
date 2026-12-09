'use strict';

/**
 * cmd-leaderboard.js
 * -----------------------------------------------------------------------------
 * Leaderboard pembelian berdasarkan TOTAL NOMINAL (Rp), bukan jumlah pesanan.
 *
 * /leaderboard lihat  — tampilkan leaderboard (semua member)
 * /leaderboard pasang — pasang/perbarui panel live di channel (admin)
 */

const { SlashCommandBuilder, ChannelType } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const leaderboard = require('./handler-leaderboard');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Leaderboard pembelian Iky Store (berdasarkan total nominal)')
    .addSubcommand((s) =>
      s.setName('lihat').setDescription('Lihat leaderboard total pembelian (nominal Rp)')
    )
    .addSubcommand((s) =>
      s
        .setName('pasang')
        .setDescription('Pasang/perbarui panel leaderboard live (khusus admin)')
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Channel leaderboard (default: channel tersimpan/config)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false)
        )
        .addBooleanOption((o) =>
          o.setName('pin').setDescription('Pin pesan leaderboard (default: tidak)').setRequired(false)
        )
        .addBooleanOption((o) =>
          o.setName('baru').setDescription('Kirim pesan baru & hapus panel lama').setRequired(false)
        )
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'lihat') {
      const entries = db.getTopSpenders(leaderboard.LIMIT);
      await interaction.reply({
        embeds: [emb.buildLeaderboardEmbed(entries, { updatedAt: new Date() })],
        ephemeral: true,
      });
      return;
    }

    // pasang (admin only)
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Subcommand ini khusus admin.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const channel = interaction.options.getChannel('channel');
    const pin = interaction.options.getBoolean('pin') === true;
    const sendNew = interaction.options.getBoolean('baru') === true;

    const result = await leaderboard.installLeaderboardPanel(interaction.client, {
      channelId: channel?.id || null,
      pin,
      sendNew,
    });

    if (!result.ok) {
      await interaction.editReply({ content: `❌ ${result.reason}` });
      return;
    }

    const msgUrl = result.message
      ? `https://discord.com/channels/${interaction.guildId}/${result.channelId}/${result.message.id}`
      : null;

    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('✅ Leaderboard Dipasang')
          .setDescription(
            `Panel leaderboard aktif di <#${result.channelId}>.\n` +
              'Peringkat berdasarkan **total nominal pembelian (Rp)** dan akan diperbarui otomatis saat transaksi selesai / saldo manual berubah.'
          )
          .addFields(
            { name: '📍 Channel', value: `<#${result.channelId}>`, inline: true },
            { name: '📌 Pin', value: result.pinned ? 'Ya' : 'Tidak', inline: true },
            { name: '🔗 Pesan', value: msgUrl ? `[Buka leaderboard](${msgUrl})` : '—', inline: true }
          ),
      ],
    });
  },
};
