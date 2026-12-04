/**
 * @file src/pokemon/pokemonEngine.ts
 * @brief Pure authoritative game engine for Pokémon PvE, catching, leveling, evolutions, and PvP turn resolution.
 * @details Shared between frontend UI and Cloudflare Worker / PokemonArenaDO with zero external JSON imports
 *          so Worker bundle size stays minimal.
 */

import type {
  PokemonActionPayload,
  PokemonBattleFieldState,
  PokemonBattleMove,
  PokemonEgg,
  PokemonEvolutionOption,
  PokemonOwnedInstance,
  PokemonRarity,
  PokemonSideEffects,
  PokemonStarterId,
  PokemonStatSpread,
  PokemonStatStages,
  PokemonStatusCondition,
  PokemonTerrain,
  PokemonTowerLootItem,
  PokemonTowerLootLogEntry,
  PokemonTrainerState,
  PokemonWeather,
  PokemonWildEncounter,
} from '../../shared/types';
import {
  applyAutoHeldBerry,
  applyCompetitiveMoveEffect,
  applyDamageWithSubstitute,
  applyEntryHazards,
  applyVolatileEndOfTurn,
  BP_SHOP_CATALOG,
  buildBattleTowerEncounter,
  COMPETITIVE_HELD_ITEMS,
  COMPETITIVE_MOVE_EFFECTS,
  computePvpEloDelta,
  computeTrainerAchievements,
  createEmptySideEffects,
  createEmptyVolatileState,
  getBattleTowerFloorProfile,
  getEffectiveShinyRate,
  getHeldItemSpDefMultiplier,
  getHeldItemSpeedMultiplier,
  getPvpRankTier,
  getPvpSeasonRewardBundle,
  getScreenDamageMultiplier,
  getVnSeasonMonthInfo,
  HYPER_TRAIN_ITEMS,
  isChoiceItem,
  MAX_DAILY_MIRROR_REWARDS,
  MIN_PVP_SEASON_GAMES,
  POKEDEX_EXTRA_HELD_ITEMS,
  resolveVolatilePreMove,
  tickSideScreens,
  TOWER_FLOOR_BASE_YEN,
  TOWER_TICKET_BREAK_EVEN_FLOOR,
  TOWER_TICKET_ITEM_KEY,
  TOWER_TICKET_PRICE_YEN,
  TOWER_TICKET_SPEC,
} from './pokemonCompetitive';
import {
  computeCatchProbability,
  computeContextualCatchMultiplier,
  EV_REDUCING_BERRIES,
  MAX_AUTO_CLIMB_FLOORS,
  PHASE1_UTILITY_ITEMS,
  resolveTerastalModifiers,
  rollInitialTeraType,
  sanitizePokemonNickname,
  suggestOptimalCatchBalls,
  summarizePokemonCombatMetrics,
  TERA_ORB_ITEM_KEY,
  TERA_ORB_PRICE_YEN,
  TERA_TYPES,
} from './pokemonCombatMechanics';
import {
  applyCareerDelta,
  applyQuestIncrement,
  applyRewardItemToBag,
  DEX_MILESTONES,
  getVnDateKey,
  getVnIsoWeekKey,
  resolveMvpAndTopTypes,
  syncQuestBoard,
} from './pokemonQuests';
import tmHmStaticRaw from './tmHmStatic.json';
import levelUpMovesStaticRaw from './levelUpMovesStatic.json';
import itemsCatalogRaw from './itemsCatalogStatic.json';
import naturesStaticRaw from './naturesStatic.json';
import abilitiesCatalogRaw from './abilitiesCatalogStatic.json';
import battleMechanicsRaw from './battleMechanicsStatic.json';
import speciesBaseStatsRaw from './speciesBaseStatsStatic.json';

const SPECIES_BASE_STATS_MAP = speciesBaseStatsRaw as Record<
  string,
  [number, number, number, number, number, number]
>;

export {
  applyAutoHeldBerry,
  applyCareerDelta,
  applyCompetitiveMoveEffect,
  applyDamageWithSubstitute,
  applyEntryHazards,
  applyQuestIncrement,
  applyRewardItemToBag,
  applyVolatileEndOfTurn,
  BP_SHOP_CATALOG,
  computeCatchProbability,
  computeContextualCatchMultiplier,
  computePvpEloDelta,
  computeTrainerAchievements,
  createEmptySideEffects,
  createEmptyVolatileState,
  DEX_MILESTONES,
  EV_REDUCING_BERRIES,
  getBattleTowerFloorProfile,
  getEffectiveShinyRate,
  getPvpRankTier,
  getPvpSeasonRewardBundle,
  getVnDateKey,
  getVnIsoWeekKey,
  getVnSeasonMonthInfo,
  MAX_AUTO_CLIMB_FLOORS,
  MAX_DAILY_MIRROR_REWARDS,
  MIN_PVP_SEASON_GAMES,
  resolveMvpAndTopTypes,
  resolveTerastalModifiers,
  resolveVolatilePreMove,
  rollInitialTeraType,
  sanitizePokemonNickname,
  suggestOptimalCatchBalls,
  summarizePokemonCombatMetrics,
  syncQuestBoard,
  TERA_ORB_ITEM_KEY,
  TERA_ORB_PRICE_YEN,
  TERA_TYPES,
  tickSideScreens,
  TOWER_FLOOR_BASE_YEN,
  TOWER_TICKET_BREAK_EVEN_FLOOR,
  TOWER_TICKET_ITEM_KEY,
  TOWER_TICKET_PRICE_YEN,
};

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

/**
 * @brief Rarity tier configuration governing spawn weights, capture rates, IV floors, owned stat scaling, and wild Epic+ aura multipliers.
 */
export const RARITY_CONFIG: Record<
  PokemonRarity,
  {
    label: string;
    spawnWeight: number;
    catchRate: number;
    rewardMultiplier: number;
    ivFloor: number;
    ownedStatMult: number;
    wildHpMult: number;
    wildStatMult: number;
    wildSpeMult: number;
    wildHpWorldStep: number;
    wildStatWorldStep: number;
    wildSpeWorldStep: number;
  }
> = {
  common: {
    label: 'COMMON',
    spawnWeight: 50,
    catchRate: 210,
    rewardMultiplier: 1.0,
    ivFloor: 0,
    ownedStatMult: 1.0,
    wildHpMult: 1.0,
    wildStatMult: 1.0,
    wildSpeMult: 1.0,
    wildHpWorldStep: 0,
    wildStatWorldStep: 0,
    wildSpeWorldStep: 0,
  },
  uncommon: {
    label: 'UNCOMMON',
    spawnWeight: 27,
    catchRate: 145,
    rewardMultiplier: 1.15,
    ivFloor: 4,
    ownedStatMult: 1.03,
    wildHpMult: 1.0,
    wildStatMult: 1.0,
    wildSpeMult: 1.0,
    wildHpWorldStep: 0,
    wildStatWorldStep: 0,
    wildSpeWorldStep: 0,
  },
  rare: {
    label: 'RARE',
    spawnWeight: 15,
    catchRate: 90,
    rewardMultiplier: 1.35,
    ivFloor: 12,
    ownedStatMult: 1.1,
    wildHpMult: 1.0,
    wildStatMult: 1.0,
    wildSpeMult: 1.0,
    wildHpWorldStep: 0,
    wildStatWorldStep: 0,
    wildSpeWorldStep: 0,
  },
  epic: {
    label: 'EPIC',
    spawnWeight: 5.8,
    catchRate: 50,
    rewardMultiplier: 1.6,
    ivFloor: 18,
    ownedStatMult: 1.2,
    wildHpMult: 1.2,
    wildStatMult: 1.08,
    wildSpeMult: 1.04,
    wildHpWorldStep: 0.02,
    wildStatWorldStep: 0.01,
    wildSpeWorldStep: 0.01,
  },
  legendary: {
    label: 'LEGENDARY',
    spawnWeight: 1.3,
    catchRate: 20,
    rewardMultiplier: 2.3,
    ivFloor: 24,
    ownedStatMult: 1.32,
    wildHpMult: 1.3,
    wildStatMult: 1.12,
    wildSpeMult: 1.07,
    wildHpWorldStep: 0.03,
    wildStatWorldStep: 0.012,
    wildSpeWorldStep: 0.011,
  },
  mythical: {
    label: 'MYTHICAL',
    spawnWeight: 0.5,
    catchRate: 8,
    rewardMultiplier: 3.0,
    ivFloor: 27,
    ownedStatMult: 1.45,
    wildHpMult: 1.95,
    wildStatMult: 1.38,
    wildSpeMult: 1.18,
    wildHpWorldStep: 0.11,
    wildStatWorldStep: 0.03,
    wildSpeWorldStep: 0.018,
  },
};

/**
 * @brief Returns true when a rarity tier triggers Wild Epic+ combat aura scaling in wild encounters.
 * @param rarity Optional Pokémon rarity tier.
 * @return True for `epic`, `legendary`, or `mythical` tiers.
 */
export function isWildRarityBoosted(rarity?: PokemonRarity): boolean {
  return rarity === 'epic' || rarity === 'legendary' || rarity === 'mythical';
}

export const RARITY_BADGE_CLASS: Record<PokemonRarity, string> = {
  common: 'border-base-content/30 bg-base-300/60 text-base-content/80',
  uncommon: 'border-success/60 bg-success/15 text-success',
  rare: 'border-info/70 bg-info/15 text-info',
  epic: 'border-purple-400/75 bg-purple-500/20 text-purple-300',
  legendary: 'border-warning/80 bg-warning/20 text-warning',
  mythical: 'border-error/80 bg-error/20 text-error',
};

export const BASE_LEVEL_CAP = 12;

/**
 * @brief Maximum Pokémon level achievable across all unlocked Worlds (Worlds 1–20).
 */
export const MAX_POKEMON_LEVEL = 1000;

/**
 * @brief Definition for an individual Pokémon fielded by a World Boss.
 */
export interface WorldBossMemberSpec {
  dexId: number;
  pokemonName: string;
  types: string[];
  level: number;
  rarity: PokemonRarity;
  ability?: string;
  heldItem?: string;
  ivs?: PokemonStatSpread;
  baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  moves: PokemonBattleMove[];
}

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
  /** Ordered roster for multi-Pokémon bosses (Worlds 5–20); last entry is the boss ace. */
  team?: WorldBossMemberSpec[];
}

/**
 * @brief Zone-tiered exploration EXP and PvE battle EXP/Yen multipliers across Worlds 1–20.
 */
export interface ZoneRewardSpec {
  exploreBaseExp: number;
  exploreSpanExp: number;
  battleExpMult: number;
  battleYenMult: number;
}

