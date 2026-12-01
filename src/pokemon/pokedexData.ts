/**
 * @file src/pokemon/pokedexData.ts
 * @brief ASCII Pokédex data types, 18-type effectiveness matrix, offline starter index,
 *        PokeAPI v2 live loader, and sprite-to-ASCII portrait converter.
 */

export type PokemonType =
  | 'normal'
  | 'fire'
  | 'water'
  | 'grass'
  | 'electric'
  | 'ice'
  | 'fighting'
  | 'poison'
  | 'ground'
  | 'flying'
  | 'psychic'
  | 'bug'
  | 'rock'
  | 'ghost'
  | 'dragon'
  | 'dark'
  | 'steel'
  | 'fairy';

export interface PokemonSummary {
  /** National Pokédex number (1..1025). */
  id: number;
  /** Canonical lowercase/display name. */
  name: string;
  /** One or two elemental types. */
  types: PokemonType[];
  /** Base Stat Total (sum of 6 base stats). */
  bst?: number;
}

export interface PokemonStat {
  name: string;
  shortName: string;
  value: number;
}

export interface PokemonAbilityInfo {
  name: string;
  isHidden: boolean;
}

export type MoveCategory = 'physical' | 'special' | 'status';

export interface PokemonMoveInfo {
  name: string;
  learnMethod: string;
  level: number;
  type?: PokemonType;
  category?: MoveCategory;
  power?: number | null;
  accuracy?: number | null;
  pp?: number;
  effect?: string;
}

export interface PokemonEvolutionNode {
  id: number;
  name: string;
  trigger?: string;
}

export interface PokemonDetail extends PokemonSummary {
  genus: string;
  heightMeters: number;
  weightKg: number;
  baseExperience: number;
  flavorText: string;
  stats: PokemonStat[];
  abilities: PokemonAbilityInfo[];
  moves: PokemonMoveInfo[];
  evolutions: PokemonEvolutionNode[];
  spriteUrl: string;
  cryUrl?: string;
  isLiveApi: boolean;
}


/**
 * @brief Defense effectiveness multipliers for all 18 Pokémon types (attacking -> defending -> multiplier).
 */
