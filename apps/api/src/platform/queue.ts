import { err, ok } from '@averoverse/game-core';
import { type EconomyJob, QUEUES, type TelemetryJob } from '@averoverse/protocol';
import { notBound, type PlatformResult, upstreamError } from './result';

/**
 * Queue producers.
 *
 * Anything that must happen *after* the player got their answer goes here:
 * leaderboard reconciliation, economy telemetry fan-out, replay archival. The
 * request path stays fast and the consumer in `apps/jobs` can retry with
 * backoff — a failed queue send is reported, never swallowed.
 *
 * Payload shapes come from `@averoverse/protocol`, so producer and consumer
 * validate against the same schema.
 */
export async function sendEconomyJob(
  queue: Queue<EconomyJob> | undefined,
  job: EconomyJob,
): Promise<PlatformResult<void>> {
  if (!queue) return err(notBound(QUEUES.economy));
  try {
    await queue.send(job);
    return ok(undefined);
  } catch (cause) {
    return err(upstreamError(cause instanceof Error ? cause.message : 'queue send failed'));
  }
}

export async function sendTelemetry(
  queue: Queue<TelemetryJob> | undefined,
  job: TelemetryJob,
): Promise<PlatformResult<void>> {
  if (!queue) return err(notBound(QUEUES.telemetry));
  try {
    await queue.send(job);
    return ok(undefined);
  } catch (cause) {
    return err(upstreamError(cause instanceof Error ? cause.message : 'queue send failed'));
  }
}
