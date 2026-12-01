/**
 * @file src/pokemon/pokemonEngine.ts
 * @brief Pure authoritative game engine for Pokémon PvE, catching, leveling, evolutions, and PvP turn resolution.
 * @details Shared between frontend UI and Cloudflare Worker / PokemonArenaDO with zero external JSON imports
 *          so Worker bundle size stays minimal.
 */

import type {
  PokemonActionPayload,
  PokemonBattleMove,
  PokemonEvolutionOption,
  PokemonOwnedInstance,
  PokemonRarity,
  PokemonStarterId,
  PokemonTrainerState,
  PokemonWildEncounter,
} from '../../shared/types';
import tmHmStaticRaw from './tmHmStatic.json';
import levelUpMovesStaticRaw from './levelUpMovesStatic.json';
import itemsCatalogRaw from './itemsCatalogStatic.json';
import naturesStaticRaw from './naturesStatic.json';
import abilitiesCatalogRaw from './abilitiesCatalogStatic.json';

export const MYTHICAL_DEX_IDS = new Set([
  151, 251, 385, 386, 489, 490, 491, 492, 493, 494, 647, 648, 649,
  719, 720, 721, 801, 802, 807, 808, 809, 893, 1025,
]);

export const LEGENDARY_DEX_IDS = new Set([
  144, 145, 146, 150, 243, 244, 245, 249, 250, 377, 378, 379, 380, 381, 382, 383, 384,
  480, 481, 482, 483, 484, 485, 486, 487, 488, 638, 639, 640, 641, 642, 643, 644, 645, 646,
  716, 717, 718, 772, 773, 785, 786, 787, 788, 789, 790, 791, 792, 800, 888, 889, 890,
  891, 892, 894, 895, 896, 897, 898, 905, 1001, 1002, 1003, 1004, 1007, 1008, 1014, 1015,
  1016, 1017, 1024,
]);

export const RARITY_CONFIG: Record<
  PokemonRarity,
  { label: string; spawnWeight: number; catchRate: number; rewardMultiplier: number }
> = {
  common: { label: 'COMMON', spawnWeight: 55, catchRate: 210, rewardMultiplier: 1.0 },
  uncommon: { label: 'UNCOMMON', spawnWeight: 28, catchRate: 145, rewardMultiplier: 1.15 },
  rare: { label: 'RARE', spawnWeight: 12, catchRate: 90, rewardMultiplier: 1.35 },
  epic: { label: 'EPIC', spawnWeight: 4, catchRate: 50, rewardMultiplier: 1.6 },
  legendary: { label: 'LEGENDARY', spawnWeight: 0.7, catchRate: 20, rewardMultiplier: 2.3 },
  mythical: { label: 'MYTHICAL', spawnWeight: 0.25, catchRate: 12, rewardMultiplier: 3.0 },
};

export const RARITY_BADGE_CLASS: Record<PokemonRarity, string> = {
  common: 'border-base-content/30 bg-base-300/60 text-base-content/80',
  uncommon: 'border-success/60 bg-success/15 text-success',
  rare: 'border-info/70 bg-info/15 text-info',
  epic: 'border-purple-400/75 bg-purple-500/20 text-purple-300',
  legendary: 'border-warning/80 bg-warning/20 text-warning',
  mythical: 'border-error/80 bg-error/20 text-error',
};

export const BASE_LEVEL_CAP = 12;

export interface WorldBossSpec {
  zoneId: string;
  zoneName: string;
  bossName: string;
  unlocksCap: number;
  requiresZoneId: string | null;
  rewardYen: number;
  rewardExp: number;
  dexId: number;
  pokemonName: string;
  types: string[];
  level: number;
  rarity: PokemonRarity;
  baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  moves: PokemonBattleMove[];
}

