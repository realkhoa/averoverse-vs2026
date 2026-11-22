import { clampElapsed } from './time';

/** Production rates, in units per second, keyed by resource id. */
export type Rates = Readonly<Record<string, number>>;

export interface AccrualInput {
  lastAt: number;
  now: number;
  capMs: number;
  rates: Rates;
}

export interface AccrualOutput {
  /** New checkpoint to persist as `lastAccruedAt`. */
  settledAt: number;
  /** Real elapsed time. */
  elapsedMs: number;
  /** Elapsed time actually credited (never above `capMs`). */
  creditedMs: number;
  /** True when the offline cap was hit. */
  capped: boolean;
  /** Resource gains, rounded to micro-units to keep floats from drifting. */
  gains: Record<string, number>;
}

const MICRO = 1_000_000;

function roundMicro(value: number): number {
  return Math.round(value * MICRO) / MICRO;
}

/**
 * Settle offline production.
 *
 * Deliberately generic: this is the *engine*, not the garden. Gameplay decides
 * which resources exist and what their rates are; the engine only guarantees
 * that time is bounded, arithmetic is monotonic and the checkpoint is exact.
 * Keeping it IO-free is what makes the identical function usable in the
 * Durable Object (authority), in the client (prediction) and in a replay test.
 */
export function accrueRates(input: AccrualInput): AccrualOutput {
  const { settledAt, elapsedMs, cappedElapsedMs, capped } = clampElapsed({
    lastAt: input.lastAt,
    now: input.now,
    capMs: input.capMs,
  });

  const seconds = cappedElapsedMs / 1000;
  const gains: Record<string, number> = {};

  for (const [resource, rate] of Object.entries(input.rates)) {
    if (!Number.isFinite(rate) || rate < 0) {
      throw new RangeError(`rate for "${resource}" must be a finite number >= 0`);
    }
    if (rate === 0) continue;
    gains[resource] = roundMicro(rate * seconds);
  }

  return { settledAt, elapsedMs, creditedMs: cappedElapsedMs, capped, gains };
}

/** Add accrued gains onto a balance map, rounding each sum to micro-units. */
export function applyGains(
  balances: Readonly<Record<string, number>>,
  gains: Readonly<Record<string, number>>,
): Record<string, number> {
  const next: Record<string, number> = { ...balances };
  for (const [resource, gain] of Object.entries(gains)) {
    next[resource] = roundMicro((next[resource] ?? 0) + gain);
  }
  return next;
}
