// /api/models — daftar model dari semua provider aktif, plus /api/usage.
import { Hono } from 'hono';
import { config } from '../lib/config.js';
import db from '../lib/db.js';
import { requireAuth } from './middleware.js';
import { spentFor, limitsFor, checkQuota } from '../lib/quota.js';
import { defaultProvider, fetchProviderModels, listProviders, type ProviderModel } from '../lib/providers.js';
import {
  cacheModelsDevReasoningForProvider,
  replaceProviderReasoning,
  resolveReasoning,
  UNKNOWN_REASONING,
  type ResolvedReasoning,
} from '../lib/reasoning.js';

export const models = new Hono();
models.use('*', requireAuth);

const MAX_FAVORITES = 20;

// Allowlist model per user yang di-set admin. null = semua model diizinkan.
export function readAllowedModels(userId: number): string[] | null {
  const row = db
    .prepare('SELECT allowed_models FROM users WHERE id = ?')
    .get(userId) as { allowed_models: string | null } | undefined;
  try {
    const arr = JSON.parse(row?.allowed_models ?? 'null');
    return Array.isArray(arr) && arr.length > 0 && arr.every((m) => typeof m === 'string')
      ? (arr as string[])
      : null;
  } catch {
    return null;
  }
}

function readFavorites(userId: number): string[] {
  const row = db
    .prepare('SELECT favorite_models FROM users WHERE id = ?')
    .get(userId) as { favorite_models: string } | undefined;
  try {
    const arr = JSON.parse(row?.favorite_models ?? '[]');
    return Array.isArray(arr) ? arr.filter((m) => typeof m === 'string') : [];
  } catch {
    return [];
  }
}

models.get('/', async (c) => {
  // Provider default (env) tanpa prefix; provider lain ber-prefix `<name>/`.
  const def = defaultProvider();
  const providers = [
    ...(def ? [def] : []),
    ...listProviders().map((p) => ({
      name: p.name,
      baseUrl: p.base_url.replace(/\/+$/, ''),
      apiKey: p.api_key,
    })),
  ];
  // Belum ada provider sama sekali (env kosong + tabel kosong) → kosong;
  // admin harus menambahkan provider dulu lewat dashboard.
  if (providers.length === 0) return c.json({ models: [], favorites: [], reasoning: {} });
  const list: string[] = [];
  const seen = new Set<string>();
  for (const p of providers) {
    let entries: ProviderModel[];
    try {
      entries = await fetchProviderModels(p);
    } catch {
      continue; // provider gagal dijangkau → lewati, jangan tampilkan.
    }
    // Metadata native (mis. OpenCode) masuk cache provider; entry tanpa
    // metadata native dibersihkan agar cache lama tidak basi.
    replaceProviderReasoning(
      entries.map((m) => ({
        model: p.name ? `${p.name}/${m.id}` : m.id,
        cap: m.reasoning,
      }))
    );
    // Provider tanpa metadata native (mis. CommandCode) → isi dari models.dev
    // berdasarkan nama/host provider; entry yang sudah ada tidak ditimpa.
    await cacheModelsDevReasoningForProvider(p, entries);
    for (const m of entries) {
      const full = p.name ? `${p.name}/${m.id}` : m.id;
      if (!seen.has(full)) {
        seen.add(full);
        list.push(full);
      }
    }
  }
  if (list.length === 0) {
    return c.json({
      models: [config.defaultModel],
      favorites: [],
      reasoning: {
        [config.defaultModel]: resolveReasoning(config.defaultModel) ?? UNKNOWN_REASONING,
      },
    });
  }
  // Default model diurutkan paling atas.
  const rest = list.filter((i) => i !== config.defaultModel).sort();
  const sorted = list.includes(config.defaultModel)
    ? [config.defaultModel, ...rest]
    : rest;
  // Allowlist admin: model di luar daftar tidak dikirim ke UI sama sekali.
  // Admin dikecualikan — dia pembuat aturan, bukan subjek; tanpa ini dialog
  // "Set model" milik admin sendiri hanya menampilkan model yang sudah
  // dia izinkan (self-lock).
  const allowed = c.get('user').isAdmin ? null : readAllowedModels(c.get('user').id);
  const visible = allowed ? sorted.filter((m) => allowed.includes(m)) : sorted;
  // Favorit disaring: hanya id yang masih tersedia.
  const available = new Set(visible);
  const reasoning: Record<string, ResolvedReasoning> = {};
  for (const m of visible) reasoning[m] = resolveReasoning(m) ?? UNKNOWN_REASONING;
  return c.json({
    models: visible,
    favorites: readFavorites(c.get('user').id).filter((f) => available.has(f)),
    reasoning,
  });
});

// Simpan model favorit user (menimpa seluruh daftar).
models.put('/favorites', async (c) => {
  const userId = c.get('user').id;
  const body = await c.req.json<{ favorites?: unknown }>().catch(() => null);
  const favs = body?.favorites;
  if (!Array.isArray(favs) || favs.some((m) => typeof m !== 'string')) {
    return c.json({ error: 'favorites harus array of string' }, 400);
  }
  const unique = [...new Set(favs as string[])].slice(0, MAX_FAVORITES);
  db.prepare('UPDATE users SET favorite_models = ? WHERE id = ?').run(
    JSON.stringify(unique),
    userId
  );
  return c.json({ favorites: unique });
});

export const usage = new Hono();
usage.use('*', requireAuth);

usage.get('/', (c) => {
  const userId = c.get('user').id;
  const check = checkQuota(userId);
  return c.json({
    spent: spentFor(userId),
    limits: limitsFor(userId),
    warnings: check.warnings,
    blocked: check.blocked,
  });
});

// Memori jangka panjang: status + toggle per user (default aktif via kolom 1).
usage.get('/memori', (c) => {
  const userId = c.get('user').id;
  const row = db
    .prepare('SELECT memory_enabled FROM users WHERE id = ?')
    .get(userId) as { memory_enabled: number } | undefined;
  return c.json({ enabled: (row?.memory_enabled ?? 1) === 1 });
});

usage.post('/memori/toggle', (c) => {
  const userId = c.get('user').id;
  const row = db
    .prepare('SELECT memory_enabled FROM users WHERE id = ?')
    .get(userId) as { memory_enabled: number } | undefined;
  const next = (row?.memory_enabled ?? 1) === 1 ? 0 : 1;
  db.prepare('UPDATE users SET memory_enabled = ? WHERE id = ?').run(next, userId);
  return c.json({ enabled: next === 1 });
});
