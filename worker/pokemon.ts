/**
 * @file worker/pokemon.ts
 * @brief Authoritative Cloudflare D1 persistence and PvE/Trainer action executor for AveroVerse Pokémon.
 */

import type {
  PokemonActionPayload,
  PokemonMirrorOpponent,
  PokemonPublicProfile,
  PokemonPvpLeaderboardEntry,
  PokemonPvpLeaderboardSnapshot,
  PokemonTowerGlobalDropEntry,
  PokemonTowerLeaderboardEntry,
  PokemonTowerLeaderboardSnapshot,
  PokemonTowerLootItem,
  PokemonTowerLootLogEntry,
  PokemonTrainerState,
} from '../shared/types';
import {
  applyCareerDelta,
  applyPokemonActionPure,
  applyQuestIncrement,
  computePvpEloDelta,
  computeTrainerAchievements,
  createInitialTrainerState,
  getPvpRankTier,
  getVnSeasonMonthInfo,
  normalizeTrainerState,
  resolveMvpAndTopTypes,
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
  let hydratedAction = action;
  if (action.type === 'start_mirror_pvp') {
    const cleanTarget = action.targetOwnerId.trim();
    if (!cleanTarget || cleanTarget === ownerId) {
      return {
        ok: false,
        state: current,
        actionLog: 'Không thể tự đấu Offline Mirror với chính mình!',
      };
    }
    let oppRow = await db
      .prepare(
        'SELECT owner_id, username, display_name, state_json, updated_at FROM pokemon_trainers WHERE owner_id = ?1 LIMIT 1',
      )
      .bind(cleanTarget)
      .first<PokemonTrainerRow>();
    if (!oppRow || oppRow.owner_id !== cleanTarget) {
      const scan = await db
        .prepare('SELECT owner_id, username, display_name, state_json, updated_at FROM pokemon_trainers LIMIT 250')
        .all<PokemonTrainerRow>();
      oppRow =
        (scan.results ?? []).find(
          (r) => r.owner_id === cleanTarget || r.username.toLowerCase() === cleanTarget.toLowerCase(),
        ) ?? null;
    }
    if (!oppRow) {
      return { ok: false, state: current, actionLog: 'Không tìm thấy đối thủ Mirror này trên hệ thống.' };
    }
    let oppState: PokemonTrainerState;
    try {
      oppState = normalizeTrainerState(JSON.parse(oppRow.state_json) as PokemonTrainerState);
    } catch {
      return { ok: false, state: current, actionLog: 'Dữ liệu đội hình đối thủ không hợp lệ.' };
    }
    if (!oppState.starterChosen || oppState.party.length === 0) {
      return { ok: false, state: current, actionLog: 'Đối thủ Mirror chưa có đội hình hợp lệ.' };
    }
    hydratedAction = {
      type: 'start_mirror_pvp',
      targetOwnerId: oppRow.owner_id,
      targetDisplayName: oppRow.display_name || oppRow.username,
      targetUsername: oppRow.username,
      opponentParty: oppState.party.slice(0, 6),
    };
  }
  const res = applyPokemonActionPure(current, hydratedAction);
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
  const { seasonKey } = getVnSeasonMonthInfo();

  if (winRow && winState) {
    winState.pvpWins = (winState.pvpWins ?? 0) + 1;
    winState.pvpElo = eloRes.winnerNext;
    winState.yen = (winState.yen ?? 0) + 1_000;
    const prevSeasonGames = winState.pvpSeasonKey === seasonKey ? (winState.pvpSeasonGames ?? 0) : 0;
    const prevPeak = winState.pvpSeasonKey === seasonKey ? (winState.pvpSeasonPeakElo ?? eloRes.winnerNext) : eloRes.winnerNext;
    winState.pvpSeasonKey = seasonKey;
    winState.pvpSeasonGames = prevSeasonGames + 1;
    winState.pvpSeasonPeakElo = Math.max(prevPeak, eloRes.winnerNext);
    const leadWin = winState.party?.[winState.activePartyIndex ?? 0] ?? winState.party?.[0];
    winState.careerStats = applyCareerDelta(winState.careerStats, {
      pvpOnlineWins: 1,
      leadUid: leadWin?.uid,
      leadTypes: leadWin?.types,
      leadWinsDelta: 1,
    });
    winState.questBoard = applyQuestIncrement(winState.questBoard, { pvp_or_mirror: 3 });
    winState.logs = [
      `Thắng trận PvP! (+1,000 ¥, +${eloRes.delta} ELO -> ${eloRes.winnerNext})`,
      ...(winState.logs ?? []),
    ].slice(0, 30);
    await savePokemonTrainer(db, winRow.owner_id, winRow.username, winRow.display_name, winState);
  }

  if (loseRow && loseState) {
    loseState.pvpLosses = (loseState.pvpLosses ?? 0) + 1;
    loseState.pvpElo = eloRes.loserNext;
    const prevLoseGames = loseState.pvpSeasonKey === seasonKey ? (loseState.pvpSeasonGames ?? 0) : 0;
    const prevLosePeak = loseState.pvpSeasonKey === seasonKey ? (loseState.pvpSeasonPeakElo ?? 1000) : 1000;
    loseState.pvpSeasonKey = seasonKey;
    loseState.pvpSeasonGames = prevLoseGames + 1;
    loseState.pvpSeasonPeakElo = Math.max(prevLosePeak, eloRes.loserNext);
    loseState.careerStats = applyCareerDelta(loseState.careerStats, {
      pvpOnlineLosses: 1,
    });
    loseState.logs = [`Thua trận PvP (-${eloRes.delta} ELO -> ${eloRes.loserNext}).`, ...(loseState.logs ?? [])].slice(
      0,
      30,
    );
    await savePokemonTrainer(db, loseRow.owner_id, loseRow.username, loseRow.display_name, loseState);
  }

  return { winnerElo: eloRes.winnerNext, loserElo: eloRes.loserNext, delta: eloRes.delta };
}

