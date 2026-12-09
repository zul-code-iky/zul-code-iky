'use strict';

/**
 * util-health.js
 * -----------------------------------------------------------------------------
 * Endpoint HTTP ringan untuk platform hosting (Railway, Fly.io, dll).
 *
 * - Hanya aktif bila env PORT atau IKY_HEALTH_PORT diisi. Di Windows/PM2
 *   tidak ada PORT, jadi tidak ada server tambahan yang berjalan.
 * - GET /health  -> 200 bila database bisa diakses, 503 bila tidak.
 * - GET /        -> pesan singkat.
 *
 * `ready` di response menunjukkan apakah client Discord sudah login. Status
 * ini sengaja TIDAK dipakai sebagai penentu 503 agar Railway tidak melakukan
 * restart loop saat Discord sedang gangguan.
 */

const http = require('http');

let server = null;

function isDatabaseHealthy() {
  try {
    const db = require('./util-database');
    db.db.prepare('SELECT 1 AS ok').get();
    return true;
  } catch {
    return false;
  }
}

function startHealthServer(client) {
  const port = Number(process.env.PORT || process.env.IKY_HEALTH_PORT || process.env.YAMAS_HEALTH_PORT || 0);
  if (!port || server) return server;

  server = http.createServer((req, res) => {
    const path = String(req.url || '/').split('?')[0];

    if (path === '/health' || path === '/healthz') {
      const dbOk = isDatabaseHealthy();
      const payload = {
        ok: dbOk,
        ready: Boolean(client && typeof client.isReady === 'function' && client.isReady()),
        database: dbOk ? 'ok' : 'error',
      };
      res.writeHead(dbOk ? 200 : 503, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(JSON.stringify(payload));
      return;
    }

    if (path === '/') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Iky Store aktif. Gunakan /health untuk status.');
      return;
    }

    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  server.on('error', (err) => {
    console.error('[health] Server gagal dijalankan:', err.message);
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[health] Endpoint /health aktif di port ${port}.`);
  });

  return server;
}

function stopHealthServer() {
  if (!server) return;
  try {
    server.close();
  } catch {
    /* abaikan */
  }
  server = null;
}

module.exports = { startHealthServer, stopHealthServer };
