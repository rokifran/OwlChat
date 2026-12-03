# Desain: OwlChat (nama kerja) — Chat AI Keluarga Self-Hosted

Tanggal: 2026-11-28
Status: menunggu persetujuan
Nama: "owlchat" adalah nama final. Logo final terpasang — lihat ticket T16
(`web/public/owlchat-icon.svg` / `owlchat-logo.svg`, warna = brand constants).

---

## 1. Niat dan alasannya

pemilik berlangganan OpenCode Go + CommandCode, digabungkan di LLM provider (self-hosted)
yang dia deploy sendiri. Limit langganannya untuk pemakaian pribadi selalu sisa
banyak tiap bulan. Sementara itu keluarganya (orang tua, adik) kehabisan limit
cepat di ChatGPT/Claude/Gemini karena tidak berlangganan.

Aplikasi ini adalah **pengganti ChatGPT/Claude/Gemini untuk satu keluarga**:
web chat AI yang di-self-host, antarmuka dan alurnya mirip tiga platform itu
supaya semua anggota keluarga tidak perlu beradaptasi, tapi semua request LLM
diarahkan ke API milik pemilik sendiri (LLM provider utamanya, bisa provider lain).

Momen pemicu: LibreChat dihapus total dari laptop (24 Nov 2026) karena "tidak
sesuai kebutuhan"; Open Web UI dicoba dan ditolak karena "konfigurasi terlalu
ribet". Aplikasi ini dibuat sendiri supaya ringan, minim konfigurasi, dan punya
persis fitur yang dibutuhkan keluarga.

## 2. Tujuan

- **G1 — Chat harian yang familier.** UI meniru pola ChatGPT: sidebar riwayat
  chat, area percakapan, input di bawah, jawaban streaming.
- **G2 — API milik sendiri.** Semua request lewat LLM provider (custom endpoint,
  termasuk fitur smart router/combo). Juga mendukung endpoint OpenAI-compatible
  lain dengan API key sendiri.
- **G3 — Multi-user keluarga.** Akun dibuat oleh admin (tanpa self-registration).
  Tiap user punya riwayat chat sendiri.
- **G4 — Kuota dalam uang.** Pemakaian tiap user dihitung sebagai estimasi biaya
  (token × harga model), dengan batas harian/mingguan/bulanan, peringatan di
  80%, dan admin bisa membekukan/menaikkan batas dari dashboard kapan saja.
- **G5 — Kerja dokumen sebagai fitur inti.** Upload PDF/DOCX/Excel, instruksi
  bahasa manusia, hasil file baru yang bisa dipratinjau dan diunduh.
- **G6 — Riset dengan mesin pencari milik sendiri.** Pencarian web via SearXNG
  yang sudah di-deploy pemilik di VPS terpisah.
- **G7 — Dapat diperluas lewat MCP.** Admin menginstal MCP server; tiap user
  mengaktifkan/menonaktifkan sesukanya; MCP berkeadaan (memory, Google
  Workspace) berjalan terisolasi per user.

## 3. Non-tujuan (untuk versi ini)

- Tidak ada self-registration; tidak ada OAuth sosial; tidak ada email verification.
- Tidak ada billing/payment; kuota murni angka di dashboard.
- Tidak ada berbagi chat antar user; tidak ada workspace kolaboratif.
- Tidak menjalankan model lokal; aplikasi murni jembatan ke API eksternal.
- Tidak ada aplikasi mobile native; web responsif saja.
- Tidak ada dark/light per-user yang rumit — mode terang default + gelap,
  pengikut preferensi, disimpan per browser.

## 4. Anti-tujuan (kegagalan meski secara teknis "berhasil")

- **Konfigurasi ribet ala Open Web UI.** Perawatan harus cukup dengan tiga hal:
  update dependensi, kelola user, rotasi API key.
- **Tool dokumen yang setengah jadi.** Tolok ukur: tool harus mampu melakukan
  apa yang pemilik lakukan dengan OpenCode hari ini (contoh: memperbaiki numbering
  halaman dengan benar). Tool lemah = aplikasi gagal.
- **Kebocoran antar user.** Memory, kredensial, atau riwayat satu user tidak boleh
  pernah terlihat oleh user lain — termasuk lewat MCP berkeadaan.

## 5. Keputusan yang sudah dibuat (oleh pemilik)

