// Sinkronisasi harga model dari OpenRouter (publik) ke tabel model_prices.
// Dipakai dua arah: tombol admin (timpa penuh) dan auto-sync saat server
// start (isi yang belum ada harga saja) — agar deploy baru langsung terharga.
import db from './db.js';
import { defaultProvider, fetchProviderModels, listProviders } from './providers.js';

export interface SyncResult {
  synced: { model: string; inputPerMillion: number; outputPerMillion: number }[];
  unmatched: string[];
  // Jumlah harga yatim yang dihapus (hanya sync tombol, semua provider terjangkau).
  removed?: number;
}

const OPENROUTER_MODELS = 'https://openrouter.ai/api/v1/models';

// Pencocokan id router → id OpenRouter:
// 1. Buang prefix namespace provider + wrapper router berulang.
// 2. Cocok persis (case-insensitive) ke id OpenRouter.
// 3. Kalau tidak ada, cocok akhiran: "glm-5.3-flash" → "z-ai/glm-5.3-flash"
//    (alias satu model yang sama di provider berbeda → harga sama).
function matchOpenRouter(
  orMap: Map<string, [number, number]>,
  routerId: string,
  strippable: Set<string>
): [number, number] | null {
  let s = routerId;
  for (;;) {
    const slash = s.indexOf('/');
    // Berhenti sebelum menyentuh segmen vendor OpenRouter (z-ai/, deepseek/, dst.):
    // hanya prefix wrapper yang aman dibuang — dikenali dari mapping.
    if (slash === -1) break;
    const head = s.slice(0, slash);
    if (strippable.has(head.toLowerCase())) s = s.slice(slash + 1);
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
// backend berbeda. Nama provider juga ikut strippable (dinamis).
const WRAPPER_PREFIXES = new Set(['cmc', 'openrouter', 'ocg']);

export async function syncPrices(overwrite: boolean): Promise<SyncResult> {
  // Semua model dari semua provider aktif, dengan namespace yang sama seperti /api/models.
  const def = defaultProvider();
  const providers = [
    ...(def ? [def] : []),
    ...listProviders().map((p) => ({
      name: p.name,
      baseUrl: p.base_url.replace(/\/+$/, ''),
      apiKey: p.api_key,
    })),
  ];
  const routerIds: string[] = [];
  const seen = new Set<string>();
  // Cleanup harga yatim hanya boleh jalan kalau SEMUA provider aktif berhasil
  // dijangkau — kalau ada yang gagal, harga "hilang" bisa jadi masih valid.
  let allProvidersFetched = providers.length > 0;
  for (const p of providers) {
    try {
      for (const id of await fetchProviderModels(p)) {
        const full = p.name ? `${p.name}/${id}` : id;
        if (!seen.has(full)) {
          seen.add(full);
          routerIds.push(full);
        }
      }
    } catch {
      allProvidersFetched = false; // Provider tak terjangkau → lewati.
    }
  }
  if (routerIds.length === 0) throw new Error('Tidak ada model dari provider manapun');

  // Namespace provider + wrapper dikenal = strippable saat mencocokkan.
  const strippable = new Set(WRAPPER_PREFIXES);
  for (const p of listProviders()) strippable.add(p.name.toLowerCase());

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
  for (const id of routerIds) {
    const hit = matchOpenRouter(orMap, id, strippable);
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

  // Harga yatim: key yang tidak lagi milik provider manapun. Dibersihkan hanya
  // lewat tombol (overwrite) DAN saat semua provider tadi terjangkau.
  if (overwrite && allProvidersFetched) {
    const all = new Set(routerIds);
    const stale = db
      .prepare('SELECT model FROM model_prices')
      .all()
      .map((r) => (r as { model: string }).model)
      .filter((m) => !all.has(m));
    const del = db.prepare('DELETE FROM model_prices WHERE model = ?');
    for (const m of stale) del.run(m);
    result.removed = stale.length;
  }
  return result;
}
