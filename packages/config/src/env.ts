import { z } from 'zod';

/**
 * Runtime environment resolution.
 *
 * Workers hand the whole binding surface to the script as `env`; this module
 * only owns the plain configuration variables, validates them once at the
 * request boundary and returns a frozen object the rest of the code can trust.
 */

export const environmentSchema = z.enum(['local', 'staging', 'production']);
export type Environment = z.infer<typeof environmentSchema>;

/**
 * `free-safe` never touches a product that requires Workers Paid: the app has
 * to stay fully functional (with features hidden) on the free plan.
 * `full` assumes Workers Paid and lets every binding that exists be used.
 */
export const gameModeSchema = z.enum(['free-safe', 'full']);
export type GameMode = z.infer<typeof gameModeSchema>;

const rawEnvSchema = z.object({
  ENVIRONMENT: environmentSchema,
  GAME_MODE: gameModeSchema,
  ALLOWED_ORIGINS: z.string(),
  ASSETS_BASE_URL: z.string(),
});

export interface RuntimeConfig {
  environment: Environment;
  gameMode: GameMode;
  /** Exact browser origins allowed to call the API with credentials. */
  allowedOrigins: readonly string[];
  /** Public base URL of the R2 asset bucket; empty string means same origin. */
  assetsBaseUrl: string;
  /** True when the deployment must never produce a bill. */
  freeTierOnly: boolean;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function readString(source: Record<string, unknown>, key: string, fallback: string): string {
  const value = source[key];
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return fallback;
  throw new ConfigError(`configuration variable ${key} must be a string`);
}

function parseOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function resolveRuntimeConfig(env: Record<string, unknown>): RuntimeConfig {
  const parsed = rawEnvSchema.safeParse({
    ENVIRONMENT: readString(env, 'ENVIRONMENT', 'local'),
    GAME_MODE: readString(env, 'GAME_MODE', 'free-safe'),
    ALLOWED_ORIGINS: readString(env, 'ALLOWED_ORIGINS', ''),
    ASSETS_BASE_URL: readString(env, 'ASSETS_BASE_URL', ''),
  });

  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ConfigError(`invalid runtime configuration: ${issue?.path.join('.') ?? 'env'}`);
  }

  return Object.freeze({
    environment: parsed.data.ENVIRONMENT,
    gameMode: parsed.data.GAME_MODE,
    allowedOrigins: Object.freeze(parseOrigins(parsed.data.ALLOWED_ORIGINS)),
    assetsBaseUrl: parsed.data.ASSETS_BASE_URL,
    freeTierOnly: parsed.data.GAME_MODE === 'free-safe',
  });
}
