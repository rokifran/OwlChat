// /api/admin/search — config mesin pencari web untuk tool `pencarian_web`
// (admin). Key tidak pernah dikembalikan utuh ke klien (cuma flag has_key).
// Setelah simpan, child MCP Python di-stop agar respawn dengan env baru.
import { Hono } from 'hono';
import db from '../lib/db.js';
import { encryptSecret } from '../lib/secretbox.js';
import { SEARCH_PROVIDERS } from '../lib/searchConfig.js';
import { callMcpTool, stopMcp } from '../lib/mcp.js';
import { requireAdmin, requireAuth } from './middleware.js';

export const searchConfigApi = new Hono();
searchConfigApi.use('*', requireAuth);
searchConfigApi.use('*', requireAdmin);

function row() {
  return db.prepare('SELECT * FROM search_config WHERE id = 1').get() as {
    provider: string;
    searxng_url: string;
    brave_api_key: string;
    exa_api_key: string;
    tavily_api_key: string;
  };
}

searchConfigApi.get('/', (c) => {
  const r = row();
  return c.json({
    provider: r.provider,
    searxngUrl: r.searxng_url,
    hasBrave: r.brave_api_key !== '',
    hasExa: r.exa_api_key !== '',
    hasTavily: r.tavily_api_key !== '',
  });
});

searchConfigApi.put('/', async (c) => {
  const body = await c.req
    .json<{
      provider?: string;
      searxngUrl?: string;
      braveApiKey?: string;
      exaApiKey?: string;
      tavilyApiKey?: string;
    }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Body tidak valid' }, 400);
  if (body.provider !== undefined) {
    if (!SEARCH_PROVIDERS.includes(body.provider as never)) {
      return c.json({ error: 'Provider tidak dikenal' }, 400);
    }
    db.prepare('UPDATE search_config SET provider = ?, updated_at = datetime(\'now\') WHERE id = 1').run(
      body.provider
    );
  }
  if (body.searxngUrl !== undefined) {
    const url = body.searxngUrl.trim().replace(/\/+$/, '');
    if (url && !/^https?:\/\//.test(url)) return c.json({ error: 'URL harus http(s)://' }, 400);
    db.prepare('UPDATE search_config SET searxng_url = ?, updated_at = datetime(\'now\') WHERE id = 1').run(url);
  }
  // Key kosong = tidak mengubah (pola sama dengan providers.ts).
  for (const [field, col] of [
    ['braveApiKey', 'brave_api_key'],
    ['exaApiKey', 'exa_api_key'],
    ['tavilyApiKey', 'tavily_api_key'],
  ] as const) {
    const v = body[field];
    if (v !== undefined && v.trim() !== '') {
      db.prepare(`UPDATE search_config SET ${col} = ?, updated_at = datetime('now') WHERE id = 1`).run(
        encryptSecret(v.trim())
      );
    }
  }
  // Config berubah → child Python lama (dengan env lama) dihentikan;
  // tool call berikutnya respawn dengan env baru.
  await stopMcp();
  return c.json({ ok: true });
});

// Uji konfigurasi: jalankan query kecil lewat tool bawaan (1 hasil, tanpa
// membaca sumber). Config lama sudah di-stop otomatis oleh PUT.
searchConfigApi.post('/test', async (c) => {
  try {
    const out = await callMcpTool('pencarian_web', { query: 'owlchat test', limit: 1, baca_sumber: false });
    return c.json({ ok: true, preview: out.slice(0, 300) });
  } catch (err) {
    return c.json({ ok: false, error: (err as Error).message }, 200);
  }
});
