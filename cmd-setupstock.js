'use strict';

/**
 * cmd-setupstock.js
 * -----------------------------------------------------------------------------
 * Fitur 1 — Pasang / perbarui embed informasi stock secara manual (khusus admin).
 *
 * Bisa memilih channel, mem-pin pesan, dan mengirim ulang pesan baru.
 * Channel yang dipilih disimpan di database sehingga dipakai saat bot restart.
 */

const { SlashCommandBuilder, ChannelType } = require('discord.js');
const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const stockHandler = require('./handler-stock');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setupstock')
    .setDescription('Pasang / perbarui embed informasi stock (khusus admin)')
    .addChannelOption((o) =>
      o
        .setName('channel')
        .setDescription('Channel untuk embed stock (default: channel tersimpan)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false)
    )
    .addBooleanOption((o) =>
      o.setName('pin').setDescription('Pin pesan stock (default: ya)').setRequired(false)
    )
    .addBooleanOption((o) =>
      o
        .setName('baru')
        .setDescription('Kirim pesan baru dan hapus pesan stock lama')
        .setRequired(false)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const channelOpt = interaction.options.getChannel('channel');
    const shouldPin = interaction.options.getBoolean('pin') !== false;
    const sendNew = interaction.options.getBoolean('baru') === true;

    if (channelOpt && !channelOpt.isTextBased?.()) {
      await interaction.editReply({ content: '❌ Channel yang dipilih bukan channel teks.' });
      return;
    }

    const result = await stockHandler.installStockPanel(interaction.client, {
      channelId: channelOpt?.id || null,
      pin: shouldPin,
      sendNew,
    });

    if (!result.ok) {
      await interaction.editReply({ content: `❌ ${result.reason}` });
      return;
    }

    const { message, pinned } = result;
    const channelId = result.channelId;

    const links = stockHandler.getGroupLinks();
    const products = db.getProducts();
    const guildId = interaction.guildId || config.guildId;
    const messageUrl =
      interaction.guildId && message.id
        ? `https://discord.com/channels/${interaction.guildId}/${channelId}/${message.id}`
        : null;

    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('✅ Embed Informasi Stock Siap')
          .setDescription(
            `Embed stock sudah dipasang di <#${channelId}>.\n` +
              'Setiap perubahan stock/harga/link akan otomatis memperbarui pesan ini.'
          )
          .addFields(
            {
              name: '📍 Channel',
              value: `<#${channelId}>`,
              inline: true,
            },
            {
              name: '📌 Pin',
              value: pinned ? 'Ya' : 'Tidak',
              inline: true,
            },
            {
              name: '📦 Produk',
              value: `${products.length} produk`,
              inline: true,
            },
            {
              name: '🔗 Link Group',
              value: links.length ? `${links.length} link` : 'Belum ada',
              inline: true,
            },
            {
              name: '🔗 Buka Pesan',
              value: messageUrl ? `[Klik di sini](${messageUrl})` : '—',
              inline: true,
            },
            {
              name: '💡 Catatan',
              value:
                'Gunakan `/setstock`, `/setjumlah`, `/setrate`, dan `/setgroup` untuk ' +
                'mengubah isi embed kapan saja tanpa perlu setup ulang.',
              inline: false,
            }
          )
          .setFooter({ text: 'Iky Store • Setup Stock' }),
      ],
    });
  },
};
