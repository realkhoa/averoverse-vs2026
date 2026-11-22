import { createEmptySave, SAVE_SCHEMA_VERSION } from '@averoverse/protocol';
import { describe, expect, it } from 'vitest';
import { migrateSave, type SaveMigration } from '../src/save';

describe('migrateSave', () => {
  it('accepts a current-version save', () => {
    const save = createEmptySave(crypto.randomUUID(), 1_700_000_000_000);
    const result = migrateSave(save);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.v).toBe(SAVE_SCHEMA_VERSION);
  });

  it('rejects payloads that are not saves', () => {
    const result = migrateSave({ hello: 'world' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('not_a_save');
  });

  it('refuses a save from a newer build instead of silently dropping fields', () => {
    const result = migrateSave({ v: SAVE_SCHEMA_VERSION + 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('unsupported_version');
  });

  it('runs a registered migration chain in order', () => {
    const migrations: SaveMigration[] = [
      {
        from: 0,
        to: 1,
        // A migration rewrites the payload; the envelope's own version field is
        // owned by the chain, not by individual steps.
        migrate: (payload) => ({
          ...payload,
          state: { ...(payload.state as Record<string, unknown>), migratedBy: 'v0->v1' },
        }),
      },
    ];
    const legacy = {
      v: 0,
      playerId: crypto.randomUUID(),
      createdAt: 1,
      updatedAt: 1,
      lastAccruedAt: 1,
      revision: 0,
      state: {},
    };

    const result = migrateSave(legacy, migrations);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.state.migratedBy).toBe('v0->v1');
  });

  it('fails loudly when the chain has a hole', () => {
    const result = migrateSave({ v: 0 }, []);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('broken_chain');
  });

  it('does not mutate the input payload', () => {
    const save = createEmptySave(crypto.randomUUID(), 1);
    const snapshot = structuredClone(save);
    migrateSave(save);
    expect(save).toEqual(snapshot);
  });
});
