# OwlChat Design System v2 — edisi AI Chat

Design system portabel untuk **aplikasi AI chat**: palet hangat terracotta–cream, tipografi
rounded (Comfortaa) untuk judul, nuansa "rumah". Versi ini menambahkan token dan pola
khusus chat (pesan, composer, streaming, blok kode, tool call, reasoning) serta
memperbaiki beberapa celah aksesibilitas di v1.

Dokumen ini self-contained dan dirancang agar mudah dipakai kontributor open-source
maupun AI agent: salin token, muat font, ikuti aturan.

## Cara menerapkan

1. Salin blok token ("Token lengkap") ke `tokens.css` — file terpisah, tanpa selector komponen.
2. Salin "Global base styles" ke `base.css`, lalu pola chat ("Pola komponen chat") ke CSS komponen.
3. Self-host font Comfortaa (woff2, 400/600/700) dan daftarkan `@font-face`.
4. Pasang skrip tema (bagian "Mode tema") di `<head>` **sebelum** CSS dimuat agar tidak berkedip.
5. Semua komponen **hanya boleh mereferensi nama token** (`var(--…)`).

## Token lengkap

```css
/* ===== Brand constants — tema-independent, hanya untuk logo/grafis brand ===== */
/* Logo final (T16): owlchat-icon.svg / owlchat-logo.svg — 4 warna constants di bawah. */
:root {
  --brand-charcoal: #2B2A26;
  --brand-cream: #F4EFE6;
  --brand-terracotta: #C05A3C;
  --brand-ghost: #C0A88E;

  /* ===== Tipografi ===== */
  --font-display: 'Comfortaa', ui-rounded, system-ui, sans-serif;
  --font-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
  --font-mono: 'SFMono-Regular', Menlo, Consolas, 'PT Mono', 'Liberation Mono', Courier, monospace;

  --fs-xs: 12px;  --fs-sm: 13px;  --fs-base: 14px; --fs-md: 16px;
  --fs-lg: 20px;  --fs-xl: 24px;  --fs-2xl: 30px;  --fs-3xl: 40px;
  --fs-chat: 16px;          /* isi pesan & composer — jangan di bawah 16px (zoom otomatis iOS) */
  --fs-code: 13px;

  --lh-tight: 1.2;    /* judul */
  --lh-snug: 1.3;
  --lh-normal: 1.5;   /* UI */
  --lh-relaxed: 1.65; /* isi pesan, bacaan panjang */

  --fw-regular: 400; --fw-medium: 500; --fw-semibold: 600; --fw-bold: 700;

  /* ===== Skala ===== */
  --space-0: 2px;
  --space-1: 4px;  --space-2: 8px;   --space-3: 12px; --space-4: 16px;
  --space-5: 24px; --space-6: 32px;  --space-7: 48px; --space-8: 64px;

  --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px;
  --radius-xl: 16px; --radius-bubble: 18px; --radius-full: 9999px;

  --touch-target: 44px;

  /* ===== Layout chat ===== */
  --sidebar-width: 280px;
  --header-height: 56px;
  --chat-max-width: 760px;       /* lebar kolom percakapan — nyaman dibaca (±70 karakter) */
  --composer-max-height: 240px;  /* batas auto-grow textarea */

  /* ===== Motion ===== */
  --dur-fast: 120ms;   /* hover */
  --dur-base: 200ms;   /* panel/dialog */
  --dur-slow: 320ms;   /* sidebar, transisi halaman */
  --ease-standard: ease;
  --ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);

  /* ===== Z-index ===== */
  --z-sidebar: 200; --z-overlay: 300; --z-popover: 301;
  --z-dialog: 1000; --z-toast: 1100; --z-tooltip: 1200;
}

/* ===== LIGHT (default) ===== */
:root, [data-theme="light"] {
  color-scheme: light;

  --bg-primary: #FBF8F2;   --bg-secondary: #F4EFE6; --bg-tertiary: #EAE3D6;
  --bg-hover: #E6DED0;     --bg-active: #DDD4C4;
  --bg-code: #F4EFE6;      --bg-input: #FFFFFF;     --bg-elevated: #FFFFFF;

  --text-primary: #2B2A26; --text-secondary: #5C5A52; --text-tertiary: #69645C;
  --text-placeholder: var(--text-tertiary);
  --border-color: #E2DACB;          /* pemisah dekoratif (garis, kartu) */
  --border-input: #8F8677;          /* batas kontrol interaktif — ≥3:1 (WCAG 1.4.11) */

  --accent: #C05A3C;       --accent-text: #A34A2C;   --accent-hover: #A34A2C;
  --accent-soft: rgba(192, 90, 60, 0.12);
  --link-color: #A34A2C;

  --btn-primary-bg: #A34A2C; --btn-primary-bg-hover: #8C3E25;
  --btn-primary-text: #F4EFE6;

  --danger: #B23A32;  --danger-soft: rgba(178, 58, 50, 0.1);
  --warning: #7F6118; --warning-soft: rgba(127, 97, 24, 0.12);
  --success: #3F6B3A; --success-soft: rgba(63, 107, 58, 0.12);
  --info: #2F5F8A;    --info-soft: rgba(47, 95, 138, 0.12);

  /* Chat */
  --bubble-user-bg: #EFE3D3;
  --bubble-user-text: var(--text-primary);
  --bubble-user-meta: var(--text-secondary);
  --bg-tool: var(--bg-secondary);      /* kartu tool call & reasoning */
  --code-inline-bg: var(--bg-code);
  --skeleton-base: var(--bg-tertiary); --skeleton-shine: var(--bg-hover);

  /* Syntax highlight — semua dicek di atas --bg-code */
  --syn-comment: #6B665D;  --syn-keyword: #9A3F66;  --syn-string: #3F6B3A;
  --syn-number: #8A5A12;   --syn-function: #2F5F8A; --syn-type: #1F6B66;
  --syn-accent: #A34A2C;   /* operator/tag/atribut */

  --overlay-backdrop: rgba(20, 18, 16, 0.45);

  --focus-ring: #A34A2C;   /* solid — jangan versi alpha */
  --selection-bg: rgba(192, 90, 60, 0.22);

  --icon-color: #2B2A26;   --icon-color-muted: rgba(43, 42, 38, 0.7);
  --hover-tint: rgba(43, 42, 38, 0.06);
  --ghost: #C0A88E;        /* dekoratif saja — never untuk teks */

  --scrollbar-thumb: #D3C9B7; --scrollbar-thumb-hover: #BFB3A0;

  --shadow-sm: 0 1px 2px rgba(43, 42, 38, 0.06);
  --shadow-md: 0 4px 16px rgba(43, 42, 38, 0.08);
  --shadow-lg: 0 20px 45px rgba(43, 42, 38, 0.10), 0 1px 3px rgba(43, 42, 38, 0.06);
}

/* ===== DARK ===== */
[data-theme="dark"] {
  color-scheme: dark;

  --bg-primary: #1E1D1A;   --bg-secondary: #262521; --bg-tertiary: #2F2E29;
  --bg-hover: #37362F;     --bg-active: #3A3932;
  --bg-code: #171613;      --bg-input: #171613;     --bg-elevated: #262521;

  --text-primary: #F4EFE6; --text-secondary: #B5AFA3; --text-tertiary: #9A9488;
  --text-placeholder: var(--text-tertiary);
  --border-color: #3A3832;
  --border-input: #7A7467;

  --accent: #E08A6C;       --accent-text: #E08A6C;  --accent-hover: #EA9B7E;
  --accent-soft: rgba(224, 138, 108, 0.14);
  --link-color: #E08A6C;

  --btn-primary-bg: #E08A6C; --btn-primary-bg-hover: #EA9B7E;
  --btn-primary-text: #1E1D1A;

  --danger: #E8786F;  --danger-soft: rgba(232, 120, 111, 0.12);
  --warning: #D9A93E; --warning-soft: rgba(217, 169, 62, 0.14);
  --success: #8CC084; --success-soft: rgba(140, 192, 132, 0.14);
  --info: #7FB0DE;    --info-soft: rgba(127, 176, 222, 0.14);

  /* Chat */
  --bubble-user-bg: #332A25;
  --bubble-user-text: var(--text-primary);
  --bubble-user-meta: var(--text-secondary);
  --bg-tool: var(--bg-secondary);
  --code-inline-bg: var(--bg-code);
  --skeleton-base: var(--bg-tertiary); --skeleton-shine: var(--bg-hover);

  /* Syntax highlight */
  --syn-comment: #8E887C;  --syn-keyword: #E39BBE;  --syn-string: #9CCB8F;
  --syn-number: #E0B067;   --syn-function: #86B6E3; --syn-type: #76C9C1;
  --syn-accent: #E08A6C;

  --overlay-backdrop: rgba(0, 0, 0, 0.55);

  --focus-ring: #E08A6C;
  --selection-bg: rgba(224, 138, 108, 0.28);

  --icon-color: #FFFFFF;   --icon-color-muted: rgba(255, 255, 255, 0.7);
  --hover-tint: rgba(244, 239, 230, 0.05);
  --ghost: #6B6457;

  --scrollbar-thumb: #4A463E; --scrollbar-thumb-hover: #5C574D;

  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.3);
  --shadow-md: 0 4px 16px rgba(0, 0, 0, 0.35);
  --shadow-lg: 0 20px 50px rgba(0, 0, 0, 0.4), 0 1px 2px rgba(0, 0, 0, 0.25);
}
```

