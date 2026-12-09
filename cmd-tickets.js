'use strict';

/**
 * cmd-tickets.js
 * -----------------------------------------------------------------------------
 * Fitur ticketing — Command admin: lihat daftar semua ticket yang masih
 * terbuka (status, buyer, siapa yang handle, link channel).
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('tickets')
    .setDescription('Lihat semua ticket yang masih terbuka (khusus admin)'),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const tickets = db.getOpenTickets();
    const closed = db.getClosedTicketCount();

    await interaction.reply({
      embeds: [emb.buildTicketsListEmbed(tickets, closed)],
      ephemeral: true,
    });
  },
};
