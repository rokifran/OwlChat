-- Provider API OpenAI-compatible: endpoint + key dikelola admin, bisa banyak.
-- Env ROUTER_BASE_URL/ROUTER_API_KEY lama di-seed sebagai provider "default"
-- saat tabel kosong (kompatibilitas mundur, lihat src/index.ts).
CREATE TABLE IF NOT EXISTS providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,            -- label + namespace id model (mis. openai)
  base_url TEXT NOT NULL,               -- https://host/v1 (tanpa /chat/completions)
  api_key TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
