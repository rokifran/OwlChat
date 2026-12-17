// Daftar provider API (OpenAI-compatible) + resolusi model id → provider.
// Model dari provider default (env) tanpa namespace; provider lain ber-prefix
// `<name>/`. Routing chat: cari provider yang namanya = segmen pertama id.
// API key disimpan terenkripsi (AES-256-GCM, kunci dari AUTH_SECRET).
import db from './db.js';
import { config } from './config.js';
import { decryptSecret, encryptSecret, isEncrypted } from './secretbox.js';
import { parseProviderModelReasoning, type ReasoningCapability } from './reasoning.js';

export interface Provider {
  id: number;
  name: string;
  base_url: string;
  api_key: string; // sudah didekripsi — hanya di memori server
  is_active: number;
}

// Enkripsikan semua key plaintext lama — dijalankan sekali saat start.
export function migrateProviderKeys(): void {
  const rows = db.prepare('SELECT id, api_key FROM providers').all() as {
    id: number;
    api_key: string;
  }[];
  const upd = db.prepare('UPDATE providers SET api_key = ? WHERE id = ?');
  for (const r of rows) {
    if (r.api_key && !isEncrypted(r.api_key)) {
      upd.run(encryptSecret(r.api_key), r.id);
    }
  }
}

export function listProviders(activeOnly = true): Provider[] {
  const rows = db
    .prepare(
      `SELECT id, name, base_url, api_key, is_active FROM providers
       ${activeOnly ? 'WHERE is_active = 1' : ''} ORDER BY id`
    )
    .all() as { id: number; name: string; base_url: string; api_key: string; is_active: number }[];
  return rows.map((r) => {
    const { value, ok } = decryptSecret(r.api_key);
    if (!ok) console.error(`[providers] API key "${r.name}" gagal didekripsi — AUTH_SECRET berubah?`);
    return { ...r, api_key: value };
  });
}

export interface ResolvedProvider {
  name: string;
  baseUrl: string;
  apiKey: string;
}

// Provider default = env (kompatibilitas mundur). Null kalau env tidak diisi —
// artinya deployment mengandalkan provider yang dikelola lewat dashboard saja.
export function defaultProvider(): ResolvedProvider | null {
  if (!config.routerBaseUrl) return null;
  return { name: '', baseUrl: config.routerBaseUrl, apiKey: config.routerApiKey };
}

export interface ResolvedModel {
  // Model yang dikirim ke provider (prefix namespace dibuang).
  upstreamModel: string;
  provider: ResolvedProvider | null;
}

// `<name>/...` → provider bernama itu; selain itu → provider default (env).
export function resolveModel(modelId: string): ResolvedModel {
  const slash = modelId.indexOf('/');
  if (slash > 0) {
    const ns = modelId.slice(0, slash).toLowerCase();
    for (const p of listProviders()) {
      if (p.name.toLowerCase() === ns) {
        return {
          upstreamModel: modelId.slice(slash + 1),
          provider: { name: p.name, baseUrl: p.base_url.replace(/\/+$/, ''), apiKey: p.api_key },
        };
      }
    }
  }
  return { upstreamModel: modelId, provider: defaultProvider() };
}

export interface ProviderModel {
  id: string;
  // undefined = provider tidak memberi metadata; objek = eksplisit (termasuk supported:false).
  reasoning?: ReasoningCapability;
}

// Ambil daftar model dari satu provider (endpoint /models OpenAI-compatible).
export async function fetchProviderModels(p: ResolvedProvider): Promise<ProviderModel[]> {
  const r = await fetch(`${p.baseUrl}/models`, {
    headers: p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {},
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = (await r.json()) as { data?: Record<string, unknown>[] };
  const out: ProviderModel[] = [];
  for (const m of d.data ?? []) {
    if (!m || typeof m.id !== 'string') continue;
    const reasoning = parseProviderModelReasoning(m);
    out.push(reasoning ? { id: m.id, reasoning } : { id: m.id });
  }
  return out;
}
