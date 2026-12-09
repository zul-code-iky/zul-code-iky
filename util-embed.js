'use strict';

/**
 * utils/embedBuilder.js
 * -----------------------------------------------------------------------------
 * Kumpulan fungsi pembuat embed & komponen agar tampilan bot konsisten
 * (warna brand #5865F2, format IDR, format tanggal Indonesia).
 */

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');

const config = require('./config.json');

/** Warna tema brand Iky Store. */
const BRAND_COLOR = 0x5865f2;

/**
 * Apakah nilai berupa SATU URL http/https yang valid (aman untuk tombol Link).
 * Ketat karena URL konstruktor tetap menerima string dengan spasi/koma;
 * Discord menolak URL seperti itu dan menggagalkan seluruh komponen.
 */
function isValidHttpUrl(value) {
  if (!value || typeof value !== 'string') return false;

  const raw = value.trim();
  if (!raw || /\s/.test(raw)) return false; // spasi di mana pun = bukan satu URL
  if (raw.includes(',')) return false; // beberapa URL dipisah koma tidak didukung

  const schemes = raw.match(/https?:\/\//gi);
  if (!schemes || schemes.length !== 1) return false; // hanya boleh satu URL

  try {
    const url = new URL(raw);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      Boolean(url.hostname) &&
      url.hostname.includes('.')
    );
  } catch {
    return false;
  }
}

/**
 * Ambil semua URL http/https valid dari satu string.
 * Mendukung beberapa link dipisah koma / spasi / baris baru.
 * @param {string|string[]|null} value
 * @returns {string[]}
 */
function parseHttpUrls(value) {
  if (!value) return [];
  const parts = Array.isArray(value) ? value : String(value).split(/[,\s]+/);
  const seen = new Set();
  const links = [];
  for (const part of parts) {
    const link = String(part).trim();
    if (!link || seen.has(link) || !isValidHttpUrl(link)) continue;
    seen.add(link);
    links.push(link);
  }
  return links;
}

/** Nama pendek dari URL group untuk label tombol. */
function linkName(url, fallback = 'Group Roblox') {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    const slug = parts[parts.length - 1] || '';
    const name = decodeURIComponent(slug).replace(/[-_]+/g, ' ').trim();
    if (!name) return fallback;
    return name.length > 60 ? name.slice(0, 57) + '…' : name;
  } catch {
    return fallback;
  }
}

/** Batas jumlah link group yang bisa dikelola lewat command. */
const MAX_GROUP_LINKS = 20;

/** Batas Discord: 5 baris komponen, 5 tombol per baris. */
const MAX_ACTION_ROWS = 5;
const MAX_BUTTONS_PER_ROW = 5;

/** Susun isi field link group, dipotong agar tidak melebihi 1024 karakter. */
function buildGroupLinksValue(links) {
  const lines = [];
  let used = 0;
  for (const url of links) {
    const line = `• [${linkName(url, 'Kunjungi Group Roblox')}](${url})`;
    if (used + line.length + 1 > 1000) break;
    lines.push(line);
    used += line.length + 1;
  }
  const remaining = links.length - lines.length;
  const suffix = remaining > 0 ? `\n… dan **${remaining}** link lainnya (lihat \`/setgroup daftar\`).` : '';
  return (lines.join('\n') + suffix).slice(0, 1024);
}

/** Emoji per tipe produk. */
const PRODUCT_EMOJI = {
  username: '🎮',
  group: '💰',
  item: '🎁',
  gamepass: '🎫',
};

/** Label tiap tipe produk. */
const PRODUCT_LABELS = {
  username: 'Robux via Username',
  group: 'Group Payout',
  item: 'Item Gift In-Game',
  gamepass: 'Gamepass',
};

/** Deskripsi singkat tiap produk (dipakai di ticket & panel). */
const PRODUCT_DESC = {
  username: 'Robux dikirim langsung via Username. Dijamin 100% masuk tanpa potongan.',
  group: 'Pembayaran/penerimaan Robux melalui Group Roblox (Group Payout).',
  item: 'Item game dikirim langsung ke akun Roblox kamu (Gift In-Game).',
  gamepass: 'Pembelian Gamepass Roblox sesuai permintaan.',
};

// --- Formatter ---------------------------------------------------------------

/** Format angka ke Rupiah: 15000 -> "Rp 15.000". */
function formatIDR(value) {
  const n = Math.round(Number(value) || 0);
  return 'Rp ' + n.toLocaleString('id-ID');
}

