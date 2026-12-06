# OwlChat

<p align="center">
  <img src="docs/logo.svg" alt="Logo OwlChat: burung hantu dalam gelembung percakapan" width="128" />
</p>

Self-hosted AI chat for families. One container, per-user accounts, streaming
chat with any OpenAI-compatible LLM provider, built-in document/spreadsheet/web
tools via MCP, and an admin dashboard, all on a small VPS (2 CPU / 2 GB).

|                                                          |                                                      |
| -------------------------------------------------------- | ---------------------------------------------------- |
| ![Chat OwlChat](docs/screenshots/chat.png)               | ![Popover user](docs/screenshots/user-popover.png)   |
| ![Pengaturan & pemakaian](docs/screenshots/settings.png) | ![Dashboard admin](docs/screenshots/admin-users.png) |

New here? Start with the [usage guide](docs/guide.md) — first login,
connecting a provider, creating family accounts, and everyday chat.

## Features

- **Multi-user auth**: admin seeds first login; admin creates family accounts.
- **Streaming chat**: SSE streaming, multiple chats, favorites, per-chat model selection.
- **Bring-your-own provider**: any OpenAI-compatible API (base URL + key), managed
  in Admin Dashboard → API Providers; keys encrypted at rest. Model prices
  auto-synced from OpenRouter, per-user usage & quota tracking.
- **Built-in MCP tools**: documents (PDF/DOCX), markdown, spreadsheets (XLSX),
  web search (SearXNG/Brave/Exa/Tavily/DuckDuckGo), page reading, diagrams, SVG,
  memory, code execution, skills.
- **Custom MCP servers**: per-user activation; the admin dashboard accepts
  remote URLs (hosted MCP endpoints and MCP containers on the same Docker
  network, over Streamable HTTP/SSE), local binaries installed into the
  running container (`docker exec … pip/npm install …`), and registry
  launchers (`npx`, `uvx` — both in the image) that fetch the package on
  first connect — per-user credentials flow as env vars (stdio) or request
  headers (remote). Full runbook:
  [docker/README.md](docker/README.md) → "External MCP servers".
- **Skills**: reusable multi-file skill definitions linked to chats.
- **File uploads**: per-user file storage, used as chat/tool context.
- **Web search config**: stored in DB, keys encrypted, env is fallback only.
- **Health check**: `GET /api/health`.
- **One-click self-update**: Admin Dashboard → Pembaruan shows installed vs
  latest release; the button triggers a backup-then-rebuild on the host via
  a systemd path unit, with clear success/failure feedback. One-time host
  setup required — see [docker/README.md](docker/README.md) → "Update".

## Tech stack

