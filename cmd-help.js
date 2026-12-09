'use strict';

/**
 * cmd-help.js
 * -----------------------------------------------------------------------------
 * Fitur bantuan — command /help menampilkan daftar command & cara pakai bot
 * langsung dari Discord (ephemeral). Bagian command admin hanya tampil
 * untuk admin, jadi member tidak melihatnya.
 */

const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const config = require('./config.json');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');

/** Buat link channel Discord untuk tombol navigasi. */
function channelLink(guildId, channelId) {
  const ch = String(channelId || '');
  if (!guildId || !ch || ch.startsWith('ID_') || ch.startsWith('CHANNEL')) return null;
  return `https://discord.com/channels/${guildId}/${ch}`;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Bantuan cara pakai bot Iky Store'),

  async execute(interaction) {
    const belanjaLink = channelLink(interaction.guildId, config.channels?.belanja);
    const stockLink = channelLink(interaction.guildId, config.channels?.stock);

    const embed = emb
      .baseEmbed()
      .setTitle('📖 BANTUAN — IKY STORE')
      .setDescription(
        'Bot toko Roblox **Iky Store** 🛒\n' +
          'Semua pembelian lewat **ticket private** — aman, cepat, dan tercatat.\n' +
          'Gunakan tombol di bawah untuk menuju channel belanja / stock.'
      )
      .setFooter({ text: 'Iky Store • Ketik /help kembali kapan saja' });

    // --- Alur belanja ---
    embed.addFields({
      name: '🛒 Cara Belanja',
      value:
        '1. Cek stock di `#informasi-stock`\n' +
        '2. Klik tombol produk di `#belanja` → ticket private dibuat otomatis\n' +
        '3. Klik **📝 Isi Data Pesanan** di dalam ticket\n' +
        '4. **✅ Konfirmasi Order** → transfer sesuai metode yang muncul\n' +
        '5. Kirim bukti transfer di ticket → tunggu admin proses\n' +
        '6. Selesai → beri rating ⭐ lewat DM\n' +
        '7. Total belanja dihitung otomatis → role level (100K–500JT) diberikan 🎖️',
      inline: false,
    });

    // --- Command member ---
    embed.addFields({
      name: '📊 Command Member',
      value:
        '`/calc <jumlah> [type]` — kalkulator Robux ↔ Rupiah (mis. `/calc 1000 vu`)\n' +
        '`.calc 1000` / `.calc 50000rp` — versi singkat di `#calculate`\n' +
        '`/stockpanel lihat` — lihat panel informasi stock kapan saja\n' +
        '`/leaderboard lihat` — lihat peringkat pembelian (total nominal Rp)\n' +
        '`/profile [member]` — lihat profil (nama, status role, total belanja, member since)\n' +
        '`/help` — bantuan ini',
      inline: false,
    });

    // --- Tombol penting ---
    embed.addFields({
      name: '🔘 Tombol Penting',
      value:
        '🔔 *nama produk* — di `#informasi-stock`, dapat DM saat restock\n' +
        '📝 **Isi Data Pesanan** — isi/isi ulang form di ticket\n' +
        '🙏 **Minta Tutup** — minta admin menutup ticket (cooldown 5 menit)\n' +
        '⭐ 1–5 — rating via DM setelah ticket ditutup',
      inline: false,
    });

    // --- Command admin: hanya tampil untuk admin ---
    if (isAdmin(interaction.member)) {
      embed.addFields(
        {
          name: '👨‍💼 Admin — Stock & Harga',
          value:
            '`/stockpanel pasang [channel] [pin] [baru]` — pasang / perbarui panel informasi stock\n' +
            '`/stockpanel status` — cek channel, pin, dan kondisi panel stock\n' +
            '`/setupstock [channel] [pin] [baru]` — alternatif setup panel (opsi sama)\n' +
            '`/setstock <produk> <status> [jumlah]` — ubah status + jumlah stok\n' +
            '`/setjumlah <produk> <jumlah>` — ubah jumlah stok saja (0 = auto HABIS)\n' +
            '`/setrate <produk> <harga>` — harga per 1 Robux\n' +
            '`/setgroup atur|tambah|hapus|daftar|kosongkan` — kelola link Group Roblox\n' +
            '`/setstockrole <@role>` — role yang di-tag saat restock',
          inline: false,
        },
        {
          name: '👨‍💼 Admin — Pembayaran, Ticket, Rating & Level',
          value:
            '`/payment add|update|delete|list` — kelola metode pembayaran\n' +
            '`/tickets` — daftar semua ticket terbuka\n' +
            '`/rating <member> <bintang> [feedback]` — beri rating manual ke member\n' +
            '`/settier <level> <role>` — hubungkan level pembelian ke role\n' +
            '`/addbalance <member> <jumlah> [catatan]` — tambah/kurangi saldo pembelian manual\n' +
            '`/syncrole [member]` — sinkronkan role level pembelian\n' +
            '`/leaderboard pasang [channel]` — pasang panel leaderboard (total nominal Rp)\n' +
            '`/backuprole` — backup data auto role (.md + .csv)\n' +
            '`/backupdb` — backup database sekarang (snapshot konsisten)\n' +
            '`/setguardian <channel> [log]` — atur channel jebakan + channel log\n' +
            '`/guardiantoggle <ON|OFF>` — nyalakan/matikan fitur guardian\n' +
            '`/guardianpanel` — pasang / perbarui embed peringatan di channel guardian\n' +
            '🙋 **Claim Ticket** / 🔒 **Tutup Ticket** — tombol di dalam ticket',
          inline: false,
        }
      );
    } else {
      embed.addFields({
        name: '👨‍💼 Butuh bantuan lain?',
        value: 'Ada pertanyaan / masalah dengan pesanan? Langsung tanya admin di dalam ticket ya. 🙏',
        inline: false,
      });
    }

    // --- Tombol navigasi ke channel utama ---
    const buttons = [];
    if (belanjaLink) {
      buttons.push(
        new ButtonBuilder()
          .setLabel('🛒 Mulai Belanja')
          .setStyle(ButtonStyle.Link)
          .setURL(belanjaLink)
      );
    }
    if (stockLink) {
      buttons.push(
        new ButtonBuilder()
          .setLabel('📊 Lihat Stock')
          .setStyle(ButtonStyle.Link)
          .setURL(stockLink)
      );
    }

    const components = buttons.length
      ? [new ActionRowBuilder().addComponents(...buttons)]
      : [];

    await interaction.reply({ embeds: [embed], components, ephemeral: true });
  },
};
