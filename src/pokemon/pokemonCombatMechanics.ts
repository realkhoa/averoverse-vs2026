/**
 * @file src/pokemon/pokemonCombatMechanics.ts
 * @brief Specialized PokéBall capture math, Terastal mechanics, EV reset specs, nickname sanitization, and DPS comparisons.
 */

import type { PokemonBattleMove, PokemonOwnedInstance, PokemonStatSpread, PokemonWildEncounter } from '../../shared/types';

/**
 * @brief All 18 official Pokémon elemental types eligible for Terastallization.
 */
export const TERA_TYPES = [
  'normal',
  'fire',
  'water',
  'electric',
  'grass',
  'ice',
  'fighting',
  'poison',
  'ground',
  'flying',
  'psychic',
  'bug',
  'rock',
  'ghost',
  'dragon',
  'dark',
  'steel',
  'fairy',
] as const;

/**
 * @brief Mapping of EV-reducing berries to the stat whose Effort Values decrease by 10 per berry.
 */
export const EV_REDUCING_BERRIES: Record<string, keyof PokemonStatSpread> = {
  'pomeg-berry': 'hp',
  'kelpsy-berry': 'atk',
  'qualot-berry': 'def',
  'hondew-berry': 'spa',
  'grepa-berry': 'spd',
  'tamato-berry': 'spe',
};

/**
 * @brief Dark, subterranean, or dimensional wild zones qualifying for Dusk Ball bonus at all hours.
 */
export const CAVE_OR_DARK_ZONES = new Set([
  'mt-silver',
  'ultra-space',
  'distortion-abyss',
  'astral-nexus',
  'paldea-crater',
]);

/**
 * @brief Ultra Beast Pokédex IDs receiving Beast Ball's 5x catch multiplier.
 */
export const ULTRA_BEAST_DEX_IDS = new Set([
  793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806,
]);

/**
 * @brief Maximum number of already-cleared Battle Tower floors swept in a single Auto-Climb batch.
 */
export const MAX_AUTO_CLIMB_FLOORS = 10;

/**
 * @brief Bag item key for consumable Tera Orb charges required to activate Terastal in battle.
 */
export const TERA_ORB_ITEM_KEY = 'tera-orb';

/**
 * @brief PokéMart price (in PokéYen) for a single consumable Tera Orb charge.
 */
export const TERA_ORB_PRICE_YEN = 10_000;

/**
 * @brief Additional Phase 1 utility items registered into Mart, Bag, and BP Shop catalogs.
 */
export interface Phase1UtilityItemSpec {
  key: string;
  name: string;
  kind: 'loot' | 'medicine';
  description: string;
  buyYen: number;
  sellYen: number;
  bpCost?: number;
  resetAllEvs?: boolean;
}

export const PHASE1_UTILITY_ITEMS: Phase1UtilityItemSpec[] = [
  {
    key: TERA_ORB_ITEM_KEY,
    name: 'Tera Orb',
    kind: 'loot',
    description: 'Tiêu hao 1x khi kích hoạt 💎 Terastal trong trận PvE hoặc PvP (STAB ×2.0 & đổi hệ phòng thủ).',
    buyYen: TERA_ORB_PRICE_YEN,
    sellYen: 2_500,
    bpCost: 3,
  },
  {
    key: 'poke-radar',
    name: 'Poké Radar',
    kind: 'loot',
    description: 'Khóa 1 loài trong vùng hiện tại: tăng 8x tỉ lệ gặp loài đó trong 10 lượt Explore/Wild (giữ Shiny Chain).',
    buyYen: 15_000,
    sellYen: 5_000,
  },
  {
    key: 'shiny-lure',
    name: 'Shiny Lure',
    kind: 'loot',
    description: 'Radar cao cấp (15 lượt): tăng 6x tỉ lệ gặp loài chọn & nhân thêm 1.5x tỉ lệ ★ Shiny.',
    buyYen: 120_000,
    sellYen: 30_000,
    bpCost: 25,
  },
  {
    key: 'tera-prism',
    name: 'Tera Prism',
    kind: 'loot',
    description: 'Đổi Tera Type của 1 Pokémon trong Party sang bất kỳ hệ nào trong 18 hệ.',
    buyYen: 150_000,
    sellYen: 40_000,
    bpCost: 20,
  },
  {
    key: 'fresh-start-mochi',
    name: 'Fresh-Start Mochi',
    kind: 'medicine',
    description: 'Tẩy sạch toàn bộ 510 EV của 1 Pokémon về 0 để build lại chỉ số chuẩn từ đầu.',
    buyYen: 80_000,
    sellYen: 20_000,
    bpCost: 12,
    resetAllEvs: true,
  },
];

/**
 * @brief Rolls an initial Tera Type for a newly generated/caught Pokémon (95% primary type, 5% rare off-type).
 * @param types Original elemental types of the Pokémon.
 * @param rng Optional deterministic RNG in `[0, 1)`.
 * @return Lowercase Tera Type string.
 */
