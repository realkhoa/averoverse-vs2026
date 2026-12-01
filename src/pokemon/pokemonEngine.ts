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
}

export const MAX_ACTIVE_DISPATCHES = 3;

export const DISPATCH_MISSIONS: DispatchMissionSpec[] = [
  { id: 'patrol-1m', name: 'Route Patrol (1m)', durationMs: 60_000, rewardExp: 35, rewardYen: 150 },
  { id: 'training-5m', name: 'Dojo Sparring (5m)', durationMs: 300_000, rewardExp: 140, rewardYen: 450 },
  { id: 'expedition-15m', name: 'Mt. Silver Expedition (15m)', durationMs: 900_000, rewardExp: 420, rewardYen: 1_200 },
  { id: 'league-30m', name: 'League Simulation (30m)', durationMs: 1_800_000, rewardExp: 950, rewardYen: 2_800 },
];

export const POKEMON_SHOP_PRICES: Record<
  'redBall' | 'greatBall' | 'potion' | 'superPotion' | 'revive',
  number
> = {
  redBall: 200,
  greatBall: 600,
  potion: 300,
  superPotion: 700,
  revive: 1200,
};

export interface BagItemSpec {
  key: string;
  name: string;
  kind: 'medicine' | 'berry' | 'loot';
  description: string;
  sellYen: number;
  healHp?: number;
  restorePp?: number;
  reviveHalf?: boolean;
  levelUp?: boolean;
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
};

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
 * @brief Normalizes a loaded PokemonTrainerState to guarantee all bag and explorer fields exist.
 * @param state Raw PokemonTrainerState from D1 or local cache.
 * @return Normalized PokemonTrainerState.
 */
