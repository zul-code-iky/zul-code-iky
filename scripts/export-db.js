'use strict';

/**
 * scripts/export-db.js
 * -----------------------------------------------------------------------------
 * Buat satu file snapshot siap di-upload ke volume Railway.
 * Memakai VACUUM INTO, sehingga aman walau bot sedang berjalan.
 *
 * Output: backups/database/export-railway.sqlite
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const db = require(path.join(ROOT, 'util-database.js'));

const outputDir = path.join(ROOT, 'backups', 'database');
const output = path.join(outputDir, 'export-railway.sqlite');

fs.mkdirSync(outputDir, { recursive: true });
db.init();
db.backupTo(output);

console.log(`[export-db] ✅ Snapshot siap: ${path.relative(ROOT, output)}`);
console.log('[export-db] Upload dengan:');
console.log('  scp backups/database/export-railway.sqlite <service-instance>@ssh.railway.com:/data/import.sqlite');
