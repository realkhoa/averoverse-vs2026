-- 0001_init.sql — AveroVerse D1 baseline.
--
-- Design rule: D1 holds the durable, cross-player read model (identity,
-- seasons, leaderboard, audit, idempotency receipts). The per-player save is
-- NOT here; it lives in that player's PlayerFarm Durable Object so gameplay
-- writes never touch a metered D1 row.

CREATE TABLE IF NOT EXISTS players (
  id               TEXT PRIMARY KEY,
  handle           TEXT NOT NULL,
  handle_normalized TEXT NOT NULL,
  auth_kind        TEXT NOT NULL DEFAULT 'guest' CHECK (auth_kind IN ('guest', 'email')),
  created_at       INTEGER NOT NULL,
  last_seen_at     INTEGER NOT NULL,
  save_revision    INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS players_handle_normalized_idx
  ON players (handle_normalized);

CREATE INDEX IF NOT EXISTS players_last_seen_idx
  ON players (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS seasons (
  id         TEXT PRIMARY KEY,
  starts_at  INTEGER NOT NULL,
  ends_at    INTEGER,
  status     TEXT NOT NULL DEFAULT 'draft'
             CHECK (status IN ('draft', 'active', 'settling', 'closed'))
);

CREATE INDEX IF NOT EXISTS seasons_status_idx
  ON seasons (status, starts_at DESC);

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  season_id  TEXT NOT NULL,
  player_id  TEXT NOT NULL,
  score      INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, player_id),
  FOREIGN KEY (player_id) REFERENCES players (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS leaderboard_entries_rank_idx
  ON leaderboard_entries (season_id, score DESC, updated_at ASC);

-- Queue consumers are at-least-once; this table is the dedupe gate.
CREATE TABLE IF NOT EXISTS job_receipts (
  id           TEXT PRIMARY KEY,
  kind         TEXT NOT NULL,
  processed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS job_receipts_kind_idx
  ON job_receipts (kind, processed_at DESC);

CREATE TABLE IF NOT EXISTS audit_log (
  id         TEXT PRIMARY KEY,
  actor      TEXT,
  action     TEXT NOT NULL,
  target     TEXT,
  payload    TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS audit_log_created_idx
  ON audit_log (created_at DESC);

CREATE TABLE IF NOT EXISTS content_versions (
  key        TEXT PRIMARY KEY,
  version    INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
