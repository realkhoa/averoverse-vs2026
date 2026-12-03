/**
 * @file src/pokemon/pokeArenaTiers.ts
 * @brief Zero-JSON pure TypeScript tiering, fairness rule validators, draft sequencers, and stat normalizers for PokeArena.
 */

import type {
  PokeArenaDraftStep,
  PokeArenaRegulationId,
  PokeArenaRuleConfig,
  PokeArenaSameTierFilter,
  PokeArenaSlotConfig,
  PokeArenaTier,
} from '../../shared/pokeArenaTypes';
import type { PokemonOwnedInstance, PokemonStatSpread } from '../../shared/types';
import {
  isHeldItemEligibleInRegulation,
  isPokemonEligibleInRegulation,
  normalizeArenaHeldItemKey,
  POKEARENA_REGULATIONS,
} from './pokeArenaRegulations';
import {
  computeScaledStats,
  LEGENDARY_DEX_IDS,
  MYTHICAL_DEX_IDS,
} from './pokemonEngine';

/** @brief Minimum Pokédex BST in National Dex (Wishiwashi Solo Form = 175). */
const MIN_POKEDEX_BST = 175;

/** @brief Metadata and threshold labels describing each PokeArena competitive tier. */
export const POKEARENA_TIERS: Readonly<
  Record<
    PokeArenaTier,
    {
      readonly id: PokeArenaTier;
      readonly label: string;
      readonly shortLabel: string;
      readonly rank: number;
      readonly description: string;
    }
  >
> = {
  UBER: {
    id: 'UBER',
    label: 'Uber / Restricted',
    shortLabel: 'UBER',
    rank: 5,
    description: 'Legendary/Mythical (BST >= 580) or BST >= 600',
  },
  OU: {
    id: 'OU',
    label: 'OverUsed',
    shortLabel: 'OU',
    rank: 4,
    description: 'High competitive tier (BST 520-599)',
  },
  UU: {
    id: 'UU',
    label: 'UnderUsed',
    shortLabel: 'UU',
    rank: 3,
    description: 'Balanced mid tier (BST 450-519)',
  },
  NU: {
    id: 'NU',
    label: 'NeverUsed',
    shortLabel: 'NU',
    rank: 2,
    description: 'Lower-BST evolved or standalone Pokémon (BST < 450)',
  },
  LC: {
    id: 'LC',
    label: 'Little Cup',
    shortLabel: 'LC',
    rank: 1,
    description: 'First-stage unevolved Pokémon in an evolutionary family (BST < 450)',
  },
};

/** @brief Ordered list of PokeArena competitive tiers from strongest to lightest. */
export const POKEARENA_TIER_ORDER: readonly PokeArenaTier[] = ['UBER', 'OU', 'UU', 'NU', 'LC'];

/** @brief Curated Slot-Parity mixed-tier presets ensuring symmetric tier structure between both teams. */
export const TIER_SLOT_PRESETS: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly teamSize: 3 | 6;
  readonly slots: Record<PokeArenaTier, number>;
}> = [
  {
    id: 'balanced_6',
    label: 'Balanced Mix (1 UBER · 2 OU · 2 UU · 1 NU)',
    teamSize: 6,
    slots: { UBER: 1, OU: 2, UU: 2, NU: 1, LC: 0 },
  },
  {
    id: 'vgc_restricted_6',
    label: 'Restricted Mix (2 UBER · 2 OU · 2 UU)',
    teamSize: 6,
    slots: { UBER: 2, OU: 2, UU: 2, NU: 0, LC: 0 },
  },
  {
    id: 'all_brackets_6',
    label: 'Every Bracket (1 UBER · 2 OU · 1 UU · 1 NU · 1 LC)',
    teamSize: 6,
    slots: { UBER: 1, OU: 2, UU: 1, NU: 1, LC: 1 },
  },
  {
    id: 'tactical_3',
    label: '3v3 Mix (1 UBER · 1 OU · 1 UU)',
    teamSize: 3,
    slots: { UBER: 1, OU: 1, UU: 1, NU: 0, LC: 0 },
  },
];

