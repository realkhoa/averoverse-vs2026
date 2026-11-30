import {
  DAY_PHASES,
  EFFECTS,
  EVENTS,
  FERTILIZERS,
  GREENHOUSE_PRICES,
  PRESTIGE_SHOP,
  PRESTIGE_UPGRADE_COSTS,
  SEEDS,
  SPRAYS,
  TOOLS,
  TREES,
  type MutantGardenAction,
  type MutantGardenState,
  type SeasonSnapshot,
} from '../src/mutant/mutantCatalog';
import {
  applyMutantGardenAction,
  createInitialMutantGarden,
  seasonAt,
  settleMutantGarden,
} from '../src/mutant/mutantEngine';

/**
 * @file worker/mutantGarden.ts
 * @brief Authoritative D1 persistence and action execution service for Mutant Garden.
 * @details Adapted from DynoFreeChat (MIT License, Copyright (c) 2026 Nguyen Ba Khoa).
 * Auto-initializes its isolated `mutant_gardens` D1 table idempotently and exposes
 * both REST and Durable Object WebSocket handlers cleanly.
 */

interface MutantGardenRow {
  owner_id: string;
  username: string;
  display_name: string;
  state_json: string;
  rev: number;
  updated_at: string;
}

let mutantSchemaInitialized = false;

/**
 * @brief Ensures the `mutant_gardens` D1 table exists idempotently before reads or writes.
 * @param db Cloudflare D1 database binding.
 */
async function ensureMutantGardenSchema(db: D1Database): Promise<void> {
  if (mutantSchemaInitialized) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS mutant_gardens (
          owner_id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          display_name TEXT NOT NULL,
          state_json TEXT NOT NULL,
          rev INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        )`,
      )
      .run();
    mutantSchemaInitialized = true;
  } catch {
    // Allow fallback retry if DB is transient
  }
}

/**
 * @brief Persists an updated MutantGardenState snapshot into Cloudflare D1 using upsert semantics.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Player owner ID.
 * @param username Player handle.
 * @param displayName Display name.
 * @param state Authoritative MutantGardenState.
 */
export async function saveMutantGardenRow(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  state: MutantGardenState,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO mutant_gardens (owner_id, username, display_name, state_json, rev, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(owner_id) DO UPDATE SET
         username = excluded.username,
         display_name = excluded.display_name,
         state_json = excluded.state_json,
         rev = excluded.rev,
         updated_at = excluded.updated_at`,
    )
    .bind(ownerId, username, displayName, JSON.stringify(state), state.rev, new Date().toISOString())
    .run();
}

/**
 * @brief Loads or creates a player's Mutant Garden synced cleanly with current weather & thirst/pest settlements.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player owner ID (user UUID or guest ID).
 * @param username Player username or guest handle.
 * @param displayName Player display name.
 * @param now Optional wall-clock timestamp override (defaults to `Date.now()`).
 * @return Synchronized {@link MutantGardenState} and active {@link SeasonSnapshot}.
 */
export async function loadOrCreateMutantGarden(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  now = Date.now(),
): Promise<{ readonly state: MutantGardenState; readonly season: SeasonSnapshot }> {
  await ensureMutantGardenSchema(db);
  const row = await db
    .prepare('SELECT owner_id, username, display_name, state_json, rev, updated_at FROM mutant_gardens WHERE owner_id = ?1 LIMIT 1')
    .bind(ownerId)
    .first<MutantGardenRow>();

  let state: MutantGardenState;
  let dirty = false;

  if (!row) {
    state = createInitialMutantGarden(ownerId, now);
    dirty = true;
  } else {
    try {
      const parsed = JSON.parse(row.state_json) as MutantGardenState;
      const settled = settleMutantGarden(parsed, now);
      state = settled.state;
      dirty = settled.changed;
    } catch {
      state = createInitialMutantGarden(ownerId, now);
      dirty = true;
    }
  }

  if (dirty) {
    await saveMutantGardenRow(db, ownerId, username, displayName, state);
  }

  return {
    state,
    season: seasonAt(now),
  };
}

/**
 * @brief Executes an authoritative Mutant Garden action inside Worker+D1 and persists any resulting state delta.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player owner ID.
 * @param username Player handle.
 * @param displayName Player display name.
 * @param action Discriminated {@link MutantGardenAction}.
 * @param now Optional server clock override.
 * @return Outcome envelope containing updated state, season snapshot, and actionLog.
 */
export async function executeMutantGardenAction(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  action: MutantGardenAction,
  now = Date.now(),
): Promise<{
  readonly ok: boolean;
  readonly state: MutantGardenState;
  readonly season: SeasonSnapshot;
  readonly actionLog: string;
  readonly error?: string;
  readonly errorCode?: string;
}> {
  const loaded = await loadOrCreateMutantGarden(db, ownerId, username, displayName, now);
  const res = applyMutantGardenAction(loaded.state, action, now);
  if (res.ok) {
    await saveMutantGardenRow(db, ownerId, username, displayName, res.state);
  }
  return {
    ok: res.ok,
    state: res.state,
    season: seasonAt(now),
    actionLog: res.actionLog,
    error: res.error,
    errorCode: res.errorCode,
  };
}

/**
 * @brief Builds static read-only catalog definitions exported at GET /api/mutant-garden/catalog.
 * @return Complete catalog object consumable by web and external native clients.
 */
export function getMutantGardenCatalog(): Record<string, unknown> {
  return {
    dayPhases: DAY_PHASES,
    seeds: SEEDS,
    trees: TREES,
    effects: EFFECTS,
    events: EVENTS,
    fertilizers: FERTILIZERS,
    sprays: SPRAYS,
    tools: TOOLS,
    prestigeShop: PRESTIGE_SHOP,
    prestigeUpgradeCosts: PRESTIGE_UPGRADE_COSTS,
    greenhousePrices: GREENHOUSE_PRICES,
  };
}
