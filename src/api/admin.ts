import { Hono } from 'hono';
import db from '../lib/db.js';
import { config } from '../lib/config.js';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from '../lib/auth.js';
import { getAuthUser, requireAdmin, requireAuth } from './middleware.js';
import { spentFor, limitsFor } from '../lib/quota.js';

const admin = new Hono();
admin.use('*', requireAuth);
admin.use('*', requireAdmin);

interface UserRow {
  id: number;
  username: string;
  is_admin: number;
  is_active: number;
  created_at: string;
}

// ---- Manajemen user ----
admin.get('/users', (c) => {
  const rows = db
    .prepare('SELECT id, username, is_admin, is_active, created_at FROM users ORDER BY id')
    .all() as UserRow[];
  const spent = (db.prepare('SELECT user_id, SUM(cost_usd) AS total FROM usage_daily GROUP BY user_id').all() as {
    user_id: number;
    total: number | null;
  }[]);
  const spentMap = new Map(spent.map((s) => [s.user_id, s.total ?? 0]));
  return c.json({
    users: rows.map((u) => ({
      id: u.id,
      username: u.username,
      isAdmin: u.is_admin === 1,
      isActive: u.is_active === 1,
      createdAt: u.created_at,
      spentTotalUsd: spentMap.get(u.id) ?? 0,
      limits: limitsFor(u.id),
    })),
  });
});

admin.post('/users', async (c) => {
  const body = await c.req
    .json<{ username?: string; password?: string; isAdmin?: boolean }>()
    .catch(() => null);
  if (!body?.username?.trim() || !body?.password) {
    return c.json({ error: 'username dan password wajib' }, 400);
  }
  try {
    const r = db
      .prepare('INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, ?)')
      .run(body.username.trim(), hashPassword(body.password), body.isAdmin ? 1 : 0);
    return c.json({ user: { id: Number(r.lastInsertRowid), username: body.username.trim() } }, 201);
  } catch {
    return c.json({ error: 'Username sudah dipakai' }, 409);
  }
});

admin.patch('/users/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const target = db.prepare('SELECT id, is_admin FROM users WHERE id = ?').get(id) as
    | { id: number; is_admin: number }
    | undefined;
  if (!target) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req
    .json<{ isActive?: boolean; password?: string }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Body tidak valid' }, 400);
  if (body.isActive !== undefined) {
    if (target.is_admin === 1 && !body.isActive) {
      return c.json({ error: 'Akun admin tidak bisa dibekukan' }, 400);
    }
    db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(body.isActive ? 1 : 0, id);
  }
  if (body.password) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(body.password), id);
  }
  return c.json({ ok: true });
});

// Hapus user beserta seluruh datanya (chat, pesan, file, kuota).
// Akun admin tidak boleh dihapus — cukup dibekukan lewat PATCH.
admin.delete('/users/:id', (c) => {
  const id = Number(c.req.param('id'));
  const target = db
    .prepare('SELECT id, username, is_admin FROM users WHERE id = ?')
    .get(id) as { id: number; username: string; is_admin: number } | undefined;
  if (!target) return c.json({ error: 'Tidak ditemukan' }, 404);
  if (target.is_admin === 1) {
    return c.json({ error: 'Akun admin tidak bisa dihapus — bekukan saja' }, 400);
  }
  const me = getAuthUser(c)!;
  if (me.id === id) return c.json({ error: 'Tidak bisa menghapus akun sendiri' }, 400);

  db.transaction(() => {
    // chats TIDAK punya ON DELETE CASCADE ke users — hapus manual;
    // messages ikut terhapus lewat CASCADE dari chats.
    db.prepare('DELETE FROM chats WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
  })();

  // File fisik user — hapus direktorinya setelah baris DB bersih.
  const base = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  fs.rmSync(path.join(base, 'files', String(id)), { recursive: true, force: true });

  return c.json({ ok: true });
});

// ---- Batas kuota ----
admin.put('/users/:id/limits', async (c) => {
  const id = Number(c.req.param('id'));
  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
  if (!target) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req
    .json<{ daily?: number | null; weekly?: number | null; monthly?: number | null }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Body tidak valid' }, 400);
  const set = db.transaction(() => {
    for (const period of ['daily', 'weekly', 'monthly'] as const) {
      const v = body[period];
      if (v === undefined) continue;
      db.prepare('DELETE FROM quota_limits WHERE user_id = ? AND period = ?').run(id, period);
      if (v !== null && v > 0) {
        db.prepare('INSERT INTO quota_limits (user_id, period, limit_usd) VALUES (?, ?, ?)').run(
          id,
          period,
          v
        );
      }
    }
  });
  set();
  return c.json({ ok: true, limits: limitsFor(id) });
});

admin.get('/users/:id/stats', (c) => {
  const id = Number(c.req.param('id'));
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(id)) {
    return c.json({ error: 'Tidak ditemukan' }, 404);
  }
  const byModel = db
    .prepare(
      `SELECT model, SUM(prompt_tokens) AS prompt_tokens, SUM(completion_tokens) AS completion_tokens,
              SUM(cost_usd) AS cost_usd
       FROM usage_daily WHERE user_id = ? GROUP BY model ORDER BY cost_usd DESC`
    )
    .all(id);
  return c.json({ spent: spentFor(id), limits: limitsFor(id), byModel });
});

