import { describe, expect, it } from 'vitest';
import { ConfigError, resolveRuntimeConfig } from '../src/env';

describe('resolveRuntimeConfig', () => {
  it('falls back to a local free-safe runtime when nothing is configured', () => {
    const config = resolveRuntimeConfig({});
    expect(config.environment).toBe('local');
    expect(config.gameMode).toBe('free-safe');
    expect(config.freeTierOnly).toBe(true);
    expect(config.allowedOrigins).toEqual([]);
  });

  it('splits and trims the origin allowlist', () => {
    const config = resolveRuntimeConfig({
      ALLOWED_ORIGINS: 'http://localhost:5173, https://game.example.com ,,',
    });
    expect(config.allowedOrigins).toEqual(['http://localhost:5173', 'https://game.example.com']);
  });

  it('rejects an unknown environment name', () => {
    expect(() => resolveRuntimeConfig({ ENVIRONMENT: 'prod-ish' })).toThrow(ConfigError);
  });

  it('rejects a non-string value instead of coercing it', () => {
    expect(() => resolveRuntimeConfig({ ALLOWED_ORIGINS: 42 })).toThrow(ConfigError);
  });

  it('marks full mode as billable', () => {
    const config = resolveRuntimeConfig({ GAME_MODE: 'full', ENVIRONMENT: 'production' });
    expect(config.freeTierOnly).toBe(false);
  });

  it('freezes the returned object', () => {
    const config = resolveRuntimeConfig({});
    expect(Object.isFrozen(config)).toBe(true);
  });
});
