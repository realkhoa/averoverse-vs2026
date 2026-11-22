import { type Health, PROTOCOL_VERSION } from '@averoverse/protocol';
import { Hono } from 'hono';
import type { AppBindings } from '../types';

/**
 * Liveness probe.
 *
 * Deliberately cheap: no D1, no KV, no DO. A health check that pings every
 * binding turns a partial outage into a full one, and Cloudflare already has
 * separate probes for each product.
 */
export const healthRoutes = new Hono<AppBindings>().get('/api/health', (c) => {
  const config = c.get('config');
  const body: Health = {
    status: 'ok',
    environment: config.environment,
    gameMode: config.gameMode,
    protocolVersion: PROTOCOL_VERSION,
    now: Date.now(),
  };
  return c.json(body);
});
