# OwlChat operations runbook

How this thing runs in production. Same steps I follow every time, written
down so future-me doesn't have to remember.

## First deploy (VPS KVM 2 CPU / 2 GB)

1. Prep the host first: install Docker, Cloudflared, and the host tools the
   self-update script needs (`git` for tags, `sqlite3` for the DB backup —
   python3 is the fallback, but install sqlite3 for the preferred path):
   ```
   sudo apt update && sudo apt install -y git sqlite3
   ```
   Then give the VPS a 2 GB swap (it needs it):
   ```
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
2. Clone the repo to `/opt/OwlChat`, copy the env file:
   ```
   cd /opt/OwlChat/docker
   cp .env.example .env && nano .env   # fill AUTH_SECRET, ADMIN_PASSWORD, ROUTER_API_KEY
   ```
3. Start:
   ```
   docker compose up -d --build
   ```
4. Cloudflare Tunnel (same pattern as other tunneled services):
   ```
   cloudflared tunnel create owlchat
   cloudflared tunnel route dns owlchat chat.example.com
   # config.yml: ingress → http://localhost:3100
   cloudflared tunnel run owlchat   (or service install)
   ```
5. Open `https://chat.example.com` from your phone, ideally on mobile data so
   you're actually testing the tunnel from outside. Log in as admin and create
   the family accounts.
6. One-time setup — enable the self-update path unit (lets the admin
   dashboard's "Update" button work; without it the button only writes a
   trigger file that nothing executes):
   ```
   sudo cp docker/scripts/owlchat-update.path docker/scripts/owlchat-update.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now owlchat-update.path
   ```
   (repo is at `/opt/OwlChat` here — a plain `git clone
   https://github.com/rokifran/OwlChat.git` lands in a folder named
   `OwlChat`; the path is case-sensitive — if your clone is `/opt/owlchat`
   or elsewhere, fix `PathExists` in the `.path` unit AND `ExecStart` in
   the `.service` unit, then `daemon-reload` +
   `restart owlchat-update.path`. Verify with
   `systemctl show owlchat-update.path -p Paths`.)
## Update

Preferred: one click. Admin Dashboard → Pembaruan shows the installed vs
latest release tag; "Perbarui sekarang" writes
`docker/data/update.requested`, and the systemd path unit runs
`docker/scripts/update.sh` on the host:

```
button in dashboard
  → POST /api/admin/update → writes docker/data/update.requested (the data volume)
  → systemd path unit sees the file appear → owlchat-update.service
  → update.sh on the host:
      backup DB (sqlite3, python3 fallback) + tar files
      → pick the newest tag from git ls-remote (not git describe —
        see checklist #3) → git checkout <tag>
      → docker compose up -d --build
      → remove update.requested
  → UI polls /api/health + version (up to 10 min), then reports the result
```

Takes a few minutes; the web UI drops for a moment while the container is
recreated. While it runs the dashboard shows a status banner and lets you
stop *watching* (the host update keeps going; reload the page later to see
the result). If it fails, the panel says so and offers a retry — the button
never silently spins forever.

**Update fails or never starts? Checklist, in order:**

1. **Trigger file written but service never runs** — is the path unit
   watching the right path? `systemctl show owlchat-update.path -p Paths`
   must print your real repo path. The path is **case-sensitive**
   (`/opt/owlchat` ≠ `/opt/OwlChat` — the classic mistake). Fix both units,
   `daemon-reload`, `restart owlchat-update.path`. See step 6 of first
   deploy above.
2. **Service runs but exits 127 / "command not found"** — install the host
   tools: `sudo apt install -y sqlite3 git` (update.sh falls back to
   python3 for the DB backup, but install sqlite3 for the preferred path).
3. **Service runs, "update ke <old tag>", version never changes** — this
   was a real bug in old `update.sh` (git describe picks the tag *reachable
   from HEAD*, which is always the currently-installed one after the first
   checkout). Fixed in v1.16.5 — update manually once
   (`git fetch --tags && git checkout <newest-tag>`), newer runs are fine.
4. **Service rate-limited ("Start request repeated too quickly")** — the
   script failed several times in a row (systemd limits retries). Fix the
   cause (see journal), then `sudo systemctl reset-failed
   owlchat-update.service`, and trigger again. The trigger file must be
   *absent* before the next attempt: `rm -f
   /path/to/repo/docker/data/update.requested`.
