/**
 * @file scripts/scratch/fetch-pokedex-static.ts
 * @brief Fetches complete static datasets from PokéAPI v2 (Pokémon, Moves, Abilities, Items, Natures, Berries)
 *        and writes compact JSON files into `src/pokemon/` for 100% offline frontend usage.
 * @details Uses bounded concurrency (24 workers) with retries, caches evolution chains, and logs progress.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface CompactStat {
  s: string;
  v: number;
}

interface CompactAbility {
  n: string;
  h?: 1;
}

interface CompactMove {
  n: string;
  m: string;
  l: number;
}

interface CompactEvolution {
  id: number;
  n: string;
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

interface CompactMoveMeta {
  t: string;
  c: 'phy' | 'spc' | 'sta';
  p: number | null;
  a: number | null;
  pp: number;
  d: string;
}

interface CompactAbilityMeta {
  id: number;
  n: string;
  d: string;
}

interface CompactItemMeta {
  id: number;
  n: string;
  c: string;
  cost: number;
  d: string;
}

interface CompactNatureMeta {
  id: number;
  n: string;
  up: string | null;
  down: string | null;
  like: string | null;
  hate: string | null;
}

interface CompactBerryMeta {
  id: number;
  n: string;
  gt: number;
  mh: number;
  sz: number;
  ngp: number;
  ngt: string;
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
 * @brief Runs an async worker pool over an array of items with periodic progress logging.
 * @param label Log prefix label.
 * @param items Input items to process.
 * @param workerFn Per-item async handler.
 */
async function runPool<T>(
  label: string,
  items: T[],
  workerFn: (item: T) => Promise<void>,
): Promise<void> {
  let idx = 0;
  let completed = 0;
  const total = items.length;
  const step = Math.max(25, Math.min(200, Math.floor(total / 10) || 25));

  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (true) {
      const i = idx;
      idx += 1;
      if (i >= total) break;
      await workerFn(items[i]);
      completed += 1;
      if (completed % step === 0 || completed === total) {
        console.log(`[${label}] ${completed}/${total} (${Math.round((completed / total) * 100)}%)`);
      }
    }
  });

  await Promise.all(workers);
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

/**
 * @brief Fetches a paginated index of `{ name, url }` entries from a PokéAPI list endpoint.
 * @param resource Endpoint name (e.g. `move`, `ability`, `item`, `nature`, `berry`).
 * @return Array of `{ name, url }`.
 */
async function fetchResourceList(resource: string): Promise<Array<{ name: string; url: string }>> {
  const data = await fetchJsonWithRetry<{ results?: Array<{ name: string; url: string }> }>(
    `${POKEAPI_BASE}/${resource}?limit=5000`,
  );
  return data.results ?? [];
}

/**
 * @brief Main script entrypoint fetching all PokéAPI resources into static JSON files under `src/pokemon/`.
 */
