// Kemampuan reasoning per model: parsing metadata provider, cache katalog
// (models.dev / OpenRouter), override admin, dan resolusi efektif.
import db from './db.js';

export const EFFORT_ORDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
const KNOWN_EFFORTS = new Map<string, number>(EFFORT_ORDER.map((v, i) => [v, i]));
const SOURCE_PRIORITY = ['provider', 'models.dev', 'openrouter'] as const;

export type ReasoningSource = (typeof SOURCE_PRIORITY)[number];

export interface ReasoningCapability {
  supported: boolean;
  efforts: string[];
  defaultEffort: string | null;
}

export interface ResolvedReasoning extends ReasoningCapability {
  source: ReasoningSource | 'override' | 'unknown';
}

export const UNKNOWN_REASONING: ResolvedReasoning = {
  supported: false,
  efforts: [],
  defaultEffort: null,
  source: 'unknown',
};

// Urutan level standar dulu (none → max), nilai kustom admin alfabetis sesudahnya.
export function normalizeEfforts(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Map<string, number>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const v = item.trim().toLowerCase();
    if (!v || unique.has(v)) continue;
    unique.set(v, unique.size);
  }
  const maxRank = EFFORT_ORDER.length;
  return [...unique.entries()]
    .map(([v, i]) => ({ v, i, rank: KNOWN_EFFORTS.get(v) ?? maxRank }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      // Level kustom di luar daftar standar: urutan alfabetis.
      return a.rank === maxRank ? a.v.localeCompare(b.v) : a.i - b.i;
    })
    .map((x) => x.v);
}

function parseCapabilityObject(raw: unknown): ReasoningCapability | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;

  // Bentuk models.dev v2 / OpenCode: { supported, effort: [...] }.
  if (typeof o.supported === 'boolean') {
    const efforts = normalizeEfforts(o.effort ?? o.efforts);
    const defRaw = typeof o.default_effort === 'string' ? o.default_effort : null;
    const defaultEffort = defRaw ? defRaw.trim().toLowerCase() : null;
    return {
      supported: o.supported,
      efforts: o.supported ? efforts : [],
      defaultEffort:
        o.supported && defaultEffort && efforts.includes(defaultEffort) ? defaultEffort : null,
    };
  }

  // Bentuk OpenRouter: { supported_efforts, default_effort, mandatory }.
  const hasReasoningFields =
    Array.isArray(o.supported_efforts) ||
    typeof o.default_effort === 'string' ||
    typeof o.mandatory === 'boolean';
  if (hasReasoningFields) {
    const efforts = normalizeEfforts(o.supported_efforts);
    const defRaw = typeof o.default_effort === 'string' ? o.default_effort : null;
    const defaultEffort = defRaw ? defRaw.trim().toLowerCase() : null;
    return {
      supported: true,
      efforts,
      defaultEffort: defaultEffort && efforts.includes(defaultEffort) ? defaultEffort : null,
    };
  }
  return null;
}

// Parse satu entry model mentah dari GET /models. undefined = provider tidak
// memberi metadata sama sekali (berbeda dari { supported: false } yang eksplisit).
export function parseProviderModelReasoning(raw: unknown): ReasoningCapability | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const m = raw as Record<string, unknown>;

  // Native provider (OpenCode memakai skema models.dev v2).
  const caps = m.capabilities;
  if (caps && typeof caps === 'object' && !Array.isArray(caps) && 'reasoning' in caps) {
    const parsed = parseCapabilityObject(caps.reasoning);
    if (parsed) return parsed;
  }

  // OpenRouter: objek `reasoning` di entry model.
  const parsedOr = parseCapabilityObject(m.reasoning);
  if (parsedOr) return parsedOr;
  if (
    Array.isArray(m.supported_parameters) &&
    m.supported_parameters.includes('reasoning')
  ) {
    return { supported: true, efforts: [], defaultEffort: null };
  }
  return undefined;
}

export function parseOverrideEfforts(raw: unknown): { ok: true; efforts: string[] } | { ok: false; error: string } {
  if (raw == null) return { ok: true, efforts: [] };
  if (!Array.isArray(raw)) return { ok: false, error: 'efforts harus array string' };
  if (raw.length > 20) return { ok: false, error: 'Maksimal 20 level effort' };
  const values: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') return { ok: false, error: 'efforts harus array string' };
    const v = item.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(v)) {
      return { ok: false, error: `Effort "${item}" tidak valid` };
    }
    if (!values.includes(v)) values.push(v);
  }
  return { ok: true, efforts: normalizeEfforts(values) };
}

