# OwlChat

Chat AI keluarga self-hosted. Stack: Hono + SQLite + React/Vite, MCP server Python.

## QA lokal (sebelum push)

```bash
bash scripts/qa.sh                       # cepat: statis + unit + build + smoke API (±1 menit)
RUN_LLM=1 ROUTER_API_KEY=$NINE_ROUTER_API_KEY bash scripts/qa.sh   # + streaming LLM nyata
RUN_DOCKER=1 bash scripts/qa.sh          # + docker build & container smoke (±5 menit)
```

Keluaran terakhir `✅ SIAP PUSH` berarti aman. Skrip juga memeriksa tidak ada
API key / `.env` / database yang terbawa ke git.

## Dev harian

```bash
pnpm install
pnpm dev            # Hono :3000 + vite build --watch
pnpm typecheck && pnpm lint && pnpm test
```

Salin `.env.example` → `.env` (key LLM provider lewat env, jangan ditulis di file).

## Deploy

Lihat [docker/README.md](docker/README.md) — Dockerfile, compose, runbook
Cloudflare Tunnel `chat.example.com`, backup, dan rotasi API key.
