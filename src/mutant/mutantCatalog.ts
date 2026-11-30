/**
 * @file src/mutant/mutantCatalog.ts
 * @brief Catalog definitions, types, constants, and Vietnamese display labels for Mutant Garden.
 * @details Adapted from DynoFreeChat (MIT License, Copyright (c) 2026 Nguyen Ba Khoa).
 * All mechanics match the real-time mutation stacking, 3x3 patch synergy, greenhouse,
 * and Nursery hybrid cross-breeding model of the original ASCII Garden implementation.
 */

/** @brief Number of crop plots in one 3x3 patch. */
export const PLOTS_PER_PATCH = 9;

/** @brief Number of 3x3 crop patches available per tab (9 patches = 81 plots). */
export const CROP_PATCHES_PER_TAB = 9;

/** @brief Number of 3x3 fruit tree patches available per tab (3 patches = 27 trees). */
export const FRUIT_PATCHES_PER_TAB = 3;

/** @brief Total crop plots in one tab. */
export const CROPS_PER_TAB = CROP_PATCHES_PER_TAB * PLOTS_PER_PATCH;

/** @brief Total fruit tree plots in one tab. */
export const TREES_PER_TAB = FRUIT_PATCHES_PER_TAB * PLOTS_PER_PATCH;

/** @brief Initial garden tabs unlocked on creation. */
export const STARTING_TABS = 1;

/** @brief Maximum garden tabs allowed per player. */
export const MAX_TABS = 4;

/** @brief Absolute crop ceiling across all tabs. */
export const MAX_CROPS = CROPS_PER_TAB * MAX_TABS;

/** @brief Absolute fruit tree ceiling across all tabs. */
export const MAX_TREES = TREES_PER_TAB * MAX_TABS;

/** @brief Coin cost of the first purchasable 3x3 crop patch. */
export const PATCH_BASE_PRICE = 5_000;

/** @brief Exponential cost multiplier per additional patch unlocked in a tab. */
export const PATCH_PRICE_FACTOR = 2;

/** @brief Starting coins granted to a new Mutant Garden owner. */
export const STARTING_COINS = 30;

/** @brief Starting carrot seeds granted to a new Mutant Garden owner. */
export const STARTING_SEEDS = 3;

/** @brief Shared deterministic epoch timestamp anchoring phases and shop rotations. */
export const EPOCH_MS = 1_767_225_600_000;

/** @brief Length of one 5-minute seed shop rotation window in milliseconds. */
export const SHOP_RESTOCK_MS = 5 * 60_000;

/** @brief Ratio by which initial watering reduces remaining growth duration. */
export const WATER_CUT_RATIO = 0.15;

/** @brief Base flat coin fee per plant watered via bulk Water All. */
export const WATER_ALL_COST = 5;

/** @brief Base flat coin fee per ready plant harvested via bulk Harvest All. */
export const HARVEST_ALL_COST = 20;

/** @brief Flat tax rate applied to gross produce sales. */
export const SELL_TAX_RATE = 0.1;

/** @brief Maximum seed purchase quantity per single transaction. */
export const MAX_BUY_QTY = 10;

/** @brief Chance that an event seed appears during a restock wave. */
export const EVENT_SEED_CHANCE = 0.01;

/** @brief Chance that a rare hand tool appears during a restock wave. */
export const TOOL_STOCK_CHANCE = 0.15;

/** @brief Real milliseconds in 24 hours; leaving a plant unwatered this long kills it. */
export const DAY_MS = 24 * 60 * 60_000;

/** @brief Unwatered thirst death threshold (24 hours). */
export const PLANT_THIRST_MS = DAY_MS;

/** @brief Cadence between independent weather mutation polls on growing plants (30 seconds). */
export const MUTATION_POLL_MS = 30_000;

/** @brief Base scaling factor applied per 30-second mutation poll. */
export const MUTATION_POLL_SCALE = 0.015;

/** @brief Reference 5-minute interval used to balance prestige/skill mutation bonuses. */
export const MUTATION_BONUS_INTERVAL_MS = 5 * 60_000;

/** @brief Fraction of initial roll odds used as baseline mutation growth scale. */
export const GROWTH_MUTATION_SCALE = 0.15;

/** @brief Maximum stacked copies of a single mutation on one crop. */
export const MAX_EFFECT_STACK = 5;

/** @brief Chances of rolling extra stacked copies 2..5 of an already triggered mutation. */
export const EFFECT_STACK_CHANCES: readonly number[] = [0, 0, 0.25, 0.05, 0.01, 0.005];

/** @brief Spray boost factor multiplying matching mutation base chances. */
export const SPRAY_MUTATION_BOOST = 1.05;

/** @brief Initial soil fertility percentage on a fresh plot. */
export const SOIL_START = 100;

/** @brief Fertility lost per single crop harvest on a plot. */
export const SOIL_STEP = 5;

/** @brief Coin cost per 5% fertility recovery step when renovating soil. */
export const SOIL_RENOVATE_STEP_COST = 10;

/** @brief Duration of one background hazard/pest cycle (6 minutes). */
export const FARM_CYCLE_MS = 6 * 60_000;

/** @brief Pest chance per cycle on unprotected outdoor plants. */
export const PEST_CHANCE_PER_CYCLE = 0.04;

/** @brief Growth penalty multiplier when pests strike remaining growth duration. */
export const PEST_GROWTH_PENALTY = 1.5;

/** @brief Sale value multiplier applied when harvested produce is pest-infested. */
export const PEST_VALUE_MULTIPLIER = 0.5;

/** @brief Coin cost to spray pesticide on one infested plant. */
export const PEST_SPRAY_COST = 100;

/** @brief Pest immunity duration granted after pesticide application (24 hours). */
export const PEST_PROTECTION_MS = 24 * 60 * 60_000;

/** @brief Per-cycle probability that an outdoor plant catches disease. */
export const DISEASE_CHANCE_PER_CYCLE = 0.0015;

/** @brief Per-cycle probability that disease spreads to an adjacent same-patch neighbor. */
export const DISEASE_SPREAD_CHANCE = 0.03;

/** @brief Infested crop cycles before an untreated crop dies of disease. */
export const DISEASE_DEATH_CYCLES = 3;

/** @brief Greenhouse upgrade costs for levels 1, 2, and 3 (27 / 54 / 81 slots). */
export const GREENHOUSE_PRICES: readonly number[] = [2_000_000, 4_000_000, 8_000_000];

/** @brief Maximum greenhouse slots (9x9 grid = 81). */
export const GREENHOUSE_SLOTS = 81;

/** @brief Greenhouse slots unlocked per upgrade tier. */
export const GREENHOUSE_SLOTS_PER_LEVEL = 27;

/** @brief Guaranteed mutation applied to every harvested greenhouse crop (3x value). */
export const GREENHOUSE_MUTATION: EffectId = 'highquality';

/** @brief Prefix for Nursery cross-bred hybrid seed identifiers. */
export const HYBRID_PREFIX = 'hybrid:';

/** @brief Minimum parent varieties required for Nursery cross-breeding. */
export const MIN_BREED_PARENTS = 2;

/** @brief Maximum parent varieties allowed in one Nursery cross-breed. */
export const MAX_BREED_PARENTS = 6;

/** @brief Maximum custom hybrid varieties stored per garden. */
export const MAX_HYBRIDS = 40;

/** @brief Base coin cost for 2-parent Nursery cross-breeding. */
export const NURSERY_BASE_COST = 50_000;

/** @brief Cost multiplier per additional parent above two (`50,000 * 3^(k-2)`). */
export const NURSERY_COST_FACTOR = 3;

/** @brief Maximum genetics splice bonus percentage points earned by splicing harvested crops. */
export const SPLICE_MAX_BONUS = 20;

/** @brief Minimum pest-infested crops required to compost into one Organic Compost. */
export const COMPOST_RATIO = 2;

/** @brief Number of seeds extracted per crop processed by the Mutant Garden Seed Maker. */
export const SEED_MAKER_YIELD = 2;