/** Format angka dengan pemisah ribuan: 1000 -> "1.000". */
function formatNumber(value) {
  return (Number(value) || 0).toLocaleString('id-ID');
}

/**
 * Format jumlah stok produk untuk ditampilkan: 10000 -> "R$ 10.000".
 * Semua produk (username/group/item/gamepass) memakai satuan Robux.
 * Mengembalikan null bila jumlahnya 0 / belum diatur.
 */
function formatStockAmount(amount) {
  const amt = Math.floor(Number(amount) || 0);
  if (amt <= 0) return null;
  return `R$ ${formatNumber(amt)}`;
}

/** Format tanggal ke "DD/MM/YYYY HH:MM" (waktu lokal server). */
function formatDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (x) => String(x).padStart(2, '0');
  return (
    `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

/** Bintang visual dari jumlah rating. */
function starsText(stars) {
  const filled = '★'.repeat(stars);
  const empty = '☆'.repeat(5 - stars);
  return filled + empty;
}

// --- Embed dasar -------------------------------------------------------------
function baseEmbed() {
  const embed = new EmbedBuilder().setColor(BRAND_COLOR);
  if (config.brand?.thumbnail) embed.setThumbnail(config.brand.thumbnail);
  return embed;
}

// --- Fitur 1: Embed Live Stock ----------------------------------------------
/**
 * Bangun embed live stock.
 * @param {Array} products daftar produk (dari DB)
 * @param {Array} rates daftar rate (dari DB)
 * @param {string|null} groupLink link group Roblox
 */
function buildStockEmbed(products, rates, groupLink) {
  const rateMap = Object.fromEntries(rates.map((r) => [r.type, r]));
  const embed = baseEmbed()
    .setTitle('🛒 IKY STORE — INFORMASI STOCK')
    .setDescription(
      'Daftar produk & ketersediaan stock kami **real-time**.\n' +
        'Klik tombol 🔔 di bawah untuk diingatkan saat stock kembali tersedia.'
    )
    .setFooter({ text: 'Iky Store • Update otomatis' })
    .setTimestamp(new Date());

  if (config.brand?.image) embed.setImage(config.brand.image);

  for (const p of products) {
    const emoji = PRODUCT_EMOJI[p.type] || '📦';
    const status = p.stock_status === 'TERSEDIA' ? '✅ TERSEDIA' : '❌ HABIS';
    const rate = rateMap[p.type]?.price_per_robux ?? 0;
    const stok = formatStockAmount(p.stock_amount);
    embed.addFields({
      name: `${emoji} ${p.name}`,
      value:
        `Status : **${status}**\n` +
        `Stok   : ${stok ? `**${stok}**` : '—'}\n` +
        `Harga  : **${formatIDR(rate)} / Robux**\n` +
        `_${PRODUCT_DESC[p.type] || ''}_`,
      inline: false,
    });
  }

  const links = parseHttpUrls(groupLink);
  if (links.length) {
    embed.addFields({
      name: '🔗 Group Roblox',
      value: buildGroupLinksValue(links),
      inline: false,
    });
  }

  return embed;
}

/**
 * Bangun komponen untuk embed stock: hanya tombol reminder produk.
 * Link group tetap tampil sebagai daftar markdown di dalam embed (tanpa tombol)
 * agar komponen tidak ramai.
 * @param {Array} products
 * @returns {Array<ActionRowBuilder>}
 */
function buildStockComponents(products) {
  const rows = [];
  let row = new ActionRowBuilder();

  for (const p of products) {
    if (row.components.length === MAX_BUTTONS_PER_ROW) {
      rows.push(row);
      if (rows.length === MAX_ACTION_ROWS) {
        row = null;
        break;
      }
      row = new ActionRowBuilder();
    }
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`reminder:toggle:${p.type}`)
        .setLabel(`🔔 ${p.name}`)
        .setStyle(ButtonStyle.Secondary)
    );
  }

  if (row && row.components.length > 0 && rows.length < MAX_ACTION_ROWS) rows.push(row);
  return rows;
}

// --- Fitur 2: Panel belanja --------------------------------------------------
function buildPanelEmbed() {
  const embed = baseEmbed()
    .setTitle('🛍️ IKY STORE — BELANJA SEKARANG')
    .setDescription(
      'Pilih produk yang ingin kamu beli dengan menekan tombol di bawah.\n' +
        'Bot akan otomatis membuat **channel ticket private** untukmu.\n\n' +
        '🎮 **Robux via Username** — 100% masuk tanpa potongan\n' +
        '🎁 **Item Gift In-Game** — gift langsung ke akunmu\n' +
        '🎫 **Gamepass** — beli gamepass Roblox\n' +
        '💰 **Group Payout** — pembayaran via Group Roblox'
    )
    .setFooter({ text: 'Iky Store • Pelayanan cepat & aman' });
  if (config.brand?.image) embed.setImage(config.brand.image);
  return embed;
}

function buildPanelComponents() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket:open:username')
        .setLabel('🎮 Beli Robux via Username')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('ticket:open:item')
        .setLabel('🎁 Beli Item Gift In-Game')
        .setStyle(ButtonStyle.Primary)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket:open:gamepass')
        .setLabel('🎫 Beli Gamepass')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('ticket:open:group')
        .setLabel('💰 Beli Group Payout')
        .setStyle(ButtonStyle.Primary)
    ),
  ];
}

// --- Fitur 2/4/5: Ticket -----------------------------------------------------
function buildTicketWelcomeEmbed(productType, member, claimedBy = null) {
  const emoji = PRODUCT_EMOJI[productType] || '📦';
  const label = PRODUCT_LABELS[productType] || productType;
  const statusLine = claimedBy
    ? `🟢 **DIKLAIM** — sedang dihandle oleh <@${claimedBy}>`
    : '🟡 **BELUM DIKLAIM** — menunggu admin mengambil order ini';
  return baseEmbed()
    .setTitle(`${emoji} Ticket ${label}`)
    .setDescription(
      `Halo ${member}, terima kasih telah berbelanja di **Iky Store**! 🎉\n\n` +
        `${PRODUCT_DESC[productType] || ''}\n\n` +
        'Tekan tombol **📝 Isi Data Pesanan** di bawah untuk mengisi form.\n' +
        'Admin akan segera membantu memproses pesananmu.'
    )
    .addFields({ name: '📌 Status Ticket', value: statusLine, inline: false })
    .setFooter({ text: 'Iky Store • Ticket Private' })
    .setTimestamp(new Date());
}

function buildTicketWelcomeComponents(claimed = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket:form:start')
        .setLabel('📝 Isi Data Pesanan')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('ticket:claim')
        .setLabel(claimed ? '✅ Sudah Diklaim' : '🙋 Claim Ticket')
        .setStyle(claimed ? ButtonStyle.Secondary : ButtonStyle.Primary)
        .setDisabled(claimed),
      new ButtonBuilder()
        .setCustomId('ticket:requestclose')
        .setLabel('🙏 Minta Tutup')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('ticket:close')
        .setLabel('🔒 Tutup Ticket')
        .setStyle(ButtonStyle.Danger)
    ),
  ];
}

/** Embed saat admin mengklaim ticket (Fitur ticketing: status handle). */
function buildClaimEmbed(ticket, adminTag) {
  const label = PRODUCT_LABELS[ticket.product_type] || ticket.product_type;
  return baseEmbed()
    .setTitle('🙋 TICKET DIKLAIM')
    .setDescription(
      `Ticket **${label}** ini sekarang dihandle oleh ${adminTag}.\n\n` +
        'Member cukup mengikuti instruksi admin di channel ini ya. 🙏\n' +
        'Setelah transaksi selesai, admin dapat menekan tombol **🔒 Tutup Ticket**.'
    )
    .setFooter({ text: `Ticket #${ticket.id} • Iky Store` })
    .setTimestamp(new Date());
}

