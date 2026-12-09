'use strict';

/**
 * ecosystem.config.js
 * -----------------------------------------------------------------------------
 * Konfigurasi PM2 untuk production (Windows/Linux).
 *
 * Jalankan dari folder proyek:
 *   pm2 start ecosystem.config.js --env production
 *   pm2 save
 *
 * Jangan jalankan dua instance sekaligus — satu bot = satu proses.
 * SQLite hanya mendukung satu writer, jadi `instances` harus tetap 1 dan
 * `exec_mode` tetap `fork` (jangan `cluster`).
 *
 * Token TIDAK disimpan di sini. Nilai rahasia dibaca dari `.env` oleh
 * `require('dotenv').config()` di index.js.
 */

module.exports = {
  apps: [
    {
      name: 'iky-bot',
      script: 'index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_restarts: 20,
      min_uptime: '10s',
      restart_delay: 5000,
      exp_backoff_restart_delay: 5000,
      kill_timeout: 12000,
      listen_timeout: 10000,
      max_memory_restart: '512M',
      time: true,
      out_file: './logs/pm2-out.log',
      error_file: './logs/pm2-error.log',
      merge_logs: true,
      windowsHide: true,
      env: {
        NODE_ENV: 'production',
        TZ: 'Asia/Jakarta',
      },
      env_production: {
        NODE_ENV: 'production',
        TZ: 'Asia/Jakarta',
      },
    },
  ],
};
