'use strict';

/**
 * cmd-profile.js
 * -----------------------------------------------------------------------------
 * Cek profil member Iky Store.
 *
 * Menampilkan: nama Discord, status role/level, total belanja, dan tanggal join.
 * - Member bisa melihat profilnya sendiri.
 * - Admin bisa melihat profil member mana pun lewat opsi `member`.
 * Bisa dipakai di channel mana pun (tidak ada batasan channel).
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const roleTier = require('./util-role-tier');

/** Ambil member dari cache, fallback fetch. */
async function resolveMember(guild, userId) {
  return guild.members.cache.get(userId) || (await guild.members.fetch(userId).catch(() => null));
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Lihat profil member: nama, status role, total belanja, dan tanggal join')
    .addUserOption((o) =>
      o
        .setName('member')
        .setDescription('Member yang ingin dilihat (khusus admin; kosong = profil sendiri)')
        .setRequired(false)
    )
    .addBooleanOption((o) =>
      o
        .setName('publik')
        .setDescription('Tampilkan profil ke channel, bukan hanya untukmu (default: tidak)')
        .setRequired(false)
    ),

  async execute(interaction) {
    if (!interaction.guild) {
      await interaction.reply({
        content: '❌ Command ini hanya bisa dipakai di dalam server.',
        ephemeral: true,
      });
      return;
    }

    const target = interaction.options.getUser('member') || interaction.user;
    const publik = interaction.options.getBoolean('publik') === true;
    const admin = isAdmin(interaction.member);

    if (target.id !== interaction.user.id && !admin) {
      await interaction.reply({
        content: '🔒 Hanya admin yang bisa melihat profil member lain.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: !publik });

    const member = await resolveMember(interaction.guild, target.id);
    if (!member) {
      await interaction.editReply({
        content: `❌ <@${target.id}> bukan member server ini.`,
      });
      return;
    }

    const spent = db.getTotalSpentByUser(target.id);
    const reached = roleTier.getReachedTiers(spent.total);
    const topTier = reached.length ? reached[reached.length - 1] : null;
    const topRole = topTier ? roleTier.resolveTierRole(interaction.guild, topTier) : null;
    const rolesCount = Math.max(0, member.roles.cache.size - 1); // tanpa @everyone

    const joined =
      member.joinedAt instanceof Date && !Number.isNaN(member.joinedAt.getTime())
        ? emb.formatDate(member.joinedAt)
        : '—';

    const levelText = topTier
      ? `Level: **${topTier.label}**` +
        (topRole ? ` (<@&${topRole.id}>)` : ' _(role belum terpetakan)_')
      : 'Level: **Belum ada**';

    const embed = emb
      .baseEmbed()
      .setTitle('👤 PROFIL MEMBER — IKY STORE')
      .setDescription(`<@${target.id}>`)
      .setThumbnail(target.displayAvatarURL({ size: 256 }))
      .addFields(
        {
          name: '🏷️ Nama Discord',
          value: `**${member.displayName}**\n\`@${target.username}\``,
          inline: true,
        },
        {
          name: '📅 Member Since',
          value: joined,
          inline: true,
        },
        {
          name: '🎖️ Status Role',
          value: `${levelText}\nRole dimiliki: **${rolesCount}**`,
          inline: false,
        },
        {
          name: '💰 Total Belanja',
          value:
            `**${emb.formatIDR(spent.total)}**\n` +
            `🎫 Ticket: ${emb.formatIDR(spent.ticketTotal)} (${spent.count} selesai)\n` +
            `🛠️ Saldo manual: ${emb.formatIDR(spent.manualTotal)}`,
          inline: false,
        }
      )
      .setFooter({
        text:
          'Iky Store • Profil Member' +
          (target.id !== interaction.user.id ? ` • dilihat oleh ${interaction.user.username}` : ''),
      })
      .setTimestamp(new Date());

    // Progres menuju level berikutnya (informasi tambahan).
    const nextTier = roleTier.TIERS.find((t) => spent.total < Number(t.minAmount));
    if (nextTier) {
      const prevMin = topTier ? Number(topTier.minAmount) : 0;
      const span = Number(nextTier.minAmount) - prevMin;
      const pct = span > 0 ? Math.min(100, Math.floor(((spent.total - prevMin) / span) * 100)) : 0;
      embed.addFields({
        name: '📈 Progres Level',
        value:
          `${emb.formatIDR(spent.total)} / ${emb.formatIDR(nextTier.minAmount)} ` +
          `menuju **${nextTier.label}** (${pct}%)`,
        inline: false,
      });
    } else {
      embed.addFields({
        name: '📈 Progres Level',
        value: '🏆 Sudah mencapai level tertinggi.',
        inline: false,
      });
    }

    await interaction.editReply({ embeds: [embed] });
  },
};
