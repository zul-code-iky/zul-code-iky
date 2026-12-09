'use strict';

/**
 * handler-guardian.js
 * -----------------------------------------------------------------------------
 * Channel jebakan (#guardian-iky).
 * Siapa pun yang mengirim pesan di channel ini akan:
 *   1. pesannya langsung dihapus,
 *   2. di-kick dari server (kecuali admin/owner/bot),
 *   3. dicatat ke channel log guardian.
 *
 * Pengaturan disimpan di database (bisa diubah tanpa restart):
 *   guardian_channel, guardian_log, guardian_enabled
 * Nilai config.json dipakai sebagai fallback.
 */

const { PermissionFlagsBits } = require('discord.js');
const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');
const { isAdmin } = require('./util-permissions');

const SETTING_CHANNEL = 'guardian_channel';
const SETTING_LOG = 'guardian_log';
const SETTING_ENABLED = 'guardian_enabled';
const SETTING_PANEL = 'guardian_panel_message';

/** Cooldown in-memory agar spam cepat tidak menghasilkan banyak kick/log. */
const recent = new Map();

function cleanId(value) {
  const s = typeof value === 'string' ? value.trim() : '';
  return s && !s.startsWith('CHANNEL_ID') ? s : '';
}

/** Baca pengaturan guardian: DB -> config.json -> default. */
function getSettings() {
  const channelId =
    cleanId(db.getSetting(SETTING_CHANNEL)) || cleanId(config.channels?.guardian);
  const logChannelId =
    cleanId(db.getSetting(SETTING_LOG)) || cleanId(config.channels?.guardianLog);

  const enabledSetting = db.getSetting(SETTING_ENABLED);
  const enabled =
    enabledSetting === null || enabledSetting === undefined
      ? config.guardian?.enabled !== false
      : String(enabledSetting) === '1';

  return { channelId, logChannelId, enabled };
}

/** Apakah channel ini channel guardian yang aktif? */
function isGuardianChannel(channelId) {
  const s = getSettings();
  return Boolean(s.enabled && s.channelId && channelId === s.channelId);
}

/** Hapus pesan, kembalikan true bila berhasil. */
async function safeDelete(message) {
  try {
    await message.delete();
    return true;
  } catch (e) {
    console.warn('[guardian] Gagal hapus pesan:', e.message);
    return false;
  }
}

/**
 * Bersihkan pesan-pesan lama dari user yang sama di channel guardian.
 * Maksimal `limit` pesan terakhir (14 hari terakhir, batas bulk delete Discord).
 */
async function purgeUserMessages(channel, userId, limit = 50) {
  if (!channel?.messages?.fetch) return 0;

  try {
    const max = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const fetched = await channel.messages.fetch({ limit: max });
    const filtered = fetched?.filter
      ? fetched.filter((m) => m.author?.id === userId)
      : [];
    const list = filtered?.values ? [...filtered.values()] : [...filtered];
    const fresh = list.filter(
      (m) =>
        !m.pinned &&
        Date.now() - (m.createdTimestamp || 0) < 14 * 24 * 60 * 60 * 1000
    );
    if (fresh.length === 0) return 0;

    if (fresh.length === 1) {
      await fresh[0].delete().catch(() => {});
      return 1;
    }

    if (typeof channel.bulkDelete === 'function') {
      await channel.bulkDelete(fresh, true);
      return fresh.length;
    }

    let count = 0;
    for (const msg of fresh) {
      try {
        await msg.delete();
        count++;
      } catch {
        /* lewati */
      }
    }
    return count;
  } catch (e) {
    console.warn('[guardian] Gagal membersihkan pesan lama:', e.message);
    return 0;
  }
}

/**
 * Kirim DM peringatan ke pengirim (dilakukan SEBELUM kick agar DM masih bisa
 * terkirim — setelah di-kick bot tidak lagi berbagi server dengan user).
 * @returns {'SENT'|'FAILED'|'SKIPPED'}
 */
async function sendWarningDm(member, guild, channelName) {
  if (!member?.send) return 'SKIPPED';
  try {
    await member.send({
      embeds: [
        emb.buildGuardianWarningEmbed({
          guildName: guild?.name || 'Iky Store',
          channelName: channelName || 'guardian-iky',
        }),
      ],
    });
    return 'SENT';
  } catch (e) {
    console.warn(`[guardian] Gagal kirim DM ke ${member.id}: ${e.message}`);
    return 'FAILED';
  }
}

