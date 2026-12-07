import { Hono } from 'hono';
import db from '../lib/db.js';
import { requireAuth } from './middleware.js';

const chats = new Hono();
chats.use('*', requireAuth);

interface ChatRow {
  id: number;
  user_id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

interface MessageRow {
  id: number;
  chat_id: number;
  role: string;
  content: string;
  model: string | null;
  usage_json: string | null;
  tool_calls_json: string | null;
  thinking: string | null;
  file_ids: string | null;
  link: string | null;
  created_at: string;
}

interface ChatRow {
  id: number;
  user_id: number;
  title: string;
}

function ownChat(chatId: number, userId: number): ChatRow | undefined {
  // Selalu disaring user_id — data orang lain → 404.
  return db
    .prepare('SELECT * FROM chats WHERE id = ? AND user_id = ?')
    .get(chatId, userId) as ChatRow | undefined;
}

chats.get('/', (c) => {
  const user = c.get('user');
  const rows = db
    .prepare('SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC')
    .all(user.id) as ChatRow[];
  return c.json({ chats: rows });
});

chats.post('/', async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{ title?: string }>().catch(() => ({ title: undefined }));
  const title = body?.title?.trim() || 'Chat baru';
  const result = db
    .prepare('INSERT INTO chats (user_id, title) VALUES (?, ?)')
    .run(user.id, title);
  const chat = ownChat(Number(result.lastInsertRowid), user.id)!;
  return c.json({ chat }, 201);
});

chats.get('/:id', (c) => {
  const chat = ownChat(Number(c.req.param('id')), c.get('user').id);
  if (!chat) return c.json({ error: 'Tidak ditemukan' }, 404);
  const messages = db
    .prepare(
      `SELECT m.*, fb.value AS feedback FROM messages m
       LEFT JOIN message_feedback fb ON fb.message_id = m.id
       WHERE m.chat_id = ? ORDER BY m.id`
    )
    .all(chat.id) as (MessageRow & { feedback: 'up' | 'down' | null })[];
  // Peta file milik user (file_ids disimpan sebagai JSON array id).
  const fileMap = new Map(
    (
      db.prepare('SELECT id, name, mime FROM files WHERE user_id = ?').all(chat.user_id) as {
        id: number;
        name: string;
        mime: string;
      }[]
    ).map((f) => [f.id, f])
  );
  return c.json({
    chat,
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      model: m.model,
      usage: m.usage_json ? JSON.parse(m.usage_json) : null,
      toolCalls: m.tool_calls_json ? JSON.parse(m.tool_calls_json) : null,
      thinking: m.thinking,
      files: m.file_ids
        ? (JSON.parse(m.file_ids) as number[])
            .map((id) => ({ id, name: fileMap.get(id)?.name, mime: fileMap.get(id)?.mime }))
            .filter((f): f is { id: number; name: string; mime: string } =>
              Boolean(f.name && f.mime)
            )
        : [],
      createdAt: m.created_at,
      link: m.link ?? null,
      feedback: m.feedback ?? null,
    })),
    // Skill yang dipin ke percakapan ini (dipilih lewat menu + di chat).
    skills: db
      .prepare(
        `SELECT s.id, s.name FROM chat_skills cs JOIN skills s ON s.id = cs.skill_id
         WHERE cs.chat_id = ? ORDER BY s.id`
      )
      .all(chat.id),
  });
});

// Pin/unpin skill untuk percakapan ini — menimpa default (semua skill aktif)
// selama chat punya pin.
chats.post('/:id/skills', async (c) => {
  const chat = ownChat(Number(c.req.param('id')), c.get('user').id);
  if (!chat) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req.json<{ skillId?: number }>().catch(() => null);
  const skillId = Number(body?.skillId);
  if (!skillId) return c.json({ error: 'skillId wajib' }, 400);
  if (!db.prepare('SELECT id FROM skills WHERE id = ?').get(skillId)) {
    return c.json({ error: 'Skill tidak ditemukan' }, 404);
  }
  db.prepare('INSERT OR IGNORE INTO chat_skills (chat_id, skill_id) VALUES (?, ?)').run(
    chat.id,
    skillId
  );
  return c.json({ ok: true }, 201);
});

chats.delete('/:id/skills/:skillId', (c) => {
  const chat = ownChat(Number(c.req.param('id')), c.get('user').id);
  if (!chat) return c.json({ error: 'Tidak ditemukan' }, 404);
  db.prepare('DELETE FROM chat_skills WHERE chat_id = ? AND skill_id = ?').run(
    chat.id,
    Number(c.req.param('skillId'))
  );
  return c.json({ ok: true });
});

