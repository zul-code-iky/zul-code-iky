'use strict';

/**
 * util-role-backup.js
 * -----------------------------------------------------------------------------
 * Backup data auto role level pembelian dalam bentuk dokumen:
 * - .md  : laporan lengkap (konfigurasi level + rekap member + catatan restore)
 * - .csv : data member untuk dibuka di Excel / diarsipkan
 * File disimpan di folder `backups/` dan bisa diunduh via /backuprole.
 */

const fs = require('fs');
const path = require('path');
const db = require('./util-database');
const emb = require('./util-embed');
const roleTier = require('./util-role-tier');

const BACKUP_DIR = process.env.IKY_BACKUP_DIR || process.env.YAMAS_BACKUP_DIR || path.join(__dirname, 'backups');

/** Cap waktu untuk nama file: 20261112-153000. */
function stamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-` +
    `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  );
}

/** Tanggal yang mudah dibaca (zona waktu lokal server). */
function humanDate(date = new Date()) {
  return date.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
}

/** Escape teks untuk tabel Markdown. */
function md(value) {
  return String(value === null || value === undefined || value === '' ? '-' : value)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

/** Escape satu sel CSV. */
function csv(value) {
  const s = String(value === null || value === undefined ? '' : value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Kumpulkan data backup dari database + kondisi role saat ini.
 * @param {import('discord.js').Guild} guild
 * @param {{fetchMembers?: boolean}} [opts]
 */
async function collectBackupData(guild, { fetchMembers = false } = {}) {
  const generatedAt = new Date();
  const mapping = roleTier.getTierMappingStatus(guild);
  const rows = [];

  for (const userId of db.listBuyerIds()) {
    const spent = db.getTotalSpentByUser(userId);
    if (!spent.total) continue;

    const reached = roleTier.getReachedTiers(spent.total);
    let member = guild.members.cache.get(userId) || null;
    if (!member && fetchMembers) {
      member = await guild.members.fetch(userId).catch(() => null);
    }

    const owned = [];
    const notOwned = [];
    const roleMissing = [];

    for (const tier of reached) {
      const role = roleTier.resolveTierRole(guild, tier);
      if (!role) {
        roleMissing.push(tier.label);
        continue;
      }
      if (!member) continue;
      if (member.roles.cache.has(role.id)) owned.push(tier.label);
      else notOwned.push(tier.label);
    }

    rows.push({
      userId,
      userTag: member?.user?.tag || member?.user?.username || '-',
      displayName: member?.displayName || '-',
      total: spent.total,
      count: spent.count,
      reached: reached.map((t) => t.label),
      owned,
      notOwned,
      roleMissing,
      status: !member
        ? 'BUKAN MEMBER'
        : roleMissing.length || notOwned.length
          ? 'PERLU SINKRON'
          : 'LENGKAP',
    });
  }

  rows.sort((a, b) => b.total - a.total);

  return {
    generatedAt,
    guildName: guild.name || guild.id,
    guildId: guild.id,
    tiers: mapping.map((t) => ({
      label: t.label,
      minAmount: t.minAmount,
      roleName: t.role?.name || null,
      ok: t.ok,
    })),
    rows,
    stats: {
      members: rows.length,
      totalSpent: rows.reduce((s, r) => s + r.total, 0),
      complete: rows.filter((r) => r.status === 'LENGKAP').length,
      needSync: rows.filter((r) => r.status === 'PERLU SINKRON').length,
      notMember: rows.filter((r) => r.status === 'BUKAN MEMBER').length,
      mapped: mapping.filter((t) => t.ok).length,
      totalTiers: mapping.length,
    },
  };
}

/** Buat dokumen Markdown lengkap. */
function buildMarkdown(data) {
  const s = data.stats;
  const lines = [
    '# 📄 Backup Auto Role Level Pembelian',
    '',
    `- **Server:** ${md(data.guildName)} (\`${data.guildId}\`)`,
    `- **Dibuat:** ${humanDate(data.generatedAt)}`,
    `- **Jumlah member dengan pembelian:** ${s.members}`,
    `- **Total pembelian tercatat:** ${emb.formatIDR(s.totalSpent)}`,
    `- **Role level terpetakan:** ${s.mapped}/${s.totalTiers}`,
    '',
    '## 🎖️ Konfigurasi Level',
    '',
    '| Level | Minimal Pembelian | Role Discord | Status |',
    '|---|---:|---|---|',
    ...data.tiers.map(
      (t) =>
        `| **${md(t.label)}** | ${emb.formatIDR(t.minAmount)} | ${md(t.roleName ? `@${t.roleName}` : '-')} | ${t.ok ? '✅ Terpetakan' : '⚠️ Belum terpetakan'} |`
    ),
    '',
    '## 👥 Rekap Member',
    '',
    '| # | Member | ID | Total Belanja | Transaksi | Level Dicapai | Role Dimiliki | Belum Dimiliki | Status |',
    '|---:|---|---|---:|---:|---|---|---|---|',
    ...data.rows.map(
      (r, i) =>
        `| ${i + 1} | ${md(r.userTag)} | \`${r.userId}\` | ${emb.formatIDR(r.total)} | ${r.count} | ` +
        `${md(r.reached.join(', '))} | ${md(r.owned.join(', '))} | ${md(r.notOwned.join(', '))} | ${r.status} |`
    ),
    '',
    '## 📊 Statistik',
    '',
    `- ✅ Lengkap (semua role sudah dimiliki): **${s.complete}**`,
    `- ⚠️ Perlu sinkron: **${s.needSync}**`,
    `- 👤 Bukan member server / sudah keluar: **${s.notMember}**`,
    `- 💰 Total nilai pembelian tercatat: **${emb.formatIDR(s.totalSpent)}**`,
    '',
    '## 🔄 Catatan Restore',
    '',
    '1. Pastikan semua role level ada dan posisi role bot **di atas** role tersebut.',
    '2. Pasang ulang role dengan `/syncrole` (semua member) atau `/syncrole member:@user`.',
    '3. Bila ada level yang belum terpetakan, hubungkan dulu dengan `/settier <level> <role>`.',
    '4. Sumber data utama tetap tabel `tickets` di `db.sqlite`; dokumen ini adalah arsip kondisi role.',
    '',
  ];
  return lines.join('\n');
}

/** Buat data CSV untuk Excel / arsip. */
function buildCsv(data) {
  const header = [
    'user_id',
    'username',
    'display_name',
    'total_spend',
    'transactions',
    'reached_levels',
    'owned_roles',
    'missing_roles',
    'status',
  ];
  const lines = [header.join(',')];
  for (const r of data.rows) {
    lines.push(
      [
        r.userId,
        r.userTag,
        r.displayName,
        Math.round(r.total),
        r.count,
        r.reached.join('; '),
        r.owned.join('; '),
        (r.roleMissing.length ? r.roleMissing : r.notOwned).join('; '),
        r.status,
      ]
        .map(csv)
        .join(',')
    );
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** Hapus backup lama, sisakan `keep` terbaru per ekstensi. */
function pruneBackups(dir, keep = 20) {
  try {
    const files = fs.readdirSync(dir);
    for (const ext of ['md', 'csv']) {
      const list = files
        .filter((f) => f.startsWith('auto-role-backup-') && f.endsWith(`.${ext}`))
        .sort()
        .reverse();
      for (const old of list.slice(keep)) {
        fs.unlinkSync(path.join(dir, old));
      }
    }
  } catch {
    /* pruning bersifat opsional */
  }
}

/**
 * Simpan dokumen backup ke disk.
 * @returns {{base:string,mdPath:string,csvPath:string,markdown:string,csv:string}|null}
 */
function saveBackupFiles(data, { dir = BACKUP_DIR } = {}) {
  if (!data.rows.length) return null;

  fs.mkdirSync(dir, { recursive: true });
  const base = `auto-role-backup-${stamp(data.generatedAt)}`;
  const markdown = buildMarkdown(data);
  const csvData = buildCsv(data);
  const mdPath = path.join(dir, `${base}.md`);
  const csvPath = path.join(dir, `${base}.csv`);

  fs.writeFileSync(mdPath, markdown, 'utf8');
  fs.writeFileSync(csvPath, csvData, 'utf8');
  pruneBackups(dir);

  return { base, mdPath, csvPath, markdown, csv: csvData };
}

module.exports = {
  BACKUP_DIR,
  stamp,
  humanDate,
  collectBackupData,
  buildMarkdown,
  buildCsv,
  saveBackupFiles,
};
