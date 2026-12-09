'use strict';

/**
 * cmd-backuprole.js
 * -----------------------------------------------------------------------------
 * Buat backup data auto role level pembelian (khusus admin).
 * Menghasilkan 2 dokumen: laporan .md dan data .csv, dikirim ke Discord
 * sekaligus disimpan di folder `backups/`.
 */

const { SlashCommandBuilder, AttachmentBuilder } = require('discord.js');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const roleBackup = require('./util-role-backup');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('backuprole')
    .setDescription('Buat backup data auto role level pembelian (.md + .csv, khusus admin)'),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await interaction.reply({ content: '🔒 Command ini khusus admin.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    const data = await roleBackup.collectBackupData(interaction.guild, { fetchMembers: true });
    if (!data.rows.length) {
      await interaction.editReply({
        content: 'ℹ️ Belum ada pembelian yang tercatat, jadi belum ada data auto role untuk dibackup.',
      });
      return;
    }

    const saved = roleBackup.saveBackupFiles(data);
    if (!saved) {
      await interaction.editReply({ content: '❌ Gagal membuat dokumen backup.' });
      return;
    }

    const s = data.stats;
    const files = [
      new AttachmentBuilder(Buffer.from(saved.markdown, 'utf8'), { name: `${saved.base}.md` }),
      new AttachmentBuilder(Buffer.from(saved.csv, 'utf8'), { name: `${saved.base}.csv` }),
    ];

    await interaction.editReply({
      embeds: [
        emb
          .baseEmbed()
          .setTitle('📄 Backup Auto Role Dibuat')
          .setDescription(
            `**Server:** ${data.guildName}\n` +
              `**Dibuat:** ${roleBackup.humanDate(data.generatedAt)}\n\n` +
              `👥 Member dengan pembelian: **${emb.formatNumber(s.members)}**\n` +
              `💰 Total pembelian tercatat: **${emb.formatIDR(s.totalSpent)}**\n` +
              `✅ Lengkap: **${s.complete}** • ⚠️ Perlu sinkron: **${s.needSync}** • 👤 Bukan member: **${s.notMember}**\n` +
              `🎖️ Role level terpetakan: **${s.mapped}/${s.totalTiers}**\n\n` +
              `Dokumen juga tersimpan di folder \`backups/${saved.base}.md\` dan \`.csv\`.\n` +
              '_Gunakan `/syncrole` bila ada member berstatus PERLU SINKRON._'
          ),
      ],
      files,
    });
  },
};
