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
  'aether-rift',
  'paradox-trench',
  'eclipse-sanctum',
  'void-horizon',
  'omega-pantheon',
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
 * @brief Computes authoritative capture probability, effective multiplier, and bonus reason for any Poké Ball.
 * @details Mythical targets use a substantially harsher catch floor (`1%`) and uncapped low base catch rate
 *          (honoring `catchRate: 8`, capped at `35%` even with specialty balls) while non-Mythical encounters
 *          preserve `[8%, 95%]` catch bounds. `Master Ball` always guarantees `100%`.
 * @param encounter Target wild encounter (`dexId`, `hp`, `maxHp`, `catchRate`, `rarity`, etc.).
 * @param ballType Bag key or catalog ball identifier.
 * @param context Battle turn, caught Pokédex IDs, and timestamp (`nowMs`).
 * @param fallbackCatalogMult Static multiplier fallback from `BAG_ITEM_CATALOG`.
 * @return `{ probability, pct, mult, reason, isMaster }` for direct engine rolls, suggester, and UI display.
 */
export function computeCatchProbability(
  encounter: Pick<
    PokemonWildEncounter,
    'dexId' | 'types' | 'level' | 'hp' | 'maxHp' | 'catchRate' | 'zoneId' | 'status' | 'baseStats' | 'rarity'
  >,
  ballType: string,
  context: ContextualBallEvalInput = {},
  fallbackCatalogMult: number = 1.0,
): { probability: number; pct: number; mult: number; reason: string; isMaster: boolean } {
  if (ballType === 'masterBall' || ballType === 'master-ball') {
    return {
      probability: 1,
      pct: 100,
      mult: 255,
      reason: 'Bắt chắc chắn 100%',
      isMaster: true,
    };
  }
  const { mult, reason } = computeContextualCatchMultiplier(
    encounter,
    ballType,
    context,
    fallbackCatalogMult,
  );
  const hpFactor = (3 * encounter.maxHp - 2 * encounter.hp) / Math.max(1, 3 * encounter.maxHp);
  const isMythical = encounter.rarity === 'mythical';
  const baseCatch = isMythical
    ? Math.max(3, Math.min(255, encounter.catchRate || 8))
    : Math.max(25, Math.min(255, encounter.catchRate || 120));
  const rawProb = (hpFactor * baseCatch * mult) / 255;
  const minProb = isMythical ? 0.01 : 0.08;
  const maxProb = isMythical ? 0.35 : 0.95;
  const probability = Math.max(minProb, Math.min(maxProb, rawProb));
  return {
    probability,
    pct: Math.round(probability * 100),
    mult,
    reason,
    isMaster: false,
  };
}

/**
 * @brief Descriptor for a Poké Ball currently available in the trainer's bag.
 */
export interface CatchBallOptionInput {
  /** Bag key (`'redBall'`, `'greatBall'`, `'masterBall'`, or catalog key like `'quick-ball'`). */
  key: string;
  /** Localized display name of the ball. */
  name: string;
  /** Quantity currently owned in bag (entries with `<= 0` are ignored). */
  qty: number;
  /** Unit Yen price used to break near-ties in favor of economical balls. */
  buyYen?: number;
  /** Fallback catalog catch multiplier when no dynamic contextual rule applies. */
  fallbackMult?: number;
}

/**
 * @brief Evaluated catch odds for a single owned Poké Ball.
 */
export interface EvaluatedCatchBall {
  key: string;
  name: string;
  pct: number;
  mult: number;
  buyYen: number;
  reason: string;
  isMaster: boolean;
  isSweetSpot: boolean;
}

/**
 * @brief Result returned by `suggestOptimalCatchBalls` to highlight optimal catch balls in battle UI.
 */
export interface CatchBallSuggestion {
  /** Key of the #1 recommended Poké Ball right now (`null` if uncatchable or no balls owned). */
  bestKey: string | null;
  /** All owned Poké Ball keys considered "ngon" to throw right now (blink in UI). */
  blinkingKeys: string[];
  /** Concise Vietnamese guidance explaining the top suggestion (or why to weaken HP first). */
  bannerText: string;
  /** True when chipping enemy HP or inflicting Sleep would meaningfully improve poor catch odds. */
  shouldWeakenFirst: boolean;
  /** Lookup map of evaluated odds and sweet-spot status keyed by ball key. */
  evaluatedByKey: Record<string, EvaluatedCatchBall>;
}

