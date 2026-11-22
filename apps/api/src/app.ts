import { resolveFeatures, resolveRuntimeConfig } from '@averoverse/config';
import { Hono } from 'hono';
import { detectAvailableBindings } from './lib/bindings';
import { apiErrorBody, HttpError } from './lib/errors';
import { requestIdFrom } from './lib/ids';
import { createLogger } from './lib/logger';
import { adminRoutes } from './routes/admin';
import { configRoutes } from './routes/config';
import { healthRoutes } from './routes/health';
import { leaderboardRoutes } from './routes/leaderboard';
import { sessionRoutes } from './routes/session';
import { wsRoutes } from './routes/ws';
import type { AppBindings } from './types';

/**
 * Application wiring.
 *
 * One request middleware resolves everything a handler needs (config, feature
 * flags, logger, request id), one error handler renders every failure in the
 * same shape, and CORS is applied explicitly: on a same-origin deployment the
 * allowlist is empty and the browser never sees a preflight.
 */
export function createApp(): Hono<AppBindings> {
  const app = new Hono<AppBindings>();

  app.use('*', async (c, next) => {
    const startedAt = Date.now();
    const requestId = requestIdFrom(c.req.raw);
    const path = new URL(c.req.url).pathname;
    const config = resolveRuntimeConfig(c.env as unknown as Record<string, unknown>);
    const features = resolveFeatures({
      gameMode: config.gameMode,
      available: detectAvailableBindings(c.env),
    });
    const logger = createLogger({
      requestId,
      environment: config.environment,
      method: c.req.method,
      path,
    });

    c.set('requestId', requestId);
    c.set('config', config);
    c.set('features', features);
    c.set('logger', logger);

    await next();

    c.header('x-request-id', requestId);
    c.header('x-robots-tag', 'noindex');
    logger.info('http.request', { status: c.res.status, durationMs: Date.now() - startedAt });
  });

  app.use('/api/*', async (c, next) => {
    const { allowedOrigins } = c.get('config');
    const origin = c.req.header('origin');
    const allowed = origin !== undefined && allowedOrigins.includes(origin);

    if (c.req.method === 'OPTIONS') {
      const headers: Record<string, string> = {
        'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
        'access-control-allow-headers': 'content-type,authorization,turnstile-token',
        'access-control-max-age': '600',
        vary: 'origin',
      };
      if (allowed && origin) {
        headers['access-control-allow-origin'] = origin;
        headers['access-control-allow-credentials'] = 'true';
      }
      return c.body(null, 204, headers);
    }

    await next();
    c.header('vary', 'origin');
    if (allowed && origin) {
      c.header('access-control-allow-origin', origin);
      c.header('access-control-allow-credentials', 'true');
    }
  });

  app.route('/', healthRoutes);
  app.route('/', configRoutes);
  app.route('/', sessionRoutes);
  app.route('/', leaderboardRoutes);
  app.route('/', adminRoutes);
  app.route('/', wsRoutes);

  app.notFound((c) => {
    const requestId = c.get('requestId');
    return c.json(
      apiErrorBody(
        'not_found',
        `no route for ${c.req.method} ${new URL(c.req.url).pathname}`,
        requestId,
      ),
      404,
    );
  });

  app.onError((cause, c) => {
    const requestId = c.get('requestId');

    if (cause instanceof HttpError) {
      c.get('logger').warn('http.handled_error', { code: cause.code, message: cause.message });
      return c.json(apiErrorBody(cause.code, cause.message, requestId), cause.status);
    }

    c.get('logger').error('http.unhandled_error', {
      message: cause instanceof Error ? cause.message : String(cause),
      stack: cause instanceof Error ? cause.stack : undefined,
    });
    return c.json(apiErrorBody('internal', 'internal error', requestId), 500);
  });

  return app;
}
