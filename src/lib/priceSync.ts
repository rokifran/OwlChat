// Sinkronisasi harga model dari OpenRouter (publik) ke tabel model_prices.
// Dipakai dua arah: tombol admin (timpa penuh) dan auto-sync saat server
// start (isi yang belum ada harga saja) — agar deploy baru langsung terharga.
import db from './db.js';
import { config } from './config.js';

export interface SyncResult {
  synced: { model: string; inputPerMillion: number; outputPerMillion: number }[];
  unmatched: string[];
}

const OPENROUTER_MODELS = 'https://openrouter.ai/api/v1/models';

// Pencocokan id router → id OpenRouter:
// 1. Buang prefix wrapper router (cmc/, openrouter/, ocg/, dst.) berulang.
// 2. Cocok persis (case-insensitive) ke id OpenRouter.
// 3. Kalau tidak ada, cocok akhiran: "glm-5.3-flash" → "z-ai/glm-5.3-flash"
//    (alias satu model yang sama di provider berbeda → harga sama).
function matchOpenRouter(orMap: Map<string, [number, number]>, routerId: string): [number, number] | null {
  let s = routerId;
  for (;;) {
    const slash = s.indexOf('/');
    // Berhenti sebelum menyentuh segmen vendor OpenRouter (z-ai/, deepseek/, dst.):
    // hanya prefix wrapper yang aman dibuang — dikenali dari mapping.
    if (slash === -1) break;
    const head = s.slice(0, slash);
    if (WRAPPER_PREFIXES.has(head)) s = s.slice(slash + 1);
    else break;
  }
  const lower = s.toLowerCase();
  const direct = orMap.get(lower);
  if (direct) return direct;
  for (const [id, price] of orMap) {
    if (id.endsWith('/' + lower)) return price;
  }
  return null;
}

// Prefix wrapper yang dikenal — alias router untuk model yang sama di
// backend berbeda. Ditambah sesuai kebutuhan; suffix-match menutup sisanya.
const WRAPPER_PREFIXES = new Set(['cmc', 'openrouter', 'ocg']);

export async function syncPrices(overwrite: boolean): Promise<SyncResult> {
  let routerIds: string[];
  try {
    const r = await fetch(`${config.routerBaseUrl}/models`, {
      headers: { Authorization: `Bearer ${config.routerApiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    const d = (await r.json()) as { data?: { id: string }[] };
    routerIds = (d.data ?? []).map((m) => m.id);
  } catch {
    throw new Error('Gagal mengambil daftar model dari router');
  }

  let orModels: { id: string; pricing?: { prompt?: string; completion?: string } }[] = [];
  try {
    const r = await fetch(OPENROUTER_MODELS, { signal: AbortSignal.timeout(10_000) });
    const d = (await r.json()) as { data?: typeof orModels };
    orModels = d.data ?? [];
  } catch {
    throw new Error('Gagal mengambil harga dari OpenRouter');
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
  const insertOnly = db.prepare(
    'INSERT OR IGNORE INTO model_prices (model, input_per_million, output_per_million) VALUES (?, ?, ?)'
  );

  const result: SyncResult = { synced: [], unmatched: [] };
  const seen = new Set<string>();
  for (const id of routerIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const hit = matchOpenRouter(orMap, id);
    if (!hit) {
      result.unmatched.push(id);
      continue;
    }
    const [inUsd, outUsd] = hit;
    if (overwrite) {
      upsert.run(id, inUsd, outUsd);
    } else {
      // Auto-start: jangan sentuh harga yang sudah ada (bisa jadi diset manual).
      insertOnly.run(id, inUsd, outUsd);
    }
    result.synced.push({ model: id, inputPerMillion: inUsd, outputPerMillion: outUsd });
  }
  return result;
}
