import type { Logger } from '@averoverse/observability';
import { telemetryJobSchema } from '@averoverse/protocol';
import type { MessageOutcome, QueueMessageLike } from './economy';

/**
 * Telemetry queue consumer.
 *
 * Batches gameplay events into Analytics Engine. The queue exists so the game
 * request path never waits on telemetry and so a burst of events is billed as
 * one consumer invocation instead of hundreds of Worker requests.
 */
export interface TelemetryConsumerDeps {
  writeEvent(event: {
    name: string;
    playerId: string | null;
    value: number;
    dimension: string;
  }): boolean;
  log: Logger;
}

export async function handleTelemetryMessage(
  message: QueueMessageLike,
  deps: TelemetryConsumerDeps,
): Promise<MessageOutcome> {
  const parsed = telemetryJobSchema.safeParse(message.body);
  if (!parsed.success) {
    deps.log.warn('telemetry.invalid_payload', {
      messageId: message.id,
      issue: parsed.error.issues[0]?.message,
    });
    return 'skip';
  }

  const job = parsed.data;
  const written = deps.writeEvent({
    name: job.name,
    playerId: job.playerId,
    value: job.value,
    dimension: job.name,
  });

  // Telemetry is fire-and-forget: a missing Analytics Engine binding must not
  // turn into a retry storm for events nobody will look at.
  if (!written) {
    deps.log.debug('telemetry.unavailable', { name: job.name });
  }

  return 'ack';
}