Font (self-host; Comfortaa berlisensi SIL OFL — sertakan file lisensinya di repo):

```css
@font-face {
  font-family: 'Comfortaa';
  src: url('/fonts/Comfortaa_Regular.woff2') format('woff2');
  font-weight: 400; font-style: normal; font-display: swap;
}
/* ulangi untuk SemiBold (600) dan Bold (700) */
```

## Mode tema (system / light / dark)

Tiga pilihan untuk pengguna: **Sistem** (default), **Terang**, **Gelap**. Pilihan disimpan di
`localStorage` (`theme` = `system` | `light` | `dark`); atribut `data-theme` pada `<html>`
**selalu** berisi hasil akhir `light` atau `dark`, sehingga CSS tidak perlu menduplikasi token.

Letakkan di `<head>`, sebelum stylesheet:

```html
<meta name="color-scheme" content="light dark">
<script>
  (function () {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    function apply() {
      var pref = 'system';
      try { pref = localStorage.getItem('theme') || 'system'; } catch (e) {}
      var dark = pref === 'dark' || (pref === 'system' && mq.matches);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    }
    apply();
    mq.addEventListener('change', apply);   // ikut berubah saat OS ganti tema
    window.addEventListener('storage', apply);
  })();
</script>
```

Tanpa JavaScript, tampilan jatuh ke light. Perbarui `<meta name="theme-color">` agar sesuai
`--bg-primary` (`#FBF8F2` / `#1E1D1A`) supaya status bar mobile menyatu.