/** @brief Real-world duration (24h IRL) required by the Seed Maker to process one batch. */
export const SEED_MAKER_DURATION_MS = DAY_MS;

/** @brief Maximum concurrent Seed Maker processing jobs queued at the same time. */
export const SEED_MAKER_MAX_JOBS = 12;

/** @brief Price in coins for one Seed Maker Catalyst (cuts remaining 24h job time by 50%). */
export const SEED_CATALYST_PRICE = 250_000;

/** @brief Remaining-time reduction ratio applied by one Seed Maker Catalyst. */
export const SEED_CATALYST_CUT_RATIO = 0.5;

/** @brief Daily quest identifiers for Mutant Garden. */
export type MutantDailyQuestId = 'harvest_10' | 'seed_maker_2' | 'mutate_5';

/** @brief Definition of a repeatable UTC-daily Mutant Garden quest. */
export interface MutantDailyQuestDef {
  readonly id: MutantDailyQuestId;
  readonly titleVi: string;
  readonly target: number;
  readonly rewardCoins: number;
  readonly rewardSupply?: SupplyId;
  readonly rewardQty?: number;
}

/** @brief Fixed set of 3 UTC-daily quests available in Mutant Garden. */
export const MUTANT_DAILY_QUESTS: readonly MutantDailyQuestDef[] = [
  {
    id: 'harvest_10',
    titleVi: 'Thu hoạch 10 cây bất kỳ',
    target: 10,
    rewardCoins: 500_000,
    rewardSupply: 'compost',
    rewardQty: 2,
  },
  {
    id: 'seed_maker_2',
    titleVi: 'Đưa 2 khay vào Máy Tạo Hạt 24h',
    target: 2,
    rewardCoins: 250_000,
    rewardSupply: 'seedCatalyst',
    rewardQty: 1,
  },
  {
    id: 'mutate_5',
    titleVi: 'Thu hoạch nông sản có đột biến 5 lần',
    target: 5,
    rewardCoins: 1_000_000,
    rewardSupply: 'seedCatalyst',
    rewardQty: 1,
  },
];

/** @brief Phases within the 20-minute day/night rotation. */
export type DayPhaseId = 'day' | 'dusk' | 'night' | 'dawn';

/** @brief Definition of one day-cycle phase. */
export interface DayPhaseDefinition {
  /** @brief Stable phase identifier. */
  readonly id: DayPhaseId;
  /** @brief Phase duration in milliseconds. */
  readonly durationMs: number;
  /** @brief Growth-time multiplier active during this phase (`< 1` accelerates growth). */
  readonly growScale: number;
}

/** @brief Four-phase 20-minute cycle: 7m day, 3m dusk, 7m night, 3m dawn. */
export const DAY_PHASES: readonly DayPhaseDefinition[] = [
  { id: 'day', durationMs: 7 * 60_000, growScale: 1 },
  { id: 'dusk', durationMs: 3 * 60_000, growScale: 0.9 },
  { id: 'night', durationMs: 7 * 60_000, growScale: 1.15 },
  { id: 'dawn', durationMs: 3 * 60_000, growScale: 0.85 },
];

/** @brief Combined duration of one complete Day/Dusk/Night/Dawn rotation (20 minutes). */
export const DAY_CYCLE_MS = DAY_PHASES.reduce((sum, phase) => sum + phase.durationMs, 0);

/** @brief Valid crop seed identifiers ported from DynoFreeChat. */
export type SeedId =
  | 'carrot'
  | 'parsnip'
  | 'potato'
  | 'sunflower'
  | 'lavender'
  | 'cauliflower'
  | 'cucumber'
  | 'tomato'
  | 'strawberry'
  | 'corn'
  | 'hop'
  | 'blueberry'
  | 'pumpkin'
  | 'watermelon'
  | 'pineapple'
  | 'pitcher'
  | 'mushroom'
  | 'rice'
  | 'chili'
  | 'eggplant'
  | 'bamboo'
  | 'cacao'
  | 'dragonFruit'
  | 'ginseng'
  | 'moonflower'
  | 'frostberry'
  | 'beanstalk'
  | 'emberLily'
  | 'sugarApple'
  | 'durian'
  | 'lotus'
  | 'venusFlyTrap'
  | 'starfruit'
  | 'hazelnut'
  | 'olive'
  | 'broccoli'
  | 'onion'
  | 'garlic'
  | 'wheat'
  | 'sugarcane'
  | 'cactus'
  | 'daffodil'
  | 'tulip'
  | 'rose'
  | 'daisy'
  | 'greenBean'
  | 'beet'
  | 'radish'
  | 'lettuce'
  | 'cabbage'
  | 'honeydew'
  | 'cantaloupe'
  | 'papaya'
  | 'pomegranate'
  | 'raspberry'
  | 'blackberry'
  | 'passionfruit'
  | 'lychee'
  | 'persimmon'
  | 'fig'
  | 'avocado'
  | 'jalapeno'
  | 'bellPepper'
  | 'asparagus'
  | 'ghostPepper'
  | 'cocomelon';

/** @brief Valid fruit tree identifiers. */
export type TreeId =
  | 'apple'
  | 'grape'
  | 'orange'
  | 'plum'
  | 'apricot'
  | 'coconut'
  | 'elderberry'
  | 'banana'
  | 'cherry'
  | 'peach'
  | 'pear'
  | 'lemon'
  | 'lime'
  | 'mango'
  | 'kiwi';

/** @brief Custom Nursery hybrid seed identifier (`hybrid:<n>`). */
export type HybridId = `hybrid:${string}`;

/** @brief Static or custom hybrid crop seed identifier. */
export type AnySeedId = SeedId | HybridId;

/** @brief Any plantable or sellable crop/fruit/hybrid identifier. */
export type AnyItemId = SeedId | TreeId | HybridId;

/** @brief Static mutation effect identifiers (31 distinct mutations). */
export type EffectId =
  | 'wet'
  | 'golden'
  | 'frozen'
  | 'snow'
  | 'chill'
  | 'sunray'
  | 'smoked'
  | 'cracked'
  | 'onfire'
  | 'aurora'
  | 'meteor'
  | 'moonlit'
  | 'toxic'
  | 'plasma'
  | 'gilded'
  | 'crystal'
  | 'rainbow'
  | 'shocked'
  | 'bloodlit'
  | 'radioactive'
  | 'disco'
  | 'cosmic'
  | 'metallic'
  | 'glimmering'
  | 'twisted'
  | 'diamond'
  | 'burnt'
  | 'shriveled'
  | 'pale'
  | 'brainrot'
  | 'highquality';

/** @brief Negative mutations excluded from Greenhouse cultivation. */
export const BAD_MUTATIONS: ReadonlySet<EffectId> = new Set(['burnt', 'shriveled', 'pale']);

/** @brief Flower/herb species triggering Companion synergy when orthogonally adjacent. */
export const FLOWER_OR_HERB_SEEDS: ReadonlySet<string> = new Set([
  'lavender',
  'sunflower',
  'rose',
  'daffodil',
  'tulip',
  'daisy',
  'lotus',
  'moonflower',
  'emberLily',
]);

/** @brief Weather event identifiers (30 events). */
export type EventId =
  | 'calm'
  | 'rain'
  | 'goldenHour'
  | 'frost'
  | 'marketBoom'
  | 'snowfall'
  | 'coldSnap'
  | 'heatwave'
  | 'smoke'
  | 'drought'
  | 'wildfire'
  | 'meteorShower'
  | 'auroraNight'
  | 'moonlight'
  | 'toxicRain'
  | 'plasmaStorm'
  | 'goldenFog'
  | 'crystalFrost'
  | 'rainbowSky'
  | 'blightWind'
  | 'thunderstorm'
  | 'bloodMoon'
  | 'acidRain'
  | 'discoNight'
  | 'cosmicRift'
  | 'metallicDew'
  | 'glimmerFog'
  | 'twister'
  | 'diamondSky'
  | 'emberRain';

/** @brief Fertilizer supply identifiers. */
export type FertilizerId = 'compost' | 'speedGrow' | 'superGrow' | 'bioBoost' | 'moonCompost';