/** @brief Standard competitive EV spread presets for one-click Teambuilder tuning. */
export const POKEARENA_EV_PRESETS: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly evs: PokemonStatSpread;
}> = [
  { id: 'phys_sweeper', label: 'Phys Sweeper (252 ATK/SPE)', evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 } },
  { id: 'spec_sweeper', label: 'Spec Sweeper (252 SPA/SPE)', evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 } },
  { id: 'phys_wall', label: 'Phys Tank (252 HP/DEF)', evs: { hp: 252, atk: 0, def: 252, spa: 0, spd: 4, spe: 0 } },
  { id: 'spec_wall', label: 'Spec Tank (252 HP/SPD)', evs: { hp: 252, atk: 0, def: 4, spa: 0, spd: 252, spe: 0 } },
  { id: 'bulky_atk', label: 'Bulky Bruiser (252 HP/ATK)', evs: { hp: 252, atk: 252, def: 4, spa: 0, spd: 0, spe: 0 } },
  { id: 'bulky_spa', label: 'Bulky Mage (252 HP/SPA)', evs: { hp: 252, atk: 0, def: 4, spa: 252, spd: 0, spe: 0 } },
  { id: 'balanced', label: 'Balanced All-Round', evs: { hp: 100, atk: 100, def: 80, spa: 100, spd: 80, spe: 50 } },
];

/** @brief Default official Regulation Set M-D (Pokémon Champions Ranked Battles) fairness configuration. */
export const DEFAULT_POKEARENA_RULES: PokeArenaRuleConfig = {
  regulation: 'reg_m_d',
  teamSize: 6,
  bestOf: 1,
  levelCap: 50,
  tierMode: 'free_open',
  sameTier: 'OU',
  tierSlots: { UBER: 1, OU: 2, UU: 2, NU: 1, LC: 0 },
  bstBudget: 3000,
  seat1Tier: 'UBER',
  seat2Tier: 'UU',
  autoLevelHandicap: true,
  monoType: 'none',
  draftMode: 'blind_preset',
  firstPickPolicy: 'coin_flip',
  bansPerSide: 1,
  allowMirrorPicks: false,
  sharedPoolSize: 18,
  turnTimerSec: POKEARENA_REGULATIONS.reg_m_d.timers.turnTimeSec,
  previewTimerSec: POKEARENA_REGULATIONS.reg_m_d.timers.previewTimeSec,
  playerTimerSec: POKEARENA_REGULATIONS.reg_m_d.timers.playerTimeSec,
  totalTimerSec: POKEARENA_REGULATIONS.reg_m_d.timers.totalTimeSec,
  speciesClause: true,
  itemClause: true,
  sleepClause: false,
  openTeamSheet: true,
  allowMega: true,
  allowTera: false,
};

/**
 * @brief Classifies any National Pokédex species into its PokeArena competitive tier.
 * @param dexId National Pokédex ID (1..1025).
 * @param bst Sum of the species' six base stats.
 * @param isFirstStage Whether the species is the unevolved base stage of a multi-stage evolution chain.
 * @return Assigned {@link PokeArenaTier}.
 */
export function classifyArenaTier(
  dexId: number,
  bst: number,
  isFirstStage: boolean,
): PokeArenaTier {
  const isLegendOrMyth = LEGENDARY_DEX_IDS.has(dexId) || MYTHICAL_DEX_IDS.has(dexId);
  if ((isLegendOrMyth && bst >= 580) || bst >= 600) {
    return 'UBER';
  }
  if (bst >= 520) return 'OU';
  if (bst >= 450) return 'UU';
  if (isFirstStage) return 'LC';
  return 'NU';
}

/**
 * @brief Sanitizes an arbitrary rule config payload to guarantee valid symmetric ranges and team sizes.
 * @param raw Candidate rule config received from UI or WebSocket client.
 * @return Clamped and normalized {@link PokeArenaRuleConfig}.
 */