## Layer token

1. **Brand constants** (tema-independent): hanya untuk logo/grafis brand, bukan UI.
2. **Semantic** (berubah per tema): `--bg-*`, `--text-*`, `--border-*`, `--accent*`,
   `--btn-primary-*`, status (`--danger/warning/success/info*`), `--bubble-*`, `--syn-*`.
3. **Skalabel** (sama di dua tema): spacing, radius, font, layout, motion, z-index.

## Aturan penerapan (wajib)

1. **Token dulu, kode kemudian** — nilai baru masuk blok token (light + dark) sebelum dipakai.
2. **Semantic, bukan literal** — pakai `--bg-primary`/`--text-secondary`, bukan "warna cream".
3. **Dilarang hex/rgba mentah di CSS komponen.** Satu-satunya pengecualian: konstanta
   lokal yang memang harus tetap di kedua tema (mis. kertas dokumen pratinjau yang
   sengaja putih) — beri komentar alasan.
4. **Light & dark setara** — setiap token punya nilai di kedua tema; kontras dicek keduanya.
5. **Dilarang `outline: none` tanpa pengganti.** Jika mengganti ring global, ganti dengan
   ring solid ber-kontras (lihat pola Input).
6. **Bayangan hanya dari token `--shadow-*`** — tidak ada bayangan hardcode.
7. **Animasi/transisi dihormati `prefers-reduced-motion`** — setel global sekali:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

8. **Target sentuh mobile**: di bawah 768px, paksa semua kontrol interaktif ≥44px:

```css
@media (max-width: 767px) {
  button, [role='button'], input, select, textarea {
    min-height: var(--touch-target);
  }
  button, [role='button'] {
    min-width: var(--touch-target);
  }
}
```

9. **Aksi hover-only wajib punya jalan keluar** untuk layar sentuh (ubah jadi selalu
   terlihat via `@media (hover: none)`) dan tetap terlihat saat `:focus-visible` /
   `:focus-within`. Berlaku untuk tombol Salin/Regenerasi/Edit di pesan.
10. **Batas kontrol interaktif pakai `--border-input`**, bukan `--border-color`
    (v1: 1.39:1 di atas input putih, gagal 3:1). `--border-color` hanya untuk garis
    dekoratif: pemisah, kartu, header.
11. **`--text-tertiary` hanya di atas `--bg-primary`, `--bg-secondary`, `--bg-tertiary`,
    `--bg-elevated`, `--bg-input`, `--bubble-user-bg`.** Di atas `--bg-hover` /
    `--bg-active` kontrasnya <4.5:1 — pakai `--text-secondary`.
12. **Input teks ≥16px** (`--fs-chat`) agar iOS Safari tidak zoom otomatis saat fokus.
13. **Status tidak boleh hanya warna**: selalu sertakan ikon atau label teks
    (berhasil / gagal / berjalan).
14. **Gunakan properti logis** (`margin-inline`, `padding-block`, `inset-inline-start`)
    agar layout siap RTL dan tidak perlu ditulis ulang oleh kontributor.
15. **Tinggi layar penuh pakai `100dvh`**, bukan `100vh`, dan beri
    `padding-bottom: env(safe-area-inset-bottom)` pada composer (address bar & notch mobile).

## Global base styles