export function rollInitialTeraType(types: string[], rng: () => number = Math.random): string {
  const primary = types[0] && (TERA_TYPES as readonly string[]).includes(types[0]) ? types[0] : 'normal';
  if (rng() >= 0.05) return primary;
  const pool = TERA_TYPES.filter((t) => !types.includes(t));
  if (pool.length === 0) return primary;
  return pool[Math.floor(rng() * pool.length)] ?? primary;
}

/**
 * @brief Sanitizes a player-supplied Pokémon nickname, trimming whitespace and stripping markup characters.
 * @param raw Raw user nickname input.
 * @return Sanitized nickname up to 18 characters (empty string clears the nickname).
 */
export function sanitizePokemonNickname(raw: string): string {
  return raw
    .replace(/[<>`"'\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
}

/**
 * @brief Optional dynamic battle/trainer context evaluated by specialized PokéBalls.
 */
export interface ContextualBallEvalInput {
  battleTurn?: number;
  caughtDexIds?: number[];
  nowMs?: number;
}

/**
 * @brief Resolves dynamic catch multiplier and descriptive bonus reason for specialized PokéBalls.
 * @param encounter Current wild encounter snapshot.
 * @param ballType Item key or legacy ball identifier (`quick-ball`, `timer-ball`, `dusk-ball`, etc.).
 * @param context Battle turn, trainer Pokédex IDs, and timestamp (for Dusk Ball night check in UTC+7).
 * @param fallbackCatalogMult Static `catchMult` from `BAG_ITEM_CATALOG`.
 * @return Effective multiplier and short explanatory reason.
 */
export function computeContextualCatchMultiplier(
  encounter: Pick<PokemonWildEncounter, 'dexId' | 'types' | 'level' | 'zoneId' | 'status' | 'baseStats'>,
  ballType: string,
  context: ContextualBallEvalInput = {},
  fallbackCatalogMult: number = 1.0,
): { mult: number; reason: string } {
  const turn = Math.max(1, Math.floor(context.battleTurn ?? 1));
  const caught = context.caughtDexIds ?? [];
  const nowMs = context.nowMs ?? Date.now();

  if (ballType === 'masterBall' || ballType === 'master-ball') {
    return { mult: 255, reason: 'Bắt chắc chắn 100%' };
  }
  if (ballType === 'greatBall' || ballType === 'great-ball') {
    return { mult: 1.5, reason: '×1.5 tiêu chuẩn' };
  }
  if (ballType === 'redBall' || ballType === 'poke-ball') {
    return { mult: 1.0, reason: '×1.0 cơ bản' };
  }
  if (ballType === 'ultra-ball') {
    return { mult: 2.0, reason: '×2.0 Ultra Ball' };
  }
  if (ballType === 'quick-ball') {
    return turn <= 1
      ? { mult: 5.0, reason: '×5.0 Quick Ball (Lượt 1!)' }
      : { mult: 1.0, reason: '×1.0 (Hết Lượt 1)' };
  }
  if (ballType === 'timer-ball') {
    const mult = Math.min(4.0, Number((1.0 + (turn - 1) * 0.3).toFixed(2)));
    return { mult, reason: `×${mult} Timer Ball (Lượt ${turn})` };
  }
  if (ballType === 'dusk-ball') {
    const vnHour = new Date(nowMs + 7 * 60 * 60_000).getUTCHours();
    const isNight = vnHour >= 18 || vnHour < 6;
    const isDarkZone = CAVE_OR_DARK_ZONES.has(encounter.zoneId);
    return isNight || isDarkZone
      ? { mult: 3.5, reason: `×3.5 Dusk Ball (${isNight ? 'Ban đêm' : 'Hang/Hố tối'})` }
      : { mult: 1.0, reason: '×1.0 (Ban ngày ngoài sáng)' };
  }
  if (ballType === 'repeat-ball') {
    return caught.includes(encounter.dexId)
      ? { mult: 3.5, reason: '×3.5 Repeat Ball (Đã có trong Dex)' }
      : { mult: 1.0, reason: '×1.0 (Chưa bắt loài này)' };
  }
  if (ballType === 'net-ball') {
    return encounter.types.includes('water') || encounter.types.includes('bug')
      ? { mult: 3.0, reason: '×3.0 Net Ball (Hệ Water/Bug)' }
      : { mult: 1.0, reason: '×1.0 (Không phải Water/Bug)' };
  }
  if (ballType === 'nest-ball') {
    const mult = Math.max(1.0, Number(((41 - Math.min(31, encounter.level)) / 10).toFixed(2)));
    return { mult, reason: `×${mult} Nest Ball (Lv.${encounter.level})` };
  }
  if (ballType === 'fast-ball') {
    return encounter.baseStats.spe >= 100
      ? { mult: 4.0, reason: '×4.0 Fast Ball (SPE gốc ≥ 100)' }
      : { mult: 1.0, reason: '×1.0 (SPE gốc < 100)' };
  }
  if (ballType === 'dream-ball') {
    return encounter.status === 'sleep'
      ? { mult: 4.0, reason: '×4.0 Dream Ball (Đang ngủ)' }
      : { mult: 1.0, reason: '×1.0 (Chưa bị Sleep)' };
  }
  if (ballType === 'beast-ball') {
    const isUltra = ULTRA_BEAST_DEX_IDS.has(encounter.dexId) || encounter.zoneId === 'ultra-space';
    return isUltra
      ? { mult: 5.0, reason: '×5.0 Beast Ball (Ultra Space/Beast!)' }
      : { mult: 0.5, reason: '×0.5 (Không phải Ultra Beast)' };
  }
  return { mult: Math.max(0.5, fallbackCatalogMult), reason: `×${fallbackCatalogMult}` };
}

/**
 * @brief Resolves Terastallization offensive STAB and defensive type override modifiers.
 * @param input Attacker/defender types, Tera activation flags, and effective move type.
 * @return `{ defenderTypes, stabMult, hasStab }` incorporating Adaptive Tera STAB (`2.0x` on matching original+Tera type).
 */
export function resolveTerastalModifiers(input: {
  attackerTypes: string[];
  attackerTerastallized?: boolean;
  attackerTeraType?: string | null;
  attackerAbilityStabMult?: number;
  defenderTypes: string[];
  defenderTerastallized?: boolean;
  defenderTeraType?: string | null;
  effectiveMoveType: string;
}): { defenderTypes: string[]; stabMult: number; hasStab: boolean } {
  const defenderTypes =
    input.defenderTerastallized && input.defenderTeraType
      ? [input.defenderTeraType]
      : input.defenderTypes;

  const matchesOriginal = input.attackerTypes.includes(input.effectiveMoveType);
  const matchesTera = Boolean(
    input.attackerTerastallized &&
      input.attackerTeraType &&
      input.attackerTeraType === input.effectiveMoveType,
  );
  const hasStab = matchesOriginal || matchesTera;

  if (!hasStab) {
    return { defenderTypes, stabMult: 1, hasStab: false };
  }
  const baseStab = input.attackerAbilityStabMult ?? 1.5;
  // Terastallizing into an existing original type upgrades STAB from 1.5x -> 2.0x (or 2.25x with Adaptability)
  if (matchesOriginal && matchesTera) {
    return {
      defenderTypes,
      stabMult: baseStab >= 2.0 ? 2.25 : 2.0,
      hasStab: true,
    };
  }
  return { defenderTypes, stabMult: baseStab, hasStab: true };
}

/**
 * @brief Summary metrics produced for side-by-side Party/Box Pokémon and move DPS comparison.
 */
export interface PokemonComparisonSummary {
  displayName: string;
  level: number;
  bst: number;
  ivTotal: number;
  evTotal: number;
  statTotal: number;
  teraType: string;
  bestMove: PokemonBattleMove | null;
  estimatedDpsPower: number;
}

/**
 * @brief Evaluates comparative stat totals and single-turn offensive DPS score for an owned Pokémon.
 * @param mon Owned Pokémon instance.
 * @return Computed `PokemonComparisonSummary` metrics.
 */
export function summarizePokemonCombatMetrics(mon: PokemonOwnedInstance): PokemonComparisonSummary {
  const bst =
    mon.baseStats.hp +
    mon.baseStats.atk +
    mon.baseStats.def +
    mon.baseStats.spa +
    mon.baseStats.spd +
    mon.baseStats.spe;
  const ivTotal = mon.ivs
    ? mon.ivs.hp + mon.ivs.atk + mon.ivs.def + mon.ivs.spa + mon.ivs.spd + mon.ivs.spe
    : 90;
  const evTotal = mon.evs
    ? mon.evs.hp + mon.evs.atk + mon.evs.def + mon.evs.spa + mon.evs.spd + mon.evs.spe
    : 0;
  const statTotal = mon.maxHp + mon.atk + mon.def + mon.spa + mon.spd + mon.spe;

  let bestMove: PokemonBattleMove | null = null;
  let bestDps = 0;
  for (const mv of mon.moves) {
    if (mv.category === 'status' || !mv.power || mv.power <= 0) continue;
    const offStat = mv.category === 'physical' ? mon.atk : mon.spa;
    const stab = mon.types.includes(mv.type) ? 1.5 : 1.0;
    const acc = (mv.accuracy ?? 100) / 100;
    const score = Math.round(mv.power * stab * acc * (offStat / 100));
    if (score > bestDps) {
      bestDps = score;
      bestMove = mv;
    }
  }

  return {
    displayName: mon.nickname ? `${mon.nickname} (${mon.name})` : mon.name,
    level: mon.level,
    bst,
    ivTotal,
    evTotal,
    statTotal,
    teraType: mon.teraType ?? mon.types[0] ?? 'normal',
    bestMove,
    estimatedDpsPower: bestDps,
  };
}