/** Embed saat buyer meminta penutupan ticket. */
function buildRequestCloseEmbed(ticket, buyerTag) {
  const label = PRODUCT_LABELS[ticket.product_type] || ticket.product_type;
  return baseEmbed()
    .setTitle('🙏 PEMOHONAN PENUTUPAN TICKET')
    .setDescription(
      `${buyerTag} meminta ticket **${label}** ini untuk ditutup.\n\n` +
        'Admin, silakan periksa apakah pesanan sudah benar-benar selesai.\n' +
        'Jika ya, tekan tombol **🔒 Tutup Ticket** di pesan welcome. ✅'
    )
    .setFooter({ text: `Ticket #${ticket.id} • Iky Store` })
    .setTimestamp(new Date());
}

/** Embed daftar ticket terbuka (command /tickets). */
function buildTicketsListEmbed(tickets, closedCount) {
  const embed = baseEmbed()
    .setTitle('🎫 DAFTAR TICKET TERBUKA')
    .setFooter({
      text: `${tickets.length} terbuka • ${closedCount} selesai • Iky Store`,
    })
    .setTimestamp(new Date());

  if (!tickets.length) {
    embed.setDescription('🎉 Tidak ada ticket terbuka. Semua order sudah selesai!');
    return embed;
  }

  const STATUS_LABEL = {
    OPEN: '🟡 Terbuka — belum isi form',
    PENDING: '🔵 Menunggu konfirmasi buyer',
    CONFIRMED: '🟠 Dikonfirmasi — menunggu pembayaran',
    HANDLED: '🟢 Sedang dihandle admin',
  };

  const max = 20;
  tickets.slice(0, max).forEach((t) => {
    const label = PRODUCT_LABELS[t.product_type] || t.product_type;
    const status = STATUS_LABEL[t.status] || t.status;
    const claimLine = t.claimed_by ? `Oleh <@${t.claimed_by}>` : 'Belum ada yang claim';
    embed.addFields({
      name: `#${String(t.id).padStart(3, '0')} — ${label}`,
      value:
        `👤 Buyer : <@${t.user_id}>\n` +
        `📌 Status: ${status}\n` +
        `🙋 Admin : ${claimLine}\n` +
        (t.channel_id ? `💬 Channel: <#${t.channel_id}>` : ''),
      inline: false,
    });
  });

  if (tickets.length > max) {
    embed.addFields({
      name: '…',
      value: `_${tickets.length - max} ticket lainnya tidak ditampilkan._`,
      inline: false,
    });
  }
  return embed;
}