export function sanitizeOverrideInput(
  input: { supported?: unknown; efforts?: unknown; defaultEffort?: unknown }
): { ok: true; cap: ReasoningCapability } | { ok: false; error: string } {
  if (typeof input.supported !== 'boolean') {
    return { ok: false, error: 'supported wajib boolean' };
  }
  if (!input.supported) {
    return { ok: true, cap: { supported: false, efforts: [], defaultEffort: null } };
  }
  const parsed = parseOverrideEfforts(input.efforts);
  if (!parsed.ok) return parsed;
  const efforts = parsed.efforts;
  let defaultEffort: string | null = null;
  if (typeof input.defaultEffort === 'string' && input.defaultEffort.trim() !== '') {
    const d = input.defaultEffort.trim().toLowerCase();
    if (!efforts.includes(d)) {
      return { ok: false, error: 'defaultEffort harus salah satu efforts' };
    }
    defaultEffort = d;
  } else if (input.defaultEffort != null && input.defaultEffort !== '') {
    return { ok: false, error: 'defaultEffort tidak valid' };
  }
  return { ok: true, cap: { supported: true, efforts, defaultEffort } };
}

interface CapRow {
  supported: number;
  efforts: string;
  default_effort: string | null;
}

function parseStoredEfforts(raw: string): string[] {
  try {
    return normalizeEfforts(JSON.parse(raw));
  } catch {
    return [];
  }
}

function rowToCapability(row: CapRow, source: ResolvedReasoning['source']): ResolvedReasoning {
  const supported = row.supported === 1;
  return {
    supported,
    efforts: supported ? parseStoredEfforts(row.efforts) : [],
    defaultEffort: supported ? row.default_effort : null,
    source,
  };
}

export function storeCatalogReasoning(
  model: string,
  cap: ReasoningCapability,
  source: ReasoningSource
): void {
  db.prepare(
    `INSERT INTO model_reasoning (model, source, supported, efforts, default_effort, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(model, source) DO UPDATE SET
       supported = excluded.supported,
       efforts = excluded.efforts,
       default_effort = excluded.default_effort,
       updated_at = datetime('now')`
  ).run(model, source, cap.supported ? 1 : 0, JSON.stringify(cap.efforts), cap.defaultEffort);
}

// Ganti metadata native satu provider (entry tanpa metadata native menghapus
// cache lama source='provider' — katalog eksternal tetap tersimpan terpisah).
export function replaceProviderReasoning(
  entries: { model: string; cap: ReasoningCapability | undefined }[]
): void {
  const upsert = db.prepare(
    `INSERT INTO model_reasoning (model, source, supported, efforts, default_effort, updated_at)
     VALUES (?, 'provider', ?, ?, ?, datetime('now'))
     ON CONFLICT(model, source) DO UPDATE SET
       supported = excluded.supported,
       efforts = excluded.efforts,
       default_effort = excluded.default_effort,
       updated_at = datetime('now')`
  );
  const del = db.prepare("DELETE FROM model_reasoning WHERE model = ? AND source = 'provider'");
  db.transaction(() => {
    for (const e of entries) {
      if (e.cap) {
        upsert.run(e.model, e.cap.supported ? 1 : 0, JSON.stringify(e.cap.efforts), e.cap.defaultEffort);
      } else {
        del.run(e.model);
      }
    }
  })();
}

export function getCatalogReasoning(model: string): ResolvedReasoning | null {
  const rows = db
    .prepare('SELECT source, supported, efforts, default_effort FROM model_reasoning WHERE model = ?')
    .all(model) as (CapRow & { source: string })[];
  if (rows.length === 0) return null;
  const rank = new Map(SOURCE_PRIORITY.map((s, i) => [s, i]));
  rows.sort((a, b) => (rank.get(a.source as ReasoningSource) ?? 99) - (rank.get(b.source as ReasoningSource) ?? 99));
  const top = rows[0]!;
  return rowToCapability(top, top.source as ReasoningSource);
}

export function getReasoningOverride(model: string): ResolvedReasoning | null {
  const row = db
    .prepare('SELECT supported, efforts, default_effort FROM model_reasoning_overrides WHERE model = ?')
    .get(model) as CapRow | undefined;
  return row ? rowToCapability(row, 'override') : null;
}

export function resolveReasoning(model: string): ResolvedReasoning | null {
  return getReasoningOverride(model) ?? getCatalogReasoning(model);
}

export interface ReasoningOverride extends ReasoningCapability {
  model: string;
  updatedAt: string;
}

export function listReasoningOverrides(): ReasoningOverride[] {
  const rows = db
    .prepare(
      'SELECT model, supported, efforts, default_effort, updated_at FROM model_reasoning_overrides ORDER BY model'
    )
    .all() as (CapRow & { model: string; updated_at: string })[];
  return rows.map((r) => {
    const cap = rowToCapability(r, 'override');
    return {
      model: r.model,
      supported: cap.supported,
      efforts: cap.efforts,
      defaultEffort: cap.defaultEffort,
      updatedAt: r.updated_at,
    };
  });
}