export function normalizeTrainerState(state: PokemonTrainerState): PokemonTrainerState {
  return {
    ...state,
    spottedWild: Array.isArray(state.spottedWild) ? state.spottedWild : [],
    dispatches: Array.isArray(state.dispatches) ? state.dispatches : [],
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

/**
 * @brief Computes scaled HP and combat stats for a Pokémon at a given level.
 * @param base Base stats from Pokédex.
 * @param level Target level (1..100).
 * @return Scaled HP and combat stats.
 */
export function computeScaledStats(
  base: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number },
  level: number,
): { maxHp: number; atk: number; def: number; spa: number; spd: number; spe: number } {
  const lv = Math.max(1, Math.min(100, Math.floor(level)));
  const scale = (b: number) => Math.max(5, Math.floor(((2 * b + 15) * lv) / 100) + 5);
  const maxHp = Math.max(12, Math.floor(((2 * base.hp + 15) * lv) / 100) + lv + 10);
  return {
    maxHp,
    atk: scale(base.atk),
    def: scale(base.def),
    spa: scale(base.spa),
    spd: scale(base.spd),
    spe: scale(base.spe),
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
export function createStarterInstance(starterId: PokemonStarterId): PokemonOwnedInstance {
  const preset = STARTER_PRESETS[starterId];
  const level = 5;
  const scaled = computeScaledStats(preset.baseStats, level);
  return {
    uid: `starter-${preset.id}-${Date.now().toString(36)}`,
    dexId: preset.dexId,
    name: preset.name,
    types: [...preset.types],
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
  attacker: { level: number; types: string[]; atk: number; spa: number },
  defender: { types: string[]; def: number; spd: number },
  move: PokemonBattleMove,
  rng: () => number = Math.random,
): { hit: boolean; damage: number; effectiveness: number; stab: boolean; critical: boolean } {
  const acc = move.accuracy ?? 100;
  if (rng() * 100 > acc) {
    return { hit: false, damage: 0, effectiveness: 1, stab: false, critical: false };
  }
  if (move.category === 'status' || !move.power || move.power <= 0) {
    return { hit: true, damage: 0, effectiveness: 1, stab: false, critical: false };
  }

  const atkStat = move.category === 'physical' ? attacker.atk : attacker.spa;
  const defStat = Math.max(1, move.category === 'physical' ? defender.def : defender.spd);
  const stab = attacker.types.includes(move.type);
  const effectiveness = getBattleTypeMultiplier(move.type, defender.types);
  if (effectiveness === 0) {
    return { hit: true, damage: 0, effectiveness: 0, stab, critical: false };
  }

  const critical = rng() < 0.0625;
  const randomFactor = 0.85 + rng() * 0.15;
  const baseDamage = (((2 * attacker.level) / 5 + 2) * move.power * (atkStat / defStat)) / 50 + 2;
  const finalDamage = Math.max(
    1,
    Math.floor(baseDamage * (stab ? 1.5 : 1) * effectiveness * (critical ? 1.5 : 1) * randomFactor),
  );
  return { hit: true, damage: finalDamage, effectiveness, stab, critical };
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
  ballType: 'redBall' | 'greatBall' | 'masterBall',
  rng: () => number = Math.random,
): { caught: boolean; probability: number } {
  if (ballType === 'masterBall') {
    return { caught: true, probability: 1 };
  }
  const ballBonus = ballType === 'greatBall' ? 1.5 : 1.0;
  const hpFactor = (3 * encounter.maxHp - 2 * encounter.hp) / Math.max(1, 3 * encounter.maxHp);
  const baseCatch = Math.max(25, Math.min(255, encounter.catchRate || 120));
  const probability = Math.max(0.08, Math.min(0.95, (hpFactor * baseCatch * ballBonus) / 255));
  return { caught: rng() <= probability, probability };
}

/**
 * @brief Grants EXP to a Pokémon, handling level-ups, stat scaling, and automatic evolution.
 * @param mon Owned Pokémon instance.
 * @param gainedExp EXP awarded.
 * @return Updated Pokémon instance and optional event log message.
 */
export function grantExpAndLevelUp(
  mon: PokemonOwnedInstance,
  gainedExp: number,
): { mon: PokemonOwnedInstance; log: string | null } {
  const prevMaxHp = mon.maxHp;
  const prevAtk = mon.atk;
  const prevDef = mon.def;
  const prevSpa = mon.spa;
  const prevSpd = mon.spd;
  const prevSpe = mon.spe;

  let next = { ...mon, exp: mon.exp + Math.max(0, Math.floor(gainedExp)) };
  let leveledUp = false;
  let evolvedFrom: string | null = null;

  while (next.exp >= next.nextLevelExp && next.level < 100) {
    next.exp -= next.nextLevelExp;
    next.level += 1;
    next.nextLevelExp = expForNextLevel(next.level);
    leveledUp = true;

    if (next.nextEvolution && next.level >= next.nextEvolution.minLevel) {
      evolvedFrom = next.name;
      next.dexId = next.nextEvolution.dexId;
      next.name = next.nextEvolution.name;
      next.types = [...next.nextEvolution.types];
      next.baseStats = {
        hp: Math.round(next.baseStats.hp * 1.2),
        atk: Math.round(next.baseStats.atk * 1.2),
        def: Math.round(next.baseStats.def * 1.2),
        spa: Math.round(next.baseStats.spa * 1.2),
        spd: Math.round(next.baseStats.spd * 1.2),
        spe: Math.round(next.baseStats.spe * 1.2),
      };
      next.nextEvolution = undefined;
    }

    const scaled = computeScaledStats(next.baseStats, next.level);
    const hpDiff = Math.max(0, scaled.maxHp - next.maxHp);
    next.maxHp = scaled.maxHp;
    next.hp = Math.min(next.maxHp, next.hp + hpDiff);
    next.atk = scaled.atk;
    next.def = scaled.def;
    next.spa = scaled.spa;
    next.spd = scaled.spd;
    next.spe = scaled.spe;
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

  if (evolvedFrom) {
    return {
      mon: next,
      log: `${evolvedFrom.toUpperCase()} tiến hóa thành ${next.name.toUpperCase()} (Lv.${next.level})!${statDeltaText ? ` [${statDeltaText}]` : ''}`,
    };
  }
  if (leveledUp) {
    return {
      mon: next,
      log: `${next.name.toUpperCase()} lên Lv.${next.level}!${statDeltaText ? ` [${statDeltaText}]` : ''}`,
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
      const starter = createStarterInstance(action.starterId);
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
        const ambusher = candidates[0]!;
        const leadIdx = prev.party[prev.activePartyIndex]?.hp > 0
          ? prev.activePartyIndex
          : prev.party.findIndex((m) => m.hp > 0);
        const log = `[AMBUSH!] ${ambusher.name.toUpperCase()} (Lv.${ambusher.level}) bất ngờ tập kích khi bạn đang Explore!`;
        return {
          ok: true,
          state: pushLogs(
            {
              ...prev,
              activePartyIndex: Math.max(0, leadIdx),
              activeEncounter: ambusher,
              spottedWild: [],
            },
            log,
          ),
          actionLog: log,
        };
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

      // Small exploration EXP (5-12) shared across all alive party members
      const exploreExp = 5 + Math.floor(rng() * 8);
      const nextParty = prev.party.map((member) => {
        if (member.hp <= 0) return member;
        return grantExpAndLevelUp(member, exploreExp).mon;
      });

      const log = `Explore ${action.zoneId}: phát hiện ${candidates.length} Pokémon hoang dã${foundItemText} (+${exploreExp} EXP/team)!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, bag: nextBag, party: nextParty, spottedWild: candidates }, log),
        actionLog: log,
      };
    }

    case 'engage_spotted': {
      if (prev.party.every((m) => m.hp <= 0)) {
        return { ok: false, state: prev, actionLog: 'Đội hình đã kiệt sức! Hãy hồi máu tại PokéCenter trước.' };
      }
      const list = prev.spottedWild ?? [];
      const target = list.find((c) => c.uid === action.uid);
      if (!target) {
        return { ok: false, state: prev, actionLog: 'Pokémon này đã bỏ đi, hãy Explore lại.' };
      }
      const leadIdx = prev.party[prev.activePartyIndex]?.hp > 0
        ? prev.activePartyIndex
        : prev.party.findIndex((m) => m.hp > 0);
      const log = `Khiêu chiến ${target.name.toUpperCase()} (Lv.${target.level})!`;
      return {
        ok: true,
        state: pushLogs(
          {
            ...prev,
            activePartyIndex: Math.max(0, leadIdx),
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
      if (prev.party.every((m) => m.hp <= 0)) {
        return { ok: false, state: prev, actionLog: 'Đội hình đã kiệt sức! Hãy hồi máu tại PokéCenter trước.' };
      }
      const leadIdx = prev.party[prev.activePartyIndex]?.hp > 0
        ? prev.activePartyIndex
        : prev.party.findIndex((m) => m.hp > 0);
      const next: PokemonTrainerState = {
        ...prev,
        activePartyIndex: Math.max(0, leadIdx),
        activeEncounter: action.encounter,
      };
      const log = `Gặp ${action.encounter.name.toUpperCase()} hoang dã (Lv.${action.encounter.level})!`;
      return { ok: true, state: pushLogs(next, log), actionLog: log };
    }

    case 'pve_fight': {
      const enc = prev.activeEncounter;
      const party = prev.party.map((m) => ({ ...m, moves: m.moves.map((mv) => ({ ...mv })) }));
      const playerMon = party[prev.activePartyIndex];
      if (!enc || !playerMon || playerMon.hp <= 0) {
        return { ok: false, state: prev, actionLog: 'Không có trận PvE hợp lệ hoặc Pokémon đã gục.' };
      }
      const move = playerMon.moves[action.moveIndex] ?? playerMon.moves[0];
      if (!move || move.pp <= 0) {
        return { ok: false, state: prev, actionLog: 'Chiêu thức đã hết PP!' };
      }
      move.pp -= 1;

      const logs: string[] = [];
      let nextEnc = { ...enc };
      const playerFirst = playerMon.spe >= nextEnc.spe;

      const executePlayerTurn = () => {
        const res = computeBattleDamage(playerMon, nextEnc, move, rng);
        if (!res.hit) {
          logs.push(`${playerMon.name.toUpperCase()} dùng ${move.name} nhưng trượt!`);
          return;
        }
        nextEnc.hp = Math.max(0, nextEnc.hp - res.damage);
        const effText = res.effectiveness >= 2 ? ' (Siêu hiệu quả!)' : res.effectiveness === 0 ? ' (Vô hiệu!)' : res.effectiveness < 1 ? ' (Giảm sát thương)' : '';
        logs.push(`${playerMon.name.toUpperCase()} dùng ${move.name} gây ${res.damage} dmg${effText}.`);
      };

      const executeEnemyTurn = () => {
        if (nextEnc.hp <= 0 || playerMon.hp <= 0) return;
        const enemyMove = nextEnc.moves[Math.floor(rng() * nextEnc.moves.length)] ?? nextEnc.moves[0];
        if (!enemyMove) return;
        const res = computeBattleDamage(nextEnc, playerMon, enemyMove, rng);
        if (!res.hit) {
          logs.push(`${nextEnc.name.toUpperCase()} dùng ${enemyMove.name} nhưng trượt!`);
          return;
        }
        playerMon.hp = Math.max(0, playerMon.hp - res.damage);
        logs.push(`${nextEnc.name.toUpperCase()} dùng ${enemyMove.name} gây ${res.damage} dmg!`);
      };

      if (playerFirst) {
        executePlayerTurn();
        executeEnemyTurn();
      } else {
        executeEnemyTurn();
        executePlayerTurn();
      }

      if (nextEnc.hp <= 0) {
        const mult = nextEnc.rarity ? RARITY_CONFIG[nextEnc.rarity].rewardMultiplier : 1;
        const gainedExp = Math.max(15, Math.round(nextEnc.level * 12 * mult));
        const benchExp = Math.max(10, Math.floor(gainedExp * 0.5));
        const rewardYen = Math.max(80, Math.round(nextEnc.level * 25 * mult));
        let sharedCount = 0;

        for (let i = 0; i < party.length; i += 1) {
          const member = party[i];
          if (!member) continue;
          if (i !== prev.activePartyIndex && member.hp <= 0) continue;
          const amount = i === prev.activePartyIndex ? gainedExp : benchExp;
          if (i !== prev.activePartyIndex) sharedCount += 1;
          const lvl = grantExpAndLevelUp(member, amount);
          party[i] = lvl.mon;
          if (lvl.log) logs.push(lvl.log);
        }

        const shareText = sharedCount > 0 ? ` (+${benchExp} EXP/đồng đội)` : '';
        logs.push(`Thắng ${nextEnc.name.toUpperCase()}! +${gainedExp} EXP${shareText}, +${rewardYen} ¥.`);
        const next: PokemonTrainerState = {
          ...prev,
          yen: prev.yen + rewardYen,
          party,
          activeEncounter: null,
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
      const count = prev.bag[action.ballType] ?? 0;
      if (count <= 0) {
        return { ok: false, state: prev, actionLog: `Bạn đã hết ${action.ballType}!` };
      }
      const nextBag = { ...prev.bag, [action.ballType]: count - 1 };
      const catchRes = attemptCatchWildPokemon(enc, action.ballType, rng);

      if (catchRes.caught) {
        const caughtMon = encounterToOwned(enc);
        const party = [...prev.party];
        const box = [...prev.box];
        let dest = 'đội hình';
        if (party.length < 6) {
          party.push(caughtMon);
        } else {
          box.push(caughtMon);
          dest = 'PC Box';
        }
        const log = `Bắt thành công ${caughtMon.name.toUpperCase()} (Lv.${caughtMon.level}) bằng ${action.ballType}! Đã chuyển vào ${dest}.`;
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
      const cost = price * qty;
      if (prev.yen < cost) {
        return { ok: false, state: prev, actionLog: `Không đủ PokéYen (cần ${cost.toLocaleString('en-US')} ¥).` };
      }
      const next: PokemonTrainerState = {
        ...prev,
        yen: prev.yen - cost,
        bag: {
          ...prev.bag,
          [action.itemId]: ((prev.bag[action.itemId] as number | undefined) ?? 0) + qty,
        },
      };
      const log = `Đã mua ${qty}x ${action.itemId} (-${cost.toLocaleString('en-US')} ¥).`;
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
      const currentQty =
        spec.kind === 'berry'
          ? bag.berries[spec.key] ?? 0
          : spec.kind === 'loot'
            ? bag.items[spec.key] ?? 0
            : spec.key === 'potion'
              ? bag.potion
              : spec.key === 'superPotion'
                ? bag.superPotion ?? 0
                : bag.revive ?? 0;

      if (currentQty <= 0) {
        return { ok: false, state: prev, actionLog: `Bạn đã hết ${spec.name}!` };
      }

      let log = '';
      if (spec.reviveHalf) {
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
      } else if (spec.levelUp) {
        const lvl = grantExpAndLevelUp(target, target.nextLevelExp - target.exp);
        party[action.partyIndex] = lvl.mon;
        log = lvl.log ?? `Dùng ${spec.name} giúp ${target.name.toUpperCase()} tăng cấp!`;
      } else {
        return { ok: false, state: prev, actionLog: `${spec.name} chỉ có thể bán lấy PokéYen.` };
      }

      if (spec.kind === 'berry') bag.berries[spec.key] = currentQty - 1;
      else if (spec.kind === 'loot') bag.items[spec.key] = currentQty - 1;
      else if (spec.key === 'potion') bag.potion = currentQty - 1;
      else if (spec.key === 'superPotion') bag.superPotion = currentQty - 1;
      else if (spec.key === 'revive') bag.revive = currentQty - 1;

      return { ok: true, state: pushLogs({ ...prev, bag, party }, log), actionLog: log };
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
      const owned =
        spec.kind === 'berry'
          ? bag.berries[spec.key] ?? 0
          : spec.kind === 'loot'
            ? bag.items[spec.key] ?? 0
            : spec.key === 'potion'
              ? bag.potion
              : spec.key === 'superPotion'
                ? bag.superPotion ?? 0
                : bag.revive ?? 0;

      const sellQty = Math.min(qty, owned);
      if (sellQty <= 0) {
        return { ok: false, state: prev, actionLog: `Không có ${spec.name} để bán.` };
      }

      if (spec.kind === 'berry') bag.berries[spec.key] = owned - sellQty;
      else if (spec.kind === 'loot') bag.items[spec.key] = owned - sellQty;
      else if (spec.key === 'potion') bag.potion = owned - sellQty;
      else if (spec.key === 'superPotion') bag.superPotion = owned - sellQty;
      else if (spec.key === 'revive') bag.revive = owned - sellQty;

      const earned = spec.sellYen * sellQty;
      const log = `Đã bán ${sellQty}x ${spec.name} (+${earned.toLocaleString('en-US')} ¥).`;
      return {
        ok: true,
        state: pushLogs({ ...prev, yen: prev.yen + earned, bag }, log),
        actionLog: log,
      };
    }

    case 'set_lead': {
      if (!prev.party[action.partyIndex]) {
        return { ok: false, state: prev, actionLog: 'Vị trí đội hình không hợp lệ.' };
      }
      const log = `Đã đặt ${prev.party[action.partyIndex].name.toUpperCase()} làm Lead.`;
      return {
        ok: true,
        state: pushLogs({ ...prev, activePartyIndex: action.partyIndex }, log),
        actionLog: log,
      };
    }

    case 'swap_party_box': {
      const party = [...prev.party];
      const box = [...prev.box];
      if (action.partyIndex !== undefined && action.boxIndex !== undefined) {
        const pMon = party[action.partyIndex];
        const bMon = box[action.boxIndex];
        if (!pMon || !bMon) {
          return { ok: false, state: prev, actionLog: 'Vị trí Party/Box không hợp lệ.' };
        }
        party[action.partyIndex] = bMon;
        box[action.boxIndex] = pMon;
        const log = `Đã đổi ${pMon.name.toUpperCase()} (Party) <-> ${bMon.name.toUpperCase()} (Box).`;
        return { ok: true, state: pushLogs({ ...prev, party, box }, log), actionLog: log };
      }
      if (action.boxIndex !== undefined && party.length < 6) {
        const bMon = box[action.boxIndex];
        if (!bMon) return { ok: false, state: prev, actionLog: 'Không tìm thấy Pokémon trong Box.' };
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
      const nextBaseStats = {
        hp: Math.round(target.baseStats.hp * 1.2),
        atk: Math.round(target.baseStats.atk * 1.2),
        def: Math.round(target.baseStats.def * 1.2),
        spa: Math.round(target.baseStats.spa * 1.2),
        spd: Math.round(target.baseStats.spd * 1.2),
        spe: Math.round(target.baseStats.spe * 1.2),
      };
      const scaled = computeScaledStats(nextBaseStats, target.level);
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
      };
      const log = `Đã cử ${target.name.toUpperCase()} đi ${mission.name} (+${mission.rewardExp} EXP). Vẫn có thể dùng đi PvE/PvP!`;
      return {
        ok: true,
        state: pushLogs({ ...prev, dispatches: [...currentDispatches, job] }, log),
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

      const party = prev.party.map((m) => ({ ...m }));
      const box = prev.box.map((m) => ({ ...m }));
      let evoLog: string | null = null;
      const pIdx = party.findIndex((m) => m.uid === job.pokemonUid);
      if (pIdx >= 0) {
        const res = grantExpAndLevelUp(party[pIdx]!, job.rewardExp);
        party[pIdx] = res.mon;
        evoLog = res.log;
      } else {
        const bIdx = box.findIndex((m) => m.uid === job.pokemonUid);
        if (bIdx >= 0) {
          const res = grantExpAndLevelUp(box[bIdx]!, job.rewardExp);
          box[bIdx] = res.mon;
          evoLog = res.log;
        }
      }

      const remaining = currentDispatches.filter((d) => d.id !== action.jobId);
      const baseLog = `Nhận thưởng Dispatch ${job.pokemonName.toUpperCase()}: +${job.rewardExp} EXP, +${job.rewardYen.toLocaleString('en-US')} ¥!`;
      const logs = evoLog ? [evoLog, baseLog, ...prev.logs] : [baseLog, ...prev.logs];
      return {
        ok: true,
        state: {
          ...prev,
          yen: prev.yen + job.rewardYen,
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
