'use strict';

/**
 * handlers/ticketHandler.js
 * -----------------------------------------------------------------------------
 * Fitur 2, 4, 5, 11 — Sistem ticketing private, alur order, dan log transaksi.
 * Menangani pembuatan panel, pembuatan channel ticket, pengisian form,
 * konfirmasi order, dan penutupan ticket.
 */

const {
  ChannelType,
  PermissionFlagsBits,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} = require('discord.js');

const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');
const robloxChecker = require('./handler-roblox');
const ratingHandler = require('./handler-rating');
const roleTier = require('./util-role-tier');
const leaderboard = require('./handler-leaderboard');

/**
 * Definisi field form per tipe produk.
 * Catatan: Discord membatasi maksimal 5 input per modal.
 */
const FORM_FIELDS = {
  username: [
    { id: 'username', label: 'Username Roblox', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: PlayerXYZ' },
    { id: 'robux', label: 'Jumlah Robux', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: 1000' },
  ],
  item: [
    { id: 'username', label: 'Username Roblox', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: PlayerXYZ' },
    { id: 'game', label: 'Nama Game / Map', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: Adopt Me' },
    { id: 'item', label: 'Nama Item', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: Neon Unicorn' },
    { id: 'robux', label: 'Nilai Robux Item', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: 500' },
    { id: 'privateServer', label: 'Link Private Server (opsional)', style: TextInputStyle.Short, required: false, placeholder: 'https://...' },
  ],
  gamepass: [
    { id: 'username', label: 'Username Roblox', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: PlayerXYZ' },
    { id: 'gamepass', label: 'Nama Gamepass', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: VIP Pass' },
    { id: 'robux', label: 'Harga Gamepass (Robux)', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: 800' },
    { id: 'link', label: 'Link Gamepass (opsional)', style: TextInputStyle.Short, required: false, placeholder: 'https://...' },
  ],
  group: [
    { id: 'username', label: 'Username Roblox', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: PlayerXYZ' },
    { id: 'robux', label: 'Jumlah Robux', style: TextInputStyle.Short, required: true, placeholder: 'Contoh: 1000' },
    { id: 'groupLink', label: 'Link Group (opsional)', style: TextInputStyle.Short, required: false, placeholder: 'https://...' },
  ],
};

// --- Util --------------------------------------------------------------------

/** Ambil nilai input modal dengan aman (tidak error bila field tidak ada). */
function readField(interaction, id) {
  try {
    const v = interaction.fields.getTextInputValue(id);
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

/** Tombol "isi ulang" untuk dipakai saat validasi gagal. */
function retryRow(type) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ticket:form:${type}`)
      .setLabel('🔁 Isi Ulang Data')
      .setStyle(ButtonStyle.Primary)
  );
}

/**
 * Filter daftar permission agar hanya berisi permission yang bot punya
 * di level role/guild. Discord menolak channel overwrite yang memberi
 * permission lebih tinggi dari bot sendiri (error 50013 Missing Permissions),
 * jadi tanpa filter ini pembuatan channel bisa gagal walau bot punya
 * permission inti.
 * @param {import('discord.js').Guild} guild
 * @param {bigint[]} bits daftar PermissionFlagsBits
 * @returns {bigint[]}
 */
function filterByBotPerms(guild, bits) {
  const me = guild.members.me;
  if (!me || !me.permissions) return bits;
  return bits.filter((b) => me.permissions.has(b));
}

// --- Fitur 2: Panel belanja --------------------------------------------------

/**
 * Pastikan panel pembelian ada di channel #belanja.
 * @param {import('discord.js').Client} client
 */
async function ensurePanel(client) {
  const channel = await client.channels.fetch(config.channels.belanja).catch(() => null);
  if (!channel) {
    console.warn('[ticket] Channel #belanja tidak ditemukan. Periksa config.channels.belanja.');
    return null;
  }

  const msgId = db.getSetting('panel_message_id');
  let message = msgId ? await channel.messages.fetch(msgId).catch(() => null) : null;

  if (message) {
    await message
      .edit({ embeds: [emb.buildPanelEmbed()], components: emb.buildPanelComponents() })
      .catch((e) => console.error('[ticket] Gagal edit panel:', e.message));
    return message;
  }

  message = await channel.send({
    embeds: [emb.buildPanelEmbed()],
    components: emb.buildPanelComponents(),
  });
  db.setSetting('panel_message_id', message.id);
  return message;
}

// --- Fitur 2: Kategori ticket -------------------------------------------------

/** Batas hard Discord: maksimal 50 channel dalam satu kategori. */
const CATEGORY_CHANNEL_LIMIT = 50;

/** Escape karakter spesial regex pada string (untuk mencocokkan nama channel). */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Jumlah channel di dalam sebuah kategori (discord.js: children.cache.size).
 * @param {import('discord.js').CategoryChannel|null} category
 * @returns {number}
 */
function countCategoryChildren(category) {
  if (!category || !category.children || !category.children.cache) return 0;
  return category.children.cache.size;
}

/** Apakah kategori masih punya slot untuk satu channel baru? */
function categoryHasCapacity(category) {
  return Boolean(category) && countCategoryChildren(category) < CATEGORY_CHANNEL_LIMIT;
}

function getStaffRoleIds() {
  const ids = [config.roles?.owner, config.roles?.owners, config.roles?.admin, config.roles?.admins]
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .map((value) => String(value || '').trim())
    .filter((value) => value && !value.startsWith('ROLE_ID'));
  return [...new Set(ids)];
}

/** Permission standar kategori ticket baru: hanya staff (owner/admin) + bot yang bisa melihat. */
function buildDefaultCategoryOverwrites(guild) {
  const overwrites = [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }];
  for (const roleId of getStaffRoleIds()) {
    overwrites.push({
      id: roleId,
      allow: filterByBotPerms(guild, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.AddReactions,
        PermissionFlagsBits.ManageChannels,
      ]),
    });
  }
  if (guild.members.me) {
    overwrites.push({
      id: guild.members.me.id,
      allow: filterByBotPerms(guild, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.AddReactions,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageRoles,
      ]),
    });
  }
  return overwrites;
}

/**
 * Salin permission overwrites kategori lama untuk kategori lanjutan.
 * Permission yang bot tidak punya difilter agar pembuatan kategori tidak
 * ditolak Discord (error 50013 Missing Permissions).
 */
function cloneOverwritesForCreate(guild, source) {
  const me = guild.members.me;
  const out = [];
  for (const o of source.permissionOverwrites.cache.values()) {
    const allowNames = o.allow
      .toArray()
      .filter((p) => !me || !me.permissions || me.permissions.has(p));
    out.push({ id: o.id, type: o.type, allow: allowNames, deny: o.deny.toArray() });
  }
  if (!out.length) return buildDefaultCategoryOverwrites(guild);
  return out;
}

/** Apakah channel sudah berada di dalam kategori ticket (utama / lanjutan)? */
function isInsideTicketCategory(channel, primary) {
  if (!channel.parentId || !primary) return false;
  if (channel.parentId === primary.id) return true;
  const parent = channel.guild?.channels?.cache?.get(channel.parentId);
  if (!parent) return false;
  const base = primary.name.trim().toLowerCase();
  const name = parent.name.trim().toLowerCase();
  if (name === base) return true;
  return new RegExp(`^${escapeRegExp(base)}\\s*\\d+$`).test(name);
}

/**
 * Cari/buat kategori lanjutan ("NAMA 2", "NAMA 3", …) yang masih punya slot.
 * Dipakai saat kategori utama penuh (batas Discord: 50 channel per kategori).
 * Permission overwrites disalin dari kategori utama.
 * @param {import('discord.js').Guild} guild
 * @param {import('discord.js').CategoryChannel} primary
 * @returns {Promise<import('discord.js').CategoryChannel>}
 */
async function ensureOverflowCategory(guild, primary) {
  const base = primary.name.trim();
  const pattern = new RegExp(`^${escapeRegExp(base)}\\s*(\\d+)$`, 'i');
  const siblings = [];
  for (const c of guild.channels.cache.values()) {
    if (c.type !== ChannelType.GuildCategory || c.id === primary.id) continue;
    const m = c.name.trim().match(pattern);
    if (m) siblings.push({ cat: c, n: Number(m[1]) });
  }
  siblings.sort((a, b) => a.n - b.n);

  // Pakai kategori lanjutan yang sudah ada bila masih ada slot.
  for (const s of siblings) {
    if (categoryHasCapacity(s.cat)) return s.cat;
  }

  // Semua penuh / belum ada → buat kategori lanjutan baru.
  const next = siblings.length ? Math.max(...siblings.map((s) => s.n)) + 1 : 2;
  const created = await guild.channels.create({
    name: `${base} ${next}`,
    type: ChannelType.GuildCategory,
    permissionOverwrites: cloneOverwritesForCreate(guild, primary),
  });
  console.warn(
    `[ticket] Kategori "${primary.name}" penuh ` +
      `(${countCategoryChildren(primary)}/${CATEGORY_CHANNEL_LIMIT}) — ` +
      `kategori lanjutan "${created.name}" dibuat (${created.id}).`
  );
  return created;
}

/**
 * Cari (atau buat) kategori UTAMA "OPEN TICKET ORDER".
 * Di kategori inilah semua channel ticket ditempatkan — admin bisa melihat
 * semua order yang terbuka, sementara member hanya bisa melihat ticket miliknya.
 *
 * Prioritas pencarian: config.ticket.categoryId (aturan admin) → ID tersimpan
 * di DB → cari kategori dengan nama sama → buat kategori baru.
 *
 * @param {import('discord.js').Guild} guild
 * @returns {Promise<import('discord.js').CategoryChannel|null>}
 */
async function resolveTicketCategory(guild) {
  const NAME = config.ticket?.categoryName || 'OPEN TICKET ORDER';

  // 1) Kategori yang diatur manual admin lewat config (prioritas TERTINGGI).
  const cfgId = config.ticket?.categoryId;
  if (cfgId && !String(cfgId).startsWith('CATEGORY')) {
    const cat = await guild.channels.fetch(cfgId).catch(() => null);
    if (cat && cat.type === ChannelType.GuildCategory) {
      db.setSetting('ticket_category_id', cat.id);
      return cat;
    }
    console.warn(
      `[ticket] config.ticket.categoryId (${cfgId}) tidak valid/tidak ditemukan — ` +
        'bot akan mencari kategori lain secara otomatis.'
    );
  }

  // 2) ID kategori yang sudah pernah divalidasi & disimpan di DB.
  const storedId = db.getSetting('ticket_category_id');
  if (storedId) {
    const cat = await guild.channels.fetch(storedId).catch(() => null);
    if (cat && cat.type === ChannelType.GuildCategory) return cat;
  }

  // 3) Cari kategori bernama sama yang sudah ada di server.
  const found = guild.channels.cache.find(
    (c) =>
      c.type === ChannelType.GuildCategory &&
      c.name.toLowerCase().includes(NAME.toLowerCase())
  );
  if (found) {
    db.setSetting('ticket_category_id', found.id);
    return found;
  }

  // 4) Buat kategori baru: hanya admin + bot yang bisa melihat isinya.
  const created = await guild.channels.create({
    name: `🎫 ${NAME}`,
    type: ChannelType.GuildCategory,
    permissionOverwrites: buildDefaultCategoryOverwrites(guild),
  });
  db.setSetting('ticket_category_id', created.id);
  console.log(`[ticket] Kategori "${NAME}" dibuat (${created.id}).`);
  return created;
}

/**
 * Sama seperti resolveTicketCategory(), tapi DIJAMIN masih punya slot:
 * kalau kategori utama penuh (50/50 — batas Discord), bot otomatis memakai /
 * membuat kategori lanjutan ("OPEN TICKET ORDER 2", dst.) dengan permission
 * yang sama. Dipanggil setiap kali channel ticket baru akan dibuat.
 *
 * @param {import('discord.js').Guild} guild
 * @returns {Promise<import('discord.js').CategoryChannel|null>}
 */
async function ensureTicketCategory(guild) {
  const primary = await resolveTicketCategory(guild);
  if (!primary) return null;
  if (categoryHasCapacity(primary)) return primary;
  try {
    return await ensureOverflowCategory(guild, primary);
  } catch (err) {
    console.warn('[ticket] Gagal membuat kategori lanjutan:', err.message);
    return primary;
  }
}

/**
 * Pindahkan channel ticket terbuka yang belum berada di kategori ticket
 * (mis. ticket lama yang dibuat sebelum kategori ada).
 * Permission tiap channel TIDAK diubah (lockPermissions: false).
 * Kalau kategori tujuan penuh di tengah jalan, bot beralih ke kategori
 * lanjutan ("NAMA 2") agar tidak menabrak batas 50 channel Discord.
 * @param {import('discord.js').Client} client
 * @param {import('discord.js').CategoryChannel} primary kategori utama ticket
 * @returns {Promise<number>} jumlah channel yang berhasil dipindah
 */
async function migrateOpenTicketsToCategory(client, primary) {
  const tickets = db.getOpenTickets();
  if (!primary || !tickets.length) return 0;

  let moved = 0;
  let target = primary;

  for (const t of tickets) {
    if (!t.channel_id) continue;
    const channel = await client.channels.fetch(t.channel_id).catch(() => null);
    if (!channel || !channel.setParent || !channel.guild) continue;
    if (isInsideTicketCategory(channel, primary)) continue;

    // Kategori tujuan penuh? cari/buat kategori lanjutan.
    if (!categoryHasCapacity(target)) {
      const next = await ensureTicketCategory(channel.guild).catch(() => null);
      if (!next) break;
      target = next;
    }

    const ok = await channel
      .setParent(target.id, { lockPermissions: false })
      .then(() => true)
      .catch(() => false);
    if (ok) moved++;
  }
  return moved;
}

// --- Fitur 2: Buat ticket ----------------------------------------------------

/**
 * Buat channel ticket private baru.
 * @param {import('discord.js').Client} client
 * @param {import('discord.js').ButtonInteraction} interaction
 * @param {string} type
 */
async function openTicket(client, interaction, type) {
  const product = db.getProduct(type);
  if (!product) {
    await interaction.reply({ content: '❌ Produk tidak dikenal.', ephemeral: true });
    return;
  }

  // Batasi jumlah ticket terbuka per user (default 1).
  if ((config.ticket?.maxOpenPerUser ?? 1) > 0) {
    const existing = db.getOpenTicketByUser(interaction.user.id);
    if (existing && existing.channel_id) {
      await interaction.reply({
        content: `❌ Kamu masih punya ticket yang belum selesai: <#${existing.channel_id}>. Selesaikan dulu sebelum membuka ticket baru.`,
        ephemeral: true,
      });
      return;
    }
  }

  await interaction.deferReply({ ephemeral: true });

  const guild = interaction.guild;
  const number = String(db.nextTicketNumber()).padStart(3, '0');
  const safeName =
    interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'user';
  const channelName = `ticket-${safeName}-${number}`;

  // Overwrite permission: hanya member terkait + role admin yang bisa melihat.
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: interaction.user.id,
      allow: filterByBotPerms(guild, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.AddReactions,
      ]),
    },
  ];
  // Bot sendiri harus punya akses eksplisit (karena @everyone di-deny).
  if (guild.members.me) {
    overwrites.push({
      id: guild.members.me.id,
      allow: filterByBotPerms(guild, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.AddReactions,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageRoles,
      ]),
    });
  }
  for (const roleId of getStaffRoleIds()) {
    if (overwrites.some((entry) => String(entry.id) === String(roleId))) continue;
    overwrites.push({
      id: roleId,
      allow: filterByBotPerms(guild, [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.AttachFiles,
        PermissionFlagsBits.AddReactions,
      ]),
    });
  }

  // Kategori "OPEN TICKET ORDER" — admin melihat semua order dari satu tempat.
  const category = await ensureTicketCategory(guild).catch((err) => {
    console.warn('[ticket] Gagal menyiapkan kategori ticket:', err.message);
    return null;
  });
  if (!category) {
    console.warn(
      '[ticket] Kategori ticket tidak tersedia. Cek config.ticket.categoryId, ' +
        'permission bot (View/Manage Channels), dan nama kategori.'
    );
  }

  const channelOptions = {
    name: channelName,
    type: ChannelType.GuildText,
    permissionOverwrites: overwrites,
    topic: `Ticket #${number} • ${product.name} • ${interaction.user.tag}`,
  };
  if (category) channelOptions.parent = category.id;

  let channel;
  try {
    channel = await guild.channels.create(channelOptions);
  } catch (err) {
    // Fallback: kalau gagal karena parent/kategori, coba buat tanpa parent.
    if (channelOptions.parent) {
      console.warn('[ticket] Gagal buat channel dengan kategori, coba tanpa kategori:', err.message);
      try {
        const fallbackOptions = { ...channelOptions };
        delete fallbackOptions.parent;
        channel = await guild.channels.create(fallbackOptions);
      } catch (err2) {
        console.error('[ticket] Gagal membuat channel:', err2);
        await interaction.editReply({
          content:
            '❌ Gagal membuat channel ticket: `' + (err2.message || err2) + '`\n' +
            'Cek permission role bot (Server Settings → Roles → role bot): ' +
            '**Manage Channels**, **Manage Roles**, **Add Reactions**.\n' +
            'Jalankan `node test-channels.js` untuk diagnostik lengkap.',
        });
        return;
      }
    } else {
      console.error('[ticket] Gagal membuat channel:', err);
      await interaction.editReply({
        content:
          '❌ Gagal membuat channel ticket: `' + (err.message || err) + '`\n' +
          'Cek permission role bot (Server Settings → Roles → role bot): ' +
          '**Manage Channels**, **Manage Roles**, **Add Reactions**.\n' +
          'Jalankan `node test-channels.js` untuk diagnostik lengkap.',
      });
      return;
    }
  }

  // Jika channel sempat dibuat tanpa parent, coba pindahkan ke kategori setelahnya.
  if (!channel.parentId && category?.id) {
    await channel.setParent(category.id, { lockPermissions: false }).catch((e) => {
      console.warn('[ticket] Gagal memindahkan channel ke kategori:', e.message);
    });
  }

  db.createTicket({
    channel_id: channel.id,
    user_id: interaction.user.id,
    user_tag: interaction.user.tag,
    product_type: type,
  });

  const welcome = await channel.send({
    content: `<@${interaction.user.id}>`,
    embeds: [emb.buildTicketWelcomeEmbed(type, `<@${interaction.user.id}>`)],
    components: emb.buildTicketWelcomeComponents(),
  });
  // Simpan ID pesan welcome agar bisa diedit saat ticket diklaim/ditutup.
  db.setSetting(`ticket_welcome:${channel.id}`, welcome.id);

  await interaction.editReply({ content: `✅ Ticket kamu sudah dibuat: <#${channel.id}>` });
}

// --- Fitur 4 & 5: Form order -------------------------------------------------

/**
 * Tampilkan modal pengisian data sesuai tipe ticket.
 * @param {import('discord.js').ButtonInteraction} interaction
 */
async function showForm(interaction) {
  const typeParam = interaction.customId.split(':')[2];
  let type = typeParam;

  if (typeParam === 'start') {
    const ticket = db.getTicketByChannel(interaction.channel.id);
    if (!ticket) {
      await interaction.reply({ content: '❌ Ticket tidak ditemukan di channel ini.', ephemeral: true });
      return;
    }
    type = ticket.product_type;
  }

  const fields = FORM_FIELDS[type];
  if (!fields) {
    await interaction.reply({ content: '❌ Tipe form tidak dikenal.', ephemeral: true });
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(`ticket:modal:${type}`)
    .setTitle(`Form ${emb.PRODUCT_LABELS[type] || type}`.slice(0, 45));

  for (const f of fields) {
    const input = new TextInputBuilder()
      .setCustomId(f.id)
      .setLabel(f.label)
      .setStyle(f.style)
      .setRequired(f.required !== false);
    if (f.placeholder) input.setPlaceholder(f.placeholder);
    if (f.maxLength) input.setMaxLength(f.maxLength);
    modal.addComponents(new ActionRowBuilder().addComponents(input));
  }

  await interaction.showModal(modal);
}

/**
 * Proses submit modal: validasi username Roblox + hitung harga + tampilkan ringkasan.
 * @param {import('discord.js').ModalSubmitInteraction} interaction
 * @param {import('discord.js').Client} client
 */
async function handleModalSubmit(interaction, client) {
  const type = interaction.customId.split(':')[2];
  const ticket = db.getTicketByChannel(interaction.channel.id);
  if (!ticket) {
    await interaction.reply({ content: '❌ Ticket tidak ditemukan di channel ini.', ephemeral: true });
    return;
  }

  const username = readField(interaction, 'username');
  if (!username) {
    await interaction.reply({ content: '❌ Username Roblox wajib diisi.', ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  // Fitur 12: validasi username real-time via Roblox API.
  const check = await robloxChecker.validate(username);
  if (!check.ok) {
    await interaction.editReply({
      content: `❌ Username Roblox **${username}** tidak ditemukan. Harap periksa kembali username kamu.`,
      components: [retryRow(type)],
    });
    return;
  }

  const robuxRaw = readField(interaction, 'robux');
  const robux = robuxRaw ? Number(String(robuxRaw).replace(/[^\d]/g, '')) : null;
  if (!robux || robux <= 0) {
    await interaction.editReply({
      content: '❌ Jumlah Robux tidak valid. Masukkan angka yang benar.',
      components: [retryRow(type)],
    });
    return;
  }

  // Hitung harga dari rate yang tersimpan.
  const rate = db.getRate(type)?.price_per_robux ?? 0;
  const price = Math.round(robux * rate);

  const details = {
    username: check.profile.name,
    robloxId: check.profile.id,
    robloxDisplay: check.profile.displayName,
    robux,
    game: readField(interaction, 'game'),
    item: readField(interaction, 'item'),
    privateServer: readField(interaction, 'privateServer'),
    gamepass: readField(interaction, 'gamepass'),
    groupLink: readField(interaction, 'groupLink') || readField(interaction, 'link'),
  };

  const updated = db.updateTicket(ticket.id, {
    details: JSON.stringify(details),
    price,
    status: 'PENDING',
  });

  const product = db.getProduct(type);
  const summary = emb.buildOrderSummaryEmbed(updated, product, check.profile);

  await interaction.editReply({ content: '✅ Username Roblox valid! Berikut ringkasan order kamu:' });
  await interaction.channel.send({
    embeds: [summary],
    components: emb.buildOrderSummaryComponents(updated.id),
  });
}

// --- Fitur 4/5: Konfirmasi & batal ------------------------------------------

/**
 * Konfirmasi order -> tampilkan metode pembayaran + ping admin.
 * @param {import('discord.js').ButtonInteraction} interaction
 * @param {import('discord.js').Client} client
 */
async function handleConfirm(interaction, client) {
  const ticketId = Number(interaction.customId.split(':')[2]);
  const ticket = db.getTicket(ticketId);
  if (!ticket) {
    await interaction.reply({ content: '❌ Ticket tidak ditemukan.', ephemeral: true });
    return;
  }
  if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
    await interaction.reply({ content: '❌ Hanya pemilik ticket atau admin yang dapat mengonfirmasi.', ephemeral: true });
    return;
  }

  db.updateTicket(ticket.id, { status: 'CONFIRMED' });

  const productName = emb.PRODUCT_LABELS[ticket.product_type] || ticket.product_type;

  // Pertahankan ringkasan order yang sudah diisi member, lalu tambahkan status.
  // Jangan diganti dengan embed konfirmasi baru agar rincian pesanan tetap terlihat.
  const original = interaction.message?.embeds?.[0];
  const summary = original
    ? EmbedBuilder.from(original.toJSON())
    : emb
        .baseEmbed()
        .setTitle('✅ ORDER DIKONFIRMASI')
        .setDescription(`Pesanan **${productName}** kamu telah dikonfirmasi! 🎉`);

  const statusField = {
    name: '✅ Status Order',
    value:
      '**DIKONFIRMASI** — silakan lanjutkan pembayaran sesuai metode di bawah ini, ' +
      'lalu kirim **bukti transfer** ke ticket ini. Admin akan segera memproses pesananmu. 🙏',
    inline: false,
  };
  const fields = summary.data.fields || [];
  const existingStatus = fields.findIndex((f) => f.name === '✅ Status Order');
  if (existingStatus >= 0) summary.spliceFields(existingStatus, 1, statusField);
  else summary.addFields(statusField);
  summary.setTimestamp(new Date());

  await interaction.update({ embeds: [summary], components: [] });

  // Fitur 3: tampilkan metode pembayaran aktif di dalam ticket.
  const payments = db.listPayments(true);
  const staffRoleIds = getStaffRoleIds();
  const ping = staffRoleIds.length ? staffRoleIds.map((id) => `<@&${id}>`).join(' ') : undefined;

  await interaction.channel
    .send({ content: ping, embeds: emb.buildPaymentListEmbeds(payments) })
    .catch((e) => console.error('[ticket] Gagal kirim payment:', e.message));
}

/**
 * Batalkan order -> reset ticket agar bisa diisi ulang.
 * @param {import('discord.js').ButtonInteraction} interaction
 */
async function handleCancel(interaction) {
  const ticketId = Number(interaction.customId.split(':')[2]);
  const ticket = db.getTicket(ticketId);
  if (!ticket) {
    await interaction.reply({ content: '❌ Ticket tidak ditemukan.', ephemeral: true });
    return;
  }
  if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
    await interaction.reply({ content: '❌ Hanya pemilik ticket atau admin yang dapat membatalkan.', ephemeral: true });
    return;
  }

  db.updateTicket(ticket.id, { status: 'OPEN', details: null, price: null });

  const cancelled = emb
    .baseEmbed()
    .setTitle('❌ ORDER DIBATALKAN')
    .setDescription('Order dibatalkan. Tekan tombol **📝 Isi Data Pesanan** untuk mengisi ulang.');

  await interaction.update({ embeds: [cancelled], components: emb.buildTicketWelcomeComponents() });
}

// --- Fitur ticketing: Claim ticket (admin) ------------------------------------

/**
 * Admin mengklaim ticket -> status HANDLED + pesan welcome diperbarui.
 * @param {import('discord.js').ButtonInteraction} interaction
 */
async function handleClaim(interaction) {
  const ticket = db.getTicketByChannel(interaction.channel.id);
  if (!ticket) {
    await interaction.reply({ content: '❌ Ticket tidak ditemukan di channel ini.', ephemeral: true });
    return;
  }
  if (!isAdmin(interaction.member)) {
    await interaction.reply({ content: '❌ Hanya admin yang dapat mengklaim ticket.', ephemeral: true });
    return;
  }
  if (ticket.status === 'CLOSED') {
    await interaction.reply({ content: '❌ Ticket ini sudah ditutup.', ephemeral: true });
    return;
  }
  if (ticket.claimed_by && ticket.claimed_by !== interaction.user.id) {
    await interaction.reply({
      content: `⚠️ Ticket ini sudah diklaim oleh <@${ticket.claimed_by}>.`,
      ephemeral: true,
    });
    return;
  }

  const claimed = db.claimTicket(ticket.id, interaction.user.id);

  // Perbarui pesan welcome: status jadi DIKLAIM + tombol claim dinonaktifkan.
  const welcomeId = db.getSetting(`ticket_welcome:${interaction.channel.id}`);
  if (welcomeId) {
    const msg = await interaction.channel.messages.fetch(welcomeId).catch(() => null);
    if (msg) {
      await msg
        .edit({
          embeds: [
            emb.buildTicketWelcomeEmbed(
              claimed.product_type,
              `<@${claimed.user_id}>`,
              claimed.claimed_by
            ),
          ],
          components: emb.buildTicketWelcomeComponents(true),
        })
        .catch(() => {});
    }
  }

  await interaction.reply({
    content: `<@${interaction.user.id}>`,
    embeds: [emb.buildClaimEmbed(claimed, `<@${interaction.user.id}>`)],
  });
}

// --- Fitur ticketing: Buyer minta tutup ---------------------------------------

/**
 * Buyer meminta admin menutup ticket (admin tetap yang menutup).
 * Ada cooldown 5 menit agar tidak spam.
 * @param {import('discord.js').ButtonInteraction} interaction
 */
async function handleRequestClose(interaction) {
  const ticket = db.getTicketByChannel(interaction.channel.id);
  if (!ticket) {
    await interaction.reply({ content: '❌ Ticket tidak ditemukan di channel ini.', ephemeral: true });
    return;
  }

  if (interaction.user.id !== ticket.user_id) {
    if (isAdmin(interaction.member)) {
      await interaction.reply({
        content: '💡 Admin bisa langsung menekan tombol **🔒 Tutup Ticket** di pesan welcome.',
        ephemeral: true,
      });
    } else {
      await interaction.reply({
        content: '❌ Hanya pemilik ticket yang dapat meminta penutupan.',
        ephemeral: true,
      });
    }
    return;
  }

  // Cooldown 5 menit agar tidak spam ping admin.
  const cooldownMs = 5 * 60 * 1000;
  const last = Number(db.getSetting(`reqclose:${ticket.id}`) || 0);
  const elapsed = Date.now() - last;
  if (elapsed < cooldownMs) {
    const mins = Math.ceil((cooldownMs - elapsed) / 60000);
    await interaction.reply({
      content: `⏳ Kamu baru saja meminta penutupan. Coba lagi dalam **${mins} menit**.`,
      ephemeral: true,
    });
    return;
  }
  db.setSetting(`reqclose:${ticket.id}`, String(Date.now()));

  const staffRoleIds = getStaffRoleIds();
  const ping = staffRoleIds.length ? staffRoleIds.map((id) => `<@&${id}>`).join(' ') : '@here';

  await interaction.reply({
    content: ping,
    embeds: [emb.buildRequestCloseEmbed(ticket, `<@${interaction.user.id}>`)],
  });
}

// --- Fitur 7 & 11: Tutup ticket ---------------------------------------------

/**
 * Tutup ticket (khusus admin): kirim DM rating, log riwayat, hapus channel.
 * @param {import('discord.js').Client} client
 * @param {import('discord.js').ButtonInteraction} interaction
 */
async function closeTicket(client, interaction) {
  const ticket = db.getTicketByChannel(interaction.channel.id);
  if (!ticket) {
    await interaction.reply({ content: '❌ Ticket tidak ditemukan di channel ini.', ephemeral: true });
    return;
  }
  if (!isAdmin(interaction.member)) {
    await interaction.reply({ content: '🔒 Hanya admin yang dapat menutup ticket.', ephemeral: true });
    return;
  }

  await interaction.deferReply();

  const closed = db.closeTicket(ticket.id, interaction.user.id);
  const productName = emb.PRODUCT_LABELS[closed.product_type] || closed.product_type;

  // Fitur 7: DM rating otomatis ke member.
  await ratingHandler.sendRatingRequest(client, closed, productName);

  // Fitur 11: log transaksi permanen ke #riwayat-belanja.
  const historyChannel = await client.channels.fetch(config.channels.riwayat).catch(() => null);
  if (historyChannel) {
    const logTicket = { ...closed, channel_name: interaction.channel.name };
    await historyChannel
      .send({ embeds: [emb.buildHistoryEmbed(logTicket, `<@${interaction.user.id}>`)] })
      .catch((e) => console.error('[ticket] Gagal kirim riwayat:', e.message));
  }

  // Auto role level pembelian: semua level yang dicapai disimpan.
  try {
    await roleTier.applyPurchaseRoles({
      guild: interaction.guild,
      userId: closed.user_id,
      notify: true,
      channel: interaction.channel,
    });
  } catch (e) {
    console.warn('[tier] Gagal memberi role pembelian:', e.message);
  }

  // Perbarui leaderboard (berdasarkan total nominal pembelian).
  try {
    await leaderboard.refreshLeaderboardMessage(client);
  } catch (e) {
    console.warn('[leaderboard] Gagal refresh setelah ticket ditutup:', e.message);
  }

  await interaction.editReply({
    content: `🔒 Ticket ditutup oleh <@${interaction.user.id}>. Channel akan dihapus dalam beberapa detik...`,
  });

  const delay = config.ticket?.closeDelayMs ?? 8000;
  setTimeout(() => {
    interaction.channel.delete().catch(() => {});
  }, delay);
}

module.exports = {
  FORM_FIELDS,
  ensurePanel,
  ensureTicketCategory,
  resolveTicketCategory,
  openTicket,
  showForm,
  handleModalSubmit,
  handleConfirm,
  handleCancel,
  handleClaim,
  handleRequestClose,
  migrateOpenTicketsToCategory,
  closeTicket,
};
