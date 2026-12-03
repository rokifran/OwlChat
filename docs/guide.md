# Panduan penggunaan OwlChat

Panduan harian: setup pertama, chat, alat, dan admin. Untuk deploy produksi
(Docker + Cloudflare Tunnel) lihat [docker/README.md](../docker/README.md).
Untuk keputusan desain lihat [docs/WHY.md](WHY.md).

---

## 1. Setup pertama

### Development

```bash
git clone <repo-url> owlchat
cd owlchat
pnpm install
cp .env.example .env    # isi AUTH_SECRET dan ADMIN_PASSWORD
pnpm dev                # API di :3000 + build web watch
```

Buka `http://localhost:3000`. Kalau halaman kosong, jalankan `pnpm build:web`
sekali dulu (`dist/` belum ada).

### Production (Docker)

```bash
cd docker
cp .env.example .env && nano .env   # AUTH_SECRET, ADMIN_PASSWORD, ROUTER_API_KEY
docker compose up -d --build        # jalan di 127.0.0.1:3100
```

Detail lengkap (swap, Cloudflare Tunnel, backup) ada di
[docker/README.md](../docker/README.md).

### Masuk pertama kali

Akun admin dibuat otomatis pada start pertama, dari `ADMIN_USERNAME`
(default `admin`) dan `ADMIN_PASSWORD` di `.env`. Login, lalu segera ganti
password di **Pengaturan → Akun**: `ADMIN_PASSWORD` hanya dipakai sekali,
setelah itu password tersimpan (ter-hash) di database.

![Halaman login](screenshots/login.png)

---

## 2. Sambungkan provider LLM (admin)

OwlChat pakai API apa pun yang kompatibel OpenAI (OpenRouter, OpenAI, Ollama,
vLLM, dsb.). Ada dua jalur:

1. **Default dari env**: isi `ROUTER_BASE_URL` + `ROUTER_API_KEY` di `.env`.
   Modelnya tampil tanpa prefiks.
2. **Lewat dashboard**: **Pengaturan → Admin → Provider & Harga**: isi nama,
   endpoint, dan API key (dienkripsi saat disimpan), klik **Tambah**, lalu
   **aktifkan** lewat switch di tabel. Tombol **Uji** (ikon labu) mengetes
   koneksi dan menghitung berapa model yang tersedia.

Harga model bisa diisi manual atau klik **Sinkronkan otomatis** untuk menarik
harga OpenRouter. Harga dipakai untuk menghitung pemakaian & kuota.

![Admin provider](screenshots/admin-provider.png)

---

## 3. Buat akun keluarga (admin)

**Pengaturan → Admin → User**: isi username + password, klik **Buat akun**.
Untuk tiap user:

- **Set batas** (ikon gauge): batas biaya harian/mingguan/bulanan USD.
  ≥80% muncul peringatan, ≥100% chat diblokir sampai batas berubah.
- **Set model** (ikon checklist): allowlist model; kosong = semua model.
- **Switch aktif**: bekukan akun tanpa menghapusnya.
- **Hapus** (ikon tong sampah): menghapus akun beserta semua chat & filenya,
  dengan dialog konfirmasi.

![Dashboard admin](screenshots/admin-users.png)

---

## 4. Chat sehari-hari

- **Chat baru** di sidebar; riwayat dikelompokkan Hari ini / Kemarin / 7 hari /
  Lebih lama. Hover item → tombol hapus (dengan konfirmasi).
- **Kirim**: Enter. Baris baru: Shift+Enter. Saat jawaban mengalir, tombol
  kirim berubah jadi **Berhenti**.
- **Lampiran**: tombol `+`, drag & drop, atau paste (Ctrl/⌘+V). PDF, DOCX,
  XLSX, gambar, teks. Kontennya jadi konteks jawaban.
- **Salin** jawaban, **ubah** pesan, dan beri reaksi 👍/👎 di bawah tiap pesan.
- Model dan tingkat reasoning (effort) dipilih di header.
- Prompt saran muncul saat chat kosong; klik untuk memulai.

![Chat OwlChat](screenshots/chat.png)

---

## 5. Alat bawaan & pencarian web

Saat kamu bertanya, model boleh memakai alat bawaan secara otomatis:

