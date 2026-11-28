-- Fase 2+3: kuota uang + statistik pemakaian
-- Harga per JUTA token, USD. model = nama model asli dari respons (bisa hasil combo).
CREATE TABLE IF NOT EXISTS model_prices (
  model TEXT PRIMARY KEY,
  input_per_million REAL NOT NULL,
  output_per_million REAL NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Batas kuota per user per periode, USD.
CREATE TABLE IF NOT EXISTS quota_limits (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period TEXT NOT NULL CHECK (period IN ('daily', 'weekly', 'monthly')),
  limit_usd REAL NOT NULL,
  PRIMARY KEY (user_id, period)
);

-- Pemakaian harian per user per model (timezone Asia/Jakarta, dihitung aplikasi).
CREATE TABLE IF NOT EXISTS usage_daily (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,                  -- YYYY-MM-DD (Asia/Jakarta)
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, model)
);
CREATE INDEX IF NOT EXISTS idx_usage_daily_user ON usage_daily(user_id, day);