/**
 * @brief Queries Cloudflare D1 `pokemon_trainers` and ranks players by Infinite Battle Tower record.
 * @param db Cloudflare D1 database binding.
 * @param callerOwnerId Optional trainer ownerId to compute personal rank (`yourRank`).
 * @return Snapshot containing top 25 climbers, total climber count, and caller standing.
 */
export async function getPokemonTowerLeaderboard(
  db: D1Database,
  callerOwnerId?: string,
): Promise<PokemonTowerLeaderboardSnapshot> {
  await ensurePokemonTable(db);
  const { results } = await db
    .prepare('SELECT owner_id, username, display_name, state_json, updated_at FROM pokemon_trainers LIMIT 200')
    .all<PokemonTrainerRow>();

  const rows: Array<Omit<PokemonTowerLeaderboardEntry, 'rank'>> = [];
  const globalDropsPool: PokemonTowerGlobalDropEntry[] = [];
  let callerBestFloor = 0;

  const rarePriority = (key: string): number =>
    key === 'gold-bottle-cap' ? 3 : key === 'master-ball' ? 2 : key === 'bottle-cap' ? 1 : 0;

  for (const row of results ?? []) {
    try {
      const state = JSON.parse(row.state_json) as Partial<PokemonTrainerState>;
      const bestFloor = typeof state.battleTowerBest === 'number' ? state.battleTowerBest : 0;
      if (callerOwnerId && row.owner_id === callerOwnerId) {
        callerBestFloor = bestFloor;
      }
      if (bestFloor <= 0) continue;

      const party = Array.isArray(state.party) ? state.party : [];
      const activeIdx = typeof state.activePartyIndex === 'number' ? state.activePartyIndex : 0;
      const lead = party[activeIdx] ?? party[0];

      const rawLogs: PokemonTowerLootLogEntry[] = Array.isArray(state.towerLootLogs)
        ? state.towerLootLogs.filter(
            (l): l is PokemonTowerLootLogEntry =>
              Boolean(l && typeof l.floor === 'number' && Array.isArray(l.items)),
          )
        : [];
      const recentLootLogs = rawLogs.slice(0, 10);

      // Aggregate climber's looted items across stored logs prioritizing rare milestone drops
      const summaryMap = new Map<string, PokemonTowerLootItem>();
      for (const logEntry of rawLogs) {
        for (const it of logEntry.items) {
          if (!it?.key || typeof it.qty !== 'number' || it.qty <= 0) continue;
          const prev = summaryMap.get(it.key);
          if (prev) {
            prev.qty += it.qty;
          } else {
            summaryMap.set(it.key, { key: it.key, name: it.name || it.key, qty: it.qty });
          }
        }
      }
      const topLootSummary = Array.from(summaryMap.values())
        .sort((a, b) => rarePriority(b.key) - rarePriority(a.key) || b.qty - a.qty)
        .slice(0, 6);

      const displayName = row.display_name || row.username;
      for (const logEntry of rawLogs.slice(0, 5)) {
        if (logEntry.items.length === 0) continue;
        globalDropsPool.push({
          ownerId: row.owner_id,
          username: row.username,
          displayName,
          floor: logEntry.floor,
          bp: logEntry.bp ?? 0,
          items: logEntry.items,
          atMs: typeof logEntry.atMs === 'number' ? logEntry.atMs : 0,
        });
      }

      rows.push({
        ownerId: row.owner_id,
        username: row.username,
        displayName,
        bestFloor,
        currentStreak: typeof state.battleTowerStreak === 'number' ? state.battleTowerStreak : 0,
        battlePoints: typeof state.battlePoints === 'number' ? state.battlePoints : 0,
        pvpElo: typeof state.pvpElo === 'number' ? state.pvpElo : 1000,
        leadName: lead?.name ?? 'unknown',
        leadLevel: lead?.level ?? 0,
        leadDexId: lead?.dexId ?? 25,
        updatedAt: row.updated_at ?? '',
        recentLootLogs,
        topLootSummary,
      });
    } catch {
      // Skip malformed JSON records cleanly
    }
  }

  rows.sort(
    (a, b) =>
      b.bestFloor - a.bestFloor ||
      b.currentStreak - a.currentStreak ||
      b.battlePoints - a.battlePoints ||
      b.pvpElo - a.pvpElo ||
      a.updatedAt.localeCompare(b.updatedAt),
  );

  globalDropsPool.sort((a, b) => b.atMs - a.atMs || b.floor - a.floor);

  const callerIndex = callerOwnerId ? rows.findIndex((r) => r.ownerId === callerOwnerId) : -1;
  const entries: PokemonTowerLeaderboardEntry[] = rows.slice(0, 25).map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));

  return {
    entries,
    totalClimbers: rows.length,
    yourRank: callerIndex >= 0 ? callerIndex + 1 : null,
    yourBestFloor: callerBestFloor,
    globalRecentDrops: globalDropsPool.slice(0, 15),
    generatedAt: new Date().toISOString(),
  };
}