export function setReasoningOverride(model: string, cap: ReasoningCapability): void {
  db.prepare(
    `INSERT INTO model_reasoning_overrides (model, supported, efforts, default_effort, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(model) DO UPDATE SET
       supported = excluded.supported,
       efforts = excluded.efforts,
       default_effort = excluded.default_effort,
       updated_at = datetime('now')`
  ).run(model, cap.supported ? 1 : 0, JSON.stringify(cap.efforts), cap.defaultEffort);
}

export function deleteReasoningOverride(model: string): void {
  db.prepare('DELETE FROM model_reasoning_overrides WHERE model = ?').run(model);
}

export function deleteReasoningForProviderPrefix(prefix: string): number {
  const like = `${prefix}/%`;
  let removed = 0;
  db.transaction(() => {
    removed += db.prepare('DELETE FROM model_reasoning WHERE model LIKE ?').run(like).changes;
    removed += db.prepare('DELETE FROM model_reasoning_overrides WHERE model LIKE ?').run(like).changes;
  })();
  return removed;
}

export function pruneCatalogReasoning(keep: Set<string>): number {
  const rows = db.prepare('SELECT DISTINCT model FROM model_reasoning').all() as { model: string }[];
  const del = db.prepare('DELETE FROM model_reasoning WHERE model = ?');
  let removed = 0;
  db.transaction(() => {
    for (const r of rows) {
      if (!keep.has(r.model)) {
        del.run(r.model);
        removed++;
      }
    }
  })();
  return removed;
}

// ---- Katalog models.dev v2 (provider-section, cache memori 10 menit) ----
interface ModelsDevProvider {
  id?: string;
  models?: Record<string, unknown>;
}

interface MdCacheEntry {
  at: number;
  data: ModelsDevProvider | null;
  pending?: Promise<ModelsDevProvider | null>;
}

const MD_TTL_MS = 10 * 60 * 1000;
const mdCache = new Map<string, MdCacheEntry>();

export function modelsDevProviderId(p: { name: string; baseUrl: string }): string | null {
  const name = p.name.trim().toLowerCase();
  try {
    const u = new URL(p.baseUrl);
    const host = u.hostname.toLowerCase();
    if (host.endsWith('opencode.ai')) {
      return u.pathname.includes('/go/') ? 'opencode-go' : 'opencode';
    }
    if (host.endsWith('commandcode.ai')) return 'commandcode';
  } catch {
    /* baseUrl tidak valid — fallback nama provider */
  }
  return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(name) ? name : null;
}

export function clearModelsDevCache(): void {
  mdCache.clear();
}

export async function fetchModelsDevProvider(id: string): Promise<ModelsDevProvider | null> {
  const hit = mdCache.get(id);
  if (hit?.pending) return hit.pending;
  if (hit && Date.now() - hit.at < MD_TTL_MS) return hit.data;

  const pending = (async () => {
    try {
      const r = await fetch(
        `https://models.dev/experimental/v2.0/providers/${encodeURIComponent(id)}.json`,
        { signal: AbortSignal.timeout(10_000) }
      );
      if (!r.ok) return null;
      const d = (await r.json()) as ModelsDevProvider;
      return d && typeof d === 'object' && d.models && typeof d.models === 'object' ? d : null;
    } catch {
      return null;
    }
  })();
  mdCache.set(id, { at: hit?.at ?? Date.now(), data: hit?.data ?? null, pending });
  const data = await pending;
  mdCache.set(id, { at: Date.now(), data });
  return data;
}

export async function cacheModelsDevReasoningForProvider(
  p: { name: string; baseUrl: string },
  entries: { id: string; reasoning?: ReasoningCapability }[]
): Promise<number> {
  const pendingModels = entries.filter((e) => e.reasoning === undefined);
  if (pendingModels.length === 0) return 0;
  const id = modelsDevProviderId(p);
  if (!id) return 0;
  const data = await fetchModelsDevProvider(id);
  if (!data?.models) return 0;

  const byLower = new Map<string, unknown>();
  for (const [k, v] of Object.entries(data.models)) byLower.set(k.toLowerCase(), v);

  let count = 0;
  for (const e of pendingModels) {
    const cap = parseProviderModelReasoning(byLower.get(e.id.toLowerCase()));
    if (!cap) continue;
    storeCatalogReasoning(p.name ? `${p.name}/${e.id}` : e.id, cap, 'models.dev');
    count++;
  }
  return count;
}
