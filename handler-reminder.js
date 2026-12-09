'use strict';

/**
 * handlers/reminderHandler.js
 * -----------------------------------------------------------------------------
 * Fitur 1 — Reminder stock.
 * Menyimpan preferensi member (tombol 🔔) dan mengirim DM saat stock kembali
 * tersedia.
 */

const config = require('./config.json');
const db = require('./util-database');
const { baseEmbed, PRODUCT_LABELS, formatStockAmount } = require('./util-embed');

/**
 * Toggle reminder untuk sebuah produk (dipicu tombol 🔔).
 * @param {import('discord.js').ButtonInteraction} interaction
 */
async function toggle(interaction) {
  const type = interaction.customId.split(':')[2];
  const label = PRODUCT_LABELS[type] || type;

  if (!db.getProduct(type)) {
    await interaction.reply({ content: '❌ Produk tidak dikenal.', ephemeral: true });
    return;
  }

  const active = db.toggleReminder(interaction.user.id, type);

  await interaction.reply({
    content: active
      ? `🔔 Berhasil! Kamu akan **diingatkan lewat DM** saat **${label}** kembali tersedia.`
      : `🔕 Reminder untuk **${label}** telah dimatikan.`,
    ephemeral: true,
  });
}

/**
 * Kirim DM ke semua member yang mengaktifkan reminder untuk produk ini.
 * @param {import('discord.js').Client} client
 * @param {{type:string,name:string}} product
 * @returns {Promise<number>} jumlah DM terkirim
 */
async function notifyProductRestock(client, product) {
  const subscribers = db.getRemindersByType(product.type);
  let sent = 0;

  for (const sub of subscribers) {
    try {
      const user = await client.users.fetch(sub.user_id);
      const stok = formatStockAmount(product.stock_amount);
      const embed = baseEmbed()
        .setTitle('🔔 STOCK KEMBALI TERSEDIA!')
        .setDescription(
          `**${product.name}** kini tersedia kembali di **Iky Store**!\n\n` +
            (stok ? `💰 Jumlah tersedia: **${stok}**\n\n` : '') +
            `🛒 Segera buka ticket di <#${config.channels.belanja}> sebelum kehabisan.`
        )
        .setTimestamp(new Date());
      await user.send({ embeds: [embed] });
      sent++;
    } catch (err) {
      // DM mungkin ditutup oleh user; abaikan.
      console.warn(`[reminder] Gagal kirim DM ke ${sub.user_id}: ${err.message}`);
    }
  }
  return sent;
}

module.exports = { toggle, notifyProductRestock };
