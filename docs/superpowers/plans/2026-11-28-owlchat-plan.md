# Rencana Kerja: OwlChat (nama kerja)

Referensi desain: `../specs/2026-11-28-owlchat-design.md` (disetujui pemilik, 2026-11-28)
Lokasi repo: `/mnt/Shared/Project/owlchat/`
Aturan umum: setiap fase harus lulus kriteria terima sebelum lanjut. Commit kecil per langkah.

---

## Fase 0 — Kerangka repo & tooling (± hari 1)

- [ ] Inisialisasi repo: satu package Node (`package.json`, pnpm), TypeScript strict, ESLint+Prettier ringkas.
- [ ] Struktur:
  ```
  src/            (Hono: api/, mcp/, lib/)
  web/            (React+Vite: components/, contexts/, styles/)
  python/         (MCP server bawaan: tools_server.py, tools/)
  migrations/     (SQL SQLite, append-only — pola dasar)
  docker/         (Dockerfile, compose.yaml, Caddyfile tidak perlu — pakai Cloudflare)
  ```
- [ ] `tokens.css` disalin dari design system + `fonts.css` (Comfortaa .woff2 dibundel).
- [ ] CI ringan (opsional): typecheck + lint.

**Terima:** `pnpm dev` menjalankan Hono :3000 yang menyajikan halaman React kosong bertema OwlChat; `pnpm typecheck` bersih.

## Fase 1 — Auth + chat streaming ke LLM provider (± hari 2–4)

- [ ] SQLite (better-sqlite3) + migrasi: `users`, `chats`, `messages`.
- [ ] Auth pola dasar: PBKDF2 password, bearer token HMAC 24 jam, rate-limit login, admin seed dari env.
- [ ] Endpoint: `POST /api/auth/login|register(admin)`, `GET /api/auth/me`, CRUD `/api/chats`.
- [ ] `POST /api/chat/stream` (SSE): proxy ke LLM provider `chat/completions` dengan `stream_options.include_usage`; base URL + key via env (`ROUTER_BASE_URL`, `ROUTER_API_KEY`).
- [ ] Frontend: login, layout utama (sidebar riwayat + area chat + input), render streaming, tampilkan `usage`/model asli di footer pesan (data sudah ada, UI kecil saja).
- [ ] Default model dari env (`DEFAULT_MODEL=kerja-utama`); daftar model via `GET /v1/models` LLM provider.

**Terima:** login → chat baru → jawaban streaming tampil; refresh browser, riwayat tetap ada; cURL memverifikasi chunk terakhir membawa `usage` + nama model asli (sudah terbukti 2026-11-28).

## Fase 2 — Multi-user + dashboard admin (± hari 2)

- [ ] Migrasi: kolom `is_admin`, `is_active`.
- [ ] API admin (👑): list/create user, activate/deactivate, reset password.
- [ ] Semua query data disaring `user_id`; data orang lain → 404.
- [ ] UI dashboard admin sederhana (tabel user + aksi); user biasa lihat profilnya.

**Terima:** admin buat akun "adik" → login sebagai adik → hanya melihat chat-nya sendiri; user non-aktif ditolak di login.

## Fase 3 — Kuota uang + statistik (± hari 2–3)

- [ ] Migrasi: `model_prices` (model, input/output per juta token), `usage_daily` (user, tanggal, token in/out, biaya, model), `quota_limits` (user, periode, batas USD).
- [ ] Setiap respons (termasuk streaming) dicatat: token × harga model asli → agregat hari/minggu/bulan (timezone Asia/Jakarta).
- [ ] Pintu kuota: cek sebelum request dikirim ke LLM provider; ≥100% → 402 dengan pesan jelas; 80% → kirim `X-Quota-Warning` → UI tampilkan banner kuning (`--warning`).
- [ ] Dashboard admin: statistik pemakaian per user (uang, per periode), set/ubah batas, bekukan user.
- [ ] Halaman "pemakaianku" untuk user biasa.
- [ ] Test unit: parsing `usage`, agregasi periode, cek kuota (boundary 79/80/100%).