// ---- Tabel harga model ----
admin.get('/prices', (c) => {
  const rows = db
    .prepare('SELECT model, input_per_million, output_per_million FROM model_prices ORDER BY model')
    .all();
  // Model yang sudah terpakai tapi belum ada harga — biaya tercatat $0.
  const unpriced = db
    .prepare(
      `SELECT model, COUNT(*) AS requests
       FROM usage_daily
       WHERE model NOT IN (SELECT model FROM model_prices)
       GROUP BY model ORDER BY requests DESC`
    )
    .all();
  return c.json({ prices: rows, unpriced });
});

admin.put('/prices/:model', async (c) => {
  const model = c.req.param('model');
  const body = await c.req
    .json<{ inputPerMillion?: number; outputPerMillion?: number }>()
    .catch(() => null);
  if (
    !body ||
    typeof body.inputPerMillion !== 'number' ||
    typeof body.outputPerMillion !== 'number'
  ) {
    return c.json({ error: 'inputPerMillion dan outputPerMillion wajib angka' }, 400);
  }
  db.prepare(
    `INSERT INTO model_prices (model, input_per_million, output_per_million) VALUES (?, ?, ?)
     ON CONFLICT(model) DO UPDATE SET input_per_million = excluded.input_per_million,
       output_per_million = excluded.output_per_million, updated_at = datetime('now')`
  ).run(model, body.inputPerMillion, body.outputPerMillion);
  return c.json({ ok: true });
});

admin.delete('/prices/:model', (c) => {
  db.prepare('DELETE FROM model_prices WHERE model = ?').run(c.req.param('model'));
  return c.json({ ok: true });
});

// Sinkronkan harga dari OpenRouter (publik): cocokkan id model router
// (buatang prefix cmc/openrouter/ocg, case-insensitive) lalu upsert.
// Model yang tidak cocok (combo internal router) dibiarkan — tetap dihitung $0.
admin.post('/prices/sync', async (c) => {
  let routerIds: string[];
  try {
    const r = await fetch(`${config.routerBaseUrl}/models`, {
      headers: { Authorization: `Bearer ${config.routerApiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    const d = (await r.json()) as { data?: { id: string }[] };
    routerIds = (d.data ?? []).map((m) => m.id);
  } catch {
    return c.json({ error: 'Gagal mengambil daftar model dari router' }, 502);
  }

  let orModels: { id: string; pricing?: { prompt?: string; completion?: string } }[] = [];
  try {
    const r = await fetch('https://openrouter.ai/api/v1/models', {
      signal: AbortSignal.timeout(10_000),
    });
    const d = (await r.json()) as { data?: typeof orModels };
    orModels = d.data ?? [];
  } catch {
    return c.json({ error: 'Gagal mengambil harga dari OpenRouter' }, 502);
  }
  // Per juta token = harga per token × 1e6. Map id-lowercase → [in, out].
  const orMap = new Map<string, [number, number]>();
  for (const m of orModels) {
    const inUsd = Number(m.pricing?.prompt);
    const outUsd = Number(m.pricing?.completion);
    if (Number.isFinite(inUsd) && Number.isFinite(outUsd)) {
      orMap.set(m.id.toLowerCase(), [inUsd * 1e6, outUsd * 1e6]);
    }
  }

  const upsert = db.prepare(
    `INSERT INTO model_prices (model, input_per_million, output_per_million) VALUES (?, ?, ?)
     ON CONFLICT(model) DO UPDATE SET input_per_million = excluded.input_per_million,
       output_per_million = excluded.output_per_million, updated_at = datetime('now')`
  );
  const synced: { model: string; inputPerMillion: number; outputPerMillion: number }[] = [];
  const unmatched: string[] = [];
  const seen = new Set<string>();
  for (const id of routerIds) {
    let s = id;
    for (const p of ['cmc/', 'openrouter/', 'ocg/']) {
      if (s.startsWith(p)) s = s.slice(p.length);
    }
    const hit = orMap.get(s.toLowerCase());
    if (!hit || seen.has(id)) {
      unmatched.push(id);
      continue;
    }
    seen.add(id);
    const [inUsd, outUsd] = hit;
    if (!Number.isFinite(inUsd) || !Number.isFinite(outUsd)) {
      unmatched.push(id);
      continue;
    }
    upsert.run(id, inUsd, outUsd);
    synced.push({ model: id, inputPerMillion: inUsd, outputPerMillion: outUsd });
  }
  return c.json({ synced, unmatched });
});

export default admin;
