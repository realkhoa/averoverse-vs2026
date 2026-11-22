/**
 * Analytics Engine.
 *
 * Gameplay telemetry is a write-only firehose: one data point per interesting
 * action, queried later with SQL for balance and economy dashboards. It is the
 * only place a 3D idle game should send per-action events — not D1 (row writes
 * are billed and the table would grow unboundedly), not logs (too coarse).
 *
 * `indexes` is the sampling key; keep it low-cardinality (event name), never a
 * player id, or the sampling becomes useless.
 */
export interface GameplayEvent {
  name: string;
  playerId?: string | null;
  value?: number;
  /** Low-cardinality dimension used for sampling and grouping. */
  dimension?: string;
}

export function isAnalyticsBound(env: Env): boolean {
  return Boolean(env.GAME_EVENTS);
}

/** Returns false when telemetry is unavailable; gameplay must never fail for it. */
export function writeGameplayEvent(env: Env, event: GameplayEvent): boolean {
  if (!env.GAME_EVENTS) return false;
  try {
    env.GAME_EVENTS.writeDataPoint({
      blobs: [event.name, event.playerId ?? '', event.dimension ?? ''],
      doubles: [event.value ?? 0],
      indexes: [event.dimension ?? event.name],
    });
    return true;
  } catch {
    return false;
  }
}
