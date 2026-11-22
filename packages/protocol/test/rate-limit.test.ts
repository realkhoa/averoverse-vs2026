import { describe, expect, it } from 'vitest';
import { TokenBucket } from '../src/rate-limit';

function clock(start = 0) {
  let current = start;
  return {
    now: () => current,
    advance: (ms: number) => {
      current += ms;
    },
  };
}

describe('TokenBucket', () => {
  it('allows a burst up to capacity and then refuses', () => {
    const c = clock();
    const bucket = new TokenBucket({ capacity: 5, refillPerSecond: 1, now: c.now });

    for (let i = 0; i < 5; i += 1) expect(bucket.tryRemove()).toBe(true);
    expect(bucket.tryRemove()).toBe(false);
  });

  it('refills proportionally to elapsed time', () => {
    const c = clock();
    const bucket = new TokenBucket({ capacity: 5, refillPerSecond: 2, now: c.now });

    for (let i = 0; i < 5; i += 1) bucket.tryRemove();
    c.advance(500); // 2 tokens/second * 0.5s = 1 token
    expect(bucket.tryRemove()).toBe(true);
    expect(bucket.tryRemove()).toBe(false);
  });

  it('never refills above capacity', () => {
    const c = clock();
    const bucket = new TokenBucket({ capacity: 2, refillPerSecond: 10, now: c.now });
    c.advance(60_000);
    expect(bucket.snapshot().tokens).toBe(2);
  });

  it('reports how long to wait when out of budget', () => {
    const c = clock();
    const bucket = new TokenBucket({ capacity: 1, refillPerSecond: 1, now: c.now });
    bucket.tryRemove();
    expect(bucket.retryAfterMs()).toBe(1000);
    c.advance(400);
    expect(bucket.retryAfterMs()).toBe(600);
  });

  it('treats a backwards clock as zero elapsed time', () => {
    const c = clock(1000);
    const bucket = new TokenBucket({ capacity: 1, refillPerSecond: 1, now: c.now });
    bucket.tryRemove();
    expect(bucket.tryRemove()).toBe(false);
  });
});
