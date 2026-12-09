'use strict';

/**
 * cmd-syncrole.js
 * -----------------------------------------------------------------------------
 * Sinkronkan role level pembelian secara manual (khusus admin).
 * Tanpa opsi member: semua member yang punya riwayat pembelian.
 * Dengan opsi member: hanya member tersebut.
 */

const { SlashCommandBuilder } = require('discord.js');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const roleTier = require('./util-role-tier');

/** Ringkas daftar tier menjadi teks. */
function tierList(items) {
  return items.map((t) => `**${t.label}**`).join(', ');
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('syncrole')
    .setDescription('Sinkronkan role level pembelian member (khusus admin)')
    .addUserOption((o) =>
      o
        .setName('member')
        .setDescription('Member tertentu (kosongkan untuk semua member dengan pembelian)')
        .setRequired(false)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    const target = interaction.options.getUser('member');

    // --- Satu member ---------------------------------------------------------
    if (target) {
      const res = await roleTier.applyPurchaseRoles({ guild, userId: target.id, notify: false });

      if (!res.member) {
        await interaction.editReply({
          content: `❌ <@${target.id}> bukan member server ini (atau sudah keluar).`,
        });
        return;
      }

      const lines = [
        `👤 Member: <@${target.id}>`,
        `💰 Total pembelian: **${res.totalFormatted}** dari ${emb.formatNumber(res.count)} transaksi`,
        `🏅 Level dicapai: ${res.reached.length ? tierList(res.reached) : '-'}`,
      ];
      if (res.added.length) lines.push(`✅ Role ditambahkan: ${tierList(res.added.map((x) => x.tier))}`);
      if (res.existing.length) lines.push(`ℹ️ Sudah punya: ${tierList(res.existing.map((x) => x.tier))}`);
      if (res.missing.length) lines.push(`⚠️ Role belum terpetakan: ${tierList(res.missing)}`);
      if (res.blocked.length) {
        lines.push(
          `❌ Gagal diberi: ${res.blocked.map((x) => `${x.tier.label} (${x.reason})`).join(', ')}`
        );
      }

      await interaction.editReply({
        embeds: [emb.baseEmbed().setTitle('🔄 Sinkronisasi Role').setDescription(lines.join('\n'))],
      });
      return;
    }

    // --- Semua member --------------------------------------------------------
    const stats = await roleTier.syncAllPurchaseRoles(guild);
    const mapping = roleTier.getTierMappingStatus(guild);
    const missing = mapping.filter((m) => !m.ok).map((m) => m.label);

    const lines = [
      `👥 Member dicek: **${emb.formatNumber(stats.checked)}**`,
      `✅ Role baru ditambahkan: **${emb.formatNumber(stats.added)}**`,
      stats.blocked ? `❌ Gagal (hierarki/izin): **${emb.formatNumber(stats.blocked)}**` : '❌ Gagal: 0',
      stats.skipped ? `⏭️ Dilewati (bukan member): **${emb.formatNumber(stats.skipped)}**` : null,
      '',
      missing.length
        ? `⚠️ **Role belum terpetakan:** ${missing.join(', ')}\n` +
          'Gunakan `/settier <level> <role>` untuk menghubungkannya.'
        : '✅ Semua 11 level sudah terpetakan ke role Discord.',
    ].filter(Boolean);

    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('🔄 Sinkronisasi Role Pembelian')
          .setDescription(lines.join('\n')),
      ],
    });
  },
};