async function main() {
  const pokemonIds = Array.from({ length: TOTAL_POKEMON }, (_, i) => i + 1);
  const pokemonResults: CompactPokemonRecord[] = new Array(TOTAL_POKEMON);
  await runPool('Pokedex', pokemonIds, async (id) => {
    pokemonResults[id - 1] = await fetchCompactPokemon(id);
  });
  writeFileSync(resolve(process.cwd(), 'src/pokemon/pokedexStatic.json'), JSON.stringify(pokemonResults));
  console.log(`Saved ${pokemonResults.length} Pokémon to src/pokemon/pokedexStatic.json`);

  // Fetch ALL Moves
  const moveEntries = await fetchResourceList('move');
  const movesCatalog: Record<string, CompactMoveMeta> = {};
  await runPool('Moves', moveEntries, async (entry) => {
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
      }>(entry.url);
      const rawClass = mv.damage_class?.name ?? 'status';
      const c: 'phy' | 'spc' | 'sta' =
        rawClass === 'physical' ? 'phy' : rawClass === 'special' ? 'spc' : 'sta';
      const shortEff = mv.effect_entries?.find((e) => e.language?.name === 'en')?.short_effect;
      const flavor = mv.flavor_text_entries?.find((f) => f.language?.name === 'en')?.flavor_text;
      let desc = (shortEff || flavor || 'No effect details.').replace(/[\n\f\r]+/g, ' ').trim();
      if (mv.effect_chance != null) {
        desc = desc.replace(/\$effect_chance/g, String(mv.effect_chance));
      }
      movesCatalog[entry.name] = {
        t: mv.type?.name ?? 'normal',
        c,
        p: mv.power ?? null,
        a: mv.accuracy ?? null,
        pp: mv.pp ?? 0,
        d: desc,
      };
    } catch {
      movesCatalog[entry.name] = { t: 'normal', c: 'sta', p: null, a: null, pp: 10, d: 'Move data unavailable.' };
    }
  });
  writeFileSync(resolve(process.cwd(), 'src/pokemon/movesStatic.json'), JSON.stringify(movesCatalog));
  console.log(`Saved ${Object.keys(movesCatalog).length} moves to src/pokemon/movesStatic.json`);

  // Fetch ALL Abilities
  const abilityEntries = await fetchResourceList('ability');
  const abilitiesList: CompactAbilityMeta[] = [];
  await runPool('Abilities', abilityEntries, async (entry) => {
    try {
      const ab = await fetchJsonWithRetry<{
        id: number;
        name: string;
        effect_entries?: Array<{ short_effect?: string; language?: { name?: string } }>;
        flavor_text_entries?: Array<{ flavor_text?: string; language?: { name?: string } }>;
      }>(entry.url);
      const shortEff = ab.effect_entries?.find((e) => e.language?.name === 'en')?.short_effect;
      const flavor = ab.flavor_text_entries?.find((f) => f.language?.name === 'en')?.flavor_text;
      abilitiesList.push({
        id: ab.id,
        n: ab.name,
        d: (shortEff || flavor || 'No ability description.').replace(/[\n\f\r]+/g, ' ').trim(),
      });
    } catch {
      // Skip malformed entry
    }
  });
  abilitiesList.sort((a, b) => a.id - b.id);
  writeFileSync(resolve(process.cwd(), 'src/pokemon/abilitiesStatic.json'), JSON.stringify(abilitiesList));
  console.log(`Saved ${abilitiesList.length} abilities to src/pokemon/abilitiesStatic.json`);

  // Fetch ALL Items
  const itemEntries = await fetchResourceList('item');
  const itemsList: CompactItemMeta[] = [];
  await runPool('Items', itemEntries, async (entry) => {
    try {
      const it = await fetchJsonWithRetry<{
        id: number;
        name: string;
        cost?: number;
        category?: { name?: string };
        effect_entries?: Array<{ short_effect?: string; language?: { name?: string } }>;
        flavor_text_entries?: Array<{ text?: string; language?: { name?: string } }>;
      }>(entry.url);
      const shortEff = it.effect_entries?.find((e) => e.language?.name === 'en')?.short_effect;
      const flavor = it.flavor_text_entries?.find((f) => f.language?.name === 'en')?.text;
      itemsList.push({
        id: it.id,
        n: it.name,
        c: it.category?.name ?? 'misc',
        cost: it.cost ?? 0,
        d: (shortEff || flavor || 'No item description.').replace(/[\n\f\r]+/g, ' ').trim(),
      });
    } catch {
      // Skip malformed entry
    }
  });
  itemsList.sort((a, b) => a.id - b.id);
  writeFileSync(resolve(process.cwd(), 'src/pokemon/itemsStatic.json'), JSON.stringify(itemsList));
  console.log(`Saved ${itemsList.length} items to src/pokemon/itemsStatic.json`);

  // Fetch ALL Natures
  const natureEntries = await fetchResourceList('nature');
  const naturesList: CompactNatureMeta[] = [];
  await runPool('Natures', natureEntries, async (entry) => {
    const nt = await fetchJsonWithRetry<{
      id: number;
      name: string;
      increased_stat?: { name?: string } | null;
      decreased_stat?: { name?: string } | null;
      likes_flavor?: { name?: string } | null;
      hates_flavor?: { name?: string } | null;
    }>(entry.url);
    naturesList.push({
      id: nt.id,
      n: nt.name,
      up: nt.increased_stat?.name ?? null,
      down: nt.decreased_stat?.name ?? null,
      like: nt.likes_flavor?.name ?? null,
      hate: nt.hates_flavor?.name ?? null,
    });
  });
  naturesList.sort((a, b) => a.id - b.id);
  writeFileSync(resolve(process.cwd(), 'src/pokemon/naturesStatic.json'), JSON.stringify(naturesList));
  console.log(`Saved ${naturesList.length} natures to src/pokemon/naturesStatic.json`);

  // Fetch ALL Berries
  const berryEntries = await fetchResourceList('berry');
  const berriesList: CompactBerryMeta[] = [];
  await runPool('Berries', berryEntries, async (entry) => {
    const br = await fetchJsonWithRetry<{
      id: number;
      name: string;
      growth_time: number;
      max_harvest: number;
      size: number;
      natural_gift_power: number;
      natural_gift_type?: { name?: string };
    }>(entry.url);
    berriesList.push({
      id: br.id,
      n: br.name,
      gt: br.growth_time,
      mh: br.max_harvest,
      sz: br.size,
      ngp: br.natural_gift_power,
      ngt: br.natural_gift_type?.name ?? 'normal',
    });
  });
  berriesList.sort((a, b) => a.id - b.id);
  writeFileSync(resolve(process.cwd(), 'src/pokemon/berriesStatic.json'), JSON.stringify(berriesList));
  console.log(`Saved ${berriesList.length} berries to src/pokemon/berriesStatic.json`);
}

void main();
