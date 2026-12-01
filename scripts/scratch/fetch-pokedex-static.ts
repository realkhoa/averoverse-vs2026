/**
 * @file scripts/scratch/fetch-pokedex-static.ts
 * @brief Fetches all 1025 National Pokédex entries from PokéAPI v2 and writes a compact static JSON dataset
 *        to `src/pokemon/pokedexStatic.json` for zero-latency offline frontend rendering.
 * @details Uses bounded concurrency (24 workers) with automatic retries, caches evolution chains by URL
 *          to avoid redundant fetches, and logs progress every 50 entries.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface CompactStat {
  /** Short stat label: HP, ATK, DEF, SPA, SPD, SPE. */
  s: string;
  /** Base stat integer value. */
  v: number;
}

interface CompactAbility {
  /** Ability slug. */
  n: string;
  /** True if hidden ability. */
  h?: 1;
}

interface CompactMove {
  /** Move slug. */
  n: string;
  /** Learn method (level-up, machine, egg, etc.). */
  m: string;
  /** Level learned (0 if non-level-up). */
  l: number;
}

interface CompactEvolution {
  /** National Pokédex ID. */
  id: number;
  /** Species slug. */
  n: string;
  /** Optional trigger label (e.g. "Lv 16"). */
  t?: string;
}

interface CompactPokemonRecord {
  id: number;
  n: string;
  tp: string[];
  g: string;
  hm: number;
  wk: number;
  xp: number;
  ft: string;
  st: CompactStat[];
  ab: CompactAbility[];
  mv: CompactMove[];
  ev: CompactEvolution[];
}

const POKEAPI_BASE = 'https://pokeapi.co/api/v2';
const TOTAL_POKEMON = 1025;
const CONCURRENCY = 24;

const SHORT_STAT_MAP: Record<string, string> = {
  hp: 'HP ',
  attack: 'ATK',
  defense: 'DEF',
  'special-attack': 'SPA',
  'special-defense': 'SPD',
  speed: 'SPE',
};

/**
 * @brief Fetches a JSON endpoint with bounded retry and timeout.
 * @param url Target URL.
 * @param retries Number of retry attempts.
 * @return Parsed JSON payload.
 * @throws Error when all retry attempts fail.
 */
