import { describe, expect, it } from 'vitest';
import { disabledFeatures, FEATURE_KEYS, resolveFeatures } from '../src/flags';

const allAvailable = Object.fromEntries(FEATURE_KEYS.map((key) => [key, true]));

describe('resolveFeatures', () => {
  it('turns everything off in free-safe mode except free-tier products', () => {
    const features = resolveFeatures({ gameMode: 'free-safe', available: allAvailable });
    expect(features.turnstile).toBe(true);
    expect(features.r2PublicAssets).toBe(true);
    expect(features.queues).toBe(false);
    expect(features.ai).toBe(false);
    expect(features.workflows).toBe(false);
  });

  it('never reports a product whose binding is missing, even in full mode', () => {
    const features = resolveFeatures({
      gameMode: 'full',
      available: { queues: true, ai: false },
    });
    expect(features.queues).toBe(true);
    expect(features.ai).toBe(false);
    expect(features.vectorize).toBe(false);
  });

  it('lists what is disabled so the debug endpoint can report it', () => {
    // Free-tier products are only enabled when the binding exists, even in
    // free-safe mode — the list is "disabled", not "not allowed on this plan".
    const features = resolveFeatures({
      gameMode: 'free-safe',
      available: { turnstile: true, r2PublicAssets: true },
    });
    const disabled = disabledFeatures(features);
    expect(disabled).toContain('ai');
    expect(disabled).not.toContain('turnstile');
  });
});
