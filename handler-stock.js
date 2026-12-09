'use strict';

/**
 * handlers/stockHandler.js
 * -----------------------------------------------------------------------------
 * Fitur 1 & 6 & 9 — Live stock, link group, dan pengumuman restock.
 * Mengelola satu embed stock yang di-edit terus-menerus di channel
 * #informasi-stock.
 */

const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');
const reminderHandler = require('./handler-reminder');

/** Ambil semua link group aktif (DB menang atas config). Link invalid diabaikan. */
function getGroupLinks() {
  const saved = db.getSetting('group_link');
  if (saved === 'OFF') return []; // dihapus manual via /setgroup hapus:true

  const raw = saved || config.brand?.groupLink || '';
  const links = emb.parseHttpUrls(raw);

  if (!links.length && String(raw).trim()) {
    console.warn(
      `[stock] Link group tidak valid, link disembunyikan: ${raw}\n` +
        '        Perbaiki dengan /setgroup atur link:<satu-url-valid> atau /setgroup kosongkan'
    );
  }
  return links;
}

/** Link group pertama (kompatibilitas). */
function getGroupLink() {
  return getGroupLinks()[0] || null;
}

/** Channel stock aktif (DB menang atas config, agar bisa diatur manual). */
function getStockChannelId() {
  return db.getSetting('stock_channel') || config.channels.stock;
}

/**
 * Hapus pesan embed stock yang tersimpan (dipakai saat setup ulang / pindah channel).
 * @param {import('discord.js').Client} client
 * @returns {Promise<boolean>}
 */
async function deleteStockMessage(client) {
  const msgId = db.getSetting('stock_message_id');
  const channelId = db.getSetting('stock_message_channel') || getStockChannelId();

  db.setSetting('stock_message_id', '');
  db.setSetting('stock_message_channel', '');

  if (!msgId) return false;

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) return false;

  const message = await channel.messages.fetch(msgId).catch(() => null);
  if (!message) return false;

  await message.delete().catch(() => {});
  return true;
}

/**
 * Pastikan embed live stock ada. Jika belum ada, kirim baru; jika ada, edit.
 * @param {import('discord.js').Client} client
 */
async function ensureStockMessage(client) {
  const channelId = getStockChannelId();
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) {
    console.warn(
      `[stock] Channel stock tidak ditemukan (${channelId}). ` +
        'Periksa config.channels.stock atau jalankan /setupstock channel:#channel.'
    );
    return null;
  }

  const products = db.getProducts();
  const rates = db.getRates();
  const groupLinks = getGroupLinks();
  const embed = emb.buildStockEmbed(products, rates, groupLinks);
  const components = emb.buildStockComponents(products, groupLinks);

  const msgId = db.getSetting('stock_message_id');
  let message = msgId ? await channel.messages.fetch(msgId).catch(() => null) : null;

  if (message) {
    await message.edit({ embeds: [embed], components }).catch((e) =>
      console.error('[stock] Gagal edit embed:', e.message)
    );
    db.setSetting('stock_message_channel', channel.id);
    return message;
  }

  message = await channel.send({ embeds: [embed], components });
  db.setSetting('stock_message_id', message.id);
  db.setSetting('stock_message_channel', channel.id);
  return message;
}

/**
 * Perbarui embed stock dengan data terbaru (dipakai setelah admin ubah stock/rate/link).
 * @param {import('discord.js').Client} client
 */
async function refreshStockMessage(client) {
  const msgId = db.getSetting('stock_message_id');
  if (!msgId) return ensureStockMessage(client);

  const channel = await client.channels.fetch(getStockChannelId()).catch(() => null);
  if (!channel) return null;

  const message = await channel.messages.fetch(msgId).catch(() => null);
  if (!message) return ensureStockMessage(client);

  const products = db.getProducts();
  const rates = db.getRates();
  const groupLinks = getGroupLinks();
  await message
    .edit({
      embeds: [emb.buildStockEmbed(products, rates, groupLinks)],
      components: emb.buildStockComponents(products, groupLinks),
    })
    .catch((e) => console.error('[stock] Gagal refresh embed:', e.message));
  db.setSetting('stock_message_channel', channel.id);
  return message;
}

/**
 * Pasang / perbarui panel informasi stock (dipakai /stockpanel dan /setupstock).
 * @param {import('discord.js').Client} client
 * @param {{channelId?:string|null, pin?:boolean, sendNew?:boolean}} opts
 * @returns {Promise<{ok:boolean, message?:object, pinned?:boolean, channelId:string, reason?:string}>}
 */
async function installStockPanel(client, { channelId = null, pin = true, sendNew = false } = {}) {
  const oldChannelId = getStockChannelId();

  if (channelId) db.setSetting('stock_channel', channelId);
  const targetId = getStockChannelId();

  // Pindah channel atau minta pesan baru: hapus pesan lama agar tidak dobel.
  if (sendNew || (channelId && channelId !== oldChannelId)) {
    await deleteStockMessage(client).catch(() => {});
  }

  const message = await ensureStockMessage(client).catch((e) => {
    console.error('[stock] Gagal memasang panel:', e.message);
    return null;
  });

  if (!message) {
    return {
      ok: false,
      channelId: targetId,
      reason:
        `Gagal memasang panel stock di <#${targetId}>. ` +
        'Pastikan bot punya izin **View Channel**, **Send Messages**, dan **Embed Links**.',
    };
  }

  let pinned = Boolean(message.pinned);
  if (pin && !pinned) {
    try {
      await message.pin();
      pinned = true;
    } catch (e) {
      console.warn('[stock] Gagal pin panel stock:', e.message);
    }
  }

  return { ok: true, message, pinned, channelId: targetId };
}

/**
 * Kirim pengumuman restock (tag role) ke channel pengumuman.
 * @param {import('discord.js').Client} client
 * @param {{type:string,name:string}} product
 */
async function announceRestock(client, product) {
  const channelId = config.channels.pengumuman || getStockChannelId();
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) return null;

  const roleId = db.getSetting('stock_role') || config.roles?.stockNotif;
  const roleMention = roleId && !String(roleId).startsWith('ROLE_ID') ? `<@&${roleId}>` : '@here';

  try {
    return await channel.send({
      content: roleMention,
      embeds: [emb.buildRestockAnnouncement(product, '')],
    });
  } catch (err) {
    console.error('[stock] Gagal kirim pengumuman:', err.message);
    return null;
  }
}

/**
 * Dipanggil setelah admin mengubah status stock.
 * @param {import('discord.js').Client} client
 * @param {string} type
 * @param {string} status 'TERSEDIA' | 'HABIS'
 */
async function handleStockChange(client, type, status) {
  const product = db.getProduct(type);
  if (!product) return;

  await refreshStockMessage(client);

  if (status === 'TERSEDIA') {
    // Fitur 9: pengumuman tag role.
    await announceRestock(client, product);
    // Fitur 1: DM ke subscriber reminder.
    await reminderHandler.notifyProductRestock(client, product);
  }
}

module.exports = {
  getGroupLinks,
  getGroupLink,
  getStockChannelId,
  deleteStockMessage,
  ensureStockMessage,
  refreshStockMessage,
  installStockPanel,
  announceRestock,
  handleStockChange,
};
