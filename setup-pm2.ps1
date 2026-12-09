# setup-pm2.ps1
# -----------------------------------------------------------------------------
# Pasang PM2 + auto-start untuk bot Iky (Windows).
# Jalankan dari PowerShell di folder proyek:
#   powershell -ExecutionPolicy Bypass -File .\setup-pm2.ps1
#
# CATATAN: matikan bot manual (Ctrl+C) sebelum menjalankan script ini,
# supaya tidak ada dua instance bot yang online bersamaan.

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

Write-Host '=== IKY BOT - SETUP PM2 (WINDOWS) ===' -ForegroundColor Cyan

# 1. Cek Node & npm
$nodeVersion = (node -v) 2>$null
$npmVersion = (npm -v) 2>$null
if (-not $nodeVersion) {
  Write-Host 'Node.js tidak ditemukan. Install Node.js 20/22 LTS dulu.' -ForegroundColor Red
  exit 1
}
Write-Host "Node.js : $nodeVersion"
Write-Host "npm     : $npmVersion"

# 2. Cek .env
if (-not (Test-Path '.env')) {
  Write-Host '.env tidak ditemukan. Salin .env.example menjadi .env lalu isi TOKEN.' -ForegroundColor Red
  exit 1
}

# 3. Konfirmasi bot manual sudah mati
Write-Host ''
Write-Host 'Pastikan bot yang sedang jalan manual sudah dihentikan (Ctrl+C).' -ForegroundColor Yellow
$lanjut = Read-Host 'Lanjut pasang PM2? (y/N)'
if ($lanjut -notmatch '^(y|Y)$') {
  Write-Host 'Dibatalkan.'
  exit 0
}

# 4. Install PM2 global bila belum ada
if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
  Write-Host 'Menginstall PM2...' -ForegroundColor Cyan
  npm install -g pm2
}
if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) {
  Write-Host 'PM2 gagal terinstall. Coba jalankan PowerShell sebagai Administrator.' -ForegroundColor Red
  exit 1
}

# 5. Auto-start setelah reboot
if (-not (Get-Command pm2-startup -ErrorAction SilentlyContinue)) {
  Write-Host 'Menginstall pm2-windows-startup...' -ForegroundColor Cyan
  npm install -g pm2-windows-startup
}

# 6. Start + simpan daftar proses
Write-Host 'Menjalankan bot via PM2...' -ForegroundColor Cyan
pm2 start ecosystem.config.js
pm2 save
pm2-startup install

Write-Host ''
pm2 status
Write-Host ''
Write-Host 'Selesai. Perintah penting:' -ForegroundColor Green
Write-Host '  pm2 logs iky-bot     -> lihat log'
Write-Host '  pm2 restart iky-bot  -> restart'
Write-Host '  pm2 stop iky-bot     -> stop'
Write-Host '  pm2 save               -> simpan daftar proses'
