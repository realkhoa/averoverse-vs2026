/**
 * @file src/mutant/mutantEngine.ts
 * @brief Authoritative shared simulation engine for Mutant Garden (mutations, weather, 3x3 synergies, Greenhouse, Nursery hybrids).
 * @details Adapted from DynoFreeChat (MIT License, Copyright (c) 2026 Nguyen Ba Khoa).
 * Executed purely and deterministically on both Cloudflare Worker backend (authoritative)
 * and browser client (optimistic preview / live countdown rendering).
 */

import {
  BAD_MUTATIONS,
  BASE_EFFECT_CHANCES,
  COMPOST_RATIO,
  CROP_PATCHES_PER_TAB,
  CROPS_PER_TAB,
  DAY_CYCLE_MS,
  DAY_PHASES,
  DISEASE_CHANCE_PER_CYCLE,
  DISEASE_DEATH_CYCLES,
  DISEASE_SPREAD_CHANCE,
  EFFECT_NAMES_VI,
  EFFECT_STACK_CHANCES,
  EFFECTS,
  EPOCH_MS,
  EVENT_SEED_CHANCE,
  EVENTS,
  FARM_CYCLE_MS,
  FERTILIZERS,
  FLOWER_OR_HERB_SEEDS,
  GREENHOUSE_MUTATION,
  GREENHOUSE_PRICES,
  GREENHOUSE_SLOTS,
  GREENHOUSE_SLOTS_PER_LEVEL,
  HARVEST_ALL_COST,
  HYBRID_PREFIX,
  MAX_BREED_PARENTS,
  MAX_BUY_QTY,
  MAX_EFFECT_STACK,
  MAX_HYBRIDS,
  MAX_TABS,
  MIN_BREED_PARENTS,
  MUTATION_BONUS_INTERVAL_MS,
  MUTATION_POLL_MS,
  MUTATION_POLL_SCALE,
  NURSERY_BASE_COST,
  NURSERY_COST_FACTOR,
  PATCH_BASE_PRICE,
  PATCH_PRICE_FACTOR,
  PEST_CHANCE_PER_CYCLE,
  PEST_GROWTH_PENALTY,
  PEST_PROTECTION_MS,
  PEST_SPRAY_COST,
  PEST_VALUE_MULTIPLIER,
  PLANT_THIRST_MS,
  PLOTS_PER_PATCH,
  PRESTIGE_SHOP,
  PRESTIGE_UPGRADE_COSTS,
  MUTANT_DAILY_QUESTS,
  SEED_CATALYST_CUT_RATIO,
  SEED_CATALYST_PRICE,
  SEED_MAKER_DURATION_MS,
  SEED_MAKER_MAX_JOBS,
  SEED_MAKER_YIELD,
  SEED_NAMES_VI,
  SEED_SHORT_VI,
  SEEDS,
  SELL_TAX_RATE,
  SHOP_RESTOCK_MS,
  SOIL_RENOVATE_STEP_COST,
  SOIL_START,
  SOIL_STEP,
  SPLICE_MAX_BONUS,
  SPRAY_MUTATION_BOOST,
  SPRAYS,
  STARTING_COINS,
  STARTING_SEEDS,
  STARTING_TABS,
  SUPPLY_NAMES_VI,
  TOOL_NAMES_VI,
  TOOL_STOCK_CHANCE,
  TOOLS,
  TREE_NAMES_VI,
  TREE_SHORT_VI,
  TREES,
  TREES_PER_TAB,
  WATER_ALL_COST,
  WATER_CUT_RATIO,
  type ActiveFertilizer,
  type ActiveSpray,
  type AnyItemId,
  type AnySeedId,
  type CropStack,
  type DayPhaseDefinition,
  type DayPhaseId,
  type EffectDefinition,
  type EffectId,
  type EventDefinition,
  type EventId,
  type EventSnapshot,
  type FertilizerDefinition,
  type HybridId,
  type HybridSeed,
  type HybridTier,
  type MarketNewsSnapshot,
  type MutatedSeedStack,
  type SeedMakerJob,
  type MutantBagState,
  type MutantGardenAction,
  type MutantGardenState,
  type PlotState,
  type SeasonSnapshot,
  type SeedDefinition,
  type SeedId,
  type ShopOffer,
  type ShopToolOffer,
  type SprayDefinition,
  type SynergyId,
  type ToolDefinition,
  type TreeDefinition,
  type TreeId,
  type TreeState,
} from './mutantCatalog';

/** @brief Active day phase window and timestamps. */
export interface DayPhaseState {
  readonly phase: DayPhaseDefinition;
  readonly index: number;
  readonly startsAt: number;
  readonly endsAt: number;
}

/** @brief Computed 3x3 / 9x9 adjacency synergy bonuses for one plot. */
export interface PlotSynergy {
  readonly ids: readonly SynergyId[];
  readonly growScale: number;
  readonly sellBonus: number;
}

/** @brief Live stage and timer projection for one planted crop. */
export interface PlotView {
  readonly seed: SeedDefinition | HybridSeed;
  readonly effects: readonly EffectDefinition[];
  readonly ready: boolean;
  readonly stage: number;
  readonly remainingMs: number;
  readonly progress: number;
}

/** @brief Plot counters displayed in the ASCII header HUD. */
export interface GardenCounts {
  readonly ready: number;
  readonly growing: number;
  readonly free: number;
  readonly thirsty: number;
  readonly dead: number;
  readonly pest: number;
}

/** @brief Result envelope returned by {@link applyMutantGardenAction}. */
export interface MutantActionResult {
  readonly ok: boolean;
  readonly state: MutantGardenState;
  readonly actionLog: string;
  readonly error?: string;
  readonly errorCode?: string;
}

/** @brief Phase-specific weather pools generating deterministic weather events. */
const PHASE_WEATHER: Readonly<Record<DayPhaseId, readonly EventId[]>> = {
  day: ['goldenHour', 'heatwave', 'marketBoom', 'rainbowSky', 'rain', 'thunderstorm', 'metallicDew'],
  dusk: ['goldenFog', 'wildfire', 'smoke', 'emberRain', 'crystalFrost', 'bloodMoon'],
  night: ['moonlight', 'auroraNight', 'meteorShower', 'plasmaStorm', 'cosmicRift', 'discoNight', 'diamondSky'],
  dawn: ['frost', 'snowfall', 'coldSnap', 'drought', 'toxicRain', 'twister', 'blightWind', 'acidRain'],
};

const CALM_EVENT: EventDefinition = { id: 'calm', growScale: 1, sellBonus: 1, effectChances: {} };

const MARKET_NEWS_THEMES: readonly MarketNewsSnapshot[] = [
  {
    id: 'pastryFestival',
    titleVi: 'Lễ hội Bánh ngọt (Lúa mì, Dâu, Việt quất x1.8)',
    tags: ['wheat', 'strawberry', 'blueberry'],
    multiplier: 1.8,
  },
  {
    id: 'herbCraze',
    titleVi: 'Sốt Thảo mộc (Oải hương, Sâm, Sen x1.9)',
    tags: ['lavender', 'ginseng', 'lotus', 'rose'],
    multiplier: 1.9,
  },
  {
    id: 'winterComfort',
    titleVi: 'Mùa Đông Ấm áp (Nấm, Bí đỏ, Khoai tây x1.75)',
    tags: ['mushroom', 'pumpkin', 'potato', 'cauliflower'],
    multiplier: 1.75,
  },
  {
    id: 'tropicalFeast',
    titleVi: 'Tiệc Nhiệt đới (Thanh long, Dứa, Sầu riêng, Xoài x1.8)',
    tags: ['dragonFruit', 'pineapple', 'durian', 'mango', 'passionfruit'],
    multiplier: 1.8,
  },
  {
    id: 'fruitFiesta',
    titleVi: 'Đại hội Cây ăn quả (Mọi loại trái cây x1.75)',
    tags: ['fruit', 'apple', 'grape', 'orange', 'peach', 'cherry', 'mango'],
    multiplier: 1.75,
  },
];

const HYBRID_ID_RE = /^hybrid:[a-z0-9_-]{1,24}$/;

/**
 * @brief Computes a deterministic 32-bit FNV-1a hash for seeding clock/roll PRNGs.
 * @param input Arbitrary seed key string.
 * @return Unsigned 32-bit integer hash.
 */
export function hash32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * @brief Creates a fast deterministic Mulberry32 PRNG from a 32-bit seed.
 * @param seed Unsigned 32-bit integer seed.
 * @return Uniform `[0, 1)` generator function.
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @brief Looks up a static crop seed definition by id.
 * @param id Candidate seed id.
 * @return Matching SeedDefinition or undefined.
 */
export function seedById(id: string): SeedDefinition | undefined {
  return SEEDS.find((entry) => entry.id === id);
}

/**
 * @brief Looks up a perennial fruit tree definition by id.
 * @param id Candidate tree id.
 * @return Matching TreeDefinition or undefined.
 */
export function treeById(id: string): TreeDefinition | undefined {
  return TREES.find((entry) => entry.id === id);
}

/**
 * @brief Looks up a mutation definition by id.
 * @param id Candidate mutation id.
 * @return Matching EffectDefinition or undefined.
 */
export function effectById(id: string): EffectDefinition | undefined {
  return EFFECTS.find((entry) => entry.id === id);
}

/**
 * @brief Looks up a weather event definition by id.
 * @param id Candidate event id.
 * @return Matching EventDefinition or undefined.
 */
export function eventById(id: string): EventDefinition | undefined {
  return EVENTS.find((entry) => entry.id === id);
}

/**
 * @brief Looks up a fertilizer supply definition by id.
 * @param id Candidate fertilizer id.
 * @return Matching FertilizerDefinition or undefined.
 */
export function fertilizerById(id: string): FertilizerDefinition | undefined {
  return FERTILIZERS.find((entry) => entry.id === id);
}

/**
 * @brief Looks up a mutation spray definition by id.
 * @param id Candidate spray id.
 * @return Matching SprayDefinition or undefined.
 */
export function sprayById(id: string): SprayDefinition | undefined {
  return SPRAYS.find((entry) => entry.id === id);
}

/**
 * @brief Looks up a rare tool definition by id.
 * @param id Candidate tool id.
 * @return Matching ToolDefinition or undefined.
 */
export function toolById(id: string): ToolDefinition | undefined {
  return TOOLS.find((entry) => entry.id === id);
}

/**
 * @brief Checks whether a seed/item id matches a Nursery custom hybrid key.
 * @param id Raw item identifier.
 * @return True if `id` uses `hybrid:<slug>` format.
 */
export function isHybridId(id: string): id is HybridId {
  return HYBRID_ID_RE.test(id);
}

/**
 * @brief Resolves a static seed or custom player hybrid definition.
 * @param id Seed or hybrid identifier.
 * @param hybrids Optional list of player-bred hybrids.
 * @return Matching definition or undefined.
 */
export function resolveSeed(
  id: string,
  hybrids?: readonly HybridSeed[],
): (SeedDefinition | (HybridSeed & { readonly buy?: number; readonly rare?: boolean; readonly prestigeOnly?: boolean; readonly eventBonus?: undefined })) | undefined {
  const staticSeed = seedById(id);
  if (staticSeed !== undefined) return staticSeed;
  if (hybrids) return hybrids.find((entry) => entry.id === id);
  return undefined;
}

/**
 * @brief Returns the localized Vietnamese name of any seed, tree, or custom hybrid.
 * @param id Item identifier.
 * @param hybrids Optional player hybrids list.
 * @param short Whether to prefer the compact <= 8-char ASCII cell label.
 * @return Vietnamese display name.
 */
export function itemNameVi(id: string, hybrids?: readonly HybridSeed[], short = false): string {
  const seed = seedById(id);
  if (seed) {
    if (short && SEED_SHORT_VI[seed.id]) return SEED_SHORT_VI[seed.id]!;
    return SEED_NAMES_VI[seed.id] ?? seed.id;
  }
  const tree = treeById(id);
  if (tree) {
    if (short && TREE_SHORT_VI[tree.id]) return TREE_SHORT_VI[tree.id]!;
    return TREE_NAMES_VI[tree.id] ?? tree.id;
  }
  const hybrid = hybrids?.find((entry) => entry.id === id);
  if (hybrid) return hybrid.name;
  return id;
}

/**
 * @brief Returns the minimum Prestige tier required to buy/plant a static seed.
 * @param seed Static seed identifier.
 * @return Required tier (`0` for standard seeds, `1..5` for prestige seeds).
 */
export function prestigeTierForSeed(seed: SeedId): number {
  return PRESTIGE_SHOP.find((entry) => entry.seed === seed)?.tier ?? 0;
}

/**
 * @brief Returns crop slots available given `tabs` tabs.
 * @param tabs Owned garden tabs.
 * @return Total crop slot count.
 */
export function totalCrops(tabs: number): number {
  return tabs * CROPS_PER_TAB;
}

/**
 * @brief Returns fruit tree slots available given `tabs` tabs.
 * @param tabs Owned garden tabs.
 * @return Total tree slot count.
 */
export function totalTrees(tabs: number): number {
  return tabs * TREES_PER_TAB;
}

/**
 * @brief Checks whether a specific outdoor crop slot index lies inside an unlocked 3x3 patch.
 * @param unlockedPatches Unlocked patch count per tab (`1..9`).
 * @param slot Zero-based flat crop slot index.
 * @return True if unlocked and plantable.
 */
export function isCropSlotOpen(unlockedPatches: readonly number[], slot: number): boolean {
  if (slot < 0 || slot >= unlockedPatches.length * CROPS_PER_TAB) return false;
  const tab = Math.floor(slot / CROPS_PER_TAB);
  const patchInTab = Math.floor((slot % CROPS_PER_TAB) / PLOTS_PER_PATCH);
  return patchInTab < (unlockedPatches[tab] ?? 1);
}

/**
 * @brief Computes coin price for the next purchasable 3x3 crop patch inside a tab.
 * @param unlockedPatches Current open patch count in that tab (`1..9`).
 * @return Patch price in coins (`5,000 * 2^(unlocked-1)`).
 */
export function nextPatchPrice(unlockedPatches: number): number {
  return PATCH_BASE_PRICE * PATCH_PRICE_FACTOR ** Math.max(0, unlockedPatches - 1);
}

/**
 * @brief Computes coin price to expand into the next garden tab (`640,000` coins).
 * @return Fixed expansion price per tab.
 */
export function nextTabPrice(): number {
  return nextPatchPrice(CROP_PATCHES_PER_TAB - 1);
}

/**
 * @brief Computes growth-duration multiplier from plot soil fertility (`1.0x` at 100%, `2.0x` at 0%).
 * @param fertility Plot soil percentage (`0..100`).
 * @return Duration multiplier.
 */
export function soilGrowthFactor(fertility: number): number {
  const clamped = Math.max(0, Math.min(100, fertility));
  return 2 - clamped / 100;
}

/**
 * @brief Computes coin cost to restore a depleted plot back to 100% soil fertility.
 * @param fertility Current plot fertility percentage (`0..100`).
 * @return Coin renovation price.
 */
export function soilRenovateCost(fertility: number): number {
  const missing = Math.max(0, Math.min(100, 100 - Math.floor(fertility)));
  return Math.ceil(missing / SOIL_STEP) * SOIL_RENOVATE_STEP_COST;
}

/**
 * @brief Computes unlocked greenhouse slots for a greenhouse upgrade tier (`0/27/54/81`).
 * @param level Current greenhouse tier (`0..3`).
 * @return Open greenhouse slot count.
 */
export function greenhouseCapacity(level: number): number {
  return Math.min(GREENHOUSE_SLOTS, Math.max(0, Math.floor(level)) * GREENHOUSE_SLOTS_PER_LEVEL);
}

/**
 * @brief Computes Nursery cross-breeding coin price for `parentCount` inputs.
 * @param parentCount Number of parent crops/seeds (`2..6`).
 * @return Cost (`50,000 * 3^(k - 2)`).
 */
export function hybridBreedCost(parentCount: number): number {
  const extra = Math.max(0, Math.min(MAX_BREED_PARENTS, Math.floor(parentCount)) - MIN_BREED_PARENTS);
  return NURSERY_BASE_COST * NURSERY_COST_FACTOR ** extra;
}

/**
 * @brief Computes tier probability breakdown for Nursery hybrid breeding.
 * @param parentCount Selected parent count (`2..6`).
 * @param spliceBonus Accumulated genetics splice bonus (`0..20`).
 * @return Probabilities summing to ~1 for `elite`, `normal`, and `dud`.
 */
export function hybridOdds(
  parentCount: number,
  spliceBonus = 0,
): { readonly elite: number; readonly normal: number; readonly dud: number } {
  const extra = Math.max(0, Math.min(MAX_BREED_PARENTS, Math.floor(parentCount)) - MIN_BREED_PARENTS);
  const elite = Math.min(0.65, 0.25 + extra * 0.05 + Math.max(0, spliceBonus) * 0.005);
  const dud = Math.max(0.15, 0.3 - extra * 0.03);
  const normal = Math.max(0.05, Number((1 - elite - dud).toFixed(4)));
  return { elite, normal, dud };
}

/**
 * @brief Determines the active 20-minute cycle Day/Dusk/Night/Dawn phase at `now`.
 * @param now Server/client timestamp in milliseconds.
 * @return Active {@link DayPhaseState}.
 */
