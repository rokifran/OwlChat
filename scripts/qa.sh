#!/usr/bin/env bash
# QA lokal OwlChat — jalankan sebelum push.
# Pemakaian: bash scripts/qa.sh          (tanpa LLM — cepat, ±1 menit)
#            RUN_LLM=1 bash scripts/qa.sh (termasuk uji streaming ke LLM provider)
#            RUN_DOCKER=1 bash scripts/qa.sh (termasuk build image, ±5 menit)
set -uo pipefail

cd "$(dirname "$0")/.."
PASS=0; FAIL=0
ok()   { echo "  ✔ $1"; PASS=$((PASS+1)); }
fail() { echo "  ✘ $1"; FAIL=$((FAIL+1)); }
step() { echo; echo "== $1 =="; }

step "1. Statis: typecheck + lint"
pnpm typecheck >/dev/null 2>&1 && ok "typecheck" || fail "typecheck"
pnpm lint >/dev/null 2>&1 && ok "lint" || fail "lint"

step "2. Test unit (kuota, tz Jakarta, parsing)"
TOUT=$(pnpm test 2>&1)
[[ "$TOUT" == *"ℹ fail 0"* ]] && ok "unit test semua lulus" || fail "unit test"

step "3. Build frontend + server"
pnpm build:web >/dev/null 2>&1 && ok "vite build" || fail "vite build"
pnpm exec tsc -p tsconfig.server.json >/dev/null 2>&1 && ok "server compile" || fail "server compile"

