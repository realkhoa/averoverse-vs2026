/**
 * @file scripts/scratch/build-battle-mechanics.ts
 * @brief Compiles structured combat mechanics for all 938 moves and all 92 Mega Stones into `src/pokemon/battleMechanicsStatic.json`.
 * @details Parses `src/pokemon/movesStatic.json` and `src/pokemon/itemsStatic.json` to produce deterministic,
 *          lightweight runtime metadata for status conditions, stat stages, priority, multi-hit, drain, recoil,
 *          healing, protect, weather/terrain setters, and Mega Evolution stones.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface RawMove {
  t: string;
  c: 'phy' | 'spc' | 'sta';
  p: number | null;
  a: number | null;
  pp: number;
  d: string;
}

interface RawItem {
  id: number;
  n: string;
  c: string;
  cost: number;
  d: string;
}

export type StatusKind = 'burn' | 'paralysis' | 'poison' | 'toxic' | 'sleep' | 'freeze';
export type StageStatKey = 'atk' | 'def' | 'spa' | 'spd' | 'spe';
export type WeatherKind = 'sun' | 'rain' | 'sandstorm' | 'snow';
export type TerrainKind = 'electric' | 'grassy' | 'psychic' | 'misty';

export interface CompiledMoveMechanic {
  priority?: number;
  multiHit?: [number, number];
  drainFraction?: number;
  recoilFraction?: number;
  healFraction?: number;
  isProtect?: boolean;
  status?: StatusKind;
  statusChance?: number;
  flinchChance?: number;
  selfStages?: Partial<Record<StageStatKey, number>>;
  targetStages?: Partial<Record<StageStatKey, number>>;
  targetStageChance?: number;
  setWeather?: WeatherKind;
  setTerrain?: TerrainKind;
}

export interface CompiledMegaStoneSpec {
  key: string;
  name: string;
  speciesName: string;
  megaName: string;
  typesOverride?: string[];
  abilityOverride?: string;
  statBoosts: { atk: number; def: number; spa: number; spd: number; spe: number };
}

/**
 * @brief Converts a kebab-case slug to Title Case.
 * @param slug Lowercase kebab-case identifier.
 * @return Title Case display string.
 */
