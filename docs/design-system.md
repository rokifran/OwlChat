# OwlChat Design System

Design system portabel: palet hangat terracotta–cream, tipografi rounded (Comfortaa),
nuansa "rumah". Cocok untuk aplikasi chat, dashboard, dan tool produktivitas.

Dokumen ini self-contained: tidak merujuk file project mana pun. AI agent bisa
menerapkannya ke project baru dengan menyalin blok token, memuat font, lalu mengikuti
aturan di bawah.

## Cara menerapkan di project baru

1. Salin blok token (bagian "Token lengkap") ke satu file CSS global project.
2. Siapkan font Comfortaa (woff2, weight 400/600/700) dan daftarkan `@font-face`.
3. Light adalah default; dark aktif dengan atribut `<html data-theme="dark">`
   (toggle disimpan di localStorage). Implementasi toggle bebas.
4. Semua komponen **hanya boleh mereferensi nama token** (`var(--…)`).

## Token lengkap

```css
/* ===== Brand constants — tema-independent, hanya untuk logo/grafis brand ===== */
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

  --lh-tight: 1.2;   /* judul */
  --lh-snug: 1.3;
  --lh-normal: 1.5;  /* body */

  --fw-regular: 400; --fw-medium: 500; --fw-semibold: 600; --fw-bold: 700;

  /* ===== Skala ===== */
  --space-1: 4px;  --space-2: 8px;   --space-3: 12px; --space-4: 16px;
  --space-5: 24px; --space-6: 32px;  --space-7: 48px; --space-8: 64px;

  --radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px;
  --radius-xl: 16px; --radius-full: 9999px;

  --touch-target: 44px;

  /* ===== Motion ===== */
  --dur-fast: 120ms;  /* hover */
  --dur-base: 200ms;  /* panel/dialog */
  --ease-standard: ease;

  /* ===== Z-index ===== */
  --z-sidebar: 200; --z-overlay: 300; --z-popover: 301; --z-dialog: 1000;
}

/* ===== LIGHT (default) ===== */
:root, [data-theme="light"] {
  --bg-primary: #FBF8F2;   --bg-secondary: #F4EFE6; --bg-tertiary: #EAE3D6;
  --bg-hover: #E6DED0;     --bg-active: #DDD4C4;
  --bg-code: #F4EFE6;      --bg-input: #FFFFFF;     --bg-elevated: #FFFFFF;

  --text-primary: #2B2A26; --text-secondary: #5C5A52; --text-tertiary: #69645C;
  --border-color: #E2DACB;

  --accent: #C05A3C;       --accent-text: #A34A2C;   --accent-hover: #A34A2C;
  --accent-soft: rgba(192, 90, 60, 0.12);
  --link-color: #A34A2C;

  --btn-primary-bg: #A34A2C; --btn-primary-bg-hover: #8C3E25;
  --btn-primary-text: #F4EFE6;

  --danger: #B23A32;  --danger-soft: rgba(178, 58, 50, 0.1);
  --warning: #8A6A1B; --warning-soft: rgba(138, 106, 27, 0.12);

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
  --bg-primary: #1E1D1A;   --bg-secondary: #262521; --bg-tertiary: #2F2E29;
  --bg-hover: #37362F;     --bg-active: #3A3932;
  --bg-code: #171613;      --bg-input: #171613;     --bg-elevated: #262521;

  --text-primary: #F4EFE6; --text-secondary: #B5AFA3; --text-tertiary: #9A9488;
  --border-color: #3A3832;

  --accent: #E08A6C;       --accent-text: #E08A6C;  --accent-hover: #EA9B7E;
  --accent-soft: rgba(224, 138, 108, 0.14);
  --link-color: #E08A6C;

  --btn-primary-bg: #E08A6C; --btn-primary-bg-hover: #EA9B7E;
  --btn-primary-text: #1E1D1A;

  --danger: #E8786F;  --danger-soft: rgba(232, 120, 111, 0.12);
  --warning: #D9A93E; --warning-soft: rgba(217, 169, 62, 0.14);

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

Font (letakkan file woff2 di folder font project):

```css
@font-face {
  font-family: 'Comfortaa';
  src: url('/fonts/Comfortaa_Regular.woff2') format('woff2');
  font-weight: 400; font-style: normal; font-display: swap;
}
/* ulangi untuk SemiBold (600) dan Bold (700) */
```

## Layer token

1. **Brand constants** (tema-independent): hanya untuk logo/grafis brand, bukan UI.
2. **Semantic** (berubah per tema): `--bg-*`, `--text-*`, `--border-color`, `--accent*`,
   `--btn-primary-*`, `--danger*`, `--warning*`, `--focus-ring`.
3. **Skalabel** (sama di dua tema): spacing, radius, font, motion, z-index.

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
   terlihat via `@media (hover: none)`) dan tetap terlihat saat `:focus-visible`.

## Global base styles

```css
* { box-sizing: border-box; }
html, body, #root { height: 100%; margin: 0; }
body {
  font-family: var(--font-sans); font-size: var(--fs-base);
  line-height: var(--lh-normal); color: var(--text-primary);
  background: var(--bg-primary); -webkit-font-smoothing: antialiased;
}
h1, h2, h3 { font-family: var(--font-display); line-height: var(--lh-tight); }
::selection { background: var(--selection-bg); }
:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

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
| link `#A34A2C` / bg-primary | 5.54 | AA |
| btn text `#F4EFE6` / btn bg `#A34A2C` | 5.13 | AA |
| danger `#B23A32` / bg-primary | 5.59 | AA |
| warning `#8A6A1B` / bg-primary | 4.76 | AA |