/** Kirim log ke channel log guardian (fallback ke console). */
async function sendLog(client, settings, message, result) {
  const embed = emb.buildGuardianEmbed({
    userTag: result.userTag,
    userId: result.userId,
    action: result.action,
    reason: result.reason,
    content: message.content || '',
    attachments: [...(message.attachments?.values?.() || [])].map((a) => a.name || 'file'),
    purged: result.purged,
    channelName: message.channel?.name || 'guardian-iky',
    deleted: result.deleted,
    dm: result.dm,
  });

  const label = `${result.action} ${result.userTag} (${result.userId})`;
  const extra = result.reason ? ` — ${result.reason}` : '';

  if (settings.logChannelId && client?.channels?.fetch) {
    try {
      const channel = await client.channels.fetch(settings.logChannelId);
      if (channel?.send) {
        await channel.send({ embeds: [embed] });
        return;
      }
    } catch (e) {
      console.warn('[guardian] Gagal kirim log:', e.message);
    }
  }

  console.log(`[guardian] ${label}${extra}`);
}

/**
 * Pasang / perbarui embed panel peringatan di channel guardian.
 * Pesan lama (jika tersimpan di database) diedit agar tidak menumpuk,
 * lalu di-pin supaya selalu terlihat member.
 * @returns {Promise<{ok: boolean, reason?: string, message?: object, channel?: object, created?: boolean}>}
 */
async function postGuardianPanel(client, guild) {
  const settings = getSettings();
  if (!settings.channelId) {
    return { ok: false, reason: 'Channel guardian belum diatur.' };
  }
  if (!guild) {
    return { ok: false, reason: 'Server tidak ditemukan.' };
  }

  const channel =
    guild.channels?.cache?.get?.(settings.channelId) ||
    (await guild.channels?.fetch?.(settings.channelId).catch(() => null));
  if (!channel?.isTextBased?.()) {
    return {
      ok: false,
      reason: 'Channel guardian tidak ditemukan atau bukan channel teks.',
    };
  }

  const payload = {
    embeds: [
      emb.buildGuardianPanelEmbed({
        guildName: guild.name || 'Iky Store',
        channelName: channel.name || 'guardian-iky',
      }),
    ],
  };

  let created = false;
  let message = null;
  const storedId = cleanId(db.getSetting(SETTING_PANEL));

  if (storedId && channel.messages?.fetch) {
    try {
      const existing = await channel.messages.fetch(storedId);
      message = await existing.edit(payload);
    } catch {
      message = null; // pesan lama sudah dihapus / tidak bisa diedit
    }
  }

  if (!message) {
    message = await channel.send(payload);
    created = true;
    db.setSetting(SETTING_PANEL, message.id);
  }

  if (typeof message.pin === 'function' && message.pinned !== true) {
    try {
      await message.pin();
    } catch (e) {
      console.warn('[guardian] Gagal pin panel guardian:', e.message);
    }
  }

  return { ok: true, message, channel, created };
}

/**
 * Pastikan panel guardian ada saat bot start.
 * Hanya berjalan bila guardian aktif dan channel sudah diatur.
 */
async function ensureGuardianPanel(client, guild) {
  const settings = getSettings();
  if (!settings.enabled || !settings.channelId) {
    return { ok: false, skipped: true, reason: 'Guardian nonaktif / belum diatur.' };
  }
  return postGuardianPanel(client, guild);
}

/**
 * Proses satu pesan. Mengembalikan true bila pesan ditangani guardian
 * (termasuk saat aksi gagal), sehingga handler lain tidak ikut jalan.
 */
