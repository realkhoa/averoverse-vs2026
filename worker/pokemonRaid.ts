/**
 * @file worker/pokemonRaid.ts
 * @brief Cooperative server-wide Pokémon World Raid Boss engine backed by atomic Cloudflare D1 tables.
 */

import type {
  PokemonBattleMove,
  PokemonOwnedInstance,
  PokemonRaidContributionEntry,
  PokemonRarity,
  PokemonStatSpread,
  PokemonTrainerState,
  PokemonWorldRaidBossSnapshot,
  PokemonWorldRaidOverview,
} from '../shared/types';
import {
  applyCareerDelta,
  applyQuestIncrement,
  applyRewardItemToBag,
  computeBattleDamage,
  computeScaledStats,
  createEmptyEvs,
  expForNextLevel,
  getDispatchedUidSet,
  getTrainerLevelCap,
  getVnDateKey,
  grantExpAndLevelUp,
  resolvePokemonRarity,
  rollAbilityForDex,
  rollIvsForRarity,
  rollRandomNature,
} from '../src/pokemon/pokemonEngine';
import { loadOrCreatePokemonTrainer, savePokemonTrainer } from './pokemon';

/** @brief Maximum cooperative World Raid Boss attack tickets granted per player per UTC+7 day. */
export const MAX_DAILY_RAID_TICKETS = 5;

/** @brief Active window duration (48 hours) before an undefeated World Raid Boss expires cleanly. */
export const WORLD_RAID_DURATION_MS = 48 * 60 * 60_000;

interface RaidRow {
  raid_id: string;
  boss_dex_id: number;
  boss_name: string;
  boss_title: string;
  boss_level: number;
  types_json: string;
  tera_type: string;
  max_hp: number;
  current_hp: number;
  started_at_ms: number;
  ends_at_ms: number;
  status: 'active' | 'defeated' | 'expired';
}

interface RaidContributionRow {
  raid_id: string;
  owner_id: string;
  username: string;
  display_name: string;
  total_damage: number;
  hits_count: number;
  claimed: number;
  updated_at: string;
}

interface WorldRaidTemplateSpec {
  id: string;
  dexId: number;
  name: string;
  title: string;
  level: number;
  types: string[];
  teraType: string;
  maxHp: number;
  rarity: PokemonRarity;
  baseStats: PokemonStatSpread;
  ability: string;
  moves: PokemonBattleMove[];
}