export function sanitizeRuleConfig(raw: Partial<PokeArenaRuleConfig> | undefined): PokeArenaRuleConfig {
  const regulation: PokeArenaRegulationId = raw?.regulation === 'custom' ? 'custom' : 'reg_m_d';
  const teamSize: 3 | 6 = raw?.teamSize === 3 ? 3 : 6;
  const bestOf: 1 | 3 = raw?.bestOf === 3 ? 3 : 1;
  const levelCap: 50 | 100 = raw?.levelCap === 100 ? 100 : 50;
  const validModes: PokeArenaRuleConfig['tierMode'][] = [
    'same_tier',
    'slot_parity',
    'bst_budget',
    'asymmetric_tier',
    'free_open',
  ];
  const defaultTierMode = regulation === 'reg_m_d' ? 'free_open' : 'same_tier';
  const tierMode = raw?.tierMode && validModes.includes(raw.tierMode) ? raw.tierMode : defaultTierMode;
  const validBrackets: PokeArenaSameTierFilter[] = ['UBER', 'OU', 'UU', 'NU', 'LC', 'STANDARD'];
  const cleanBracket = (b: PokeArenaSameTierFilter | undefined, fallback: PokeArenaSameTierFilter): PokeArenaSameTierFilter =>
    b && validBrackets.includes(b) ? b : fallback;

  const rawSlots = raw?.tierSlots ?? DEFAULT_POKEARENA_RULES.tierSlots;
  const tierSlots: Record<PokeArenaTier, number> = {
    UBER: Math.max(0, Math.min(teamSize, Math.floor(Number(rawSlots.UBER ?? 0)))),
    OU: Math.max(0, Math.min(teamSize, Math.floor(Number(rawSlots.OU ?? 0)))),
    UU: Math.max(0, Math.min(teamSize, Math.floor(Number(rawSlots.UU ?? 0)))),
    NU: Math.max(0, Math.min(teamSize, Math.floor(Number(rawSlots.NU ?? 0)))),
    LC: Math.max(0, Math.min(teamSize, Math.floor(Number(rawSlots.LC ?? 0)))),
  };

  // Auto-normalize tierSlots sum to teamSize when slot_parity is selected
  const slotSum = Object.values(tierSlots).reduce((s, n) => s + n, 0);
  if (slotSum !== teamSize) {
    if (teamSize === 3) {
      tierSlots.UBER = 1;
      tierSlots.OU = 1;
      tierSlots.UU = 1;
      tierSlots.NU = 0;
      tierSlots.LC = 0;
    } else {
      tierSlots.UBER = 1;
      tierSlots.OU = 2;
      tierSlots.UU = 2;
      tierSlots.NU = 1;
      tierSlots.LC = 0;
    }
  }

  const validDrafts: PokeArenaRuleConfig['draftMode'][] = [
    'blind_preset',
    'snake_draft',
    'alternating_draft',
    'shared_random_pool',
  ];
  const draftMode = raw?.draftMode && validDrafts.includes(raw.draftMode) ? raw.draftMode : 'blind_preset';

  const validFirstPick: PokeArenaRuleConfig['firstPickPolicy'][] = [
    'coin_flip',
    'seat1_first',
    'seat2_first',
  ];
  const firstPickPolicy =
    raw?.firstPickPolicy && validFirstPick.includes(raw.firstPickPolicy)
      ? raw.firstPickPolicy
      : 'coin_flip';

  const bansRaw = Number(raw?.bansPerSide ?? 1);
  const bansPerSide: 0 | 1 | 2 | 3 =
    bansRaw <= 0 ? 0 : bansRaw === 1 ? 1 : bansRaw === 2 ? 2 : 3;

  const regTimers = POKEARENA_REGULATIONS[regulation].timers;
  const timerRaw = Number(raw?.turnTimerSec ?? regTimers.turnTimeSec);
  const turnTimerSec: 0 | 30 | 45 | 60 =
    timerRaw === 0 ? 0 : timerRaw <= 30 ? 30 : timerRaw <= 45 ? 45 : 60;

  const previewRaw = Number(raw?.previewTimerSec ?? regTimers.previewTimeSec);
  const previewTimerSec: 0 | 45 | 60 | 90 =
    previewRaw === 0 ? 0 : previewRaw <= 45 ? 45 : previewRaw <= 60 ? 60 : 90;

  const playerRaw = Number(raw?.playerTimerSec ?? regTimers.playerTimeSec);
  const playerTimerSec: 0 | 300 | 420 | 600 =
    playerRaw === 0 ? 0 : playerRaw <= 300 ? 300 : playerRaw <= 420 ? 420 : 600;

  const totalRaw = Number(raw?.totalTimerSec ?? regTimers.totalTimeSec);
  const totalTimerSec: 0 | 900 | 1200 | 1800 =
    totalRaw === 0 ? 0 : totalRaw <= 900 ? 900 : totalRaw <= 1200 ? 1200 : 1800;

  const isRegMd = regulation === 'reg_m_d';

  return {
    regulation,
    teamSize,
    bestOf,
    levelCap,
    tierMode,
    sameTier: cleanBracket(raw?.sameTier, 'OU'),
    tierSlots,
    bstBudget: Math.max(1200, Math.min(4800, Math.round(Number(raw?.bstBudget ?? 3000)))),
    seat1Tier: cleanBracket(raw?.seat1Tier, 'UBER'),
    seat2Tier: cleanBracket(raw?.seat2Tier, 'UU'),
    autoLevelHandicap: raw?.autoLevelHandicap ?? true,
    monoType: typeof raw?.monoType === 'string' && raw.monoType.trim() ? raw.monoType.trim().toLowerCase() : 'none',
    draftMode,
    firstPickPolicy,
    bansPerSide,
    allowMirrorPicks: Boolean(raw?.allowMirrorPicks),
    sharedPoolSize: Math.max(teamSize * 2, Math.min(36, Math.round(Number(raw?.sharedPoolSize ?? 18)))),
    turnTimerSec,
    previewTimerSec,
    playerTimerSec,
    totalTimerSec,
    speciesClause: raw?.speciesClause ?? true,
    itemClause: isRegMd ? true : (raw?.itemClause ?? true),
    sleepClause: raw?.sleepClause ?? (isRegMd ? false : true),
    openTeamSheet: raw?.openTeamSheet ?? true,
    allowMega: isRegMd ? true : (raw?.allowMega ?? true),
    allowTera: isRegMd ? false : (raw?.allowTera ?? true),
  };
}

