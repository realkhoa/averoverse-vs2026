import { getCookie } from 'hono/cookie';
import type { AppContext } from '../types';
import { unauthorized } from './errors';
import {
  resolveSessionSecret,
  SESSION_COOKIE,
  type SessionClaims,
  verifySessionToken,
} from './session';

/**
 * Session gate.
 *
 * Reads the httpOnly cookie, verifies the HMAC signature and returns the
 * claims. A missing or tampered cookie is a 401, never a fallback identity:
 * anonymous players still get an id, but only through `POST /api/session/guest`.
 */
export async function requireSession(c: AppContext): Promise<SessionClaims> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) throw unauthorized('no session cookie; create a guest session first');

  const secret = resolveSessionSecret(c.env, c.get('config').environment);
  const claims = await verifySessionToken(secret, token);
  if (!claims) throw unauthorized('session cookie is invalid or expired');

  c.set('session', claims);
  return claims;
}

/** Optional variant for handlers that personalise but do not require a login. */
export async function optionalSession(c: AppContext): Promise<SessionClaims | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const secret = resolveSessionSecret(c.env, c.get('config').environment);
  const claims = await verifySessionToken(secret, token);
  if (!claims) return null;
  c.set('session', claims);
  return claims;
}
