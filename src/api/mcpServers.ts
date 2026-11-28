// API MCP eksternal: admin CRUD, user toggle.
import { Hono } from 'hono';
import db from '../lib/db.js';
import { requireAdmin, requireAuth } from './middleware.js';

export const adminMcp = new Hono();
adminMcp.use('*', requireAuth);
adminMcp.use('*', requireAdmin);

adminMcp.get('/', (c) => {
  const rows = db
    .prepare(
      `SELECT m.*, (SELECT COUNT(*) FROM user_mcp u WHERE u.mcp_server_id = m.id AND u.enabled = 1) AS enabled_count
       FROM mcp_servers m ORDER BY m.id`
    )
    .all();
  return c.json({ servers: rows });
});

adminMcp.post('/', async (c) => {
  const body = await c.req
    .json<{ name?: string; command?: string; env?: Record<string, string> }>()
    .catch(() => null);
  if (!body?.name?.trim() || !body?.command?.trim()) {
    return c.json({ error: 'name dan command wajib' }, 400);
  }
  try {
    const r = db
      .prepare('INSERT INTO mcp_servers (name, command, env_json) VALUES (?, ?, ?)')
      .run(body.name.trim(), body.command.trim(), JSON.stringify(body.env ?? {}));
    return c.json({ server: { id: Number(r.lastInsertRowid), name: body.name.trim() } }, 201);
  } catch {
    return c.json({ error: 'Nama sudah dipakai' }, 409);
  }
});

adminMcp.delete('/:id', (c) => {
  db.prepare('DELETE FROM user_mcp WHERE mcp_server_id = ?').run(Number(c.req.param('id')));
  db.prepare('DELETE FROM mcp_servers WHERE id = ?').run(Number(c.req.param('id')));
  return c.json({ ok: true });
});

// ---- User side ----
export const userMcp = new Hono();
userMcp.use('*', requireAuth);

userMcp.get('/', (c) => {
  const userId = c.get('user').id;
  const rows = db
    .prepare(
      `SELECT m.id, m.name, COALESCE(u.enabled, 0) AS enabled
       FROM mcp_servers m
       LEFT JOIN user_mcp u ON u.mcp_server_id = m.id AND u.user_id = ?
       ORDER BY m.id`
    )
    .all(userId);
  return c.json({ servers: rows });
});

userMcp.post('/:id/toggle', async (c) => {
  const userId = c.get('user').id;
  const id = Number(c.req.param('id'));
  const exists = db.prepare('SELECT id FROM mcp_servers WHERE id = ?').get(id);
  if (!exists) return c.json({ error: 'Tidak ditemukan' }, 404);
  const cur = db
    .prepare('SELECT enabled FROM user_mcp WHERE user_id = ? AND mcp_server_id = ?')
    .get(userId, id) as { enabled: number } | undefined;
  const next = cur ? (cur.enabled ? 0 : 1) : 1;
  db.prepare(
    `INSERT INTO user_mcp (user_id, mcp_server_id, enabled) VALUES (?, ?, ?)
     ON CONFLICT(user_id, mcp_server_id) DO UPDATE SET enabled = excluded.enabled`
  ).run(userId, id, next);
  return c.json({ enabled: next === 1 });
});
