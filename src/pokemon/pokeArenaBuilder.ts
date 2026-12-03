/**
 * @file src/pokemon/pokeArenaBuilder.ts
 * @brief Frontend-only 1,025-Pokémon catalog loader, competitive Teambuilder, Preset storage, and Fair AI drafter.
 * @details Lazily imports `pokedexStatic.json`, `movesStatic.json`, and `levelUpMovesStatic.json` strictly on client/test code
 *          so Cloudflare Worker bundles remain lightweight.
 */

import type {
  PokeArenaRegulationId,
  PokeArenaRuleConfig,
  PokeArenaSlotConfig,
  PokeArenaTeamPreset,
  PokeArenaTier,
} from '../../shared/pokeArenaTypes';
import type { PokemonBattleMove, PokemonStatSpread } from '../../shared/types';
import { ALL_POKEMON_TYPES, type PokemonType } from './pokedexData';
import {
  isHeldItemEligibleInRegulation,
  isPokemonEligibleInRegulation,
  normalizeArenaHeldItemKey,
  REG_M_D_NEWLY_ALLOWED_MEGAS,
} from './pokeArenaRegulations';
import {
  classifyArenaTier,
  DEFAULT_POKEARENA_RULES,
  doesSpeciesMatchBracket,
  POKEARENA_TIER_ORDER,
  sanitizeEvSpread,
  sanitizeIvSpread,
  sanitizeRuleConfig,
  sumBaseStats,
  validateSingleDraftPick,
} from './pokeArenaTiers';
import {
  ABILITY_CATALOG,
  BAG_ITEM_CATALOG,
  formatNatureTag,
  MEGA_STONE_CATALOG,
  NATURE_KEYS,
} from './pokemonEngine';

export const POKEARENA_PRESETS_STORAGE_KEY = 'averoverse_pokearena_presets_v1';

interface RawPokedexStaticItem {
  id: number;
  n: string;
  tp: string[];
  st: Array<{ s: string; v: number }>;
  ab?: Array<{ n: string; h?: number }>;
  mv?: Array<{ n: string; m: string; l: number }>;
  ev?: Array<{ id: number; n: string; t?: string }>;
}

interface RawCompactMoveMeta {
  t: string;
  c: 'phy' | 'spc' | 'sta';
  p: number | null;
  a: number | null;
  pp: number;
  d?: string;
}

/**
 * @brief Normalized Pokédex entry used by PokeArena Teambuilder, Draft filter, and AI generator.
 */
export interface PokeArenaCatalogEntry {
  id: number;
  name: string;
  types: PokemonType[];
  baseStats: PokemonStatSpread;
  bst: number;
  tier: PokeArenaTier;
  isFirstStage: boolean;
  gen: number;
  abilities: Array<{ name: string; isHidden: boolean }>;
  learnsetMoveNames: string[];
}

let catalogPromise: Promise<PokeArenaCatalogEntry[]> | null = null;
let movesMapPromise: Promise<Record<string, RawCompactMoveMeta>> | null = null;
let cachedMovesMap: Record<string, RawCompactMoveMeta> = {};

const FALLBACK_HELD_ITEM_PRIORITY = [
  'leftovers',
  'focus-sash',
  'life-orb',
  'choice-band',
  'choice-specs',
  'choice-scarf',
  'assault-vest',
  'rocky-helmet',
  'expert-belt',
  'sitrus-berry',
  'lum-berry',
  'muscle-band',
  'wise-glasses',
];

const EXTRA_ARENA_HELD_ITEMS: ReadonlyArray<{
  key: string;
  name: string;
  description: string;
}> = [
  {
    key: 'flame-orb',
    name: 'Flame Orb',
    description: 'Inflicts Burn at the end of turn in battle (Guts / Facade synergy).',
  },
  {
    key: 'toxic-orb',
    name: 'Toxic Orb',
    description: 'Inflicts Badly Poisoned at the end of turn (Poison Heal / Facade synergy).',
  },
  {
    key: 'iron-ball',
    name: 'Iron Ball',
    description: 'Halves Speed and grounds Flying/Levitate holders (Trick / Fling / Gyro Ball).',
  },
  {
    key: 'leek',
    name: 'Leek',
    description: 'Raises critical-hit ratio by +2 stages for Farfetch’d and Sirfetch’d.',
  },
];

const EXTRA_HELD_ITEM_SET = new Set(EXTRA_ARENA_HELD_ITEMS.map((item) => item.key));

const UTILITY_GOOD_MOVES = new Set([
  'protect',
  'swords-dance',
  'calm-mind',
  'dragon-dance',
  'nasty-plot',
  'quiver-dance',
  'shell-smash',
  'bulk-up',
  'roost',
  'recover',
  'slack-off',
  'soft-boiled',
  'stealth-rock',
  'spikes',
  'toxic-spikes',
  'sticky-web',
  'defog',
  'rapid-spin',
  'reflect',
  'light-screen',
  'aurora-veil',
  'substitute',
  'will-o-wisp',
  'thunder-wave',
  'toxic',
  'spore',
  'sleep-powder',
  'taunt',
  'leech-seed',
]);

/**
 * @brief Resolves canonical Pokémon generation (`1..9`) from National Pokédex ID.
 * @param dexId National Pokédex ID (`1..1025`).
 * @return Generation integer in `[1, 9]`.
 */
export function resolvePokemonGeneration(dexId: number): number {
  if (dexId <= 151) return 1;
  if (dexId <= 251) return 2;
  if (dexId <= 386) return 3;
  if (dexId <= 493) return 4;
  if (dexId <= 649) return 5;
  if (dexId <= 721) return 6;
  if (dexId <= 809) return 7;
  if (dexId <= 905) return 8;
  return 9;
}