/** Embed ringkasan order sebelum konfirmasi (Fitur 4 & 5). */
function buildOrderSummaryEmbed(ticket, product, roblox) {
  const details = safeParse(ticket.details);
  const emoji = PRODUCT_EMOJI[ticket.product_type] || '📦';
  const embed = baseEmbed()
    .setTitle(`${emoji} RINGKASAN ORDER`)
    .setFooter({ text: `Ticket #${ticket.id} • Iky Store` })
    .setTimestamp(new Date());

  embed.addFields(
    { name: '👤 Member', value: `<@${ticket.user_id}>`, inline: true },
    { name: '📦 Produk', value: product?.name || ticket.product_type, inline: true }
  );

  if (roblox) {
    embed.addFields({
      name: '🎮 Akun Roblox',
      value:
        `Username : **${roblox.name}**\n` +
        `Display  : ${roblox.displayName}\n` +
        `User ID  : ${roblox.id}`,
      inline: false,
    });
    if (roblox.avatar) embed.setThumbnail(roblox.avatar);
  }

  if (details.robux) {
    embed.addFields({
      name: '💎 Jumlah Robux',
      value: `${formatNumber(details.robux)} Robux`,
      inline: true,
    });
  }
  if (details.game) embed.addFields({ name: '🗺️ Game/Map', value: details.game, inline: true });
  if (details.item) embed.addFields({ name: '🎁 Item', value: details.item, inline: true });
  if (details.gamepass)
    embed.addFields({ name: '🎫 Gamepass', value: details.gamepass, inline: true });
  if (details.privateServer)
    embed.addFields({ name: '🔗 Private Server', value: details.privateServer, inline: false });
  if (details.groupLink)
    embed.addFields({ name: '🔗 Link Group', value: details.groupLink, inline: false });

  embed.addFields({
    name: '💰 Total Harga',
    value: `**${formatIDR(ticket.price)}**`,
    inline: false,
  });

  // Keterangan penting sesuai jenis produk.
  if (ticket.product_type === 'username') {
    embed.addFields({
      name: '⚠️ Keterangan Penting',
      value:
        '_Robux via Username dijamin **100% masuk** sesuai jumlah pembelian **tanpa potongan apapun**._',
    });
  } else if (ticket.product_type === 'item') {
    embed.addFields({
      name: '⚠️ Keterangan Penting',
      value:
        '_Harap tetap berada (stay) di dalam private server selama proses berlangsung. ' +
        'Admin akan segera memproses pesanan kamu._',
    });
  }

  return embed;
}

function buildOrderSummaryComponents(ticketId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`ticket:confirm:${ticketId}`)
        .setLabel('✅ Konfirmasi Order')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`ticket:cancel:${ticketId}`)
        .setLabel('❌ Batalkan')
        .setStyle(ButtonStyle.Danger)
    ),
  ];
}

