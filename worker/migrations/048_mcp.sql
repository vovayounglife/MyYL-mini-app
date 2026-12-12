-- «Підключити свій ШІ» (MCP): особисті ключі й позначка, що запис внесено через ШІ
CREATE TABLE IF NOT EXISTS mcp_keys (hash TEXT PRIMARY KEY, tg_id TEXT NOT NULL, created TEXT, last_used TEXT, calls INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS mcp_keys_tg ON mcp_keys (tg_id);
ALTER TABLE reports ADD COLUMN via TEXT;
ALTER TABLE known ADD COLUMN via TEXT;