async function fetchJsonWithRetry<T>(url: string, retries = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} for ${url}`);
      }
      return (await resp.json()) as T;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 250 * attempt));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/**
 * @brief Extracts numeric ID from a PokéAPI resource URL.
 * @param url Resource URL ending with `/<id>/`.
 * @return Numeric ID or 0.
 */
function extractIdFromUrl(url: string): number {
  const m = url.match(/\/(\d+)\/?$/);
  return m ? Number(m[1]) : 0;
}

/**
 * @brief Formats a hyphenated slug into Title Case.
 * @param slug Hyphenated string.
 * @return Title-cased display string.
 */
function formatSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

/**
 * @brief Flattens a recursive PokéAPI evolution chain into an ordered compact array.
 * @param chainRoot Root `chain` object.
 * @return Array of CompactEvolution nodes.
 */
function flattenEvolution(chainRoot: {
  species?: { name?: string; url?: string };
  evolution_details?: Array<{ min_level?: number | null; trigger?: { name?: string }; item?: { name?: string } | null }>;
  evolves_to?: unknown[];
}): CompactEvolution[] {
  const out: CompactEvolution[] = [];
  const walk = (node: typeof chainRoot, isRoot: boolean) => {
    const n = node.species?.name ?? '';
    const id = extractIdFromUrl(node.species?.url ?? '');
    if (n && id > 0) {
      let t: string | undefined;
      if (!isRoot && Array.isArray(node.evolution_details) && node.evolution_details[0]) {
        const det = node.evolution_details[0];
        if (det.min_level) t = `Lv ${det.min_level}`;
        else if (det.item?.name) t = formatSlug(det.item.name);
        else if (det.trigger?.name) t = formatSlug(det.trigger.name);
      }
      out.push(t ? { id, n, t } : { id, n });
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

const evoCache = new Map<string, Promise<CompactEvolution[]>>();

/**
 * @brief Loads and caches a flattened evolution chain by URL.
 * @param url PokéAPI evolution-chain URL.
 * @return Promise resolving to CompactEvolution[].
 */
function getEvolutionChain(url: string): Promise<CompactEvolution[]> {
  const existing = evoCache.get(url);
  if (existing) return existing;
  const p = fetchJsonWithRetry<{ chain?: Parameters<typeof flattenEvolution>[0] }>(url)
    .then((json) => (json.chain ? flattenEvolution(json.chain) : []))
    .catch(() => []);
  evoCache.set(url, p);
  return p;
}

/**
 * @brief Fetches and normalizes a single Pokémon + species + evolution chain into a compact record.
 * @param id National Pokédex ID (1..1025).
 * @return CompactPokemonRecord.
 */
async function fetchCompactPokemon(id: number): Promise<CompactPokemonRecord> {
  const poke = await fetchJsonWithRetry<{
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
    species?: { url?: string };
  }>(`${POKEAPI_BASE}/pokemon/${id}`);

  let genus = 'Pokémon';
  let flavorText = 'No Pokédex description available.';
  let evolutions: CompactEvolution[] = [{ id: poke.id, n: poke.name }];

  if (poke.species?.url) {
    try {
      const sp = await fetchJsonWithRetry<{
        genera?: Array<{ genus: string; language: { name: string } }>;
        flavor_text_entries?: Array<{ flavor_text: string; language: { name: string } }>;
        evolution_chain?: { url?: string };
      }>(poke.species.url);
      const enGenus = sp.genera?.find((g) => g.language.name === 'en');
      if (enGenus) genus = enGenus.genus;
      const enFlavor = sp.flavor_text_entries?.find((f) => f.language.name === 'en');
      if (enFlavor) {
        flavorText = enFlavor.flavor_text.replace(/[\n\f\r]+/g, ' ').trim();
      }
      if (sp.evolution_chain?.url) {
        const chain = await getEvolutionChain(sp.evolution_chain.url);
        if (chain.length > 0) evolutions = chain;
      }
    } catch {
      // Keep partial species fallback
    }
  }

  const moves: CompactMove[] = poke.moves
    .map((m) => {
      const det =
        m.version_group_details.find((d) => d.move_learn_method.name === 'level-up') ??
        m.version_group_details[0];
      return {
        n: m.move.name,
        m: det?.move_learn_method.name ?? 'other',
        l: det?.level_learned_at ?? 0,
      };
    })
    .sort((a, b) => a.l - b.l || a.n.localeCompare(b.n))
    .slice(0, 24);

  return {
    id: poke.id,
    n: poke.name,
    tp: poke.types.map((t) => t.type.name),
    g: genus,
    hm: Math.round((poke.height / 10) * 100) / 100,
    wk: Math.round((poke.weight / 10) * 100) / 100,
    xp: poke.base_experience ?? 0,
    ft: flavorText,
    st: poke.stats.map((s) => ({
      s: SHORT_STAT_MAP[s.stat.name] ?? s.stat.name.slice(0, 3).toUpperCase(),
      v: s.base_stat,
    })),
    ab: poke.abilities.map((a) => (a.is_hidden ? { n: a.ability.name, h: 1 } : { n: a.ability.name })),
    mv: moves,
    ev: evolutions,
  };
}

interface CompactMoveMeta {
  /** Move elemental type. */
  t: string;
  /** Damage class: p=physical, s=special, st=status. */
  c: 'phy' | 'spc' | 'sta';
  /** Base power (null if non-damaging). */
  p: number | null;
  /** Accuracy percentage (null if never misses). */
  a: number | null;
  /** Power Points. */
  pp: number;
  /** Concise English effect description. */
  d: string;
}

/**
 * @brief Fetches metadata for all unique move slugs referenced in the Pokédex dataset.
 * @param moveSlugs Array of unique move slugs.
 * @return Map-like object keyed by move slug.
 */
async function fetchMovesCatalog(moveSlugs: string[]): Promise<Record<string, CompactMoveMeta>> {
  const catalog: Record<string, CompactMoveMeta> = {};
  let idx = 0;
  let completed = 0;
  const total = moveSlugs.length;

  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (true) {
      const i = idx;
      idx += 1;
      if (i >= total) break;
      const slug = moveSlugs[i];
      try {
        const mv = await fetchJsonWithRetry<{
          type?: { name?: string };
          damage_class?: { name?: string };
          power?: number | null;
          accuracy?: number | null;
          pp?: number | null;
          effect_entries?: Array<{ short_effect?: string; language?: { name?: string } }>;
          flavor_text_entries?: Array<{ flavor_text?: string; language?: { name?: string } }>;
          effect_chance?: number | null;
        }>(`${POKEAPI_BASE}/move/${slug}`);

        const rawClass = mv.damage_class?.name ?? 'status';
        const c: 'phy' | 'spc' | 'sta' =
          rawClass === 'physical' ? 'phy' : rawClass === 'special' ? 'spc' : 'sta';
        const shortEff = mv.effect_entries?.find((e) => e.language?.name === 'en')?.short_effect;
        const flavor = mv.flavor_text_entries?.find((f) => f.language?.name === 'en')?.flavor_text;
        let desc = (shortEff || flavor || 'No effect details.').replace(/[\n\f\r]+/g, ' ').trim();
        if (mv.effect_chance != null) {
          desc = desc.replace(/\$effect_chance/g, String(mv.effect_chance));
        }

        catalog[slug] = {
          t: mv.type?.name ?? 'normal',
          c,
          p: mv.power ?? null,
          a: mv.accuracy ?? null,
          pp: mv.pp ?? 0,
          d: desc,
        };
      } catch {
        catalog[slug] = { t: 'normal', c: 'sta', p: null, a: null, pp: 10, d: 'Move data unavailable.' };
      }
      completed += 1;
      if (completed % 100 === 0 || completed === total) {
        console.log(`[Moves Fetch] ${completed}/${total} (${Math.round((completed / total) * 100)}%)`);
      }
    }
  });

  await Promise.all(workers);
  return catalog;
}

/**
 * @brief Main script entrypoint fetching all 1025 Pokémon and referenced moves into static JSON files.
 */
async function main() {
  const results: CompactPokemonRecord[] = new Array(TOTAL_POKEMON);
  let nextId = 1;
  let completed = 0;

  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (true) {
      const id = nextId;
      nextId += 1;
      if (id > TOTAL_POKEMON) break;
      const rec = await fetchCompactPokemon(id);
      results[id - 1] = rec;
      completed += 1;
      if (completed % 50 === 0 || completed === TOTAL_POKEMON) {
        console.log(`[Pokedex Fetch] ${completed}/${TOTAL_POKEMON} (${Math.round((completed / TOTAL_POKEMON) * 100)}%)`);
      }
    }
  });

  await Promise.all(workers);

  const outPath = resolve(process.cwd(), 'src/pokemon/pokedexStatic.json');
  writeFileSync(outPath, JSON.stringify(results));
  console.log(`Wrote ${results.length} records to ${outPath}`);

  const uniqueMoves = Array.from(new Set(results.flatMap((r) => r.mv.map((m) => m.n)))).sort();
  console.log(`Fetching ${uniqueMoves.length} unique moves...`);
  const movesCatalog = await fetchMovesCatalog(uniqueMoves);
  const movesPath = resolve(process.cwd(), 'src/pokemon/movesStatic.json');
  writeFileSync(movesPath, JSON.stringify(movesCatalog));
  console.log(`Wrote ${Object.keys(movesCatalog).length} moves to ${movesPath}`);
}

void main();
