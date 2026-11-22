import { LIMITS } from '@averoverse/config';
import type { Leaderboard } from '@averoverse/protocol';
import { Hono } from 'hono';
import { findActiveSeason, listLeaderboard } from '../db/queries';
import type { AppBindings } from '../types';

/**
 * Public leaderboard.
 *
 * Reads from D1, not from a Durable Object: the leaderboard is a cross-player
 * read model, it is allowed to be a few seconds stale, and it must not cost a
 * DO request per view. Before the first season exists the endpoint still
 * answers with an empty board instead of a 404 — a UI that renders "no scores
 * yet" beats an error state on day zero.
 */
export const leaderboardRoutes = new Hono<AppBindings>().get('/api/leaderboard', async (c) => {
  const now = Date.now();
  const season = await findActiveSeason(c.env.DB, now);

  if (!season) {
    const empty: Leaderboard = { seasonId: 'pre-season', entries: [], updatedAt: now };
    c.header('cache-control', 'public, max-age=10');
    return c.json(empty);
  }

  const rows = await listLeaderboard(c.env.DB, season.id, LIMITS.leaderboardPageSize);
  const body: Leaderboard = {
    seasonId: season.id,
    entries: rows.map((row, index) => ({
      rank: index + 1,
      playerId: row.player_id,
      handle: row.handle,
      score: row.score,
    })),
    updatedAt: now,
  };

  c.header('cache-control', `public, max-age=${LIMITS.leaderboardCacheSeconds}`);
  return c.json(body);
});