| Layer          | Tech                                                                                    |
| -------------- | --------------------------------------------------------------------------------------- |
| API server     | Node.js + [Hono](https://hono.dev) (`@hono/node-server`), SSE streaming                 |
| Database       | SQLite ([better-sqlite3](https://github.com/WiseLibs/better-sqlite3)), SQL migrations   |
| Frontend       | React 18 + Vite + TypeScript, lucide-react, mermaid                                     |
| AI protocol    | [Model Context Protocol](https://modelcontextprotocol.io) (`@modelcontextprotocol/sdk`) |
| Built-in tools | Python 3.12 MCP stdio server (`mcp`, pypdf/pikepdf, python-docx, openpyxl, httpx)       |
| Deploy         | Docker multi-stage (Node 22 + Python 3.12 side-by-side), Cloudflare Tunnel              |

## Minimum requirements

**Development:**

- Node.js ≥ 22, pnpm (via `corepack`), Python ≥ 3.12 (`PYTHON_BIN` on PATH) for the built-in tool server
- ~1 GB disk, 512 MB RAM

**Production (Docker):**

- Any host with Docker (image bundles Node 22 and Python 3.12, nothing else needed)
- 2 CPU / 2 GB RAM VPS (add a 2 GB swap on small instances)
- Ports: container `3000`, published on `127.0.0.1:3100` (tunnel/reverse-proxy target)

## Installation (development)

```bash
git clone <repo-url> OwlChat
cd OwlChat
pnpm install
cp .env.example .env    # fill AUTH_SECRET, ADMIN_PASSWORD (dev values)
pnpm dev                # Hono API on :3000 + vite build --watch
```

Open `http://localhost:3000`, log in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`.

> The frontend is served from `dist/` (Vite build). `pnpm dev` rebuilds it in
> watch mode; run `pnpm build:web` once if `dist/` doesn't exist yet.

Step-by-step walkthrough of the app itself (provider setup, family accounts,
tools, skills, quotas) is in [docs/guide.md](docs/guide.md).

## Usage

### Commands

| Command          | Purpose                                                          |
| ---------------- | ---------------------------------------------------------------- |
| `pnpm dev`       | Dev mode: API (tsx watch) + web build watch, concurrent          |
| `pnpm dev:api`   | API only (tsx watch)                                             |
| `pnpm build`     | Typecheck + web build + server compile (`dist/`, `dist-server/`) |
| `pnpm start`     | Run compiled server (`node dist-server/index.js`)                |
| `pnpm typecheck` | Both TS configs, no emit                                         |
| `pnpm lint`      | ESLint on `src` and `web/src`                                    |
| `pnpm format`    | Prettier                                                         |
| `pnpm test`      | Unit tests (`node --test`)                                       |

### Pre-push QA

```bash
bash scripts/qa.sh                      # fast: static + unit + build + API smoke (~1 min)
RUN_LLM=1 ROUTER_API_KEY=$NINE_ROUTER_API_KEY bash scripts/qa.sh   # + real streaming LLM
RUN_DOCKER=1 bash scripts/qa.sh         # + docker build & container smoke (~5 min)
```

Last output `✅ SIAP PUSH` ("ready to push") = safe. The script also verifies no
API keys / `.env` / databases leak into git.

### Admin Dashboard

Log in as admin → Dashboard: user accounts, API providers (base URL/key, encrypted),
model allowlist, web search engines, MCP servers (admin-managed), skills, usage & prices.

## Deployment

See [docker/README.md](docker/README.md) for the full runbook: first deploy,
Cloudflare Tunnel (`chat.example.com`), updates, backup, API key rotation.

Quick version:

```bash
cd docker
cp .env.example .env && nano .env   # AUTH_SECRET, ADMIN_PASSWORD, ROUTER_API_KEY
docker compose up -d --build        # serves 127.0.0.1:3100
```

## Configuration (environment variables)

| Var               | Required     | Default       | Description                                                                                       |
| ----------------- | ------------ | ------------- | ------------------------------------------------------------------------------------------------- |
| `AUTH_SECRET`     | yes          | —             | HMAC key for login tokens (long random string)                                                    |
| `ADMIN_PASSWORD`  | yes          | —             | First admin password (seeded on first start only)                                                 |
| `ROUTER_API_KEY`  | yes (Docker) | —             | Default LLM provider API key                                                                      |
| `ADMIN_USERNAME`  | —            | `admin`       | First admin username                                                                              |
| `PORT`            | —            | `3000`        | Server port                                                                                       |
| `DATA_DIR`        | —            | `./data`      | SQLite DB, uploads, user-data (volume this folder)                                                |
| `ROUTER_BASE_URL` | —            | empty         | Default provider base URL (OpenAI-compatible); if empty, all providers managed in Admin Dashboard |
| `DEFAULT_MODEL`   | —            | `kerja-utama` | Default chat model                                                                                |
| `SEARXNG_URL`     | —            | empty         | Web search fallback; primary config lives in Admin Dashboard (stored in DB, encrypted)            |
| `PYTHON_BIN`      | —            | `python3`     | Python used to spawn the built-in MCP tool server                                                 |
| `TOOL_MAX_PARALLEL` | —            | `2`           | Max parallel heavy tool calls (modifikasi_dokumen, jalankan_kode); each slot peaks ~80-110 MB; applies on restart; 1 = serial |
| `SELF_UPDATE_REMOTE` | —         | GitHub repo URL | Git URL the update panel checks for the newest release tag (`git ls-remote --tags`); set it if you fork or mirror the repo |

## Project structure

```
src/            API server (Hono)
  index.ts      entry: migrations, admin seed, routes, static serving
  api/          auth, chats, chat (SSE), admin, files, mcp, skills, models, providers, search
  lib/          db, config, auth, quota, mcp runner, secretbox (key encryption)
web/            React SPA (Vite)
python/         Built-in MCP stdio server + tools (docs, sheets, search, ...)
migrations/     SQL migrations (users, chats, quota, files, providers, skills, search config)
docker/         Dockerfile, compose.yaml, ops runbook
scripts/qa.sh   Pre-push QA pipeline
data/           SQLite + uploads (never commit; keep backups off-host)
docs/           Design system + historical design docs
```

## Notes

- Day-to-day usage (chat, attachments, tools, skills, quotas): [docs/guide.md](docs/guide.md).
- File paths are resolved server-side by user session; the Python MCP server only
  receives validated file IDs, never LLM-supplied paths.
- Provider keys and search engine keys are encrypted at rest (`secretbox`).
- Database backups: use `sqlite3 ... ".backup"` (safe while running), not `cp`.
- [Why this exists →](docs/WHY.md)
- Branching and versioning rules: see [`.rule/BRANCHING.md`](.rule/BRANCHING.md)
  and [`.rule/VERSIONING.md`](.rule/VERSIONING.md).

## License

[MIT](LICENSE)