const TYPE_CHART: Record<PokemonType, Partial<Record<PokemonType, number>>> = {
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

export const ALL_POKEMON_TYPES: PokemonType[] = Object.keys(TYPE_CHART) as PokemonType[];

/**
 * @brief Built-in offline starter Pokédex index (iconic Gen 1-4 entries) for instant zero-latency rendering.
 */
export const STARTER_POKEDEX_LIST: PokemonSummary[] = [
  { id: 1, name: 'bulbasaur', types: ['grass', 'poison'] },
  { id: 2, name: 'ivysaur', types: ['grass', 'poison'] },
  { id: 3, name: 'venusaur', types: ['grass', 'poison'] },
  { id: 4, name: 'charmander', types: ['fire'] },
  { id: 5, name: 'charmeleon', types: ['fire'] },
  { id: 6, name: 'charizard', types: ['fire', 'flying'] },
  { id: 7, name: 'squirtle', types: ['water'] },
  { id: 8, name: 'wartortle', types: ['water'] },
  { id: 9, name: 'blastoise', types: ['water'] },
  { id: 25, name: 'pikachu', types: ['electric'] },
  { id: 26, name: 'raichu', types: ['electric'] },
  { id: 39, name: 'jigglypuff', types: ['normal', 'fairy'] },
  { id: 52, name: 'meowth', types: ['normal'] },
  { id: 54, name: 'psyduck', types: ['water'] },
  { id: 59, name: 'arcanine', types: ['fire'] },
  { id: 65, name: 'alakazam', types: ['psychic'] },
  { id: 68, name: 'machamp', types: ['fighting'] },
  { id: 94, name: 'gengar', types: ['ghost', 'poison'] },
  { id: 130, name: 'gyarados', types: ['water', 'flying'] },
  { id: 131, name: 'lapras', types: ['water', 'ice'] },
  { id: 133, name: 'eevee', types: ['normal'] },
  { id: 143, name: 'snorlax', types: ['normal'] },
  { id: 149, name: 'dragonite', types: ['dragon', 'flying'] },
  { id: 150, name: 'mewtwo', types: ['psychic'] },
  { id: 151, name: 'mew', types: ['psychic'] },
  { id: 197, name: 'umbreon', types: ['dark'] },
  { id: 212, name: 'scizor', types: ['bug', 'steel'] },
  { id: 248, name: 'tyranitar', types: ['rock', 'dark'] },
  { id: 282, name: 'gardevoir', types: ['psychic', 'fairy'] },
  { id: 448, name: 'lucario', types: ['fighting', 'steel'] },
];

const FALLBACK_DETAILS: Record<number, Omit<PokemonDetail, 'id' | 'name' | 'types' | 'spriteUrl' | 'isLiveApi'>> = {
  1: {
    genus: 'Seed Pokémon',
    heightMeters: 0.7,
    weightKg: 6.9,
    baseExperience: 64,
    flavorText: 'A strange seed was planted on its back at birth. The plant sprouts and grows with this Pokémon.',
    stats: [
      { name: 'hp', shortName: 'HP ', value: 45 },
      { name: 'attack', shortName: 'ATK', value: 49 },
      { name: 'defense', shortName: 'DEF', value: 49 },
      { name: 'special-attack', shortName: 'SPA', value: 65 },
      { name: 'special-defense', shortName: 'SPD', value: 65 },
      { name: 'speed', shortName: 'SPE', value: 45 },
    ],
    abilities: [
      { name: 'overgrow', isHidden: false },
      { name: 'chlorophyll', isHidden: true },
    ],
    moves: [
      { name: 'tackle', learnMethod: 'level-up', level: 1 },
      { name: 'vine-whip', learnMethod: 'level-up', level: 3 },
      { name: 'razor-leaf', learnMethod: 'level-up', level: 12 },
      { name: 'solar-beam', learnMethod: 'level-up', level: 36 },
    ],
    evolutions: [
      { id: 1, name: 'bulbasaur' },
      { id: 2, name: 'ivysaur', trigger: 'Lv 16' },
      { id: 3, name: 'venusaur', trigger: 'Lv 32' },
    ],
  },
  4: {
    genus: 'Lizard Pokémon',
    heightMeters: 0.6,
    weightKg: 8.5,
    baseExperience: 62,
    flavorText: 'Obviously prefers hot places. When it rains, steam is said to spout from the tip of its tail.',
    stats: [
      { name: 'hp', shortName: 'HP ', value: 39 },
      { name: 'attack', shortName: 'ATK', value: 52 },
      { name: 'defense', shortName: 'DEF', value: 43 },
      { name: 'special-attack', shortName: 'SPA', value: 60 },
      { name: 'special-defense', shortName: 'SPD', value: 50 },
      { name: 'speed', shortName: 'SPE', value: 65 },
    ],
    abilities: [
      { name: 'blaze', isHidden: false },
      { name: 'solar-power', isHidden: true },
    ],
    moves: [
      { name: 'scratch', learnMethod: 'level-up', level: 1 },
      { name: 'ember', learnMethod: 'level-up', level: 4 },
      { name: 'flamethrower', learnMethod: 'level-up', level: 24 },
    ],
    evolutions: [
      { id: 4, name: 'charmander' },
      { id: 5, name: 'charmeleon', trigger: 'Lv 16' },
      { id: 6, name: 'charizard', trigger: 'Lv 36' },
    ],
  },
  25: {
    genus: 'Mouse Pokémon',
    heightMeters: 0.4,
    weightKg: 6.0,
    baseExperience: 112,
    flavorText: 'When several of these Pokémon gather, their electricity could build and cause lightning storms.',
    stats: [
      { name: 'hp', shortName: 'HP ', value: 35 },
      { name: 'attack', shortName: 'ATK', value: 55 },
      { name: 'defense', shortName: 'DEF', value: 40 },
      { name: 'special-attack', shortName: 'SPA', value: 50 },
      { name: 'special-defense', shortName: 'SPD', value: 50 },
      { name: 'speed', shortName: 'SPE', value: 90 },
    ],
    abilities: [
      { name: 'static', isHidden: false },
      { name: 'lightning-rod', isHidden: true },
    ],
    moves: [
      { name: 'quick-attack', learnMethod: 'level-up', level: 1 },
      { name: 'thunder-shock', learnMethod: 'level-up', level: 1 },
      { name: 'thunderbolt', learnMethod: 'level-up', level: 36 },
    ],
    evolutions: [
      { id: 172, name: 'pichu' },
      { id: 25, name: 'pikachu', trigger: 'Friendship' },
      { id: 26, name: 'raichu', trigger: 'Thunder Stone' },
    ],
  },
};

interface CompactStaticPokemonRecord {
  id: number;
  n: string;
  tp: string[];
  g: string;
  hm: number;
  wk: number;
  xp: number;
  ft: string;
  st: Array<{ s: string; v: number }>;
  ab: Array<{ n: string; h?: 1 }>;
  mv: Array<{ n: string; m: string; l: number }>;
  ev: Array<{ id: number; n: string; t?: string }>;
}

interface CompactMoveMeta {
  t: string;
  c: 'phy' | 'spc' | 'sta';
  p: number | null;
  a: number | null;
  pp: number;
  d: string;
}

export interface StaticMoveCatalogEntry {
  name: string;
  type: PokemonType;
  category: MoveCategory;
  power: number | null;
  accuracy: number | null;
  pp: number;
  effect: string;
}

export interface StaticAbilityEntry {
  id: number;
  name: string;
  effect: string;
}

export interface StaticItemEntry {
  id: number;
  name: string;
  category: string;
  cost: number;
  effect: string;
}

export interface StaticNatureEntry {
  id: number;
  name: string;
  increasedStat: string | null;
  decreasedStat: string | null;
  likesFlavor: string | null;
  hatesFlavor: string | null;
}

export interface StaticBerryEntry {
  id: number;
  name: string;
  growthTime: number;
  maxHarvest: number;
  sizeMm: number;
  naturalGiftPower: number;
  naturalGiftType: PokemonType;
}

const detailCache = new Map<number, PokemonDetail>();
let cachedFullIndex: PokemonSummary[] | null = null;
let staticDatasetPromise: Promise<CompactStaticPokemonRecord[]> | null = null;
let staticMovesPromise: Promise<Record<string, CompactMoveMeta>> | null = null;
let staticAbilitiesPromise: Promise<StaticAbilityEntry[]> | null = null;
let staticItemsPromise: Promise<StaticItemEntry[]> | null = null;
let staticNaturesPromise: Promise<StaticNatureEntry[]> | null = null;
let staticBerriesPromise: Promise<StaticBerryEntry[]> | null = null;

/**
 * @brief Lazily loads the bundled static 1025-entry Pokédex JSON chunk without any external API calls.
 * @return Promise resolving to the compact static record array.
 */
async function loadStaticPokedexDataset(): Promise<CompactStaticPokemonRecord[]> {
  if (!staticDatasetPromise) {
    staticDatasetPromise = import('./pokedexStatic.json').then(
      (mod) => (mod.default ?? mod) as CompactStaticPokemonRecord[],
    );
  }
  return staticDatasetPromise;
}

/**
 * @brief Lazily loads all 938 moves/skills from the static `movesStatic.json` bundle.
 * @return Promise resolving to sorted StaticMoveCatalogEntry array.
 */
export async function fetchAllMovesCatalog(): Promise<StaticMoveCatalogEntry[]> {
  const map = await loadStaticMovesCatalog();
  return Object.entries(map)
    .map(([name, meta]) => ({
      name,
      type: TYPE_CHART[meta.t as PokemonType] ? (meta.t as PokemonType) : 'normal',
      category: (meta.c === 'phy' ? 'physical' : meta.c === 'spc' ? 'special' : 'status') as MoveCategory,
      power: meta.p,
      accuracy: meta.a,
      pp: meta.pp,
      effect: meta.d,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * @brief Lazily loads all 374 Pokémon abilities from `abilitiesStatic.json`.
 * @return Promise resolving to StaticAbilityEntry array.
 */
export async function fetchAllAbilities(): Promise<StaticAbilityEntry[]> {
  if (!staticAbilitiesPromise) {
    staticAbilitiesPromise = import('./abilitiesStatic.json').then((mod) => {
      const raw = (mod.default ?? mod) as Array<{ id: number; n: string; d: string }>;
      return raw.map((r) => ({ id: r.id, name: r.n, effect: r.d }));
    });
  }
  return staticAbilitiesPromise;
}

/**
 * @brief Lazily loads all 2223 Pokémon items from `itemsStatic.json`.
 * @return Promise resolving to StaticItemEntry array.
 */
export async function fetchAllItems(): Promise<StaticItemEntry[]> {
  if (!staticItemsPromise) {
    staticItemsPromise = import('./itemsStatic.json').then((mod) => {
      const raw = (mod.default ?? mod) as Array<{ id: number; n: string; c: string; cost: number; d: string }>;
      return raw.map((r) => ({ id: r.id, name: r.n, category: r.c, cost: r.cost, effect: r.d }));
    });
  }
  return staticItemsPromise;
}

/**
 * @brief Lazily loads all 25 Pokémon natures from `naturesStatic.json`.
 * @return Promise resolving to StaticNatureEntry array.
 */
export async function fetchAllNatures(): Promise<StaticNatureEntry[]> {
  if (!staticNaturesPromise) {
    staticNaturesPromise = import('./naturesStatic.json').then((mod) => {
      const raw = (mod.default ?? mod) as Array<{
        id: number;
        n: string;
        up: string | null;
        down: string | null;
        like: string | null;
        hate: string | null;
      }>;
      return raw.map((r) => ({
        id: r.id,
        name: r.n,
        increasedStat: r.up,
        decreasedStat: r.down,
        likesFlavor: r.like,
        hatesFlavor: r.hate,
      }));
    });
  }
  return staticNaturesPromise;
}

/**
 * @brief Lazily loads all 68 Pokémon berries from `berriesStatic.json`.
 * @return Promise resolving to StaticBerryEntry array.
 */
export async function fetchAllBerries(): Promise<StaticBerryEntry[]> {
  if (!staticBerriesPromise) {
    staticBerriesPromise = import('./berriesStatic.json').then((mod) => {
      const raw = (mod.default ?? mod) as Array<{
        id: number;
        n: string;
        gt: number;
        mh: number;
        sz: number;
        ngp: number;
        ngt: string;
      }>;
      return raw.map((r) => ({
        id: r.id,
        name: r.n,
        growthTime: r.gt,
        maxHarvest: r.mh,
        sizeMm: r.sz,
        naturalGiftPower: r.ngp,
        naturalGiftType: TYPE_CHART[r.ngt as PokemonType] ? (r.ngt as PokemonType) : 'normal',
      }));
    });
  }
  return staticBerriesPromise;
}

/**
 * @brief Lazily loads the bundled static moves/skills metadata catalog without any external API calls.
 * @return Promise resolving to a map of move slug -> CompactMoveMeta.
 */
async function loadStaticMovesCatalog(): Promise<Record<string, CompactMoveMeta>> {
  if (!staticMovesPromise) {
    staticMovesPromise = import('./movesStatic.json').then(
      (mod) => (mod.default ?? mod) as Record<string, CompactMoveMeta>,
    );
  }
  return staticMovesPromise;
}

/**
 * @brief Expands a compact static Pokédex record into a full PokemonDetail object hydrated with skill metadata.
 * @param rec Compact record from `pokedexStatic.json`.
 * @param movesCatalog Optional static move metadata catalog.
 * @return Full PokemonDetail structure.
 */
function expandCompactRecord(
  rec: CompactStaticPokemonRecord,
  movesCatalog: Record<string, CompactMoveMeta> = {},
): PokemonDetail {
  const longStatNames: Record<string, string> = {
    'HP ': 'hp',
    ATK: 'attack',
    DEF: 'defense',
    SPA: 'special-attack',
    SPD: 'special-defense',
    SPE: 'speed',
  };
  return {
    id: rec.id,
    name: rec.n,
    types: rec.tp.filter((t): t is PokemonType => Boolean(TYPE_CHART[t as PokemonType])),
    genus: rec.g,
    heightMeters: rec.hm,
    weightKg: rec.wk,
    baseExperience: rec.xp,
    flavorText: rec.ft,
    stats: rec.st.map((s) => ({
      name: longStatNames[s.s] ?? s.s.toLowerCase(),
      shortName: s.s,
      value: s.v,
    })),
    abilities: rec.ab.map((a) => ({
      name: a.n,
      isHidden: a.h === 1,
    })),
    moves: rec.mv.map((m) => {
      const meta = movesCatalog[m.n];
      const moveType: PokemonType =
        meta && TYPE_CHART[meta.t as PokemonType] ? (meta.t as PokemonType) : 'normal';
      const category: MoveCategory =
        meta?.c === 'phy' ? 'physical' : meta?.c === 'spc' ? 'special' : 'status';
      return {
        name: m.n,
        learnMethod: m.m,
        level: m.l,
        type: moveType,
        category,
        power: meta?.p ?? null,
        accuracy: meta?.a ?? null,
        pp: meta?.pp ?? 15,
        effect: meta?.d ?? 'No effect details available.',
      };
    }),
    evolutions: rec.ev.map((e) => ({
      id: e.id,
      name: e.n,
      trigger: e.t,
    })),
    spriteUrl: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${rec.id}.png`,
    cryUrl: `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${rec.id}.ogg`,
    isLiveApi: false,
  };
}

/**
 * @brief Formats a Pokémon National Dex ID as `#0001` or `#0025`.
 * @param id Numeric Pokédex ID.
 * @return Zero-padded string prefixed with `#`.
 */
export function formatDexId(id: number): string {
  return `#${String(Math.max(1, Math.floor(id))).padStart(4, '0')}`;
}

/**
 * @brief Formats a hyphenated PokeAPI slug into Title Case.
 * @param slug Hyphenated identifier (e.g. `mr-mime`, `lightning-rod`).
 * @return Human-readable display string.
 */
export function formatPokemonName(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * @brief Computes combined type multiplier for an attacking type against 1 or 2 defending types.
 * @param atkType Attacking move type.
 * @param defTypes Defending Pokémon types (1 or 2).
 * @return Combined damage multiplier (0, 0.25, 0.5, 1, 2, or 4).
 */
export function getTypeMultiplier(atkType: PokemonType, defTypes: PokemonType[]): number {
  let mult = 1;
  for (const def of defTypes) {
    mult *= TYPE_CHART[atkType]?.[def] ?? 1;
  }
  return mult;
}

/**
 * @brief Computes offensive matchup buckets (super effective, resisted, immune) for a single attacking type.
 * @param atkType Attacking type.
 * @return Categorized defending types.
 */
export function computeOffensiveTypeEffectiveness(atkType: PokemonType): {
  super2x: PokemonType[];
  notVery05x: PokemonType[];
  immune0x: PokemonType[];
} {
  const super2x: PokemonType[] = [];
  const notVery05x: PokemonType[] = [];
  const immune0x: PokemonType[] = [];
  for (const def of ALL_POKEMON_TYPES) {
    const mult = getTypeMultiplier(atkType, [def]);
    if (mult === 0) immune0x.push(def);
    else if (mult >= 2) super2x.push(def);
    else if (mult < 1) notVery05x.push(def);
  }
  return { super2x, notVery05x, immune0x };
}

/**
 * @brief Computes defensive type effectiveness buckets (weaknesses, resistances, immunities) for a Pokémon's types.
 * @param types Array of 1 or 2 defensive Pokémon types.
 * @return Categorized multipliers for all 18 attacking types.
 */
export function computeDefensiveTypeEffectiveness(types: PokemonType[]): {
  weak4x: PokemonType[];
  weak2x: PokemonType[];
  resistHalf: PokemonType[];
  resistQuarter: PokemonType[];
  immune: PokemonType[];
} {
  const weak4x: PokemonType[] = [];
  const weak2x: PokemonType[] = [];
  const resistHalf: PokemonType[] = [];
  const resistQuarter: PokemonType[] = [];
  const immune: PokemonType[] = [];

  for (const atk of ALL_POKEMON_TYPES) {
    let mult = 1;
    for (const def of types) {
      const m = TYPE_CHART[atk]?.[def] ?? 1;
      mult *= m;
    }
    if (mult === 0) immune.push(atk);
    else if (mult >= 4) weak4x.push(atk);
    else if (mult >= 2) weak2x.push(atk);
    else if (mult <= 0.25) resistQuarter.push(atk);
    else if (mult < 1) resistHalf.push(atk);
  }

  return { weak4x, weak2x, resistHalf, resistQuarter, immune };
}

/**
 * @brief Filters a Pokédex summary list by search query (ID or name) and optional type filter.
 * @param list Source Pokémon summaries.
 * @param query Search text (name substring or numeric ID).
 * @param typeFilter Optional type filter ('all' or specific PokemonType).
 * @return Filtered array of PokemonSummary.
 */
export function filterPokedexList(
  list: PokemonSummary[],
  query: string,
  typeFilter: PokemonType | 'all' = 'all',
): PokemonSummary[] {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  return list.filter((p) => {
    if (typeFilter !== 'all' && !p.types.includes(typeFilter)) {
      return false;
    }
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || String(p.id) === q || String(p.id).padStart(4, '0').includes(q);
  });
}

/**
 * @brief Builds a deterministic offline fallback ASCII Pokéball portrait when sprite rendering is unavailable.
 * @param id National Pokédex ID.
 * @param name Pokémon name.
 * @return Multi-line ASCII art string.
 */
export function getFallbackAsciiPortrait(id: number, name: string): string {
  const label = `${formatDexId(id)} ${formatPokemonName(name)}`.slice(0, 22).padEnd(22, ' ');
  return [
    '        .::::::::::.        ',
    '     .::::::::::::::::.     ',
    '    ::::::::::::::::::::    ',
    '   :::::::.------.:::::::   ',
    '   ======(   ()   )======   ',
    '   :::::::`------`:::::::   ',
    '    ::::::::::::::::::::    ',
    '     `::::::::::::::::`     ',
    '        `::::::::::`        ',
    `  [ ${label} ]`,
  ].join('\n');
}

/**
 * @brief Converts a Pokémon sprite URL into monochrome ASCII art via an offscreen HTML5 Canvas.
 * @param spriteUrl Cross-origin sprite URL (e.g. PokeAPI official-artwork or front_default).
 * @param cols Target character width of the ASCII output.
 * @return Promise resolving to multi-line ASCII string, or null if image loading/canvas is blocked.
 */
export async function renderSpriteToAscii(spriteUrl: string, cols = 42): Promise<string | null> {
  if (typeof document === 'undefined' || !spriteUrl) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const aspect = img.height / Math.max(1, img.width);
        const rows = Math.max(12, Math.round(cols * aspect * 0.52));
        const canvas = document.createElement('canvas');
        canvas.width = cols;
        canvas.height = rows;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, cols, rows);
        ctx.drawImage(img, 0, 0, cols, rows);
        const data = ctx.getImageData(0, 0, cols, rows).data;
        const ramp = ' .:-=+*#%@';
        const lines: string[] = [];
        for (let y = 0; y < rows; y += 1) {
          let line = '';
          for (let x = 0; x < cols; x += 1) {
            const idx = (y * cols + x) * 4;
            const r = data[idx] ?? 0;
            const g = data[idx + 1] ?? 0;
            const b = data[idx + 2] ?? 0;
            const a = data[idx + 3] ?? 0;
            if (a < 32) {
              line += ' ';
            } else {
              const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
              const charIdx = Math.min(ramp.length - 1, Math.max(0, Math.round(lum * (ramp.length - 1))));
              line += ramp[charIdx];
            }
          }
          if (line.trim().length > 0) {
            lines.push(line.replace(/\s+$/, ''));
          }
        }
        resolve(lines.length > 0 ? lines.join('\n') : null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = spriteUrl;
  });
}

/**
 * @brief Extracts the numeric National Dex ID from a PokeAPI resource URL.
 * @param url PokeAPI URL ending in `/<id>/`.
 * @return Parsed integer ID or 0.
 */
function extractIdFromUrl(url: string): number {
  const match = url.match(/\/(\d+)\/?$/);
  return match ? Number(match[1]) : 0;
}

/**
 * @brief Flattens a recursive PokeAPI evolution-chain tree into an ordered list of evolution nodes.
 * @param chainRoot Root `chain` object from `/evolution-chain/<id>/`.
 * @return Linearized array of PokemonEvolutionNode.
 */
export function flattenEvolutionChain(chainRoot: {
  species?: { name?: string; url?: string };
  evolution_details?: Array<{ min_level?: number | null; trigger?: { name?: string }; item?: { name?: string } | null }>;
  evolves_to?: unknown[];
}): PokemonEvolutionNode[] {
  const out: PokemonEvolutionNode[] = [];

  const walk = (node: typeof chainRoot, isRoot: boolean) => {
    const name = node.species?.name ?? '';
    const id = extractIdFromUrl(node.species?.url ?? '');
    if (name && id > 0) {
      let trigger: string | undefined;
      if (!isRoot && Array.isArray(node.evolution_details) && node.evolution_details[0]) {
        const det = node.evolution_details[0];
        if (det.min_level) trigger = `Lv ${det.min_level}`;
        else if (det.item?.name) trigger = formatPokemonName(det.item.name);
        else if (det.trigger?.name) trigger = formatPokemonName(det.trigger.name);
      }
      out.push({ id, name, trigger });
    }
    if (Array.isArray(node.evolves_to)) {
      for (const child of node.evolves_to) {
        walk(child as typeof chainRoot, false);
      }
    }
  };

  walk(chainRoot, true);
  return out;
}

/**
 * @brief Loads the complete 1025-entry Pokédex directory (ID, name, and types) from the static frontend bundle.
 * @return Promise resolving to sorted PokemonSummary entries.
 */
export async function fetchPokedexDirectory(): Promise<PokemonSummary[]> {
  if (cachedFullIndex) return cachedFullIndex;
  try {
    const records = await loadStaticPokedexDataset();
    const mapped: PokemonSummary[] = records.map((rec) => ({
      id: rec.id,
      name: rec.n,
      types: rec.tp.filter((t): t is PokemonType => Boolean(TYPE_CHART[t as PokemonType])),
      bst: rec.st.reduce((sum, s) => sum + s.v, 0),
    }));
    cachedFullIndex = mapped.length > 0 ? mapped : STARTER_POKEDEX_LIST;
    return cachedFullIndex;
  } catch {
    return STARTER_POKEDEX_LIST;
  }
}

/**
 * @brief Resolves types for a Pokémon ID from the static frontend Pokédex bundle.
 * @param id National Pokédex ID.
 * @return Promise resolving to PokemonType[].
 */
export async function fetchPokemonTypes(id: number): Promise<PokemonType[]> {
  const cached = detailCache.get(id);
  if (cached) return cached.types;
  try {
    const records = await loadStaticPokedexDataset();
    const found = records.find((r) => r.id === id);
    if (!found) return [];
    return found.tp.filter((t): t is PokemonType => Boolean(TYPE_CHART[t as PokemonType]));
  } catch {
    return [];
  }
}

/**
 * @brief Loads complete Pokédex data (stats, abilities, moves, flavor text, evolutions) from static frontend JSON.
 * @param idOrName Numeric Pokédex ID or lowercase slug.
 * @return Promise resolving to PokemonDetail.
 */
export async function fetchPokemonDetail(idOrName: number | string): Promise<PokemonDetail> {
  const numericKey = typeof idOrName === 'number' ? idOrName : Number(idOrName);
  if (Number.isInteger(numericKey) && detailCache.has(numericKey)) {
    return detailCache.get(numericKey)!;
  }

  try {
    const [records, movesCatalog] = await Promise.all([
      loadStaticPokedexDataset(),
      loadStaticMovesCatalog(),
    ]);
    const slug = String(idOrName).toLowerCase();
    const found = Number.isInteger(numericKey)
      ? records.find((r) => r.id === numericKey)
      : records.find((r) => r.n.toLowerCase() === slug);
    if (found) {
      const detail = expandCompactRecord(found, movesCatalog);
      detailCache.set(detail.id, detail);
      return detail;
    }
  } catch {
    // Fall through to starter fallback below
  }

  const starter =
    STARTER_POKEDEX_LIST.find((p) => p.id === numericKey || p.name === String(idOrName).toLowerCase()) ??
    STARTER_POKEDEX_LIST[0];
  const extra = FALLBACK_DETAILS[starter.id];
  return {
    id: starter.id,
    name: starter.name,
    types: starter.types,
    genus: extra?.genus ?? 'Pokémon',
    heightMeters: extra?.heightMeters ?? 0.8,
    weightKg: extra?.weightKg ?? 12.0,
    baseExperience: extra?.baseExperience ?? 100,
    flavorText: extra?.flavorText ?? 'Offline Pokédex entry.',
    stats: extra?.stats ?? [
      { name: 'hp', shortName: 'HP ', value: 60 },
      { name: 'attack', shortName: 'ATK', value: 65 },
      { name: 'defense', shortName: 'DEF', value: 60 },
      { name: 'special-attack', shortName: 'SPA', value: 65 },
      { name: 'special-defense', shortName: 'SPD', value: 60 },
      { name: 'speed', shortName: 'SPE', value: 65 },
    ],
    abilities: extra?.abilities ?? [{ name: 'overgrow', isHidden: false }],
    moves: extra?.moves ?? [{ name: 'tackle', learnMethod: 'level-up', level: 1 }],
    evolutions: extra?.evolutions ?? [{ id: starter.id, name: starter.name }],
    spriteUrl: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${starter.id}.png`,
    isLiveApi: false,
  };
}
