import { z } from 'zod';
import { PROTOCOL_VERSION } from './version';

/**
 * HTTP contract. Every response body the API can return is described here so
 * the Worker handler and the client hook cannot drift apart.
 */

const timestamp = z.number().int().nonnegative();

export const errorCodeSchema = z.enum([
  'bad_request',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
  'not_implemented',
  'rate_limited',
  'feature_disabled',
  'internal',
]);

export const apiErrorSchema = z
  .object({
    error: z
      .object({
        code: errorCodeSchema,
        message: z.string(),
        requestId: z.string().optional(),
      })
      .strict(),
  })
  .strict();

export type ApiError = z.infer<typeof apiErrorSchema>;
export type ApiErrorCode = z.infer<typeof errorCodeSchema>;

export const healthSchema = z
  .object({
    status: z.literal('ok'),
    environment: z.string(),
    gameMode: z.string(),
    protocolVersion: z.literal(PROTOCOL_VERSION),
    now: timestamp,
  })
  .strict();

export const publicConfigSchema = z
  .object({
    protocolVersion: z.literal(PROTOCOL_VERSION),
    environment: z.string(),
    gameMode: z.string(),
    features: z.record(z.string(), z.boolean()),
    limits: z
      .object({
        maxFrameBytes: z.number().int().positive(),
        maxConnectionsPerRoom: z.number().int().positive(),
        offlineCapMs: z.number().int().positive(),
      })
      .strict(),
    /** Base URL for large binary assets served from R2 (empty = same origin). */
    assetsBaseUrl: z.string(),
  })
  .strict();

export const sessionSchema = z
  .object({
    playerId: z.uuid(),
    handle: z.string(),
    createdAt: timestamp,
    expiresAt: timestamp,
  })
  .strict();

export const guestSessionRequestSchema = z
  .object({
    handle: z.string().trim().min(2).max(24).optional(),
    /** Turnstile token; required when the turnstile feature is enabled. */
    turnstileToken: z.string().min(1).max(4096).optional(),
  })
  .strict();

export const leaderboardEntrySchema = z
  .object({
    rank: z.number().int().positive(),
    playerId: z.uuid(),
    handle: z.string(),
    score: z.number().int().nonnegative(),
  })
  .strict();

export const leaderboardSchema = z
  .object({
    seasonId: z.string(),
    entries: z.array(leaderboardEntrySchema),
    updatedAt: timestamp,
  })
  .strict();

export type Health = z.infer<typeof healthSchema>;
export type PublicConfig = z.infer<typeof publicConfigSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type GuestSessionRequest = z.infer<typeof guestSessionRequestSchema>;
export type Leaderboard = z.infer<typeof leaderboardSchema>;
