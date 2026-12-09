'use strict';

/**
 * util-error.js
 * -----------------------------------------------------------------------------
 * Kumpulan helper klasifikasi error Discord.
 *
 * Beberapa error interaksi bersifat sementara dan TIDAK boleh membuat bot
 * restart:
 *   10062 — Unknown interaction (token interaksi sudah kedaluwarsa, misalnya
 *           karena bot restart/round-trip > 3 detik sebelum membalas).
 *   40060 — Interaction has already been acknowledged (interaksi sudah dijawab).
 */

const HARMLESS_INTERACTION_CODES = new Set([10062, 40060]);

/**
 * @param {unknown} err
 * @returns {boolean} true bila error hanya soal interaksi kedaluwarsa/sudah dijawab
 */
function isHarmlessInteractionError(err) {
  if (!err) return false;
  const code = err.code ?? err.rawError?.code;
  return HARMLESS_INTERACTION_CODES.has(code);
}

module.exports = { HARMLESS_INTERACTION_CODES, isHarmlessInteractionError };
