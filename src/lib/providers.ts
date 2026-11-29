// Daftar provider API (OpenAI-compatible) + resolusi model id → provider.
// Model dari provider default (env) tanpa namespace; provider lain ber-prefix
// `<name>/`. Routing chat: cari provider yang namanya = segmen pertama id.
import db from './db.js';
import { config } from './config.js';

export interface Provider {
  id: number;
  name: string;
  base_url: string;
  api_key: string;
  is_active: number;
}

export function listProviders(activeOnly = true): Provider[] {
  const rows = db
    .prepare(
      `SELECT id, name, base_url, api_key, is_active FROM providers
       ${activeOnly ? 'WHERE is_active = 1' : ''} ORDER BY id`
    )
    .all() as Provider[];
  return rows;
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

// Ambil daftar model dari satu provider (endpoint /models OpenAI-compatible).
export async function fetchProviderModels(p: ResolvedProvider): Promise<string[]> {
  const r = await fetch(`${p.baseUrl}/models`, {
    headers: p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {},
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = (await r.json()) as { data?: { id: string }[] };
  return (d.data ?? []).map((m) => m.id);
}
