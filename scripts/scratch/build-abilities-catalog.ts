/**
 * @file scripts/scratch/build-abilities-catalog.ts
 * @brief Compiles all 374 Pokémon Abilities/Traits and 1,025 species ability mappings into `src/pokemon/abilitiesCatalogStatic.json`.
 * @details Parses `src/pokemon/abilitiesStatic.json` and `src/pokemon/pokedexStatic.json` to build structured combat/passive
 *          effect descriptors and a compact `dexId -> abilityKeys[]` lookup table.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface RawAbility {
  id: number;
  n: string;
  d: string;
}

interface RawPokedexEntry {
  id: number;
  ab?: Array<{ n: string }>;
}

export interface CompiledAbilitySpec {
  key: string;
  name: string;
  description: string;
  immuneTypes?: string[];
  absorbHealTypes?: string[];
  resistTypes?: Record<string, number>;
  weakTypes?: Record<string, number>;
  boostType?: string;
  boostTypeMult?: number;
  pinchType?: string;
  boostCategory?: 'physical' | 'special' | 'all';
  boostCategoryMult?: number;
  damageTakenCategory?: 'physical' | 'special' | 'all';
  damageTakenMult?: number;
  stabMult?: number;
  critMult?: number;
  immuneToCrit?: boolean;
  accuracyMult?: number;
  alwaysHit?: boolean;
  superEffectiveTakenMult?: number;
  superEffectiveDealtMult?: number;
  notVeryEffectiveDealtMult?: number;
  lowPowerBoostMax?: number;
  lowPowerBoostMult?: number;
  fullHpHalfDamage?: boolean;
  sturdy?: boolean;
  wonderGuard?: boolean;
  scrappy?: boolean;
  bypassAbility?: boolean;
  convertNormalTo?: string;
  convertNormalMult?: number;
  contactRecoilFraction?: number;
  endTurnHealFraction?: number;
  bonusLootChance?: number;
  speedPriorityBonus?: number;
}

/**
 * @brief Formats a kebab-case ability slug into Title Case.
 * @param slug Ability key (e.g. `'huge-power'`).
 * @return Formatted display name (e.g. `'Huge Power'`).
 */
