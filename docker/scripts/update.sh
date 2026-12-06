#!/usr/bin/env bash
# OwlChat host updater — dijalankan oleh systemd owlchat-update.service
# (path unit) saat file update.requested muncul di folder data.
# Lihat owlchat-update.path/.service di folder ini + docker/README.md.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$REPO_DIR"
DATA="$REPO_DIR/docker/data"

# Lock: dobel-trigger aman (flock di folder data yang rw dari compose).
exec 9>"$DATA/update.lock"
flock -n 9 || { echo "[owlchat-update] update sudah berjalan — skip"; exit 0; }

# Backup dulu (pola runbook docker/README.md): DB wajib, file-best-effort.
TS="$(date +%F-%H%M)"
sqlite3 "$DATA/owlchat.db" ".backup '$DATA/backup-$TS.db'"
tar czf "$DATA/files-$TS.tar.gz" -C "$DATA" files user-data 2>/dev/null || true

# Selalu tag rilis terbaru — bukan main (main bisa tengah kerja).
git fetch --tags origin
TAG="$(git describe --tags --abbrev=0 --match 'v*')"
case "$TAG" in
  *-*) echo "[owlchat-update] WARNING: $TAG pre-release" ;;
esac
echo "[owlchat-update] update ke $TAG"
git checkout "$TAG"

cd docker && docker compose up -d --build
# Migrasi jalan otomatis saat server start (src/index.ts migrate()).

# Terakhir: hapus trigger file — path unit siap trigger berikutnya.
# Bila build gagal sebelum sini, file tetap ada → retry dari UI (touch ulang).
rm -f "$DATA/update.requested"
echo "[owlchat-update] $TAG selesai"
