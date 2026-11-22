import { Hono } from 'hono';
import { requireSession } from '../lib/auth';
import { HttpError } from '../lib/errors';
import { isWebSocketUpgrade } from '../lib/http';
import type { AppBindings } from '../types';

/**
 * Rebuild the upgrade request for the Durable Object.
 *
 * `Request` cannot be re-targeted at another host, so the headers are copied
 * (including `Upgrade`) and the identity is attached as internal headers. The
 * DO trusts these because only the Worker can reach it.
 */
function forwardUpgrade(
  target: string,
  request: Request,
  playerId: string,
  handle: string,
): Request {
  const headers = new Headers(request.headers);
  headers.set('x-av-player-id', playerId);
  headers.set('x-av-handle', handle);
  return new Request(target, { headers });
}

/**
 * WebSocket gateway.
 *
 * Two channels, because they have different lifetimes:
 *   /ws       → the global lobby (presence, market notices, announcements)
 *   /ws/farm  → this player's farm, addressed by Durable Object name
 *
 * The Worker does no websocket work itself: it authenticates, then hands the
 * raw upgrade request to the Durable Object, which owns hibernation. Proxying
 * bytes here would double the billed requests and lose hibernation.
 */
export const wsRoutes = new Hono<AppBindings>()
  .get('/ws', async (c) => {
    const claims = await requireSession(c);
    if (!isWebSocketUpgrade(c.req.raw)) {
      throw new HttpError('bad_request', 'this endpoint only accepts a websocket upgrade', 400);
    }

    const stub = c.env.LOBBY.get(c.env.LOBBY.idFromName('global'));
    return stub.fetch(
      forwardUpgrade('https://lobby/ws', c.req.raw, claims.playerId, claims.handle),
    );
  })
  .get('/ws/farm', async (c) => {
    const claims = await requireSession(c);
    if (!isWebSocketUpgrade(c.req.raw)) {
      throw new HttpError('bad_request', 'this endpoint only accepts a websocket upgrade', 400);
    }

    const stub = c.env.PLAYER_FARM.get(c.env.PLAYER_FARM.idFromName(claims.playerId));
    return stub.fetch(forwardUpgrade('https://farm/ws', c.req.raw, claims.playerId, claims.handle));
  });
