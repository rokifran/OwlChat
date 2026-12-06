# OwlChat operations runbook

How this thing runs in production. Same steps I follow every time, written
down so future-me doesn't have to remember.

## First deploy (VPS KVM 2 CPU / 2 GB)

1. Prep the host first: install Docker, Cloudflared, git, and sqlite3 (the
   self-update script backs up the DB with it; python3 is the fallback, but
   install sqlite3 for the preferred path):
   ```
   sudo apt update && sudo apt install -y sqlite3
   ```
   Then give the VPS a 2 GB swap (it needs it):
   ```
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
2. Clone the repo to `/opt/owlchat`, copy the env file:
   ```
   cd /opt/owlchat/docker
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
   (repo is at `/opt/owlchat` here; the path is case-sensitive — if your
   clone is `/opt/OwlChat` or elsewhere, fix `PathExists` in the `.path` unit
   AND `ExecStart` in the `.service` unit, then `daemon-reload` +
   `restart owlchat-update.path`. Verify with
   `systemctl show owlchat-update.path -p Paths`.)
## Update

Preferred: one click. Admin Dashboard → Pembaruan shows the installed vs
latest release tag; "Perbarui sekarang" writes
`docker/data/update.requested`, and the systemd path unit runs
`docker/scripts/update.sh` on the host: backup DB + files → checkout the
latest `v*` tag → `docker compose up -d --build` → remove the trigger file.
Takes a few minutes; the web UI drops for a moment while the container is
recreated.

If the update fails midway (e.g. build error), the container is untouched
and the trigger file stays — press the button again to retry once the
issue is fixed. Manual fallback stays the same as it always was:
```
cd /opt/owlchat && git pull
cd docker && docker compose up -d --build
```

## External MCP servers

MCP commands run inside the container, so anything that downloads at runtime
(`npx …`, `uvx …`) fails. Only commands baked into the image at build time
work. The image preinstalls `jobspy-mcp` (job search across LinkedIn, Indeed,
Glassdoor, ZipRecruiter, Google, Bayt, Naukri, BDJobs) — register it in the
admin dashboard with the plain command:
```
jobspy-mcp
```
To add another external MCP server, pin it in `docker/Dockerfile` (pip or
`uv tool install <pkg>==X.Y.Z`), rebuild, then register the binary's command.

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
| SELF_UPDATE_REMOTE | — | https://github.com/rokifran/owlchat.git | Git URL for the version check (`git ls-remote --tags`) |
