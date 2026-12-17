// /api/admin/providers — CRUD provider API OpenAI-compatible (admin).
// Key tidak pernah dikembalikan utuh ke klien (cuma flag has_key).
import { Hono } from 'hono';
import db from '../lib/db.js';
import { encryptSecret } from '../lib/secretbox.js';
import { fetchProviderModels, listProviders } from '../lib/providers.js';
import { deleteReasoningForProviderPrefix } from '../lib/reasoning.js';
import { requireAdmin, requireAuth } from './middleware.js';

export const providers = new Hono();
providers.use('*', requireAuth);
providers.use('*', requireAdmin);

providers.get('/', (c) => {
  const rows = db
    .prepare('SELECT id, name, base_url, api_key, is_active FROM providers ORDER BY id')
    .all() as { id: number; name: string; base_url: string; api_key: string; is_active: number }[];
  return c.json({
    providers: rows.map((p) => ({
      id: p.id,
      name: p.name,
      baseUrl: p.base_url,
      hasKey: p.api_key !== '',
      isActive: p.is_active === 1,
    })),
  });
});

providers.post('/', async (c) => {
  const body = await c.req
    .json<{ name?: string; baseUrl?: string; apiKey?: string }>()
    .catch(() => ({}) as { name?: string; baseUrl?: string; apiKey?: string });
  const name = body.name?.trim().toLowerCase();
  const baseUrl = body.baseUrl?.trim().replace(/\/+$/, '') ?? '';
  if (!name || !baseUrl) return c.json({ error: 'name dan baseUrl wajib' }, 400);
  if (!/^https?:\/\//.test(baseUrl)) return c.json({ error: 'baseUrl harus http(s)://' }, 400);
  try {
    db.prepare('INSERT INTO providers (name, base_url, api_key) VALUES (?, ?, ?)').run(
      name,
      baseUrl,
      encryptSecret(body.apiKey?.trim() ?? '')
    );
  } catch {
    return c.json({ error: 'Nama provider sudah dipakai' }, 409);
  }
  return c.json({ ok: true }, 201);
});

providers.patch('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const row = db.prepare('SELECT id FROM providers WHERE id = ?').get(id);
  if (!row) return c.json({ error: 'Tidak ditemukan' }, 404);
  const body = await c.req
    .json<{ name?: string; baseUrl?: string; apiKey?: string; isActive?: boolean }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Body tidak valid' }, 400);
  if (body.name !== undefined) {
    const name = body.name.trim().toLowerCase();
    if (!name) return c.json({ error: 'name tidak boleh kosong' }, 400);
    try {
      db.prepare('UPDATE providers SET name = ? WHERE id = ?').run(name, id);
    } catch {
      return c.json({ error: 'Nama provider sudah dipakai' }, 409);
    }
  }
  if (body.baseUrl !== undefined) {
    const baseUrl = body.baseUrl.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(baseUrl)) return c.json({ error: 'baseUrl harus http(s)://' }, 400);
    db.prepare('UPDATE providers SET base_url = ? WHERE id = ?').run(baseUrl, id);
  }
  // Key kosong = tidak mengubah (form edit tidak selalu mengisi ulang).
  if (body.apiKey !== undefined && body.apiKey.trim() !== '') {
    db.prepare('UPDATE providers SET api_key = ? WHERE id = ?').run(
      encryptSecret(body.apiKey.trim()),
      id
    );
  }
  if (body.isActive !== undefined) {
    db.prepare('UPDATE providers SET is_active = ? WHERE id = ?').run(body.isActive ? 1 : 0, id);
  }
  return c.json({ ok: true });
});

providers.delete('/:id', (c) => {
  const id = Number(c.req.param('id'));
  const row = db.prepare('SELECT name FROM providers WHERE id = ?').get(id) as
    | { name: string }
    | undefined;
  if (!row) return c.json({ error: 'Tidak ditemukan' }, 404);
  // Harga model provider ini ikut terhapus (id model ber-prefix <name>/).
  const prices = db
    .prepare('DELETE FROM model_prices WHERE model LIKE ? || \'/%\'')
    .run(row.name);
  const deletedReasoning = deleteReasoningForProviderPrefix(row.name);
  db.prepare('DELETE FROM providers WHERE id = ?').run(id);
  return c.json({ ok: true, deletedPrices: prices.changes, deletedReasoning });
});

// Uji koneksi: /models harus jawab 200.
providers.post('/:id/test', async (c) => {
  const id = Number(c.req.param('id'));
  // listProviders sudah mendekripsi api_key — jangan pakai nilai mentah DB.
  const row = listProviders(false).find((p) => p.id === id);
  if (!row) return c.json({ error: 'Tidak ditemukan' }, 404);
  try {
    const ids = await fetchProviderModels({
      name: row.name,
      baseUrl: row.base_url,
      apiKey: row.api_key,
    });
    return c.json({ ok: true, models: ids.length });
  } catch (err) {
    return c.json({ ok: false, error: (err as Error).message }, 200);
  }
});
