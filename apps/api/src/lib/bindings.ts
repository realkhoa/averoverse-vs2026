import type { FeatureKey } from '@averoverse/config';
import { readSecrets } from './secrets';

/**
 * Binding discovery.
 *
 * The Worker always receives the union of every binding in `wrangler.jsonc`,
 * including ones a given deployment may not have provisioned. Feature flags are
 * derived from what is actually present here, so a missing AI binding can never
 * be reported as "enabled".
 *
 * The generated `Env` type declares every binding as present, because that is
 * what the config says; at runtime an unprovisioned resource can still be
 * undefined, which is why these checks are `Boolean(...)` probes and not
 * compile-time guarantees.
 */
export function detectAvailableBindings(env: Env): Partial<Record<FeatureKey, boolean>> {
  return {
    queues: Boolean(env.ECONOMY_QUEUE) && Boolean(env.TELEMETRY_QUEUE),
    // Workflows are owned by apps/jobs; the API only enqueues work for it.
    workflows: false,
    ai: Boolean(env.AI),
    vectorize: Boolean(env.LORE_INDEX),
    analyticsEngine: Boolean(env.GAME_EVENTS),
    turnstile: (readSecrets(env).TURNSTILE_SECRET ?? '').length > 0,
    r2PublicAssets: Boolean(env.ASSETS_BUCKET),
    images: false,
    stream: false,
    realtime: false,
  };
}

/** Presence map for the admin diagnostic endpoint. */
export function bindingStatus(env: Env): Record<string, boolean> {
  return {
    DB: Boolean(env.DB),
    CONFIG_KV: Boolean(env.CONFIG_KV),
    ASSETS_BUCKET: Boolean(env.ASSETS_BUCKET),
    PLAYER_FARM: Boolean(env.PLAYER_FARM),
    LOBBY: Boolean(env.LOBBY),
    ECONOMY_QUEUE: Boolean(env.ECONOMY_QUEUE),
    TELEMETRY_QUEUE: Boolean(env.TELEMETRY_QUEUE),
    GUEST_RATE_LIMIT: Boolean(env.GUEST_RATE_LIMIT),
    AI: Boolean(env.AI),
    LORE_INDEX: Boolean(env.LORE_INDEX),
    GAME_EVENTS: Boolean(env.GAME_EVENTS),
    ASSETS: Boolean(env.ASSETS),
  };
}
