export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export interface ElapsedWindow {
  /** Last moment the simulation was settled, in epoch milliseconds. */
  lastAt: number;
  /** Current moment, in epoch milliseconds. */
  now: number;
  /** Maximum elapsed time that may be settled in one go. */
  capMs: number;
}

export interface ClampedElapsed {
  /** Real elapsed time, uncapped. */
  elapsedMs: number;
  /** Elapsed time that is actually settled. */
  cappedElapsedMs: number;
  /** True when the cap kicked in and the remainder was forfeited. */
  capped: boolean;
  /** New checkpoint; store this as `lastAccruedAt`. */
  settledAt: number;
}

/**
 * How an idle game handles "the player was away for two weeks".
 *
 * A cap is not a limitation, it is the design: it bounds the reward of not
 * playing and it bounds the arithmetic the server has to do on login. The
 * remaining time is forfeited, not queued, so `settledAt` can never fall behind
 * by more than `capMs`.
 */
export function clampElapsed(window: ElapsedWindow): ClampedElapsed {
  const { lastAt, now, capMs } = window;
  if (!Number.isFinite(lastAt) || !Number.isFinite(now)) {
    throw new RangeError('lastAt and now must be finite numbers');
  }
  if (!Number.isFinite(capMs) || capMs <= 0) {
    throw new RangeError('capMs must be a positive number');
  }

  // A backwards clock (NTP correction, clock tampering) settles zero time
  // instead of producing negative gains.
  const elapsedMs = Math.max(0, now - lastAt);
  const capped = elapsedMs > capMs;
  const cappedElapsedMs = capped ? capMs : elapsedMs;

  return { elapsedMs, cappedElapsedMs, capped, settledAt: lastAt + cappedElapsedMs };
}

/** Next checkpoint at or after `now`, aligned to `intervalMs`. */
export function nextCheckpoint(now: number, intervalMs: number): number {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new RangeError('intervalMs must be a positive number');
  }
  return Math.ceil(now / intervalMs) * intervalMs;
}
