/**
 * @file src/pokemon/pokeArenaRegulations.ts
 * @brief Zero-JSON Official PokeArena Regulation Definitions (Pokémon Champions Ranked Battles Regulation Set M-D).
 * @see https://news.pokemon-home.com/en/page/878.html
 */

import type { PokeArenaRegulationId } from '../../shared/pokeArenaTypes';

/**
 * @brief Metadata summary describing an official or custom PokeArena regulation preset.
 */
export interface PokeArenaRegulationSpec {
  readonly id: PokeArenaRegulationId;
  readonly name: string;
  readonly shortLabel: string;
  readonly startIsoUtc: string | null;
  readonly endIsoUtc: string | null;
  readonly sourceUrl: string | null;
  readonly timers: {
    readonly totalTimeSec: 0 | 900 | 1200 | 1800;
    readonly playerTimeSec: 0 | 300 | 420 | 600;
    readonly turnTimeSec: 0 | 30 | 45 | 60;
    readonly previewTimeSec: 0 | 45 | 60 | 90;
  };
  readonly summary: string;
}

/**
 * @brief Registry of supported tournament regulations (`reg_m_d` vs full `custom` sandbox).
 */
export const POKEARENA_REGULATIONS: Readonly<Record<PokeArenaRegulationId, PokeArenaRegulationSpec>> = {
  reg_m_d: {
    id: 'reg_m_d',
    name: 'Regulation Set M-D (Pokémon Champions)',
    shortLabel: 'Reg M-D',
    startIsoUtc: '2026-12-02T02:00:00Z',
    endIsoUtc: '2027-03-03T01:59:00Z',
    sourceUrl: 'https://news.pokemon-home.com/en/page/878.html',
    timers: {
      totalTimeSec: 1200,
      playerTimeSec: 420,
      turnTimeSec: 45,
      previewTimeSec: 90,
    },
    summary:
      '254 Eligible Pokémon + Battle Bond Greninja · 178 Held Items (Item Clause) · 1 Mega Evolution/match (+ Mega Latias, Mega Latios, Mega Heatran, Mega Tatsugiri) · Timers 20m/7m/45s/90s.',
  },
  custom: {
    id: 'custom',
    name: 'Custom / Free Open (All 1,025 Pokémon)',
    shortLabel: 'Custom',
    startIsoUtc: null,
    endIsoUtc: null,
    sourceUrl: null,
    timers: {
      totalTimeSec: 0,
      playerTimeSec: 0,
      turnTimeSec: 30,
      previewTimeSec: 0,
    },
    summary:
      'All 1,025 Pokédex species unlocked with customizable tier parity, BST budgets, asymmetric level handicaps, bans, Mega Evolution, and Terastallization.',
  },
};

/**
 * @brief Exact 254 unique National Pokédex IDs legal in Regulation Set M-D (`pokemon.html`, 288 total forms).
 */
export const REG_M_D_ELIGIBLE_DEX_IDS: ReadonlySet<number> = new Set([
  3, 6, 9, 15, 18, 24, 25, 26, 36, 38, 40, 45, 53, 59, 65, 68, 71, 80, 83, 94, 115, 121, 122, 127,
  128, 130, 132, 134, 135, 136, 142, 143, 149, 154, 157, 160, 168, 181, 184, 186, 196, 197, 199,
  205, 208, 211, 212, 214, 227, 229, 248, 254, 257, 260, 279, 282, 302, 303, 306, 308, 310, 317,
  319, 323, 324, 326, 330, 334, 335, 336, 350, 351, 352, 354, 358, 359, 362, 373, 376, 377, 378,
  379, 380, 381, 389, 392, 395, 398, 405, 407, 409, 411, 428, 442, 445, 448, 450, 454, 460, 461,
  464, 470, 471, 472, 473, 474, 475, 478, 479, 485, 486, 497, 500, 503, 505, 510, 512, 514, 516,
  518, 530, 531, 534, 545, 547, 553, 560, 563, 569, 571, 579, 584, 587, 604, 609, 614, 615, 618,
  623, 635, 637, 638, 639, 640, 652, 655, 658, 660, 663, 666, 668, 670, 671, 673, 675, 676, 678,
  681, 683, 685, 687, 689, 691, 693, 695, 697, 699, 700, 701, 702, 706, 707, 709, 711, 713, 715,
  724, 727, 730, 733, 740, 745, 748, 750, 752, 758, 763, 765, 766, 768, 778, 780, 784, 812, 815,
  818, 823, 828, 841, 842, 844, 849, 853, 855, 858, 861, 863, 865, 866, 867, 869, 870, 871, 876,
  877, 887, 894, 895, 899, 900, 902, 903, 904, 908, 911, 914, 923, 925, 930, 931, 934, 936, 937,
  939, 943, 945, 952, 956, 959, 964, 968, 970, 972, 973, 977, 978, 979, 981, 983, 998, 1000,
  1013, 1018, 1019,
]);

/**
 * @brief Exact 178 Eligible Held Items from Regulation Set M-D (`item.html`).
 */
