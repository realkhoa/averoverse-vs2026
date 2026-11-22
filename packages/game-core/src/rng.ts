/**
 * Deterministic pseudo random numbers.
 *
 * Two rules make replays trustworthy:
 *   - every simulation run starts from an explicit seed (never `Math.random`);
 *   - the generator state is serialisable, so a save can resume the exact
 *     stream it left off at.
 */
export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [min, max] (both inclusive). */
  int(min: number, max: number): number;
  /** True with probability `p`. */
  chance(p: number): boolean;
  /** Uniform element of a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** Current 32-bit state, safe to persist. */
  readonly state: number;
}

/** FNV-1a 32-bit; stable across runtimes, unlike `String.prototype.hashCode`. */
export function hashSeed(input: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * mulberry32: 32-bit state, one multiply-xor round per call, good enough for
 * game economy jitter and cheap enough to run for ten thousand replays in a test.
 */
export function createRng(seed: number | string): Rng {
  let state = (typeof seed === 'string' ? hashSeed(seed) : seed) >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int(min: number, max: number): number {
      if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
        throw new RangeError(`invalid int range ${min}..${max}`);
      }
      return min + Math.floor(next() * (max - min + 1));
    },
    chance(p: number): boolean {
      if (!(p >= 0) || p > 1) throw new RangeError(`invalid probability ${p}`);
      return next() < p;
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new RangeError('cannot pick from an empty array');
      const index = Math.floor(next() * items.length);
      return items[index] as T;
    },
    get state(): number {
      return state;
    },
  };
}