/**
 * @brief Recommends which Poké Ball(s) from the trainer's bag are optimal to throw right now.
 * @details Uses the exact `attemptCatchWildPokemon` probability math and `computeContextualCatchMultiplier`
 *          bonuses (`Quick Ball` Turn 1, `Net Ball` Water/Bug, `Dusk Ball` Night/Cave, `Repeat Ball`, etc.)
 *          while conserving Master Balls and expensive specialty balls when a cheaper ball already hits peak odds.
 * @param encounter Current active wild/boss/tower/mirror encounter (or null).
 * @param ownedBalls Owned Poké Ball options with quantities and shop prices.
 * @param context Current battle turn, caught Dex IDs, and timestamp (`nowMs`).
 * @return `CatchBallSuggestion` listing `bestKey`, `blinkingKeys`, and tactical banner text.
 */
export function suggestOptimalCatchBalls(
  encounter:
    | Pick<
        PokemonWildEncounter,
        'dexId' | 'types' | 'level' | 'hp' | 'maxHp' | 'catchRate' | 'zoneId' | 'status' | 'baseStats' | 'rarity' | 'isShiny' | 'isBoss' | 'isTower' | 'isMirrorPvp'
      >
    | null
    | undefined,
  ownedBalls: CatchBallOptionInput[],
  context: ContextualBallEvalInput = {},
): CatchBallSuggestion {
  if (!encounter || encounter.isBoss || encounter.isTower || encounter.isMirrorPvp) {
    return {
      bestKey: null,
      blinkingKeys: [],
      bannerText: '',
      shouldWeakenFirst: false,
      evaluatedByKey: {},
    };
  }

  const hpRatio = encounter.hp / Math.max(1, encounter.maxHp);

  const evaluated: EvaluatedCatchBall[] = [];
  const evaluatedByKey: Record<string, EvaluatedCatchBall> = {};

  for (const ball of ownedBalls) {
    if (!ball || ball.qty <= 0) continue;
    const evalRes = computeCatchProbability(
      encounter,
      ball.key,
      context,
      ball.fallbackMult ?? 1.0,
    );
    const entry: EvaluatedCatchBall = {
      key: ball.key,
      name: ball.name,
      pct: evalRes.pct,
      mult: evalRes.mult,
      buyYen: evalRes.isMaster ? Number.MAX_SAFE_INTEGER : Math.max(0, ball.buyYen ?? 1000),
      reason: evalRes.reason,
      isMaster: evalRes.isMaster,
      isSweetSpot: false,
    };
    evaluated.push(entry);
    evaluatedByKey[ball.key] = entry;
  }

  if (evaluated.length === 0) {
    return {
      bestKey: null,
      blinkingKeys: [],
      bannerText: 'Hết Poké Ball! Đánh hạ hoặc chạy để mua thêm bóng.',
      shouldWeakenFirst: false,
      evaluatedByKey,
    };
  }

  const regularBalls = evaluated.filter((b) => !b.isMaster);
  const masterBall = evaluated.find((b) => b.isMaster) ?? null;
  const isPreciousTarget = Boolean(
    encounter.isShiny || encounter.rarity === 'mythical' || encounter.rarity === 'legendary',
  );
  const isValuableUncaught =
    isPreciousTarget ||
    encounter.rarity === 'epic' ||
    encounter.rarity === 'rare' ||
    !(context.caughtDexIds ?? []).includes(encounter.dexId);

  if (regularBalls.length === 0) {
    if (masterBall && isValuableUncaught) {
      masterBall.isSweetSpot = true;
      return {
        bestKey: masterBall.key,
        blinkingKeys: [masterBall.key],
        bannerText: `★ Ném ngon: ${masterBall.name} (100% — Hết bóng thường, mục tiêu hiếm!)`,
        shouldWeakenFirst: false,
        evaluatedByKey,
      };
    }
    return {
      bestKey: masterBall?.key ?? null,
      blinkingKeys: [],
      bannerText: masterBall
        ? 'Hết bóng thường! Cân nhắc đánh hạ thay vì tốn Master Ball.'
        : '',
      shouldWeakenFirst: false,
      evaluatedByKey,
    };
  }

  // Sort descending by pct, then higher multiplier, then lower price
  const sortedByPct = [...regularBalls].sort(
    (a, b) => b.pct - a.pct || b.mult - a.mult || a.buyYen - b.buyYen,
  );
  const topRegular = sortedByPct[0]!;

  // If Shiny / Legendary / Mythical has very poor non-Master catch rate (<35%), recommend Master Ball if owned
  if (isPreciousTarget && topRegular.pct < 35 && masterBall) {
    masterBall.isSweetSpot = true;
    const weakenHint =
      hpRatio > 0.35 ? ' (hoặc bào HP <35% trước nếu muốn giữ Master Ball)' : '';
    return {
      bestKey: masterBall.key,
      blinkingKeys: [masterBall.key],
      bannerText: `★ Khuyên dùng ${masterBall.name} (100% — Hàng hiếm, bóng thường cao nhất chỉ ~${topRegular.pct}%${weakenHint})`,
      shouldWeakenFirst: hpRatio > 0.35,
      evaluatedByKey,
    };
  }

  // Sweet-spot selection among regular balls: highlight economical balls hitting >= 45% (within 8% of peak when >= 55%),
  // or active contextual specialty balls (>= 2.5x, e.g. Turn-1 Quick Ball / Dream Ball / Net Ball) reaching >= 25%.
  const hasSweetSpot =
    topRegular.pct >= 45 || (topRegular.pct >= 25 && topRegular.mult >= 2.5);
  const sweetFloor =
    topRegular.pct >= 55
      ? Math.max(55, topRegular.pct - 8)
      : topRegular.pct >= 45
        ? Math.max(45, topRegular.pct - 5)
        : Math.max(25, topRegular.pct - 3);
  const sweetCandidates = hasSweetSpot ? sortedByPct.filter((b) => b.pct >= sweetFloor) : [];

  if (sweetCandidates.length > 0) {
    const economicalOrder = [...sweetCandidates].sort(
      (a, b) => a.buyYen - b.buyYen || b.pct - a.pct || b.mult - a.mult,
    );
    const best = economicalOrder[0]!;
    const blinking = sweetCandidates.filter(
      (b) => b.key === best.key || b.buyYen <= best.buyYen * 2 || (b.mult >= 3.0 && b.pct >= topRegular.pct - 3),
    );
    for (const b of blinking) {
      b.isSweetSpot = true;
    }
    const reasonTag =
      best.mult > 1.0 && best.reason
        ? best.reason
        : best.buyYen <= 250 && best.pct >= 75
          ? 'Tiết kiệm nhất!'
          : `×${best.mult}`;
    return {
      bestKey: best.key,
      blinkingKeys: blinking.map((b) => b.key),
      bannerText: `★ Ném ngon: ${best.name} (~${best.pct}% · ${reasonTag})`,
      shouldWeakenFirst: false,
      evaluatedByKey,
    };
  }

  // Low odds across all regular balls (<30%): point to strongest regular ball but advise weakening HP/Sleep first
  const shouldWeakenFirst = topRegular.pct < 45 && hpRatio > 0.35;
  const shouldBlinkBestLow = topRegular.pct >= 20 && hpRatio <= 0.35;
  if (shouldBlinkBestLow) {
    topRegular.isSweetSpot = true;
  }
  const hpPct = Math.round(hpRatio * 100);
  const bannerText = shouldWeakenFirst
    ? `💡 Địch còn ${hpPct}% HP (${topRegular.name} ~${topRegular.pct}%) — Đánh hạ HP thấp hoặc gây Ngủ để bắt dễ hơn!`
    : `🎯 Bóng tốt nhất hiện tại: ${topRegular.name} (~${topRegular.pct}% · ${topRegular.reason})`;
  return {
    bestKey: topRegular.key,
    blinkingKeys: shouldBlinkBestLow ? [topRegular.key] : [],
    bannerText,
    shouldWeakenFirst,
    evaluatedByKey,
  };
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
