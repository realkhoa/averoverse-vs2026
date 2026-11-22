import { type ClientMessage, clientMessageSchema } from './messages';
import { MAX_FRAME_BYTES } from './version';

/**
 * Frame codec.
 *
 * Every inbound frame passes through here before any domain code sees it:
 * size check first (cheap), JSON parse second, schema validation third. The
 * result type carries the reason, so the websocket layer can answer with the
 * right close code instead of a generic error.
 */
export type DecodeFailure =
  | { code: 'frame_too_large'; message: string }
  | { code: 'bad_message'; message: string };

export type DecodeResult =
  | { ok: true; value: ClientMessage; bytes: number }
  | { ok: false; error: DecodeFailure };

const encoder = new TextEncoder();

export function encodeServerMessage(message: unknown): string {
  return JSON.stringify(message);
}

export function byteLength(frame: string | ArrayBuffer | Uint8Array): number {
  if (typeof frame === 'string') return encoder.encode(frame).byteLength;
  return frame.byteLength;
}

export function decodeClientMessage(frame: string | ArrayBuffer | Uint8Array): DecodeResult {
  const bytes = byteLength(frame);
  if (bytes > MAX_FRAME_BYTES) {
    return {
      ok: false,
      error: { code: 'frame_too_large', message: `frame exceeds ${MAX_FRAME_BYTES} bytes` },
    };
  }

  const text = typeof frame === 'string' ? frame : new TextDecoder().decode(frame);

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: { code: 'bad_message', message: 'frame is not valid JSON' } };
  }

  const result = clientMessageSchema.safeParse(parsed);
  if (!result.success) {
    const first = result.error.issues[0];
    return {
      ok: false,
      error: {
        code: 'bad_message',
        message: first ? `${first.path.join('.') || 'frame'}: ${first.message}` : 'invalid frame',
      },
    };
  }

  return { ok: true, value: result.data, bytes };
}
