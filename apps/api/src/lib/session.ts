import type { Environment } from '@averoverse/config';
import { jwtVerify, SignJWT } from 'jose';
import { HttpError } from './errors';
import { readSecrets } from './secrets';

/**
 * Guest sessions.
 *
 * No password database, no OAuth round-trip: a guest gets a signed, httpOnly
 * cookie that pins a player id. The id is generated server-side, so a client
 * cannot mint one for somebody else, and the cookie never contains game state.
 * Upgrading guests to email accounts later only adds a `sub` mapping — the
 * session format does not change.
 */
export const SESSION_COOKIE = 'av_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const DEV_FALLBACK_SECRET = 'local-dev-only-session-secret-change-me-32';

export interface SessionClaims {
  playerId: string;
  handle: string;
  createdAt: number;
  expiresAt: number;
}

export function resolveSessionSecret(env: Env, environment: Environment): string {
  const secret = readSecrets(env).SESSION_SECRET;
  if (typeof secret === 'string' && secret.length >= 32) {
    return secret;
  }
  if (environment === 'local') return DEV_FALLBACK_SECRET;
  throw new HttpError('internal', 'SESSION_SECRET is missing or shorter than 32 characters');
}

function keyFor(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function issueSessionToken(secret: string, claims: SessionClaims): Promise<string> {
  return new SignJWT({ handle: claims.handle, createdAt: claims.createdAt })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.playerId)
    .setIssuedAt(Math.floor(claims.createdAt / 1000))
    .setExpirationTime(Math.floor(claims.expiresAt / 1000))
    .sign(keyFor(secret));
}

export async function verifySessionToken(
  secret: string,
  token: string,
): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, keyFor(secret), { algorithms: ['HS256'] });
    const playerId = payload.sub;
    const handle = payload.handle;
    const createdAt = payload.createdAt;
    const expiresAt = payload.exp;

    if (
      typeof playerId !== 'string' ||
      typeof handle !== 'string' ||
      typeof createdAt !== 'number' ||
      typeof expiresAt !== 'number'
    ) {
      return null;
    }

    return { playerId, handle, createdAt, expiresAt: expiresAt * 1000 };
  } catch {
    // Expired, wrong signature and garbage all collapse to "not a session";
    // the caller only needs to know there is no valid identity here.
    return null;
  }
}

export function sessionFromClaims(claims: SessionClaims) {
  return {
    playerId: claims.playerId,
    handle: claims.handle,
    createdAt: claims.createdAt,
    expiresAt: claims.expiresAt,
  };
}
