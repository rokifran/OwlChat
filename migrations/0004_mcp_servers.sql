-- Fase 6: MCP eksternal milik admin + toggle per user
CREATE TABLE IF NOT EXISTS mcp_servers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  command TEXT NOT NULL,             -- perintah stdio lengkap, mis. "uvx openflowkit==1.2.0"
  env_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_mcp (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mcp_server_id INTEGER NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, mcp_server_id)
);