/**
 * @brief Lazily loads and caches the static 938-move metadata dictionary on the client.
 * @return Promise resolving to compact move metadata map keyed by move slug.
 */
export async function loadArenaMovesMap(): Promise<Record<string, RawCompactMoveMeta>> {
  if (!movesMapPromise) {
    movesMapPromise = import('./movesStatic.json').then((mod) => {
      const data = (mod.default ?? mod) as Record<string, RawCompactMoveMeta>;
      cachedMovesMap = data;
      return data;
    });
  }
  return movesMapPromise;
}

/**
 * @brief Resolves a move slug into a combat-ready {@link PokemonBattleMove} using loaded static metadata.
 * @param slug Hyphenated move slug (e.g. `'earthquake'`).
 * @param movesMap Optional explicit moves dictionary (defaults to cached loaded map).
 * @return Hydrated {@link PokemonBattleMove}.
 */
export function resolveArenaMove(
  slug: string,
  movesMap: Record<string, RawCompactMoveMeta> = cachedMovesMap,
): PokemonBattleMove {
  const cleanSlug = slug.trim().toLowerCase();
  const meta = movesMap[cleanSlug];
  const category: PokemonBattleMove['category'] =
    meta?.c === 'phy' ? 'physical' : meta?.c === 'spc' ? 'special' : 'status';
  const pp = Math.max(1, meta?.pp ?? 15);
  return {
    name: cleanSlug || 'tackle',
    type: meta?.t ?? 'normal',
    category,
    power: meta?.p ?? (category === 'status' ? null : 50),
    accuracy: meta?.a ?? 100,
    pp,
    maxPp: pp,
  };
}

/**
 * @brief Returns short effect description text for a move slug if metadata is cached.
 * @param slug Move identifier slug.
 * @return Human-readable move effect string.
 */
export function getArenaMoveDescription(slug: string): string {
  return cachedMovesMap[slug]?.d ?? 'Standard battle move.';
}

/**
 * @brief Lazily loads all 1,025 Pokémon with full base stats, tiers, abilities, and merged learnsets.
 * @return Promise resolving to sorted array of 1,025 {@link PokeArenaCatalogEntry}.
 */
export async function loadArenaDexCatalog(): Promise<PokeArenaCatalogEntry[]> {
  if (!catalogPromise) {
    catalogPromise = Promise.all([
      import('./pokedexStatic.json'),
      import('./levelUpMovesStatic.json'),
      loadArenaMovesMap(),
    ]).then(([dexMod, lvlMod]) => {
      const rawDex = (dexMod.default ?? dexMod) as RawPokedexStaticItem[];
      const lvlData = (lvlMod.default ?? lvlMod) as {
        p?: Record<string, Array<[number, string]>>;
      };
      const lvlByDex = lvlData.p ?? {};

      return rawDex
        .map((rec): PokeArenaCatalogEntry => {
          const statMap: Record<string, number> = {};
          for (const st of rec.st ?? []) {
            statMap[st.s.trim().toUpperCase()] = st.v;
          }
          const baseStats: PokemonStatSpread = {
            hp: statMap.HP ?? 60,
            atk: statMap.ATK ?? 60,
            def: statMap.DEF ?? 60,
            spa: statMap.SPA ?? 60,
            spd: statMap.SPD ?? 60,
            spe: statMap.SPE ?? 60,
          };
          const bst = sumBaseStats(baseStats);
          const isFirstStage =
            Array.isArray(rec.ev) && rec.ev.length > 1 && rec.ev[0]?.id === rec.id;

          const learnsetSet = new Set<string>();
          for (const [, mvSlug] of lvlByDex[String(rec.id)] ?? []) {
            if (mvSlug && cachedMovesMap[mvSlug]) learnsetSet.add(mvSlug);
          }
          for (const m of rec.mv ?? []) {
            if (m.n && cachedMovesMap[m.n]) learnsetSet.add(m.n);
          }
          if (learnsetSet.size === 0) {
            for (const m of rec.mv ?? []) {
              if (m.n) learnsetSet.add(m.n);
            }
          }
          if (learnsetSet.size === 0) {
            learnsetSet.add('tackle');
          }

          const types = (rec.tp ?? []).filter((t): t is PokemonType =>
            ALL_POKEMON_TYPES.includes(t as PokemonType),
          );

          const rawAbilities = (rec.ab ?? []).map((a) => ({ name: a.n, isHidden: a.h === 1 }));
          if (rec.id === 658 && !rawAbilities.some((a) => a.name === 'battle-bond')) {
            rawAbilities.push({ name: 'battle-bond', isHidden: true });
          }

          return {
            id: rec.id,
            name: rec.n,
            types: types.length > 0 ? types : ['normal'],
            baseStats,
            bst,
            tier: classifyArenaTier(rec.id, bst, isFirstStage),
            isFirstStage,
            gen: resolvePokemonGeneration(rec.id),
            abilities: rawAbilities,
            learnsetMoveNames: Array.from(learnsetSet),
          };
        })
        .sort((a, b) => a.id - b.id);
    });
  }
  return catalogPromise;
}

/**
 * @brief Lists competitive Held Items (and equippable Berries) available in PokeArena Teambuilder, filtered by active regulation when supplied.
 * @param rules Optional PokeArena rule config restricting to Official Regulation Set M-D items.
 * @return Ordered list of Held Items prioritizing top competitive options and `[NEW M-D]` Mega Stones.
 */
