'use strict';

/**
 * cmd-stockpanel.js
 * -----------------------------------------------------------------------------
 * Panel informasi stock Iky Store.
 *
 * Subcommand:
 *   /stockpanel pasang  — pasang / perbarui panel live di channel (khusus admin)
 *   /stockpanel lihat   — tampilkan panel informasi stock saat ini (semua member)
 *   /stockpanel status  — cek channel, pin, dan kondisi panel (khusus admin)
 *
 * Panel yang dipasang bersifat live: setiap perubahan lewat /setstock,
 * /setjumlah, /setrate, atau /setgroup otomatis memperbarui pesan yang sama.
 */

const { SlashCommandBuilder, ChannelType } = require('discord.js');
const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const stockHandler = require('./handler-stock');

/** Ringkasan kondisi panel stock. */
async function showStatus(interaction) {
  const channelId = stockHandler.getStockChannelId();
  const msgId = db.getSetting('stock_message_id');
  const source = db.getSetting('stock_channel') ? 'pengaturan /stockpanel' : 'config.json';

  let exists = false;
  let pinned = false;
  let messageUrl = null;

  if (msgId) {
    const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
    const message = await channel?.messages?.fetch(msgId).catch(() => null);
    if (message) {
      exists = true;
      pinned = Boolean(message.pinned);
      messageUrl = `https://discord.com/channels/${interaction.guildId}/${channelId}/${msgId}`;
    }
  }

  const products = db.getProducts();
  const links = stockHandler.getGroupLinks();
  const ready = products.filter((p) => p.stock_status === 'TERSEDIA').length;

  await interaction.editReply({
    embeds: [
      emb
        .baseEmbed()
        .setTitle('📊 Status Panel Informasi Stock')
        .setDescription(
          exists
            ? 'Panel stock **aktif** dan siap diperbarui otomatis.'
            : 'Panel stock **belum terpasang** di channel ini. ' +
                'Jalankan `/stockpanel pasang` untuk memasangnya.'
        )
        .addFields(
          {
            name: '📍 Channel',
            value: `<#${channelId}>\n_${source}_`,
            inline: true,
          },
          {
            name: '📌 Pesan',
            value: exists ? `Ada${pinned ? ' • ter-pin' : ' • belum di-pin'}` : 'Belum ada',
            inline: true,
          },
          {
            name: '📦 Produk',
            value: `${products.length} produk • ${ready} tersedia`,
            inline: true,
          },
          {
            name: '🔗 Link Group',
            value: links.length ? `${links.length} link` : 'Belum ada',
            inline: true,
          },
          {
            name: '🔗 Buka Panel',
            value: messageUrl ? `[Klik di sini](${messageUrl})` : '—',
            inline: true,
          },
          {
            name: '🛠️ Perintah Cepat',
            value:
              '`/stockpanel pasang` — pasang / perbarui panel\n' +
              '`/stockpanel lihat` — lihat tampilan panel\n' +
              '`/setupstock` — alternatif setup panel (opsi sama)',
            inline: false,
          }
        )
        .setFooter({ text: `Iky Store • ${config.brand?.name || 'Panel Stock'}` }),
    ],
  });
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('stockpanel')
    .setDescription('Panel informasi stock Iky Store')
    .addSubcommand((s) =>
      s
        .setName('pasang')
        .setDescription('Pasang / perbarui panel informasi stock (khusus admin)')
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Channel panel (default: channel ini / channel tersimpan)')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false)
        )
        .addBooleanOption((o) =>
          o.setName('pin').setDescription('Pin panel (default: ya)').setRequired(false)
        )
        .addBooleanOption((o) =>
          o
            .setName('baru')
            .setDescription('Kirim pesan baru dan hapus panel lama')
            .setRequired(false)
        )
    )
    .addSubcommand((s) =>
      s
        .setName('lihat')
        .setDescription('Tampilkan panel informasi stock saat ini')
        .addBooleanOption((o) =>
          o
            .setName('publik')
            .setDescription('Tampilkan ke channel, bukan hanya untukmu (default: tidak)')
            .setRequired(false)
        )
    )
    .addSubcommand((s) =>
      s.setName('status').setDescription('Cek status panel informasi stock (khusus admin)')
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    // --- Lihat panel (semua member) ------------------------------------------
    if (sub === 'lihat') {
      const publik = interaction.options.getBoolean('publik') === true;
      const products = db.getProducts();
      const rates = db.getRates();
      const links = stockHandler.getGroupLinks();

      await interaction.reply({
        embeds: [emb.buildStockEmbed(products, rates, links)],
        components: emb.buildStockComponents(products, links),
        ephemeral: !publik,
      });
      return;
    }

    // --- Subcommand admin -----------------------------------------------------
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    if (!interaction.guild) {
      await interaction.reply({
        content: '❌ Command ini hanya bisa dipakai di dalam server.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    // --- Cek status panel -----------------------------------------------------
    if (sub === 'status') {
      await showStatus(interaction);
      return;
    }

    // --- Pasang / perbarui panel ---------------------------------------------
    const channelOpt = interaction.options.getChannel('channel');
    if (channelOpt && !channelOpt.isTextBased?.()) {
      await interaction.editReply({ content: '❌ Channel yang dipilih bukan channel teks.' });
      return;
    }

    const shouldPin = interaction.options.getBoolean('pin') !== false;
    const sendNew = interaction.options.getBoolean('baru') === true;
    const channelId = channelOpt?.id || interaction.channelId || null;

    const result = await stockHandler.installStockPanel(interaction.client, {
      channelId,
      pin: shouldPin,
      sendNew,
    });

    if (!result.ok) {
      await interaction.editReply({ content: `❌ ${result.reason}` });
      return;
    }

    const links = stockHandler.getGroupLinks();
    const products = db.getProducts();
    const messageUrl =
      result.message?.id && result.channelId
        ? `https://discord.com/channels/${interaction.guildId}/${result.channelId}/${result.message.id}`
        : null;

    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('✅ Panel Informasi Stock Siap')
          .setDescription(
            `Panel stock sudah dipasang di <#${result.channelId}>.\n` +
              'Panel ini **live**: perubahan stock, harga, dan link group otomatis ' +
              'memperbarui pesan yang sama — tidak perlu memasang ulang.'
          )
          .addFields(
            { name: '📍 Channel', value: `<#${result.channelId}>`, inline: true },
            { name: '📌 Pin', value: result.pinned ? 'Ya' : 'Tidak', inline: true },
            { name: '📦 Produk', value: `${products.length} produk`, inline: true },
            {
              name: '🔗 Link Group',
              value: links.length ? `${links.length} link` : 'Belum ada',
              inline: true,
            },
            {
              name: '🔗 Buka Panel',
              value: messageUrl ? `[Klik di sini](${messageUrl})` : '—',
              inline: true,
            },
            {
              name: '💡 Catatan',
              value:
                'Gunakan `/stockpanel lihat` untuk melihat panel kapan saja, dan ' +
                '`/setstock`, `/setjumlah`, `/setrate`, `/setgroup` untuk mengubah isinya.',
              inline: false,
            }
          )
          .setFooter({ text: 'Iky Store • Panel Stock' }),
      ],
    });
  },

};
