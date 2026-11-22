import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

const ADMIN = { authorization: 'Bearer test-admin-token' };

describe('admin surface', () => {
  it('reports bindings and feature resolution', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/admin/status', {
      headers: ADMIN,
    });
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      freeTierOnly: boolean;
      bindings: Record<string, boolean>;
      checks: Record<string, boolean>;
      disabledFeatures: string[];
    };

    expect(body.freeTierOnly).toBe(true);
    expect(body.bindings.DB).toBe(true);
    expect(body.bindings.PLAYER_FARM).toBe(true);
    expect(body.checks.d1).toBe(true);
    expect(body.disabledFeatures).toContain('queues');
  });

  it('is closed without a token', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/admin/status');
    expect(response.status).toBe(401);
  });

  it('is closed with a wrong token', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/admin/status', {
      headers: { authorization: 'Bearer nope' },
    });
    expect(response.status).toBe(401);
  });

  it('refuses the AI probe when the feature is disabled', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/admin/ai-probe', {
      method: 'POST',
      headers: { ...ADMIN, 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'hello' }),
    });
    expect(response.status).toBe(503);

    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('feature_disabled');
  });
});
