'use strict';

/**
 * handler-leaderboard.js
 * -----------------------------------------------------------------------------
 * Leaderboard pembelian berdasarkan TOTAL NOMINAL (Rp), bukan jumlah pesanan.
 * Menampilkan peringkat member dengan total belanja tertinggi.
 *
 * Sumber data: ticket CLOSED (price) + balance_adjustments (saldo manual).
 */

const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');

const LIMIT = 10;

function getLeaderboardChannelId() {
  return db.getSetting('leaderboard_channel') || config.channels?.leaderboard || '';
}

function isValidChannelId(id) {
  const s = String(id || '');
  return Boolean(s) && !s.startsWith('ID_') && !s.startsWith('CHANNEL');
}

async function deleteLeaderboardMessage(client) {
  const msgId = db.getSetting('leaderboard_message_id');
  const channelId = db.getSetting('leaderboard_message_channel') || getLeaderboardChannelId();

  db.setSetting('leaderboard_message_id', '');
  db.setSetting('leaderboard_message_channel', '');

  if (!msgId || !isValidChannelId(channelId)) return false;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  const message = await channel?.messages?.fetch(msgId).catch(() => null);
  if (!message) return false;
  await message.delete().catch(() => {});
  return true;
}

function buildPayload() {
  const entries = db.getTopSpenders(LIMIT);
  return { embeds: [emb.buildLeaderboardEmbed(entries, { updatedAt: new Date() })] };
}

async function ensureLeaderboardMessage(client) {
  const channelId = getLeaderboardChannelId();
  if (!isValidChannelId(channelId)) return null;

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) {
    console.warn(`[leaderboard] Channel leaderboard tidak ditemukan (${channelId}).`);
    return null;
  }

  const payload = buildPayload();
  const msgId = db.getSetting('leaderboard_message_id');
  let message = msgId ? await channel.messages.fetch(msgId).catch(() => null) : null;

  if (message) {
    await message.edit(payload).catch((e) => console.error('[leaderboard] Gagal edit:', e.message));
    db.setSetting('leaderboard_message_channel', channel.id);
    return message;
  }

  message = await channel.send(payload);
  db.setSetting('leaderboard_message_id', message.id);
  db.setSetting('leaderboard_message_channel', channel.id);
  return message;
}

async function refreshLeaderboardMessage(client) {
  const channelId = getLeaderboardChannelId();
  if (!isValidChannelId(channelId)) return null;

  const msgId = db.getSetting('leaderboard_message_id');
  if (!msgId) return ensureLeaderboardMessage(client);

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) return null;

  const message = await channel.messages.fetch(msgId).catch(() => null);
  if (!message) return ensureLeaderboardMessage(client);

  await message.edit(buildPayload()).catch((e) => console.error('[leaderboard] Gagal refresh:', e.message));
  db.setSetting('leaderboard_message_channel', channel.id);
  return message;
}

async function installLeaderboardPanel(client, { channelId = null, pin = false, sendNew = false } = {}) {
  const oldChannelId = getLeaderboardChannelId();
  if (channelId) db.setSetting('leaderboard_channel', channelId);
  const targetId = getLeaderboardChannelId();

  if (sendNew || (channelId && channelId !== oldChannelId)) {
    await deleteLeaderboardMessage(client).catch(() => {});
  }

  const message = await ensureLeaderboardMessage(client).catch((e) => {
    console.error('[leaderboard] Gagal pasang panel:', e.message);
    return null;
  });

  if (!message) {
    return {
      ok: false,
      channelId: targetId,
      reason:
        `Gagal memasang leaderboard di <#${targetId}>. ` +
        'Pastikan bot punya izin View Channel, Send Messages, dan Embed Links.',
    };
  }

  let pinned = Boolean(message.pinned);
  if (pin && !pinned) {
    try {
      await message.pin();
      pinned = true;
    } catch (e) {
      console.warn('[leaderboard] Gagal pin:', e.message);
    }
  }

  return { ok: true, message, pinned, channelId: targetId };
}

module.exports = {
  LIMIT,
  getLeaderboardChannelId,
  ensureLeaderboardMessage,
  refreshLeaderboardMessage,
  installLeaderboardPanel,
  deleteLeaderboardMessage,
};
