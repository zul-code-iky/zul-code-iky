'use strict';

/**
 * utils/permissions.js
 * -----------------------------------------------------------------------------
 * Helper otorisasi terpusat. Semua command admin & aksi admin (tutup ticket)
 * wajib lewat isAdmin() agar pengecekan role konsisten.
 */

const config = require('./config.json');

function toRoleIds(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  const s = String(value).trim();
  if (!s || s.startsWith('ROLE_ID')) return [];
  return [s];
}

function hasAnyConfiguredRole(member, ...values) {
  const ids = values.flatMap((value) => toRoleIds(value));
  if (!ids.length || !member?.roles?.cache) return false;
  return ids.some((id) => member.roles.cache.has(id));
}

/**
 * Cek apakah member punya role owner yang dikonfigurasi.
 * @param {import('discord.js').GuildMember} member
 * @returns {boolean}
 */
function isOwner(member) {
  if (!member) return false;
  return hasAnyConfiguredRole(member, config.roles?.owner, config.roles?.owners);
}

/**
 * Cek apakah member adalah admin.
 * Admin = punya permission Administrator ATAU punya role owner/admin di config.
 * @param {import('discord.js').GuildMember} member
 * @returns {boolean}
 */
function isAdmin(member) {
  if (!member) return false;
  try {
    if (member.permissions?.has?.('Administrator')) return true;
  } catch {
    /* ignore */
  }

  return hasAnyConfiguredRole(
    member,
    config.roles?.owner,
    config.roles?.owners,
    config.roles?.admin,
    config.roles?.admins
  );
}

module.exports = { isAdmin, isOwner };