chats.patch('/:id', async (c) => {
  const chat = ownChat(Number(c.req.param('id')), c.get('user').id);
  if (!chat) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req.json<{ title?: string }>().catch(() => null);
  if (!body?.title?.trim()) return c.json({ error: 'Judul wajib diisi' }, 400);
  db.prepare('UPDATE chats SET title = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
    body.title.trim(),
    chat.id
  );
  return c.json({ ok: true });
});

chats.delete('/:id', (c) => {
  const chat = ownChat(Number(c.req.param('id')), c.get('user').id);
  if (!chat) return c.json({ error: 'Tidak ditemukan' }, 404);
  db.prepare('DELETE FROM messages WHERE chat_id = ?').run(chat.id);
  db.prepare('DELETE FROM chats WHERE id = ?').run(chat.id);
  return c.json({ ok: true });
});

// Hapus satu pesan (milik user itu, dari chat milik user itu). Dipakai
// Regenerasi (pesan asisten terakhir, T10 #3) dan Edit pesan (buang sisa
// setelah pesan yang diedit, T10 #4). Tanpa cek role di endpoint — frontend
// yang memutus; pesan user ikut boleh dihapus untuk #4.
chats.delete('/messages/:id', (c) => {
  const msg = db
    .prepare(
      `SELECT m.id FROM messages m JOIN chats c ON c.id = m.chat_id
       WHERE m.id = ? AND c.user_id = ?`
    )
    .get(Number(c.req.param('id')), c.get('user').id) as { id: number } | undefined;
  if (!msg) return c.json({ error: 'Tidak ditemukan' }, 404);
  db.prepare('DELETE FROM messages WHERE id = ?').run(msg.id);
  return c.json({ ok: true });
});

// Ubah isi pesan (milik user itu) — dipakai Edit pesan user (T10 #4).
// Frontend membuang pesan setelahnya via DELETE /messages/:id di atas.
chats.patch('/messages/:id', async (c) => {
  const msg = db
    .prepare(
      `SELECT m.id FROM messages m JOIN chats c ON c.id = m.chat_id
       WHERE m.id = ? AND c.user_id = ?`
    )
    .get(Number(c.req.param('id')), c.get('user').id) as { id: number } | undefined;
  if (!msg) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req.json<{ content?: string }>().catch(() => null);
  if (!body?.content?.trim()) return c.json({ error: 'Content wajib diisi' }, 400);
  db.prepare('UPDATE messages SET content = ? WHERE id = ?').run(
    body.content.trim(),
    msg.id
  );
  return c.json({ ok: true });
});

// Umpan balik 👍👎 per pesan (T10 #5) — UPSERT satu nilai per pesan.
chats.put('/messages/:id/feedback', async (c) => {
  const msg = db
    .prepare(
      `SELECT m.id FROM messages m JOIN chats c ON c.id = m.chat_id
       WHERE m.id = ? AND c.user_id = ?`
    )
    .get(Number(c.req.param('id')), c.get('user').id) as { id: number } | undefined;
  if (!msg) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req.json<{ value?: string }>().catch(() => null);
  if (body?.value !== 'up' && body?.value !== 'down') {
    return c.json({ error: 'value wajib up atau down' }, 400);
  }
  db.prepare(
    `INSERT INTO message_feedback (message_id, value) VALUES (?, ?)
     ON CONFLICT(message_id) DO UPDATE SET value = excluded.value`
  ).run(msg.id, body.value);
  return c.json({ ok: true });
});

// Restore hapus chat (T10 #6): insert ulang snapshot pesan dalam satu
// transaksi. Hanya dipakai klien untuk fitur Urungkan — chat baru + judul
// asli + semua pesan.
chats.post('/:id/messages/bulk', async (c) => {
  const chat = ownChat(Number(c.req.param('id')), c.get('user').id);
  if (!chat) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req
    .json<{
      messages?: {
        role: string;
        content: string;
        model?: string | null;
        usage_json?: string | null;
        tool_calls_json?: string | null;
        thinking?: string | null;
        file_ids?: string | null;
        link?: string | null;
        created_at?: string;
      }[];
    }>()
    .catch(() => null);
  const msgs = body?.messages ?? [];
  if (!msgs.length) return c.json({ error: 'messages wajib diisi' }, 400);
  const insert = db.prepare(
    `INSERT INTO messages (chat_id, role, content, model, usage_json, tool_calls_json, thinking, file_ids, link, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  db.transaction(() => {
    for (const m of msgs) {
      insert.run(
        chat.id,
        m.role,
        m.content,
        m.model ?? null,
        m.usage_json ?? null,
        m.tool_calls_json ?? null,
        m.thinking ?? null,
        m.file_ids ?? null,
        m.link ?? null,
        m.created_at ?? new Date().toISOString()
      );
    }
  })();
  return c.json({ ok: true }, 201);
});

export default chats;
