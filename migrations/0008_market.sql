-- Migration: Dynamic server-wide Market pricing, floor streak tracking, and per-cycle history
CREATE TABLE IF NOT EXISTS market_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_settled_cycle INTEGER NOT NULL DEFAULT 1,
  baseline_ema_qty REAL NOT NULL DEFAULT 10,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO market_meta (id, last_settled_cycle, baseline_ema_qty)
VALUES (1, 1, 10);

CREATE TABLE IF NOT EXISTS market_items (
  item_id TEXT PRIMARY KEY,
  item_name TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('garden', 'world')),
  unit TEXT NOT NULL,
  base_price_vnd REAL NOT NULL,
  multiplier REAL NOT NULL DEFAULT 1.0,
  floor_streak INTEGER NOT NULL DEFAULT 0,
  sold_current_cycle REAL NOT NULL DEFAULT 0,
  bought_current_cycle REAL NOT NULL DEFAULT 0,
  last_sold_qty REAL NOT NULL DEFAULT 0,
  last_bought_qty REAL NOT NULL DEFAULT 0,
  updated_cycle INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS market_history (
  cycle INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  sold_qty REAL NOT NULL DEFAULT 0,
  bought_qty REAL NOT NULL DEFAULT 0,
  baseline_avg REAL NOT NULL DEFAULT 0,
  multiplier REAL NOT NULL DEFAULT 1.0,
  sell_price_vnd REAL NOT NULL,
  buy_price_vnd REAL NOT NULL,
  floor_streak INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (cycle, item_id)
);

CREATE INDEX IF NOT EXISTS idx_market_history_item_cycle
  ON market_history (item_id, cycle DESC);
