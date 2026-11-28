-- Fase 4: file upload milik user
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL,
  path TEXT NOT NULL,               -- relatif ke data/files/, TIDAK dari user
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_files_user ON files(user_id, id DESC);

-- Lampiran file pada pesan (hasil tool atau upload).
ALTER TABLE messages ADD COLUMN file_ids TEXT;  -- JSON array id files
