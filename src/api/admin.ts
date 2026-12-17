import { execFile } from 'node:child_process';
import { Hono } from 'hono';
import db from '../lib/db.js';
import { syncPrices } from '../lib/priceSync.js';
import fs, { readFileSync } from 'node:fs';
import path from 'node:path';
import { hashPassword } from '../lib/auth.js';
import { getAuthUser, requireAdmin, requireAuth } from './middleware.js';
import { spentFor, limitsFor } from '../lib/quota.js';
import {
  deleteReasoningOverride,
  listReasoningOverrides,
  sanitizeOverrideInput,
  setReasoningOverride,
} from '../lib/reasoning.js';

const admin = new Hono();
admin.use('*', requireAuth);
admin.use('*', requireAdmin);

interface UserRow {
  id: number;
  username: string;
  is_admin: number;
  is_active: number;
  created_at: string;
  allowed_models: string | null;
}

// ---- Manajemen user ----
admin.get('/users', (c) => {
  const rows = db
    .prepare('SELECT id, username, is_admin, is_active, created_at, allowed_models FROM users ORDER BY id')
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
      allowedModels: u.allowed_models ? JSON.parse(u.allowed_models) : null,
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
    .json<{ isActive?: boolean; password?: string; allowedModels?: string[] | null }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Body tidak valid' }, 400);
  if (body.allowedModels !== undefined) {
    const v = body.allowedModels;
    if (v === null) {
      db.prepare('UPDATE users SET allowed_models = NULL WHERE id = ?').run(id);
    } else if (Array.isArray(v) && v.every((m) => typeof m === 'string')) {
      db.prepare('UPDATE users SET allowed_models = ? WHERE id = ?').run(
        JSON.stringify([...new Set(v)]),
        id
      );
    } else {
      return c.json({ error: 'allowedModels harus array of string atau null' }, 400);
    }
  }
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
// (strip prefix wrapper + suffix match) lalu upsert penuh.
// Model yang tidak cocok (combo internal router) dibiarkan — tetap dihitung $0.
admin.post('/prices/sync', async (c) => {
  try {
    const result = await syncPrices(true);
    return c.json(result);
  } catch (err) {
    return c.json({ error: (err as Error).message }, 502);
  }
});

// ---- Override kemampuan reasoning per model ----
admin.get('/reasoning', (c) => c.json({ overrides: listReasoningOverrides() }));

admin.put('/reasoning', async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return c.json({ error: 'Body tidak valid' }, 400);
  const model = typeof body.model === 'string' ? body.model.trim() : '';
  if (!model || model.length > 200) return c.json({ error: 'model wajib diisi' }, 400);
  const parsed = sanitizeOverrideInput({
    supported: body.supported,
    efforts: body.efforts,
    defaultEffort: body.defaultEffort,
  });
  if (!parsed.ok) return c.json({ error: parsed.error }, 400);
  setReasoningOverride(model, parsed.cap);
  return c.json({ ok: true, override: { model, ...parsed.cap } });
});

admin.delete('/reasoning', (c) => {
  const model = (c.req.query('model') ?? '').trim();
  if (!model) return c.json({ error: 'model wajib' }, 400);
  deleteReasoningOverride(model);
  return c.json({ ok: true });
});

// ---- Versi & self-update ----

// Versi lokal dari package.json repo sendiri — bentuknya stabil, cast satu
// kali di sini dibaca sekali saat modul dimuat (bukan hardcode).
const pkgVersion: string = (JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'),
) as { version?: string }).version ?? '0.0.0';

// Tag rilis terbaru dari remote (git ls-remote dengan URL langsung — repo
// git tidak ikut ke image). Cache 5 menit supaya tab tidak spawn git tiap buka.
let latestCache: { v: string | null; at: number } = { v: null, at: 0 };

function fetchLatestTag(): Promise<string | null> {
  const remote =
    process.env.SELF_UPDATE_REMOTE ?? 'https://github.com/rokifran/OwlChat.git';
  return new Promise<string | null>((resolve) => {
    execFile(
      'git',
      ['ls-remote', '--tags', remote, 'v*'],
      { timeout: 10_000 },
      (err, stdout) => {
        if (err) return resolve(null);
        const tags = stdout
          .split('\n')
          .map((l) => (l.trim().split(/\t/)[1] ?? '').replace(/^refs\/tags\//, ''))
          .filter((t) => /^v\d+\.\d+\.\d+$/.test(t));
        // Sort numeric — string sort salah urut untuk v1.10.0 vs v1.9.0.
        tags.sort((a, b) => {
          const pa = a.slice(1).split('.').map(Number);
          const pb = b.slice(1).split('.').map(Number);
          const n = (arr: number[], i: number) => arr[i] ?? 0;
          return n(pa, 0) - n(pb, 0) || n(pa, 1) - n(pb, 1) || n(pa, 2) - n(pb, 2);
        });
        resolve(tags[tags.length - 1] ?? null);
      },
    );
  });
}

admin.get('/version', async (c) => {
  if (Date.now() - latestCache.at > 5 * 60_000) {
    latestCache = { v: await fetchLatestTag(), at: Date.now() };
  }
  return c.json({ local: pkgVersion, latest: latestCache.v });
});

// Trigger self-update: tulis file marker di DATA_DIR (volume ./data rw ke
// host). Updater host (docker/scripts/update.sh via systemd path unit) yang
// mengerjakan sisanya — container bisa direcreate di tengah alur, jadi
// tidak menunggu. Idempotent: tulis ulang timestamp tak masalah.
admin.post('/update', (c) => {
  const dir = process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data');
  fs.writeFileSync(path.join(dir, 'update.requested'), new Date().toISOString());
  return c.json({ ok: true });
});

export default admin;
