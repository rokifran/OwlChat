// Kuota uang: pencatatan usage, agregat hari/minggu/bulan (Asia/Jakarta),
// dan cek batas. Biaya = token x harga model (tabel model_prices), disebut
// "estimasi biaya" karena provider tidak melaporkan biaya.
import db from './db.js';

export interface Usage {
  prompt_tokens?: number;
  completion_tokens?: number;
}

export interface QuotaCheck {
  ok: boolean;
  // periode yang mencapai >=100%
  blocked: string[];
  // periode yang mencapai >=80%
  warnings: { period: string; pct: number }[];
  spent: Record<string, number>;
  limits: Record<string, number>;
}

export function jakartaDate(d: Date = new Date()): string {
  // en-CA menghasilkan YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function dateFromKey(key: string): Date {
  return new Date(`${key}T00:00:00Z`);
}

// Senin sebagai awal minggu, zona Asia/Jakarta.
export function jakartaWeekStart(d: Date = new Date()): string {
  const day = jakartaDate(d);
  const dt = dateFromKey(day);
  const dow = (dt.getUTCDay() + 6) % 7; // 0 = Senin
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

export function jakartaMonth(d: Date = new Date()): string {
  return jakartaDate(d).slice(0, 7);
}

export interface ModelPrice {
  input_per_million: number;
  output_per_million: number;
}

export function getPrice(model: string): ModelPrice {
  const row = db.prepare('SELECT input_per_million, output_per_million FROM model_prices WHERE model = ?').get(
    model
  ) as ModelPrice | undefined;
  return row ?? { input_per_million: 0, output_per_million: 0 };
}

export function computeCost(model: string, usage: Usage): number {
  const price = getPrice(model);
  const inTok = usage.prompt_tokens ?? 0;
  const outTok = usage.completion_tokens ?? 0;
  return (inTok / 1_000_000) * price.input_per_million + (outTok / 1_000_000) * price.output_per_million;
}

// Catat pemakaian; model = nama model asli dari respons.
export function recordUsage(userId: number, model: string, usage: Usage): number {
  const inTok = usage.prompt_tokens ?? 0;
  const outTok = usage.completion_tokens ?? 0;
  const cost = computeCost(model, usage);
  const day = jakartaDate();
  db.prepare(
    `INSERT INTO usage_daily (user_id, day, model, prompt_tokens, completion_tokens, cost_usd)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, day, model) DO UPDATE SET
       prompt_tokens = prompt_tokens + excluded.prompt_tokens,
       completion_tokens = completion_tokens + excluded.completion_tokens,
       cost_usd = cost_usd + excluded.cost_usd`
  ).run(userId, day, model, inTok, outTok, cost);
  return cost;
}

// Total biaya per periode (kunci periode: daily=YYYY-MM-DD, weekly=tanggal senin, monthly=YYYY-MM).
export function spentFor(userId: number): Record<string, number> {
  const today = jakartaDate();
  const week = jakartaWeekStart();
  const month = jakartaMonth();
  const row = db
    .prepare(
      `SELECT
        SUM(CASE WHEN day = ? THEN cost_usd ELSE 0 END) AS daily,
        SUM(CASE WHEN day >= ? AND day <= ? THEN cost_usd ELSE 0 END) AS weekly,
        SUM(CASE WHEN substr(day, 1, 7) = ? THEN cost_usd ELSE 0 END) AS monthly
      FROM usage_daily WHERE user_id = ?`
    )
    .get(today, week, today, month, userId) as
    | { daily: number | null; weekly: number | null; monthly: number | null }
    | undefined;
  if (!row) return { daily: 0, weekly: 0, monthly: 0 };
  return {
    daily: row.daily ?? 0,
    weekly: row.weekly ?? 0,
    monthly: row.monthly ?? 0,
  };
}

export function limitsFor(userId: number): Record<string, number> {
  const rows = db
    .prepare('SELECT period, limit_usd FROM quota_limits WHERE user_id = ?')
    .all(userId) as { period: string; limit_usd: number }[];
  const out: Record<string, number> = {};
  for (const r of rows) out[r.period] = r.limit_usd;
  return out;
}

// Cek kuota sebelum request dikirim. >=100% → tolak; >=80% → peringatan.
export function checkQuota(userId: number): QuotaCheck {
  const spent = spentFor(userId);
  const limits = limitsFor(userId);
  const blocked: string[] = [];
  const warnings: { period: string; pct: number }[] = [];
  for (const period of ['daily', 'weekly', 'monthly'] as const) {
    const limit = limits[period];
    if (!limit || limit <= 0) continue;
    const pct = ((spent[period] ?? 0) / limit) * 100;
    if (pct >= 100) blocked.push(period);
    else if (pct >= 80) warnings.push({ period, pct });
  }
  return { ok: blocked.length === 0, blocked, warnings, spent, limits };
}