async function handleMessage(message, client) {
  const settings = getSettings();
  if (!settings.enabled || !settings.channelId) return false;
  if (!message?.guild || !message.channel) return false;
  const inGuardian =
    message.channel.id === settings.channelId ||
    message.channel.parentId === settings.channelId;
  if (!inGuardian) return false;

  // Pesan sistem (pin, join, dsb.) tidak perlu diproses.
  if (message.system) return true;

  const author = message.author || {};
  const userId = author.id;
  if (!userId) return true;

  // Pesan milik bot sendiri (panel peringatan / pesan internal) tidak boleh
  // dihapus, kalau tidak panel guardian akan menghapus dirinya sendiri.
  if (client?.user?.id && userId === client.user.id) return true;

  const cooldownMs = Math.max(Number(config.guardian?.cooldownMs) || 10000, 0);
  const now = Date.now();
  const last = recent.get(userId) || 0;

  // Spam cepat: pesan tetap dihapus, tapi kick/log tidak diulang.
  if (now - last < cooldownMs) {
    await safeDelete(message);
    return true;
  }
  recent.set(userId, now);

  // Bersihkan map cooldown sesekali.
  if (recent.size > 500) {
    for (const [id, time] of recent) {
      if (now - time > cooldownMs) recent.delete(id);
    }
  }

  const result = {
    userId,
    userTag: author.tag || author.username || userId,
    action: 'KICKED',
    reason: '',
    purged: 0,
    dm: '',
    deleted: await safeDelete(message),
  };

  const guild = message.guild;

  // Bot & webhook tidak bisa di-kick.
  if (message.webhookId || author.bot) {
    result.action = 'FAILED';
    result.reason = message.webhookId
      ? 'Pesan webhook — pengirim tidak bisa di-kick.'
      : 'Akun bot — tidak bisa di-kick.';
    await sendLog(client, settings, message, result);
    return true;
  }

  const member =
    message.member || (await guild.members.fetch(userId).catch(() => null));

  if (!member) {
    result.action = 'FAILED';
    result.reason = 'Member tidak ditemukan di server (mungkin sudah keluar).';
    await sendLog(client, settings, message, result);
    return true;
  }

  // Owner tidak bisa di-kick oleh siapa pun.
  if (member.id === guild.ownerId) {
    result.action = 'EXEMPT_OWNER';
    result.reason = 'Server owner tidak bisa di-kick oleh bot.';
    await sendLog(client, settings, message, result);
    return true;
  }

  // Admin dikecualikan (bisa dimatikan lewat config guardian.exemptAdmins).
  if (config.guardian?.exemptAdmins !== false && isAdmin(member)) {
    result.action = 'EXEMPT_ADMIN';
    result.reason = 'Admin dikecualikan dari auto-kick (guardian.exemptAdmins).';
    await sendLog(client, settings, message, result);
    return true;
  }

  // Bersihkan pesan lama dari user ini sebelum kick.
  result.purged = await purgeUserMessages(
    message.channel,
    userId,
    config.guardian?.purgeLimit ?? 50
  );

  const me = guild.members.me;
  const reason = `Auto-guardian: mengirim pesan di #${message.channel.name || 'guardian-iky'}`;

  if (!me) {
    result.action = 'FAILED';
    result.reason = 'Data bot di server tidak tersedia.';
  } else if (!me.permissions?.has?.(PermissionFlagsBits.KickMembers)) {
    result.action = 'FAILED';
    result.reason = 'Bot tidak punya permission **Kick Members**.';
  } else if (
    member.roles?.highest &&
    me.roles?.highest &&
    member.roles.highest.position >= me.roles.highest.position
  ) {
    result.action = 'FAILED';
    result.reason = 'Role user sama/lebih tinggi dari role bot.';
  } else {
    // DM peringatan dikirim sebelum kick (setelah kick DM tidak bisa dikirim).
    if (config.guardian?.dmWarning !== false) {
      result.dm = await sendWarningDm(
        member,
        guild,
        message.channel.name || 'guardian-iky'
      );
    }
    try {
      await member.kick(reason);
      result.action = 'KICKED';
    } catch (e) {
      result.action = 'FAILED';
      result.reason = e.message;
    }
  }

  await sendLog(client, settings, message, result);
  return true;
}

/** Status untuk command admin. */
function getStatus() {
  const s = getSettings();
  return {
    ...s,
    configured: Boolean(s.channelId),
    exemptAdmins: config.guardian?.exemptAdmins !== false,
    purgeLimit: config.guardian?.purgeLimit ?? 50,
    dmWarning: config.guardian?.dmWarning !== false,
  };
}

/** Reset cooldown (dipakai pengujian). */
function resetCooldown() {
  recent.clear();
}

module.exports = {
  SETTING_CHANNEL,
  SETTING_LOG,
  SETTING_ENABLED,
  SETTING_PANEL,
  getSettings,
  getStatus,
  isGuardianChannel,
  handleMessage,
  purgeUserMessages,
  postGuardianPanel,
  ensureGuardianPanel,
  resetCooldown,
};