| Keputusan | Pilihan |
|---|---|
| Deployment | VPS KVM terpisah (2 vCPU / 2 GB RAM), Docker Compose, bukan cloud besar |
| Database | SQLite (better-sqlite3), satu file, backup = salin file |
| Bahasa aplikasi utama | TypeScript / Node.js 22 LTS — pemilik terbiasa ekosistem JS |
| Framework backend | Hono, satu proses serve `dist/` + API (pola worker dasar) |
| Frontend | React 18 + Vite + TypeScript, plain CSS + `tokens.css` ala design system |
| Streaming | SSE |
| Tool dokumen | MCP server Python (child process via stdio, satu container dengan app) |
| Tool diagram | OpenFlowKit via `uvx`, versi dipatok & di-cache saat build image |
| Pencarian web | SearXNG milik pemilik sebagai satu-satunya search backend |
| Kuota | Satuan uang (estimasi), batas harian/mingguan/bulanan per user |
| Identitas visual | Design system: krem `#FBF8F2`/`#F4EFE6`, arang `#2B2A26`, terakota `#C05A3C`, Comfortaa untuk judul, gelap arang hangat `#1E1D1A` |
| Layout | Gaya ChatGPT (sidebar riwayat) + panel kanan pratinjau dokumen ter-render |
| Branding | Placeholder; diganti belakangan tanpa memblokir |
| Lokasi repo | `/mnt/Shared/Project/owlchat/` |

Keputusan tambahan setelah review pembangun (keputusan pembangun/asisten, bukan
permintaan eksplisit pemilik — boleh dikoreksi saat membaca):

| Keputusan | Pilihan | Alasan |
|---|---|---|
| TypeScript final | Ya, sadar dan disetujui pemilik (bukan warisan pola dasar) | Dibahas eksplisit vs Python; pemilik memilih TS karena terbiasa ekosistem JS |
| Pratinjau file | PDF → pdf.js; DOCX → HTML sederhana (mammoth); XLSX → tabel | LibreOffice headless ditolak: dependensi berat untuk VPS 2 GB; pratinjau tidak harus setia piksel |
| Sumber harga model | Tabel harga di DB (isi manual) + fallback sinkron dari dataset LiteLLM | Minim perawatan; sinkron opsional, bukan wajib |
| Mata uang tampilan | USD dengan label "estimasi" | Harga sumber memang USD; konversi IDR opsional nanti |
| Impor riwayat lama | Tidak ada di v1; mulai dari kosong | Fitur impor tidak pernah diminta; YAGNI |
| Contoh acceptance test tool dokumen | (1) PDF: ubah semua hitam → biru untuk print tanpa tinta hitam. (2) DOCX: isi template cover jurnal (nama, NIM, judul, logo kampus). (3) DOCX/PDF: perbaiki numbering halaman | Contoh nyata dari percakapan dengan pemilik |

Keputusan final setelah pemilik menjawab pertanyaan review (2026-11-28):

| Keputusan | Pilihan |
|---|---|
| Domain & akses | Publik di `chat.example.com` (Cloudflare + HTTPS; pola Tunnel sama dengan layanan lain milik pemilik) |
| Pemilihan model | User bisa memilih dari daftar; **default = combo `kerja-utama` dari LLM provider**; admin mengatur daftar model yang tersedia |
| MCP Google Workspace & memory (agentcairn) | **Ditunda ke fase 2**; v1 fokus chat + dokumen + riset |
| SearXNG | `https://search.example.com`, format JSON sudah aktif (terverifikasi 2026-11-28) |
| API key testing | pemilik punya API key khusus testing; diserahkan saat fase build, tidak dikomit ke repo |
| API LLM provider (hasil cek langsung 2026-11-28) | OpenAI-compatible `/v1/chat/completions`; streaming + `stream_options.include_usage` mengembalikan `usage` + nama model asli hasil combo; tool calling berfungsi; **biaya tidak dilaporkan** → wajib tabel harga di aplikasi |
| Endpoint LLM provider | Base URL dikonfigurasi via env (aktif: `https://llm.example.com/v1`); server KVM masih 401, jangan hardcode satu host |

## 6. Arsitektur

```
Browser (React SPA)
   │  HTTPS (chat.example.com, via Cloudflare)
   ▼
Container: app (Hono, Node 22)
   ├── serve dist/ (frontend hasil build Vite)
   ├── API: /api/auth, /api/chats, /api/admin, /api/upload, /api/stream (SSE)
   ├── SQLite: data/owlchat.db
   ├── Uploads: data/files/
   ├── MCP klien (@modelcontextprotocol/sdk)
   │     ├── stdio → python tools_server.py      (bawaan: pdf/docx/xlsx/markdown)
   │     ├── stdio → uvx openflowkit (pinned)    (diagram)
   │     └── stdio → MCP pihak ketiga lain       (per user yang mengaktifkan)
   └── Keluar:
         → LLM provider / endpoint OpenAI-compatible  (chat LLM)
         → SearXNG (pencarian web)
         → PyPI tidak diakses saat runtime (semua dependency dipatok & dibundel)
```

