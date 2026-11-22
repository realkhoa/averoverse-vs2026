import { MAX_FRAME_BYTES } from '@averoverse/protocol';

/**
 * Cost guards, expressed as constants instead of good intentions.
 *
 * Every number here exists because ignoring it costs money on a metered plan:
 * websocket messages are billed as Durable Object requests, D1 rows are billed
 * per write, and Durable Object duration is billed per GB-second.
 */
export const LIMITS = {
  /** One inbound frame. Also enforced by the codec before parsing. */
  maxFrameBytes: MAX_FRAME_BYTES,
  /** Hard cap of live sockets per room; each socket may cost CPU and memory. */
  maxConnectionsPerRoom: 100,
  /**
   * Per-connection websocket budget: 5 messages per 1.5 seconds, which is
   * roughly 3.33 messages/second sustained after the burst.
   */
  wsBurst: 5,
  wsRefillPerSecond: 5 / 1.5,
  /** Offline accrual is settled lazily, but never for more than eight hours. */
  offlineCapMs: 8 * 60 * 60 * 1000,
  /** Refuse to persist a save larger than this; a growing save is a bug. */
  maxSaveBytes: 8 * 1024,
  /** Guest session creation, per IP, per minute. */
  guestRateLimit: { limit: 10, periodSeconds: 60 },
  /** Page size for public leaderboard reads. */
  leaderboardPageSize: 50,
  /** How stale a leaderboard read from KV may be. */
  leaderboardCacheSeconds: 30,
} as const;

/** Default timer used by a room alarm to settle accrual without a request. */
export const ACCRUAL_CHECKPOINT_MS = 5 * 60 * 1000;
