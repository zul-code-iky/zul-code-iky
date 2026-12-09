'use strict';

/**
 * cmd-setguardian.js
 * -----------------------------------------------------------------------------
 * Hubungkan channel jebakan (#guardian-iky) dan channel log-nya.
 * Siapa pun yang mengetik di channel guardian akan dihapus pesannya + di-kick.
 */

const {
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const guardian = require('./handler-guardian');

const PERM_LABELS = {
  ViewChannel: 'Lihat Channel',
  ReadMessageHistory: 'Baca Riwayat Pesan',
  ManageMessages: 'Kelola Pesan',
  KickMembers: 'Tendang Anggota',
  SendMessages: 'Kirim Pesan',
  EmbedLinks: 'Sematkan Tautan',
};

/** Daftar permission yang belum dimiliki bot di sebuah channel. */
function missingChannelPerms(channel, me, keys = ['ViewChannel', 'ReadMessageHistory', 'ManageMessages']) {
  if (!channel?.permissionsFor || !me) return [];
  let perms;
  try {
    perms = channel.permissionsFor(me);
  } catch {
    return [];
  }
  if (!perms) return [];
  return keys
    .filter((key) => !perms.has(PermissionFlagsBits[key]))
    .map((key) => PERM_LABELS[key] || key);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setguardian')
    .setDescription('Atur channel jebakan guardian & channel log (khusus admin)')
    .addChannelOption((o) =>
      o
        .setName('channel')
        .setDescription('Channel jebakan (contoh: #guardian-iky)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true)
    )
    .addChannelOption((o) =>
      o
        .setName('log')
        .setDescription('Channel log kick (disarankan private, khusus admin)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false)
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    const channel = interaction.options.getChannel('channel');
    const logChannel = interaction.options.getChannel('log');

    if (!channel?.isTextBased?.()) {
      await interaction.reply({
        content: '❌ Channel guardian harus berupa channel teks.',
        ephemeral: true,
      });
      return;
    }
    if (logChannel && logChannel.id === channel.id) {
      await interaction.reply({
        content: '❌ Channel guardian dan channel log tidak boleh sama.',
        ephemeral: true,
      });
      return;
    }
    if (logChannel && !logChannel.isTextBased?.()) {
      await interaction.reply({
        content: '❌ Channel log harus berupa channel teks.',
        ephemeral: true,
      });
      return;
    }

    db.setSetting(guardian.SETTING_CHANNEL, channel.id);
    db.setSetting(guardian.SETTING_ENABLED, '1');
    if (logChannel) db.setSetting(guardian.SETTING_LOG, logChannel.id);

    const me = interaction.guild.members.me;
    const warnings = [];

    if (me && !me.permissions?.has?.(PermissionFlagsBits.KickMembers)) {
      warnings.push('Bot belum punya permission **Kick Members** (Tendang Anggota).');
    }
    const channelMissing = missingChannelPerms(channel, me);
    if (channelMissing.length) {
      warnings.push(
        `Di ${channel}: ${channelMissing.join(', ')} belum diizinkan untuk bot.`
      );
    }
    if (logChannel) {
      const logMissing = missingChannelPerms(logChannel, me, [
        'ViewChannel',
        'SendMessages',
        'EmbedLinks',
        'ReadMessageHistory',
      ]);
      if (logMissing.length) {
        warnings.push(
          `Di ${logChannel}: ${logMissing.join(', ')} belum diizinkan untuk bot.`
        );
      }
    }
    warnings.push(
      'Pastikan posisi role bot **di atas** role member, dan channel guardian **tidak** dijadikan read-only.'
    );

    await interaction.reply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('🛡️ Guardian Channel Diaktifkan')
          .setDescription(
            `📥 Channel jebakan: ${channel}\n` +
              `📝 Channel log: ${logChannel ? logChannel : '_belum diatur (log ke console)_'}\n` +
              `📨 DM peringatan: ${guardian.getStatus().dmWarning ? 'aktif (dikirim sebelum kick)' : 'nonaktif'}\n\n` +
              'Siapa pun yang mengetik di channel jebakan akan **dihapus pesannya + di-kick**.\n' +
              'Admin & owner dikecualikan (pesan tetap dihapus).\n\n' +
              warnings.map((w) => `⚠️ ${w}`).join('\n')
          )
          .setFooter({ text: 'Iky Store • Auto Guardian' }),
      ],
      ephemeral: true,
    });
  },
};
