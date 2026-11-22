import type { Logger } from '@averoverse/observability';
import { type EconomyJob, economyJobSchema } from '@averoverse/protocol';

/**
 * Economy queue consumer.
 *
 * Queues deliver at-least-once, so every message is idempotent by construction:
 * the receipt row is claimed first, and a duplicate claim is an ack, not an
 * error. The handler is pure apart from the injected dependencies, which is what
 * lets it be unit tested without a Worker runtime.
 */
export type MessageOutcome = 'ack' | 'retry' | 'skip';

export interface QueueMessageLike {
  readonly id: string;
  readonly body: unknown;
  readonly attempts: number;
}

export interface EconomyConsumerDeps {
  /** Returns true only for the first caller for this receipt id. */
  claimReceipt(receiptId: string, kind: string): Promise<boolean>;
  writeEvent(event: { name: string; playerId: string; value: number }): void;
  log: Logger;
}

export async function handleEconomyMessage(
  message: QueueMessageLike,
  deps: EconomyConsumerDeps,
): Promise<MessageOutcome> {
  const parsed = economyJobSchema.safeParse(message.body);
  if (!parsed.success) {
    deps.log.warn('economy.invalid_payload', {
      messageId: message.id,
      attempts: message.attempts,
      issue: parsed.error.issues[0]?.message,
    });
    // Poison messages are removed instead of retried forever: a schema change
    // must not stall the whole queue behind one bad producer.
    return 'skip';
  }

  const job: EconomyJob = parsed.data;

  let claimed: boolean;
  try {
    claimed = await deps.claimReceipt(job.receiptId, job.kind);
  } catch {
    deps.log.warn('economy.receipt_unavailable', { receiptId: job.receiptId });
    return 'retry';
  }

  if (!claimed) {
    deps.log.info('economy.duplicate', { receiptId: job.receiptId, queueMessageId: message.id });
    return 'ack';
  }

  deps.writeEvent({
    name: `economy.${job.kind}`,
    playerId: job.playerId,
    value: message.attempts,
  });
  deps.log.info('economy.processed', { receiptId: job.receiptId, kind: job.kind });

  return 'ack';
}
