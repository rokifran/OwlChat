-- T27: remote MCP — header statis per server untuk transport HTTP/SSE.
-- (URL disimpan di kolom `command` yang sudah ada; tidak ada perubahan lain.)
ALTER TABLE mcp_servers ADD COLUMN headers_json TEXT NOT NULL DEFAULT '{}';
