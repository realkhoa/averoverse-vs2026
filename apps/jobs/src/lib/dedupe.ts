/**
 * Idempotency receipts for queue consumers.
 *
 * D1 is the only shared, strongly consistent store both Workers can reach, and
 * `INSERT ... ON CONFLICT DO NOTHING RETURNING` is an atomic claim: exactly one
 * caller gets the row back. That is the whole dedupe mechanism, and it costs
 * one row write per processed message.
 */
export async function claimReceipt(
  db: D1Database,
  receiptId: string,
  kind: string,
  now = Date.now(),
): Promise<boolean> {
  const row = await db
    .prepare(
      `INSERT INTO job_receipts (id, kind, processed_at)
       VALUES (?, ?, ?)
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
    )
    .bind(receiptId, kind, now)
    .first<{ id: string }>();
  return row !== null;
}

/** Drop receipts older than `retentionMs`; called from the maintenance cron. */
export async function pruneReceipts(
  db: D1Database,
  retentionMs: number,
  now = Date.now(),
): Promise<number> {
  const cutoff = now - retentionMs;
  const result = await db
    .prepare('DELETE FROM job_receipts WHERE processed_at < ?')
    .bind(cutoff)
    .run();
  return result.meta.changes ?? 0;
}
