-- T10 #5: umpan balik 👍👎 per pesan asisten. Additive — MINOR saat rilis.
CREATE TABLE IF NOT EXISTS message_feedback (
  message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  value TEXT NOT NULL CHECK (value IN ('up', 'down')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
