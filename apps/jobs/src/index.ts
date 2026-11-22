import { createLogger } from '@averoverse/observability';
import { QUEUES } from '@averoverse/protocol';
import { handleEconomyMessage } from './consumers/economy';
import { handleTelemetryMessage } from './consumers/telemetry';
import { runScheduled } from './cron';
import { writeAnalyticsEvent } from './lib/analytics';
import { claimReceipt, pruneReceipts } from './lib/dedupe';
import { SeasonWorkflow } from './workflows/season';

/**
 * Background Worker.
 *
 * Owns everything that must not run inside a user's request: queue consumption,
 * scheduled housekeeping and multi-step workflows. Keeping it separate from
 * `apps/api` means a retry storm in the queue consumer can never starve the
 * request path of CPU budget.
 */
export { SeasonWorkflow };

const log = createLogger({ component: 'jobs' });

async function pruneAuditLog(db: D1Database, retentionMs: number): Promise<number> {
  const result = await db
    .prepare('DELETE FROM audit_log WHERE created_at < ?')
    .bind(Date.now() - retentionMs)
    .run();
  return result.meta.changes ?? 0;
}

export default {
  async fetch(): Promise<Response> {
    return Response.json({ status: 'ok', worker: 'averoverse-jobs' });
  },

  async queue(batch: MessageBatch<unknown>, env: Env): Promise<void> {
    for (const message of batch.messages) {
      try {
        const outcome =
          batch.queue === QUEUES.economy
            ? await handleEconomyMessage(message, {
                claimReceipt: (receiptId, kind) => claimReceipt(env.DB, receiptId, kind),
                writeEvent: (event) => void writeAnalyticsEvent(env, event),
                log,
              })
            : await handleTelemetryMessage(message, {
                writeEvent: (event) => writeAnalyticsEvent(env, event),
                log,
              });

        if (outcome === 'retry') {
          message.retry({ delaySeconds: 30 });
        } else {
          message.ack();
        }
      } catch (cause) {
        log.error('queue.unhandled_error', {
          queue: batch.queue,
          messageId: message.id,
          message: cause instanceof Error ? cause.message : String(cause),
        });
        message.retry({ delaySeconds: 60 });
      }
    }
  },

  async scheduled(event: ScheduledController, env: Env): Promise<void> {
    const summary = await runScheduled(event, {
      pruneReceipts: (retentionMs) => pruneReceipts(env.DB, retentionMs),
      pruneAuditLog: (retentionMs) => pruneAuditLog(env.DB, retentionMs),
      writeEvent: (payload) => writeAnalyticsEvent(env, payload),
      log,
    });

    log.info('cron.completed', { cron: event.cron, summary });
  },
} satisfies ExportedHandler<Env>;
