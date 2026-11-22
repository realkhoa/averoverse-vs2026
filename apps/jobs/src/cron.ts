import type { Logger } from '@averoverse/observability';

/**
 * Cron entry points.
 *
 * Two schedules, both housekeeping: an idle game must prune its own metered
 * tables (D1 bills storage and every row write) and it must never let a receipt
 * or audit table grow without bound. Gameplay-driven resets belong to Workflows,
 * which can retry a season rollover for hours; a cron invocation cannot.
 */
export const CRON_DAILY = '0 0 * * *';
export const CRON_MAINTENANCE = '0 3 * * *';

const RECEIPT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const AUDIT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

export interface ScheduledEventLike {
  readonly cron: string;
}

export interface CronDeps {
  pruneReceipts(retentionMs: number): Promise<number>;
  pruneAuditLog(retentionMs: number): Promise<number>;
  writeEvent(event: { name: string; value: number; dimension: string }): boolean;
  log: Logger;
}

export async function dailyHousekeeping(deps: CronDeps): Promise<{ prunedReceipts: number }> {
  const prunedReceipts = await deps.pruneReceipts(RECEIPT_RETENTION_MS);
  deps.writeEvent({
    name: 'system.daily_housekeeping',
    value: prunedReceipts,
    dimension: 'system',
  });
  deps.log.info('cron.daily_housekeeping', { prunedReceipts });
  return { prunedReceipts };
}

export async function maintenance(deps: CronDeps): Promise<{ prunedAuditRows: number }> {
  const prunedAuditRows = await deps.pruneAuditLog(AUDIT_RETENTION_MS);
  deps.writeEvent({ name: 'system.maintenance', value: prunedAuditRows, dimension: 'system' });
  deps.log.info('cron.maintenance', { prunedAuditRows });
  return { prunedAuditRows };
}

/**
 * Dispatch by cron expression.
 *
 * Matching on the expression (rather than on the hour of the day) keeps the
 * behaviour identical when a schedule is moved or duplicated across regions.
 */
export async function runScheduled(
  event: ScheduledEventLike,
  deps: CronDeps,
): Promise<Record<string, unknown>> {
  switch (event.cron) {
    case CRON_DAILY:
      return { job: 'daily_housekeeping', ...(await dailyHousekeeping(deps)) };
    case CRON_MAINTENANCE:
      return { job: 'maintenance', ...(await maintenance(deps)) };
    default:
      deps.log.warn('cron.unknown_schedule', { cron: event.cron });
      return { job: 'ignored', cron: event.cron };
  }
}