```css
* { box-sizing: border-box; }
html, body, #root { height: 100%; margin: 0; }
body {
  font-family: var(--font-sans); font-size: var(--fs-base);
  line-height: var(--lh-normal); color: var(--text-primary);
  background: var(--bg-primary); -webkit-font-smoothing: antialiased;
  text-size-adjust: 100%;
}
h1, h2, h3 { font-family: var(--font-display); line-height: var(--lh-tight); text-wrap: balance; }
::selection { background: var(--selection-bg); }
::placeholder { color: var(--text-placeholder); opacity: 1; }
:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

/* Windows High Contrast / forced colors: pertahankan indikator fokus */
@media (forced-colors: active) {
  :focus-visible { outline-color: Highlight; }
}

/* Scrollbar konsisten lintas-browser */
* { scrollbar-width: thin; scrollbar-color: var(--scrollbar-thumb) transparent; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  background: var(--scrollbar-thumb); border-radius: 8px;
  border: 3px solid transparent; background-clip: padding-box;
}
::-webkit-scrollbar-thumb:hover { background-color: var(--scrollbar-thumb-hover); }
::-webkit-scrollbar-corner { background: transparent; }
```

## Kontras (WCAG 2.1, dihitung aktual)

**Light:**

| Pasangan | Rasio | Status |
|---|---|---|
| text-primary `#2B2A26` / bg-primary `#FBF8F2` | 13.55 | AAA |
| text-secondary `#5C5A52` / bg-primary | 6.52 | AA+ |
| text-tertiary `#69645C` / bg-primary | 5.54 | AA |
| text-tertiary / bg-secondary `#F4EFE6` | 5.12 | AA |
| text-tertiary / bg-tertiary `#EAE3D6` | 4.60 | AA |
| text-tertiary / bg-hover `#E6DED0` | 4.39 | ❌ dilarang (aturan 11) |
| link `#A34A2C` / bg-primary | 5.54 | AA |
| btn text `#F4EFE6` / btn bg `#A34A2C` | 5.13 | AA |
| danger `#B23A32` / bg-primary | 5.59 | AA |
| warning `#7F6118` / bg-primary *(baru, v1: `#8A6A1B` = 4.41 di bg-secondary)* | 5.46 | AA |
| warning `#7F6118` / bg-secondary | 5.06 | AA |
| success `#3F6B3A` / bg-primary | 5.87 | AA+ |
| info `#2F5F8A` / bg-primary | 6.34 | AA+ |
| text-primary / bubble-user `#EFE3D3` | 11.35 | AAA |
| text-secondary / bubble-user | 5.46 | AA+ |
| border-input `#8F8677` / bg-input `#FFFFFF` (non-teks) | 3.59 | AA (≥3:1) |
| border-input / bg-primary (non-teks) | 3.39 | AA (≥3:1) |

Syntax highlight di atas `--bg-code` `#F4EFE6`: comment 4.98 · keyword 5.60 · string 5.43 ·
number 5.16 · function 5.87 · type 5.47 · accent 5.13 (semua AA).

**Dark:**

| Pasangan | Rasio | Status |
|---|---|---|
| text-primary `#F4EFE6` / bg-primary `#1E1D1A` | 14.72 | AAA |
| text-secondary `#B5AFA3` / bg-primary | 7.73 | AAA |
| text-tertiary `#9A9488` / bg-primary | 5.59 | AA+ |
| text-tertiary / bg-secondary `#262521` | 5.09 | AA |
| text-tertiary / bg-tertiary `#2F2E29` | 4.51 | AA |
| text-tertiary / bg-hover `#37362F` | 4.02 | ❌ dilarang (aturan 11) |
| accent / link / btn text `#E08A6C` ↔ bg | 6.44 | AA+ |
| danger `#E8786F` / bg-primary | 5.90 | AA |
| warning `#D9A93E` / bg-primary | 7.78 | AA+ |
| success `#8CC084` / bg-primary | 8.02 | AAA |
| info `#7FB0DE` / bg-primary | 7.36 | AAA |
| text-primary / bubble-user `#332A25` | 12.23 | AAA |
| text-secondary / bubble-user | 6.42 | AA+ |
| accent-text / bubble-user | 5.35 | AA+ |
| border-input `#7A7467` / bg-input `#171613` (non-teks) | 3.90 | AA (≥3:1) |
| border-input / bg-primary (non-teks) | 3.63 | AA (≥3:1) |

Syntax highlight di atas `--bg-code` `#171613`: comment 5.14 · keyword 8.36 · string 9.78 ·
number 9.11 · function 8.46 · type 9.39 (semua AA+).

Catatan:
- `--accent` light `#C05A3C` di atas `--bg-primary` = 4.15 — hanya sebagai **latar** dengan teks
  `--btn-primary-text`, atau elemen non-teks (≥3:1). Jangan pakai sebagai warna teks kecil;
  pakai `--accent-text` / `--link-color`.
