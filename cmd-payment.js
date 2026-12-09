'use strict';

/**
 * commands/admin/payment.js
 * -----------------------------------------------------------------------------
 * Fitur 3 — Command informasi payment admin (khusus di dalam ticket / admin).
 * /payment add | update | delete | list
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');

function isImageAttachment(att) {
  if (!att) return false;
  const ct = String(att.contentType || '').toLowerCase();
  if (ct.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif)$/i.test(String(att.name || att.url || ''));
}

function buildPaymentEmbed(title, payment) {
  const nomor = payment.number && payment.number !== '-' ? `Nomor: \`${payment.number}\`\n` : '';
  const embed = emb
    .baseEmbed()
    .setTitle(title)
    .setDescription(
      `**#${payment.id} — ${payment.method}**\n` +
        nomor +
        `Atas Nama: **${payment.holder_name}**\n` +
        `QRIS: ${payment.qris_url ? '✅ Ada gambar' : '-'}`
    );
  if (payment.qris_url) embed.setImage(payment.qris_url);
  return embed;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('payment')
    .setDescription('Kelola metode pembayaran Iky Store (khusus admin)')
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('Tambah metode pembayaran')
        .addStringOption((o) => o.setName('metode').setDescription('Nama metode, mis. DANA / BCA / QRIS').setRequired(true))
        .addStringOption((o) => o.setName('nama').setDescription('Nama pemilik rekening').setRequired(true))
        .addStringOption((o) => o.setName('nomor').setDescription('Nomor tujuan / rekening (opsional, kosongkan untuk QRIS)').setRequired(false))
        .addStringOption((o) => o.setName('instruksi').setDescription('Catatan/instruksi tambahan').setRequired(false))
        .addAttachmentOption((o) => o.setName('qris').setDescription('Gambar QRIS (opsional)').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('update')
        .setDescription('Ubah data metode pembayaran')
        .addIntegerOption((o) => o.setName('id').setDescription('ID metode pembayaran').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('field')
            .setDescription('Field yang diubah')
            .setRequired(true)
            .addChoices(
              { name: 'metode', value: 'method' },
              { name: 'nomor', value: 'number' },
              { name: 'nama', value: 'holder_name' },
              { name: 'instruksi', value: 'instructions' },
              { name: 'aktif', value: 'active' },
              { name: 'qris_url', value: 'qris_url' }
            )
        )
        .addStringOption((o) => o.setName('nilai').setDescription('Nilai baru (untuk qris_url bisa kosongkan dengan "-")').setRequired(false))
        .addAttachmentOption((o) => o.setName('qris').setDescription('Gambar QRIS baru (untuk field qris_url)').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('delete')
        .setDescription('Hapus metode pembayaran')
        .addIntegerOption((o) => o.setName('id').setDescription('ID metode pembayaran').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('Tampilkan semua metode pembayaran')),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const sub = interaction.options.getSubcommand();

    try {
      if (sub === 'add') {
        const qris = interaction.options.getAttachment('qris');
        if (qris && !isImageAttachment(qris)) {
          await interaction.reply({
            content: '❌ File QRIS harus berupa gambar (png/jpg/webp/gif).',
            ephemeral: true,
          });
          return;
        }

        const payment = db.addPayment({
          method: interaction.options.getString('metode', true),
          number: interaction.options.getString('nomor') || '-',
          holder_name: interaction.options.getString('nama', true),
          instructions: interaction.options.getString('instruksi'),
          qris_url: qris ? qris.url : null,
        });
        await interaction.reply({
          embeds: [buildPaymentEmbed('✅ Metode Pembayaran Ditambahkan', payment)],
          ephemeral: true,
        });
        return;
      }

      if (sub === 'update') {
        const id = interaction.options.getInteger('id', true);
        const field = interaction.options.getString('field', true);
        const value = interaction.options.getString('nilai');
        const qris = interaction.options.getAttachment('qris');

        if (!db.getPayment(id)) {
          await interaction.reply({ content: `❌ Metode pembayaran #${id} tidak ditemukan.`, ephemeral: true });
          return;
        }

        let parsed = value;
        if (field === 'active') {
          if (value == null) {
            await interaction.reply({ content: '❌ Isi `nilai` dengan ya/tidak untuk field aktif.', ephemeral: true });
            return;
          }
          parsed = ['true', '1', 'ya', 'aktif'].includes(String(value).toLowerCase());
        } else if (field === 'qris_url') {
          if (qris) {
            if (!isImageAttachment(qris)) {
              await interaction.reply({ content: '❌ File QRIS harus berupa gambar (png/jpg/webp/gif).', ephemeral: true });
              return;
            }
            parsed = qris.url;
          } else {
            parsed = value == null || String(value).trim() === '-' ? '' : String(value).trim();
          }
        } else {
          if (value == null || !String(value).trim()) {
            await interaction.reply({ content: '❌ Isi `nilai` untuk field ini.', ephemeral: true });
            return;
          }
          parsed = String(value).trim();
        }

        const updated = db.updatePayment(id, field, parsed);
        await interaction.reply({
          embeds: [buildPaymentEmbed('✅ Metode Pembayaran Diperbarui', updated)],
          ephemeral: true,
        });
        return;
      }

      if (sub === 'delete') {
        const id = interaction.options.getInteger('id');
        const ok = db.deletePayment(id);
        await interaction.reply({
          content: ok ? `🗑️ Metode pembayaran #${id} dihapus.` : `❌ Metode pembayaran #${id} tidak ditemukan.`,
          ephemeral: true,
        });
        return;
      }

      if (sub === 'list') {
        const payments = db.listPayments(false);
        await interaction.reply({ embeds: emb.buildPaymentListEmbeds(payments), ephemeral: true });
        return;
      }
    } catch (err) {
      console.error('[payment] Error:', err);
      const payload = { content: `❌ Terjadi kesalahan: ${err.message}`, ephemeral: true };
      if (interaction.replied || interaction.deferred) await interaction.followUp(payload);
      else await interaction.reply(payload);
    }
  },
};