**Dark:**

| Pasangan | Rasio | Status |
|---|---|---|
| text-primary `#F4EFE6` / bg-primary `#1E1D1A` | 14.72 | AAA |
| text-secondary `#B5AFA3` / bg-primary | 7.73 | AAA |
| text-tertiary `#9A9488` / bg-primary | 5.59 | AA+ |
| text-tertiary / bg-secondary `#262521` | 5.09 | AA |
| accent / link / btn text `#E08A6C` ↔ bg | 6.44 | AA+ |
| danger `#E8786F` / bg-primary | 5.90 | AA |
| warning `#D9A93E` / bg-primary | 7.78 | AA+ |

Catatan: `--accent` light `#C05A3C` di atas `--bg-primary` = 4.15 — hanya sebagai
**latar** dengan teks `--btn-primary-text`, atau elemen non-teks (≥3:1). Jangan pakai
sebagai warna teks kecil di atas bg-primary; pakai `--accent-text` / `--link-color`.

## Tipografi

- **Display** (Comfortaa, rounded): judul `h1–h3`, logo, heading.
- **Sans** (system stack): body & UI. **Mono**: blok kode.
- Ukuran pakai `--fs-*`; judul `--lh-tight`, body `--lh-normal`.
- Comfortaa hanya punya 400/600/700 — jangan minta weight lain dari font display.

## Pola komponen

- **Fokus**: global `:focus-visible` (outline 2px `--focus-ring` solid, ≥5:1).
- **Tombol primer**: latar `--btn-primary-bg`, teks `--btn-primary-text`, hover
  `--btn-primary-bg-hover`, radius `--radius-full` atau `--radius-lg`.
- **Tombol sekunder**: transparan + border `--border-color`, hover `--hover-tint`.
- **Input**: latar `--bg-input`, border `--border-color`. Saat fokus (atau
  `focus-within` di container-nya): border → `--accent` + ring solid
  `box-shadow: 0 0 0 2px var(--accent)`.
- **Chip/label kategori**: pakai pasangan warna solid (teks) + versi `-soft` (latar),
  mis. terracotta / biru / olive / plum / teal / cokelat pada alpha ±14%.
- **Banner status**: `--warning*` untuk peringatan, `--danger*` untuk error/blokir.
- **Overlay/dialog**: backdrop `--overlay-backdrop`, panel `--bg-elevated` +
  `--shadow-lg`, radius `--radius-lg`.
- **Kode**: latar `--bg-code`, border `--border-color`/`--placeholder-border`.
- **Ikon**: ikuti warna teks (`currentColor`) atau `--icon-color`/`--icon-color-muted`.

## Dark mode

- Jangan pernah `#000` murni; tema gelap OwlChat menggunakan charcoal hangat `#1E1D1A`.
- Aksen dinaikkan terang (`#C05A3C` → `#E08A6C`) agar kontras cukup.
- Shadow dark lebih pekat (hitam) — dari token, bukan hardcode.

## Aksesibilitas — checklist

- [ ] Semua teks lolos tabel kontras (AA: 4.5:1 normal; 3:1 untuk ≥24px atau bold ≥18.66px).
- [ ] Semua elemen interaktif punya indikator fokus terlihat (ring solid ≥5:1).
- [ ] Navigasi keyboard lengkap: Tab / Shift+Tab / Enter / Space / Escape / arrow.
- [ ] ARIA hanya jika HTML semantik (nav, main, button, label) tidak cukup.
- [ ] Target sentuh ≥44×44px di mobile.
- [ ] Tidak ada informasi yang disampaikan warna saja (tambah ikon/teks).
- [ ] `prefers-reduced-motion` dihormati (sudah global, jangan di-override).
- [ ] `lang` dokumen diset sesuai bahasa UI.

## Verifikasi (cara standar)

Sebelum selesai, uji dengan browser headless/automation:

1. Scan kontras: untuk setiap node teks terlihat, hitung rasio warna teks vs
   background efektif (naik ke ancestor sampai bg tidak transparan); teks normal
   wajib ≥4.5:1, teks besar ≥3:1. Lakukan di light **dan** dark.
2. Ukur `getBoundingClientRect` semua `button`/`input`/`textarea`/`[role='button']`
   pada viewport 390px — wajib ≥44×44.
3. Tab-navigasi: setiap elemen interaktif punya indikator fokus terlihat.
4. Set `prefers-reduced-motion: reduce` — transisi/animasi harus jadi ~0.

## Anti-pattern (jangan lakukan)

- Warna literal di CSS komponen → pecah saat ganti tema.
- Ring fokus ber-alpha rendah (mis. rgba 12–14%) → kontras <3:1, gagal WCAG 2.4.11.
- `min-height: 0` / `min-width: 0` pada selector yang dimuat belakangan menimpa
  media rule dengan selector setara → naikkan spesifisitas media rule-nya.
- Elemen aksi yang hanya muncul saat hover → tak terjangkau di layar sentuh.
- Teks di atas `--accent` light selain `--btn-primary-text` → kontras 4.15, di bawah AA.