- Token `--syn-*` hanya valid di atas `--bg-code`. Jangan dipakai di permukaan lain
  (mis. komentar `#8E887C` di atas `--bg-tertiary` dark hanya 3.86).
- `--ghost` (2.15 light / 2.88 dark) murni dekoratif.

## Tipografi

- **Display** (Comfortaa, rounded): judul `h1–h3`, logo, heading, judul percakapan.
- **Sans** (system stack): body & UI. **Mono**: blok & kode inline.
- Skala: UI pakai `--fs-*` (`--fs-base` 14px); **isi pesan & composer pakai `--fs-chat` (16px)
  dengan `--lh-relaxed`**; kode pakai `--fs-code`.
- Comfortaa hanya punya 400/600/700 — jangan minta weight lain dari font display.
- Lebar baca: kolom percakapan dibatasi `--chat-max-width`; jangan biarkan teks melebar
  di layar lebar.

## Pola komponen (umum)

- **Fokus**: global `:focus-visible` (outline 2px `--focus-ring` solid, ≥5:1).
- **Tombol primer**: latar `--btn-primary-bg`, teks `--btn-primary-text`, hover
  `--btn-primary-bg-hover`, radius `--radius-full` atau `--radius-lg`.
- **Tombol sekunder**: transparan + border `--border-input`, hover `--hover-tint`.
- **Tombol ikon**: `currentColor` atau `--icon-color-muted`; wajib punya `aria-label`.
- **Input**: latar `--bg-input`, border `--border-input`. Saat fokus (atau
  `focus-within` di container-nya): border → `--accent` + ring solid
  `box-shadow: 0 0 0 2px var(--accent)`.
- **Chip/label kategori**: pasangan warna solid (teks) + versi `-soft` (latar),
  mis. terracotta / biru / olive / plum / teal / cokelat pada alpha ±14%.
- **Banner status**: `--warning*` peringatan, `--danger*` error/blokir, `--success*` sukses,
  `--info*` informasi — selalu dengan ikon + teks.
- **Overlay/dialog**: backdrop `--overlay-backdrop`, panel `--bg-elevated` +
  `--shadow-lg`, radius `--radius-lg`.
- **Toast**: `--bg-elevated` + `--shadow-md`, `z-index: var(--z-toast)`, muncul di dekat
  composer (bukan menutupnya), `role="status"`; error pakai `role="alert"`.
- **Tooltip**: `z-index: var(--z-tooltip)`, muncul juga saat fokus keyboard, bukan hanya hover.
- **Skeleton**: gradien `--skeleton-base` → `--skeleton-shine`; berhenti animasi saat reduced-motion.
- **Ikon**: ikuti warna teks (`currentColor`) atau `--icon-color`/`--icon-color-muted`.

## Pola komponen chat

### Struktur halaman

```
┌──────────┬──────────────────────────────────┐
│ Sidebar  │ Header (judul + model + aksi)    │ ← --header-height
│ --sidebar│──────────────────────────────────│
│  -width  │  Daftar pesan (role="log")       │ ← scroll, kolom --chat-max-width
│          │──────────────────────────────────│
│          │  Composer (sticky bawah)         │
└──────────┴──────────────────────────────────┘
```

- Mobile (<768px): sidebar jadi drawer dengan `--overlay-backdrop` + `--z-sidebar`/`--z-overlay`.
- Tinggi container: `height: 100dvh`.

### Pesan

- **Pengguna**: bubble rata kanan, latar `--bubble-user-bg`, teks `--bubble-user-text`,
  radius `--radius-bubble`, lebar maks ~85%.
- **Asisten**: **tanpa bubble**, lebar kolom penuh, teks `--text-primary` — lebih mudah dibaca
  untuk jawaban panjang, tabel, dan kode.
- Metadata (waktu, model, token) pakai `--fs-xs` + `--text-secondary`.
- Aksi pesan (Salin, Regenerasi, Edit, 👍/👎): `--hover-tint` saat hover, **selalu tampak di
  layar sentuh** dan saat `:focus-within` (aturan 9).

```css
.message { max-inline-size: var(--chat-max-width); margin-inline: auto; padding: var(--space-4); }
.message--user .message__body {
  margin-inline-start: auto; max-inline-size: 85%;
  background: var(--bubble-user-bg); color: var(--bubble-user-text);
  border-radius: var(--radius-bubble); padding: var(--space-3) var(--space-4);
}
.message__body { font-size: var(--fs-chat); line-height: var(--lh-relaxed); overflow-wrap: anywhere; }
.message__meta { font-size: var(--fs-xs); color: var(--text-secondary); }

.message__actions { opacity: 0; transition: opacity var(--dur-fast) var(--ease-standard); }
.message:hover .message__actions,
.message:focus-within .message__actions { opacity: 1; }
@media (hover: none) { .message__actions { opacity: 1; } }
```