export const WORLD_BOSSES: WorldBossSpec[] = [
  {
    zoneId: 'route-1',
    zoneName: 'Route 01',
    bossName: 'Leader Brock',
    unlocksCap: 25,
    requiresZoneId: null,
    rewardYen: 2_000,
    rewardExp: 450,
    dexId: 95,
    pokemonName: 'onix',
    types: ['rock', 'ground'],
    level: 15,
    rarity: 'rare',
    baseStats: { hp: 35, atk: 45, def: 160, spa: 30, spd: 45, spe: 70 },
    moves: [
      { name: 'rock-slide', type: 'rock', category: 'physical', power: 75, accuracy: 90, pp: 10, maxPp: 10 },
      { name: 'bulldoze', type: 'ground', category: 'physical', power: 60, accuracy: 100, pp: 20, maxPp: 20 },
      { name: 'iron-tail', type: 'steel', category: 'physical', power: 100, accuracy: 75, pp: 15, maxPp: 15 },
      { name: 'bite', type: 'dark', category: 'physical', power: 60, accuracy: 100, pp: 25, maxPp: 25 },
    ],
  },
  {
    zoneId: 'cerulean',
    zoneName: 'Cerulean Sector',
    bossName: 'Leader Misty',
    unlocksCap: 45,
    requiresZoneId: 'route-1',
    rewardYen: 5_000,
    rewardExp: 2_000,
    dexId: 121,
    pokemonName: 'starmie',
    types: ['water', 'psychic'],
    level: 29,
    rarity: 'epic',
    baseStats: { hp: 60, atk: 75, def: 85, spa: 100, spd: 85, spe: 115 },
    moves: [
      { name: 'surf', type: 'water', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
  {
    zoneId: 'mt-silver',
    zoneName: 'Mt. Silver Node',
    bossName: 'Trainer Red',
    unlocksCap: 70,
    requiresZoneId: 'cerulean',
    rewardYen: 12_000,
    rewardExp: 6_000,
    dexId: 143,
    pokemonName: 'snorlax',
    types: ['normal'],
    level: 50,
    rarity: 'epic',
    baseStats: { hp: 160, atk: 110, def: 65, spa: 65, spd: 110, spe: 30 },
    moves: [
      { name: 'body-slam', type: 'normal', category: 'physical', power: 85, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'ice-punch', type: 'ice', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
  {
    zoneId: 'victory-road',
    zoneName: 'Victory Road',
    bossName: 'Champion Lance',
    unlocksCap: 100,
    requiresZoneId: 'mt-silver',
    rewardYen: 30_000,
    rewardExp: 18_000,
    dexId: 149,
    pokemonName: 'dragonite',
    types: ['dragon', 'flying'],
    level: 78,
    rarity: 'legendary',
    baseStats: { hp: 91, atk: 134, def: 95, spa: 100, spd: 100, spe: 80 },
    moves: [
      { name: 'outrage', type: 'dragon', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'hurricane', type: 'flying', category: 'special', power: 110, accuracy: 70, pp: 10, maxPp: 10 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'fire-punch', type: 'fire', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
    ],
  },
];

/**
 * @brief Returns the WorldBossSpec for a given wild zone ID, if defined.
 * @param zoneId Zone identifier (`route-1`, `cerulean`, `mt-silver`, `victory-road`).
 * @return Matching WorldBossSpec or undefined.
 */
export function getWorldBoss(zoneId: string): WorldBossSpec | undefined {
  return WORLD_BOSSES.find((b) => b.zoneId === zoneId);
}

/**
 * @brief Checks whether a wild zone is unlocked based on prior World Boss defeats.
 * @param state Trainer state containing `defeatedBossZones`.
 * @param zoneId Target zone ID.
 * @return True if the zone has no prerequisite boss or its prerequisite boss was defeated.
 */
export function isZoneUnlocked(
  state: Pick<PokemonTrainerState, 'defeatedBossZones'>,
  zoneId: string,
): boolean {
  const boss = getWorldBoss(zoneId);
  if (!boss || !boss.requiresZoneId) return true;
  return new Set(state.defeatedBossZones ?? []).has(boss.requiresZoneId);
}

/**
 * @brief Computes the trainer's current obedience/usage level cap based on defeated World Bosses.
 * @param state Trainer state (or subset containing `defeatedBossZones`).
 * @return Maximum Pokémon level allowed in party and combat (12..100).
 */
export function getTrainerLevelCap(state: Pick<PokemonTrainerState, 'defeatedBossZones'>): number {
  const defeated = new Set(state.defeatedBossZones ?? []);
  let cap = BASE_LEVEL_CAP;
  for (const boss of WORLD_BOSSES) {
    if (defeated.has(boss.zoneId) && boss.unlocksCap > cap) {
      cap = boss.unlocksCap;
    }
  }
  return cap;
}

/**
 * @brief Builds a PvE encounter snapshot for a World Boss battle.
 * @param zoneId Target zone ID.
 * @return Boss PokemonWildEncounter or null if zoneId has no boss.
 */
export function buildWorldBossEncounter(zoneId: string): PokemonWildEncounter | null {
  const boss = getWorldBoss(zoneId);
  if (!boss) return null;
  const scaled = computeScaledStats(boss.baseStats, boss.level);
  const bossHp = Math.round(scaled.maxHp * 2.4);
  return {
    uid: `boss-${boss.zoneId}-${Date.now()}`,
    dexId: boss.dexId,
    name: boss.pokemonName,
    types: [...boss.types],
    level: boss.level,
    hp: bossHp,
    maxHp: bossHp,
    atk: Math.round(scaled.atk * 1.25),
    def: Math.round(scaled.def * 1.2),
    spa: Math.round(scaled.spa * 1.25),
    spd: Math.round(scaled.spd * 1.2),
    spe: Math.round(scaled.spe * 1.15),
    baseStats: { ...boss.baseStats },
    moves: boss.moves.map((m) => ({ ...m })),
    catchRate: 0,
    zoneId: boss.zoneId,
    rarity: boss.rarity,
    isBoss: true,
    bossTitle: `${boss.bossName} (${boss.zoneName})`,
  };
}

/**
 * @brief Classifies a Pokémon into a rarity tier based on official Mythical/Legendary status or Base Stat Total.
 * @param dexId National Pokédex ID.
 * @param baseStatTotal Optional sum of the 6 base stats (defaults to tier estimate when omitted).
 * @return PokemonRarity tier.
 */
export function classifyPokemonRarity(dexId: number, baseStatTotal?: number): PokemonRarity {
  if (MYTHICAL_DEX_IDS.has(dexId)) return 'mythical';
  if (LEGENDARY_DEX_IDS.has(dexId)) return 'legendary';
  const bst = baseStatTotal ?? 420;
  if (bst >= 530) return 'epic';
  if (bst >= 440) return 'rare';
  if (bst >= 350) return 'uncommon';
  return 'common';
}

/**
 * @brief Selects `count` Pokémon IDs from a weighted rarity pool without uniform legendary inflation.
 * @param pool Candidate entries with `id` and `rarity`.
 * @param count Number of picks requested.
 * @param allowedRarities Set of allowed rarities for the zone.
 * @param rng Random generator in `[0, 1)`.
 * @return Array of selected Pokédex IDs.
 */
export function pickWeightedWildIds(
  pool: Array<{ id: number; rarity: PokemonRarity }>,
  count: number,
  allowedRarities: ReadonlySet<PokemonRarity>,
  rng: () => number = Math.random,
): number[] {
  const eligible = pool.filter((p) => allowedRarities.has(p.rarity));
  const source = eligible.length > 0 ? eligible : pool;
  if (source.length === 0) return [];

  const weights = source.map((p) => RARITY_CONFIG[p.rarity].spawnWeight);
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const picked: number[] = [];

  for (let k = 0; k < count; k += 1) {
    let r = rng() * totalWeight;
    let chosen = source[0]!.id;
    for (let i = 0; i < source.length; i += 1) {
      r -= weights[i]!;
      if (r <= 0) {
        chosen = source[i]!.id;
        break;
      }
    }
    picked.push(chosen);
  }
  return picked;
}

export interface StarterPreset {
  id: PokemonStarterId;
  dexId: number;
  name: string;
  types: string[];
  baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  moves: PokemonBattleMove[];
  nextEvolution?: { dexId: number; name: string; types: string[]; minLevel: number };
  evolutionBranches?: PokemonEvolutionOption[];
}

export const STARTER_PRESETS: Record<PokemonStarterId, StarterPreset> = {
  bulbasaur: {
    id: 'bulbasaur',
    dexId: 1,
    name: 'bulbasaur',
    types: ['grass', 'poison'],
    baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
    moves: [
      { name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 },
      { name: 'vine-whip', type: 'grass', category: 'physical', power: 45, accuracy: 100, pp: 25, maxPp: 25 },
      { name: 'razor-leaf', type: 'grass', category: 'physical', power: 55, accuracy: 95, pp: 25, maxPp: 25 },
      { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
    ],
    nextEvolution: { dexId: 2, name: 'ivysaur', types: ['grass', 'poison'], minLevel: 16 },
  },
  charmander: {
    id: 'charmander',
    dexId: 4,
    name: 'charmander',
    types: ['fire'],
    baseStats: { hp: 39, atk: 52, def: 43, spa: 60, spd: 50, spe: 65 },
    moves: [
      { name: 'scratch', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 },
      { name: 'ember', type: 'fire', category: 'special', power: 40, accuracy: 100, pp: 25, maxPp: 25 },
      { name: 'flame-burst', type: 'fire', category: 'special', power: 70, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
    ],
    nextEvolution: { dexId: 5, name: 'charmeleon', types: ['fire'], minLevel: 16 },
  },
  squirtle: {
    id: 'squirtle',
    dexId: 7,
    name: 'squirtle',
    types: ['water'],
    baseStats: { hp: 44, atk: 48, def: 65, spa: 50, spd: 64, spe: 43 },
    moves: [
      { name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 },
      { name: 'water-gun', type: 'water', category: 'special', power: 40, accuracy: 100, pp: 25, maxPp: 25 },
      { name: 'water-pulse', type: 'water', category: 'special', power: 60, accuracy: 100, pp: 20, maxPp: 20 },
      { name: 'bite', type: 'dark', category: 'physical', power: 60, accuracy: 100, pp: 25, maxPp: 25 },
    ],
    nextEvolution: { dexId: 8, name: 'wartortle', types: ['water'], minLevel: 16 },
  },
  pikachu: {
    id: 'pikachu',
    dexId: 25,
    name: 'pikachu',
    types: ['electric'],
    baseStats: { hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90 },
    moves: [
      { name: 'quick-attack', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 30, maxPp: 30 },
      { name: 'thunder-shock', type: 'electric', category: 'special', power: 40, accuracy: 100, pp: 30, maxPp: 30 },
      { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'iron-tail', type: 'steel', category: 'physical', power: 100, accuracy: 75, pp: 15, maxPp: 15 },
    ],
    nextEvolution: { dexId: 26, name: 'raichu', types: ['electric'], minLevel: 22 },
  },
  eevee: {
    id: 'eevee',
    dexId: 133,
    name: 'eevee',
    types: ['normal'],
    baseStats: { hp: 55, atk: 55, def: 50, spa: 45, spd: 65, spe: 55 },
    moves: [
      { name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 },
      { name: 'quick-attack', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 30, maxPp: 30 },
      { name: 'bite', type: 'dark', category: 'physical', power: 60, accuracy: 100, pp: 25, maxPp: 25 },
      { name: 'take-down', type: 'normal', category: 'physical', power: 90, accuracy: 85, pp: 20, maxPp: 20 },
    ],
    evolutionBranches: [
      { dexId: 134, name: 'vaporeon', types: ['water'], minLevel: 20, trigger: 'Water Stone' },
      { dexId: 135, name: 'jolteon', types: ['electric'], minLevel: 20, trigger: 'Thunder Stone' },
      { dexId: 136, name: 'flareon', types: ['fire'], minLevel: 20, trigger: 'Fire Stone' },
      { dexId: 196, name: 'espeon', types: ['psychic'], minLevel: 20, trigger: 'Friendship (Day)' },
      { dexId: 197, name: 'umbreon', types: ['dark'], minLevel: 20, trigger: 'Friendship (Night)' },
      { dexId: 470, name: 'leafeon', types: ['grass'], minLevel: 20, trigger: 'Leaf Stone' },
      { dexId: 471, name: 'glaceon', types: ['ice'], minLevel: 20, trigger: 'Ice Stone' },
      { dexId: 700, name: 'sylveon', types: ['fairy'], minLevel: 20, trigger: 'Affection' },
    ],
  },
};

export interface DispatchMissionSpec {
  id: string;
  name: string;
  durationMs: number;
  rewardExp: number;
  rewardYen: number;
  bonusLootText: string;
  baseSuccessRate: number;
  isLegendary?: boolean;
}

export const MAX_ACTIVE_DISPATCHES = 3;
export const MAX_DAILY_DISPATCHES = 10;
export const MAX_DAILY_LEGENDARY_DISPATCHES = 1;
const VN_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

const DISPATCH_RARITY_BONUS: Record<PokemonRarity, number> = {
  common: 0,
  uncommon: 0.04,
  rare: 0.08,
  epic: 0.14,
  legendary: 0.22,
  mythical: 0.28,
};

/**
 * @brief Returns the set of Pokémon UIDs currently occupied in active Dispatch jobs.
 * @param state Trainer state containing `dispatches`.
 * @return Set of dispatched Pokémon UIDs.
 */
export function getDispatchedUidSet(state: Pick<PokemonTrainerState, 'dispatches'>): Set<string> {
  return new Set((state.dispatches ?? []).map((d) => d.pokemonUid));
}

/**
 * @brief Computes Dispatch mission success probability (0.15..0.98) based on tier, Pokémon stats, level, and rarity.
 * @param mon Candidate Pokémon instance.
 * @param mission DispatchMissionSpec tier.
 * @return Success probability in `[0.15, 0.98]`.
 */
export function computeDispatchSuccessRate(
  mon: PokemonOwnedInstance,
  mission: DispatchMissionSpec,
): number {
  const statSum = mon.maxHp + mon.atk + mon.def + mon.spa + mon.spd + mon.spe;
  const statBonus = Math.min(0.28, mon.level * 0.004 + statSum / 2600);
  const rarity = mon.rarity ?? classifyPokemonRarity(mon.dexId);
  const rarityBonus = DISPATCH_RARITY_BONUS[rarity] ?? 0;
  return Math.max(0.15, Math.min(0.98, Number((mission.baseSuccessRate + statBonus + rarityBonus).toFixed(2))));
}

/**
 * @brief Returns the `YYYY-MM-DD` calendar day key in UTC+7 (`Asia/Ho_Chi_Minh`) for 00:00 midnight resets.
 * @param nowMs Current epoch timestamp in milliseconds.
 * @return Date string in `YYYY-MM-DD` format.
 */
export function getDispatchDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs + VN_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * @brief Computes today's Dispatch usage and remaining daily quota (resets at 00:00 UTC+7).
 * @param state Trainer state.
 * @param nowMs Current epoch timestamp in milliseconds.
 * @return `{ dayKey, usedToday, remainingToday, maxDaily, legendaryUsedToday, legendaryRemainingToday }`.
 */
export function getDispatchDailyStatus(
  state: Pick<
    PokemonTrainerState,
    'dailyDispatchDate' | 'dailyDispatchCount' | 'dailyLegendaryDispatchDate' | 'dailyLegendaryDispatchCount'
  >,
  nowMs: number = Date.now(),
): {
  dayKey: string;
  usedToday: number;
  remainingToday: number;
  maxDaily: number;
  legendaryUsedToday: number;
  legendaryRemainingToday: number;
} {
  const dayKey = getDispatchDayKey(nowMs);
  const usedToday = state.dailyDispatchDate === dayKey ? Math.max(0, state.dailyDispatchCount ?? 0) : 0;
  const legendaryUsedToday =
    state.dailyLegendaryDispatchDate === dayKey ? Math.max(0, state.dailyLegendaryDispatchCount ?? 0) : 0;
  return {
    dayKey,
    usedToday,
    remainingToday: Math.max(0, MAX_DAILY_DISPATCHES - usedToday),
    maxDaily: MAX_DAILY_DISPATCHES,
    legendaryUsedToday,
    legendaryRemainingToday: Math.max(0, MAX_DAILY_LEGENDARY_DISPATCHES - legendaryUsedToday),
  };
}

export const DISPATCH_MISSIONS: DispatchMissionSpec[] = [
  {
    id: 'patrol-1m',
    name: 'Route Patrol (1m)',
    durationMs: 60_000,
    rewardExp: 120,
    rewardYen: 450,
    bonusLootText: '+1 Red Ball & +1 Oran Berry',
    baseSuccessRate: 0.72,
  },
  {
    id: 'training-5m',
    name: 'Dojo Sparring (5m)',
    durationMs: 300_000,
    rewardExp: 480,
    rewardYen: 1_500,
    bonusLootText: '+1 Great Ball & +1 Sitrus Berry',
    baseSuccessRate: 0.58,
  },
  {
    id: 'expedition-15m',
    name: 'Mt. Silver Expedition (15m)',
    durationMs: 900_000,
    rewardExp: 1_500,
    rewardYen: 4_500,
    bonusLootText: '+1 Rare Candy & +2 Great Ball',
    baseSuccessRate: 0.42,
  },
  {
    id: 'league-30m',
    name: 'Legendary Raid (30m)',
    durationMs: 1_800_000,
    rewardExp: 3_500,
    rewardYen: 10_000,
    bonusLootText: '+2 Rare Candy, +1 Super Potion & +1 Evolution Stone',
    baseSuccessRate: 0.25,
    isLegendary: true,
  },
];

export const POKEMON_SHOP_PRICES: Record<string, number> = {
  redBall: 200,
  greatBall: 600,
  potion: 300,
  superPotion: 700,
  revive: 1200,
  'fire-stone': 25000,
  'water-stone': 25000,
  'thunder-stone': 25000,
  'leaf-stone': 25000,
  'moon-stone': 25000,
  'sun-stone': 25000,
  'shiny-stone': 28000,
  'dusk-stone': 28000,
  'dawn-stone': 28000,
};

export interface BagItemSpec {
  key: string;
  name: string;
  kind: 'ball' | 'medicine' | 'berry' | 'vitamin' | 'held' | 'loot' | 'stone' | 'tm' | 'hm';
  description: string;
  buyYen?: number;
  sellYen: number;
  catchMult?: number;
  healHp?: number;
  restorePp?: number;
  reviveHalf?: boolean;
  reviveFull?: boolean;
  levelUp?: boolean;
  expGrant?: number;
  vitaminStat?: 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'pp';
  stoneTypes?: string[];
  heldBoostType?: string;
  heldCategory?: 'physical' | 'special' | 'all' | 'leftovers';
  heldMult?: number;
  mintNature?: string;
  abilitySwitch?: 'species' | 'random';
}

export const BAG_ITEM_CATALOG: Record<string, BagItemSpec> = {
  potion: {
    key: 'potion',
    name: 'Potion',
    kind: 'medicine',
    description: 'Hồi +25 HP cho 1 Pokémon.',
    sellYen: 150,
    healHp: 25,
  },
  superPotion: {
    key: 'superPotion',
    name: 'Super Potion',
    kind: 'medicine',
    description: 'Hồi +60 HP cho 1 Pokémon.',
    sellYen: 350,
    healHp: 60,
  },
  revive: {
    key: 'revive',
    name: 'Revive',
    kind: 'medicine',
    description: 'Hồi sinh Pokémon bị gục với 50% Max HP.',
    sellYen: 600,
    reviveHalf: true,
  },
  'oran-berry': {
    key: 'oran-berry',
    name: 'Oran Berry',
    kind: 'berry',
    description: 'Quả mọng hồi +15 HP cho 1 Pokémon.',
    sellYen: 80,
    healHp: 15,
  },
  'sitrus-berry': {
    key: 'sitrus-berry',
    name: 'Sitrus Berry',
    kind: 'berry',
    description: 'Quả mọng hồi +35 HP cho 1 Pokémon.',
    sellYen: 180,
    healHp: 35,
  },
  'leppa-berry': {
    key: 'leppa-berry',
    name: 'Leppa Berry',
    kind: 'berry',
    description: 'Hồi +10 PP cho toàn bộ chiêu thức của 1 Pokémon.',
    sellYen: 200,
    restorePp: 10,
  },
  'razz-berry': {
    key: 'razz-berry',
    name: 'Razz Berry',
    kind: 'berry',
    description: 'Quả mọng thơm ngon có thể bán lấy 150 ¥ hoặc hồi +10 HP.',
    sellYen: 150,
    healHp: 10,
  },
  'pinap-berry': {
    key: 'pinap-berry',
    name: 'Pinap Berry',
    kind: 'berry',
    description: 'Quả dứa hiếm bán được 250 ¥ hoặc hồi +10 HP.',
    sellYen: 250,
    healHp: 10,
  },
  'rare-candy': {
    key: 'rare-candy',
    name: 'Rare Candy',
    kind: 'loot',
    description: 'Kẹo hiếm tăng ngay +1 Level cho Pokémon.',
    sellYen: 1_000,
    levelUp: true,
  },
  stardust: {
    key: 'stardust',
    name: 'Stardust',
    kind: 'loot',
    description: 'Bụi sao lấp lánh, bán lấy 800 ¥.',
    sellYen: 800,
  },
  nugget: {
    key: 'nugget',
    name: 'Nugget',
    kind: 'loot',
    description: 'Thỏi vàng ròng, bán lấy 1,500 ¥.',
    sellYen: 1_500,
  },
  'fire-stone': {
    key: 'fire-stone',
    name: 'Fire Stone',
    kind: 'stone',
    description: 'Đá Lửa giúp tiến hóa/đột biến nhánh hệ Fire ngay lập tức (+25% chỉ số gốc).',
    sellYen: 1_250,
    stoneTypes: ['fire'],
  },
  'water-stone': {
    key: 'water-stone',
    name: 'Water Stone',
    kind: 'stone',
    description: 'Đá Nước giúp tiến hóa/đột biến nhánh hệ Water ngay lập tức (+25% chỉ số gốc).',
    sellYen: 1_250,
    stoneTypes: ['water'],
  },
  'thunder-stone': {
    key: 'thunder-stone',
    name: 'Thunder Stone',
    kind: 'stone',
    description: 'Đá Sét giúp tiến hóa/đột biến nhánh hệ Electric ngay lập tức (+25% chỉ số gốc).',
    sellYen: 1_250,
    stoneTypes: ['electric'],
  },
  'leaf-stone': {
    key: 'leaf-stone',
    name: 'Leaf Stone',
    kind: 'stone',
    description: 'Đá Lá giúp tiến hóa/đột biến nhánh hệ Grass/Bug ngay lập tức (+25% chỉ số gốc).',
    sellYen: 1_250,
    stoneTypes: ['grass', 'bug'],
  },
  'moon-stone': {
    key: 'moon-stone',
    name: 'Moon Stone',
    kind: 'stone',
    description: 'Đá Mặt Trăng giúp tiến hóa/đột biến nhánh hệ Dark/Normal/Poison (+25% chỉ số gốc).',
    sellYen: 1_250,
    stoneTypes: ['dark', 'normal', 'poison'],
  },
  'sun-stone': {
    key: 'sun-stone',
    name: 'Sun Stone',
    kind: 'stone',
    description: 'Đá Mặt Trời giúp tiến hóa/đột biến nhánh hệ Psychic/Grass/Fire (+25% chỉ số gốc).',
    sellYen: 1_250,
    stoneTypes: ['psychic', 'grass', 'fire'],
  },
  'shiny-stone': {
    key: 'shiny-stone',
    name: 'Shiny Stone',
    kind: 'stone',
    description: 'Đá Ánh Sáng giúp tiến hóa/đột biến nhánh hệ Fairy/Flying (+25% chỉ số gốc).',
    sellYen: 1_400,
    stoneTypes: ['fairy', 'flying'],
  },
  'dusk-stone': {
    key: 'dusk-stone',
    name: 'Dusk Stone',
    kind: 'stone',
    description: 'Đá Bóng Tối giúp tiến hóa/đột biến nhánh hệ Ghost/Dark (+25% chỉ số gốc).',
    sellYen: 1_400,
    stoneTypes: ['ghost', 'dark'],
  },
  'dawn-stone': {
    key: 'dawn-stone',
    name: 'Dawn Stone',
    kind: 'stone',
    description: 'Đá Bình Minh giúp tiến hóa/đột biến nhánh hệ Ice/Fighting/Psychic (+25% chỉ số gốc).',
    sellYen: 1_400,
    stoneTypes: ['ice', 'fighting', 'psychic'],
  },
};

export const EVOLUTION_STONE_KEYS = [
  'fire-stone',
  'water-stone',
  'thunder-stone',
  'leaf-stone',
  'moon-stone',
  'sun-stone',
  'shiny-stone',
  'dusk-stone',
  'dawn-stone',
] as const;

export const BERRY_GROWTH_SPECS: Record<string, { name: string; durationMs: number; baseYield: number }> = {
  'oran-berry': { name: 'Oran Berry', durationMs: 60_000, baseYield: 2 },
  'leppa-berry': { name: 'Leppa Berry', durationMs: 90_000, baseYield: 2 },
  'razz-berry': { name: 'Razz Berry', durationMs: 90_000, baseYield: 2 },
  'pinap-berry': { name: 'Pinap Berry', durationMs: 120_000, baseYield: 2 },
  'sitrus-berry': { name: 'Sitrus Berry', durationMs: 120_000, baseYield: 2 },
};

interface CompiledItemRecord {
  key: string;
  name: string;
  category: string;
  kind: 'ball' | 'medicine' | 'berry' | 'vitamin' | 'stone' | 'held' | 'loot';
  description: string;
  buyYen: number;
  sellYen: number;
  catchMult?: number;
  healHp?: number;
  restorePp?: number;
  reviveHalf?: boolean;
  reviveFull?: boolean;
  levelUp?: boolean;
  expGrant?: number;
  vitaminStat?: 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'pp';
  stoneTypes?: string[];
  heldBoostType?: string;
  heldCategory?: 'physical' | 'special' | 'all' | 'leftovers';
  heldMult?: number;
  berryGrowthMs?: number;
  berryBaseYield?: number;
}

const COMPILED_ITEMS = itemsCatalogRaw as unknown as CompiledItemRecord[];
export const ALL_SHOP_ITEM_KEYS: string[] = [];

for (const item of COMPILED_ITEMS) {
  if (!BAG_ITEM_CATALOG[item.key]) {
    BAG_ITEM_CATALOG[item.key] = {
      key: item.key,
      name: item.name,
      kind: item.kind,
      description: item.description,
      buyYen: item.buyYen,
      sellYen: item.sellYen,
      catchMult: item.catchMult,
      healHp: item.healHp,
      restorePp: item.restorePp,
      reviveHalf: item.reviveHalf,
      reviveFull: item.reviveFull,
      levelUp: item.levelUp,
      expGrant: item.expGrant,
      vitaminStat: item.vitaminStat,
      stoneTypes: item.stoneTypes,
      heldBoostType: item.heldBoostType,
      heldCategory: item.heldCategory,
      heldMult: item.heldMult,
    };
  }
  if (item.buyYen > 0 && !(item.key in POKEMON_SHOP_PRICES)) {
    (POKEMON_SHOP_PRICES as Record<string, number>)[item.key] = item.buyYen;
  }
  if (item.buyYen > 0) {
    ALL_SHOP_ITEM_KEYS.push(item.key);
  }
  if (item.kind === 'berry' && !BERRY_GROWTH_SPECS[item.key]) {
    BERRY_GROWTH_SPECS[item.key] = {
      name: item.name,
      durationMs: item.berryGrowthMs ?? 120_000,
      baseYield: item.berryBaseYield ?? 2,
    };
  }
}

export const MAX_BERRY_PLOTS = 4;
export const MAX_TEAM_PRESETS = 10;

export interface TmHmSpec {
  key: string;
  code: string;
  name: string;
  isHm: boolean;
  price: number;
  move: PokemonBattleMove;
}

export const TM_HM_CATALOG: Record<string, TmHmSpec> = {};

for (const raw of tmHmStaticRaw as TmHmSpec[]) {
  TM_HM_CATALOG[raw.key] = raw;
  POKEMON_SHOP_PRICES[raw.key] = raw.price;
  BAG_ITEM_CATALOG[raw.key] = {
    key: raw.key,
    name: raw.name,
    kind: raw.isHm ? 'hm' : 'tm',
    description: `${raw.isHm ? 'HM (Dùng vĩnh viễn)' : 'TM (Dùng 1 lần)'}: Dạy chiêu ${raw.move.name} (${raw.move.type.toUpperCase()}, ${raw.move.category}, PWR ${raw.move.power ?? 0}).`,
    sellYen: raw.isHm ? 0 : Math.min(15_000, Math.floor(raw.price * 0.05)),
  };
}

export const TM_HM_KEYS = Object.keys(TM_HM_CATALOG);
export const TM_ONLY_KEYS = TM_HM_KEYS.filter((k) => !TM_HM_CATALOG[k]!.isHm);

const EXPLORE_LOOT_POOL: Array<{ key: string; bucket: 'berry' | 'loot' | 'redBall' | 'potion'; label: string }> = [
  { key: 'oran-berry', bucket: 'berry', label: 'Oran Berry' },
  { key: 'sitrus-berry', bucket: 'berry', label: 'Sitrus Berry' },
  { key: 'leppa-berry', bucket: 'berry', label: 'Leppa Berry' },
  { key: 'razz-berry', bucket: 'berry', label: 'Razz Berry' },
  { key: 'pinap-berry', bucket: 'berry', label: 'Pinap Berry' },
  { key: 'redBall', bucket: 'redBall', label: 'Red Ball' },
  { key: 'potion', bucket: 'potion', label: 'Potion' },
  { key: 'stardust', bucket: 'loot', label: 'Stardust' },
  { key: 'nugget', bucket: 'loot', label: 'Nugget' },
  { key: 'rare-candy', bucket: 'loot', label: 'Rare Candy' },
];

/**
 * @brief Normalizes a loaded PokemonTrainerState to guarantee all bag, explorer, boss, and level-cap fields exist.
 * @details Any party Pokémon exceeding the trainer's unlocked level cap is automatically moved into the PC Box
 *          whenever at least one compliant Pokémon remains in the party.
 * @param state Raw PokemonTrainerState from D1 or local cache.
 * @return Normalized PokemonTrainerState.
 */
export function normalizeTrainerState(state: PokemonTrainerState): PokemonTrainerState {
  const defeatedBossZones = Array.isArray(state.defeatedBossZones) ? [...state.defeatedBossZones] : [];
  const cap = getTrainerLevelCap({ defeatedBossZones });
  const rawParty = Array.isArray(state.party) ? state.party : [];
  const rawBox = Array.isArray(state.box) ? state.box : [];

  const compliantParty = rawParty.filter((m) => m.level <= cap);
  const overCapParty = rawParty.filter((m) => m.level > cap);

  let party = rawParty;
  let box = rawBox;
  let activePartyIndex = state.activePartyIndex ?? 0;

  if (overCapParty.length > 0 && compliantParty.length > 0) {
    const existingBoxUids = new Set(rawBox.map((m) => m.uid));
    const moved = overCapParty.filter((m) => !existingBoxUids.has(m.uid));
    party = compliantParty;
    box = [...rawBox, ...moved];
    if (activePartyIndex >= party.length) {
      activePartyIndex = 0;
    }
  } else if (activePartyIndex >= party.length) {
    activePartyIndex = 0;
  }

  const backfillMoves = (m: PokemonOwnedInstance): PokemonOwnedInstance => {
    if (Array.isArray(m.unlockedMoves)) return m;
    const known = new Set(m.moves.map((mv) => mv.name));
    const unlocked: PokemonBattleMove[] = [];
    for (let lv = 2; lv <= m.level; lv += 1) {
      unlocked.push(...resolveLevelUpUnlocks(m.dexId, m.types, lv, known));
    }
    return { ...m, unlockedMoves: unlocked };
  };

  return {
    ...state,
    party: party.map(backfillMoves),
    box: box.map(backfillMoves),
    activePartyIndex,
    defeatedBossZones,
    spottedWild: Array.isArray(state.spottedWild) ? state.spottedWild : [],
    dispatches: Array.isArray(state.dispatches) ? state.dispatches : [],
    teamPresets: Array.isArray(state.teamPresets) ? state.teamPresets : [],
    berryPlots: Array.from({ length: MAX_BERRY_PLOTS }, (_, slot) => {
      const existing = state.berryPlots?.find((p) => p.slot === slot);
      return existing ?? { slot, berryKey: null, plantedAtMs: 0, readyAtMs: 0, watered: false };
    }),
    bag: {
      redBall: state.bag?.redBall ?? 0,
      masterBall: state.bag?.masterBall ?? 0,
      greatBall: state.bag?.greatBall ?? 0,
      potion: state.bag?.potion ?? 0,
      superPotion: state.bag?.superPotion ?? 0,
      revive: state.bag?.revive ?? 0,
      berries: { ...(state.bag?.berries ?? {}) },
      items: { ...(state.bag?.items ?? {}) },
    },
  };
}

const TYPE_EFFECTIVENESS: Record<string, Record<string, number>> = {
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  electric: { water: 2, grass: 0.5, electric: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, grass: 0.5, electric: 2, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { grass: 2, electric: 0.5, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
};

/**
 * @brief Computes combined type multiplier for an attack type against defending types.
 * @param atkType Attacking elemental type.
 * @param defTypes Array of 1 or 2 defending elemental types.
 * @return Multiplier (0, 0.25, 0.5, 1, 2, or 4).
 */
export function getBattleTypeMultiplier(atkType: string, defTypes: string[]): number {
  let mult = 1;
  for (const def of defTypes) {
    mult *= TYPE_EFFECTIVENESS[atkType]?.[def] ?? 1;
  }
  return mult;
}

export type NatureStatKey = 'atk' | 'def' | 'spa' | 'spd' | 'spe';

export interface PokemonNatureSpec {
  id: number;
  name: string;
  up: NatureStatKey | null;
  down: NatureStatKey | null;
  like: string | null;
  hate: string | null;
}

const RAW_STAT_TO_KEY: Record<string, NatureStatKey> = {
  attack: 'atk',
  defense: 'def',
  'special-attack': 'spa',
  'special-defense': 'spd',
  speed: 'spe',
};

export const NATURE_CATALOG: Record<string, PokemonNatureSpec> = {};
export const NATURE_KEYS: string[] = [];

for (const raw of naturesStaticRaw as Array<{
  id: number;
  n: string;
  up: string | null;
  down: string | null;
  like: string | null;
  hate: string | null;
}>) {
  const spec: PokemonNatureSpec = {
    id: raw.id,
    name: raw.n,
    up: raw.up ? (RAW_STAT_TO_KEY[raw.up] ?? null) : null,
    down: raw.down ? (RAW_STAT_TO_KEY[raw.down] ?? null) : null,
    like: raw.like,
    hate: raw.hate,
  };
  NATURE_CATALOG[raw.n] = spec;
  NATURE_KEYS.push(raw.n);

  const mintKey = `${raw.n}-mint`;
  const capName = `${raw.n.charAt(0).toUpperCase()}${raw.n.slice(1)}`;
  const effectDesc =
    spec.up && spec.down
      ? `+10% ${spec.up.toUpperCase()}, -10% ${spec.down.toUpperCase()}`
      : 'Cân bằng (Neutral)';
  BAG_ITEM_CATALOG[mintKey] = {
    key: mintKey,
    name: `${capName} Mint`,
    kind: 'vitamin',
    description: `Đổi Nature Pokémon sang ${capName} (${effectDesc}).`,
    buyYen: 50_000,
    sellYen: 15_000,
    mintNature: raw.n,
  };
  (POKEMON_SHOP_PRICES as Record<string, number>)[mintKey] = 50_000;
  if (!ALL_SHOP_ITEM_KEYS.includes(mintKey)) {
    ALL_SHOP_ITEM_KEYS.push(mintKey);
  }
}

/**
 * @brief Rolls one of the 25 Pokémon Natures uniformly.
 * @param rng Optional deterministic RNG in `[0, 1)`.
 * @return Lowercase Nature key (e.g. `'adamant'`).
 */
export function rollRandomNature(rng: () => number = Math.random): string {
  return NATURE_KEYS[Math.floor(rng() * NATURE_KEYS.length)] ?? 'hardy';
}

/**
 * @brief Returns the Nature multiplier (`1.1`, `0.9`, or `1.0`) for a combat stat.
 * @param nature Pokémon Nature key.
 * @param stat Target stat key (`atk` | `def` | `spa` | `spd` | `spe`).
 * @return Stat multiplier.
 */
export function getNatureMultiplier(nature: string | undefined, stat: NatureStatKey): number {
  if (!nature) return 1.0;
  const spec = NATURE_CATALOG[nature];
  if (!spec || !spec.up || !spec.down || spec.up === spec.down) return 1.0;
  if (spec.up === stat) return 1.1;
  if (spec.down === stat) return 0.9;
  return 1.0;
}

/**
 * @brief Formats a human-readable Nature tag (e.g. `Adamant (+ATK/-SPA)`).
 * @param nature Pokémon Nature key.
 * @return Formatted Nature label.
 */
export function formatNatureTag(nature: string | undefined): string {
  const key = nature && NATURE_CATALOG[nature] ? nature : 'hardy';
  const spec = NATURE_CATALOG[key];
  const label = `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
  if (!spec || !spec.up || !spec.down) return `${label} (Neutral)`;
  return `${label} (+${spec.up.toUpperCase()}/-${spec.down.toUpperCase()})`;
}

export interface CompiledAbilitySpec {
  key: string;
  name: string;
  description: string;
  immuneTypes?: string[];
  absorbHealTypes?: string[];
  resistTypes?: Record<string, number>;
  weakTypes?: Record<string, number>;
  boostType?: string;
  boostTypeMult?: number;
  pinchType?: string;
  boostCategory?: 'physical' | 'special' | 'all';
  boostCategoryMult?: number;
  damageTakenCategory?: 'physical' | 'special' | 'all';
  damageTakenMult?: number;
  stabMult?: number;
  critMult?: number;
  immuneToCrit?: boolean;
  accuracyMult?: number;
  alwaysHit?: boolean;
  superEffectiveTakenMult?: number;
  superEffectiveDealtMult?: number;
  notVeryEffectiveDealtMult?: number;
  lowPowerBoostMax?: number;
  lowPowerBoostMult?: number;
  fullHpHalfDamage?: boolean;
  sturdy?: boolean;
  wonderGuard?: boolean;
  scrappy?: boolean;
  bypassAbility?: boolean;
  convertNormalTo?: string;
  convertNormalMult?: number;
  contactRecoilFraction?: number;
  endTurnHealFraction?: number;
  bonusLootChance?: number;
  speedPriorityBonus?: number;
}

const ABILITIES_RAW = abilitiesCatalogRaw as unknown as {
  abilities: CompiledAbilitySpec[];
  speciesAbilities: Record<string, string[]>;
};

export const ABILITY_CATALOG: Record<string, CompiledAbilitySpec> = {};
export const ABILITY_KEYS: string[] = [];
export const SPECIES_ABILITIES: Record<string, string[]> = ABILITIES_RAW.speciesAbilities;

for (const ab of ABILITIES_RAW.abilities) {
  ABILITY_CATALOG[ab.key] = ab;
  ABILITY_KEYS.push(ab.key);
}

for (const [key, name, desc, price, sell, mode] of [
  [
    'ability-capsule',
    'Ability Capsule',
    'Đổi Trait/Ability của Pokémon sang Trait khác cùng loài.',
    50_000,
    15_000,
    'species',
  ],
  [
    'ability-patch',
    'Ability Patch',
    'Mở khóa/đổi Trait/Ability ngẫu nhiên trong toàn bộ 374 Traits.',
    150_000,
    45_000,
    'random',
  ],
] as const) {
  BAG_ITEM_CATALOG[key] = {
    key,
    name,
    kind: 'vitamin',
    description: desc,
    buyYen: price,
    sellYen: sell,
    abilitySwitch: mode,
  };
  (POKEMON_SHOP_PRICES as Record<string, number>)[key] = price;
  if (!ALL_SHOP_ITEM_KEYS.includes(key)) {
    ALL_SHOP_ITEM_KEYS.push(key);
  }
}

/**
 * @brief Rolls an authentic Ability/Trait for a Pokémon species (`dexId`).
 * @param dexId National Pokédex ID.
 * @param rng Optional deterministic RNG in `[0, 1)`.
 * @return Ability key (e.g. `'blaze'`, `'intimidate'`).
 */
export function rollAbilityForDex(dexId: number, rng: () => number = Math.random): string {
  const pool = SPECIES_ABILITIES[String(dexId)];
  if (pool && pool.length > 0) {
    return pool[Math.floor(rng() * pool.length)] ?? pool[0]!;
  }
  return ABILITY_KEYS[Math.floor(rng() * ABILITY_KEYS.length)] ?? 'stench';
}

/**
 * @brief Formats a human-readable Ability/Trait label.
 * @param ability Ability key.
 * @return Display name (e.g. `'Huge Power'`).
 */
export function formatAbilityName(ability: string | undefined): string {
  if (!ability) return 'None';
  return ABILITY_CATALOG[ability]?.name ?? ability;
}

export interface PartyCounterSuggestion {
  partyIndex: number;
  mon: PokemonOwnedInstance;
  bestMove: PokemonBattleMove | null;
  bestMoveMult: number;
  incomingMaxMult: number;
  faster: boolean;
  score: number;
}

/**
 * @brief Compares all alive Pokémon in a trainer's party against a target opponent and ranks the best counters.
 * @param party Trainer's current party.
 * @param target Opponent Pokémon types, speed, and optional ability.
 * @return Ranked array of counter suggestions (best counter first).
 */
export function recommendPartyCounters(
  party: PokemonOwnedInstance[],
  target: { types: string[]; spe: number; ability?: string },
): PartyCounterSuggestion[] {
  const targetAb = target.ability ? ABILITY_CATALOG[target.ability] : undefined;
  const results: PartyCounterSuggestion[] = [];

  for (let i = 0; i < party.length; i += 1) {
    const mon = party[i];
    if (!mon || mon.hp <= 0) continue;

    const monAb = mon.ability ? ABILITY_CATALOG[mon.ability] : undefined;
    let bestMove: PokemonBattleMove | null = null;
    let bestMoveMult = 0;
    let bestMovePowerScore = -1;

    for (const mv of mon.moves) {
      let mult = getBattleTypeMultiplier(mv.type, target.types);
      if (targetAb && !monAb?.bypassAbility) {
        if (targetAb.immuneTypes?.includes(mv.type)) mult = 0;
        if (targetAb.wonderGuard && mult < 2) mult = 0;
      }
      const pwr = mv.power ?? 0;
      const stab = mon.types.includes(mv.type) ? 1.5 : 1;
      const effPower = pwr * mult * stab;
      if (effPower > bestMovePowerScore) {
        bestMovePowerScore = effPower;
        bestMove = mv;
        bestMoveMult = mult;
      }
    }

    let incomingMaxMult = 0;
    for (const t of target.types) {
      let mult = getBattleTypeMultiplier(t, mon.types);
      if (monAb && !targetAb?.bypassAbility && monAb.immuneTypes?.includes(t)) {
        mult = 0;
      }
      if (mult > incomingMaxMult) incomingMaxMult = mult;
    }

    const faster = mon.spe >= target.spe;
    const offScore =
      bestMoveMult >= 4 ? 120 : bestMoveMult >= 2 ? 75 : bestMoveMult === 1 ? 30 : bestMoveMult > 0 ? 10 : -80;
    const defScore =
      incomingMaxMult === 0 ? 60 : incomingMaxMult <= 0.5 ? 35 : incomingMaxMult === 1 ? 10 : incomingMaxMult >= 4 ? -60 : -30;
    const pwrScore = Math.round(
      (bestMove?.power ?? 0) * (bestMove && mon.types.includes(bestMove.type) ? 1.3 : 1) * 0.3,
    );
    const score =
      offScore +
      defScore +
      pwrScore +
      (faster ? 20 : 0) +
      mon.level +
      Math.round((mon.hp / Math.max(1, mon.maxHp)) * 15);

    results.push({
      partyIndex: i,
      mon,
      bestMove,
      bestMoveMult,
      incomingMaxMult,
      faster,
      score,
    });
  }

  return results.sort((a, b) => b.score - a.score);
}

/**
 * @brief Computes scaled HP and combat stats for a Pokémon at a given level.
 * @param base Base stats from Pokédex.
 * @param level Target level (1..100).
 * @param nature Optional Pokémon Nature applying +10% / -10% stat modifiers.
 * @return Scaled HP and combat stats.
 */
export function computeScaledStats(
  base: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number },
  level: number,
  nature?: string,
): { maxHp: number; atk: number; def: number; spa: number; spd: number; spe: number } {
  const lv = Math.max(1, Math.min(100, Math.floor(level)));
  const scale = (b: number, stat: NatureStatKey) => {
    const raw = Math.max(5, Math.floor(((2 * b + 15) * lv) / 100) + 5);
    return Math.max(5, Math.floor(raw * getNatureMultiplier(nature, stat)));
  };
  const maxHp = Math.max(12, Math.floor(((2 * base.hp + 15) * lv) / 100) + lv + 10);
  return {
    maxHp,
    atk: scale(base.atk, 'atk'),
    def: scale(base.def, 'def'),
    spa: scale(base.spa, 'spa'),
    spd: scale(base.spd, 'spd'),
    spe: scale(base.spe, 'spe'),
  };
}

/**
 * @brief Computes EXP required to reach the next level.
 * @param level Current level.
 * @return EXP threshold.
 */
export function expForNextLevel(level: number): number {
  return Math.max(25, Math.floor(18 * Math.pow(level, 1.5)));
}

/**
 * @brief Creates a fresh blank PokemonTrainerState prior to choosing a starter.
 * @return Initial PokemonTrainerState with 5 Red Balls, 1 Master Ball, and 5000 Yen.
 */
export function createInitialTrainerState(): PokemonTrainerState {
  return {
    starterChosen: false,
    starterId: null,
    yen: 5_000,
    bag: {
      redBall: 5,
      masterBall: 1,
      greatBall: 0,
      potion: 2,
      superPotion: 0,
      revive: 0,
      berries: {},
      items: {},
    },
    party: [],
    box: [],
    activePartyIndex: 0,
    activeEncounter: null,
    spottedWild: [],
    pveWins: 0,
    pvpWins: 0,
    pvpLosses: 0,
    caughtDexIds: [],
    logs: ['Chào mừng Trainer! Hãy chọn 1 trong 5 Starter Pokémon để nhận Starter Kit (5 Red Ball + 1 Master Ball).'],
  };
}

/**
 * @brief Instantiates a Level 5 Starter Pokémon from one of the 5 starter presets.
 * @param starterId Starter identifier (`bulbasaur` | `charmander` | `squirtle` | `pikachu` | `eevee`).
 * @return Owned Pokémon instance ready for battle.
 */
export function createStarterInstance(
  starterId: PokemonStarterId,
  rng: () => number = Math.random,
): PokemonOwnedInstance {
  const preset = STARTER_PRESETS[starterId];
  const level = 5;
  const nature = rollRandomNature(rng);
  const ability = rollAbilityForDex(preset.dexId, rng);
  const scaled = computeScaledStats(preset.baseStats, level, nature);
  return {
    uid: `starter-${preset.id}-${Date.now().toString(36)}`,
    dexId: preset.dexId,
    name: preset.name,
    types: [...preset.types],
    nature,
    ability,
    level,
    exp: 0,
    nextLevelExp: expForNextLevel(level),
    hp: scaled.maxHp,
    maxHp: scaled.maxHp,
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
    baseStats: { ...preset.baseStats },
    moves: preset.moves.map((m) => ({ ...m })),
    nextEvolution: preset.nextEvolution ? { ...preset.nextEvolution } : undefined,
    evolutionBranches: preset.evolutionBranches?.map((b) => ({ ...b })),
  };
}

/**
 * @brief Computes battle damage, hit/miss, STAB, and effectiveness multiplier for a single attack.
 * @param attacker Attacking combatant stats & types.
 * @param defender Defending combatant stats & types.
 * @param move Move being executed.
 * @param rng Random generator in `[0, 1)`.
 * @return Damage result with hit flag, effectiveness multiplier, and log note.
 */
export function computeBattleDamage(
  attacker: {
    level: number;
    types: string[];
    atk: number;
    spa: number;
    heldItem?: string;
    ability?: string;
    hp?: number;
    maxHp?: number;
  },
  defender: {
    types: string[];
    def: number;
    spd: number;
    ability?: string;
    hp?: number;
    maxHp?: number;
  },
  move: PokemonBattleMove,
  rng: () => number = Math.random,
): {
  hit: boolean;
  damage: number;
  effectiveness: number;
  stab: boolean;
  critical: boolean;
  absorbedHeal?: number;
  sturdyTriggered?: boolean;
  contactRecoil?: number;
} {
  const atkAb = attacker.ability ? ABILITY_CATALOG[attacker.ability] : undefined;
  const rawDefAb = defender.ability ? ABILITY_CATALOG[defender.ability] : undefined;
  const defAb = atkAb?.bypassAbility ? undefined : rawDefAb;

  const accBase = move.accuracy ?? 100;
  const accMult = atkAb?.accuracyMult ?? 1;
  const alwaysHits = Boolean(atkAb?.alwaysHit || defAb?.alwaysHit);
  if (!alwaysHits && rng() * 100 > accBase * accMult) {
    return { hit: false, damage: 0, effectiveness: 1, stab: false, critical: false };
  }
  if (move.category === 'status' || !move.power || move.power <= 0) {
    return { hit: true, damage: 0, effectiveness: 1, stab: false, critical: false };
  }

  let effectiveMoveType = move.type;
  let convertMult = 1;
  if (atkAb?.convertNormalTo && (move.type === 'normal' || atkAb.convertNormalTo === 'normal')) {
    effectiveMoveType = atkAb.convertNormalTo;
    convertMult = atkAb.convertNormalMult ?? 1.2;
  }

  if (defAb?.immuneTypes?.includes(effectiveMoveType)) {
    const absorbedHeal =
      defAb.absorbHealTypes?.includes(effectiveMoveType) && defender.maxHp
        ? Math.max(1, Math.round(defender.maxHp * 0.25))
        : 0;
    return { hit: true, damage: 0, effectiveness: 0, stab: false, critical: false, absorbedHeal };
  }

  const atkStat = move.category === 'physical' ? attacker.atk : attacker.spa;
  const defStat = Math.max(1, move.category === 'physical' ? defender.def : defender.spd);
  const stab = attacker.types.includes(effectiveMoveType);

  let effectiveness = 1;
  for (const defType of defender.types) {
    if (
      atkAb?.scrappy &&
      defType === 'ghost' &&
      (effectiveMoveType === 'normal' || effectiveMoveType === 'fighting')
    ) {
      continue;
    }
    effectiveness *= TYPE_EFFECTIVENESS[effectiveMoveType]?.[defType] ?? 1;
  }

  if (effectiveness === 0) {
    return { hit: true, damage: 0, effectiveness: 0, stab, critical: false };
  }
  if (defAb?.wonderGuard && effectiveness < 2) {
    return { hit: true, damage: 0, effectiveness: 0, stab, critical: false };
  }

  let heldMult = 1;
  const heldSpec = attacker.heldItem ? BAG_ITEM_CATALOG[attacker.heldItem] : undefined;
  if (heldSpec?.kind === 'held' && heldSpec.heldMult) {
    if (
      heldSpec.heldCategory === 'all' ||
      (heldSpec.heldCategory === 'physical' && move.category === 'physical') ||
      (heldSpec.heldCategory === 'special' && move.category === 'special') ||
      (heldSpec.heldBoostType && heldSpec.heldBoostType === effectiveMoveType)
    ) {
      heldMult = heldSpec.heldMult;
    }
  }

  let abilityOffMult = convertMult;
  if (atkAb) {
    if (
      atkAb.boostCategory === 'all' ||
      (atkAb.boostCategory && atkAb.boostCategory === move.category)
    ) {
      abilityOffMult *= atkAb.boostCategoryMult ?? 1;
    }
    if (atkAb.boostType === effectiveMoveType) {
      abilityOffMult *= atkAb.boostTypeMult ?? 1;
    }
    if (
      atkAb.pinchType === effectiveMoveType &&
      attacker.hp !== undefined &&
      attacker.maxHp !== undefined &&
      attacker.hp <= attacker.maxHp / 3
    ) {
      abilityOffMult *= 1.5;
    }
    if (atkAb.lowPowerBoostMax && move.power <= atkAb.lowPowerBoostMax) {
      abilityOffMult *= atkAb.lowPowerBoostMult ?? 1.5;
    }
    if (atkAb.superEffectiveDealtMult && effectiveness >= 2) {
      abilityOffMult *= atkAb.superEffectiveDealtMult;
    }
    if (atkAb.notVeryEffectiveDealtMult && effectiveness < 1) {
      abilityOffMult *= atkAb.notVeryEffectiveDealtMult;
    }
  }

  let abilityDefMult = 1;
  if (defAb) {
    if (
      defAb.damageTakenCategory === 'all' ||
      (defAb.damageTakenCategory && defAb.damageTakenCategory === move.category)
    ) {
      abilityDefMult *= defAb.damageTakenMult ?? 1;
    }
    if (defAb.resistTypes?.[effectiveMoveType]) {
      abilityDefMult *= defAb.resistTypes[effectiveMoveType]!;
    }
    if (defAb.weakTypes?.[effectiveMoveType]) {
      abilityDefMult *= defAb.weakTypes[effectiveMoveType]!;
    }
    if (defAb.superEffectiveTakenMult && effectiveness >= 2) {
      abilityDefMult *= defAb.superEffectiveTakenMult;
    }
    if (defAb.fullHpHalfDamage && defender.hp !== undefined && defender.maxHp !== undefined && defender.hp >= defender.maxHp) {
      abilityDefMult *= 0.5;
    }
  }

  const critChance = atkAb?.key === 'super-luck' ? 0.125 : 0.0625;
  const critical = !defAb?.immuneToCrit && rng() < critChance;
  const stabMult = stab ? (atkAb?.stabMult ?? 1.5) : 1;
  const critMult = critical ? (atkAb?.critMult ?? 1.5) : 1;
  const randomFactor = 0.85 + rng() * 0.15;
  const baseDamage = (((2 * attacker.level) / 5 + 2) * move.power * (atkStat / defStat)) / 50 + 2;
  let finalDamage = Math.max(
    1,
    Math.floor(
      baseDamage * stabMult * effectiveness * critMult * heldMult * abilityOffMult * abilityDefMult * randomFactor,
    ),
  );

  let sturdyTriggered = false;
  if (
    defAb?.sturdy &&
    defender.hp !== undefined &&
    defender.maxHp !== undefined &&
    defender.hp >= defender.maxHp &&
    finalDamage >= defender.hp
  ) {
    finalDamage = Math.max(0, defender.hp - 1);
    sturdyTriggered = true;
  }

  const contactRecoil =
    move.category === 'physical' && defAb?.contactRecoilFraction && attacker.maxHp
      ? Math.max(1, Math.round(attacker.maxHp * defAb.contactRecoilFraction))
      : 0;

  return {
    hit: true,
    damage: finalDamage,
    effectiveness,
    stab,
    critical,
    sturdyTriggered,
    contactRecoil,
  };
}

/**
 * @brief Evaluates whether throwing a Pokéball catches the target wild Pokémon.
 * @param encounter Current wild encounter.
 * @param ballType `'redBall' | 'greatBall' | 'masterBall'`.
 * @param rng Random generator in `[0, 1)`.
 * @return Catch outcome and calculated probability.
 */
export function attemptCatchWildPokemon(
  encounter: PokemonWildEncounter,
  ballType: string,
  rng: () => number = Math.random,
): { caught: boolean; probability: number } {
  if (ballType === 'masterBall' || ballType === 'master-ball') {
    return { caught: true, probability: 1 };
  }
  const ballBonus =
    ballType === 'greatBall'
      ? 1.5
      : ballType === 'redBall'
        ? 1.0
        : (BAG_ITEM_CATALOG[ballType]?.catchMult ?? 1.0);
  const hpFactor = (3 * encounter.maxHp - 2 * encounter.hp) / Math.max(1, 3 * encounter.maxHp);
  const baseCatch = Math.max(25, Math.min(255, encounter.catchRate || 120));
  const probability = Math.max(0.08, Math.min(0.95, (hpFactor * baseCatch * ballBonus) / 255));
  return { caught: rng() <= probability, probability };
}

const LEVEL_UP_MOVES_DATA = levelUpMovesStaticRaw as unknown as {
  p: Record<string, Array<[number, string]>>;
  m: Record<string, [string, 0 | 1 | 2, number | null, number | null, number]>;
};

/**
 * @brief Resolves newly unlocked moves when a Pokémon reaches `newLevel`.
 * @details Uses exact Pokédex `level-up` entries first, and falls back every 4 levels
 *          to a level-appropriate damaging move matching the Pokémon's types from TM/HM data.
 * @param dexId Pokémon National Dex ID.
 * @param types Pokémon elemental types.
 * @param newLevel Newly reached level.
 * @param knownNames Set of move names already learned or unlocked.
 * @return Array of newly unlocked `PokemonBattleMove` items.
 */
function resolveLevelUpUnlocks(
  dexId: number,
  types: string[],
  newLevel: number,
  knownNames: Set<string>,
): PokemonBattleMove[] {
  const unlocked: PokemonBattleMove[] = [];
  const speciesMoves = LEVEL_UP_MOVES_DATA.p[String(dexId)] ?? [];
  for (const [lv, moveName] of speciesMoves) {
    if (lv !== newLevel || knownNames.has(moveName)) continue;
    const raw = LEVEL_UP_MOVES_DATA.m[moveName];
    if (!raw) continue;
    knownNames.add(moveName);
    unlocked.push({
      name: moveName,
      type: raw[0],
      category: raw[1] === 0 ? 'physical' : raw[1] === 1 ? 'special' : 'status',
      power: raw[2],
      accuracy: raw[3],
      pp: raw[4],
      maxPp: raw[4],
    });
  }

  if (unlocked.length === 0 && newLevel % 4 === 0) {
    const minPwr = newLevel >= 28 ? 80 : newLevel >= 16 ? 60 : 40;
    const maxPwr = newLevel >= 28 ? 140 : newLevel >= 16 ? 85 : 65;
    const pool = Object.values(TM_HM_CATALOG).filter(
      (tm) =>
        !knownNames.has(tm.move.name) &&
        (tm.move.power ?? 0) >= minPwr &&
        (tm.move.power ?? 0) <= maxPwr &&
        types.includes(tm.move.type),
    );
    const chosen = pool[newLevel % pool.length] ?? null;
    if (chosen) {
      knownNames.add(chosen.move.name);
      unlocked.push({ ...chosen.move });
    }
  }
  return unlocked;
}

/**
 * @brief Grants EXP to a Pokémon, handling level-ups, stat scaling, skill unlocks, and automatic evolution.
 * @param mon Owned Pokémon instance.
 * @param gainedExp EXP awarded.
 * @param maxLevel Optional maximum level cap (defaults to 100; pass `getTrainerLevelCap(state)` during gameplay).
 * @return Updated Pokémon instance and optional event log message.
 */
export function grantExpAndLevelUp(
  mon: PokemonOwnedInstance,
  gainedExp: number,
  maxLevel: number = 100,
): { mon: PokemonOwnedInstance; log: string | null } {
  const prevMaxHp = mon.maxHp;
  const prevAtk = mon.atk;
  const prevDef = mon.def;
  const prevSpa = mon.spa;
  const prevSpd = mon.spd;
  const prevSpe = mon.spe;
  const cap = Math.max(1, Math.min(100, Math.floor(maxLevel)));

  let next: PokemonOwnedInstance = {
    ...mon,
    moves: mon.moves.map((m) => ({ ...m })),
    unlockedMoves: [...(mon.unlockedMoves ?? [])],
    exp: mon.exp + Math.max(0, Math.floor(gainedExp)),
  };
  let leveledUp = false;
  let evolvedFrom: string | null = null;
  const newlyUnlockedNames: string[] = [];
  const knownNames = new Set<string>([
    ...next.moves.map((m) => m.name),
    ...(next.unlockedMoves ?? []).map((m) => m.name),
  ]);

  while (next.exp >= next.nextLevelExp && next.level < cap) {
    next.exp -= next.nextLevelExp;
    next.level += 1;
    next.nextLevelExp = expForNextLevel(next.level);
    leveledUp = true;

    if (next.nextEvolution && next.level >= next.nextEvolution.minLevel) {
      evolvedFrom = next.name;
      next.dexId = next.nextEvolution.dexId;
      next.name = next.nextEvolution.name;
      next.types = [...next.nextEvolution.types];
      next.baseStats = next.nextEvolution.baseStats
        ? { ...next.nextEvolution.baseStats }
        : {
            hp: Math.round(next.baseStats.hp * 1.2),
            atk: Math.round(next.baseStats.atk * 1.2),
            def: Math.round(next.baseStats.def * 1.2),
            spa: Math.round(next.baseStats.spa * 1.2),
            spd: Math.round(next.baseStats.spd * 1.2),
            spe: Math.round(next.baseStats.spe * 1.2),
          };
      next.nextEvolution = undefined;
    }

    const scaled = computeScaledStats(next.baseStats, next.level, next.nature);
    const hpDiff = Math.max(0, scaled.maxHp - next.maxHp);
    next.maxHp = scaled.maxHp;
    next.hp = Math.min(next.maxHp, next.hp + hpDiff);
    next.atk = scaled.atk;
    next.def = scaled.def;
    next.spa = scaled.spa;
    next.spd = scaled.spd;
    next.spe = scaled.spe;

    const unlockedAtLv = resolveLevelUpUnlocks(next.dexId, next.types, next.level, knownNames);
    for (const mv of unlockedAtLv) {
      newlyUnlockedNames.push(mv.name);
      if (next.moves.length < 4) {
        next.moves.push(mv);
      } else {
        next.unlockedMoves = [...(next.unlockedMoves ?? []), mv];
      }
    }
  }

  if (next.level >= cap && next.exp >= next.nextLevelExp) {
    next.exp = Math.max(0, next.nextLevelExp - 1);
  }

  const statDeltaText = [
    next.maxHp > prevMaxHp ? `HP +${next.maxHp - prevMaxHp}` : '',
    next.atk > prevAtk ? `ATK +${next.atk - prevAtk}` : '',
    next.def > prevDef ? `DEF +${next.def - prevDef}` : '',
    next.spa > prevSpa ? `SPA +${next.spa - prevSpa}` : '',
    next.spd > prevSpd ? `SPD +${next.spd - prevSpd}` : '',
    next.spe > prevSpe ? `SPE +${next.spe - prevSpe}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const skillText = newlyUnlockedNames.length > 0 ? ` | Mở skill: ${newlyUnlockedNames.join(', ')}` : '';

  if (evolvedFrom) {
    return {
      mon: next,
      log: `${evolvedFrom.toUpperCase()} tiến hóa thành ${next.name.toUpperCase()} (Lv.${next.level})!${statDeltaText ? ` [${statDeltaText}]` : ''}${skillText}`,
    };
  }
  if (leveledUp) {
    return {
      mon: next,
      log: `${next.name.toUpperCase()} lên Lv.${next.level}!${statDeltaText ? ` [${statDeltaText}]` : ''}${skillText}`,
    };
  }
  return { mon: next, log: null };
}

/**
 * @brief Converts a caught wild encounter into an owned Pokémon instance.
 * @param encounter Caught wild Pokémon encounter.
 * @return Owned Pokémon instance.
 */
function encounterToOwned(encounter: PokemonWildEncounter): PokemonOwnedInstance {
  return {
    uid: encounter.uid,
    dexId: encounter.dexId,
    name: encounter.name,
    types: [...encounter.types],
    rarity: encounter.rarity,
    nature: encounter.nature,
    ability: encounter.ability ?? rollAbilityForDex(encounter.dexId),
    level: encounter.level,
    exp: 0,
    nextLevelExp: expForNextLevel(encounter.level),
    hp: Math.max(1, encounter.hp),
    maxHp: encounter.maxHp,
    atk: encounter.atk,
    def: encounter.def,
    spa: encounter.spa,
    spd: encounter.spd,
    spe: encounter.spe,
    baseStats: { ...encounter.baseStats },
    moves: encounter.moves.map((m) => ({ ...m })),
    nextEvolution: encounter.nextEvolution ? { ...encounter.nextEvolution } : undefined,
    evolutionBranches: encounter.evolutionBranches?.map((b) => ({ ...b })),
  };
}

/**
 * @brief Applies a Trainer / PvE action purely to a PokemonTrainerState.
 * @param prev Current PokemonTrainerState.
 * @param action Discriminated PokemonActionPayload.
 * @param rng Optional deterministic RNG for testing.
 * @return Outcome with ok flag, updated state, and actionLog.
 */
export function applyPokemonActionPure(
  rawPrev: PokemonTrainerState,
  action: PokemonActionPayload,
  rng: () => number = Math.random,
  nowMs: number = Date.now(),
): { ok: boolean; state: PokemonTrainerState; actionLog: string } {
  const prev = normalizeTrainerState(rawPrev);
  const pushLogs = (state: PokemonTrainerState, msg: string): PokemonTrainerState => ({
    ...state,
    logs: [msg, ...state.logs].slice(0, 30),
  });

  switch (action.type) {
    case 'choose_starter': {
      if (prev.starterChosen) {
        return { ok: false, state: prev, actionLog: 'Bạn đã chọn Starter Pokémon rồi.' };
      }
      if (!STARTER_PRESETS[action.starterId]) {
        return { ok: false, state: prev, actionLog: 'Starter Pokémon không hợp lệ.' };
      }
      const starter = createStarterInstance(action.starterId, rng);
      const next: PokemonTrainerState = {
        ...prev,
        starterChosen: true,
        starterId: action.starterId,
        yen: 5_000,
        bag: {
          redBall: 5,
          masterBall: 1,
          greatBall: 0,
          potion: 2,
          superPotion: 0,
          revive: 0,
          berries: {},
          items: {},
        },
        party: [starter],
        activePartyIndex: 0,
        spottedWild: [],
        caughtDexIds: Array.from(new Set([...prev.caughtDexIds, starter.dexId])),
      };
      const log = `Đã chọn ${starter.name.toUpperCase()} (Lv.5) & nhận Starter Kit: 5 Red Ball, 1 Master Ball!`;
      return { ok: true, state: pushLogs(next, log), actionLog: log };
    }

    case 'explore_zone': {
      if (!prev.starterChosen || prev.party.length === 0) {
        return { ok: false, state: prev, actionLog: 'Hãy chọn Starter Pokémon trước khi Explore.' };
      }
      if (!isZoneUnlocked(prev, action.zoneId)) {
        const reqZone = getWorldBoss(action.zoneId)?.requiresZoneId;
        const reqBoss = reqZone ? getWorldBoss(reqZone) : undefined;
        return {
          ok: false,
          state: prev,
          actionLog: `Khu vực chưa mở khóa! Hãy hạ Boss ${reqBoss?.bossName ?? reqZone ?? 'trước đó'} trước.`,
        };
      }
      if (prev.party.every((m) => m.hp <= 0)) {
        return { ok: false, state: prev, actionLog: 'Đội hình đã kiệt sức! Hãy hồi máu tại PokéCenter trước.' };
      }
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Bạn đang trong trận PvE, hãy xử lý xong trước khi Explore tiếp.' };
      }
      const candidates = action.candidates.slice(0, 4);
      if (candidates.length === 0) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy dấu vết Pokémon ở khu vực này.' };
      }

      // 22% chance of sudden ambush while exploring!
      const isAmbush = rng() < 0.22;
      if (isAmbush) {
        const dispatched = getDispatchedUidSet(prev);
        const levelCap = getTrainerLevelCap(prev);
        const curLead = prev.party[prev.activePartyIndex];
        const leadIdx =
          curLead && curLead.hp > 0 && curLead.level <= levelCap && !dispatched.has(curLead.uid)
            ? prev.activePartyIndex
            : prev.party.findIndex((m) => m.hp > 0 && m.level <= levelCap && !dispatched.has(m.uid));
        if (leadIdx >= 0) {
          const ambusher = candidates[0]!;
          const log = `[AMBUSH!] ${ambusher.name.toUpperCase()} (Lv.${ambusher.level}) bất ngờ tập kích khi bạn đang Explore!`;
          return {
            ok: true,
            state: pushLogs(
              {
                ...prev,
                activePartyIndex: leadIdx,
                activeEncounter: ambusher,
                spottedWild: [],
              },
              log,
            ),
            actionLog: log,
          };
        }
      }

      // 70% chance to find a Berry, Ball, Potion, or Loot item
      let nextBag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };
      let foundItemText = '';
      if (rng() < 0.7) {
        const drop = EXPLORE_LOOT_POOL[Math.floor(rng() * EXPLORE_LOOT_POOL.length)] ?? EXPLORE_LOOT_POOL[0]!;
        if (drop.bucket === 'berry') {
          nextBag.berries[drop.key] = (nextBag.berries[drop.key] ?? 0) + 1;
        } else if (drop.bucket === 'loot') {
          nextBag.items[drop.key] = (nextBag.items[drop.key] ?? 0) + 1;
        } else if (drop.bucket === 'redBall') {
          nextBag.redBall += 1;
        } else if (drop.bucket === 'potion') {
          nextBag.potion += 1;
        }
        foundItemText = ` & nhặt được 1x ${drop.label}`;
      }

      // Zone-scaled exploration EXP shared across all alive party members
      const zoneTier =
        action.zoneId === 'victory-road'
          ? 4
          : action.zoneId === 'mt-silver'
            ? 3
            : action.zoneId === 'cerulean'
              ? 2
              : 1;
      const tierBaseExp = zoneTier === 4 ? 200 : zoneTier === 3 ? 80 : zoneTier === 2 ? 25 : 8;
      const tierSpan = zoneTier === 4 ? 150 : zoneTier === 3 ? 60 : zoneTier === 2 ? 20 : 8;
      const exploreExp = tierBaseExp + Math.floor(rng() * tierSpan);
      const exploreCap = getTrainerLevelCap(prev);
      const nextParty = prev.party.map((member) => {
        if (member.hp <= 0) return member;
        return grantExpAndLevelUp(member, exploreExp, exploreCap).mon;
      });

      const log = `Explore ${action.zoneId}: phát hiện ${candidates.length} Pokémon hoang dã${foundItemText} (+${exploreExp} EXP/team)!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, bag: nextBag, party: nextParty, spottedWild: candidates }, log),
        actionLog: log,
      };
    }

    case 'engage_spotted': {
      const levelCap = getTrainerLevelCap(prev);
      const dispatched = getDispatchedUidSet(prev);
      const compliantAliveIdx = prev.party.findIndex(
        (m) => m.hp > 0 && m.level <= levelCap && !dispatched.has(m.uid),
      );
      if (compliantAliveIdx === -1) {
        return {
          ok: false,
          state: prev,
          actionLog: `Không có Pokémon rảnh rỗi hợp lệ (<= Lv.${levelCap}, không đi Dispatch) để chiến đấu!`,
        };
      }
      const list = prev.spottedWild ?? [];
      const target = list.find((c) => c.uid === action.uid);
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Pokémon này đã bỏ đi, hãy Explore lại.' };
      }
      if (target.zoneId && !isZoneUnlocked(prev, target.zoneId)) {
        return {
          ok: false,
          state: prev,
          actionLog: 'Khu vực của Pokémon này chưa mở khóa! Hãy hạ Boss map trước đó.',
        };
      }
      const curLead = prev.party[prev.activePartyIndex];
      const leadIdx =
        curLead && curLead.hp > 0 && curLead.level <= levelCap && !dispatched.has(curLead.uid)
          ? prev.activePartyIndex
          : compliantAliveIdx;
      const log = `Khiêu chiến ${target.name.toUpperCase()} (Lv.${target.level})!`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            activePartyIndex: leadIdx,
            activeEncounter: target,
            spottedWild: list.filter((c) => c.uid !== action.uid),
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'start_pve': {
      if (!prev.starterChosen || prev.party.length === 0) {
        return { ok: false, state: prev, actionLog: 'Hãy chọn Starter Pokémon trước khi săn PvE.' };
      }
      if (action.encounter.zoneId && !isZoneUnlocked(prev, action.encounter.zoneId)) {
        const reqZone = getWorldBoss(action.encounter.zoneId)?.requiresZoneId;
        const reqBoss = reqZone ? getWorldBoss(reqZone) : undefined;
        return {
          ok: false,
          state: prev,
          actionLog: `Khu vực chưa mở khóa! Hãy hạ Boss ${reqBoss?.bossName ?? reqZone ?? 'trước đó'} trước.`,
        };
      }
      const levelCap = getTrainerLevelCap(prev);
      const dispatched = getDispatchedUidSet(prev);
      const compliantAliveIdx = prev.party.findIndex(
        (m) => m.hp > 0 && m.level <= levelCap && !dispatched.has(m.uid),
      );
      if (compliantAliveIdx === -1) {
        return {
          ok: false,
          state: prev,
          actionLog: `Không có Pokémon rảnh rỗi hợp lệ (<= Lv.${levelCap}, không đi Dispatch) để chiến đấu!`,
        };
      }
      const curLead = prev.party[prev.activePartyIndex];
      const leadIdx =
        curLead && curLead.hp > 0 && curLead.level <= levelCap && !dispatched.has(curLead.uid)
          ? prev.activePartyIndex
          : compliantAliveIdx;
      const next: PokemonTrainerState = {
        ...prev,
        activePartyIndex: leadIdx,
        activeEncounter: action.encounter,
      };
      const log = `Gặp ${action.encounter.name.toUpperCase()} hoang dã (Lv.${action.encounter.level})!`;
      return { ok: true, state: pushLogs(next, log), actionLog: log };
    }

    case 'challenge_boss': {
      if (!prev.starterChosen || prev.party.length === 0) {
        return { ok: false, state: prev, actionLog: 'Hãy chọn Starter Pokémon trước khi khiêu chiến Boss.' };
      }
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Hãy kết thúc trận đấu hiện tại trước khi khiêu chiến Boss.' };
      }
      const boss = getWorldBoss(action.zoneId);
      if (!boss) {
        return { ok: false, state: prev, actionLog: 'Khu vực này không có World Boss.' };
      }
      const defeated = new Set(prev.defeatedBossZones ?? []);
      if (boss.requiresZoneId && !defeated.has(boss.requiresZoneId)) {
        const reqBoss = getWorldBoss(boss.requiresZoneId);
        return {
          ok: false,
          state: prev,
          actionLog: `Cần hạ Boss ${reqBoss?.bossName ?? boss.requiresZoneId} ở ${reqBoss?.zoneName ?? boss.requiresZoneId} trước!`,
        };
      }
      const levelCap = getTrainerLevelCap(prev);
      const dispatched = getDispatchedUidSet(prev);
      const compliantAliveIdx = prev.party.findIndex(
        (m) => m.hp > 0 && m.level <= levelCap && !dispatched.has(m.uid),
      );
      if (compliantAliveIdx === -1) {
        return {
          ok: false,
          state: prev,
          actionLog: `Không có Pokémon rảnh rỗi hợp lệ (<= Lv.${levelCap}, không đi Dispatch) để đấu Boss!`,
        };
      }
      const encounter = buildWorldBossEncounter(action.zoneId);
      if (!encounter) {
        return { ok: false, state: prev, actionLog: 'Không thể khởi tạo World Boss.' };
      }
      const curLead = prev.party[prev.activePartyIndex];
      const leadIdx =
        curLead && curLead.hp > 0 && curLead.level <= levelCap && !dispatched.has(curLead.uid)
          ? prev.activePartyIndex
          : compliantAliveIdx;
      const log = `KHIÊU CHIẾN WORLD BOSS: ${boss.bossName} — ${boss.pokemonName.toUpperCase()} (Lv.${boss.level})!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, activePartyIndex: leadIdx, activeEncounter: encounter }, log),
        actionLog: log,
      };
    }

    case 'pve_fight': {
      const enc = prev.activeEncounter;
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const playerMon = party[prev.activePartyIndex];
      if (!enc || !playerMon || playerMon.hp <= 0) {
        return { ok: false, state: prev, actionLog: 'Không có trận PvE hợp lệ hoặc Pokémon đã gục.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      if (playerMon.level > levelCap) {
        return {
          ok: false,
          state: prev,
          actionLog: `${playerMon.name.toUpperCase()} (Lv.${playerMon.level}) vượt giới hạn Lv.${levelCap}! Hãy hạ World Boss hoặc đổi Pokémon hợp lệ.`,
        };
      }
      if (getDispatchedUidSet(prev).has(playerMon.uid)) {
        return {
          ok: false,
          state: prev,
          actionLog: `${playerMon.name.toUpperCase()} đang đi Dispatch, không thể chiến đấu PvE! Hãy đổi Pokémon khác.`,
        };
      }
      const move = playerMon.moves[action.moveIndex] ?? playerMon.moves[0];
      if (!move || move.pp <= 0) {
        return { ok: false, state: prev, actionLog: 'Chiêu thức đã hết PP!' };
      }
      move.pp -= 1;

      const logs: string[] = [];
      let nextEnc = { ...enc };
      const playerSpeBonus = playerMon.ability ? (ABILITY_CATALOG[playerMon.ability]?.speedPriorityBonus ?? 0) : 0;
      const enemySpeBonus = nextEnc.ability ? (ABILITY_CATALOG[nextEnc.ability]?.speedPriorityBonus ?? 0) : 0;
      const playerFirst =
        playerSpeBonus !== enemySpeBonus ? playerSpeBonus > enemySpeBonus : playerMon.spe >= nextEnc.spe;

      const executePlayerTurn = () => {
        const res = computeBattleDamage(playerMon, nextEnc, move, rng);
        if (!res.hit) {
          logs.push(`${playerMon.name.toUpperCase()} dùng ${move.name} nhưng trượt!`);
          return;
        }
        if (res.absorbedHeal && res.absorbedHeal > 0) {
          nextEnc.hp = Math.min(nextEnc.maxHp, nextEnc.hp + res.absorbedHeal);
          logs.push(`${nextEnc.name.toUpperCase()} hấp thụ ${move.name} hồi +${res.absorbedHeal} HP [${formatAbilityName(nextEnc.ability)}]!`);
          return;
        }
        nextEnc.hp = Math.max(0, nextEnc.hp - res.damage);
        const tags: string[] = [];
        if (res.critical) tags.push('CRIT!');
        if (res.effectiveness >= 2) tags.push(`Siêu hiệu quả x${res.effectiveness}!`);
        else if (res.effectiveness === 0) tags.push('Vô hiệu x0!');
        else if (res.effectiveness < 1) tags.push(`Giảm sát thương x${res.effectiveness}`);
        if (res.sturdyTriggered) tags.push('Sturdy (1 HP)!');
        const tagStr = tags.length > 0 ? ` [${tags.join(' ')}]` : '';
        logs.push(`${playerMon.name.toUpperCase()} dùng ${move.name} gây ${res.damage} dmg${tagStr}.`);
        if (res.contactRecoil && res.contactRecoil > 0) {
          playerMon.hp = Math.max(0, playerMon.hp - res.contactRecoil);
          logs.push(`${playerMon.name.toUpperCase()} chịu -${res.contactRecoil} dmg phản đòn từ ${formatAbilityName(nextEnc.ability)}!`);
        }
      };

      const executeEnemyTurn = () => {
        if (nextEnc.hp <= 0 || playerMon.hp <= 0) return;
        let enemyMove = nextEnc.moves[Math.floor(rng() * nextEnc.moves.length)] ?? nextEnc.moves[0];
        if (nextEnc.isBoss && nextEnc.moves.length > 1) {
          let bestScore = -1;
          for (const candidate of nextEnc.moves) {
            const sim = computeBattleDamage(nextEnc, playerMon, candidate, () => 0.5);
            const expected = sim.damage * ((candidate.accuracy ?? 100) / 100);
            if (expected > bestScore) {
              bestScore = expected;
              enemyMove = candidate;
            }
          }
        }
        if (!enemyMove) return;
        const res = computeBattleDamage(nextEnc, playerMon, enemyMove, rng);
        if (!res.hit) {
          logs.push(`${nextEnc.name.toUpperCase()} dùng ${enemyMove.name} nhưng trượt!`);
          return;
        }
        if (res.absorbedHeal && res.absorbedHeal > 0) {
          playerMon.hp = Math.min(playerMon.maxHp, playerMon.hp + res.absorbedHeal);
          logs.push(`${playerMon.name.toUpperCase()} hấp thụ ${enemyMove.name} hồi +${res.absorbedHeal} HP [${formatAbilityName(playerMon.ability)}]!`);
          return;
        }
        playerMon.hp = Math.max(0, playerMon.hp - res.damage);
        const eTags: string[] = [];
        if (res.critical) eTags.push('CRIT!');
        if (res.effectiveness >= 2) eTags.push(`x${res.effectiveness}!`);
        else if (res.effectiveness < 1 && res.effectiveness > 0) eTags.push(`x${res.effectiveness}`);
        if (res.sturdyTriggered) eTags.push('Sturdy!');
        const eTagStr = eTags.length > 0 ? ` [${eTags.join(' ')}]` : '';
        logs.push(`${nextEnc.name.toUpperCase()} phản công ${enemyMove.name} gây ${res.damage} dmg${eTagStr}!`);
        if (res.contactRecoil && res.contactRecoil > 0) {
          nextEnc.hp = Math.max(0, nextEnc.hp - res.contactRecoil);
          logs.push(`${nextEnc.name.toUpperCase()} chịu -${res.contactRecoil} dmg phản đòn từ ${formatAbilityName(playerMon.ability)}!`);
        }
      };

      if (playerFirst) {
        executePlayerTurn();
        executeEnemyTurn();
      } else {
        executeEnemyTurn();
        executePlayerTurn();
      }

      if (nextEnc.hp > 0 && playerMon.hp > 0 && playerMon.ability) {
        const abSpec = ABILITY_CATALOG[playerMon.ability];
        if (abSpec?.endTurnHealFraction && playerMon.hp < playerMon.maxHp) {
          const abHeal = Math.max(1, Math.round(playerMon.maxHp * abSpec.endTurnHealFraction));
          playerMon.hp = Math.min(playerMon.maxHp, playerMon.hp + abHeal);
          logs.push(`${playerMon.name.toUpperCase()} hồi +${abHeal} HP nhờ ${abSpec.name}!`);
        }
      }

      if (nextEnc.hp > 0 && playerMon.hp > 0 && playerMon.heldItem) {
        const heldSpec = BAG_ITEM_CATALOG[playerMon.heldItem];
        if (heldSpec?.heldCategory === 'leftovers' && playerMon.hp < playerMon.maxHp) {
          const healAmt = Math.max(1, Math.round(playerMon.maxHp * 0.08));
          playerMon.hp = Math.min(playerMon.maxHp, playerMon.hp + healAmt);
          logs.push(`${playerMon.name.toUpperCase()} hồi +${healAmt} HP nhờ ${heldSpec.name}!`);
        }
      }

      if (nextEnc.hp <= 0) {
        const bossSpec = nextEnc.isBoss ? getWorldBoss(nextEnc.zoneId) : undefined;
        const mult = nextEnc.rarity ? RARITY_CONFIG[nextEnc.rarity].rewardMultiplier : 1;
        const zoneExpMult =
          nextEnc.zoneId === 'victory-road'
            ? 3.2
            : nextEnc.zoneId === 'mt-silver'
              ? 2.2
              : nextEnc.zoneId === 'cerulean'
                ? 1.5
                : 1.0;
        const gainedExp = bossSpec
          ? bossSpec.rewardExp
          : Math.max(15, Math.round(nextEnc.level * 12 * mult * zoneExpMult));
        const benchExp = Math.max(10, Math.floor(gainedExp * 0.5));
        const rewardYen = bossSpec ? bossSpec.rewardYen : Math.max(80, Math.round(nextEnc.level * 25 * mult));
        let sharedCount = 0;

        for (let i = 0; i < party.length; i += 1) {
          const member = party[i];
          if (!member) continue;
          if (i !== prev.activePartyIndex && member.hp <= 0) continue;
          const amount = i === prev.activePartyIndex ? gainedExp : benchExp;
          if (i !== prev.activePartyIndex) sharedCount += 1;
          const lvl = grantExpAndLevelUp(member, amount, levelCap);
          party[i] = lvl.mon;
          if (lvl.log) logs.push(lvl.log);
        }

        const nextBag = {
          ...prev.bag,
          berries: { ...(prev.bag.berries ?? {}) },
          items: { ...(prev.bag.items ?? {}) },
        };
        const lootDropped: string[] = [];

        if (nextEnc.isBoss) {
          const stoneKey = EVOLUTION_STONE_KEYS[Math.floor(rng() * EVOLUTION_STONE_KEYS.length)] ?? 'fire-stone';
          const tmKey = TM_ONLY_KEYS[Math.floor(rng() * TM_ONLY_KEYS.length)] ?? 'tm-flamethrower';
          nextBag.items[stoneKey] = (nextBag.items[stoneKey] ?? 0) + 1;
          nextBag.items[tmKey] = (nextBag.items[tmKey] ?? 0) + 1;
          nextBag.items['rare-candy'] = (nextBag.items['rare-candy'] ?? 0) + 2;
          lootDropped.push(
            `+1 ${BAG_ITEM_CATALOG[stoneKey]?.name ?? stoneKey}`,
            `+1 ${TM_HM_CATALOG[tmKey]?.name ?? tmKey}`,
            '+2 Rare Candy',
          );
        } else {
          // Wild Pokémon loot drop: 70% Berry/Ball/Potion/Stardust + rarity-scaled Stone drop
          if (rng() < 0.7) {
            const drop = EXPLORE_LOOT_POOL[Math.floor(rng() * EXPLORE_LOOT_POOL.length)] ?? EXPLORE_LOOT_POOL[0]!;
            if (drop.bucket === 'berry') {
              nextBag.berries[drop.key] = (nextBag.berries[drop.key] ?? 0) + 1;
            } else if (drop.bucket === 'loot') {
              nextBag.items[drop.key] = (nextBag.items[drop.key] ?? 0) + 1;
            } else if (drop.bucket === 'redBall') {
              nextBag.redBall += 1;
            } else if (drop.bucket === 'potion') {
              nextBag.potion += 1;
            }
            lootDropped.push(`+1 ${drop.label}`);
          }
          const stoneChance =
            nextEnc.rarity === 'mythical' || nextEnc.rarity === 'legendary'
              ? 0.85
              : nextEnc.rarity === 'epic'
                ? 0.55
                : nextEnc.rarity === 'rare'
                  ? 0.35
                  : 0.2;
          if (rng() < stoneChance) {
            const stoneKey = EVOLUTION_STONE_KEYS[Math.floor(rng() * EVOLUTION_STONE_KEYS.length)] ?? 'fire-stone';
            nextBag.items[stoneKey] = (nextBag.items[stoneKey] ?? 0) + 1;
            lootDropped.push(`+1 ${BAG_ITEM_CATALOG[stoneKey]?.name ?? stoneKey}`);
          }
          if (nextEnc.rarity === 'legendary' && rng() < 0.01) {
            nextBag.masterBall += 1;
            lootDropped.push('+1 Master Ball (1%!)');
          }
          if (
            (nextEnc.rarity === 'rare' ||
              nextEnc.rarity === 'epic' ||
              nextEnc.rarity === 'legendary' ||
              nextEnc.rarity === 'mythical') &&
            rng() < 0.25
          ) {
            const tmKey = TM_ONLY_KEYS[Math.floor(rng() * TM_ONLY_KEYS.length)] ?? 'tm-thunderbolt';
            nextBag.items[tmKey] = (nextBag.items[tmKey] ?? 0) + 1;
            lootDropped.push(`+1 ${TM_HM_CATALOG[tmKey]?.name ?? tmKey}`);
          }
        }

        const lootStr = lootDropped.length > 0 ? ` | Loot: ${lootDropped.join(', ')}` : '';
        const shareText = sharedCount > 0 ? ` (+${benchExp} EXP/đồng đội)` : '';
        let defeatedBossZones = [...(prev.defeatedBossZones ?? [])];
        if (nextEnc.isBoss && !defeatedBossZones.includes(nextEnc.zoneId)) {
          defeatedBossZones.push(nextEnc.zoneId);
        }
        const nextCap = getTrainerLevelCap({ defeatedBossZones });
        if (nextEnc.isBoss) {
          logs.push(
            `HẠ GỤC BOSS ${nextEnc.bossTitle ?? nextEnc.name.toUpperCase()}! +${gainedExp} EXP${shareText}, +${rewardYen} ¥${lootStr}. Mở khóa Level Cap: Lv.${nextCap}!`,
          );
        } else {
          logs.push(`Thắng ${nextEnc.name.toUpperCase()}! +${gainedExp} EXP${shareText}, +${rewardYen} ¥${lootStr}.`);
        }
        const next: PokemonTrainerState = {
          ...prev,
          yen: prev.yen + rewardYen,
          bag: nextBag,
          party,
          activeEncounter: null,
          defeatedBossZones,
          pveWins: prev.pveWins + 1,
          logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
        };
        return { ok: true, state: next, actionLog: logs[0] ?? 'Thắng trận PvE!' };
      }

      if (playerMon.hp <= 0) {
        logs.push(`${playerMon.name.toUpperCase()} đã gục!`);
        const aliveIdx = party.findIndex((m) => m.hp > 0);
        if (aliveIdx === -1) {
          logs.push('Toàn đội kiệt sức! Hãy về PokéCenter hồi máu.');
        }
        const next: PokemonTrainerState = {
          ...prev,
          party,
          activePartyIndex: aliveIdx >= 0 ? aliveIdx : prev.activePartyIndex,
          activeEncounter: aliveIdx >= 0 ? nextEnc : null,
          logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
        };
        return { ok: true, state: next, actionLog: logs[0] ?? 'Pokémon đã gục!' };
      }

      const next: PokemonTrainerState = {
        ...prev,
        party,
        activeEncounter: nextEnc,
        logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
      };
      return { ok: true, state: next, actionLog: logs[0] ?? 'Hoàn tất lượt đánh.' };
    }

    case 'pve_throw_ball': {
      const enc = prev.activeEncounter;
      if (!enc) {
        return { ok: false, state: prev, actionLog: 'Không có Pokémon hoang dã để bắt.' };
      }
      if (enc.isBoss) {
        return { ok: false, state: prev, actionLog: 'Không thể dùng Poké Ball để bắt World Boss!' };
      }
      const isLegacyBall =
        action.ballType === 'redBall' || action.ballType === 'greatBall' || action.ballType === 'masterBall';
      const count = isLegacyBall
        ? (prev.bag[action.ballType as 'redBall' | 'greatBall' | 'masterBall'] ?? 0)
        : (prev.bag.items?.[action.ballType] ?? 0);
      const ballLabel = BAG_ITEM_CATALOG[action.ballType]?.name ?? action.ballType;
      if (count <= 0) {
        return { ok: false, state: prev, actionLog: `Bạn đã hết ${ballLabel}!` };
      }
      const nextBag = isLegacyBall
        ? { ...prev.bag, [action.ballType]: count - 1 }
        : { ...prev.bag, items: { ...(prev.bag.items ?? {}), [action.ballType]: count - 1 } };
      const catchRes = attemptCatchWildPokemon(enc, action.ballType, rng);

      if (catchRes.caught) {
        const caughtMon = encounterToOwned(enc);
        const party = [...prev.party];
        const box = [...prev.box];
        const levelCap = getTrainerLevelCap(prev);
        let dest = 'đội hình';
        let capNote = '';
        if (caughtMon.level > levelCap) {
          box.push(caughtMon);
          dest = 'PC Box';
          capNote = ` (Vượt giới hạn Lv.${levelCap}, cần hạ Boss để sử dụng!)`;
        } else if (party.length < 6) {
          party.push(caughtMon);
        } else {
          box.push(caughtMon);
          dest = 'PC Box';
        }
        const log = `Bắt thành công ${caughtMon.name.toUpperCase()} (Lv.${caughtMon.level}) bằng ${action.ballType}! Đã chuyển vào ${dest}.${capNote}`;
        const next: PokemonTrainerState = {
          ...prev,
          bag: nextBag,
          party,
          box,
          activeEncounter: null,
          caughtDexIds: Array.from(new Set([...prev.caughtDexIds, caughtMon.dexId])),
        };
        return { ok: true, state: pushLogs(next, log), actionLog: log };
      }

      // Wild Pokémon counter-attacks on failed catch
      const party = prev.party.map((m) => ({ ...m }));
      const activeMon = party[prev.activePartyIndex];
      let counterLog = `Ôi không! ${enc.name.toUpperCase()} đã thoát khỏi ${action.ballType}!`;
      let nextEnc: PokemonWildEncounter | null = enc;
      if (activeMon && activeMon.hp > 0) {
        const enemyMove = enc.moves[0];
        if (enemyMove) {
          const dmgRes = computeBattleDamage(enc, activeMon, enemyMove, rng);
          if (dmgRes.hit && dmgRes.damage > 0) {
            activeMon.hp = Math.max(0, activeMon.hp - dmgRes.damage);
            counterLog += ` (${enc.name.toUpperCase()} phản công gây ${dmgRes.damage} dmg)`;
            if (activeMon.hp <= 0 && party.every((m) => m.hp <= 0)) {
              nextEnc = null;
            }
          }
        }
      }
      const next: PokemonTrainerState = {
        ...prev,
        bag: nextBag,
        party,
        activeEncounter: nextEnc,
      };
      return { ok: true, state: pushLogs(next, counterLog), actionLog: counterLog };
    }

    case 'pve_guard': {
      const enc = prev.activeEncounter;
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const playerMon = party[prev.activePartyIndex];
      if (!enc || !playerMon || playerMon.hp <= 0) {
        return { ok: false, state: prev, actionLog: 'Không có trận PvE hợp lệ.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      if (playerMon.level > levelCap) {
        return {
          ok: false,
          state: prev,
          actionLog: `${playerMon.name.toUpperCase()} (Lv.${playerMon.level}) vượt giới hạn Lv.${levelCap}!`,
        };
      }
      const healAmt = Math.max(4, Math.round(playerMon.maxHp * 0.12));
      playerMon.hp = Math.min(playerMon.maxHp, playerMon.hp + healAmt);
      for (const mv of playerMon.moves) {
        mv.pp = Math.min(mv.maxPp, mv.pp + 2);
      }
      const logs: string[] = [
        `${playerMon.name.toUpperCase()} vào thế Guard (+${healAmt} HP, +2 PP các chiêu, giảm 50% sát thương lượt này).`,
      ];
      const enemyMove = enc.moves[Math.floor(rng() * enc.moves.length)] ?? enc.moves[0];
      if (enemyMove) {
        const res = computeBattleDamage(
          enc,
          { ...playerMon, def: Math.round(playerMon.def * 2), spd: Math.round(playerMon.spd * 2) },
          enemyMove,
          rng,
        );
        if (!res.hit) {
          logs.push(`${enc.name.toUpperCase()} dùng ${enemyMove.name} nhưng trượt!`);
        } else {
          playerMon.hp = Math.max(0, playerMon.hp - res.damage);
          logs.push(`${enc.name.toUpperCase()} dùng ${enemyMove.name} gây ${res.damage} dmg (đã đỡ).`);
        }
      }
      const aliveIdx = party.findIndex((m) => m.hp > 0);
      if (playerMon.hp <= 0 && aliveIdx === -1) {
        logs.push('Toàn đội kiệt sức! Hãy về PokéCenter hồi máu.');
      }
      return {
        ok: true,
        state: {
          ...prev,
          party,
          activePartyIndex: playerMon.hp > 0 ? prev.activePartyIndex : aliveIdx >= 0 ? aliveIdx : prev.activePartyIndex,
          activeEncounter: aliveIdx >= 0 ? enc : null,
          logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
        },
        actionLog: logs[0] ?? 'Guard thành công.',
      };
    }

    case 'pve_use_item': {
      const enc = prev.activeEncounter;
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const mon = party[prev.activePartyIndex];
      if (!enc || !mon || mon.hp <= 0 || mon.hp >= mon.maxHp) {
        return { ok: false, state: prev, actionLog: 'Pokémon đã đầy máu hoặc không ở trong trận.' };
      }
      const bag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };
      let healAmount = 0;
      let label = '';
      if (action.itemKey === 'potion') {
        if ((bag.potion ?? 0) <= 0) return { ok: false, state: prev, actionLog: 'Đã hết Potion!' };
        bag.potion -= 1;
        healAmount = 30;
        label = 'Potion';
      } else if (action.itemKey === 'superPotion') {
        if ((bag.superPotion ?? 0) <= 0) return { ok: false, state: prev, actionLog: 'Đã hết Super Potion!' };
        bag.superPotion = (bag.superPotion ?? 0) - 1;
        healAmount = 70;
        label = 'Super Potion';
      } else if (action.itemKey === 'oran-berry') {
        if ((bag.berries['oran-berry'] ?? 0) <= 0) return { ok: false, state: prev, actionLog: 'Đã hết Oran Berry!' };
        bag.berries['oran-berry'] -= 1;
        healAmount = 25;
        label = 'Oran Berry';
      } else if (action.itemKey === 'sitrus-berry') {
        if ((bag.berries['sitrus-berry'] ?? 0) <= 0) return { ok: false, state: prev, actionLog: 'Đã hết Sitrus Berry!' };
        bag.berries['sitrus-berry'] -= 1;
        healAmount = 60;
        label = 'Sitrus Berry';
      } else {
        const spec = BAG_ITEM_CATALOG[action.itemKey];
        if (!spec || (!spec.healHp && !spec.restorePp)) {
          return { ok: false, state: prev, actionLog: 'Vật phẩm này không dùng hồi phục trong trận được.' };
        }
        const owned = spec.kind === 'berry' ? (bag.berries[spec.key] ?? 0) : (bag.items[spec.key] ?? 0);
        if (owned <= 0) return { ok: false, state: prev, actionLog: `Đã hết ${spec.name}!` };
        if (spec.kind === 'berry') bag.berries[spec.key] = owned - 1;
        else bag.items[spec.key] = owned - 1;
        healAmount = spec.healHp ?? 0;
        if (spec.restorePp) {
          mon.moves = mon.moves.map((mv) => ({ ...mv, pp: Math.min(mv.maxPp, mv.pp + spec.restorePp!) }));
        }
        label = spec.name;
      }

      mon.hp = Math.min(mon.maxHp, mon.hp + healAmount);
      const logs: string[] = [`Dùng ${label} hồi +${healAmount} HP cho ${mon.name.toUpperCase()} (${mon.hp}/${mon.maxHp}).`];

      const enemyMove = enc.moves[Math.floor(rng() * enc.moves.length)] ?? enc.moves[0];
      if (enemyMove) {
        const res = computeBattleDamage(enc, mon, enemyMove, rng);
        if (!res.hit) {
          logs.push(`${enc.name.toUpperCase()} dùng ${enemyMove.name} nhưng trượt!`);
        } else {
          mon.hp = Math.max(0, mon.hp - res.damage);
          logs.push(`${enc.name.toUpperCase()} phản công ${enemyMove.name} gây ${res.damage} dmg!`);
        }
      }
      const aliveIdx = party.findIndex((m) => m.hp > 0);
      return {
        ok: true,
        state: {
          ...prev,
          bag,
          party,
          activePartyIndex: mon.hp > 0 ? prev.activePartyIndex : aliveIdx >= 0 ? aliveIdx : prev.activePartyIndex,
          activeEncounter: aliveIdx >= 0 ? enc : null,
          logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
        },
        actionLog: logs[0] ?? 'Đã dùng vật phẩm.',
      };
    }

    case 'pve_use_potion': {
      if (prev.bag.potion <= 0) {
        return { ok: false, state: prev, actionLog: 'Bạn đã hết Potion!' };
      }
      const party = prev.party.map((m) => ({ ...m }));
      const mon = party[prev.activePartyIndex];
      if (!mon || mon.hp <= 0 || mon.hp >= mon.maxHp) {
        return { ok: false, state: prev, actionLog: 'Pokémon đã đầy máu hoặc đã gục.' };
      }
      mon.hp = Math.min(mon.maxHp, mon.hp + 25);
      const log = `Dùng Potion hồi +25 HP cho ${mon.name.toUpperCase()} (${mon.hp}/${mon.maxHp}).`;
      const next: PokemonTrainerState = {
        ...prev,
        bag: { ...prev.bag, potion: prev.bag.potion - 1 },
        party,
      };
      return { ok: true, state: pushLogs(next, log), actionLog: log };
    }

    case 'pve_switch': {
      const target = prev.party[action.partyIndex];
      if (!target || target.hp <= 0) {
        return { ok: false, state: prev, actionLog: 'Không thể đổi sang Pokémon này.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      if (target.level > levelCap) {
        return {
          ok: false,
          state: prev,
          actionLog: `${target.name.toUpperCase()} (Lv.${target.level}) vượt giới hạn Lv.${levelCap}, hãy hạ Boss để sử dụng!`,
        };
      }
      if (getDispatchedUidSet(prev).has(target.uid)) {
        return {
          ok: false,
          state: prev,
          actionLog: `${target.name.toUpperCase()} đang đi Dispatch, không thể ra sân PvE!`,
        };
      }
      const log = `Đổi ra ${target.name.toUpperCase()} (Lv.${target.level})!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, activePartyIndex: action.partyIndex }, log),
        actionLog: log,
      };
    }

    case 'pve_run': {
      if (!prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Không có trận PvE nào đang diễn ra.' };
      }
      const log = `Đã rút lui an toàn khỏi ${prev.activeEncounter.name.toUpperCase()}.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, activeEncounter: null }, log),
        actionLog: log,
      };
    }

    case 'heal_center': {
      if (prev.activeEncounter) {
        return {
          ok: false,
          state: prev,
          actionLog: 'Không thể vào PokéCenter khi đang trong trận đấu! Hãy kết thúc trận hoặc Run() trước.',
        };
      }
      const healedParty = prev.party.map((m) => ({
        ...m,
        hp: m.maxHp,
        moves: m.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
      }));
      const log = 'PokéCenter đã hồi phục 100% HP & PP cho toàn bộ đội hình!';
      return { ok: true, state: pushLogs({ ...prev, party: healedParty }, log), actionLog: log };
    }

    case 'buy_item': {
      const qty = Math.max(1, Math.min(50, Math.floor(action.qty)));
      const price = POKEMON_SHOP_PRICES[action.itemId];
      if (!price) {
        return { ok: false, state: prev, actionLog: 'Vật phẩm không có trong PokéMart.' };
      }
      const cost = price * qty;
      if (prev.yen < cost) {
        return { ok: false, state: prev, actionLog: `Không đủ PokéYen (cần ${cost.toLocaleString('en-US')} ¥).` };
      }
      const spec = BAG_ITEM_CATALOG[action.itemId];
      const nextBag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };
      const isLegacyDirectKey =
        action.itemId === 'redBall' ||
        action.itemId === 'greatBall' ||
        action.itemId === 'masterBall' ||
        action.itemId === 'potion' ||
        action.itemId === 'superPotion' ||
        action.itemId === 'revive';
      if (spec?.kind === 'berry') {
        nextBag.berries[action.itemId] = (nextBag.berries[action.itemId] ?? 0) + qty;
      } else if (!isLegacyDirectKey) {
        nextBag.items[action.itemId] = (nextBag.items[action.itemId] ?? 0) + qty;
      } else {
        (nextBag as Record<string, unknown>)[action.itemId] =
          ((prev.bag[action.itemId as keyof typeof prev.bag] as number | undefined) ?? 0) + qty;
      }
      const next: PokemonTrainerState = {
        ...prev,
        yen: prev.yen - cost,
        bag: nextBag,
      };
      const log = `Đã mua ${qty}x ${spec?.name ?? action.itemId} (-${cost.toLocaleString('en-US')} ¥).`;
      return { ok: true, state: pushLogs(next, log), actionLog: log };
    }

    case 'use_bag_item': {
      const spec = BAG_ITEM_CATALOG[action.itemKey];
      if (!spec) {
        return { ok: false, state: prev, actionLog: 'Vật phẩm không hợp lệ.' };
      }
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const target = party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon mục tiêu.' };
      }

      const bag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };
      const isLegacyDirectItem =
        spec.key === 'potion' || spec.key === 'superPotion' || spec.key === 'revive';
      const currentQty =
        spec.kind === 'berry'
          ? bag.berries[spec.key] ?? 0
          : isLegacyDirectItem
            ? spec.key === 'potion'
              ? bag.potion
              : spec.key === 'superPotion'
                ? bag.superPotion ?? 0
                : bag.revive ?? 0
            : bag.items[spec.key] ?? 0;

      if (currentQty <= 0) {
        return { ok: false, state: prev, actionLog: `Bạn đã hết ${spec.name}!` };
      }

      let log = '';
      let extraDexId: number | null = null;
      if (spec.kind === 'stone') {
        const branches = target.evolutionBranches ?? (target.nextEvolution ? [target.nextEvolution] : []);
        if (branches.length === 0) {
          return {
            ok: false,
            state: prev,
            actionLog: `${target.name.toUpperCase()} đã ở dạng tiến hóa cuối, không thể dùng ${spec.name}!`,
          };
        }
        const stoneTypes = spec.stoneTypes ?? [];
        const matchedBranch =
          branches.find((b) => b.types.some((t) => stoneTypes.includes(t))) ??
          (branches.length === 1 ? branches[0] : undefined);
        if (!matchedBranch) {
          return {
            ok: false,
            state: prev,
            actionLog: `${spec.name} không phù hợp với nhánh đột biến của ${target.name.toUpperCase()}!`,
          };
        }
        const prevName = target.name;
        const nextBaseStats = matchedBranch.baseStats
          ? { ...matchedBranch.baseStats }
          : {
              hp: Math.round(target.baseStats.hp * 1.25),
              atk: Math.round(target.baseStats.atk * 1.25),
              def: Math.round(target.baseStats.def * 1.25),
              spa: Math.round(target.baseStats.spa * 1.25),
              spd: Math.round(target.baseStats.spd * 1.25),
              spe: Math.round(target.baseStats.spe * 1.25),
            };
        const scaled = computeScaledStats(nextBaseStats, target.level, target.nature);
        const hpDiff = Math.max(0, scaled.maxHp - target.maxHp);
        party[action.partyIndex] = {
          ...target,
          dexId: matchedBranch.dexId,
          name: matchedBranch.name,
          types: [...matchedBranch.types],
          baseStats: nextBaseStats,
          maxHp: scaled.maxHp,
          hp: Math.min(scaled.maxHp, target.hp + hpDiff),
          atk: scaled.atk,
          def: scaled.def,
          spa: scaled.spa,
          spd: scaled.spd,
          spe: scaled.spe,
          nextEvolution: undefined,
          evolutionBranches: undefined,
        };
        extraDexId = matchedBranch.dexId;
        log = `ĐỘT BIẾN THÀNH CÔNG! ${prevName.toUpperCase()} dùng ${spec.name} tiến hóa thành ${matchedBranch.name.toUpperCase()} (+25% chỉ số)!`;
      } else if (spec.kind === 'held') {
        if (target.heldItem) {
          bag.items[target.heldItem] = (bag.items[target.heldItem] ?? 0) + 1;
        }
        target.heldItem = spec.key;
        log = `${target.name.toUpperCase()} đã trang bị Held Item: ${spec.name}!`;
      } else if (spec.reviveFull) {
        if (target.hp > 0) {
          return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} vẫn còn tỉnh táo!` };
        }
        target.hp = target.maxHp;
        log = `Dùng ${spec.name} hồi sinh 100% HP cho ${target.name.toUpperCase()} (${target.hp}/${target.maxHp} HP)!`;
      } else if (spec.reviveHalf) {
        if (target.hp > 0) {
          return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} vẫn còn tỉnh táo!` };
        }
        target.hp = Math.max(1, Math.floor(target.maxHp * 0.5));
        log = `Dùng ${spec.name} hồi sinh ${target.name.toUpperCase()} (${target.hp}/${target.maxHp} HP)!`;
      } else if (spec.healHp) {
        if (target.hp <= 0 || target.hp >= target.maxHp) {
          return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} đã đầy máu hoặc đang gục.` };
        }
        target.hp = Math.min(target.maxHp, target.hp + spec.healHp);
        log = `Dùng ${spec.name} hồi +${spec.healHp} HP cho ${target.name.toUpperCase()} (${target.hp}/${target.maxHp}).`;
      } else if (spec.restorePp) {
        target.moves = target.moves.map((mv) => ({
          ...mv,
          pp: Math.min(mv.maxPp, mv.pp + spec.restorePp!),
        }));
        log = `Dùng ${spec.name} hồi +${spec.restorePp} PP cho các chiêu của ${target.name.toUpperCase()}!`;
      } else if (spec.expGrant) {
        const cap = getTrainerLevelCap(prev);
        if (target.level >= cap) {
          return {
            ok: false,
            state: prev,
            actionLog: `${target.name.toUpperCase()} đã đạt giới hạn Lv.${cap}! Hãy hạ World Boss để mở khóa cấp tiếp theo.`,
          };
        }
        const lvl = grantExpAndLevelUp(target, spec.expGrant, cap);
        party[action.partyIndex] = lvl.mon;
        log = lvl.log ?? `Dùng ${spec.name} (+${spec.expGrant.toLocaleString('en-US')} EXP) cho ${target.name.toUpperCase()}!`;
      } else if (spec.levelUp) {
        const cap = getTrainerLevelCap(prev);
        if (target.level >= cap) {
          return {
            ok: false,
            state: prev,
            actionLog: `${target.name.toUpperCase()} đã đạt giới hạn Lv.${cap}! Hãy hạ World Boss để mở khóa cấp tiếp theo.`,
          };
        }
        const lvl = grantExpAndLevelUp(target, target.nextLevelExp - target.exp, cap);
        party[action.partyIndex] = lvl.mon;
        log = lvl.log ?? `Dùng ${spec.name} giúp ${target.name.toUpperCase()} tăng cấp!`;
      } else if (spec.vitaminStat) {
        if (spec.vitaminStat === 'pp') {
          target.moves = target.moves.map((mv) => ({
            ...mv,
            maxPp: mv.maxPp + 2,
            pp: mv.pp + 2,
          }));
          log = `Dùng ${spec.name} tăng +2 Max PP cho mọi chiêu của ${target.name.toUpperCase()}!`;
        } else {
          const statKey = spec.vitaminStat;
          target.baseStats = { ...target.baseStats, [statKey]: target.baseStats[statKey] + 5 };
          const scaled = computeScaledStats(target.baseStats, target.level, target.nature);
          const hpDiff = Math.max(0, scaled.maxHp - target.maxHp);
          target.maxHp = scaled.maxHp;
          target.hp = Math.min(scaled.maxHp, target.hp + hpDiff);
          target.atk = scaled.atk;
          target.def = scaled.def;
          target.spa = scaled.spa;
          target.spd = scaled.spd;
          target.spe = scaled.spe;
          log = `Dùng ${spec.name} tăng +5 Base ${statKey.toUpperCase()} cho ${target.name.toUpperCase()}!`;
        }
      } else if (spec.mintNature) {
        target.nature = spec.mintNature;
        const scaled = computeScaledStats(target.baseStats, target.level, target.nature);
        target.atk = scaled.atk;
        target.def = scaled.def;
        target.spa = scaled.spa;
        target.spd = scaled.spd;
        target.spe = scaled.spe;
        log = `Dùng ${spec.name}: Nature của ${target.name.toUpperCase()} đổi thành ${formatNatureTag(target.nature)}!`;
      } else if (spec.abilitySwitch) {
        const speciesPool = SPECIES_ABILITIES[String(target.dexId)] ?? [];
        const altPool =
          spec.abilitySwitch === 'species' && speciesPool.length > 1
            ? speciesPool.filter((a) => a !== target.ability)
            : ABILITY_KEYS.filter((a) => a !== target.ability);
        const nextAbility =
          altPool[Math.floor(rng() * altPool.length)] ?? rollAbilityForDex(target.dexId, rng);
        target.ability = nextAbility;
        log = `Dùng ${spec.name}: Trait của ${target.name.toUpperCase()} đổi thành ${formatAbilityName(nextAbility)}!`;
      } else {
        return { ok: false, state: prev, actionLog: `${spec.name} chỉ có thể bán lấy PokéYen hoặc dùng trong trận.` };
      }

      if (spec.kind === 'berry') bag.berries[spec.key] = currentQty - 1;
      else if (spec.key === 'potion') bag.potion = currentQty - 1;
      else if (spec.key === 'superPotion') bag.superPotion = currentQty - 1;
      else if (spec.key === 'revive') bag.revive = currentQty - 1;
      else bag.items[spec.key] = currentQty - 1;

      const caughtDexIds = extraDexId
        ? Array.from(new Set([...prev.caughtDexIds, extraDexId]))
        : prev.caughtDexIds;
      return { ok: true, state: pushLogs({ ...prev, bag, party, caughtDexIds }, log), actionLog: log };
    }

    case 'sell_bag_item': {
      const spec = BAG_ITEM_CATALOG[action.itemKey];
      if (!spec || spec.sellYen <= 0) {
        return { ok: false, state: prev, actionLog: 'Vật phẩm này không thể bán.' };
      }
      const qty = Math.max(1, Math.floor(action.qty));
      const bag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };
      const isLegacyDirectSell =
        spec.key === 'potion' || spec.key === 'superPotion' || spec.key === 'revive';
      const owned =
        spec.kind === 'berry'
          ? bag.berries[spec.key] ?? 0
          : isLegacyDirectSell
            ? spec.key === 'potion'
              ? bag.potion
              : spec.key === 'superPotion'
                ? bag.superPotion ?? 0
                : bag.revive ?? 0
            : bag.items[spec.key] ?? 0;

      const sellQty = Math.min(qty, owned);
      if (sellQty <= 0) {
        return { ok: false, state: prev, actionLog: `Không có ${spec.name} để bán.` };
      }

      if (spec.kind === 'berry') bag.berries[spec.key] = owned - sellQty;
      else if (spec.key === 'potion') bag.potion = owned - sellQty;
      else if (spec.key === 'superPotion') bag.superPotion = owned - sellQty;
      else if (spec.key === 'revive') bag.revive = owned - sellQty;
      else bag.items[spec.key] = owned - sellQty;

      const earned = spec.sellYen * sellQty;
      const log = `Đã bán ${sellQty}x ${spec.name} (+${earned.toLocaleString('en-US')} ¥).`;
      return {
        ok: true,
        state: pushLogs({ ...prev, yen: prev.yen + earned, bag }, log),
        actionLog: log,
      };
    }

    case 'equip_held_item': {
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const target = party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon mục tiêu.' };
      }
      const bag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };

      if (action.itemKey === null) {
        if (!target.heldItem) {
          return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} không trang bị Held Item nào.` };
        }
        const prevItem = target.heldItem;
        bag.items[prevItem] = (bag.items[prevItem] ?? 0) + 1;
        target.heldItem = undefined;
        const log = `Đã tháo ${BAG_ITEM_CATALOG[prevItem]?.name ?? prevItem} khỏi ${target.name.toUpperCase()}.`;
        return { ok: true, state: pushLogs({ ...prev, bag, party }, log), actionLog: log };
      }

      const spec = BAG_ITEM_CATALOG[action.itemKey];
      if (!spec || spec.kind !== 'held') {
        return { ok: false, state: prev, actionLog: 'Vật phẩm này không phải Held Item.' };
      }
      const owned = bag.items[spec.key] ?? 0;
      if (owned <= 0) {
        return { ok: false, state: prev, actionLog: `Bạn đã hết ${spec.name}!` };
      }
      if (target.heldItem) {
        bag.items[target.heldItem] = (bag.items[target.heldItem] ?? 0) + 1;
      }
      bag.items[spec.key] = owned - 1;
      target.heldItem = spec.key;
      const log = `${target.name.toUpperCase()} đã trang bị ${spec.name}!`;
      return { ok: true, state: pushLogs({ ...prev, bag, party }, log), actionLog: log };
    }

    case 'teach_tm_hm': {
      const tm = TM_HM_CATALOG[action.tmKey];
      if (!tm) {
        return { ok: false, state: prev, actionLog: 'TM/HM không hợp lệ.' };
      }
      const bag = {
        ...prev.bag,
        items: { ...(prev.bag.items ?? {}) },
      };
      const owned = bag.items[tm.key] ?? 0;
      if (owned <= 0) {
        return { ok: false, state: prev, actionLog: `Bạn chưa có ${tm.name}!` };
      }
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const target = party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon mục tiêu.' };
      }
      if (action.compatible === false) {
        return {
          ok: false,
          state: prev,
          actionLog: `${target.name.toUpperCase()} không thể học ${tm.move.name} theo Pokédex!`,
        };
      }
      if (target.moves.some((m) => m.name === tm.move.name)) {
        return {
          ok: false,
          state: prev,
          actionLog: `${target.name.toUpperCase()} đã biết chiêu ${tm.move.name} rồi!`,
        };
      }
      const newMove = { ...tm.move };
      let replacedText = '';
      if (target.moves.length < 4) {
        target.moves.push(newMove);
      } else {
        const slot = Math.max(0, Math.min(3, Math.floor(action.moveSlot)));
        replacedText = ` (thay thế ${target.moves[slot]!.name})`;
        target.moves[slot] = newMove;
      }
      if (!tm.isHm) {
        bag.items[tm.key] = owned - 1;
      }
      const reuseNote = tm.isHm ? ' [HM không bị tiêu hao]' : '';
      const log = `${target.name.toUpperCase()} đã học ${tm.move.name} từ ${tm.name}${replacedText}!${reuseNote}`;
      return { ok: true, state: pushLogs({ ...prev, bag, party }, log), actionLog: log };
    }

    case 'equip_unlocked_move': {
      const party = prev.party.map((m) => ({
        ...m,
        moves: m.moves.map((mv) => ({ ...mv })),
        unlockedMoves: (m.unlockedMoves ?? []).map((mv) => ({ ...mv })),
      }));
      const target = party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon mục tiêu.' };
      }
      const unlocked = target.unlockedMoves ?? [];
      const uIdx = unlocked.findIndex((m) => m.name === action.moveName);
      if (uIdx === -1) {
        return { ok: false, state: prev, actionLog: 'Skill này chưa được mở khóa.' };
      }
      const nextMove = unlocked[uIdx]!;
      unlocked.splice(uIdx, 1);
      if (target.moves.length < 4) {
        target.moves.push(nextMove);
      } else {
        const slot = Math.max(0, Math.min(3, Math.floor(action.moveSlot)));
        const oldMove = target.moves[slot]!;
        target.moves[slot] = nextMove;
        unlocked.push(oldMove);
      }
      target.unlockedMoves = unlocked;
      const log = `${target.name.toUpperCase()} đã trang bị skill ${nextMove.name}!`;
      return { ok: true, state: pushLogs({ ...prev, party }, log), actionLog: log };
    }

    case 'plant_berry': {
      const growthSpec = BERRY_GROWTH_SPECS[action.berryKey];
      if (!growthSpec) {
        return { ok: false, state: prev, actionLog: 'Loại Berry này không thể trồng.' };
      }
      const plots = [...(prev.berryPlots ?? [])];
      const plot = plots[action.slot];
      if (!plot || plot.berryKey) {
        return { ok: false, state: prev, actionLog: 'Ô đất không hợp lệ hoặc đang có cây.' };
      }
      const berries = { ...(prev.bag.berries ?? {}) };
      const count = berries[action.berryKey] ?? 0;
      if (count <= 0) {
        return { ok: false, state: prev, actionLog: `Bạn không có ${growthSpec.name} để trồng!` };
      }
      berries[action.berryKey] = count - 1;
      plots[action.slot] = {
        slot: action.slot,
        berryKey: action.berryKey,
        plantedAtMs: nowMs,
        readyAtMs: nowMs + growthSpec.durationMs,
        watered: false,
      };
      const log = `Đã trồng ${growthSpec.name} vào ô #${action.slot + 1} (${Math.round(growthSpec.durationMs / 1000)}s).`;
      return {
        ok: true,
        state: pushLogs({ ...prev, bag: { ...prev.bag, berries }, berryPlots: plots }, log),
        actionLog: log,
      };
    }

    case 'water_berry': {
      const plots = [...(prev.berryPlots ?? [])];
      const plot = plots[action.slot];
      if (!plot || !plot.berryKey) {
        return { ok: false, state: prev, actionLog: 'Ô đất trống, chưa có Berry để tưới.' };
      }
      if (plot.watered || nowMs >= plot.readyAtMs) {
        return { ok: false, state: prev, actionLog: 'Cây đã được tưới nước hoặc đã sẵn sàng thu hoạch!' };
      }
      const remaining = Math.max(0, plot.readyAtMs - nowMs);
      plots[action.slot] = {
        ...plot,
        watered: true,
        readyAtMs: nowMs + Math.floor(remaining * 0.6),
      };
      const log = `Đã tưới nước ô #${action.slot + 1}: giảm 40% thời gian lớn & +1 Berry khi thu hoạch!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, berryPlots: plots }, log),
        actionLog: log,
      };
    }

    case 'harvest_berry': {
      const plots = [...(prev.berryPlots ?? [])];
      const plot = plots[action.slot];
      if (!plot || !plot.berryKey) {
        return { ok: false, state: prev, actionLog: 'Ô đất trống, không có Berry để thu hoạch.' };
      }
      if (nowMs < plot.readyAtMs) {
        const rem = Math.ceil((plot.readyAtMs - nowMs) / 1000);
        return { ok: false, state: prev, actionLog: `Cây chưa chín (còn ${rem}s).` };
      }
      const growthSpec = BERRY_GROWTH_SPECS[plot.berryKey];
      const yieldQty = (growthSpec?.baseYield ?? 2) + (plot.watered ? 1 : 0);
      const nextBag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };
      nextBag.berries[plot.berryKey] = (nextBag.berries[plot.berryKey] ?? 0) + yieldQty;
      let bonusText = '';
      if ((plot.berryKey === 'sitrus-berry' || plot.berryKey === 'pinap-berry') && rng() < 0.2) {
        const stoneKey = EVOLUTION_STONE_KEYS[Math.floor(rng() * EVOLUTION_STONE_KEYS.length)] ?? 'leaf-stone';
        nextBag.items[stoneKey] = (nextBag.items[stoneKey] ?? 0) + 1;
        bonusText = ` & nhặt được +1 ${BAG_ITEM_CATALOG[stoneKey]?.name ?? stoneKey}!`;
      }
      plots[action.slot] = { slot: action.slot, berryKey: null, plantedAtMs: 0, readyAtMs: 0, watered: false };
      const log = `Thu hoạch ô #${action.slot + 1}: +${yieldQty}x ${growthSpec?.name ?? plot.berryKey}${bonusText}`;
      return {
        ok: true,
        state: pushLogs({ ...prev, bag: nextBag, berryPlots: plots }, log),
        actionLog: log,
      };
    }

    case 'set_lead': {
      const target = prev.party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Vị trí đội hình không hợp lệ.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      if (target.level > levelCap) {
        return {
          ok: false,
          state: prev,
          actionLog: `${target.name.toUpperCase()} (Lv.${target.level}) vượt giới hạn Lv.${levelCap}, chưa thể đặt làm Lead!`,
        };
      }
      const log = `Đã đặt ${target.name.toUpperCase()} làm Lead.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, activePartyIndex: action.partyIndex }, log),
        actionLog: log,
      };
    }

    case 'reorder_party': {
      const { fromIndex, toIndex } = action;
      if (
        fromIndex === toIndex ||
        !prev.party[fromIndex] ||
        !prev.party[toIndex]
      ) {
        return { ok: false, state: prev, actionLog: 'Vị trí hoán đổi đội hình không hợp lệ.' };
      }
      const party = [...prev.party];
      const temp = party[fromIndex]!;
      party[fromIndex] = party[toIndex]!;
      party[toIndex] = temp;
      let activePartyIndex = prev.activePartyIndex;
      if (activePartyIndex === fromIndex) activePartyIndex = toIndex;
      else if (activePartyIndex === toIndex) activePartyIndex = fromIndex;
      const log = `Đã đổi vị trí #${fromIndex + 1} ${temp.name.toUpperCase()} <-> #${toIndex + 1} ${party[fromIndex]!.name.toUpperCase()}.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, party, activePartyIndex }, log),
        actionLog: log,
      };
    }

    case 'save_team_preset': {
      if (prev.party.length === 0) {
        return { ok: false, state: prev, actionLog: 'Đội hình đang trống, không thể lưu Preset.' };
      }
      const existing = [...(prev.teamPresets ?? [])];
      const targetIdx = action.presetId ? existing.findIndex((p) => p.id === action.presetId) : -1;
      if (targetIdx === -1 && existing.length >= MAX_TEAM_PRESETS) {
        return {
          ok: false,
          state: prev,
          actionLog: `Đã đạt tối đa ${MAX_TEAM_PRESETS} Preset đội hình! Hãy xóa bớt hoặc ghi đè Preset cũ.`,
        };
      }
      const cleanName = action.name.trim().slice(0, 24) || `Preset #${existing.length + 1}`;
      const leadUid = prev.party[prev.activePartyIndex]?.uid;
      const preset = {
        id: targetIdx >= 0 ? existing[targetIdx]!.id : `pst-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: cleanName,
        pokemonUids: prev.party.map((m) => m.uid),
        leadUid,
        updatedAtMs: nowMs,
      };
      if (targetIdx >= 0) existing[targetIdx] = preset;
      else existing.push(preset);
      const log = `Đã lưu Preset "${preset.name}" (${preset.pokemonUids.length} Pokémon).`;
      return {
        ok: true,
        state: pushLogs({ ...prev, teamPresets: existing }, log),
        actionLog: log,
      };
    }

    case 'load_team_preset': {
      const preset = (prev.teamPresets ?? []).find((p) => p.id === action.presetId);
      if (!preset) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Preset đội hình này.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      const allOwned = [...prev.party, ...prev.box];
      const byUid = new Map(allOwned.map((m) => [m.uid, m]));
      const nextParty: typeof prev.party = [];
      const chosenUids = new Set<string>();
      for (const uid of preset.pokemonUids) {
        if (chosenUids.has(uid) || nextParty.length >= 6) continue;
        const mon = byUid.get(uid);
        if (!mon || mon.level > levelCap) continue;
        chosenUids.add(uid);
        nextParty.push(mon);
      }
      if (nextParty.length === 0) {
        return {
          ok: false,
          state: prev,
          actionLog: `Không thể nạp Preset "${preset.name}": các Pokémon đã bị Release hoặc vượt Level Cap Lv.${levelCap}!`,
        };
      }
      const nextBox = allOwned.filter((m) => !chosenUids.has(m.uid));
      const leadIdx = preset.leadUid ? nextParty.findIndex((m) => m.uid === preset.leadUid) : 0;
      const log = `Đã đổi sang đội hình Preset "${preset.name}" (${nextParty.length}/6 Pokémon)!`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            party: nextParty,
            box: nextBox,
            activePartyIndex: leadIdx >= 0 ? leadIdx : 0,
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'delete_team_preset': {
      const existing = prev.teamPresets ?? [];
      const target = existing.find((p) => p.id === action.presetId);
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Preset để xóa.' };
      }
      const nextPresets = existing.filter((p) => p.id !== action.presetId);
      const log = `Đã xóa Preset "${target.name}".`;
      return {
        ok: true,
        state: pushLogs({ ...prev, teamPresets: nextPresets }, log),
        actionLog: log,
      };
    }

    case 'deposit_pc': {
      if (prev.party.length <= 1) {
        return { ok: false, state: prev, actionLog: 'Phải giữ ít nhất 1 Pokémon trong đội hình!' };
      }
      const target = prev.party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Vị trí đội hình không hợp lệ.' };
      }
      const party = [...prev.party];
      party.splice(action.partyIndex, 1);
      const box = [...prev.box, target];
      let activePartyIndex = prev.activePartyIndex;
      if (action.partyIndex < activePartyIndex || activePartyIndex >= party.length) {
        activePartyIndex = Math.max(0, Math.min(party.length - 1, activePartyIndex - 1));
      }
      const log = `Đã cất ${target.name.toUpperCase()} (Lv.${target.level}) vào PC Box.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, party, box, activePartyIndex }, log),
        actionLog: log,
      };
    }

    case 'withdraw_pc': {
      if (prev.party.length >= 6) {
        return { ok: false, state: prev, actionLog: 'Đội hình đã đủ 6 Pokémon! Hãy cất bớt vào PC hoặc Swap.' };
      }
      const bMon = prev.box[action.boxIndex];
      if (!bMon) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong PC Box.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      if (bMon.level > levelCap) {
        return {
          ok: false,
          state: prev,
          actionLog: `${bMon.name.toUpperCase()} (Lv.${bMon.level}) vượt giới hạn Lv.${levelCap}! Hãy hạ World Boss để mở khóa.`,
        };
      }
      const box = [...prev.box];
      box.splice(action.boxIndex, 1);
      const party = [...prev.party, bMon];
      const log = `Đã rút ${bMon.name.toUpperCase()} (Lv.${bMon.level}) từ PC Box vào đội hình.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, party, box }, log),
        actionLog: log,
      };
    }

    case 'transfer_pc': {
      const bMon = prev.box[action.boxIndex];
      if (!bMon) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong PC Box để Release.' };
      }
      const box = [...prev.box];
      box.splice(action.boxIndex, 1);
      const mult = bMon.rarity ? RARITY_CONFIG[bMon.rarity].rewardMultiplier : 1;
      const yenReward = Math.max(60, Math.round(bMon.level * 25 * mult));
      const bonusCandy = bMon.level >= 20 || (bMon.rarity && bMon.rarity !== 'common' && bMon.rarity !== 'uncommon');
      const nextBag = {
        ...prev.bag,
        items: { ...(prev.bag.items ?? {}) },
      };
      if (bonusCandy) {
        nextBag.items['rare-candy'] = (nextBag.items['rare-candy'] ?? 0) + 1;
      }
      const candyText = bonusCandy ? ' & +1 Rare Candy' : '';
      const log = `Đã Release ${bMon.name.toUpperCase()} (Lv.${bMon.level}) nhận +${yenReward.toLocaleString('en-US')} ¥${candyText}.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, yen: prev.yen + yenReward, bag: nextBag, box }, log),
        actionLog: log,
      };
    }

    case 'swap_party_box': {
      const party = [...prev.party];
      const box = [...prev.box];
      const levelCap = getTrainerLevelCap(prev);
      if (action.partyIndex !== undefined && action.boxIndex !== undefined) {
        const pMon = party[action.partyIndex];
        const bMon = box[action.boxIndex];
        if (!pMon || !bMon) {
          return { ok: false, state: prev, actionLog: 'Vị trí Party/Box không hợp lệ.' };
        }
        if (bMon.level > levelCap) {
          return {
            ok: false,
            state: prev,
            actionLog: `${bMon.name.toUpperCase()} (Lv.${bMon.level}) vượt giới hạn Lv.${levelCap}! Hãy hạ World Boss để sử dụng.`,
          };
        }
        party[action.partyIndex] = bMon;
        box[action.boxIndex] = pMon;
        const log = `Đã đổi ${pMon.name.toUpperCase()} (Party) <-> ${bMon.name.toUpperCase()} (Box).`;
        return { ok: true, state: pushLogs({ ...prev, party, box }, log), actionLog: log };
      }
      if (action.boxIndex !== undefined && party.length < 6) {
        const bMon = box[action.boxIndex];
        if (!bMon) return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong Box.' };
        if (bMon.level > levelCap) {
          return {
            ok: false,
            state: prev,
            actionLog: `${bMon.name.toUpperCase()} (Lv.${bMon.level}) vượt giới hạn Lv.${levelCap}! Hãy hạ World Boss để sử dụng.`,
          };
        }
        box.splice(action.boxIndex, 1);
        party.push(bMon);
        const log = `Đã chuyển ${bMon.name.toUpperCase()} từ PC Box vào đội hình.`;
        return { ok: true, state: pushLogs({ ...prev, party, box }, log), actionLog: log };
      }
      return { ok: false, state: prev, actionLog: 'Đội hình đã đủ 6 Pokémon; hãy chọn 1 Pokémon để hoán đổi.' };
    }

    case 'evolve_pokemon': {
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const target = party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong đội hình.' };
      }
      const branches = target.evolutionBranches ?? (target.nextEvolution ? [target.nextEvolution] : []);
      const choice = branches.find((b) => b.dexId === action.targetDexId);
      if (!choice) {
        return { ok: false, state: prev, actionLog: 'Nhánh tiến hóa không hợp lệ.' };
      }
      if (target.level < choice.minLevel) {
        return {
          ok: false,
          state: prev,
          actionLog: `Cần đạt Lv.${choice.minLevel} để tiến hóa thành ${choice.name.toUpperCase()}.`,
        };
      }
      const prevName = target.name;
      const nextBaseStats = choice.baseStats
        ? { ...choice.baseStats }
        : {
            hp: Math.round(target.baseStats.hp * 1.2),
            atk: Math.round(target.baseStats.atk * 1.2),
            def: Math.round(target.baseStats.def * 1.2),
            spa: Math.round(target.baseStats.spa * 1.2),
            spd: Math.round(target.baseStats.spd * 1.2),
            spe: Math.round(target.baseStats.spe * 1.2),
          };
      const scaled = computeScaledStats(nextBaseStats, target.level, target.nature);
      const hpDiff = Math.max(0, scaled.maxHp - target.maxHp);
      party[action.partyIndex] = {
        ...target,
        dexId: choice.dexId,
        name: choice.name,
        types: [...choice.types],
        baseStats: nextBaseStats,
        maxHp: scaled.maxHp,
        hp: Math.min(scaled.maxHp, target.hp + hpDiff),
        atk: scaled.atk,
        def: scaled.def,
        spa: scaled.spa,
        spd: scaled.spd,
        spe: scaled.spe,
        nextEvolution: undefined,
        evolutionBranches: undefined,
      };
      const log = `${prevName.toUpperCase()} tiến hóa rẽ nhánh thành ${choice.name.toUpperCase()} [${choice.types.join('/')}]!`;
      const next: PokemonTrainerState = {
        ...prev,
        party,
        caughtDexIds: Array.from(new Set([...prev.caughtDexIds, choice.dexId])),
      };
      return { ok: true, state: pushLogs(next, log), actionLog: log };
    }

    case 'start_dispatch': {
      const mission = DISPATCH_MISSIONS.find((m) => m.id === action.missionId);
      if (!mission) {
        return { ok: false, state: prev, actionLog: 'Nhiệm vụ Dispatch không hợp lệ.' };
      }
      const daily = getDispatchDailyStatus(prev, nowMs);
      if (daily.usedToday >= daily.maxDaily) {
        return {
          ok: false,
          state: prev,
          actionLog: `Đã hết ${daily.maxDaily} lượt Dispatch hôm nay! Reset vào 00:00 (12h đêm).`,
        };
      }
      if (mission.isLegendary && daily.legendaryUsedToday >= MAX_DAILY_LEGENDARY_DISPATCHES) {
        return {
          ok: false,
          state: prev,
          actionLog: 'Legendary Dispatch chỉ đi được 1 lần/ngày! Hãy chọn các tier thấp hơn.',
        };
      }
      const currentDispatches = prev.dispatches ?? [];
      if (currentDispatches.length >= MAX_ACTIVE_DISPATCHES) {
        return {
          ok: false,
          state: prev,
          actionLog: `Đã đạt tối đa ${MAX_ACTIVE_DISPATCHES} Pokémon đang Dispatch cùng lúc.`,
        };
      }
      if (currentDispatches.some((d) => d.pokemonUid === action.pokemonUid)) {
        return { ok: false, state: prev, actionLog: 'Pokémon này đang thực hiện một nhiệm vụ Dispatch khác.' };
      }
      const target =
        prev.party.find((m) => m.uid === action.pokemonUid) ??
        prev.box.find((m) => m.uid === action.pokemonUid);
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon để Dispatch.' };
      }
      if (prev.activeEncounter && prev.party[prev.activePartyIndex]?.uid === target.uid) {
        return {
          ok: false,
          state: prev,
          actionLog: `${target.name.toUpperCase()} đang đứng sân chiến đấu, chưa thể cử đi Dispatch!`,
        };
      }
      const successRate = computeDispatchSuccessRate(target, mission);
      const job = {
        id: `dsp-${target.dexId}-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        pokemonUid: target.uid,
        dexId: target.dexId,
        pokemonName: target.name,
        missionId: mission.id,
        missionName: mission.name,
        startedAtMs: nowMs,
        durationMs: mission.durationMs,
        endsAtMs: nowMs + mission.durationMs,
        rewardExp: mission.rewardExp,
        rewardYen: mission.rewardYen,
        successRate,
      };
      const nextCount = daily.usedToday + 1;
      const nextLegCount = mission.isLegendary ? daily.legendaryUsedToday + 1 : daily.legendaryUsedToday;
      const nextLegDate = mission.isLegendary ? daily.dayKey : prev.dailyLegendaryDispatchDate;
      const nextDispatched = new Set([...currentDispatches.map((d) => d.pokemonUid), target.uid]);
      const levelCap = getTrainerLevelCap(prev);
      let nextActiveIdx = prev.activePartyIndex;
      if (prev.party[nextActiveIdx]?.uid === target.uid) {
        const altIdx = prev.party.findIndex((m) => m.hp > 0 && m.level <= levelCap && !nextDispatched.has(m.uid));
        if (altIdx >= 0) nextActiveIdx = altIdx;
      }
      const pct = Math.round(successRate * 100);
      const log = `Đã cử ${target.name.toUpperCase()} đi ${mission.name} (Tỷ lệ thành công: ${pct}% | ${nextCount}/${daily.maxDaily} lượt). Không thể dùng PvE/PvP khi đang Dispatch!`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            activePartyIndex: nextActiveIdx,
            dailyDispatchDate: daily.dayKey,
            dailyDispatchCount: nextCount,
            dailyLegendaryDispatchDate: nextLegDate,
            dailyLegendaryDispatchCount: nextLegCount,
            dispatches: [...currentDispatches, job],
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'claim_dispatch': {
      const currentDispatches = prev.dispatches ?? [];
      const job = currentDispatches.find((d) => d.id === action.jobId);
      if (!job) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy nhiệm vụ Dispatch này.' };
      }
      if (nowMs < job.endsAtMs) {
        const remSec = Math.ceil((job.endsAtMs - nowMs) / 1000);
        return {
          ok: false,
          state: prev,
          actionLog: `${job.pokemonName.toUpperCase()} chưa hoàn thành Dispatch (còn ${remSec}s).`,
        };
      }

      const successRate = job.successRate ?? 1;
      const succeeded = rng() < successRate;
      const gainedExp = succeeded ? job.rewardExp : Math.max(20, Math.floor(job.rewardExp * 0.25));
      const gainedYen = succeeded ? job.rewardYen : 0;

      const party = prev.party.map((m) => ({ ...m }));
      const box = prev.box.map((m) => ({ ...m }));
      let evoLog: string | null = null;
      const dispatchCap = getTrainerLevelCap(prev);
      const pIdx = party.findIndex((m) => m.uid === job.pokemonUid);
      if (pIdx >= 0) {
        const res = grantExpAndLevelUp(party[pIdx]!, gainedExp, dispatchCap);
        party[pIdx] = res.mon;
        evoLog = res.log;
      } else {
        const bIdx = box.findIndex((m) => m.uid === job.pokemonUid);
        if (bIdx >= 0) {
          const res = grantExpAndLevelUp(box[bIdx]!, gainedExp, dispatchCap);
          box[bIdx] = res.mon;
          evoLog = res.log;
        }
      }

      const nextBag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };
      const bonusParts: string[] = [];
      if (succeeded) {
        if (job.missionId === 'patrol-1m') {
          nextBag.redBall += 1;
          nextBag.berries['oran-berry'] = (nextBag.berries['oran-berry'] ?? 0) + 1;
          bonusParts.push('+1 Red Ball', '+1 Oran Berry');
        } else if (job.missionId === 'training-5m') {
          nextBag.greatBall += 1;
          nextBag.berries['sitrus-berry'] = (nextBag.berries['sitrus-berry'] ?? 0) + 1;
          bonusParts.push('+1 Great Ball', '+1 Sitrus Berry');
        } else if (job.missionId === 'expedition-15m') {
          nextBag.greatBall += 2;
          nextBag.items['rare-candy'] = (nextBag.items['rare-candy'] ?? 0) + 1;
          bonusParts.push('+2 Great Ball', '+1 Rare Candy');
        } else if (job.missionId === 'league-30m') {
          nextBag.items['rare-candy'] = (nextBag.items['rare-candy'] ?? 0) + 2;
          nextBag.superPotion = (nextBag.superPotion ?? 0) + 1;
          const stoneKey = EVOLUTION_STONE_KEYS[Math.floor(rng() * EVOLUTION_STONE_KEYS.length)] ?? 'fire-stone';
          nextBag.items[stoneKey] = (nextBag.items[stoneKey] ?? 0) + 1;
          bonusParts.push('+2 Rare Candy', '+1 Super Potion', `+1 ${BAG_ITEM_CATALOG[stoneKey]?.name ?? stoneKey}`);
        }
      }

      const remaining = currentDispatches.filter((d) => d.id !== action.jobId);
      const pct = Math.round(successRate * 100);
      const bonusStr = bonusParts.length > 0 ? ` | Quà thêm: ${bonusParts.join(', ')}` : '';
      const baseLog = succeeded
        ? `Dispatch THÀNH CÔNG (${pct}%) — ${job.pokemonName.toUpperCase()}: +${gainedExp} EXP, +${gainedYen.toLocaleString('en-US')} ¥${bonusStr}!`
        : `Dispatch THẤT BẠI (${pct}%) — ${job.pokemonName.toUpperCase()} chỉ nhận +${gainedExp} EXP an ủi.`;
      const logs = evoLog ? [evoLog, baseLog, ...prev.logs] : [baseLog, ...prev.logs];
      return {
        ok: true,
        state: {
          ...prev,
          yen: prev.yen + gainedYen,
          bag: nextBag,
          party,
          box,
          dispatches: remaining,
          logs: logs.slice(0, 30),
        },
        actionLog: evoLog ?? baseLog,
      };
    }
  }
}