/**
 * @brief Fetches a safe, public Trainer Profile Card by username or owner ID without exposing private inventories.
 * @param db Cloudflare D1 database binding.
 * @param identifier Target trainer username or `owner_id`.
 * @return Hydrated `PokemonPublicProfile` or null when no matching trainer exists.
 */
export async function getPublicTrainerProfile(
  db: D1Database,
  identifier: string,
): Promise<PokemonPublicProfile | null> {
  const clean = identifier.trim();
  if (!clean) return null;
  await ensurePokemonTable(db);
  let row = await db
    .prepare(
      'SELECT owner_id, username, display_name, state_json, updated_at FROM pokemon_trainers WHERE owner_id = ?1 LIMIT 1',
    )
    .bind(clean)
    .first<PokemonTrainerRow>();

  if (!row || (row.owner_id !== clean && row.username.toLowerCase() !== clean.toLowerCase())) {
    const allRes = await db
      .prepare('SELECT owner_id, username, display_name, state_json, updated_at FROM pokemon_trainers LIMIT 250')
      .all<PokemonTrainerRow>();
    row =
      (allRes.results ?? []).find(
        (r) => r.owner_id === clean || r.username.toLowerCase() === clean.toLowerCase(),
      ) ?? null;
  }
  if (!row) return null;

  let parsed: PokemonTrainerState;
  try {
    parsed = normalizeTrainerState(JSON.parse(row.state_json) as PokemonTrainerState);
  } catch {
    return null;
  }

  const { mvpMon, mvpWins } = resolveMvpAndTopTypes(parsed);
  const achievements = computeTrainerAchievements(parsed).map((a) => ({
    id: a.id,
    title: a.title,
    unlocked: a.unlocked,
    progress: a.progress,
  }));

  return {
    ownerId: row.owner_id,
    username: row.username,
    displayName: row.display_name || row.username,
    pvpElo: parsed.pvpElo ?? 1000,
    pvpWins: parsed.pvpWins ?? 0,
    pvpLosses: parsed.pvpLosses ?? 0,
    pveWins: parsed.pveWins ?? 0,
    battleTowerBest: parsed.battleTowerBest ?? 0,
    battleTowerStreak: parsed.battleTowerStreak ?? 0,
    caughtDexCount: parsed.caughtDexIds?.length ?? 0,
    defeatedBossZones: [...(parsed.defeatedBossZones ?? [])],
    careerStats: parsed.careerStats ?? {},
    mvpPokemon: mvpMon
      ? {
          uid: mvpMon.uid,
          dexId: mvpMon.dexId,
          name: mvpMon.name,
          nickname: mvpMon.nickname,
          level: mvpMon.level,
          isShiny: mvpMon.isShiny,
          teraType: mvpMon.teraType,
          wins: mvpWins,
        }
      : null,
    partyPreview: parsed.party.slice(0, 6).map((mon) => ({
      uid: mon.uid,
      dexId: mon.dexId,
      name: mon.name,
      nickname: mon.nickname,
      level: mon.level,
      types: Array.isArray(mon.types) ? [...mon.types] : ['normal'],
      teraType: mon.teraType,
      rarity: mon.rarity,
      isShiny: mon.isShiny,
    })),
    achievements,
  };
}