/** @brief Mutation-boosting spray identifiers. */
export type SprayId =
  | 'goldenSpray'
  | 'frostSpray'
  | 'snowSpray'
  | 'stormSpray'
  | 'cosmicSpray'
  | 'diamondSpray'
  | 'prismSpray';

/** @brief Supply item identifier stored in bag supplies. */
export type SupplyId = FertilizerId | SprayId | 'seedCatalyst';

/** @brief Rare hand tool identifiers. */
export type ToolId = 'autoWater' | 'reclaimer' | 'shovel' | 'favoriteLock';

/** @brief 3x3 / 9x9 adjacency synergy identifiers. */
export type SynergyId = 'trio' | 'companion' | 'harmony';

/** @brief Quality tier generated by Nursery hybrid cross-breeding. */
export type HybridTier = 'elite' | 'normal' | 'dud';

/** @brief Metadata definition for a plantable seed variety. */
export interface SeedDefinition {
  /** @brief Stable seed identifier. */
  readonly id: SeedId;
  /** @brief Base growth time in milliseconds before weather/phase/fertilizer scaling. */
  readonly growMs: number;
  /** @brief Nominal shop buy price in coins. */
  readonly buy: number;
  /** @brief Nominal plain sell price in coins before multipliers and stars. */
  readonly sell: number;
  /** @brief Four ASCII growth glyphs: seed, sprout, young, ripe. */
  readonly art: readonly [string, string, string, string];
  /** @brief True if the plant remains rooted and regrows after harvest. */
  readonly regrow: boolean;
  /** @brief Optional event-only / rare shop marker. */
  readonly rare?: boolean;
  /** @brief Optional category filter (e.g. 'fruit'). */
  readonly category?: string;
  /** @brief True if locked behind prestige tiers. */
  readonly prestigeOnly?: boolean;
  /** @brief Restock appearance chance when rare. */
  readonly rareChance?: number;
  /** @brief Active weather bonus multiplier on crop sell price. */
  readonly eventBonus?: { readonly events: readonly EventId[]; readonly multiplier: number };
}

