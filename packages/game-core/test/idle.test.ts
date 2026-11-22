import { describe, expect, it } from 'vitest';
import { accrueRates, applyGains } from '../src/idle';
import { clampElapsed, HOUR, nextCheckpoint } from '../src/time';

describe('clampElapsed', () => {
  it('settles real elapsed time under the cap', () => {
    const result = clampElapsed({ lastAt: 1000, now: 6000, capMs: HOUR });
    expect(result.elapsedMs).toBe(5000);
    expect(result.cappedElapsedMs).toBe(5000);
    expect(result.capped).toBe(false);
    expect(result.settledAt).toBe(6000);
  });

  it('forfeits time beyond the cap instead of queueing it', () => {
    const result = clampElapsed({ lastAt: 0, now: 100 * HOUR, capMs: 8 * HOUR });
    expect(result.capped).toBe(true);
    expect(result.cappedElapsedMs).toBe(8 * HOUR);
    expect(result.settledAt).toBe(8 * HOUR);
    // The checkpoint moved forward by exactly the credited window, so the next
    // settlement starts from there instead of replaying the overflow.
    const again = clampElapsed({ lastAt: result.settledAt, now: 100 * HOUR, capMs: 8 * HOUR });
    expect(again.cappedElapsedMs).toBe(8 * HOUR);
    expect(again.settledAt).toBe(16 * HOUR);
  });

  it('treats a backwards clock as zero elapsed time', () => {
    const result = clampElapsed({ lastAt: 10_000, now: 5_000, capMs: HOUR });
    expect(result.elapsedMs).toBe(0);
    expect(result.capped).toBe(false);
  });

  it('rejects invalid input', () => {
    expect(() => clampElapsed({ lastAt: Number.NaN, now: 1, capMs: 1 })).toThrow(RangeError);
    expect(() => clampElapsed({ lastAt: 0, now: 1, capMs: 0 })).toThrow(RangeError);
  });
});

describe('nextCheckpoint', () => {
  it('rounds up to the next aligned tick', () => {
    expect(nextCheckpoint(0, 1000)).toBe(0);
    expect(nextCheckpoint(1, 1000)).toBe(1000);
    expect(nextCheckpoint(1000, 1000)).toBe(1000);
  });
});

describe('accrueRates', () => {
  it('credits rate * seconds per resource', () => {
    const result = accrueRates({
      lastAt: 0,
      now: 10_000,
      capMs: HOUR,
      rates: { carrots: 0.5, coins: 2 },
    });
    expect(result.gains).toEqual({ carrots: 5, coins: 20 });
    expect(result.settledAt).toBe(10_000);
    expect(result.capped).toBe(false);
  });

  it('caps credited time and reports it', () => {
    const result = accrueRates({
      lastAt: 0,
      now: 24 * HOUR,
      capMs: 8 * HOUR,
      rates: { coins: 1 },
    });
    expect(result.capped).toBe(true);
    expect(result.creditedMs).toBe(8 * HOUR);
    expect(result.gains).toEqual({ coins: (8 * HOUR) / 1000 });
  });

  it('skips zero rates instead of writing zero gains', () => {
    const result = accrueRates({ lastAt: 0, now: 5000, capMs: HOUR, rates: { coins: 0 } });
    expect(result.gains).toEqual({});
  });

  it('rejects negative or non-finite rates loudly', () => {
    expect(() => accrueRates({ lastAt: 0, now: 1000, capMs: HOUR, rates: { coins: -1 } })).toThrow(
      RangeError,
    );
    expect(() =>
      accrueRates({
        lastAt: 0,
        now: 1000,
        capMs: HOUR,
        rates: { coins: Number.POSITIVE_INFINITY },
      }),
    ).toThrow(RangeError);
  });

  it('keeps micro-unit precision stable over many small ticks', () => {
    let balances: Record<string, number> = {};
    let lastAt = 0;
    for (let tick = 0; tick < 1000; tick += 1) {
      const result = accrueRates({
        lastAt,
        now: lastAt + 100,
        capMs: HOUR,
        rates: { coins: 0.1 },
      });
      balances = applyGains(balances, result.gains);
      lastAt = result.settledAt;
    }
    // 1000 * 100ms at 0.1/s = 10 units, without float drift.
    expect(balances.coins).toBe(10);
  });
});

describe('applyGains', () => {
  it('adds onto existing balances without mutating the input', () => {
    const balances = { coins: 1, carrots: 2 };
    const next = applyGains(balances, { coins: 0.5 });
    expect(next).toEqual({ coins: 1.5, carrots: 2 });
    expect(balances).toEqual({ coins: 1, carrots: 2 });
  });
});
