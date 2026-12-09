'use strict';

/**
 * commands/admin/setstockrole.js
 * -----------------------------------------------------------------------------
 * Fitur 9 — Atur role yang di-tag saat pengumuman stock (khusus admin).
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setstockrole')
    .setDescription('Atur role yang di-tag saat stock tersedia (khusus admin)')
    .addRoleOption((o) =>
      o.setName('role').setDescription('Role yang akan di-tag').setRequired(true)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const role = interaction.options.getRole('role');
    db.setSetting('stock_role', role.id);

    await interaction.reply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('✅ Role Pengumuman Stock Diatur')
          .setDescription(`Pengumuman stock akan men-tag ${role}.`),
      ],
      ephemeral: true,
    });
  },
};