export const ZONE_REWARD_CONFIG: Record<string, ZoneRewardSpec> = {
  'route-1': { exploreBaseExp: 8, exploreSpanExp: 8, battleExpMult: 1.0, battleYenMult: 1.0 },
  cerulean: { exploreBaseExp: 25, exploreSpanExp: 20, battleExpMult: 1.5, battleYenMult: 1.0 },
  'mt-silver': { exploreBaseExp: 80, exploreSpanExp: 60, battleExpMult: 2.2, battleYenMult: 1.0 },
  'victory-road': { exploreBaseExp: 200, exploreSpanExp: 150, battleExpMult: 3.2, battleYenMult: 1.0 },
  'sinnoh-peak': { exploreBaseExp: 480, exploreSpanExp: 300, battleExpMult: 4.5, battleYenMult: 2.2 },
  'kalos-citadel': { exploreBaseExp: 950, exploreSpanExp: 500, battleExpMult: 6.2, battleYenMult: 3.2 },
  'ultra-space': { exploreBaseExp: 1800, exploreSpanExp: 800, battleExpMult: 8.5, battleYenMult: 4.5 },
  'hall-of-origin': { exploreBaseExp: 3200, exploreSpanExp: 1400, battleExpMult: 11.5, battleYenMult: 6.0 },
  'paldea-crater': { exploreBaseExp: 5400, exploreSpanExp: 2200, battleExpMult: 15.0, battleYenMult: 8.0 },
  'galar-summit': { exploreBaseExp: 8600, exploreSpanExp: 3400, battleExpMult: 19.5, battleYenMult: 10.5 },
  'distortion-abyss': { exploreBaseExp: 13500, exploreSpanExp: 5200, battleExpMult: 25.0, battleYenMult: 13.5 },
  'astral-nexus': { exploreBaseExp: 21000, exploreSpanExp: 8000, battleExpMult: 32.0, battleYenMult: 18.0 },
  'aether-rift': { exploreBaseExp: 34_000, exploreSpanExp: 13_000, battleExpMult: 44.0, battleYenMult: 24.0 },
  'paradox-trench': { exploreBaseExp: 52_000, exploreSpanExp: 20_000, battleExpMult: 60.0, battleYenMult: 32.0 },
  'eclipse-sanctum': { exploreBaseExp: 78_000, exploreSpanExp: 30_000, battleExpMult: 80.0, battleYenMult: 42.0 },
  'tempest-spire': { exploreBaseExp: 115_000, exploreSpanExp: 45_000, battleExpMult: 105.0, battleYenMult: 55.0 },
  'chronos-citadel': { exploreBaseExp: 170_000, exploreSpanExp: 65_000, battleExpMult: 140.0, battleYenMult: 72.0 },
  'stellar-forge': { exploreBaseExp: 245_000, exploreSpanExp: 95_000, battleExpMult: 185.0, battleYenMult: 95.0 },
  'void-horizon': { exploreBaseExp: 350_000, exploreSpanExp: 135_000, battleExpMult: 240.0, battleYenMult: 125.0 },
  'omega-pantheon': { exploreBaseExp: 500_000, exploreSpanExp: 200_000, battleExpMult: 320.0, battleYenMult: 165.0 },
};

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
  {
    zoneId: 'sinnoh-peak',
    zoneName: 'Mt. Coronet Peak',
    bossName: 'Champion Cynthia',
    unlocksCap: 125,
    requiresZoneId: 'victory-road',
    rewardYen: 65_000,
    rewardExp: 42_000,
    dexId: 445,
    pokemonName: 'garchomp',
    types: ['dragon', 'ground'],
    level: 102,
    rarity: 'epic',
    baseStats: { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
    moves: [
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'stone-edge', type: 'rock', category: 'physical', power: 100, accuracy: 80, pp: 5, maxPp: 5 },
      { name: 'swords-dance', type: 'normal', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
    ],
    team: [
      {
        dexId: 442,
        pokemonName: 'spiritomb',
        types: ['ghost', 'dark'],
        level: 96,
        rarity: 'epic',
        ability: 'pressure',
        baseStats: { hp: 50, atk: 92, def: 108, spa: 92, spd: 108, spe: 35 },
        moves: [
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'dark-pulse', type: 'dark', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'will-o-wisp', type: 'fire', category: 'status', power: null, accuracy: 85, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 350,
        pokemonName: 'milotic',
        types: ['water'],
        level: 98,
        rarity: 'epic',
        ability: 'marvel-scale',
        baseStats: { hp: 95, atk: 60, def: 79, spa: 100, spd: 125, spe: 81 },
        moves: [
          { name: 'surf', type: 'water', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
        ],
      },
      {
        dexId: 445,
        pokemonName: 'garchomp',
        types: ['dragon', 'ground'],
        level: 102,
        rarity: 'epic',
        ability: 'rough-skin',
        baseStats: { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
        moves: [
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'stone-edge', type: 'rock', category: 'physical', power: 100, accuracy: 80, pp: 5, maxPp: 5 },
          { name: 'swords-dance', type: 'normal', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
        ],
      },
    ],
  },
  {
    zoneId: 'kalos-citadel',
    zoneName: 'Lumiose Citadel',
    bossName: 'Champion Leon',
    unlocksCap: 150,
    requiresZoneId: 'sinnoh-peak',
    rewardYen: 120_000,
    rewardExp: 85_000,
    dexId: 6,
    pokemonName: 'charizard',
    types: ['fire', 'flying'],
    level: 126,
    rarity: 'epic',
    baseStats: { hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100 },
    moves: [
      { name: 'fire-blast', type: 'fire', category: 'special', power: 110, accuracy: 85, pp: 5, maxPp: 5 },
      { name: 'air-slash', type: 'flying', category: 'special', power: 75, accuracy: 95, pp: 15, maxPp: 15 },
      { name: 'solar-beam', type: 'grass', category: 'special', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
    ],
    team: [
      {
        dexId: 887,
        pokemonName: 'dragapult',
        types: ['dragon', 'ghost'],
        level: 120,
        rarity: 'epic',
        ability: 'infiltrator',
        baseStats: { hp: 88, atk: 120, def: 75, spa: 100, spd: 75, spe: 142 },
        moves: [
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 681,
        pokemonName: 'aegislash',
        types: ['steel', 'ghost'],
        level: 122,
        rarity: 'epic',
        ability: 'clear-body',
        baseStats: { hp: 60, atk: 140, def: 140, spa: 140, spd: 140, spe: 60 },
        moves: [
          { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'protect', type: 'normal', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 6,
        pokemonName: 'charizard',
        types: ['fire', 'flying'],
        level: 126,
        rarity: 'epic',
        ability: 'drought',
        baseStats: { hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100 },
        moves: [
          { name: 'fire-blast', type: 'fire', category: 'special', power: 110, accuracy: 85, pp: 5, maxPp: 5 },
          { name: 'air-slash', type: 'flying', category: 'special', power: 75, accuracy: 95, pp: 15, maxPp: 15 },
          { name: 'solar-beam', type: 'grass', category: 'special', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
    ],
  },
  {
    zoneId: 'ultra-space',
    zoneName: 'Ultra Megalopolis',
    bossName: 'Boss Giovanni EX',
    unlocksCap: 175,
    requiresZoneId: 'kalos-citadel',
    rewardYen: 220_000,
    rewardExp: 160_000,
    dexId: 150,
    pokemonName: 'mewtwo',
    types: ['psychic'],
    level: 152,
    rarity: 'legendary',
    baseStats: { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 },
    moves: [
      { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
      { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
    ],
    team: [
      {
        dexId: 248,
        pokemonName: 'tyranitar',
        types: ['rock', 'dark'],
        level: 145,
        rarity: 'epic',
        ability: 'sand-stream',
        baseStats: { hp: 100, atk: 134, def: 110, spa: 95, spd: 100, spe: 61 },
        moves: [
          { name: 'stone-edge', type: 'rock', category: 'physical', power: 100, accuracy: 80, pp: 5, maxPp: 5 },
          { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'ice-punch', type: 'ice', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 487,
        pokemonName: 'giratina',
        types: ['ghost', 'dragon'],
        level: 148,
        rarity: 'legendary',
        ability: 'pressure',
        baseStats: { hp: 150, atk: 100, def: 120, spa: 100, spd: 120, spe: 90 },
        moves: [
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
          { name: 'will-o-wisp', type: 'fire', category: 'status', power: null, accuracy: 85, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 150,
        pokemonName: 'mewtwo',
        types: ['psychic'],
        level: 152,
        rarity: 'legendary',
        ability: 'pressure',
        baseStats: { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 },
        moves: [
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
        ],
      },
    ],
  },
  {
    zoneId: 'hall-of-origin',
    zoneName: 'Hall of Origin',
    bossName: 'Creator Arceus',
    unlocksCap: 200,
    requiresZoneId: 'ultra-space',
    rewardYen: 400_000,
    rewardExp: 320_000,
    dexId: 493,
    pokemonName: 'arceus',
    types: ['normal'],
    level: 182,
    rarity: 'mythical',
    baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
    moves: [
      { name: 'hyper-beam', type: 'normal', category: 'special', power: 150, accuracy: 90, pp: 5, maxPp: 5 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
    ],
    team: [
      {
        dexId: 483,
        pokemonName: 'dialga',
        types: ['steel', 'dragon'],
        level: 172,
        rarity: 'legendary',
        ability: 'pressure',
        baseStats: { hp: 100, atk: 120, def: 120, spa: 150, spd: 100, spe: 90 },
        moves: [
          { name: 'flash-cannon', type: 'steel', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'draco-meteor', type: 'dragon', category: 'special', power: 130, accuracy: 90, pp: 5, maxPp: 5 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 484,
        pokemonName: 'palkia',
        types: ['water', 'dragon'],
        level: 175,
        rarity: 'legendary',
        ability: 'pressure',
        baseStats: { hp: 90, atk: 120, def: 100, spa: 150, spd: 120, spe: 100 },
        moves: [
          { name: 'hydro-pump', type: 'water', category: 'special', power: 110, accuracy: 80, pp: 5, maxPp: 5 },
          { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 493,
        pokemonName: 'arceus',
        types: ['normal'],
        level: 182,
        rarity: 'mythical',
        ability: 'multiscale',
        baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
        moves: [
          { name: 'hyper-beam', type: 'normal', category: 'special', power: 150, accuracy: 90, pp: 5, maxPp: 5 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
        ],
      },
    ],
  },
  {
    zoneId: 'paldea-crater',
    zoneName: 'Area Zero Crater',
    bossName: 'Prof. Sada & Turo',
    unlocksCap: 225,
    requiresZoneId: 'hall-of-origin',
    rewardYen: 650_000,
    rewardExp: 550_000,
    dexId: 1008,
    pokemonName: 'miraidon',
    types: ['electric', 'dragon'],
    level: 208,
    rarity: 'legendary',
    baseStats: { hp: 100, atk: 85, def: 100, spa: 135, spd: 115, spe: 135 },
    moves: [
      { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'draco-meteor', type: 'dragon', category: 'special', power: 130, accuracy: 90, pp: 5, maxPp: 5 },
      { name: 'dazzling-gleam', type: 'fairy', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'overheat', type: 'fire', category: 'special', power: 130, accuracy: 90, pp: 5, maxPp: 5 },
    ],
    team: [
      {
        dexId: 987,
        pokemonName: 'flutter-mane',
        types: ['ghost', 'fairy'],
        level: 196,
        rarity: 'epic',
        ability: 'levitate',
        baseStats: { hp: 55, atk: 55, def: 55, spa: 135, spd: 135, spe: 135 },
        moves: [
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'moonblast', type: 'fairy', category: 'special', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'mystical-fire', type: 'fire', category: 'special', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 1006,
        pokemonName: 'iron-valiant',
        types: ['fairy', 'fighting'],
        level: 200,
        rarity: 'epic',
        ability: 'clear-body',
        baseStats: { hp: 74, atk: 130, def: 90, spa: 120, spd: 60, spe: 116 },
        moves: [
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'moonblast', type: 'fairy', category: 'special', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'psyshock', type: 'psychic', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'ice-punch', type: 'ice', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 1007,
        pokemonName: 'koraidon',
        types: ['fighting', 'dragon'],
        level: 204,
        rarity: 'legendary',
        ability: 'orichalcum-pulse',
        baseStats: { hp: 100, atk: 135, def: 115, spa: 85, spd: 100, spe: 135 },
        moves: [
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'flare-blitz', type: 'fire', category: 'physical', power: 120, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'swords-dance', type: 'normal', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
        ],
      },
      {
        dexId: 1008,
        pokemonName: 'miraidon',
        types: ['electric', 'dragon'],
        level: 208,
        rarity: 'legendary',
        ability: 'hadron-engine',
        baseStats: { hp: 100, atk: 85, def: 100, spa: 135, spd: 115, spe: 135 },
        moves: [
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'draco-meteor', type: 'dragon', category: 'special', power: 130, accuracy: 90, pp: 5, maxPp: 5 },
          { name: 'dazzling-gleam', type: 'fairy', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'overheat', type: 'fire', category: 'special', power: 130, accuracy: 90, pp: 5, maxPp: 5 },
        ],
      },
    ],
  },
  {
    zoneId: 'galar-summit',
    zoneName: 'Crown Tundra Summit',
    bossName: 'Sovereign Calyrex',
    unlocksCap: 250,
    requiresZoneId: 'paldea-crater',
    rewardYen: 950_000,
    rewardExp: 880_000,
    dexId: 890,
    pokemonName: 'eternatus',
    types: ['poison', 'dragon'],
    level: 234,
    rarity: 'legendary',
    baseStats: { hp: 140, atk: 85, def: 95, spa: 145, spd: 95, spe: 130 },
    moves: [
      { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
    ],
    team: [
      {
        dexId: 888,
        pokemonName: 'zacian',
        types: ['fairy', 'steel'],
        level: 222,
        rarity: 'legendary',
        ability: 'clear-body',
        baseStats: { hp: 92, atk: 130, def: 115, spa: 80, spd: 115, spe: 138 },
        moves: [
          { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'play-rough', type: 'fairy', category: 'physical', power: 90, accuracy: 90, pp: 10, maxPp: 10 },
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'swords-dance', type: 'normal', category: 'status', power: null, accuracy: null, pp: 20, maxPp: 20 },
        ],
      },
      {
        dexId: 889,
        pokemonName: 'zamazenta',
        types: ['fighting', 'steel'],
        level: 225,
        rarity: 'legendary',
        ability: 'clear-body',
        baseStats: { hp: 92, atk: 130, def: 115, spa: 80, spd: 115, spe: 138 },
        moves: [
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'ice-fang', type: 'ice', category: 'physical', power: 65, accuracy: 95, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 898,
        pokemonName: 'calyrex',
        types: ['psychic', 'grass'],
        level: 229,
        rarity: 'legendary',
        ability: 'magic-guard',
        baseStats: { hp: 100, atk: 80, def: 80, spa: 145, spd: 100, spe: 130 },
        moves: [
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'energy-ball', type: 'grass', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
        ],
      },
      {
        dexId: 890,
        pokemonName: 'eternatus',
        types: ['poison', 'dragon'],
        level: 234,
        rarity: 'legendary',
        ability: 'pressure',
        baseStats: { hp: 140, atk: 85, def: 95, spa: 145, spd: 95, spe: 130 },
        moves: [
          { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 5, maxPp: 5 },
        ],
      },
    ],
  },
  {
    zoneId: 'distortion-abyss',
    zoneName: 'Distortion Abyss',
    bossName: 'Void Warden Volo',
    unlocksCap: 275,
    requiresZoneId: 'galar-summit',
    rewardYen: 1_400_000,
    rewardExp: 1_400_000,
    dexId: 720,
    pokemonName: 'hoopa',
    types: ['psychic', 'dark'],
    level: 268,
    rarity: 'mythical',
    baseStats: { hp: 80, atk: 160, def: 60, spa: 170, spd: 130, spe: 80 },
    moves: [
      { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'dark-pulse', type: 'dark', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'drain-punch', type: 'fighting', category: 'physical', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'gunk-shot', type: 'poison', category: 'physical', power: 120, accuracy: 80, pp: 5, maxPp: 5 },
    ],
    team: [
      {
        dexId: 491,
        pokemonName: 'darkrai',
        types: ['dark'],
        level: 252,
        rarity: 'mythical',
        ability: 'pressure',
        heldItem: 'life-orb',
        baseStats: { hp: 70, atk: 90, def: 90, spa: 135, spd: 90, spe: 125 },
        moves: [
          { name: 'dark-pulse', type: 'dark', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'focus-blast', type: 'fighting', category: 'special', power: 120, accuracy: 70, pp: 5, maxPp: 5 },
        ],
      },
      {
        dexId: 649,
        pokemonName: 'genesect',
        types: ['bug', 'steel'],
        level: 257,
        rarity: 'mythical',
        ability: 'sheer-force',
        heldItem: 'choice-specs',
        baseStats: { hp: 71, atk: 120, def: 95, spa: 120, spd: 95, spe: 99 },
        moves: [
          { name: 'bug-buzz', type: 'bug', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'flash-cannon', type: 'steel', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 802,
        pokemonName: 'marshadow',
        types: ['fighting', 'ghost'],
        level: 262,
        rarity: 'mythical',
        ability: 'technician',
        heldItem: 'focus-sash',
        baseStats: { hp: 90, atk: 125, def: 80, spa: 90, spd: 90, spe: 125 },
        moves: [
          { name: 'shadow-sneak', type: 'ghost', category: 'physical', power: 40, accuracy: 100, pp: 30, maxPp: 30 },
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'rock-tomb', type: 'rock', category: 'physical', power: 60, accuracy: 95, pp: 15, maxPp: 15 },
          { name: 'ice-punch', type: 'ice', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 720,
        pokemonName: 'hoopa',
        types: ['psychic', 'dark'],
        level: 268,
        rarity: 'mythical',
        ability: 'tinted-lens',
        heldItem: 'assault-vest',
        baseStats: { hp: 80, atk: 160, def: 60, spa: 170, spd: 130, spe: 80 },
        moves: [
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'dark-pulse', type: 'dark', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'drain-punch', type: 'fighting', category: 'physical', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'gunk-shot', type: 'poison', category: 'physical', power: 120, accuracy: 80, pp: 5, maxPp: 5 },
        ],
      },
    ],
  },
  {
    zoneId: 'astral-nexus',
    zoneName: 'Astral Nexus Apex',
    bossName: 'Eternal Zenith',
    unlocksCap: 300,
    requiresZoneId: 'distortion-abyss',
    rewardYen: 2_200_000,
    rewardExp: 2_400_000,
    dexId: 493,
    pokemonName: 'arceus',
    types: ['normal'],
    level: 298,
    rarity: 'mythical',
    baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
    moves: [
      { name: 'judgment', type: 'normal', category: 'special', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
    ],
    team: [
      {
        dexId: 807,
        pokemonName: 'zeraora',
        types: ['electric'],
        level: 276,
        rarity: 'mythical',
        ability: 'volt-absorb',
        heldItem: 'life-orb',
        baseStats: { hp: 88, atk: 112, def: 75, spa: 102, spd: 80, spe: 143 },
        moves: [
          { name: 'thunder-punch', type: 'electric', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'play-rough', type: 'fairy', category: 'physical', power: 90, accuracy: 90, pp: 10, maxPp: 10 },
          { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 721,
        pokemonName: 'volcanion',
        types: ['fire', 'water'],
        level: 281,
        rarity: 'mythical',
        ability: 'water-absorb',
        heldItem: 'assault-vest',
        baseStats: { hp: 80, atk: 110, def: 120, spa: 130, spd: 90, spe: 70 },
        moves: [
          { name: 'steam-eruption', type: 'water', category: 'special', power: 110, accuracy: 95, pp: 5, maxPp: 5 },
          { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 386,
        pokemonName: 'deoxys',
        types: ['psychic'],
        level: 286,
        rarity: 'mythical',
        ability: 'pressure',
        heldItem: 'focus-sash',
        baseStats: { hp: 50, atk: 150, def: 50, spa: 150, spd: 50, spe: 150 },
        moves: [
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'superpower', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 801,
        pokemonName: 'magearna',
        types: ['steel', 'fairy'],
        level: 292,
        rarity: 'mythical',
        ability: 'filter',
        heldItem: 'rocky-helmet',
        baseStats: { hp: 80, atk: 95, def: 115, spa: 130, spd: 115, spe: 65 },
        moves: [
          { name: 'moonblast', type: 'fairy', category: 'special', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'flash-cannon', type: 'steel', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 493,
        pokemonName: 'arceus',
        types: ['normal'],
        level: 298,
        rarity: 'mythical',
        ability: 'multiscale',
        heldItem: 'life-orb',
        baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
        moves: [
          { name: 'judgment', type: 'normal', category: 'special', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
    ],
  },
  {
    zoneId: 'aether-rift',
    zoneName: 'Aether Rift Sanctuary',
    bossName: 'Aether Sovereign',
    unlocksCap: 375,
    requiresZoneId: 'astral-nexus',
    rewardYen: 3_400_000,
    rewardExp: 3_800_000,
    dexId: 890,
    pokemonName: 'eternatus',
    types: ['poison', 'dragon'],
    level: 372,
    rarity: 'legendary',
    baseStats: { hp: 140, atk: 85, def: 95, spa: 145, spd: 95, spe: 130 },
    moves: [
      { name: 'dynamax-cannon', type: 'dragon', category: 'special', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
    ],
    team: [
      {
        dexId: 793,
        pokemonName: 'nihilego',
        types: ['rock', 'poison'],
        level: 335,
        rarity: 'epic',
        ability: 'beast-boost',
        heldItem: 'focus-sash',
        baseStats: { hp: 109, atk: 53, def: 47, spa: 127, spd: 131, spe: 103 },
        moves: [
          { name: 'power-gem', type: 'rock', category: 'special', power: 80, accuracy: 100, pp: 20, maxPp: 20 },
          { name: 'sludge-wave', type: 'poison', category: 'special', power: 95, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'dazzling-gleam', type: 'fairy', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 794,
        pokemonName: 'buzzwole',
        types: ['bug', 'fighting'],
        level: 344,
        rarity: 'epic',
        ability: 'beast-boost',
        heldItem: 'assault-vest',
        baseStats: { hp: 107, atk: 139, def: 139, spa: 53, spd: 53, spe: 79 },
        moves: [
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'leech-life', type: 'bug', category: 'physical', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'ice-punch', type: 'ice', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 795,
        pokemonName: 'pheromosa',
        types: ['bug', 'fighting'],
        level: 353,
        rarity: 'epic',
        ability: 'beast-boost',
        heldItem: 'life-orb',
        baseStats: { hp: 71, atk: 137, def: 37, spa: 137, spd: 37, spe: 151 },
        moves: [
          { name: 'high-jump-kick', type: 'fighting', category: 'physical', power: 130, accuracy: 90, pp: 10, maxPp: 10 },
          { name: 'bug-buzz', type: 'bug', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'drill-run', type: 'ground', category: 'physical', power: 80, accuracy: 95, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 798,
        pokemonName: 'kartana',
        types: ['grass', 'steel'],
        level: 362,
        rarity: 'epic',
        ability: 'beast-boost',
        heldItem: 'choice-scarf',
        baseStats: { hp: 59, atk: 181, def: 131, spa: 59, spd: 31, spe: 109 },
        moves: [
          { name: 'leaf-blade', type: 'grass', category: 'physical', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'smart-strike', type: 'steel', category: 'physical', power: 70, accuracy: null, pp: 10, maxPp: 10 },
          { name: 'sacred-sword', type: 'fighting', category: 'physical', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'night-slash', type: 'dark', category: 'physical', power: 70, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 890,
        pokemonName: 'eternatus',
        types: ['poison', 'dragon'],
        level: 372,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'leftovers',
        baseStats: { hp: 140, atk: 85, def: 95, spa: 145, spd: 95, spe: 130 },
        moves: [
          { name: 'dynamax-cannon', type: 'dragon', category: 'special', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 },
        ],
      },
    ],
  },
  {
    zoneId: 'paradox-trench',
    zoneName: 'Paradox Trench Zero',
    bossName: 'Chronos Warden',
    unlocksCap: 450,
    requiresZoneId: 'aether-rift',
    rewardYen: 5_000_000,
    rewardExp: 6_000_000,
    dexId: 1007,
    pokemonName: 'koraidon',
    types: ['fighting', 'dragon'],
    level: 446,
    rarity: 'legendary',
    baseStats: { hp: 100, atk: 135, def: 115, spa: 85, spd: 100, spe: 135 },
    moves: [
      { name: 'collision-course', type: 'fighting', category: 'physical', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'flare-blitz', type: 'fire', category: 'physical', power: 120, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
    ],
    team: [
      {
        dexId: 987,
        pokemonName: 'flutter-mane',
        types: ['ghost', 'fairy'],
        level: 405,
        rarity: 'epic',
        ability: 'magic-guard',
        heldItem: 'focus-sash',
        baseStats: { hp: 55, atk: 55, def: 55, spa: 135, spd: 135, spe: 135 },
        moves: [
          { name: 'moonblast', type: 'fairy', category: 'special', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'mystical-fire', type: 'fire', category: 'special', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 991,
        pokemonName: 'iron-bundle',
        types: ['ice', 'water'],
        level: 415,
        rarity: 'epic',
        ability: 'sheer-force',
        heldItem: 'life-orb',
        baseStats: { hp: 56, atk: 80, def: 114, spa: 124, spd: 60, spe: 136 },
        moves: [
          { name: 'freeze-dry', type: 'ice', category: 'special', power: 70, accuracy: 100, pp: 20, maxPp: 20 },
          { name: 'hydro-pump', type: 'water', category: 'special', power: 110, accuracy: 80, pp: 5, maxPp: 5 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'air-slash', type: 'flying', category: 'special', power: 75, accuracy: 95, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 1005,
        pokemonName: 'roaring-moon',
        types: ['dragon', 'dark'],
        level: 425,
        rarity: 'epic',
        ability: 'intimidate',
        heldItem: 'choice-band',
        baseStats: { hp: 105, atk: 139, def: 71, spa: 55, spd: 101, spe: 119 },
        moves: [
          { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'outrage', type: 'dragon', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'acrobatics', type: 'flying', category: 'physical', power: 110, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 1008,
        pokemonName: 'miraidon',
        types: ['electric', 'dragon'],
        level: 436,
        rarity: 'legendary',
        ability: 'electric-surge',
        heldItem: 'choice-specs',
        baseStats: { hp: 100, atk: 85, def: 100, spa: 135, spd: 115, spe: 135 },
        moves: [
          { name: 'electro-drift', type: 'electric', category: 'special', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'dazzling-gleam', type: 'fairy', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'overheat', type: 'fire', category: 'special', power: 130, accuracy: 90, pp: 5, maxPp: 5 },
        ],
      },
      {
        dexId: 1007,
        pokemonName: 'koraidon',
        types: ['fighting', 'dragon'],
        level: 446,
        rarity: 'legendary',
        ability: 'drought',
        heldItem: 'life-orb',
        baseStats: { hp: 100, atk: 135, def: 115, spa: 85, spd: 100, spe: 135 },
        moves: [
          { name: 'collision-course', type: 'fighting', category: 'physical', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'flare-blitz', type: 'fire', category: 'physical', power: 120, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
    ],
  },
  {
    zoneId: 'eclipse-sanctum',
    zoneName: 'Eclipse Sanctum',
    bossName: 'Prism Monarch',
    unlocksCap: 525,
    requiresZoneId: 'paradox-trench',
    rewardYen: 7_200_000,
    rewardExp: 9_200_000,
    dexId: 800,
    pokemonName: 'necrozma',
    types: ['psychic'],
    level: 522,
    rarity: 'legendary',
    baseStats: { hp: 97, atk: 107, def: 101, spa: 127, spd: 89, spe: 79 },
    moves: [
      { name: 'photon-geyser', type: 'psychic', category: 'special', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'heat-wave', type: 'fire', category: 'special', power: 95, accuracy: 90, pp: 10, maxPp: 10 },
      { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'power-gem', type: 'rock', category: 'special', power: 80, accuracy: 100, pp: 20, maxPp: 20 },
    ],
    team: [
      {
        dexId: 791,
        pokemonName: 'solgaleo',
        types: ['psychic', 'steel'],
        level: 480,
        rarity: 'legendary',
        ability: 'full-metal-body',
        heldItem: 'assault-vest',
        baseStats: { hp: 137, atk: 137, def: 107, spa: 113, spd: 89, spe: 97 },
        moves: [
          { name: 'sunsteel-strike', type: 'steel', category: 'physical', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'zen-headbutt', type: 'psychic', category: 'physical', power: 80, accuracy: 90, pp: 15, maxPp: 15 },
          { name: 'flare-blitz', type: 'fire', category: 'physical', power: 120, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
        ],
      },
      {
        dexId: 792,
        pokemonName: 'lunala',
        types: ['psychic', 'ghost'],
        level: 490,
        rarity: 'legendary',
        ability: 'multiscale',
        heldItem: 'leftovers',
        baseStats: { hp: 137, atk: 113, def: 89, spa: 137, spd: 107, spe: 97 },
        moves: [
          { name: 'moongeist-beam', type: 'ghost', category: 'special', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'moonblast', type: 'fairy', category: 'special', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 717,
        pokemonName: 'yveltal',
        types: ['dark', 'flying'],
        level: 500,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'life-orb',
        baseStats: { hp: 126, atk: 131, def: 95, spa: 131, spd: 98, spe: 99 },
        moves: [
          { name: 'oblivion-wing', type: 'flying', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'dark-pulse', type: 'dark', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'sucker-punch', type: 'dark', category: 'physical', power: 70, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'heat-wave', type: 'fire', category: 'special', power: 95, accuracy: 90, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 716,
        pokemonName: 'xerneas',
        types: ['fairy'],
        level: 511,
        rarity: 'legendary',
        ability: 'serene-grace',
        heldItem: 'choice-specs',
        baseStats: { hp: 126, atk: 131, def: 95, spa: 131, spd: 98, spe: 99 },
        moves: [
          { name: 'moonblast', type: 'fairy', category: 'special', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'focus-blast', type: 'fighting', category: 'special', power: 120, accuracy: 70, pp: 5, maxPp: 5 },
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 800,
        pokemonName: 'necrozma',
        types: ['psychic'],
        level: 522,
        rarity: 'legendary',
        ability: 'filter',
        heldItem: 'expert-belt',
        baseStats: { hp: 97, atk: 107, def: 101, spa: 127, spd: 89, spe: 79 },
        moves: [
          { name: 'photon-geyser', type: 'psychic', category: 'special', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'heat-wave', type: 'fire', category: 'special', power: 95, accuracy: 90, pp: 10, maxPp: 10 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'power-gem', type: 'rock', category: 'special', power: 80, accuracy: 100, pp: 20, maxPp: 20 },
        ],
      },
    ],
  },
  {
    zoneId: 'tempest-spire',
    zoneName: 'Tempest Spire Zenith',
    bossName: 'Sky Emperor',
    unlocksCap: 600,
    requiresZoneId: 'eclipse-sanctum',
    rewardYen: 10_500_000,
    rewardExp: 14_000_000,
    dexId: 384,
    pokemonName: 'rayquaza',
    types: ['dragon', 'flying'],
    level: 596,
    rarity: 'legendary',
    baseStats: { hp: 105, atk: 150, def: 90, spa: 150, spd: 90, spe: 95 },
    moves: [
      { name: 'dragon-ascent', type: 'flying', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'outrage', type: 'dragon', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
    ],
    team: [
      {
        dexId: 382,
        pokemonName: 'kyogre',
        types: ['water'],
        level: 555,
        rarity: 'legendary',
        ability: 'drizzle',
        heldItem: 'choice-specs',
        baseStats: { hp: 100, atk: 100, def: 90, spa: 150, spd: 140, spe: 90 },
        moves: [
          { name: 'origin-pulse', type: 'water', category: 'special', power: 110, accuracy: 85, pp: 10, maxPp: 10 },
          { name: 'thunder', type: 'electric', category: 'special', power: 110, accuracy: 70, pp: 10, maxPp: 10 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'surf', type: 'water', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 383,
        pokemonName: 'groudon',
        types: ['ground'],
        level: 565,
        rarity: 'legendary',
        ability: 'drought',
        heldItem: 'assault-vest',
        baseStats: { hp: 100, atk: 150, def: 140, spa: 100, spd: 90, spe: 90 },
        moves: [
          { name: 'precipice-blades', type: 'ground', category: 'physical', power: 120, accuracy: 85, pp: 10, maxPp: 10 },
          { name: 'fire-punch', type: 'fire', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'stone-edge', type: 'rock', category: 'physical', power: 100, accuracy: 80, pp: 5, maxPp: 5 },
          { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 250,
        pokemonName: 'ho-oh',
        types: ['fire', 'flying'],
        level: 575,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'heavy-duty-boots',
        baseStats: { hp: 106, atk: 130, def: 90, spa: 110, spd: 154, spe: 90 },
        moves: [
          { name: 'sacred-fire', type: 'fire', category: 'physical', power: 100, accuracy: 95, pp: 5, maxPp: 5 },
          { name: 'brave-bird', type: 'flying', category: 'physical', power: 120, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 249,
        pokemonName: 'lugia',
        types: ['psychic', 'flying'],
        level: 586,
        rarity: 'legendary',
        ability: 'multiscale',
        heldItem: 'leftovers',
        baseStats: { hp: 106, atk: 90, def: 130, spa: 90, spd: 154, spe: 110 },
        moves: [
          { name: 'aeroblast', type: 'flying', category: 'special', power: 100, accuracy: 95, pp: 5, maxPp: 5 },
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'roost', type: 'flying', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 384,
        pokemonName: 'rayquaza',
        types: ['dragon', 'flying'],
        level: 596,
        rarity: 'legendary',
        ability: 'clear-body',
        heldItem: 'life-orb',
        baseStats: { hp: 105, atk: 150, def: 90, spa: 150, spd: 90, spe: 95 },
        moves: [
          { name: 'dragon-ascent', type: 'flying', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'outrage', type: 'dragon', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
    ],
  },
  {
    zoneId: 'chronos-citadel',
    zoneName: 'Chronos Citadel',
    bossName: 'Creation Triumvir',
    unlocksCap: 700,
    requiresZoneId: 'tempest-spire',
    rewardYen: 15_000_000,
    rewardExp: 21_000_000,
    dexId: 487,
    pokemonName: 'giratina-altered',
    types: ['ghost', 'dragon'],
    level: 696,
    rarity: 'legendary',
    baseStats: { hp: 150, atk: 100, def: 120, spa: 100, spd: 120, spe: 90 },
    moves: [
      { name: 'shadow-force', type: 'ghost', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
      { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
    ],
    team: [
      {
        dexId: 486,
        pokemonName: 'regigigas',
        types: ['normal'],
        level: 645,
        rarity: 'legendary',
        ability: 'clear-body',
        heldItem: 'leftovers',
        baseStats: { hp: 110, atk: 160, def: 110, spa: 80, spd: 110, spe: 100 },
        moves: [
          { name: 'crush-grip', type: 'normal', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'drain-punch', type: 'fighting', category: 'physical', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'knock-off', type: 'dark', category: 'physical', power: 65, accuracy: 100, pp: 20, maxPp: 20 },
        ],
      },
      {
        dexId: 483,
        pokemonName: 'dialga',
        types: ['steel', 'dragon'],
        level: 658,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'assault-vest',
        baseStats: { hp: 100, atk: 120, def: 120, spa: 150, spd: 100, spe: 90 },
        moves: [
          { name: 'roar-of-time', type: 'dragon', category: 'special', power: 150, accuracy: 90, pp: 5, maxPp: 5 },
          { name: 'flash-cannon', type: 'steel', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'fire-blast', type: 'fire', category: 'special', power: 110, accuracy: 85, pp: 5, maxPp: 5 },
        ],
      },
      {
        dexId: 484,
        pokemonName: 'palkia',
        types: ['water', 'dragon'],
        level: 670,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'life-orb',
        baseStats: { hp: 90, atk: 120, def: 100, spa: 150, spd: 120, spe: 100 },
        moves: [
          { name: 'spacial-rend', type: 'dragon', category: 'special', power: 100, accuracy: 95, pp: 5, maxPp: 5 },
          { name: 'hydro-pump', type: 'water', category: 'special', power: 110, accuracy: 80, pp: 5, maxPp: 5 },
          { name: 'thunder', type: 'electric', category: 'special', power: 110, accuracy: 70, pp: 10, maxPp: 10 },
          { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
        ],
      },
      {
        dexId: 643,
        pokemonName: 'reshiram',
        types: ['dragon', 'fire'],
        level: 683,
        rarity: 'legendary',
        ability: 'mold-breaker',
        heldItem: 'choice-specs',
        baseStats: { hp: 100, atk: 120, def: 100, spa: 150, spd: 120, spe: 90 },
        moves: [
          { name: 'blue-flare', type: 'fire', category: 'special', power: 130, accuracy: 85, pp: 5, maxPp: 5 },
          { name: 'draco-meteor', type: 'dragon', category: 'special', power: 130, accuracy: 90, pp: 5, maxPp: 5 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 487,
        pokemonName: 'giratina-altered',
        types: ['ghost', 'dragon'],
        level: 696,
        rarity: 'legendary',
        ability: 'levitate',
        heldItem: 'leftovers',
        baseStats: { hp: 150, atk: 100, def: 120, spa: 100, spd: 120, spe: 90 },
        moves: [
          { name: 'shadow-force', type: 'ghost', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
    ],
  },
  {
    zoneId: 'stellar-forge',
    zoneName: 'Stellar Forge Core',
    bossName: 'Tera Architect',
    unlocksCap: 800,
    requiresZoneId: 'chronos-citadel',
    rewardYen: 22_000_000,
    rewardExp: 32_000_000,
    dexId: 1024,
    pokemonName: 'terapagos',
    types: ['normal'],
    level: 796,
    rarity: 'legendary',
    baseStats: { hp: 90, atk: 65, def: 85, spa: 65, spd: 85, spe: 60 },
    moves: [
      { name: 'tera-starstorm', type: 'normal', category: 'special', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
    ],
    team: [
      {
        dexId: 888,
        pokemonName: 'zacian',
        types: ['fairy'],
        level: 735,
        rarity: 'legendary',
        ability: 'sheer-force',
        heldItem: 'choice-band',
        baseStats: { hp: 92, atk: 120, def: 115, spa: 80, spd: 115, spe: 138 },
        moves: [
          { name: 'play-rough', type: 'fairy', category: 'physical', power: 90, accuracy: 90, pp: 10, maxPp: 10 },
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'wild-charge', type: 'electric', category: 'physical', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 889,
        pokemonName: 'zamazenta',
        types: ['fighting'],
        level: 747,
        rarity: 'legendary',
        ability: 'filter',
        heldItem: 'rocky-helmet',
        baseStats: { hp: 92, atk: 120, def: 115, spa: 80, spd: 115, spe: 138 },
        moves: [
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'ice-fang', type: 'ice', category: 'physical', power: 65, accuracy: 95, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 898,
        pokemonName: 'calyrex',
        types: ['psychic', 'grass'],
        level: 760,
        rarity: 'legendary',
        ability: 'magic-guard',
        heldItem: 'focus-sash',
        baseStats: { hp: 100, atk: 80, def: 80, spa: 80, spd: 80, spe: 80 },
        moves: [
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'energy-ball', type: 'grass', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'draining-kiss', type: 'fairy', category: 'special', power: 50, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'giga-drain', type: 'grass', category: 'special', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 1017,
        pokemonName: 'ogerpon',
        types: ['grass'],
        level: 772,
        rarity: 'legendary',
        ability: 'technician',
        heldItem: 'life-orb',
        baseStats: { hp: 80, atk: 120, def: 84, spa: 60, spd: 96, spe: 110 },
        moves: [
          { name: 'horn-leech', type: 'grass', category: 'physical', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'superpower', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'knock-off', type: 'dark', category: 'physical', power: 65, accuracy: 100, pp: 20, maxPp: 20 },
          { name: 'play-rough', type: 'fairy', category: 'physical', power: 90, accuracy: 90, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 646,
        pokemonName: 'kyurem',
        types: ['dragon', 'ice'],
        level: 784,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'choice-specs',
        baseStats: { hp: 125, atk: 130, def: 90, spa: 130, spd: 90, spe: 95 },
        moves: [
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'draco-meteor', type: 'dragon', category: 'special', power: 130, accuracy: 90, pp: 5, maxPp: 5 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'flash-cannon', type: 'steel', category: 'special', power: 80, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 1024,
        pokemonName: 'terapagos',
        types: ['normal'],
        level: 796,
        rarity: 'legendary',
        ability: 'multiscale',
        heldItem: 'leftovers',
        baseStats: { hp: 90, atk: 65, def: 85, spa: 65, spd: 85, spe: 60 },
        moves: [
          { name: 'tera-starstorm', type: 'normal', category: 'special', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
    ],
  },
  {
    zoneId: 'void-horizon',
    zoneName: 'Void Horizon Singularity',
    bossName: 'Singularity Lord',
    unlocksCap: 900,
    requiresZoneId: 'stellar-forge',
    rewardYen: 32_000_000,
    rewardExp: 48_000_000,
    dexId: 1025,
    pokemonName: 'pecharunt',
    types: ['poison', 'ghost'],
    level: 896,
    rarity: 'mythical',
    baseStats: { hp: 88, atk: 88, def: 160, spa: 88, spd: 88, spe: 88 },
    moves: [
      { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'foul-play', type: 'dark', category: 'physical', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
      { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 },
    ],
    team: [
      {
        dexId: 150,
        pokemonName: 'mewtwo',
        types: ['psychic'],
        level: 835,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'life-orb',
        baseStats: { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 },
        moves: [
          { name: 'psystrike', type: 'psychic', category: 'special', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 151,
        pokemonName: 'mew',
        types: ['psychic'],
        level: 847,
        rarity: 'mythical',
        ability: 'synchronize',
        heldItem: 'leftovers',
        baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
        moves: [
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
        ],
      },
      {
        dexId: 251,
        pokemonName: 'celebi',
        types: ['psychic', 'grass'],
        level: 860,
        rarity: 'mythical',
        ability: 'natural-cure',
        heldItem: 'focus-sash',
        baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
        moves: [
          { name: 'energy-ball', type: 'grass', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 385,
        pokemonName: 'jirachi',
        types: ['steel', 'psychic'],
        level: 872,
        rarity: 'mythical',
        ability: 'serene-grace',
        heldItem: 'choice-scarf',
        baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
        moves: [
          { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'zen-headbutt', type: 'psychic', category: 'physical', power: 80, accuracy: 90, pp: 15, maxPp: 15 },
          { name: 'fire-punch', type: 'fire', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'ice-punch', type: 'ice', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 893,
        pokemonName: 'zarude',
        types: ['dark', 'grass'],
        level: 884,
        rarity: 'mythical',
        ability: 'tough-claws',
        heldItem: 'assault-vest',
        baseStats: { hp: 105, atk: 120, def: 105, spa: 70, spd: 95, spe: 105 },
        moves: [
          { name: 'power-whip', type: 'grass', category: 'physical', power: 120, accuracy: 85, pp: 10, maxPp: 10 },
          { name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'drain-punch', type: 'fighting', category: 'physical', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 1025,
        pokemonName: 'pecharunt',
        types: ['poison', 'ghost'],
        level: 896,
        rarity: 'mythical',
        ability: 'filter',
        heldItem: 'rocky-helmet',
        baseStats: { hp: 88, atk: 88, def: 160, spa: 88, spd: 88, spe: 88 },
        moves: [
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'foul-play', type: 'dark', category: 'physical', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 },
        ],
      },
    ],
  },
  {
    zoneId: 'omega-pantheon',
    zoneName: 'Omega Pantheon',
    bossName: 'Omega Creator',
    unlocksCap: 1000,
    requiresZoneId: 'void-horizon',
    rewardYen: 50_000_000,
    rewardExp: 75_000_000,
    dexId: 493,
    pokemonName: 'arceus',
    types: ['normal'],
    level: 998,
    rarity: 'mythical',
    baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
    moves: [
      { name: 'judgment', type: 'normal', category: 'special', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
      { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
    ],
    team: [
      {
        dexId: 150,
        pokemonName: 'mewtwo',
        types: ['psychic'],
        level: 935,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'choice-specs',
        baseStats: { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 },
        moves: [
          { name: 'psystrike', type: 'psychic', category: 'special', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'aura-sphere', type: 'fighting', category: 'special', power: 80, accuracy: null, pp: 20, maxPp: 20 },
          { name: 'ice-beam', type: 'ice', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 384,
        pokemonName: 'rayquaza',
        types: ['dragon', 'flying'],
        level: 948,
        rarity: 'legendary',
        ability: 'clear-body',
        heldItem: 'life-orb',
        baseStats: { hp: 105, atk: 150, def: 90, spa: 150, spd: 90, spe: 95 },
        moves: [
          { name: 'dragon-ascent', type: 'flying', category: 'physical', power: 120, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'outrage', type: 'dragon', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 800,
        pokemonName: 'necrozma',
        types: ['psychic'],
        level: 960,
        rarity: 'legendary',
        ability: 'filter',
        heldItem: 'assault-vest',
        baseStats: { hp: 97, atk: 107, def: 101, spa: 127, spd: 89, spe: 79 },
        moves: [
          { name: 'photon-geyser', type: 'psychic', category: 'special', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'heat-wave', type: 'fire', category: 'special', power: 95, accuracy: 90, pp: 10, maxPp: 10 },
          { name: 'earth-power', type: 'ground', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'power-gem', type: 'rock', category: 'special', power: 80, accuracy: 100, pp: 20, maxPp: 20 },
        ],
      },
      {
        dexId: 890,
        pokemonName: 'eternatus',
        types: ['poison', 'dragon'],
        level: 973,
        rarity: 'legendary',
        ability: 'pressure',
        heldItem: 'leftovers',
        baseStats: { hp: 140, atk: 85, def: 95, spa: 145, spd: 95, spe: 130 },
        moves: [
          { name: 'dynamax-cannon', type: 'dragon', category: 'special', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'sludge-bomb', type: 'poison', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'recover', type: 'normal', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 },
        ],
      },
      {
        dexId: 1007,
        pokemonName: 'koraidon',
        types: ['fighting', 'dragon'],
        level: 985,
        rarity: 'legendary',
        ability: 'drought',
        heldItem: 'focus-sash',
        baseStats: { hp: 100, atk: 135, def: 115, spa: 85, spd: 100, spe: 135 },
        moves: [
          { name: 'collision-course', type: 'fighting', category: 'physical', power: 100, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'dragon-claw', type: 'dragon', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'flare-blitz', type: 'fire', category: 'physical', power: 120, accuracy: 100, pp: 15, maxPp: 15 },
          { name: 'iron-head', type: 'steel', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
      {
        dexId: 493,
        pokemonName: 'arceus',
        types: ['normal'],
        level: 998,
        rarity: 'mythical',
        ability: 'multiscale',
        heldItem: 'life-orb',
        baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
        moves: [
          { name: 'judgment', type: 'normal', category: 'special', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'extreme-speed', type: 'normal', category: 'physical', power: 80, accuracy: 100, pp: 5, maxPp: 5 },
          { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
          { name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 },
        ],
      },
    ],
  },
];

/**
 * @brief Maximum number of wild Pokémon that can attack together in a single Explore ambush pack.
 */
export const MAX_AMBUSH_PACK_SIZE = 6;

/**
 * @brief Rolls the number of wild Pokémon (`1..6`) participating in an Explore ambush.
 * @details Strongly weighted toward solo ambushes (~70% = 1 Pokémon) while preserving
 *          a tapering chance for multi-Pokémon packs up to `MAX_AMBUSH_PACK_SIZE` (6).
 * @param rng Uniform random generator returning values in `[0, 1)`.
 * @return Integer pack size between `1` and `6` inclusive.
 */
export function rollAmbushPackSize(rng: () => number = Math.random): number {
  const roll = rng();
  if (roll < 0.7) return 1;
  if (roll < 0.83) return 2;
  if (roll < 0.91) return 3;
  if (roll < 0.96) return 4;
  if (roll < 0.985) return 5;
  return MAX_AMBUSH_PACK_SIZE;
}

/**
 * @brief Constructs a solo or multi-Pokémon pack ambush encounter from explored wild candidates.
 * @param pool Pre-boosted wild encounter candidates generated for the target zone.
 * @param rawPackSize Desired number of attackers (`1..MAX_AMBUSH_PACK_SIZE`).
 * @return Lead `PokemonWildEncounter` carrying `bossQueue` when `packSize > 1`.
 */
export function buildAmbushPackEncounter(
  pool: PokemonWildEncounter[],
  rawPackSize: number,
): PokemonWildEncounter {
  const count = Math.max(1, Math.min(MAX_AMBUSH_PACK_SIZE, Math.floor(rawPackSize)));
  const first = pool[0]!;
  if (count === 1) {
    return first;
  }
  const members: PokemonWildEncounter[] = [];
  for (let i = 0; i < count; i += 1) {
    const template = pool[i % pool.length]!;
    const suffix = i < pool.length ? '' : `-pack-${i + 1}`;
    members.push({
      ...template,
      uid: `${template.uid}${suffix}`,
      types: [...template.types],
      baseStats: { ...template.baseStats },
      moves: template.moves.map((m) => ({ ...m })),
      ivs: template.ivs ? { ...template.ivs } : undefined,
      isBoss: false,
      bossTitle: 'Bầy Ambush Hoang Dã',
      bossPartyIndex: i + 1,
      bossPartyTotal: count,
    });
  }
  const [lead, ...rest] = members;
  return {
    ...lead!,
    bossQueue: rest,
  };
}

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
 * @brief Builds a single World Boss team member encounter snapshot.
 * @param boss Parent WorldBossSpec metadata.
 * @param member Roster member stats and move definition.
 * @param idx Zero-based position in the boss roster.
 * @param total Total Pokémon carried by the boss.
 * @return Constructed PokemonWildEncounter for that roster slot.
 */
function buildBossMemberEncounter(
  boss: WorldBossSpec,
  member: WorldBossMemberSpec,
  idx: number,
  total: number,
): PokemonWildEncounter {
  const scaled = computeScaledStats(member.baseStats, member.level);
  // High-tier gauntlets (Maps 11–20) scale progressively while preserving exploitable type/defense gaps.
  const worldTier = getWorldTierIndex(boss.zoneId);
  const isOmegaPantheon = boss.zoneId === 'omega-pantheon';
  const isFinalZenith = boss.zoneId === 'astral-nexus';
  const isMythicAbyss = boss.zoneId === 'distortion-abyss';
  const cosmosStep = worldTier >= 13 && worldTier <= 19 ? worldTier - 12 : 0;
  const round2 = (v: number) => Number(v.toFixed(2));
  const hpMult = isOmegaPantheon
    ? 2.9
    : cosmosStep > 0
      ? round2(2.25 + cosmosStep * 0.08)
      : isFinalZenith
        ? 2.2
        : isMythicAbyss
          ? 2.0
          : total > 1
            ? 1.65
            : 2.4;
  const atkMult = isOmegaPantheon
    ? 1.62
    : cosmosStep > 0
      ? round2(1.4 + cosmosStep * 0.03)
      : isFinalZenith
        ? 1.38
        : isMythicAbyss
          ? 1.32
          : total > 1
            ? 1.2
            : 1.25;
  const defMult = isOmegaPantheon
    ? 1.5
    : cosmosStep > 0
      ? round2(1.3 + cosmosStep * 0.025)
      : isFinalZenith
        ? 1.28
        : isMythicAbyss
          ? 1.22
          : total > 1
            ? 1.15
            : 1.2;
  const speMult = isOmegaPantheon
    ? 1.38
    : cosmosStep > 0
      ? round2(1.22 + cosmosStep * 0.02)
      : isFinalZenith
        ? 1.2
        : isMythicAbyss
          ? 1.15
          : total > 1
            ? 1.1
            : 1.15;
  const bossHp = Math.round(scaled.maxHp * hpMult);
  const bossIvs =
    member.ivs ??
    (worldTier >= 11 ? { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } : undefined);
  return {
    uid: `boss-${boss.zoneId}-${idx + 1}-${Date.now()}`,
    dexId: member.dexId,
    name: member.pokemonName,
    types: [...member.types],
    level: member.level,
    hp: bossHp,
    maxHp: bossHp,
    atk: Math.round(scaled.atk * atkMult),
    def: Math.round(scaled.def * defMult),
    spa: Math.round(scaled.spa * atkMult),
    spd: Math.round(scaled.spd * defMult),
    spe: Math.round(scaled.spe * speMult),
    baseStats: { ...member.baseStats },
    moves: member.moves.map((m) => ({ ...m })),
    catchRate: 0,
    zoneId: boss.zoneId,
    rarity: member.rarity,
    ability: member.ability,
    heldItem: member.heldItem,
    ivs: bossIvs ? { ...bossIvs } : undefined,
    isBoss: true,
    bossTitle: `${boss.bossName} (${boss.zoneName})`,
    bossPartyIndex: idx + 1,
    bossPartyTotal: total,
  };
}

/**
 * @brief Builds a PvE encounter snapshot for a World Boss battle (single or multi-Pokémon team).
 * @param zoneId Target zone ID.
 * @return Lead Boss PokemonWildEncounter (with `bossQueue` when `boss.team` has >1 Pokémon) or null.
 */
export function buildWorldBossEncounter(zoneId: string): PokemonWildEncounter | null {
  const boss = getWorldBoss(zoneId);
  if (!boss) return null;
  const roster: WorldBossMemberSpec[] =
    boss.team && boss.team.length > 0
      ? boss.team
      : [
          {
            dexId: boss.dexId,
            pokemonName: boss.pokemonName,
            types: boss.types,
            level: boss.level,
            rarity: boss.rarity,
            baseStats: boss.baseStats,
            moves: boss.moves,
          },
        ];
  const encounters = roster.map((member, idx) => buildBossMemberEncounter(boss, member, idx, roster.length));
  const [lead, ...rest] = encounters;
  if (!lead) return null;
  if (rest.length > 0) {
    lead.bossQueue = rest;
  }
  return lead;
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
 * @brief Resolves a Pokémon's effective rarity tier from an explicit tag or its Dex ID / Base Stat Total.
 * @param dexId National Pokédex ID.
 * @param baseStats Optional base stat spread used to calculate Base Stat Total if no explicit rarity is stored.
 * @param explicitRarity Optional stored rarity tier.
 * @return Resolved PokemonRarity tier.
 */
export function resolvePokemonRarity(
  dexId: number,
  baseStats?: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number },
  explicitRarity?: PokemonRarity,
): PokemonRarity {
  if (MYTHICAL_DEX_IDS.has(dexId)) return 'mythical';
  if (LEGENDARY_DEX_IDS.has(dexId)) return 'legendary';
  if (explicitRarity) return explicitRarity;
  const bst = baseStats
    ? baseStats.hp + baseStats.atk + baseStats.def + baseStats.spa + baseStats.spd + baseStats.spe
    : undefined;
  return classifyPokemonRarity(dexId, bst);
}

/**
 * @brief Selects `count` Pokémon IDs from a weighted rarity pool without uniform legendary inflation.
 * @param pool Candidate entries with `id` and `rarity`.
 * @param count Number of picks requested.
 * @param allowedRarities Set of allowed rarities for the zone.
 * @param rng Random generator in `[0, 1)`.
 * @param rareBonusMult Optional zone multiplier (`>= 1`) slightly boosting `rare`..`mythical` spawn weights.
 * @param radar Optional active Poké Radar / Shiny Lure boosting target `dexId` weight.
 * @return Array of selected Pokédex IDs.
 */
export function pickWeightedWildIds(
  pool: Array<{ id: number; rarity: PokemonRarity }>,
  count: number,
  allowedRarities: ReadonlySet<PokemonRarity>,
  rng: () => number = Math.random,
  rareBonusMult: number = 1,
  radar?: { dexId: number; bonusMult: number } | null,
): number[] {
  const eligible = pool.filter((p) => allowedRarities.has(p.rarity));
  const source = eligible.length > 0 ? eligible : pool;
  if (source.length === 0) return [];

  const bonus = Math.max(1, rareBonusMult);
  const weights = source.map((p) => {
    const base = RARITY_CONFIG[p.rarity].spawnWeight;
    const isRareTier =
      p.rarity === 'rare' ||
      p.rarity === 'epic' ||
      p.rarity === 'legendary' ||
      p.rarity === 'mythical';
    const rarityWeighted = isRareTier ? base * bonus : base;
    if (radar && radar.dexId === p.id && radar.bonusMult > 1) {
      return rarityWeighted * radar.bonusMult;
    }
    return rarityWeighted;
  });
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

/**
 * @brief Maximum total Pokémon eggs a trainer may hatch per calendar day (UTC+7).
 */
export const MAX_DAILY_EGG_HATCHES = 3;

/**
 * @brief Cooldown applied to each parent Pokémon after participating in Daycare breeding (3 days = 72 hours).
 */
export const BREED_PARENT_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * @brief Formats a remaining breeding cooldown duration into a concise human-readable label.
 * @param remainingMs Remaining cooldown duration in milliseconds.
 * @return Concise Vietnamese duration string (e.g., `2 ngày 14g`, `3g 15p`, or `45s`).
 */
export function formatBreedCooldownRemaining(remainingMs: number): string {
  const clamped = Math.max(0, Math.ceil(remainingMs / 1000));
  const days = Math.floor(clamped / 86_400);
  const hours = Math.floor((clamped % 86_400) / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (days > 0) return hours > 0 ? `${days} ngày ${hours}g` : `${days} ngày`;
  if (hours > 0) return mins > 0 ? `${hours}g ${mins}p` : `${hours}g`;
  if (mins > 0) return `${mins}p ${secs}s`;
  return `${Math.max(1, secs)}s`;
}

/**
 * @brief Computes today's Daycare hatch quota usage and per-species history (resets at 00:00 UTC+7).
 * @param state Trainer state holding `dailyEggHatchDate`, `dailyEggHatchCount`, and `dailyEggHatchedDexIds`.
 * @param nowMs Current epoch timestamp in milliseconds.
 * @return Daily hatch status containing `dayKey`, `hatchedDexIds`, `hatchCount`, `remainingHatches`, and `maxPerDay`.
 */
export function getDailyEggHatchStatus(
  state: Pick<PokemonTrainerState, 'dailyEggHatchDate' | 'dailyEggHatchCount' | 'dailyEggHatchedDexIds'>,
  nowMs: number = Date.now(),
): {
  dayKey: string;
  hatchedDexIds: number[];
  hatchCount: number;
  remainingHatches: number;
  maxPerDay: number;
} {
  const dayKey = getDispatchDayKey(nowMs);
  const sameDay = state.dailyEggHatchDate === dayKey;
  const hatchedDexIds =
    sameDay && Array.isArray(state.dailyEggHatchedDexIds)
      ? Array.from(new Set(state.dailyEggHatchedDexIds))
      : [];
  const rawCount = sameDay ? Math.max(0, Math.floor(state.dailyEggHatchCount ?? 0)) : 0;
  const hatchCount = Math.max(rawCount, hatchedDexIds.length);
  return {
    dayKey,
    hatchedDexIds,
    hatchCount,
    remainingHatches: Math.max(0, MAX_DAILY_EGG_HATCHES - hatchCount),
    maxPerDay: MAX_DAILY_EGG_HATCHES,
  };
}

/**
 * @brief Computes today's hatched Pokémon species Dex IDs (resets at 00:00 UTC+7).
 * @param state Trainer state holding `dailyEggHatchDate`, `dailyEggHatchCount`, and `dailyEggHatchedDexIds`.
 * @param nowMs Current epoch timestamp in milliseconds.
 * @return `{ dayKey, hatchedDexIds }` for the current UTC+7 calendar day.
 */
export function getDailyHatchedDexIds(
  state: Pick<PokemonTrainerState, 'dailyEggHatchDate' | 'dailyEggHatchCount' | 'dailyEggHatchedDexIds'>,
  nowMs: number = Date.now(),
): { dayKey: string; hatchedDexIds: number[] } {
  const status = getDailyEggHatchStatus(state, nowMs);
  return { dayKey: status.dayKey, hatchedDexIds: status.hatchedDexIds };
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

/**
 * @brief Yen cost charged when hatching an egg in the Daycare incubator.
 */
export const EGG_HATCH_COST_YEN = 100_000;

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
  cureStatus?: PokemonStatusCondition | 'all';
  evReduceStat?: 'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe';
  evReduceAmount?: number;
  resetAllEvs?: boolean;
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

const OFFENSIVE_CATALOG_HELD_ITEMS = new Set([
  'muscle-band',
  'wise-glasses',
  'expert-belt',
  'punching-glove',
]);

const COMPILED_ITEMS = itemsCatalogRaw as unknown as CompiledItemRecord[];
export const ALL_SHOP_ITEM_KEYS: string[] = [];

for (const item of COMPILED_ITEMS) {
  const keepOffensiveHeld =
    item.kind === 'held' &&
    (Boolean(item.heldBoostType) ||
      OFFENSIVE_CATALOG_HELD_ITEMS.has(item.key) ||
      item.heldCategory === 'leftovers');
  const sanitizedHeldCategory =
    item.heldBoostType || item.key === 'expert-belt'
      ? undefined
      : keepOffensiveHeld
        ? item.heldCategory
        : undefined;
  const sanitizedHeldMult =
    item.key === 'expert-belt'
      ? 1.2
      : keepOffensiveHeld
        ? item.heldMult
        : undefined;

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
      heldCategory: sanitizedHeldCategory,
      heldMult: sanitizedHeldMult,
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

/**
 * @brief Collects all owned held items with positive quantity in the trainer's Bag, sorted alphabetically.
 * @param bagItems Optional bag items count map (`trainer.bag.items`).
 * @return Sorted array of `{ key, spec, qty }` entries for `kind === 'held'` items.
 */
export function getOwnedHeldItems(
  bagItems?: Record<string, number>,
): Array<{ key: string; spec: BagItemSpec; qty: number }> {
  if (!bagItems) return [];
  return Object.entries(bagItems)
    .filter(([key, qty]) => qty > 0 && BAG_ITEM_CATALOG[key]?.kind === 'held')
    .map(([key, qty]) => ({ key, spec: BAG_ITEM_CATALOG[key]!, qty }))
    .sort((a, b) => a.spec.name.localeCompare(b.spec.name));
}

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
export function normalizeTrainerState(
  state: PokemonTrainerState,
  nowMs: number = Date.now(),
): PokemonTrainerState {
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

  const backfillMoves = (rawM: PokemonOwnedInstance): PokemonOwnedInstance => {
    const safeTypes = Array.isArray(rawM.types) && rawM.types.length > 0 ? rawM.types : ['normal'];
    const safeMoves = Array.isArray(rawM.moves) ? rawM.moves : [];
    const safeBase = rawM.baseStats ?? { hp: 60, atk: 60, def: 60, spa: 60, spd: 60, spe: 60 };
    const m: PokemonOwnedInstance = {
      ...rawM,
      uid: rawM.uid || `legacy-${rawM.dexId}`,
      types: safeTypes,
      moves: safeMoves,
      baseStats: safeBase,
      hp: typeof rawM.hp === 'number' ? rawM.hp : 100,
      maxHp: typeof rawM.maxHp === 'number' ? rawM.maxHp : 100,
      atk: typeof rawM.atk === 'number' && Number.isFinite(rawM.atk) ? rawM.atk : 70,
      def: typeof rawM.def === 'number' && Number.isFinite(rawM.def) ? rawM.def : 70,
      spa: typeof rawM.spa === 'number' && Number.isFinite(rawM.spa) ? rawM.spa : 70,
      spd: typeof rawM.spd === 'number' && Number.isFinite(rawM.spd) ? rawM.spd : 70,
      spe: typeof rawM.spe === 'number' && Number.isFinite(rawM.spe) ? rawM.spe : 70,
    };
    if (Array.isArray(m.unlockedMoves)) return m;
    const known = new Set(safeMoves.map((mv) => mv.name));
    const unlocked: PokemonBattleMove[] = [];
    for (let lv = 2; lv <= m.level; lv += 1) {
      unlocked.push(...resolveLevelUpUnlocks(m.dexId, safeTypes, lv, known));
    }
    return { ...m, unlockedMoves: unlocked };
  };

  const syncOwnedRarityPower = (m: PokemonOwnedInstance): PokemonOwnedInstance => {
    const withMoves = backfillMoves(m);
    const teraType = withMoves.teraType ?? withMoves.types[0] ?? 'normal';
    const canonForRarity = getCanonicalSpeciesBaseStats(withMoves.dexId);
    const rarity = resolvePokemonRarity(
      withMoves.dexId,
      canonForRarity ?? withMoves.baseStats,
      withMoves.rarity,
    );
    if (withMoves.isMega || RARITY_CONFIG[rarity].ownedStatMult <= 1) {
      return withMoves.rarity && withMoves.teraType ? withMoves : { ...withMoves, rarity, teraType };
    }
    const scaled = computeScaledStats(
      withMoves.baseStats,
      withMoves.level,
      withMoves.nature,
      withMoves.ivs,
      withMoves.evs,
      rarity,
    );
    const nextMaxHp = Math.max(withMoves.maxHp, scaled.maxHp);
    const hpGain = Math.max(0, nextMaxHp - withMoves.maxHp);
    const nextHp = withMoves.hp <= 0 ? 0 : Math.min(nextMaxHp, withMoves.hp + hpGain);
    return {
      ...withMoves,
      rarity,
      teraType,
      maxHp: nextMaxHp,
      hp: nextHp,
      atk: Math.max(withMoves.atk, scaled.atk),
      def: Math.max(withMoves.def, scaled.def),
      spa: Math.max(withMoves.spa, scaled.spa),
      spd: Math.max(withMoves.spd, scaled.spd),
      spe: Math.max(withMoves.spe, scaled.spe),
    };
  };

  return {
    ...state,
    party: party.map(syncOwnedRarityPower),
    box: box.map(syncOwnedRarityPower),
    activePartyIndex,
    pveWins: state.pveWins ?? 0,
    pvpWins: state.pvpWins ?? 0,
    pvpLosses: state.pvpLosses ?? 0,
    caughtDexIds: Array.isArray(state.caughtDexIds) ? state.caughtDexIds : [],
    logs: Array.isArray(state.logs) ? state.logs : [],
    defeatedBossZones,
    spottedWild: Array.isArray(state.spottedWild) ? state.spottedWild : [],
    dispatches: Array.isArray(state.dispatches) ? state.dispatches : [],
    teamPresets: Array.isArray(state.teamPresets) ? state.teamPresets : [],
    eggs: Array.isArray(state.eggs) ? state.eggs : [],
    battlePoints: state.battlePoints ?? 0,
    battleTowerStreak: state.battleTowerStreak ?? 0,
    battleTowerBest: state.battleTowerBest ?? 0,
    towerLootLogs: Array.isArray(state.towerLootLogs) ? state.towerLootLogs.slice(0, 50) : [],
    hasShinyCharm: Boolean(state.hasShinyCharm),
    hasExpCharm: Boolean(state.hasExpCharm),
    hasAmuletCrown: Boolean(state.hasAmuletCrown),
    shinyChainDexId: state.shinyChainDexId ?? null,
    shinyChainCount: state.shinyChainCount ?? 0,
    activeRadar:
      state.activeRadar && (state.activeRadar.remainingUses ?? 0) > 0 ? state.activeRadar : null,
    qolSettings: { ...(state.qolSettings ?? {}) },
    questBoard: syncQuestBoard(state.questBoard, nowMs),
    claimedDexMilestones: Array.isArray(state.claimedDexMilestones) ? state.claimedDexMilestones : [],
    careerStats: applyCareerDelta(state.careerStats, {}),
    dailyMirrorRewardDate: state.dailyMirrorRewardDate ?? getVnDateKey(nowMs),
    dailyMirrorRewardCount: state.dailyMirrorRewardCount ?? 0,
    pvpElo: state.pvpElo ?? 1000,
    ...(() => {
      const curSeason = getVnSeasonMonthInfo(nowMs).seasonKey;
      const curElo = state.pvpElo ?? 1000;
      const sameSeason = state.pvpSeasonKey === curSeason;
      return {
        pvpSeasonKey: curSeason,
        pvpSeasonGames: sameSeason ? (state.pvpSeasonGames ?? 0) : 0,
        pvpSeasonPeakElo: sameSeason ? Math.max(curElo, state.pvpSeasonPeakElo ?? curElo) : curElo,
        lastClaimedPvpSeason: state.lastClaimedPvpSeason,
      };
    })(),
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

export interface CompiledMoveMechanic {
  priority?: number;
  multiHit?: [number, number];
  drainFraction?: number;
  recoilFraction?: number;
  healFraction?: number;
  isProtect?: boolean;
  status?: PokemonStatusCondition;
  statusChance?: number;
  flinchChance?: number;
  selfStages?: Partial<Record<'atk' | 'def' | 'spa' | 'spd' | 'spe', number>>;
  targetStages?: Partial<Record<'atk' | 'def' | 'spa' | 'spd' | 'spe', number>>;
  targetStageChance?: number;
  setWeather?: Exclude<PokemonWeather, 'none'>;
  setTerrain?: Exclude<PokemonTerrain, 'none'>;
}

export interface CompiledMegaStoneSpec {
  key: string;
  name: string;
  speciesName: string;
  megaName: string;
  typesOverride?: string[];
  abilityOverride?: string;
  statBoosts: { atk: number; def: number; spa: number; spd: number; spe: number };
}

const BATTLE_MECH_DATA = battleMechanicsRaw as unknown as {
  moveMechanics: Record<string, CompiledMoveMechanic>;
  megaStones: CompiledMegaStoneSpec[];
};

export const MOVE_MECHANICS: Record<string, CompiledMoveMechanic> = BATTLE_MECH_DATA.moveMechanics;
export const MEGA_STONE_CATALOG: Record<string, CompiledMegaStoneSpec> = {};
export const MEGA_STONE_KEYS: string[] = [];

for (const ms of BATTLE_MECH_DATA.megaStones) {
  MEGA_STONE_CATALOG[ms.key] = ms;
  MEGA_STONE_KEYS.push(ms.key);
  BAG_ITEM_CATALOG[ms.key] = {
    key: ms.key,
    name: ms.name,
    kind: 'held',
    description: `Mega Stone cho ${ms.speciesName.toUpperCase()} -> ${ms.megaName} (+100 BST trong trận).`,
    buyYen: 250_000,
    sellYen: 75_000,
  };
  (POKEMON_SHOP_PRICES as Record<string, number>)[ms.key] = 250_000;
  if (!ALL_SHOP_ITEM_KEYS.includes(ms.key)) {
    ALL_SHOP_ITEM_KEYS.push(ms.key);
  }
}

for (const item of [...COMPETITIVE_HELD_ITEMS, ...POKEDEX_EXTRA_HELD_ITEMS]) {
  BAG_ITEM_CATALOG[item.key] = { ...item };
  POKEMON_SHOP_PRICES[item.key] = item.buyYen;
  if (!ALL_SHOP_ITEM_KEYS.includes(item.key)) {
    ALL_SHOP_ITEM_KEYS.push(item.key);
  }
}

for (const item of HYPER_TRAIN_ITEMS) {
  BAG_ITEM_CATALOG[item.key] = { ...item };
}

BAG_ITEM_CATALOG[TOWER_TICKET_ITEM_KEY] = { ...TOWER_TICKET_SPEC };
POKEMON_SHOP_PRICES[TOWER_TICKET_ITEM_KEY] = TOWER_TICKET_PRICE_YEN;
if (!ALL_SHOP_ITEM_KEYS.includes(TOWER_TICKET_ITEM_KEY)) {
  ALL_SHOP_ITEM_KEYS.unshift(TOWER_TICKET_ITEM_KEY);
}

for (const uItem of PHASE1_UTILITY_ITEMS) {
  BAG_ITEM_CATALOG[uItem.key] = {
    key: uItem.key,
    name: uItem.name,
    kind: uItem.kind,
    description: uItem.description,
    buyYen: uItem.buyYen,
    sellYen: uItem.sellYen,
    resetAllEvs: uItem.resetAllEvs,
  };
  POKEMON_SHOP_PRICES[uItem.key] = uItem.buyYen;
  if (!ALL_SHOP_ITEM_KEYS.includes(uItem.key)) {
    ALL_SHOP_ITEM_KEYS.push(uItem.key);
  }
}

for (const [berryKey, statKey] of Object.entries(EV_REDUCING_BERRIES)) {
  if (BAG_ITEM_CATALOG[berryKey]) {
    BAG_ITEM_CATALOG[berryKey].evReduceStat = statKey;
    BAG_ITEM_CATALOG[berryKey].evReduceAmount = 10;
    BAG_ITEM_CATALOG[berryKey].description =
      `Berry tẩy EV (60s). Giảm -10 EV ${statKey.toUpperCase()} để build lại chỉ số.`;
  }
}

const STATUS_CURE_MAP: Record<string, PokemonStatusCondition | 'all'> = {
  antidote: 'poison',
  'burn-heal': 'burn',
  'paralyze-heal': 'paralysis',
  awakening: 'sleep',
  'ice-heal': 'freeze',
  'full-heal': 'all',
  'full-restore': 'all',
  'lum-berry': 'all',
  'cheri-berry': 'paralysis',
  'chesto-berry': 'sleep',
  'pecha-berry': 'poison',
  'rawst-berry': 'burn',
  'aspear-berry': 'freeze',
};
for (const [k, cure] of Object.entries(STATUS_CURE_MAP)) {
  if (BAG_ITEM_CATALOG[k]) {
    BAG_ITEM_CATALOG[k].cureStatus = cure;
  }
}

/**
 * @brief Creates a neutral stage object (`atk..spe = 0`).
 * @return Fresh `PokemonStatStages`.
 */
export function createEmptyStages(): PokemonStatStages {
  return { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
}

/**
 * @brief Creates a zeroed EV spread (`0` in every stat).
 * @return Fresh `PokemonStatSpread`.
 */
export function createEmptyEvs(): PokemonStatSpread {
  return { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
}

/**
 * @brief Rolls uniform random Individual Values (`0..31`) across all 6 stats.
 * @param rng Optional deterministic RNG in `[0, 1)`.
 * @return Rolled IV spread.
 */
export function rollRandomIvs(rng: () => number = Math.random): PokemonStatSpread {
  const r = () => Math.min(31, Math.floor(rng() * 32));
  return { hp: r(), atk: r(), def: r(), spa: r(), spd: r(), spe: r() };
}

/**
 * @brief Rolls Individual Values (`0..31`) respecting guaranteed minimum IV floors for higher rarity tiers.
 * @param rarity Target Pokémon rarity tier (defaults to `'common'`).
 * @param rng Optional deterministic RNG in `[0, 1)`.
 * @return Rolled IV spread with each stat bounded within `[RARITY_CONFIG[rarity].ivFloor, 31]`.
 */
export function rollIvsForRarity(
  rarity: PokemonRarity = 'common',
  rng: () => number = Math.random,
): PokemonStatSpread {
  const floor = Math.max(0, Math.min(31, RARITY_CONFIG[rarity]?.ivFloor ?? 0));
  const span = 32 - floor;
  const roll = () => Math.min(31, floor + Math.floor(rng() * span));
  return { hp: roll(), atk: roll(), def: roll(), spa: roll(), spd: roll(), spe: roll() };
}

/**
 * @brief Rolls whether a spawned or bred Pokémon is Shiny.
 * @param rng Optional deterministic RNG in `[0, 1)`.
 * @param rate Shiny probability (defaults to `1 / 512`).
 * @return True if Shiny.
 */
export function rollIsShiny(rng: () => number = Math.random, rate: number = 1 / 512): boolean {
  return rng() < rate;
}

/**
 * @brief Clamps a battle stat stage to `[-6, 6]`.
 * @param val Raw stage integer.
 * @return Clamped stage in `[-6, 6]`.
 */
export function clampStage(val: number): number {
  return Math.max(-6, Math.min(6, Math.trunc(val)));
}

/**
 * @brief Computes the standard Pokémon multiplier for a battle stage (`-6..+6`).
 * @param stage Stage value (`-6..+6`).
 * @return Multiplier between `0.25` and `4.0`.
 */
export function getStageMultiplier(stage: number): number {
  const s = clampStage(stage);
  return s >= 0 ? (2 + s) / 2 : 2 / (2 - s);
}

/**
 * @brief Computes effective Speed in battle accounting for paralysis, speed stages, and weather/terrain abilities.
 * @param mon Combatant with speed, status, ability.
 * @param stages Active stat stages.
 * @param weather Current battle weather.
 * @param terrain Current battle terrain.
 * @return Effective battle Speed integer.
 */
export function getEffectiveSpeed(
  mon: { spe: number; status?: PokemonStatusCondition | null; ability?: string; heldItem?: string },
  stages?: PokemonStatStages,
  weather: PokemonWeather = 'none',
  terrain: PokemonTerrain = 'none',
): number {
  let spe = mon.spe * getStageMultiplier(stages?.spe ?? 0);
  spe *= getHeldItemSpeedMultiplier(mon.heldItem);
  if (mon.status === 'paralysis' && mon.ability !== 'quick-feet') {
    spe *= 0.5;
  } else if (mon.status && mon.ability === 'quick-feet') {
    spe *= 1.5;
  }
  if (mon.ability === 'swift-swim' && weather === 'rain') spe *= 2;
  if (mon.ability === 'chlorophyll' && weather === 'sun') spe *= 2;
  if (mon.ability === 'sand-rush' && weather === 'sandstorm') spe *= 2;
  if (mon.ability === 'slush-rush' && weather === 'snow') spe *= 2;
  if (mon.ability === 'surge-surfer' && terrain === 'electric') spe *= 2;
  return Math.max(1, Math.round(spe));
}

/**
 * @brief Returns the priority bracket (`-7..+5`) for a move given attacker's ability.
 * @param move Target move.
 * @param attackerAbility Optional attacker ability key.
 * @return Effective priority bracket integer.
 */
/**
 * @brief Looks up official Pokédex canonical base stats (`[hp, atk, def, spa, spd, spe]`) for a species ID.
 * @param dexId Numeric National Pokédex ID (`1..1025`).
 * @return Canonical `PokemonStatSpread`, or null if the species ID is absent from the static map.
 */
export function getCanonicalSpeciesBaseStats(dexId: number): PokemonStatSpread | null {
  const tuple = SPECIES_BASE_STATS_MAP[String(dexId)];
  if (!tuple || tuple.length < 6) return null;
  return {
    hp: tuple[0],
    atk: tuple[1],
    def: tuple[2],
    spa: tuple[3],
    spd: tuple[4],
    spe: tuple[5],
  };
}

/**
 * @brief Clamps a Pokémon EV spread to competitive limits (`0..252` per stat and `<= 510` total).
 * @details Truncates each numeric stat entry into `[0, 252]` and deterministically trims any excess over `510`
 *          from `spe` back toward `hp` so competitive totals never exceed `510`.
 * @param rawEvs Optional EV spread attached to a Pokémon (missing entries default to `0`).
 * @return Normalized `PokemonStatSpread` bounded by `[0, 252]` per stat and `<= 510` combined.
 */
export function capEvSpreadForCompetitive(rawEvs?: PokemonStatSpread): PokemonStatSpread {
  const clampOne = (value: unknown): number => {
    const num = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
    return Math.max(0, Math.min(252, num));
  };
  const capped: PokemonStatSpread = {
    hp: clampOne(rawEvs?.hp),
    atk: clampOne(rawEvs?.atk),
    def: clampOne(rawEvs?.def),
    spa: clampOne(rawEvs?.spa),
    spd: clampOne(rawEvs?.spd),
    spe: clampOne(rawEvs?.spe),
  };
  const orderedKeys: Array<keyof PokemonStatSpread> = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
  let total = capped.hp + capped.atk + capped.def + capped.spa + capped.spd + capped.spe;
  if (total > 510) {
    let excess = total - 510;
    for (let i = orderedKeys.length - 1; i >= 0 && excess > 0; i -= 1) {
      const key = orderedKeys[i]!;
      const drop = Math.min(capped[key], excess);
      capped[key] -= drop;
      excess -= drop;
      total -= drop;
    }
  }
  return capped;
}

/**
 * @brief Clamps IV values to `[0, 31]` for competitive battle normalization.
 * @param rawIvs Existing IV spread attached to a Pokémon instance.
 * @return Normalized `PokemonStatSpread` with every stat clamped in `[0, 31]`.
 */
function capIvSpreadForCompetitive(rawIvs: PokemonStatSpread): PokemonStatSpread {
  const clampIv = (value: unknown): number => {
    const num = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 15;
    return Math.max(0, Math.min(31, num));
  };
  return {
    hp: clampIv(rawIvs.hp),
    atk: clampIv(rawIvs.atk),
    def: clampIv(rawIvs.def),
    spa: clampIv(rawIvs.spa),
    spd: clampIv(rawIvs.spd),
    spe: clampIv(rawIvs.spe),
  };
}

/**
 * @brief Produces a non-mutating combat snapshot capped to canonical species base stats, `EV <= 252` (`<= 510` total), and `IV <= 31`.
 * @details Preserves unlimited PvE Vitamin `baseStats` growth on persisted trainer party data while recalculating
 *          HP, ATK, DEF, SPA, SPD, and SPE for Battle Tower and PvP using canonical Pokédex base stats (plus
 *          matching Mega Stone boosts when Mega Evolved). Current HP scales proportionally without rounding drift
 *          when unbloated.
 * @param mon Owned Pokémon instance to normalize for competitive combat.
 * @return Clamped `PokemonOwnedInstance` snapshot safe for Battle Tower and PvP resolution.
 */
export function capPokemonForCompetitiveBattle(mon: PokemonOwnedInstance): PokemonOwnedInstance {
  const canonBase = getCanonicalSpeciesBaseStats(mon.dexId);
  let baseLimit: PokemonStatSpread | null = canonBase;
  if (canonBase && mon.isMega) {
    const stone = mon.heldItem ? MEGA_STONE_CATALOG[mon.heldItem] : undefined;
    if (stone) {
      baseLimit = {
        hp: canonBase.hp,
        atk: Math.max(10, canonBase.atk + stone.statBoosts.atk),
        def: Math.max(10, canonBase.def + stone.statBoosts.def),
        spa: Math.max(10, canonBase.spa + stone.statBoosts.spa),
        spd: Math.max(10, canonBase.spd + stone.statBoosts.spd),
        spe: Math.max(10, canonBase.spe + stone.statBoosts.spe),
      };
    }
  }
  const cappedBase: PokemonStatSpread = baseLimit
    ? {
        hp: Math.min(mon.baseStats.hp, baseLimit.hp),
        atk: Math.min(mon.baseStats.atk, baseLimit.atk),
        def: Math.min(mon.baseStats.def, baseLimit.def),
        spa: Math.min(mon.baseStats.spa, baseLimit.spa),
        spd: Math.min(mon.baseStats.spd, baseLimit.spd),
        spe: Math.min(mon.baseStats.spe, baseLimit.spe),
      }
    : { ...mon.baseStats };

  const cappedEvs = capEvSpreadForCompetitive(mon.evs);
  const cappedIvs = mon.ivs ? capIvSpreadForCompetitive(mon.ivs) : undefined;
  const monRarity = resolvePokemonRarity(
    mon.dexId,
    canonBase ?? cappedBase,
    canonBase ? undefined : mon.rarity,
  );
  const scaled = computeScaledStats(cappedBase, mon.level, mon.nature, cappedIvs, cappedEvs, monRarity);

  let nextHp = 0;
  if (mon.hp > 0) {
    if (scaled.maxHp === mon.maxHp) {
      nextHp = Math.min(scaled.maxHp, mon.hp);
    } else if (mon.hp >= mon.maxHp) {
      nextHp = scaled.maxHp;
    } else {
      nextHp = Math.max(1, Math.min(scaled.maxHp, Math.round((mon.hp / Math.max(1, mon.maxHp)) * scaled.maxHp)));
    }
  }

  return {
    ...mon,
    baseStats: cappedBase,
    ...(cappedIvs ? { ivs: cappedIvs } : {}),
    evs: cappedEvs,
    rarity: monRarity,
    maxHp: scaled.maxHp,
    hp: nextHp,
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
  };
}

/**
 * @brief Synchronizes HP ratio, status conditions, and consumed held items from a capped combat snapshot back to a persisted party member.
 * @param target Persisted party Pokémon instance mutated in place after a Battle Tower or Mirror PvP combat step.
 * @param combat Capped combat snapshot reflecting turn damage, status changes, and berry consumption.
 */
function syncCombatSnapshotToTarget(target: PokemonOwnedInstance, combat: PokemonOwnedInstance): void {
  target.status = combat.status;
  target.statusTurns = combat.statusTurns;
  target.heldItem = combat.heldItem;
  if (combat.hp <= 0) {
    target.hp = 0;
  } else if (combat.maxHp === target.maxHp) {
    target.hp = Math.min(target.maxHp, combat.hp);
  } else if (combat.hp >= combat.maxHp) {
    target.hp = target.maxHp;
  } else {
    target.hp = Math.max(1, Math.min(target.maxHp, Math.round((combat.hp / Math.max(1, combat.maxHp)) * target.maxHp)));
  }
}

/**
 * @brief Checks whether a Pokémon's persisted stats or EVs exceed its competitive Battle Tower / PvP cap.
 * @param mon Owned Pokémon instance to inspect.
 * @return True if any stat, baseStat, or EV exceeds its competitive cap.
 */
function hasStatAboveCompetitiveCap(mon: PokemonOwnedInstance): boolean {
  const capped = capPokemonForCompetitiveBattle(mon);
  return (
    mon.maxHp > capped.maxHp ||
    mon.atk > capped.atk ||
    mon.def > capped.def ||
    mon.spa > capped.spa ||
    mon.spd > capped.spd ||
    mon.spe > capped.spe
  );
}

/**
 * @brief Converts an opponent trainer's real party into a full multi-Pokémon AI Mirror PvP encounter (strictly 0 ELO).
 * @param opponentDisplayName Opponent display name shown in battle UI.
 * @param opponentParty Up to 6 opponent Pokémon preserving moves, nature, ability, IVs, EVs, held items, and Tera Type.
 * @param targetOwnerId Optional opponent owner ID.
 * @param targetUsername Optional opponent handle.
 * @return Lead `PokemonWildEncounter` carrying `bossQueue` teammates or null when opponent has no Pokémon.
 */
export function buildMirrorPvpEncounter(
  opponentDisplayName: string,
  opponentParty: PokemonOwnedInstance[],
  targetOwnerId?: string,
  targetUsername?: string,
): PokemonWildEncounter | null {
  const valid = opponentParty.filter((m) => m && m.level > 0).slice(0, 6);
  if (valid.length === 0) return null;

  const toMirrorMember = (rawMon: PokemonOwnedInstance, idx: number): PokemonWildEncounter => {
    const mon = capPokemonForCompetitiveBattle(rawMon);
    return {
      uid: `mirror-${targetOwnerId ?? 'ai'}-${idx}-${mon.dexId}-${Date.now().toString(36)}`,
      dexId: mon.dexId,
      name: mon.nickname ? `${mon.nickname} (${mon.name})` : mon.name,
      types: Array.isArray(mon.types) && mon.types.length > 0 ? [...mon.types] : ['normal'],
      teraType: mon.teraType ?? mon.types?.[0] ?? 'normal',
      rarity: mon.rarity,
      nature: mon.nature,
      ability: mon.ability,
      heldItem: mon.heldItem,
      ivs: mon.ivs ? { ...mon.ivs } : undefined,
      isShiny: mon.isShiny,
      level: mon.level,
      hp: Math.max(1, mon.maxHp),
      maxHp: Math.max(1, mon.maxHp),
      atk: Math.max(1, mon.atk),
      def: Math.max(1, mon.def),
      spa: Math.max(1, mon.spa),
      spd: Math.max(1, mon.spd),
      spe: Math.max(1, mon.spe),
      baseStats: { ...mon.baseStats },
      moves:
        Array.isArray(mon.moves) && mon.moves.length > 0
          ? mon.moves.map((mv) => ({ ...mv, pp: mv.maxPp }))
          : [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      catchRate: 0,
      zoneId: 'mirror-arena',
      isMirrorPvp: true,
      isBoss: false,
      isTower: false,
      mirrorOwnerId: targetOwnerId,
      mirrorUsername: targetUsername,
      bossTitle: `Mirror: ${opponentDisplayName}`,
      bossPartyIndex: idx + 1,
      bossPartyTotal: valid.length,
    };
  };

  const members = valid.map(toMirrorMember);
  const [lead, ...rest] = members;
  return {
    ...lead!,
    bossQueue: rest,
  };
}

export function getMovePriority(move: PokemonBattleMove, attackerAbility?: string): number {
  const mech = MOVE_MECHANICS[move.name];
  let prio = mech?.priority ?? 0;
  if (attackerAbility === 'prankster' && move.category === 'status') prio += 1;
  if (attackerAbility === 'gale-wings' && move.type === 'flying') prio += 1;
  if (attackerAbility === 'triage' && ((mech?.healFraction ?? 0) > 0 || (mech?.drainFraction ?? 0) > 0)) prio += 3;
  return prio;
}

/**
 * @brief Initializes a battle field and applies switch-in abilities (`Drought`, `Drizzle`, `Sand Stream`, `Snow Warning`, Surges, `Intimidate`).
 * @param p1Mon Player active Pokémon.
 * @param p2Mon Enemy/Opponent active Pokémon.
 * @return Initialized `PokemonBattleFieldState` and entry log lines.
 */
/**
 * @brief Applies switch-in weather, terrain, or Intimidate abilities onto the battle field.
 * @param mon Incoming Pokémon whose ability triggers on entry.
 * @param targetMon Active opposing Pokémon targeted by Intimidate.
 * @param field Mutable battle field state updated with weather/terrain changes.
 * @param targetStages Opposing stat stage object mutated by Intimidate.
 * @return Log lines emitted by the entry ability.
 */
export function applyPokemonEntryAbility(
  mon: { name: string; ability?: string },
  targetMon: { name: string; ability?: string },
  field: PokemonBattleFieldState,
  targetStages: PokemonStatStages,
): string[] {
  const entryLogs: string[] = [];
  const ab = mon.ability;
  if (!ab) return entryLogs;

  if (ab === 'drought' || ab === 'orichalcum-pulse') {
    field.weather = 'sun';
    field.weatherTurns = 5;
    entryLogs.push(`☀ ${mon.name.toUpperCase()} [${formatAbilityName(ab)}] gọi nắng gắt (Sun 5 lượt)!`);
  } else if (ab === 'drizzle' || ab === 'primordial-sea') {
    field.weather = 'rain';
    field.weatherTurns = 5;
    entryLogs.push(`🌧 ${mon.name.toUpperCase()} [${formatAbilityName(ab)}] gọi mưa lớn (Rain 5 lượt)!`);
  } else if (ab === 'sand-stream') {
    field.weather = 'sandstorm';
    field.weatherTurns = 5;
    entryLogs.push(`🏜 ${mon.name.toUpperCase()} [${formatAbilityName(ab)}] tạo Bão Cát (Sandstorm 5 lượt)!`);
  } else if (ab === 'snow-warning') {
    field.weather = 'snow';
    field.weatherTurns = 5;
    entryLogs.push(`❄ ${mon.name.toUpperCase()} [${formatAbilityName(ab)}] gọi Bão Tuyết (Snow 5 lượt)!`);
  } else if (ab === 'electric-surge' || ab === 'hadron-engine') {
    field.terrain = 'electric';
    field.terrainTurns = 5;
    entryLogs.push(`⚡ ${mon.name.toUpperCase()} [${formatAbilityName(ab)}] kích hoạt Electric Terrain!`);
  } else if (ab === 'grassy-surge') {
    field.terrain = 'grassy';
    field.terrainTurns = 5;
    entryLogs.push(`🌿 ${mon.name.toUpperCase()} [${formatAbilityName(ab)}] kích hoạt Grassy Terrain!`);
  } else if (ab === 'psychic-surge') {
    field.terrain = 'psychic';
    field.terrainTurns = 5;
    entryLogs.push(`🔮 ${mon.name.toUpperCase()} [${formatAbilityName(ab)}] kích hoạt Psychic Terrain!`);
  } else if (ab === 'misty-surge') {
    field.terrain = 'misty';
    field.terrainTurns = 5;
    entryLogs.push(`🌫 ${mon.name.toUpperCase()} [${formatAbilityName(ab)}] kích hoạt Misty Terrain!`);
  } else if (ab === 'intimidate') {
    const tAb = targetMon.ability;
    if (tAb === 'clear-body' || tAb === 'white-smoke' || tAb === 'hyper-cutter' || tAb === 'full-metal-body') {
      entryLogs.push(`${targetMon.name.toUpperCase()} [${formatAbilityName(tAb)}] chặn Intimidate!`);
    } else {
      targetStages.atk = clampStage(targetStages.atk - 1);
      entryLogs.push(`💢 ${mon.name.toUpperCase()} [Intimidate] giảm -1 ATK của ${targetMon.name.toUpperCase()}!`);
    }
  }

  return entryLogs;
}

/**
 * @brief Initializes Weather, Terrain, and Switch-In Abilities (Drought/Drizzle/Intimidate/etc.) at battle start.
 * @param p1Mon Player active Pokémon.
 * @param p2Mon Enemy/Opponent active Pokémon.
 * @return Initialized `PokemonBattleFieldState` and entry log lines.
 */
export function createBattleFieldForMatch(
  p1Mon: { name: string; ability?: string },
  p2Mon: { name: string; ability?: string },
): { field: PokemonBattleFieldState; entryLogs: string[] } {
  const field: PokemonBattleFieldState = {
    battleTurn: 1,
    weather: 'none',
    weatherTurns: 0,
    terrain: 'none',
    terrainTurns: 0,
    playerStages: createEmptyStages(),
    enemyStages: createEmptyStages(),
    playerProtected: false,
    enemyProtected: false,
    playerTerastallized: false,
    playerTeraType: null,
    enemyTerastallized: false,
    enemyTeraType: null,
    playerSide: createEmptySideEffects(),
    enemySide: createEmptySideEffects(),
    playerVolatile: createEmptyVolatileState(),
    enemyVolatile: createEmptyVolatileState(),
  };
  const entryLogs = [
    ...applyPokemonEntryAbility(p1Mon, p2Mon, field, field.enemyStages),
    ...applyPokemonEntryAbility(p2Mon, p1Mon, field, field.playerStages),
  ];
  return { field, entryLogs };
}

/**
 * @brief Checks if a Pokémon holds a compatible Mega Stone and is eligible to Mega Evolve.
 * @param mon Owned Pokémon instance.
 * @return Matching `CompiledMegaStoneSpec` or null.
 */
export function getMatchingMegaStone(mon: PokemonOwnedInstance | undefined): CompiledMegaStoneSpec | null {
  if (!mon || mon.isMega || !mon.heldItem) return null;
  const spec = MEGA_STONE_CATALOG[mon.heldItem];
  if (!spec) return null;
  const baseName = mon.name.toLowerCase();
  if (spec.speciesName === baseName || baseName.startsWith(`${spec.speciesName}-`)) {
    return spec;
  }
  return null;
}

/**
 * @brief Temporarily transforms a Pokémon into its Mega Evolution form for the duration of battle.
 * @param mon Owned Pokémon instance.
 * @return Outcome with transformed instance and announcement log.
 */
export function applyMegaEvolution(mon: PokemonOwnedInstance): {
  ok: boolean;
  mon: PokemonOwnedInstance;
  log: string;
} {
  const stone = getMatchingMegaStone(mon);
  if (!stone) {
    return { ok: false, mon, log: `${mon.name.toUpperCase()} không mang Mega Stone phù hợp!` };
  }
  const boostedBase: PokemonStatSpread = {
    hp: mon.baseStats.hp,
    atk: Math.max(10, mon.baseStats.atk + stone.statBoosts.atk),
    def: Math.max(10, mon.baseStats.def + stone.statBoosts.def),
    spa: Math.max(10, mon.baseStats.spa + stone.statBoosts.spa),
    spd: Math.max(10, mon.baseStats.spd + stone.statBoosts.spd),
    spe: Math.max(10, mon.baseStats.spe + stone.statBoosts.spe),
  };
  const nextTypes = stone.typesOverride ? [...stone.typesOverride] : [...mon.types];
  const nextAbility = stone.abilityOverride ?? mon.ability;
  const monRarity = resolvePokemonRarity(mon.dexId, mon.baseStats, mon.rarity);
  const scaled = computeScaledStats(boostedBase, mon.level, mon.nature, mon.ivs, mon.evs, monRarity);
  const transformed: PokemonOwnedInstance = {
    ...mon,
    name: stone.megaName.toLowerCase(),
    types: nextTypes,
    ability: nextAbility,
    baseStats: boostedBase,
    maxHp: scaled.maxHp,
    hp: Math.min(scaled.maxHp, mon.hp),
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
    isMega: true,
    megaBaseBackup: {
      name: mon.name,
      types: [...mon.types],
      baseStats: { ...mon.baseStats },
      ability: mon.ability,
    },
  };
  return {
    ok: true,
    mon: transformed,
    log: `⚡ MEGA EVOLUTION! ${mon.name.toUpperCase()} tiến hóa Mega thành ${stone.megaName.toUpperCase()} [${nextTypes.join('/').toUpperCase()}]!`,
  };
}

/**
 * @brief Reverts a Mega Evolved Pokémon back to its base form after battle ends.
 * @param mon Owned Pokémon instance.
 * @return Restored base Pokémon instance.
 */
export function revertMegaEvolution(mon: PokemonOwnedInstance): PokemonOwnedInstance {
  if (!mon.isMega || !mon.megaBaseBackup) return mon;
  const backup = mon.megaBaseBackup;
  const monRarity = resolvePokemonRarity(mon.dexId, backup.baseStats, mon.rarity);
  const scaled = computeScaledStats(backup.baseStats, mon.level, mon.nature, mon.ivs, mon.evs, monRarity);
  return {
    ...mon,
    name: backup.name,
    types: [...backup.types],
    baseStats: { ...backup.baseStats },
    ability: backup.ability,
    maxHp: scaled.maxHp,
    hp: Math.min(scaled.maxHp, mon.hp),
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
    isMega: false,
    megaBaseBackup: undefined,
  };
}

/**
 * @brief Awards EV points to a Pokémon (respecting 252/stat and 510 total caps) and recomputes stats.
 * @param mon Owned Pokémon instance.
 * @param statTarget Stat key to train (`hp`..`spe`).
 * @param amount EV points to add.
 * @return Updated Pokémon instance.
 */
export function awardEvPoints(
  mon: PokemonOwnedInstance,
  statTarget: keyof PokemonStatSpread,
  amount: number = 2,
): PokemonOwnedInstance {
  const evs: PokemonStatSpread = { ...(mon.evs ?? createEmptyEvs()) };
  const total = evs.hp + evs.atk + evs.def + evs.spa + evs.spd + evs.spe;
  const remainingTotal = Math.max(0, 510 - total);
  const remainingStat = Math.max(0, 252 - evs[statTarget]);
  const delta = Math.min(amount, remainingTotal, remainingStat);
  if (delta <= 0) return mon;
  evs[statTarget] += delta;
  const monRarity = resolvePokemonRarity(mon.dexId, mon.baseStats, mon.rarity);
  const scaled = computeScaledStats(mon.baseStats, mon.level, mon.nature, mon.ivs, evs, monRarity);
  const hpDiff = Math.max(0, scaled.maxHp - mon.maxHp);
  return {
    ...mon,
    evs,
    maxHp: scaled.maxHp,
    hp: mon.hp > 0 ? Math.min(scaled.maxHp, mon.hp + hpDiff) : 0,
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
  };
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
 * @brief Computes scaled HP and combat stats for a Pokémon at a given level with Nature, IVs, EVs, and optional rarity scaling.
 * @param base Base stats from Pokédex.
 * @param level Target level (1..MAX_POKEMON_LEVEL).
 * @param nature Optional Pokémon Nature applying +10% / -10% stat modifiers.
 * @param ivs Optional IV spread (defaults to 15 per stat when omitted).
 * @param evs Optional EV spread (0..252 per stat).
 * @param rarity Optional rarity tier applying `ownedStatMult` power scaling (`1.0x` when omitted).
 * @return Scaled HP and combat stats.
 */
export function computeScaledStats(
  base: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number },
  level: number,
  nature?: string,
  ivs?: PokemonStatSpread,
  evs?: PokemonStatSpread,
  rarity?: PokemonRarity,
): { maxHp: number; atk: number; def: number; spa: number; spd: number; spe: number } {
  const lv = Math.max(1, Math.min(MAX_POKEMON_LEVEL, Math.floor(level)));
  const rarityMult = rarity ? (RARITY_CONFIG[rarity]?.ownedStatMult ?? 1) : 1;
  const iv = (stat: keyof PokemonStatSpread) => ivs?.[stat] ?? 15;
  const evBonus = (stat: keyof PokemonStatSpread) => Math.floor((evs?.[stat] ?? 0) / 4);
  const scale = (b: number, stat: NatureStatKey) => {
    const raw = Math.max(5, Math.floor(((2 * b + iv(stat) + evBonus(stat)) * lv) / 100) + 5);
    const natured = Math.max(5, Math.floor(raw * getNatureMultiplier(nature, stat)));
    return rarityMult > 1 ? Math.max(5, Math.round(natured * rarityMult)) : natured;
  };
  const rawMaxHp = Math.max(12, Math.floor(((2 * base.hp + iv('hp') + evBonus('hp')) * lv) / 100) + lv + 10);
  const maxHp = rarityMult > 1 ? Math.max(12, Math.round(rawMaxHp * rarityMult)) : rawMaxHp;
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
 * @brief Resolves the 1-based World tier index (`1..12`) for a wild zone identifier.
 * @param zoneId Zone identifier such as `route-1`, `sinnoh-peak`, or `astral-nexus`.
 * @return 1-based World number (`1` when omitted or unknown).
 */
export function getWorldTierIndex(zoneId?: string): number {
  if (!zoneId) return 1;
  const idx = WORLD_BOSSES.findIndex((b) => b.zoneId === zoneId);
  return idx >= 0 ? idx + 1 : 1;
}

/**
 * @brief Computes world-progressive wild combat aura multipliers for a given rarity and World zone.
 * @details World 1 uses the base `RARITY_CONFIG` wild aura multipliers; each subsequent World (`2..12`)
 *          linearly amplifies HP, attack/defense, and speed multipliers for `epic`, `legendary`, and `mythical`
 *          wild encounters while keeping `common`..`rare` at `1.0x`.
 * @param rarity Pokémon rarity tier.
 * @param zoneId Optional zone identifier determining the World tier (`1..12`).
 * @return Object containing `worldTier`, `hpMult`, `statMult`, and `speMult` rounded to 2 decimal places.
 */
export function getWildRarityWorldMultipliers(
  rarity: PokemonRarity,
  zoneId?: string,
): { worldTier: number; hpMult: number; statMult: number; speMult: number } {
  const worldTier = getWorldTierIndex(zoneId);
  const cfg = RARITY_CONFIG[rarity];
  if (!isWildRarityBoosted(rarity)) {
    return {
      worldTier,
      hpMult: cfg.wildHpMult,
      statMult: cfg.wildStatMult,
      speMult: cfg.wildSpeMult,
    };
  }
  const extraWorlds = Math.max(0, worldTier - 1);
  const round2 = (v: number) => Math.round(v * 100) / 100;
  return {
    worldTier,
    hpMult: round2(cfg.wildHpMult + extraWorlds * cfg.wildHpWorldStep),
    statMult: round2(cfg.wildStatMult + extraWorlds * cfg.wildStatWorldStep),
    speMult: round2(cfg.wildSpeMult + extraWorlds * cfg.wildSpeWorldStep),
  };
}

/**
 * @brief Formats the localized Wild Epic+ World Aura log suffix for ambush, engage, and quick-battle logs.
 * @param encounter Encounter metadata containing rarity, zoneId, and boost flags.
 * @return Formatted Aura badge string or empty string for unboosted/Boss/Tower/Mirror foes.
 */
function formatWildAuraNote(
  encounter: Pick<PokemonWildEncounter, 'wildBoosted' | 'isBoss' | 'isTower' | 'isMirrorPvp' | 'rarity' | 'zoneId'>,
): string {
  if (!encounter.wildBoosted || encounter.isBoss || encounter.isTower || encounter.isMirrorPvp || !encounter.rarity) {
    return '';
  }
  const aura = getWildRarityWorldMultipliers(encounter.rarity, encounter.zoneId);
  return ` ⚡ Khí chất W${aura.worldTier} ${encounter.rarity.toUpperCase()} (×${aura.hpMult} HP / ×${aura.statMult} STAT)!`;
}

/**
 * @brief Applies an idempotent World-scaled Wild Epic+ Rarity Aura boost to wild `epic`, `legendary`, and `mythical` encounters.
 * @details Enforces tier IV floors, computes rarity-scaled baseline stats, and multiplies wild HP, combat stats,
 *          and speed by `getWildRarityWorldMultipliers(rarity, encounter.zoneId)`. Skips World Bosses, Battle Tower
 *          enemies, already-boosted encounters (`wildBoosted: true`), and `common`/`uncommon`/`rare` wild encounters.
 * @param encounter Wild encounter candidate to inspect and optionally empower.
 * @param rng Optional deterministic RNG in `[0, 1)` used when backfilling missing IVs.
 * @return Boosted encounter with `wildBoosted: true` (for Epic+) or original encounter unchanged.
 */
export function applyWildRarityBoost(
  encounter: PokemonWildEncounter,
  rng: () => number = Math.random,
): PokemonWildEncounter {
  if (encounter.isBoss || encounter.isTower || encounter.wildBoosted) {
    return encounter;
  }
  const rarity = resolvePokemonRarity(encounter.dexId, encounter.baseStats, encounter.rarity);
  const cfg = RARITY_CONFIG[rarity];
  if (!isWildRarityBoosted(rarity)) {
    return encounter.rarity === rarity ? encounter : { ...encounter, rarity };
  }

  const worldMult = getWildRarityWorldMultipliers(rarity, encounter.zoneId);
  const fallbackIvs = rollIvsForRarity(rarity, rng);
  const boostedIvs: PokemonStatSpread = {
    hp: Math.max(cfg.ivFloor, encounter.ivs?.hp ?? fallbackIvs.hp),
    atk: Math.max(cfg.ivFloor, encounter.ivs?.atk ?? fallbackIvs.atk),
    def: Math.max(cfg.ivFloor, encounter.ivs?.def ?? fallbackIvs.def),
    spa: Math.max(cfg.ivFloor, encounter.ivs?.spa ?? fallbackIvs.spa),
    spd: Math.max(cfg.ivFloor, encounter.ivs?.spd ?? fallbackIvs.spd),
    spe: Math.max(cfg.ivFloor, encounter.ivs?.spe ?? fallbackIvs.spe),
  };

  const baseScaled = computeScaledStats(
    encounter.baseStats,
    encounter.level,
    encounter.nature,
    boostedIvs,
    undefined,
    rarity,
  );
  const maxHp = Math.max(12, Math.round(Math.max(encounter.maxHp, baseScaled.maxHp) * worldMult.hpMult));
  const hpRatio = encounter.maxHp > 0 ? encounter.hp / encounter.maxHp : 1;
  const hp = encounter.hp <= 0 ? 0 : Math.max(1, Math.min(maxHp, Math.round(maxHp * hpRatio)));

  return {
    ...encounter,
    rarity,
    ivs: boostedIvs,
    hp,
    maxHp,
    atk: Math.max(5, Math.round(Math.max(encounter.atk, baseScaled.atk) * worldMult.statMult)),
    def: Math.max(5, Math.round(Math.max(encounter.def, baseScaled.def) * worldMult.statMult)),
    spa: Math.max(5, Math.round(Math.max(encounter.spa, baseScaled.spa) * worldMult.statMult)),
    spd: Math.max(5, Math.round(Math.max(encounter.spd, baseScaled.spd) * worldMult.statMult)),
    spe: Math.max(5, Math.round(Math.max(encounter.spe, baseScaled.spe) * worldMult.speMult)),
    wildBoosted: true,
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
    battlePoints: 0,
    battleTowerStreak: 0,
    battleTowerBest: 0,
    towerLootLogs: [],
    hasShinyCharm: false,
    hasExpCharm: false,
    hasAmuletCrown: false,
    shinyChainDexId: null,
    shinyChainCount: 0,
    pvpElo: 1000,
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
  const starterIv = (): number => 15 + Math.min(16, Math.floor(rng() * 17));
  const ivs: PokemonStatSpread = {
    hp: starterIv(),
    atk: starterIv(),
    def: starterIv(),
    spa: starterIv(),
    spd: starterIv(),
    spe: starterIv(),
  };
  const evs = createEmptyEvs();
  const isShiny = rollIsShiny(rng);
  const rarity = resolvePokemonRarity(preset.dexId, preset.baseStats);
  const scaled = computeScaledStats(preset.baseStats, level, nature, ivs, evs, rarity);
  return {
    uid: `starter-${preset.id}-${Date.now().toString(36)}`,
    dexId: preset.dexId,
    name: preset.name,
    types: [...preset.types],
    rarity,
    nature,
    ability,
    ivs,
    evs,
    isShiny,
    status: null,
    statusTurns: 0,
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
export interface BattleDamageContext {
  weather?: PokemonWeather;
  terrain?: PokemonTerrain;
  defenderProtected?: boolean;
  defenderSide?: PokemonSideEffects;
  defenderFocusSashUsed?: boolean;
  defenderSubstituteActive?: boolean;
}

export interface BattleDamageResult {
  hit: boolean;
  damage: number;
  effectiveness: number;
  stab: boolean;
  critical: boolean;
  hitsCount?: number;
  blockedByProtect?: boolean;
  protectedSelf?: boolean;
  absorbedHeal?: number;
  sturdyTriggered?: boolean;
  focusSashTriggered?: boolean;
  contactRecoil?: number;
  lifeOrbRecoil?: number;
  drainHeal?: number;
  drainBackfire?: number;
  recoilDamage?: number;
  selfHeal?: number;
  appliedStatus?: PokemonStatusCondition | null;
  flinched?: boolean;
  selfStageDeltas?: Partial<Record<'atk' | 'def' | 'spa' | 'spd' | 'spe', number>>;
  targetStageDeltas?: Partial<Record<'atk' | 'def' | 'spa' | 'spd' | 'spe', number>>;
  weatherSet?: Exclude<PokemonWeather, 'none'>;
  terrainSet?: Exclude<PokemonTerrain, 'none'>;
  modifierNotes?: string[];
}

/**
 * @brief Checks if a status condition can legally be inflicted on `target`.
 * @param target Defending combatant.
 * @param status Proposed status condition.
 * @param terrain Active battle terrain (`misty` blocks status).
 * @param bypassAbility Whether attacker bypasses defensive abilities (`mold-breaker`).
 * @return True if the status can be applied.
 */
export function canInflictStatus(
  target: { types: string[]; ability?: string; status?: PokemonStatusCondition | null },
  status: PokemonStatusCondition,
  terrain: PokemonTerrain = 'none',
  bypassAbility: boolean = false,
): boolean {
  if (target.status) return false;
  if (terrain === 'misty') return false;
  const ab = bypassAbility ? undefined : target.ability;
  if (ab === 'purifying-salt' || ab === 'good-as-gold' || ab === 'comatose') return false;
  if (status === 'burn' && (target.types.includes('fire') || ab === 'water-veil' || ab === 'thermal-exchange' || ab === 'water-bubble')) {
    return false;
  }
  if (status === 'paralysis' && (target.types.includes('electric') || ab === 'limber')) return false;
  if (
    (status === 'poison' || status === 'toxic') &&
    (target.types.includes('poison') || target.types.includes('steel') || ab === 'immunity' || ab === 'pastel-veil')
  ) {
    return false;
  }
  if (status === 'sleep' && (ab === 'insomnia' || ab === 'vital-spirit' || ab === 'sweet-veil' || terrain === 'electric')) {
    return false;
  }
  if (status === 'freeze' && (target.types.includes('ice') || ab === 'magma-armor')) return false;
  return true;
}

/**
 * @brief Evaluates pre-move status effects (`freeze`, `sleep`, `paralysis`) before executing an attack.
 * @param mon Active Pokémon attempting to move.
 * @param move Selected move (Fire moves auto-thaw `freeze`).
 * @param rng Deterministic RNG.
 * @return Object indicating whether the Pokémon can act this turn and descriptive log lines.
 */
export function resolvePreMoveStatus(
  mon: { name: string; status?: PokemonStatusCondition | null; statusTurns?: number; ability?: string },
  move: PokemonBattleMove,
  rng: () => number = Math.random,
): { canAct: boolean; cured: boolean; statusAfter: PokemonStatusCondition | null; turnsAfter: number; logs: string[] } {
  const logs: string[] = [];
  if (!mon.status) {
    return { canAct: true, cured: false, statusAfter: null, turnsAfter: 0, logs };
  }
  if (mon.status === 'freeze') {
    if (move.type === 'fire' || rng() < 0.2) {
      logs.push(`❄ ${mon.name.toUpperCase()} đã tan băng!`);
      return { canAct: true, cured: true, statusAfter: null, turnsAfter: 0, logs };
    }
    logs.push(`❄ ${mon.name.toUpperCase()} bị đóng băng không thể cử động!`);
    return { canAct: false, cured: false, statusAfter: 'freeze', turnsAfter: mon.statusTurns ?? 0, logs };
  }
  if (mon.status === 'sleep') {
    const turns = mon.statusTurns ?? 1;
    const step = mon.ability === 'early-bird' ? 2 : 1;
    if (turns <= step) {
      logs.push(`💤 ${mon.name.toUpperCase()} đã tỉnh giấc!`);
      return { canAct: true, cured: true, statusAfter: null, turnsAfter: 0, logs };
    }
    logs.push(`💤 ${mon.name.toUpperCase()} đang ngủ say!`);
    return { canAct: false, cured: false, statusAfter: 'sleep', turnsAfter: turns - step, logs };
  }
  if (mon.status === 'paralysis' && rng() < 0.25) {
    logs.push(`⚡ ${mon.name.toUpperCase()} bị tê liệt không thể ra chiêu!`);
    return { canAct: false, cured: false, statusAfter: 'paralysis', turnsAfter: mon.statusTurns ?? 0, logs };
  }
  return { canAct: true, cured: false, statusAfter: mon.status, turnsAfter: (mon.statusTurns ?? 0) + 1, logs };
}

/**
 * @brief Computes battle damage, hit/miss, STAB, effectiveness, stages, weather/terrain, status, drain/recoil, and multi-hit.
 * @param attacker Attacking combatant stats, types, status, stages.
 * @param defender Defending combatant stats, types, status, stages.
 * @param move Move being executed.
 * @param rng Random generator in `[0, 1)`.
 * @param context Optional battle field context (`weather`, `terrain`, `defenderProtected`).
 * @return Full `BattleDamageResult`.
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
    status?: PokemonStatusCondition | null;
    stages?: PokemonStatStages;
    isTerastallized?: boolean;
    teraType?: string | null;
  },
  defender: {
    types: string[];
    def: number;
    spd: number;
    ability?: string;
    heldItem?: string;
    hp?: number;
    maxHp?: number;
    status?: PokemonStatusCondition | null;
    stages?: PokemonStatStages;
    isTerastallized?: boolean;
    teraType?: string | null;
  },
  move: PokemonBattleMove,
  rng: () => number = Math.random,
  context: BattleDamageContext = {},
): BattleDamageResult {
  const atkAb = attacker.ability ? ABILITY_CATALOG[attacker.ability] : undefined;
  const rawDefAb = defender.ability ? ABILITY_CATALOG[defender.ability] : undefined;
  const defAb = atkAb?.bypassAbility ? undefined : rawDefAb;
  const mech = MOVE_MECHANICS[move.name];
  const compEff = COMPETITIVE_MOVE_EFFECTS[move.name];
  const weather: PokemonWeather =
    atkAb?.key === 'cloud-nine' ||
    atkAb?.key === 'air-lock' ||
    rawDefAb?.key === 'cloud-nine' ||
    rawDefAb?.key === 'air-lock'
      ? 'none'
      : (context.weather ?? 'none');
  const terrain: PokemonTerrain = context.terrain ?? 'none';

  const accBase = move.accuracy ?? 100;
  const accMult = atkAb?.accuracyMult ?? 1;
  const targetsOpponentStatus = Boolean(
    mech?.status ||
      mech?.targetStages ||
      compEff?.inflictConfusion ||
      compEff?.setLeechSeed ||
      compEff?.inflictTaunt,
  );
  const alwaysHits = Boolean(
    atkAb?.alwaysHit ||
      defAb?.alwaysHit ||
      mech?.isProtect ||
      (move.category === 'status' && !targetsOpponentStatus),
  );
  if (!alwaysHits && rng() * 100 > accBase * accMult) {
    return { hit: false, damage: 0, effectiveness: 1, stab: false, critical: false };
  }

  const bypassProtectForFieldMove = Boolean(
    compEff && (compEff.setHazard || compEff.setScreen || compEff.createSubstitute || compEff.defogClear),
  );

  // Protect check
  if (
    context.defenderProtected &&
    !bypassProtectForFieldMove &&
    !mech?.isProtect &&
    !mech?.healFraction &&
    !mech?.setWeather &&
    !mech?.setTerrain &&
    !(mech?.selfStages && move.category === 'status') &&
    !(atkAb?.key === 'unseen-fist' && move.category === 'physical') &&
    !(atkAb?.key === 'piercing-drill' && move.category === 'physical')
  ) {
    return { hit: true, damage: 0, effectiveness: 1, stab: false, critical: false, blockedByProtect: true };
  }

  // Self-Protect / Heal / Weather / Terrain / Pure Status moves
  if (move.category === 'status' || !move.power || move.power <= 0) {
    const subBlockedStatus = Boolean(context.defenderSubstituteActive && atkAb?.key !== 'infiltrator');
    const selfHeal =
      mech?.healFraction && attacker.maxHp ? Math.max(1, Math.round(attacker.maxHp * mech.healFraction)) : undefined;
    let appliedStatus: PokemonStatusCondition | null | undefined;
    if (!subBlockedStatus && mech?.status && rng() < (mech.statusChance ?? 1)) {
      const bypassForPoison = atkAb?.key === 'corrosion' && (mech.status === 'poison' || mech.status === 'toxic');
      if (bypassForPoison || canInflictStatus(defender, mech.status, terrain, Boolean(atkAb?.bypassAbility))) {
        if (!defender.status) appliedStatus = mech.status;
      }
    }
    const targetStageDeltas =
      !subBlockedStatus && mech?.targetStages && rng() < (mech.targetStageChance ?? 1)
        ? { ...mech.targetStages }
        : undefined;
    return {
      hit: true,
      damage: 0,
      effectiveness: 1,
      stab: false,
      critical: false,
      protectedSelf: Boolean(mech?.isProtect),
      selfHeal,
      appliedStatus: appliedStatus ?? null,
      selfStageDeltas: mech?.selfStages ? { ...mech.selfStages } : undefined,
      targetStageDeltas,
      weatherSet: mech?.setWeather,
      terrainSet: mech?.setTerrain,
    };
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

  const critChance = atkAb?.key === 'super-luck' ? 0.125 : 0.0625;
  const critical = !defAb?.immuneToCrit && rng() < critChance;

  const atkStageRaw = move.category === 'physical' ? (attacker.stages?.atk ?? 0) : (attacker.stages?.spa ?? 0);
  const defStageRaw = move.category === 'physical' ? (defender.stages?.def ?? 0) : (defender.stages?.spd ?? 0);
  const atkStage = defAb?.key === 'unaware' ? 0 : critical ? Math.max(0, atkStageRaw) : atkStageRaw;
  const defStage = atkAb?.key === 'unaware' ? 0 : critical ? Math.min(0, defStageRaw) : defStageRaw;

  let atkStat = (move.category === 'physical' ? attacker.atk : attacker.spa) * getStageMultiplier(atkStage);
  const burnedPhysicalAtk = move.category === 'physical' && attacker.status === 'burn' && atkAb?.key !== 'guts';
  if (burnedPhysicalAtk) {
    atkStat *= 0.5;
  }
  let defStat = Math.max(1, (move.category === 'physical' ? defender.def : defender.spd) * getStageMultiplier(defStage));
  if (move.category === 'special') {
    defStat *= getHeldItemSpDefMultiplier(defender.heldItem);
  }
  const teraMod = resolveTerastalModifiers({
    attackerTypes: attacker.types,
    attackerTerastallized: attacker.isTerastallized,
    attackerTeraType: attacker.teraType,
    attackerAbilityStabMult: atkAb?.stabMult,
    defenderTypes: defender.types,
    defenderTerastallized: defender.isTerastallized,
    defenderTeraType: defender.teraType,
    effectiveMoveType,
  });

  if (weather === 'sandstorm' && teraMod.defenderTypes.includes('rock') && move.category === 'special') {
    defStat *= 1.5;
  }
  if (weather === 'snow' && teraMod.defenderTypes.includes('ice') && move.category === 'physical') {
    defStat *= 1.5;
  }

  const stab = teraMod.hasStab;

  let effectiveness = 1;
  for (const defType of teraMod.defenderTypes) {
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
    if (heldSpec.key === 'expert-belt') {
      if (effectiveness >= 2) {
        heldMult = heldSpec.heldMult;
      }
    } else if (heldSpec.heldBoostType) {
      if (heldSpec.heldBoostType === effectiveMoveType) {
        heldMult = heldSpec.heldMult;
      }
    } else if (
      heldSpec.heldCategory === 'all' ||
      (heldSpec.heldCategory === 'physical' && move.category === 'physical') ||
      (heldSpec.heldCategory === 'special' && move.category === 'special')
    ) {
      heldMult = heldSpec.heldMult;
    }
  }

  let weatherTerrainMult = 1;
  if (weather === 'sun') {
    if (effectiveMoveType === 'fire') weatherTerrainMult *= 1.5;
    else if (effectiveMoveType === 'water') weatherTerrainMult *= 0.5;
  } else if (weather === 'rain') {
    if (effectiveMoveType === 'water') weatherTerrainMult *= 1.5;
    else if (effectiveMoveType === 'fire') weatherTerrainMult *= 0.5;
  }
  if (terrain === 'electric' && effectiveMoveType === 'electric') weatherTerrainMult *= 1.3;
  else if (terrain === 'grassy' && effectiveMoveType === 'grass') weatherTerrainMult *= 1.3;
  else if (terrain === 'psychic' && effectiveMoveType === 'psychic') weatherTerrainMult *= 1.3;
  else if (terrain === 'misty' && effectiveMoveType === 'dragon') weatherTerrainMult *= 0.5;

  let abilityOffMult = convertMult;
  if (atkAb) {
    if (atkAb.key === 'defeatist') {
      if (
        attacker.hp !== undefined &&
        attacker.maxHp !== undefined &&
        attacker.hp <= attacker.maxHp / 2
      ) {
        abilityOffMult *= 0.5;
      }
    } else if (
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
    if (
      defAb.fullHpHalfDamage &&
      defender.hp !== undefined &&
      defender.maxHp !== undefined &&
      defender.hp >= defender.maxHp
    ) {
      abilityDefMult *= 0.5;
    }
  }

  const stabMult = teraMod.stabMult;
  const critMult = critical ? (atkAb?.critMult ?? 1.5) : 1;
  const screenMult =
    atkAb?.key === 'infiltrator'
      ? 1
      : getScreenDamageMultiplier(context.defenderSide, move.category, critical);
  const randomFactor = 0.85 + rng() * 0.15;
  const baseDamage = (((2 * attacker.level) / 5 + 2) * move.power * (atkStat / defStat)) / 50 + 2;
  const singleHitDamage = Math.max(
    1,
    Math.floor(
      baseDamage *
        stabMult *
        effectiveness *
        critMult *
        heldMult *
        abilityOffMult *
        abilityDefMult *
        weatherTerrainMult *
        screenMult *
        randomFactor,
    ),
  );

  let hitsCount = 1;
  if (mech?.multiHit) {
    const [minHits, maxHits] = mech.multiHit;
    if (atkAb?.key === 'skill-link') {
      hitsCount = maxHits;
    } else if (minHits === maxHits) {
      hitsCount = maxHits;
    } else {
      const rHit = rng();
      hitsCount = rHit < 0.35 ? minHits : rHit < 0.7 ? minHits + 1 : rHit < 0.85 ? maxHits - 1 : maxHits;
    }
  }

  let finalDamage = singleHitDamage * hitsCount;

  let sturdyTriggered = false;
  if (
    !context.defenderSubstituteActive &&
    defAb?.sturdy &&
    defender.hp !== undefined &&
    defender.maxHp !== undefined &&
    defender.hp >= defender.maxHp &&
    finalDamage >= defender.hp
  ) {
    finalDamage = Math.max(0, defender.hp - 1);
    sturdyTriggered = true;
  }

  let focusSashTriggered = false;
  if (
    !sturdyTriggered &&
    !context.defenderSubstituteActive &&
    defender.heldItem === 'focus-sash' &&
    !context.defenderFocusSashUsed &&
    defender.hp !== undefined &&
    defender.maxHp !== undefined &&
    defender.hp >= defender.maxHp &&
    finalDamage >= defender.hp
  ) {
    finalDamage = Math.max(0, defender.hp - 1);
    focusSashTriggered = true;
  }

  let contactRecoil =
    move.category === 'physical' && defAb?.contactRecoilFraction && attacker.maxHp && atkAb?.key !== 'long-reach'
      ? Math.max(1, Math.round(attacker.maxHp * defAb.contactRecoilFraction))
      : 0;
  if (
    move.category === 'physical' &&
    defender.heldItem === 'rocky-helmet' &&
    attacker.maxHp &&
    atkAb?.key !== 'long-reach' &&
    atkAb?.key !== 'magic-guard'
  ) {
    contactRecoil += Math.max(1, Math.round(attacker.maxHp / 6));
  }

  const lifeOrbRecoil =
    attacker.heldItem === 'life-orb' &&
    finalDamage > 0 &&
    attacker.maxHp &&
    atkAb?.key !== 'magic-guard'
      ? Math.max(1, Math.round(attacker.maxHp * 0.1))
      : 0;

  let drainHeal = 0;
  let drainBackfire = 0;
  if (mech?.drainFraction && finalDamage > 0) {
    const rawDrain = Math.max(1, Math.round(finalDamage * mech.drainFraction));
    if (defAb?.key === 'liquid-ooze') {
      drainBackfire = rawDrain;
    } else {
      drainHeal = rawDrain;
    }
  }

  const recoilDamage =
    mech?.recoilFraction && finalDamage > 0 && atkAb?.key !== 'rock-head' && atkAb?.key !== 'magic-guard'
      ? Math.max(1, Math.round(finalDamage * mech.recoilFraction))
      : 0;

  const subBlockedHitSecondary = Boolean(context.defenderSubstituteActive && atkAb?.key !== 'infiltrator');

  let appliedStatus: PokemonStatusCondition | null = null;
  if (!subBlockedHitSecondary && mech?.status && defAb?.key !== 'shield-dust' && atkAb?.key !== 'sheer-force') {
    const chance = atkAb?.key === 'serene-grace' ? Math.min(1, (mech.statusChance ?? 0.1) * 2) : (mech.statusChance ?? 0.1);
    if (rng() < chance && canInflictStatus(defender, mech.status, terrain, Boolean(atkAb?.bypassAbility))) {
      appliedStatus = mech.status;
    }
  }

  let flinched = false;
  if (
    !subBlockedHitSecondary &&
    mech?.flinchChance &&
    defAb?.key !== 'inner-focus' &&
    defAb?.key !== 'shield-dust' &&
    atkAb?.key !== 'sheer-force'
  ) {
    const chance = atkAb?.key === 'serene-grace' ? Math.min(1, mech.flinchChance * 2) : mech.flinchChance;
    if (rng() < chance) flinched = true;
  }

  const targetStageDeltas =
    !subBlockedHitSecondary &&
    mech?.targetStages &&
    defAb?.key !== 'shield-dust' &&
    atkAb?.key !== 'sheer-force' &&
    rng() < (mech.targetStageChance ?? 1)
      ? { ...mech.targetStages }
      : undefined;

  const modifierNotes: string[] = [];
  if (stabMult > 1) modifierNotes.push(`STAB x${Number(stabMult.toFixed(2))}`);
  if (burnedPhysicalAtk) modifierNotes.push('Burn x0.5');
  if (heldMult !== 1) modifierNotes.push(`${heldSpec?.name ?? 'Item'} x${Number(heldMult.toFixed(2))}`);
  if (abilityOffMult !== 1) modifierNotes.push(`${atkAb?.name ?? 'Trait'} x${Number(abilityOffMult.toFixed(2))}`);
  if (abilityDefMult !== 1) modifierNotes.push(`${defAb?.name ?? 'Def Trait'} x${Number(abilityDefMult.toFixed(2))}`);
  if (screenMult < 1) modifierNotes.push(`Screen x${screenMult}`);

  return {
    hit: true,
    damage: finalDamage,
    effectiveness,
    stab,
    critical,
    hitsCount: hitsCount > 1 ? hitsCount : undefined,
    sturdyTriggered,
    focusSashTriggered,
    contactRecoil,
    lifeOrbRecoil,
    drainHeal,
    drainBackfire,
    recoilDamage,
    appliedStatus,
    flinched,
    selfStageDeltas: mech?.selfStages ? { ...mech.selfStages } : undefined,
    targetStageDeltas,
    modifierNotes: modifierNotes.length > 0 ? modifierNotes : undefined,
  };
}

/**
 * @brief Applies stat stage deltas to `stages`, respecting Contrary and stat-drop blocking abilities.
 * @param target Target combatant (`ability`, `name`).
 * @param stages Mutable `PokemonStatStages`.
 * @param deltas Requested stage changes.
 * @param isOpponentSource True if inflicted by opponent (checked for `clear-body`/`white-smoke`/`hyper-cutter`/`defiant`/`competitive`).
 * @return Human-readable log summary of stage changes (or null if none applied).
 */
export function applyStageDeltas(
  target: { name: string; ability?: string },
  stages: PokemonStatStages,
  deltas: Partial<Record<'atk' | 'def' | 'spa' | 'spd' | 'spe', number>> | undefined,
  isOpponentSource: boolean,
): string | null {
  if (!deltas) return null;
  const ab = target.ability;
  const notes: string[] = [];
  for (const stat of ['atk', 'def', 'spa', 'spd', 'spe'] as const) {
    let d = deltas[stat];
    if (!d) continue;
    if (ab === 'contrary') d = -d;
    if (isOpponentSource && d < 0) {
      if (ab === 'clear-body' || ab === 'white-smoke' || ab === 'full-metal-body') continue;
      if (ab === 'hyper-cutter' && stat === 'atk') continue;
      if (ab === 'big-pecks' && stat === 'def') continue;
    }
    const prevVal = stages[stat];
    const nextVal = clampStage(prevVal + d);
    if (nextVal !== prevVal) {
      stages[stat] = nextVal;
      notes.push(`${stat.toUpperCase()} ${d > 0 ? `+${nextVal - prevVal}` : `${nextVal - prevVal}`}`);
      if (isOpponentSource && nextVal < prevVal) {
        if (ab === 'defiant') {
          stages.atk = clampStage(stages.atk + 2);
          notes.push('Defiant ATK +2!');
        } else if (ab === 'competitive') {
          stages.spa = clampStage(stages.spa + 2);
          notes.push('Competitive SPA +2!');
        }
      }
    }
  }
  return notes.length > 0 ? `${target.name.toUpperCase()} (${notes.join(', ')})` : null;
}

/**
 * @brief Resolves end-of-turn passive effects (Burn/Poison/Toxic DoT, Weather chip, Grassy Terrain, Leftovers, Abilities) for one active combatant.
 * @param mon Combatant (`hp`, `maxHp`, `types`, `status`, `statusTurns`, `ability`, `heldItem`).
 * @param stages Optional active stat stages for `speed-boost`.
 * @param weather Current weather.
 * @param terrain Current terrain.
 * @return Descriptive log lines for effects that occurred.
 */
export function applyEndOfTurnEffects(
  mon: {
    name: string;
    hp: number;
    maxHp: number;
    types: string[];
    status?: PokemonStatusCondition | null;
    statusTurns?: number;
    ability?: string;
    heldItem?: string;
  },
  stages: PokemonStatStages | undefined,
  weather: PokemonWeather,
  terrain: PokemonTerrain,
): string[] {
  const logs: string[] = [];
  if (mon.hp <= 0) return logs;
  const ab = mon.ability;
  const magicGuard = ab === 'magic-guard';

  // Status DoT or Poison Heal
  if (mon.status === 'burn' && !magicGuard) {
    const frac = ab === 'heatproof' ? 0.03125 : 0.0625;
    const dmg = Math.max(1, Math.round(mon.maxHp * frac));
    mon.hp = Math.max(0, mon.hp - dmg);
    logs.push(`🔥 ${mon.name.toUpperCase()} mất -${dmg} HP do bỏng (Burn).`);
  } else if (mon.status === 'poison' || mon.status === 'toxic') {
    if (ab === 'poison-heal') {
      if (mon.hp < mon.maxHp) {
        const heal = Math.max(1, Math.round(mon.maxHp * 0.125));
        mon.hp = Math.min(mon.maxHp, mon.hp + heal);
        logs.push(`💚 ${mon.name.toUpperCase()} hồi +${heal} HP [Poison Heal]!`);
      }
    } else if (!magicGuard) {
      const n = mon.status === 'toxic' ? Math.max(1, (mon.statusTurns ?? 0) + 1) : 2;
      mon.statusTurns = n;
      const dmg = Math.max(1, Math.floor((mon.maxHp * n) / 16));
      mon.hp = Math.max(0, mon.hp - dmg);
      logs.push(`☠ ${mon.name.toUpperCase()} mất -${dmg} HP do ${mon.status === 'toxic' ? 'Kịch Độc' : 'Trúng Độc'}.`);
    }
  }
  if (mon.hp <= 0) return logs;

  // Sandstorm chip
  if (
    weather === 'sandstorm' &&
    !magicGuard &&
    ab !== 'overcoat' &&
    ab !== 'sand-veil' &&
    ab !== 'sand-rush' &&
    ab !== 'sand-force' &&
    !mon.types.some((t) => t === 'rock' || t === 'ground' || t === 'steel')
  ) {
    const chip = Math.max(1, Math.round(mon.maxHp * 0.0625));
    mon.hp = Math.max(0, mon.hp - chip);
    logs.push(`🏜 ${mon.name.toUpperCase()} chịu -${chip} HP từ Sandstorm.`);
  }
  if (mon.hp <= 0) return logs;

  // Terrain & Weather heals
  if (terrain === 'grassy' && mon.hp < mon.maxHp) {
    const heal = Math.max(1, Math.round(mon.maxHp * 0.0625));
    mon.hp = Math.min(mon.maxHp, mon.hp + heal);
    logs.push(`🌿 ${mon.name.toUpperCase()} hồi +${heal} HP từ Grassy Terrain.`);
  }
  if (ab === 'rain-dish' && weather === 'rain' && mon.hp < mon.maxHp) {
    const heal = Math.max(1, Math.round(mon.maxHp * 0.0625));
    mon.hp = Math.min(mon.maxHp, mon.hp + heal);
    logs.push(`🌧 ${mon.name.toUpperCase()} hồi +${heal} HP [Rain Dish].`);
  }
  if (ab === 'ice-body' && weather === 'snow' && mon.hp < mon.maxHp) {
    const heal = Math.max(1, Math.round(mon.maxHp * 0.0625));
    mon.hp = Math.min(mon.maxHp, mon.hp + heal);
    logs.push(`❄ ${mon.name.toUpperCase()} hồi +${heal} HP [Ice Body].`);
  }

  // Leftovers, Flame/Toxic Orb, Sticky Barb & Ability general heals
  if (mon.heldItem) {
    const heldSpec = BAG_ITEM_CATALOG[mon.heldItem];
    if (heldSpec?.heldCategory === 'leftovers' && mon.hp < mon.maxHp) {
      const healAmt = Math.max(1, Math.round(mon.maxHp * 0.08));
      mon.hp = Math.min(mon.maxHp, mon.hp + healAmt);
      logs.push(`${mon.name.toUpperCase()} hồi +${healAmt} HP nhờ ${heldSpec.name}!`);
    } else if (mon.heldItem === 'flame-orb' && canInflictStatus(mon, 'burn', terrain)) {
      mon.status = 'burn';
      mon.statusTurns = 0;
      logs.push(`🔥 ${mon.name.toUpperCase()} kích hoạt Flame Orb tự gây Burn!`);
    } else if (mon.heldItem === 'toxic-orb' && canInflictStatus(mon, 'toxic', terrain)) {
      mon.status = 'toxic';
      mon.statusTurns = 0;
      logs.push(`☣ ${mon.name.toUpperCase()} kích hoạt Toxic Orb tự gây Kịch Độc!`);
    } else if (mon.heldItem === 'sticky-barb' && !magicGuard) {
      const barbDmg = Math.max(1, Math.round(mon.maxHp * 0.125));
      mon.hp = Math.max(0, mon.hp - barbDmg);
      logs.push(`🌵 ${mon.name.toUpperCase()} mất -${barbDmg} HP do Sticky Barb!`);
      if (mon.hp <= 0) return logs;
    }
  }
  if (ab && ab !== 'poison-heal' && ab !== 'rain-dish' && ab !== 'ice-body') {
    const abSpec = ABILITY_CATALOG[ab];
    if (abSpec?.endTurnHealFraction && mon.hp < mon.maxHp) {
      const abHeal = Math.max(1, Math.round(mon.maxHp * abSpec.endTurnHealFraction));
      mon.hp = Math.min(mon.maxHp, mon.hp + abHeal);
      logs.push(`${mon.name.toUpperCase()} hồi +${abHeal} HP nhờ ${abSpec.name}!`);
    }
  }
  if (ab === 'speed-boost' && stages && stages.spe < 6) {
    stages.spe = clampStage(stages.spe + 1);
    logs.push(`💨 ${mon.name.toUpperCase()} [Speed Boost] tăng +1 SPE!`);
  }
  return logs;
}

/**
 * @brief Evaluates whether throwing a Pokéball catches the target wild Pokémon, incorporating dynamic specialized ball bonuses.
 * @param encounter Current wild encounter.
 * @param ballType `'redBall' | 'greatBall' | 'masterBall'` or specialized item key (`'quick-ball'`, `'timer-ball'`, `'dusk-ball'`, `'repeat-ball'`, etc.).
 * @param rng Random generator in `[0, 1)`.
 * @param context Optional turn/caught/timestamp context for specialized PokéBall conditions.
 * @return Catch outcome, calculated probability, and bonus reason string.
 */
export function attemptCatchWildPokemon(
  encounter: PokemonWildEncounter,
  ballType: string,
  rng: () => number = Math.random,
  context: { battleTurn?: number; caughtDexIds?: number[]; nowMs?: number } = {},
): { caught: boolean; probability: number; bonusReason?: string } {
  const rarity = resolvePokemonRarity(encounter.dexId, encounter.baseStats, encounter.rarity);
  const res = computeCatchProbability(
    encounter.rarity === rarity ? encounter : { ...encounter, rarity },
    ballType,
    context,
    BAG_ITEM_CATALOG[ballType]?.catchMult ?? 1.0,
  );
  if (res.isMaster) {
    return { caught: true, probability: 1, bonusReason: '100%' };
  }
  return { caught: rng() <= res.probability, probability: res.probability, bonusReason: res.reason };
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
 * @param maxLevel Optional maximum level cap (defaults to MAX_POKEMON_LEVEL; pass `getTrainerLevelCap(state)` during gameplay).
 * @return Updated Pokémon instance and optional event log message.
 */
export function grantExpAndLevelUp(
  mon: PokemonOwnedInstance,
  gainedExp: number,
  maxLevel: number = MAX_POKEMON_LEVEL,
): { mon: PokemonOwnedInstance; log: string | null } {
  const prevMaxHp = mon.maxHp;
  const prevAtk = mon.atk;
  const prevDef = mon.def;
  const prevSpa = mon.spa;
  const prevSpd = mon.spd;
  const prevSpe = mon.spe;
  const cap = Math.max(1, Math.min(MAX_POKEMON_LEVEL, Math.floor(maxLevel)));

  let next: PokemonOwnedInstance = {
    ...mon,
    moves: mon.moves.map((m) => ({ ...m })),
    unlockedMoves: [...(mon.unlockedMoves ?? [])],
    exp: mon.exp + Math.max(0, Math.floor(gainedExp)),
  };
  let leveledUp = false;
  let readyEvoName: string | null = null;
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
      readyEvoName = next.nextEvolution.name;
    }

    const nextRarity = resolvePokemonRarity(next.dexId, next.baseStats, next.rarity);
    const scaled = computeScaledStats(next.baseStats, next.level, next.nature, next.ivs, next.evs, nextRarity);
    const hpDiff = Math.max(0, scaled.maxHp - next.maxHp);
    next.rarity = nextRarity;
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

  if (leveledUp) {
    const evoNote = readyEvoName ? ` | Sẵn sàng tiến hóa → ${readyEvoName.toUpperCase()} (bấm trong Party)!` : '';
    return {
      mon: next,
      log: `${next.name.toUpperCase()} lên Lv.${next.level}!${statDeltaText ? ` [${statDeltaText}]` : ''}${skillText}${evoNote}`,
    };
  }
  return { mon: next, log: null };
}

/**
 * @brief Converts a caught wild encounter into an owned Pokémon instance with clean rarity-scaled stats.
 * @param encounter Caught wild Pokémon encounter.
 * @return Owned Pokémon instance with guaranteed rarity IV floor and owned rarity stat scaling (no wild aura HP bloat).
 */
function encounterToOwned(encounter: PokemonWildEncounter): PokemonOwnedInstance {
  const rarity = resolvePokemonRarity(encounter.dexId, encounter.baseStats, encounter.rarity);
  const floor = RARITY_CONFIG[rarity].ivFloor;
  const fallbackIvs = rollIvsForRarity(rarity);
  const ivs: PokemonStatSpread = encounter.ivs
    ? {
        hp: Math.max(floor, encounter.ivs.hp),
        atk: Math.max(floor, encounter.ivs.atk),
        def: Math.max(floor, encounter.ivs.def),
        spa: Math.max(floor, encounter.ivs.spa),
        spd: Math.max(floor, encounter.ivs.spd),
        spe: Math.max(floor, encounter.ivs.spe),
      }
    : fallbackIvs;
  const evs = createEmptyEvs();
  const scaled = computeScaledStats(
    encounter.baseStats,
    encounter.level,
    encounter.nature,
    ivs,
    evs,
    rarity,
  );
  const hpRatio = encounter.maxHp > 0 ? Math.max(1, encounter.hp) / encounter.maxHp : 1;
  const ownedHp = Math.max(1, Math.min(scaled.maxHp, Math.round(scaled.maxHp * hpRatio)));

  return {
    uid: encounter.uid,
    dexId: encounter.dexId,
    name: encounter.name,
    types: [...encounter.types],
    teraType: encounter.teraType ?? rollInitialTeraType(encounter.types),
    rarity,
    nature: encounter.nature,
    ability: encounter.ability ?? rollAbilityForDex(encounter.dexId),
    ivs,
    evs,
    isShiny: encounter.isShiny ?? false,
    status: encounter.status ?? null,
    statusTurns: encounter.statusTurns ?? 0,
    level: encounter.level,
    exp: 0,
    nextLevelExp: expForNextLevel(encounter.level),
    hp: ownedHp,
    maxHp: scaled.maxHp,
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
    baseStats: { ...encounter.baseStats },
    moves: encounter.moves.map((m) => ({ ...m })),
    nextEvolution: encounter.nextEvolution ? { ...encounter.nextEvolution } : undefined,
    evolutionBranches: encounter.evolutionBranches?.map((b) => ({ ...b })),
  };
}

/**
 * @brief Consumes 1 charge from an active Poké Radar/Lure when scanning or encountering in its target zone.
 * @param radar Active radar state or null.
 * @param zoneId Zone ID where exploration or encounter began.
 * @return Remaining radar state (null when depleted) and optional status note.
 */
function consumeRadarForZone(
  radar: PokemonTrainerState['activeRadar'],
  zoneId: string,
): { nextRadar: PokemonTrainerState['activeRadar']; radarNote: string } {
  if (!radar || radar.zoneId !== zoneId || radar.remainingUses <= 0) {
    return { nextRadar: radar ?? null, radarNote: '' };
  }
  const rem = radar.remainingUses - 1;
  if (rem <= 0) {
    return { nextRadar: null, radarNote: ` (Radar ${radar.pokemonName.toUpperCase()} đã hết lượt)` };
  }
  return {
    nextRadar: { ...radar, remainingUses: rem },
    radarNote: ` (Radar ${radar.pokemonName.toUpperCase()}: còn ${rem} lượt)`,
  };
}

/**
 * @brief Optionally auto-heals the active party Pokémon after PvE victory using Bag healing items.
 * @param mon Active party lead after combat.
 * @param bag Mutable copy of trainer's bag.
 * @param enabled Whether `qolSettings.autoHealAfterPve` is enabled.
 * @return Optional descriptive log message if healing was applied.
 */
function tryAutoHealLeadAfterVictory(
  mon: PokemonOwnedInstance | undefined,
  bag: PokemonTrainerState['bag'],
  enabled?: boolean,
): string | null {
  if (!enabled || !mon || mon.hp <= 0 || mon.hp >= Math.round(mon.maxHp * 0.65)) {
    return null;
  }
  if ((bag.potion ?? 0) > 0) {
    bag.potion -= 1;
    mon.hp = Math.min(mon.maxHp, mon.hp + 30);
    return `💊 Auto-Heal: Potion (+30 HP -> ${mon.hp}/${mon.maxHp})`;
  }
  if ((bag.berries?.['oran-berry'] ?? 0) > 0) {
    bag.berries = { ...(bag.berries ?? {}), 'oran-berry': bag.berries!['oran-berry']! - 1 };
    mon.hp = Math.min(mon.maxHp, mon.hp + 25);
    return `🫐 Auto-Heal: Oran Berry (+25 HP -> ${mon.hp}/${mon.maxHp})`;
  }
  if ((bag.superPotion ?? 0) > 0) {
    bag.superPotion = (bag.superPotion ?? 0) - 1;
    mon.hp = Math.min(mon.maxHp, mon.hp + 70);
    return `💊 Auto-Heal: Super Potion (+70 HP -> ${mon.hp}/${mon.maxHp})`;
  }
  return null;
}

const POWER_EV_ITEM_STAT: Record<string, keyof PokemonStatSpread> = {
  'power-weight': 'hp',
  'power-bracer': 'atk',
  'power-belt': 'def',
  'power-lens': 'spa',
  'power-band': 'spd',
  'power-anklet': 'spe',
};

/**
 * @brief Grants EV points to the attacking Pokémon based on the defeated opponent's highest base stat
 *        (and honors held Power training items / Macho Brace).
 * @param mon Active Pokémon receiving EV points.
 * @param baseStats Defeated opponent's base stat spread.
 * @return Updated Pokémon instance with EV points added.
 */
function awardDefeatedPokemonEvs(
  mon: PokemonOwnedInstance,
  baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number },
): PokemonOwnedInstance {
  const powerStat = mon.heldItem ? POWER_EV_ITEM_STAT[mon.heldItem] : undefined;
  const topStat = (
    [
      ['hp', baseStats.hp],
      ['atk', baseStats.atk],
      ['def', baseStats.def],
      ['spa', baseStats.spa],
      ['spd', baseStats.spd],
      ['spe', baseStats.spe],
    ] as Array<[keyof PokemonStatSpread, number]>
  ).sort((a, b) => b[1] - a[1])[0]![0];
  let updated = awardEvPoints(mon, topStat, mon.heldItem === 'macho-brace' ? 4 : 2);
  if (powerStat) {
    updated = awardEvPoints(updated, powerStat, 8);
  }
  return updated;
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
  const prev = normalizeTrainerState(rawPrev, nowMs);
  const pushLogs = (state: PokemonTrainerState, msg: string): PokemonTrainerState => ({
    ...state,
    logs: [msg, ...state.logs].slice(0, 30),
  });

  /**
   * @brief Returns the first party index eligible to fight (HP > 0, within Level Cap, and not Dispatched).
   */
  const findNextEligiblePartyIndex = (
    party: PokemonOwnedInstance[],
    levelCap: number,
    dispatched: ReadonlySet<string>,
  ): number => party.findIndex((m) => m.hp > 0 && m.level <= levelCap && !dispatched.has(m.uid));

  /**
   * @brief Deep-clones an optional `PokemonBattleFieldState` so turn mutations remain pure.
   */
  const cloneBattleField = (bf?: PokemonBattleFieldState | null): PokemonBattleFieldState | null => {
    if (!bf) return null;
    return {
      ...bf,
      playerStages: { ...bf.playerStages },
      enemyStages: { ...bf.enemyStages },
      playerSide: { ...(bf.playerSide ?? createEmptySideEffects()) },
      enemySide: { ...(bf.enemySide ?? createEmptySideEffects()) },
      playerVolatile: { ...(bf.playerVolatile ?? createEmptyVolatileState()) },
      enemyVolatile: { ...(bf.enemyVolatile ?? createEmptyVolatileState()) },
    };
  };

  /**
   * @brief Resolves a PvE active Pokémon fainting by switching in the next eligible teammate
   *        (applying field entry hazards/abilities) or ending the battle cleanly on full wipe.
   */
  const resolvePlayerFaintInPve = (params: {
    party: PokemonOwnedInstance[];
    currentPartyIndex: number;
    enc: PokemonWildEncounter;
    field: PokemonBattleFieldState | null;
    levelCap: number;
    dispatched: ReadonlySet<string>;
    logs: string[];
  }): {
    party: PokemonOwnedInstance[];
    activePartyIndex: number;
    activeEncounter: PokemonWildEncounter | null;
    battleField: PokemonBattleFieldState | null;
    wiped: boolean;
  } => {
    let workingParty = params.party;
    const f = params.field;
    while (true) {
      const nextIdx = findNextEligiblePartyIndex(workingParty, params.levelCap, params.dispatched);
      if (nextIdx === -1) {
        params.logs.push(
          params.enc.isMirrorPvp
            ? '🤖 Thua trận Offline Mirror Arena (0 ELO thay đổi)! Đội hình đã được hồi phục.'
            : params.enc.isTower
              ? 'Toàn đội kiệt sức tại Battle Tower! Chuỗi thắng trở về 0.'
              : 'Toàn đội kiệt sức! Hãy về PokéCenter hồi máu.',
        );
        workingParty = workingParty.map(revertMegaEvolution);
        if (params.enc.isMirrorPvp) {
          workingParty = workingParty.map((m) => ({
            ...m,
            hp: m.maxHp,
            status: null,
            statusTurns: 0,
            moves: m.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
          }));
        }
        return {
          party: workingParty,
          activePartyIndex: params.currentPartyIndex,
          activeEncounter: null,
          battleField: null,
          wiped: true,
        };
      }
      const nextMon = workingParty[nextIdx]!;
      params.logs.push(`Tung ${nextMon.name.toUpperCase()} ra sân!`);
      if (f) {
        f.playerStages = createEmptyStages();
        f.playerProtected = false;
        f.playerVolatile = createEmptyVolatileState();
        const isCompetitive = Boolean(params.enc.isTower || params.enc.isMirrorPvp);
        const combatNext = isCompetitive ? capPokemonForCompetitiveBattle(nextMon) : nextMon;
        params.logs.push(
          ...applyEntryHazards(
            combatNext,
            f.playerSide ?? createEmptySideEffects(),
            f.playerStages,
            getBattleTypeMultiplier,
          ),
        );
        if (isCompetitive) {
          syncCombatSnapshotToTarget(nextMon, combatNext);
        }
        if (nextMon.hp <= 0) {
          params.logs.push(`${nextMon.name.toUpperCase()} gục ngay khi vào sân vì bẫy!`);
          continue;
        }
        params.logs.push(...applyPokemonEntryAbility(combatNext, params.enc, f, f.enemyStages));
      }
      return {
        party: workingParty,
        activePartyIndex: nextIdx,
        activeEncounter: params.enc,
        battleField: f,
        wiped: false,
      };
    }
  };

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
      const pool = action.candidates.slice(0, MAX_AMBUSH_PACK_SIZE).map((c) => applyWildRarityBoost(c, rng));
      if (pool.length === 0) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy dấu vết Pokémon ở khu vực này.' };
      }
      const candidates = pool.slice(0, 4);

      // 22% chance of sudden ambush while exploring; pack size is heavily weighted to 1 (up to 6 max).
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
          const packSize = rollAmbushPackSize(rng);
          const ambusher = buildAmbushPackEncounter(pool, packSize);
          const initField = createBattleFieldForMatch(prev.party[leadIdx]!, ambusher);
          const auraNote = formatWildAuraNote(ambusher);
          const entryNote = initField.entryLogs.length ? ` | ${initField.entryLogs.join(' | ')}` : '';
          const log =
            packSize > 1
              ? `[AMBUSH ×${packSize}!] Bầy ${packSize} Pokémon hoang dã (${ambusher.name.toUpperCase()} Lv.${ambusher.level} dẫn đầu) bất ngờ tập kích khi bạn đang Explore!${auraNote}${entryNote}`
              : `[AMBUSH!] ${ambusher.name.toUpperCase()} (Lv.${ambusher.level}) bất ngờ tập kích khi bạn đang Explore!${auraNote}${entryNote}`;
          return {
            ok: true,
            state: pushLogs(
              {
                ...prev,
                activePartyIndex: leadIdx,
                activeEncounter: ambusher,
                battleField: initField.field,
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
      const zoneReward = ZONE_REWARD_CONFIG[action.zoneId] ?? ZONE_REWARD_CONFIG['route-1']!;
      const exploreExp = zoneReward.exploreBaseExp + Math.floor(rng() * zoneReward.exploreSpanExp);
      const exploreCap = getTrainerLevelCap(prev);
      const nextParty = prev.party.map((member) => {
        if (member.hp <= 0) return member;
        return grantExpAndLevelUp(member, exploreExp, exploreCap).mon;
      });

      const { nextRadar, radarNote } = consumeRadarForZone(prev.activeRadar, action.zoneId);
      const log = `Explore ${action.zoneId}: phát hiện ${candidates.length} Pokémon hoang dã${foundItemText} (+${exploreExp} EXP/team)!${radarNote}`;
      return {
        ok: true,
        state: pushLogs(
          { ...prev, bag: nextBag, party: nextParty, spottedWild: candidates, activeRadar: nextRadar },
          log,
        ),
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
      const boostedTarget = applyWildRarityBoost(target, rng);
      const curLead = prev.party[prev.activePartyIndex];
      const leadIdx =
        curLead && curLead.hp > 0 && curLead.level <= levelCap && !dispatched.has(curLead.uid)
          ? prev.activePartyIndex
          : compliantAliveIdx;
      const leadMon = prev.party[leadIdx]!;
      const initField = createBattleFieldForMatch(leadMon, boostedTarget);
      const auraNote = formatWildAuraNote(boostedTarget);
      const log = `Khiêu chiến ${boostedTarget.name.toUpperCase()} (Lv.${boostedTarget.level})!${auraNote}${initField.entryLogs.length ? ` | ${initField.entryLogs.join(' | ')}` : ''}`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            activePartyIndex: leadIdx,
            activeEncounter: boostedTarget,
            battleField: initField.field,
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
      const boostedEncounter = applyWildRarityBoost(action.encounter, rng);
      const curLead = prev.party[prev.activePartyIndex];
      const leadIdx =
        curLead && curLead.hp > 0 && curLead.level <= levelCap && !dispatched.has(curLead.uid)
          ? prev.activePartyIndex
          : compliantAliveIdx;
      const leadMon = prev.party[leadIdx]!;
      const initField = createBattleFieldForMatch(leadMon, boostedEncounter);
      const { nextRadar, radarNote } = consumeRadarForZone(prev.activeRadar, boostedEncounter.zoneId);
      const next: PokemonTrainerState = {
        ...prev,
        activePartyIndex: leadIdx,
        activeEncounter: boostedEncounter,
        battleField: initField.field,
        activeRadar: nextRadar,
      };
      const shinyTag = boostedEncounter.isShiny ? ' ★ SHINY!' : '';
      const auraNote = formatWildAuraNote(boostedEncounter);
      const log = `Gặp ${boostedEncounter.name.toUpperCase()}${shinyTag} hoang dã (Lv.${boostedEncounter.level})!${auraNote}${radarNote}${initField.entryLogs.length ? ` | ${initField.entryLogs.join(' | ')}` : ''}`;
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
      const bossField = createBattleFieldForMatch(prev.party[leadIdx]!, encounter);
      const rosterTag =
        (encounter.bossPartyTotal ?? 1) > 1 ? ` [1/${encounter.bossPartyTotal}]` : '';
      const log = `KHIÊU CHIẾN WORLD BOSS: ${boss.bossName} — ${encounter.name.toUpperCase()} (Lv.${encounter.level})${rosterTag}!${bossField.entryLogs.length ? ` | ${bossField.entryLogs.join(' | ')}` : ''}`;
      return {
        ok: true,
        state: pushLogs({ ...prev, activePartyIndex: leadIdx, activeEncounter: encounter, battleField: bossField.field }, log),
        actionLog: log,
      };
    }

    case 'pve_fight': {
      const enc = prev.activeEncounter;
      let party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const rawPlayerMon = party[prev.activePartyIndex];
      if (!enc || !rawPlayerMon || rawPlayerMon.hp <= 0) {
        return { ok: false, state: prev, actionLog: 'Không có trận PvE hợp lệ hoặc Pokémon đã gục.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      if (rawPlayerMon.level > levelCap) {
        return {
          ok: false,
          state: prev,
          actionLog: `${rawPlayerMon.name.toUpperCase()} (Lv.${rawPlayerMon.level}) vượt giới hạn Lv.${levelCap}! Hãy hạ World Boss hoặc đổi Pokémon hợp lệ.`,
        };
      }
      if (getDispatchedUidSet(prev).has(rawPlayerMon.uid)) {
        return {
          ok: false,
          state: prev,
          actionLog: `${rawPlayerMon.name.toUpperCase()} đang đi Dispatch, không thể chiến đấu PvE! Hãy đổi Pokémon khác.`,
        };
      }
      const move = rawPlayerMon.moves[action.moveIndex] ?? rawPlayerMon.moves[0];
      if (!move || move.pp <= 0) {
        return { ok: false, state: prev, actionLog: 'Chiêu thức đã hết PP!' };
      }
      move.pp -= 1;
      const isCompetitiveMatch = Boolean(enc.isTower || enc.isMirrorPvp);
      let playerMon = isCompetitiveMatch ? capPokemonForCompetitiveBattle(rawPlayerMon) : rawPlayerMon;

      const logs: string[] = [];
      let nextEnc = { ...enc };
      const rawField = prev.battleField ?? createBattleFieldForMatch(playerMon, nextEnc).field;
      const field: PokemonBattleFieldState = {
        ...rawField,
        playerStages: { ...rawField.playerStages },
        enemyStages: { ...rawField.enemyStages },
        playerProtected: false,
        enemyProtected: false,
        playerSide: rawField.playerSide ? { ...rawField.playerSide } : createEmptySideEffects(),
        enemySide: rawField.enemySide ? { ...rawField.enemySide } : createEmptySideEffects(),
        playerVolatile: rawField.playerVolatile ? { ...rawField.playerVolatile } : createEmptyVolatileState(),
        enemyVolatile: rawField.enemyVolatile ? { ...rawField.enemyVolatile } : createEmptyVolatileState(),
      };

      const aiCandidates = nextEnc.moves.filter(
        (m) =>
          !((nextEnc.heldItem === 'assault-vest' || (field.enemyVolatile?.tauntTurns ?? 0) > 0) &&
            m.category === 'status') &&
          !(nextEnc.heldItem && isChoiceItem(nextEnc.heldItem) &&
            field.enemyVolatile?.choiceLockedMove &&
            field.enemyVolatile.choiceLockedMove !== m.name),
      );
      const aiPool = aiCandidates.length > 0 ? aiCandidates : nextEnc.moves;
      let enemyMove = aiPool[Math.floor(rng() * aiPool.length)] ?? aiPool[0];
      if (
        (nextEnc.isBoss ||
          nextEnc.isTower ||
          nextEnc.isMirrorPvp ||
          nextEnc.wildBoosted ||
          isWildRarityBoosted(nextEnc.rarity)) &&
        aiPool.length > 1
      ) {
        let bestScore = -1;
        for (const candidate of aiPool) {
          const sim = computeBattleDamage(
            {
              ...nextEnc,
              stages: field.enemyStages,
              isTerastallized: field.enemyTerastallized,
              teraType: field.enemyTeraType ?? nextEnc.teraType,
            },
            {
              ...playerMon,
              stages: field.playerStages,
              isTerastallized: field.playerTerastallized,
              teraType: field.playerTeraType ?? playerMon.teraType,
            },
            candidate,
            () => 0.5,
            { weather: field.weather, terrain: field.terrain, defenderSide: field.playerSide },
          );
          const expected = sim.damage * ((candidate.accuracy ?? 100) / 100);
          if (expected > bestScore) {
            bestScore = expected;
            enemyMove = candidate;
          }
        }
      }

      const playerPrio = getMovePriority(move, playerMon.ability);
      const enemyPrio = enemyMove ? getMovePriority(enemyMove, nextEnc.ability) : 0;
      const playerSpeBonus = playerMon.ability ? (ABILITY_CATALOG[playerMon.ability]?.speedPriorityBonus ?? 0) * 1000 : 0;
      const enemySpeBonus = nextEnc.ability ? (ABILITY_CATALOG[nextEnc.ability]?.speedPriorityBonus ?? 0) * 1000 : 0;
      const playerEffSpe = getEffectiveSpeed(playerMon, field.playerStages, field.weather, field.terrain) + playerSpeBonus;
      const enemyEffSpe = getEffectiveSpeed(nextEnc, field.enemyStages, field.weather, field.terrain) + enemySpeBonus;
      const playerFirst = playerPrio !== enemyPrio ? playerPrio > enemyPrio : playerEffSpe >= enemyEffSpe;

      let playerFlinched = false;
      let enemyFlinched = false;

      const executePlayerTurn = () => {
        if (playerFlinched) {
          logs.push(`💫 ${playerMon.name.toUpperCase()} bị choáng (Flinch) không thể ra chiêu!`);
          return;
        }
        const pre = resolvePreMoveStatus(playerMon, move, rng);
        playerMon.status = pre.statusAfter;
        playerMon.statusTurns = pre.turnsAfter;
        logs.push(...pre.logs);
        if (!pre.canAct) return;

        const preVol = resolveVolatilePreMove(playerMon, field.playerVolatile!, move, rng);
        logs.push(...preVol.logs);
        if (!preVol.canAct) return;

        const res = computeBattleDamage(
          {
            ...playerMon,
            stages: field.playerStages,
            isTerastallized: field.playerTerastallized,
            teraType: field.playerTeraType ?? playerMon.teraType,
          },
          {
            ...nextEnc,
            stages: field.enemyStages,
            isTerastallized: field.enemyTerastallized,
            teraType: field.enemyTeraType ?? nextEnc.teraType,
          },
          move,
          rng,
          {
            weather: field.weather,
            terrain: field.terrain,
            defenderProtected: field.enemyProtected,
            defenderSide: field.enemySide,
            defenderFocusSashUsed: field.enemyVolatile!.focusSashUsed,
            defenderSubstituteActive: field.enemyVolatile!.substituteHp > 0,
          },
        );
        if (!res.hit) {
          logs.push(`${playerMon.name.toUpperCase()} dùng ${move.name} nhưng trượt!`);
          return;
        }
        if (res.blockedByProtect) {
          logs.push(`${nextEnc.name.toUpperCase()} đã đỡ hoàn toàn ${move.name} bằng Protect!`);
          return;
        }
        if (res.protectedSelf) {
          field.playerProtected = true;
          logs.push(`🛡 ${playerMon.name.toUpperCase()} dựng khiên bảo vệ (Protect)!`);
          return;
        }
        if (res.absorbedHeal && res.absorbedHeal > 0) {
          nextEnc.hp = Math.min(nextEnc.maxHp, nextEnc.hp + res.absorbedHeal);
          logs.push(`${nextEnc.name.toUpperCase()} hấp thụ ${move.name} hồi +${res.absorbedHeal} HP [${formatAbilityName(nextEnc.ability)}]!`);
          return;
        }

        if (res.selfHeal && res.selfHeal > 0) {
          playerMon.hp = Math.min(playerMon.maxHp, playerMon.hp + res.selfHeal);
          logs.push(`${playerMon.name.toUpperCase()} dùng ${move.name} hồi +${res.selfHeal} HP!`);
        }
        if (res.weatherSet) {
          field.weather = res.weatherSet;
          field.weatherTurns = 5;
          logs.push(`🌤 Thời tiết chuyển sang ${res.weatherSet.toUpperCase()} (5 lượt)!`);
        }
        if (res.terrainSet) {
          field.terrain = res.terrainSet;
          field.terrainTurns = 5;
          logs.push(`🌍 Địa hình chuyển sang ${res.terrainSet.toUpperCase()} Terrain (5 lượt)!`);
        }

        if (res.damage > 0) {
          const hitOut = applyDamageWithSubstitute({
            defender: nextEnc,
            defenderVolatile: field.enemyVolatile!,
            attackerAbility: playerMon.ability,
            damage: res.damage,
            focusSashTriggered: res.focusSashTriggered,
          });
          const tags: string[] = [];
          if (res.hitsCount) tags.push(`${res.hitsCount} hits`);
          if (res.critical) tags.push('CRIT!');
          if (res.effectiveness >= 2) tags.push(`Siêu hiệu quả x${res.effectiveness}!`);
          else if (res.effectiveness === 0) tags.push('Vô hiệu x0!');
          else if (res.effectiveness < 1) tags.push(`Giảm sát thương x${res.effectiveness}`);
          if (res.modifierNotes?.length) tags.push(...res.modifierNotes);
          if (res.sturdyTriggered) tags.push('Sturdy (1 HP)!');
          const tagStr = tags.length > 0 ? ` [${tags.join(' ')}]` : '';
          logs.push(`${playerMon.name.toUpperCase()} dùng ${move.name} gây ${res.damage} dmg${tagStr}.`);
          logs.push(...hitOut.logs);
        }

        const compLogs = applyCompetitiveMoveEffect({
          move,
          attacker: playerMon,
          defender: nextEnc,
          attackerSide: field.playerSide!,
          defenderSide: field.enemySide!,
          attackerVolatile: field.playerVolatile!,
          defenderVolatile: field.enemyVolatile!,
          defenderStages: field.enemyStages,
          weather: field.weather,
          damageDealt: res.damage,
        });
        logs.push(...compLogs);

        if (
          res.damage === 0 &&
          compLogs.length === 0 &&
          move.category === 'status' &&
          !res.selfHeal &&
          !res.weatherSet &&
          !res.terrainSet &&
          !res.selfStageDeltas &&
          !res.targetStageDeltas &&
          !res.appliedStatus
        ) {
          logs.push(`${playerMon.name.toUpperCase()} dùng ${move.name}!`);
        }

        const selfLog = applyStageDeltas(playerMon, field.playerStages, res.selfStageDeltas, false);
        if (selfLog) logs.push(`📈 ${selfLog}`);
        const targLog = applyStageDeltas(nextEnc, field.enemyStages, res.targetStageDeltas, true);
        if (targLog) logs.push(`📉 ${targLog}`);

        if (res.appliedStatus && nextEnc.hp > 0) {
          nextEnc.status = res.appliedStatus;
          nextEnc.statusTurns = res.appliedStatus === 'sleep' ? 2 : 0;
          logs.push(`⚡ ${nextEnc.name.toUpperCase()} bị dính trạng thái ${res.appliedStatus.toUpperCase()}!`);
        }
        if (res.flinched && nextEnc.hp > 0) enemyFlinched = true;
        if (res.drainHeal && res.drainHeal > 0) {
          playerMon.hp = Math.min(playerMon.maxHp, playerMon.hp + res.drainHeal);
          logs.push(`💉 ${playerMon.name.toUpperCase()} hút +${res.drainHeal} HP!`);
        }
        if (res.drainBackfire && res.drainBackfire > 0) {
          playerMon.hp = Math.max(0, playerMon.hp - res.drainBackfire);
          logs.push(`☣ ${playerMon.name.toUpperCase()} mất -${res.drainBackfire} HP vì Liquid Ooze!`);
        }
        if (res.recoilDamage && res.recoilDamage > 0) {
          playerMon.hp = Math.max(0, playerMon.hp - res.recoilDamage);
          logs.push(`💥 ${playerMon.name.toUpperCase()} chịu -${res.recoilDamage} dmg phản lực (Recoil)!`);
        }
        if (res.lifeOrbRecoil && res.lifeOrbRecoil > 0) {
          playerMon.hp = Math.max(0, playerMon.hp - res.lifeOrbRecoil);
          logs.push(`💎 ${playerMon.name.toUpperCase()} mất -${res.lifeOrbRecoil} HP do Life Orb!`);
        }
        if (res.contactRecoil && res.contactRecoil > 0) {
          playerMon.hp = Math.max(0, playerMon.hp - res.contactRecoil);
          logs.push(`${playerMon.name.toUpperCase()} chịu -${res.contactRecoil} dmg phản đòn từ ${formatAbilityName(nextEnc.ability) || 'Rocky Helmet'}!`);
        }
        logs.push(...applyAutoHeldBerry(nextEnc, field.enemyVolatile!));
        logs.push(...applyAutoHeldBerry(playerMon, field.playerVolatile!));
      };

      const executeEnemyTurn = () => {
        if (nextEnc.hp <= 0 || playerMon.hp <= 0 || !enemyMove) return;
        if (enemyFlinched) {
          logs.push(`💫 ${nextEnc.name.toUpperCase()} bị choáng (Flinch) không thể ra chiêu!`);
          return;
        }
        const pre = resolvePreMoveStatus(nextEnc, enemyMove, rng);
        nextEnc.status = pre.statusAfter;
        nextEnc.statusTurns = pre.turnsAfter;
        logs.push(...pre.logs);
        if (!pre.canAct) return;

        const preVol = resolveVolatilePreMove(nextEnc, field.enemyVolatile!, enemyMove, rng);
        logs.push(...preVol.logs);
        if (!preVol.canAct) return;

        const res = computeBattleDamage(
          {
            ...nextEnc,
            stages: field.enemyStages,
            isTerastallized: field.enemyTerastallized,
            teraType: field.enemyTeraType ?? nextEnc.teraType,
          },
          {
            ...playerMon,
            stages: field.playerStages,
            isTerastallized: field.playerTerastallized,
            teraType: field.playerTeraType ?? playerMon.teraType,
          },
          enemyMove,
          rng,
          {
            weather: field.weather,
            terrain: field.terrain,
            defenderProtected: field.playerProtected,
            defenderSide: field.playerSide,
            defenderFocusSashUsed: field.playerVolatile!.focusSashUsed,
            defenderSubstituteActive: field.playerVolatile!.substituteHp > 0,
          },
        );
        if (!res.hit) {
          logs.push(`${nextEnc.name.toUpperCase()} dùng ${enemyMove.name} nhưng trượt!`);
          return;
        }
        if (res.blockedByProtect) {
          logs.push(`🛡 ${playerMon.name.toUpperCase()} chặn đứng ${enemyMove.name} bằng Protect!`);
          return;
        }
        if (res.protectedSelf) {
          field.enemyProtected = true;
          logs.push(`${nextEnc.name.toUpperCase()} sử dụng Protect!`);
          return;
        }
        if (res.absorbedHeal && res.absorbedHeal > 0) {
          playerMon.hp = Math.min(playerMon.maxHp, playerMon.hp + res.absorbedHeal);
          logs.push(`${playerMon.name.toUpperCase()} hấp thụ ${enemyMove.name} hồi +${res.absorbedHeal} HP [${formatAbilityName(playerMon.ability)}]!`);
          return;
        }
        if (res.selfHeal && res.selfHeal > 0) {
          nextEnc.hp = Math.min(nextEnc.maxHp, nextEnc.hp + res.selfHeal);
          logs.push(`${nextEnc.name.toUpperCase()} dùng ${enemyMove.name} hồi +${res.selfHeal} HP!`);
        }
        if (res.weatherSet) {
          field.weather = res.weatherSet;
          field.weatherTurns = 5;
          logs.push(`🌤 Thời tiết chuyển sang ${res.weatherSet.toUpperCase()}!`);
        }
        if (res.terrainSet) {
          field.terrain = res.terrainSet;
          field.terrainTurns = 5;
          logs.push(`🌍 Địa hình chuyển sang ${res.terrainSet.toUpperCase()} Terrain!`);
        }

        if (res.damage > 0) {
          const hitOut = applyDamageWithSubstitute({
            defender: playerMon,
            defenderVolatile: field.playerVolatile!,
            attackerAbility: nextEnc.ability,
            damage: res.damage,
            focusSashTriggered: res.focusSashTriggered,
          });
          const eTags: string[] = [];
          if (res.hitsCount) eTags.push(`${res.hitsCount} hits`);
          if (res.critical) eTags.push('CRIT!');
          if (res.effectiveness >= 2) eTags.push(`x${res.effectiveness}!`);
          else if (res.effectiveness < 1 && res.effectiveness > 0) eTags.push(`x${res.effectiveness}`);
          if (res.modifierNotes?.length) eTags.push(...res.modifierNotes);
          if (res.sturdyTriggered) eTags.push('Sturdy!');
          const eTagStr = eTags.length > 0 ? ` [${eTags.join(' ')}]` : '';
          logs.push(`${nextEnc.name.toUpperCase()} phản công ${enemyMove.name} gây ${res.damage} dmg${eTagStr}!`);
          logs.push(...hitOut.logs);
        }

        const compLogs = applyCompetitiveMoveEffect({
          move: enemyMove,
          attacker: nextEnc,
          defender: playerMon,
          attackerSide: field.enemySide!,
          defenderSide: field.playerSide!,
          attackerVolatile: field.enemyVolatile!,
          defenderVolatile: field.playerVolatile!,
          defenderStages: field.playerStages,
          weather: field.weather,
          damageDealt: res.damage,
        });
        logs.push(...compLogs);

        const selfLog = applyStageDeltas(nextEnc, field.enemyStages, res.selfStageDeltas, false);
        if (selfLog) logs.push(`📈 ${selfLog}`);
        const targLog = applyStageDeltas(playerMon, field.playerStages, res.targetStageDeltas, true);
        if (targLog) logs.push(`📉 ${targLog}`);

        if (res.appliedStatus && playerMon.hp > 0) {
          playerMon.status = res.appliedStatus;
          playerMon.statusTurns = res.appliedStatus === 'sleep' ? 2 : 0;
          logs.push(`⚡ ${playerMon.name.toUpperCase()} bị dính trạng thái ${res.appliedStatus.toUpperCase()}!`);
        }
        if (res.flinched && playerMon.hp > 0) playerFlinched = true;
        if (res.drainHeal && res.drainHeal > 0) {
          nextEnc.hp = Math.min(nextEnc.maxHp, nextEnc.hp + res.drainHeal);
        }
        if (res.recoilDamage && res.recoilDamage > 0) {
          nextEnc.hp = Math.max(0, nextEnc.hp - res.recoilDamage);
        }
        if (res.lifeOrbRecoil && res.lifeOrbRecoil > 0) {
          nextEnc.hp = Math.max(0, nextEnc.hp - res.lifeOrbRecoil);
          logs.push(`💎 ${nextEnc.name.toUpperCase()} mất -${res.lifeOrbRecoil} HP do Life Orb!`);
        }
        if (res.contactRecoil && res.contactRecoil > 0) {
          nextEnc.hp = Math.max(0, nextEnc.hp - res.contactRecoil);
          logs.push(`${nextEnc.name.toUpperCase()} chịu -${res.contactRecoil} dmg phản đòn từ ${formatAbilityName(playerMon.ability) || 'Rocky Helmet'}!`);
        }
        logs.push(...applyAutoHeldBerry(playerMon, field.playerVolatile!));
        logs.push(...applyAutoHeldBerry(nextEnc, field.enemyVolatile!));
      };

      if (playerFirst) {
        executePlayerTurn();
        executeEnemyTurn();
      } else {
        executeEnemyTurn();
        executePlayerTurn();
      }

      if (nextEnc.hp > 0 && playerMon.hp > 0) {
        logs.push(...applyEndOfTurnEffects(playerMon, field.playerStages, field.weather, field.terrain));
        logs.push(...applyVolatileEndOfTurn(playerMon, nextEnc, field.playerVolatile!));
        if (playerMon.hp > 0) {
          logs.push(...applyEndOfTurnEffects(nextEnc, field.enemyStages, field.weather, field.terrain));
          logs.push(...applyVolatileEndOfTurn(nextEnc, playerMon, field.enemyVolatile!));
        }
        logs.push(...applyAutoHeldBerry(playerMon, field.playerVolatile!));
        logs.push(...applyAutoHeldBerry(nextEnc, field.enemyVolatile!));
        logs.push(...tickSideScreens(field.playerSide!, 'bạn'));
        logs.push(...tickSideScreens(field.enemySide!, 'đối thủ'));
        if (field.weather !== 'none') {
          field.weatherTurns -= 1;
          if (field.weatherTurns <= 0) {
            field.weather = 'none';
            logs.push('🌤 Thời tiết đã trở lại bình thường.');
          }
        }
        if (field.terrain !== 'none') {
          field.terrainTurns -= 1;
          if (field.terrainTurns <= 0) {
            field.terrain = 'none';
            logs.push('🌍 Hiệu ứng địa hình đã kết thúc.');
          }
        }
      }

      if (isCompetitiveMatch) {
        syncCombatSnapshotToTarget(rawPlayerMon, playerMon);
      }

      if (nextEnc.hp <= 0) {
        const bossSpec = nextEnc.isBoss ? getWorldBoss(nextEnc.zoneId) : undefined;
        if (Array.isArray(nextEnc.bossQueue) && nextEnc.bossQueue.length > 0) {
          const wildMult = nextEnc.rarity ? RARITY_CONFIG[nextEnc.rarity].rewardMultiplier : 1;
          const wildZoneReward = ZONE_REWARD_CONFIG[nextEnc.zoneId] ?? ZONE_REWARD_CONFIG['route-1']!;
          const baseSplitExp = nextEnc.isMirrorPvp
            ? Math.max(250, Math.round(nextEnc.level * 40))
            : nextEnc.isTower
              ? Math.max(
                  500,
                  Math.floor(((nextEnc.towerFloor ?? 1) * 1_500) / Math.max(2, nextEnc.bossPartyTotal ?? 2)),
                )
              : nextEnc.isBoss
                ? Math.max(
                    500,
                    Math.floor((bossSpec?.rewardExp ?? 20_000) / Math.max(2, nextEnc.bossPartyTotal ?? 3)),
                  )
                : Math.max(15, Math.round(nextEnc.level * 12 * wildMult * wildZoneReward.battleExpMult));
          const splitExp =
            !nextEnc.isMirrorPvp && prev.hasExpCharm ? Math.round(baseSplitExp * 1.5) : baseSplitExp;
          const benchSplitExp = Math.max(10, Math.floor(splitExp * 0.5));
          for (let i = 0; i < party.length; i += 1) {
            const member = party[i];
            if (!member) continue;
            if (i !== prev.activePartyIndex && member.hp <= 0) continue;
            const amount = i === prev.activePartyIndex ? splitExp : benchSplitExp;
            const lvl = grantExpAndLevelUp(member, amount, levelCap);
            party[i] = lvl.mon;
            if (lvl.log) logs.push(lvl.log);
          }
          if (party[prev.activePartyIndex]) {
            party[prev.activePartyIndex] = awardDefeatedPokemonEvs(
              party[prev.activePartyIndex]!,
              nextEnc.baseStats,
            );
          }

          const [incomingBoss, ...restQueue] = nextEnc.bossQueue;
          const totalTeam = nextEnc.bossPartyTotal ?? 1 + nextEnc.bossQueue.length;
          const nextIdx = (nextEnc.bossPartyIndex ?? 1) + 1;
          const nextBossEnc: PokemonWildEncounter = {
            ...incomingBoss!,
            bossQueue: restQueue,
            bossPartyIndex: nextIdx,
            bossPartyTotal: totalTeam,
          };
          field.enemyStages = createEmptyStages();
          field.enemyProtected = false;
          field.enemyTerastallized = false;
          field.enemyTeraType = null;
          field.battleTurn = (field.battleTurn ?? 1) + 1;
          field.enemyVolatile = createEmptyVolatileState();
          const hazardLogs = applyEntryHazards(
            nextBossEnc,
            field.enemySide!,
            field.enemyStages,
            getBattleTypeMultiplier,
          );
          const entryLogs = applyPokemonEntryAbility(
            nextBossEnc,
            isCompetitiveMatch
              ? capPokemonForCompetitiveBattle(party[prev.activePartyIndex]!)
              : party[prev.activePartyIndex]!,
            field,
            field.playerStages,
          );
          logs.push(...hazardLogs, ...entryLogs);
          const isPackAmbush = !nextEnc.isBoss && !nextEnc.isTower && !nextEnc.isMirrorPvp;
          const trainerLabel = nextEnc.bossTitle ?? (nextEnc.isTower ? 'Tháp Đấu' : 'Boss');
          logs.push(
            isPackAmbush
              ? `💥 Hạ gục ${nextEnc.name.toUpperCase()}! ${nextBossEnc.name.toUpperCase()} (Lv.${nextBossEnc.level}) trong bầy Ambush lao lên tiếp [${nextIdx}/${totalTeam}] (+${splitExp} EXP)!`
              : `💥 Hạ gục ${nextEnc.name.toUpperCase()}! ${trainerLabel} tung ra ${nextBossEnc.name.toUpperCase()} (Lv.${nextBossEnc.level}) [${nextIdx}/${totalTeam}] (+${splitExp} EXP)!`,
          );
          const nextState: PokemonTrainerState = {
            ...prev,
            party,
            activeEncounter: nextBossEnc,
            battleField: field,
            logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
          };
          return {
            ok: true,
            state: nextState,
            actionLog: logs[0] ?? `${trainerLabel} tung ra Pokémon tiếp theo!`,
          };
        }

        if (nextEnc.isTower) {
          const floor = nextEnc.towerFloor ?? (prev.battleTowerStreak ?? 0) + 1;
          const profile = getBattleTowerFloorProfile(floor);
          const prevBest = prev.battleTowerBest ?? 0;
          const isFirstClear = floor > prevBest;
          const nextStreak = floor;
          const nextBest = Math.max(prevBest, nextStreak);
          // Only first-time clears award full BP/Yen/EXP & rare milestones; re-clears grant 1 BP & basic supply
          const bpGain = isFirstClear ? profile.rewardBp : 1;
          const fullFloorYen = floor * TOWER_FLOOR_BASE_YEN;
          const baseTowerYen = isFirstClear ? fullFloorYen : Math.max(300, Math.round(fullFloorYen * 0.3));
          const rewardYen = prev.hasAmuletCrown ? Math.round(baseTowerYen * 1.35) : baseTowerYen;
          const baseTowerExp = isFirstClear ? floor * 1_500 : Math.max(300, Math.round(floor * 1_500 * 0.35));
          const gainedExp = prev.hasExpCharm ? Math.round(baseTowerExp * 1.5) : baseTowerExp;
          const benchExp = Math.max(200, Math.floor(gainedExp * 0.5));
          for (let i = 0; i < party.length; i += 1) {
            const member = party[i];
            if (!member) continue;
            if (i !== prev.activePartyIndex && member.hp <= 0) continue;
            const amount = i === prev.activePartyIndex ? gainedExp : benchExp;
            const lvl = grantExpAndLevelUp(member, amount, levelCap);
            party[i] = lvl.mon;
            if (lvl.log) logs.push(lvl.log);
          }
          if (party[prev.activePartyIndex]) {
            party[prev.activePartyIndex] = awardDefeatedPokemonEvs(
              party[prev.activePartyIndex]!,
              nextEnc.baseStats,
            );
          }
          const towerBagItems = { ...(prev.bag.items ?? {}) };
          const towerBagBerries = { ...(prev.bag.berries ?? {}) };
          let towerMasterBalls = prev.bag.masterBall ?? 0;
          const lootItems: PokemonTowerLootItem[] = [];

          /**
           * @brief Credits a Battle Tower floor item drop to the trainer's bag and records it in lootItems.
           * @param itemKey Catalog key of the dropped item.
           * @param qty Quantity awarded.
           * @param bucket Target bag storage bucket (`item` | `berry` | `masterBall`).
           */
          const addLoot = (itemKey: string, qty: number, bucket: 'item' | 'berry' | 'masterBall') => {
            if (qty <= 0) return;
            if (bucket === 'masterBall') {
              towerMasterBalls += qty;
            } else if (bucket === 'berry') {
              towerBagBerries[itemKey] = (towerBagBerries[itemKey] ?? 0) + qty;
            } else {
              towerBagItems[itemKey] = (towerBagItems[itemKey] ?? 0) + qty;
            }
            const displayName =
              itemKey === 'master-ball'
                ? 'Master Ball'
                : (BAG_ITEM_CATALOG[itemKey]?.name ?? TM_HM_CATALOG[itemKey]?.name ?? itemKey);
            const existing = lootItems.find((entry) => entry.key === itemKey);
            if (existing) {
              existing.qty += qty;
            } else {
              lootItems.push({ key: itemKey, name: displayName, qty });
            }
          };

          const supplyRoll = rng();
          if (isFirstClear) {
            // Standard per-floor Battle Tower supply drop (first clear)
            if (supplyRoll < 0.4) {
              addLoot('rare-candy', 1, 'item');
            } else if (supplyRoll < 0.7) {
              addLoot('sitrus-berry', 1, 'berry');
            } else if (supplyRoll < 0.9) {
              addLoot('nugget', 1, 'item');
            } else {
              const stoneKey =
                EVOLUTION_STONE_KEYS[Math.floor(rng() * EVOLUTION_STONE_KEYS.length)] ?? 'fire-stone';
              addLoot(stoneKey, 1, 'item');
            }

            // Boss milestone floors (every 5th floor) grant bonus Rare Candy + Stone or TM
            if (floor % 5 === 0) {
              addLoot('rare-candy', floor >= 25 ? 2 : 1, 'item');
              if (rng() < 0.5 && TM_ONLY_KEYS.length > 0) {
                const tmKey = TM_ONLY_KEYS[Math.floor(rng() * TM_ONLY_KEYS.length)] ?? 'tm-flamethrower';
                addLoot(tmKey, 1, 'item');
              } else {
                const stoneKey =
                  EVOLUTION_STONE_KEYS[Math.floor(rng() * EVOLUTION_STONE_KEYS.length)] ?? 'fire-stone';
                addLoot(stoneKey, 1, 'item');
              }
            }

            // Special Hyper Training cap milestone (F10 Bottle Cap / F25 Gold Bottle Cap)
            if (profile.bonusDrop) {
              addLoot(profile.bonusDrop, 1, 'item');
            }

            // Major Boss floors (every 10th floor) drop a competitive Held Item
            if (floor % 10 === 0 && COMPETITIVE_HELD_ITEMS.length > 0) {
              const pickedHeld =
                COMPETITIVE_HELD_ITEMS[Math.floor(rng() * COMPETITIVE_HELD_ITEMS.length)] ??
                COMPETITIVE_HELD_ITEMS[0]!;
              addLoot(pickedHeld.key, 1, 'item');
            }

            // Apex Quarter-Century milestone (every 25th floor) awards a Master Ball
            if (floor % 25 === 0) {
              addLoot('master-ball', 1, 'masterBall');
            }
          } else {
            // Re-clear consolation supply only (prevents farming rare milestones & BP)
            if (supplyRoll < 0.5) {
              addLoot('sitrus-berry', 1, 'berry');
            } else if (supplyRoll < 0.8) {
              addLoot('oran-berry', 1, 'berry');
            } else {
              addLoot('nugget', 1, 'item');
            }
          }

          const nextTowerBag = {
            ...prev.bag,
            masterBall: towerMasterBalls,
            berries: towerBagBerries,
            items: towerBagItems,
          };
          const lootEntry: PokemonTowerLootLogEntry = {
            floor,
            bp: bpGain,
            yen: rewardYen,
            exp: gainedExp,
            items: lootItems,
            isFirstClear,
            atMs: Date.now(),
          };
          const nextTowerLootLogs = [lootEntry, ...(prev.towerLootLogs ?? [])].slice(0, 50);
          const lootSummaryText = lootItems.map((it) => `${it.name} x${it.qty}`).join(', ');
          const towerHealedParty = party.map(revertMegaEvolution).map((m) => ({
            ...m,
            hp: m.maxHp,
            status: null,
            statusTurns: 0,
            moves: m.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
          }));
          const clearTag = isFirstClear ? '✨ VƯỢT LẦN ĐẦU' : '↻ LEO LẠI (1 BP)';
          logs.push(
            `🗼 [${clearTag}] BATTLE TOWER TẦNG #${floor}! +${bpGain} BP, +${rewardYen.toLocaleString('en-US')} ¥, +${gainedExp.toLocaleString('en-US')} EXP | 🎁 Nhặt được: ${lootSummaryText} (Chuỗi: ${nextStreak} | Kỷ lục: ${nextBest}) — Đội hình đã hồi phục!`,
          );
          const towerLead = towerHealedParty[prev.activePartyIndex];
          const next: PokemonTrainerState = {
            ...prev,
            yen: prev.yen + rewardYen,
            bag: nextTowerBag,
            battlePoints: (prev.battlePoints ?? 0) + bpGain,
            battleTowerStreak: nextStreak,
            battleTowerBest: nextBest,
            towerLootLogs: nextTowerLootLogs,
            party: towerHealedParty,
            activeEncounter: null,
            battleField: null,
            questBoard: applyQuestIncrement(
              prev.questBoard,
              { pve_win: 1, tower_clear: 1, pvp_or_mirror: 1 },
              nowMs,
            ),
            careerStats: applyCareerDelta(prev.careerStats, {
              totalPveWins: 1,
              totalTowerClears: 1,
              leadUid: towerLead?.uid,
              leadTypes: towerLead?.types,
              leadWinsDelta: 1,
            }),
            pveWins: prev.pveWins + 1,
            logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
          };
          return { ok: true, state: next, actionLog: logs[0] ?? 'Thắng Battle Tower!' };
        }

        if (nextEnc.isMirrorPvp) {
          const todayKey = getVnDateKey(nowMs);
          const mirrorCount = prev.dailyMirrorRewardDate === todayKey ? (prev.dailyMirrorRewardCount ?? 0) : 0;
          const withinCap = mirrorCount < MAX_DAILY_MIRROR_REWARDS;
          const totalOpps = Math.max(1, nextEnc.bossPartyTotal ?? 1);
          const rewardYen = withinCap
            ? Math.min(12_000, Math.max(3_000, Math.round(nextEnc.level * 90 + totalOpps * 500)))
            : 500;
          const rewardBp = withinCap ? 2 : 0;
          const gainedExp = Math.max(400, Math.round(nextEnc.level * 65 * totalOpps));
          const benchExp = Math.max(200, Math.floor(gainedExp * 0.5));

          for (let i = 0; i < party.length; i += 1) {
            const member = party[i];
            if (!member) continue;
            if (i !== prev.activePartyIndex && member.hp <= 0) continue;
            const amount = i === prev.activePartyIndex ? gainedExp : benchExp;
            const lvl = grantExpAndLevelUp(member, amount, levelCap);
            party[i] = lvl.mon;
            if (lvl.log) logs.push(lvl.log);
          }

          const mirrorHealedParty = party.map(revertMegaEvolution).map((m) => ({
            ...m,
            hp: m.maxHp,
            status: null,
            statusTurns: 0,
            moves: m.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
          }));
          const leadMirror = mirrorHealedParty[prev.activePartyIndex];
          const nextCount = withinCap ? mirrorCount + 1 : mirrorCount;
          const modeLabel = withinCap
            ? `Thưởng ngày ${nextCount}/${MAX_DAILY_MIRROR_REWARDS}`
            : `Practice (đủ ${MAX_DAILY_MIRROR_REWARDS}/${MAX_DAILY_MIRROR_REWARDS} lượt thưởng ngày)`;
          logs.push(
            `🤖 THẮNG OFFLINE MIRROR (${nextEnc.bossTitle ?? 'AI'} — 0 ELO)! [${modeLabel}]: +${rewardYen.toLocaleString('en-US')} ¥${rewardBp > 0 ? `, +${rewardBp} BP` : ''}, +${gainedExp} EXP — Đội hình đã hồi phục!`,
          );

          const next: PokemonTrainerState = {
            ...prev,
            yen: prev.yen + rewardYen,
            battlePoints: (prev.battlePoints ?? 0) + rewardBp,
            party: mirrorHealedParty,
            activeEncounter: null,
            battleField: null,
            dailyMirrorRewardDate: todayKey,
            dailyMirrorRewardCount: nextCount,
            // Strict 0 ELO guarantee: never alter pvpElo, pvpWins, or pvpLosses
            pvpElo: prev.pvpElo ?? 1000,
            pvpWins: prev.pvpWins,
            pvpLosses: prev.pvpLosses,
            questBoard: applyQuestIncrement(prev.questBoard, { pvp_or_mirror: 3 }, nowMs),
            careerStats: applyCareerDelta(prev.careerStats, {
              totalMirrorWins: 1,
              leadUid: leadMirror?.uid,
              leadTypes: leadMirror?.types,
              leadWinsDelta: 1,
            }),
            logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
          };
          return { ok: true, state: next, actionLog: logs[0] ?? 'Thắng Offline Mirror Arena (0 ELO)!' };
        }

        const mult = nextEnc.rarity ? RARITY_CONFIG[nextEnc.rarity].rewardMultiplier : 1;
        const zoneReward = ZONE_REWARD_CONFIG[nextEnc.zoneId] ?? ZONE_REWARD_CONFIG['route-1']!;
        const baseGainedExp = bossSpec
          ? bossSpec.rewardExp
          : Math.max(15, Math.round(nextEnc.level * 12 * mult * zoneReward.battleExpMult));
        const gainedExp = prev.hasExpCharm ? Math.round(baseGainedExp * 1.5) : baseGainedExp;
        const benchExp = Math.max(10, Math.floor(gainedExp * 0.5));
        const baseRewardYen = bossSpec
          ? bossSpec.rewardYen
          : Math.max(80, Math.round(nextEnc.level * 25 * mult * zoneReward.battleYenMult));
        const leadHeld = party[prev.activePartyIndex]?.heldItem;
        const coinMult = leadHeld === 'amulet-coin' || leadHeld === 'luck-incense' ? 2 : 1;
        const rewardYen = Math.round(baseRewardYen * (prev.hasAmuletCrown ? 1.35 : 1) * coinMult);
        let sharedCount = 0;

        for (let i = 0; i < party.length; i += 1) {
          const member = party[i];
          if (!member) continue;
          if (i !== prev.activePartyIndex && member.hp <= 0) continue;
          const baseShare = i === prev.activePartyIndex ? gainedExp : benchExp;
          const expHoldMult =
            member.heldItem === 'lucky-egg'
              ? 1.5
              : i !== prev.activePartyIndex && member.heldItem === 'exp-share'
                ? 1.25
                : 1;
          const amount = Math.round(baseShare * expHoldMult);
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
          const candyBonus = (nextEnc.bossPartyTotal ?? 1) > 1 ? 4 : 2;
          nextBag.items[stoneKey] = (nextBag.items[stoneKey] ?? 0) + 1;
          nextBag.items[tmKey] = (nextBag.items[tmKey] ?? 0) + 1;
          nextBag.items['rare-candy'] = (nextBag.items['rare-candy'] ?? 0) + candyBonus;
          lootDropped.push(
            `+1 ${BAG_ITEM_CATALOG[stoneKey]?.name ?? stoneKey}`,
            `+1 ${TM_HM_CATALOG[tmKey]?.name ?? tmKey}`,
            `+${candyBonus} Rare Candy`,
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
        if (party[prev.activePartyIndex]) {
          party[prev.activePartyIndex] = awardDefeatedPokemonEvs(
            party[prev.activePartyIndex]!,
            nextEnc.baseStats,
          );
        }

        const nextChainDex = nextEnc.isBoss ? (prev.shinyChainDexId ?? null) : nextEnc.dexId;
        const nextChainCount = nextEnc.isBoss
          ? (prev.shinyChainCount ?? 0)
          : prev.shinyChainDexId === nextEnc.dexId
            ? (prev.shinyChainCount ?? 0) + 1
            : 1;

        const revertedParty = party.map(revertMegaEvolution);
        const leadWinMon = revertedParty[prev.activePartyIndex];
        const autoHealNote = tryAutoHealLeadAfterVictory(
          leadWinMon,
          nextBag,
          prev.qolSettings?.autoHealAfterPve,
        );
        if (autoHealNote) logs.push(autoHealNote);
        const nextQuestBoard = applyQuestIncrement(
          prev.questBoard,
          {
            pve_win: 1,
            tower_clear: nextEnc.isTower ? 1 : 0,
            pvp_or_mirror: nextEnc.isTower ? 1 : 0,
            boss_or_raid: nextEnc.isBoss ? 1 : 0,
          },
          nowMs,
        );
        const nextCareerStats = applyCareerDelta(prev.careerStats, {
          totalPveWins: 1,
          totalTowerClears: nextEnc.isTower ? 1 : 0,
          totalBossDefeats: nextEnc.isBoss ? 1 : 0,
          leadUid: leadWinMon?.uid,
          leadTypes: leadWinMon?.types,
          leadWinsDelta: 1,
        });
        const next: PokemonTrainerState = {
          ...prev,
          yen: prev.yen + rewardYen,
          bag: nextBag,
          party: revertedParty,
          activeEncounter: null,
          battleField: null,
          defeatedBossZones,
          shinyChainDexId: nextChainDex,
          shinyChainCount: nextChainCount,
          questBoard: nextQuestBoard,
          careerStats: nextCareerStats,
          pveWins: prev.pveWins + 1,
          logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
        };
        return { ok: true, state: next, actionLog: logs[0] ?? 'Thắng trận PvE!' };
      }

      field.battleTurn = (field.battleTurn ?? 1) + 1;

      if (playerMon.hp <= 0) {
        logs.push(`${playerMon.name.toUpperCase()} đã gục!`);
        const resolved = resolvePlayerFaintInPve({
          party,
          currentPartyIndex: prev.activePartyIndex,
          enc: nextEnc,
          field,
          levelCap,
          dispatched: getDispatchedUidSet(prev),
          logs,
        });
        const next: PokemonTrainerState = {
          ...prev,
          party: resolved.party,
          activePartyIndex: resolved.activePartyIndex,
          activeEncounter: resolved.activeEncounter,
          battleField: resolved.battleField,
          battleTowerStreak: resolved.wiped && nextEnc.isTower ? 0 : prev.battleTowerStreak,
          logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
        };
        return { ok: true, state: next, actionLog: logs[0] ?? 'Pokémon đã gục!' };
      }

      const next: PokemonTrainerState = {
        ...prev,
        party,
        activeEncounter: nextEnc,
        battleField: field,
        logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
      };
      return { ok: true, state: next, actionLog: logs[0] ?? 'Hoàn tất lượt đánh.' };
    }

    case 'pve_throw_ball': {
      const enc = prev.activeEncounter;
      if (!enc) {
        return { ok: false, state: prev, actionLog: 'Không có Pokémon hoang dã để bắt.' };
      }
      if (enc.isBoss || enc.isTower || enc.isMirrorPvp) {
        return { ok: false, state: prev, actionLog: 'Không thể dùng Poké Ball trong World Boss, Battle Tower hoặc Mirror PvP!' };
      }
      const levelCap = getTrainerLevelCap(prev);
      const dispatched = getDispatchedUidSet(prev);
      const leadMon = prev.party[prev.activePartyIndex];
      if (!leadMon || leadMon.hp <= 0) {
        return {
          ok: false,
          state: prev,
          actionLog: 'Pokémon hiện tại đã gục! Hãy đổi Pokémon còn HP ra sân trước khi ném bóng.',
        };
      }
      if (leadMon.level > levelCap || dispatched.has(leadMon.uid)) {
        return {
          ok: false,
          state: prev,
          actionLog: 'Pokémon hiện tại không đủ điều kiện chiến đấu! Hãy đổi Pokémon hợp lệ ra sân.',
        };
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
      const catchRes = attemptCatchWildPokemon(enc, action.ballType, rng, {
        battleTurn: prev.battleField?.battleTurn ?? 1,
        caughtDexIds: prev.caughtDexIds,
        nowMs,
      });

      if (catchRes.caught) {
        const caughtMon = encounterToOwned(enc);
        if (action.ballType === 'heal-ball') {
          caughtMon.hp = caughtMon.maxHp;
          caughtMon.status = null;
          caughtMon.statusTurns = 0;
          caughtMon.moves = caughtMon.moves.map((mv) => ({ ...mv, pp: mv.maxPp }));
        }
        const party = [...prev.party];
        const box = [...prev.box];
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
        const shinyTag = caughtMon.isShiny ? ' ★ SHINY!' : '';
        const healNote = action.ballType === 'heal-ball' ? ' [Heal Ball: Hồi đầy HP!]' : '';
        const nextChainCount = prev.shinyChainDexId === caughtMon.dexId ? (prev.shinyChainCount ?? 0) + 1 : 1;
        let nextActiveEncounter: PokemonWildEncounter | null = null;
        let nextBattleField: PokemonBattleFieldState | null = null;
        let packNote = '';
        if (Array.isArray(enc.bossQueue) && enc.bossQueue.length > 0) {
          const [incomingFoe, ...restQueue] = enc.bossQueue;
          const totalTeam = enc.bossPartyTotal ?? 1 + enc.bossQueue.length;
          const nextIdx = (enc.bossPartyIndex ?? 1) + 1;
          const promoted: PokemonWildEncounter = {
            ...incomingFoe!,
            bossQueue: restQueue,
            bossPartyIndex: nextIdx,
            bossPartyTotal: totalTeam,
          };
          const clonedField = cloneBattleField(prev.battleField) ?? createBattleFieldForMatch(leadMon, promoted).field;
          clonedField.enemyStages = createEmptyStages();
          clonedField.enemyProtected = false;
          clonedField.enemyTerastallized = false;
          clonedField.enemyTeraType = null;
          clonedField.battleTurn = (clonedField.battleTurn ?? 1) + 1;
          clonedField.enemyVolatile = createEmptyVolatileState();
          const hazardLogs = applyEntryHazards(
            promoted,
            clonedField.enemySide!,
            clonedField.enemyStages,
            getBattleTypeMultiplier,
          );
          const entryLogs = applyPokemonEntryAbility(
            promoted,
            leadMon,
            clonedField,
            clonedField.playerStages,
          );
          const extraLogs = [...hazardLogs, ...entryLogs];
          nextActiveEncounter = promoted;
          nextBattleField = clonedField;
          packNote = ` — ${promoted.name.toUpperCase()} (Lv.${promoted.level}) trong bầy Ambush lao lên tiếp [${nextIdx}/${totalTeam}]!${extraLogs.length ? ` | ${extraLogs.join(' | ')}` : ''}`;
        } else {
          // Only revert Mega state once the whole wild/pack encounter ends.
          for (let i = 0; i < party.length; i += 1) {
            party[i] = revertMegaEvolution(party[i]!);
          }
        }
        const log = `Bắt thành công ${caughtMon.name.toUpperCase()}${shinyTag} (Lv.${caughtMon.level}) bằng ${ballLabel}! Đã chuyển vào ${dest}.${capNote}${healNote}${packNote}`;
        const next: PokemonTrainerState = {
          ...prev,
          bag: nextBag,
          party,
          box,
          activeEncounter: nextActiveEncounter,
          battleField: nextBattleField,
          caughtDexIds: Array.from(new Set([...prev.caughtDexIds, caughtMon.dexId])),
          shinyChainDexId: caughtMon.dexId,
          shinyChainCount: nextChainCount,
          questBoard: applyQuestIncrement(prev.questBoard, { catch_mon: 1 }, nowMs),
          careerStats: applyCareerDelta(prev.careerStats, {
            totalCaught: 1,
            totalShinyCaught: caughtMon.isShiny ? 1 : 0,
          }),
        };
        return { ok: true, state: pushLogs(next, log), actionLog: log };
      }

      // Wild Pokémon counter-attacks on failed catch
      let party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      let nextActiveIdx = prev.activePartyIndex;
      const activeMon = party[nextActiveIdx];
      let nextEnc: PokemonWildEncounter | null = enc;
      let nextField = cloneBattleField(prev.battleField);
      const turnLogs: string[] = [`Ôi không! ${enc.name.toUpperCase()} đã thoát khỏi ${ballLabel}!`];

      if (activeMon && activeMon.hp > 0 && enc.moves.length > 0) {
        const enemyMove = enc.moves[Math.floor(rng() * enc.moves.length)] ?? enc.moves[0]!;
        const dmgRes = computeBattleDamage(
          enc,
          activeMon,
          enemyMove,
          rng,
          nextField
            ? { weather: nextField.weather, terrain: nextField.terrain, defenderSide: nextField.playerSide }
            : {},
        );
        if (!dmgRes.hit) {
          turnLogs[0] += ` (${enc.name.toUpperCase()} phản công nhưng trượt!)`;
        } else if (dmgRes.damage > 0) {
          activeMon.hp = Math.max(0, activeMon.hp - dmgRes.damage);
          turnLogs[0] += ` (${enc.name.toUpperCase()} phản công gây ${dmgRes.damage} dmg)`;
          if (activeMon.hp <= 0) {
            turnLogs.push(`${activeMon.name.toUpperCase()} đã gục!`);
            const resolved = resolvePlayerFaintInPve({
              party,
              currentPartyIndex: nextActiveIdx,
              enc,
              field: nextField,
              levelCap,
              dispatched,
              logs: turnLogs,
            });
            party = resolved.party;
            nextActiveIdx = resolved.activePartyIndex;
            nextEnc = resolved.activeEncounter;
            nextField = resolved.battleField;
          }
        }
      }
      if (nextField) {
        nextField.battleTurn = (nextField.battleTurn ?? 1) + 1;
      }
      const next: PokemonTrainerState = {
        ...prev,
        bag: nextBag,
        party,
        activePartyIndex: nextActiveIdx,
        activeEncounter: nextEnc,
        battleField: nextField,
        logs: [...turnLogs.reverse(), ...prev.logs].slice(0, 30),
      };
      return { ok: true, state: next, actionLog: turnLogs[0] ?? 'Ném bóng thất bại!' };
    }

    case 'pve_guard': {
      const enc = prev.activeEncounter;
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const playerMon = party[prev.activePartyIndex];
      if (!enc || !playerMon || playerMon.hp <= 0) {
        return { ok: false, state: prev, actionLog: 'Không có trận PvE hợp lệ.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      const dispatched = getDispatchedUidSet(prev);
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
      let nextField = cloneBattleField(prev.battleField);
      const enemyMove = enc.moves[Math.floor(rng() * enc.moves.length)] ?? enc.moves[0];
      if (enemyMove) {
        const isCompetitive = Boolean(enc.isTower || enc.isMirrorPvp);
        const combatGuardMon = isCompetitive ? capPokemonForCompetitiveBattle(playerMon) : playerMon;
        const res = computeBattleDamage(
          {
            ...enc,
            isTerastallized: nextField?.enemyTerastallized,
            teraType: nextField?.enemyTeraType ?? enc.teraType,
          },
          {
            ...combatGuardMon,
            def: Math.round(combatGuardMon.def * 2),
            spd: Math.round(combatGuardMon.spd * 2),
            isTerastallized: nextField?.playerTerastallized,
            teraType: nextField?.playerTeraType ?? combatGuardMon.teraType,
          },
          enemyMove,
          rng,
        );
        if (!res.hit) {
          logs.push(`${enc.name.toUpperCase()} dùng ${enemyMove.name} nhưng trượt!`);
        } else {
          combatGuardMon.hp = Math.max(0, combatGuardMon.hp - res.damage);
          if (isCompetitive) {
            syncCombatSnapshotToTarget(playerMon, combatGuardMon);
          }
          logs.push(`${enc.name.toUpperCase()} dùng ${enemyMove.name} gây ${res.damage} dmg (đã đỡ).`);
        }
      }
      if (nextField) {
        nextField.battleTurn = (nextField.battleTurn ?? 1) + 1;
      }
      let nextActiveIdx = prev.activePartyIndex;
      let nextEnc: PokemonWildEncounter | null = enc;
      let wiped = false;
      let finalParty = party;
      if (playerMon.hp <= 0) {
        logs.push(`${playerMon.name.toUpperCase()} đã gục!`);
        const resolved = resolvePlayerFaintInPve({
          party: finalParty,
          currentPartyIndex: nextActiveIdx,
          enc,
          field: nextField,
          levelCap,
          dispatched,
          logs,
        });
        finalParty = resolved.party;
        nextActiveIdx = resolved.activePartyIndex;
        nextEnc = resolved.activeEncounter;
        nextField = resolved.battleField;
        wiped = resolved.wiped;
      }
      return {
        ok: true,
        state: {
          ...prev,
          party: finalParty,
          activePartyIndex: nextActiveIdx,
          activeEncounter: nextEnc,
          battleField: nextField,
          battleTowerStreak: wiped && enc.isTower ? 0 : prev.battleTowerStreak,
          logs: [...logs.reverse(), ...prev.logs].slice(0, 30),
        },
        actionLog: logs[0] ?? 'Guard thành công.',
      };
    }

    case 'pve_use_item': {
      const enc = prev.activeEncounter;
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const mon = party[prev.activePartyIndex];
      const levelCap = getTrainerLevelCap(prev);
      const dispatched = getDispatchedUidSet(prev);
      const reqSpec = BAG_ITEM_CATALOG[action.itemKey];
      const canCureStatus = Boolean(
        reqSpec?.cureStatus && mon?.status && (reqSpec.cureStatus === 'all' || reqSpec.cureStatus === mon.status),
      );
      if (!enc || !mon || mon.hp <= 0 || (mon.hp >= mon.maxHp && !canCureStatus && !reqSpec?.restorePp)) {
        return { ok: false, state: prev, actionLog: 'Pokémon đã đầy máu hoặc không ở trong trận.' };
      }
      const bag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };
      let healAmount = 0;
      let curedText = '';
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
        if (!spec || (!spec.healHp && !spec.restorePp && !spec.cureStatus)) {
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
        if (spec.cureStatus && mon.status && (spec.cureStatus === 'all' || spec.cureStatus === mon.status)) {
          mon.status = null;
          mon.statusTurns = 0;
          curedText = ' & giải trạng thái';
        }
        label = spec.name;
      }

      mon.hp = Math.min(mon.maxHp, mon.hp + healAmount);
      const logs: string[] = [
        `Dùng ${label} hồi +${healAmount} HP${curedText} cho ${mon.name.toUpperCase()} (${mon.hp}/${mon.maxHp}).`,
      ];

      let nextField = cloneBattleField(prev.battleField);
      const enemyMove = enc.moves[Math.floor(rng() * enc.moves.length)] ?? enc.moves[0];
      if (enemyMove) {
        const isCompetitive = Boolean(enc.isTower || enc.isMirrorPvp);
        const combatItemMon = isCompetitive ? capPokemonForCompetitiveBattle(mon) : mon;
        const res = computeBattleDamage(
          {
            ...enc,
            isTerastallized: nextField?.enemyTerastallized,
            teraType: nextField?.enemyTeraType ?? enc.teraType,
          },
          {
            ...combatItemMon,
            isTerastallized: nextField?.playerTerastallized,
            teraType: nextField?.playerTeraType ?? combatItemMon.teraType,
          },
          enemyMove,
          rng,
        );
        if (!res.hit) {
          logs.push(`${enc.name.toUpperCase()} dùng ${enemyMove.name} nhưng trượt!`);
        } else {
          combatItemMon.hp = Math.max(0, combatItemMon.hp - res.damage);
          if (isCompetitive) {
            syncCombatSnapshotToTarget(mon, combatItemMon);
          }
          logs.push(`${enc.name.toUpperCase()} phản công ${enemyMove.name} gây ${res.damage} dmg!`);
        }
      }
      if (nextField) {
        nextField.battleTurn = (nextField.battleTurn ?? 1) + 1;
      }
      let nextActiveIdx = prev.activePartyIndex;
      let nextEnc: PokemonWildEncounter | null = enc;
      let wiped = false;
      let finalParty = party;
      if (mon.hp <= 0) {
        logs.push(`${mon.name.toUpperCase()} đã gục!`);
        const resolved = resolvePlayerFaintInPve({
          party: finalParty,
          currentPartyIndex: nextActiveIdx,
          enc,
          field: nextField,
          levelCap,
          dispatched,
          logs,
        });
        finalParty = resolved.party;
        nextActiveIdx = resolved.activePartyIndex;
        nextEnc = resolved.activeEncounter;
        nextField = resolved.battleField;
        wiped = resolved.wiped;
      }
      return {
        ok: true,
        state: {
          ...prev,
          bag,
          party: finalParty,
          activePartyIndex: nextActiveIdx,
          activeEncounter: nextEnc,
          battleField: nextField,
          battleTowerStreak: wiped && enc.isTower ? 0 : prev.battleTowerStreak,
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
      const party = prev.party.map((m) => ({ ...m }));
      const outgoing = party[prev.activePartyIndex];
      if (outgoing && outgoing.ability === 'natural-cure') {
        outgoing.status = null;
        outgoing.statusTurns = 0;
      }
      let nextField = prev.battleField
        ? {
            ...prev.battleField,
            playerStages: createEmptyStages(),
            enemyStages: { ...prev.battleField.enemyStages },
            playerSide: prev.battleField.playerSide ? { ...prev.battleField.playerSide } : createEmptySideEffects(),
            enemySide: prev.battleField.enemySide ? { ...prev.battleField.enemySide } : createEmptySideEffects(),
            playerVolatile: createEmptyVolatileState(),
            enemyVolatile: prev.battleField.enemyVolatile
              ? { ...prev.battleField.enemyVolatile }
              : createEmptyVolatileState(),
          }
        : undefined;
      let extraLog = '';
      if (nextField && prev.activeEncounter) {
        const isCompetitive = Boolean(prev.activeEncounter.isTower || prev.activeEncounter.isMirrorPvp);
        const switchInTarget = isCompetitive
          ? capPokemonForCompetitiveBattle(party[action.partyIndex]!)
          : party[action.partyIndex]!;
        const hazardLogs = applyEntryHazards(
          switchInTarget,
          nextField.playerSide!,
          nextField.playerStages,
          getBattleTypeMultiplier,
        );
        const switchIn = createBattleFieldForMatch(switchInTarget, prev.activeEncounter);
        if (switchIn.field.weather !== 'none') {
          nextField.weather = switchIn.field.weather;
          nextField.weatherTurns = 5;
        }
        if (switchIn.field.terrain !== 'none') {
          nextField.terrain = switchIn.field.terrain;
          nextField.terrainTurns = 5;
        }
        if (switchIn.field.enemyStages.atk < 0) {
          nextField.enemyStages.atk = clampStage(nextField.enemyStages.atk + switchIn.field.enemyStages.atk);
        }
        const berryLogs = applyAutoHeldBerry(switchInTarget, nextField.playerVolatile!);
        if (isCompetitive) {
          syncCombatSnapshotToTarget(party[action.partyIndex]!, switchInTarget);
        }
        const notes = [...hazardLogs, ...switchIn.entryLogs.slice(0, 1), ...berryLogs];
        if (notes.length > 0) extraLog = ` | ${notes.join(' | ')}`;
      }
      const log = `Đổi ra ${target.name.toUpperCase()} (Lv.${target.level})!${extraLog}`;
      return {
        ok: true,
        state: pushLogs(
          { ...prev, party, activePartyIndex: action.partyIndex, battleField: nextField ?? prev.battleField },
          log,
        ),
        actionLog: log,
      };
    }

    case 'pve_run': {
      if (!prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Không có trận PvE nào đang diễn ra.' };
      }
      const wasTower = Boolean(prev.activeEncounter.isTower);
      const log = wasTower
        ? `Đã rút lui khỏi Battle Tower (Tầng #${prev.activeEncounter.towerFloor ?? 1}) — chuỗi thắng trở về 0.`
        : `Đã rút lui an toàn khỏi ${prev.activeEncounter.name.toUpperCase()}.`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            party: prev.party.map(revertMegaEvolution),
            activeEncounter: null,
            battleField: null,
            battleTowerStreak: wasTower ? 0 : prev.battleTowerStreak,
          },
          log,
        ),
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
      const healedParty = prev.party.map(revertMegaEvolution).map((m) => ({
        ...m,
        hp: m.maxHp,
        status: null,
        statusTurns: 0,
        moves: m.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
      }));
      const log = 'PokéCenter đã hồi phục 100% HP, PP & giải toàn bộ hiệu ứng bất lợi cho đội hình!';
      return {
        ok: true,
        state: pushLogs({ ...prev, party: healedParty, battleField: null }, log),
        actionLog: log,
      };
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
        const nextRarity = resolvePokemonRarity(matchedBranch.dexId, nextBaseStats);
        const scaled = computeScaledStats(
          nextBaseStats,
          target.level,
          target.nature,
          target.ivs,
          target.evs,
          nextRarity,
        );
        const hpDiff = Math.max(0, scaled.maxHp - target.maxHp);
        party[action.partyIndex] = {
          ...target,
          dexId: matchedBranch.dexId,
          name: matchedBranch.name,
          types: [...matchedBranch.types],
          rarity: nextRarity,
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
      } else if (spec.cureStatus && !spec.healHp) {
        if (!target.status || (spec.cureStatus !== 'all' && target.status !== spec.cureStatus)) {
          return {
            ok: false,
            state: prev,
            actionLog: `${target.name.toUpperCase()} không bị trạng thái phù hợp để dùng ${spec.name}!`,
          };
        }
        target.status = null;
        target.statusTurns = 0;
        log = `Dùng ${spec.name} chữa khỏi trạng thái cho ${target.name.toUpperCase()}!`;
      } else if (spec.resetAllEvs) {
        const curEvs = target.evs ?? createEmptyEvs();
        const evSum = curEvs.hp + curEvs.atk + curEvs.def + curEvs.spa + curEvs.spd + curEvs.spe;
        if (evSum <= 0) {
          return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} chưa có điểm EV nào để tẩy!` };
        }
        target.evs = createEmptyEvs();
        const targetRarity = resolvePokemonRarity(target.dexId, target.baseStats, target.rarity);
        const scaled = computeScaledStats(
          target.baseStats,
          target.level,
          target.nature,
          target.ivs,
          target.evs,
          targetRarity,
        );
        target.maxHp = scaled.maxHp;
        target.hp = target.hp > 0 ? Math.min(scaled.maxHp, target.hp) : 0;
        target.atk = scaled.atk;
        target.def = scaled.def;
        target.spa = scaled.spa;
        target.spd = scaled.spd;
        target.spe = scaled.spe;
        log = `🍡 Dùng ${spec.name} tẩy sạch toàn bộ ${evSum} EV của ${target.name.toUpperCase()} về 0!`;
      } else if (spec.evReduceStat) {
        const statKey = spec.evReduceStat;
        const curEvs: PokemonStatSpread = { ...(target.evs ?? createEmptyEvs()) };
        if (curEvs[statKey] <= 0) {
          return {
            ok: false,
            state: prev,
            actionLog: `EV ${statKey.toUpperCase()} của ${target.name.toUpperCase()} đã ở mức 0!`,
          };
        }
        const amt = spec.evReduceAmount ?? 10;
        const nextVal = Math.max(0, curEvs[statKey] - amt);
        const diff = curEvs[statKey] - nextVal;
        curEvs[statKey] = nextVal;
        target.evs = curEvs;
        const targetRarity = resolvePokemonRarity(target.dexId, target.baseStats, target.rarity);
        const scaled = computeScaledStats(
          target.baseStats,
          target.level,
          target.nature,
          target.ivs,
          curEvs,
          targetRarity,
        );
        target.maxHp = scaled.maxHp;
        target.hp = target.hp > 0 ? Math.min(scaled.maxHp, target.hp) : 0;
        target.atk = scaled.atk;
        target.def = scaled.def;
        target.spa = scaled.spa;
        target.spd = scaled.spd;
        target.spe = scaled.spe;
        log = `🫐 Dùng ${spec.name} giảm -${diff} EV ${statKey.toUpperCase()} của ${target.name.toUpperCase()} (còn ${nextVal} EV)!`;
      } else if (spec.healHp) {
        const cures =
          spec.cureStatus &&
          target.status &&
          (spec.cureStatus === 'all' || target.status === spec.cureStatus);
        if (target.hp <= 0 || (target.hp >= target.maxHp && !cures)) {
          return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} đã đầy máu hoặc đang gục.` };
        }
        target.hp = Math.min(target.maxHp, target.hp + spec.healHp);
        if (cures) {
          target.status = null;
          target.statusTurns = 0;
        }
        log = `Dùng ${spec.name} hồi +${spec.healHp} HP${cures ? ' & giải trạng thái' : ''} cho ${target.name.toUpperCase()} (${target.hp}/${target.maxHp}).`;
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
          const evUpdated = awardEvPoints(target, statKey, 10);
          target.evs = evUpdated.evs;
          const targetRarity = resolvePokemonRarity(
            target.dexId,
            getCanonicalSpeciesBaseStats(target.dexId) ?? target.baseStats,
            target.rarity,
          );
          target.rarity = targetRarity;
          const scaled = computeScaledStats(
            target.baseStats,
            target.level,
            target.nature,
            target.ivs,
            target.evs,
            targetRarity,
          );
          const hpDiff = Math.max(0, scaled.maxHp - target.maxHp);
          target.maxHp = scaled.maxHp;
          target.hp = Math.min(scaled.maxHp, target.hp + hpDiff);
          target.atk = scaled.atk;
          target.def = scaled.def;
          target.spa = scaled.spa;
          target.spd = scaled.spd;
          target.spe = scaled.spe;
          log = `Dùng ${spec.name} tăng +5 Base & +10 EV ${statKey.toUpperCase()} cho ${target.name.toUpperCase()}!`;
        }
      } else if (spec.mintNature) {
        target.nature = spec.mintNature;
        const targetRarity = resolvePokemonRarity(target.dexId, target.baseStats, target.rarity);
        target.rarity = targetRarity;
        const scaled = computeScaledStats(
          target.baseStats,
          target.level,
          target.nature,
          target.ivs,
          target.evs,
          targetRarity,
        );
        const hpDiff = Math.max(0, scaled.maxHp - target.maxHp);
        target.maxHp = scaled.maxHp;
        target.hp = target.hp > 0 ? Math.min(scaled.maxHp, target.hp + hpDiff) : 0;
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
        state: pushLogs(
          {
            ...prev,
            bag: nextBag,
            berryPlots: plots,
            questBoard: applyQuestIncrement(prev.questBoard, { farm_or_hatch: 1 }, nowMs),
          },
          log,
        ),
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
      if (bMon.isFavorite) {
        return {
          ok: false,
          state: prev,
          actionLog: `${bMon.name.toUpperCase()} đang được khóa yêu thích (★ Lock), hãy mở khóa trước khi Release!`,
        };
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
      const nextRarity = resolvePokemonRarity(choice.dexId, nextBaseStats);
      const scaled = computeScaledStats(
        nextBaseStats,
        target.level,
        target.nature,
        target.ivs,
        target.evs,
        nextRarity,
      );
      const hpDiff = Math.max(0, scaled.maxHp - target.maxHp);
      party[action.partyIndex] = {
        ...target,
        dexId: choice.dexId,
        name: choice.name,
        types: [...choice.types],
        rarity: nextRarity,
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

    case 'pve_mega_evolve': {
      if (!prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Chỉ có thể Mega Evolution khi đang trong trận đấu!' };
      }
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const lead = party[prev.activePartyIndex];
      if (!lead || lead.hp <= 0) {
        return { ok: false, state: prev, actionLog: 'Pokémon hiện tại không hợp lệ để Mega Evolution.' };
      }
      const res = applyMegaEvolution(lead);
      if (!res.ok) {
        return { ok: false, state: prev, actionLog: res.log };
      }
      party[prev.activePartyIndex] = res.mon;
      let nextField = prev.battleField
        ? {
            ...prev.battleField,
            playerStages: { ...prev.battleField.playerStages },
            enemyStages: { ...prev.battleField.enemyStages },
          }
        : undefined;
      let entryNote = '';
      if (nextField) {
        const isCompetitive = Boolean(prev.activeEncounter.isTower || prev.activeEncounter.isMirrorPvp);
        const megaField = createBattleFieldForMatch(
          isCompetitive ? capPokemonForCompetitiveBattle(res.mon) : res.mon,
          prev.activeEncounter,
        );
        if (megaField.field.weather !== 'none') {
          nextField.weather = megaField.field.weather;
          nextField.weatherTurns = 5;
        }
        if (megaField.entryLogs.length > 0) entryNote = ` | ${megaField.entryLogs[0]}`;
      }
      const log = `${res.log}${entryNote}`;
      return {
        ok: true,
        state: pushLogs({ ...prev, party, battleField: nextField ?? prev.battleField }, log),
        actionLog: log,
      };
    }

    case 'breed_pokemon': {
      const eggs = [...(prev.eggs ?? [])];
      if (eggs.length >= 6) {
        return { ok: false, state: prev, actionLog: 'Tủ ấp Daycare đã đầy (tối đa 6 Trứng)!' };
      }
      if (action.parentAIndex === action.parentBIndex) {
        return { ok: false, state: prev, actionLog: 'Cần chọn 2 Pokémon khác nhau để lai tạo!' };
      }
      const parentA = prev.party[action.parentAIndex];
      const parentB = prev.party[action.parentBIndex];
      if (!parentA || !parentB) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy bố mẹ trong đội hình.' };
      }
      if (parentA.level < 10 || parentB.level < 10) {
        return { ok: false, state: prev, actionLog: 'Cả hai Pokémon bố mẹ cần đạt tối thiểu Lv.10!' };
      }
      const dispatched = getDispatchedUidSet(prev);
      if (dispatched.has(parentA.uid) || dispatched.has(parentB.uid)) {
        return { ok: false, state: prev, actionLog: 'Pokémon đang đi Dispatch không thể tham gia lai tạo.' };
      }
      const cooldownParts: string[] = [];
      if ((parentA.breedCooldownUntilMs ?? 0) > nowMs) {
        cooldownParts.push(
          `${parentA.name.toUpperCase()} (còn ${formatBreedCooldownRemaining(parentA.breedCooldownUntilMs! - nowMs)})`,
        );
      }
      if ((parentB.breedCooldownUntilMs ?? 0) > nowMs) {
        cooldownParts.push(
          `${parentB.name.toUpperCase()} (còn ${formatBreedCooldownRemaining(parentB.breedCooldownUntilMs! - nowMs)})`,
        );
      }
      if (cooldownParts.length > 0) {
        return {
          ok: false,
          state: prev,
          actionLog: `Pokémon đang hồi cooldown lai tạo (3 ngày): ${cooldownParts.join(', ')}!`,
        };
      }

      // Preserve Parent A base species (if starter preset exists use its base form, otherwise Parent A's stats)
      const basePreset = Object.values(STARTER_PRESETS).find(
        (p) => p.dexId === parentA.dexId || p.nextEvolution?.dexId === parentA.dexId,
      );
      const speciesDexId = basePreset ? basePreset.dexId : parentA.dexId;
      const speciesName = basePreset ? basePreset.name : parentA.name;
      const types = basePreset ? [...basePreset.types] : [...parentA.types];
      const baseStats = basePreset ? { ...basePreset.baseStats } : { ...parentA.baseStats };
      const speciesRarity = resolvePokemonRarity(speciesDexId, baseStats);
      const ivFloor = RARITY_CONFIG[speciesRarity].ivFloor;

      const statKeys: Array<keyof PokemonStatSpread> = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
      const inheritCount =
        parentA.heldItem === 'destiny-knot' || parentB.heldItem === 'destiny-knot' ? 5 : 3;
      const ivs = rollIvsForRarity(speciesRarity, rng);
      const aIvs = parentA.ivs ?? rollRandomIvs(rng);
      const bIvs = parentB.ivs ?? rollRandomIvs(rng);
      const shuffled = [...statKeys].sort(() => rng() - 0.5);
      for (let i = 0; i < inheritCount; i += 1) {
        const k = shuffled[i]!;
        const inherited = rng() < 0.5 ? aIvs[k] : bIvs[k];
        ivs[k] = Math.max(ivFloor, inherited);
      }

      const nature =
        parentA.heldItem === 'everstone' && parentA.nature
          ? parentA.nature
          : parentB.heldItem === 'everstone' && parentB.nature
            ? parentB.nature
            : rollRandomNature(rng);

      const ability =
        parentA.ability && rng() < 0.7 ? parentA.ability : rollAbilityForDex(parentA.dexId, rng);
      const isShiny = rollIsShiny(
        rng,
        getEffectiveShinyRate(prev, undefined, parentA.isShiny || parentB.isShiny ? 1 / 64 : 1 / 128),
      );

      const baseMoves = basePreset
        ? basePreset.moves.slice(0, 2).map((m) => ({ ...m, pp: m.maxPp }))
        : parentA.moves.slice(0, 2).map((m) => ({ ...m, pp: m.maxPp }));
      const eggMovesPool = parentB.moves.filter((m) => !baseMoves.some((bm) => bm.name === m.name));
      const eggMoves: PokemonBattleMove[] = [
        ...baseMoves,
        ...eggMovesPool.slice(0, 4 - baseMoves.length).map((m) => ({ ...m, pp: m.maxPp })),
      ];

      const hasFlameBody = prev.party.some(
        (m) => m.ability === 'flame-body' || m.ability === 'magma-armor',
      );
      const hatchDurationMs = hasFlameBody ? 45_000 : 90_000;
      const egg: PokemonEgg = {
        id: `egg-${speciesDexId}-${Date.now().toString(36)}-${Math.floor(rng() * 1000)}`,
        speciesDexId,
        speciesName,
        types,
        baseStats,
        eggMoves,
        ivs,
        nature,
        ability,
        isShiny,
        createdAtMs: nowMs,
        hatchAtMs: nowMs + hatchDurationMs,
      };
      eggs.push(egg);
      const nextCooldownUntil = nowMs + BREED_PARENT_COOLDOWN_MS;
      const party = prev.party.map((m, i) =>
        i === action.parentAIndex || i === action.parentBIndex
          ? { ...m, breedCooldownUntilMs: nextCooldownUntil }
          : m,
      );
      const log = `🥚 Đã tạo Trứng ${speciesName.toUpperCase()} (${parentA.name.toUpperCase()} x ${parentB.name.toUpperCase()})! Nở sau ${Math.round(hatchDurationMs / 1000)}s (Bố/mẹ nghỉ lai 3 ngày).`;
      return { ok: true, state: pushLogs({ ...prev, party, eggs }, log), actionLog: log };
    }

    case 'hatch_egg': {
      const eggs = [...(prev.eggs ?? [])];
      const idx = eggs.findIndex((e) => e.id === action.eggId);
      if (idx === -1) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Trứng này.' };
      }
      const egg = eggs[idx]!;
      if (nowMs < egg.hatchAtMs) {
        const rem = Math.ceil((egg.hatchAtMs - nowMs) / 1000);
        return { ok: false, state: prev, actionLog: `Trứng chưa sẵn sàng nở (còn ${rem}s)!` };
      }
      const { dayKey, hatchedDexIds, hatchCount, maxPerDay } = getDailyEggHatchStatus(prev, nowMs);
      if (hatchCount >= maxPerDay) {
        return {
          ok: false,
          state: prev,
          actionLog: `Hôm nay bạn đã ấp nở đủ tối đa ${maxPerDay}/${maxPerDay} Pokémon! Hãy quay lại sau 00:00 (UTC+7).`,
        };
      }
      if (hatchedDexIds.includes(egg.speciesDexId)) {
        return {
          ok: false,
          state: prev,
          actionLog: `${egg.speciesName.toUpperCase()} đã được ấp nở hôm nay rồi! Mỗi loài Pokémon chỉ được ấp nở 1 lần/ngày (reset 00:00).`,
        };
      }
      if (prev.yen < EGG_HATCH_COST_YEN) {
        return {
          ok: false,
          state: prev,
          actionLog: `Không đủ tiền ấp nở Trứng! Cần ¥${EGG_HATCH_COST_YEN.toLocaleString('en-US')} (hiện có ¥${prev.yen.toLocaleString('en-US')}).`,
        };
      }
      eggs.splice(idx, 1);

      const level = 5;
      const evs = createEmptyEvs();
      const eggRarity = resolvePokemonRarity(egg.speciesDexId, egg.baseStats);
      const scaled = computeScaledStats(egg.baseStats, level, egg.nature, egg.ivs, evs, eggRarity);
      const preset = Object.values(STARTER_PRESETS).find((p) => p.dexId === egg.speciesDexId);
      const hatched: PokemonOwnedInstance = {
        uid: `hatch-${egg.speciesDexId}-${Date.now().toString(36)}`,
        dexId: egg.speciesDexId,
        name: egg.speciesName,
        types: [...egg.types],
        teraType: rollInitialTeraType(egg.types, rng),
        rarity: eggRarity,
        nature: egg.nature,
        ability: egg.ability,
        ivs: { ...egg.ivs },
        evs,
        isShiny: egg.isShiny,
        status: null,
        statusTurns: 0,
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
        baseStats: { ...egg.baseStats },
        moves: egg.eggMoves.map((m) => ({ ...m })),
        nextEvolution: preset?.nextEvolution ? { ...preset.nextEvolution } : undefined,
        evolutionBranches: preset?.evolutionBranches?.map((b) => ({ ...b })),
      };

      const party = [...prev.party];
      const box = [...prev.box];
      const dest = party.length < 6 ? 'Party' : 'PC Box';
      if (party.length < 6) party.push(hatched);
      else box.push(hatched);

      const shinyNote = hatched.isShiny ? ' ★ SHINY!' : '';
      const ivTotal =
        egg.ivs.hp + egg.ivs.atk + egg.ivs.def + egg.ivs.spa + egg.ivs.spd + egg.ivs.spe;
      const log = `🐣 TRỨNG ĐÃ NỞ! ${hatched.name.toUpperCase()}${shinyNote} (Lv.5, IV: ${ivTotal}/186, Trait: ${formatAbilityName(hatched.ability)}) -> ${dest} (-¥${EGG_HATCH_COST_YEN.toLocaleString('en-US')})!`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            yen: prev.yen - EGG_HATCH_COST_YEN,
            eggs,
            party,
            box,
            caughtDexIds: Array.from(new Set([...prev.caughtDexIds, hatched.dexId])),
            dailyEggHatchDate: dayKey,
            dailyEggHatchCount: hatchCount + 1,
            dailyEggHatchedDexIds: Array.from(new Set([...hatchedDexIds, egg.speciesDexId])),
            questBoard: applyQuestIncrement(prev.questBoard, { farm_or_hatch: 2 }, nowMs),
            careerStats: applyCareerDelta(prev.careerStats, {
              totalEggsHatched: 1,
              totalShinyCaught: hatched.isShiny ? 1 : 0,
            }),
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'discard_egg': {
      const eggs = [...(prev.eggs ?? [])];
      const idx = eggs.findIndex((e) => e.id === action.eggId);
      if (idx === -1) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Trứng này.' };
      }
      const [removed] = eggs.splice(idx, 1);
      const log = `🗑️ Đã bỏ Trứng ${removed!.speciesName.toUpperCase()}.`;
      return { ok: true, state: pushLogs({ ...prev, eggs }, log), actionLog: log };
    }

    case 'start_battle_tower': {
      if (!prev.starterChosen || prev.party.length === 0) {
        return { ok: false, state: prev, actionLog: 'Hãy chọn Starter Pokémon trước khi vào Battle Tower.' };
      }
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Hãy kết thúc trận đấu hiện tại trước khi leo Tháp!' };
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
          actionLog: `Không có Pokémon hợp lệ (<= Lv.${levelCap}, còn HP, không đi Dispatch) để vào Battle Tower!`,
        };
      }
      const curLead = prev.party[prev.activePartyIndex];
      const leadIdx =
        curLead && curLead.hp > 0 && curLead.level <= levelCap && !dispatched.has(curLead.uid)
          ? prev.activePartyIndex
          : compliantAliveIdx;
      const floor = (prev.battleTowerStreak ?? 0) + 1;
      const needsTicket = floor === 1;
      const ticketCount = prev.bag.items?.[TOWER_TICKET_ITEM_KEY] ?? 0;
      if (needsTicket && ticketCount <= 0) {
        return {
          ok: false,
          state: prev,
          actionLog: `Cần 1x Tower Ticket (¥${TOWER_TICKET_PRICE_YEN.toLocaleString('en-US')}) để mở lượt leo Tháp mới từ Tầng 1! Hãy mua vé trong Tab Tháp hoặc PokéMart.`,
        };
      }
      const nextBag = needsTicket
        ? {
            ...prev.bag,
            items: { ...(prev.bag.items ?? {}), [TOWER_TICKET_ITEM_KEY]: ticketCount - 1 },
          }
        : prev.bag;
      const profile = getBattleTowerFloorProfile(floor);
      const encounter = buildBattleTowerEncounter(floor, rng, computeScaledStats);
      const cappedLead = capPokemonForCompetitiveBattle(prev.party[leadIdx]!);
      const capActive = prev.party.some((m) => hasStatAboveCompetitiveCap(m));
      const towerField = createBattleFieldForMatch(cappedLead, encounter);
      const teamLabel = profile.teamSize > 1 ? `${profile.teamSize} Pokémon, ` : '';
      const bossNote = profile.isMajorBoss
        ? ' [APEX BOSS]'
        : profile.isMilestoneBoss
          ? ' [BOSS]'
          : '';
      const capNote = capActive ? ' [Cap 252 EV · Base chuẩn]' : '';
      const ticketNote = needsTicket ? ' | 🎫 -1x Tower Ticket' : '';
      const log = `🗼 BATTLE TOWER — Tầng #${floor} (Tier ${profile.tier}${bossNote}): Đối thủ tung ${encounter.name.toUpperCase()} (${teamLabel}Lv.${encounter.level})!${capNote}${ticketNote}${towerField.entryLogs.length ? ` | ${towerField.entryLogs.join(' | ')}` : ''}`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            bag: nextBag,
            activePartyIndex: leadIdx,
            activeEncounter: encounter,
            battleField: towerField.field,
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'buy_bp_item': {
      const spec = BP_SHOP_CATALOG.find((item) => item.key === action.itemKey);
      if (!spec) {
        return { ok: false, state: prev, actionLog: 'Vật phẩm BP Shop không hợp lệ.' };
      }
      const curBp = prev.battlePoints ?? 0;
      if (spec.isKeyUnlock) {
        const alreadyOwned =
          (spec.key === 'shiny-charm' && prev.hasShinyCharm) ||
          (spec.key === 'exp-charm' && prev.hasExpCharm) ||
          (spec.key === 'amulet-crown' && prev.hasAmuletCrown);
        if (alreadyOwned) {
          return { ok: false, state: prev, actionLog: `Bạn đã sở hữu ${spec.name} rồi!` };
        }
        if (curBp < spec.bpCost) {
          return {
            ok: false,
            state: prev,
            actionLog: `Không đủ Battle Points! Cần ${spec.bpCost} BP (hiện có ${curBp} BP).`,
          };
        }
        const unlockPatch: Partial<PokemonTrainerState> =
          spec.key === 'exp-charm'
            ? { hasExpCharm: true }
            : spec.key === 'amulet-crown'
              ? { hasAmuletCrown: true }
              : { hasShinyCharm: true };
        const log =
          spec.key === 'exp-charm'
            ? `✨ Đổi ${spec.bpCost} BP nhận bảo vật EXP. CHARM (+50% EXP PvE & Battle Tower vĩnh viễn)!`
            : spec.key === 'amulet-crown'
              ? `👑 Đổi ${spec.bpCost} BP nhận bảo vật AMULET CROWN (+35% PokéYen thắng PvE & Battle Tower vĩnh viễn)!`
              : `🔮 Đổi ${spec.bpCost} BP nhận bảo vật SHINY CHARM (3x tỉ lệ Shiny vĩnh viễn)!`;
        return {
          ok: true,
          state: pushLogs({ ...prev, battlePoints: curBp - spec.bpCost, ...unlockPatch }, log),
          actionLog: log,
        };
      }
      const qty = Math.max(1, Math.min(99, Math.floor(action.qty ?? 1)));
      const totalCost = spec.bpCost * qty;
      if (curBp < totalCost) {
        return {
          ok: false,
          state: prev,
          actionLog: `Không đủ Battle Points! Cần ${totalCost} BP (hiện có ${curBp} BP).`,
        };
      }
      const nextBag = {
        ...prev.bag,
        items: { ...(prev.bag.items ?? {}) },
      };
      if (spec.key === 'master-ball') {
        nextBag.masterBall = (nextBag.masterBall ?? 0) + qty;
      } else {
        nextBag.items[spec.key] = (nextBag.items[spec.key] ?? 0) + qty;
      }
      const log = `🏅 Đổi ${totalCost} BP nhận ${qty}x ${spec.name}!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, battlePoints: curBp - totalCost, bag: nextBag }, log),
        actionLog: log,
      };
    }

    case 'use_shiny_prism': {
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Hãy kết thúc trận đấu trước khi dùng Shiny Prism!' };
      }
      const target = prev.party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong đội hình.' };
      }
      if (target.isShiny) {
        return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} đã ở dạng ★ Shiny rồi!` };
      }
      const count = prev.bag.items?.['shiny-prism'] ?? 0;
      if (count <= 0) {
        return { ok: false, state: prev, actionLog: 'Bạn cần 1x Shiny Prism trong Bag/BP Shop!' };
      }
      const nextParty = prev.party.map((m, i) =>
        i === action.partyIndex ? { ...m, isShiny: true } : m,
      );
      const nextItems = { ...(prev.bag.items ?? {}), 'shiny-prism': count - 1 };
      const log = `💎✨ SHINY PRISM! ${target.name.toUpperCase()} chính thức hóa ★ SHINY vĩnh viễn!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, party: nextParty, bag: { ...prev.bag, items: nextItems } }, log),
        actionLog: log,
      };
    }

    case 'hyper_train': {
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Hãy kết thúc trận đấu trước khi Hyper Training!' };
      }
      const target = prev.party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong đội hình.' };
      }
      const isGold = action.stat === 'all';
      const itemKey = isGold ? 'gold-bottle-cap' : 'bottle-cap';
      const count = prev.bag.items?.[itemKey] ?? 0;
      if (count <= 0) {
        return {
          ok: false,
          state: prev,
          actionLog: `Bạn cần 1x ${BAG_ITEM_CATALOG[itemKey]?.name ?? itemKey} trong Bag/BP Shop để Hyper Training!`,
        };
      }
      const curIvs: PokemonStatSpread = {
        hp: target.ivs?.hp ?? 15,
        atk: target.ivs?.atk ?? 15,
        def: target.ivs?.def ?? 15,
        spa: target.ivs?.spa ?? 15,
        spd: target.ivs?.spd ?? 15,
        spe: target.ivs?.spe ?? 15,
      };
      if (isGold) {
        const allMax = (Object.keys(curIvs) as Array<keyof PokemonStatSpread>).every((k) => curIvs[k] >= 31);
        if (allMax) {
          return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} đã đạt 6x 31 IV tối đa!` };
        }
      } else if (curIvs[action.stat as keyof PokemonStatSpread] >= 31) {
        return {
          ok: false,
          state: prev,
          actionLog: `IV ${String(action.stat).toUpperCase()} của ${target.name.toUpperCase()} đã đạt tối đa 31!`,
        };
      }

      const nextIvs: PokemonStatSpread = isGold
        ? { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }
        : { ...curIvs, [action.stat]: 31 };
      const targetRarity = resolvePokemonRarity(target.dexId, target.baseStats, target.rarity);
      const scaled = computeScaledStats(
        target.baseStats,
        target.level,
        target.nature,
        nextIvs,
        target.evs,
        targetRarity,
      );
      const hpDiff = Math.max(0, scaled.maxHp - target.maxHp);
      const party = [...prev.party];
      party[action.partyIndex] = {
        ...target,
        rarity: targetRarity,
        ivs: nextIvs,
        maxHp: scaled.maxHp,
        hp: Math.min(scaled.maxHp, target.hp + hpDiff),
        atk: scaled.atk,
        def: scaled.def,
        spa: scaled.spa,
        spd: scaled.spd,
        spe: scaled.spe,
      };
      const nextBag = {
        ...prev.bag,
        items: { ...(prev.bag.items ?? {}), [itemKey]: count - 1 },
      };
      const labelStat = isGold ? 'toàn bộ 6 IV' : `IV ${String(action.stat).toUpperCase()}`;
      const log = `⚡ HYPER TRAINING! Dùng ${BAG_ITEM_CATALOG[itemKey]?.name ?? itemKey} nâng ${labelStat} của ${target.name.toUpperCase()} lên 31!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, party, bag: nextBag }, log),
        actionLog: log,
      };
    }

    case 'toggle_favorite': {
      const listKey = action.location === 'party' ? 'party' : 'box';
      const arr = [...prev[listKey]];
      const target = arr[action.index];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon để khóa/mở khóa.' };
      }
      const nextFav = !target.isFavorite;
      arr[action.index] = { ...target, isFavorite: nextFav };
      const log = nextFav
        ? `🔒 Đã khóa yêu thích (★ Lock) ${target.name.toUpperCase()}!`
        : `🔓 Đã mở khóa ${target.name.toUpperCase()}.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, [listKey]: arr }, log),
        actionLog: log,
      };
    }

    case 'pve_terastallize': {
      if (!prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Chỉ có thể kích hoạt Terastal khi đang trong trận đấu!' };
      }
      const lead = prev.party[prev.activePartyIndex];
      if (!lead || lead.hp <= 0) {
        return { ok: false, state: prev, actionLog: 'Pokémon hiện tại đã gục, không thể Terastallize.' };
      }
      const rawField = prev.battleField ?? createBattleFieldForMatch(lead, prev.activeEncounter).field;
      if (rawField.playerTerastallized) {
        return { ok: false, state: prev, actionLog: 'Mỗi trận đấu chỉ được kích hoạt Terastal 1 lần!' };
      }
      const orbCount = prev.bag.items?.[TERA_ORB_ITEM_KEY] ?? 0;
      if (orbCount <= 0) {
        return {
          ok: false,
          state: prev,
          actionLog: `Cần 1x Tera Orb trong Bag (mua tại PokéMart ${TERA_ORB_PRICE_YEN.toLocaleString('en-US')} ¥ / BP Shop) để kích hoạt Terastal!`,
        };
      }
      const teraType = lead.teraType ?? lead.types[0] ?? 'normal';
      const nextField: PokemonBattleFieldState = {
        ...rawField,
        playerTerastallized: true,
        playerTeraType: teraType,
      };
      const nextBag = {
        ...prev.bag,
        items: { ...(prev.bag.items ?? {}), [TERA_ORB_ITEM_KEY]: orbCount - 1 },
      };
      const log = `💎 TERASTAL (-1x Tera Orb)! ${lead.name.toUpperCase()} hóa ngọc hệ ${teraType.toUpperCase()} (STAB trùng hệ gốc ×2.0)!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, bag: nextBag, battleField: nextField }, log),
        actionLog: log,
      };
    }

    case 'change_tera_type': {
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Hãy kết thúc trận đấu trước khi đổi Tera Type!' };
      }
      const target = prev.party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong đội hình.' };
      }
      const nextTera = action.teraType.toLowerCase();
      if (!(TERA_TYPES as readonly string[]).includes(nextTera)) {
        return { ok: false, state: prev, actionLog: `Tera Type "${action.teraType}" không hợp lệ.` };
      }
      const count = prev.bag.items?.['tera-prism'] ?? 0;
      if (count <= 0) {
        return { ok: false, state: prev, actionLog: 'Cần 1x Tera Prism (mua tại Mart / BP Shop) để đổi Tera Type!' };
      }
      const curTera = target.teraType ?? target.types[0] ?? 'normal';
      if (curTera === nextTera) {
        return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} đã mang Tera Type ${nextTera.toUpperCase()} rồi!` };
      }
      const party = [...prev.party];
      party[action.partyIndex] = { ...target, teraType: nextTera };
      const nextBag = {
        ...prev.bag,
        items: { ...(prev.bag.items ?? {}), 'tera-prism': count - 1 },
      };
      const log = `💎 TERA PRISM! Tera Type của ${target.name.toUpperCase()} đã đổi từ ${curTera.toUpperCase()} -> ${nextTera.toUpperCase()}!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, party, bag: nextBag }, log),
        actionLog: log,
      };
    }

    case 'rename_pokemon': {
      const listKey = action.boxIndex !== undefined ? 'box' : 'party';
      const idx = action.boxIndex !== undefined ? action.boxIndex : (action.partyIndex ?? -1);
      const arr = [...prev[listKey]];
      const target = arr[idx];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon để đổi tên.' };
      }
      const clean = sanitizePokemonNickname(action.nickname);
      arr[idx] = { ...target, nickname: clean || undefined };
      const log = clean
        ? `✏️ Đã đặt biệt danh "${clean}" cho ${target.name.toUpperCase()}!`
        : `✏️ Đã xóa biệt danh của ${target.name.toUpperCase()}.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, [listKey]: arr }, log),
        actionLog: log,
      };
    }

    case 'reset_pokemon_evs': {
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Hãy kết thúc trận đấu trước khi tẩy EV!' };
      }
      const target = prev.party[action.partyIndex];
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong đội hình.' };
      }
      const count = prev.bag.items?.['fresh-start-mochi'] ?? 0;
      if (count <= 0) {
        return { ok: false, state: prev, actionLog: 'Cần 1x Fresh-Start Mochi trong Bag (mua tại Mart / BP Shop)!' };
      }
      const curEvs = target.evs ?? createEmptyEvs();
      const evSum = curEvs.hp + curEvs.atk + curEvs.def + curEvs.spa + curEvs.spd + curEvs.spe;
      if (evSum <= 0) {
        return { ok: false, state: prev, actionLog: `${target.name.toUpperCase()} chưa có điểm EV nào để tẩy!` };
      }
      const targetRarity = resolvePokemonRarity(target.dexId, target.baseStats, target.rarity);
      const zeroEvs = createEmptyEvs();
      const scaled = computeScaledStats(
        target.baseStats,
        target.level,
        target.nature,
        target.ivs,
        zeroEvs,
        targetRarity,
      );
      const party = [...prev.party];
      party[action.partyIndex] = {
        ...target,
        evs: zeroEvs,
        maxHp: scaled.maxHp,
        hp: target.hp > 0 ? Math.min(scaled.maxHp, target.hp) : 0,
        atk: scaled.atk,
        def: scaled.def,
        spa: scaled.spa,
        spd: scaled.spd,
        spe: scaled.spe,
      };
      const nextBag = {
        ...prev.bag,
        items: { ...(prev.bag.items ?? {}), 'fresh-start-mochi': count - 1 },
      };
      const log = `🍡 Dùng Fresh-Start Mochi tẩy sạch ${evSum} EV của ${target.name.toUpperCase()} về 0!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, party, bag: nextBag }, log),
        actionLog: log,
      };
    }

    case 'activate_radar': {
      const itemKey = action.itemKey === 'shiny-lure' ? 'shiny-lure' : 'poke-radar';
      if (!isZoneUnlocked(prev, action.zoneId)) {
        return { ok: false, state: prev, actionLog: 'Khu vực này chưa mở khóa!' };
      }
      if (!Number.isInteger(action.dexId) || action.dexId < 1 || action.dexId > 1025) {
        return { ok: false, state: prev, actionLog: 'Dex ID mục tiêu không hợp lệ.' };
      }
      const count = prev.bag.items?.[itemKey] ?? 0;
      if (count <= 0) {
        return {
          ok: false,
          state: prev,
          actionLog: `Bạn đã hết ${BAG_ITEM_CATALOG[itemKey]?.name ?? itemKey}! Hãy mua tại PokéMart / BP Shop.`,
        };
      }
      const isLure = itemKey === 'shiny-lure';
      const nextBag = {
        ...prev.bag,
        items: { ...(prev.bag.items ?? {}), [itemKey]: count - 1 },
      };
      const activeRadar = {
        dexId: action.dexId,
        pokemonName: action.pokemonName.toLowerCase(),
        zoneId: action.zoneId,
        remainingUses: isLure ? 15 : 10,
        bonusMult: isLure ? 6 : 8,
        shinyMult: isLure ? 1.5 : 1,
      };
      const log = `📡 Kích hoạt ${BAG_ITEM_CATALOG[itemKey]?.name ?? itemKey}: khóa ${action.pokemonName.toUpperCase()} tại ${action.zoneId} (${activeRadar.remainingUses} lượt, ${activeRadar.bonusMult}x tỉ lệ gặp${isLure ? ', +50% ★ Shiny' : ''})!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, bag: nextBag, activeRadar }, log),
        actionLog: log,
      };
    }

    case 'toggle_qol_setting': {
      const nextQol = { ...(prev.qolSettings ?? {}), [action.key]: Boolean(action.value) };
      const log = `⚙️ Tự động hồi HP sau trận PvE: ${nextQol.autoHealAfterPve ? 'BẬT' : 'TẮT'}.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, qolSettings: nextQol }, log),
        actionLog: log,
      };
    }

    case 'auto_climb_tower': {
      if (!prev.starterChosen || prev.party.length === 0) {
        return { ok: false, state: prev, actionLog: 'Hãy chọn Starter Pokémon trước.' };
      }
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Hãy kết thúc trận đấu hiện tại trước khi Auto-Climb!' };
      }
      const curStreak = prev.battleTowerStreak ?? 0;
      const personalBest = prev.battleTowerBest ?? 0;
      if (curStreak >= personalBest) {
        return {
          ok: false,
          state: prev,
          actionLog: `Chỉ Auto-Climb được các tầng đã vượt qua kỷ lục (F${personalBest}). Hãy tự đánh tầng mới F${curStreak + 1}!`,
        };
      }
      const levelCap = getTrainerLevelCap(prev);
      const dispatched = getDispatchedUidSet(prev);
      let workingParty = prev.party.map((m) => ({
        ...revertMegaEvolution(m),
        moves: m.moves.map((mv) => ({ ...mv })),
      }));
      const firstValidIdx = workingParty.findIndex(
        (m) => m.hp > 0 && m.level <= levelCap && !dispatched.has(m.uid),
      );
      if (firstValidIdx === -1) {
        return {
          ok: false,
          state: prev,
          actionLog: `Không có Pokémon hợp lệ (<= Lv.${levelCap}, còn HP, không Dispatch) để Auto-Climb Tháp!`,
        };
      }

      const maxSweep = Math.min(MAX_AUTO_CLIMB_FLOORS, Math.max(1, Math.floor(action.maxFloors ?? MAX_AUTO_CLIMB_FLOORS)));
      const endFloor = Math.min(personalBest, curStreak + maxSweep);
      const nextBag = {
        ...prev.bag,
        berries: { ...(prev.bag.berries ?? {}) },
        items: { ...(prev.bag.items ?? {}) },
      };

      let ticketSpent = false;
      if (curStreak === 0) {
        const ticketQty = nextBag.items[TOWER_TICKET_ITEM_KEY] ?? 0;
        if (ticketQty <= 0) {
          return {
            ok: false,
            state: prev,
            actionLog: `Cần 1x Tower Ticket (¥${TOWER_TICKET_PRICE_YEN.toLocaleString('en-US')}) để mở lượt Auto-Climb từ F1!`,
          };
        }
        nextBag.items[TOWER_TICKET_ITEM_KEY] = ticketQty - 1;
        ticketSpent = true;
      }

      let nextStreak = curStreak;
      let totalBp = 0;
      let totalYen = 0;
      let totalExp = 0;
      let clearedCount = 0;
      let stoppedByLoss = false;
      const newLootLogs: PokemonTowerLootLogEntry[] = [];

      for (let floor = curStreak + 1; floor <= endFloor; floor += 1) {
        let foe: PokemonWildEncounter | null = buildBattleTowerEncounter(floor, rng, computeScaledStats);
        const simParty = workingParty.map((m) => ({
          ...capPokemonForCompetitiveBattle(m),
          moves: m.moves.map((mv) => ({ ...mv })),
        }));
        let simIdx =
          simParty[prev.activePartyIndex] &&
          simParty[prev.activePartyIndex]!.hp > 0 &&
          simParty[prev.activePartyIndex]!.level <= levelCap &&
          !dispatched.has(simParty[prev.activePartyIndex]!.uid)
            ? prev.activePartyIndex
            : firstValidIdx;
        let safetyTurns = 0;
        let wonFloor = false;

        while (foe && safetyTurns < 60) {
          safetyTurns += 1;
          const pMon = simParty[simIdx];
          if (!pMon || pMon.hp <= 0) {
            const nextAlly = simParty.findIndex(
              (m) => m.hp > 0 && m.level <= levelCap && !dispatched.has(m.uid),
            );
            if (nextAlly === -1) break;
            simIdx = nextAlly;
            continue;
          }

          // Pick player's best damaging move vs current foe
          let pMove = pMon.moves[0]!;
          let bestExp = -1;
          for (const mv of pMon.moves) {
            const sim = computeBattleDamage(pMon, foe, mv, () => 0.5);
            const score = sim.damage * ((mv.accuracy ?? 100) / 100);
            if (score > bestExp) {
              bestExp = score;
              pMove = mv;
            }
          }

          let eMove = foe.moves[0]!;
          let bestEnemy = -1;
          for (const mv of foe.moves) {
            const sim = computeBattleDamage(foe, pMon, mv, () => 0.5);
            const score = sim.damage * ((mv.accuracy ?? 100) / 100);
            if (score > bestEnemy) {
              bestEnemy = score;
              eMove = mv;
            }
          }

          const pSpe = getEffectiveSpeed(pMon, createEmptyStages(), 'none', 'none');
          const eSpe = getEffectiveSpeed(foe, createEmptyStages(), 'none', 'none');
          const pFirst = pSpe >= eSpe;

          const hitFoe = () => {
            if (!foe || pMon.hp <= 0) return;
            const dmg = computeBattleDamage(pMon, foe, pMove, rng);
            if (dmg.hit && dmg.damage > 0) foe.hp = Math.max(0, foe.hp - dmg.damage);
          };
          const hitPlayer = () => {
            if (!foe || foe.hp <= 0 || pMon.hp <= 0) return;
            const dmg = computeBattleDamage(foe, pMon, eMove, rng);
            if (dmg.hit && dmg.damage > 0) pMon.hp = Math.max(0, pMon.hp - dmg.damage);
          };

          if (pFirst) {
            hitFoe();
            hitPlayer();
          } else {
            hitPlayer();
            hitFoe();
          }

          if (foe.hp <= 0) {
            if (foe.bossQueue && foe.bossQueue.length > 0) {
              const queue: PokemonWildEncounter[] = foe.bossQueue;
              const nextMember: PokemonWildEncounter = queue[0]!;
              const restQueue: PokemonWildEncounter[] = queue.slice(1);
              foe = { ...nextMember, bossQueue: restQueue };
            } else {
              wonFloor = true;
              foe = null;
            }
          }
        }

        if (!wonFloor) {
          stoppedByLoss = true;
          nextStreak = 0;
          workingParty = workingParty.map((m) => ({
            ...m,
            hp: m.maxHp,
            status: null,
            statusTurns: 0,
            moves: m.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
          }));
          break;
        }

        // Floor re-clear credit (strictly 1 BP & reduced Yen/EXP & basic supply, preserving First-Clear integrity)
        const floorBp = 1;
        const baseFloorYen = Math.max(300, Math.round(floor * TOWER_FLOOR_BASE_YEN * 0.3));
        const floorYen = prev.hasAmuletCrown ? Math.round(baseFloorYen * 1.35) : baseFloorYen;
        const baseFloorExp = Math.max(300, Math.round(floor * 1_500 * 0.35));
        const floorExp = prev.hasExpCharm ? Math.round(baseFloorExp * 1.5) : baseFloorExp;
        const benchExp = Math.max(200, Math.floor(floorExp * 0.5));
        for (let i = 0; i < workingParty.length; i += 1) {
          const mem = workingParty[i]!;
          const simMem = simParty[i];
          if (i !== simIdx && (!simMem || simMem.hp <= 0)) continue;
          const gained = i === simIdx ? floorExp : benchExp;
          workingParty[i] = grantExpAndLevelUp(mem, gained, levelCap).mon;
        }
        workingParty = workingParty.map((m) => ({
          ...m,
          hp: m.maxHp,
          status: null,
          statusTurns: 0,
          moves: m.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
        }));

        const supplyRoll = rng();
        const dropKey = supplyRoll < 0.5 ? 'sitrus-berry' : supplyRoll < 0.8 ? 'oran-berry' : 'nugget';
        if (dropKey === 'nugget') nextBag.items.nugget = (nextBag.items.nugget ?? 0) + 1;
        else nextBag.berries[dropKey] = (nextBag.berries[dropKey] ?? 0) + 1;

        newLootLogs.unshift({
          floor,
          bp: floorBp,
          yen: floorYen,
          exp: floorExp,
          items: [{ key: dropKey, name: BAG_ITEM_CATALOG[dropKey]?.name ?? dropKey, qty: 1 }],
          isFirstClear: false,
          atMs: nowMs + floor,
        });

        nextStreak = floor;
        clearedCount += 1;
        totalBp += floorBp;
        totalYen += floorYen;
        totalExp += floorExp;
      }

      const nextLootLogs = [...newLootLogs, ...(prev.towerLootLogs ?? [])].slice(0, 50);
      const ticketTag = ticketSpent ? ' (-1x Tower Ticket)' : '';
      const stopTag = stoppedByLoss ? ' — Dừng do gục đội (chuỗi về F0)!' : '';
      const log = `⚡ AUTO-CLIMB THÁP: Vượt ${clearedCount} tầng (F${curStreak + 1}→F${curStreak + clearedCount})${ticketTag}: +${totalBp} BP, +${totalYen.toLocaleString('en-US')} ¥, +${totalExp.toLocaleString('en-US')} EXP${stopTag}`;
      const leadWin = workingParty[firstValidIdx];
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            yen: prev.yen + totalYen,
            bag: nextBag,
            party: workingParty,
            battlePoints: (prev.battlePoints ?? 0) + totalBp,
            battleTowerStreak: nextStreak,
            towerLootLogs: nextLootLogs,
            questBoard:
              clearedCount > 0
                ? applyQuestIncrement(
                    prev.questBoard,
                    { tower_clear: clearedCount, pvp_or_mirror: clearedCount },
                    nowMs,
                  )
                : prev.questBoard,
            careerStats:
              clearedCount > 0
                ? applyCareerDelta(prev.careerStats, {
                    totalTowerClears: clearedCount,
                    leadUid: leadWin?.uid,
                    leadTypes: leadWin?.types,
                    leadWinsDelta: clearedCount,
                  })
                : prev.careerStats,
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'claim_quest_reward': {
      const board = syncQuestBoard(prev.questBoard, nowMs);
      const qIdx = board.items.findIndex((q) => q.id === action.questId);
      if (qIdx === -1) {
        return { ok: false, state: prev, actionLog: 'Không tìm thấy nhiệm vụ này.' };
      }
      const quest = board.items[qIdx]!;
      if (quest.claimed) {
        return { ok: false, state: prev, actionLog: 'Bạn đã nhận thưởng nhiệm vụ này rồi.' };
      }
      if (quest.progress < quest.target) {
        return {
          ok: false,
          state: prev,
          actionLog: `Chưa hoàn thành nhiệm vụ (${quest.progress}/${quest.target}).`,
        };
      }
      const nextItems = board.items.map((it, i) => (i === qIdx ? { ...it, claimed: true } : it));
      const nextBag = applyRewardItemToBag(prev.bag, quest.reward);
      const gainYen = quest.reward.yen ?? 0;
      const gainBp = quest.reward.bp ?? 0;
      const rewardParts: string[] = [];
      if (gainYen > 0) rewardParts.push(`+${gainYen.toLocaleString('en-US')} ¥`);
      if (gainBp > 0) rewardParts.push(`+${gainBp} BP`);
      if (quest.reward.itemKey && quest.reward.itemQty) {
        rewardParts.push(`+${quest.reward.itemQty}x ${quest.reward.itemName ?? quest.reward.itemKey}`);
      }
      const log = `📋 Nhận thưởng Quest "${quest.title}": ${rewardParts.join(', ')}!`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            yen: prev.yen + gainYen,
            battlePoints: (prev.battlePoints ?? 0) + gainBp,
            bag: nextBag,
            questBoard: { ...board, items: nextItems },
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'claim_dex_milestone': {
      const spec = DEX_MILESTONES.find((m) => m.threshold === action.threshold);
      if (!spec) {
        return { ok: false, state: prev, actionLog: 'Mốc Pokédex không hợp lệ.' };
      }
      const claimedList = prev.claimedDexMilestones ?? [];
      if (claimedList.includes(spec.threshold)) {
        return { ok: false, state: prev, actionLog: `Bạn đã nhận mốc Pokédex ${spec.threshold} loài rồi.` };
      }
      if (prev.caughtDexIds.length < spec.threshold) {
        return {
          ok: false,
          state: prev,
          actionLog: `Cần bắt ít nhất ${spec.threshold} loài (hiện có ${prev.caughtDexIds.length}).`,
        };
      }
      const nextBag = applyRewardItemToBag(prev.bag, spec.reward);
      const gainYen = spec.reward.yen ?? 0;
      const gainBp = spec.reward.bp ?? 0;
      const rewardParts: string[] = [];
      if (gainYen > 0) rewardParts.push(`+${gainYen.toLocaleString('en-US')} ¥`);
      if (gainBp > 0) rewardParts.push(`+${gainBp} BP`);
      if (spec.reward.itemKey && spec.reward.itemQty) {
        rewardParts.push(`+${spec.reward.itemQty}x ${spec.reward.itemName ?? spec.reward.itemKey}`);
      }
      const log = `📖 Nhận mốc Pokédex ${spec.threshold} loài (${spec.title}): ${rewardParts.join(', ')}!`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            yen: prev.yen + gainYen,
            battlePoints: (prev.battlePoints ?? 0) + gainBp,
            bag: nextBag,
            claimedDexMilestones: [...claimedList, spec.threshold].sort((a, b) => a - b),
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'start_mirror_pvp': {
      if (!prev.starterChosen || prev.party.length === 0) {
        return { ok: false, state: prev, actionLog: 'Hãy chọn Starter Pokémon trước khi đấu Mirror Arena.' };
      }
      if (prev.activeEncounter) {
        return { ok: false, state: prev, actionLog: 'Hãy kết thúc trận đấu hiện tại trước khi khiêu chiến Mirror Arena.' };
      }
      const levelCap = getTrainerLevelCap(prev);
      const dispatched = getDispatchedUidSet(prev);
      const validIdx = prev.party.findIndex(
        (m) => m.hp > 0 && m.level <= levelCap && !dispatched.has(m.uid),
      );
      if (validIdx === -1) {
        return {
          ok: false,
          state: prev,
          actionLog: `Không có Pokémon hợp lệ (<= Lv.${levelCap}, còn HP, không Dispatch) để đấu Mirror Arena!`,
        };
      }
      const curLead = prev.party[prev.activePartyIndex];
      const leadIdx =
        curLead && curLead.hp > 0 && curLead.level <= levelCap && !dispatched.has(curLead.uid)
          ? prev.activePartyIndex
          : validIdx;
      const oppName = action.targetDisplayName || action.targetUsername || action.targetOwnerId;
      const mirrorEnc = buildMirrorPvpEncounter(
        oppName,
        action.opponentParty ?? [],
        action.targetOwnerId,
        action.targetUsername,
      );
      if (!mirrorEnc) {
        return { ok: false, state: prev, actionLog: 'Đội hình Mirror đối thủ đang trống hoặc không hợp lệ.' };
      }
      const cappedLead = capPokemonForCompetitiveBattle(prev.party[leadIdx]!);
      const capActive =
        prev.party.some((m) => hasStatAboveCompetitiveCap(m)) ||
        (action.opponentParty ?? []).some((m) => hasStatAboveCompetitiveCap(m));
      const capNote = capActive ? ' [Cap 252 EV · Base chuẩn]' : '';
      const fieldInit = createBattleFieldForMatch(cappedLead, mirrorEnc);
      const log = `🤖 Bắt đầu Offline Mirror PvP gặp ${oppName} (${mirrorEnc.bossPartyTotal ?? 1} Pokémon — KHÔNG TÍNH ELO)!${capNote}${fieldInit.entryLogs.length ? ` | ${fieldInit.entryLogs.join(' | ')}` : ''}`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            activePartyIndex: leadIdx,
            activeEncounter: mirrorEnc,
            battleField: fieldInit.field,
          },
          log,
        ),
        actionLog: log,
      };
    }

    case 'claim_pvp_season_reward': {
      const { seasonKey } = getVnSeasonMonthInfo(nowMs);
      if (prev.lastClaimedPvpSeason === seasonKey) {
        return {
          ok: false,
          state: prev,
          actionLog: `Bạn đã nhận thưởng Ranked PvP mùa ${seasonKey} rồi!`,
        };
      }
      const seasonGames = prev.pvpSeasonKey === seasonKey ? (prev.pvpSeasonGames ?? 0) : 0;
      const lifetimeOnline = (prev.careerStats?.pvpOnlineWins ?? prev.pvpWins) + (prev.careerStats?.pvpOnlineLosses ?? prev.pvpLosses);
      if (seasonGames < MIN_PVP_SEASON_GAMES && lifetimeOnline < MIN_PVP_SEASON_GAMES) {
        return {
          ok: false,
          state: prev,
          actionLog: `Cần đánh ít nhất ${MIN_PVP_SEASON_GAMES} trận PvP Online tính ELO trong mùa ${seasonKey} để nhận quà (hiện tại: ${seasonGames}/${MIN_PVP_SEASON_GAMES}).`,
        };
      }
      const peakElo = Math.max(prev.pvpElo ?? 1000, prev.pvpSeasonPeakElo ?? 1000);
      const bundle = getPvpSeasonRewardBundle(peakElo);
      const nextBag = applyRewardItemToBag(prev.bag, bundle);
      const log = `🏆 Nhận thưởng PvP Ranked Season ${seasonKey} [${bundle.tier} · Peak ${peakElo} ELO]: +${bundle.yen.toLocaleString('en-US')} ¥, +${bundle.bp} BP, +${bundle.itemQty}x ${bundle.itemName}!`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            yen: prev.yen + bundle.yen,
            battlePoints: (prev.battlePoints ?? 0) + bundle.bp,
            bag: nextBag,
            pvpSeasonKey: seasonKey,
            lastClaimedPvpSeason: seasonKey,
          },
          log,
        ),
        actionLog: log,
      };
    }
  }
}
