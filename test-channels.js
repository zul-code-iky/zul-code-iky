'use strict';

/**
 * test-channels.js
 * -----------------------------------------------------------------------------
 * Diagnostik read-only untuk Iky Store.
 *
 * Memeriksa akses bot ke semua channel yang ada di config.json:
 * - Apakah channel bisa diambil?
 * - Channel itu ada di server mana?
 * - Apakah bot punya permission yang dibutuhkan di channel tsb?
 *
 * TIDAK MENGIRIM PESAN APA PUN ke server.
 *
 * Jalankan: node test-channels.js
 */

require('dotenv').config();

const { Client, GatewayIntentBits, PermissionFlagsBits } = require('discord.js');
const config = require('./config.json');

/** Permission yang dibutuhkan bot untuk semua fitur. */
const NEEDED = {
  ViewChannel: PermissionFlagsBits.ViewChannel,
  SendMessages: PermissionFlagsBits.SendMessages,
  EmbedLinks: PermissionFlagsBits.EmbedLinks,
  ReadMessageHistory: PermissionFlagsBits.ReadMessageHistory,
  AttachFiles: PermissionFlagsBits.AttachFiles,
  AddReactions: PermissionFlagsBits.AddReactions,
  ManageChannels: PermissionFlagsBits.ManageChannels,
  ManageRoles: PermissionFlagsBits.ManageRoles,
};

