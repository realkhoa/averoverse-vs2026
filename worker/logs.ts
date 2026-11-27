import type { ServerLogItem } from '../shared/types';

/**
 * @file worker/logs.ts
 * @brief Global server-wide activity logging helpers backed by Cloudflare D1.
 */

export interface NewServerLog {
  /** Username or guest identifier performing the action. */
  actor: string;
  /** Subsystem category ('auth' | 'chat' | 'garden' | 'build' | 'stock' | 'console'). */
  category: string;
  /** Short action verb (e.g. 'LOGIN', 'CREATE_ROOM', 'GARDEN_ACTION'). */
  action: string;
  /** Human-readable description of what happened. */
  detail: string;
  /** Cloudflare edge datacenter IATA code. */
  colo: string;
}

/**
 * @brief Persists a global server activity log entry into D1 without throwing on transient errors.
 * @param db Cloudflare D1 database binding.
 * @param entry Log entry fields.
 */
export async function recordServerLog(db: D1Database, entry: NewServerLog): Promise<void> {
  try {
    await db
      .prepare(
        'INSERT INTO server_logs (actor, category, action, detail, colo, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
      )
      .bind(
        entry.actor.slice(0, 48),
        entry.category.slice(0, 24),
        entry.action.slice(0, 32),
        entry.detail.slice(0, 240),
        entry.colo.slice(0, 12),
        new Date().toISOString(),
      )
      .run();
  } catch {
    // Non-blocking audit logging
  }
}

/**
 * @brief Retrieves the most recent global server activity logs across all users.
 * @param db Cloudflare D1 database binding.
 * @param limit Maximum number of log rows to return (default 80).
 * @return Promise resolving to an array of ServerLogItem ordered newest-first.
 */
export async function getRecentServerLogs(db: D1Database, limit = 80): Promise<ServerLogItem[]> {
  try {
    const result = await db
      .prepare(
        'SELECT id, actor, category, action, detail, colo, created_at FROM server_logs ORDER BY id DESC LIMIT ?1',
      )
      .bind(limit)
      .all<{
        id: number;
        actor: string;
        category: string;
        action: string;
        detail: string;
        colo: string;
        created_at: string;
      }>();

    return (result.results ?? []).map((r) => ({
      id: r.id,
      actor: r.actor,
      category: r.category,
      action: r.action,
      detail: r.detail,
      colo: r.colo,
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}
