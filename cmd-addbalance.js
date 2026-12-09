'use strict';

/**
 * cmd-addbalance.js
 * -----------------------------------------------------------------------------
 * Tambah / kurangi saldo pembelian member secara manual (khusus admin).
 * Saldo manual ikut dihitung pada total pembelian, sehingga auto role level
 * langsung disinkronkan setelah command dijalankan.
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const roleTier = require('./util-role-tier');
const leaderboard = require('./handler-leaderboard');

/** Format nominal dengan tanda + / −. */
function signedIDR(value) {
  const n = Math.round(Number(value) || 0);
  return `${n < 0 ? '−' : '+'}${emb.formatIDR(Math.abs(n))}`;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('addbalance')
    .setDescription('Tambah / kurangi saldo pembelian member untuk auto role (khusus admin)')
    .addUserOption((o) =>
      o.setName('member').setDescription('Member yang saldonya diubah').setRequired(true)
    )
    .addIntegerOption((o) =>
      o
        .setName('jumlah')
        .setDescription('Nominal Rupiah (boleh negatif untuk mengurangi)')
        .setRequired(true)
    )
    .addStringOption((o) =>
      o
        .setName('catatan')
        .setDescription('Catatan alasan perubahan (opsional)')
        .setMaxLength(200)
        .setRequired(false)
    )
    .addBooleanOption((o) =>
      o
        .setName('notifikasi')
        .setDescription('Kirim DM ke member bila mendapat role baru (default: tidak)')
        .setRequired(false)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    if (!interaction.guild) {
      await interaction.reply({
        content: '❌ Command ini hanya bisa dipakai di dalam server.',
        ephemeral: true,
      });
      return;
    }

    const user = interaction.options.getUser('member', true);
    const amount = interaction.options.getInteger('jumlah', true);
    const note = interaction.options.getString('catatan');
    const notify = interaction.options.getBoolean('notifikasi') === true;

    if (user.bot) {
      await interaction.reply({
        content: '❌ Saldo tidak bisa ditambahkan ke akun bot.',
        ephemeral: true,
      });
      return;
    }

    if (!Number.isFinite(amount) || amount === 0) {
      await interaction.reply({
        content: '❌ Jumlah tidak boleh 0. Isi nominal positif untuk menambah atau negatif untuk mengurangi.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const member =
      interaction.guild.members.cache.get(user.id) ||
      (await interaction.guild.members.fetch(user.id).catch(() => null));

    if (!member) {
      await interaction.editReply({
        content: `❌ <@${user.id}> bukan member server ini, jadi role tidak bisa diberikan.\n` +
          'Minta member join dulu, lalu jalankan command ini lagi.',
      });
      return;
    }

    db.addBalanceAdjustment({
      user_id: user.id,
      amount,
      note,
      admin_id: interaction.user.id,
    });

    let result = null;
    try {
      result = await roleTier.applyPurchaseRoles({
        guild: interaction.guild,
        userId: user.id,
        notify,
      });
    } catch (e) {
      console.error('[addbalance] Gagal sinkron role:', e);
    }

    // Perbarui leaderboard karena total nominal berubah.
    try {
      await leaderboard.refreshLeaderboardMessage(interaction.client);
    } catch (e) {
      console.warn('[leaderboard] Gagal refresh setelah addbalance:', e.message);
    }

    const spent = db.getTotalSpentByUser(user.id);

    const embed = emb
      .baseEmbed()
      .setTitle(amount > 0 ? '💰 Saldo Pembelian Ditambahkan' : '💸 Saldo Pembelian Dikurangi')
      .setDescription(
        `Member: <@${user.id}>\n` +
          `Perubahan: **${signedIDR(amount)}**\n` +
          `Total pembelian sekarang: **${emb.formatIDR(spent.total)}**\n` +
          '_Role yang sudah dimiliki tidak dilepas otomatis._'
      )
      .addFields(
        { name: '🧾 Dari Ticket', value: emb.formatIDR(spent.ticketTotal), inline: true },
        { name: '🛠️ Saldo Manual', value: emb.formatIDR(spent.manualTotal), inline: true },
        {
          name: '🎖️ Level Tercapai',
          value: result?.reached?.length
            ? result.reached.map((t) => `**${t.label}**`).join(', ')
            : 'Belum ada',
          inline: false,
        },
        {
          name: '✅ Role Baru Diberikan',
          value: result?.added?.length
            ? result.added.map((x) => `<@&${x.role.id}>`).join(', ')
            : 'Tidak ada role baru',
          inline: false,
        },
        { name: '📝 Catatan', value: note || '—', inline: false }
      )
      .setFooter({ text: `Iky Store • oleh ${interaction.user.tag}` });

    if (result?.missing?.length) {
      embed.addFields({
        name: '⚠️ Role Belum Terpetakan',
        value: result.missing.map((t) => `**${t.label}**`).join(', '),
        inline: false,
      });
    }

    if (result?.blocked?.length) {
      embed.addFields({
        name: '⚠️ Role Gagal Diberikan',
        value: result.blocked
          .map((x) => `<@&${x.role.id}> — ${x.reason}`)
          .join('\n')
          .slice(0, 1024),
        inline: false,
      });
    }

    await interaction.editReply({ embeds: [embed] });
  },
};