**Terima:** set batas kecil untuk akun uji → chat sampai 80% muncul peringatan → sampai 100% ditolak dengan pesan; admin naikkan batas dari dashboard → langsung bisa chat lagi.

## Fase 4 — MCP server Python + tool dokumen + panel pratinjau (± hari 4–6)

- [ ] `python/tools_server.py`: MCP server stdio (`@modelcontextprotocol/sdk` sebagai klien di sisi Node; server Python pakai `mcp` SDK). Child process dikelola Node (spawn, idle-kill).
- [ ] Tool bawaan: `modifikasi_dokumen` (pypdf/pikepdf + python-docx), `markdown` , `spreadsheet` (openpyxl). Batas waktu + batas ukuran file; input file selalu path milik user session (Node yang memutuskan, Python tidak menerima path arbitrer).
- [ ] Upload: `POST /api/files/upload` (≤25 MB → `data/files/<user_id>/`), file hasil tool dikembalikan sebagai attachment pesan.
- [ ] Agent loop Node: LLM minta tool → eksekusi via MCP → kirim hasil → lanjut; jejak tool + estimasi biaya di footer pesan.
- [ ] Panel kanan: pratinjau PDF (pdf.js), DOCX (mammoth → HTML), XLSX (tabel), tombol unduh, indikator halaman.
- [ ] Smoke test per tool; acceptance test dari desain: (1) PDF hitam→biru, (2) isi cover jurnal DOCX, (3) perbaiki numbering.

**Terima:** upload `CoverJurnall.docx` → "isi nama, NIM, judul, logo" → DOCX hasil muncul di panel pratinjau dan bisa diunduh; ketiga acceptance test lulus.

## Fase 5 — Pencarian web SearXNG + sitasi (± hari 1–2)

- [ ] Tool `pencarian_web` di MCP server Python: query ke `SEARXNG_URL` (JSON format — sudah aktif), ambil N hasil teratas, baca konten sumber (fetch + ekstraksi teks ringkas).
- [ ] Jawaban riset: sitasi bernomor bertaut ke sumber; jejak tool menampilkan jumlah sumber.
- [ ] `SEARXNG_URL` via env; tidak ada key (instance privat).

**Terima:** "cari printer hemat untuk kantor" → jawaban dengan 3+ sitasi yang bisa diklik; jejak tool tampil.

## Fase 6 — MCP eksternal per user + OpenFlowKit (± hari 2–3)

- [ ] Migrasi: `mcp_servers` (definisi admin: nama, perintah stdio, env, sifat `shared|per-user`), `user_mcp` (toggle per user).
- [ ] Runner MCP generik: spawn per (server, user) untuk sifat per-user; env disuntik per user (folder data user, kredensial).
- [ ] Dashboard admin: tambah/hapus/pin-versi MCP (OpenFlowKit via `uvx openflowkit==<versi>`, cache dibuat saat build image).
- [ ] Halaman pengaturan user: daftar MCP + toggle; tool dari MCP mati tidak pernah dikirim ke LLM.
- [ ] Test: dua user mengaktifkan MCP pribadi yang sama → state/kredensial tidak silang.

**Terima:** admin mendaftarkan OpenFlowKit → user aktifkan → "buat diagram alur X" menghasilkan diagram; tool dokumen tetap berjalan normal.

## Fase 7 — Polesan UI + dark mode (± hari 1–2)

- [ ] Mode gelap (`data-theme="dark"`, ikuti `prefers-color-scheme`, tersimpan per browser).
- [ ] Responsive mobile (breakpoint design system 767/900px), target sentuh 44px, focus ring token.
- [ ] Halaman pengaturan user (ganti password, toggle MCP, lihat kuota).
- [x] Branding final terpasang (T16): logo SVG di sidebar/login/chat kosong + favicon; nama OwlChat final.

