/**
 * Row shapes for D1.
 *
 * These are the *read model*: durable data that outlives a single Durable
 * Object or a single day of play. The authoritative per-player save does not
 * live here — it lives in that player's `PlayerFarm` Durable Object, because a
 * save is written on every interaction and D1 row writes are metered.
 */

export interface PlayerRow {
  id: string;
  handle: string;
  handle_normalized: string;
  auth_kind: 'guest' | 'email';
  created_at: number;
  last_seen_at: number;
  save_revision: number;
}

export interface SeasonRow {
  id: string;
  starts_at: number;
  ends_at: number | null;
  status: 'draft' | 'active' | 'settling' | 'closed';
}

export interface LeaderboardEntryRow {
  season_id: string;
  player_id: string;
  score: number;
  updated_at: number;
}

export interface JobReceiptRow {
  id: string;
  kind: string;
  processed_at: number;
}

export interface AuditLogRow {
  id: string;
  actor: string | null;
  action: string;
  target: string | null;
  payload: string | null;
  created_at: number;
}

export interface ContentVersionRow {
  key: string;
  version: number;
  updated_at: number;
}