// --- Fitur 3: Payment --------------------------------------------------------
function buildPaymentListEmbed(payments) {
  const embed = baseEmbed()
    .setTitle('💳 METODE PEMBAYARAN IKY STORE')
    .setFooter({ text: 'Iky Store • Pastikan transfer sesuai data di atas' })
    .setTimestamp(new Date());

  if (!payments.length) {
    embed.setDescription('Belum ada metode pembayaran yang ditambahkan.');
    return embed;
  }

  for (const p of payments) {
    const hasNumber = p.number && p.number !== '-';
    embed.addFields({
      name: `#${p.id} — ${p.method}${p.active ? '' : ' (nonaktif)'}`,
      value:
        (hasNumber ? `Nomor   : \`${p.number}\`\n` : '') +
        `Atas Nama: **${p.holder_name}**\n` +
        (p.instructions ? `Catatan : ${p.instructions}` : 'Catatan : -') +
        (p.qris_url ? '\nQRIS    : 📷 Lihat gambar di bawah' : ''),
      inline: false,
    });
  }
  return embed;
}

/**
 * Kembalikan embed pembayaran untuk dikirim ke ticket.
 * Jika ada metode dengan QRIS, gambar QRIS dikirim sebagai embed terpisah
 * (Discord hanya mendukung 1 image per embed).
 */
function buildPaymentListEmbeds(payments) {
  const main = buildPaymentListEmbed(payments);
  const embeds = [main];

  const qrisItems = (payments || []).filter((p) => p && p.qris_url);
  qrisItems.forEach((p, index) => {
    const qrisEmbed = baseEmbed()
      .setTitle(`📷 QRIS — ${p.method}`)
      .setImage(p.qris_url)
      .setFooter({ text: 'Iky Store • Scan QRIS untuk membayar' });
    // Timestamp hanya di embed utama agar tidak berisik.
    if (index === 0) qrisEmbed.setTimestamp(new Date());
    embeds.push(qrisEmbed);
  });

  // Discord membatasi 10 embed per pesan.
  return embeds.slice(0, 10);
}

// --- Fitur 7/8: Rating -------------------------------------------------------
function buildRatingRequestEmbed(productName) {
  return baseEmbed()
    .setTitle('📦 Pesanan Selesai!')
    .setDescription(
      'Pesanan kamu telah selesai diproses oleh admin **Iky Store**! 🎉\n' +
        'Yuk berikan rating dan feedback kamu untuk membantu toko kami berkembang 🙏\n\n' +
        `📦 Produk: **${productName}**\n\n` +
        'Pilih jumlah bintang di bawah ini:'
    )
    .setFooter({ text: 'Iky Store • Terima kasih telah berbelanja' })
    .setTimestamp(new Date());
}

function buildRatingComponents(ticketId) {
  const row = new ActionRowBuilder();
  for (let star = 1; star <= 5; star++) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`rating:star:${ticketId}:${star}`)
        .setLabel(`${star} ⭐`)
        .setStyle(star >= 4 ? ButtonStyle.Success : ButtonStyle.Secondary)
    );
  }
  return [row];
}

function buildRatingPostEmbed({ memberTag, stars, feedback, productName, date, adminTag }) {
  const manual = Boolean(adminTag);
  const embed = baseEmbed()
    .setTitle(manual ? '⭐ RATING MANUAL DIBERIKAN' : '⭐ RATING BARU!')
    .setDescription(feedback ? `"${feedback}"` : '_Tanpa feedback tertulis_')
    .addFields(
      { name: '👤 Member', value: memberTag, inline: true },
      { name: '⭐ Rating', value: `${starsText(stars)} (${stars}/5)`, inline: true },
      { name: '📦 Produk', value: productName || '-', inline: true },
      { name: '🕐 Tanggal', value: formatDate(date), inline: false }
    );

  if (manual) {
    embed.addFields({ name: '🛡️ Diberikan oleh', value: adminTag, inline: false });
  }

  return embed.setTimestamp(new Date());
}

// --- Fitur 11: Riwayat transaksi --------------------------------------------
function buildHistoryEmbed(ticket, adminTag) {
  const details = safeParse(ticket.details);
  const product = PRODUCT_LABELS[ticket.product_type] || ticket.product_type;
  const detailParts = [];
  if (details.robux) detailParts.push(`${formatNumber(details.robux)} Robux`);
  if (details.game) detailParts.push(`Game: ${details.game}`);
  if (details.item) detailParts.push(`Item: ${details.item}`);
  if (details.gamepass) detailParts.push(`Gamepass: ${details.gamepass}`);
  if (details.privateServer) detailParts.push(`Server: ${details.privateServer}`);

  return baseEmbed()
    .setTitle('📋 RIWAYAT TRANSAKSI')
    .addFields(
      {
        name: '👤 Member',
        value: `<@${ticket.user_id}> (ID: ${ticket.user_id})`,
        inline: false,
      },
      { name: '📦 Produk', value: product, inline: true },
      { name: '💎 Detail', value: detailParts.join(' • ') || '-', inline: true },
      { name: '💬 Username Roblox', value: details.username || '-', inline: true },
      { name: '💰 Harga', value: formatIDR(ticket.price), inline: true },
      { name: '👨‍💼 Admin', value: adminTag || '-', inline: true },
      { name: '🕐 Waktu', value: formatDate(ticket.closed_at || new Date()), inline: true },
      { name: '🎫 Ticket ID', value: `#${ticket.channel_name || 'ticket-' + ticket.id}`, inline: true },
      { name: '✅ Status', value: 'SELESAI', inline: true }
    )
    .setTimestamp(new Date());
}

