'use strict';

/**
 * cmd-settier.js
 * -----------------------------------------------------------------------------
 * Hubungkan level pembelian (100K … 500JT) ke role Discord tertentu.
 * Diperlukan bila nama role di server berbeda dari label tier. Binding
 * disimpan di database (settings) sehingga tidak perlu mengedit config.json.
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const { TIERS } = require('./util-role-tier');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('settier')
    .setDescription('Hubungkan level pembelian ke role Discord (khusus admin)')
    .addStringOption((o) =>
      o
        .setName('level')
        .setDescription('Level pembelian')
        .setRequired(true)
        .addChoices(
          ...TIERS.map((t) => ({ name: `${t.label} (min. ${emb.formatIDR(t.minAmount)})`, value: String(t.minAmount) }))
        )
    )
    .addRoleOption((o) =>
      o.setName('role').setDescription('Role Discord untuk level ini').setRequired(true)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const minAmount = Number(interaction.options.getString('level'));
    const role = interaction.options.getRole('role');
    const tier = TIERS.find((t) => Number(t.minAmount) === minAmount);

    if (!tier) {
      await interaction.reply({ content: '❌ Level pembelian tidak dikenal.', ephemeral: true });
      return;
    }
    if (!role || role.id === interaction.guild.id) {
      await interaction.reply({ content: '❌ Role @everyone tidak bisa dipakai.', ephemeral: true });
      return;
    }

    db.setSetting(`tier_role:${minAmount}`, role.id);

    const me = interaction.guild.members.me;
    const hierarchyWarning =
      me && role.position >= me.roles.highest.position
        ? '\n\n⚠️ **Posisi role ini di atas role bot.** Pindahkan role bot ke atas role tersebut agar bisa memberi role otomatis.'
        : '';

    await interaction.reply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('✅ Level Pembelian Diatur')
          .setDescription(
            `Level **${tier.label}** (min. ${emb.formatIDR(tier.minAmount)}) sekarang memakai role ${role}.` +
              hierarchyWarning
          ),
      ],
      ephemeral: true,
    });
  },
};
