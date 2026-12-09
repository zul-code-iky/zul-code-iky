'use strict';

/**
 * util-role-tier.js
 * -----------------------------------------------------------------------------
 * Auto role berdasarkan TOTAL pembelian member (kumulatif dari ticket CLOSED).
 * - Semua level yang sudah dicapai disimpan (tidak ada role yang dilepas).
 * - Role dicari dengan urutan: override /settier -> roleId di config -> nama role.
 * - Sinkronisasi dijalankan setelah ticket ditutup, saat bot start, dan /syncrole.
 */

const config = require('./config.json');
const db = require('./util-database');
const emb = require('./util-embed');

/** Daftar tier, diurutkan dari nominal terkecil. */
const TIERS = [...(config.roles?.purchaseTiers || [])].sort(
  (a, b) => Number(a.minAmount) - Number(b.minAmount)
);

/** Normalisasi nama role: huruf kecil + tanpa spasi/titik/simbol. */
function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Cari role Discord untuk sebuah tier.
 * Prioritas: binding /settier (DB) -> roleId config -> nama role (case-insensitive).
 * @returns {import('discord.js').Role|null}
 */
function resolveTierRole(guild, tier) {
  if (!guild || !tier) return null;

  const override = db.getSetting(`tier_role:${tier.minAmount}`);
  if (override) {
    const role = guild.roles.cache.get(String(override));
    if (role) return role;
  }

  if (tier.roleId) {
    const role = guild.roles.cache.get(String(tier.roleId));
    if (role) return role;
  }

  const target = normalizeName(tier.roleName || tier.label);
  if (!target) return null;
  return (
    guild.roles.cache.find((r) => r.id !== guild.id && normalizeName(r.name) === target) || null
  );
}

/** Tier yang sudah dicapai dari sebuah total pembelian. */
function getReachedTiers(total) {
  const amount = Number(total) || 0;
  return TIERS.filter((t) => amount >= Number(t.minAmount));
}

/**
 * Beri semua role tier yang sudah dicapai member (tanpa melepas role lama).
 * @param {object} opts
 * @param {import('discord.js').Guild} opts.guild
 * @param {string} opts.userId
 * @param {boolean} [opts.notify] kirim DM + pesan channel saat ada role baru
 * @param {import('discord.js').TextChannel|null} [opts.channel]
 */
async function applyPurchaseRoles({ guild, userId, notify = false, channel = null }) {
  const summary = {
    userId,
    member: null,
    total: 0,
    totalFormatted: emb.formatIDR(0),
    count: 0,
    reached: [],
    added: [],
    existing: [],
    missing: [],
    blocked: [],
  };
  if (!guild || !userId) return summary;

  const spent = db.getTotalSpentByUser(userId);
  summary.total = spent.total;
  summary.totalFormatted = emb.formatIDR(spent.total);
  summary.count = spent.count;

  const reached = getReachedTiers(spent.total);
  summary.reached = reached;
  if (reached.length === 0) return summary;

  const member =
    guild.members.cache.get(userId) || (await guild.members.fetch(userId).catch(() => null));
  if (!member) return summary;
  summary.member = member;

  const me = guild.members.me;
  for (const tier of reached) {
    const role = resolveTierRole(guild, tier);
    if (!role) {
      summary.missing.push(tier);
      continue;
    }
    if (member.roles.cache.has(role.id)) {
      summary.existing.push({ tier, role });
      continue;
    }
    if (role.managed) {
      summary.blocked.push({ tier, role, reason: 'role dikelola integrasi' });
      continue;
    }
    if (me && role.position >= me.roles.highest.position) {
      summary.blocked.push({ tier, role, reason: 'posisi role di atas role bot' });
      continue;
    }

    try {
      await member.roles.add(role, `Total pembelian ${summary.totalFormatted}`);
      summary.added.push({ tier, role });
    } catch (e) {
      summary.blocked.push({ tier, role, reason: e.message });
    }
  }

  if (notify && summary.added.length > 0) {
    const embed = emb.buildTierUpgradeEmbed({
      memberTag: `<@${userId}>`,
      total: summary.total,
      tiers: summary.added.map((x) => x.tier),
    });

    await member
      .send({ embeds: [embed] })
      .catch((e) => console.warn(`[tier] Gagal kirim DM ke ${userId}: ${e.message}`));

    if (channel) {
      await channel
        .send({ content: `<@${userId}>`, embeds: [embed] })
        .catch((e) => console.warn('[tier] Gagal kirim notifikasi ticket:', e.message));
    }
  }

  return summary;
}

/**
 * Sinkronkan role semua member yang punya riwayat pembelian (backfill).
 * Tidak mengirim notifikasi agar tidak spam saat bot restart.
 */
async function syncAllPurchaseRoles(guild) {
  const stats = { checked: 0, added: 0, blocked: 0, skipped: 0, missing: new Set() };
  if (!guild) {
    return { checked: 0, added: 0, blocked: 0, skipped: 0, missingRoles: [] };
  }

  const ids = db.listBuyerIds();
  for (const userId of ids) {
    const res = await applyPurchaseRoles({ guild, userId, notify: false });
    if (!res.member) {
      stats.skipped++;
      continue;
    }
    stats.checked++;
    stats.added += res.added.length;
    stats.blocked += res.blocked.length;
    for (const tier of res.missing) stats.missing.add(tier.label);
  }

  return {
    checked: stats.checked,
    added: stats.added,
    blocked: stats.blocked,
    skipped: stats.skipped,
    missingRoles: [...stats.missing],
  };
}

/** Status pemetaan semua tier ke role di guild (untuk diagnosa admin). */
function getTierMappingStatus(guild) {
  return TIERS.map((tier) => {
    const role = resolveTierRole(guild, tier);
    return { ...tier, role, ok: Boolean(role) };
  });
}

module.exports = {
  TIERS,
  normalizeName,
  resolveTierRole,
  getReachedTiers,
  applyPurchaseRoles,
  syncAllPurchaseRoles,
  getTierMappingStatus,
};
