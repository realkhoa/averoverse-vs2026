/**
 * @file export-species-base-stats.ts
 * @brief Extracts canonical Pokédex base stat spreads (`[hp, atk, def, spa, spd, spe]`) into a compact JSON lookup map.
 * @details Reads `src/pokemon/pokedexStatic.json` and emits `src/pokemon/speciesBaseStatsStatic.json` keyed by numeric
 *          Pokédex ID so runtime engines and Cloudflare Workers can enforce canonical species base-stat caps in
 *          Battle Tower and PvP without bundling the full 1.4 MB `pokedexStatic.json` file.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** @brief Raw stat entry inside `pokedexStatic.json`. */
interface RawPokedexStatEntry {
  s: string;
  v: number;
}

/** @brief Raw Pokémon entry inside `pokedexStatic.json`. */
interface RawPokedexSpeciesEntry {
  id: number;
  n: string;
  st: RawPokedexStatEntry[];
}

/** @brief Compact 6-tuple `[hp, atk, def, spa, spd, spe]` matching base stat order. */
type CompactBaseStatTuple = [number, number, number, number, number, number];

/**
 * @brief Converts raw `st` stat entries from `pokedexStatic.json` into a normalized 6-stat tuple.
 * @param stats Raw array of `{ s, v }` stat records.
 * @return Ordered tuple `[hp, atk, def, spa, spd, spe]`.
 * @throws Error When any of the six canonical stat keys is missing or non-finite.
 */
export function extractStatTuple(stats: RawPokedexStatEntry[]): CompactBaseStatTuple {
  const byKey: Record<string, number> = {};
  for (const row of stats) {
    byKey[row.s.trim().toUpperCase()] = Math.max(1, Math.floor(row.v));
  }
  const orderedKeys = ['HP', 'ATK', 'DEF', 'SPA', 'SPD', 'SPE'] as const;
  const tuple = orderedKeys.map((key) => {
    const val = byKey[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new Error(`Missing stat "${key}" in pokedexStatic entry`);
    }
    return val;
  });
  return tuple as CompactBaseStatTuple;
}

/**
 * @brief Builds and writes `src/pokemon/speciesBaseStatsStatic.json` from `src/pokemon/pokedexStatic.json`.
 * @return Summary statistics (`count` and `bytes`) written to disk.
 */
export function runExport(): { count: number; bytes: number; outPath: string } {
  const root = process.cwd();
  const srcPath = resolve(root, 'src/pokemon/pokedexStatic.json');
  const outPath = resolve(root, 'src/pokemon/speciesBaseStatsStatic.json');
  const rawList = JSON.parse(readFileSync(srcPath, 'utf8')) as RawPokedexSpeciesEntry[];
  const outMap: Record<string, CompactBaseStatTuple> = {};
  for (const entry of rawList) {
    outMap[String(entry.id)] = extractStatTuple(entry.st);
  }
  const json = JSON.stringify(outMap);
  writeFileSync(outPath, json, 'utf8');
  return { count: Object.keys(outMap).length, bytes: Buffer.byteLength(json, 'utf8'), outPath };
}

if (import.meta.main) {
  const result = runExport();
  console.log(`Exported ${result.count} species base stats (${result.bytes} bytes) -> ${result.outPath}`);
}
