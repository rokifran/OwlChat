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
# sqlite3 tidak selalu ter-install di host (Debian minimal). Fallback: CLI
# sqlite3 → API python3 sqlite3 (stdlib, .backup() sama amannya saat live).
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DATA/owlchat.db" ".backup '$DATA/backup-$TS.db'"
elif command -v python3 >/dev/null 2>&1; then
  python3 - "$DATA/owlchat.db" "$DATA/backup-$TS.db" <<'PYEOF'
import sqlite3, sys
con = sqlite3.connect(sys.argv[1])
con.backup(sqlite3.connect(sys.argv[2]))
print("[owlchat-update] backup DB via python3 sqlite3")
PYEOF
else
  echo "[owlchat-update] WARNING: sqlite3 & python3 tidak ada — skip backup DB"
fi
tar czf "$DATA/files-$TS.tar.gz" -C "$DATA" files user-data 2>/dev/null || true

# Selalu tag rilis terbaru — bukan main (main bisa tengah kerja).
# PILIH tag dari ls-remote (sumber sama dengan GET /version — konsisten
# dengan UI), BUKAN `git describe`: describe mengembalikan tag ter-dekat
# yang MENJANGKAU HEAD — setelah checkout tag lama (detached HEAD), tag
# baru di main tidak menjangkau HEAD → describe selalu kembali ke tag
# lama yang sama → update macet di versi lama selamanya.
TAG="$(git ls-remote --tags origin 'v*' \
  | grep -v '\^{}$' \
  | awk '{sub("refs/tags/","",$2); print $2}' \
  | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' \
  | sort -t. -k1,1n -k2,2n -k3,3n | tail -1)"
if [ -z "$TAG" ]; then
  echo "[owlchat-update] ERROR: tidak ada tag v* di remote" >&2
  exit 1
fi
case "$TAG" in
  *-*) echo "[owlchat-update] WARNING: $TAG pre-release" ;;
esac
echo "[owlchat-update] update ke $TAG"
git fetch origin tag "$TAG"
git checkout "$TAG"

cd docker && docker compose up -d --build
# Migrasi jalan otomatis saat server start (src/index.ts migrate()).

# Terakhir: hapus trigger file — path unit siap trigger berikutnya.
# Bila build gagal sebelum sini, file tetap ada → retry dari UI (touch ulang).
rm -f "$DATA/update.requested"
echo "[owlchat-update] $TAG selesai"