/** @brief Complete crop seed catalog (66 seeds). */
export const SEEDS: readonly SeedDefinition[] = [
  { id: 'carrot', growMs: 3 * 60_000, buy: 5, sell: 9, art: ['.', 'v', 'Y', '^'], regrow: false },
  { id: 'parsnip', growMs: 6 * 60_000, buy: 14, sell: 30, art: ['.', 'v', 'Y', 'p'], regrow: false },
  { id: 'potato', growMs: 7 * 60_000, buy: 16, sell: 36, art: ['.', 'v', 'Y', 't'], regrow: false },
  { id: 'sunflower', growMs: 14 * 60_000, buy: 55, sell: 130, art: ['.', 'v', 'Y', 'X'], regrow: false },
  { id: 'lavender', growMs: 16 * 60_000, buy: 70, sell: 160, art: ['.', 'v', 'Y', 'l'], regrow: false },
  { id: 'cauliflower', growMs: 20 * 60_000, buy: 90, sell: 220, art: ['.', 'v', 'Y', 'f'], regrow: false },
  { id: 'cucumber', growMs: 10 * 60_000, buy: 20, sell: 30, art: ['.', 'v', 'Y', 'c'], regrow: true },
  { id: 'tomato', growMs: 8 * 60_000, buy: 14, sell: 28, art: ['.', 'v', 'Y', 'o'], regrow: true },
  { id: 'strawberry', growMs: 12 * 60_000, buy: 40, sell: 60, art: ['.', 'v', 'Y', 's'], regrow: true },
  { id: 'corn', growMs: 15 * 60_000, buy: 30, sell: 70, art: ['.', 'v', 'Y', 'u'], regrow: true },
  { id: 'hop', growMs: 18 * 60_000, buy: 50, sell: 90, art: ['.', 'v', 'Y', 'h'], regrow: true },
  { id: 'blueberry', growMs: 25 * 60_000, buy: 80, sell: 140, art: ['.', 'v', 'Y', 'b'], regrow: true },
  { id: 'pumpkin', growMs: 30 * 60_000, buy: 70, sell: 150, art: ['.', 'v', 'Y', '@'], regrow: true },
  { id: 'watermelon', growMs: 22 * 60_000, buy: 80, sell: 120, art: ['.', 'v', 'Y', 'w'], regrow: true },
  { id: 'pineapple', growMs: 28 * 60_000, buy: 100, sell: 160, art: ['.', 'v', 'Y', 'i'], regrow: true },
  { id: 'pitcher', growMs: 35 * 60_000, buy: 120, sell: 200, art: ['.', 'v', 'Y', '&'], regrow: true },
  { id: 'mushroom', growMs: 5 * 60_000, buy: 35, sell: 75, art: ['.', 'v', 'Y', 'm'], regrow: false },
  { id: 'rice', growMs: 8 * 60_000, buy: 25, sell: 55, art: ['.', 'v', 'Y', 'r'], regrow: false },
  { id: 'chili', growMs: 14 * 60_000, buy: 35, sell: 65, art: ['.', 'v', 'Y', 'j'], regrow: true },
  { id: 'eggplant', growMs: 18 * 60_000, buy: 75, sell: 175, art: ['.', 'v', 'Y', 'e'], regrow: false },
  { id: 'bamboo', growMs: 22 * 60_000, buy: 90, sell: 150, art: ['.', 'v', 'Y', 't'], regrow: true },
  { id: 'cacao', growMs: 24 * 60_000, buy: 140, sell: 330, art: ['.', 'v', 'Y', 'k'], regrow: false },
  { id: 'dragonFruit', growMs: 32 * 60_000, buy: 180, sell: 300, art: ['.', 'v', 'Y', 'D'], regrow: true },
  { id: 'ginseng', growMs: 40 * 60_000, buy: 300, sell: 800, art: ['.', 'v', 'Y', 'g'], regrow: false },
  {
    id: 'moonflower',
    growMs: 26 * 60_000,
    buy: 200,
    sell: 260,
    art: ['.', 'v', 'Y', 'M'],
    regrow: true,
    rare: true,
    eventBonus: { events: ['goldenHour'], multiplier: 3 },
  },
  {
    id: 'frostberry',
    growMs: 24 * 60_000,
    buy: 220,
    sell: 300,
    art: ['.', 'v', 'Y', 'B'],
    regrow: false,
    rare: true,
    eventBonus: { events: ['frost', 'snowfall'], multiplier: 2 },
  },
  { id: 'broccoli', growMs: 20 * 60_000, buy: 80, sell: 160, art: ['.', 'v', 'Y', 'B'], regrow: true },
  { id: 'onion', growMs: 18 * 60_000, buy: 60, sell: 110, art: ['.', 'v', 'Y', 'o'], regrow: false },
  { id: 'garlic', growMs: 22 * 60_000, buy: 90, sell: 170, art: ['.', 'v', 'Y', 'G'], regrow: false },
  { id: 'wheat', growMs: 24 * 60_000, buy: 70, sell: 130, art: ['.', 'v', 'Y', 'W'], regrow: true },
  { id: 'sugarcane', growMs: 30 * 60_000, buy: 110, sell: 220, art: ['.', 'v', 'Y', 'S'], regrow: true },
  { id: 'cactus', growMs: 35 * 60_000, buy: 160, sell: 280, art: ['.', 'v', 'Y', 'c'], regrow: true },
  { id: 'daffodil', growMs: 18 * 60_000, buy: 50, sell: 95, art: ['.', 'v', 'Y', 'd'], regrow: false },
  { id: 'tulip', growMs: 20 * 60_000, buy: 60, sell: 115, art: ['.', 'v', 'Y', 'u'], regrow: false },
  { id: 'rose', growMs: 26 * 60_000, buy: 140, sell: 260, art: ['.', 'v', 'Y', 'R'], regrow: false },
  { id: 'daisy', growMs: 16 * 60_000, buy: 40, sell: 75, art: ['.', 'v', 'Y', 'y'], regrow: false },
  { id: 'greenBean', growMs: 22 * 60_000, buy: 70, sell: 140, art: ['.', 'v', 'Y', 'n'], regrow: true },
  { id: 'beet', growMs: 24 * 60_000, buy: 90, sell: 180, art: ['.', 'v', 'Y', 'b'], regrow: false },
  { id: 'radish', growMs: 18 * 60_000, buy: 50, sell: 100, art: ['.', 'v', 'Y', 'r'], regrow: false },
  { id: 'lettuce', growMs: 20 * 60_000, buy: 60, sell: 120, art: ['.', 'v', 'Y', 'l'], regrow: false },
  { id: 'cabbage', growMs: 28 * 60_000, buy: 120, sell: 230, art: ['.', 'v', 'Y', 'k'], regrow: false },
  { id: 'honeydew', growMs: 32 * 60_000, buy: 200, sell: 380, art: ['.', 'v', 'Y', 'h'], regrow: true },
  { id: 'cantaloupe', growMs: 34 * 60_000, buy: 220, sell: 420, art: ['.', 'v', 'Y', 'q'], regrow: true },
  { id: 'papaya', growMs: 36 * 60_000, buy: 260, sell: 500, art: ['.', 'v', 'Y', 'p'], regrow: true },
  { id: 'pomegranate', growMs: 40 * 60_000, buy: 320, sell: 620, art: ['.', 'v', 'Y', 'P'], regrow: true },
  { id: 'raspberry', growMs: 24 * 60_000, buy: 100, sell: 210, art: ['.', 'v', 'Y', 'j'], regrow: true },
  { id: 'blackberry', growMs: 26 * 60_000, buy: 120, sell: 250, art: ['.', 'v', 'Y', 'x'], regrow: true },
  { id: 'passionfruit', growMs: 38 * 60_000, buy: 300, sell: 600, art: ['.', 'v', 'Y', 'f'], regrow: true },
  { id: 'lychee', growMs: 42 * 60_000, buy: 360, sell: 720, art: ['.', 'v', 'Y', 'L'], regrow: true },
  { id: 'persimmon', growMs: 36 * 60_000, buy: 280, sell: 560, art: ['.', 'v', 'Y', 'm'], regrow: true },
  { id: 'fig', growMs: 30 * 60_000, buy: 240, sell: 480, art: ['.', 'v', 'Y', 'F'], regrow: true },
  { id: 'avocado', growMs: 44 * 60_000, buy: 400, sell: 800, art: ['.', 'v', 'Y', 'A'], regrow: true },
  { id: 'jalapeno', growMs: 28 * 60_000, buy: 150, sell: 300, art: ['.', 'v', 'Y', 'i'], regrow: true },
  { id: 'bellPepper', growMs: 30 * 60_000, buy: 170, sell: 340, art: ['.', 'v', 'Y', 'v'], regrow: true },
  { id: 'asparagus', growMs: 32 * 60_000, buy: 190, sell: 380, art: ['.', 'v', 'Y', 'a'], regrow: true },
  {
    id: 'beanstalk',
    growMs: 60 * 60_000,
    buy: 3_000_000,
    sell: 150_000,
    art: ['.', 'v', 'Y', 'B'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.02,
  },
  {
    id: 'emberLily',
    growMs: 20 * 60_000,
    buy: 5_000_000,
    sell: 250_000,
    art: ['.', 'v', 'Y', 'e'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.01,
  },
  {
    id: 'sugarApple',
    growMs: 25 * 60_000,
    buy: 5_000_000,
    sell: 250_000,
    art: ['.', 'v', 'Y', 'S'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.01,
  },
  {
    id: 'durian',
    growMs: 30 * 60_000,
    buy: 5_000_000,
    sell: 250_000,
    art: ['.', 'v', 'Y', 'D'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.01,
  },
  {
    id: 'lotus',
    growMs: 35 * 60_000,
    buy: 10_000_000,
    sell: 500_000,
    art: ['.', 'v', 'Y', 'L'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.01,
  },
  {
    id: 'venusFlyTrap',
    growMs: 90 * 60_000,
    buy: 10_000_000,
    sell: 15_000_000,
    art: ['.', 'v', 'Y', 'V'],
    regrow: false,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.005,
  },
  {
    id: 'starfruit',
    growMs: 40 * 60_000,
    buy: 10_000_000,
    sell: 500_000,
    art: ['.', 'v', 'Y', '*'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.005,
  },
  {
    id: 'hazelnut',
    growMs: 100 * 60_000,
    buy: 10_000_000,
    sell: 500_000,
    art: ['.', 'v', 'Y', 'H'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.005,
  },
  {
    id: 'olive',
    growMs: 45 * 60_000,
    buy: 20_000_000,
    sell: 1_000_000,
    art: ['.', 'v', 'Y', 'O'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.0025,
  },
  {
    id: 'ghostPepper',
    growMs: 50 * 60_000,
    buy: 7_000_000,
    sell: 350_000,
    art: ['.', 'v', 'Y', '!'],
    regrow: true,
    rare: true,
    prestigeOnly: true,
    rareChance: 0.01,
  },
  {
    id: 'cocomelon',
    growMs: 30 * 60_000,
    buy: 1_000_000_000,
    sell: 50_000_000,
    regrow: true,
    prestigeOnly: true,
    art: ['.', 'v', 'Y', 'C'],
  },
];

/** @brief Metadata definition for a perennial fruit tree. */
export interface TreeDefinition {
  /** @brief Stable tree identifier. */
  readonly id: TreeId;
  /** @brief Base fruiting time in milliseconds. */
  readonly growMs: number;
  /** @brief Sapling price paid directly from wallet when planted. */
  readonly buy: number;
  /** @brief Base coin value per plain fruit. */
  readonly sell: number;
  /** @brief Four ASCII glyphs: sapling, sprout, young, fruiting. */
  readonly art: readonly [string, string, string, string];
}

/** @brief Perennial fruit tree catalog (15 species). */
export const TREES: readonly TreeDefinition[] = [
  { id: 'apple', growMs: 25 * 60_000, buy: 150, sell: 260, art: ['.', 'v', 'Y', 'a'] },
  { id: 'grape', growMs: 20 * 60_000, buy: 120, sell: 180, art: ['.', 'v', 'Y', 'g'] },
  { id: 'orange', growMs: 30 * 60_000, buy: 220, sell: 350, art: ['.', 'v', 'Y', 'O'] },
  { id: 'plum', growMs: 35 * 60_000, buy: 280, sell: 420, art: ['.', 'v', 'Y', 'm'] },
  { id: 'apricot', growMs: 40 * 60_000, buy: 320, sell: 500, art: ['.', 'v', 'Y', 'A'] },
  { id: 'coconut', growMs: 45 * 60_000, buy: 400, sell: 620, art: ['.', 'v', 'Y', 'C'] },
  { id: 'elderberry', growMs: 50 * 60_000, buy: 480, sell: 760, art: ['.', 'v', 'Y', 'e'] },
  { id: 'banana', growMs: 28 * 60_000, buy: 180, sell: 320, art: ['.', 'v', 'Y', 'N'] },
  { id: 'cherry', growMs: 30 * 60_000, buy: 200, sell: 360, art: ['.', 'v', 'Y', 'C'] },
  { id: 'peach', growMs: 32 * 60_000, buy: 240, sell: 430, art: ['.', 'v', 'Y', 'E'] },
  { id: 'pear', growMs: 34 * 60_000, buy: 260, sell: 470, art: ['.', 'v', 'Y', 'R'] },
  { id: 'lemon', growMs: 36 * 60_000, buy: 300, sell: 540, art: ['.', 'v', 'Y', 'Z'] },
  { id: 'lime', growMs: 38 * 60_000, buy: 320, sell: 580, art: ['.', 'v', 'Y', 'I'] },
  { id: 'mango', growMs: 42 * 60_000, buy: 380, sell: 700, art: ['.', 'v', 'Y', 'M'] },
  { id: 'kiwi', growMs: 44 * 60_000, buy: 420, sell: 780, art: ['.', 'v', 'Y', 'K'] },
];

/** @brief Mutation effect metadata. */
export interface EffectDefinition {
  /** @brief Stable mutation identifier. */
  readonly id: EffectId;
  /** @brief Single ASCII symbol drawn inside plot boxes. */
  readonly mark: string;
  /** @brief Multiplicative sale value factor per copy. */
  readonly multiplier: number;
  /** @brief True if rolled naturally by weather/baseline polls. */
  readonly natural: boolean;
}

/** @brief Complete mutation catalog (31 effects, ordered by deterministic roll priority). */
export const EFFECTS: readonly EffectDefinition[] = [
  { id: 'wet', mark: '~', multiplier: 2, natural: false },
  { id: 'golden', mark: '$', multiplier: 5, natural: true },
  { id: 'frozen', mark: '*', multiplier: 3, natural: true },
  { id: 'snow', mark: '+', multiplier: 2.5, natural: true },
  { id: 'chill', mark: ',', multiplier: 3.5, natural: true },
  { id: 'sunray', mark: "'", multiplier: 3, natural: true },
  { id: 'smoked', mark: '%', multiplier: 4, natural: true },
  { id: 'cracked', mark: '/', multiplier: 4.5, natural: true },
  { id: 'onfire', mark: '!', multiplier: 6, natural: true },
  { id: 'aurora', mark: '&', multiplier: 3.2, natural: true },
  { id: 'meteor', mark: '^', multiplier: 5.5, natural: true },
  { id: 'moonlit', mark: 'o', multiplier: 3.8, natural: true },
  { id: 'toxic', mark: 'x', multiplier: 4.2, natural: true },
  { id: 'plasma', mark: '@', multiplier: 7, natural: true },
  { id: 'gilded', mark: 'G', multiplier: 4.8, natural: true },
  { id: 'crystal', mark: 'C', multiplier: 3.6, natural: true },
  { id: 'rainbow', mark: 'R', multiplier: 6.5, natural: true },
  { id: 'shocked', mark: 'z', multiplier: 4.6, natural: true },
  { id: 'bloodlit', mark: 'B', multiplier: 5.2, natural: true },
  { id: 'radioactive', mark: 'r', multiplier: 6, natural: true },
  { id: 'disco', mark: 'd', multiplier: 5.8, natural: true },
  { id: 'cosmic', mark: 'c', multiplier: 8, natural: true },
  { id: 'metallic', mark: 'M', multiplier: 4, natural: true },
  { id: 'glimmering', mark: 'g', multiplier: 5, natural: true },
  { id: 'twisted', mark: 't', multiplier: 4.4, natural: true },
  { id: 'diamond', mark: 'D', multiplier: 9, natural: true },
  { id: 'burnt', mark: 'b', multiplier: 0.7, natural: true },
  { id: 'shriveled', mark: '-', multiplier: 0.5, natural: true },
  { id: 'pale', mark: '.', multiplier: 0.7, natural: true },
  { id: 'brainrot', mark: '?', multiplier: 20, natural: false },
  { id: 'highquality', mark: 'H', multiplier: 3, natural: false },
];

/** @brief Baseline mutation probabilities active even under calm weather. */
export const BASE_EFFECT_CHANCES: Readonly<Partial<Record<EffectId, number>>> = {
  golden: 0.03,
  frozen: 0.02,
  moonlit: 0.015,
  shocked: 0.008,
  metallic: 0.006,
  glimmering: 0.005,
  disco: 0.003,
  cosmic: 0.001,
  pale: 0.02,
  shriveled: 0.015,
};

/** @brief Weather event modifier definition. */
export interface EventDefinition {
  /** @brief Stable event identifier. */
  readonly id: EventId;
  /** @brief Growth speed modifier (`> 1` accelerates growth). */
  readonly growScale: number;
  /** @brief Bonus natural mutation roll weights contributed by this event. */
  readonly effectChances: Readonly<Partial<Record<EffectId, number>>>;
  /** @brief Sale price multiplier active during the event window. */
  readonly sellBonus: number;
}

/** @brief Complete catalog of 30 weather events. */
export const EVENTS: readonly EventDefinition[] = [
  { id: 'calm', growScale: 1, sellBonus: 1, effectChances: {} },
  { id: 'rain', growScale: 1.25, sellBonus: 1, effectChances: {} },
  { id: 'goldenHour', growScale: 1, sellBonus: 1, effectChances: { golden: 0.12 } },
  { id: 'frost', growScale: 0.9, sellBonus: 1, effectChances: { frozen: 0.1 } },
  { id: 'marketBoom', growScale: 1, sellBonus: 1.2, effectChances: {} },
  { id: 'snowfall', growScale: 0.9, sellBonus: 1, effectChances: { snow: 0.15 } },
  { id: 'coldSnap', growScale: 0.85, sellBonus: 1, effectChances: { chill: 0.15 } },
  { id: 'heatwave', growScale: 1.1, sellBonus: 1, effectChances: { sunray: 0.15 } },
  { id: 'smoke', growScale: 1, sellBonus: 1, effectChances: { smoked: 0.12 } },
  { id: 'drought', growScale: 0.8, sellBonus: 1, effectChances: { cracked: 0.12 } },
  { id: 'wildfire', growScale: 0.95, sellBonus: 1.15, effectChances: { onfire: 0.08 } },
  { id: 'meteorShower', growScale: 0.95, sellBonus: 1.2, effectChances: { meteor: 0.1 } },
  { id: 'auroraNight', growScale: 1.05, sellBonus: 1.1, effectChances: { aurora: 0.12 } },
  { id: 'moonlight', growScale: 1.05, sellBonus: 1, effectChances: { moonlit: 0.15 } },
  { id: 'toxicRain', growScale: 1, sellBonus: 1.05, effectChances: { toxic: 0.1 } },
  { id: 'plasmaStorm', growScale: 0.9, sellBonus: 1.25, effectChances: { plasma: 0.04 } },
  { id: 'goldenFog', growScale: 1, sellBonus: 1.1, effectChances: { gilded: 0.12 } },
  { id: 'crystalFrost', growScale: 0.95, sellBonus: 1.1, effectChances: { crystal: 0.12 } },
  { id: 'rainbowSky', growScale: 1.1, sellBonus: 1.15, effectChances: { rainbow: 0.05 } },
  { id: 'blightWind', growScale: 0.9, sellBonus: 0.9, effectChances: { shriveled: 0.15, pale: 0.1 } },
  { id: 'thunderstorm', growScale: 1.15, sellBonus: 1.1, effectChances: { shocked: 0.12 } },
  { id: 'bloodMoon', growScale: 1.05, sellBonus: 1.2, effectChances: { bloodlit: 0.1 } },
  { id: 'acidRain', growScale: 0.95, sellBonus: 1.05, effectChances: { radioactive: 0.08, toxic: 0.08 } },
  { id: 'discoNight', growScale: 1.1, sellBonus: 1.15, effectChances: { disco: 0.08 } },
  { id: 'cosmicRift', growScale: 1.2, sellBonus: 1.3, effectChances: { cosmic: 0.03 } },
  { id: 'metallicDew', growScale: 1, sellBonus: 1.1, effectChances: { metallic: 0.12 } },
  { id: 'glimmerFog', growScale: 1, sellBonus: 1.15, effectChances: { glimmering: 0.1 } },
  { id: 'twister', growScale: 0.85, sellBonus: 1, effectChances: { twisted: 0.12 } },
  { id: 'diamondSky', growScale: 1.05, sellBonus: 1.35, effectChances: { diamond: 0.015 } },
  { id: 'emberRain', growScale: 0.95, sellBonus: 1, effectChances: { burnt: 0.1, onfire: 0.03 } },
];

/** @brief Fertilizer supply definition. */
export interface FertilizerDefinition {
  /** @brief Stable fertilizer id. */
  readonly id: FertilizerId;
  /** @brief Growth duration multiplier (`< 1` shortens remaining grow time). */
  readonly growMultiplier: number;
  /** @brief Number of harvests before exhausting. */
  readonly harvests: number;
  /** @brief Shop purchase cost in coins. */
  readonly price: number;
}

/** @brief Five growth-boosting fertilizers. */
export const FERTILIZERS: readonly FertilizerDefinition[] = [
  { id: 'compost', growMultiplier: 0.75, harvests: 2, price: 25 },
  { id: 'speedGrow', growMultiplier: 0.6, harvests: 3, price: 60 },
  { id: 'superGrow', growMultiplier: 0.45, harvests: 4, price: 140 },
  { id: 'bioBoost', growMultiplier: 0.5, harvests: 5, price: 260 },
  { id: 'moonCompost', growMultiplier: 0.55, harvests: 4, price: 420 },
];

/** @brief Mutation spray supply definition. */
export interface SprayDefinition {
  /** @brief Stable spray id. */
  readonly id: SprayId;
  /** @brief Target mutations amplified by this spray. */
  readonly effects: readonly EffectId[];
  /** @brief Number of harvest cycles boosted. */
  readonly harvests: number;
  /** @brief Shop purchase price in coins. */
  readonly price: number;
}

/** @brief Seven premium mutation-boosting sprays. */
export const SPRAYS: readonly SprayDefinition[] = [
  { id: 'goldenSpray', effects: ['golden'], harvests: 2, price: 25_000 },
  { id: 'frostSpray', effects: ['frozen'], harvests: 2, price: 20_000 },
  { id: 'snowSpray', effects: ['snow'], harvests: 2, price: 20_000 },
  { id: 'stormSpray', effects: ['snow', 'chill', 'sunray', 'smoked', 'cracked', 'onfire'], harvests: 3, price: 75_000 },
  { id: 'cosmicSpray', effects: ['cosmic', 'meteor', 'aurora'], harvests: 2, price: 60_000 },
  { id: 'diamondSpray', effects: ['diamond', 'crystal'], harvests: 2, price: 120_000 },
  { id: 'prismSpray', effects: ['rainbow', 'glimmering'], harvests: 3, price: 90_000 },
];

/** @brief Rare hand tool definition. */
export interface ToolDefinition {
  /** @brief Stable tool identifier. */
  readonly id: ToolId;
  /** @brief Shop price when appearing in a restock rotation. */
  readonly price: number;
}

/** @brief Rare utility tools stocked probabilistically every 5 minutes. */
export const TOOLS: readonly ToolDefinition[] = [
  { id: 'autoWater', price: 1_000_000 },
  { id: 'reclaimer', price: 600_000 },
  { id: 'shovel', price: 900_000 },
  { id: 'favoriteLock', price: 300_000 },
];

/** @brief Prestige-locked seed tier mapping. */
export interface PrestigeSeedTier {
  /** @brief Seed identifier. */
  readonly seed: SeedId;
  /** @brief Required prestige level (`1..5`). */
  readonly tier: number;
}

/** @brief Prestige unlock requirements for mythical/late-game seeds. */
export const PRESTIGE_SHOP: readonly PrestigeSeedTier[] = [
  { seed: 'beanstalk', tier: 1 },
  { seed: 'emberLily', tier: 1 },
  { seed: 'sugarApple', tier: 1 },
  { seed: 'durian', tier: 1 },
  { seed: 'starfruit', tier: 2 },
  { seed: 'lotus', tier: 2 },
  { seed: 'hazelnut', tier: 2 },
  { seed: 'ghostPepper', tier: 2 },
  { seed: 'venusFlyTrap', tier: 3 },
  { seed: 'olive', tier: 3 },
  { seed: 'cocomelon', tier: 5 },
];

/** @brief Coin cost schedule to advance Prestige level inside Mutant Garden (each tier is 10x the previous tier). */
export const PRESTIGE_UPGRADE_COSTS: readonly number[] = [
  500_000_000,
  5_000_000_000,
  50_000_000_000,
  500_000_000_000,
  5_000_000_000_000,
];

/** @brief Active fertilizer charge attached to a planted slot. */
export interface ActiveFertilizer {
  readonly id: FertilizerId;
  readonly left: number;
}

/** @brief Active mutation spray charge attached to a planted slot. */
export interface ActiveSpray {
  readonly id: SprayId;
  readonly left: number;
}

/** @brief Planted crop state inside a normal patch or greenhouse slot. */
export interface PlotState {
  readonly slot: number;
  readonly seed: AnySeedId;
  readonly plantedAt: number;
  readonly readyAt: number;
  readonly growMs: number;
  readonly effects: readonly EffectId[];
  readonly pest: boolean;
  readonly protectedUntil: number;
  readonly diseasedAt?: number;
  readonly watered: boolean;
  readonly dead?: boolean;
  readonly favorite?: boolean;
  readonly fertilized: boolean;
  readonly harvests: number;
  readonly fertilizer: ActiveFertilizer | null;
  readonly spray: ActiveSpray | null;
  readonly mutationBoost?: number;
  /** @brief Inherited mutations carried from a Seed Maker mutant seed batch. */
  readonly inheritedEffects?: readonly EffectId[];
}

/** @brief Planted perennial fruit tree state. */
export interface TreeState {
  readonly slot: number;
  readonly tree: TreeId;
  readonly plantedAt: number;
  readonly readyAt: number;
  readonly growMs: number;
  readonly effects: readonly EffectId[];
  readonly pest: boolean;
  readonly protectedUntil: number;
  readonly diseasedAt?: number;
  readonly watered: boolean;
  readonly dead?: boolean;
  readonly favorite?: boolean;
  readonly fertilized: boolean;
  readonly harvests: number;
  readonly fertilizer: ActiveFertilizer | null;
  readonly spray: ActiveSpray | null;
  readonly mutationBoost?: number;
}

/** @brief Harvested crop or fruit stack inside the player bag. */
export interface CropStack {
  readonly item: AnyItemId;
  readonly effects: readonly EffectId[];
  readonly qty: number;
  readonly pest?: boolean;
  readonly star: number;
}

/** @brief Seed stack produced by the Seed Maker preserving inherited crop mutations. */
export interface MutatedSeedStack {
  /** @brief Seed or custom hybrid identifier. */
  readonly seed: AnySeedId;
  /** @brief Canonical mutations retained from the processed crop. */
  readonly effects: readonly EffectId[];
  /** @brief Available packet count in player's bag. */
  readonly qty: number;
}

/** @brief In-progress 24h Seed Maker batch queued from harvested crops. */
export interface SeedMakerJob {
  /** @brief Unique processing job identifier. */
  readonly id: string;
  /** @brief Base seed or custom hybrid identifier being extracted. */
  readonly seed: AnySeedId;
  /** @brief Canonical mutations preserved from the source crop. */
  readonly effects: readonly EffectId[];
  /** @brief Number of seeds awarded once processing finishes. */
  readonly seedQty: number;
  /** @brief Epoch milliseconds when the batch entered the Seed Maker. */
  readonly startedAt: number;
  /** @brief Epoch milliseconds when seeds become ready to collect (startedAt + 24h IRL). */
  readonly readyAt: number;
}

/** @brief Custom Nursery cross-bred hybrid seed definition. */
export interface HybridSeed {
  readonly id: HybridId;
  readonly name: string;
  readonly parents: readonly string[];
  readonly tier: HybridTier;
  readonly growMs: number;
  readonly sell: number;
  readonly regrow: boolean;
  readonly bonusEffect?: EffectId;
  readonly art: readonly [string, string, string, string];
  readonly createdAt: number;
}

/** @brief Player inventory bag. */
export interface MutantBagState {
  readonly seeds: Partial<Record<AnySeedId, number>>;
  readonly mutatedSeeds?: readonly MutatedSeedStack[];
  readonly crops: readonly CropStack[];
  readonly supplies: Partial<Record<SupplyId, number>>;
  readonly tools: Partial<Record<ToolId, number>>;
}

/** @brief Lifetime Mutant Garden counters. */
export interface MutantStats {
  readonly planted: number;
  readonly harvested: number;
  readonly earned: number;
  readonly spent: number;
  readonly tax: number;
}

/** @brief Shop seed offer in the current 5-minute rotation. */
export interface ShopOffer {
  readonly seed: SeedId;
  readonly price: number;
  readonly stock: number;
}

/** @brief Rare tool offer in the current 5-minute rotation. */
export interface ShopToolOffer {
  readonly tool: ToolId;
  readonly price: number;
  readonly stock: number;
}

/** @brief Weather event window metadata. */
export interface EventSnapshot {
  readonly id: EventId;
  readonly startedAt: number;
  readonly endsAt: number;
}

/** @brief Dynamic market surge banner active for the current phase wave. */
export interface MarketNewsSnapshot {
  readonly id: string;
  readonly titleVi: string;
  readonly tags: readonly string[];
  readonly multiplier: number;
}

/** @brief Complete deterministic world clock & shop rotation snapshot. */
export interface SeasonSnapshot {
  readonly wave: number;
  readonly news: MarketNewsSnapshot;
  readonly phase: {
    readonly id: DayPhaseId;
    readonly startsAt: number;
    readonly endsAt: number;
  };
  readonly event: EventSnapshot;
  readonly events: readonly EventSnapshot[];
  readonly nextEvents: readonly EventSnapshot[];
  readonly forecast: readonly (readonly EventSnapshot[])[];
  readonly restockAt: number;
  readonly shopOffers: readonly ShopOffer[];
  readonly shopTools: readonly ShopToolOffer[];
  readonly prices: Readonly<Record<SeedId, number>>;
  readonly fruitPrices: Readonly<Record<TreeId, number>>;
}

/** @brief Authoritative per-player Mutant Garden persisted state. */
export interface MutantGardenState {
  readonly ownerId: string;
  readonly coins: number;
  readonly tabs: number;
  readonly unlockedPatches: readonly number[];
  readonly plots: readonly (PlotState | null)[];
  readonly soil: readonly number[];
  readonly trees: readonly (TreeState | null)[];
  readonly greenhouseLevel: number;
  readonly greenhousePlots: readonly (PlotState | null)[];
  readonly hybrids: readonly HybridSeed[];
  readonly hybridCounter: number;
  readonly lastHybridId?: HybridId;
  readonly spliceBonus: number;
  readonly prestige: number;
  readonly farmingXp: number;
  readonly farmingLevel: number;
  readonly bag: MutantBagState;
  /** @brief Queued 24h IRL Seed Maker batches awaiting completion or collection. */
  readonly seedMakerJobs?: readonly SeedMakerJob[];
  /** @brief UTC YYYY-MM-DD date string of the last Seed Catalyst usage (max 1 per day). */
  readonly lastCatalystDay?: string;
  /** @brief UTC-daily quest counters and claimed reward IDs. */
  readonly dailyQuests?: {
    readonly dayKey: string;
    readonly harvested: number;
    readonly seedMakerQueued: number;
    readonly mutationsGained: number;
    readonly claimed: readonly MutantDailyQuestId[];
  };
  readonly shopWave: number;
  readonly shopStock: Readonly<Partial<Record<string, number>>>;
  readonly stats: MutantStats;
  readonly discoveredEffects: readonly EffectId[];
  readonly lastSettledAt: number;
  readonly rev: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** @brief Discriminated union of all Mutant Garden mutations sent over HTTP/WS. */
export type MutantGardenAction =
  | { readonly kind: 'plant'; readonly slot: number; readonly seed: AnySeedId; readonly seedEffects?: readonly EffectId[] }
  | { readonly kind: 'plantAll'; readonly seed: AnySeedId; readonly seedEffects?: readonly EffectId[] }
  | { readonly kind: 'water'; readonly slot: number; readonly tree: boolean }
  | { readonly kind: 'waterAll' }
  | { readonly kind: 'harvest'; readonly slot: number; readonly tree: boolean }
  | { readonly kind: 'harvestAll' }
  | { readonly kind: 'uproot'; readonly slot: number; readonly tree: boolean }
  | { readonly kind: 'uprootBulk'; readonly deadOnly?: boolean }
  | { readonly kind: 'plantTree'; readonly slot: number; readonly tree: TreeId }
  | { readonly kind: 'fertilize'; readonly slot: number; readonly tree: boolean; readonly supply: FertilizerId }
  | { readonly kind: 'fertilizeAll'; readonly supply: FertilizerId }
  | { readonly kind: 'spray'; readonly slot: number; readonly tree: boolean; readonly supply: SprayId }
  | { readonly kind: 'sprayAll'; readonly supply: SprayId }
  | { readonly kind: 'sprayPest'; readonly slot: number; readonly tree: boolean }
  | { readonly kind: 'sprayPestAll' }
  | { readonly kind: 'reclaimSeed'; readonly slot: number }
  | { readonly kind: 'movePlant'; readonly from: number; readonly to: number; readonly tree: boolean }
  | { readonly kind: 'toggleFavorite'; readonly slot: number; readonly tree: boolean }
  | { readonly kind: 'renovateSoil'; readonly slot?: number }
  | { readonly kind: 'buyPatch'; readonly tab: number }
  | { readonly kind: 'buyTab' }
  | { readonly kind: 'buySeed'; readonly seed: SeedId; readonly qty: number }
  | { readonly kind: 'buySupply'; readonly supply: SupplyId; readonly qty: number }
  | { readonly kind: 'buyTool'; readonly tool: ToolId; readonly qty: number }
  | { readonly kind: 'quickPlan' }
  | {
      readonly kind: 'sellCrop';
      readonly item: AnyItemId;
      readonly star: number;
      readonly effects: readonly EffectId[];
      readonly qty: number;
    }
  | { readonly kind: 'sellAll' }
  | { readonly kind: 'compostCrops' }
  | {
      readonly kind: 'makeSeeds';
      readonly item: AnySeedId;
      readonly star: number;
      readonly effects: readonly EffectId[];
      readonly pest?: boolean;
      readonly qty: number;
    }
  | { readonly kind: 'collectSeedMaker'; readonly jobId?: string }
  | { readonly kind: 'accelerateSeedMaker'; readonly jobId: string }
  | { readonly kind: 'claimMutantQuest'; readonly questId: MutantDailyQuestId }
  | { readonly kind: 'buyGreenhouse' }
  | { readonly kind: 'plantGreenhouse'; readonly slot: number; readonly seed: AnySeedId; readonly seedEffects?: readonly EffectId[] }
  | { readonly kind: 'plantAllGreenhouse'; readonly seed: AnySeedId; readonly seedEffects?: readonly EffectId[] }
  | { readonly kind: 'harvestGreenhouse'; readonly slot: number }
  | { readonly kind: 'harvestAllGreenhouse' }
  | { readonly kind: 'uprootGreenhouse'; readonly slot: number }
  | { readonly kind: 'fertilizeGreenhouse'; readonly slot: number; readonly supply: FertilizerId }
  | { readonly kind: 'sprayGreenhouse'; readonly slot: number; readonly supply: SprayId }
  | { readonly kind: 'breedHybrid'; readonly parents: readonly AnyItemId[] }
  | { readonly kind: 'renameHybrid'; readonly id: HybridId; readonly name: string }
  | { readonly kind: 'spliceCrops'; readonly item: AnyItemId }
  | { readonly kind: 'upgradePrestige' }
  | { readonly kind: 'resetGarden' };

/** @brief Vietnamese names for crop seeds. */
export const SEED_NAMES_VI: Readonly<Record<SeedId, string>> = {
  carrot: 'Cà rốt',
  parsnip: 'Củ cải vàng',
  potato: 'Khoai tây',
  sunflower: 'Hoa hướng dương',
  lavender: 'Oải hương',
  cauliflower: 'Súp lơ',
  cucumber: 'Dưa leo',
  tomato: 'Cà chua',
  strawberry: 'Dâu tây',
  corn: 'Bắp',
  hop: 'Hoa bia',
  blueberry: 'Việt quất',
  pumpkin: 'Bí đỏ',
  watermelon: 'Dưa hấu',
  pineapple: 'Dứa',
  pitcher: 'Nắp ấm',
  mushroom: 'Nấm',
  rice: 'Lúa',
  chili: 'Ớt',
  eggplant: 'Cà tím',
  bamboo: 'Tre',
  cacao: 'Ca cao',
  dragonFruit: 'Thanh long',
  ginseng: 'Sâm',
  moonflower: 'Hoa nguyệt',
  frostberry: 'Dâu băng',
  broccoli: 'Bông cải xanh',
  onion: 'Hành tây',
  garlic: 'Tỏi',
  wheat: 'Lúa mì',
  sugarcane: 'Mía',
  cactus: 'Xương rồng',
  daffodil: 'Thủy tiên',
  tulip: 'Tulip',
  rose: 'Hoa hồng',
  daisy: 'Hoa cúc',
  greenBean: 'Đậu que',
  beet: 'Củ dền',
  radish: 'Củ cải đỏ',
  lettuce: 'Xà lách',
  cabbage: 'Bắp cải',
  honeydew: 'Dưa lê',
  cantaloupe: 'Dưa vàng',
  papaya: 'Đu đủ',
  pomegranate: 'Lựu',
  raspberry: 'Mâm xôi',
  blackberry: 'Dâu đen',
  passionfruit: 'Chanh dây',
  lychee: 'Vải',
  persimmon: 'Hồng giòn',
  fig: 'Sung',
  avocado: 'Bơ',
  jalapeno: 'Ớt jalapeño',
  bellPepper: 'Ớt chuông',
  asparagus: 'Măng tây',
  beanstalk: 'Đậu thần',
  emberLily: 'Hoa ly lửa',
  sugarApple: 'Na đường',
  durian: 'Sầu riêng',
  lotus: 'Sen',
  venusFlyTrap: 'Cây bắt ruồi',
  starfruit: 'Khế',
  hazelnut: 'Hạt dẻ',
  olive: 'Ô liu',
  ghostPepper: 'Ớt ma',
  cocomelon: 'Dưa hấu Coco',
};

/** @brief Compact Vietnamese names fitting inside 8-character ASCII cells. */
export const SEED_SHORT_VI: Readonly<Partial<Record<SeedId, string>>> = {
  carrot: 'Cà rốt',
  parsnip: 'Củ cải',
  sunflower: 'H.dương',
  lavender: 'Oải',
  cauliflower: 'Súp lơ',
  blueberry: 'Quất',
  dragonFruit: 'Th.Long',
  moonflower: 'Nguyệt',
  frostberry: 'D.Băng',
  broccoli: 'Cải xanh',
  onion: 'Hành',
  cactus: 'X.Rồng',
  rose: 'Hồng',
  daisy: 'Cúc',
  radish: 'Cải đỏ',
  persimmon: 'Hồng',
  jalapeno: 'Jala',
  emberLily: 'Ly lửa',
  venusFlyTrap: 'Bắt ruồi',
  cocomelon: 'Coco',
};

/** @brief Vietnamese names for fruit trees. */
export const TREE_NAMES_VI: Readonly<Record<TreeId, string>> = {
  apple: 'Táo',
  grape: 'Nho',
  orange: 'Cam',
  plum: 'Mận',
  apricot: 'Mơ',
  coconut: 'Dừa',
  elderberry: 'Cơm cháy',
  banana: 'Chuối',
  cherry: 'Anh đào',
  peach: 'Đào',
  pear: 'Lê',
  lemon: 'Chanh',
  lime: 'Chanh xanh',
  mango: 'Xoài',
  kiwi: 'Kiwi',
};

/** @brief Compact Vietnamese fruit tree names for ASCII cells. */
export const TREE_SHORT_VI: Readonly<Partial<Record<TreeId, string>>> = {
  elderberry: 'C.cháy',
  cherry: 'A.đào',
  lime: 'Chanh X.',
};

/** @brief Vietnamese display names for all 31 mutations. */
export const EFFECT_NAMES_VI: Readonly<Record<EffectId, string>> = {
  wet: 'Ướt',
  golden: 'Vàng',
  frozen: 'Đông',
  snow: 'Tuyết',
  chill: 'Lạnh',
  sunray: 'Nắng',
  smoked: 'Khói',
  cracked: 'Nứt',
  onfire: 'Bốc cháy',
  aurora: 'Cực quang',
  meteor: 'Thiên thạch',
  moonlit: 'Ánh trăng',
  toxic: 'Nhiễm độc',
  plasma: 'Plasma',
  gilded: 'Mạ vàng',
  crystal: 'Kết tinh',
  rainbow: 'Cầu vồng',
  shocked: 'Giật điện',
  bloodlit: 'Nhuốm máu',
  radioactive: 'Phóng xạ',
  disco: 'Disco',
  cosmic: 'Vũ trụ',
  metallic: 'Kim loại',
  glimmering: 'Lấp lánh',
  twisted: 'Xoắn vặn',
  diamond: 'Kim cương',
  burnt: 'Cháy sém',
  shriveled: 'Héo',
  pale: 'Nhợt nhạt',
  brainrot: 'Brainrot',
  highquality: 'Thượng hạng',
};

/** @brief Vietnamese names for the four 20-minute day phases. */
export const PHASE_NAMES_VI: Readonly<Record<DayPhaseId, string>> = {
  day: 'Ngày',
  dusk: 'Chạng vạng',
  night: 'Đêm',
  dawn: 'Bình minh',
};

/** @brief Vietnamese names for all 30 weather events. */
export const EVENT_NAMES_VI: Readonly<Record<EventId, string>> = {
  calm: 'Yên ắng',
  rain: 'Mưa',
  goldenHour: 'Giờ vàng',
  frost: 'Sương giá',
  marketBoom: 'Chợ sôi động',
  snowfall: 'Tuyết rơi',
  coldSnap: 'Rét đậm',
  heatwave: 'Nắng nóng',
  smoke: 'Khói mù',
  drought: 'Hạn hán',
  wildfire: 'Cháy rừng',
  meteorShower: 'Mưa thiên thạch',
  auroraNight: 'Đêm cực quang',
  moonlight: 'Đêm trăng',
  toxicRain: 'Mưa độc',
  plasmaStorm: 'Bão plasma',
  goldenFog: 'Sương vàng',
  crystalFrost: 'Sương kết tinh',
  rainbowSky: 'Trời cầu vồng',
  blightWind: 'Gió héo',
  thunderstorm: 'Giông bão',
  bloodMoon: 'Trăng máu',
  acidRain: 'Mưa axit',
  discoNight: 'Đêm disco',
  cosmicRift: 'Vết nứt vũ trụ',
  metallicDew: 'Sương kim loại',
  glimmerFog: 'Sương lấp lánh',
  twister: 'Lốc xoáy',
  diamondSky: 'Trời kim cương',
  emberRain: 'Mưa than hồng',
};

/** @brief Vietnamese labels for fertilizers and sprays. */
export const SUPPLY_NAMES_VI: Readonly<Record<SupplyId, string>> = {
  compost: 'Phân hữu cơ',
  seedCatalyst: 'Xúc tác 24h',
  speedGrow: 'Phân tăng trưởng',
  superGrow: 'Phân siêu tốc',
  bioBoost: 'Phân vi sinh',
  moonCompost: 'Phân trăng',
  goldenSpray: 'Spray Vàng',
  frostSpray: 'Spray Băng',
  snowSpray: 'Spray Tuyết',
  stormSpray: 'Spray Bão tố',
  cosmicSpray: 'Spray Vũ trụ',
  diamondSpray: 'Spray Kim cương',
  prismSpray: 'Spray Lăng kính',
};

/** @brief Vietnamese labels for hand tools. */
export const TOOL_NAMES_VI: Readonly<Record<ToolId, string>> = {
  autoWater: 'Tự động tưới',
  reclaimer: 'Thu hồi hạt',
  shovel: 'Xẻng di dời',
  favoriteLock: 'Khóa bảo vệ',
};

/** @brief Vietnamese labels for 3x3 patch synergies. */
export const SYNERGY_NAMES_VI: Readonly<Record<SynergyId, string>> = {
  trio: 'Bộ 3 thẳng hàng (-15% TG, +15% giá)',
  companion: 'Kề hoa/thảo mộc (+Thượng hạng & +25% giá)',
  harmony: 'Đa hệ 3+ giống (+Vàng & +50% giá)',
};
