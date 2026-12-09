'use strict';

/**
 * cmd-rating.js
 * -----------------------------------------------------------------------------
 * Fitur rating manual — command /rating (khusus admin).
 * Admin dapat memberi rating bintang kepada member tanpa harus menunggu
 * ticket ditutup. Rating disimpan ke database (dengan penanda admin_id) dan
 * langsung diposting ke channel #rating.
 */

const { SlashCommandBuilder } = require('discord.js');
const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rating')
    .setDescription('Beri rating manual kepada member (khusus admin)')
    .addUserOption((o) =>
      o.setName('member').setDescription('Member yang diberi rating').setRequired(true)
    )
    .addIntegerOption((o) =>
      o
        .setName('bintang')
        .setDescription('Jumlah bintang 1–5')
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(5)
    )
    .addStringOption((o) =>
      o
        .setName('produk')
        .setDescription('Produk terkait (opsional)')
        .setRequired(false)
        .addChoices(
          { name: 'Robux via Username', value: 'username' },
          { name: 'Group Payout', value: 'group' },
          { name: 'Item Gift In-Game', value: 'item' },
          { name: 'Gamepass', value: 'gamepass' }
        )
    )
    .addStringOption((o) =>
      o
        .setName('feedback')
        .setDescription('Catatan / feedback (opsional, maks. 500 karakter)')
        .setRequired(false)
        .setMaxLength(500)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const targetUser = interaction.options.getUser('member');
    const stars = interaction.options.getInteger('bintang');
    const productType = interaction.options.getString('produk');
    const feedback = (interaction.options.getString('feedback') || '').trim() || null;

    if (targetUser.bot) {
      await interaction.reply({ content: '❌ Bot tidak bisa diberi rating.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const adminId = interaction.user.id;
    const rating = db.addManualRating({
      user_id: targetUser.id,
      stars,
      feedback,
      admin_id: adminId,
    });

    // Posting ke channel #rating (opsional — rating tetap tersimpan bila gagal).
    const productName = productType ? emb.PRODUCT_LABELS[productType] || productType : '-';
    let posted = false;
    try {
      const channel = await interaction.client.channels
        .fetch(config.channels.rating)
        .catch(() => null);
      if (channel) {
        await channel.send({
          embeds: [
            emb.buildRatingPostEmbed({
              memberTag: `<@${targetUser.id}>`,
              stars,
              feedback,
              productName,
              date: new Date(),
              adminTag: `<@${adminId}>`,
            }),
          ],
        });
        posted = true;
      }
    } catch (err) {
      console.warn('[rating] Gagal posting rating manual:', err.message);
    }

    const avg = db.getAverageRating();
    const avgTxt = avg.count
      ? `${Number(avg.average).toFixed(1)} / 5 dari ${emb.formatNumber(avg.count)} rating`
      : 'belum ada rating';

    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('⭐ Rating Manual Diberikan')
          .setDescription(
            `**${targetUser.tag || targetUser.username}** mendapat rating **${starsText(stars)} (${stars}/5)**.\n` +
              (productName !== '-' ? `📦 Produk: **${productName}**\n` : '') +
              (feedback ? `💬 Feedback: "${feedback}"\n` : '') +
              `\n🆔 ID Rating: **#${rating.id}**\n` +
              `📊 Rata-rata toko: **${avgTxt}**\n` +
              (posted
                ? '✅ Rating sudah diposting ke <#' + config.channels.rating + '>.'
                : '⚠️ Rating tersimpan, tetapi gagal diposting ke channel #rating.')
          ),
      ],
    });
  },
};

/** Emoji bintang 1–5. */
function starsText(n) {
  const filled = Math.max(0, Math.min(5, Number(n) || 0));
  return '⭐'.repeat(filled) + '☆'.repeat(5 - filled);
}
