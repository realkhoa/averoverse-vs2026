-- Migration: Shared world clock and per-player garden states for visiting neighbors
CREATE TABLE IF NOT EXISTS garden_world (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  anchor_ms INTEGER NOT NULL,
  cycle_offset INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO garden_world (id, anchor_ms, cycle_offset)
VALUES (1, strftime('%s', 'now') * 1000, 0);

CREATE TABLE IF NOT EXISTS garden_states (
  owner_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  state_json TEXT NOT NULL,
  last_world_cycle INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
