'use strict';

/**
 * utils/robloxAPI.js
 * -----------------------------------------------------------------------------
 * Pembungkus tipis untuk Roblox Web API yang dipakai fitur Checker Username
 * (Fitur 12). Menggunakan fetch bawaan Node.js 18+.
 *
 * Endpoint yang dipakai:
 *  - POST https://users.roblox.com/v1/usernames/users      (username -> id)
 *  - GET  https://users.roblox.com/v1/users/{id}           (profil lengkap)
 *  - GET  https://thumbnails.roblox.com/v1/users/avatar-headshot (avatar)
 */

const REQUEST_TIMEOUT_MS = 8000;

/**
 * Fetch JSON dengan timeout + error handling.
 * @param {string} url
 * @param {object} [options]
 * @returns {Promise<object|null>} objek JSON atau null bila gagal.
 */
async function fetchJSON(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error('[robloxAPI] Gagal fetch', url, err.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Cari user Roblox berdasarkan username.
 * @param {string} username
 * @returns {Promise<{id:number,name:string,displayName:string}|null>}
 */
async function findUserByUsername(username) {
  const data = await fetchJSON('https://users.roblox.com/v1/usernames/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernames: [username], excludeBannedUsers: false }),
  });
  if (!data || !Array.isArray(data.data) || data.data.length === 0) return null;
  return data.data[0];
}

/**
 * Ambil profil lengkap user Roblox.
 * @param {number|string} userId
 * @returns {Promise<object|null>}
 */
async function getUserProfile(userId) {
  return fetchJSON(`https://users.roblox.com/v1/users/${userId}`);
}

/**
 * Ambil URL avatar (headshot) user Roblox.
 * @param {number|string} userId
 * @returns {Promise<string|null>}
 */
async function getAvatarUrl(userId) {
  const data = await fetchJSON(
    `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}` +
      '&size=150x150&format=Png&isCircular=true'
  );
  return data?.data?.[0]?.imageUrl || null;
}

/**
 * Validasi username Roblox sekaligus ambil data profilnya.
 * @param {string} username
 * @returns {Promise<{id:number,name:string,displayName:string,created:string,
 *   description:string,avatar:string|null}|null>}
 *   null bila username tidak ditemukan.
 */
async function checkUsername(username) {
  if (!username || typeof username !== 'string') return null;
  const cleaned = username.trim();
  if (cleaned.length === 0) return null;

  const found = await findUserByUsername(cleaned);
  if (!found) return null;

  const profile = (await getUserProfile(found.id)) || {};
  const avatar = await getAvatarUrl(found.id);

  return {
    id: found.id,
    name: profile.name || found.name,
    displayName: profile.displayName || found.displayName || found.name,
    created: profile.created || null,
    description: profile.description || '',
    avatar,
  };
}

module.exports = {
  fetchJSON,
  findUserByUsername,
  getUserProfile,
  getAvatarUrl,
  checkUsername,
};