- **Dokumen & spreadsheet**: baca/isi PDF, DOCX, XLSX (mis. "isi nama, NIM,
  judul di CoverJurnall.docx").
- **Diagram & SVG**: diagram alur, mermaid, SVG yang bisa diunduh.
- **Baca halaman web**: tempel URL, isinya dibaca.
- **Kode**: eksekusi Python kecil di server.
- **Pencarian web**: konfigurasi di **Pengaturan → Admin → Mesin pencari**:
  DuckDuckGo (gratis, bawaan) atau SearXNG/Brave/Exa/Tavily dengan API key.

---

## 6. Tool MCP & kredensial

- **Admin** mendaftarkan MCP server eksternal (perintah stdio, mis.
  `npx -y @modelcontextprotocol/server-github`) di
  **Pengaturan → Admin → MCP & Skill**, termasuk field kredensial yang
  dibutuhkan (tandai **wajib** agar user tak bisa aktifkan sebelum mengisi).
- **User** mengaktifkan lewat switch di **Pengaturan → Tool & Skill**. Kalau
  server butuh kredensial, tombol **Kredensial** membuka form pengisian.
  Nilai tersimpan terenkripsi di server dan tidak ditampilkan lagi.
- Koneksi bisa dilihat admin di tabel **Koneksi MCP aktif** (status, jumlah
  tool, terakhir dipakai).

## 7. Skill

Skill = instruksi multi-file yang bisa ditempel ke chat. Admin memasang lewat
teks markdown, upload `.md`/`.zip`, atau `npx skills add …` dari GitHub
(**Pengaturan → Admin → MCP & Skill → Skill**). User mengaktifkan per skill
di **Pengaturan → Tool & Skill → Skill**. Skill berisi script ditandai
**warn**: script disimpan, tidak dieksekusi.

## 8. Memori

**Pengaturan → Memori**: switch aktif membuat asisten mengingat fakta tentang
kamu lintas percakapan ("ingat aku guru fisika"). Matikan kapan saja.

---

## 9. Pemakaian & kuota

- **Pengaturan → Pemakaian**: estimasi biaya + bar pemakaian per periode.
- **Popover username** di sidebar: ringkasan harian, memori, tema,
  pintasan ke pengaturan.

![Pengaturan & pemakaian](screenshots/settings.png)

![Popover user](screenshots/user-popover.png)

## 10. Tema

Tiga pilihan: **Sistem / Terang / Gelap** (di popover username). Tersimpan per
browser; mode gelap tanpa kedip saat muat.

---

## 11. Backup & update

- **Backup**: database SQLite di `DATA_DIR` (`data/owlchat.db` di compose).
  Pakai `sqlite3 data/owlchat.db ".backup 'backup.db'"`, aman saat server
  jalan. `cp` langsung berisiko korup. Upload user ada di `DATA_DIR/uploads/`.
- **Update**: `git pull && docker compose up -d --build` (di VPS) atau
  `pnpm build && pnpm start` (development). Migrasi DB berjalan otomatis saat
  start, berurutan, tidak pernah di-rollback otomatis.
- **Ganti API key**: Admin Dashboard → Provider → **Edit** (ikon pensil);
  kosongkan field key = key lama tetap.

## 12. Masalah umum

| Gejala                      | Sebab & solusi                                                                                                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat diblokir "batas habis" | Kuota periode itu penuh. Admin menaikkan batas lewat **Set batas**, atau tunggu periode baru.                                                                                                             |
| Tidak ada model di pemilih  | Belum ada provider aktif, atau user di-allowlist model tertentu. Cek **Provider & Harga** dan **Set model**.                                                                                              |
| MCP gagal tersambung        | Perintah stdio salah atau kredensial belum lengkap. Lihat tabel **Koneksi MCP aktif** kolom error, isi kredensial lewat tombol **Kredensial**.                                                            |
| Pencarian web kosong        | Mesin pencari butuh key tapi belum diisi. Buka **Admin → Mesin pencari**.                                                                                                                                 |
| Lupa password admin         | Password tersimpan ter-hash, tidak bisa dilihat kembali. Belum ada CLI reset bawaan. Opsi: edit tabel `users` di DB secara manual, atau hapus `DATA_DIR` untuk mulai dari nol (**menghapus semua data**). |