### Streaming

- Tampilkan kursor di ujung teks selama stream berjalan; hentikan saat selesai.
- Container daftar pesan: `role="log"`, `aria-live="polite"`, `aria-busy="true"` selama stream
  agar pembaca layar tidak membacakan setiap token — umumkan saat selesai.
- Jangan paksa scroll ke bawah jika pengguna sudah scroll ke atas; tampilkan tombol
  **"Ke pesan terbaru"** (`--bg-elevated` + `--shadow-md`, radius full).
- Tombol Kirim berubah jadi **Berhenti** (ikon + label) selama stream.

```css
.stream-caret::after {
  content: ''; display: inline-block; inline-size: 0.5em; block-size: 1em;
  margin-inline-start: var(--space-0); vertical-align: text-bottom;
  background: var(--accent); border-radius: var(--radius-sm);
  animation: caret-blink 1s steps(2, start) infinite;
}
@keyframes caret-blink { to { opacity: 0; } }
/* reduced-motion: animasi berhenti & kursor tampil statis (aturan 7) */
```

### Composer

- Container: `--bg-input`, border `--border-input`, radius `--radius-xl`, `focus-within` →
  border `--accent` + ring 2px.
- Textarea auto-grow sampai `--composer-max-height`, `font-size: var(--fs-chat)`, tanpa border sendiri.
- **Enter** kirim, **Shift+Enter** baris baru. **Jangan kirim saat `event.isComposing`**
  (IME — bahasa Jepang/Mandarin/Korea, juga keyboard prediktif).
- Tombol Kirim nonaktif saat kosong: pakai `aria-disabled` + gaya `opacity` ≥ kontras 3:1
  untuk ikon; jangan hanya warna pudar tanpa perbedaan bentuk.
- Lampiran: chip dengan nama file, ukuran, tombol hapus (`aria-label="Hapus lampiran"`).
- Padding bawah: `calc(var(--space-3) + env(safe-area-inset-bottom))`.

```css
.composer {
  background: var(--bg-input); border: 1px solid var(--border-input);
  border-radius: var(--radius-xl); box-shadow: var(--shadow-sm);
  padding: var(--space-2) var(--space-3);
}
.composer:focus-within { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
.composer textarea {
  font: inherit; font-size: var(--fs-chat); line-height: var(--lh-normal);
  max-block-size: var(--composer-max-height); resize: none;
  background: transparent; color: var(--text-primary); border: 0; outline: none; /* ring di .composer */
}
```

(`outline: none` di sini sah karena pengganti ring disediakan oleh `:focus-within` di
container — sesuai aturan 5.)

### Konten markdown (isi pesan asisten)

| Elemen | Gaya |
|---|---|
| `p`, `ul`, `ol` | jarak vertikal `--space-3`, `line-height: var(--lh-relaxed)` |
| `h1–h3` dalam pesan | `--font-display`, ukuran `--fs-lg`/`--fs-md`/`--fs-md`, `--fw-semibold` |
| `a` | `--link-color`, garis bawah; hover `--accent-hover` |
| `blockquote` | garis kiri 3px `--border-input`, teks `--text-secondary` |
| `hr` | `--border-color` |
| `table` | border `--border-color`, header `--bg-secondary`, bungkus `overflow-x: auto` |
| kode inline | `--code-inline-bg`, border `--border-color`, `--font-mono`, radius `--radius-sm` |
| gambar | `max-inline-size: 100%`, radius `--radius-lg`, wajib `alt` |

### Blok kode

- Latar `--bg-code`, border `--border-color`, radius `--radius-lg`.
- Header: label bahasa (`--fs-xs`, `--text-secondary`) + tombol **Salin** (ikon + teks berubah
  jadi "Tersalin" ±2 detik, diumumkan via `aria-live`).
- Isi: `--font-mono`, `--fs-code`, `overflow-x: auto`, `tab-size: 2`.
- Warna token sintaks hanya dari `--syn-*`.

```css
.code-block { background: var(--bg-code); border: 1px solid var(--border-color); border-radius: var(--radius-lg); overflow: hidden; }
.code-block__header { display: flex; justify-content: space-between; align-items: center;
  padding: var(--space-1) var(--space-3); background: var(--bg-secondary);
  color: var(--text-secondary); font-size: var(--fs-xs); }
.code-block pre { margin: 0; padding: var(--space-3) var(--space-4); overflow-x: auto;
  font-family: var(--font-mono); font-size: var(--fs-code); line-height: var(--lh-normal); }
.tok-comment { color: var(--syn-comment); } .tok-keyword { color: var(--syn-keyword); }
.tok-string  { color: var(--syn-string); }  .tok-number  { color: var(--syn-number); }
.tok-function{ color: var(--syn-function);} .tok-type    { color: var(--syn-type); }
```

