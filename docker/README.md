# OwlChat — Runbook operasional

## Deploy pertama (VPS KVM 2 CPU / 2 GB)

1. Siapkan host: install Docker + Cloudflared, buat swap 2 GB:
   ```
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
2. Clone repo ke `/opt/owlchat`, salin env:
   ```
   cd /opt/owlchat/docker
   cp .env.example .env && nano .env   # isi AUTH_SECRET, ADMIN_PASSWORD, ROUTER_API_KEY
   ```
3. Jalankan:
   ```
   docker compose up -d --build
   ```
4. Cloudflare Tunnel (pola sama dengan router-lxc):
   ```
   cloudflared tunnel create owlchat
   cloudflared tunnel route dns owlchat chat.rokifran.me
   # config.yml: ingress → http://localhost:3100
   cloudflared tunnel run owlchat   (atau service install)
   ```
5. Cek `https://chat.rokifran.me` dari HP di luar rumah; login admin; buat akun keluarga.

## Update

```
cd /opt/owlchat && git pull
cd docker && docker compose up -d --build
```

## Backup

```
# database (aman walau jalan — pakai .backup, bukan cp langsung)
sqlite3 data/owlchat.db ".backup 'data/backup-$(date +%F).db'"
# file upload & user-data
tar czf data/files-$(date +%F).tar.gz data/files data/user-data
```
Simpan salinan di luar VPS (mis. rsync ke NAS / layanan storage).

## Rotasi API key provider

1. Buat key baru di 9Router.
2. Ubah `ROUTER_API_KEY` di `docker/.env`.
3. `docker compose up -d` (container restart, tanpa deploy ulang image).
4. Hapus key lama di 9Router setelah verifikasi chat jalan.

## Daftar env

| Var | Wajib | Default | Keterangan |
|---|---|---|---|
| AUTH_SECRET | ✅ | — | Kunci HMAC token login (acak, panjang) |
| ADMIN_PASSWORD | ✅ | — | Password admin pertama (seed) |
| ROUTER_API_KEY | ✅ | — | Key 9Router |
| ROUTER_BASE_URL | — | https://router-lxc.rokifran.me/v1 | Jangan hardcode di kode |
| DEFAULT_MODEL | — | kerja-utama | |
| SEARXNG_URL | — | https://search.rokifran.me | Fallback env; config utama di Dashboard Admin → Mesin pencari web |
| DATA_DIR | — | ./data | SQLite + uploads |
| ADMIN_USERNAME | — | admin | |
