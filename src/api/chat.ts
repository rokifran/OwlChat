// POST /api/chat/stream — agent loop SSE ke LLM provider.
// - stream_options.include_usage → usage + nama model asli di chunk terakhir.
// - Tool bawaan via MCP (python/tools_server.py); LLM meminta tool → Node
//   eksekusi → hasil dikirim kembali → lanjut sampai jawaban final.
// - Pintu kuota dicek sebelum request pertama; usage tiap iterasi dicatat.
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import db from '../lib/db.js';
import { config } from '../lib/config.js';
import { requireAuth } from './middleware.js';
import { checkQuota, recordUsage } from '../lib/quota.js';
import { listUserTools, callUserTool } from '../lib/mcpRunner.js';
import { resolveModel } from '../lib/providers.js';
import { resolveReasoning } from '../lib/reasoning.js';
import { readAllowedModels } from './models.js';

const chat = new Hono();
chat.use('*', requireAuth);

interface ChatRow {
  id: number;
  user_id: number;
  title: string;
}

interface Usage {
  prompt_tokens?: number;
  completion_tokens?: number;
}

interface ToolCallDelta {
  index: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface UpstreamChunk {
  model?: string;
  choices?: {
    delta?: {
      content?: string | null;
      reasoning_content?: string | null; // DeepSeek-style
      reasoning?: string | null; // gaya provider lain
      tool_calls?: ToolCallDelta[];
    };
    finish_reason?: string | null;
  }[];
  usage?: Usage | null;
}

// Cukup untuk pekerjaan besar (menyusun puluhan soal + gambar) — model agentic
// bisa butuh belasan ronde tool. Setiap ronde bisa berisi beberapa panggilan.
const MAX_ITERATIONS = 24;
// Saat output model terpotong (finish_reason=length, mis. thinking makan
// budget), lanjutkan otomatis — maksimal segini biar tidak loop tak henti.
const MAX_CONTINUATIONS = 3;

// Deteksi degenerasi model: token yang sama berulang 6+ kali berturut-turut
// (mis. "waspada waspada waspada…"). Kembalikan indeks awal pengulangan di
// teks penuh, atau null bila tidak ada. Hanya cek ekor teks — O(1) per chunk.
// ponytail: heuristik token tunggal; frasa/ganti kata belum terdeteksi —
// upgrade: fingerprint n-gram bila model masih lolos.
function repetitionAt(text: string): number | null {
  const tail = text.slice(-600);
  const m = tail.match(/(\S+)(?:\s+\1){6,}/);
  if (!m || m.index === undefined) return null;
  return text.length - tail.length + m.index;
}

// Ringkas argumen tool untuk ditampilkan di UI (batasi panjangnya).
function truncateArgs(raw: string, max = 240): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

// Daftarkan file hasil tool agar bisa dipratinjau/diunduh. Idempoten — aman
// dipanggil per-panggilan tool. Path relatif (cwd server) diadopsi: dipindah
// ke folder user agar isolasi & akses tetap benar.
interface ToolFile {
  id: number;
  name: string;
  abs: string;
  // true = perantara (dipakai panggilan tool berikutnya) → tidak dilampirkan
  // ke pesan, mis. gambar hasil ekstraksi yang langsung masuk ke DOCX.
  consumed?: boolean;
}

function registerToolFiles(
  userId: number,
  paths: string[]
): ToolFile[] {
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  const userDir = path.join(base, 'files', String(userId));
  const MIME: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.md': 'text/markdown',
    '.txt': 'text/plain',
    '.svg': 'image/svg+xml',
    '.mmd': 'text/x-mermaid',
    '.mermaid': 'text/x-mermaid',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
  };
  const known = new Set(
    (
      db.prepare('SELECT path FROM files WHERE user_id = ?').all(userId) as { path: string }[]
    ).map((r) => path.resolve(userDir, r.path))
  );
  const out: ToolFile[] = [];
  for (const p of paths) {
    let abs = path.resolve(p);
    if (!abs.startsWith(userDir)) {
      fs.mkdirSync(userDir, { recursive: true });
      let dest = path.join(userDir, path.basename(abs));
      if (fs.existsSync(dest)) {
        const { name, ext } = path.parse(dest);
        dest = path.join(userDir, `${name}-${Date.now()}${ext}`);
      }
      if (fs.existsSync(abs)) {
        try {
          fs.renameSync(abs, dest); // same mount: cepat
        } catch {
          // beda mount (mis. /mnt vs /tmp): copy + hapus
          fs.copyFileSync(abs, dest);
          fs.unlinkSync(abs);
        }
        abs = dest;
      } else if (fs.existsSync(dest)) {
        abs = dest; // sudah berada di folder user
      } else {
        continue; // path hasil karangan LLM — tidak ada file
      }
    }
    if (!fs.existsSync(abs)) continue;
    if (known.has(path.resolve(abs))) {
      // Sudah terdaftar — dimodifikasi in-place. Tetap laporkan agar chip file
      // tampil di pesan dan preview menunjukkan versi terbaru.
      const relPath = path.relative(path.join(base, 'files'), abs);
      const row = db
        .prepare('SELECT id, name FROM files WHERE user_id = ? AND path = ?')
        .get(userId, relPath) as { id: number; name: string } | undefined;
      if (row) out.push({ id: row.id, name: row.name, abs: path.resolve(abs) });
      continue;
    }
    const rel = path.relative(path.join(base, 'files'), abs);
    const name = path.basename(abs);
    const mime = MIME[path.extname(abs).toLowerCase()] ?? 'application/octet-stream';
    const size = fs.statSync(abs).size;
    const r = db
      .prepare('INSERT INTO files (user_id, name, mime, size, path) VALUES (?, ?, ?, ?, ?)')
      .run(userId, name, mime, size, rel);
    known.add(path.resolve(abs));
    out.push({ id: Number(r.lastInsertRowid), name, abs: path.resolve(abs) });
  }
  return out;
}

