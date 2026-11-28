// POST /api/chat/stream — proxy SSE ke 9Router dengan stream_options.include_usage.
// Chunk terakhir upstream membawa `usage` + nama model asli (terverifikasi 2026-11-28).
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import db from '../lib/db.js';
import { config } from '../lib/config.js';
import { requireAuth } from './middleware.js';
import { checkQuota, recordUsage } from '../lib/quota.js';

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
  total_tokens?: number;
}

interface UpstreamChunk {
  model?: string;
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: Usage | null;
}

chat.post('/stream', async (c) => {
  const user = c.get('user');
  const body = await c.req
    .json<{ chatId?: number; model?: string; content?: string }>()
    .catch(() => null);
  if (!body?.chatId || !body?.content?.trim()) {
    return c.json({ error: 'chatId dan content wajib' }, 400);
  }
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
  const userContent = body.content.trim();

  // Simpan pesan user.
  db.prepare('INSERT INTO messages (chat_id, role, content) VALUES (?, ?, ?)').run(
    row.id,
    'user',
    userContent
  );

  // Judul otomatis dari pesan pertama.
  if (row.title === 'Chat baru') {
    db.prepare('UPDATE chats SET title = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
      userContent.slice(0, 60),
      row.id
    );
  } else {
    db.prepare('UPDATE chats SET updated_at = datetime(\'now\') WHERE id = ?').run(row.id);
  }

  // Susun riwayat untuk LLM.
  const history = (
    db
      .prepare("SELECT role, content FROM messages WHERE chat_id = ? AND role IN ('user','assistant') ORDER BY id")
      .all(row.id) as { role: string; content: string }[]
  ).map((m) => ({ role: m.role, content: m.content }));

  const upstream = await fetch(`${config.routerBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.routerApiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: history,
      stream: true,
      stream_options: { include_usage: true },
    }),
  });

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '');
    console.error(`router error ${upstream.status}: ${detail.slice(0, 500)}`);
    return c.json(
      { error: `Provider error (${upstream.status})`, detail: detail.slice(0, 300) },
      502
    );
  }

  // Peringatan 80% dikirim sebagai header respons streaming.
  if (quota.warnings.length > 0) {
    c.header('X-Quota-Warning', JSON.stringify(quota.warnings));
  }

  return streamSSE(c, async (s) => {
    let full = '';
    let usage: Usage | null = null;
    let actualModel = model;

    s.writeSSE({ event: 'start', data: JSON.stringify({ model }) });

    const reader = upstream.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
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
        if (chunk.model) actualModel = chunk.model;
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) {
          full += delta;
          await s.writeSSE({ event: 'delta', data: JSON.stringify({ content: delta }) });
        }
      }
    }

    // Simpan pesan assistant dengan usage + model asli, lalu catat pemakaian.
    db.prepare(
      "INSERT INTO messages (chat_id, role, content, model, usage_json) VALUES (?, 'assistant', ?, ?, ?)"
    ).run(row.id, full, actualModel, usage ? JSON.stringify(usage) : null);
    if (usage) {
      recordUsage(user.id, actualModel, usage);
    }

    await s.writeSSE({
      event: 'done',
      data: JSON.stringify({
        model: actualModel,
        usage: usage ?? null,
      }),
    });
  });
});

export default chat;