/**
 * @brief Returns numeric strength score for a tier/bracket filter to calculate handicap gaps.
 * @param bracket Single-tier or STANDARD bracket filter.
 * @return Integer rank `1..5`.
 */
export function getBracketRank(bracket: PokeArenaSameTierFilter): number {
  if (bracket === 'STANDARD') return POKEARENA_TIERS.OU.rank;
  return POKEARENA_TIERS[bracket].rank;
}

/**
 * @brief Computes effective battle level for a given seat, applying fair level compensation under asymmetric tiers.
 * @param rules Active PokeArena ruleset.
 * @param seat Player seat (`1` or `2`).
 * @return Effective battle level in `[50..100]`.
 */
export function computeEffectiveLevelForSeat(rules: PokeArenaRuleConfig, seat: 1 | 2): number {
  if (rules.tierMode !== 'asymmetric_tier' || !rules.autoLevelHandicap) {
    return rules.levelCap;
  }
  const r1 = getBracketRank(rules.seat1Tier);
  const r2 = getBracketRank(rules.seat2Tier);
  if (seat === 1 && r1 < r2) {
    return Math.min(100, rules.levelCap + (r2 - r1) * 8);
  }
  if (seat === 2 && r2 < r1) {
    return Math.min(100, rules.levelCap + (r1 - r2) * 8);
  }
  return rules.levelCap;
}

/**
 * @brief Checks if a Pokémon satisfies a single bracket filter (`UBER`..`LC` or `STANDARD`).
 * @param species Candidate species `{ dexId, tier }`.
 * @param bracket Allowed bracket filter.
 * @return True if eligible.
 */
export function doesSpeciesMatchBracket(
  species: { dexId: number; tier: PokeArenaTier },
  bracket: PokeArenaSameTierFilter,
): boolean {
  if (bracket === 'STANDARD') {
    return !LEGENDARY_DEX_IDS.has(species.dexId) && !MYTHICAL_DEX_IDS.has(species.dexId) && species.tier !== 'UBER';
  }
  return species.tier === bracket;
}

/**
 * @brief Clamps a raw IV spread cleanly to `[0, 31]`.
 * @param ivs Candidate IV spread.
 * @return Sanitized integer IV spread.
 */
export function sanitizeIvSpread(ivs?: Partial<PokemonStatSpread>): PokemonStatSpread {
  const clampIv = (v: unknown) => Math.max(0, Math.min(31, Math.round(Number(v ?? 31))));
  return {
    hp: clampIv(ivs?.hp),
    atk: clampIv(ivs?.atk),
    def: clampIv(ivs?.def),
    spa: clampIv(ivs?.spa),
    spd: clampIv(ivs?.spd),
    spe: clampIv(ivs?.spe),
  };
}

/**
 * @brief Clamps a raw EV spread so every stat stays within `[0, 252]` and cumulative EVs stay within `510`.
 * @param evs Candidate EV spread.
 * @return Sanitized legal EV spread.
 */
export function sanitizeEvSpread(evs?: Partial<PokemonStatSpread>): PokemonStatSpread {
  const keys: Array<keyof PokemonStatSpread> = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
  const out: PokemonStatSpread = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  let remaining = 510;
  for (const k of keys) {
    const req = Math.max(0, Math.min(252, Math.floor(Number(evs?.[k] ?? 0))));
    const alloc = Math.min(req, remaining);
    out[k] = alloc;
    remaining -= alloc;
  }
  return out;
}

