import { guestSessionRequestSchema, type Session } from '@averoverse/protocol';
import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { findPlayerById, insertPlayer, touchPlayer } from '../db/queries';
import { requireSession } from '../lib/auth';
import { HttpError } from '../lib/errors';
import { clientIp, readJsonBody } from '../lib/http';
import { handleFromRequest, newPlayerId, normalizeHandle } from '../lib/ids';
import {
  issueSessionToken,
  resolveSessionSecret,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  type SessionClaims,
  sessionFromClaims,
} from '../lib/session';
import { verifyTurnstile } from '../lib/turnstile';
import type { AppBindings, AppContext } from '../types';

const MAX_HANDLE_ATTEMPTS = 4;

/**
 * Create a player row, resolving handle collisions with a suffix.
 *
 * Two guests named "Khoa" is not an error: it is Tuesday. The unique index on
 * the normalised handle is what keeps the leaderboard readable, and the suffix
 * keeps the insert a retry instead of a failed request.
 */
async function createPlayer(
  c: AppContext,
  playerId: string,
  requestedHandle: string,
  now: number,
): Promise<{ id: string; handle: string; created_at: number }> {
  const base = requestedHandle.slice(0, 16);

  for (let attempt = 0; attempt < MAX_HANDLE_ATTEMPTS; attempt += 1) {
    const handle = attempt === 0 ? base : `${base}-${playerId.slice(0, 3)}${attempt}`;
    const row = await insertPlayer(c.env.DB, {
      id: playerId,
      handle,
      handleNormalized: normalizeHandle(handle),
      now,
    });
    if (row) return row;
  }

  throw new HttpError('conflict', 'could not allocate a unique handle; try another one');
}

export const sessionRoutes = new Hono<AppBindings>()
  .post('/api/session/guest', async (c) => {
    const body = await readJsonBody(c, guestSessionRequestSchema);
    const config = c.get('config');
    const features = c.get('features');
    const ip = clientIp(c);

    if (c.env.GUEST_RATE_LIMIT) {
      const { success } = await c.env.GUEST_RATE_LIMIT.limit({ key: `guest:${ip}` });
      if (!success) {
        throw new HttpError('rate_limited', 'too many guest sessions from this address');
      }
    }

    if (features.turnstile) {
      await verifyTurnstile(c.env, body.turnstileToken, ip);
    }

    const now = Date.now();
    const playerId = newPlayerId();
    const row = await createPlayer(c, playerId, handleFromRequest(body.handle, playerId), now);

    const claims: SessionClaims = {
      playerId: row.id,
      handle: row.handle,
      createdAt: row.created_at,
      expiresAt: now + SESSION_TTL_MS,
    };

    const secret = resolveSessionSecret(c.env, config.environment);
    const token = await issueSessionToken(secret, claims);

    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      // `localhost` over http must still accept the cookie during development.
      secure: config.environment !== 'local',
      sameSite: 'Lax',
      path: '/',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    });

    const payload: Session = sessionFromClaims(claims);
    return c.json(payload, 201);
  })
  .get('/api/me', async (c) => {
    const claims = await requireSession(c);
    const row = await findPlayerById(c.env.DB, claims.playerId);
    if (!row) {
      deleteCookie(c, SESSION_COOKIE, { path: '/' });
      throw new HttpError('unauthorized', 'player no longer exists');
    }
    await touchPlayer(c.env.DB, row.id, Date.now());

    const payload: Session = {
      playerId: row.id,
      handle: row.handle,
      createdAt: row.created_at,
      expiresAt: claims.expiresAt,
    };
    return c.json(payload);
  })
  .delete('/api/session', (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.body(null, 204);
  });
