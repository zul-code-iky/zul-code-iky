'use strict';

/**
 * commands/admin/setstock.js
 * -----------------------------------------------------------------------------
 * Fitur 1 & 9 — Ubah status stock produk (khusus admin).
 * Saat status menjadi TERSEDIA, bot mengirim pengumuman tag role + DM reminder.
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const stockHandler = require('./handler-stock');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setstock')
    .setDescription('Ubah status stock produk (khusus admin)')
    .addStringOption((o) =>
      o
        .setName('type')
        .setDescription('Tipe produk')
        .setRequired(true)
        .addChoices(
          { name: 'Robux via Username', value: 'username' },
          { name: 'Group Payout', value: 'group' },
          { name: 'Item Gift In-Game', value: 'item' },
          { name: 'Gamepass', value: 'gamepass' }
        )
    )
    .addStringOption((o) =>
      o
        .setName('status')
        .setDescription('Status ketersediaan')
        .setRequired(true)
        .addChoices({ name: '✅ TERSEDIA', value: 'TERSEDIA' }, { name: '❌ HABIS', value: 'HABIS' })
    )
    .addIntegerOption((o) =>
      o
        .setName('jumlah')
        .setDescription('Jumlah Robux tersedia (contoh: 10000) — kosongkan bila tidak diubah')
        .setRequired(false)
        .setMinValue(0)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const type = interaction.options.getString('type');
    const status = interaction.options.getString('status');
    const jumlah = interaction.options.getInteger('jumlah');

    await interaction.deferReply({ ephemeral: true });

    const product = db.setStock(type, status, jumlah);
    await stockHandler.handleStockChange(interaction.client, type, status);

    const stokTxt = emb.formatStockAmount(product?.stock_amount) || 'belum diatur';
    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('✅ Status Stock Diperbarui')
          .setDescription(
            `**${product.name}** sekarang berstatus **${status === 'TERSEDIA' ? '✅ TERSEDIA' : '❌ HABIS'}**.\n` +
              `Jumlah stok tercatat: **${stokTxt}**.\n` +
              (status === 'TERSEDIA' ? 'Pengumuman & reminder telah dikirim otomatis.' : 'Embed stock telah diperbarui.')
          ),
      ],
    });
  },
};
