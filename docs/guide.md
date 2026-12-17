# OwlChat Usage Guide

Daily guide: first setup, chat, tools, and admin. For production deployment
(Docker + Cloudflare Tunnel) see [docker/README.md](../docker/README.md). For
design decisions see [docs/WHY.md](WHY.md).

---

## 1. First setup

### Development

```bash
git clone <repo-url> OwlChat
cd OwlChat
pnpm install
cp .env.example .env    # fill in AUTH_SECRET and ADMIN_PASSWORD
pnpm dev                # API on :3000 + web build watch
```

Open `http://localhost:3000`. If the page is blank, run `pnpm build:web` once
first (`dist/` doesn't exist yet).

### Production (Docker)

```bash
cd docker
cp .env.example .env && nano .env   # AUTH_SECRET, ADMIN_PASSWORD, ROUTER_API_KEY
docker compose up -d --build        # runs on 127.0.0.1:3100
```

Full details (swap, Cloudflare Tunnel, backups) are in
[docker/README.md](../docker/README.md).

### First login

The admin account is created automatically on first start, from
`ADMIN_USERNAME` (default `admin`) and `ADMIN_PASSWORD` in `.env`. Log in, then
immediately change the password in **Pengaturan → Akun**: `ADMIN_PASSWORD` is
used only once; afterwards the password is stored (hashed) in the database.

![Login page](screenshots/login.png)

---

## 2. Connect an LLM provider (admin)

OwlChat works with any OpenAI-compatible API (OpenRouter, OpenAI, Ollama,
vLLM, etc.). Two paths:

1. **Default from env**: fill `ROUTER_BASE_URL` + `ROUTER_API_KEY` in `.env`.
   Models appear without prefixes.
2. **Via dashboard**: **Pengaturan → Admin → Provider & Harga**: fill in the
   name, endpoint, and API key (encrypted at rest), click **Tambah**, then
   **activate** it via the switch in the table. The **Uji** button (flask icon)
   tests the connection and counts how many models are available.

Model prices can be entered manually, or click **Sinkronkan otomatis** to pull
OpenRouter prices. Prices are used to compute usage & quota.

Reasoning options are loaded per model automatically: from the provider's
model metadata when available (e.g. OpenCode), or from the models.dev /
OpenRouter catalog (e.g. CommandCode). Under **Provider & Harga → Reasoning
per model** an admin can override a model manually, mark it as having no
reasoning, or reset it back to automatic.

![Admin provider](screenshots/admin-provider.png)

---

## 3. Create family accounts (admin)

**Pengaturan → Admin → User**: fill username + password, click **Buat akun**.
For each user:

- **Set batas** (gauge icon): daily/weekly/monthly spending cap in USD.
  ≥80% shows a warning, ≥100% blocks chat until the cap is raised.
- **Set model** (checklist icon): model allowlist; empty = all models.
- **Active switch**: freeze an account without deleting it.
- **Hapus** (trash icon): deletes the account along with all its chats &
  files, with a confirmation dialog.

![Admin dashboard](screenshots/admin-users.png)

---

## 4. Everyday chat

- **Chat baru** in the sidebar; history grouped by Today / Yesterday / 7 days
  / Older. Hover an item → delete button (with confirmation).
- **Send**: Enter. New line: Shift+Enter. While the answer streams, the send
  button becomes **Berhenti**.
- **Attachments**: the `+` button, drag & drop, or paste (Ctrl/⌘+V). PDF,
  DOCX, XLSX, images, text. Their content becomes context for the answer.
- **Copy** answers, **edit** messages, and react 👍/👎 below each message.
- Model and reasoning effort are selected in the header. Effort options follow
  the selected model; models without reasoning hide the selector.
- Suggested prompts appear when the chat is empty; click to start.

![OwlChat chat](screenshots/chat.png)

---

## 5. Built-in tools & web search

When you ask a question, the model may use built-in tools automatically:

- **Documents & spreadsheets**: read/fill PDF, DOCX, XLSX (e.g. "fill in the
  name, student ID, and title in CoverJurnall.docx").
- **Diagrams & SVG**: flowcharts, mermaid, downloadable SVG.
- **Web page reading**: paste a URL, its content is read.
- **Code**: small Python execution on the server.
- **Web search**: configured in **Pengaturan → Admin → Mesin pencari**:
  DuckDuckGo (free, default) or SearXNG/Brave/Exa/Tavily with API keys.

---

## 6. MCP tools & credentials

- **Admin** registers external MCP servers in
  **Pengaturan → Admin → MCP & Skill**, including any credential fields they
  need (mark them **wajib** so users can't activate the server before filling
  them in). Four kinds of entry — full runbook in `docker/README.md` →
  "External MCP servers":

  | Kind | Example command | Works in production? |
  |---|---|---|
  | Remote URL | `https://api.githubcopilot.com/mcp/` | ✅ |
  | Docker container on the host | `http://mcp-github:8082` | ✅ |
  | uvx / npx | `uvx mcp-server-fetch` | ✅ (both launchers ship in the image) |
  | Local binary | `jobspy-mcp` | ✅ after installing it first |

  - **remote URL** — an `http(s)://` endpoint: OwlChat connects directly via
    Streamable HTTP (older SSE-only servers get a one-time fallback), with no
    local process and nothing to install. Optional static headers (JSON) can
    be set by the admin; a user credential referenced as `{KEY}` inside a
    header is substituted per request (e.g. header
    `Authorization: Bearer {GITHUB_PAT}`), and credentials not referenced
    are sent as their own header. Read-only via `/readonly` path or the
    `{"X-MCP-Readonly": "true"}` header.
  - **stdio command (uvx / npx)** — spawns a local process that downloads
    its package from the registry on first connect (`uvx mcp-server-fetch`,
    `npx -y @modelcontextprotocol/server-everything`). Works in production
    too — both launchers ship in the image — but the cache is lost on
    container recreate and the first request waits for the download; prefer
    a pinned install for servers you rely on.
  - **stdio command (local binary)** — a plain command already installed
    inside the production container:
    `docker exec -it owlchat pip install --no-cache-dir <pkg>==X.Y.Z`
    (Python) or `docker exec -it owlchat npm install -g <pkg>` (Node 22 is
    in the image), then register the binary name. Reinstall after container
    recreate, or pin it in a custom Dockerfile to survive rebuilds.
  - **credentials** work the same everywhere: admin declares fields (env key
    + label + wajib), users fill their own values; stdio servers get them as
    environment variables, remote servers as request headers.
  The built-in Python tools are always available.
  After enabling a server, the admin page's **Koneksi MCP aktif** table shows
  Connected (tool count) or Failed (hover for the error).

## 7. Skills

Skills = multi-file instruction packs attachable to chats. The admin installs
them via markdown text, `.md`/`.zip` upload, or `npx skills add …` from GitHub
in **Pengaturan → Tool & Skill → Skill**. Skills that ship scripts run them
only on demand: the model calls `jalankan_skill(skill, script, args)` after
reading `SKILL.md`, with the working directory set to the user's file folder,
the server's Python interpreter, the server environment, a 180 s timeout, and
`.py`/`.sh`/`.js`/`.mjs`/`.cjs` only. Nothing runs during install.
Files the script creates in the user's folder are reported (`HASIL_FILE:`) and
attached to the reply automatically.
Size limits: SKILL.md ≤ 120,000 characters; uploaded `.md`/`.zip` ≤ 10 MB; a
skill folder ≤ 10 MB and 200 files. Installing from GitHub downloads only the
skill folder (Git Trees API + raw files), so monorepo skills work regardless of
repo size. The repo tree is cached for 10 minutes, so installing several skills
from one repo costs a single API call. Without authentication GitHub allows 60
API calls/hour — set `GITHUB_TOKEN` (any PAT, no scopes needed) in `.env` for
5000/hour; installs then typically cost one call per repo, not per skill. If
the API is unavailable it falls back to the repo zipball, capped at 60 MB. The
body is capped before buffering, and a zip's declared content size is checked
before extraction — oversized uploads fail with HTTP 413.

## 8. Memory

**Pengaturan → Memori**: the active switch lets the assistant remember facts
about you across conversations ("remember I'm a physics teacher"). Turn off
anytime.

---

## 9. Usage & quota

- **Pengaturan → Pemakaian**: estimated cost + usage bars per period.
- **Username popover** in the sidebar: daily summary, memory, theme,
  shortcuts to settings.

![Settings & usage](screenshots/settings.png)

![User popover](screenshots/user-popover.png)

## 10. Theme

Three options: **Sistem / Terang / Gelap** (in the username popover). Stored
per browser; dark mode without flash on load.

---

## 11. Backup & update

- **Backup**: the SQLite database lives in `DATA_DIR` (`data/owlchat.db` in
  compose). Use `sqlite3 data/owlchat.db ".backup 'backup.db'"` — safe while
  the server runs. Direct `cp` risks corruption. User uploads live in
  `DATA_DIR/uploads/`.
- **Update (Docker deploy, preferred)**: Admin Dashboard → **Pembaruan**.
  The panel compares the installed version with the newest release tag;
  "Perbarui sekarang" triggers the host updater (backup → checkout latest
  tag → rebuild → container restart) and reports success or failure —
  a stuck silent button is a bug, not the expected behavior. One-time host
  setup (systemd path unit) and a troubleshooting checklist live in
  [docker/README.md](../docker/README.md), section "Update".
- **Update (manual)**: `git fetch --tags && git checkout <tag-terbaru> &&
  docker compose up -d --build` (on the VPS) or `pnpm build && pnpm start`
  (development). DB migrations run automatically at start, in order, never
  rolled back automatically.
- **Rotate API key**: Admin Dashboard → Provider → **Edit** (pencil icon);
  leaving the key field empty keeps the old key.

## 12. Common issues

| Symptom                       | Cause & fix                                                                                                                                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat blocked "batas habis"    | That period's quota is full. The admin raises the cap via **Set batas**, or wait for a new period.                                                                                                        |
| No models in the picker       | No active provider, or the user has a model allowlist. Check **Provider & Harga** and **Set model**.                                                                                                      |
| MCP fails to connect          | Wrong stdio command or incomplete credentials. See the error column in the **Koneksi MCP aktif** table and fill in credentials via the **Kredensial** button.                                             |
| Web search returns nothing    | The search engine needs a key that hasn't been filled in. Open **Admin → Mesin pencari**.                                                                                                                 |
| Forgot admin password         | The password is stored hashed, not recoverable. No built-in reset CLI. Options: edit the `users` table in the DB manually, or delete `DATA_DIR` to start over (**wipes all data**).                        |
| MCP fails to connect in production | The command isn't installed inside the container. Install it manually (`docker exec -it owlchat pip install --no-cache-dir <pkg>==X.Y.Z`) and register it in the admin dashboard. See section 6.                                     |
| Update button says "Cannot check the latest version" | The container cannot reach the release tags. Test: `docker exec owlchat git ls-remote --tags https://github.com/rokifran/OwlChat.git 'v*'`. Check `SELF_UPDATE_REMOTE` if set. |
| Update button clicked, "Updating…" for ages, no result | The host updater failed or the path unit is misconfigured. `journalctl -u owlchat-update.service -n 50 --no-pager` on the host shows why. Full checklist: [docker/README.md](../docker/README.md) → "Update". |
