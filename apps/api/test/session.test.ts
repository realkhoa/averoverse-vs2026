import { SELF } from 'cloudflare:test';
import { sessionSchema } from '@averoverse/protocol';
import { describe, expect, it } from 'vitest';

async function createGuest(handle: string) {
  const response = await SELF.fetch('https://averoverse.test/api/session/guest', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ handle }),
  });
  return response;
}

function cookiePair(setCookie: string | null): string {
  const value = setCookie ?? '';
  const pair = value.split(';')[0] ?? '';
  return pair;
}

describe('guest sessions', () => {
  it('creates a session with an httpOnly cookie', async () => {
    const response = await createGuest('Nong Dan Khoa');
    expect(response.status).toBe(201);

    const setCookie = response.headers.get('set-cookie');
    expect(setCookie).toContain('av_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    const body = await response.json();
    expect(sessionSchema.safeParse(body).success).toBe(true);
  });

  it('resolves the cookie back to the same player', async () => {
    const created = await createGuest('Khoa Hai');
    const cookie = cookiePair(created.headers.get('set-cookie'));
    const createdBody = (await created.json()) as { playerId: string };

    const me = await SELF.fetch('https://averoverse.test/api/me', {
      headers: { cookie },
    });
    expect(me.status).toBe(200);

    const meBody = (await me.json()) as { playerId: string };
    expect(meBody.playerId).toBe(createdBody.playerId);
  });

  it('generates a distinct player for every guest', async () => {
    const first = await createGuest('Mot');
    const second = await createGuest('Hai');
    const firstBody = (await first.json()) as { playerId: string };
    const secondBody = (await second.json()) as { playerId: string };
    expect(firstBody.playerId).not.toBe(secondBody.playerId);
  });

  it('rejects a request without a session cookie', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/me');
    expect(response.status).toBe(401);

    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('unauthorized');
  });

  it('rejects a tampered cookie instead of trusting it', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/me', {
      headers: { cookie: 'av_session=not.a.real.token' },
    });
    expect(response.status).toBe(401);
  });

  it('clears the cookie on sign out', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/session', {
      method: 'DELETE',
    });
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toContain('av_session=');
  });
});
