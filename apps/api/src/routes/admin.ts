import { disabledFeatures, isFeatureEnabled } from '@averoverse/config';
import { PROTOCOL_VERSION } from '@averoverse/protocol';
import { Hono } from 'hono';
import { z } from 'zod';
import { pingDatabase } from '../db/queries';
import { bindingStatus } from '../lib/bindings';
import { featureDisabled, HttpError, unauthorized } from '../lib/errors';
import { readJsonBody } from '../lib/http';
import { readSecrets } from '../lib/secrets';
import { isAiBound, runText } from '../platform/ai';
import { readJson, writeJson } from '../platform/kv';
import { sendTelemetry } from '../platform/queue';
import { headObject } from '../platform/r2';
import type { AppBindings, AppContext } from '../types';

/**
 * Admin surface.
 *
 * Two ways in, both intentional:
 *   - Cloudflare Access in front of `/api/admin/*` (preferred): the edge verifies
 *     the identity before the request reaches this Worker, and this handler only
 *     checks that the Access JWT assertion header is present.
 *   - `ADMIN_TOKEN` bearer for local development and CI smoke tests.
 *
 * With neither configured the surface is closed, not open — fail closed.
 */
function requireAdmin(c: AppContext): void {
  const accessAssertion = c.req.header('cf-access-jwt-assertion');
  if (accessAssertion) return;

  const token = readSecrets(c.env).ADMIN_TOKEN;
  if (typeof token !== 'string' || token.length === 0) {
    throw new HttpError(
      'forbidden',
      'admin surface is closed: no Access policy and no ADMIN_TOKEN',
    );
  }

  const header = c.req.header('authorization');
  if (header !== `Bearer ${token}`) {
    throw unauthorized('admin token missing or invalid');
  }
}

const configWriteSchema = z.object({ key: z.string().min(1).max(64), value: z.unknown() }).strict();

const aiProbeSchema = z.object({ prompt: z.string().min(1).max(2000) }).strict();

export const adminRoutes = new Hono<AppBindings>()
  .use('/api/admin/*', async (c, next) => {
    requireAdmin(c);
    await next();
  })
  .get('/api/admin/status', async (c) => {
    const config = c.get('config');
    const features = c.get('features');
    const r2Probe = await headObject(c.env.ASSETS_BUCKET, 'manifest.json');

    return c.json({
      environment: config.environment,
      gameMode: config.gameMode,
      freeTierOnly: config.freeTierOnly,
      protocolVersion: PROTOCOL_VERSION,
      features,
      disabledFeatures: disabledFeatures(features),
      bindings: bindingStatus(c.env),
      checks: {
        d1: (await pingDatabase(c.env.DB)) === 1,
        kv: (await readJson<unknown>(c.env.CONFIG_KV, 'admin-ping', null)) !== undefined,
        r2: r2Probe.ok,
        ai: isAiBound(c.env),
        queues: isFeatureEnabled(features, 'queues'),
      },
    });
  })
  .post('/api/admin/config', async (c) => {
    const body = await readJsonBody(c, configWriteSchema);
    const result = await writeJson(c.env.CONFIG_KV, body.key, body.value);
    if (!result.ok) throw featureDisabled('kv');
    return c.json({ written: body.key });
  })
  .post('/api/admin/ai-probe', async (c) => {
    if (!isFeatureEnabled(c.get('features'), 'ai')) throw featureDisabled('ai');
    const body = await readJsonBody(c, aiProbeSchema);
    const result = await runText(c.env, { prompt: body.prompt });
    if (!result.ok) throw new HttpError('internal', result.error.message);
    return c.json(result.value);
  })
  .post('/api/admin/queue-probe', async (c) => {
    if (!isFeatureEnabled(c.get('features'), 'queues')) throw featureDisabled('queues');
    const result = await sendTelemetry(c.env.TELEMETRY_QUEUE, {
      kind: 'gameplay.event',
      name: 'admin.probe',
      playerId: null,
      value: 1,
      receivedAt: Date.now(),
    });
    if (!result.ok) throw new HttpError('internal', result.error.message);
    return c.json({ enqueued: true });
  });
