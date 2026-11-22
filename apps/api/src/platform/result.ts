import type { Result } from '@averoverse/game-core';

/**
 * Platform adapters all fail the same way: a value, not an exception.
 *
 * Every product in the Cloudflare ecosystem is optional at some deployment
 * tier. Modelling "not bound" / "disabled" / "upstream broke" as data lets a
 * gameplay path degrade (hide the button, skip the analytics event) instead of
 * returning a 500 to a player who is mid-harvest.
 */
export type PlatformErrorCode = 'not_bound' | 'feature_disabled' | 'upstream_error';

export interface PlatformError {
  code: PlatformErrorCode;
  message: string;
}

export type PlatformResult<T> = Result<T, PlatformError>;

export function notBound(name: string): PlatformError {
  return { code: 'not_bound', message: `binding ${name} is not configured` };
}

export function upstreamError(message: string): PlatformError {
  return { code: 'upstream_error', message };
}