5. **Stuck after a previous failure** — a left-over
   `update.requested` does not re-trigger on `touch` (systemd path units
   react to the file *appearing*, not existing). Remove it, then press
   "Perbarui" again.

`journalctl -u owlchat-update.service --since "-15 min" --no-pager` shows
what actually happened; `-f` alone can miss a fast finished run (oneshot)
and only replays old entries.

Manual fallback stays the same as it always was:
```
cd /path/to/repo && git fetch --tags && git checkout <tag-terbaru>
cd docker && docker compose up -d --build
```

## External MCP servers

MCP commands run inside the container, so anything that downloads at runtime
(`npx …`, `uvx …`) fails — only commands already installed inside the
container work. Nothing is preinstalled; the admin installs the servers they
actually need, manually, while the container is running:

```bash
docker exec -it owlchat pip install --no-cache-dir jobspy-mcp==0.2.0
```

Then register the binary's plain command (`jobspy-mcp`) in the admin
dashboard like any other server. For an npm-based server, install its
package globally first (`docker exec -it owlchat npm install -g <pkg>`;
Node 22 ships in the image), then register its binary. Add the same install
to a custom Dockerfile (`RUN pip install --no-cache-dir jobspy-mcp==X.Y.Z`
or `RUN pip install uv && uv tool install <pkg-mcp>==X.Y.Z`) if it must
survive image rebuilds and self-updates.

### Remote MCP (URL) — termasuk GitHub via container host

Sejak T27, kolom perintah di dashboard admin menerima URL `http(s)://`:
OwlChat connect langsung via Streamable HTTP (fallback SSE), tanpa proses
lokal. Dua pola:

1. **Remote publik** — mis. GitHub hosting resmi:
   name `github`, command `https://api.githubcopilot.com/mcp/`, lalu admin
   mendeklarasikan credential `Authorization` (user mengisi PAT masing-masing;
   dikirim sebagai `Authorization: Bearer <pat>`). Toolset via header statis
   `{"X-MCP-Toolsets": "repos,issues"}` (JSON headers di form) atau path
   `/x/<toolset>`; read-only via `/readonly`.
2. **MCP docker di host yang sama** — contoh GitHub MCP Server resmi:
   ```
   docker compose --profile mcp-github up -d
   ```
   Service `mcp-github` (ghcr.io/github/github-mcp-server, mode `http`)
   hidup di jaringan compose internal (tidak ada port ke host). Daftarkan
   di dashboard: command `http://mcp-github:8082`, credential `Authorization`
   per user (PAT). Token tidak pernah dibake ke env container — satu
   container melayani semua user dengan identitas masing-masing.

Header statis admin diisi di form (JSON); kredensial user yang
direferensikan `{KEY}` di header statis di-substitusi per request. Tidak ada
install ke container owlchat yang diperlukan untuk kedua pola ini.

## Backup

```
# database (safe while running; use .backup, not a plain cp)
sqlite3 data/owlchat.db ".backup 'data/backup-$(date +%F).db'"
# uploads & user-data
tar czf data/files-$(date +%F).tar.gz data/files data/user-data
```

Store copies somewhere that isn't the VPS itself, like a NAS or an rsync job
to another machine. A backup that dies with the server is not a backup.

## Rotate provider API key

Providers expire or revoke keys eventually. When that day comes:

1. Create a new key at the LLM provider.
2. Change `ROUTER_API_KEY` in `docker/.env`.
3. `docker compose up -d` (container restart, no image rebuild).
4. Delete the old key at the LLM provider, but only after chat still works.

## Environment variables

| Var | Required | Default | Description |
|---|---|---|---|
| AUTH_SECRET | yes | — | HMAC key for login tokens (long random string) |
| ADMIN_PASSWORD | yes | — | First admin password (seed) |
| ROUTER_API_KEY | yes | — | LLM provider key |
| ROUTER_BASE_URL | — | https://llm.example.com/v1 | Don't hardcode in code |
| DEFAULT_MODEL | — | kerja-utama | |
| SEARXNG_URL | — | https://search.example.com | Fallback env; primary config in Admin Dashboard → Web search engines |
| DATA_DIR | — | ./data | SQLite + uploads |
| ADMIN_USERNAME | — | admin | |
| SELF_UPDATE_REMOTE | — | https://github.com/rokifran/OwlChat.git | Git URL for the version check (`git ls-remote --tags`) |
