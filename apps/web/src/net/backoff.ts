/**
 * Reconnect backoff.
 *
 * Exponential with a hard ceiling and jitter. Jitter matters more than the
 * ceiling: when a Worker is redeployed every client is disconnected at the same
 * instant, and synchronised reconnects are how a small rollout becomes a
 * thundering herd. Pure and injectable so it can be tested without timers.
 */
export const BASE_DELAY_MS = 1_000;
export const MAX_DELAY_MS = 30_000;
export const JITTER_RATIO = 0.2;

export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const exponential = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** safeAttempt);
  const jitter = exponential * JITTER_RATIO * (random() * 2 - 1);
  return Math.round(Math.min(MAX_DELAY_MS, Math.max(BASE_DELAY_MS, exponential + jitter)));
}

export const WS_BASE_URL = (import.meta.env.VITE_WS_BASE ?? '').replace(/\/+$/, '');

/** Absolute websocket URL for a path, honouring https → wss. */
export function websocketUrl(path: string): string {
  if (WS_BASE_URL) return `${WS_BASE_URL}${path}`;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
}