export function dayPhaseAt(now: number): DayPhaseState {
  const elapsed = now - EPOCH_MS;
  const cycle = Math.floor(elapsed / DAY_CYCLE_MS);
  let offset = elapsed - cycle * DAY_CYCLE_MS;
  if (offset < 0) offset += DAY_CYCLE_MS;
  let start = 0;
  for (let index = 0; index < DAY_PHASES.length; index += 1) {
    const phase = DAY_PHASES[index]!;
    if (offset < start + phase.durationMs) {
      return {
        phase,
        index: cycle * DAY_PHASES.length + index,
        startsAt: EPOCH_MS + cycle * DAY_CYCLE_MS + start,
        endsAt: EPOCH_MS + cycle * DAY_CYCLE_MS + start + phase.durationMs,
      };
    }
    start += phase.durationMs;
  }
  const fallback = DAY_PHASES[DAY_PHASES.length - 1]!;
  return {
    phase: fallback,
    index: cycle * DAY_PHASES.length + DAY_PHASES.length - 1,
    startsAt: EPOCH_MS + cycle * DAY_CYCLE_MS + DAY_CYCLE_MS - fallback.durationMs,
    endsAt: EPOCH_MS + (cycle + 1) * DAY_CYCLE_MS,
  };
}

/**
 * @brief Deterministically derives active weather events for a given DayPhaseState window.
 * @param phase Phase window descriptor.
 * @return Array of active EventDefinitions (empty array = Calm).
 */
export function phaseEvents(phase: DayPhaseState): EventDefinition[] {
  const rng = createRng(hash32(`garden:phase:${phase.index}`));
  const roll = rng();
  const count = roll < 0.3 ? 0 : roll < 0.85 ? 1 : 2;
  if (count === 0) return [];
  const pool = PHASE_WEATHER[phase.phase.id];
  const picked = new Set<EventId>();
  while (picked.size < Math.min(count, pool.length)) {
    const id = pool[Math.floor(rng() * pool.length)];
    if (id !== undefined) picked.add(id);
  }
  return EVENTS.filter((event) => picked.has(event.id));
}

/**
 * @brief Returns active weather events for timestamp `now`.
 * @param now Timestamp in milliseconds.
 * @return Array of running EventDefinitions.
 */
export function eventsAt(now: number): EventDefinition[] {
  return phaseEvents(dayPhaseAt(now));
}

/**
 * @brief Computes upcoming weather event forecasts for the next `windows` phase blocks.
 * @param now Timestamp in milliseconds.
 * @param windows Number of upcoming phases to look ahead.
 * @return Array of EventSnapshot arrays.
 */
export function forecastEvents(now: number, windows = 3): EventSnapshot[][] {
  const out: EventSnapshot[][] = [];
  let cursor = dayPhaseAt(now).endsAt;
  for (let i = 0; i < windows; i += 1) {
    const nextPhase = dayPhaseAt(cursor);
    const list = phaseEvents(nextPhase);
    out.push(
      (list.length > 0 ? list : [CALM_EVENT]).map((event) => ({
        id: event.id,
        startedAt: nextPhase.startsAt,
        endsAt: nextPhase.endsAt,
      })),
    );
    cursor = nextPhase.endsAt;
  }
  return out;
}

/**
 * @brief Combines growth speed multipliers across all active simultaneous weather events.
 * @param events Active weather events.
 * @return Clamped growth speed divisor (`0.4..2.5`).
 */
export function combinedGrowScale(events: readonly EventDefinition[]): number {
  const product = events.reduce((scale, event) => scale * event.growScale, 1);
  return Math.min(2.5, Math.max(0.4, product));
}

/**
 * @brief Combines sale bonuses across all active simultaneous weather events.
 * @param events Active weather events.
 * @return Clamped sell bonus multiplier (`0.5..3.0`).
 */
export function combinedSellBonus(events: readonly EventDefinition[]): number {
  const product = events.reduce((bonus, event) => bonus * event.sellBonus, 1);
  return Math.min(3, Math.max(0.5, product));
}

/**
 * @brief Computes the complete deterministic SeasonSnapshot (weather, phase, shop restock, exchange prices).
 * @param now Timestamp in milliseconds.
 * @return SeasonSnapshot synchronized identically across client and backend.
 */
export function seasonAt(now: number): SeasonSnapshot {
  const phase = dayPhaseAt(now);
  const nextPhase = dayPhaseAt(phase.endsAt);
  const currentEvents = phaseEvents(phase);
  const nextEventsList = phaseEvents(nextPhase);
  const current = currentEvents[0] ?? CALM_EVENT;

  const restockWave = Math.floor((now - EPOCH_MS) / SHOP_RESTOCK_MS);
  const restockAt = EPOCH_MS + (restockWave + 1) * SHOP_RESTOCK_MS;
  const shopRng = createRng(hash32(`garden:shop:${restockWave}`));
  const toolRng = createRng(hash32(`garden:tools:${restockWave}`));
  const shopTools: ShopToolOffer[] = [];
  if (toolRng() < TOOL_STOCK_CHANCE) {
    const picked = TOOLS[Math.floor(toolRng() * TOOLS.length)];
    if (picked !== undefined) shopTools.push({ tool: picked.id, price: picked.price, stock: 1 });
  }

  const eventSeedRng = createRng(hash32(`garden:eventSeeds:${restockWave}`));
  const shopOffers: ShopOffer[] = SEEDS.filter((seed) => seed.rare !== true && seed.prestigeOnly !== true).map(
    (seed) => {
      const price = Math.max(1, Math.round(seed.buy * (0.85 + shopRng() * 0.3)));
      const stock = 2 + Math.floor(shopRng() * 9);
      return { seed: seed.id, price, stock };
    },
  );

  // Add rare event seeds cleanly with small restock probability
  const rarePool: SeedId[] = [];
  for (const seed of SEEDS) {
    if (seed.rare !== true) continue;
    if (eventSeedRng() < (seed.rareChance ?? EVENT_SEED_CHANCE)) rarePool.push(seed.id);
  }
  const rarePicked: SeedId[] = [];
  while (rarePicked.length < 2 && rarePool.length > 0) {
    const idx = Math.floor(eventSeedRng() * rarePool.length);
    const [picked] = rarePool.splice(idx, 1);
    if (picked !== undefined) rarePicked.push(picked);
  }
  for (const id of rarePicked) {
    const seed = seedById(id);
    if (seed !== undefined) shopOffers.push({ seed: id, price: seed.buy, stock: 1 });
  }

  const priceRng = createRng(hash32(`garden:price:${restockWave}`));
  const prices = {} as Record<SeedId, number>;
  for (const seed of SEEDS) {
    prices[seed.id] = Math.max(
      1,
      Math.round(seed.sell * (0.85 + priceRng() * 0.3) * combinedSellBonus(currentEvents)),
    );
  }
  const fruitPrices = {} as Record<TreeId, number>;
  for (const tree of TREES) {
    fruitPrices[tree.id] = Math.max(
      1,
      Math.round(tree.sell * (0.85 + priceRng() * 0.3) * combinedSellBonus(currentEvents)),
    );
  }

  const newsIndex = Math.abs(phase.index) % MARKET_NEWS_THEMES.length;
  const news = MARKET_NEWS_THEMES[newsIndex] ?? MARKET_NEWS_THEMES[0]!;

  return {
    wave: phase.index,
    news,
    phase: { id: phase.phase.id, startsAt: phase.startsAt, endsAt: phase.endsAt },
    event: { id: current.id, startedAt: phase.startsAt, endsAt: phase.endsAt },
    events: currentEvents.map((event) => ({
      id: event.id,
      startedAt: phase.startsAt,
      endsAt: phase.endsAt,
    })),
    nextEvents: nextEventsList.map((event) => ({
      id: event.id,
      startedAt: nextPhase.startsAt,
      endsAt: nextPhase.endsAt,
    })),
    forecast: forecastEvents(now, 3),
    restockAt,
    shopOffers,
    shopTools,
    prices,
    fruitPrices,
  };
}

/**
 * @brief Orders mutations canonically by catalog order while capping stacks at MAX_EFFECT_STACK (5).
 * @param effects Raw mutation list (may contain duplicates).
 * @return Canonicalized bounded array of EffectId.
 */
export function canonicalEffects(effects: readonly EffectId[]): EffectId[] {
  const counts = new Map<EffectId, number>();
  for (const id of effects) counts.set(id, (counts.get(id) ?? 0) + 1);
  const out: EffectId[] = [];
  for (const effect of EFFECTS) {
    const count = Math.min(MAX_EFFECT_STACK, counts.get(effect.id) ?? 0);
    for (let copy = 0; copy < count; copy += 1) out.push(effect.id);
  }
  return out;
}

/**
 * @brief Selects the highest-multiplier mutation present on a plant/fruit for compact ASCII display.
 * @param effects Mutation list.
 * @return Strongest EffectDefinition or null when plain.
 */
export function strongestEffect(effects: readonly EffectId[]): EffectDefinition | null {
  let best: EffectDefinition | null = null;
  for (const effect of EFFECTS) {
    if (!effects.includes(effect.id)) continue;
    if (best === null || effect.multiplier > best.multiplier) best = effect;
  }
  return best;
}

/**
 * @brief Calculates combined sale multiplier across all stacked mutations (capped at 5 copies per type).
 * @param effects Mutation list.
 * @return Total multiplicative value factor.
 */
export function effectsMultiplier(effects: readonly EffectId[]): number {
  const counts = new Map<EffectId, number>();
  for (const id of effects) {
    counts.set(id, Math.min(MAX_EFFECT_STACK, (counts.get(id) ?? 0) + 1));
  }
  let total = 1;
  for (const [id, count] of counts) {
    const factor = effectById(id)?.multiplier ?? 1;
    for (let copy = 0; copy < count; copy += 1) total *= factor;
  }
  return total;
}

/**
 * @brief Returns per-mutation chance boosts granted by an active spray.
 * @param spray Active spray charge or null.
 * @return Map of boosted EffectId multipliers (`1.05x`).
 */
export function sprayBoostFor(spray: ActiveSpray | null): Readonly<Partial<Record<EffectId, number>>> {
  if (spray === null) return {};
  const def = sprayById(spray.id);
  if (def === undefined) return {};
  const boost: Partial<Record<EffectId, number>> = {};
  for (const id of def.effects) boost[id] = SPRAY_MUTATION_BOOST;
  return boost;
}

/**
 * @brief Computes effective growth duration for a plant under weather events, fertilizer, and phase scaling.
 * @param plant Seed, Tree, or Hybrid object containing `growMs`.
 * @param events Active weather events.
 * @param fertilizer Active fertilizer charge or null.
 * @param phaseScale Additional phase/synergy scale (`< 1` accelerates growth).
 * @return Growth duration in milliseconds (minimum 5,000 ms).
 */
export function growTimeForEvents(
  plant: { readonly growMs: number },
  events: readonly EventDefinition[],
  fertilizer: ActiveFertilizer | null = null,
  phaseScale = 1,
): number {
  const multiplier = fertilizer === null ? 1 : (fertilizerById(fertilizer.id)?.growMultiplier ?? 1);
  return Math.max(5_000, Math.round((plant.growMs / combinedGrowScale(events)) * multiplier * phaseScale));
}

/**
 * @brief Computes inverse probability scale factor from a mutation's value multiplier and the plant's current combined multiplier.
 * @param effectMultiplier Price multiplier of the candidate mutation (`effect.multiplier`).
 * @param currentPlantMultiplier Current combined `effectsMultiplier` already present on the plant (`>= 1` effective floor).
 * @return Inverse scaling factor `1 / (max(1, effectMultiplier) * max(1, currentPlantMultiplier))`.
 */
export function inverseMutationScale(effectMultiplier: number, currentPlantMultiplier = 1): number {
  const effFactor = Math.max(1, effectMultiplier);
  const plantFactor = Math.max(1, currentPlantMultiplier);
  return 1 / (effFactor * plantFactor);
}

/**
 * @brief Computes effective natural mutation chance/weight inversely proportional to mutation multiplier and current plant value multiplier.
 * @param baseChance Unscaled base/event/bonus probability weight.
 * @param effect Candidate effect definition.
 * @param currentPlantMultiplier Combined multiplier of existing mutations currently on the plant.
 * @param boost Optional active spray multiplier.
 * @return Scaled probability weight in `[0, +inf)`.
 */
export function computeNaturalMutationWeight(
  baseChance: number,
  effect: EffectDefinition,
  currentPlantMultiplier = 1,
  boost = 1,
): number {
  if (baseChance <= 0) return 0;
  return baseChance * boost * inverseMutationScale(effect.multiplier, currentPlantMultiplier);
}

/**
 * @brief Rolls initial weather mutations at planting time, scaling inversely with effect multiplier and accumulated plant multiplier.
 * @param events Active weather events at planting time.
 * @param rng Deterministic PRNG source.
 * @param boost Active spray boosts.
 * @param initialEffects Optional pre-existing mutations inherited from hybrid/greenhouse/Seed Maker before rolling.
 * @return Canonicalized rolled mutations combined with `initialEffects`.
 */
export function rollPlantingEffects(
  events: readonly EventDefinition[],
  rng: () => number,
  boost: Readonly<Partial<Record<EffectId, number>>> = {},
  initialEffects: readonly EffectId[] = [],
): EffectId[] {
  const rolled: EffectId[] = [...initialEffects];
  for (const event of (events.length > 0 ? events : [CALM_EVENT])) {
    for (const effect of EFFECTS) {
      if (!effect.natural) continue;
      const base = (BASE_EFFECT_CHANCES[effect.id] ?? 0) + (event.effectChances[effect.id] ?? 0);
      const chance = computeNaturalMutationWeight(
        base,
        effect,
        effectsMultiplier(rolled),
        boost[effect.id] ?? 1,
      );
      if (chance <= 0 || rng() >= chance) continue;
      rolled.push(effect.id);
      for (let copy = 2; copy <= MAX_EFFECT_STACK; copy += 1) {
        const stackChance = computeNaturalMutationWeight(
          EFFECT_STACK_CHANCES[copy] ?? 0,
          effect,
          effectsMultiplier(rolled),
          1,
        );
        if (stackChance <= 0 || rng() >= stackChance) break;
        rolled.push(effect.id);
      }
    }
  }
  return canonicalEffects(rolled);
}

/**
 * @brief Rolls at most one mutation during a 30-second check inversely weighted by effect multiplier and current plant value multiplier.
 * @param events Active weather events during the poll window.
 * @param rng Deterministic PRNG source.
 * @param boost Active spray boost map.
 * @param goodOnly Excludes negative mutations when true (e.g. inside Greenhouse).
 * @param mutationBoost Passive bonus mutation rate per 5 minutes.
 * @param currentPlantMultiplier Current combined multiplier already on the plant.
 * @return Selected EffectId or undefined when no mutation procs.
 */
function rollOneMutation(
  events: readonly EventDefinition[],
  rng: () => number,
  boost: Readonly<Partial<Record<EffectId, number>>>,
  goodOnly: boolean,
  mutationBoost: number,
  currentPlantMultiplier = 1,
): EffectId | undefined {
  const weights: Array<{ id: EffectId; weight: number }> = [];
  let total = 0;
  for (const effect of EFFECTS) {
    if (!effect.natural) continue;
    if (goodOnly && effect.multiplier <= 1) continue;
    let rawChance = BASE_EFFECT_CHANCES[effect.id] ?? 0;
    for (const event of events) rawChance += event.effectChances[effect.id] ?? 0;
    const baseScaled =
      rawChance * MUTATION_POLL_SCALE * (boost[effect.id] ?? 1) +
      mutationBoost * (MUTATION_POLL_MS / MUTATION_BONUS_INTERVAL_MS);
    const weight = computeNaturalMutationWeight(baseScaled, effect, currentPlantMultiplier, 1);
    if (weight <= 0) continue;
    weights.push({ id: effect.id, weight });
    total += weight;
  }
  if (total <= 0 || rng() >= Math.min(1, total)) return undefined;
  let pick = rng() * total;
  for (const entry of weights) {
    pick -= entry.weight;
    if (pick < 0) return entry.id;
  }
  return weights[weights.length - 1]?.id;
}

/**
 * @brief Computes all weather mutations accumulated every 30 seconds between `plantedAt` and `until`.
 * @param kindId Seed or tree id used in deterministic poll hash.
 * @param slot Slot index inside its grid.
 * @param plantedAt Growth start timestamp.
 * @param until Evaluation timestamp (clamped to `readyAt`).
 * @param spray Active mutation spray charge.
 * @param goodOnly Excludes negative mutations (`burnt`, `shriveled`, `pale`) when true.
 * @param mutationBoost Additional passive mutation bonus rate.
 * @param existingEffects Pre-existing mutations already present on the plant at growth start.
 * @return Canonicalized array of newly rolled weather mutations accumulated across polls.
 */
