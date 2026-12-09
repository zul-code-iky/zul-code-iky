'use strict';

/**
 * events/interactionCreate.js
 * -----------------------------------------------------------------------------
 * Router semua interaksi: slash command, tombol, dan modal submit.
 *
 * CATATAN: semua handler harus di-`await`. `return handler(...)` di dalam
 * `try` TIDAK menangkap rejection handler (promise diadopsi setelah blok try
 * selesai), sehingga error bisa lolos sebagai uncaughtException dan membuat
 * bot restart tanpa perlu.
 */

const ticketHandler = require('./handler-ticket');
const reminderHandler = require('./handler-reminder');
const ratingHandler = require('./handler-rating');
const { isHarmlessInteractionError } = require('./util-error');

module.exports = {
  name: 'interactionCreate',
  async execute(interaction, client) {
    try {
      // --- Slash command ---
      if (interaction.isChatInputCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (!command) return;
        await command.execute(interaction, client);
        return;
      }

      // --- Tombol ---
      if (interaction.isButton()) {
        const id = interaction.customId;
        if (id.startsWith('ticket:open:')) {
          await ticketHandler.openTicket(client, interaction, id.split(':')[2]);
        } else if (id.startsWith('ticket:form:')) {
          await ticketHandler.showForm(interaction);
        } else if (id.startsWith('ticket:confirm:')) {
          await ticketHandler.handleConfirm(interaction, client);
        } else if (id.startsWith('ticket:cancel:')) {
          await ticketHandler.handleCancel(interaction);
        } else if (id.startsWith('ticket:claim')) {
          await ticketHandler.handleClaim(interaction);
        } else if (id.startsWith('ticket:requestclose')) {
          await ticketHandler.handleRequestClose(interaction);
        } else if (id.startsWith('ticket:close')) {
          await ticketHandler.closeTicket(client, interaction);
        } else if (id.startsWith('reminder:toggle:')) {
          await reminderHandler.toggle(interaction);
        } else if (id.startsWith('rating:star:')) {
          await ratingHandler.handleStarButton(interaction);
        }
        return;
      }

      // --- Modal submit ---
      if (interaction.isModalSubmit()) {
        const id = interaction.customId;
        if (id.startsWith('ticket:modal:')) {
          await ticketHandler.handleModalSubmit(interaction, client);
        } else if (id.startsWith('rating:modal:')) {
          await ratingHandler.handleFeedbackModal(interaction, client);
        }
      }
    } catch (err) {
      // Interaksi kedaluwarsa / sudah dijawab: tidak bisa dibalas lagi.
      // Ini normal saat bot restart atau jaringan lambat — jangan restart bot.
      if (isHarmlessInteractionError(err)) {
        console.warn(
          `[interactionCreate] Interaksi ${interaction?.customId || interaction?.commandName || '?'} ` +
            `kedaluwarsa (${err.code ?? err.rawError?.code}), diabaikan.`
        );
        return;
      }

      console.error('[interactionCreate] Error:', err);
      const payload = { content: '❌ Terjadi kesalahan saat memproses interaksi.', ephemeral: true };
      try {
        if (interaction?.isRepliable?.()) {
          if (interaction.replied || interaction.deferred) await interaction.followUp(payload);
          else await interaction.reply(payload);
        }
      } catch {
        /* abaikan: token mungkin juga sudah mati */
      }
    }
  },
};
