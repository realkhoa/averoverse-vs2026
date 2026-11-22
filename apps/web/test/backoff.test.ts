import { describe, expect, it } from 'vitest';
import { BASE_DELAY_MS, backoffDelay, MAX_DELAY_MS } from '../src/net/backoff';

describe('backoffDelay', () => {
  it('starts at the base delay', () => {
    expect(backoffDelay(0, () => 0.5)).toBe(BASE_DELAY_MS);
  });

  it('doubles per attempt', () => {
    expect(backoffDelay(1, () => 0.5)).toBe(2_000);
    expect(backoffDelay(2, () => 0.5)).toBe(4_000);
    expect(backoffDelay(3, () => 0.5)).toBe(8_000);
  });

  it('never exceeds the ceiling', () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect(backoffDelay(attempt, () => 0.99)).toBeLessThanOrEqual(MAX_DELAY_MS);
      expect(backoffDelay(attempt, () => 0.01)).toBeLessThanOrEqual(MAX_DELAY_MS);
    }
  });

  it('never drops below the base delay', () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      expect(backoffDelay(attempt, () => 0)).toBeGreaterThanOrEqual(BASE_DELAY_MS);
    }
  });

  it('applies jitter so clients do not reconnect in lockstep', () => {
    const low = backoffDelay(4, () => 0);
    const high = backoffDelay(4, () => 1);
    expect(low).toBeLessThan(high);
  });

  it('treats negative attempts as the first attempt', () => {
    expect(backoffDelay(-3, () => 0.5)).toBe(BASE_DELAY_MS);
  });
});
