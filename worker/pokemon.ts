/**
 * @file worker/pokemon.ts
 * @brief Authoritative Cloudflare D1 persistence and PvE/Trainer action executor for AveroVerse Pokémon.
 */

import type { PokemonActionPayload, PokemonTrainerState } from '../shared/types';
import {
  applyPokemonActionPure,
  computePvpEloDelta,
  createInitialTrainerState,
  normalizeTrainerState,
} from '../src/pokemon/pokemonEngine';

interface PokemonTrainerRow {
  owner_id: string;
  username: string;
  display_name: string;
  state_json: string;
  updated_at: string;
}

/**
 * @brief Ensures the `pokemon_trainers` D1 table exists idempotently.
 * @param db Cloudflare D1 database binding.
 */
async function ensurePokemonTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS pokemon_trainers (
        owner_id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        display_name TEXT NOT NULL,
        state_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    )
    .run();
}

/**
 * @brief Loads or initializes a Trainer's authoritative PokemonTrainerState from D1.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player ID (user ID or guest ID).
 * @param username Player handle.
 * @param displayName Player display name.
 * @return Hydrated PokemonTrainerState.
 */
export async function loadOrCreatePokemonTrainer(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
): Promise<PokemonTrainerState> {
  await ensurePokemonTable(db);
  const row = await db
    .prepare(
      'SELECT owner_id, username, display_name, state_json, updated_at FROM pokemon_trainers WHERE owner_id = ?1 LIMIT 1',
    )
    .bind(ownerId)
    .first<PokemonTrainerRow>();

  if (!row) {
    const initial = createInitialTrainerState();
    await db
      .prepare(
        'INSERT INTO pokemon_trainers (owner_id, username, display_name, state_json, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)',
      )
      .bind(ownerId, username, displayName, JSON.stringify(initial), new Date().toISOString())
      .run();
    return initial;
  }

  try {
    return normalizeTrainerState(JSON.parse(row.state_json) as PokemonTrainerState);
  } catch {
    return createInitialTrainerState();
  }
}

/**
 * @brief Persists an updated PokemonTrainerState into D1.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player ID.
 * @param username Player handle.
 * @param displayName Player display name.
 * @param state Updated PokemonTrainerState.
 */
export async function savePokemonTrainer(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  state: PokemonTrainerState,
): Promise<void> {
  await ensurePokemonTable(db);
  await db
    .prepare(
      `INSERT INTO pokemon_trainers (owner_id, username, display_name, state_json, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(owner_id) DO UPDATE SET
         username = excluded.username,
         display_name = excluded.display_name,
         state_json = excluded.state_json,
         updated_at = excluded.updated_at`,
    )
    .bind(ownerId, username, displayName, JSON.stringify(state), new Date().toISOString())
    .run();
}

/**
 * @brief Executes an authoritative Trainer or PvE action and saves changes to D1.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player ID.
 * @param username Player handle.
 * @param displayName Player display name.
 * @param action Discriminated PokemonActionPayload.
 * @return Outcome with ok flag, updated state, and actionLog.
 */
export async function executePokemonAction(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  action: PokemonActionPayload,
): Promise<{ ok: boolean; state: PokemonTrainerState; actionLog: string }> {
  const current = await loadOrCreatePokemonTrainer(db, ownerId, username, displayName);
  const res = applyPokemonActionPure(current, action);
  if (res.ok) {
    await savePokemonTrainer(db, ownerId, username, displayName, res.state);
  }
  return res;
}

/**
 * @brief Records PvP win/loss outcomes and rewards Yen into both trainers' D1 records.
 * @param db Cloudflare D1 database binding.
 * @param winnerOwnerId Winning trainer's ownerId.
 * @param loserOwnerId Losing trainer's ownerId.
 */
export async function recordPokemonPvpOutcome(
  db: D1Database,
  winnerOwnerId: string,
  loserOwnerId: string,
): Promise<{ winnerElo: number; loserElo: number; delta: number }> {
  await ensurePokemonTable(db);
  const [winRow, loseRow] = await Promise.all([
    db
      .prepare('SELECT owner_id, username, display_name, state_json FROM pokemon_trainers WHERE owner_id = ?1 LIMIT 1')
      .bind(winnerOwnerId)
      .first<PokemonTrainerRow>(),
    db
      .prepare('SELECT owner_id, username, display_name, state_json FROM pokemon_trainers WHERE owner_id = ?1 LIMIT 1')
      .bind(loserOwnerId)
      .first<PokemonTrainerRow>(),
  ]);

  let winState: PokemonTrainerState | null = null;
  let loseState: PokemonTrainerState | null = null;
  if (winRow) {
    try {
      winState = JSON.parse(winRow.state_json) as PokemonTrainerState;
    } catch {
      // Ignore corrupt JSON
    }
  }
  if (loseRow) {
    try {
      loseState = JSON.parse(loseRow.state_json) as PokemonTrainerState;
    } catch {
      // Ignore corrupt JSON
    }
  }

  const eloRes = computePvpEloDelta(winState?.pvpElo ?? 1000, loseState?.pvpElo ?? 1000);

  if (winRow && winState) {
    winState.pvpWins = (winState.pvpWins ?? 0) + 1;
    winState.pvpElo = eloRes.winnerNext;
    winState.yen = (winState.yen ?? 0) + 1_000;
    winState.logs = [
      `Thắng trận PvP! (+1,000 ¥, +${eloRes.delta} ELO -> ${eloRes.winnerNext})`,
      ...(winState.logs ?? []),
    ].slice(0, 30);
    await savePokemonTrainer(db, winRow.owner_id, winRow.username, winRow.display_name, winState);
  }

  if (loseRow && loseState) {
    loseState.pvpLosses = (loseState.pvpLosses ?? 0) + 1;
    loseState.pvpElo = eloRes.loserNext;
    loseState.logs = [`Thua trận PvP (-${eloRes.delta} ELO -> ${eloRes.loserNext}).`, ...(loseState.logs ?? [])].slice(
      0,
      30,
    );
    await savePokemonTrainer(db, loseRow.owner_id, loseRow.username, loseRow.display_name, loseState);
  }

  return { winnerElo: eloRes.winnerNext, loserElo: eloRes.loserNext, delta: eloRes.delta };
}
