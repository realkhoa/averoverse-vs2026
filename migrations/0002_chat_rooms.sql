-- Migration: Create persistent chat rooms table
CREATE TABLE IF NOT EXISTS chat_rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO chat_rooms (id, name, created_by) VALUES
  ('general', 'general', 'system'),
  ('averoverse-dev', 'averoverse-dev', 'system'),
  ('garden-ops', 'garden-ops', 'system');