function toTitleCase(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

const MOVE_OVERRIDES: Record<string, CompiledMoveMechanic> = {
  // Priority moves
  'quick-attack': { priority: 1 },
  'aqua-jet': { priority: 1 },
  'bullet-punch': { priority: 1 },
  'mach-punch': { priority: 1 },
  'ice-shard': { priority: 1 },
  'shadow-sneak': { priority: 1 },
  'sucker-punch': { priority: 1 },
  'vacuum-wave': { priority: 1 },
  accelerock: { priority: 1 },
  'water-shuriken': { priority: 1, multiHit: [2, 5] },
  'jet-punch': { priority: 1 },
  thunderclap: { priority: 1 },
  'extreme-speed': { priority: 2 },
  'first-impression': { priority: 2 },
  'fake-out': { priority: 3, flinchChance: 1.0 },
  // Protect moves
  protect: { priority: 4, isProtect: true },
  detect: { priority: 4, isProtect: true },
  'kings-shield': { priority: 4, isProtect: true },
  'spiky-shield': { priority: 4, isProtect: true },
  'baneful-bunker': { priority: 4, isProtect: true },
  obstruct: { priority: 4, isProtect: true },
  'silk-trap': { priority: 4, isProtect: true },
  // Weather & Terrain setters
  'sunny-day': { setWeather: 'sun' },
  'rain-dance': { setWeather: 'rain' },
  sandstorm: { setWeather: 'sandstorm' },
  hail: { setWeather: 'snow' },
  snowscape: { setWeather: 'snow' },
  'chilly-reception': { setWeather: 'snow' },
  'electric-terrain': { setTerrain: 'electric' },
  'grassy-terrain': { setTerrain: 'grassy' },
  'psychic-terrain': { setTerrain: 'psychic' },
  'misty-terrain': { setTerrain: 'misty' },
  // Signature Status moves
  'will-o-wisp': { status: 'burn', statusChance: 1.0 },
  'thunder-wave': { status: 'paralysis', statusChance: 1.0 },
  glare: { status: 'paralysis', statusChance: 1.0 },
  'stun-spore': { status: 'paralysis', statusChance: 1.0 },
  toxic: { status: 'toxic', statusChance: 1.0 },
  'poison-powder': { status: 'poison', statusChance: 1.0 },
  'poison-gas': { status: 'poison', statusChance: 1.0 },
  spore: { status: 'sleep', statusChance: 1.0 },
  'sleep-powder': { status: 'sleep', statusChance: 1.0 },
  hypnosis: { status: 'sleep', statusChance: 1.0 },
  sing: { status: 'sleep', statusChance: 1.0 },
  yawn: { status: 'sleep', statusChance: 1.0 },
  'dark-void': { status: 'sleep', statusChance: 1.0 },
  'lovely-kiss': { status: 'sleep', statusChance: 1.0 },
  // Signature Stat Boost moves
  'swords-dance': { selfStages: { atk: 2 } },
  'nasty-plot': { selfStages: { spa: 2 } },
  'dragon-dance': { selfStages: { atk: 1, spe: 1 } },
  'quiver-dance': { selfStages: { spa: 1, spd: 1, spe: 1 } },
  'calm-mind': { selfStages: { spa: 1, spd: 1 } },
  'bulk-up': { selfStages: { atk: 1, def: 1 } },
  'shell-smash': { selfStages: { atk: 2, spa: 2, spe: 2, def: -1, spd: -1 } },
  agility: { selfStages: { spe: 2 } },
  'rock-polish': { selfStages: { spe: 2 } },
  autotomize: { selfStages: { spe: 2 } },
  'iron-defense': { selfStages: { def: 2 } },
  'acid-armor': { selfStages: { def: 2 } },
  barrier: { selfStages: { def: 2 } },
  'cotton-guard': { selfStages: { def: 3 } },
  amnesia: { selfStages: { spd: 2 } },
  'tail-glow': { selfStages: { spa: 3 } },
  'shift-gear': { selfStages: { atk: 1, spe: 2 } },
  'victory-dance': { selfStages: { atk: 1, def: 1, spe: 1 } },
  coil: { selfStages: { atk: 1, def: 1 } },
  curse: { selfStages: { atk: 1, def: 1, spe: -1 } },
  'work-up': { selfStages: { atk: 1, spa: 1 } },
  growth: { selfStages: { atk: 1, spa: 1 } },
  'hone-claws': { selfStages: { atk: 1 } },
  'belly-drum': { selfStages: { atk: 6 } },
  'close-combat': { selfStages: { def: -1, spd: -1 } },
  'dragon-ascent': { selfStages: { def: -1, spd: -1 } },
  superpower: { selfStages: { atk: -1, def: -1 } },
  'draco-meteor': { selfStages: { spa: -2 } },
  overheat: { selfStages: { spa: -2 } },
  'leaf-storm': { selfStages: { spa: -2 } },
  'psycho-boost': { selfStages: { spa: -2 } },
  'fleur-cannon': { selfStages: { spa: -2 } },
  'scale-shot': { multiHit: [2, 5], selfStages: { spe: 1, def: -1 } },
  trailblaze: { selfStages: { spe: 1 } },
  'flame-charge': { selfStages: { spe: 1 } },
  'power-up-punch': { selfStages: { atk: 1 } },
  // Healing moves
  recover: { healFraction: 0.5 },
  roost: { healFraction: 0.5 },
  'soft-boiled': { healFraction: 0.5 },
  'slack-off': { healFraction: 0.5 },
  'milk-drink': { healFraction: 0.5 },
  moonlight: { healFraction: 0.5 },
  synthesis: { healFraction: 0.5 },
  'morning-sun': { healFraction: 0.5 },
  'shore-up': { healFraction: 0.5 },
  'strength-sap': { healFraction: 0.5, targetStages: { atk: -1 }, targetStageChance: 1.0 },
  rest: { healFraction: 1.0 },
  // Drain & Recoil & Multi-hit
  'giga-drain': { drainFraction: 0.5 },
  'drain-punch': { drainFraction: 0.5 },
  'horn-leech': { drainFraction: 0.5 },
  'leech-life': { drainFraction: 0.5 },
  'oblivion-wing': { drainFraction: 0.75 },
  'draining-kiss': { drainFraction: 0.75 },
  'flare-blitz': { recoilFraction: 0.33, status: 'burn', statusChance: 0.1 },
  'brave-bird': { recoilFraction: 0.33 },
  'double-edge': { recoilFraction: 0.33 },
  'wood-hammer': { recoilFraction: 0.33 },
  'wave-crash': { recoilFraction: 0.33 },
  'volt-tackle': { recoilFraction: 0.33, status: 'paralysis', statusChance: 0.1 },
  'wild-charge': { recoilFraction: 0.25 },
  'head-smash': { recoilFraction: 0.5 },
  'bullet-seed': { multiHit: [2, 5] },
  'icicle-spear': { multiHit: [2, 5] },
  'rock-blast': { multiHit: [2, 5] },
  'pin-missile': { multiHit: [2, 5] },
  'tail-slap': { multiHit: [2, 5] },
  'dual-wingbeat': { multiHit: [2, 2] },
  'dual-chop': { multiHit: [2, 2] },
  'dragon-darts': { multiHit: [2, 2] },
  'double-iron-bash': { multiHit: [2, 2], flinchChance: 0.3 },
  'surging-strikes': { multiHit: [3, 3] },
  'triple-axel': { multiHit: [3, 3] },
  scald: { status: 'burn', statusChance: 0.3 },
  'lava-plume': { status: 'burn', statusChance: 0.3 },
  'sacred-fire': { status: 'burn', statusChance: 0.5 },
  'sludge-bomb': { status: 'poison', statusChance: 0.3 },
  'poison-jab': { status: 'poison', statusChance: 0.3 },
  'body-slam': { status: 'paralysis', statusChance: 0.3 },
  discharge: { status: 'paralysis', statusChance: 0.3 },
  nuzzle: { status: 'paralysis', statusChance: 1.0 },
  'air-slash': { flinchChance: 0.3 },
  'iron-head': { flinchChance: 0.3 },
  'rock-slide': { flinchChance: 0.3 },
  'icicle-crash': { flinchChance: 0.3 },
  'dark-pulse': { flinchChance: 0.2 },
  waterfall: { flinchChance: 0.2 },
  'charge-beam': { selfStages: { spa: 1 } },
  'meteor-mash': { selfStages: { atk: 1 } },
  'fiery-dance': { selfStages: { spa: 1 } },
  'acid-spray': { targetStages: { spd: -2 }, targetStageChance: 1.0 },
  'mystical-fire': { targetStages: { spa: -1 }, targetStageChance: 1.0 },
  'snarl': { targetStages: { spa: -1 }, targetStageChance: 1.0 },
  'struggle-bug': { targetStages: { spa: -1 }, targetStageChance: 1.0 },
  'icy-wind': { targetStages: { spe: -1 }, targetStageChance: 1.0 },
  electroweb: { targetStages: { spe: -1 }, targetStageChance: 1.0 },
  'rock-tomb': { targetStages: { spe: -1 }, targetStageChance: 1.0 },
  'mud-shot': { targetStages: { spe: -1 }, targetStageChance: 1.0 },
  bulldoze: { targetStages: { spe: -1 }, targetStageChance: 1.0 },
};

const MEGA_OVERRIDES: Record<
  string,
  Partial<Pick<CompiledMegaStoneSpec, 'speciesName' | 'megaName' | 'typesOverride' | 'abilityOverride' | 'statBoosts'>>
> = {
  'charizardite-x': {
    speciesName: 'charizard',
    megaName: 'Mega Charizard X',
    typesOverride: ['fire', 'dragon'],
    abilityOverride: 'tough-claws',
    statBoosts: { atk: 46, def: 33, spa: 21, spd: 0, spe: 0 },
  },
  'charizardite-y': {
    speciesName: 'charizard',
    megaName: 'Mega Charizard Y',
    typesOverride: ['fire', 'flying'],
    abilityOverride: 'drought',
    statBoosts: { atk: 20, def: 0, spa: 50, spd: 30, spe: 0 },
  },
  venusaurite: {
    speciesName: 'venusaur',
    megaName: 'Mega Venusaur',
    abilityOverride: 'thick-fat',
    statBoosts: { atk: 18, def: 40, spa: 22, spd: 20, spe: 0 },
  },
  blastoisinite: {
    speciesName: 'blastoise',
    megaName: 'Mega Blastoise',
    abilityOverride: 'mega-launcher',
    statBoosts: { atk: 20, def: 20, spa: 50, spd: 10, spe: 0 },
  },
  gengarite: {
    speciesName: 'gengar',
    megaName: 'Mega Gengar',
    abilityOverride: 'shadow-tag',
    statBoosts: { atk: 0, def: 20, spa: 40, spd: 20, spe: 20 },
  },
  lucarionite: {
    speciesName: 'lucario',
    megaName: 'Mega Lucario',
    abilityOverride: 'adaptability',
    statBoosts: { atk: 35, def: 18, spa: 25, spd: 0, spe: 22 },
  },
  garchompite: {
    speciesName: 'garchomp',
    megaName: 'Mega Garchomp',
    abilityOverride: 'sand-force',
    statBoosts: { atk: 40, def: 20, spa: 40, spd: 10, spe: -10 },
  },
  gyaradosite: {
    speciesName: 'gyarados',
    megaName: 'Mega Gyarados',
    typesOverride: ['water', 'dark'],
    abilityOverride: 'mold-breaker',
    statBoosts: { atk: 30, def: 30, spa: 10, spd: 30, spe: 0 },
  },
  gardevoirite: {
    speciesName: 'gardevoir',
    megaName: 'Mega Gardevoir',
    abilityOverride: 'pixilate',
    statBoosts: { atk: 20, def: 0, spa: 40, spd: 20, spe: 20 },
  },
  metagrossite: {
    speciesName: 'metagross',
    megaName: 'Mega Metagross',
    abilityOverride: 'tough-claws',
    statBoosts: { atk: 10, def: 20, spa: 10, spd: 20, spe: 40 },
  },
  salamencite: {
    speciesName: 'salamence',
    megaName: 'Mega Salamence',
    abilityOverride: 'aerilate',
    statBoosts: { atk: 10, def: 50, spa: 10, spd: 10, spe: 20 },
  },
  blazikenite: {
    speciesName: 'blaziken',
    megaName: 'Mega Blaziken',
    abilityOverride: 'speed-boost',
    statBoosts: { atk: 40, def: 10, spa: 20, spd: 10, spe: 20 },
  },
  'mewtwonite-x': {
    speciesName: 'mewtwo',
    megaName: 'Mega Mewtwo X',
    typesOverride: ['psychic', 'fighting'],
    abilityOverride: 'steadfast',
    statBoosts: { atk: 80, def: 10, spa: 0, spd: 10, spe: 0 },
  },
  'mewtwonite-y': {
    speciesName: 'mewtwo',
    megaName: 'Mega Mewtwo Y',
    abilityOverride: 'insomnia',
    statBoosts: { atk: 40, def: -20, spa: 40, spd: 30, spe: 10 },
  },
  kangaskhanite: {
    speciesName: 'kangaskhan',
    megaName: 'Mega Kangaskhan',
    abilityOverride: 'parental-bond',
    statBoosts: { atk: 30, def: 20, spa: 20, spd: 20, spe: 10 },
  },
  scizorite: {
    speciesName: 'scizor',
    megaName: 'Mega Scizor',
    abilityOverride: 'technician',
    statBoosts: { atk: 20, def: 40, spa: 10, spd: 20, spe: 10 },
  },
  tyranitarite: {
    speciesName: 'tyranitar',
    megaName: 'Mega Tyranitar',
    abilityOverride: 'sand-stream',
    statBoosts: { atk: 30, def: 40, spa: 0, spd: 20, spe: 10 },
  },
  sceptilite: {
    speciesName: 'sceptile',
    megaName: 'Mega Sceptile',
    typesOverride: ['grass', 'dragon'],
    abilityOverride: 'lightning-rod',
    statBoosts: { atk: 25, def: 10, spa: 40, spd: 0, spe: 25 },
  },
  swampertite: {
    speciesName: 'swampert',
    megaName: 'Mega Swampert',
    abilityOverride: 'swift-swim',
    statBoosts: { atk: 40, def: 20, spa: 10, spd: 20, spe: 10 },
  },
  altarianite: {
    speciesName: 'altaria',
    megaName: 'Mega Altaria',
    typesOverride: ['dragon', 'fairy'],
    abilityOverride: 'pixilate',
    statBoosts: { atk: 40, def: 20, spa: 40, spd: 0, spe: 0 },
  },
  lopunnite: {
    speciesName: 'lopunny',
    megaName: 'Mega Lopunny',
    typesOverride: ['normal', 'fighting'],
    abilityOverride: 'scrappy',
    statBoosts: { atk: 60, def: 10, spa: 0, spd: 0, spe: 30 },
  },
};

/**
 * @brief Extracts combat mechanic flags for a single move from overrides and description text.
 * @param name Move key slug.
 * @param raw Raw move record from `movesStatic.json`.
 * @return CompiledMoveMechanic or null if standard damage move with no special effect.
 */
function compileMove(name: string, raw: RawMove): CompiledMoveMechanic | null {
  const mech: CompiledMoveMechanic = { ...(MOVE_OVERRIDES[name] ?? {}) };
  const d = (raw.d || '').toLowerCase();

  if (!mech.multiHit) {
    if (d.includes('hits 2-5 times') || d.includes('2–5 times')) mech.multiHit = [2, 5];
    else if (d.includes('hits twice in one turn')) mech.multiHit = [2, 2];
  }
  if (!mech.drainFraction && (d.includes('drains half the damage') || d.includes('restores half the damage'))) {
    mech.drainFraction = 0.5;
  }
  if (!mech.recoilFraction) {
    if (d.includes('1/3 the damage inflicted in recoil')) mech.recoilFraction = 0.33;
    else if (d.includes('1/4 the damage it inflicts in recoil')) mech.recoilFraction = 0.25;
    else if (d.includes('1/2 the damage inflicted in recoil')) mech.recoilFraction = 0.5;
  }
  if (
    !mech.healFraction &&
    raw.c === 'sta' &&
    (d.includes('heals the user by half') || d.includes('restores half of its max hp'))
  ) {
    mech.healFraction = 0.5;
  }
  if (!mech.status) {
    const pctMatch = d.match(/(\d+)%\s+chance\s+of\s+(burn|paralyz|badly\s+poison|poison|freez|sleep|putting)/);
    if (pctMatch) {
      const chance = Math.min(1, Math.max(0.05, Number(pctMatch[1]) / 100));
      const word = pctMatch[2]!;
      if (word.startsWith('burn')) {
        mech.status = 'burn';
        mech.statusChance = chance;
      } else if (word.startsWith('paralyz')) {
        mech.status = 'paralysis';
        mech.statusChance = chance;
      } else if (word.includes('badly')) {
        mech.status = 'toxic';
        mech.statusChance = chance;
      } else if (word.startsWith('poison')) {
        mech.status = 'poison';
        mech.statusChance = chance;
      } else if (word.startsWith('freez')) {
        mech.status = 'freeze';
        mech.statusChance = chance;
      } else {
        mech.status = 'sleep';
        mech.statusChance = chance;
      }
    } else if (d.includes('has a chance to burn')) {
      mech.status = 'burn';
      mech.statusChance = 0.1;
    } else if (d.includes('has a chance to paralyze')) {
      mech.status = 'paralysis';
      mech.statusChance = 0.1;
    } else if (d.includes('has a chance to freeze')) {
      mech.status = 'freeze';
      mech.statusChance = 0.1;
    } else if (d.includes('has a chance to badly poison')) {
      mech.status = 'toxic';
      mech.statusChance = 0.2;
    } else if (d.includes('has a chance to poison')) {
      mech.status = 'poison';
      mech.statusChance = 0.3;
    } else if (d.includes('has a chance to put the target to sleep')) {
      mech.status = 'sleep';
      mech.statusChance = 0.2;
    } else if (raw.c === 'sta') {
      if (d.includes('burns the target')) {
        mech.status = 'burn';
        mech.statusChance = 1;
      } else if (d.includes('paralyzes the target')) {
        mech.status = 'paralysis';
        mech.statusChance = 1;
      } else if (d.includes('badly poisons the target')) {
        mech.status = 'toxic';
        mech.statusChance = 1;
      } else if (d.includes('poisons the target')) {
        mech.status = 'poison';
        mech.statusChance = 1;
      } else if (d.includes('puts the target to sleep')) {
        mech.status = 'sleep';
        mech.statusChance = 1;
      }
    }
  }
  if (!mech.flinchChance) {
    const flinchMatch = d.match(/(\d+)%\s+chance\s+to\s+make\s+the\s+target\s+flinch/);
    if (flinchMatch) {
      mech.flinchChance = Number(flinchMatch[1]) / 100;
    } else if (d.includes('make the target flinch')) {
      mech.flinchChance = 0.2;
    }
  }
  if (!mech.selfStages && raw.c === 'sta') {
    const stages = d.includes('two stages') || d.includes('sharply') ? 2 : 1;
    if (d.includes("raises the user's attack") || d.includes('raises the user’s attack')) {
      mech.selfStages = { atk: stages };
    } else if (d.includes("raises the user's defense") || d.includes('raises the user’s defense')) {
      mech.selfStages = { def: stages };
    } else if (d.includes("raises the user's special attack") || d.includes('raises the user’s special attack')) {
      mech.selfStages = { spa: stages };
    } else if (d.includes("raises the user's special defense") || d.includes('raises the user’s special defense')) {
      mech.selfStages = { spd: stages };
    } else if (d.includes("raises the user's speed") || d.includes('raises the user’s speed')) {
      mech.selfStages = { spe: stages };
    }
  }
  if (!mech.targetStages) {
    const stages = d.includes('two stages') || d.includes('harshly') ? -2 : -1;
    const pct = d.match(/(\d+)%\s+chance\s+to\s+lower/);
    const chance = pct
      ? Number(pct[1]) / 100
      : d.includes('has a chance to lower')
        ? 0.2
        : raw.c === 'sta' || d.includes('lowers the target')
          ? 1.0
          : 0;
    if (chance > 0) {
      if (d.includes("target's attack") || d.includes('target’s attack')) {
        mech.targetStages = { atk: stages };
        mech.targetStageChance = chance;
      } else if (d.includes("target's defense") || d.includes('target’s defense')) {
        mech.targetStages = { def: stages };
        mech.targetStageChance = chance;
      } else if (d.includes("target's special attack") || d.includes('target’s special attack')) {
        mech.targetStages = { spa: stages };
        mech.targetStageChance = chance;
      } else if (d.includes("target's special defense") || d.includes('target’s special defense')) {
        mech.targetStages = { spd: stages };
        mech.targetStageChance = chance;
      } else if (d.includes("target's speed") || d.includes('target’s speed')) {
        mech.targetStages = { spe: stages };
        mech.targetStageChance = chance;
      }
    }
  }

  return Object.keys(mech).length > 0 ? mech : null;
}

/**
 * @brief Compiles all Mega Stones from `itemsStatic.json`.
 * @param items Raw items array.
 * @return Compiled Mega Stone records.
 */
function compileMegaStones(items: RawItem[]): CompiledMegaStoneSpec[] {
  const results: CompiledMegaStoneSpec[] = [];
  for (const item of items) {
    if (item.c !== 'mega-stones') continue;
    const ov = MEGA_OVERRIDES[item.n];
    let speciesName = ov?.speciesName ?? '';
    if (!speciesName) {
      const m = item.d.match(/(?:A|An)\s+(?:special\s+)?([A-Za-z0-9'-]+)\s+holding\s+this/i);
      if (m) {
        speciesName = m[1]!.toLowerCase();
      } else {
        speciesName = item.n.replace(/ite(?:-[xyz])?$/i, '');
      }
    }
    const suffix = item.n.endsWith('-x') ? ' X' : item.n.endsWith('-y') ? ' Y' : item.n.endsWith('-z') ? ' Z' : '';
    results.push({
      key: item.n,
      name: toTitleCase(item.n),
      speciesName,
      megaName: ov?.megaName ?? `Mega ${toTitleCase(speciesName)}${suffix}`,
      typesOverride: ov?.typesOverride,
      abilityOverride: ov?.abilityOverride,
      statBoosts: ov?.statBoosts ?? { atk: 25, def: 20, spa: 25, spd: 15, spe: 15 },
    });
  }
  return results;
}

/**
 * @brief Entry point generating `src/pokemon/battleMechanicsStatic.json`.
 */
function main(): void {
  const root = resolve(import.meta.dir, '../..');
  const movesRaw = JSON.parse(readFileSync(resolve(root, 'src/pokemon/movesStatic.json'), 'utf8')) as Record<
    string,
    RawMove
  >;
  const itemsRaw = JSON.parse(readFileSync(resolve(root, 'src/pokemon/itemsStatic.json'), 'utf8')) as RawItem[];

  const moveMechanics: Record<string, CompiledMoveMechanic> = {};
  for (const [key, raw] of Object.entries(movesRaw)) {
    const compiled = compileMove(key, raw);
    if (compiled) moveMechanics[key] = compiled;
  }

  const megaStones = compileMegaStones(itemsRaw);
  const outPath = resolve(root, 'src/pokemon/battleMechanicsStatic.json');
  writeFileSync(outPath, JSON.stringify({ moveMechanics, megaStones }));
  console.log(
    `Generated ${Object.keys(moveMechanics).length} move mechanics & ${megaStones.length} Mega Stones -> ${outPath}`,
  );
}

main();
