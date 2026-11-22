import { describe, expect, it } from 'vitest';
import { createRng, hashSeed } from '../src/rng';

describe('createRng', () => {
  it('is deterministic for the same seed', () => {
    const a = createRng('averoverse');
    const b = createRng('averoverse');
    const left = Array.from({ length: 16 }, () => a.next());
    const right = Array.from({ length: 16 }, () => b.next());
    expect(left).toEqual(right);
  });

  it('diverges for different seeds', () => {
    const a = createRng('seed-a');
    const b = createRng('seed-b');
    expect(a.next()).not.toBe(b.next());
  });

  it('produces values inside [0, 1)', () => {
    const rng = createRng(1234);
    for (let i = 0; i < 5000; i += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('respects inclusive integer bounds and covers both ends', () => {
    const rng = createRng('dice');
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i += 1) seen.add(rng.int(1, 6));
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('resumes the exact stream from a persisted state', () => {
    const rng = createRng('resume');
    for (let i = 0; i < 10; i += 1) rng.next();
    const state = rng.state;
    const expected = rng.next();
    const resumed = createRng(state);
    expect(resumed.next()).toBe(expected);
  });

  it('rejects invalid arguments', () => {
    const rng = createRng(1);
    expect(() => rng.int(5, 1)).toThrow(RangeError);
    expect(() => rng.chance(1.5)).toThrow(RangeError);
    expect(() => rng.pick([])).toThrow(RangeError);
  });

  it('hashes strings stably', () => {
    expect(hashSeed('garden')).toBe(hashSeed('garden'));
    expect(hashSeed('garden')).not.toBe(hashSeed('restaurant'));
  });
});