// Gambar yang byte-identik dengan media di dalam docx yang dilampirkan pada
// giliran yang sama = perantara — disisipkan ke dokumen (mis. skrip
// jalankan_kode menyisipkan lewat glob, sehingga filter berbasis nama di
// argumen tidak menangkapnya). Tandai consumed agar tidak jadi chip.
async function markEmbeddedImages(files: ToolFile[]): Promise<void> {
  const imgs = files.filter(
    (f) => /\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name) && !f.consumed
  );
  const docxFiles = files.filter((f) => /\.docx$/i.test(f.name));
  if (!imgs.length || !docxFiles.length) return;
  const imgHash = new Map<string, ToolFile[]>();
  for (const f of imgs) {
    try {
      const h = createHash('sha1').update(fs.readFileSync(f.abs)).digest('hex');
      const list = imgHash.get(h) ?? [];
      list.push(f);
      imgHash.set(h, list);
    } catch {
      // file tak terbaca — biarkan
    }
  }
  if (!imgHash.size) return;
  for (const d of docxFiles) {
    try {
      const zip = await JSZip.loadAsync(fs.readFileSync(d.abs));
      for (const name of Object.keys(zip.files)) {
        if (!name.startsWith('word/media/')) continue;
        const entry = zip.files[name];
        if (!entry) continue;
        const buf = await entry.async('nodebuffer');
        const h = createHash('sha1').update(buf).digest('hex');
        for (const f of imgHash.get(h) ?? []) f.consumed = true;
      }
    } catch {
      // docx tidak terbaca sebagai zip — biarkan
    }
  }
}