export function weatherEffects(
  kindId: string,
  slot: number,
  plantedAt: number,
  until: number,
  spray: ActiveSpray | null = null,
  goodOnly = false,
  mutationBoost = 0,
  existingEffects: readonly EffectId[] = [],
): EffectId[] {
  const end = Math.max(plantedAt, until);
  const effects: EffectId[] = [];
  const running: EffectId[] = [...existingEffects];
  let at = plantedAt + MUTATION_POLL_MS;
  for (let guard = 0; at <= end && guard < 2000; guard += 1) {
    const events = phaseEvents(dayPhaseAt(at));
    const poll = Math.floor(at / MUTATION_POLL_MS);
    const rng = createRng(hash32(`${kindId}:${slot}:poll:${poll}`));
    const rolled = rollOneMutation(
      events,
      rng,
      sprayBoostFor(spray),
      goodOnly,
      mutationBoost,
      effectsMultiplier(running),
    );
    if (rolled !== undefined) {
      effects.push(rolled);
      running.push(rolled);
    }
    at += MUTATION_POLL_MS;
  }
  return canonicalEffects(effects);
}

/**
 * @brief Resolves all active mutations (initial + manual + weather polls) on a crop plot at timestamp `until`.
 * @param plot Planted plot state.
 * @param until Timestamp to evaluate against.
 * @param greenhouse True when growing inside the Greenhouse (immune to bad mutations + guarantees `highquality`).
 * @return Canonicalized combined mutation array.
 */
export function resolvedCropEffects(plot: PlotState, until: number, greenhouse = false): EffectId[] {
  const weather = weatherEffects(
    plot.seed,
    plot.slot,
    plot.plantedAt,
    Math.min(until, plot.readyAt),
    plot.spray,
    greenhouse,
    plot.mutationBoost ?? 0,
    plot.effects,
  );
  const combined = [...plot.effects, ...weather];
  if (greenhouse) {
    combined.push(GREENHOUSE_MUTATION);
    return canonicalEffects(combined.filter((id) => !BAD_MUTATIONS.has(id)));
  }
  return canonicalEffects(combined);
}

/**
 * @brief Resolves all active mutations on a fruit tree at timestamp `until`.
 * @param tree Planted fruit tree state.
 * @param until Timestamp to evaluate against.
 * @return Canonicalized combined mutation array.
 */
export function resolvedTreeEffects(tree: TreeState, until: number): EffectId[] {
  return canonicalEffects([
    ...tree.effects,
    ...weatherEffects(
      tree.tree,
      tree.slot,
      tree.plantedAt,
      Math.min(until, tree.readyAt),
      tree.spray,
      false,
      tree.mutationBoost ?? 0,
      tree.effects,
    ),
  ]);
}

/**
 * @brief Computes 3x3 patch (or 9x9 greenhouse) adjacency synergies for a specific plot slot.
 * @param plots Flat plots array.
 * @param slot Target zero-based slot index.
 * @param gridWidth Row width (`3` per outdoor patch or `9` for greenhouse).
 * @param hybrids Player custom hybrid definitions.
 * @return Active synergy identifiers, growth speed multiplier, and sale bonus fraction.
 */
export function plotSynergyAt(
  plots: readonly (PlotState | null)[],
  slot: number,
  gridWidth: 3 | 9,
  hybrids?: readonly HybridSeed[],
): PlotSynergy {
  const center = plots[slot] ?? null;
  if (center === null) return { ids: [], growScale: 1, sellBonus: 0 };

  const blockStart = gridWidth === 9 ? 0 : Math.floor(slot / 9) * 9;
  const blockSize = gridWidth === 9 ? 81 : 9;
  const local = slot - blockStart;
  const row = Math.floor(local / gridWidth);
  const col = local % gridWidth;
  const at = (r: number, c: number): PlotState | null => {
    if (r < 0 || c < 0 || r >= gridWidth || r * gridWidth + c >= blockSize) return null;
    return plots[blockStart + r * gridWidth + c] ?? null;
  };

  const ids: SynergyId[] = [];
  let growScale = 1;
  let sellBonus = 0;

  const same = (r: number, c: number): boolean => at(r, c)?.seed === center.seed;
  const hTrio =
    (same(row, col - 1) && same(row, col + 1)) ||
    (same(row, col - 2) && same(row, col - 1)) ||
    (same(row, col + 1) && same(row, col + 2));
  const vTrio =
    (same(row - 1, col) && same(row + 1, col)) ||
    (same(row - 2, col) && same(row - 1, col)) ||
    (same(row + 1, col) && same(row + 2, col));
  if (hTrio || vTrio) {
    ids.push('trio');
    growScale *= 0.85;
    sellBonus += 0.15;
  }

  const neighbors = [at(row - 1, col), at(row + 1, col), at(row, col - 1), at(row, col + 1)].filter(
    (entry): entry is PlotState => entry !== null,
  );

  const hasCompanion = neighbors.some((neighbor) => {
    const def = resolveSeed(neighbor.seed, hybrids);
    return def !== undefined && FLOWER_OR_HERB_SEEDS.has(def.id);
  });
  if (hasCompanion) {
    ids.push('companion');
    sellBonus += 0.25;
  }

  const varieties = new Set<string>();
  const centerDef = resolveSeed(center.seed, hybrids);
  if (centerDef !== undefined) varieties.add(centerDef.id);
  for (const neighbor of neighbors) {
    const def = resolveSeed(neighbor.seed, hybrids);
    if (def !== undefined) varieties.add(def.id);
  }
  if (varieties.size >= 3) {
    ids.push('harmony');
    sellBonus += 0.5;
  }

  return { ids, growScale, sellBonus };
}

/**
 * @brief Reads the live visual stage, readiness, and remaining duration of one planted crop plot.
 * @param plot Planted plot state.
 * @param now Current clock timestamp.
 * @param hybrids Optional player hybrids list.
 * @param greenhouse True if planted inside the Greenhouse.
 * @return Live {@link PlotView}.
 */
export function plotView(
  plot: PlotState,
  now: number,
  hybrids?: readonly HybridSeed[],
  greenhouse = false,
): PlotView {
  const seed = resolveSeed(plot.seed, hybrids);
  if (seed === undefined) {
    throw new Error(`Unknown seed: ${plot.seed}`);
  }
  const total = Math.max(1, plot.readyAt - plot.plantedAt);
  const elapsed = Math.max(0, now - plot.plantedAt);
  const ready = plot.watered && plot.dead !== true && now >= plot.readyAt;
  const progress = plot.watered ? Math.min(1, elapsed / total) : 0;
  const stage = ready ? 3 : plot.watered ? Math.min(2, Math.floor(progress * 3)) : 0;
  return {
    seed,
    effects: resolvedCropEffects(plot, now, greenhouse)
      .map((id) => effectById(id))
      .filter((effect): effect is EffectDefinition => effect !== undefined),
    ready,
    stage,
    remainingMs: plot.watered ? Math.max(0, plot.readyAt - now) : plot.growMs,
    progress,
  };
}

/**
 * @brief Counts ready, growing, thirsty, dead, pest-infested, and free crop+tree slots across outdoor plots.
 * @param state Authoritative MutantGardenState.
 * @param now Timestamp in milliseconds.
 * @return Aggregated {@link GardenCounts}.
 */
export function gardenCounts(state: MutantGardenState, now: number): GardenCounts {
  let ready = 0;
  let growing = 0;
  let free = 0;
  let thirsty = 0;
  let dead = 0;
  let pest = 0;

  for (let i = 0; i < state.plots.length; i += 1) {
    if (!isCropSlotOpen(state.unlockedPatches, i)) continue;
    const plot = state.plots[i] ?? null;
    if (plot === null) {
      free += 1;
      continue;
    }
    if (plot.pest) pest += 1;
    if (plot.dead) {
      dead += 1;
    } else if (!plot.watered) {
      thirsty += 1;
    } else if (now >= plot.readyAt) {
      ready += 1;
    } else {
      growing += 1;
    }
  }

  for (const tree of state.trees) {
    if (tree === null) {
      free += 1;
      continue;
    }
    if (tree.pest) pest += 1;
    if (tree.dead) {
      dead += 1;
    } else if (!tree.watered) {
      thirsty += 1;
    } else if (now >= tree.readyAt) {
      ready += 1;
    } else {
      growing += 1;
    }
  }

  return { ready, growing, free, thirsty, dead, pest };
}

/**
 * @brief Computes unit sale price (before 10% tax) for a harvested CropStack.
 * @param stack Harvested stack with effects, star quality, and pest flag.
 * @param season Active SeasonSnapshot.
 * @param hybrids Optional player hybrids list.
 * @return Gross coin value of one unit.
 */
export function cropSellPrice(
  stack: Pick<CropStack, 'item' | 'effects' | 'pest' | 'star'>,
  season: SeasonSnapshot,
  hybrids?: readonly HybridSeed[],
  prestige = 0,
): number {
  const multiplier = effectsMultiplier(stack.effects);
  const seed = seedById(stack.item);
  const hybrid = seed === undefined ? hybrids?.find((entry) => entry.id === stack.item) : undefined;
  const tree = seed === undefined && hybrid === undefined ? treeById(stack.item) : undefined;

  const base =
    seed !== undefined
      ? (season.prices[seed.id] ?? seed.sell)
      : hybrid !== undefined
        ? hybrid.sell
        : tree !== undefined
          ? (season.fruitPrices[tree.id] ?? tree.sell)
          : 0;

  const activeEvents = new Set(season.events.map((event) => event.id));
  const eventBonus =
    seed?.eventBonus !== undefined && seed.eventBonus.events.some((id) => activeEvents.has(id))
      ? seed.eventBonus.multiplier
      : 1;
  const pest = stack.pest === true ? PEST_VALUE_MULTIPLIER : 1;
  const quality = 2 ** (Math.max(1, Math.min(5, stack.star ?? 1)) - 1);
  const newsMult =
    (seed && season.news.tags.includes(seed.id)) ||
    (tree && (season.news.tags.includes(tree.id) || season.news.tags.includes('fruit')))
      ? season.news.multiplier
      : 1;
  const prestigeMult = 1 + Math.max(0, prestige) * 0.05;

  return Math.max(1, Math.round(base * multiplier * eventBonus * pest * quality * newsMult * prestigeMult));
}

/**
 * @brief Computes total net value (after 10% sales tax) of all harvested crops in the bag.
 * @param state MutantGardenState.
 * @param season Current SeasonSnapshot.
 * @return Gross and net sale totals.
 */
export function bagValue(
  state: MutantGardenState,
  season: SeasonSnapshot,
): { readonly gross: number; readonly tax: number; readonly net: number } {
  const gross = state.bag.crops.reduce(
    (sum, stack) => sum + cropSellPrice(stack, season, state.hybrids, state.prestige) * stack.qty,
    0,
  );
  const tax = Math.round(gross * SELL_TAX_RATE);
  return { gross, tax, net: gross - tax };
}

/**
 * @brief Computes Farming XP needed to reach the next Farming level.
 * @param level Current Farming level.
 * @return Required XP threshold.
 */
export function farmingXpThreshold(level: number): number {
  return Math.max(100, Math.round(120 * 1.35 ** Math.max(0, level - 1)));
}

/**
 * @brief Builds the default starter MutantGardenState for a player.
 * @param ownerId Authenticated player or guest owner ID.
 * @param now Creation timestamp in milliseconds.
 * @return Fresh initialized {@link MutantGardenState}.
 */