/** Nama tipe channel yang umum (angka dari API Discord). */
const CHANNEL_TYPES = {
  0: 'text',
  4: 'category',
  5: 'announcement',
  13: 'stage',
  15: 'forum',
  16: 'media',
};

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('clientReady', async (c) => {
  console.log('=== DIAGNOSTIK CHANNEL — IKY STORE ===');
  console.log(`Login sebagai : ${c.user.tag}`);
  console.log(`Bot ada di ${c.guilds.cache.size} server:`);
  for (const g of c.guilds.cache.values()) {
    console.log(`   - ${g.name}  (${g.id})`);
  }

  const targetGuildId = String(process.env.GUILD_ID || config.guildId || '');
  const targetGuild = c.guilds.cache.get(targetGuildId);
  console.log(`\nGUILD_ID di .env : ${targetGuildId || '(kosong)'}`);
  console.log(
    targetGuild
      ? `Server target    : ${targetGuild.name} ✅`
      : `Server target    : ❌ BOT TIDAK TERDAFTAR DI SERVER ITU`
  );

  // Permission role bot di server target (level role, bukan level channel).
  if (targetGuild) {
    let me = targetGuild.members.me;
    if (!me) me = await targetGuild.members.fetchMe().catch(() => null);
    if (me) {
      console.log('\n--- Permission bot (level role, server target) ---');
      const ROLE_CHECKS = {
        Administrator: PermissionFlagsBits.Administrator,
        ViewChannel: PermissionFlagsBits.ViewChannel,
        SendMessages: PermissionFlagsBits.SendMessages,
        EmbedLinks: PermissionFlagsBits.EmbedLinks,
        ReadMessageHistory: PermissionFlagsBits.ReadMessageHistory,
        AttachFiles: PermissionFlagsBits.AttachFiles,
        AddReactions: PermissionFlagsBits.AddReactions,
        UseExternalEmojis: PermissionFlagsBits.UseExternalEmojis,
        ManageChannels: PermissionFlagsBits.ManageChannels,
        ManageRoles: PermissionFlagsBits.ManageRoles,
      };
      for (const [name, bit] of Object.entries(ROLE_CHECKS)) {
        console.log(`   ${me.permissions.has(bit) ? '✅' : '❌ KURANG'}  ${name}`);
      }
      const roleNames = me.roles.cache
        .filter((r) => r.name !== '@everyone')
        .map((r) => r.name)
        .join(', ');
      console.log(`   Role bot: ${roleNames || '(tidak terbaca)'}`);
    }
  }

  console.log('\n--- Pemeriksaan tiap channel di config.json ---');
  for (const [key, id] of Object.entries(config.channels || {})) {
    console.log(`\n[${key}] ID = ${id}`);
    if (!id || String(id).startsWith('CHANNEL_ID')) {
      console.log('   ❌ BELUM DIISI — masih placeholder!');
      continue;
    }

    let ch;
    try {
      ch = await c.channels.fetch(id);
    } catch (e) {
      console.log(`   ❌ TIDAK BISA DIAKSES: [${e.code}] ${e.message}`);
      continue;
    }

    if (!ch.guild) {
      console.log(`   ❌ Ini bukan channel server (mungkin DM/group).`);
      continue;
    }

    console.log(
      `   Nama    : #${ch.name}  (tipe: ${CHANNEL_TYPES[ch.type] ?? ch.type})`
    );
    console.log(`   Server  : ${ch.guild.name}  (${ch.guild.id})`);
    if (targetGuild && ch.guild.id !== targetGuild.id) {
      console.log('   ❗ PERINGATAN: channel ini BERADA DI SERVER LAIN, bukan server target!');
    }

    let me = ch.guild.members.me;
    if (!me) me = await ch.guild.members.fetchMe().catch(() => null);
    if (!me) {
      console.log('   ❌ Bot bukan anggota server channel ini.');
      continue;
    }

    const admin = me.permissions.has(PermissionFlagsBits.Administrator);
    const roleNames = me.roles.cache
      .filter((r) => r.name !== '@everyone')
      .map((r) => r.name)
      .join(', ');
    console.log(`   Administrator (server): ${admin ? '✅ YA' : '❌ TIDAK'}`);
    console.log(`   Role bot             : ${roleNames || '(tidak terbaca)'}`);

    const perms = ch.permissionsFor(me);
    const missing = Object.entries(NEEDED)
      .filter(([, bit]) => !perms.has(bit))
      .map(([name]) => name);
    if (missing.length === 0) {
      console.log('   Permission channel   : ✅ LENGKAP');
    } else {
      console.log(`   Permission channel   : ❌ KURANG → ${missing.join(', ')}`);
    }
  }

  // Verifikasi kategori ticket (config.ticket.categoryId).
  const tCatId = config.ticket?.categoryId;
  console.log('\n--- Kategori ticket (config.ticket.categoryId) ---');
  if (!tCatId || String(tCatId).startsWith('CATEGORY')) {
    console.log('   (kosong — bot akan membuat kategori otomatis saat ticket dibuka)');
  } else {
    const tCat = await c.channels.fetch(tCatId).catch(() => null);
    if (!tCat) {
      console.log(`   ❌ ID ${tCatId} TIDAK DITEMUKAN di server bot!`);
    } else if (tCat.type !== 4) {
      console.log(`   ❌ ID itu bukan kategori (tipe: ${tCat.type}, nama: ${tCat.name}). Ticket tidak bisa ditempatkan di sana.`);
    } else {
      console.log(`   ✅ Kategori: "${tCat.name}" (${tCat.id})`);
      const isiKategori =
        tCat.children?.cache?.size ??
        tCat.guild.channels.cache.filter((ch) => ch.parentId === tCat.id).size;
      const penuh = isiKategori >= 50;
      console.log(
        `   ${penuh ? '⚠️' : 'ℹ️'} Isi kategori: ${isiKategori}/50 channel` +
          (penuh
            ? ' — PENUH! Bot akan otomatis membuat kategori lanjutan (… 2, … 3).'
            : '')
      );
      const tCatGuild = tCat.guild;
      let tMe = tCatGuild.members.me;
      if (!tMe) tMe = await tCatGuild.members.fetchMe().catch(() => null);
      if (tMe) {
        const tPerms = tCat.permissionsFor(tMe);
        console.log(
          `   ${tPerms.has(PermissionFlagsBits.ViewChannel) ? '✅' : '❌'} bot bisa melihat kategori`
        );
        console.log(
          `   ${tPerms.has(PermissionFlagsBits.ManageChannels) ? '✅' : '❌'} bot bisa mengelola channel di dalamnya`
        );
      }
    }
  }

  console.log('\n--- Selesai. Tidak ada pesan yang dikirim ke server. ---');
  await client.destroy();
  process.exit(0);
});

const token = process.env.TOKEN || config.token;
if (!token || token === 'BOT_TOKEN') {
  console.error('❌ TOKEN belum diisi. Isi dulu file .env (TOKEN=...).');
  process.exit(1);
}
client.login(token);