/**
 * @brief Queries D1 `pokemon_trainers` for active trainer squads eligible for Offline Async PvP Mirror battles.
 * @param db Cloudflare D1 database binding.
 * @param callerOwnerId Requester ownerId excluded from opponent results.
 * @return Up to 20 sorted `PokemonMirrorOpponent` records.
 */
export async function listMirrorOpponents(
  db: D1Database,
  callerOwnerId?: string,
): Promise<PokemonMirrorOpponent[]> {
  await ensurePokemonTable(db);
  const { results } = await db
    .prepare('SELECT owner_id, username, display_name, state_json, updated_at FROM pokemon_trainers LIMIT 200')
    .all<PokemonTrainerRow>();

  const list: PokemonMirrorOpponent[] = [];
  for (const row of results ?? []) {
    if (callerOwnerId && row.owner_id === callerOwnerId) continue;
    try {
      const state = normalizeTrainerState(JSON.parse(row.state_json) as PokemonTrainerState);
      if (!state.starterChosen || state.party.length === 0) continue;
      const party = state.party.slice(0, 6);
      const lead = party[state.activePartyIndex] ?? party[0]!;
      const avgLevel = Math.max(
        1,
        Math.round(party.reduce((sum, m) => sum + (m.level || 1), 0) / party.length),
      );
      list.push({
        ownerId: row.owner_id,
        username: row.username,
        displayName: row.display_name || row.username,
        pvpElo: state.pvpElo ?? 1000,
        battleTowerBest: state.battleTowerBest ?? 0,
        partyCount: party.length,
        avgLevel,
        leadName: lead.name,
        leadLevel: lead.level,
        leadDexId: lead.dexId,
        party,
      });
    } catch {
      // Skip malformed rows cleanly
    }
  }

  return list
    .sort((a, b) => b.avgLevel - a.avgLevel || b.pvpElo - a.pvpElo || b.battleTowerBest - a.battleTowerBest)
    .slice(0, 20);
}

/**
 * @brief Queries D1 `pokemon_trainers` and ranks Online Ranked PvP duelists for the current `YYYY-MM` season.
 * @param db Cloudflare D1 database binding.
 * @param callerOwnerId Optional caller ownerId to compute personal rank (`yourRank`) and ELO.
 * @return `PokemonPvpLeaderboardSnapshot` containing top 25 duelists and season countdown.
 */
export async function getPokemonPvpLeaderboard(
  db: D1Database,
  callerOwnerId?: string,
): Promise<PokemonPvpLeaderboardSnapshot> {
  await ensurePokemonTable(db);
  const { results } = await db
    .prepare('SELECT owner_id, username, display_name, state_json, updated_at FROM pokemon_trainers LIMIT 250')
    .all<PokemonTrainerRow>();

  const { seasonKey, seasonEndsInMs } = getVnSeasonMonthInfo();
  let yourElo = 1000;
  const rows: Array<Omit<PokemonPvpLeaderboardEntry, 'rank'>> = [];

  for (const row of results ?? []) {
    try {
      const state = JSON.parse(row.state_json) as Partial<PokemonTrainerState>;
      const elo = typeof state.pvpElo === 'number' ? state.pvpElo : 1000;
      const wins = typeof state.pvpWins === 'number' ? state.pvpWins : 0;
      const losses = typeof state.pvpLosses === 'number' ? state.pvpLosses : 0;
      if (callerOwnerId && row.owner_id === callerOwnerId) {
        yourElo = elo;
      }
      if (wins + losses === 0 && elo === 1000) continue;

      const party = Array.isArray(state.party) ? state.party : [];
      const activeIdx = typeof state.activePartyIndex === 'number' ? state.activePartyIndex : 0;
      const lead = party[activeIdx] ?? party[0];
      rows.push({
        ownerId: row.owner_id,
        username: row.username,
        displayName: row.display_name || row.username,
        pvpElo: elo,
        tier: getPvpRankTier(elo).tier,
        pvpWins: wins,
        pvpLosses: losses,
        battleTowerBest: typeof state.battleTowerBest === 'number' ? state.battleTowerBest : 0,
        leadName: lead?.name ?? 'unknown',
        leadLevel: lead?.level ?? 0,
        updatedAt: row.updated_at ?? '',
      });
    } catch {
      // Ignore corrupt rows
    }
  }

  rows.sort((a, b) => b.pvpElo - a.pvpElo || b.pvpWins - a.pvpWins || b.battleTowerBest - a.battleTowerBest);
  const yourIndex = callerOwnerId ? rows.findIndex((r) => r.ownerId === callerOwnerId) : -1;

  return {
    seasonKey,
    entries: rows.slice(0, 25).map((item, idx) => ({ rank: idx + 1, ...item })),
    totalPlayers: rows.length,
    yourRank: yourIndex >= 0 ? yourIndex + 1 : null,
    yourElo,
    seasonEndsInMs,
    generatedAt: new Date().toISOString(),
  };
}
