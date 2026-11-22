import { z } from 'zod';

/**
 * Versioned save envelope.
 *
 * The authoritative save lives inside the player's Durable Object (SQLite
 * storage). This envelope is what travels over the wire and what gets written
 * to storage, so it carries its own version number: a save written by build N
 * must stay readable by build N+1 through the migration chain in game-core.
 */
export const SAVE_SCHEMA_VERSION = 1 as const;

const timestamp = z.number().int().nonnegative();

export const saveEnvelopeSchema = z
  .object({
    /** Envelope schema version, not the game protocol version. */
    v: z.literal(SAVE_SCHEMA_VERSION),
    playerId: z.uuid(),
    createdAt: timestamp,
    updatedAt: timestamp,
    /** Last moment offline accrual was settled. Never in the future. */
    lastAccruedAt: timestamp,
    /** Monotonic counter; every accepted mutation increments it by one. */
    revision: z.number().int().nonnegative(),
    /**
     * Game state payload. Intentionally an open record at the scaffold stage:
     * no gameplay is defined yet, and the shape belongs to `game-core`, not to
     * the transport layer.
     */
    state: z.record(z.string(), z.unknown()),
  })
  .strict();

export type SaveEnvelope = z.infer<typeof saveEnvelopeSchema>;

export function createEmptySave(playerId: string, now: number): SaveEnvelope {
  return {
    v: SAVE_SCHEMA_VERSION,
    playerId,
    createdAt: now,
    updatedAt: now,
    lastAccruedAt: now,
    revision: 0,
    state: {},
  };
}
