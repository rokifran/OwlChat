-- Config mesin pencari web untuk tool `pencarian_web` — dipilih & diisi dari
-- dashboard admin. Satu row (id=1). Key dienkripsi via secretbox (sama
-- dengan providers.api_key); kosong = fallback env SEARXNG_URL.
CREATE TABLE IF NOT EXISTS search_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  provider TEXT NOT NULL DEFAULT 'ddg',
  searxng_url TEXT NOT NULL DEFAULT '',
  brave_api_key TEXT NOT NULL DEFAULT '',
  exa_api_key TEXT NOT NULL DEFAULT '',
  tavily_api_key TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO search_config (id, provider) SELECT 1, 'ddg'
WHERE NOT EXISTS (SELECT 1 FROM search_config WHERE id = 1);
