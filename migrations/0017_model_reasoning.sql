-- Kemampuan reasoning per model: cache hasil provider/katalog + override admin.
-- Additive — MINOR saat rilis.
CREATE TABLE IF NOT EXISTS model_reasoning (
  model TEXT NOT NULL,                  -- full router id: <provider>/<upstream> atau model default env
  source TEXT NOT NULL,                 -- provider | models.dev | openrouter
  supported INTEGER NOT NULL,
  efforts TEXT NOT NULL DEFAULT '[]',   -- JSON array string, sudah diurutkan
  default_effort TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (model, source)
);

CREATE TABLE IF NOT EXISTS model_reasoning_overrides (
  model TEXT PRIMARY KEY,               -- full router id
  supported INTEGER NOT NULL,
  efforts TEXT NOT NULL DEFAULT '[]',
  default_effort TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
