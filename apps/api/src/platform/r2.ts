import { err, ok, type Result } from '@averoverse/game-core';
import { notBound, type PlatformError, upstreamError } from './result';

/**
 * R2 object storage.
 *
 * Sprites, GLTF models, audio and replay archives: bytes that must not live in
 * git and must not be served by the Worker script itself. R2 has no egress fee,
 * which is the whole reason a 3D game can afford to ship assets from Cloudflare
 * instead of a third-party CDN.
 *
 * The bucket is private; public delivery goes through a custom domain + Cache
 * Rule, or through this Worker as an authenticated proxy.
 */
export async function putObject(
  bucket: R2Bucket | undefined,
  key: string,
  body: ArrayBuffer | ReadableStream | string,
  contentType: string,
): Promise<Result<{ key: string; size?: number }, PlatformError>> {
  if (!bucket) return err(notBound('ASSETS_BUCKET'));
  try {
    const object = await bucket.put(key, body, {
      httpMetadata: { contentType },
    });
    return ok({ key: object?.key ?? key, size: object?.size });
  } catch (cause) {
    return err(upstreamError(cause instanceof Error ? cause.message : 'R2 put failed'));
  }
}

export async function headObject(
  bucket: R2Bucket | undefined,
  key: string,
): Promise<Result<{ key: string; size: number } | null, PlatformError>> {
  if (!bucket) return err(notBound('ASSETS_BUCKET'));
  try {
    const object = await bucket.head(key);
    if (!object) return ok(null);
    return ok({ key: object.key, size: object.size });
  } catch (cause) {
    return err(upstreamError(cause instanceof Error ? cause.message : 'R2 head failed'));
  }
}

export function assetUrl(baseUrl: string, key: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  return base ? `${base}/${key}` : `/assets/${key}`;
}
