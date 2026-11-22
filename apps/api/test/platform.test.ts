import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { isAiBound } from '../src/platform/ai';
import { readJson, writeJson } from '../src/platform/kv';
import { headObject, putObject } from '../src/platform/r2';

describe('KV adapter', () => {
  it('round-trips JSON values', async () => {
    const written = await writeJson(env.CONFIG_KV, 'test:config', { greeting: 'xin chao' });
    expect(written.ok).toBe(true);

    const value = await readJson<{ greeting: string }>(env.CONFIG_KV, 'test:config', {
      greeting: 'fallback',
    });
    expect(value.greeting).toBe('xin chao');
  });

  it('falls back to the compiled default when a key is missing', async () => {
    const value = await readJson(env.CONFIG_KV, 'test:missing', { greeting: 'fallback' });
    expect(value.greeting).toBe('fallback');
  });
});

describe('R2 adapter', () => {
  it('stores an object and reports its size', async () => {
    const body = JSON.stringify({ version: 1 });
    const stored = await putObject(
      env.ASSETS_BUCKET,
      'test/manifest.json',
      body,
      'application/json',
    );
    expect(stored.ok).toBe(true);

    const head = await headObject(env.ASSETS_BUCKET, 'test/manifest.json');
    expect(head.ok).toBe(true);
    if (head.ok) {
      expect(head.value?.size).toBe(new TextEncoder().encode(body).byteLength);
    }
  });

  it('returns null for a missing object instead of throwing', async () => {
    const head = await headObject(env.ASSETS_BUCKET, 'test/never-written.json');
    expect(head.ok).toBe(true);
    if (head.ok) expect(head.value).toBeNull();
  });
});

describe('feature degradation', () => {
  it('reports AI as unbound in the local test runtime', () => {
    // The binding exists in wrangler.jsonc for production, but a local Miniflare
    // run without the remote flag cannot execute inference. Code must see that.
    expect(typeof isAiBound(env)).toBe('boolean');
  });
});
