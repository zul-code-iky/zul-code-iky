'use strict';

/**
 * commands/public/calc.js
 * -----------------------------------------------------------------------------
 * Fitur 10 — Channel calculator harga Robux.
 * Mendukung prefix (`.calc <robux> [type]` / `.calc <rp>rp [type]`)
 * sekaligus slash command `/calc`.
 *
 * Alias tipe:
 *  - via username / vu                 -> username
 *  - group payout / group / gp         -> group
 *  - item gift ingame / item / gift    -> item
 *  - gamepass / pass                   -> gamepass
 *  Tanpa tipe -> tampilkan semua tipe sekaligus.
 */

const { SlashCommandBuilder } = require('discord.js');
const db = require('./util-database');
const emb = require('./util-embed');

/** Pemetaan alias tipe produk. */
const TYPE_ALIASES = {
  username: ['username', 'vu', 'viausername', 'via username', 'via-username'],
  group: ['group', 'payout', 'gp', 'group payout'],
  item: ['item', 'gift', 'item gift', 'itemgift', 'ingame', 'in-game'],
  gamepass: ['gamepass', 'pass', 'game pass'],
};

/**
 * Terjemahkan query tipe menjadi tipe produk.
 * @returns {string|null|undefined} tipe, null = semua, undefined = tidak dikenal
 */
function resolveType(query) {
  if (!query) return null;
  const q = String(query).toLowerCase().trim();
  for (const [type, aliases] of Object.entries(TYPE_ALIASES)) {
    if (aliases.some((a) => q === a || q.includes(a))) return type;
  }
  return undefined;
}

/**
 * Parse jumlah: "1000" -> robux, "50000rp" -> idr.
 * @returns {{kind:'robux'|'idr', value:number}|null}
 */
function parseAmount(raw) {
  if (!raw) return null;
  const s = String(raw)
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(/,/g, '');
  if (s.endsWith('rp')) {
    const v = Number(s.slice(0, -2));
    return Number.isFinite(v) && v > 0 ? { kind: 'idr', value: v } : null;
  }
  const v = Number(s);
  return Number.isFinite(v) && v > 0 ? { kind: 'robux', value: v } : null;
}

/**
 * Hitung hasil kalkulasi untuk tipe-tipe terpilih.
 * @param {{kind:string,value:number}} input
 * @param {string[]} types
 */
function compute(input, types) {
  const rateMap = Object.fromEntries(db.getRates().map((r) => [r.type, r]));
  return types.map((t) => {
    const rate = rateMap[t]?.price_per_robux ?? 0;
    if (input.kind === 'robux') {
      return {
        label: emb.PRODUCT_LABELS[t] || t,
        rate,
        robux: input.value,
        price: Math.round(input.value * rate),
      };
    }
    return {
      label: emb.PRODUCT_LABELS[t] || t,
      rate,
      robux: rate > 0 ? Math.floor(input.value / rate) : 0,
      price: input.value,
    };
  });
}

/**
 * Logika inti kalkulator (dipakai prefix & slash).
 * @returns {{embed?:object, error?:string}}
 */
function run(amountRaw, typeRaw) {
  const input = parseAmount(amountRaw);
  if (!input) {
    return { error: '❌ Format jumlah tidak valid. Contoh: `.calc 1000` atau `.calc 50000rp`.' };
  }

  const resolved = resolveType(typeRaw);
  if (resolved === undefined) {
    return {
      error:
        '❌ Tipe tidak dikenal. Pilihan: `via username`/`vu`, `group`/`gp`, `item`/`gift`, `gamepass`/`pass`.',
    };
  }

  const types = resolved ? [resolved] : db.PRODUCT_TYPES;
  return { embed: emb.buildCalcEmbed(compute(input, types), input) };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('calc')
    .setDescription('Kalkulator harga Robux Iky Store')
    .addStringOption((o) =>
      o.setName('jumlah').setDescription('Jumlah Robux (mis. 1000) atau Rupiah (mis. 50000rp)').setRequired(true)
    )
    .addStringOption((o) =>
      o.setName('type').setDescription('Tipe produk (opsional): vu / group / item / gamepass').setRequired(false)
    ),

  /** Slash command handler. */
  async execute(interaction) {
    const result = run(interaction.options.getString('jumlah'), interaction.options.getString('type'));
    if (result.error) {
      await interaction.reply({ content: result.error, ephemeral: true });
      return;
    }
    await interaction.reply({ embeds: [result.embed] });
  },

  /**
   * Prefix command handler (`.calc ...`).
   * @param {import('discord.js').Message} message
   * @param {string[]} args
   */
  async prefixExecute(message, args) {
    const amount = args[0];
    const type = args.slice(1).join(' ');
    const result = run(amount, type);
    if (result.error) {
      await message.reply(result.error).catch(() => {});
      return;
    }
    await message.reply({ embeds: [result.embed] }).catch(() => {});
  },

  // diekspor untuk keperluan testing/ekstensi
  run,
  resolveType,
  parseAmount,
};
