'use strict';

/**
 * commands/admin/setrate.js
 * -----------------------------------------------------------------------------
 * Fitur 10 — Atur rate harga Robux per tipe (khusus admin).
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const stockHandler = require('./handler-stock');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setrate')
    .setDescription('Atur harga per Robux untuk tiap tipe (khusus admin)')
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
    .addNumberOption((o) =>
      o.setName('harga').setDescription('Harga per 1 Robux dalam IDR (mis. 15)').setRequired(true).setMinValue(1)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const type = interaction.options.getString('type');
    const harga = interaction.options.getNumber('harga');

    await interaction.deferReply({ ephemeral: true });

    const rate = db.setRate(type, harga);
    // Perbarui embed stock agar harga terbaru langsung tampil.
    await stockHandler.refreshStockMessage(interaction.client);

    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('✅ Rate Diperbarui')
          .setDescription(`**${rate.label}** sekarang **${emb.formatIDR(harga)} / Robux**.`),
      ],
    });
  },
};
