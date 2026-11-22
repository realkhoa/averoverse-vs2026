import type { LeaderboardEntryRow, PlayerRow, SeasonRow } from '@averoverse/db';

/**
 * D1 queries.
 *
 * Deliberately handwritten SQL instead of an ORM: the schema is four tables,
 * the Worker bundle should stay small, and D1 bills per query, so every
 * statement here is visible and reviewable.
 */

export interface InsertPlayerInput {
  id: string;
  handle: string;
  handleNormalized: string;
  now: number;
}

/**
 * Insert a player. Returns `null` when the normalised handle is already taken,
 * which the caller resolves by appending a suffix — a retry, not an exception,
 * because two players picking "Khoa" is normal.
 */
export async function insertPlayer(
  db: D1Database,
  input: InsertPlayerInput,
): Promise<PlayerRow | null> {
  return db
    .prepare(
      `INSERT INTO players (id, handle, handle_normalized, auth_kind, created_at, last_seen_at, save_revision)
       VALUES (?, ?, ?, 'guest', ?, ?, 0)
       ON CONFLICT (handle_normalized) DO NOTHING
       RETURNING *`,
    )
    .bind(input.id, input.handle, input.handleNormalized, input.now, input.now)
    .first<PlayerRow>();
}

export async function findPlayerById(db: D1Database, id: string): Promise<PlayerRow | null> {
  return db.prepare('SELECT * FROM players WHERE id = ?').bind(id).first<PlayerRow>();
}

export async function touchPlayer(db: D1Database, id: string, now: number): Promise<void> {
  await db.prepare('UPDATE players SET last_seen_at = ? WHERE id = ?').bind(now, id).run();
}

export async function findActiveSeason(db: D1Database, now: number): Promise<SeasonRow | null> {
  return db
    .prepare(
      `SELECT * FROM seasons
       WHERE status = 'active' AND starts_at <= ? AND (ends_at IS NULL OR ends_at > ?)
       ORDER BY starts_at DESC
       LIMIT 1`,
    )
    .bind(now, now)
    .first<SeasonRow>();
}

export interface LeaderboardReadRow extends LeaderboardEntryRow {
  handle: string;
}

export async function listLeaderboard(
  db: D1Database,
  seasonId: string,
  limit: number,
): Promise<LeaderboardReadRow[]> {
  const { results } = await db
    .prepare(
      `SELECT e.season_id, e.player_id, e.score, e.updated_at, p.handle
       FROM leaderboard_entries e
       JOIN players p ON p.id = e.player_id
       WHERE e.season_id = ?
       ORDER BY e.score DESC, e.updated_at ASC
       LIMIT ?`,
    )
    .bind(seasonId, limit)
    .all<LeaderboardReadRow>();
  return results;
}

/** D1 ping used by the admin diagnostic surface. */
export async function pingDatabase(db: D1Database): Promise<number> {
  const row = await db.prepare('SELECT 1 AS ok').first<{ ok: number }>();
  return row?.ok ?? 0;
}
