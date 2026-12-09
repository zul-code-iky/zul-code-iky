'use strict';

/**
 * util-database.js
 * -----------------------------------------------------------------------------
 * Lapisan database SQLite (better-sqlite3) untuk Iky Store.
 * Semua tabel dibuat otomatis saat init() dipanggil, dan data awal (rate +
 * produk) di-seed bila belum ada. Semua fungsi di sini bersifat sinkron
 * (better-sqlite3) sehingga aman dipanggil langsung dari event handler.
 */

const path = require('path');

// --- Lokasi file database (satu folder dengan kode) --------------------------
// Bisa diarahkan ke file lain lewat env (dipakai untuk pengujian/staging).
const DB_FILE = (process.env.IKY_DB_FILE || process.env.YAMAS_DB_FILE)
  ? path.resolve(process.env.IKY_DB_FILE || process.env.YAMAS_DB_FILE)
  : path.join(__dirname, 'db.sqlite');

/**
 * Buka database.
 * Prioritas: better-sqlite3 (sesuai spesifikasi). Bila modul native itu tidak
 * bisa dibangun (mis. tanpa compiler), otomatis fallback ke modul bawaan
 * Node.js `node:sqlite` (DatabaseSync) dengan adapter API yang serupa.
 * @param {string} file
 * @returns {object} instance database
 */
