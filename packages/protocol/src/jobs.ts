import { z } from 'zod';

/**
 * Queue payload contract.
 *
 * These schemas are the handshake between the API Worker (producer) and the
 * jobs Worker (consumer). They live in the shared package on purpose: a
 * producer that silently changes a field is exactly how a queue fills with
 * poison messages.
 */

export const economyJobSchema = z
  .object({
    kind: z.enum(['match.settled', 'player.reward']),
    playerId: z.uuid(),
    /** Unique per logical operation; the consumer's idempotency key. */
    receiptId: z.string().min(1).max(128),
    payload: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export type EconomyJob = z.infer<typeof economyJobSchema>;

export const telemetryJobSchema = z
  .object({
    kind: z.literal('gameplay.event'),
    name: z.string().min(1).max(64),
    playerId: z.uuid().nullable(),
    value: z.number(),
    receivedAt: z.number().int().nonnegative(),
  })
  .strict();

export type TelemetryJob = z.infer<typeof telemetryJobSchema>;

/** Names must match `queues` in `apps/api/wrangler.jsonc` and `apps/jobs/wrangler.jsonc`. */
export const QUEUES = {
  economy: 'averoverse-economy',
  telemetry: 'averoverse-telemetry',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];
