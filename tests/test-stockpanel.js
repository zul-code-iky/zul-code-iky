'use strict';

/** Test pemasangan panel stock (/stockpanel, /setupstock) dengan client tiruan. */

const { ROOT, check, done } = require('./helpers');

const config = require(ROOT + '/config.json');
const db = require(ROOT + '/util-database.js');
const emb = require(ROOT + '/util-embed.js');
const stock = require(ROOT + '/handler-stock.js');

db.init();

const state = { send: 0, edit: 0, delete: 0, pin: 0 };
const message = {
  id: 'msg-1',
  pinned: false,
  pin: async () => { state.pin += 1; message.pinned = true; },
  edit: async () => { state.edit += 1; },
  delete: async () => { state.delete += 1; },
};
const channel = {
  id: '111',
  messages: { fetch: async (id) => (id === 'msg-1' ? message : null) },
  send: async () => { state.send += 1; return message; },
};
const client = { channels: { fetch: async (id) => (id === '111' ? channel : null) } };

(async () => {
  check(stock.getStockChannelId() === config.channels.stock, 'fallback channel mengikuti config');

  let result = await stock.installStockPanel(client, { channelId: '111', pin: true });
  check(result.ok === true, 'installStockPanel berhasil');
  check(result.pinned === true && state.pin === 1, 'panel otomatis di-pin');
  check(state.send === 1, 'panel baru dikirim sekali');
  check(db.getSetting('stock_channel') === '111', 'channel tersimpan di DB');
  check(db.getSetting('stock_message_id') === 'msg-1', 'ID pesan panel tersimpan di DB');

  result = await stock.installStockPanel(client, { pin: true });
  check(result.ok === true && state.edit === 1, 'panel lama di-edit, bukan dikirim ulang');
  check(state.send === 1, 'tidak ada duplikat pesan panel');

  result = await stock.installStockPanel(client, { channelId: '111', sendNew: true });
  check(result.ok === true && state.delete === 1, 'opsi baru menghapus panel lama');
  check(state.send === 2, 'opsi baru mengirim panel baru');

  const offlineClient = { channels: { fetch: async () => null } };
  result = await stock.installStockPanel(offlineClient, { channelId: '222' });
  check(result.ok === false && /Gagal memasang/.test(result.reason), 'gagal fetch channel dilaporkan');

  db.setSetting('group_link', 'https://a.example.com, https://b.example.com');
  const links = stock.getGroupLinks();
  check(links.length === 2, 'dua link group terbaca dari DB');
  const embedJson = JSON.stringify(emb.buildStockEmbed(db.getProducts(), db.getRates(), links).toJSON());
  check(embedJson.includes('https://a.example.com'), 'link group tampil di embed');
  check(embedJson.includes('https://b.example.com'), 'semua link group tampil di embed');

  db.setSetting('group_link', 'OFF');
  check(stock.getGroupLinks().length === 0, '/setgroup kosongkan menyembunyikan link');

  done();
})().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});