chat.post('/stream', async (c) => {
  const user = c.get('user');
  const body = await c.req
    .json<{
      chatId?: number;
      model?: string;
      content?: string;
      fileIds?: number[];
      effort?: string;
      link?: string;
      regenerate?: boolean;
    }>()
    .catch(() => null);
  if (!body?.chatId || !body?.content?.trim()) {
    return c.json({ error: 'chatId dan content wajib' }, 400);
  }
  const row = db
    .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
    .get(body.chatId, user.id) as ChatRow | undefined;
  if (!row) return c.json({ error: 'Tidak ditemukan' }, 404);

  // Pintu kuota: cek SEBELUM request dikirim ke LLM provider.
  const quota = checkQuota(user.id);
  if (!quota.ok) {
    return c.json(
      {
        error: 'Kuota pemakaian sudah habis',
        detail: `Batas ${quota.blocked.join(' & ')} terlampaui. Minta admin menaikkan batas.`,
        blocked: quota.blocked,
      },
      402
    );
  }

  const model = body.model || config.defaultModel;
  // Allowlist per user: kalau admin mengeset daftar, model di luar daftar ditolak
  // di sini (server-side) — filtering di /api/models hanya menyembunyikan di UI.
  // Admin dikecualikan (pembuat aturan, bukan subjek).
  const allowed = user.isAdmin ? null : readAllowedModels(user.id);
  if (allowed && !allowed.includes(model)) {
    return c.json(
      { error: `Model ${model} tidak diizinkan untuk akun ini — hubungi admin.` },
      403
    );
  }
  // Effort reasoning: hanya nilai yang didukung capability model yang dikirim
  // sebagai reasoning_effort. Nilai di luar daftar diabaikan (perilaku lama).
  const cap = resolveReasoning(model);
  const allowedEfforts = cap?.supported ? cap.efforts : [];
  const requestedEffort = typeof body.effort === 'string' ? body.effort.trim().toLowerCase() : '';
  const effort: string | null = allowedEfforts.includes(requestedEffort) ? requestedEffort : null;
  // Routing ke provider: id ber-prefix `<name>/` → provider itu, selain itu default (env).
  const routed = resolveModel(model);
  const provider = routed.provider;
  if (!provider) {
    return c.json(
      { error: 'Provider untuk model ini tidak ditemukan — tambahkan di Dashboard Admin → Provider API.' },
      400
    );
  }
  const upstreamModel = routed.upstreamModel;
  const userContent = body.content.trim();
  const link = body.link?.trim() || null;
  // Judul otomatis dari pesan pertama. Regenerasi (T10 #3): pesan user TIDAK
  // ditambah — riwayat dari DB sudah memuat giliran user yang diulang.
  if (!body.regenerate) {
    db.prepare(
      'INSERT INTO messages (chat_id, role, content, file_ids, link) VALUES (?, ?, ?, ?, ?)'
    ).run(
      row.id,
      'user',
      userContent,
      body.fileIds?.length ? JSON.stringify(body.fileIds) : null,
      link
    );
    if (row.title === 'Chat baru') {
      db.prepare('UPDATE chats SET title = ? WHERE id = ?').run(userContent.slice(0, 60), row.id);
    }
  }

  // Riwayat untuk LLM.
  const history = (
    db
      .prepare(
        "SELECT role, content FROM messages WHERE chat_id = ? AND role IN ('user','assistant') ORDER BY id"
      )
      .all(row.id) as { role: string; content: string }[]
  ).map((m) => ({ role: m.role, content: m.content }));

  // Semua file milik user yang pernah muncul di chat ini (upload maupun hasil
  // tool) → path absolut. Isolasinya di sini: hanya file milik user session.
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  const chatFiles: { name: string; absPath: string }[] = (
    db
      .prepare(
        `SELECT DISTINCT f.id, f.name, f.path
         FROM messages m, json_each(m.file_ids) je
         JOIN files f ON f.id = je.value AND f.user_id = ?
         WHERE m.chat_id = ?
         ORDER BY f.id`
      )
      .all(user.id, row.id) as { name: string; path: string }[]
  ).map((f) => ({ name: f.name, absPath: path.join(base, 'files', f.path) }));

  // Tool bawaan + MCP eksternal yang diaktifkan user. Nama bentrok → diberi prefix.
  const tools: { type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } }[] = [];
  const toolRouting = new Map<string, { source: string; name: string }>();
  // Memori jangka panjang per user: nonaktif → tool + panduan tidak disuntik.
  const memRow = db
    .prepare('SELECT memory_enabled, language FROM users WHERE id = ?')
    .get(user.id) as { memory_enabled: number; language: string } | undefined;
  const memOn = (memRow?.memory_enabled ?? 1) === 1;
  // Petunjuk bahasa (T20) hanya mengisi celah sapaan/pertanyaan awal SESI —
  // pesan pertama saja (history berisi pesan yang sedang dikirim; panjang 1
  // ⇔ request ini pembuka sesi). Di tengah sesi baris netral: bahasa
  // percakapan/riwayat yang sudah mapan menang, begitu juga bahasa prompt
  // berkonten.
  const isFirstTurn = history.length === 1;
  // LLM tidak punya jam: tanpa baris ini tanggalnya jatuh ke tanggal pelatihan.
  // Dihitung per request supaya sesi panjang tetap akurat.
  const now = new Date();
  const isEn = (memRow?.language ?? 'id') === 'en';
  const dtFmt = new Intl.DateTimeFormat(isEn ? 'en-GB' : 'id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dateLine = isEn
    ? `Current date and time (Asia/Jakarta, WIB): ${dtFmt.format(now)}. This is the authoritative clock for questions about dates, weekdays, or time — ignore your training cutoff.`
    : `Waktu sekarang (Asia/Jakarta/WIB): ${dtFmt.format(now)}. Ini sumber kebenaran untuk pertanyaan soal tanggal, hari, atau jam — jangan memakai tanggal pelatihanmu.`;
  const langLine = isEn
    ? isFirstTurn
      ? "You are OwlChat, a family AI assistant. Answer in the user's language; for opening greetings/questions in this session, use English."
      : "You are OwlChat, a family AI assistant. Answer in the user's language."
    : isFirstTurn
      ? 'Kamu OwlChat, asisten AI keluarga. Jawab dalam bahasa yang dipakai user; sapaan/pertanyaan awal sesi gunakan Bahasa Indonesia.'
      : 'Kamu OwlChat, asisten AI keluarga. Jawab dalam bahasa yang dipakai user.';
  try {
    const mcpTools = await listUserTools(user.id);
    const seen = new Set<string>();
    for (const t of mcpTools) {
      if (!memOn && t.source === 'builtin' && (t.name === 'simpan_memori' || t.name === 'ingat')) {
        continue;
      }
      let exposed = t.name;
      if (seen.has(exposed)) exposed = `mcp${t.source}_${t.name}`;
      seen.add(exposed);
      toolRouting.set(exposed, { source: t.source, name: t.name });
      tools.push({
        type: 'function' as const,
        function: {
          name: exposed,
          description: t.description ?? '',
          parameters: t.inputSchema,
        },
      });
    }
  } catch (err) {
    console.error('MCP list tools gagal:', err);
  }

  // Skill percakapan: kalau ada pin (dipilih lewat menu +), hanya pin itu;
  // kalau tidak, pakai default semua skill aktif milik user.
  const activeSkills = ((): { name: string; description: string }[] => {
    const pinned = db
      .prepare(
        `SELECT s.name, s.description FROM chat_skills cs
         JOIN skills s ON s.id = cs.skill_id
         WHERE cs.chat_id = ? AND s.enabled = 1
         ORDER BY s.id`
      )
      .all(row.id) as { name: string; description: string }[];
    if (pinned.length > 0) return pinned;
    return db
      .prepare(
        `SELECT s.name, s.description
         FROM skills s
         LEFT JOIN user_skills u ON u.skill_id = s.id AND u.user_id = ?
         WHERE s.enabled = 1 AND COALESCE(u.enabled, 1) = 1
         ORDER BY s.id`
      )
      .all(user.id) as { name: string; description: string }[];
  })();

  // Lampiran tautan: konten halaman diambil via tool baca_url (builtin).
  let linkContext: string | null = null;
  if (link && /^https?:\/\//i.test(link)) {
    try {
      const text = await callUserTool(user.id, 'builtin', 'baca_url', { url: link });
      linkContext = text.startsWith('ERROR:') ? null : text;
    } catch (err) {
      console.error('baca_url lampiran gagal:', err);
    }
  }

  const systemParts = [
    langLine,
    dateLine,
    'Untuk file (PDF/DOCX/XLSX), gunakan tool modifikasi_dokumen/spreadsheet — path sudah tersedia di bawah, jangan mengarang path lain.',
    'Untuk GAMBAR: modifikasi_dokumen op "ekstrak_gambar" mengekstrak semua gambar dari PDF menjadi file PNG (path-nya dikembalikan dan otomatis jadi file milik user); op "sisip_gambar" menyisipkan file gambar (png/jpg/webp) ke dokumen Word. Untuk memindahkan gambar PDF → Word, panggil ekstrak_gambar dulu lalu sisip_gambar dengan path hasilnya.',
    'PENTING untuk GAMBAR ke dokumen: teks placeholder seperti "[Gambar 1]" TIDAK menyisipkan gambar apa pun — setiap gambar HARUS dimasukkan lewat op "sisip_gambar" (panggil sekali per gambar, boleh langsung beruntun tanpa menunggu analisis panjang). Jangan berhenti sebelum semua gambar yang diminta user benar-benar tersisip; sisanya cukup dijelaskan singkat di akhir.',
    'Untuk pekerjaan BERSKALA BESAR (menyusun puluhan soal/paragraf/gambar sekaligus, memproses banyak file): jangan lakukan satu-per-satu lewat operasi tool — tulis SATU skrip Python dan panggil tool "jalankan_kode" (library python-docx, pymupdf, PIL, openpyxl, reportlab tersedia; working directory = folder file user, path relatif langsung valid). Cetak "HASIL_FILE: <nama>" untuk tiap file yang dibuat, verifikasi hasilnya dengan print() sebelum menjawab, dan perbaiki lalu jalankan ulang skripnya bila ada yang salah.',
    'Hasil file yang kamu buat harus disimpan dengan ekstensi yang sama seperti asalnya, di folder yang sama.',
    'Untuk DIAGRAM/FLOWCHART: gunakan tool buat_diagram (kode mermaid, tanpa fence) untuk menyimpan file .mmd, DAN sertakan kode mermaid dalam code block ```mermaid pada jawabanmu — keduanya otomatis dirender sebagai gambar di aplikasi, jangan hanya menulis ASCII art. ATURAN LABEL MERMAID: jangan pakai karakter [ ] ( ) { } | ; di dalam label node. Bila label mengandung karakter tersebut atau spasi berlebih, bungkus dengan tanda kutip ganda, contoh: A["E[j] > A[j+1]?"] — label tanpa perlindungan membuat diagram gagal dirender.',
    'PENTING untuk MENGUBAH file diagram (.mmd/.md) yang sudah ada: perubahan HANYA tersimpan bila kamu memanggil tool buat_diagram lagi dengan path file tersebut. Mengubah atau menulis code block mermaid di jawaban TIDAK PERNAH mengubah file — jangan pernah mengaku file sudah diubah tanpa memanggil tool-nya.',
    'Untuk LOGO/IKON/GAMBAR VECTOR: gunakan tool buat_svg — tulis kode SVG utuh satu file (wajib xmlns="http://www.w3.org/2000/svg" dan viewBox), disimpan sebagai file .svg yang langsung tampil sebagai gambar di chat dan panel pratinjau. Font generic (Arial, sans-serif), semua resource inline, tanpa <script> atau <foreignObject>. Untuk mengubah file .svg yang sudah ada: op "baca" dulu lalu "simpan" ulang dengan path yang sama.',
    ...(memOn
      ? [
          'MEMORI JANGKA PANJANG: bila user menyebut fakta penting tentang dirinya (preferensi, proyek, keputusan, info pribadi), panggil tool simpan_memori — SATU fakta atomik per panggilan (kind fakta/preferensi/keputusan/insight; isi entities berupa nama orang/proyek yang disebut; tags berupa kata kunci + sinonim dalam bahasa lain, mis. "belajar, learning, study").',
          'Sebelum menjawab pertanyaan tentang user, preferensinya, proyeknya, atau konteks percakapan sebelumnya, panggil tool ingat dulu dengan query kata kuncinya; bila hasilnya kosong, katakan belum ada catatan tentang itu.',
        ]
      : []),
  ];
  if (chatFiles.length > 0) {
    systemParts.push(
      'File milik user yang tersedia dalam percakapan ini (termasuk hasil olahan dari giliran sebelumnya — gunakan langsung, jangan minta upload ulang):',
      ...chatFiles.map((f) => `- ${f.name}: ${f.absPath}`),
      'Setelah tool membuat/mengubah file, sebut nama file hasilnya pada jawaban dengan format [[file:<nama>]] supaya panel pratinjau menampilkannya.'
    );
  }
  if (tools.length > 0) {
    systemParts.push('Tool tersedia: ' + tools.map((t) => t.function.name).join(', ') + '.');
  }
  if (linkContext && link) {
    systemParts.push(
      `User melampirkan tautan ${link} — konten halamannya di bawah ini, gunakan sebagai konteks jawaban:`,
      linkContext
    );
  } else if (link) {
    systemParts.push(`User melampirkan tautan ${link} — kontennya gagal diambil; boleh coba tool baca_url sendiri.`);
  }
  if (activeSkills.length > 0) {
    systemParts.push(
      'Skill berikut aktif untuk user ini. SEBELUM memakai sebuah skill, panggil tool baca_skill(skill="<nama>") untuk memuat instruksi lengkapnya, lalu ikuti instruksinya bila relevan dengan permintaan user. Bila SKILL.md menyuruh menjalankan skrip bawaannya, pakai tool jalankan_skill(skill, script, args) — jangan tulis ulang skripnya:',
      ...activeSkills.map((s) => `- ${s.name}${s.description ? ': ' + s.description : ''}`)
    );
  }

  const messages: Record<string, unknown>[] = [
    { role: 'system', content: systemParts.join('\n') },
    ...history,
  ];

  // Peringatan 80% dikirim sebagai header respons streaming.
  if (quota.warnings.length > 0) {
    c.header('X-Quota-Warning', JSON.stringify(quota.warnings));
  }

  // OpenCode Go mewajibkan x-opencode-session stabil per percakapan; tanpa itu
  // gateway menjawab 400 MissingSessionID (routing + prompt caching).
  const isOpenCodeGo = (() => {
    try {
      const u = new URL(provider.baseUrl);
      return u.hostname.toLowerCase().endsWith('opencode.ai') && u.pathname.includes('/go/');
    } catch {
      return false;
    }
  })();
  const upstreamHeaders = {
    'Content-Type': 'application/json',
    ...(provider.apiKey ? { Authorization: `Bearer ${provider.apiKey}` } : {}),
    ...(isOpenCodeGo
      ? { 'x-opencode-session': `owlchat-chat-${row.id}`, 'User-Agent': 'OwlChat' }
      : {}),
  };

  return streamSSE(c, async (s) => {
    // State di luar try — catch harus bisa membacanya untuk simpan parsial.
    const allUsage: Required<Pick<Usage, 'prompt_tokens' | 'completion_tokens'>> = {
      prompt_tokens: 0,
      completion_tokens: 0,
    };
    let actualModel = model;
    const toolTrace: { tool: string; summary: string; args?: string; sources?: { no: number; url: string; judul: string }[] }[] = [];
    const createdFiles: ToolFile[] = [];
    const createdPaths: string[] = [];
    let full = '';
    let thinkingText = '';
    try {
    // Provider tanpa dukungan reasoning_effort menolak body → coba ulang tanpa.
    let effortActive = effort;
    let continuations = 0;
    let summarizeAsked = false;

    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
      // ponytail: retry hanya untuk kegagalan saat CONNECT (fetch lempar atau
      // respons HTTP gagal). Kegagalan di tengah stream tidak di-retry — delta
      // sebagian sudah terkirim ke klien, duplikat tak terhindarkan. Upgrade:
      // bila provider sering putus mid-stream, kirim event resume + offset.
      let upstream: Response | null = null;
      let lastError = 'tidak diketahui';
      for (let attempt = 0; attempt < 2 && !upstream; attempt++) {
        try {
          const r = await fetch(`${provider.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: upstreamHeaders,
            body: JSON.stringify({
              model: upstreamModel,
              messages,
              ...(tools.length > 0 ? { tools } : {}),
              ...(effortActive ? { reasoning_effort: effortActive } : {}),
              stream: true,
              stream_options: { include_usage: true },
            }),
          });
          // 400 + effort di iterasi pertama: kemungkinan reasoning_effort
          // tidak didukung — serahkan ke fallback effort, jangan dibuang.
          if (r.ok || (effortActive && iteration === 0 && r.status === 400)) {
            upstream = r;
            break;
          }
          lastError = `status ${r.status}`;
          console.error(
            `router error ${r.status} (percobaan ${attempt + 1}/2): ${(await r.text().catch(() => '')).slice(0, 500)}`
          );
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
          console.error(`router fetch gagal (percobaan ${attempt + 1}/2):`, err);
        }
      }

      if (upstream && !upstream.ok && effortActive && iteration === 0 && upstream.status === 400) {
        // Kemungkinan besar reasoning_effort tidak didukung model ini.
        effortActive = null;
        console.warn('reasoning_effort ditolak provider — lanjut tanpa effort');
        iteration--; // ulang iterasi yang sama tanpa effort
        continue;
      }

      // Gagal connect dua kali → lempar, bukan return diam: catch di bawah
      // menyimpan hasil parsial (tool/teks yang sudah jalan) + memberi tahu
      // user lewat event error.
      if (!upstream || !upstream.body) {
        throw new Error(`Provider error (${lastError})`);
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let iterContent = '';
      let usage: Usage | null = null;
      let finishReason: string | null = null;
      let loopHit = false;
      const toolCalls = new Map<number, ToolCall>();

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const data = trimmed.slice(5).trim();
          if (data === '[DONE]') continue;
          let chunk: UpstreamChunk;
          try {
            chunk = JSON.parse(data) as UpstreamChunk;
          } catch {
            continue;
          }
          if (chunk.usage) usage = chunk.usage;
          const fr = chunk.choices?.[0]?.finish_reason;
          if (fr) finishReason = fr;
          // Nama dari respons dipakai hanya untuk tampilan (provider bisa
          // melaporkan nama berbeda dari yang diminta, mis. tanpa prefix).
          // Pemakaian dicatat pakai nama yang diminta agar cocok tabel harga.
          if (chunk.model) actualModel = chunk.model;
          const delta = chunk.choices?.[0]?.delta;
          if (delta?.content) {
            iterContent += delta.content;
            // Degenerasi (kata sama berulang): potong blok pengulangan,
            // sisakan maksimal 50 karakter, ganti tampilan klien, berhenti.
            const rep = repetitionAt(iterContent);
            if (rep !== null) {
              iterContent = `${iterContent.slice(0, rep + 50)}\n\n_(pengulangan dihentikan otomatis)_`;
              full = iterContent;
              await s.writeSSE({
                event: 'replace',
                data: JSON.stringify({ content: iterContent }),
              });
              await reader.cancel().catch(() => {});
              loopHit = true;
              break;
            }
            await s.writeSSE({ event: 'delta', data: JSON.stringify({ content: delta.content }) });
          }
          // Reasoning/thinking dari model → dikirim apa adanya ke UI.
          const reasoning = delta?.reasoning_content ?? delta?.reasoning;
          if (reasoning) {
            thinkingText += reasoning;
            await s.writeSSE({ event: 'thinking', data: JSON.stringify({ text: reasoning }) });
          }
          if (delta?.tool_calls) {
            for (const tc of delta.tool_calls) {
              const existing = toolCalls.get(tc.index);
              if (!existing) {
                toolCalls.set(tc.index, {
                  id: tc.id ?? `call_${tc.index}`,
                  type: 'function',
                  function: {
                    name: tc.function?.name ?? '',
                    arguments: tc.function?.arguments ?? '',
                  },
                });
              } else {
                if (tc.id) existing.id = tc.id;
                if (tc.function?.name) existing.function.name += tc.function.name;
                if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
              }
            }
          }
        }
      }

      if (usage) {
        allUsage.prompt_tokens += usage.prompt_tokens ?? 0;
        allUsage.completion_tokens += usage.completion_tokens ?? 0;
        // Catat dengan nama model yang DIMINTA (id di /api/models), bukan nama
        // dari respons — nama respons bisa berbeda (varian casing/prefix) dan
        // tidak akan cocok dengan model_prices → biaya terhitung $0.
        recordUsage(user.id, model, usage);
      }

      // Degenerasi terdeteksi → jangan lanjut auto-continue/tool loop:
      // jawaban sudah dipotong, simpan & selesai.
      if (loopHit) break;

      if (toolCalls.size === 0) {
        // Terpotong (finish_reason=length — mis. thinking memakan budget)
        // tapi masih ada yang mau dilanjutkan → auto-continue terbatas.
        const bisaLanjut = continuations < MAX_CONTINUATIONS;
        if (finishReason === 'length' && bisaLanjut) {
          continuations++;
          messages.push({ role: 'assistant', content: iterContent || null });
          messages.push({
            role: 'user',
            content:
              'Jawabanmu terpotong batas panjang. Lanjutkan TEPAT dari titik terakhir — jangan mengulang, jangan mengulang penjelasan, langsung sambung pekerjaannya.',
          });
          continue;
        }
        // Model selesai bekerja (tool sudah jalan) tapi menutup tanpa teks
        // (terjadi pada model combo habis berpikir panjang) → minta ringkasan.
        if (!iterContent.trim() && toolTrace.length > 0 && !summarizeAsked && bisaLanjut) {
          continuations++;
          summarizeAsked = true;
          messages.push({
            role: 'user',
            content:
              'Pekerjaanmu sudah selesai. Sekarang tulis jawaban singkat untuk user: apa yang sudah dibuat, file apa saja hasilnya (sebut [[file:nama.ext]] untuk file utama), dan hasil verifikasimu.',
          });
          continue;
        }
        // Jawaban final.
        full = iterContent;
        break;
      }

      // Ada tool_calls: simpan asisten + hasil tool, lalu iterasi lagi.
      full = iterContent;
      const calls = [...toolCalls.values()];
      messages.push({
        role: 'assistant',
        content: iterContent || null,
        tool_calls: calls,
      });
      for (const call of calls) {
        const argsSummary = truncateArgs(call.function.arguments);
        await s.writeSSE({
          event: 'tool',
          data: JSON.stringify({ tool: call.function.name, args: argsSummary }),
        });
        let result: string;
        try {
          const args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
          // Gambar yang dirujuk panggilan BERIKUTNYA = bahan perantara (mis.
          // hasil ekstraksi yang langsung disisipkan ke DOCX oleh skrip) —
          // jangan tampilkan sebagai lampiran hasil pesan.
          const argsRaw = call.function.arguments || '';
          for (const f of createdFiles) {
            if (
              !f.consumed &&
              /\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name) &&
              (argsRaw.includes(f.name) || argsRaw.includes(f.abs))
            ) {
              f.consumed = true;
            }
          }
          const routing = toolRouting.get(call.function.name);
          if (!routing) {
            result = `ERROR: tool ${call.function.name} tidak dikenal`;
          } else {
            result = await callUserTool(user.id, routing.source, routing.name, args);
          }
          const absMatch = result.match(/"hasil[^"]*":\s*"([^"]+)"/);
          // jalankan_kode melaporkan file lewat baris "HASIL_FILE: <path>".
          // Path relatif dijamin menunjuk folder data user (working directory
          // skrip) — resolve eksplisit, jangan pakai cwd proses Node.
          const baseDir = path.join(
            process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data'),
            'files',
            String(user.id)
          );
          const hasilFile = [...result.matchAll(/^HASIL_FILE:\s*(.+)$/gm)]
            .map((m) => (m[1] ?? '').trim())
            .filter(Boolean)
            .map((p) => (path.isAbsolute(p) ? p : path.join(baseDir, p)));
          if (absMatch?.[1] || hasilFile.length > 0) {
            if (absMatch?.[1]) {
              toolTrace.push({ tool: call.function.name, summary: `→ ${absMatch[1]}`, args: argsSummary });
              for (const m2 of result.matchAll(/"hasil[^"]*":\s*"([^"]+)"/g)) {
                if (m2[1]) createdPaths.push(m2[1]);
              }
            }
            createdPaths.push(...hasilFile);
            if (hasilFile.length > 0) {
              toolTrace.push({
                tool: call.function.name,
                summary: `→ ${hasilFile.length} file`,
                args: argsSummary,
              });
            }
            // Registrasi per-panggilan: file tidak hilang walau stream terputus.
            createdFiles.push(...registerToolFiles(user.id, createdPaths));
            createdPaths.length = 0;
          } else if (routing?.name === 'pencarian_web') {
            // Simpan sumber untuk sitasi [n] yang bisa diklik.
            try {
              const parsed = JSON.parse(result) as {
                sumber?: { no: number; url: string; judul: string }[];
              };
              const sources = (parsed.sumber ?? []).map((sr) => ({
                no: sr.no,
                url: sr.url,
                judul: sr.judul,
              }));
              toolTrace.push({
                tool: call.function.name,
                summary: `${sources.length} sumber`,
                args: argsSummary,
                sources,
              });
            } catch {
              toolTrace.push({ tool: call.function.name, summary: `(${result.length} byte)`, args: argsSummary });
            }
          } else {
            toolTrace.push({ tool: call.function.name, summary: `(${result.length} byte)`, args: argsSummary });
          }
        } catch (err) {
          result = `ERROR: ${err instanceof Error ? err.message : String(err)}`;
          toolTrace.push({ tool: call.function.name, summary: 'error', args: argsSummary });
        }
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: result,
        });
      }
    }

    // Simpan pesan assistant dengan usage + model asli + jejak tool + thinking.
    const lastId = db
      .prepare(
        "INSERT INTO messages (chat_id, role, content, model, usage_json, tool_calls_json, thinking) VALUES (?, 'assistant', ?, ?, ?, ?, ?)"
      )
      .run(
        row.id,
        full,
        actualModel,
        JSON.stringify(allUsage),
        toolTrace.length ? JSON.stringify(toolTrace) : null,
        thinkingText || null
      );

    // Tautkan file hasil tool ke pesan assistant (registrasi per-panggilan
    // sudah dilakukan di registerToolFiles). Gambar perantara yang dikonsumsi
    // panggilan berikutnya ATAU yang tertanam di docx hasil giliran ini
    // tidak ikut; duplikat (file dimodifikasi berulang) cukup sekali.
    await markEmbeddedImages(createdFiles);
    const attached: ToolFile[] = [];
    for (const f of createdFiles) {
      // Dedupe by id ATAU path fisik yang sama (registrasi ganda atas file
      // yang sama bisa membuat dua baris DB berbeda).
      if (
        f.consumed ||
        attached.some(
          (a) => a.id === f.id || path.resolve(a.abs) === path.resolve(f.abs)
        )
      )
        continue;
      attached.push(f);
    }
    if (attached.length > 0) {
      db.prepare('UPDATE messages SET file_ids = ? WHERE id = ?').run(
        JSON.stringify(attached.map((f) => f.id)),
        Number(lastId.lastInsertRowid)
      );
    } else if (full.includes('```mermaid')) {
      // Fallback deterministik (mitigasi model combo yang melewatkan tool call):
      // jawaban memuat [[file:x]] + blok mermaid tapi TIDAK ada tool yang
      // menghasilkan file → simpan blok tersebut ke file yang dimaksud.
      const mBlock = full.match(/```mermaid\n([\s\S]*?)```/);
      const mFile = full.match(/\[\[file:([^\]]+)\]\]/);
      if (mBlock?.[1]?.trim() && mFile?.[1]) {
        const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
        const userDir = path.join(base, 'files', String(user.id));
        fs.mkdirSync(userDir, { recursive: true });
        const abs = path.join(userDir, path.basename(mFile[1].trim()));
        fs.writeFileSync(abs, `${mBlock[1].trim()}\n`, 'utf-8');
        const registered = registerToolFiles(user.id, [abs]);
        createdFiles.push(...registered);
        toolTrace.push({
          tool: 'buat_diagram',
          summary: `→ ${abs} (disimpan otomatis dari jawaban)`,
        });
        if (attached.length > 0) {
          db.prepare('UPDATE messages SET file_ids = ? WHERE id = ?').run(
            JSON.stringify(attached.map((f) => f.id)),
            Number(lastId.lastInsertRowid)
          );
        }
      }
    }

    await s.writeSSE({
      event: 'done',
      data: JSON.stringify({
        model: actualModel,
        usage: allUsage,
        toolTrace,
        thinking: thinkingText || null,
        files: attached,
        // Id server pesan asisten — feedback 👍👎 (T10 #5) butuh id nyata
        // untuk PUT /api/chats/messages/:id/feedback tanpa re-fetch.
        messageId: Number(lastId.lastInsertRowid),
      }),
    });
   } catch (err) {
     // Jaring pengaman: error di tengah stream (upstream putus, dsb.) tidak
     // boleh membuang kerja parsial — simpan pesan + jejak tool + file, lalu
     // beri tahu user apa yang terjadi dan bahwa pekerjaan sebagian tersimpan.
      console.error('chat stream error:', err);
      try {
        // Turn tanpa hasil apa pun (gagal sejak connect pertama) jangan
        // disimpan sebagai pesan hantu kosong di riwayat.
        if (full || thinkingText || toolTrace.length > 0) {
          const lastId = db
            .prepare(
              "INSERT INTO messages (chat_id, role, content, model, usage_json, tool_calls_json, thinking) VALUES (?, 'assistant', ?, ?, ?, ?, ?)"
            )
            .run(
              row.id,
              full,
              actualModel,
              JSON.stringify(allUsage),
              toolTrace.length ? JSON.stringify(toolTrace) : null,
              thinkingText || null
            );
          const partialAttached = createdFiles.filter(
            (f, i, arr) =>
              !f.consumed &&
              !arr.some((x, j) => j < i && (x.id === f.id || path.resolve(x.abs) === path.resolve(f.abs)))
          );
          if (partialAttached.length > 0) {
            db.prepare('UPDATE messages SET file_ids = ? WHERE id = ?').run(
              JSON.stringify(partialAttached.map((f) => f.id)),
              Number(lastId.lastInsertRowid)
            );
          }
        }
      } catch (dbErr) {
        console.error('gagal menyimpan hasil parsial:', dbErr);
      }
     await s.writeSSE({
       event: 'error',
       data: JSON.stringify({
         error: `Sambungan terputus di tengah pekerjaan (${err instanceof Error ? err.message : String(err)}). Hasil sebagian tersimpan — kirim "lanjutkan" untuk menyambung.`,
       }),
     });
   }
  });
});

export default chat;
