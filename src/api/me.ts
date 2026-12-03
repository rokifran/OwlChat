import { Hono } from 'hono';
import db from '../lib/db.js';
import { requireAuth } from './middleware.js';

const me = new Hono();

// Bahasa UI per user (T20) — nilai divalidasi ketat, bukan string bebas.
me.patch('/language', requireAuth, async (c) => {
  const userId = c.get('user').id;
  const body = await c.req.json<{ language?: string }>().catch(() => null);
  if (body?.language !== 'id' && body?.language !== 'en') {
    return c.json({ error: 'Nilai language harus "id" atau "en"' }, 400);
  }
  db.prepare('UPDATE users SET language = ? WHERE id = ?').run(body.language, userId);
  return c.json({ ok: true, language: body.language });
});

export default me;
