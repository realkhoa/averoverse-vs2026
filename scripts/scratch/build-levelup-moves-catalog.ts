/**
 * @file scripts/scratch/build-levelup-moves-catalog.ts
 * @brief Extracts Pokédex `level-up` moves from `pokedexStatic.json` and `movesStatic.json`
 *        into a compact `src/pokemon/levelUpMovesStatic.json` (~5 KB) for Worker and Client.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pokedexRaw from '../../src/pokemon/pokedexStatic.json';
import movesRaw from '../../src/pokemon/movesStatic.json';

interface RawPoke {
  id: number;
  mv?: Array<{ n: string; m: string; l: number }>;
}

interface RawMove {
  t: string;
  c: 'phy' | 'spc' | 'sta';
  p: number | null;
  a: number | null;
  pp: number;
}

export interface LevelUpMovesStaticData {
  /** Map from National Dex ID -> array of `[learnLevel, moveName]` sorted ascending by level. */
  p: Record<string, Array<[number, string]>>;
  /** Map from moveName -> `[type, categoryCode (0=phy,1=spc,2=sta), power, accuracy, pp]`. */
  m: Record<string, [string, 0 | 1 | 2, number | null, number | null, number]>;
}

/**
 * @brief Generates `src/pokemon/levelUpMovesStatic.json` from `pokedexStatic.json`.
 */
function main(): void {
  const pokedex = pokedexRaw as RawPoke[];
  const movesMap = movesRaw as Record<string, RawMove>;
  const p: LevelUpMovesStaticData['p'] = {};
  const usedMoves = new Set<string>();

  for (const mon of pokedex) {
    const list = (mon.mv ?? [])
      .filter((m) => m.m === 'level-up' && m.l > 0)
      .sort((a, b) => a.l - b.l)
      .map((m): [number, string] => [m.l, m.n]);
    if (list.length > 0) {
      p[String(mon.id)] = list;
      for (const [, moveName] of list) usedMoves.add(moveName);
    }
  }

  const m: LevelUpMovesStaticData['m'] = {};
  for (const moveName of usedMoves) {
    const raw = movesMap[moveName];
    if (!raw) continue;
    const cat: 0 | 1 | 2 = raw.c === 'phy' ? 0 : raw.c === 'spc' ? 1 : 2;
    m[moveName] = [raw.t || 'normal', cat, raw.p ?? null, raw.a ?? null, raw.pp || 15];
  }

  const outPath = resolve('src/pokemon/levelUpMovesStatic.json');
  writeFileSync(outPath, JSON.stringify({ p, m }), 'utf8');
  console.log(`Generated level-up catalog (${Object.keys(p).length} species, ${Object.keys(m).length} moves) -> ${outPath}`);
}

main();
