/**
 * Wire versioning rules.
 *
 * The single source of truth for every number a client and a server must agree
 * on before they exchange a single byte. Bump `PROTOCOL_VERSION` only together
 * with a migration path in `messages.ts` — the server closes sockets that speak
 * a different version instead of guessing.
 */
export const PROTOCOL_VERSION = 1 as const;

/** Hard ceiling for one websocket frame. Anything bigger is dropped, not parsed. */
export const MAX_FRAME_BYTES = 16 * 1024;

/** Close codes in the 4000-4999 range are application-owned (RFC 6455 §7.4.2). */
export const WS_CLOSE = {
  protocolMismatch: 4001,
  unauthenticated: 4002,
  rateLimited: 4003,
  frameTooLarge: 4004,
  sessionReplaced: 4005,
  serverShutdown: 4100,
} as const;

export type WsCloseCode = (typeof WS_CLOSE)[keyof typeof WS_CLOSE];