**Terima:** checklist kontras design system lolos untuk semua teks baru; layar HP nyaman dipakai.

## Fase 8 — Docker + deploy ke VPS (± hari 1–2)

- [ ] Dockerfile multi-stage (build web → image runtime: Node 22 slim + Python 3.12 + dependency Python terpasang + uv cache OpenFlowKit pinned; tidak ada unduhan runtime).
- [ ] `compose.yaml`: service app + volume `data/`; healthcheck; restart unless-stopped; swap 2 GB di host.
- [ ] Cloudflare: subdomain `chat.example.com` → tunnel ke container (pola yang sama dengan layanan tunnel lain).
- [ ] Env produksi: `ROUTER_BASE_URL`, `ROUTER_API_KEY` (key testing pemilik), `SEARXNG_URL`, `AUTH_*`, `DEFAULT_MODEL`.
- [ ] Runbook singkat di README: update (`docker compose pull && up -d`), backup (`sqlite3 .backup` + `data/files/`), rotasi API key.

**Terima:** akses `https://chat.example.com` dari HP di luar rumah; login keluarga; satu siklus update + backup diulang tanpa error.

---

## Urutan & estimasi total: ± 2–3 minggu kerja santai.

---

## Jadwal dipercepat (persetujuan pemilik, 2026-11-28): target 7–10 hari kerja, maksimum 2 minggu

Prinsip: fase 0→1 berurutan (fondasi), fase 2+3 digabung jadi satu gelombang,
fase 7 dipangkas habis, fase 6 dipersempit. Yang ditunda masuk v1.1, bukan dibatalkan.

| Hari | Pekerjaan |
|---|---|
| 1 | Fase 0 (kerangka) + mulai Fase 1 (auth + migrasi dasar) |
| 2–3 | Fase 1 selesai: chat streaming end-to-end |
| 4 | Fase 2 + 3 sekaligus: multi-user + kuota uang (dibangun bersama karena keduanya menyentuh tabel user) |
| 5–7 | Fase 4: MCP Python + tool dokumen + panel pratinjau (fase terbesar, tidak dipotong) |
| 8 | Fase 5: SearXNG + sitasi |
| 9 | Fase 6 dipersempit: hanya OpenFlowKit + toggle MCP sederhana + isolasi per user |
| 10 | Fase 8: Docker + deploy `chat.example.com` |

**Ditunda ke v1.1 (setelah launch):**
- Dark mode lengkap (tokens gelap sudah ada di `tokens.css`, aktivasinya trivial — kalau sisa waktu, dikerjakan di hari 10)
- Halaman "pemakaianku" bergrafik; cukup angka + batas di v1
- Halaman pengaturan user lengkap; cukup ganti password + toggle MCP di v1
- Responsive polish ekstra; cukup layout dasar yang nyaman di HP
- Runbook panjang; cukup README update/backup/rotasi key

**Yang TIDAK dipotong (garis merah):** acceptance test tool dokumen (3 contoh nyata),
isolasi antar user, kriteria terima kuota (80%/100%), streaming + `usage`,
kriteria terima tiap fase tetap wajib lulus — kecepatan tidak boleh mengorbankan
pemeriksaan.

## Risiko & mitigasi yang sudah diketahui

| Risiko | Mitigasi |
|---|---|
| Model combo kadang tidak stabil untuk tool calling | Fallback: kalau `tool_calls` gagal, ulang sekali dengan model eksplisit dari daftar kurasi admin |
| Prompt LLM provider menambah token besar (7388 di tes) | Perhitungan kuota memakai `usage` asli — bukan estimasi lokal — jadi tetap akurat |
| VPS KVM LLM provider masih 401 | Tidak memblokir: base URL via env, arahkan ke endpoint aktif sampai KVM beres |
| uvx butuh jaringan saat runtime | Semua dependency Python + uv cache dibundel saat build image |
