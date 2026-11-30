-- Skill: paket instruksi ala Claude Skills yang dipasang admin lewat dashboard,
-- bisa dipakai semua user (toggle per user, default aktif — opt-out).
CREATE TABLE IF NOT EXISTS skills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,         -- nama slug, dari frontmatter atau nama file
  description TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,             -- isi markdown setelah frontmatter, disuntik ke system prompt
  enabled INTEGER NOT NULL DEFAULT 1,-- master switch admin (mati = hilang dari semua user)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_skills (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, skill_id)
);