### Reasoning / "berpikir"

- Blok lipat (`<details>`/disclosure), tertutup secara default setelah selesai.
- Latar `--bg-tool`, border `--border-color`, radius `--radius-lg`, teks `--text-secondary`.
- Ringkasan: ikon + "Berpikir…" saat berjalan, "Berpikir selama 8 dtk" setelah selesai.
- Tombol buka/tutup memakai `aria-expanded`.

### Tool call / MCP

- Kartu `--bg-tool` dengan baris status: **ikon + teks + warna**
  - berjalan → `--info` + spinner (berhenti saat reduced-motion)
  - berhasil → `--success` + centang
  - gagal → `--danger` + tanda seru, dengan tombol **Coba lagi**
  - menunggu persetujuan → `--warning` + tombol Izinkan / Tolak
- Argumen & hasil ditampilkan sebagai blok kode lipat; sembunyikan nilai rahasia (token, API key).

### Sidebar & daftar percakapan

- Item: tinggi ≥`--touch-target` di mobile, judul terpotong dengan ellipsis + `title`.
- Hover `--bg-hover`; aktif `--bg-active` **plus** penanda non-warna (garis kiri 3px `--accent`
  atau `aria-current="page"` + teks lebih tebal).
- Aksi per item (ganti nama, hapus, arsip) mengikuti aturan hover-only (aturan 9).
- Kelompokkan: Hari ini / Kemarin / 7 hari / Lebih lama. Judul grup `--fs-xs`, `--text-secondary`.
- Hapus selalu dengan konfirmasi dialog atau fitur Urungkan (toast + tombol).

### Pemilih model / pengaturan

- Popover `--bg-elevated` + `--shadow-md` + `--z-popover`; daftar dengan
  `role="listbox"`, navigasi panah, Esc menutup dan mengembalikan fokus ke pemicu.
- Kunci API: input `type="password"` + tombol tampilkan/sembunyikan, jangan pernah di-log atau
  diekspor bersama percakapan.

### Keadaan khusus

- **Kosong**: sapaan pendek (`--font-display`, `--fs-xl`) + 3–4 saran prompt sebagai chip
  sekunder. Tidak perlu ilustrasi besar.
- **Error jaringan/API**: banner `--danger-soft` di atas composer dengan pesan manusiawi,
  detail teknis dapat dilipat, dan tombol **Coba lagi**.
- **Memuat riwayat**: skeleton 3 baris pesan, bukan spinner layar penuh.
- **Offline**: banner `--warning-soft`; draf composer tetap tersimpan.

## Dark mode

- Jangan pernah `#000` murni; tema gelap OwlChat menggunakan charcoal hangat `#1E1D1A`.
- Aksen dinaikkan terang (`#C05A3C` → `#E08A6C`) agar kontras cukup.
- Shadow dark lebih pekat (hitam) — dari token, bukan hardcode.
- Gambar/diagram bergaris gelap dari model mungkin tak terbaca di dark: beri latar
  `--bg-elevated` + padding pada wadahnya.

## Aksesibilitas — checklist

- [ ] Semua teks lolos tabel kontras (AA: 4.5:1 normal; 3:1 untuk ≥24px atau bold ≥18.66px).
- [ ] Batas input/kontrol ≥3:1 (`--border-input`), ikon fungsional ≥3:1.
- [ ] Semua elemen interaktif punya indikator fokus terlihat (ring solid ≥5:1).
- [ ] Navigasi keyboard lengkap: Tab / Shift+Tab / Enter / Space / Escape / arrow.
- [ ] Pintasan global (mis. `Ctrl/⌘+K` pencarian, `Ctrl/⌘+Shift+O` chat baru) tidak bentrok
      dengan pintasan browser/pembaca layar dan bisa dilihat di dialog bantuan.
- [ ] Fokus dikelola: dialog memerangkap fokus & mengembalikannya; setelah kirim, fokus tetap di composer.
- [ ] Daftar pesan `role="log"`; streaming tidak membanjiri pembaca layar (lihat "Streaming").
- [ ] ARIA hanya jika HTML semantik (nav, main, button, label) tidak cukup.
- [ ] Target sentuh ≥44×44px di mobile.
- [ ] Tidak ada informasi yang disampaikan warna saja (tambah ikon/teks).
- [ ] `prefers-reduced-motion` dihormati (sudah global, jangan di-override).
- [ ] Teks dapat diperbesar 200% tanpa kehilangan fungsi; tidak ada `maximum-scale` di viewport.
- [ ] `lang` dokumen diset sesuai bahasa UI; pesan berbahasa lain diberi `lang` bila diketahui.

## Verifikasi (cara standar)

Sebelum selesai, uji dengan browser headless/automation:

