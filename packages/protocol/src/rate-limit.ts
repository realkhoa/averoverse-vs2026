/**
 * In-memory token bucket.
 *
 * Pure and clock-injectable so it can be unit tested without timers and used
 * inside a Durable Object (where `Date.now()` is the only reliable clock).
 * The Durable Object is the only place a bucket should live: one instance per
 * websocket connection, because DO state is single-threaded.
 */
export interface TokenBucketOptions {
  /** Maximum burst size. */
  capacity: number;
  /** Tokens added per second. */
  refillPerSecond: number;
  /** Injectable clock; defaults to `Date.now`. */
  now?: () => number;
}

export class TokenBucket {
  readonly capacity: number;
  readonly refillPerSecond: number;

  #tokens: number;
  #updatedAt: number;
  #now: () => number;

  constructor(options: TokenBucketOptions) {
    if (options.capacity <= 0) throw new RangeError('capacity must be > 0');
    if (options.refillPerSecond <= 0) throw new RangeError('refillPerSecond must be > 0');

    this.capacity = options.capacity;
    this.refillPerSecond = options.refillPerSecond;
    this.#now = options.now ?? (() => Date.now());
    this.#tokens = options.capacity;
    this.#updatedAt = this.#now();
  }

  /** Try to consume `count` tokens. Returns false when the caller is over budget. */
  tryRemove(count = 1): boolean {
    this.#refill();
    if (this.#tokens < count) return false;
    this.#tokens -= count;
    return true;
  }

  /** Milliseconds until `count` tokens are available. `0` when affordable now. */
  retryAfterMs(count = 1): number {
    this.#refill();
    if (this.#tokens >= count) return 0;
    const missing = count - this.#tokens;
    return Math.ceil((missing / this.refillPerSecond) * 1000);
  }

  snapshot(): { tokens: number; capacity: number; updatedAt: number } {
    this.#refill();
    return { tokens: this.#tokens, capacity: this.capacity, updatedAt: this.#updatedAt };
  }

  #refill(): void {
    const now = this.#now();
    const elapsedMs = Math.max(0, now - this.#updatedAt);
    if (elapsedMs === 0) return;
    this.#tokens = Math.min(
      this.capacity,
      this.#tokens + (elapsedMs / 1000) * this.refillPerSecond,
    );
    this.#updatedAt = now;
  }
}
