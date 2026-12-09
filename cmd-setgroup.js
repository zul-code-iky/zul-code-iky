'use strict';

/**
 * cmd-setgroup.js
 * -----------------------------------------------------------------------------
 * Fitur 6 — Kelola link group Roblox yang tampil di embed stock (khusus admin).
 *
 * Subcommand:
 *   /setgroup atur      — ganti semua link (1 atau beberapa, pisah koma)
 *   /setgroup tambah    — tambah link tanpa menghapus yang lama
 *   /setgroup hapus     — hapus satu link (berdasarkan URL atau nomor)
 *   /setgroup daftar    — lihat semua link aktif
 *   /setgroup kosongkan — hapus semua link
 *
 * Link divalidasi ketat karena Discord menolak tombol dengan URL tidak valid.
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const stockHandler = require('./handler-stock');

/** Pecah input menjadi token URL (pisah koma / spasi / baris baru). */
function splitTokens(value) {
  return String(value || '')
    .split(/[,\s]+/)
    .filter(Boolean);
}

/** Validasi input link; kembalikan daftar valid + token yang salah. */
function validateLinks(value) {
  const tokens = splitTokens(value);
  const links = emb.parseHttpUrls(value);
  const invalid = tokens.filter((token) => !emb.isValidHttpUrl(token));
  return { tokens, links, invalid };
}

/** Link group aktif dari database. */
function getLinks() {
  return emb.parseHttpUrls(db.getSetting('group_link'));
}

/** Simpan daftar link ('OFF' bila kosong agar fallback config tidak dipakai). */
function saveLinks(links) {
  db.setSetting('group_link', links.length ? links.join(', ') : 'OFF');
}

/** Embed daftar link bernomor. */
function listEmbed(links) {
  const embed = emb
    .baseEmbed()
    .setTitle('🔗 Daftar Link Group Roblox')
    .setFooter({ text: `Iky Store • ${links.length}/${emb.MAX_GROUP_LINKS} link` });

  if (!links.length) {
    embed.setDescription(
      'Belum ada link group.\nTambahkan dengan `/setgroup tambah link:<url>`.'
    );
    return embed;
  }

  embed.setDescription(
    links.map((url, i) => `**${i + 1}.** ${url}`).join('\n') +
      '\n\nSemua link tampil sebagai daftar di embed stock, tanpa tombol tambahan.\n' +
      'Tambah: `/setgroup tambah link:<url>` • Hapus: `/setgroup hapus nomor:<n>`'
  );
  return embed;
}

