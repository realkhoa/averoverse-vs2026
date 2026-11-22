import type { FeatureMap, RuntimeConfig } from '@averoverse/config';
import type { Context } from 'hono';
import type { Logger } from './lib/logger';
import type { SessionClaims } from './lib/session';

/**
 * Per-request typed context.
 *
 * Everything a handler needs is resolved once by the request middleware and
 * read from `c.get(...)`: no handler re-parses configuration, and no handler
 * guesses a feature flag.
 */
export interface AppBindings {
  Bindings: Env;
  Variables: {
    requestId: string;
    config: RuntimeConfig;
    features: FeatureMap;
    logger: Logger;
    session: SessionClaims | undefined;
  };
}

export type AppContext = Context<AppBindings>;
