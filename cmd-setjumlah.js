'use strict';

/**
 * cmd-setjumlah.js
 * -----------------------------------------------------------------------------
 * Fitur 1 — Atur jumlah stok/Robux tersedia per produk (khusus admin).
 * Hanya memperbarui angka stok + embed #informasi-stock, TANPA pengumuman
 * (untuk pengumuman restock + DM reminder, gunakan /setstock ... TERSEDIA).
 * Jika jumlah diisi 0, status otomatis diubah menjadi HABIS.
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const stockHandler = require('./handler-stock');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setjumlah')
    .setDescription('Atur jumlah stok/Robux tersedia produk (khusus admin)')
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
    .addIntegerOption((o) =>
      o
        .setName('jumlah')
        .setDescription('Jumlah Robux tersedia (contoh: 10000)')
        .setRequired(true)
        .setMinValue(0)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const type = interaction.options.getString('type');
    const jumlah = interaction.options.getInteger('jumlah');

    await interaction.deferReply({ ephemeral: true });

    db.setStockAmount(type, jumlah);
    let product = db.getProduct(type);

    // Stok 0 → status otomatis HABIS (tanpa pengumuman).
    let autoHabis = false;
    if (jumlah === 0 && product.stock_status !== 'HABIS') {
      product = db.setStock(type, 'HABIS');
      autoHabis = true;
    }

    // Perbarui embed #informasi-stock.
    await stockHandler.refreshStockMessage(interaction.client);

    const stokTxt = emb.formatStockAmount(jumlah) || 'R$ 0';

    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('💰 Jumlah Stok Diperbarui')
          .setDescription(
            `**${product.name}** sekarang tercatat: **${stokTxt}**.\n` +
              (autoHabis
                ? '⚠️ Karena jumlahnya 0, status otomatis diubah menjadi **❌ HABIS**.\n'
                : '') +
              'Embed #informasi-stock sudah diperbarui.\n' +
              '💡 Untuk mengumumkan restock (tag role + DM reminder), gunakan `/setstock ... TERSEDIA`.'
          ),
      ],
    });
  },
};
