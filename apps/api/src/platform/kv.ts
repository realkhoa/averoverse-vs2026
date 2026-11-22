import { err, ok } from '@averoverse/game-core';
import { notBound, type PlatformResult, upstreamError } from './result';

/**
 * Workers KV adapter.
 *
 * KV is the hot-config channel: feature flags, balance tables and asset
 * manifests published from the admin surface, read on every request. Reads are
 * cheap (free plan: 100k/day) and eventually consistent (~60s), which is
 * exactly the right trade-off for content that must not require a deploy.
 * Never store per-player state here.
 */
export interface KvReadOptions {
  /** Cache the read in front of KV; seconds. */
  cacheTtl?: number;
}

export async function readJson<T>(
  kv: KVNamespace | undefined,
  key: string,
  fallback: T,
  options: KvReadOptions = {},
): Promise<T> {
  if (!kv) return fallback;
  try {
    const value = await kv.get(key, {
      type: 'json',
      ...(options.cacheTtl === undefined ? {} : { cacheTtl: options.cacheTtl }),
    });
    return (value ?? fallback) as T;
  } catch {
    // A malformed value must not take the request down. The fallback is the
    // last known-good default compiled into the Worker.
    return fallback;
  }
}

export async function writeJson(
  kv: KVNamespace | undefined,
  key: string,
  value: unknown,
): Promise<PlatformResult<void>> {
  if (!kv) return err(notBound('CONFIG_KV'));
  try {
    await kv.put(key, JSON.stringify(value));
    return ok(undefined);
  } catch (cause) {
    return err(upstreamError(cause instanceof Error ? cause.message : 'KV write failed'));
  }
}
