-- Credential MCP per user: admin mendeklarasikan credential yang dibutuhkan
-- sebuah MCP server, user mengisi nilainya sendiri. Nilai disimpan plaintext
-- di SQLite (konsisten dengan env_json server) dan tidak pernah dikirim balik
-- ke browser setelah disimpan.
ALTER TABLE mcp_servers ADD COLUMN credentials_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE user_mcp ADD COLUMN env_json TEXT NOT NULL DEFAULT '{}';