export function createInitialMutantGarden(ownerId: string, now = Date.now()): MutantGardenState {
  const cropCount = totalCrops(STARTING_TABS);
  const treeCount = totalTrees(STARTING_TABS);
  const season = seasonAt(now);
  const stock: Record<string, number> = {};
  for (const offer of season.shopOffers) stock[offer.seed] = offer.stock;
  for (const tool of season.shopTools) stock[tool.tool] = tool.stock;

  return {
    ownerId,
    coins: STARTING_COINS,
    tabs: STARTING_TABS,
    unlockedPatches: [1],
    plots: new Array<PlotState | null>(cropCount).fill(null),
    soil: new Array<number>(cropCount).fill(SOIL_START),
    trees: new Array<TreeState | null>(treeCount).fill(null),
    greenhouseLevel: 0,
    greenhousePlots: new Array<PlotState | null>(GREENHOUSE_SLOTS).fill(null),
    hybrids: [],
    hybridCounter: 0,
    spliceBonus: 0,
    prestige: 0,
    farmingXp: 0,
    farmingLevel: 1,
    bag: {
      seeds: { carrot: STARTING_SEEDS },
      crops: [],
      supplies: { compost: 1 },
      tools: {},
    },
    shopWave: Math.floor((now - EPOCH_MS) / SHOP_RESTOCK_MS),
    shopStock: stock,
    stats: {
      planted: 0,
      harvested: 0,
      earned: 0,
      spent: 0,
      tax: 0,
    },
    discoveredEffects: [],
    lastSettledAt: now,
    rev: 1,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * @brief Synchronizes dynamic restock wave, 24h thirst mortality, auto-watering, and 6-min pest/disease hazards.
 * @param state Persisted MutantGardenState.
 * @param now Current server timestamp.
 * @return Updated state and boolean indicating whether persisted mutations occurred.
 */
export function settleMutantGarden(
  state: MutantGardenState,
  now = Date.now(),
): { readonly state: MutantGardenState; readonly changed: boolean } {
  let next = state;
  let changed = false;

  // 1. Refresh 5-minute rotating shop stock if clock entered a new wave
  const currentWave = Math.floor((now - EPOCH_MS) / SHOP_RESTOCK_MS);
  if (next.shopWave !== currentWave) {
    const season = seasonAt(now);
    const stock: Record<string, number> = {};
    for (const offer of season.shopOffers) stock[offer.seed] = offer.stock;
    for (const tool of season.shopTools) stock[tool.tool] = tool.stock;
    next = { ...next, shopWave: currentWave, shopStock: stock };
    changed = true;
  }

  // 2. Auto-water outdoor unwatered plants if player owns autoWater tool
  if ((next.bag.tools.autoWater ?? 0) > 0) {
    let didAutoWater = false;
    const plots = next.plots.map((plot) => {
      if (!plot || plot.dead || plot.watered) return plot;
      didAutoWater = true;
      const growMs = plot.growMs ?? Math.max(5_000, plot.readyAt - plot.plantedAt);
      return {
        ...plot,
        watered: true,
        readyAt: now + Math.max(5_000, Math.round(growMs * (1 - WATER_CUT_RATIO))),
        effects: canonicalEffects([...plot.effects, 'wet']),
      };
    });
    const trees = next.trees.map((tree) => {
      if (!tree || tree.dead || tree.watered) return tree;
      didAutoWater = true;
      const growMs = tree.growMs ?? Math.max(5_000, tree.readyAt - tree.plantedAt);
      return {
        ...tree,
        watered: true,
        readyAt: now + Math.max(5_000, Math.round(growMs * (1 - WATER_CUT_RATIO))),
        effects: canonicalEffects([...tree.effects, 'wet']),
      };
    });
    if (didAutoWater) {
      next = { ...next, plots, trees };
      changed = true;
    }
  }

  // 3. Apply 24-hour unwatered thirst mortality
  let died = false;
  const thirstPlots = next.plots.map((plot) => {
    if (!plot || plot.dead || plot.watered || now - plot.plantedAt < PLANT_THIRST_MS) return plot;
    died = true;
    return { ...plot, dead: true };
  });
  const thirstTrees = next.trees.map((tree) => {
    if (!tree || tree.dead || tree.watered || now - tree.plantedAt < PLANT_THIRST_MS) return tree;
    died = true;
    return { ...tree, dead: true };
  });
  if (died) {
    next = { ...next, plots: thirstPlots, trees: thirstTrees };
    changed = true;
  }

  // 4. Settle discrete 6-minute pest & disease hazard cycles on outdoor slots only (Greenhouse is immune)
  const elapsed = now - (next.lastSettledAt ?? now);
  const cycles = Math.min(20, Math.floor(elapsed / FARM_CYCLE_MS));
  if (cycles > 0) {
    const plots = [...next.plots];
    const trees = [...next.trees];
    const baseCycle = Math.floor((next.lastSettledAt ?? now) / FARM_CYCLE_MS);

    for (let step = 0; step < cycles; step += 1) {
      const cycleIdx = baseCycle + step;
      const cycleTime = (next.lastSettledAt ?? now) + (step + 1) * FARM_CYCLE_MS;
      const pestRng = createRng(hash32(`pest:${next.ownerId}:${cycleIdx}`));
      const disRng = createRng(hash32(`disease:${next.ownerId}:${cycleIdx}`));

      for (let slot = 0; slot < plots.length; slot += 1) {
        const plot = plots[slot];
        if (!plot || plot.dead) continue;

        // Untreated disease expiry after DISEASE_DEATH_CYCLES
        if (plot.diseasedAt !== undefined && cycleTime - plot.diseasedAt >= DISEASE_DEATH_CYCLES * FARM_CYCLE_MS) {
          plots[slot] = { ...plot, dead: true };
          continue;
        }

        // Disease spread & new infection
        if (plot.diseasedAt === undefined && disRng() < DISEASE_CHANCE_PER_CYCLE) {
          plots[slot] = { ...plot, diseasedAt: cycleTime };
        } else if (plot.diseasedAt !== undefined) {
          const patchStart = Math.floor(slot / 9) * 9;
          for (let offset = 0; offset < 9; offset += 1) {
            const otherSlot = patchStart + offset;
            const neighbor = plots[otherSlot];
            if (neighbor && !neighbor.dead && neighbor.diseasedAt === undefined && neighbor.seed === plot.seed) {
              if (disRng() < DISEASE_SPREAD_CHANCE) {
                plots[otherSlot] = { ...neighbor, diseasedAt: cycleTime };
              }
            }
          }
        }

        // Pest infestation unless pesticide protection shield is active
        const current = plots[slot]!;
        if (!current.pest && current.protectedUntil <= cycleTime && pestRng() < PEST_CHANCE_PER_CYCLE) {
          const rem = Math.max(0, current.readyAt - cycleTime);
          plots[slot] = {
            ...current,
            pest: true,
            readyAt: current.readyAt + Math.round(rem * (PEST_GROWTH_PENALTY - 1)),
          };
        }
      }

      for (let slot = 0; slot < trees.length; slot += 1) {
        const tree = trees[slot];
        if (!tree || tree.dead) continue;
        if (!tree.pest && tree.protectedUntil <= cycleTime && pestRng() < PEST_CHANCE_PER_CYCLE) {
          const rem = Math.max(0, tree.readyAt - cycleTime);
          trees[slot] = {
            ...tree,
            pest: true,
            readyAt: tree.readyAt + Math.round(rem * (PEST_GROWTH_PENALTY - 1)),
          };
        }
      }
    }

    next = {
      ...next,
      plots,
      trees,
      lastSettledAt: (next.lastSettledAt ?? now) + cycles * FARM_CYCLE_MS,
    };
    changed = true;
  }

  return { state: next, changed };
}

function addXp(state: MutantGardenState, gain: number): { readonly farmingXp: number; readonly farmingLevel: number } {
  let xp = state.farmingXp + gain;
  let lvl = state.farmingLevel;
  while (xp >= farmingXpThreshold(lvl)) {
    xp -= farmingXpThreshold(lvl);
    lvl += 1;
  }
  return { farmingXp: xp, farmingLevel: lvl };
}

function addCropToBag(
  crops: readonly CropStack[],
  item: AnyItemId,
  effects: readonly EffectId[],
  qty: number,
  pest: boolean,
  star: number,
): CropStack[] {
  const canonical = canonicalEffects(effects);
  const out = [...crops];
  const idx = out.findIndex(
    (entry) =>
      entry.item === item &&
      entry.star === star &&
      Boolean(entry.pest) === pest &&
      entry.effects.length === canonical.length &&
      entry.effects.every((eff, i) => eff === canonical[i]),
  );
  if (idx < 0) {
    out.push({ item, effects: canonical, qty, ...(pest ? { pest: true } : {}), star });
  } else {
    const existing = out[idx]!;
    out[idx] = { ...existing, qty: existing.qty + qty };
  }
  return out;
}

function sameEffects(a: readonly EffectId[], b: readonly EffectId[]): boolean {
  return a.length === b.length && a.every((eff, i) => eff === b[i]);
}

function addMutatedSeedsToBag(
  stacks: readonly MutatedSeedStack[] | undefined,
  seed: AnySeedId,
  effects: readonly EffectId[],
  qty: number,
): MutatedSeedStack[] {
  const canonical = canonicalEffects(effects);
  const out = [...(stacks ?? [])];
  const idx = out.findIndex((entry) => entry.seed === seed && sameEffects(entry.effects, canonical));
  if (idx < 0) {
    out.push({ seed, effects: canonical, qty });
  } else {
    const existing = out[idx]!;
    out[idx] = { ...existing, qty: existing.qty + qty };
  }
  return out;
}

/**
 * @brief Credits the output seeds of a completed Seed Maker job to either `mutatedSeeds` or normal `seeds`.
 * @param bag Current player bag state.
 * @param job Finished Seed Maker batch whose seeds are being claimed.
 * @return Updated bag state containing the newly extracted seeds.
 */
function creditSeedMakerJobToBag(bag: MutantBagState, job: SeedMakerJob): MutantBagState {
  if (job.effects.length > 0) {
    return {
      ...bag,
      mutatedSeeds: addMutatedSeedsToBag(bag.mutatedSeeds, job.seed, job.effects, job.seedQty),
    };
  }
  return {
    ...bag,
    seeds: {
      ...bag.seeds,
      [job.seed]: (bag.seeds[job.seed] ?? 0) + job.seedQty,
    },
  };
}

/**
 * @brief Returns the normalized UTC-daily quest snapshot for the given state and timestamp.
 * @param state Current MutantGardenState.
 * @param now Epoch milliseconds.
 * @return Current day's quest counters and claimed quest IDs.
 */
export function dailyQuestsForState(
  state: MutantGardenState,
  now: number,
): NonNullable<MutantGardenState['dailyQuests']> {
  const dayKey = new Date(now).toISOString().slice(0, 10);
  if (state.dailyQuests && state.dailyQuests.dayKey === dayKey) {
    return state.dailyQuests;
  }
  return { dayKey, harvested: 0, seedMakerQueued: 0, mutationsGained: 0, claimed: [] };
}

/**
 * @brief Increments UTC-daily quest counters cleanly on the current day snapshot.
 * @param state Current MutantGardenState.
 * @param now Epoch milliseconds.
 * @param delta Counter increments to apply.
 * @return Updated dailyQuests object.
 */
function bumpDailyQuests(
  state: MutantGardenState,
  now: number,
  delta: { readonly harvested?: number; readonly seedMakerQueued?: number; readonly mutationsGained?: number },
): NonNullable<MutantGardenState['dailyQuests']> {
  const base = dailyQuestsForState(state, now);
  return {
    dayKey: base.dayKey,
    harvested: base.harvested + (delta.harvested ?? 0),
    seedMakerQueued: base.seedMakerQueued + (delta.seedMakerQueued ?? 0),
    mutationsGained: base.mutationsGained + (delta.mutationsGained ?? 0),
    claimed: base.claimed,
  };
}

/**
 * @brief Resolves and consumes up to `maxCount` seeds from either normal `bag.seeds` or `bag.mutatedSeeds`.
 * @param bag Current player bag state.
 * @param seed Seed identifier.
 * @param seedEffects Optional mutation signature when planting a mutated seed batch.
 * @param maxCount Maximum seed packets requested (`1` for single plot, `Infinity` for bulk).
 * @return Consumed count, canonical inherited mutations, and updated bag, or null when insufficient.
 */
function consumeBagSeeds(
  bag: MutantBagState,
  seed: AnySeedId,
  seedEffects: readonly EffectId[] | undefined,
  maxCount: number,
): {
  readonly count: number;
  readonly inherited: readonly EffectId[];
  readonly bag: MutantBagState;
} | null {
  const canonical = canonicalEffects(seedEffects ?? []);
  if (canonical.length === 0) {
    const owned = bag.seeds[seed] ?? 0;
    const count = Math.min(owned, maxCount);
    if (count < 1) return null;
    return {
      count,
      inherited: [],
      bag: {
        ...bag,
        seeds: { ...bag.seeds, [seed]: owned - count },
      },
    };
  }

  const stacks = bag.mutatedSeeds ?? [];
  const idx = stacks.findIndex((entry) => entry.seed === seed && sameEffects(entry.effects, canonical));
  if (idx < 0) return null;
  const target = stacks[idx]!;
  const count = Math.min(target.qty, maxCount);
  if (count < 1) return null;
  const nextMutated = stacks
    .map((entry, i) => (i === idx ? { ...entry, qty: entry.qty - count } : entry))
    .filter((entry) => entry.qty > 0);
  return {
    count,
    inherited: canonical,
    bag: {
      ...bag,
      mutatedSeeds: nextMutated,
    },
  };
}

function recordDiscoveredEffects(
  current: readonly EffectId[],
  incoming: readonly EffectId[],
): EffectId[] {
  const set = new Set<EffectId>(current);
  for (const eff of incoming) set.add(eff);
  return Array.from(set);
}

function rollCropQuality(
  state: MutantGardenState,
  key: string,
  fertilized: boolean,
  sprayed: boolean,
  pest: boolean,
  soil: number,
  now: number,
): number {
  const bonus =
    state.farmingLevel * 0.02 +
    (fertilized ? 0.1 : 0) +
    (sprayed ? 0.06 : 0) +
    (Math.max(0, Math.min(100, soil)) / 100) * 0.05 +
    (pest ? -0.25 : 0);
  const score = createRng(hash32(`quality:${state.ownerId}:${key}:${now}`))() + bonus;
  if (score >= 0.93) return 5;
  if (score >= 0.8) return 4;
  if (score >= 0.6) return 3;
  if (score >= 0.35) return 2;
  return 1;
}

function decrementFertilizer(fert: ActiveFertilizer | null): ActiveFertilizer | null {
  if (!fert || fert.left <= 1) return null;
  return { ...fert, left: fert.left - 1 };
}

function decrementSpray(spray: ActiveSpray | null): ActiveSpray | null {
  if (!spray || spray.left <= 1) return null;
  return { ...spray, left: spray.left - 1 };
}

function createPlantedPlot(
  state: MutantGardenState,
  slot: number,
  seedId: AnySeedId,
  now: number,
  greenhouse: boolean,
  synergyGrowScale = 1,
  inheritedEffects: readonly EffectId[] = [],
): PlotState {
  const def = resolveSeed(seedId, state.hybrids)!;
  const hybrid = isHybridId(seedId) ? state.hybrids.find((h) => h.id === seedId) : undefined;
  const events = eventsAt(now);
  const phase = dayPhaseAt(now);
  const soilFactor = greenhouse ? 1 : soilGrowthFactor(state.soil[slot] ?? SOIL_START);
  const rawGrowMs = Math.max(
    5_000,
    Math.round(growTimeForEvents(def, events, null, phase.phase.growScale * synergyGrowScale) * soilFactor),
  );
  const growMs = greenhouse ? Math.max(5_000, Math.round(rawGrowMs * (1 - WATER_CUT_RATIO))) : rawGrowMs;

  const rng = createRng(hash32(`plant:${state.ownerId}:${slot}:${seedId}:${state.rev}:${now}`));
  const cleanInherited = canonicalEffects(inheritedEffects);
  const presetEffects = canonicalEffects([
    ...cleanInherited,
    ...(hybrid?.bonusEffect ? [hybrid.bonusEffect] : []),
    ...(greenhouse ? [GREENHOUSE_MUTATION] : []),
  ]);
  let effects = rollPlantingEffects(events, rng, {}, presetEffects);
  if (greenhouse) {
    effects = canonicalEffects(effects.filter((e) => !BAD_MUTATIONS.has(e)));
  }

  return {
    slot,
    seed: seedId,
    plantedAt: now,
    readyAt: now + growMs,
    growMs,
    effects,
    pest: false,
    protectedUntil: greenhouse ? Number.MAX_SAFE_INTEGER : 0,
    watered: greenhouse,
    fertilized: false,
    harvests: 0,
    fertilizer: null,
    spray: null,
    ...(cleanInherited.length > 0 ? { inheritedEffects: cleanInherited } : {}),
  };
}

function failResult(state: MutantGardenState, error: string, errorCode: string): MutantActionResult {
  return { ok: false, state, actionLog: error, error, errorCode };
}

function okResult(state: MutantGardenState, actionLog: string, now: number): MutantActionResult {
  return {
    ok: true,
    state: { ...state, rev: state.rev + 1, updatedAt: now },
    actionLog,
  };
}

function countBagItemTotal(state: MutantGardenState, item: AnyItemId): number {
  const seedQty = state.bag.seeds[item as AnySeedId] ?? 0;
  const cropQty = state.bag.crops
    .filter((stack) => stack.item === item)
    .reduce((sum, stack) => sum + stack.qty, 0);
  return seedQty + cropQty;
}

function consumeOneParentItem(state: MutantGardenState, item: AnyItemId): MutantGardenState | null {
  const seedCount = state.bag.seeds[item as AnySeedId] ?? 0;
  if (seedCount > 0) {
    return {
      ...state,
      bag: {
        ...state.bag,
        seeds: { ...state.bag.seeds, [item]: seedCount - 1 },
      },
    };
  }
  const idx = state.bag.crops.findIndex((stack) => stack.item === item && stack.qty > 0);
  if (idx < 0) return null;
  const nextCrops = state.bag.crops
    .map((stack, i) => (i === idx ? { ...stack, qty: stack.qty - 1 } : stack))
    .filter((stack) => stack.qty > 0);
  return {
    ...state,
    bag: { ...state.bag, crops: nextCrops },
  };
}

/**
 * @brief Executes one player action authoritatively against MutantGardenState and returns updated state + Vietnamese action log.
 * @param rawState Current persisted or client garden state.
 * @param action Discriminated {@link MutantGardenAction}.
 * @param now Execution timestamp in milliseconds.
 * @return {@link MutantActionResult}.
 */
export function applyMutantGardenAction(
  rawState: MutantGardenState,
  action: MutantGardenAction,
  now = Date.now(),
): MutantActionResult {
  const settled = settleMutantGarden(rawState, now).state;
  const season = seasonAt(now);

  switch (action.kind) {
    case 'plant': {
      if (!isCropSlotOpen(settled.unlockedPatches, action.slot)) {
        return failResult(settled, 'Ô đất này chưa mở khóa.', 'PLOT_LOCKED');
      }
      if (settled.plots[action.slot] !== null) {
        return failResult(settled, 'Ô đất đang có cây.', 'PLOT_OCCUPIED');
      }
      const def = resolveSeed(action.seed, settled.hybrids);
      if (!def) return failResult(settled, 'Hạt giống không hợp lệ.', 'NO_SEED');
      if (!isHybridId(action.seed) && prestigeTierForSeed(def.id as SeedId) > settled.prestige) {
        return failResult(settled, 'Chưa đủ cấp Prestige để trồng hạt này.', 'PRESTIGE_LOCKED');
      }
      const consumed = consumeBagSeeds(settled.bag, action.seed, action.seedEffects, 1);
      if (!consumed) return failResult(settled, 'Không đủ hạt giống trong túi.', 'NO_SEED');

      const plots = [...settled.plots];
      const synergy = plotSynergyAt(plots, action.slot, 3, settled.hybrids);
      const created = createPlantedPlot(
        settled,
        action.slot,
        action.seed,
        now,
        false,
        synergy.growScale,
        consumed.inherited,
      );
      plots[action.slot] = created;

      const next: MutantGardenState = {
        ...settled,
        plots,
        bag: consumed.bag,
        discoveredEffects: recordDiscoveredEffects(settled.discoveredEffects, created.effects),
        stats: { ...settled.stats, planted: settled.stats.planted + 1 },
      };
      return okResult(
        next,
        `Gieo ${itemNameVi(action.seed, settled.hybrids)} ở ô #${action.slot + 1} (${created.effects.length > 0 ? created.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ') : 'Thường'}). Nhớ tưới nước!`,
        now,
      );
    }

    case 'plantAll': {
      const def = resolveSeed(action.seed, settled.hybrids);
      if (!def) return failResult(settled, 'Hạt giống không hợp lệ.', 'NO_SEED');
      if (!isHybridId(action.seed) && prestigeTierForSeed(def.id as SeedId) > settled.prestige) {
        return failResult(settled, 'Chưa đủ Prestige.', 'PRESTIGE_LOCKED');
      }
      const freeSlots: number[] = [];
      for (let slot = 0; slot < settled.plots.length; slot += 1) {
        if (isCropSlotOpen(settled.unlockedPatches, slot) && settled.plots[slot] === null) {
          freeSlots.push(slot);
        }
      }
      if (freeSlots.length === 0) return failResult(settled, 'Không còn ô đất trống để gieo.', 'NOTHING_TO_DO');
      const consumed = consumeBagSeeds(settled.bag, action.seed, action.seedEffects, freeSlots.length);
      if (!consumed) return failResult(settled, 'Không còn hạt giống này trong túi.', 'NO_SEED');

      const plots = [...settled.plots];
      let discovered = settled.discoveredEffects;
      for (let idx = 0; idx < consumed.count; idx += 1) {
        const slot = freeSlots[idx]!;
        const synergy = plotSynergyAt(plots, slot, 3, settled.hybrids);
        const created = createPlantedPlot(
          settled,
          slot,
          action.seed,
          now,
          false,
          synergy.growScale,
          consumed.inherited,
        );
        plots[slot] = created;
        discovered = recordDiscoveredEffects(discovered, created.effects);
      }
      const next: MutantGardenState = {
        ...settled,
        plots,
        discoveredEffects: discovered,
        bag: consumed.bag,
        stats: { ...settled.stats, planted: settled.stats.planted + consumed.count },
      };
      return okResult(
        next,
        `Gieo hàng loạt ${consumed.count} ô ${itemNameVi(action.seed, settled.hybrids)}${consumed.inherited.length > 0 ? ` [${consumed.inherited.map((e) => EFFECT_NAMES_VI[e]).join(', ')}]` : ''}. Hãy bấm [Tưới hết] để cây bắt đầu mọc!`,
        now,
      );
    }

    case 'water': {
      if (action.tree) {
        const tree = settled.trees[action.slot] ?? null;
        if (!tree) return failResult(settled, 'Ô cây ăn quả đang trống.', 'PLOT_EMPTY');
        if (tree.dead) return failResult(settled, 'Cây đã chết khô, cần nhổ bỏ.', 'PLANT_DEAD');
        if (tree.watered) return failResult(settled, 'Cây đã được tưới nước rồi.', 'ALREADY_WATERED');
        const growMs = tree.growMs ?? Math.max(5_000, tree.readyAt - tree.plantedAt);
        const trees = [...settled.trees];
        trees[action.slot] = {
          ...tree,
          watered: true,
          readyAt: now + Math.max(5_000, Math.round(growMs * (1 - WATER_CUT_RATIO))),
          effects: canonicalEffects([...tree.effects, 'wet']),
        };
        return okResult(
          { ...settled, trees, discoveredEffects: recordDiscoveredEffects(settled.discoveredEffects, ['wet']) },
          `Đã tưới cây ${itemNameVi(tree.tree)} (T#${action.slot + 1}) -> +Ướt (~) & giảm 15% thời gian!`,
          now,
        );
      }

      const plot = settled.plots[action.slot] ?? null;
      if (!plot) return failResult(settled, 'Ô đất trống.', 'PLOT_EMPTY');
      if (plot.dead) return failResult(settled, 'Cây đã chết khô, hãy nhổ bỏ.', 'PLANT_DEAD');
      if (plot.watered) return failResult(settled, 'Ô này đã tưới nước.', 'ALREADY_WATERED');
      const growMs = plot.growMs ?? Math.max(5_000, plot.readyAt - plot.plantedAt);
      const plots = [...settled.plots];
      plots[action.slot] = {
        ...plot,
        watered: true,
        readyAt: now + Math.max(5_000, Math.round(growMs * (1 - WATER_CUT_RATIO))),
        effects: canonicalEffects([...plot.effects, 'wet']),
      };
      return okResult(
        { ...settled, plots, discoveredEffects: recordDiscoveredEffects(settled.discoveredEffects, ['wet']) },
        `Đã tưới ô #${action.slot + 1} (${itemNameVi(plot.seed, settled.hybrids)}) -> +Ướt (~ x2)!`,
        now,
      );
    }

    case 'waterAll': {
      let wateredCount = 0;
      const plots = settled.plots.map((plot) => {
        if (!plot || plot.dead || plot.watered) return plot;
        wateredCount += 1;
        const growMs = plot.growMs ?? Math.max(5_000, plot.readyAt - plot.plantedAt);
        return {
          ...plot,
          watered: true,
          readyAt: now + Math.max(5_000, Math.round(growMs * (1 - WATER_CUT_RATIO))),
          effects: canonicalEffects([...plot.effects, 'wet']),
        };
      });
      const trees = settled.trees.map((tree) => {
        if (!tree || tree.dead || tree.watered) return tree;
        wateredCount += 1;
        const growMs = tree.growMs ?? Math.max(5_000, tree.readyAt - tree.plantedAt);
        return {
          ...tree,
          watered: true,
          readyAt: now + Math.max(5_000, Math.round(growMs * (1 - WATER_CUT_RATIO))),
          effects: canonicalEffects([...tree.effects, 'wet']),
        };
      });
      if (wateredCount === 0) return failResult(settled, 'Không có cây nào đang khát nước.', 'NOTHING_TO_DO');
      const cost = settled.coins >= wateredCount * WATER_ALL_COST ? wateredCount * WATER_ALL_COST : 0;
      return okResult(
        {
          ...settled,
          coins: settled.coins - cost,
          plots,
          trees,
          discoveredEffects: recordDiscoveredEffects(settled.discoveredEffects, ['wet']),
          stats: { ...settled.stats, spent: settled.stats.spent + cost },
        },
        `Đã tưới toàn bộ ${wateredCount} cây (-${cost}c). Mọi cây đều nhận Ướt (~)!`,
        now,
      );
    }

    case 'harvest': {
      if (action.tree) {
        const tree = settled.trees[action.slot] ?? null;
        if (!tree) return failResult(settled, 'Ô cây ăn quả trống.', 'PLOT_EMPTY');
        if (tree.favorite) return failResult(settled, 'Cây đang bị Khóa bảo vệ!', 'FAVORITE_LOCKED');
        if (tree.dead) return failResult(settled, 'Cây đã chết.', 'PLANT_DEAD');
        if (!tree.watered) return failResult(settled, 'Cây chưa được tưới nước.', 'NEEDS_WATER');
        if (now < tree.readyAt) return failResult(settled, 'Quả chưa chín.', 'NOT_READY');
        const def = treeById(tree.tree);
        if (!def) return failResult(settled, 'Loại cây không hợp lệ.', 'BAD_REQUEST');

        const effects = resolvedTreeEffects(tree, now);
        const star = rollCropQuality(settled, `tree:${action.slot}`, tree.fertilized, tree.spray !== null, tree.pest, SOIL_START, now);
        const nextCrops = addCropToBag(settled.bag.crops, tree.tree, effects, 1, tree.pest, star);
        const events = eventsAt(now);
        const nextFert = decrementFertilizer(tree.fertilizer);
        const nextSpray = decrementSpray(tree.spray);
        const regrowMs = growTimeForEvents(def, events, nextFert, dayPhaseAt(now).phase.growScale);
        const trees = [...settled.trees];
        trees[action.slot] = {
          slot: action.slot,
          tree: tree.tree,
          plantedAt: now,
          readyAt: now + regrowMs,
          growMs: regrowMs,
          effects: [],
          pest: false,
          protectedUntil: tree.protectedUntil,
          favorite: tree.favorite,
          watered: false,
          fertilized: nextFert !== null,
          harvests: tree.harvests + 1,
          fertilizer: nextFert,
          spray: nextSpray,
        };
        const xpRes = addXp(settled, 80 + effects.length * 20);
        return okResult(
          {
            ...settled,
            trees,
            ...xpRes,
            discoveredEffects: recordDiscoveredEffects(settled.discoveredEffects, effects),
            bag: { ...settled.bag, crops: nextCrops },
            stats: { ...settled.stats, harvested: settled.stats.harvested + 1 },
            dailyQuests: bumpDailyQuests(settled, now, {
              harvested: 1,
              mutationsGained: effects.length > 0 ? 1 : 0,
            }),
          },
          `Hái ${itemNameVi(tree.tree)} ${'★'.repeat(star)} (${effects.length} đột biến).`,
          now,
        );
      }

      const plot = settled.plots[action.slot] ?? null;
      if (!plot) return failResult(settled, 'Ô đất trống.', 'PLOT_EMPTY');
      if (plot.favorite) return failResult(settled, 'Ô này đang bật Khóa bảo vệ!', 'FAVORITE_LOCKED');
      if (plot.dead) return failResult(settled, 'Cây đã chết khô.', 'PLANT_DEAD');
      if (!plot.watered) return failResult(settled, 'Cây chưa tưới nước.', 'NEEDS_WATER');
      if (now < plot.readyAt) return failResult(settled, 'Cây chưa chín.', 'NOT_READY');

      const seedDef = resolveSeed(plot.seed, settled.hybrids);
      if (!seedDef) return failResult(settled, 'Hạt không hợp lệ.', 'BAD_REQUEST');
      const hybrid = isHybridId(plot.seed) ? settled.hybrids.find((h) => h.id === plot.seed) : undefined;
      const synergy = plotSynergyAt(settled.plots, action.slot, 3, settled.hybrids);
      const effects = canonicalEffects([
        ...resolvedCropEffects(plot, now, false),
        ...(synergy.ids.includes('companion') ? (['highquality'] as EffectId[]) : []),
        ...(synergy.ids.includes('harmony') ? (['golden'] as EffectId[]) : []),
      ]);
      const star = rollCropQuality(
        settled,
        `crop:${action.slot}`,
        plot.fertilized,
        plot.spray !== null,
        plot.pest,
        settled.soil[action.slot] ?? SOIL_START,
        now,
      );
      const nextCrops = addCropToBag(settled.bag.crops, plot.seed, effects, 1, plot.pest, star);
      const soil = [...settled.soil];
      const nextSoil = Math.max(0, (soil[action.slot] ?? SOIL_START) - SOIL_STEP);
      soil[action.slot] = nextSoil;

      const plots = [...settled.plots];
      if (seedDef.regrow) {
        const nextFert = decrementFertilizer(plot.fertilizer);
        const nextSpray = decrementSpray(plot.spray);
        const events = eventsAt(now);
        const regrowMs = Math.max(
          5_000,
          Math.round(
            growTimeForEvents(seedDef, events, nextFert, dayPhaseAt(now).phase.growScale * synergy.growScale) *
              soilGrowthFactor(nextSoil),
          ),
        );
        plots[action.slot] = {
          slot: action.slot,
          seed: plot.seed,
          plantedAt: now,
          readyAt: now + regrowMs,
          growMs: regrowMs,
          effects: canonicalEffects([
            ...(hybrid?.bonusEffect ? [hybrid.bonusEffect] : []),
            ...(plot.inheritedEffects ?? []),
          ]),
          pest: false,
          protectedUntil: plot.protectedUntil,
          favorite: plot.favorite,
          watered: false,
          fertilized: nextFert !== null,
          harvests: plot.harvests + 1,
          fertilizer: nextFert,
          spray: nextSpray,
          ...(plot.inheritedEffects && plot.inheritedEffects.length > 0
            ? { inheritedEffects: plot.inheritedEffects }
            : {}),
        };
      } else {
        plots[action.slot] = null;
      }
      const xpRes = addXp(settled, 60 + Math.round(seedDef.sell * 0.25) + effects.length * 15);
      return okResult(
        {
          ...settled,
          plots,
          soil,
          ...xpRes,
          discoveredEffects: recordDiscoveredEffects(settled.discoveredEffects, effects),
          bag: { ...settled.bag, crops: nextCrops },
          stats: { ...settled.stats, harvested: settled.stats.harvested + 1 },
          dailyQuests: bumpDailyQuests(settled, now, {
            harvested: 1,
            mutationsGained: effects.length > 0 ? 1 : 0,
          }),
        },
        `Thu hoạch ${itemNameVi(plot.seed, settled.hybrids)} ${'★'.repeat(star)} (${effects.map((e) => EFFECT_NAMES_VI[e]).join(', ') || 'Thường'}).`,
        now,
      );
    }

    case 'harvestAll': {
      let current = settled;
      let count = 0;
      for (let slot = 0; slot < current.plots.length; slot += 1) {
        const plot = current.plots[slot];
        if (!plot || plot.dead || plot.favorite || !plot.watered || now < plot.readyAt) continue;
        const res = applyMutantGardenAction(current, { kind: 'harvest', slot, tree: false }, now);
        if (res.ok) {
          current = res.state;
          count += 1;
        }
      }
      for (let slot = 0; slot < current.trees.length; slot += 1) {
        const tree = current.trees[slot];
        if (!tree || tree.dead || tree.favorite || !tree.watered || now < tree.readyAt) continue;
        const res = applyMutantGardenAction(current, { kind: 'harvest', slot, tree: true }, now);
        if (res.ok) {
          current = res.state;
          count += 1;
        }
      }
      if (count === 0) return failResult(settled, 'Chưa có cây nào chín để thu hoạch.', 'NOTHING_TO_DO');
      const fee = current.coins >= count * HARVEST_ALL_COST ? count * HARVEST_ALL_COST : 0;
      const finalState: MutantGardenState = {
        ...current,
        coins: current.coins - fee,
        stats: { ...current.stats, spent: current.stats.spent + fee },
      };
      return okResult(finalState, `Đã thu hoạch nhanh ${count} ô chín (-${fee}c phí thuê thu).`, now);
    }

    case 'uproot': {
      if (action.tree) {
        const tree = settled.trees[action.slot] ?? null;
        if (!tree) return failResult(settled, 'Ô cây ăn quả đang trống.', 'PLOT_EMPTY');
        if (tree.favorite) return failResult(settled, 'Cây đang Khóa bảo vệ!', 'FAVORITE_LOCKED');
        const trees = [...settled.trees];
        trees[action.slot] = null;
        return okResult({ ...settled, trees }, `Đã đốn bỏ cây ăn quả ở T#${action.slot + 1}.`, now);
      }
      const plot = settled.plots[action.slot] ?? null;
      if (!plot) return failResult(settled, 'Ô đất trống.', 'PLOT_EMPTY');
      if (plot.favorite) return failResult(settled, 'Ô đang Khóa bảo vệ!', 'FAVORITE_LOCKED');
      const plots = [...settled.plots];
      plots[action.slot] = null;
      return okResult({ ...settled, plots }, `Đã nhổ cây ở ô #${action.slot + 1}.`, now);
    }

    case 'uprootBulk': {
      let removed = 0;
      const plots = settled.plots.map((plot) => {
        if (!plot || plot.favorite) return plot;
        if (action.deadOnly && !plot.dead) return plot;
        removed += 1;
        return null;
      });
      const trees = settled.trees.map((tree) => {
        if (!tree || tree.favorite) return tree;
        if (action.deadOnly && !tree.dead) return tree;
        removed += 1;
        return null;
      });
      if (removed === 0) return failResult(settled, 'Không có cây phù hợp để dọn.', 'NOTHING_TO_DO');
      return okResult({ ...settled, plots, trees }, `Đã dọn ${removed} ô cây.`, now);
    }

    case 'plantTree': {
      if (action.slot < 0 || action.slot >= settled.trees.length) {
        return failResult(settled, 'Ô cây ăn quả chưa mở.', 'PLOT_LOCKED');
      }
      if (settled.trees[action.slot] !== null) {
        return failResult(settled, 'Ô này đã trồng cây ăn quả.', 'PLOT_OCCUPIED');
      }
      const def = treeById(action.tree);
      if (!def) return failResult(settled, 'Cây ăn quả không hợp lệ.', 'BAD_REQUEST');
      if (settled.coins < def.buy) return failResult(settled, `Cần ${def.buy}c để mua giống ${itemNameVi(def.id)}.`, 'NOT_ENOUGH_COINS');
      const events = eventsAt(now);
      const growMs = growTimeForEvents(def, events, null, dayPhaseAt(now).phase.growScale);
      const trees = [...settled.trees];
      trees[action.slot] = {
        slot: action.slot,
        tree: def.id,
        plantedAt: now,
        readyAt: now + growMs,
        growMs,
        effects: [],
        pest: false,
        protectedUntil: 0,
        watered: false,
        fertilized: false,
        harvests: 0,
        fertilizer: null,
        spray: null,
      };
      return okResult(
        {
          ...settled,
          coins: settled.coins - def.buy,
          trees,
          stats: { ...settled.stats, planted: settled.stats.planted + 1, spent: settled.stats.spent + def.buy },
        },
        `Trồng cây ăn quả ${itemNameVi(def.id)} ở T#${action.slot + 1} (-${def.buy}c). Nhớ tưới nước!`,
        now,
      );
    }

    case 'fertilize': {
      const def = fertilizerById(action.supply);
      if (!def) return failResult(settled, 'Phân bón không hợp lệ.', 'BAD_REQUEST');
      const owned = settled.bag.supplies[action.supply] ?? 0;
      if (owned < 1) return failResult(settled, 'Hết loại phân bón này trong túi.', 'NO_SUPPLY');
      const target = action.tree ? settled.trees[action.slot] : settled.plots[action.slot];
      if (!target) return failResult(settled, 'Ô đất đang trống.', 'PLOT_EMPTY');
      if (target.dead) return failResult(settled, 'Cây đã chết.', 'PLANT_DEAD');
      const rem = Math.max(0, target.readyAt - now);
      const readyAt = now >= target.readyAt ? target.readyAt : now + Math.max(5_000, Math.round(rem * def.growMultiplier));
      const nextBag = { ...settled.bag, supplies: { ...settled.bag.supplies, [action.supply]: owned - 1 } };
      if (action.tree) {
        const trees = [...settled.trees];
        trees[action.slot] = { ...target, readyAt, fertilized: true, fertilizer: { id: action.supply, left: def.harvests } } as TreeState;
        return okResult({ ...settled, trees, bag: nextBag }, `Bón ${SUPPLY_NAMES_VI[action.supply]} cho cây T#${action.slot + 1}.`, now);
      }
      const plots = [...settled.plots];
      plots[action.slot] = { ...target, readyAt, fertilized: true, fertilizer: { id: action.supply, left: def.harvests } } as PlotState;
      return okResult({ ...settled, plots, bag: nextBag }, `Bón ${SUPPLY_NAMES_VI[action.supply]} cho ô #${action.slot + 1}.`, now);
    }

    case 'fertilizeAll': {
      const def = fertilizerById(action.supply);
      if (!def) return failResult(settled, 'Phân bón không hợp lệ.', 'BAD_REQUEST');
      let owned = settled.bag.supplies[action.supply] ?? 0;
      if (owned < 1) return failResult(settled, 'Hết loại phân này trong túi.', 'NO_SUPPLY');
      let count = 0;
      const plots = settled.plots.map((plot) => {
        if (!plot || plot.dead || plot.fertilized || now >= plot.readyAt || owned <= 0) return plot;
        owned -= 1;
        count += 1;
        const rem = Math.max(0, plot.readyAt - now);
        return {
          ...plot,
          readyAt: now + Math.max(5_000, Math.round(rem * def.growMultiplier)),
          fertilized: true,
          fertilizer: { id: action.supply, left: def.harvests },
        };
      });
      if (count === 0) return failResult(settled, 'Không có cây đang lớn nào cần bón.', 'NOTHING_TO_DO');
      return okResult(
        { ...settled, plots, bag: { ...settled.bag, supplies: { ...settled.bag.supplies, [action.supply]: owned } } },
        `Đã bón ${SUPPLY_NAMES_VI[action.supply]} cho ${count} cây.`,
        now,
      );
    }

    case 'spray': {
      const def = sprayById(action.supply);
      if (!def) return failResult(settled, 'Thuốc xịt không hợp lệ.', 'BAD_REQUEST');
      const owned = settled.bag.supplies[action.supply] ?? 0;
      if (owned < 1) return failResult(settled, 'Hết bình xịt đột biến này.', 'NO_SUPPLY');
      const target = action.tree ? settled.trees[action.slot] : settled.plots[action.slot];
      if (!target) return failResult(settled, 'Ô đất trống.', 'PLOT_EMPTY');
      if (target.dead) return failResult(settled, 'Cây đã chết.', 'PLANT_DEAD');
      const nextBag = { ...settled.bag, supplies: { ...settled.bag.supplies, [action.supply]: owned - 1 } };
      const sprayCharge: ActiveSpray = { id: action.supply, left: def.harvests };
      if (action.tree) {
        const trees = [...settled.trees];
        trees[action.slot] = { ...target, spray: sprayCharge } as TreeState;
        return okResult({ ...settled, trees, bag: nextBag }, `Xịt ${SUPPLY_NAMES_VI[action.supply]} lên cây T#${action.slot + 1}.`, now);
      }
      const plots = [...settled.plots];
      plots[action.slot] = { ...target, spray: sprayCharge } as PlotState;
      return okResult({ ...settled, plots, bag: nextBag }, `Xịt ${SUPPLY_NAMES_VI[action.supply]} lên ô #${action.slot + 1}.`, now);
    }

    case 'sprayAll': {
      const def = sprayById(action.supply);
      if (!def) return failResult(settled, 'Thuốc xịt không hợp lệ.', 'BAD_REQUEST');
      let owned = settled.bag.supplies[action.supply] ?? 0;
      if (owned < 1) return failResult(settled, 'Hết bình xịt đột biến này.', 'NO_SUPPLY');
      let count = 0;
      const plots = settled.plots.map((plot) => {
        if (!plot || plot.dead || plot.spray !== null || owned <= 0) return plot;
        owned -= 1;
        count += 1;
        return { ...plot, spray: { id: action.supply, left: def.harvests } };
      });
      if (count === 0) return failResult(settled, 'Không có cây phù hợp để xịt.', 'NOTHING_TO_DO');
      return okResult(
        { ...settled, plots, bag: { ...settled.bag, supplies: { ...settled.bag.supplies, [action.supply]: owned } } },
        `Đã xịt ${SUPPLY_NAMES_VI[action.supply]} lên ${count} cây.`,
        now,
      );
    }

    case 'sprayPest': {
      if (settled.coins < PEST_SPRAY_COST) return failResult(settled, `Cần ${PEST_SPRAY_COST}c để xịt sâu.`, 'NOT_ENOUGH_COINS');
      const target = action.tree ? settled.trees[action.slot] : settled.plots[action.slot];
      if (!target) return failResult(settled, 'Ô trống.', 'PLOT_EMPTY');
      if (action.tree) {
        const trees = [...settled.trees];
        trees[action.slot] = { ...target, pest: false, diseasedAt: undefined, protectedUntil: now + PEST_PROTECTION_MS } as TreeState;
        return okResult(
          { ...settled, coins: settled.coins - PEST_SPRAY_COST, trees, stats: { ...settled.stats, spent: settled.stats.spent + PEST_SPRAY_COST } },
          `Đã diệt sâu & bảo vệ 24h cho T#${action.slot + 1} (-${PEST_SPRAY_COST}c).`,
          now,
        );
      }
      const plots = [...settled.plots];
      plots[action.slot] = { ...target, pest: false, diseasedAt: undefined, protectedUntil: now + PEST_PROTECTION_MS } as PlotState;
      return okResult(
        { ...settled, coins: settled.coins - PEST_SPRAY_COST, plots, stats: { ...settled.stats, spent: settled.stats.spent + PEST_SPRAY_COST } },
        `Đã diệt sâu & bảo vệ 24h cho ô #${action.slot + 1} (-${PEST_SPRAY_COST}c).`,
        now,
      );
    }

    case 'sprayPestAll': {
      let count = 0;
      const plots = settled.plots.map((p) => {
        if (!p || (!p.pest && p.diseasedAt === undefined)) return p;
        count += 1;
        return { ...p, pest: false, diseasedAt: undefined, protectedUntil: now + PEST_PROTECTION_MS };
      });
      const trees = settled.trees.map((t) => {
        if (!t || (!t.pest && t.diseasedAt === undefined)) return t;
        count += 1;
        return { ...t, pest: false, diseasedAt: undefined, protectedUntil: now + PEST_PROTECTION_MS };
      });
      if (count === 0) return failResult(settled, 'Không có cây nào bị sâu/bệnh.', 'NOTHING_TO_DO');
      const cost = count * PEST_SPRAY_COST;
      if (settled.coins < cost) return failResult(settled, `Cần ${cost}c để xịt toàn bộ ${count} cây.`, 'NOT_ENOUGH_COINS');
      return okResult(
        { ...settled, coins: settled.coins - cost, plots, trees, stats: { ...settled.stats, spent: settled.stats.spent + cost } },
        `Đã trị sâu bệnh cho ${count} cây (-${cost}c).`,
        now,
      );
    }

    case 'reclaimSeed': {
      const plot = settled.plots[action.slot] ?? null;
      if (!plot) return failResult(settled, 'Ô đất trống.', 'PLOT_EMPTY');
      if (plot.favorite) return failResult(settled, 'Ô đang bật Khóa bảo vệ!', 'FAVORITE_LOCKED');
      const toolsCount = settled.bag.tools.reclaimer ?? 0;
      if (toolsCount < 1) return failResult(settled, 'Cần công cụ Thu hồi hạt (Reclaimer).', 'NO_TOOL');
      const plots = [...settled.plots];
      plots[action.slot] = null;
      return okResult(
        {
          ...settled,
          plots,
          bag: {
            ...settled.bag,
            tools: { ...settled.bag.tools, reclaimer: toolsCount - 1 },
            seeds: { ...settled.bag.seeds, [plot.seed]: (settled.bag.seeds[plot.seed] ?? 0) + 1 },
          },
        },
        `Thu hồi hạt ${itemNameVi(plot.seed, settled.hybrids)} về túi.`,
        now,
      );
    }

    case 'movePlant': {
      if (action.from === action.to) return failResult(settled, 'Ô nguồn và đích trùng nhau.', 'BAD_REQUEST');
      const toolsCount = settled.bag.tools.shovel ?? 0;
      if (toolsCount < 1) return failResult(settled, 'Cần công cụ Xẻng (Shovel).', 'NO_TOOL');
      if (action.tree) {
        const plant = settled.trees[action.from];
        if (!plant) return failResult(settled, 'Ô nguồn trống.', 'PLOT_EMPTY');
        if (plant.favorite) return failResult(settled, 'Cây đang Khóa bảo vệ!', 'FAVORITE_LOCKED');
        if (action.to < 0 || action.to >= settled.trees.length) return failResult(settled, 'Ô đích chưa mở.', 'PLOT_LOCKED');
        if (settled.trees[action.to] !== null) return failResult(settled, 'Ô đích đã có cây.', 'PLOT_OCCUPIED');
        const trees = [...settled.trees];
        trees[action.to] = { ...plant, slot: action.to };
        trees[action.from] = null;
        return okResult(
          { ...settled, trees, bag: { ...settled.bag, tools: { ...settled.bag.tools, shovel: toolsCount - 1 } } },
          `Di dời cây từ T#${action.from + 1} sang T#${action.to + 1}.`,
          now,
        );
      }
      const plant = settled.plots[action.from];
      if (!plant) return failResult(settled, 'Ô nguồn trống.', 'PLOT_EMPTY');
      if (plant.favorite) return failResult(settled, 'Ô đang Khóa bảo vệ!', 'FAVORITE_LOCKED');
      if (!isCropSlotOpen(settled.unlockedPatches, action.to)) return failResult(settled, 'Ô đích chưa mở.', 'PLOT_LOCKED');
      if (settled.plots[action.to] !== null) return failResult(settled, 'Ô đích đã có cây.', 'PLOT_OCCUPIED');
      const plots = [...settled.plots];
      plots[action.to] = { ...plant, slot: action.to };
      plots[action.from] = null;
      return okResult(
        { ...settled, plots, bag: { ...settled.bag, tools: { ...settled.bag.tools, shovel: toolsCount - 1 } } },
        `Di dời cây từ #${action.from + 1} sang #${action.to + 1}.`,
        now,
      );
    }

    case 'toggleFavorite': {
      const target = action.tree ? settled.trees[action.slot] : settled.plots[action.slot];
      if (!target) return failResult(settled, 'Ô trống.', 'PLOT_EMPTY');
      if (target.favorite) {
        if (action.tree) {
          const trees = [...settled.trees];
          trees[action.slot] = { ...target, favorite: false } as TreeState;
          return okResult({ ...settled, trees }, `Đã mở khóa cây T#${action.slot + 1}.`, now);
        }
        const plots = [...settled.plots];
        plots[action.slot] = { ...target, favorite: false } as PlotState;
        return okResult({ ...settled, plots }, `Đã mở khóa ô #${action.slot + 1}.`, now);
      }
      const locks = settled.bag.tools.favoriteLock ?? 0;
      if (locks < 1) return failResult(settled, 'Cần mua Khóa bảo vệ trong Chợ!', 'NO_TOOL');
      const nextBag = { ...settled.bag, tools: { ...settled.bag.tools, favoriteLock: locks - 1 } };
      if (action.tree) {
        const trees = [...settled.trees];
        trees[action.slot] = { ...target, favorite: true } as TreeState;
        return okResult({ ...settled, trees, bag: nextBag }, `Đã Khóa bảo vệ cây T#${action.slot + 1}.`, now);
      }
      const plots = [...settled.plots];
      plots[action.slot] = { ...target, favorite: true } as PlotState;
      return okResult({ ...settled, plots, bag: nextBag }, `Đã Khóa bảo vệ ô #${action.slot + 1}.`, now);
    }

    case 'renovateSoil': {
      if (action.slot !== undefined) {
        const fert = settled.soil[action.slot] ?? SOIL_START;
        if (fert >= SOIL_START) return failResult(settled, 'Đất ô này đã đạt 100% độ phì.', 'NOTHING_TO_DO');
        const cost = soilRenovateCost(fert);
        if (settled.coins < cost) return failResult(settled, `Cần ${cost}c để cải tạo đất ô #${action.slot + 1}.`, 'NOT_ENOUGH_COINS');
        const soil = [...settled.soil];
        soil[action.slot] = SOIL_START;
        return okResult(
          { ...settled, coins: settled.coins - cost, soil, stats: { ...settled.stats, spent: settled.stats.spent + cost } },
          `Đã cải tạo đất ô #${action.slot + 1} lên 100% (-${cost}c).`,
          now,
        );
      }
      let totalCost = 0;
      const soil = settled.soil.map((fert, idx) => {
        if (!isCropSlotOpen(settled.unlockedPatches, idx) || fert >= SOIL_START) return fert;
        totalCost += soilRenovateCost(fert);
        return SOIL_START;
      });
      if (totalCost === 0) return failResult(settled, 'Mọi ô đất đều đạt 100% độ phì.', 'NOTHING_TO_DO');
      if (settled.coins < totalCost) return failResult(settled, `Cần ${totalCost}c để cải tạo toàn bộ đất.`, 'NOT_ENOUGH_COINS');
      return okResult(
        { ...settled, coins: settled.coins - totalCost, soil, stats: { ...settled.stats, spent: settled.stats.spent + totalCost } },
        `Đã cải tạo toàn bộ đất về 100% (-${totalCost}c).`,
        now,
      );
    }

    case 'buyPatch': {
      if (action.tab < 0 || action.tab >= settled.tabs) return failResult(settled, 'Tab không hợp lệ.', 'BAD_REQUEST');
      const open = settled.unlockedPatches[action.tab] ?? 1;
      if (open >= CROP_PATCHES_PER_TAB) return failResult(settled, 'Tab này đã mở tối đa 9 mảnh đất 3x3.', 'MAX_LEVEL');
      const price = nextPatchPrice(open);
      if (settled.coins < price) return failResult(settled, `Cần ${price}c để mở mảnh 3x3 tiếp theo.`, 'NOT_ENOUGH_COINS');
      const unlockedPatches = [...settled.unlockedPatches];
      unlockedPatches[action.tab] = open + 1;
      return okResult(
        {
          ...settled,
          coins: settled.coins - price,
          unlockedPatches,
          stats: { ...settled.stats, spent: settled.stats.spent + price },
        },
        `Đã mở khóa mảnh 3x3 #${open + 1} ở Tab ${action.tab + 1} (-${price}c)!`,
        now,
      );
    }

    case 'buyTab': {
      if (settled.tabs >= MAX_TABS) return failResult(settled, 'Đã đạt tối đa 4 Tab vườn.', 'MAX_LEVEL');
      const price = nextTabPrice();
      if (settled.coins < price) return failResult(settled, `Cần ${price}c để mở thêm Tab vườn.`, 'NOT_ENOUGH_COINS');
      return okResult(
        {
          ...settled,
          coins: settled.coins - price,
          tabs: settled.tabs + 1,
          unlockedPatches: [...settled.unlockedPatches, 1],
          plots: [...settled.plots, ...new Array<PlotState | null>(CROPS_PER_TAB).fill(null)],
          soil: [...settled.soil, ...new Array<number>(CROPS_PER_TAB).fill(SOIL_START)],
          trees: [...settled.trees, ...new Array<TreeState | null>(TREES_PER_TAB).fill(null)],
          stats: { ...settled.stats, spent: settled.stats.spent + price },
        },
        `Đã mở Tab vườn #${settled.tabs + 1} (-${price}c)!`,
        now,
      );
    }

    case 'buySeed': {
      const qty = Math.max(1, Math.min(MAX_BUY_QTY, Math.floor(action.qty)));
      const offer = season.shopOffers.find((o) => o.seed === action.seed);
      const stock = settled.shopStock[action.seed] ?? offer?.stock ?? 0;
      const def = seedById(action.seed);
      if (!offer || !def) return failResult(settled, 'Hạt giống này hiện không bày bán.', 'OUT_OF_STOCK');
      if (prestigeTierForSeed(def.id) > settled.prestige) {
        return failResult(settled, `Cần Prestige cấp ${prestigeTierForSeed(def.id)} để mua hạt này.`, 'PRESTIGE_LOCKED');
      }
      if (stock < qty) return failResult(settled, `Chợ chỉ còn ${stock} hạt này trong đợt này.`, 'OUT_OF_STOCK');
      const cost = offer.price * qty;
      if (settled.coins < cost) return failResult(settled, `Cần ${cost}c để mua ${qty} hạt.`, 'NOT_ENOUGH_COINS');
      return okResult(
        {
          ...settled,
          coins: settled.coins - cost,
          shopStock: { ...settled.shopStock, [action.seed]: stock - qty },
          bag: {
            ...settled.bag,
            seeds: { ...settled.bag.seeds, [action.seed]: (settled.bag.seeds[action.seed] ?? 0) + qty },
          },
          stats: { ...settled.stats, spent: settled.stats.spent + cost },
        },
        `Mua ${qty} hạt ${itemNameVi(action.seed)} (-${cost}c).`,
        now,
      );
    }

    case 'buySupply': {
      const qty = Math.max(1, Math.min(MAX_BUY_QTY, Math.floor(action.qty)));
      const fert = fertilizerById(action.supply);
      const spray = sprayById(action.supply);
      const price =
        action.supply === 'seedCatalyst'
          ? SEED_CATALYST_PRICE
          : (fert?.price ?? spray?.price);
      if (price === undefined) return failResult(settled, 'Vật phẩm không tồn tại.', 'BAD_REQUEST');
      const cost = price * qty;
      if (settled.coins < cost) return failResult(settled, `Cần ${cost}c.`, 'NOT_ENOUGH_COINS');
      return okResult(
        {
          ...settled,
          coins: settled.coins - cost,
          bag: {
            ...settled.bag,
            supplies: {
              ...settled.bag.supplies,
              [action.supply]: (settled.bag.supplies[action.supply] ?? 0) + qty,
            },
          },
          stats: { ...settled.stats, spent: settled.stats.spent + cost },
        },
        `Mua ${qty} ${SUPPLY_NAMES_VI[action.supply]} (-${cost}c).`,
        now,
      );
    }

    case 'buyTool': {
      const qty = Math.max(1, Math.min(MAX_BUY_QTY, Math.floor(action.qty)));
      const offer = season.shopTools.find((o) => o.tool === action.tool);
      const stock = settled.shopStock[action.tool] ?? offer?.stock ?? 0;
      const def = toolById(action.tool);
      if (!offer || !def || stock < qty) return failResult(settled, 'Công cụ này chưa có hàng trong phiên chợ hiện tại.', 'OUT_OF_STOCK');
      const cost = offer.price * qty;
      if (settled.coins < cost) return failResult(settled, `Cần ${cost}c để mua ${TOOL_NAMES_VI[action.tool]}.`, 'NOT_ENOUGH_COINS');
      return okResult(
        {
          ...settled,
          coins: settled.coins - cost,
          shopStock: { ...settled.shopStock, [action.tool]: stock - qty },
          bag: {
            ...settled.bag,
            tools: { ...settled.bag.tools, [action.tool]: (settled.bag.tools[action.tool] ?? 0) + qty },
          },
          stats: { ...settled.stats, spent: settled.stats.spent + cost },
        },
        `Mua công cụ hiếm ${TOOL_NAMES_VI[action.tool]} x${qty} (-${cost}c)!`,
        now,
      );
    }

    case 'quickPlan': {
      let coins = settled.coins;
      const stock = { ...settled.shopStock };
      const plots = [...settled.plots];
      let planted = 0;
      let spent = 0;
      let discovered = settled.discoveredEffects;
      const affordableOffers = season.shopOffers
        .filter((offer) => {
          const def = seedById(offer.seed);
          return def && prestigeTierForSeed(def.id) <= settled.prestige && !def.rare;
        })
        .map((offer) => {
          const sell = season.prices[offer.seed] ?? seedById(offer.seed)?.sell ?? 0;
          return { ...offer, roi: sell / Math.max(1, offer.price) };
        })
        .sort((a, b) => b.roi - a.roi);

      for (let slot = 0; slot < plots.length; slot += 1) {
        if (!isCropSlotOpen(settled.unlockedPatches, slot) || plots[slot] !== null) continue;
        const picked = affordableOffers.find((offer) => (stock[offer.seed] ?? offer.stock) >= 1 && offer.price <= coins);
        if (!picked) break;
        const left = (stock[picked.seed] ?? picked.stock) - 1;
        stock[picked.seed] = left;
        coins -= picked.price;
        spent += picked.price;
        const synergy = plotSynergyAt(plots, slot, 3, settled.hybrids);
        const created = createPlantedPlot(settled, slot, picked.seed, now, false, synergy.growScale);
        plots[slot] = {
          ...created,
          watered: true,
          readyAt: now + Math.max(5_000, Math.round(created.growMs * (1 - WATER_CUT_RATIO))),
          effects: canonicalEffects([...created.effects, 'wet']),
        };
        discovered = recordDiscoveredEffects(discovered, plots[slot]!.effects);
        planted += 1;
      }
      if (planted === 0) return failResult(settled, 'Không có đủ tiền hoặc ô đất trống để Trồng nhanh.', 'NOTHING_TO_DO');
      return okResult(
        {
          ...settled,
          coins,
          shopStock: stock,
          plots,
          discoveredEffects: discovered,
          stats: { ...settled.stats, planted: settled.stats.planted + planted, spent: settled.stats.spent + spent },
        },
        `Trồng nhanh ROI cao nhất: ${planted} ô (đã tự tưới) (-${spent}c).`,
        now,
      );
    }

    case 'sellCrop': {
      const qty = Math.max(1, Math.floor(action.qty));
      const canonical = canonicalEffects(action.effects);
      const idx = settled.bag.crops.findIndex(
        (entry) =>
          entry.item === action.item &&
          entry.star === action.star &&
          entry.effects.length === canonical.length &&
          entry.effects.every((eff, i) => eff === canonical[i]),
      );
      if (idx < 0 || settled.bag.crops[idx]!.qty < qty) {
        return failResult(settled, 'Không đủ nông sản này trong túi.', 'NO_CROP');
      }
      const stack = settled.bag.crops[idx]!;
      const gross = cropSellPrice(stack, season, settled.hybrids, settled.prestige) * qty;
      const tax = Math.round(gross * SELL_TAX_RATE);
      const net = gross - tax;
      const nextCrops = settled.bag.crops
        .map((entry, i) => (i === idx ? { ...entry, qty: entry.qty - qty } : entry))
        .filter((entry) => entry.qty > 0);
      return okResult(
        {
          ...settled,
          coins: settled.coins + net,
          bag: { ...settled.bag, crops: nextCrops },
          stats: {
            ...settled.stats,
            earned: settled.stats.earned + gross,
            tax: settled.stats.tax + tax,
          },
        },
        `Bán ${qty} ${itemNameVi(action.item, settled.hybrids)} ${'★'.repeat(action.star)}: +${net}c (thuế ${tax}c).`,
        now,
      );
    }

    case 'sellAll': {
      if (settled.bag.crops.length === 0) return failResult(settled, 'Túi nông sản đang trống.', 'NO_CROP');
      const summary = bagValue(settled, season);
      return okResult(
        {
          ...settled,
          coins: settled.coins + summary.net,
          bag: { ...settled.bag, crops: [] },
          stats: {
            ...settled.stats,
            earned: settled.stats.earned + summary.gross,
            tax: settled.stats.tax + summary.tax,
          },
        },
        `Đã bán toàn bộ nông sản: +${summary.net}c ròng (thuế ${summary.tax}c).`,
        now,
      );
    }

    case 'compostCrops': {
      const infested = settled.bag.crops.filter((stack) => stack.pest);
      const total = infested.reduce((sum, stack) => sum + stack.qty, 0);
      if (total < COMPOST_RATIO) {
        return failResult(settled, `Cần ít nhất ${COMPOST_RATIO} nông sản bị sâu để ủ Phân hữu cơ.`, 'NOTHING_TO_DO');
      }
      const gained = Math.floor(total / COMPOST_RATIO);
      return okResult(
        {
          ...settled,
          bag: {
            ...settled.bag,
            crops: settled.bag.crops.filter((stack) => !stack.pest),
            supplies: {
              ...settled.bag.supplies,
              compost: (settled.bag.supplies.compost ?? 0) + gained,
            },
          },
        },
        `Đã ủ ${total} nông sản sâu thành +${gained} Phân hữu cơ.`,
        now,
      );
    }

    case 'makeSeeds': {
      const def = resolveSeed(action.item, settled.hybrids);
      if (!def) {
        return failResult(
          settled,
          'Máy tạo hạt chỉ ép được cây trồng và giống lai (không áp dụng cho cây ăn quả).',
          'BAD_REQUEST',
        );
      }
      const existingJobs = settled.seedMakerJobs ?? [];
      if (existingJobs.length >= SEED_MAKER_MAX_JOBS) {
        return failResult(
          settled,
          `Máy tạo hạt đang đầy (${SEED_MAKER_MAX_JOBS}/${SEED_MAKER_MAX_JOBS} khay đang chạy 24h). Hãy chờ thu hạt xong!`,
          'MAX_JOBS',
        );
      }
      const canonical = canonicalEffects(action.effects);
      const wantPest = Boolean(action.pest);
      const idx = settled.bag.crops.findIndex(
        (entry) =>
          entry.item === action.item &&
          entry.star === action.star &&
          Boolean(entry.pest) === wantPest &&
          sameEffects(entry.effects, canonical),
      );
      if (idx < 0 || settled.bag.crops[idx]!.qty < 1) {
        return failResult(settled, 'Không tìm thấy nông sản phù hợp trong túi.', 'NO_CROP');
      }
      const stack = settled.bag.crops[idx]!;
      const reqQty = Math.floor(action.qty);
      if (!Number.isFinite(reqQty) || reqQty < 1 || reqQty > stack.qty) {
        return failResult(settled, `Số lượng ép không hợp lệ (hiện có ${stack.qty}).`, 'BAD_REQUEST');
      }
      const gained = reqQty * SEED_MAKER_YIELD;
      const nextCrops = settled.bag.crops
        .map((entry, i) => (i === idx ? { ...entry, qty: entry.qty - reqQty } : entry))
        .filter((entry) => entry.qty > 0);
      const job: SeedMakerJob = {
        id: `sm-${now.toString(36)}-${settled.rev.toString(36)}`,
        seed: action.item,
        effects: canonical,
        seedQty: gained,
        startedAt: now,
        readyAt: now + SEED_MAKER_DURATION_MS,
      };
      const mutLabel =
        canonical.length > 0 ? ` [${canonical.map((e) => EFFECT_NAMES_VI[e]).join(', ')}]` : ' (Thường)';
      return okResult(
        {
          ...settled,
          bag: { ...settled.bag, crops: nextCrops },
          seedMakerJobs: [...existingJobs, job],
          dailyQuests: bumpDailyQuests(settled, now, { seedMakerQueued: 1 }),
        },
        `Máy tạo hạt: đưa ${reqQty} ${itemNameVi(action.item, settled.hybrids)} vào ủ 24h IRL -> chờ nhận +${gained} hạt${mutLabel}.`,
        now,
      );
    }

    case 'collectSeedMaker': {
      const jobs = settled.seedMakerJobs ?? [];
      if (jobs.length === 0) {
        return failResult(settled, 'Máy tạo hạt đang trống.', 'NOTHING_TO_DO');
      }
      if (action.jobId !== undefined) {
        const job = jobs.find((entry) => entry.id === action.jobId);
        if (!job) {
          return failResult(settled, 'Không tìm thấy khay hạt cần thu.', 'NOT_FOUND');
        }
        if (now < job.readyAt) {
          const remainMin = Math.max(1, Math.ceil((job.readyAt - now) / 60_000));
          return failResult(
            settled,
            `Khay hạt chưa chạy xong 24h IRL (còn ${remainMin} phút nữa).`,
            'NOT_READY',
          );
        }
        const nextBag = creditSeedMakerJobToBag(settled.bag, job);
        const remaining = jobs.filter((entry) => entry.id !== job.id);
        const mutLabel =
          job.effects.length > 0 ? ` [${job.effects.map((e) => EFFECT_NAMES_VI[e]).join(', ')}]` : ' (Thường)';
        return okResult(
          { ...settled, bag: nextBag, seedMakerJobs: remaining },
          `Nhận +${job.seedQty} hạt ${itemNameVi(job.seed, settled.hybrids)}${mutLabel} từ Máy tạo hạt!`,
          now,
        );
      }
      const readyJobs = jobs.filter((entry) => now >= entry.readyAt);
      if (readyJobs.length === 0) {
        const nextReadyAt = Math.min(...jobs.map((entry) => entry.readyAt));
        const remainMin = Math.max(1, Math.ceil((nextReadyAt - now) / 60_000));
        return failResult(
          settled,
          `Chưa có khay nào xong 24h IRL (khay gần nhất còn ${remainMin} phút).`,
          'NOT_READY',
        );
      }
      const pendingJobs = jobs.filter((entry) => now < entry.readyAt);
      let nextBag = settled.bag;
      let totalSeeds = 0;
      for (const job of readyJobs) {
        nextBag = creditSeedMakerJobToBag(nextBag, job);
        totalSeeds += job.seedQty;
      }
      return okResult(
        { ...settled, bag: nextBag, seedMakerJobs: pendingJobs },
        `Thu hoạch ${readyJobs.length} khay Máy tạo hạt (+${totalSeeds} hạt giống)!`,
        now,
      );
    }

    case 'accelerateSeedMaker': {
      const todayKey = new Date(now).toISOString().slice(0, 10);
      if (settled.lastCatalystDay === todayKey) {
        return failResult(
          settled,
          'Mỗi ngày chỉ được dùng Xúc tác 24h tối đa 1 lần! Hãy quay lại vào ngày mai (UTC).',
          'DAILY_LIMIT',
        );
      }
      const ownedCatalysts = settled.bag.supplies.seedCatalyst ?? 0;
      if (ownedCatalysts < 1) {
        return failResult(settled, `Cần Xúc tác 24h (${SEED_CATALYST_PRICE}c/lọ) để tăng tốc khay.`, 'NO_SUPPLY');
      }
      const jobs = settled.seedMakerJobs ?? [];
      const idx = jobs.findIndex((entry) => entry.id === action.jobId);
      if (idx < 0) {
        return failResult(settled, 'Không tìm thấy khay hạt cần tăng tốc.', 'NOT_FOUND');
      }
      const job = jobs[idx]!;
      if (now >= job.readyAt) {
        return failResult(settled, 'Khay hạt đã xong 24h rồi, hãy bấm Nhận hạt!', 'NOTHING_TO_DO');
      }
      const remaining = job.readyAt - now;
      const nextRemaining = remaining <= 60_000 ? 0 : Math.floor(remaining * (1 - SEED_CATALYST_CUT_RATIO));
      const nextReadyAt = now + nextRemaining;
      const nextJobs = jobs.map((entry, i) => (i === idx ? { ...entry, readyAt: nextReadyAt } : entry));
      return okResult(
        {
          ...settled,
          seedMakerJobs: nextJobs,
          lastCatalystDay: todayKey,
          bag: {
            ...settled.bag,
            supplies: { ...settled.bag.supplies, seedCatalyst: ownedCatalysts - 1 },
          },
        },
        nextRemaining === 0
          ? `Đã dùng 1 Xúc tác 24h -> Khay ${itemNameVi(job.seed, settled.hybrids)} đã xong, nhận hạt ngay!`
          : `Đã dùng 1 Xúc tác 24h (-50% TG còn lại) cho khay ${itemNameVi(job.seed, settled.hybrids)}!`,
        now,
      );
    }

    case 'claimMutantQuest': {
      const def = MUTANT_DAILY_QUESTS.find((q) => q.id === action.questId);
      if (!def) return failResult(settled, 'Nhiệm vụ không tồn tại.', 'BAD_REQUEST');
      const dq = dailyQuestsForState(settled, now);
      if (dq.claimed.includes(def.id)) {
        return failResult(settled, 'Bạn đã nhận thưởng nhiệm vụ này hôm nay rồi.', 'ALREADY_CLAIMED');
      }
      const progress =
        def.id === 'harvest_10'
          ? dq.harvested
          : def.id === 'seed_maker_2'
            ? dq.seedMakerQueued
            : dq.mutationsGained;
      if (progress < def.target) {
        return failResult(settled, `Chưa đủ tiến độ (${progress}/${def.target}).`, 'NOT_READY');
      }
      const nextSupplies =
        def.rewardSupply && def.rewardQty
          ? {
              ...settled.bag.supplies,
              [def.rewardSupply]: (settled.bag.supplies[def.rewardSupply] ?? 0) + def.rewardQty,
            }
          : settled.bag.supplies;
      const rewardLabel =
        def.rewardSupply && def.rewardQty
          ? ` + ${def.rewardQty} ${SUPPLY_NAMES_VI[def.rewardSupply]}`
          : '';
      return okResult(
        {
          ...settled,
          coins: settled.coins + def.rewardCoins,
          bag: { ...settled.bag, supplies: nextSupplies },
          dailyQuests: { ...dq, claimed: [...dq.claimed, def.id] },
        },
        `Hoàn thành nhiệm vụ "${def.titleVi}": +${def.rewardCoins}c${rewardLabel}!`,
        now,
      );
    }

    case 'buyGreenhouse': {
      if (settled.greenhouseLevel >= GREENHOUSE_PRICES.length) {
        return failResult(settled, 'Nhà kính đã đạt cấp tối đa (81 ô).', 'MAX_LEVEL');
      }
      const price = GREENHOUSE_PRICES[settled.greenhouseLevel]!;
      if (settled.coins < price) return failResult(settled, `Cần ${price}c để nâng cấp Nhà kính.`, 'NOT_ENOUGH_COINS');
      return okResult(
        {
          ...settled,
          coins: settled.coins - price,
          greenhouseLevel: settled.greenhouseLevel + 1,
          stats: { ...settled.stats, spent: settled.stats.spent + price },
        },
        `Mở rộng Nhà kính cấp ${settled.greenhouseLevel + 1} (${greenhouseCapacity(settled.greenhouseLevel + 1)} ô miễn nhiễm)!`,
        now,
      );
    }

    case 'plantGreenhouse': {
      const cap = greenhouseCapacity(settled.greenhouseLevel);
      if (action.slot < 0 || action.slot >= cap) return failResult(settled, 'Ô Nhà kính chưa mở.', 'PLOT_LOCKED');
      if (settled.greenhousePlots[action.slot] !== null) return failResult(settled, 'Ô Nhà kính đã có cây.', 'PLOT_OCCUPIED');
      const def = resolveSeed(action.seed, settled.hybrids);
      if (!def) return failResult(settled, 'Hạt không hợp lệ.', 'NO_SEED');
      if (!isHybridId(action.seed) && prestigeTierForSeed(def.id as SeedId) > settled.prestige) {
        return failResult(settled, 'Chưa đủ Prestige.', 'PRESTIGE_LOCKED');
      }
      const consumed = consumeBagSeeds(settled.bag, action.seed, action.seedEffects, 1);
      if (!consumed) return failResult(settled, 'Không còn hạt này trong túi.', 'NO_SEED');
      const ghPlots = [...settled.greenhousePlots];
      const synergy = plotSynergyAt(ghPlots, action.slot, 9, settled.hybrids);
      const created = createPlantedPlot(
        settled,
        action.slot,
        action.seed,
        now,
        true,
        synergy.growScale,
        consumed.inherited,
      );
      ghPlots[action.slot] = created;
      return okResult(
        {
          ...settled,
          greenhousePlots: ghPlots,
          discoveredEffects: recordDiscoveredEffects(settled.discoveredEffects, created.effects),
          bag: consumed.bag,
          stats: { ...settled.stats, planted: settled.stats.planted + 1 },
        },
        `Trồng ${itemNameVi(action.seed, settled.hybrids)} trong Nhà kính #${action.slot + 1} (Tự tưới + Thượng hạng H x3).`,
        now,
      );
    }

    case 'plantAllGreenhouse': {
      const cap = greenhouseCapacity(settled.greenhouseLevel);
      if (cap <= 0) return failResult(settled, 'Bạn chưa mở khóa Nhà kính.', 'GREENHOUSE_LOCKED');
      const def = resolveSeed(action.seed, settled.hybrids);
      if (!def) return failResult(settled, 'Hạt không hợp lệ.', 'NO_SEED');
      if (!isHybridId(action.seed) && prestigeTierForSeed(def.id as SeedId) > settled.prestige) {
        return failResult(settled, 'Chưa đủ Prestige.', 'PRESTIGE_LOCKED');
      }
      const freeSlots: number[] = [];
      for (let slot = 0; slot < cap; slot += 1) {
        if (settled.greenhousePlots[slot] === null) freeSlots.push(slot);
      }
      if (freeSlots.length === 0) return failResult(settled, 'Nhà kính đã kín chỗ.', 'NOTHING_TO_DO');
      const consumed = consumeBagSeeds(settled.bag, action.seed, action.seedEffects, freeSlots.length);
      if (!consumed) return failResult(settled, 'Không còn hạt giống này.', 'NO_SEED');

      const ghPlots = [...settled.greenhousePlots];
      let discovered = settled.discoveredEffects;
      for (let idx = 0; idx < consumed.count; idx += 1) {
        const slot = freeSlots[idx]!;
        const synergy = plotSynergyAt(ghPlots, slot, 9, settled.hybrids);
        const created = createPlantedPlot(
          settled,
          slot,
          action.seed,
          now,
          true,
          synergy.growScale,
          consumed.inherited,
        );
        ghPlots[slot] = created;
        discovered = recordDiscoveredEffects(discovered, created.effects);
      }
      return okResult(
        {
          ...settled,
          greenhousePlots: ghPlots,
          discoveredEffects: discovered,
          bag: consumed.bag,
          stats: { ...settled.stats, planted: settled.stats.planted + consumed.count },
        },
        `Đã phủ kín ${consumed.count} ô Nhà kính bằng ${itemNameVi(action.seed, settled.hybrids)}${consumed.inherited.length > 0 ? ` [${consumed.inherited.map((e) => EFFECT_NAMES_VI[e]).join(', ')}]` : ''}.`,
        now,
      );
    }

    case 'harvestGreenhouse': {
      const cap = greenhouseCapacity(settled.greenhouseLevel);
      if (action.slot < 0 || action.slot >= cap) return failResult(settled, 'Ô Nhà kính chưa mở.', 'PLOT_LOCKED');
      const plot = settled.greenhousePlots[action.slot] ?? null;
      if (!plot) return failResult(settled, 'Ô Nhà kính đang trống.', 'PLOT_EMPTY');
      if (now < plot.readyAt) return failResult(settled, 'Cây trong Nhà kính chưa chín.', 'NOT_READY');
      const def = resolveSeed(plot.seed, settled.hybrids);
      if (!def) return failResult(settled, 'Lỗi hạt giống.', 'BAD_REQUEST');
      const hybrid = isHybridId(plot.seed) ? settled.hybrids.find((h) => h.id === plot.seed) : undefined;
      const synergy = plotSynergyAt(settled.greenhousePlots, action.slot, 9, settled.hybrids);
      const effects = canonicalEffects([
        ...resolvedCropEffects(plot, now, true),
        ...(synergy.ids.includes('harmony') ? (['golden'] as EffectId[]) : []),
      ]);
      const star = rollCropQuality(settled, `gh:${action.slot}`, plot.fertilized, plot.spray !== null, false, SOIL_START, now);
      const nextCrops = addCropToBag(settled.bag.crops, plot.seed, effects, 1, false, star);
      const ghPlots = [...settled.greenhousePlots];
      if (def.regrow) {
        const nextFert = decrementFertilizer(plot.fertilizer);
        const nextSpray = decrementSpray(plot.spray);
        const events = eventsAt(now);
        const rawMs = growTimeForEvents(def, events, nextFert, dayPhaseAt(now).phase.growScale * synergy.growScale);
        const regrowMs = Math.max(5_000, Math.round(rawMs * (1 - WATER_CUT_RATIO)));
        ghPlots[action.slot] = {
          slot: action.slot,
          seed: plot.seed,
          plantedAt: now,
          readyAt: now + regrowMs,
          growMs: regrowMs,
          effects: canonicalEffects([
            GREENHOUSE_MUTATION,
            ...(hybrid?.bonusEffect ? [hybrid.bonusEffect] : []),
            ...(plot.inheritedEffects ?? []),
          ]),
          pest: false,
          protectedUntil: Number.MAX_SAFE_INTEGER,
          watered: true,
          fertilized: nextFert !== null,
          harvests: plot.harvests + 1,
          fertilizer: nextFert,
          spray: nextSpray,
          ...(plot.inheritedEffects && plot.inheritedEffects.length > 0
            ? { inheritedEffects: plot.inheritedEffects }
            : {}),
        };
      } else {
        ghPlots[action.slot] = null;
      }
      const xpRes = addXp(settled, 100 + Math.round(def.sell * 0.4) + effects.length * 25);
      return okResult(
        {
          ...settled,
          greenhousePlots: ghPlots,
          ...xpRes,
          discoveredEffects: recordDiscoveredEffects(settled.discoveredEffects, effects),
          bag: { ...settled.bag, crops: nextCrops },
          stats: { ...settled.stats, harvested: settled.stats.harvested + 1 },
          dailyQuests: bumpDailyQuests(settled, now, {
            harvested: 1,
            mutationsGained: effects.length > 0 ? 1 : 0,
          }),
        },
        `Thu Nhà kính #${action.slot + 1}: ${itemNameVi(plot.seed, settled.hybrids)} ${'★'.repeat(star)} (+Thượng hạng H).`,
        now,
      );
    }

    case 'harvestAllGreenhouse': {
      const cap = greenhouseCapacity(settled.greenhouseLevel);
      if (cap <= 0) return failResult(settled, 'Chưa mở Nhà kính.', 'GREENHOUSE_LOCKED');
      let current = settled;
      let count = 0;
      for (let slot = 0; slot < cap; slot += 1) {
        const plot = current.greenhousePlots[slot];
        if (!plot || now < plot.readyAt) continue;
        const res = applyMutantGardenAction(current, { kind: 'harvestGreenhouse', slot }, now);
        if (res.ok) {
          current = res.state;
          count += 1;
        }
      }
      if (count === 0) return failResult(settled, 'Nhà kính chưa có cây chín.', 'NOTHING_TO_DO');
      return okResult(current, `Đã thu hoạch toàn bộ ${count} cây Nhà kính!`, now);
    }

    case 'uprootGreenhouse': {
      const plot = settled.greenhousePlots[action.slot];
      if (!plot) return failResult(settled, 'Ô Nhà kính trống.', 'PLOT_EMPTY');
      const ghPlots = [...settled.greenhousePlots];
      ghPlots[action.slot] = null;
      return okResult({ ...settled, greenhousePlots: ghPlots }, `Đã nhổ cây Nhà kính #${action.slot + 1}.`, now);
    }

    case 'fertilizeGreenhouse': {
      const def = fertilizerById(action.supply);
      const owned = settled.bag.supplies[action.supply] ?? 0;
      const plot = settled.greenhousePlots[action.slot];
      if (!def || owned < 1 || !plot) return failResult(settled, 'Không thể bón phân vào ô Nhà kính.', 'BAD_REQUEST');
      const rem = Math.max(0, plot.readyAt - now);
      const ghPlots = [...settled.greenhousePlots];
      ghPlots[action.slot] = {
        ...plot,
        readyAt: now >= plot.readyAt ? plot.readyAt : now + Math.max(5_000, Math.round(rem * def.growMultiplier)),
        fertilized: true,
        fertilizer: { id: action.supply, left: def.harvests },
      };
      return okResult(
        { ...settled, greenhousePlots: ghPlots, bag: { ...settled.bag, supplies: { ...settled.bag.supplies, [action.supply]: owned - 1 } } },
        `Bón ${SUPPLY_NAMES_VI[action.supply]} cho Nhà kính #${action.slot + 1}.`,
        now,
      );
    }

    case 'sprayGreenhouse': {
      const def = sprayById(action.supply);
      const owned = settled.bag.supplies[action.supply] ?? 0;
      const plot = settled.greenhousePlots[action.slot];
      if (!def || owned < 1 || !plot) return failResult(settled, 'Không thể xịt vào ô Nhà kính.', 'BAD_REQUEST');
      const ghPlots = [...settled.greenhousePlots];
      ghPlots[action.slot] = { ...plot, spray: { id: action.supply, left: def.harvests } };
      return okResult(
        { ...settled, greenhousePlots: ghPlots, bag: { ...settled.bag, supplies: { ...settled.bag.supplies, [action.supply]: owned - 1 } } },
        `Xịt ${SUPPLY_NAMES_VI[action.supply]} cho Nhà kính #${action.slot + 1}.`,
        now,
      );
    }

    case 'breedHybrid': {
      if (action.parents.length < MIN_BREED_PARENTS || action.parents.length > MAX_BREED_PARENTS) {
        return failResult(settled, `Cần chọn từ ${MIN_BREED_PARENTS} đến ${MAX_BREED_PARENTS} giống bố mẹ.`, 'NOT_ENOUGH_PARENTS');
      }
      if (settled.hybrids.length >= MAX_HYBRIDS) return failResult(settled, 'Đã đạt giới hạn 40 giống lai.', 'HYBRID_LIMIT');
      const cost = hybridBreedCost(action.parents.length);
      if (settled.coins < cost) return failResult(settled, `Cần ${cost}c phí lai tạo Vườn Ươm.`, 'NOT_ENOUGH_COINS');

      const required = new Map<AnyItemId, number>();
      const resolvedStats: Array<{ sell: number; growMs: number; regrow: boolean }> = [];
      for (const p of action.parents) {
        const s = seedById(p) ?? treeById(p) ?? settled.hybrids.find((h) => h.id === p);
        if (!s) return failResult(settled, 'Giống bố mẹ không hợp lệ.', 'BAD_REQUEST');
        const regrow = 'regrow' in s ? s.regrow : true;
        resolvedStats.push({ sell: s.sell, growMs: s.growMs, regrow });
        required.set(p, (required.get(p) ?? 0) + 1);
      }
      for (const [p, need] of required.entries()) {
        if (countBagItemTotal(settled, p) < need) {
          return failResult(settled, `Không đủ ${itemNameVi(p, settled.hybrids)} (cần ${need} hạt hoặc quả trong túi).`, 'NO_CROP');
        }
      }

      let current: MutantGardenState = {
        ...settled,
        coins: settled.coins - cost,
        stats: { ...settled.stats, spent: settled.stats.spent + cost },
      };
      for (const p of action.parents) {
        const consumed = consumeOneParentItem(current, p);
        if (!consumed) return failResult(settled, 'Thiếu nguyên liệu lai.', 'NO_CROP');
        current = consumed;
      }

      const avgSell = resolvedStats.reduce((sum, entry) => sum + entry.sell, 0) / resolvedStats.length;
      const avgGrow = resolvedStats.reduce((sum, entry) => sum + entry.growMs, 0) / resolvedStats.length;
      const anyRegrow = resolvedStats.some((entry) => entry.regrow);

      const odds = hybridOdds(action.parents.length, settled.spliceBonus);
      const rng = createRng(hash32(`breed:${settled.ownerId}:${settled.rev}:${now}:${action.parents.join(',')}`));
      const roll = rng();
      const counter = settled.hybridCounter + 1;
      const id = `${HYBRID_PREFIX}${counter}` as HybridId;

      let tier: HybridTier = 'normal';
      let sell = Math.max(2, Math.round(avgSell * (1.2 + rng() * 0.4)));
      let growMs = Math.max(12_000, Math.round(avgGrow * 0.95));
      let regrow = anyRegrow && rng() < 0.7;
      let bonusEffect: EffectId | undefined;
      let art: [string, string, string, string] = ['.', 'v', 'Y', '*'];
      let seedAward = 3;
      let defaultName = `Lai #${counter}`;

      if (roll < odds.elite) {
        tier = 'elite';
        sell = Math.max(5, Math.round(avgSell * (2.5 + rng() * 1.5)));
        growMs = Math.max(10_000, Math.round(avgGrow * 0.7));
        regrow = anyRegrow || rng() < 0.5;
        const elitePool: readonly EffectId[] = ['golden', 'crystal', 'rainbow', 'cosmic', 'diamond'];
        bonusEffect = elitePool[Math.floor(rng() * elitePool.length)] ?? 'golden';
        art = ['.', 'v', 'Y', '★'];
        seedAward = 4;
        defaultName = `Siêu Lai #${counter}`;
      } else if (roll < odds.elite + odds.dud) {
        tier = 'dud';
        sell = Math.max(1, Math.round(avgSell * (0.3 + rng() * 0.3)));
        growMs = Math.max(15_000, Math.round(avgGrow * 1.4));
        regrow = false;
        art = ['.', ',', 'x', '?'];
        seedAward = 2;
        defaultName = `Cây Đểu #${counter}`;
      }

      const created: HybridSeed = {
        id,
        name: defaultName,
        parents: [...action.parents],
        tier,
        growMs,
        sell,
        regrow,
        ...(bonusEffect ? { bonusEffect } : {}),
        art,
        createdAt: now,
      };
      return okResult(
        {
          ...current,
          hybrids: [...current.hybrids, created],
          hybridCounter: counter,
          lastHybridId: id,
          bag: {
            ...current.bag,
            seeds: { ...current.bag.seeds, [id]: (current.bag.seeds[id] ?? 0) + seedAward },
          },
        },
        `Lai tạo thành công [${defaultName}] (${tier.toUpperCase()}): +${seedAward} hạt, giá gốc ${sell}c${bonusEffect ? `, gen ${EFFECT_NAMES_VI[bonusEffect]}` : ''}!`,
        now,
      );
    }

    case 'renameHybrid': {
      const trimmed = action.name.trim();
      if (trimmed.length < 1 || trimmed.length > 24) return failResult(settled, 'Tên lai tạo từ 1-24 ký tự.', 'BAD_REQUEST');
      if (!settled.hybrids.some((entry) => entry.id === action.id)) return failResult(settled, 'Không tìm thấy giống lai.', 'BAD_REQUEST');
      return okResult(
        {
          ...settled,
          hybrids: settled.hybrids.map((entry) => (entry.id === action.id ? { ...entry, name: trimmed } : entry)),
        },
        `Đã đổi tên giống lai thành "${trimmed}".`,
        now,
      );
    }

    case 'spliceCrops': {
      if (settled.spliceBonus >= SPLICE_MAX_BONUS) return failResult(settled, 'Đã đạt giới hạn Ghép gen (+20%).', 'MAX_LEVEL');
      const total = settled.bag.crops
        .filter((stack) => stack.item === action.item)
        .reduce((sum, stack) => sum + stack.qty, 0);
      if (total < 2) return failResult(settled, 'Cần 2 nông sản cùng loại trong túi để ghép gen.', 'NO_CROP');
      let left = 2;
      const nextCrops = settled.bag.crops
        .map((stack) => {
          if (left <= 0 || stack.item !== action.item) return stack;
          const take = Math.min(left, stack.qty);
          left -= take;
          return { ...stack, qty: stack.qty - take };
        })
        .filter((stack) => stack.qty > 0);
      return okResult(
        {
          ...settled,
          spliceBonus: settled.spliceBonus + 1,
          bag: { ...settled.bag, crops: nextCrops },
        },
        `Ghép gen thành công (+1% tỷ lệ Siêu Lai -> ${settled.spliceBonus + 1}/${SPLICE_MAX_BONUS}).`,
        now,
      );
    }

    case 'upgradePrestige': {
      if (settled.prestige >= PRESTIGE_UPGRADE_COSTS.length) {
        return failResult(settled, 'Đã đạt Prestige tối đa (cấp 5).', 'MAX_LEVEL');
      }
      const cost = PRESTIGE_UPGRADE_COSTS[settled.prestige]!;
      if (settled.coins < cost) return failResult(settled, `Cần ${cost}c để thăng cấp Prestige ${settled.prestige + 1}.`, 'NOT_ENOUGH_COINS');
      return okResult(
        {
          ...settled,
          coins: settled.coins - cost,
          prestige: settled.prestige + 1,
          stats: { ...settled.stats, spent: settled.stats.spent + cost },
        },
        `Thăng cấp Prestige #${settled.prestige + 1} (-${cost}c)! Mở khóa hạt giống Thần thoại & +${(settled.prestige + 1) * 5}% giá bán.`,
        now,
      );
    }

    case 'resetGarden': {
      return okResult(createInitialMutantGarden(settled.ownerId, now), 'Đã reset Mutant Garden về trạng thái ban đầu.', now);
    }
  }
}