function openDatabase(file) {
  try {
    const BetterSqlite3 = require('better-sqlite3');
    const instance = new BetterSqlite3(file);
    instance.pragma('journal_mode = WAL');
    instance.pragma('foreign_keys = ON');
    console.log('[database] Menggunakan better-sqlite3.');
    return instance;
  } catch (err) {
    let raw;
    try {
      const { DatabaseSync } = require('node:sqlite');
      raw = new DatabaseSync(file);
    } catch (e) {
      console.error('❌ Gagal membuka database SQLite.');
      console.error('   - DB file       :', file);
      console.error('   - better-sqlite3:', err && (err.code || err.message) ? `${err.code || ''} ${err.message}`.trim() : err);
      console.error('   - node:sqlite   :', e && (e.code || e.message) ? `${e.code || ''} ${e.message}`.trim() : e);
      console.error('   - Node.js       :', process.version);
      console.error('');
      console.error('➡ Periksa: folder DB ada & writable (mis. mount Volume Railway ke /data),');
      console.error('   atau install better-sqlite3 / gunakan Node 22+ bila fallback node:sqlite dibutuhkan.');
      process.exit(1);
    }
    console.warn(
      `[database] better-sqlite3 tidak tersedia (${err.code || err.message}). ` +
        'Memakai fallback bawaan node:sqlite.'
    );
    // Adapter agar API-nya menyerupai better-sqlite3.
    return {
      _raw: raw,
      exec: (sql) => raw.exec(sql),
      prepare: (sql) => raw.prepare(sql),
      pragma: (statement) => raw.exec(`PRAGMA ${statement};`),
      transaction: (fn) => (...args) => {
        raw.exec('BEGIN');
        try {
          const result = fn(...args);
          raw.exec('COMMIT');
          return result;
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      },
      close: () => raw.close(),
    };
  }
}

const db = openDatabase(DB_FILE);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// --- Konstanta produk --------------------------------------------------------
/** Tipe produk yang dipakai di seluruh bot (kunci konsisten). */
const PRODUCT_TYPES = ['username', 'group', 'item', 'gamepass'];

/** Label default tiap tipe produk. */
const DEFAULT_LABELS = {
  username: 'Robux via Username',
  group: 'Group Payout',
  item: 'Item Gift In-Game',
  gamepass: 'Gamepass',
};

/** Rate default (IDR per 1 Robux). Admin bisa mengubah via /setrate. */
const DEFAULT_RATES = {
  username: 15,
  group: 14,
  item: 18,
  gamepass: 16,
};

/** Status stock yang valid. */
const STOCK_STATUS = ['TERSEDIA', 'HABIS'];

// --- Helper waktu ------------------------------------------------------------
function nowISO() {
  return new Date().toISOString();
}

// --- Inisialisasi skema ------------------------------------------------------
function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS rates (
      type            TEXT PRIMARY KEY,
      label           TEXT NOT NULL,
      price_per_robux REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS products (
      type         TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      stock_status TEXT NOT NULL DEFAULT 'HABIS',
      stock_amount INTEGER NOT NULL DEFAULT 0,
      updated_at   TEXT
    );

    CREATE TABLE IF NOT EXISTS payments (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      method       TEXT NOT NULL,
      number       TEXT NOT NULL,
      holder_name  TEXT NOT NULL,
      instructions TEXT,
      qris_url     TEXT,
      active       INTEGER NOT NULL DEFAULT 1,
      created_at   TEXT NOT NULL,
      updated_at   TEXT
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      channel_id   TEXT,
      user_id      TEXT NOT NULL,
      user_tag     TEXT,
      product_type TEXT NOT NULL,
      details      TEXT,
      price        REAL,
      status       TEXT NOT NULL DEFAULT 'OPEN',
      claimed_by   TEXT,
      created_at   TEXT NOT NULL,
      closed_at    TEXT
    );

    CREATE TABLE IF NOT EXISTS ratings (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id  INTEGER NOT NULL UNIQUE,
      user_id    TEXT NOT NULL,
      stars      INTEGER NOT NULL,
      feedback   TEXT,
      admin_id   TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reminders (
      user_id      TEXT NOT NULL,
      product_type TEXT NOT NULL,
      created_at   TEXT NOT NULL,
      PRIMARY KEY (user_id, product_type)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS balance_adjustments (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    TEXT NOT NULL,
      amount     REAL NOT NULL,
      note       TEXT,
      admin_id   TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // Migrasi: tambah kolom stock_amount untuk database lama (jumlah stok
  // tersedia per produk, contoh: 10000 Robux). Aman dijalankan berulang.
  try {
    db.exec('ALTER TABLE products ADD COLUMN stock_amount INTEGER NOT NULL DEFAULT 0');
  } catch (e) {
    if (!/duplicate column|already exists/i.test(String(e?.message || ''))) throw e;
  }

  // Migrasi: tambah kolom admin_id untuk rating manual oleh admin.
  // Rating otomatis (dari buyer) tidak mengisi kolom ini.
  try {
    db.exec('ALTER TABLE ratings ADD COLUMN admin_id TEXT');
  } catch (e) {
    if (!/duplicate column|already exists/i.test(String(e?.message || ''))) throw e;
  }

  // Migrasi: tambah kolom qris_url untuk gambar QRIS pada metode pembayaran.
  try {
    db.exec('ALTER TABLE payments ADD COLUMN qris_url TEXT');
  } catch (e) {
    if (!/duplicate column|already exists/i.test(String(e?.message || ''))) throw e;
  }

  // Seed rate & produk default bila belum ada.
  const insertRate = db.prepare(
    'INSERT OR IGNORE INTO rates (type, label, price_per_robux) VALUES (?, ?, ?)'
  );
  const insertProduct = db.prepare(
    'INSERT OR IGNORE INTO products (type, name, stock_status, updated_at) VALUES (?, ?, ?, ?)'
  );
  const seed = db.transaction(() => {
    for (const type of PRODUCT_TYPES) {
      insertRate.run(type, DEFAULT_LABELS[type], DEFAULT_RATES[type]);
      insertProduct.run(type, DEFAULT_LABELS[type], 'HABIS', nowISO());
    }
  });
  seed();

  return db;
}

// --- Settings (key/value) ----------------------------------------------------
function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value === null || value === undefined ? null : String(value));
  return getSetting(key);
}

/**
 * Buat snapshot database yang konsisten ke file lain memakai `VACUUM INTO`.
 * Aman dipanggil saat bot berjalan dan tetap menyertakan data yang masih di WAL.
 * @param {string} file path tujuan
 * @returns {string} path absolut file backup
 */
function backupTo(file) {
  const target = path.resolve(file);
  const escaped = target.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  return target;
}

// --- Rates -------------------------------------------------------------------
function getRates() {
  return db.prepare('SELECT * FROM rates').all();
}

function getRate(type) {
  return db.prepare('SELECT * FROM rates WHERE type = ?').get(type) || null;
}

function setRate(type, pricePerRobux) {
  db.prepare(
    `INSERT INTO rates (type, label, price_per_robux) VALUES (?, ?, ?)
     ON CONFLICT(type) DO UPDATE SET price_per_robux = excluded.price_per_robux`
  ).run(type, DEFAULT_LABELS[type] || type, pricePerRobux);
  return getRate(type);
}

// --- Products / stock --------------------------------------------------------
function getProducts() {
  return db.prepare('SELECT * FROM products').all();
}

function getProduct(type) {
  return db.prepare('SELECT * FROM products WHERE type = ?').get(type) || null;
}

function setStock(type, status, amount = null) {
  const hasAmount = amount !== null && amount !== undefined && String(amount).trim() !== '';
  if (hasAmount) {
    const amt = Math.max(0, Math.floor(Number(amount) || 0));
    db.prepare(
      'UPDATE products SET stock_status = ?, stock_amount = ?, updated_at = ? WHERE type = ?'
    ).run(status, amt, nowISO(), type);
  } else {
    db.prepare('UPDATE products SET stock_status = ?, updated_at = ? WHERE type = ?').run(
      status,
      nowISO(),
      type
    );
  }
  return getProduct(type);
}

/** Simpan jumlah stok (Robux) tersedia untuk sebuah produk. */
function setStockAmount(type, amount) {
  const amt = Math.max(0, Math.floor(Number(amount) || 0));
  db.prepare('UPDATE products SET stock_amount = ?, updated_at = ? WHERE type = ?').run(
    amt,
    nowISO(),
    type
  );
  return getProduct(type);
}

// --- Payments ----------------------------------------------------------------
function addPayment({ method, number, holder_name, instructions, qris_url }) {
  const info = db
    .prepare(
      `INSERT INTO payments (method, number, holder_name, instructions, qris_url, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    )
    .run(method, number, holder_name, instructions || null, qris_url || null, nowISO());
  return getPayment(info.lastInsertRowid);
}

function getPayment(id) {
  return db.prepare('SELECT * FROM payments WHERE id = ?').get(id) || null;
}

function listPayments(activeOnly = false) {
  const sql = activeOnly
    ? 'SELECT * FROM payments WHERE active = 1 ORDER BY id ASC'
    : 'SELECT * FROM payments ORDER BY id ASC';
  return db.prepare(sql).all();
}

/** Field yang boleh diubah via /payment update. */
const PAYMENT_FIELDS = ['method', 'number', 'holder_name', 'instructions', 'qris_url', 'active'];

function updatePayment(id, field, value) {
  if (!PAYMENT_FIELDS.includes(field)) throw new Error(`Field tidak valid: ${field}`);
  let val = value;
  if (field === 'active') val = value ? 1 : 0;
  // String kosong = hapus gambar QRIS.
  if (field === 'qris_url' && typeof val === 'string' && !val.trim()) val = null;
  db.prepare(`UPDATE payments SET ${field} = ?, updated_at = ? WHERE id = ?`).run(
    val,
    nowISO(),
    id
  );
  return getPayment(id);
}

function deletePayment(id) {
  return db.prepare('DELETE FROM payments WHERE id = ?').run(id).changes > 0;
}

// --- Tickets -----------------------------------------------------------------
function createTicket({ channel_id, user_id, user_tag, product_type }) {
  const info = db
    .prepare(
      `INSERT INTO tickets (channel_id, user_id, user_tag, product_type, status, created_at)
       VALUES (?, ?, ?, ?, 'OPEN', ?)`
    )
    .run(channel_id, user_id, user_tag || null, product_type, nowISO());
  return getTicket(info.lastInsertRowid);
}

function getTicket(id) {
  return db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) || null;
}

function getTicketByChannel(channelId) {
  return (
    db
      .prepare(
        `SELECT * FROM tickets WHERE channel_id = ? AND status != 'CLOSED'
         ORDER BY id DESC LIMIT 1`
      )
      .get(channelId) || null
  );
}

function countOpenTicketsByUser(userId) {
  return db
    .prepare(`SELECT COUNT(*) AS c FROM tickets WHERE user_id = ? AND status != 'CLOSED'`)
    .get(userId).c;
}

function getOpenTicketByUser(userId) {
  return (
    db
      .prepare(
        `SELECT * FROM tickets WHERE user_id = ? AND status != 'CLOSED'
         ORDER BY id DESC LIMIT 1`
      )
      .get(userId) || null
  );
}

function updateTicket(id, patch) {
  const allowed = ['details', 'price', 'status', 'claimed_by', 'channel_id', 'closed_at'];
  const keys = Object.keys(patch).filter((k) => allowed.includes(k));
  if (keys.length === 0) return getTicket(id);
  const setSql = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => patch[k]);
  db.prepare(`UPDATE tickets SET ${setSql} WHERE id = ?`).run(...values, id);
  return getTicket(id);
}

function closeTicket(id, closedBy) {
  db.prepare(
    `UPDATE tickets SET status = 'CLOSED', closed_at = ?, claimed_by = COALESCE(?, claimed_by)
     WHERE id = ?`
  ).run(nowISO(), closedBy || null, id);
  return getTicket(id);
}

/** Admin mengklaim ticket: tandai siapa yang handle + status jadi HANDLED. */
function claimTicket(id, adminId) {
  db.prepare(
    `UPDATE tickets SET claimed_by = ?, status = 'HANDLED' WHERE id = ? AND status != 'CLOSED'`
  ).run(adminId, id);
  return getTicket(id);
}

/** Nomor urut ticket global untuk penamaan channel (ticket-user-001). */
function nextTicketNumber() {
  const row = db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM tickets').get();
  return row.n;
}

/** Daftar semua ticket yang belum ditutup (untuk command /tickets). */
function getOpenTickets() {
  return db.prepare(`SELECT * FROM tickets WHERE status != 'CLOSED' ORDER BY id ASC`).all();
}

/** Jumlah ticket yang sudah selesai (ditutup). */
function getClosedTicketCount() {
  return db.prepare(`SELECT COUNT(*) AS c FROM tickets WHERE status = 'CLOSED'`).get().c;
}

/**
 * Total pembelian (Rupiah) seorang member: ticket CLOSED + saldo manual.
 * Ticket tanpa order (price kosong/0) tidak dihitung.
 */
function getTotalSpentByUser(userId) {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(price), 0) AS total, COUNT(*) AS count
       FROM tickets
       WHERE user_id = ? AND status = 'CLOSED' AND price IS NOT NULL AND price > 0`
    )
    .get(userId);
  const manual = getManualBalance(userId);
  const ticketTotal = Number(row.total) || 0;
  return {
    total: ticketTotal + manual.total,
    ticketTotal,
    manualTotal: manual.total,
    count: Number(row.count) || 0,
    manualCount: manual.count,
  };
}

/**
 * Catat penyesuaian saldo manual (bisa negatif untuk mengurangi).
 * @param {{user_id:string, amount:number, note?:string, admin_id?:string}} data
 */
function addBalanceAdjustment({ user_id, amount, note = null, admin_id = null }) {
  const value = Number(amount) || 0;
  const info = db
    .prepare(
      `INSERT INTO balance_adjustments (user_id, amount, note, admin_id, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(user_id, value, note || null, admin_id || null, nowISO());
  return { id: Number(info.lastInsertRowid), user_id, amount: value, note: note || null };
}

/** Total saldo manual seorang member. */
function getManualBalance(userId) {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count
       FROM balance_adjustments WHERE user_id = ?`
    )
    .get(userId);
  return { total: Number(row.total) || 0, count: Number(row.count) || 0 };
}

/** Riwayat penyesuaian saldo terakhir milik seorang member. */
function getBalanceAdjustments(userId, limit = 10) {
  const take = Math.max(1, Math.min(Number(limit) || 10, 50));
  return db
    .prepare(
      `SELECT * FROM balance_adjustments WHERE user_id = ? ORDER BY id DESC LIMIT ?`
    )
    .all(userId, take);
}

/** Daftar member yang punya riwayat pembelian atau saldo manual. */
function listBuyerIds() {
  return db
    .prepare(
      `SELECT DISTINCT user_id FROM tickets
       WHERE status = 'CLOSED' AND price IS NOT NULL AND price > 0
       UNION
       SELECT DISTINCT user_id FROM balance_adjustments`
    )
    .all()
    .map((r) => r.user_id);
}

/**
 * Leaderboard berdasarkan TOTAL NOMINAL pembelian (Rp), bukan jumlah pesanan.
 * Sumber: total harga ticket CLOSED + saldo manual (balance_adjustments).
 */
function getTopSpenders(limit = 10) {
  const take = Math.max(1, Math.min(Number(limit) || 10, 50));
  return db
    .prepare(
      `SELECT user_id,
              SUM(total) AS total,
              SUM(ticket_total) AS ticket_total,
              SUM(manual_total) AS manual_total,
              SUM(ticket_count) AS ticket_count
       FROM (
         SELECT user_id,
                COALESCE(SUM(price), 0) AS total,
                COALESCE(SUM(price), 0) AS ticket_total,
                0 AS manual_total,
                COUNT(*) AS ticket_count
         FROM tickets
         WHERE status = 'CLOSED' AND price IS NOT NULL AND price > 0
         GROUP BY user_id
         UNION ALL
         SELECT user_id,
                COALESCE(SUM(amount), 0) AS total,
                0 AS ticket_total,
                COALESCE(SUM(amount), 0) AS manual_total,
                0 AS ticket_count
         FROM balance_adjustments
         GROUP BY user_id
       )
       GROUP BY user_id
       HAVING SUM(total) > 0
       ORDER BY total DESC, ticket_count DESC, user_id ASC
       LIMIT ?`
    )
    .all(take)
    .map((r) => ({
      user_id: r.user_id,
      total: Number(r.total) || 0,
      ticketTotal: Number(r.ticket_total) || 0,
      manualTotal: Number(r.manual_total) || 0,
      ticketCount: Number(r.ticket_count) || 0,
    }));
}

// --- Ratings -----------------------------------------------------------------
function addRating({ ticket_id, user_id, stars, feedback }) {
  const info = db
    .prepare(
      `INSERT INTO ratings (ticket_id, user_id, stars, feedback, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(ticket_id, user_id, stars, feedback || null, nowISO());
  return db.prepare('SELECT * FROM ratings WHERE id = ?').get(info.lastInsertRowid);
}

/**
 * Rating manual oleh admin. Karena kolom ticket_id NOT NULL UNIQUE, rating
 * manual memakai ticket_id sintetis negatif (tidak bentrok dengan ticket asli).
 */
function addManualRating({ user_id, stars, feedback, admin_id }) {
  const minRow = db.prepare('SELECT MIN(ticket_id) AS min FROM ratings WHERE ticket_id < 0').get();
  const nextSynthetic = minRow && minRow.min !== null ? Number(minRow.min) - 1 : -1;

  const info = db
    .prepare(
      `INSERT INTO ratings (ticket_id, user_id, stars, feedback, admin_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(nextSynthetic, user_id, stars, feedback || null, admin_id || null, nowISO());
  return db.prepare('SELECT * FROM ratings WHERE id = ?').get(info.lastInsertRowid);
}

function getRatingByTicket(ticketId) {
  return db.prepare('SELECT * FROM ratings WHERE ticket_id = ?').get(ticketId) || null;
}

function getAverageRating() {
  const row = db
    .prepare('SELECT AVG(stars) AS avg, COUNT(*) AS count FROM ratings')
    .get();
  return { average: row.avg || 0, count: row.count || 0 };
}

// --- Reminders ---------------------------------------------------------------
function toggleReminder(userId, productType) {
  const existing = db
    .prepare('SELECT 1 FROM reminders WHERE user_id = ? AND product_type = ?')
    .get(userId, productType);
  if (existing) {
    db.prepare('DELETE FROM reminders WHERE user_id = ? AND product_type = ?').run(
      userId,
      productType
    );
    return false; // dimatikan
  }
  db.prepare(
    'INSERT INTO reminders (user_id, product_type, created_at) VALUES (?, ?, ?)'
  ).run(userId, productType, nowISO());
  return true; // diaktifkan
}

function isReminded(userId, productType) {
  return !!db
    .prepare('SELECT 1 FROM reminders WHERE user_id = ? AND product_type = ?')
    .get(userId, productType);
}

function getRemindersByType(productType) {
  return db.prepare('SELECT * FROM reminders WHERE product_type = ?').all(productType);
}

module.exports = {
  db,
  init,
  backupTo,
  nowISO,
  PRODUCT_TYPES,
  DEFAULT_LABELS,
  DEFAULT_RATES,
  STOCK_STATUS,
  PAYMENT_FIELDS,
  // settings
  getSetting,
  setSetting,
  // rates
  getRates,
  getRate,
  setRate,
  // products
  getProducts,
  getProduct,
  setStock,
  setStockAmount,
  // payments
  addPayment,
  getPayment,
  listPayments,
  updatePayment,
  deletePayment,
  // tickets
  createTicket,
  getTicket,
  getTicketByChannel,
  getOpenTicketByUser,
  countOpenTicketsByUser,
  updateTicket,
  closeTicket,
  claimTicket,
  nextTicketNumber,
  getOpenTickets,
  getClosedTicketCount,
  getTotalSpentByUser,
  addBalanceAdjustment,
  getManualBalance,
  getBalanceAdjustments,
  listBuyerIds,
  getTopSpenders,
  // ratings
  addRating,
  addManualRating,
  getRatingByTicket,
  getAverageRating,
  // reminders
  toggleReminder,
  isReminded,
  getRemindersByType,
};