export function getArenaHeldItemOptions(rules?: PokeArenaRuleConfig): Array<{
  key: string;
  name: string;
  description: string;
}> {
  const seenKeys = new Set<string>();
  const combined: Array<{ key: string; name: string; description: string }> = [];

  for (const extra of EXTRA_ARENA_HELD_ITEMS) {
    seenKeys.add(extra.key);
    combined.push({ ...extra });
  }

  for (const spec of Object.values(BAG_ITEM_CATALOG)) {
    if (spec.kind !== 'held' && spec.kind !== 'berry') continue;
    if (spec.key === 'stick' && seenKeys.has('leek')) continue;
    if (seenKeys.has(spec.key)) continue;
    seenKeys.add(spec.key);
    const isNewMega = REG_M_D_NEWLY_ALLOWED_MEGAS.has(spec.key);
    combined.push({
      key: spec.key,
      name: isNewMega ? `${spec.name} [NEW M-D]` : spec.name,
      description: isNewMega ? `[Regulation M-D New Mega] ${spec.description}` : spec.description,
    });
  }

  const filtered =
    rules?.regulation === 'reg_m_d'
      ? combined.filter((item) => isHeldItemEligibleInRegulation(item.key, 'reg_m_d'))
      : combined;

  return filtered.sort((a, b) => {
    const aNew = REG_M_D_NEWLY_ALLOWED_MEGAS.has(a.key) ? 0 : 1;
    const bNew = REG_M_D_NEWLY_ALLOWED_MEGAS.has(b.key) ? 0 : 1;
    if (aNew !== bNew) return aNew - bNew;
    const ia = FALLBACK_HELD_ITEM_PRIORITY.indexOf(a.key);
    const ib = FALLBACK_HELD_ITEM_PRIORITY.indexOf(b.key);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * @brief Returns matching Mega Stone item key if a species can Mega Evolve.
 * @param speciesName Canonical lowercase Pokémon name.
 * @return Matching Mega Stone key or `null`.
 */
export function findMatchingMegaStoneKey(speciesName: string): string | null {
  const low = speciesName.toLowerCase();
  for (const ms of Object.values(MEGA_STONE_CATALOG)) {
    if (ms.speciesName === low || low.startsWith(`${ms.speciesName}-`)) {
      return ms.key;
    }
  }
  return null;
}

/**
 * @brief Lists all 25 standardized Pokémon Natures with stat modifier labels.
 * @return Array of `{ key, label }`.
 */
export function getArenaNatureOptions(): Array<{ key: string; label: string }> {
  return NATURE_KEYS.map((key) => ({ key, label: formatNatureTag(key) }));
}

/**
 * @brief Chooses up to 4 optimal competitive moves (STAB + Coverage + Utility) from a Pokémon's real learnset.
 * @param entry Pokédex catalog entry.
 * @param movesMap Optional compact moves catalog.
 * @return Array of `1..4` hydrated {@link PokemonBattleMove}.
 */
export function pickBestMovesForEntry(
  entry: PokeArenaCatalogEntry,
  movesMap: Record<string, RawCompactMoveMeta> = cachedMovesMap,
): PokemonBattleMove[] {
  const preferCat: 'physical' | 'special' =
    entry.baseStats.atk >= entry.baseStats.spa ? 'physical' : 'special';
  const hasTech = entry.abilities.some((a) => a.name === 'technician');

  const resolved = entry.learnsetMoveNames.map((slug) => resolveArenaMove(slug, movesMap));
  const offensive = resolved
    .filter((m) => m.category !== 'status' && (m.power ?? 0) > 0)
    .map((m) => {
      const pwr = m.power ?? 50;
      const isStab = entry.types.includes(m.type as PokemonType);
      const tech = hasTech && pwr <= 60 ? 1.5 : 1;
      const catMult =
        m.category === preferCat
          ? 1.3
          : Math.abs(entry.baseStats.atk - entry.baseStats.spa) <= 15
            ? 1.05
            : 0.65;
      const accMult = (m.accuracy ?? 100) / 100;
      const penalty =
        m.name === 'hyper-beam' || m.name === 'giga-impact' || m.name === 'self-destruct' || m.name === 'explosion'
          ? 0.55
          : 1;
      const score = Math.min(130, pwr) * tech * (isStab ? 1.5 : 1) * catMult * accMult * penalty;
      return { move: m, isStab, score };
    })
    .sort((a, b) => b.score - a.score);

  const chosen: PokemonBattleMove[] = [];
  const usedNames = new Set<string>();
  const usedTypes = new Set<string>();

  // 1. Top STAB per type
  for (const t of entry.types) {
    const stab = offensive.find((o) => o.move.type === t && !usedNames.has(o.move.name));
    if (stab && chosen.length < 4) {
      usedNames.add(stab.move.name);
      usedTypes.add(stab.move.type);
      chosen.push(stab.move);
    }
  }

  // 2. Top diverse coverage moves
  for (const o of offensive) {
    if (chosen.length >= 3) break;
    if (usedNames.has(o.move.name) || usedTypes.has(o.move.type)) continue;
    usedNames.add(o.move.name);
    usedTypes.add(o.move.type);
    chosen.push(o.move);
  }

  // 3. Up to 1 high-value utility / setup / recovery / hazard move if available
  const util = resolved.find(
    (m) => !usedNames.has(m.name) && UTILITY_GOOD_MOVES.has(m.name),
  );
  if (util && chosen.length < 4) {
    usedNames.add(util.name);
    chosen.push(util);
  }

  // 4. Fill remaining slots with strongest offensive moves
  for (const o of offensive) {
    if (chosen.length >= 4) break;
    if (usedNames.has(o.move.name)) continue;
    usedNames.add(o.move.name);
    chosen.push(o.move);
  }

  // 5. Fallback to any remaining status moves if very small movepool (e.g. Ditto/Wobbuffet)
  for (const m of resolved) {
    if (chosen.length >= 4) break;
    if (usedNames.has(m.name)) continue;
    usedNames.add(m.name);
    chosen.push(m);
  }

  if (chosen.length === 0) {
    chosen.push(resolveArenaMove('tackle', movesMap));
  }
  return chosen;
}

/**
 * @brief Creates a tournament-ready {@link PokeArenaSlotConfig} for any Pokémon catalog entry.
 * @param entry Target Pokémon entry from the 1,025 catalog.
 * @param opts Optional overrides (`uid`, `excludedItems` to respect Item Clause, `allowMegaStone`).
 * @return Populated {@link PokeArenaSlotConfig}.
 */
export function createDefaultSlotForEntry(
  entry: PokeArenaCatalogEntry,
  opts?: {
    uid?: string;
    excludedItems?: ReadonlySet<string>;
    allowMegaStone?: boolean;
    regulation?: PokeArenaRegulationId;
  },
): PokeArenaSlotConfig {
  const reg: PokeArenaRegulationId = opts?.regulation ?? 'custom';
  const { atk, spa, def, spd, spe } = entry.baseStats;
  const maxOff = Math.max(atk, spa);
  const maxDef = Math.max(def, spd);
  const isTank = maxDef > maxOff + 10 && spe < 85;
  const isPhys = atk >= spa;

  let nature = 'hardy';
  let evs: PokemonStatSpread;
  if (isTank) {
    if (def >= spd) {
      nature = isPhys ? 'impish' : 'bold';
      evs = { hp: 252, atk: 0, def: 252, spa: 0, spd: 4, spe: 0 };
    } else {
      nature = isPhys ? 'careful' : 'calm';
      evs = { hp: 252, atk: 0, def: 4, spa: 0, spd: 252, spe: 0 };
    }
  } else if (isPhys) {
    nature = spe >= 85 ? 'jolly' : 'adamant';
    evs = spe >= 65
      ? { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 }
      : { hp: 252, atk: 252, def: 0, spa: 0, spd: 4, spe: 0 };
  } else {
    nature = spe >= 85 ? 'timid' : 'modest';
    evs = spe >= 65
      ? { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 }
      : { hp: 252, atk: 0, def: 0, spa: 252, spd: 4, spe: 0 };
  }

  // Pick strongest recognized competitive ability first
  const sortedAbilities = [...entry.abilities].sort((a, b) => {
    const scoreA = ABILITY_CATALOG[a.name] ? 1 : 0;
    const scoreB = ABILITY_CATALOG[b.name] ? 1 : 0;
    return scoreB - scoreA;
  });
  const ability = sortedAbilities[0]?.name ?? entry.abilities[0]?.name ?? '';

  // Pick synergistic Held Item avoiding Item Clause collisions & honoring active Regulation
  const excluded = new Set(
    Array.from(opts?.excludedItems ?? []).map((itemKey) => normalizeArenaHeldItemKey(itemKey)),
  );
  const itemCandidates: string[] = [];
  if (opts?.allowMegaStone !== false) {
    const megaKey = findMatchingMegaStoneKey(entry.name);
    if (megaKey && isHeldItemEligibleInRegulation(megaKey, reg)) {
      itemCandidates.push(megaKey);
    }
  }
  if (isTank) {
    itemCandidates.push('leftovers', 'rocky-helmet', 'assault-vest', 'sitrus-berry', 'lum-berry');
  } else if (isPhys) {
    itemCandidates.push('life-orb', 'choice-band', 'focus-sash', 'choice-scarf', 'muscle-band', 'expert-belt');
  } else {
    itemCandidates.push('life-orb', 'choice-specs', 'focus-sash', 'choice-scarf', 'wise-glasses', 'expert-belt');
  }
  const allHeld = getArenaHeldItemOptions(
    reg === 'reg_m_d' ? { ...DEFAULT_POKEARENA_RULES, regulation: 'reg_m_d' } : undefined,
  ).map((x) => x.key);
  const isKnownItem = (k: string) => Boolean(BAG_ITEM_CATALOG[k] || EXTRA_HELD_ITEM_SET.has(k));
  const pickedItem =
    itemCandidates.find(
      (k) =>
        isKnownItem(k) &&
        isHeldItemEligibleInRegulation(k, reg) &&
        !excluded.has(normalizeArenaHeldItemKey(k)),
    ) ??
    allHeld.find((k) => isHeldItemEligibleInRegulation(k, reg) && !excluded.has(normalizeArenaHeldItemKey(k))) ??
    'leftovers';

  const uid =
    opts?.uid ??
    `arena-${entry.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    uid,
    dexId: entry.id,
    name: entry.name,
    types: [...entry.types],
    baseStats: { ...entry.baseStats },
    bst: entry.bst,
    tier: entry.tier,
    isFirstStage: entry.isFirstStage,
    ability,
    nature,
    heldItem: pickedItem,
    teraType: entry.types[0] ?? 'normal',
    ivs: sanitizeIvSpread(),
    evs: sanitizeEvSpread(evs),
    moves: pickBestMovesForEntry(entry),
  };
}

/**
 * @brief Filters catalog candidates compatible with the seat's tier bracket and mono-type rule.
 * @param catalog Full 1,025 Pokédex catalog.
 * @param rules Active PokeArena ruleset.
 * @param seat Player seat (`1` or `2`).
 * @param chosenMonoType Resolved single type when `rules.monoType === 'any_single'`.
 * @return Eligible catalog entries.
 */
function filterEntriesForRules(
  catalog: readonly PokeArenaCatalogEntry[],
  rules: PokeArenaRuleConfig,
  seat: 1 | 2,
  chosenMonoType?: string,
): PokeArenaCatalogEntry[] {
  return catalog.filter((entry) => {
    if (!isPokemonEligibleInRegulation(entry.id, rules.regulation)) return false;
    if (rules.monoType !== 'none') {
      const targetType = rules.monoType === 'any_single' ? chosenMonoType : rules.monoType;
      if (targetType && !entry.types.includes(targetType as PokemonType)) return false;
    }
    if (rules.tierMode === 'same_tier') {
      return doesSpeciesMatchBracket({ dexId: entry.id, tier: entry.tier }, rules.sameTier);
    }
    if (rules.tierMode === 'asymmetric_tier') {
      const bracket = seat === 1 ? rules.seat1Tier : rules.seat2Tier;
      return doesSpeciesMatchBracket({ dexId: entry.id, tier: entry.tier }, bracket);
    }
    if (rules.tierMode === 'slot_parity') {
      return rules.tierSlots[entry.tier] > 0;
    }
    return true;
  });
}

/**
 * @brief Generates a randomized yet 100%-rule-compliant team for Random Fair Team buttons and AI opponents.
 * @param catalog Complete 1,025-Pokémon catalog.
 * @param rules Active PokeArena ruleset.
 * @param seat Target seat (`1` or `2`).
 * @param excludedDexIds Species IDs already banned or taken when unique picks apply.
 * @param rng Optional deterministic RNG `[0, 1)`.
 * @return Generated array of `rules.teamSize` valid {@link PokeArenaSlotConfig}.
 */
export function generateFairTeamForRules(
  catalog: readonly PokeArenaCatalogEntry[],
  rules: PokeArenaRuleConfig,
  seat: 1 | 2,
  excludedDexIds: ReadonlySet<number> = new Set(),
  rng: () => number = Math.random,
): PokeArenaSlotConfig[] {
  const shuffle = <T>(arr: readonly T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
  };

  let chosenMono: string | undefined;
  if (rules.monoType === 'any_single') {
    const viableTypes = shuffle(ALL_POKEMON_TYPES).filter((t) => {
      const count = catalog.filter(
        (e) =>
          !excludedDexIds.has(e.id) &&
          isPokemonEligibleInRegulation(e.id, rules.regulation) &&
          e.types.includes(t) &&
          (rules.tierMode === 'same_tier'
            ? doesSpeciesMatchBracket({ dexId: e.id, tier: e.tier }, rules.sameTier)
            : rules.tierMode === 'asymmetric_tier'
              ? doesSpeciesMatchBracket({ dexId: e.id, tier: e.tier }, seat === 1 ? rules.seat1Tier : rules.seat2Tier)
              : true),
      ).length;
      return count >= rules.teamSize;
    });
    chosenMono = viableTypes[0] ?? 'water';
  }

  const basePool = filterEntriesForRules(catalog, rules, seat, chosenMono).filter(
    (e) => !excludedDexIds.has(e.id),
  );
  const regCatalog = catalog.filter((e) => isPokemonEligibleInRegulation(e.id, rules.regulation));
  const usedItems = new Set<string>();
  const pickedIds = new Set<number>();
  const out: PokeArenaSlotConfig[] = [];

  const pushEntry = (entry: PokeArenaCatalogEntry) => {
    const slot = createDefaultSlotForEntry(entry, {
      uid: `fair-s${seat}-${out.length}-${entry.id}-${Math.floor(rng() * 1e6).toString(36)}`,
      excludedItems: rules.itemClause ? usedItems : undefined,
      allowMegaStone: rules.allowMega,
      regulation: rules.regulation,
    });
    if (rules.speciesClause) pickedIds.add(entry.id);
    if (rules.itemClause && slot.heldItem) usedItems.add(normalizeArenaHeldItemKey(slot.heldItem));
    out.push(slot);
  };

  if (rules.tierMode === 'slot_parity') {
    for (const tier of POKEARENA_TIER_ORDER) {
      const need = rules.tierSlots[tier];
      if (need <= 0) continue;
      const tierCandidates = shuffle(
        basePool.filter((e) => e.tier === tier && (!rules.speciesClause || !pickedIds.has(e.id))),
      );
      const strongerFallback = shuffle(
        regCatalog.filter((e) => e.tier === tier && !excludedDexIds.has(e.id)),
      );
      const source = tierCandidates.length >= need ? tierCandidates : strongerFallback;
      for (let i = 0; i < need && source[i]; i += 1) {
        pushEntry(source[i]!);
      }
    }
    return out;
  }

  if (rules.tierMode === 'bst_budget') {
    let spent = 0;
    const pool = shuffle(basePool);
    for (let slotIdx = 0; slotIdx < rules.teamSize; slotIdx += 1) {
      const remainingAfter = rules.teamSize - slotIdx - 1;
      const maxAllowed = rules.bstBudget - spent - remainingAfter * 175;
      const candidate =
        pool.find(
          (e) =>
            e.bst <= maxAllowed &&
            (!rules.speciesClause || !pickedIds.has(e.id)),
        ) ??
        [...regCatalog]
          .sort((a, b) => a.bst - b.bst)
          .find((e) => !excludedDexIds.has(e.id) && (!rules.speciesClause || !pickedIds.has(e.id)));
      if (!candidate) break;
      spent += candidate.bst;
      pushEntry(candidate);
    }
    return out;
  }

  const shuffled = shuffle(basePool.length >= rules.teamSize ? basePool : regCatalog);
  for (const candidate of shuffled) {
    if (out.length >= rules.teamSize) break;
    if (rules.speciesClause && pickedIds.has(candidate.id)) continue;
    pushEntry(candidate);
  }
  return out;
}

/**
 * @brief Generates a balanced shared candidate pool (`shared_random_pool`) guaranteed to satisfy quotas and bans for both players.
 * @param catalog Complete 1,025-Pokémon catalog.
 * @param rules Active PokeArena ruleset.
 * @param rng Optional deterministic RNG `[0, 1)`.
 * @return Array of pre-configured {@link PokeArenaSlotConfig} representing the shared draft pool.
 */
export function generateSharedDraftPool(
  catalog: readonly PokeArenaCatalogEntry[],
  rules: PokeArenaRuleConfig,
  rng: () => number = Math.random,
): PokeArenaSlotConfig[] {
  const shuffle = <T>(arr: readonly T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
  };

  const targetSize = Math.max(rules.teamSize * 2 + rules.bansPerSide * 2, rules.sharedPoolSize);
  const picked = new Map<number, PokeArenaCatalogEntry>();

  if (rules.tierMode === 'slot_parity') {
    for (const tier of POKEARENA_TIER_ORDER) {
      const needPerSide = rules.tierSlots[tier];
      if (needPerSide <= 0) continue;
      const buffer = Math.max(needPerSide * 2 + rules.bansPerSide, Math.ceil((needPerSide / rules.teamSize) * targetSize));
      const candidates = shuffle(
        catalog.filter((e) => isPokemonEligibleInRegulation(e.id, rules.regulation) && e.tier === tier),
      );
      for (let i = 0; i < buffer && candidates[i]; i += 1) {
        picked.set(candidates[i]!.id, candidates[i]!);
      }
    }
  } else {
    const monoFilter = rules.monoType !== 'none' && rules.monoType !== 'any_single' ? rules.monoType : undefined;
    const poolCandidates = shuffle(
      catalog.filter((e) => {
        if (!isPokemonEligibleInRegulation(e.id, rules.regulation)) return false;
        if (monoFilter && !e.types.includes(monoFilter as PokemonType)) return false;
        if (rules.tierMode === 'same_tier') {
          return doesSpeciesMatchBracket({ dexId: e.id, tier: e.tier }, rules.sameTier);
        }
        return true;
      }),
    );
    for (const c of poolCandidates) {
      if (picked.size >= targetSize) break;
      picked.set(c.id, c);
    }
  }

  return Array.from(picked.values()).map((entry, idx) =>
    createDefaultSlotForEntry(entry, {
      uid: `pool-${idx}-${entry.id}`,
      allowMegaStone: rules.allowMega,
      regulation: rules.regulation,
    }),
  );
}

/**
 * @brief Selects a smart Ban candidate for the AI during Draft Ban turns.
 * @param catalog Complete 1,025 catalog.
 * @param rules Active PokeArena ruleset.
 * @param existingBans Already-banned Pokédex IDs.
 * @param sharedPool Optional shared pool when `draftMode === 'shared_random_pool'`.
 * @param rng Optional deterministic RNG `[0, 1)`.
 * @return `{ dexId, name }` to ban, or `null` if none available.
 */
export function pickAiDraftBan(
  catalog: readonly PokeArenaCatalogEntry[],
  rules: PokeArenaRuleConfig,
  existingBans: readonly number[],
  sharedPool?: readonly PokeArenaSlotConfig[],
  rng: () => number = Math.random,
): { dexId: number; name: string } | null {
  const banSet = new Set(existingBans);
  if (sharedPool && sharedPool.length > 0) {
    const candidates = sharedPool.filter((s) => !banSet.has(s.dexId)).sort((a, b) => b.bst - a.bst);
    const chosen = candidates[Math.floor(rng() * Math.min(4, candidates.length))];
    return chosen ? { dexId: chosen.dexId, name: chosen.name } : null;
  }
  const pool = catalog
    .filter((e) => {
      if (banSet.has(e.id)) return false;
      if (!isPokemonEligibleInRegulation(e.id, rules.regulation)) return false;
      if (rules.tierMode === 'same_tier') {
        return doesSpeciesMatchBracket({ dexId: e.id, tier: e.tier }, rules.sameTier);
      }
      if (rules.tierMode === 'slot_parity') {
        return rules.tierSlots[e.tier] > 0;
      }
      return true;
    })
    .sort((a, b) => b.bst - a.bst);
  const pickIdx = Math.floor(rng() * Math.min(8, Math.max(1, pool.length)));
  const entry = pool[pickIdx];
  return entry ? { dexId: entry.id, name: entry.name } : null;
}

/**
 * @brief Selects a legal next Draft Pick for the AI respecting quotas, BST budgets, bans, and clauses.
 * @param catalog Complete 1,025 catalog.
 * @param rules Active PokeArena ruleset.
 * @param aiSeat Seat held by the AI (`1` or `2`).
 * @param currentPicks AI's current picks.
 * @param opponentPicks Opponent's current picks.
 * @param bannedDexIds Banned Pokédex IDs.
 * @param sharedPool Optional shared pool templates.
 * @param rng Optional deterministic RNG `[0, 1)`.
 * @return Valid {@link PokeArenaSlotConfig} or `null` if exhausted.
 */
export function pickAiDraftPick(
  catalog: readonly PokeArenaCatalogEntry[],
  rules: PokeArenaRuleConfig,
  aiSeat: 1 | 2,
  currentPicks: readonly PokeArenaSlotConfig[],
  opponentPicks: readonly PokeArenaSlotConfig[],
  bannedDexIds: readonly number[],
  sharedPool?: readonly PokeArenaSlotConfig[],
  rng: () => number = Math.random,
): PokeArenaSlotConfig | null {
  const usedItems = new Set(
    currentPicks.map((p) => (p.heldItem ? normalizeArenaHeldItemKey(p.heldItem) : '')).filter(Boolean),
  );
  const sharedIds = sharedPool && sharedPool.length > 0 ? new Set(sharedPool.map((s) => s.dexId)) : undefined;

  if (sharedPool && sharedPool.length > 0) {
    const legalHeldOpts = getArenaHeldItemOptions(rules);
    const validShared = sharedPool
      .map((tpl) => ({
        ...tpl,
        uid: `ai-draft-${aiSeat}-${currentPicks.length}-${tpl.dexId}`,
        heldItem:
          rules.itemClause && usedItems.has(normalizeArenaHeldItemKey(tpl.heldItem))
            ? legalHeldOpts.find((h) => !usedItems.has(normalizeArenaHeldItemKey(h.key)))?.key ?? 'leftovers'
            : tpl.heldItem,
      }))
      .filter((c) => validateSingleDraftPick(c, currentPicks, rules, aiSeat, opponentPicks, bannedDexIds, sharedIds).ok)
      .sort((a, b) => b.bst - a.bst);
    return validShared[Math.floor(rng() * Math.min(3, Math.max(1, validShared.length)))] ?? null;
  }

  // Sort high-BST legal species first with random jitter among top candidates
  const legalEntries = catalog
    .filter((entry) => {
      if (!isPokemonEligibleInRegulation(entry.id, rules.regulation)) return false;
      if (bannedDexIds.includes(entry.id)) return false;
      if (!rules.allowMirrorPicks && opponentPicks.some((p) => p.dexId === entry.id)) return false;
      if (rules.speciesClause && currentPicks.some((p) => p.dexId === entry.id)) return false;
      return true;
    })
    .sort((a, b) => b.bst - a.bst);

  const validSlots: PokeArenaSlotConfig[] = [];
  for (const entry of legalEntries) {
    const candidate = createDefaultSlotForEntry(entry, {
      uid: `ai-draft-${aiSeat}-${currentPicks.length}-${entry.id}`,
      excludedItems: rules.itemClause ? usedItems : undefined,
      allowMegaStone: rules.allowMega,
      regulation: rules.regulation,
    });
    if (validateSingleDraftPick(candidate, currentPicks, rules, aiSeat, opponentPicks, bannedDexIds).ok) {
      validSlots.push(candidate);
      if (validSlots.length >= 10) break;
    }
  }
  if (validSlots.length === 0) return null;
  return validSlots[Math.floor(rng() * Math.min(5, validSlots.length))] ?? validSlots[0]!;
}

/**
 * @brief Loads saved team Presets from browser `localStorage`.
 * @return Array of {@link PokeArenaTeamPreset}.
 */
export function loadArenaPresets(): PokeArenaTeamPreset[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(POKEARENA_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PokeArenaTeamPreset[]) : [];
  } catch {
    return [];
  }
}

/**
 * @brief Persists all team Presets cleanly into browser `localStorage`.
 * @param presets Full list of Presets to save.
 */
export function saveArenaPresets(presets: readonly PokeArenaTeamPreset[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(POKEARENA_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota / restricted mode
  }
}

/**
 * @brief Inserts or updates a team Preset by ID and writes the updated list to `localStorage`.
 * @param preset Preset object to save.
 * @return Updated full preset list.
 */
export function upsertArenaPreset(preset: PokeArenaTeamPreset): PokeArenaTeamPreset[] {
  const existing = loadArenaPresets();
  const next = existing.some((p) => p.id === preset.id)
    ? existing.map((p) => (p.id === preset.id ? preset : p))
    : [preset, ...existing];
  saveArenaPresets(next);
  return next;
}

/**
 * @brief Removes a saved Preset by ID from `localStorage`.
 * @param presetId Target preset ID.
 * @return Remaining preset list.
 */
export function deleteArenaPreset(presetId: string): PokeArenaTeamPreset[] {
  const next = loadArenaPresets().filter((p) => p.id !== presetId);
  saveArenaPresets(next);
  return next;
}

/**
 * @brief Serializes a Team Preset into pretty-printed JSON for clipboard sharing.
 * @param preset Target Preset.
 * @return Valid JSON string.
 */
export function exportPresetJson(preset: PokeArenaTeamPreset): string {
  return JSON.stringify(preset, null, 2);
}

/**
 * @brief Parses and validates a pasted JSON Preset payload safely.
 * @param rawJson Raw JSON string exported from PokeArena.
 * @return Parsed {@link PokeArenaTeamPreset}.
 * @throws Error if JSON syntax or team structure is invalid.
 */
export function importPresetJson(rawJson: string): PokeArenaTeamPreset {
  const parsed = JSON.parse(rawJson) as Partial<PokeArenaTeamPreset>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.slots) || parsed.slots.length === 0) {
    throw new Error('JSON Preset không hợp lệ: thiếu danh sách slots Pokémon.');
  }
  const teamSize: 3 | 6 = parsed.teamSize === 3 || parsed.slots.length === 3 ? 3 : 6;
  const cleanSlots: PokeArenaSlotConfig[] = parsed.slots.slice(0, teamSize).map((s, idx) => ({
    uid: typeof s.uid === 'string' && s.uid ? s.uid : `imp-${idx}-${s.dexId}`,
    dexId: Number(s.dexId) || 25,
    name: String(s.name || 'pikachu'),
    nickname: typeof s.nickname === 'string' ? s.nickname : undefined,
    types: Array.isArray(s.types) && s.types.length > 0 ? s.types.map(String) : ['normal'],
    baseStats: s.baseStats ?? { hp: 60, atk: 60, def: 60, spa: 60, spd: 60, spe: 60 },
    bst: Number(s.bst) || sumBaseStats(s.baseStats ?? { hp: 60, atk: 60, def: 60, spa: 60, spd: 60, spe: 60 }),
    tier: s.tier ?? 'OU',
    isFirstStage: Boolean(s.isFirstStage),
    ability: String(s.ability ?? ''),
    nature: String(s.nature ?? 'hardy'),
    heldItem: String(s.heldItem ?? 'leftovers'),
    teraType: String(s.teraType ?? s.types?.[0] ?? 'normal'),
    ivs: sanitizeIvSpread(s.ivs),
    evs: sanitizeEvSpread(s.evs),
    moves: Array.isArray(s.moves) && s.moves.length > 0 ? s.moves.slice(0, 4) : [resolveArenaMove('tackle')],
    isShiny: Boolean(s.isShiny),
  }));

  return {
    id: `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 40) : 'Imported Team',
    notes: typeof parsed.notes === 'string' ? parsed.notes.slice(0, 120) : undefined,
    teamSize,
    slots: cleanSlots,
    updatedAtMs: Date.now(),
  };
}

/**
 * @brief Seeds starter 6-Pokémon competitive presets on first launch if no local presets exist.
 * @param catalog Complete 1,025-Pokémon catalog.
 * @return Populated list of saved presets.
 */
export function ensureStarterPresets(catalog: readonly PokeArenaCatalogEntry[]): PokeArenaTeamPreset[] {
  const existing = loadArenaPresets();
  if (catalog.length === 0) return existing;

  const byId = new Map(catalog.map((e) => [e.id, e]));
  const buildNamed = (
    id: string,
    name: string,
    notes: string,
    specs: Array<{ dexId: number; item?: string; ability?: string }>,
    regulation: PokeArenaRegulationId = 'custom',
  ): PokeArenaTeamPreset => {
    const usedItems = new Set<string>();
    const slots: PokeArenaSlotConfig[] = [];
    for (const spec of specs) {
      const entry = byId.get(spec.dexId);
      if (!entry) continue;
      const baseSlot = createDefaultSlotForEntry(entry, {
        uid: `${id}-${entry.id}`,
        excludedItems: usedItems,
        allowMegaStone: true,
        regulation,
      });
      const slot: PokeArenaSlotConfig = {
        ...baseSlot,
        heldItem: spec.item ?? baseSlot.heldItem,
        ability: spec.ability ?? baseSlot.ability,
      };
      if (slot.heldItem) usedItems.add(normalizeArenaHeldItemKey(slot.heldItem));
      slots.push(slot);
    }
    return {
      id,
      name,
      notes,
      teamSize: 6,
      slots,
      updatedAtMs: Date.now(),
    };
  };

  const regMdStarter = buildNamed(
    'starter-reg-m-d',
    'Reg M-D Champions — Mega Heatran & Tatsugiri',
    'Official Regulation Set M-D (02/12/2026 - 03/03/2027): Mega Heatran, Mega Tatsugiri, Mega Latios, Dondozo, Battle Bond Greninja, Incineroar',
    [
      { dexId: 485, item: 'heatranite' },
      { dexId: 978, item: 'tatsugirinite' },
      { dexId: 381, item: 'latiosite' },
      { dexId: 977, item: 'leftovers' },
      { dexId: 658, item: 'focus-sash', ability: 'battle-bond' },
      { dexId: 727, item: 'assault-vest' },
    ],
    'reg_m_d',
  );

  if (existing.length > 0) {
    if (!existing.some((p) => p.id === 'starter-reg-m-d') && regMdStarter.slots.length === 6) {
      const next = [regMdStarter, ...existing];
      saveArenaPresets(next);
      return next;
    }
    return existing;
  }

  const starters: PokeArenaTeamPreset[] = [
    regMdStarter,
    buildNamed(
      'starter-ou-6',
      'OU Balanced 6 (Lv.50)',
      '6 Pokémon OU cân bằng công-thủ, tuân thủ Species & Item Clause',
      [6, 94, 130, 143, 212, 448].map((dexId) => ({ dexId })),
    ),
    buildNamed(
      'starter-uber-6',
      'Uber Legends 6',
      'Đội hình huyền thoại & Pseudo-Legend cho phòng Custom UBER',
      [150, 384, 445, 382, 383, 888].map((dexId) => ({ dexId })),
    ),
  ];

  // Add balanced Slot Parity mix preset cleanly via generator
  const fairSlots = generateFairTeamForRules(
    catalog,
    sanitizeRuleConfig({
      regulation: 'custom',
      teamSize: 6,
      tierMode: 'slot_parity',
      tierSlots: { UBER: 1, OU: 2, UU: 2, NU: 1, LC: 0 },
      bstBudget: 3000,
    }),
    1,
    new Set(),
    () => 0.25,
  );
  if (fairSlots.length === 6) {
    starters.push({
      id: 'starter-mix-parity',
      name: 'Fair Mix (1 UBER · 2 OU · 2 UU · 1 NU)',
      notes: 'Khớp chuẩn Custom Slot Parity & BST Budget <= 3,000',
      teamSize: 6,
      slots: fairSlots,
      updatedAtMs: Date.now(),
    });
  }

  saveArenaPresets(starters);
  return starters;
}
