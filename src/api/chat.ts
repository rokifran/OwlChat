// POST /api/chat/stream — agent loop SSE ke 9Router.
// - stream_options.include_usage → usage + nama model asli di chunk terakhir.
// - Tool bawaan via MCP (python/tools_server.py); LLM meminta tool → Node
//   eksekusi → hasil dikirim kembali → lanjut sampai jawaban final.
// - Pintu kuota dicek sebelum request pertama; usage tiap iterasi dicatat.
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import path from 'node:path';
import fs from 'node:fs';
import db from '../lib/db.js';
import { config } from '../lib/config.js';
import { requireAuth } from './middleware.js';
import { checkQuota, recordUsage } from '../lib/quota.js';
import { listUserTools, callUserTool } from '../lib/mcpRunner.js';
import { resolveModel } from '../lib/providers.js';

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

const MAX_ITERATIONS = 6;

// Ringkas argumen tool untuk ditampilkan di UI (batasi panjangnya).
function truncateArgs(raw: string, max = 240): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

// Daftarkan file hasil tool agar bisa dipratinjau/diunduh. Idempoten — aman
// dipanggil per-panggilan tool. Path relatif (cwd server) diadopsi: dipindah
// ke folder user agar isolasi & akses tetap benar.
function registerToolFiles(
  userId: number,
  paths: string[]
): { id: number; name: string }[] {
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
  };
  const known = new Set(
    (
      db.prepare('SELECT path FROM files WHERE user_id = ?').all(userId) as { path: string }[]
    ).map((r) => path.resolve(userDir, r.path))
  );
  const out: { id: number; name: string }[] = [];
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
      if (row) out.push({ id: row.id, name: row.name });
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
    out.push({ id: Number(r.lastInsertRowid), name });
  }
  return out;
}