/**
 * @brief Sums total allocated EV points across all 6 stats.
 * @param evs EV spread.
 * @return Integer EV total.
 */
export function sumEvs(evs: PokemonStatSpread): number {
  return evs.hp + evs.atk + evs.def + evs.spa + evs.spd + evs.spe;
}

/**
 * @brief Computes expected base stat total (BST) of a Pokédex spread.
 * @param base Six base stats.
 * @return Integer BST sum.
 */
export function sumBaseStats(base: PokemonStatSpread): number {
  return base.hp + base.atk + base.def + base.spa + base.spd + base.spe;
}

/**
 * @brief Builds the ordered Ban + Pick turn schedule ensuring exact symmetry between first and second picker.
 * @details For Snake Draft (`snake_draft` and `shared_random_pool`), first-pick grants 1 initial selection followed
 *          by double-turn responses (`1-2-2-2-2-2-1` for 6v6, `1-2-2-1` for 3v3) to neutralize first-pick advantage.
 * @param rules Active PokeArena rule configuration.
 * @param firstPickSeat Seat (`1` or `2`) holding priority ban/pick order.
 * @return Linearized draft turn schedule (`[]` for `blind_preset`).
 */
export function buildDraftSequence(
  rules: PokeArenaRuleConfig,
  firstPickSeat: 1 | 2,
): PokeArenaDraftStep[] {
  if (rules.draftMode === 'blind_preset') return [];
  const otherSeat: 1 | 2 = firstPickSeat === 1 ? 2 : 1;
  const steps: PokeArenaDraftStep[] = [];
  let idx = 0;

  for (let b = 0; b < rules.bansPerSide; b += 1) {
    steps.push({ stepIndex: idx++, phase: 'ban', seat: firstPickSeat });
    steps.push({ stepIndex: idx++, phase: 'ban', seat: otherSeat });
  }

  let remFirst = rules.teamSize;
  let remOther = rules.teamSize;

  if (rules.draftMode === 'alternating_draft') {
    while (remFirst > 0 || remOther > 0) {
      if (remFirst > 0) {
        steps.push({ stepIndex: idx++, phase: 'pick', seat: firstPickSeat });
        remFirst -= 1;
      }
      if (remOther > 0) {
        steps.push({ stepIndex: idx++, phase: 'pick', seat: otherSeat });
        remOther -= 1;
      }
    }
    return steps;
  }

  // Snake Draft: 1 -> 2 -> 2 -> 2 ...
  if (remFirst > 0) {
    steps.push({ stepIndex: idx++, phase: 'pick', seat: firstPickSeat });
    remFirst -= 1;
  }
  let current: 1 | 2 = otherSeat;
  while (remFirst > 0 || remOther > 0) {
    const count = current === firstPickSeat ? Math.min(2, remFirst) : Math.min(2, remOther);
    for (let c = 0; c < count; c += 1) {
      steps.push({ stepIndex: idx++, phase: 'pick', seat: current });
      if (current === firstPickSeat) remFirst -= 1;
      else remOther -= 1;
    }
    current = current === 1 ? 2 : 1;
  }
  return steps;
}

/**
 * @brief Validates an individual slot's EV/IV/moveset invariants.
 * @param slot Candidate Teambuilder slot.
 * @param label Human-readable slot prefix for error reporting.
 * @return Array of violation strings (empty when valid).
 */
export function validateSlotStatsAndMoves(slot: PokeArenaSlotConfig, label: string): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(slot.dexId) || slot.dexId < 1 || slot.dexId > 1025) {
    errors.push(`${label}: Pokédex ID không hợp lệ.`);
  }
  if (!slot.moves || slot.moves.length === 0 || slot.moves.length > 4) {
    errors.push(`${label} (${slot.name}): phải có 1-4 chiêu.`);
  }
  const evKeys: Array<keyof PokemonStatSpread> = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
  let totalEv = 0;
  for (const k of evKeys) {
    const ivVal = slot.ivs?.[k] ?? 31;
    const evVal = slot.evs?.[k] ?? 0;
    if (ivVal < 0 || ivVal > 31) errors.push(`${label}: IV ${k.toUpperCase()} phải trong khoảng 0..31.`);
    if (evVal < 0 || evVal > 252) errors.push(`${label}: EV ${k.toUpperCase()} phải trong khoảng 0..252.`);
    totalEv += evVal;
  }
  if (totalEv > 510) {
    errors.push(`${label} (${slot.name}): tổng EV (${totalEv}) vượt quá giới hạn 510.`);
  }
  return errors;
}

