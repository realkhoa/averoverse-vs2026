import { SAVE_SCHEMA_VERSION, type SaveEnvelope, saveEnvelopeSchema } from '@averoverse/protocol';
import { z } from 'zod';
import { err, ok, type Result } from './result';

/**
 * Save migrations.
 *
 * The scaffold ships exactly one version, so the chain is empty. The machinery
 * exists now because the expensive mistake is retrofitting versioning after
 * players already have saves: every future schema bump appends a step here and
 * never edits an old one.
 */
export interface SaveMigration {
  readonly from: number;
  readonly to: number;
  /** Pure: receives a deep-cloned state, returns the next state. */
  migrate(state: Record<string, unknown>): Record<string, unknown>;
}

export const SAVE_MIGRATIONS: readonly SaveMigration[] = [];

export type SaveMigrationError =
  | { code: 'not_a_save'; message: string }
  | { code: 'unsupported_version'; message: string; found: number }
  | { code: 'broken_chain'; message: string; from: number };

const versionProbe = z.object({ v: z.number().int().nonnegative() }).passthrough().safeParse;

export function migrateSave(
  raw: unknown,
  migrations: readonly SaveMigration[] = SAVE_MIGRATIONS,
): Result<SaveEnvelope, SaveMigrationError> {
  const probe = versionProbe(raw);
  if (!probe.success) {
    return err({ code: 'not_a_save', message: 'payload has no numeric schema version' });
  }

  let version = probe.data.v;
  let state: Record<string, unknown> = { ...probe.data };
  // Migrations operate on the payload, not on the version field; the chain owns
  // the version and re-attaches it after every step.
  delete state.v;

  if (version > SAVE_SCHEMA_VERSION) {
    return err({
      code: 'unsupported_version',
      message: `save was written by a newer build (v${version} > v${SAVE_SCHEMA_VERSION})`,
      found: version,
    });
  }

  while (version < SAVE_SCHEMA_VERSION) {
    const step = migrations.find((migration) => migration.from === version);
    if (!step) {
      return err({
        code: 'broken_chain',
        message: `no migration registered from v${version}`,
        from: version,
      });
    }
    state = { ...step.migrate(structuredClone(state)), v: step.to };
    version = step.to;
  }

  // Re-attach the current version: a save that was already current never went
  // through the loop, and the schema requires the field.
  const parsed = saveEnvelopeSchema.safeParse({ ...state, v: SAVE_SCHEMA_VERSION });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return err({
      code: 'not_a_save',
      message: `save does not match v${SAVE_SCHEMA_VERSION}: ${issue?.message ?? 'invalid'}`,
    });
  }

  return ok(parsed.data);
}
