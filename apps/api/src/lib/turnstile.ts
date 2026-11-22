import { badRequest, featureDisabled, forbidden, HttpError } from './errors';
import { readSecrets } from './secrets';

/**
 * Turnstile server-side verification.
 *
 * The site key lives in the client bundle, the secret lives in the Worker. A
 * guest session costs very little to create, which is exactly why it is the
 * endpoint bots target: this check is enabled by the `turnstile` feature flag
 * and must fail closed when the secret is missing.
 */
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

interface SiteverifyResponse {
  success?: boolean;
  'error-codes'?: string[];
  challenge_ts?: string;
  hostname?: string;
}

export async function verifyTurnstile(
  env: Env,
  token: string | undefined,
  ip: string | null,
): Promise<void> {
  const secret = readSecrets(env).TURNSTILE_SECRET;
  if (typeof secret !== 'string' || secret.length === 0) {
    throw featureDisabled('turnstile');
  }
  if (!token) throw badRequest('turnstileToken is required when turnstile is enabled');

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set('remoteip', ip);

  let payload: SiteverifyResponse;
  try {
    const response = await fetch(SITEVERIFY_URL, { method: 'POST', body });
    payload = (await response.json()) as SiteverifyResponse;
  } catch {
    throw new HttpError('internal', 'turnstile verification is unreachable');
  }

  if (payload.success !== true) {
    const reasons = (payload['error-codes'] ?? []).join(', ') || 'unknown reason';
    throw forbidden(`turnstile rejected the token: ${reasons}`);
  }
}