chat.post('/stream', async (c) => {
  const user = c.get('user');
  const body = await c.req
    .json<{ chatId?: number; model?: string; content?: string; fileIds?: number[]; effort?: string }>()
    .catch(() => null);
  if (!body?.chatId || !body?.content?.trim()) {
    return c.json({ error: 'chatId dan content wajib' }, 400);
  }
  // Effort reasoning (ala Claude/Gemini): dikirim sebagai reasoning_effort.
  const EFFORTS = ['low', 'medium', 'high'] as const;
  type Effort = (typeof EFFORTS)[number];
  const effort: Effort | null = (EFFORTS as readonly string[]).includes(body.effort ?? '')
    ? (body!.effort as Effort)
    : null;
  const row = db
    .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
    .get(body.chatId, user.id) as ChatRow | undefined;
  if (!row) return c.json({ error: 'Tidak ditemukan' }, 404);

  // Pintu kuota: cek SEBELUM request dikirim ke 9Router.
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

  // Simpan pesan user + lampiran.
  db.prepare(
    'INSERT INTO messages (chat_id, role, content, file_ids) VALUES (?, ?, ?, ?)'
  ).run(row.id, 'user', userContent, body.fileIds?.length ? JSON.stringify(body.fileIds) : null);

  // Judul otomatis dari pesan pertama.
  if (row.title === 'Chat baru') {
    db.prepare('UPDATE chats SET title = ? WHERE id = ?').run(userContent.slice(0, 60), row.id);
  }
  db.prepare('UPDATE chats SET updated_at = datetime(\'now\') WHERE id = ?').run(row.id);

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
  try {
    const mcpTools = await listUserTools(user.id);
    const seen = new Set<string>();
    for (const t of mcpTools) {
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

  const systemParts = [
    'Kamu OwlChat, asisten AI keluarga. Jawab dalam bahasa yang dipakai user.',
    'Untuk file (PDF/DOCX/XLSX), gunakan tool modifikasi_dokumen/spreadsheet — path sudah tersedia di bawah, jangan mengarang path lain.',
    'Hasil file yang kamu buat harus disimpan dengan ekstensi yang sama seperti asalnya, di folder yang sama.',
    'Untuk DIAGRAM/FLOWCHART: gunakan tool buat_diagram (kode mermaid, tanpa fence) untuk menyimpan file .mmd, DAN sertakan kode mermaid dalam code block ```mermaid pada jawabanmu — keduanya otomatis dirender sebagai gambar di aplikasi, jangan hanya menulis ASCII art. ATURAN LABEL MERMAID: jangan pakai karakter [ ] ( ) { } | ; di dalam label node. Bila label mengandung karakter tersebut atau spasi berlebih, bungkus dengan tanda kutip ganda, contoh: A["E[j] > A[j+1]?"] — label tanpa perlindungan membuat diagram gagal dirender.',
    'PENTING untuk MENGUBAH file diagram (.mmd/.md) yang sudah ada: perubahan HANYA tersimpan bila kamu memanggil tool buat_diagram lagi dengan path file tersebut. Mengubah atau menulis code block mermaid di jawaban TIDAK PERNAH mengubah file — jangan pernah mengaku file sudah diubah tanpa memanggil tool-nya.',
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

  const messages: Record<string, unknown>[] = [
    { role: 'system', content: systemParts.join('\n') },
    ...history,
  ];

  // Peringatan 80% dikirim sebagai header respons streaming.
  if (quota.warnings.length > 0) {
    c.header('X-Quota-Warning', JSON.stringify(quota.warnings));
  }

  return streamSSE(c, async (s) => {
    const allUsage: Required<Pick<Usage, 'prompt_tokens' | 'completion_tokens'>> = {
      prompt_tokens: 0,
      completion_tokens: 0,
    };
    let actualModel = model;
    const toolTrace: { tool: string; summary: string; args?: string; sources?: { no: number; url: string; judul: string }[] }[] = [];
    const createdFiles: { id: number; name: string }[] = [];
    const createdPaths: string[] = [];
    let full = '';
    let thinkingText = '';
    // Provider tanpa dukungan reasoning_effort menolak body → coba ulang tanpa.
    let effortActive = effort;

    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
      const upstream = await fetch(`${provider.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(provider.apiKey
            ? { Authorization: `Bearer ${provider.apiKey}` }
            : {}),
        },
        body: JSON.stringify({
          model: upstreamModel,
          messages,
          ...(tools.length > 0 ? { tools } : {}),
          ...(effortActive ? { reasoning_effort: effortActive } : {}),
          stream: true,
          stream_options: { include_usage: true },
        }),
      });

      if (!upstream.ok && effortActive && iteration === 0 && upstream.status === 400) {
        // Kemungkinan besar reasoning_effort tidak didukung model ini.
        effortActive = null;
        console.warn('reasoning_effort ditolak provider — lanjut tanpa effort');
        iteration--; // ulang iterasi yang sama tanpa effort
        continue;
      }

      if (!upstream.ok || !upstream.body) {
        const detail = await upstream.text().catch(() => '');
        console.error(`router error ${upstream.status}: ${detail.slice(0, 500)}`);
        await s.writeSSE({
          event: 'error',
          data: JSON.stringify({ error: `Provider error (${upstream.status})` }),
        });
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let iterContent = '';
      let usage: Usage | null = null;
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
          // Nama dari respons dipakai hanya untuk tampilan (provider bisa
          // melaporkan nama berbeda dari yang diminta, mis. tanpa prefix).
          // Pemakaian dicatat pakai nama yang diminta agar cocok tabel harga.
          if (chunk.model) actualModel = chunk.model;
          const delta = chunk.choices?.[0]?.delta;
          if (delta?.content) {
            iterContent += delta.content;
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

      if (toolCalls.size === 0) {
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
          const routing = toolRouting.get(call.function.name);
          if (!routing) {
            result = `ERROR: tool ${call.function.name} tidak dikenal`;
          } else {
            result = await callUserTool(user.id, routing.source, routing.name, args);
          }
          const absMatch = result.match(/"hasil[^"]*":\s*"([^"]+)"/);
          if (absMatch?.[1]) {
            toolTrace.push({ tool: call.function.name, summary: `→ ${absMatch[1]}`, args: argsSummary });
            for (const m2 of result.matchAll(/"hasil[^"]*":\s*"([^"]+)"/g)) {
              if (m2[1]) createdPaths.push(m2[1]);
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
    // sudah dilakukan di registerToolFiles).
    if (createdFiles.length > 0) {
      db.prepare('UPDATE messages SET file_ids = ? WHERE id = ?').run(
        JSON.stringify(createdFiles.map((f) => f.id)),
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
        if (createdFiles.length > 0) {
          db.prepare('UPDATE messages SET file_ids = ? WHERE id = ?').run(
            JSON.stringify(createdFiles.map((f) => f.id)),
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
        files: createdFiles,
      }),
    });
  });
});

export default chat;
