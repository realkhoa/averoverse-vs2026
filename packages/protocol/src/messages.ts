import { z } from 'zod';
import { PROTOCOL_VERSION } from './version';

const timestamp = z.number().int().nonnegative();

/**
 * Display handle. Unicode letters/digits/space plus `_` and `-`, 2-24 chars.
 * Normalisation (case folding, trimming) happens on the server; this schema
 * only enforces what a human may type.
 */
export const handleSchema = z
  .string()
  .trim()
  .min(2)
  .max(24)
  .regex(
    /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u,
    'handle may only contain letters, digits, space, _ and -',
  );

export const playerIdSchema = z.uuid();

/** Client-chosen action name; the payload is owned by `game-core`. */
export const actionNameSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9]*(\.[a-z0-9]+)*$/, 'action must look like "garden.harvest"');

const envelope = {
  v: z.literal(PROTOCOL_VERSION),
  seq: z.number().int().nonnegative(),
};

// ---------------------------------------------------------------------------
// client -> server
// ---------------------------------------------------------------------------

export const helloMessageSchema = z
  .object({
    ...envelope,
    t: z.literal('hello'),
    clientTime: timestamp,
    /** Optional resume token: the save revision the client already holds. */
    knownRevision: z.number().int().nonnegative().optional(),
  })
  .strict();

export const pingMessageSchema = z
  .object({ ...envelope, t: z.literal('ping'), clientTime: timestamp })
  .strict();

export const actionMessageSchema = z
  .object({
    ...envelope,
    t: z.literal('action'),
    action: actionNameSchema,
    payload: z.record(z.string(), z.unknown()).default({}),
    /** Client prediction id, echoed back in the matching ack/reject. */
    nonce: z.string().min(1).max(32).optional(),
  })
  .strict();

export const clientMessageSchema = z.discriminatedUnion('t', [
  helloMessageSchema,
  pingMessageSchema,
  actionMessageSchema,
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type HelloMessage = z.infer<typeof helloMessageSchema>;
export type ActionMessage = z.infer<typeof actionMessageSchema>;

// ---------------------------------------------------------------------------
// server -> client
// ---------------------------------------------------------------------------

export const serverErrorCodeSchema = z.enum([
  'bad_message',
  'protocol_mismatch',
  'unauthenticated',
  'rate_limited',
  'frame_too_large',
  'unknown_action',
  'feature_disabled',
  'internal',
]);

export const welcomeMessageSchema = z
  .object({
    ...envelope,
    t: z.literal('welcome'),
    playerId: playerIdSchema,
    handle: z.string(),
    serverTime: timestamp,
    /** Envelope snapshot; the client replaces its local copy with this. */
    save: z.record(z.string(), z.unknown()),
    /** Feature flags resolved server-side, so the client never guesses. */
    features: z.record(z.string(), z.boolean()),
  })
  .strict();

export const pongMessageSchema = z
  .object({
    ...envelope,
    t: z.literal('pong'),
    clientTime: timestamp,
    serverTime: timestamp,
  })
  .strict();

export const ackMessageSchema = z
  .object({
    ...envelope,
    t: z.literal('ack'),
    action: actionNameSchema,
    nonce: z.string().optional(),
    /** Authoritative revision after the mutation was applied. */
    revision: z.number().int().nonnegative(),
    serverTime: timestamp,
  })
  .strict();

export const rejectMessageSchema = z
  .object({
    ...envelope,
    t: z.literal('reject'),
    action: actionNameSchema,
    nonce: z.string().optional(),
    code: serverErrorCodeSchema,
    message: z.string(),
    /**
     * Server-authoritative snapshot to resync from. Present when the client's
     * prediction diverged, absent for pure validation errors.
     */
    save: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const noticeMessageSchema = z
  .object({
    ...envelope,
    t: z.literal('notice'),
    level: z.enum(['info', 'warn', 'error']),
    message: z.string(),
    serverTime: timestamp,
  })
  .strict();

export const serverMessageSchema = z.discriminatedUnion('t', [
  welcomeMessageSchema,
  pongMessageSchema,
  ackMessageSchema,
  rejectMessageSchema,
  noticeMessageSchema,
]);

export type ServerMessage = z.infer<typeof serverMessageSchema>;
export type WelcomeMessage = z.infer<typeof welcomeMessageSchema>;
export type AckMessage = z.infer<typeof ackMessageSchema>;
export type RejectMessage = z.infer<typeof rejectMessageSchema>;
export type ServerErrorCode = z.infer<typeof serverErrorCodeSchema>;