// --- Auto role level pembelian ----------------------------------------------
/** Embed notifikasi saat member naik level berdasarkan total pembelian. */
function buildTierUpgradeEmbed({ memberTag, total, tiers }) {
  const list = (tiers || [])
    .map((t) => `• **${t.label}** — min. ${formatIDR(t.minAmount)}`)
    .join('\n');

  return baseEmbed()
    .setTitle('🎉 LEVEL MEMBER BARU!')
    .setDescription(
      (memberTag ? `${memberTag}\n\n` : '') +
        'Terima kasih sudah berbelanja di **Iky Store**! 🙏\n' +
        `Total pembelian kamu sekarang **${formatIDR(total)}**.\n\n` +
        `Level baru yang kamu dapatkan:\n${list}`
    )
    .setFooter({ text: 'Iky Store • Level dihitung dari total pembelian' })
    .setTimestamp(new Date());
}

// --- Leaderboard -------------------------------------------------------------
const RANK_MEDALS = ['🥇', '🥈', '🥉'];

/**
 * Embed leaderboard berdasarkan total nominal pembelian (Rp).
 * @param {Array<{user_id:string,total:number,ticketTotal:number,manualTotal:number,ticketCount:number}>} entries
 */
function buildLeaderboardEmbed(entries, { updatedAt = new Date() } = {}) {
  const lines = (entries || []).map((e, i) => {
    const rank = RANK_MEDALS[i] || `**${i + 1}.**`;
    const detailParts = [];
    if (e.ticketTotal > 0) detailParts.push(`Ticket ${formatIDR(e.ticketTotal)}`);
    if (e.manualTotal > 0) detailParts.push(`Manual ${formatIDR(e.manualTotal)}`);
    const detail = detailParts.length ? `\n> ${detailParts.join(' • ')}` : '';
    return `${rank} <@${e.user_id}>\n> 💰 **${formatIDR(e.total)}**${detail}`;
  });

  return baseEmbed()
    .setTitle('🏆 LEADERBOARD PEMBELIAN — IKY STORE')
    .setDescription(
      lines.length
        ? lines.join('\n\n')
        : 'Belum ada data pembelian. Leaderboard akan muncul setelah ada transaksi selesai.'
    )
    .addFields({
      name: '📌 Catatan',
      value:
        'Peringkat dihitung dari **total nominal pembelian (Rp)**, bukan jumlah pesanan.\n' +
        'Termasuk transaksi ticket selesai + saldo manual admin.',
      inline: false,
    })
    .setFooter({ text: 'Iky Store • Leaderboard diperbarui otomatis' })
    .setTimestamp(updatedAt instanceof Date ? updatedAt : new Date());
}

