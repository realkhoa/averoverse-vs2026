import { SELF } from 'cloudflare:test';
import { LIMITS } from '@averoverse/config';
import { publicConfigSchema } from '@averoverse/protocol';
import { describe, expect, it } from 'vitest';

describe('GET /api/config', () => {
  it('publishes protocol version, flags and cost limits', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/config');
    expect(response.status).toBe(200);

    const body = await response.json();
    const parsed = publicConfigSchema.safeParse(body);
    expect(parsed.success).toBe(true);

    if (parsed.success) {
      expect(parsed.data.protocolVersion).toBe(1);
      expect(parsed.data.limits.offlineCapMs).toBe(LIMITS.offlineCapMs);
      expect(parsed.data.limits.maxFrameBytes).toBe(LIMITS.maxFrameBytes);
    }
  });

  it('reports paid products as disabled in free-safe mode', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/config');
    const body = (await response.json()) as { features: Record<string, boolean> };

    expect(body.features.queues).toBe(false);
    expect(body.features.workflows).toBe(false);
    expect(body.features.ai).toBe(false);
    expect(body.features.r2PublicAssets).toBe(true);
  });

  it('is cacheable at the edge', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/config');
    expect(response.headers.get('cache-control')).toContain('max-age=60');
  });
});

describe('GET /api/leaderboard', () => {
  it('answers with an empty board before the first season exists', async () => {
    const response = await SELF.fetch('https://averoverse.test/api/leaderboard');
    expect(response.status).toBe(200);

    const body = (await response.json()) as { seasonId: string; entries: unknown[] };
    expect(body.seasonId).toBe('pre-season');
    expect(body.entries).toEqual([]);
  });
});
