/**
 * @file scripts/scratch/build-tm-hm-catalog.ts
 * @brief Extracts all unique `machine` (TM/HM) moves from `pokedexStatic.json` and `movesStatic.json`
 *        into a compact `src/pokemon/tmHmStatic.json` catalog (~25 KB) for both Worker and Client.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pokedexRaw from '../../src/pokemon/pokedexStatic.json';
import movesRaw from '../../src/pokemon/movesStatic.json';

interface RawPoke {
  mv?: Array<{ n: string; m: string; l: number }>;
}

interface RawMove {
  t: string;
  c: 'phy' | 'spc' | 'sta';
  p: number | null;
  a: number | null;
  pp: number;
}

export interface StaticTmHmRecord {
  key: string;
  code: string;
  name: string;
  isHm: boolean;
  price: number;
  move: {
    name: string;
    type: string;
    category: 'physical' | 'special' | 'status';
    power: number | null;
    accuracy: number | null;
    pp: number;
    maxPp: number;
  };
}

const HM_MOVE_NAMES: Record<string, string> = {
  cut: 'HM01',
  fly: 'HM02',
  surf: 'HM03',
  strength: 'HM04',
  flash: 'HM05',
  'rock-smash': 'HM06',
  waterfall: 'HM07',
  dive: 'HM08',
  whirlpool: 'HM09',
  defog: 'HM10',
  'rock-climb': 'HM11',
};

const ICONIC_TM_CODES: Record<string, string> = {
  'dragon-claw': 'TM02',
  'ice-beam': 'TM13',
  thunderbolt: 'TM24',
  earthquake: 'TM26',
  psychic: 'TM29',
  'shadow-ball': 'TM30',
  flamethrower: 'TM35',
  'sludge-bomb': 'TM36',
  'energy-ball': 'TM53',
  'dazzling-gleam': 'TM99',
};

/**
 * @brief Formats a kebab-case move name into Title Case.
 * @param raw Kebab-case move name.
 * @return Human-readable Title Case string.
 */
function formatTitle(raw: string): string {
  return raw
    .split('-')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

/**
 * @brief Generates `src/pokemon/tmHmStatic.json` from all unique `machine` moves in `pokedexStatic.json`.
 */
function main(): void {
  const pokedex = pokedexRaw as RawPoke[];
  const movesMap = movesRaw as Record<string, RawMove>;
  const machineSet = new Set<string>();

  for (const p of pokedex) {
    for (const m of p.mv ?? []) {
      if (m.m === 'machine') {
        machineSet.add(m.n);
      }
    }
  }

  const sortedNames = [...machineSet].sort((a, b) => a.localeCompare(b));
  const usedCodes = new Set<string>([...Object.values(HM_MOVE_NAMES), ...Object.values(ICONIC_TM_CODES)]);
  let nextTmNum = 1;

  const records: StaticTmHmRecord[] = [];
  for (const moveName of sortedNames) {
    const raw = movesMap[moveName];
    if (!raw) continue;

    const hmCode = HM_MOVE_NAMES[moveName];
    const isHm = Boolean(hmCode);
    let code = hmCode ?? ICONIC_TM_CODES[moveName];
    if (!code) {
      while (usedCodes.has(`TM${String(nextTmNum).padStart(2, '0')}`)) {
        nextTmNum += 1;
      }
      code = `TM${String(nextTmNum).padStart(2, '0')}`;
      usedCodes.add(code);
      nextTmNum += 1;
    }

    const category: 'physical' | 'special' | 'status' =
      raw.c === 'phy' ? 'physical' : raw.c === 'spc' ? 'special' : 'status';
    const power = raw.p ?? null;
    const pp = raw.pp || 15;

    let price = 200_000;
    if (isHm) {
      price = power && power >= 80 ? 750_000 : 500_000;
    } else if (power && power >= 110) {
      price = 400_000;
    } else if (power && power >= 85) {
      price = 320_000;
    } else if (power && power >= 60) {
      price = 250_000;
    } else {
      price = 200_000;
    }

    records.push({
      key: `${isHm ? 'hm' : 'tm'}-${moveName}`,
      code,
      name: `${code} ${formatTitle(moveName)}`,
      isHm,
      price,
      move: {
        name: moveName,
        type: raw.t || 'normal',
        category,
        power,
        accuracy: raw.a ?? null,
        pp,
        maxPp: pp,
      },
    });
  }

  // Sort HMs first, then TMs by code
  records.sort((a, b) => {
    if (a.isHm !== b.isHm) return a.isHm ? -1 : 1;
    return a.code.localeCompare(b.code);
  });

  const outPath = resolve('src/pokemon/tmHmStatic.json');
  writeFileSync(outPath, JSON.stringify(records), 'utf8');
  console.log(`Generated ${records.length} TM/HM entries -> ${outPath}`);
}

main();
