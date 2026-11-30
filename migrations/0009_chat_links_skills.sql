-- Lampiran tautan per pesan + skill yang dipin ke percakapan (dari menu + di chat).
ALTER TABLE messages ADD COLUMN link TEXT;

CREATE TABLE IF NOT EXISTS chat_skills (
  chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (chat_id, skill_id)
);
