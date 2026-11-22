/**
 * Analytics Engine writer for the background Worker.
 *
 * Same shape as the API-side writer, but here it is fed by queue batches and
 * cron runs rather than by request handlers. `indexes` stays low-cardinality on
 * purpose: Analytics Engine samples on that key, so a player id there would make
 * every rollup meaningless.
 */
export interface AnalyticsEvent {
  name: string;
  playerId?: string | null;
  value?: number;
  dimension?: string;
}

export function writeAnalyticsEvent(env: Env, event: AnalyticsEvent): boolean {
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