step "4. Runtime smoke (tanpa LLM)"
TMPQA=$(mktemp -d)
export DATA_DIR="$TMPQA/data" AUTH_SECRET="qa-secret" ADMIN_PASSWORD="admin123" PORT=3456
node dist-server/index.js >"$TMPQA/server.log" 2>&1 &
SRV=$!
sleep 2
H="http://localhost:$PORT"
curl -s "$H/api/health" | grep -q '"ok":true' && ok "GET /api/health" || fail "GET /api/health"
T=$(curl -s -X POST "$H/api/auth/login" -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"admin123"}' | python3 -c "import sys,json;print(json.load(sys.stdin).get('token',''))")
[ -n "$T" ] && ok "login admin" || fail "login admin"
C=$(curl -s -X POST "$H/api/chats" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{}' | python3 -c "import sys,json;print(json.load(sys.stdin)['chat']['id'])")
curl -s -o /dev/null -w "%{http_code}" "$H/api/chats/$C" -H "Authorization: Bearer $T" | grep -q 200 && ok "chat CRUD" || fail "chat CRUD"
# isolasi: token palsu → 401
curl -s -o /dev/null -w "%{http_code}" "$H/api/chats/$C" -H "Authorization: Bearer palsu.xyz" | grep -q 401 && ok "token palsu → 401" || fail "isolasi token"
# admin API diproteksi
curl -s -o /dev/null -w "%{http_code}" "$H/api/admin/users" -H "Authorization: Bearer $T" | grep -q 200 && ok "admin API (admin)" || fail "admin API"
# kuota: isi pemakaian palsu jauh di atas batas → chat/stream harus 402
# (tanggal memakai tz Asia/Jakarta, sama seperti src/lib/quota.ts — UTC bisa
#  beda hari saat malam WIB)
python3 - "$TMPQA/data/owlchat.db" <<'EOF'
import sqlite3, sys
from datetime import datetime, timezone, timedelta
jakarta = datetime.now(timezone(timedelta(hours=7))).strftime('%Y-%m-%d')
db = sqlite3.connect(sys.argv[1])
db.execute(
    "INSERT INTO usage_daily (user_id, day, model, prompt_tokens, completion_tokens, cost_usd) VALUES (1, ?, 'uji', 1000, 1000, 99.0)",
    (jakarta,),
)
db.commit()
EOF
curl -s -o /dev/null -X PUT "$H/api/admin/users/1/limits" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{"daily":1}'
code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$H/api/chat/stream" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d "{\"chatId\":$C,\"content\":\"tes\"}")
echo "$code" | grep -q 402 && ok "pintu kuota 100% → 402" || fail "pintu kuota (HTTP $code)"
# tanpa auth → 401
curl -s -o /dev/null -w "%{http_code}" -X POST "$H/api/chat/stream" -H 'Content-Type: application/json' -d '{}' | grep -q 401 && ok "chat tanpa auth → 401" || fail "chat tanpa auth"
kill $SRV 2>/dev/null; wait $SRV 2>/dev/null
rm -rf "$TMPQA"

if [ "${RUN_LLM:-0}" = "1" ]; then
  step "5. Streaming LLM nyata (butuh ROUTER_API_KEY di env)"
  if [ -n "${ROUTER_API_KEY:-}" ]; then
    TMPQA=$(mktemp -d)
    export DATA_DIR="$TMPQA/data" AUTH_SECRET="qa-secret" ADMIN_PASSWORD="admin123" PORT=3458
    node dist-server/index.js >"$TMPQA/server.log" 2>&1 &
    SRV=$!; sleep 2
    T=$(curl -s -X POST "http://localhost:$PORT/api/auth/login" -H 'Content-Type: application/json' -d '{"username":"admin","password":"admin123"}' | python3 -c "import sys,json;print(json.load(sys.stdin).get('token',''))")
    C=$(curl -s -X POST "http://localhost:$PORT/api/chats" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{}' | python3 -c "import sys,json;print(json.load(sys.stdin)['chat']['id'])")
    OUT=$(curl -s -N --max-time 120 -X POST "http://localhost:$PORT/api/chat/stream" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d "{\"chatId\":$C,\"content\":\"Balas satu kata: siap\"}")
    kill $SRV 2>/dev/null; wait $SRV 2>/dev/null; rm -rf "$TMPQA"
    DONE=$(echo "$OUT" | grep -A1 "^event: done$")
    echo "$OUT" | grep -q "event: delta" && ok "delta streaming" || fail "delta streaming"
    [[ "$DONE" == *'"usage"'* ]] && ok "usage di chunk akhir" || fail "usage di chunk akhir"
    [[ "$DONE" == *'"model"'* ]] && ok "nama model asli" || fail "nama model asli"
  else
    echo "  ⊘ lewati — set ROUTER_API_KEY dulu (export ROUTER_API_KEY=\$NINE_ROUTER_API_KEY)"
  fi
fi

if [ "${RUN_DOCKER:-0}" = "1" ]; then
  step "6. Docker build + container smoke"
  docker build -t owlchat:qa -f docker/Dockerfile . >/dev/null 2>&1 && ok "docker build" || fail "docker build"
  docker rm -f owlchat-qa >/dev/null 2>&1
  docker run -d --name owlchat-qa -p 3457:3000 -e AUTH_SECRET=qa -e ADMIN_PASSWORD=x -e ROUTER_API_KEY=dummy owlchat:qa >/dev/null
  sleep 4
  curl -s "http://localhost:3457/api/health" | grep -q '"ok":true' && ok "container health" || fail "container health"
  docker exec owlchat-qa python3 -c "import mcp, pikepdf, docx, openpyxl" >/dev/null 2>&1 && ok "python deps di container" || fail "python deps"
  docker rm -f owlchat-qa >/dev/null 2>&1
fi

step "7. Kebersihan repo sebelum push (tidak ada rahasia terkomit)"
git grep -qE "sk-[a-z0-9]{8,}" -- . ':!*.md' 2>/dev/null && fail "dugaan API key di file terkomit!" || ok "tidak ada API key di file terkomit"
git ls-files | grep -qE "^\.env$|^data/|\.db$" && fail ".env/data terkomit!" || ok ".env & data di luar git"

echo
echo "======================================="
echo "HASIL: $PASS lulus, $FAIL gagal"
[ $FAIL -eq 0 ] && echo "✅ SIAP PUSH" || echo "❌ PERBAIKI DULU"
exit $FAIL