- Satu container untuk app + MCP server Python bawaan. MCP eksternal (uvx)
  juga berjalan sebagai child process di container yang sama.
- VPS terpisah dari VPS SearXNG dan LLM provider; semua via jaringan publik/HTTPS.

## 7. Tool bawaan

Selalu aktif untuk semua user (tidak bisa dimatikan), dieksekusi lewat MCP server
Python bawaan kecuali diagram:

1. **modifikasi-dokumen** — PDF & DOCX: ubah teks/warna, perbaiki numbering,
   isi template, rapikan, jelaskan isi. Library: pypdf/pikepdf, python-docx.
2. **markdown** — buat/ubah file .md.
3. **spreadsheet** — baca/ubah .xlsx via openpyxl.
4. **pencarian-web** — query ke SearXNG, ambil hasil + konten sumber, sitasi.
5. **diagram** — buat/mengubah diagram via OpenFlowKit (MCP uvx, versi dipatok
   & di-cache saat build image). Dieksekusi lewat MCP, bukan server Python
   bawaan, tapi tetap tool bawaan: selalu tersedia untuk semua user.

Tool bawaan berlaku isolasi per user untuk file: file yang diupload milik user
pembuatnya; MCP menerima path file milik user session itu saja.

## 8. Model MCP (tambahan)

- Admin mendaftarkan definisi MCP di dashboard: nama, perintah (stdio), env,
  sifat data (pribadi-per-user / bersama).
- User menyalakan/mematikan MCP aktif dari halaman pengaturannya; yang mati
  tidak dikirim ke LLM sama sekali.
- **Isolasi:** MCP berkeadaan dijalankan satu instance per user dengan
  konfigurasi/env berbeda (vault memory mengarah ke folder user itu, token OAuth
  milik user itu). Kredensial OAuth per user di-setup sekali lewat alur login
  di aplikasi.
- MCP eksternal di-pin versinya dan diunduh saat build image (uv cache),
  bukan saat runtime.

## 9. Kuota & statistik

- Setiap respons LLM membawa `usage` (token in/out, nama model — termasuk di
  streaming via `stream_options.include_usage`, terverifikasi). Nama model asli
  hasil combo juga dilaporkan, jadi biaya dihitung per model sebenarnya.
  Biaya = token × harga (tabel harga model di DB; LLM provider **tidak** melaporkan
  biaya, jadi tabel ini wajib). Disebut **estimasi biaya**.
- Agregat per user: hari/minggu/bulan (timezone Asia/Jakarta).
- Peringatan di 80% batas; mencapai 100% → request ditolak dengan pesan jelas
  sebelum dikirim ke LLM provider.
- Dashboard admin (👑, pola dasar): daftar user, buat akun, bekukan/aktifkan,
  atur batas (per user, tiga periode), lihat statistik pemakaian uang per user.
- User biasa bisa melihat pemakaiannya sendiri.

## 10. Keamanan (mewarisi pola dasar)

- Password PBKDF2-SHA256, bearer token HMAC (24 jam), login rate-limit.
- Semua query data disaring per `user_id`; data orang lain → 404.
- Upload ≤ 25 MB, disimpan di `data/files/`, tidak pernah di DB.
- Kunci API provider disimpan di server (env/config), tidak pernah dikirim ke
  browser. Key dirotasi lewat dashboard, tanpa deploy ulang.

## 11. Hal yang diserahkan kepada pembangun

- Skema tabel SQLite detail (chats, messages, files, users, quotas, usage,
  mcp_servers, user_mcp, model_prices, dsb.) dan migrasinya.
- Pilihan library kecil di Node (mis. zod untuk validasi) dan di Python.
- Detail desain komponen React di dalam batasan design system.
- Strategi test: unit untuk perhitungan kuota & parsing usage; smoke test MCP
  per tool; alur e2e login → chat → tool dokumen.
- Detail sandboxing eksekusi Python (cukup child process terbatas +
  batas waktu/ukuran; container sudah jadi batas luar).

## 12. Ukuran & urutan pengerjaan yang disarankan

Proyek penuh. Urutan kasar: (1) kerangka app + auth + chat streaming ke LLM provider,
(2) riwayat + multi-user + dashboard admin, (3) kuota uang + statistik,
(4) MCP server Python + tool dokumen + panel pratinjau, (5) SearXNG + sitasi,
(6) model MCP eksternal per user + OpenFlowKit, (7) polesan UI & dark mode,
(8) Docker Compose + Caddy + deploy ke VPS.
