import { handleSchema } from '@averoverse/protocol';

/**
 * Identifier helpers. Player ids are UUIDv4 generated inside the Worker, so a
 * client can never choose its own id and a forged cookie cannot point at
 * another player's Durable Object.
 */
export function newPlayerId(): string {
  return crypto.randomUUID();
}

/** Case/space folding used for the uniqueness index on handles. */
export function normalizeHandle(handle: string): string {
  return handle.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function handleFromRequest(raw: unknown, fallbackSeed: string): string {
  if (typeof raw === 'string') {
    const parsed = handleSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
  }
  return `nongdan-${fallbackSeed.slice(0, 8)}`;
}

/** Public request id: prefer Cloudflare's ray id so logs join the dashboard. */
export function requestIdFrom(request: Request): string {
  return request.headers.get('cf-ray') ?? crypto.randomUUID();
}