/** Balasan error singkat. */
async function reject(interaction, content) {
  await interaction.reply({ content, ephemeral: true });
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setgroup')
    .setDescription('Kelola link group Roblox (khusus admin)')
    .addSubcommand((s) =>
      s
        .setName('atur')
        .setDescription('Ganti semua link group (boleh beberapa, pisah koma)')
        .addStringOption((o) =>
          o
            .setName('link')
            .setDescription('Satu atau beberapa URL group, pisah koma')
            .setRequired(true)
        )
    )
    .addSubcommand((s) =>
      s
        .setName('tambah')
        .setDescription('Tambahkan link group baru tanpa menghapus yang lama')
        .addStringOption((o) =>
          o
            .setName('link')
            .setDescription('Satu atau beberapa URL group, pisah koma')
            .setRequired(true)
        )
    )
    .addSubcommand((s) =>
      s
        .setName('hapus')
        .setDescription('Hapus satu link group')
        .addStringOption((o) =>
          o.setName('link').setDescription('URL group yang ingin dihapus').setRequired(false)
        )
        .addIntegerOption((o) =>
          o
            .setName('nomor')
            .setDescription('Nomor urut link (lihat /setgroup daftar)')
            .setRequired(false)
            .setMinValue(1)
        )
    )
    .addSubcommand((s) => s.setName('daftar').setDescription('Lihat semua link group aktif'))
    .addSubcommand((s) => s.setName('kosongkan').setDescription('Hapus semua link group')),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      await reject(interaction, '🔒 Command ini khusus admin.');
      return;
    }

    const sub = interaction.options.getSubcommand();

    // --- Lihat daftar (tanpa mengubah apa pun) --------------------------------
    if (sub === 'daftar') {
      await interaction.reply({ embeds: [listEmbed(getLinks())], ephemeral: true });
      return;
    }

    // --- Hapus semua ----------------------------------------------------------
    if (sub === 'kosongkan') {
      await interaction.deferReply({ ephemeral: true });
      saveLinks([]);
      await stockHandler.refreshStockMessage(interaction.client);
      await interaction.editReply({
        embeds: [
          emb
            .baseEmbed()
            .setTitle('🗑️ Semua Link Group Dihapus')
            .setDescription(
              'Field dan tombol **🔗 Group Roblox** sudah dihapus dari embed stock.'
            ),
        ],
      });
      return;
    }

    // --- Hapus satu -----------------------------------------------------------
    if (sub === 'hapus') {
      const links = getLinks();
      const rawLink = interaction.options.getString('link');
      const nomor = interaction.options.getInteger('nomor');

      if (!rawLink && !nomor) {
        await reject(
          interaction,
          '❌ Isi `link` (URL) atau `nomor` (lihat `/setgroup daftar`) untuk menghapus.'
        );
        return;
      }

      let index = -1;

      if (nomor) {
        index = nomor - 1;
        if (index < 0 || index >= links.length) {
          await reject(
            interaction,
            `❌ Nomor tidak ada. Saat ini hanya ada **${links.length}** link (pakai \`/setgroup daftar\`).`
          );
          return;
        }
      } else {
        const parsed = validateLinks(rawLink);
        if (parsed.invalid.length || parsed.links.length !== 1) {
          await reject(interaction, '❌ URL tidak valid. Masukkan satu URL group yang benar.');
          return;
        }
        index = links.indexOf(parsed.links[0]);
        if (index === -1) {
          await reject(
            interaction,
            '❌ Link itu tidak ada di daftar. Cek dengan `/setgroup daftar`.'
          );
          return;
        }
      }

      await interaction.deferReply({ ephemeral: true });
      const removed = links[index];
      links.splice(index, 1);
      saveLinks(links);
      await stockHandler.refreshStockMessage(interaction.client);

      await interaction.editReply({
        embeds: [
          emb
            .baseEmbed()
            .setTitle('🗑️ Link Group Dihapus')
            .setDescription(`Link berikut dihapus:\n${removed}`)
            .addFields({
              name: 'Sisa link',
              value: links.length ? `${links.length} link` : 'Tidak ada',
              inline: true,
            }),
        ],
      });
      return;
    }

    // --- Atur / tambah --------------------------------------------------------
    const raw = interaction.options.getString('link', true);
    const parsed = validateLinks(raw);

    if (parsed.invalid.length) {
      await reject(
        interaction,
        '❌ Ada URL yang tidak valid:\n' +
          parsed.invalid.map((t) => `• \`${t}\``).join('\n') +
          '\n\nGunakan URL lengkap `https://...` (boleh beberapa, pisah koma).'
      );
      return;
    }

    if (!parsed.links.length) {
      await reject(interaction, '❌ Tidak ada URL valid yang bisa disimpan.');
      return;
    }

    const current = getLinks();
    let next;

    if (sub === 'atur') {
      next = parsed.links;
    } else {
      next = [...current];
      for (const link of parsed.links) {
        if (!next.includes(link)) next.push(link);
      }
    }

    if (next.length > emb.MAX_GROUP_LINKS) {
      await reject(
        interaction,
        `❌ Maksimal **${emb.MAX_GROUP_LINKS}** link group. ` +
          `Saat ini ${current.length} link dan kamu menambahkan ${parsed.links.length}. ` +
          'Hapus beberapa link dulu dengan `/setgroup hapus`.'
      );
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    saveLinks(next);
    const message = await stockHandler.refreshStockMessage(interaction.client);

    await interaction.editReply({
      embeds: [
        listEmbed(next)
          .setTitle(sub === 'atur' ? '✅ Link Group Diperbarui' : '✅ Link Group Ditambahkan')
          .setFooter({
            text: message
              ? `Iky Store • Embed stock diperbarui (${next.length} link)`
              : 'Iky Store • Link tersimpan, embed stock belum ditemukan',
          }),
      ],
    });
  },
};