export const REG_M_D_ELIGIBLE_HELD_ITEMS: ReadonlySet<string> = new Set([
  'cheri-berry',
  'chesto-berry',
  'pecha-berry',
  'rawst-berry',
  'aspear-berry',
  'leppa-berry',
  'oran-berry',
  'persim-berry',
  'lum-berry',
  'sitrus-berry',
  'occa-berry',
  'passho-berry',
  'wacan-berry',
  'rindo-berry',
  'yache-berry',
  'chople-berry',
  'kebia-berry',
  'shuca-berry',
  'coba-berry',
  'payapa-berry',
  'tanga-berry',
  'charti-berry',
  'kasib-berry',
  'haban-berry',
  'colbur-berry',
  'babiri-berry',
  'chilan-berry',
  'bright-powder',
  'white-herb',
  'quick-claw',
  'mental-herb',
  'choice-band',
  'kings-rock',
  'silver-powder',
  'focus-band',
  'scope-lens',
  'metal-coat',
  'leftovers',
  'light-ball',
  'soft-sand',
  'hard-stone',
  'miracle-seed',
  'black-glasses',
  'black-belt',
  'magnet',
  'mystic-water',
  'sharp-beak',
  'poison-barb',
  'never-melt-ice',
  'spell-tag',
  'twisted-spoon',
  'charcoal',
  'dragon-fang',
  'silk-scarf',
  'shell-bell',
  'leek',
  'wide-lens',
  'muscle-band',
  'wise-glasses',
  'expert-belt',
  'light-clay',
  'life-orb',
  'toxic-orb',
  'flame-orb',
  'focus-sash',
  'zoom-lens',
  'metronome',
  'iron-ball',
  'icy-rock',
  'smooth-rock',
  'heat-rock',
  'damp-rock',
  'choice-scarf',
  'shed-shell',
  'big-root',
  'choice-specs',
  'rocky-helmet',
  'air-balloon',
  'red-card',
  'binding-band',
  'eject-button',
  'normal-gem',
  'weakness-policy',
  'assault-vest',
  'gengarite',
  'gardevoirite',
  'ampharosite',
  'venusaurite',
  'charizardite-x',
  'blastoisinite',
  'blazikenite',
  'medichamite',
  'houndoominite',
  'aggronite',
  'banettite',
  'tyranitarite',
  'scizorite',
  'pinsirite',
  'aerodactylite',
  'lucarionite',
  'abomasite',
  'kangaskhanite',
  'gyaradosite',
  'absolite',
  'charizardite-y',
  'alakazite',
  'heracronite',
  'mawilite',
  'manectite',
  'garchompite',
  'latiasite',
  'latiosite',
  'roseli-berry',
  'swampertite',
  'sceptilite',
  'sablenite',
  'altarianite',
  'galladite',
  'audinite',
  'metagrossite',
  'sharpedonite',
  'slowbronite',
  'steelixite',
  'pidgeotite',
  'glalitite',
  'cameruptite',
  'lopunnite',
  'salamencite',
  'beedrillite',
  'adrenaline-orb',
  'terrain-extender',
  'electric-seed',
  'psychic-seed',
  'misty-seed',
  'grassy-seed',
  'mirror-herb',
  'fairy-feather',
  'clefablite',
  'victreebelite',
  'starminite',
  'dragoninite',
  'meganiumite',
  'feraligite',
  'skarmorite',
  'froslassite',
  'heatranite',
  'emboarite',
  'excadrite',
  'scolipite',
  'scraftinite',
  'eelektrossite',
  'chandelurite',
  'chesnaughtite',
  'delphoxite',
  'greninjite',
  'pyroarite',
  'floettite',
  'malamarite',
  'barbaracite',
  'dragalgite',
  'hawluchanite',
  'drampanite',
  'falinksite',
  'raichunite-x',
  'raichunite-y',
  'chimechite',
  'absolite-z',
  'staraptite',
  'garchompite-z',
  'lucarionite-z',
  'golurkite',
  'meowsticite',
  'crabominite',
  'golisopite',
  'scovillainite',
  'baxcalibrite',
  'tatsugirinite',
  'glimmoranite',
]);

/** @brief Mega Stones newly unlocked under Regulation Set M-D. */
export const REG_M_D_NEWLY_ALLOWED_MEGAS: ReadonlySet<string> = new Set([
  'latiasite',
  'latiosite',
  'heatranite',
  'tatsugirinite',
]);

/** @brief Species Dex IDs receiving new Mega Evolutions under Regulation Set M-D (Latias, Latios, Heatran, Tatsugiri). */
export const REG_M_D_NEWLY_ALLOWED_MEGA_DEX_IDS: ReadonlySet<number> = new Set([380, 381, 485, 978]);

/**
 * @brief Normalizes legacy held-item aliases (`stick` -> `leek`) for Regulation M-D & Item Clause checks.
 * @param key Raw held-item slug.
 * @return Canonical held-item slug.
 */
export function normalizeArenaHeldItemKey(key: string): string {
  const clean = key.trim().toLowerCase();
  if (clean === 'stick') return 'leek';
  return clean;
}

/**
 * @brief Checks whether a National Pokédex ID is legal under the selected regulation.
 * @param dexId National Pokédex ID (`1..1025`).
 * @param regulation Active PokeArena regulation ID.
 * @return True if eligible to participate.
 */
export function isPokemonEligibleInRegulation(
  dexId: number,
  regulation: PokeArenaRegulationId,
): boolean {
  if (regulation === 'custom') return dexId >= 1 && dexId <= 1025;
  return REG_M_D_ELIGIBLE_DEX_IDS.has(dexId);
}

/**
 * @brief Checks whether a Held Item key is legal under the selected regulation.
 * @param heldItem Held-item slug (`''` allowed only when empty if checking explicit item).
 * @param regulation Active PokeArena regulation ID.
 * @return True if permitted.
 */
export function isHeldItemEligibleInRegulation(
  heldItem: string,
  regulation: PokeArenaRegulationId,
): boolean {
  if (!heldItem) return true;
  if (regulation === 'custom') return true;
  return REG_M_D_ELIGIBLE_HELD_ITEMS.has(normalizeArenaHeldItemKey(heldItem));
}
