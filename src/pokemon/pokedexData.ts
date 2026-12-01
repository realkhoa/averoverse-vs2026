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

export interface PokemonMoveInfo {
  name: string;
  learnMethod: string;
  level: number;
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

const POKEAPI_BASE = 'https://pokeapi.co/api/v2';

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

const detailCache = new Map<number, PokemonDetail>();
let cachedFullIndex: PokemonSummary[] | null = null;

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
 * @brief Fetches the National Pokédex name/ID directory from PokeAPI GraphQL or REST, preserving starter types.
 * @details Uses PokeAPI REST `/pokemon?limit=1025` for fast directory indexing and hydrates types on demand
 *          or from the starter list so list rendering stays lightweight.
 * @return Promise resolving to sorted PokemonSummary entries.
 */
export async function fetchPokedexDirectory(): Promise<PokemonSummary[]> {
  if (cachedFullIndex) return cachedFullIndex;
  const starterById = new Map(STARTER_POKEDEX_LIST.map((p) => [p.id, p]));

  try {
    const resp = await fetch(`${POKEAPI_BASE}/pokemon?limit=1025`);
    if (!resp.ok) return STARTER_POKEDEX_LIST;
    const json = (await resp.json()) as { results?: Array<{ name: string; url: string }> };
    const merged: PokemonSummary[] = [];
    for (const item of json.results ?? []) {
      const id = extractIdFromUrl(item.url);
      if (id <= 0) continue;
      const starter = starterById.get(id);
      merged.push({
        id,
        name: item.name,
        types: starter?.types ?? [],
      });
    }
    cachedFullIndex = merged.length > 0 ? merged : STARTER_POKEDEX_LIST;
    return cachedFullIndex;
  } catch {
    return STARTER_POKEDEX_LIST;
  }
}

/**
 * @brief Fetches only the types for a Pokémon summary if not yet populated in the directory.
 * @param id National Pokédex ID.
 * @return Promise resolving to PokemonType[] (or empty array on error).
 */
export async function fetchPokemonTypes(id: number): Promise<PokemonType[]> {
  const cached = detailCache.get(id);
  if (cached) return cached.types;
  try {
    const resp = await fetch(`${POKEAPI_BASE}/pokemon/${id}`);
    if (!resp.ok) return [];
    const data = (await resp.json()) as { types?: Array<{ type?: { name?: string } }> };
    return (data.types ?? [])
      .map((t) => t.type?.name as PokemonType)
      .filter((t) => Boolean(t && TYPE_CHART[t]));
  } catch {
    return [];
  }
}

/**
 * @brief Fetches complete Pokédex data (stats, abilities, moves, flavor text, evolutions) for a Pokémon ID or name.
 * @param idOrName Numeric Pokédex ID or lowercase slug.
 * @return Promise resolving to PokemonDetail (with offline starter fallback when network is unavailable).
 */
export async function fetchPokemonDetail(idOrName: number | string): Promise<PokemonDetail> {
  const numericKey = typeof idOrName === 'number' ? idOrName : Number(idOrName);
  if (Number.isInteger(numericKey) && detailCache.has(numericKey)) {
    return detailCache.get(numericKey)!;
  }

  try {
    const pokeResp = await fetch(`${POKEAPI_BASE}/pokemon/${String(idOrName).toLowerCase()}`);
    if (!pokeResp.ok) {
      throw new Error(`PokeAPI returned ${pokeResp.status}`);
    }
    const poke = (await pokeResp.json()) as {
      id: number;
      name: string;
      height: number;
      weight: number;
      base_experience: number | null;
      types: Array<{ type: { name: string } }>;
      stats: Array<{ base_stat: number; stat: { name: string } }>;
      abilities: Array<{ is_hidden: boolean; ability: { name: string } }>;
      moves: Array<{
        move: { name: string };
        version_group_details: Array<{ level_learned_at: number; move_learn_method: { name: string } }>;
      }>;
      sprites?: {
        front_default?: string | null;
        other?: { 'official-artwork'?: { front_default?: string | null } };
      };
      cries?: { latest?: string | null };
      species?: { url?: string };
    };

    let genus = 'Pokémon';
    let flavorText = 'No Pokédex description available.';
    let evolutions: PokemonEvolutionNode[] = [{ id: poke.id, name: poke.name }];

    if (poke.species?.url) {
      try {
        const spResp = await fetch(poke.species.url);
        if (spResp.ok) {
          const sp = (await spResp.json()) as {
            genera?: Array<{ genus: string; language: { name: string } }>;
            flavor_text_entries?: Array<{ flavor_text: string; language: { name: string } }>;
            evolution_chain?: { url?: string };
          };
          const enGenus = sp.genera?.find((g) => g.language.name === 'en');
          if (enGenus) genus = enGenus.genus;
          const enFlavor = sp.flavor_text_entries?.find((f) => f.language.name === 'en');
          if (enFlavor) {
            flavorText = enFlavor.flavor_text.replace(/[\n\f\r]+/g, ' ').trim();
          }
          if (sp.evolution_chain?.url) {
            const evoResp = await fetch(sp.evolution_chain.url);
            if (evoResp.ok) {
              const evoJson = (await evoResp.json()) as { chain?: Parameters<typeof flattenEvolutionChain>[0] };
              if (evoJson.chain) {
                evolutions = flattenEvolutionChain(evoJson.chain);
              }
            }
          }
        }
      } catch {
        // Keep partial species fallback cleanly
      }
    }

    const shortStatMap: Record<string, string> = {
      hp: 'HP ',
      attack: 'ATK',
      defense: 'DEF',
      'special-attack': 'SPA',
      'special-defense': 'SPD',
      speed: 'SPE',
    };

    const parsedMoves: PokemonMoveInfo[] = poke.moves
      .map((m) => {
        const lvlDetail =
          m.version_group_details.find((d) => d.move_learn_method.name === 'level-up') ??
          m.version_group_details[0];
        return {
          name: m.move.name,
          learnMethod: lvlDetail?.move_learn_method.name ?? 'other',
          level: lvlDetail?.level_learned_at ?? 0,
        };
      })
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
      .slice(0, 16);

    const detail: PokemonDetail = {
      id: poke.id,
      name: poke.name,
      types: poke.types
        .map((t) => t.type.name as PokemonType)
        .filter((t) => Boolean(TYPE_CHART[t])),
      genus,
      heightMeters: Math.round((poke.height / 10) * 100) / 100,
      weightKg: Math.round((poke.weight / 10) * 100) / 100,
      baseExperience: poke.base_experience ?? 0,
      flavorText,
      stats: poke.stats.map((s) => ({
        name: s.stat.name,
        shortName: shortStatMap[s.stat.name] ?? s.stat.name.slice(0, 3).toUpperCase(),
        value: s.base_stat,
      })),
      abilities: poke.abilities.map((a) => ({
        name: a.ability.name,
        isHidden: a.is_hidden,
      })),
      moves: parsedMoves,
      evolutions,
      spriteUrl:
        poke.sprites?.front_default ??
        poke.sprites?.other?.['official-artwork']?.front_default ??
        `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${poke.id}.png`,
      cryUrl: poke.cries?.latest ?? undefined,
      isLiveApi: true,
    };

    detailCache.set(detail.id, detail);
    return detail;
  } catch {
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
      flavorText: extra?.flavorText ?? 'Offline Pokédex entry. Connect to the internet to load live PokéAPI data.',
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
}
