import type { z } from 'zod';
import type { AppContext } from '../types';
import { badRequest } from './errors';

/**
 * Request body decoding.
 *
 * JSON parse failure and schema failure both become a 400 with the same body
 * shape, and the schema is always the one from `@averoverse/protocol`, so the
 * client and the server cannot disagree about what a valid request looks like.
 */
export async function readJsonBody<T>(c: AppContext, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw badRequest('request body must be valid JSON');
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw badRequest(
      issue ? `invalid body: ${issue.path.join('.') || 'root'} ${issue.message}` : 'invalid body',
    );
  }

  return parsed.data;
}

export function clientIp(c: AppContext): string {
  return c.req.header('cf-connecting-ip') ?? '0.0.0.0';
}

export function isWebSocketUpgrade(request: Request): boolean {
  return request.headers.get('upgrade')?.toLowerCase() === 'websocket';
}