1. Scan kontras: untuk setiap node teks terlihat, hitung rasio warna teks vs
   background efektif (naik ke ancestor sampai bg tidak transparan); teks normal
   wajib ≥4.5:1, teks besar ≥3:1. Lakukan di light **dan** dark, termasuk
   keadaan hover/aktif/disabled dan di dalam bubble, kartu tool, dan blok kode.
2. Ukur `getBoundingClientRect` semua `button`/`input`/`textarea`/`[role='button']`
   pada viewport 390px — wajib ≥44×44.
3. Tab-navigasi: setiap elemen interaktif punya indikator fokus terlihat.
4. Set `prefers-reduced-motion: reduce` — transisi/animasi harus jadi ~0.
5. Uji dengan `prefers-color-scheme` dark + localStorage kosong → harus dark tanpa berkedip.
6. Cari hex/rgba mentah di CSS komponen (mis. `grep -nE '#[0-9a-fA-F]{3,8}\b|rgba?\('`
   di luar `tokens.css`) — hasilnya harus kosong.
7. Uji pesan sangat panjang, tabel lebar, dan blok kode satu baris panjang di 390px:
   tidak boleh ada scroll horizontal pada halaman (hanya di dalam tabel/kode).

## Anti-pattern (jangan lakukan)

- Warna literal di CSS komponen → pecah saat ganti tema.
- Ring fokus ber-alpha rendah (mis. rgba 12–14%) → kontras <3:1, gagal WCAG 2.4.11.
- Border input memakai `--border-color` → batas kontrol hampir tak terlihat (1.39:1).
- `--text-tertiary` di atas `--bg-hover`/`--bg-active` → di bawah AA.
- Font input <16px → iOS zoom otomatis saat fokus.
- `min-height: 0` / `min-width: 0` pada selector yang dimuat belakangan menimpa
  media rule dengan selector setara → naikkan spesifisitas media rule-nya.
- Elemen aksi yang hanya muncul saat hover → tak terjangkau di layar sentuh.
- Teks di atas `--accent` light selain `--btn-primary-text` → kontras 4.15, di bawah AA.
- Status (berhasil/gagal) hanya dibedakan warna.
- Auto-scroll yang merebut posisi baca saat pengguna sedang menggulir ke atas.
- Mengumumkan setiap token streaming lewat `aria-live` → membanjiri pembaca layar.
- `100vh` untuk layout penuh di mobile → composer tertutup address bar; pakai `100dvh`.

## Panduan open-source

- **Pisahkan file**: `tokens.css` (hanya token), `base.css`, `components/*.css`. Fork cukup
  mengubah `tokens.css` untuk mengganti identitas visual.
- **Branding terpisah**: nama produk, logo, dan `--brand-*` berada di satu tempat; jangan
  menyebar string nama aplikasi di CSS/komponen.
- **Lisensi aset**: sertakan lisensi SIL OFL untuk Comfortaa dan lisensi set ikon yang dipakai;
  jangan menyertakan font/ikon/ilustrasi tanpa lisensi yang jelas.
- **Kontribusi**: setiap PR yang menambah warna wajib menambah token di light **dan** dark
  beserta rasio kontrasnya di tabel di atas; sertakan tangkapan layar kedua tema.
- **Versi**: ubah nomor versi di judul dokumen dan catat perubahan di bagian bawah; perubahan
  nama/nilai token yang mematahkan tampilan dihitung sebagai perubahan mayor.
- **Privasi**: aplikasi chat menyimpan data sensitif — jangan menaruh konten percakapan,
  kunci API, atau nama pengguna ke dalam `localStorage` tanpa enkripsi/penjelasan, dan
  jangan mengirim konten tangkapan layar uji ke repo publik.

## Changelog

**v2 (edisi AI Chat)**
- Tambah token: `--border-input`, `--success*`, `--info*`, `--bubble-user-*`, `--bg-tool`,
  `--code-inline-bg`, `--syn-*`, `--skeleton-*`, `--text-placeholder`, `--fs-chat`, `--fs-code`,
  `--lh-relaxed`, `--radius-bubble`, `--space-0`, token layout chat, `--dur-slow`, `--ease-out`,
  `--z-toast`, `--z-tooltip`.
- Perbaiki: `--warning` light `#8A6A1B` → `#7F6118` (v1 hanya 4.41:1 di `--bg-secondary`);
  batas input kini `--border-input` (v1 1.39:1); hapus rujukan token tak terdefinisi
  `--placeholder-border`; tombol sekunder memakai `--border-input`.
- Tambah: mode tema 3-pilihan tanpa kedip, `color-scheme`, dukungan `forced-colors`,
  `100dvh`/safe-area, properti logis, pola komponen chat, aturan 10–15, daftar anti-pattern
  baru, panduan open-source.

**v1** — token dasar light/dark, aturan penerapan, kontras, checklist.
