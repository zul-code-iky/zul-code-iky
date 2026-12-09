'use strict';

/**
 * handlers/robloxChecker.js
 * -----------------------------------------------------------------------------
 * Fitur 12 — Checker Username Roblox.
 * Memvalidasi username lewat Roblox API dan menyiapkan embed profil.
 */

const robloxAPI = require('./util-robloxAPI');
const { buildRobloxProfileEmbed } = require('./util-embed');

/**
 * Validasi username Roblox.
 * @param {string} username
 * @returns {Promise<{ok:boolean, profile?:object, embed?:import('discord.js').EmbedBuilder}>}
 */
async function validate(username) {
  const profile = await robloxAPI.checkUsername(username);
  if (!profile) return { ok: false };
  return { ok: true, profile, embed: buildRobloxProfileEmbed(profile) };
}

module.exports = { validate };