export const WORLD_RAID_BOSS_POOL: readonly WorldRaidTemplateSpec[] = [
  {
    id: 'mega-rayquaza',
    dexId: 384,
    name: 'rayquaza',
    title: 'Sky Apex Mega Rayquaza',
    level: 250,
    types: ['dragon', 'flying'],
    teraType: 'flying',
    maxHp: 35_000_000,
    rarity: 'legendary',
    baseStats: { hp: 105, atk: 180, def: 100, spa: 180, spd: 100, spe: 115 },
    ability: 'delta-stream',
    moves: [
      { name: 'dragon-ascent', type: 'flying', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'outrage', type: 'dragon', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'v-create', type: 'fire', category: 'physical', power: 140, accuracy: 95, pp: 10, maxPp: 10 },
    ],
  },
  {
    id: 'eternamax-eternatus',
    dexId: 890,
    name: 'eternatus',
    title: 'Eternamax Calamity Eternatus',
    level: 265,
    types: ['poison', 'dragon'],
    teraType: 'dragon',
    maxHp: 50_000_000,
    rarity: 'legendary',
    baseStats: { hp: 255, atk: 115, def: 180, spa: 145, spd: 180, spe: 130 },
    ability: 'pressure',
    moves: [
      { name: 'dynamax-cannon', type: 'dragon', category: 'special', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
    ],
  },
  {
    id: 'arceus-apex',
    dexId: 493,
    name: 'arceus',
    title: 'Creator Apex Arceus',
    level: 280,
    types: ['normal'],
    teraType: 'fairy',
    maxHp: 60_000_000,
    rarity: 'mythical',
    baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
    ability: 'multitype',
    moves: [
      { name: 'judgment', type: 'fairy', category: 'special', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'hyper-beam', type: 'normal', category: 'special', power: 130, accuracy: 90, pp: 10, maxPp: 10 },
      { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
  {
    id: 'ultra-necrozma',
    dexId: 800,
    name: 'necrozma',
    title: 'Radiant Eclipse Ultra Necrozma',
    level: 260,
    types: ['psychic', 'dragon'],
    teraType: 'psychic',
    maxHp: 45_000_000,
    rarity: 'legendary',
    baseStats: { hp: 97, atk: 167, def: 97, spa: 167, spd: 97, spe: 129 },
    ability: 'neuroforce',
    moves: [
      { name: 'photon-geyser', type: 'psychic', category: 'special', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'power-gem', type: 'rock', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
    ],
  },
];

let raidSchemaReady = false;

/**
 * @brief Ensures D1 tables `pokemon_world_raids` and `pokemon_raid_contributions` exist idempotently.
 * @param db Cloudflare D1 database binding.
 */
export async function ensureWorldRaidSchema(db: D1Database): Promise<void> {
  if (raidSchemaReady) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS pokemon_world_raids (
          raid_id TEXT PRIMARY KEY,
          boss_dex_id INTEGER NOT NULL,
          boss_name TEXT NOT NULL,
          boss_title TEXT NOT NULL,
          boss_level INTEGER NOT NULL,
          types_json TEXT NOT NULL,
          tera_type TEXT NOT NULL,
          max_hp INTEGER NOT NULL,
          current_hp INTEGER NOT NULL,
          started_at_ms INTEGER NOT NULL,
          ends_at_ms INTEGER NOT NULL,
          status TEXT NOT NULL
        )`,
      )
      .run();
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS pokemon_raid_contributions (
          raid_id TEXT NOT NULL,
          owner_id TEXT NOT NULL,
          username TEXT NOT NULL,
          display_name TEXT NOT NULL,
          total_damage INTEGER NOT NULL,
          hits_count INTEGER NOT NULL,
          claimed INTEGER NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (raid_id, owner_id)
        )`,
      )
      .run();
    raidSchemaReady = true;
  } catch {
    // Allow retries on transient D1 initialization issues
  }
}

/**
 * @brief Maps a raw D1 `pokemon_world_raids` row into a typed `PokemonWorldRaidBossSnapshot`.
 * @param row Raw SQLite row.
 * @return Typed `PokemonWorldRaidBossSnapshot`.
 */
function mapRaidRowToSnapshot(row: RaidRow): PokemonWorldRaidBossSnapshot {
  let types: string[] = ['normal'];
  try {
    const parsed = JSON.parse(row.types_json) as string[];
    if (Array.isArray(parsed) && parsed.length > 0) types = parsed;
  } catch {
    // Fallback cleanly
  }
  return {
    raidId: row.raid_id,
    bossDexId: row.boss_dex_id,
    bossName: row.boss_name,
    bossTitle: row.boss_title,
    bossLevel: row.boss_level,
    types,
    teraType: row.tera_type,
    maxHp: row.max_hp,
    currentHp: row.current_hp,
    startedAtMs: row.started_at_ms,
    endsAtMs: row.ends_at_ms,
    status: row.status,
  };
}

/**
 * @brief Ensures a live active World Raid Boss exists, rotating through `WORLD_RAID_BOSS_POOL` on expiry or defeat.
 * @param db Cloudflare D1 database binding.
 * @param nowMs Current epoch timestamp in milliseconds.
 * @return Active `RaidRow`.
 */
async function ensureActiveWorldRaid(db: D1Database, nowMs: number = Date.now()): Promise<RaidRow> {
  await ensureWorldRaidSchema(db);
  const { results } = await db
    .prepare(
      'SELECT raid_id, boss_dex_id, boss_name, boss_title, boss_level, types_json, tera_type, max_hp, current_hp, started_at_ms, ends_at_ms, status FROM pokemon_world_raids ORDER BY started_at_ms DESC LIMIT 10',
    )
    .all<RaidRow>();

  const rows = [...(results ?? [])].sort((a, b) => b.started_at_ms - a.started_at_ms);
  const active = rows.find((r) => r.status === 'active');

  if (active) {
    if (active.ends_at_ms > nowMs && active.current_hp > 0) {
      return active;
    }
    const nextStatus = active.current_hp <= 0 ? 'defeated' : 'expired';
    await db
      .prepare('UPDATE pokemon_world_raids SET status = ?1 WHERE raid_id = ?2 AND status = ?3')
      .bind(nextStatus, active.raid_id, 'active')
      .run();
  }

  const nextIndex = rows.length % WORLD_RAID_BOSS_POOL.length;
  const template = WORLD_RAID_BOSS_POOL[nextIndex] ?? WORLD_RAID_BOSS_POOL[0]!;
  const newRaid: RaidRow = {
    raid_id: `raid-${template.id}-${nowMs.toString(36)}`,
    boss_dex_id: template.dexId,
    boss_name: template.name,
    boss_title: template.title,
    boss_level: template.level,
    types_json: JSON.stringify(template.types),
    tera_type: template.teraType,
    max_hp: template.maxHp,
    current_hp: template.maxHp,
    started_at_ms: nowMs,
    ends_at_ms: nowMs + WORLD_RAID_DURATION_MS,
    status: 'active',
  };

  await db
    .prepare(
      `INSERT INTO pokemon_world_raids
       (raid_id, boss_dex_id, boss_name, boss_title, boss_level, types_json, tera_type, max_hp, current_hp, started_at_ms, ends_at_ms, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`,
    )
    .bind(
      newRaid.raid_id,
      newRaid.boss_dex_id,
      newRaid.boss_name,
      newRaid.boss_title,
      newRaid.boss_level,
      newRaid.types_json,
      newRaid.tera_type,
      newRaid.max_hp,
      newRaid.current_hp,
      newRaid.started_at_ms,
      newRaid.ends_at_ms,
      newRaid.status,
    )
    .run();

  return newRaid;
}

/**
 * @brief Resolves ordered damage contribution leaderboard rows for a specific Raid ID.
 * @param db Cloudflare D1 database binding.
 * @param raidId Target World Raid identifier.
 * @return Ordered array of `PokemonRaidContributionEntry`.
 */
async function getContributionsForRaid(
  db: D1Database,
  raidId: string,
): Promise<PokemonRaidContributionEntry[]> {
  const { results } = await db
    .prepare(
      'SELECT raid_id, owner_id, username, display_name, total_damage, hits_count, claimed, updated_at FROM pokemon_raid_contributions WHERE raid_id = ?1 ORDER BY total_damage DESC LIMIT 50',
    )
    .bind(raidId)
    .all<RaidContributionRow>();

  const sorted = [...(results ?? [])]
    .filter((r) => r.raid_id === raidId)
    .sort((a, b) => b.total_damage - a.total_damage || a.updated_at.localeCompare(b.updated_at));

  return sorted.map((r, idx) => ({
    rank: idx + 1,
    ownerId: r.owner_id,
    username: r.username,
    displayName: r.display_name || r.username,
    totalDamage: r.total_damage,
    hitsCount: r.hits_count,
    claimed: r.claimed === 1,
  }));
}

/**
 * @brief Computes today's consumed World Raid tickets from trainer state using `UTC+7` date keys.
 * @param state Trainer state snapshot.
 * @param nowMs Current epoch milliseconds.
 * @return Number of Raid attacks used today (`0..MAX_DAILY_RAID_TICKETS`).
 */
export function getRaidTicketsUsedToday(
  state: Pick<PokemonTrainerState, 'dailyRaidDate' | 'dailyRaidCount'>,
  nowMs: number = Date.now(),
): number {
  const today = getVnDateKey(nowMs);
  return state.dailyRaidDate === today ? Math.max(0, state.dailyRaidCount ?? 0) : 0;
}

/**
 * @brief Builds full server World Raid Boss overview including active boss, Top 25 damage board, and unclaimed finished raids.
 * @param db Cloudflare D1 database binding.
 * @param callerOwnerId Caller trainer ID.
 * @param username Caller username.
 * @param displayName Caller display name.
 * @param nowMs Current epoch milliseconds.
 * @return Hydrated `PokemonWorldRaidOverview`.
 */
export async function getWorldRaidOverview(
  db: D1Database,
  callerOwnerId: string,
  username: string,
  displayName: string,
  nowMs: number = Date.now(),
): Promise<PokemonWorldRaidOverview> {
  const activeRow = await ensureActiveWorldRaid(db, nowMs);
  const trainer = await loadOrCreatePokemonTrainer(db, callerOwnerId, username, displayName);
  const leaderboard = await getContributionsForRaid(db, activeRow.raid_id);
  const yourContribution = leaderboard.find((e) => e.ownerId === callerOwnerId) ?? null;

  const allRaidsRes = await db
    .prepare(
      'SELECT raid_id, boss_dex_id, boss_name, boss_title, boss_level, types_json, tera_type, max_hp, current_hp, started_at_ms, ends_at_ms, status FROM pokemon_world_raids ORDER BY started_at_ms DESC LIMIT 20',
    )
    .all<RaidRow>();
  const allRaids = [...(allRaidsRes.results ?? [])].sort((a, b) => b.started_at_ms - a.started_at_ms);

  const claimableRaids: PokemonWorldRaidOverview['claimableRaids'] = [];
  for (const rRow of allRaids) {
    if (rRow.status === 'active') continue;
    const contribs = await getContributionsForRaid(db, rRow.raid_id);
    const mine = contribs.find((c) => c.ownerId === callerOwnerId && c.totalDamage > 0 && !c.claimed);
    if (mine) {
      claimableRaids.push({
        raid: mapRaidRowToSnapshot(rRow),
        contribution: mine,
      });
    }
  }

  const recentFinishedRaids = allRaids
    .filter((r) => r.status !== 'active')
    .slice(0, 5)
    .map(mapRaidRowToSnapshot);

  return {
    activeRaid: mapRaidRowToSnapshot(activeRow),
    leaderboard: leaderboard.slice(0, 25),
    yourContribution,
    claimableRaids,
    recentFinishedRaids,
    dailyTicketsUsed: getRaidTicketsUsedToday(trainer, nowMs),
    dailyTicketsMax: MAX_DAILY_RAID_TICKETS,
    serverNowMs: nowMs,
  };
}

/**
 * @brief Executes one cooperative 5-turn World Raid strike against the active Raid Boss on D1.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Caller trainer ownerId.
 * @param username Caller handle.
 * @param displayName Caller display name.
 * @param partyIndices Optional indices inside trainer's Party selected for the strike.
 * @param rng Optional deterministic RNG for unit testing.
 * @param nowMs Current epoch milliseconds.
 * @return Result containing `ok`, updated `trainer`, `overview`, `damageDealt`, `raidDefeated`, `turnLogs`, and `actionLog`.
 */
export async function attackWorldRaidBoss(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  partyIndices?: number[],
  rng: () => number = Math.random,
  nowMs: number = Date.now(),
): Promise<{
  ok: boolean;
  trainer: PokemonTrainerState;
  overview: PokemonWorldRaidOverview;
  damageDealt: number;
  raidDefeated: boolean;
  turnLogs: string[];
  actionLog: string;
}> {
  const trainer = await loadOrCreatePokemonTrainer(db, ownerId, username, displayName);
  const overviewBefore = await getWorldRaidOverview(db, ownerId, username, displayName, nowMs);

  if (!trainer.starterChosen || trainer.party.length === 0) {
    return {
      ok: false,
      trainer,
      overview: overviewBefore,
      damageDealt: 0,
      raidDefeated: false,
      turnLogs: [],
      actionLog: 'Hãy chọn Starter Pokémon trước khi tham chiến World Raid!',
    };
  }

  const usedToday = getRaidTicketsUsedToday(trainer, nowMs);
  if (usedToday >= MAX_DAILY_RAID_TICKETS) {
    return {
      ok: false,
      trainer,
      overview: overviewBefore,
      damageDealt: 0,
      raidDefeated: false,
      turnLogs: [],
      actionLog: `Hôm nay đã dùng hết ${MAX_DAILY_RAID_TICKETS}/${MAX_DAILY_RAID_TICKETS} Vé Raid (reset 00:00 UTC+7)!`,
    };
  }

  const dispatched = getDispatchedUidSet(trainer);
  const eligibleIndices = trainer.party
    .map((mon, idx) => ({ mon, idx }))
    .filter(({ mon }) => mon && mon.level > 0 && !dispatched.has(mon.uid));

  const chosenSet = Array.isArray(partyIndices) && partyIndices.length > 0 ? new Set(partyIndices) : null;
  const squad = (chosenSet
    ? eligibleIndices.filter((e) => chosenSet.has(e.idx))
    : eligibleIndices
  ).slice(0, 6);

  if (squad.length === 0) {
    return {
      ok: false,
      trainer,
      overview: overviewBefore,
      damageDealt: 0,
      raidDefeated: false,
      turnLogs: [],
      actionLog: 'Không có Pokémon rảnh rỗi hợp lệ để xuất kích World Raid (tất cả đang đi Dispatch).',
    };
  }

  const activeRaid = overviewBefore.activeRaid;
  const bossSpec =
    WORLD_RAID_BOSS_POOL.find((b) => b.dexId === activeRaid.bossDexId) ?? WORLD_RAID_BOSS_POOL[0]!;
  const bossStats = computeScaledStats(bossSpec.baseStats, bossSpec.level, 'adamant', {
    hp: 31,
    atk: 31,
    def: 31,
    spa: 31,
    spd: 31,
    spe: 31,
  });

  // Simulate 5-turn cooperative strike using each member's highest expected damage move against Tera Boss
  const turnLogs: string[] = [];
  let rawDamage = 0;

  for (let turn = 1; turn <= 5; turn += 1) {
    const striker = squad[(turn - 1) % squad.length]!.mon;
    const moves = striker.moves.length > 0
      ? striker.moves
      : [{ name: 'tackle', type: 'normal', category: 'physical' as const, power: 40, accuracy: 100, pp: 35, maxPp: 35 }];

    let bestMove = moves[0]!;
    let bestDmg = -1;
    for (const mv of moves) {
      const probe = computeBattleDamage(
        {
          ...striker,
          isTerastallized: false,
        },
        {
          types: bossSpec.types,
          def: bossStats.def,
          spd: bossStats.spd,
          ability: bossSpec.ability,
          isTerastallized: true,
          teraType: bossSpec.teraType,
        },
        mv,
        () => 0.5,
      );
      if (probe.damage > bestDmg) {
        bestDmg = probe.damage;
        bestMove = mv;
      }
    }

    const hitRes = computeBattleDamage(
      striker,
      {
        types: bossSpec.types,
        def: bossStats.def,
        spd: bossStats.spd,
        ability: bossSpec.ability,
        isTerastallized: true,
        teraType: bossSpec.teraType,
      },
      bestMove,
      rng,
    );

    // Raid scale multiplier converts single-turn PvE hit into server boss HP scale while keeping level/type impact real
    const hitDamageSafe = Number.isFinite(hitRes.damage) ? hitRes.damage : 40;
    const raidStrikeDmg = hitRes.hit
      ? Math.max(5_000, Math.round(Math.max(40, hitDamageSafe) * 65 * (hitRes.critical ? 1.5 : 1)))
      : 0;
    rawDamage += raidStrikeDmg;
    turnLogs.push(
      raidStrikeDmg > 0
        ? `T${turn}: ${striker.name.toUpperCase()} dùng ${bestMove.name} (${hitRes.effectiveness}x${hitRes.critical ? ' CRIT!' : ''}) gây ${raidStrikeDmg.toLocaleString('en-US')} DMG!`
        : `T${turn}: ${striker.name.toUpperCase()} dùng ${bestMove.name} nhưng bị Boss né!`,
    );
  }

  const effectiveDamage = Math.min(activeRaid.currentHp, Math.max(1_000, rawDamage));
  const nextHp = Math.max(0, activeRaid.currentHp - effectiveDamage);
  const raidDefeated = nextHp <= 0;
  const nextStatus: 'active' | 'defeated' = raidDefeated ? 'defeated' : 'active';

  const updateRes = await db
    .prepare(
      'UPDATE pokemon_world_raids SET current_hp = MAX(0, current_hp - ?1), status = ?2 WHERE raid_id = ?3 AND status = ?4',
    )
    .bind(effectiveDamage, nextStatus, activeRaid.raidId, 'active')
    .run();

  if (updateRes.meta?.changes === 0) {
    const refreshed = await getWorldRaidOverview(db, ownerId, username, displayName, nowMs);
    return {
      ok: false,
      trainer,
      overview: refreshed,
      damageDealt: 0,
      raidDefeated: true,
      turnLogs: [],
      actionLog: 'World Boss vừa bị người chơi khác kết liễu ngay trước lượt của bạn — Boss mới đã xuất hiện!',
    };
  }

  const nowIso = new Date(nowMs).toISOString();
  await db
    .prepare(
      `INSERT INTO pokemon_raid_contributions
       (raid_id, owner_id, username, display_name, total_damage, hits_count, claimed, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 1, 0, ?6)
       ON CONFLICT(raid_id, owner_id) DO UPDATE SET
         username = excluded.username,
         display_name = excluded.display_name,
         total_damage = pokemon_raid_contributions.total_damage + excluded.total_damage,
         hits_count = pokemon_raid_contributions.hits_count + 1,
         updated_at = excluded.updated_at`,
    )
    .bind(activeRaid.raidId, ownerId, username, displayName, effectiveDamage, nowIso)
    .run();

  // Grant battle stipend EXP + Yen cleanly respecting Level Cap & updating career stats + quests
  const levelCap = getTrainerLevelCap(trainer);
  const stipendYen = 2_000;
  const expPerStriker = Math.max(800, Math.round(effectiveDamage / 250));
  const updatedParty = [...trainer.party];
  for (const { idx } of squad) {
    const mem = updatedParty[idx];
    if (mem) updatedParty[idx] = grantExpAndLevelUp(mem, expPerStriker, levelCap).mon;
  }

  const todayKey = getVnDateKey(nowMs);
  const leadStriker = squad[0]!.mon;
  const finishTag = raidDefeated ? ' 🏆 KẾT LIỄU WORLD BOSS!' : '';
  const actionLog = `🐉 RAID STRIKE (${bossSpec.title}): Gây ${effectiveDamage.toLocaleString('en-US')} DMG${finishTag} (+${stipendYen.toLocaleString('en-US')} ¥, +${expPerStriker.toLocaleString('en-US')} EXP)`;

  const nextTrainer: PokemonTrainerState = {
    ...trainer,
    yen: trainer.yen + stipendYen,
    party: updatedParty,
    dailyRaidDate: todayKey,
    dailyRaidCount: usedToday + 1,
    questBoard: applyQuestIncrement(trainer.questBoard, { boss_or_raid: 1 }, nowMs),
    careerStats: applyCareerDelta(trainer.careerStats, {
      totalRaidDamage: effectiveDamage,
      totalRaidsJoined: 1,
      leadUid: leadStriker.uid,
      leadTypes: leadStriker.types,
      leadWinsDelta: raidDefeated ? 1 : 0,
    }),
    logs: [actionLog, ...(trainer.logs ?? [])].slice(0, 30),
  };

  await savePokemonTrainer(db, ownerId, username, displayName, nextTrainer);
  const nextOverview = await getWorldRaidOverview(db, ownerId, username, displayName, nowMs);

  return {
    ok: true,
    trainer: nextTrainer,
    overview: nextOverview,
    damageDealt: effectiveDamage,
    raidDefeated,
    turnLogs,
    actionLog,
  };
}

/**
 * @brief Claims tiered completion rewards (Yen, BP, items, and Boss Clone Lv.70 drops) for a finished World Raid.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Caller trainer ownerId.
 * @param username Caller handle.
 * @param displayName Caller display name.
 * @param raidId Finished World Raid identifier.
 * @param rng Optional deterministic RNG.
 * @param nowMs Current epoch milliseconds.
 * @return Result with `ok`, updated `trainer`, `overview`, and `actionLog`.
 */
export async function claimWorldRaidReward(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  raidId: string,
  rng: () => number = Math.random,
  nowMs: number = Date.now(),
): Promise<{
  ok: boolean;
  trainer: PokemonTrainerState;
  overview: PokemonWorldRaidOverview;
  actionLog: string;
}> {
  await ensureWorldRaidSchema(db);
  const trainer = await loadOrCreatePokemonTrainer(db, ownerId, username, displayName);
  const overviewBefore = await getWorldRaidOverview(db, ownerId, username, displayName, nowMs);

  const raidRow = await db
    .prepare(
      'SELECT raid_id, boss_dex_id, boss_name, boss_title, boss_level, types_json, tera_type, max_hp, current_hp, started_at_ms, ends_at_ms, status FROM pokemon_world_raids WHERE raid_id = ?1 LIMIT 1',
    )
    .bind(raidId)
    .first<RaidRow>();

  if (!raidRow) {
    return { ok: false, trainer, overview: overviewBefore, actionLog: 'Không tìm thấy World Raid này.' };
  }
  if (raidRow.status === 'active') {
    return {
      ok: false,
      trainer,
      overview: overviewBefore,
      actionLog: 'World Boss vẫn đang chiến đấu! Chỉ có thể nhận thưởng sau khi Boss bị hạ hoặc hết giờ.',
    };
  }

  const leaderboard = await getContributionsForRaid(db, raidId);
  const myEntry = leaderboard.find((e) => e.ownerId === ownerId);
  if (!myEntry || myEntry.totalDamage <= 0) {
    return { ok: false, trainer, overview: overviewBefore, actionLog: 'Bạn chưa gây sát thương trong trận Raid này.' };
  }
  if (myEntry.claimed) {
    return { ok: false, trainer, overview: overviewBefore, actionLog: 'Bạn đã nhận thưởng trận Raid này rồi.' };
  }

  const claimUpdate = await db
    .prepare('UPDATE pokemon_raid_contributions SET claimed = 1 WHERE raid_id = ?1 AND owner_id = ?2 AND claimed = 0')
    .bind(raidId, ownerId)
    .run();
  if (claimUpdate.meta?.changes === 0) {
    return { ok: false, trainer, overview: overviewBefore, actionLog: 'Phần thưởng Raid đã được nhận trước đó.' };
  }

  const defeatedMult = raidRow.status === 'defeated' ? 1.0 : 0.5;
  let rewardYen = Math.round(25_000 * defeatedMult);
  let rewardBp = Math.round(12 * defeatedMult);
  let nextBag = applyRewardItemToBag(trainer.bag, { itemKey: 'rare-candy', itemQty: 3 });
  const rewardNotes = [`+${rewardYen.toLocaleString('en-US')} ¥`, `+${rewardBp} BP`, '+3x Rare Candy'];

  if (myEntry.rank === 1) {
    rewardYen += Math.round(50_000 * defeatedMult);
    rewardBp += Math.round(65 * defeatedMult);
    nextBag = applyRewardItemToBag(nextBag, { itemKey: 'gold-bottle-cap', itemQty: 1 });
    nextBag = applyRewardItemToBag(nextBag, { itemKey: 'masterBall', itemQty: 1 });
    rewardNotes.push('+1x Gold Bottle Cap', '+1x Master Ball');
  } else if (myEntry.rank <= 3) {
    rewardYen += Math.round(25_000 * defeatedMult);
    rewardBp += Math.round(35 * defeatedMult);
    nextBag = applyRewardItemToBag(nextBag, { itemKey: 'bottle-cap', itemQty: 2 });
    nextBag = applyRewardItemToBag(nextBag, { itemKey: 'tera-prism', itemQty: 1 });
    rewardNotes.push('+2x Bottle Cap', '+1x Tera Prism');
  } else if (myEntry.rank <= 10) {
    rewardYen += Math.round(10_000 * defeatedMult);
    rewardBp += Math.round(18 * defeatedMult);
    nextBag = applyRewardItemToBag(nextBag, { itemKey: 'bottle-cap', itemQty: 1 });
    rewardNotes.push('+1x Bottle Cap');
  } else {
    nextBag = applyRewardItemToBag(nextBag, { itemKey: 'tera-prism', itemQty: 1 });
    rewardNotes.push('+1x Tera Prism');
  }

  // Boss Clone Lv.70 drop for defeated Raid top contributors
  let cloneNote = '';
  const nextParty = [...trainer.party];
  const nextBox = [...trainer.box];
  const nextCaught = new Set(trainer.caughtDexIds ?? []);
  const cloneChance =
    raidRow.status !== 'defeated'
      ? 0
      : myEntry.rank === 1
        ? 1.0
        : myEntry.rank <= 3
          ? 0.45
          : myEntry.rank <= 10
            ? 0.15
            : 0.05;

  if (cloneChance > 0 && rng() < cloneChance) {
    const spec = WORLD_RAID_BOSS_POOL.find((b) => b.dexId === raidRow.boss_dex_id) ?? WORLD_RAID_BOSS_POOL[0]!;
    const cloneLevel = 70;
    const rarity = resolvePokemonRarity(spec.dexId, spec.baseStats, spec.rarity);
    const nature = rollRandomNature(rng);
    const ivs = rollIvsForRarity(rarity, rng);
    const evs = createEmptyEvs();
    const isShiny = rng() < 0.15;
    const scaled = computeScaledStats(spec.baseStats, cloneLevel, nature, ivs, evs, rarity);
    const cloneMon: PokemonOwnedInstance = {
      uid: `raidclone-${spec.dexId}-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      dexId: spec.dexId,
      name: spec.name,
      types: [...spec.types],
      teraType: spec.teraType,
      rarity,
      nature,
      ability: rollAbilityForDex(spec.dexId, rng) || spec.ability,
      ivs,
      evs,
      isShiny,
      status: null,
      statusTurns: 0,
      level: cloneLevel,
      exp: 0,
      nextLevelExp: expForNextLevel(cloneLevel),
      hp: scaled.maxHp,
      maxHp: scaled.maxHp,
      atk: scaled.atk,
      def: scaled.def,
      spa: scaled.spa,
      spd: scaled.spd,
      spe: scaled.spe,
      baseStats: { ...spec.baseStats },
      moves: spec.moves.map((m) => ({ ...m })),
    };

    const levelCap = getTrainerLevelCap(trainer);
    let dest = 'PC Box';
    if (nextParty.length < 6 && cloneLevel <= levelCap) {
      nextParty.push(cloneMon);
      dest = 'Party';
    } else {
      nextBox.push(cloneMon);
    }
    nextCaught.add(spec.dexId);
    cloneNote = ` | 🎁 Rơi ${isShiny ? '★ SHINY ' : ''}${spec.name.toUpperCase()} Clone Lv.${cloneLevel} -> ${dest}!`;
  }

  const actionLog = `🏆 NHẬN THƯỞNG WORLD RAID (Top #${myEntry.rank} · ${myEntry.totalDamage.toLocaleString('en-US')} DMG): ${rewardNotes.join(', ')}${cloneNote}`;
  const nextTrainer: PokemonTrainerState = {
    ...trainer,
    yen: trainer.yen + rewardYen,
    battlePoints: (trainer.battlePoints ?? 0) + rewardBp,
    bag: nextBag,
    party: nextParty,
    box: nextBox,
    caughtDexIds: Array.from(nextCaught),
    logs: [actionLog, ...(trainer.logs ?? [])].slice(0, 30),
  };

  await savePokemonTrainer(db, ownerId, username, displayName, nextTrainer);
  const nextOverview = await getWorldRaidOverview(db, ownerId, username, displayName, nowMs);

  return {
    ok: true,
    trainer: nextTrainer,
    overview: nextOverview,
    actionLog,
  };
}