/**
 * @brief Validates a complete team (`3` or `6` slots) against all fairness rules, tier quotas, BST budgets, and clauses.
 * @param slots Team slots submitted by a seat.
 * @param rules Active fairness configuration.
 * @param seat Seat number (`1` or `2`, used when `tierMode === 'asymmetric_tier'`).
 * @param opponentPickedDexIds Optional opponent species IDs when checking mirror restriction.
 * @param bannedDexIds Optional list of banned Pokédex IDs from Draft Ban phase.
 * @return Validation report `{ valid, errors, totalBst, tierCounts }`.
 */
export function validateArenaTeam(
  slots: readonly PokeArenaSlotConfig[],
  rules: PokeArenaRuleConfig,
  seat: 1 | 2,
  opponentPickedDexIds: readonly number[] = [],
  bannedDexIds: readonly number[] = [],
): {
  valid: boolean;
  errors: string[];
  totalBst: number;
  tierCounts: Record<PokeArenaTier, number>;
} {
  const errors: string[] = [];
  const tierCounts: Record<PokeArenaTier, number> = { UBER: 0, OU: 0, UU: 0, NU: 0, LC: 0 };
  let totalBst = 0;

  if (slots.length !== rules.teamSize) {
    errors.push(`Đội hình cần đúng ${rules.teamSize} Pokémon (hiện có ${slots.length}).`);
  }

  const bannedSet = new Set(bannedDexIds);
  const oppSet = new Set(opponentPickedDexIds);
  const seenSpecies = new Set<number>();
  const seenItems = new Set<string>();
  const typeIntersection = new Set<string>(slots[0]?.types ?? []);

  slots.forEach((slot, idx) => {
    const label = `Slot #${idx + 1}`;
    const bst = slot.bst || sumBaseStats(slot.baseStats);
    const tier = classifyArenaTier(slot.dexId, bst, Boolean(slot.isFirstStage));
    tierCounts[tier] += 1;
    totalBst += bst;

    errors.push(...validateSlotStatsAndMoves(slot, label));

    if (!isPokemonEligibleInRegulation(slot.dexId, rules.regulation)) {
      errors.push(`${slot.name} không nằm trong danh sách Pokémon hợp lệ của ${POKEARENA_REGULATIONS[rules.regulation].shortLabel}.`);
    }
    if (slot.heldItem && !isHeldItemEligibleInRegulation(slot.heldItem, rules.regulation)) {
      errors.push(`Item "${slot.heldItem}" không được phép dùng trong ${POKEARENA_REGULATIONS[rules.regulation].shortLabel}.`);
    }
    if (bannedSet.has(slot.dexId)) {
      errors.push(`${slot.name} đã bị Cấm (Ban) trong trận này.`);
    }
    if (!rules.allowMirrorPicks && rules.draftMode !== 'blind_preset' && oppSet.has(slot.dexId)) {
      errors.push(`${slot.name} đã bị đối thủ chọn trước (luật Unique Draft).`);
    }
    if (rules.speciesClause) {
      if (seenSpecies.has(slot.dexId)) {
        errors.push(`Species Clause: trùng loài ${slot.name}.`);
      }
      seenSpecies.add(slot.dexId);
    }
    if (rules.itemClause && slot.heldItem) {
      const normItem = normalizeArenaHeldItemKey(slot.heldItem);
      if (seenItems.has(normItem)) {
        errors.push(`Item Clause: trùng Held Item "${slot.heldItem}".`);
      }
      seenItems.add(normItem);
    }

    if (rules.monoType !== 'none') {
      if (rules.monoType === 'any_single') {
        for (const t of Array.from(typeIntersection)) {
          if (!slot.types.includes(t)) typeIntersection.delete(t);
        }
      } else if (!slot.types.includes(rules.monoType)) {
        errors.push(`${slot.name} không thuộc hệ Mono-Type ${rules.monoType.toUpperCase()}.`);
      }
    }

    if (rules.tierMode === 'same_tier' && !doesSpeciesMatchBracket({ dexId: slot.dexId, tier }, rules.sameTier)) {
      errors.push(`${slot.name} (${tier}) không thuộc hạng ${rules.sameTier}.`);
    } else if (rules.tierMode === 'asymmetric_tier') {
      const targetBracket = seat === 1 ? rules.seat1Tier : rules.seat2Tier;
      if (!doesSpeciesMatchBracket({ dexId: slot.dexId, tier }, targetBracket)) {
        errors.push(`${slot.name} (${tier}) không thuộc hạng Seat ${seat} (${targetBracket}).`);
      }
    }
  });

  if (rules.monoType === 'any_single' && slots.length > 0 && typeIntersection.size === 0) {
    errors.push('Mono-Type: cả 6 Pokémon phải có chung ít nhất 1 hệ.');
  }

  if (rules.tierMode === 'slot_parity') {
    for (const tier of POKEARENA_TIER_ORDER) {
      if (tierCounts[tier] !== rules.tierSlots[tier]) {
        errors.push(`Slot Parity: cần đúng ${rules.tierSlots[tier]} ${tier} (hiện có ${tierCounts[tier]}).`);
      }
    }
  } else if (rules.tierMode === 'bst_budget' && totalBst > rules.bstBudget) {
    errors.push(`BST Budget: tổng BST (${totalBst}) vượt quá ngân sách ${rules.bstBudget}.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    totalBst,
    tierCounts,
  };
}

/**
 * @brief Validates adding a single Pokémon during incremental Draft Pick steps, checking feasibility of remaining slots.
 * @param candidate Candidate Pokémon build selected by the active picker.
 * @param currentPicks Picks already locked by this seat.
 * @param rules Active fairness configuration.
 * @param seat Active picking seat (`1` or `2`).
 * @param opponentPicks Picks already locked by the opposing seat.
 * @param bannedDexIds List of banned species IDs.
 * @param sharedPoolDexIds Optional legal pool whitelist for `shared_random_pool`.
 * @return `{ ok, reason? }`.
 */
export function validateSingleDraftPick(
  candidate: PokeArenaSlotConfig,
  currentPicks: readonly PokeArenaSlotConfig[],
  rules: PokeArenaRuleConfig,
  seat: 1 | 2,
  opponentPicks: readonly PokeArenaSlotConfig[],
  bannedDexIds: readonly number[],
  sharedPoolDexIds?: ReadonlySet<number>,
): { ok: boolean; reason?: string } {
  if (currentPicks.length >= rules.teamSize) {
    return { ok: false, reason: 'Đội đã đủ số lượng thành viên.' };
  }
  if (!isPokemonEligibleInRegulation(candidate.dexId, rules.regulation)) {
    return {
      ok: false,
      reason: `${candidate.name} không thuộc Eligible Pokémon của ${POKEARENA_REGULATIONS[rules.regulation].shortLabel}.`,
    };
  }
  if (candidate.heldItem && !isHeldItemEligibleInRegulation(candidate.heldItem, rules.regulation)) {
    return {
      ok: false,
      reason: `Held Item "${candidate.heldItem}" không hợp lệ trong ${POKEARENA_REGULATIONS[rules.regulation].shortLabel}.`,
    };
  }
  if (bannedDexIds.includes(candidate.dexId)) {
    return { ok: false, reason: `${candidate.name} đã bị Ban.` };
  }
  if (sharedPoolDexIds && !sharedPoolDexIds.has(candidate.dexId)) {
    return { ok: false, reason: `${candidate.name} không nằm trong Shared Pool trận này.` };
  }
  if (!rules.allowMirrorPicks && opponentPicks.some((p) => p.dexId === candidate.dexId)) {
    return { ok: false, reason: `${candidate.name} đã được đối thủ chọn (Unique Draft).` };
  }
  if (rules.speciesClause && currentPicks.some((p) => p.dexId === candidate.dexId)) {
    return { ok: false, reason: `Species Clause: không được chọn trùng ${candidate.name}.` };
  }
  const candNormItem = candidate.heldItem ? normalizeArenaHeldItemKey(candidate.heldItem) : '';
  if (
    rules.itemClause &&
    candNormItem &&
    currentPicks.some((p) => p.heldItem && normalizeArenaHeldItemKey(p.heldItem) === candNormItem)
  ) {
    return { ok: false, reason: `Item Clause: trùng item ${candidate.heldItem}.` };
  }

  if (rules.monoType !== 'none') {
    if (rules.monoType === 'any_single') {
      if (currentPicks.length > 0) {
        const sharedTypes = currentPicks[0]!.types.filter((t) =>
          currentPicks.every((p) => p.types.includes(t)),
        );
        if (!candidate.types.some((t) => sharedTypes.includes(t))) {
          return {
            ok: false,
            reason: `Mono-Type: phải chọn hệ chung với đồng đội (${sharedTypes.join('/').toUpperCase()}).`,
          };
        }
      }
    } else if (!candidate.types.includes(rules.monoType)) {
      return { ok: false, reason: `Mono-Type: chỉ cho phép hệ ${rules.monoType.toUpperCase()}.` };
    }
  }

  const candBst = candidate.bst || sumBaseStats(candidate.baseStats);
  const candTier = classifyArenaTier(candidate.dexId, candBst, Boolean(candidate.isFirstStage));

  if (rules.tierMode === 'same_tier' && !doesSpeciesMatchBracket({ dexId: candidate.dexId, tier: candTier }, rules.sameTier)) {
    return { ok: false, reason: `${candidate.name} (${candTier}) không thuộc hạng ${rules.sameTier}.` };
  }
  if (rules.tierMode === 'asymmetric_tier') {
    const seatBracket = seat === 1 ? rules.seat1Tier : rules.seat2Tier;
    if (!doesSpeciesMatchBracket({ dexId: candidate.dexId, tier: candTier }, seatBracket)) {
      return { ok: false, reason: `${candidate.name} (${candTier}) không thuộc hạng Seat ${seat} (${seatBracket}).` };
    }
  }
  if (rules.tierMode === 'slot_parity') {
    const usedTierCount = currentPicks.filter(
      (p) => classifyArenaTier(p.dexId, p.bst || sumBaseStats(p.baseStats), Boolean(p.isFirstStage)) === candTier,
    ).length;
    if (usedTierCount >= rules.tierSlots[candTier]) {
      return {
        ok: false,
        reason: `Đã đủ quota slot hạng ${candTier} (${usedTierCount}/${rules.tierSlots[candTier]}).`,
      };
    }
  }
  if (rules.tierMode === 'bst_budget') {
    const spent = currentPicks.reduce((s, p) => s + (p.bst || sumBaseStats(p.baseStats)), 0);
    const remainingSlotsAfter = Math.max(0, rules.teamSize - currentPicks.length - 1);
    const minReserved = remainingSlotsAfter * MIN_POKEDEX_BST;
    if (spent + candBst + minReserved > rules.bstBudget) {
      return {
        ok: false,
        reason: `Vượt ngân sách BST (${spent + candBst} + dự phòng ${minReserved} > ${rules.bstBudget}).`,
      };
    }
  }

  const statErrs = validateSlotStatsAndMoves(candidate, candidate.name);
  if (statErrs.length > 0) {
    return { ok: false, reason: statErrs[0] };
  }

  return { ok: true };
}

/**
 * @brief Converts a Teambuilder {@link PokeArenaSlotConfig} into a 100%-fair combat {@link PokemonOwnedInstance}.
 * @details Uses flat IV/EV math via `computeScaledStats` without PvE rarity multipliers so equal Pokémon always tie on stats.
 * @param slot Configured slot build.
 * @param level Standardized battle level (`50` or `100`, or handicap-adjusted level).
 * @param uidOverride Optional deterministic UID assigned for the battle instance.
 * @return Fresh full-HP {@link PokemonOwnedInstance}.
 */
export function normalizeArenaSlot(
  slot: PokeArenaSlotConfig,
  level: number,
  uidOverride?: string,
): PokemonOwnedInstance {
  const safeIvs = sanitizeIvSpread(slot.ivs);
  const safeEvs = sanitizeEvSpread(slot.evs);
  const scaled = computeScaledStats(
    slot.baseStats,
    level,
    slot.nature,
    safeIvs,
    safeEvs,
  );
  const moves = slot.moves.slice(0, 4).map((m) => ({
    ...m,
    maxPp: Math.max(1, m.maxPp || m.pp || 15),
    pp: Math.max(1, m.maxPp || m.pp || 15),
  }));

  return {
    uid: uidOverride ?? slot.uid,
    dexId: slot.dexId,
    name: slot.name,
    nickname: slot.nickname,
    types: [...slot.types],
    teraType: slot.teraType || slot.types[0] || 'normal',
    nature: slot.nature || 'hardy',
    ability: slot.ability || undefined,
    level,
    exp: 0,
    nextLevelExp: 100,
    hp: scaled.maxHp,
    maxHp: scaled.maxHp,
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
    baseStats: { ...slot.baseStats },
    moves,
    heldItem: slot.heldItem || undefined,
    status: null,
    statusTurns: 0,
    isShiny: Boolean(slot.isShiny),
    ivs: safeIvs,
    evs: safeEvs,
  };
}