function toTitleCase(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

const ALL_TYPES = [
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
];

const SPECIAL_OVERRIDES: Record<string, Partial<CompiledAbilitySpec>> = {
  'huge-power': { boostCategory: 'physical', boostCategoryMult: 2.0 },
  'pure-power': { boostCategory: 'physical', boostCategoryMult: 2.0 },
  'gorilla-tactics': { boostCategory: 'physical', boostCategoryMult: 1.5 },
  hustle: { boostCategory: 'physical', boostCategoryMult: 1.5, accuracyMult: 0.8 },
  guts: { boostCategory: 'physical', boostCategoryMult: 1.25 },
  'toxic-boost': { boostCategory: 'physical', boostCategoryMult: 1.25 },
  'flare-boost': { boostCategory: 'special', boostCategoryMult: 1.25 },
  'solar-power': { boostCategory: 'special', boostCategoryMult: 1.3 },
  'orichalcum-pulse': { boostCategory: 'physical', boostCategoryMult: 1.33 },
  'hadron-engine': { boostCategory: 'special', boostCategoryMult: 1.33 },
  'intrepid-sword': { boostCategory: 'physical', boostCategoryMult: 1.3 },
  'sword-of-ruin': { boostCategory: 'physical', boostCategoryMult: 1.25 },
  'beads-of-ruin': { boostCategory: 'special', boostCategoryMult: 1.25 },
  'tablets-of-ruin': { damageTakenCategory: 'physical', damageTakenMult: 0.75 },
  'vessel-of-ruin': { damageTakenCategory: 'special', damageTakenMult: 0.75 },
  'dauntless-shield': { damageTakenCategory: 'physical', damageTakenMult: 0.8 },
  'fur-coat': { damageTakenCategory: 'physical', damageTakenMult: 0.5 },
  'ice-scales': { damageTakenCategory: 'special', damageTakenMult: 0.5 },
  'aura-guard': { damageTakenCategory: 'physical', damageTakenMult: 0.5 },
  fluffy: { damageTakenCategory: 'physical', damageTakenMult: 0.5, weakTypes: { fire: 2.0 } },
  'thick-fat': { resistTypes: { fire: 0.5, ice: 0.5 } },
  heatproof: { resistTypes: { fire: 0.5 } },
  'purifying-salt': { resistTypes: { ghost: 0.5 } },
  'water-bubble': { resistTypes: { fire: 0.5 }, boostType: 'water', boostTypeMult: 2.0 },
  'dry-skin': { immuneTypes: ['water'], absorbHealTypes: ['water'], weakTypes: { fire: 1.25 } },
  'volt-absorb': { immuneTypes: ['electric'], absorbHealTypes: ['electric'] },
  'water-absorb': { immuneTypes: ['water'], absorbHealTypes: ['water'] },
  'earth-eater': { immuneTypes: ['ground'], absorbHealTypes: ['ground'] },
  'flash-fire': { immuneTypes: ['fire'], boostType: 'fire', boostTypeMult: 1.3 },
  'well-baked-body': { immuneTypes: ['fire'] },
  'sap-sipper': { immuneTypes: ['grass'] },
  'lightning-rod': { immuneTypes: ['electric'] },
  'motor-drive': { immuneTypes: ['electric'] },
  'storm-drain': { immuneTypes: ['water'] },
  levitate: { immuneTypes: ['ground'] },
  eelevate: { immuneTypes: ['ground'] },
  'wonder-guard': { wonderGuard: true },
  sturdy: { sturdy: true },
  'battle-armor': { immuneToCrit: true },
  'shell-armor': { immuneToCrit: true },
  'compound-eyes': { accuracyMult: 1.3 },
  'victory-star': { accuracyMult: 1.1 },
  'no-guard': { alwaysHit: true },
  adaptability: { stabMult: 2.0 },
  sniper: { critMult: 2.25 },
  technician: { lowPowerBoostMax: 60, lowPowerBoostMult: 1.5 },
  'sheer-force': { boostCategory: 'all', boostCategoryMult: 1.3 },
  'tough-claws': { boostCategory: 'physical', boostCategoryMult: 1.3 },
  'iron-fist': { boostCategory: 'physical', boostCategoryMult: 1.2 },
  'strong-jaw': { boostCategory: 'physical', boostCategoryMult: 1.25 },
  'mega-launcher': { boostCategory: 'special', boostCategoryMult: 1.25 },
  sharpness: { boostCategory: 'physical', boostCategoryMult: 1.25 },
  reckless: { boostCategory: 'physical', boostCategoryMult: 1.2 },
  'punk-rock': { boostCategory: 'special', boostCategoryMult: 1.2 },
  analytic: { boostCategory: 'all', boostCategoryMult: 1.2 },
  'tinted-lens': { notVeryEffectiveDealtMult: 2.0 },
  neuroforce: { superEffectiveDealtMult: 1.25 },
  filter: { superEffectiveTakenMult: 0.75 },
  'solid-rock': { superEffectiveTakenMult: 0.75 },
  'prism-armor': { superEffectiveTakenMult: 0.75 },
  multiscale: { fullHpHalfDamage: true },
  'shadow-shield': { fullHpHalfDamage: true },
  'tera-shell': { fullHpHalfDamage: true },
  scrappy: { scrappy: true },
  'minds-eye': { scrappy: true, accuracyMult: 1.15 },
  'mold-breaker': { bypassAbility: true },
  turboblaze: { bypassAbility: true },
  teravolt: { bypassAbility: true },
  pixilate: { convertNormalTo: 'fairy', convertNormalMult: 1.2 },
  aerilate: { convertNormalTo: 'flying', convertNormalMult: 1.2 },
  refrigerate: { convertNormalTo: 'ice', convertNormalMult: 1.2 },
  galvanize: { convertNormalTo: 'electric', convertNormalMult: 1.2 },
  dragonize: { convertNormalTo: 'dragon', convertNormalMult: 1.2 },
  normalize: { convertNormalTo: 'normal', convertNormalMult: 1.2 },
  overgrow: { pinchType: 'grass' },
  blaze: { pinchType: 'fire' },
  torrent: { pinchType: 'water' },
  swarm: { pinchType: 'bug' },
  steelworker: { boostType: 'steel', boostTypeMult: 1.5 },
  transistor: { boostType: 'electric', boostTypeMult: 1.5 },
  'dragons-maw': { boostType: 'dragon', boostTypeMult: 1.5 },
  'rocky-payload': { boostType: 'rock', boostTypeMult: 1.5 },
  'fire-mane': { boostType: 'fire', boostTypeMult: 1.5 },
  'dark-aura': { boostType: 'dark', boostTypeMult: 1.33 },
  'fairy-aura': { boostType: 'fairy', boostTypeMult: 1.33 },
  'rough-skin': { contactRecoilFraction: 0.125 },
  'iron-barbs': { contactRecoilFraction: 0.125 },
  'aftermath': { contactRecoilFraction: 0.125 },
  'rain-dish': { endTurnHealFraction: 0.0625 },
  'ice-body': { endTurnHealFraction: 0.0625 },
  'poison-heal': { endTurnHealFraction: 0.08 },
  'regenerator': { endTurnHealFraction: 0.0625 },
  'life-force': { endTurnHealFraction: 0.0625 },
  'lunchbox': { endTurnHealFraction: 0.0625 },
  'speed-boost': { speedPriorityBonus: 1 },
  'gale-wings': { speedPriorityBonus: 1 },
  'quick-draw': { speedPriorityBonus: 1 },
  pickup: { bonusLootChance: 0.25 },
  'honey-gather': { bonusLootChance: 0.25 },
  fortune: { bonusLootChance: 0.25 },
  bonanza: { bonusLootChance: 0.3 },
  defeatist: { boostCategory: 'all', boostCategoryMult: 0.85 },
  'supreme-overlord': { boostCategory: 'all', boostCategoryMult: 1.2 },
  'parental-bond': { boostCategory: 'all', boostCategoryMult: 1.25 },
};

/**
 * @brief Compiles a raw ability entry into a structured `CompiledAbilitySpec`.
 * @param raw Raw entry from `abilitiesStatic.json`.
 * @return Compiled ability specification.
 */
function compileAbility(raw: RawAbility): CompiledAbilitySpec {
  const override = SPECIAL_OVERRIDES[raw.n] ?? {};
  const d = raw.d.toLowerCase();
  const spec: CompiledAbilitySpec = {
    key: raw.n,
    name: toTitleCase(raw.n),
    description:
      raw.d && raw.d !== 'No ability description.'
        ? raw.d
        : `Special trait: ${toTitleCase(raw.n)}.`,
    ...override,
  };

  if (!override.boostType) {
    for (const t of ALL_TYPES) {
      if (d.includes(`powers up ${t}-type moves`) || d.includes(`strengthens ${t} moves`)) {
        spec.boostType = t;
        spec.boostTypeMult = 1.3;
        break;
      }
    }
  }
  if (!override.contactRecoilFraction && (d.includes('damages attacking pokémon') || d.includes('burns the attacker'))) {
    spec.contactRecoilFraction = 0.1;
  }
  if (!override.endTurnHealFraction && d.includes('heals for') && d.includes('after each turn')) {
    spec.endTurnHealFraction = 0.0625;
  }
  return spec;
}

/**
 * @brief Main CLI entry point generating `src/pokemon/abilitiesCatalogStatic.json`.
 */
function main(): void {
  const root = resolve(import.meta.dir, '../..');
  const abilitiesRaw = JSON.parse(
    readFileSync(resolve(root, 'src/pokemon/abilitiesStatic.json'), 'utf8'),
  ) as RawAbility[];
  const pokedexRaw = JSON.parse(
    readFileSync(resolve(root, 'src/pokemon/pokedexStatic.json'), 'utf8'),
  ) as RawPokedexEntry[];

  const abilities = abilitiesRaw.map(compileAbility);
  const speciesAbilities: Record<string, string[]> = {};
  for (const mon of pokedexRaw) {
    const list = (mon.ab ?? []).map((a) => a.n).filter(Boolean);
    if (list.length > 0) {
      speciesAbilities[String(mon.id)] = Array.from(new Set(list));
    }
  }

  const outPath = resolve(root, 'src/pokemon/abilitiesCatalogStatic.json');
  writeFileSync(outPath, JSON.stringify({ abilities, speciesAbilities }));
  console.log(
    `Generated ${abilities.length} abilities & ${Object.keys(speciesAbilities).length} species ability mappings -> ${outPath}`,
  );
}

main();