// --- Guardian channel -------------------------------------------------------
/** Defang link agar tidak bisa diklik dari log. */
function defangLinks(text) {
  return String(text || '')
    .replace(/https:\/\//gi, 'hxxps://')
    .replace(/http:\/\//gi, 'hxxp://');
}

/**
 * Embed log aksi guardian (hapus pesan + kick).
 * @param {object} opts
 * @param {string} opts.userTag
 * @param {string} opts.userId
 * @param {'KICKED'|'EXEMPT_ADMIN'|'EXEMPT_OWNER'|'FAILED'} opts.action
 * @param {string} [opts.reason]
 * @param {string} [opts.content]
 * @param {string[]} [opts.attachments]
 * @param {number} [opts.purged]
 * @param {string} [opts.channelName]
 * @param {boolean} [opts.deleted]
 */
function buildGuardianEmbed({
  userTag = '-',
  userId = '-',
  action = 'KICKED',
  reason = '',
  content = '',
  attachments = [],
  purged = 0,
  channelName = 'guardian-iky',
  deleted = true,
  dm = '',
} = {}) {
  const meta = {
    KICKED: { title: '🚨 Guardian — User Di-kick', color: 0xed4245 },
    EXEMPT_ADMIN: { title: '🛡️ Guardian — Admin Dikecualikan', color: 0xfaa61a },
    EXEMPT_OWNER: { title: '🛡️ Guardian — Owner Dikecualikan', color: 0xfaa61a },
    FAILED: { title: '⚠️ Guardian — Kick Gagal', color: 0xfaa61a },
  }[action] || { title: '🛡️ Guardian', color: 0xfaa61a };

  const isi = String(content || '')
    .replace(/`/g, "'")
    .trim()
    .slice(0, 900);
  const safeContent = isi ? defangLinks(isi) : '(tanpa teks)';

  const embed = new EmbedBuilder()
    .setColor(meta.color)
    .setTitle(meta.title)
    .addFields(
      { name: '👤 User', value: `${userTag} (\`${userId}\`)`, inline: true },
      {
        name: '🧹 Pesan',
        value: deleted ? `Dihapus${purged > 0 ? ` + ${purged} pesan lama` : ''}` : 'Gagal dihapus',
        inline: true,
      },
      { name: '📍 Channel', value: `#${channelName}`, inline: true }
    )
    .addFields({ name: '💬 Isi Pesan', value: `\`\`\`${safeContent}\`\`\`` })
    .setFooter({ text: 'Iky Store • Auto Guardian' })
    .setTimestamp(new Date());

  if (attachments.length > 0) {
    embed.addFields({
      name: '📎 Lampiran',
      value: attachments.map((a) => `• ${String(a).slice(0, 120)}`).join('\n').slice(0, 1024),
    });
  }
  if (reason) {
    embed.addFields({ name: 'ℹ️ Keterangan', value: String(reason).slice(0, 1024) });
  }
  if (dm) {
    const dmLabel =
      { SENT: '✅ Terkirim', FAILED: '❌ Gagal (DM ditutup?)', SKIPPED: '— Tidak dikirim' }[dm] ||
      String(dm);
    embed.addFields({ name: '📨 DM Peringatan', value: dmLabel, inline: true });
  }

  return embed;
}

/**
 * Embed DM peringatan ke pengirim yang mengetik di channel guardian.
 * Dikirim SEBELUM kick agar user masih bisa menerima DM.
 */
function buildGuardianWarningEmbed({ guildName = 'Iky Store', channelName = 'guardian-iky' } = {}) {
  return new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('⚠️ PERINGATAN GUARDIAN')
    .setDescription(
      `Pesan kamu di channel **#${channelName}** di server **${guildName}** terdeteksi.\n\n` +
        'Channel tersebut adalah **channel jebakan** untuk mendeteksi scammer & penyebar link phishing. ' +
        'Siapa pun yang mengetik di sana akan otomatis **di-kick** dari server.\n\n' +
        '📌 Pesan kamu sudah dihapus. Kamu bisa bergabung kembali lewat invite resmi, ' +
        'tetapi **jangan mengetik di channel guardian**.\n\n' +
        'Jika kamu merasa ini kesalahan, hubungi admin lewat ticket resmi.'
    )
    .setFooter({ text: 'Iky Store • Auto Guardian' })
    .setTimestamp(new Date());
}

/**
 * Embed panel peringatan yang dipasang (dan di-pin) di channel guardian.
 * Dibaca member sebelum mereka tergoda mengetik.
 */
function buildGuardianPanelEmbed({ guildName = 'Iky Store', channelName = 'guardian-iky' } = {}) {
  return new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle('🚨 CHANNEL GUARDIAN — JANGAN KETIK APA PUN')
    .setDescription(
      `Channel **#${channelName}** di **${guildName}** adalah **channel jebakan** ` +
        'untuk mendeteksi scammer & penyebar link phishing.\n\n' +
        '**Kamu aman selama tidak mengetik di sini.** Membaca, melihat, atau scroll ' +
        'channel ini tidak akan membuatmu di-kick.\n\n' +
        'Satu pesan saja — termasuk sapaan, emoji, atau sticker — akan langsung ditindak.'
    )
    .addFields(
      {
        name: '🚫 Jika kamu mengetik',
        value: 'Pesan dihapus + kamu **di-kick otomatis** dari server.',
        inline: true,
      },
      {
        name: '📩 Sebelum di-kick',
        value: 'Kamu menerima **DM peringatan** dari bot.',
        inline: true,
      },
      {
        name: '🛡️ Fungsi channel',
        value: 'Menjebak scammer & penyebar link phishing yang mengirim pesan di channel random.',
        inline: false,
      },
      {
        name: '✅ Bisa kembali?',
        value: 'Bisa, lewat invite resmi. Jangan mengetik di channel ini lagi.',
        inline: true,
      },
      {
        name: '📌 Butuh bantuan?',
        value: 'Buka ticket di channel belanja. Jangan bertanya di channel ini.',
        inline: true,
      }
    )
    .setFooter({ text: 'Iky Store • Auto Guardian' })
    .setTimestamp(new Date());
}

// --- Fitur 9: Pengumuman restock --------------------------------------------
function buildRestockAnnouncement(product, roleMention) {
  const isUsername = product.type === 'username';
  const title = isUsername
    ? '🔔 STOCK ROBUX VIA USERNAME TERSEDIA!'
    : `🔔 STOCK ${product.name.toUpperCase()} TERSEDIA!`;

  const stok = formatStockAmount(product.stock_amount);

  const embed = baseEmbed()
    .setTitle(title)
    .setDescription(
      `${roleMention}\n\n` +
        `💎 Stok **${product.name}** kini sudah tersedia!\n` +
        (stok ? `💰 Jumlah tersedia: **${stok}**\n` : '') +
        `🛒 Segera buka ticket di <#${config.channels.belanja}> sebelum kehabisan.\n` +
        (isUsername ? '✅ 100% Robux masuk tanpa potongan!' : '')
    )
    .setTimestamp(new Date());
  return embed;
}

// --- Fitur 10: Calculator ----------------------------------------------------
/**
 * @param {{label:string, rate:number, robux:number, price:number}[]} results
 * @param {{kind:string,value:number}} input
 */
function buildCalcEmbed(results, input) {
  const embed = baseEmbed()
    .setTitle('💱 KALKULATOR ROBUX — IKY STORE')
    .setTimestamp(new Date());

  const lines = results.map((r) => {
    if (input.kind === 'robux') {
      return `**${r.label}** : ${formatNumber(r.robux)} Robux = ${formatIDR(r.price)}`;
    }
    return `**${r.label}** : ${formatIDR(input.value)} = ${formatNumber(r.robux)} Robux`;
  });

  embed.setDescription(lines.join('\n'));
  embed.setFooter({ text: 'Iky Store • Harga dapat berubah sewaktu-waktu' });
  return embed;
}

// --- Fitur 12: Profil Roblox -------------------------------------------------
function buildRobloxProfileEmbed(roblox) {
  const embed = baseEmbed()
    .setTitle('✅ Username Roblox Ditemukan')
    .setDescription(
      `📛 Display Name : **${roblox.displayName}**\n` +
        `🎮 Username     : \`${roblox.name}\`\n` +
        `🆔 User ID      : ${roblox.id}\n` +
        `📅 Dibuat       : ${roblox.created ? formatDate(new Date(roblox.created)) : '-'}`
    )
    .setFooter({ text: 'Iky Store • Validasi akun Roblox' });
  if (roblox.avatar) embed.setThumbnail(roblox.avatar);
  return embed;
}

// --- Util --------------------------------------------------------------------
function safeParse(json) {
  if (!json) return {};
  if (typeof json === 'object') return json;
  try {
    return JSON.parse(json);
  } catch {
    return {};
  }
}

module.exports = {
  BRAND_COLOR,
  PRODUCT_EMOJI,
  PRODUCT_LABELS,
  PRODUCT_DESC,
  isValidHttpUrl,
  parseHttpUrls,
  linkName,
  MAX_GROUP_LINKS,
  formatIDR,
  formatNumber,
  formatStockAmount,
  formatDate,
  starsText,
  baseEmbed,
  safeParse,
  buildStockEmbed,
  buildStockComponents,
  buildPanelEmbed,
  buildPanelComponents,
  buildTicketWelcomeEmbed,
  buildTicketWelcomeComponents,
  buildClaimEmbed,
  buildRequestCloseEmbed,
  buildTicketsListEmbed,
  buildOrderSummaryEmbed,
  buildOrderSummaryComponents,
  buildPaymentListEmbed,
  buildPaymentListEmbeds,
  buildRatingRequestEmbed,
  buildRatingComponents,
  buildRatingPostEmbed,
  buildTierUpgradeEmbed,
  buildLeaderboardEmbed,
  buildGuardianEmbed,
  buildGuardianWarningEmbed,
  buildGuardianPanelEmbed,
  buildHistoryEmbed,
  buildRestockAnnouncement,
  buildCalcEmbed,
  buildRobloxProfileEmbed,
};
