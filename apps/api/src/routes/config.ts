import { LIMITS } from '@averoverse/config';
import { PROTOCOL_VERSION, type PublicConfig } from '@averoverse/protocol';
import { Hono } from 'hono';
import { readJson } from '../platform/kv';
import type { AppBindings } from '../types';

interface ConfigOverride {
  assetsBaseUrl?: string;
}

/**
 * Public runtime configuration.
 *
 * The client must never hardcode which products are live: this endpoint is the
 * single place where feature flags, protocol version and cost-guard limits are
 * published. Values are layered: compiled defaults, then KV overrides (editable
 * from the admin surface without a deploy), then the response.
 */
export const configRoutes = new Hono<AppBindings>().get('/api/config', async (c) => {
  const config = c.get('config');
  const features = c.get('features');
  const override = await readJson<ConfigOverride>(c.env.CONFIG_KV, 'public-config', {});

  const body: PublicConfig = {
    protocolVersion: PROTOCOL_VERSION,
    environment: config.environment,
    gameMode: config.gameMode,
    features: { ...features },
    limits: {
      maxFrameBytes: LIMITS.maxFrameBytes,
      maxConnectionsPerRoom: LIMITS.maxConnectionsPerRoom,
      offlineCapMs: LIMITS.offlineCapMs,
    },
    assetsBaseUrl: config.assetsBaseUrl || override.assetsBaseUrl || '',
  };

  // Safe to cache at the edge: feature flags change on a deploy or a KV write.
  c.header('cache-control', 'public, max-age=60');
  return c.json(body);
});
