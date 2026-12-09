'use strict';

/**
 * handlers/ratingHandler.js
 * -----------------------------------------------------------------------------
 * Fitur 7 & 8 — Rating otomatis setelah ticket selesai + posting rating.
 */

const {
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
} = require('discord.js');

const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');

/**
 * Kirim DM permintaan rating ke member setelah ticket ditutup.
 * @param {import('discord.js').Client} client
 * @param {object} ticket
 * @param {string} productName
 * @returns {Promise<boolean>}
 */
async function sendRatingRequest(client, ticket, productName) {
  try {
    const user = await client.users.fetch(ticket.user_id);
    await user.send({
      embeds: [emb.buildRatingRequestEmbed(productName)],
      components: emb.buildRatingComponents(ticket.id),
    });
    return true;
  } catch (err) {
    console.warn(`[rating] Gagal kirim DM rating ke ${ticket.user_id}: ${err.message}`);
    return false;
  }
}

/**
 * Handler tombol bintang (1-5) di DM -> buka modal feedback.
 * @param {import('discord.js').ButtonInteraction} interaction
 */
async function handleStarButton(interaction) {
  const [, , ticketId, starsStr] = interaction.customId.split(':');
  const stars = Number(starsStr);

  const existing = db.getRatingByTicket(Number(ticketId));
  if (existing) {
    await interaction.reply({
      content: '✅ Kamu sudah memberikan rating untuk pesanan ini. Terima kasih! 🙏',
      ephemeral: true,
    });
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(`rating:modal:${ticketId}:${stars}`)
    .setTitle(`Beri Rating ${stars} Bintang`);

  const feedback = new TextInputBuilder()
    .setCustomId('feedback')
    .setLabel('Feedback (opsional)')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(500)
    .setPlaceholder('Ceritakan pengalaman belanjamu di Iky Store...');

  modal.addComponents(new ActionRowBuilder().addComponents(feedback));
  await interaction.showModal(modal);
}

/**
 * Handler submit modal feedback -> simpan rating + posting ke channel rating.
 * @param {import('discord.js').ModalSubmitInteraction} interaction
 * @param {import('discord.js').Client} client
 */
async function handleFeedbackModal(interaction, client) {
  const [, , ticketId, starsStr] = interaction.customId.split(':');
  const ticket = db.getTicket(Number(ticketId));

  if (!ticket) {
    await interaction.reply({ content: '❌ Data ticket tidak ditemukan.', ephemeral: true });
    return;
  }
  if (db.getRatingByTicket(ticket.id)) {
    await interaction.reply({ content: '✅ Rating sudah pernah dikirim.', ephemeral: true });
    return;
  }

  const stars = Number(starsStr);
  const feedback = (interaction.fields.getTextInputValue('feedback') || '').trim() || null;

  db.addRating({
    ticket_id: ticket.id,
    user_id: ticket.user_id,
    stars,
    feedback,
  });

  // Fitur 8: posting embed rating ke channel #rating / #vouch.
  const productName = emb.PRODUCT_LABELS[ticket.product_type] || ticket.product_type;
  const channel = await client.channels.fetch(config.channels.rating).catch(() => null);
  if (channel) {
    await channel
      .send({
        embeds: [
          emb.buildRatingPostEmbed({
            memberTag: `<@${ticket.user_id}>`,
            stars,
            feedback,
            productName,
            date: new Date(),
          }),
        ],
      })
      .catch((e) => console.error('[rating] Gagal posting rating:', e.message));
  }

  await interaction.reply({
    content: `🙏 Terima kasih! Rating **${stars} bintang** kamu sudah terkirim.`,
    ephemeral: true,
  });
}

module.exports = { sendRatingRequest, handleStarButton, handleFeedbackModal };
