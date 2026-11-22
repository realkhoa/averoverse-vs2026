import { SELF } from 'cloudflare:test';
import { healthSchema } from '@averoverse/protocol';
import { describe, expect, it } from 'vitest';

describe('GET /api/health', () => {
  it('answers without a session and matches the published schema', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/health');
    expect(response.status).toBe(200);

    const body = await response.json();
    const parsed = healthSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.environment).toBe('local');
      expect(parsed.data.gameMode).toBe('free-safe');
    }
  });

  it('attaches a request id to the response', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/health');
    expect(response.headers.get('x-request-id')).toBeTruthy();
  });

  it('returns a typed 404 for an unknown api route', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/does-not-exist');
    expect(response.status).toBe(404);

    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('not_found');
  });
});
