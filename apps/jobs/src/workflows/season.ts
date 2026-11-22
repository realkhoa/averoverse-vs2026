import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { createLogger } from '@averoverse/observability';

export interface SeasonWorkflowParams {
  seasonId: string;
}

/**
 * Season rollover.
 *
 * A Workflow, not a cron: each step is durable, retried independently and
 * observable. Payout for ten thousand players must survive a Worker eviction
 * halfway through — which is exactly what `step.do` buys.
 *
 * The scaffold implements the state machine (lock → freeze → close) against D1,
 * with every step idempotent: re-running the workflow after a crash re-checks
 * the season status instead of paying out twice.
 */
export class SeasonWorkflow extends WorkflowEntrypoint<Env, SeasonWorkflowParams> {
  readonly #log = createLogger({ component: 'SeasonWorkflow' });

  override async run(
    event: WorkflowEvent<SeasonWorkflowParams>,
    step: WorkflowStep,
  ): Promise<{ seasonId: string; status: string }> {
    const { seasonId } = event.payload;
    this.#log.info('season.workflow_started', { seasonId, instanceId: event.instanceId });

    const locked = await step.do('lock-season', async () => {
      const row = await this.env.DB.prepare(
        "UPDATE seasons SET status = 'settling' WHERE id = ? AND status = 'active' RETURNING id",
      )
        .bind(seasonId)
        .first<{ id: string }>();
      return row !== null;
    });

    if (!locked) {
      // Throwing makes the workflow fail visibly instead of silently "closing"
      // a season that was never active.
      throw new Error(`season ${seasonId} is not active; nothing to settle`);
    }

    const frozen = await step.do('freeze-leaderboard', async () => {
      const row = await this.env.DB.prepare(
        'SELECT COUNT(*) AS entries FROM leaderboard_entries WHERE season_id = ?',
      )
        .bind(seasonId)
        .first<{ entries: number }>();

      const entries = row?.entries ?? 0;
      await this.env.DB.prepare(
        `INSERT INTO content_versions (key, version, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at`,
      )
        .bind(`season.${seasonId}.entries`, entries, Date.now())
        .run();

      return { entries };
    });

    await step.do('close-season', async () => {
      await this.env.DB.prepare("UPDATE seasons SET status = 'closed', ends_at = ? WHERE id = ?")
        .bind(Date.now(), seasonId)
        .run();
      return 'closed';
    });

    this.#log.info('season.workflow_finished', { seasonId, entries: frozen.entries });
    return { seasonId, status: 'closed' };
  }
}
