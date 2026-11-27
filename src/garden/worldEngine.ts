import type { GardenState, SeasonKind, WeatherEvent } from './gardenEngine';

/**
 * @file src/garden/worldEngine.ts
 * @brief World Exploration locations, stamina, passive traps/nets, D1 loot catalog, and harvest shipping helpers.
 */

export type WorldLocationId = 'irrigation_lake' | 'community_forest' | 'primary_forest' | 'riverbank';

export type WorldActivityId =
  | 'fish_lake'
  | 'catch_snail'
  | 'crab_trap'
  | 'fish_trap'
  | 'cast_net'
  | 'forage_wild_veg'
  | 'forage_herb'
  | 'gather_wood'
  | 'scoop_sand'
  | 'gather_pebble'
  | 'fish_river';

export type WorldItemCategory = 'wild_veg' | 'herb' | 'aquatic' | 'material';
export type WorldTrapKind = 'crab_trap' | 'fish_trap' | 'cast_net';

export interface WorldItemSpec {
  id: string;
  name: string;
  category: WorldItemCategory;
  unit: string;
  basePriceVnd: number;
  minQty: number;
  maxQty: number;
  locations: WorldLocationId[];
  activities: WorldActivityId[];
  dropWeight: number;
  rainyBonus: number;
  dryBonus: number;
}

export interface ActiveWorldTrap {
  id: string;
  kind: WorldTrapKind;
  location: 'irrigation_lake';
  cyclesRemaining: number;
  totalCycles: number;
  damagedByStorm: boolean;
}

export interface WorldBagEntry {
  itemId: string;
  name: string;
  category: WorldItemCategory;
  unit: string;
  qty: number;
  unitPriceVnd: number;
}

export interface WorldExplorationState {
  stamina: number;
  maxStamina: number;
  activeTraps: ActiveWorldTrap[];
  bag: WorldBagEntry[];
}

export const WORLD_MAX_STAMINA = 10;
export const WORLD_STAMINA_PER_CYCLE = 2;
export const WORLD_MAX_TRAPS = 3;
export const WORLD_MAX_NETS = 1;

export const WORLD_TRAP_CYCLES: Record<WorldTrapKind, number> = {
  crab_trap: 2,
  fish_trap: 3,
  cast_net: 4,
};

export const WORLD_TOOL_PRICES = {
  fishing_rod: 350_000,
  crab_trap: 120_000,
  fish_trap: 220_000,
  fishing_net: 680_000,
} as const;

export const WORLD_TRAP_INVENTORY_KEYS: Record<WorldTrapKind, keyof typeof WORLD_TOOL_PRICES> = {
  crab_trap: 'crab_trap',
  fish_trap: 'fish_trap',
  cast_net: 'fishing_net',
};

export const WORLD_LOCATIONS: Array<{
  id: WorldLocationId;
  name: string;
  subtitle: string;
  directActivities: WorldActivityId[];
  supportsTraps?: boolean;
}> = [
  {
    id: 'irrigation_lake',
    name: 'Hồ thuỷ lợi',
    subtitle: 'Câu cá, bắt ốc và đặt bẫy cua (2c), bẫy cá (3c), thả lưới (4c).',
    directActivities: ['fish_lake', 'catch_snail'],
    supportsTraps: true,
  },
  {
    id: 'community_forest',
    name: 'Rừng dân sinh',
    subtitle: 'Khu rừng gần làng, an toàn để hái 5 loại rau dại quanh năm.',
    directActivities: ['forage_wild_veg'],
  },
  {
    id: 'primary_forest',
    name: 'Rừng nguyên sinh',
    subtitle: 'Rừng sâu giàu dược liệu quý, củi gỗ và rau dại (+40% sản lượng).',
    directActivities: ['forage_herb', 'gather_wood', 'forage_wild_veg'],
  },
  {
    id: 'riverbank',
    name: 'Bờ sông',
    subtitle: 'Khai thác cát, nhặt đá cuội (có đá cuội cảnh) và câu cá/tôm sông giá trị cao.',
    directActivities: ['scoop_sand', 'gather_pebble', 'fish_river'],
  },
];

export const DEFAULT_WORLD_ITEMS: Record<string, WorldItemSpec> = {
  wild_pennywort: {
    id: 'wild_pennywort',
    name: 'Rau má',
    category: 'wild_veg',
    unit: 'kg',
    basePriceVnd: 38_000,
    minQty: 0.6,
    maxQty: 1.6,
    locations: ['community_forest', 'primary_forest'],
    activities: ['forage_wild_veg'],
    dropWeight: 26,
    rainyBonus: 1.0,
    dryBonus: 1.3,
  },
  wild_gynura: {
    id: 'wild_gynura',
    name: 'Rau bầu đất',
    category: 'wild_veg',
    unit: 'kg',
    basePriceVnd: 42_000,
    minQty: 0.6,
    maxQty: 1.5,
    locations: ['community_forest', 'primary_forest'],
    activities: ['forage_wild_veg'],
    dropWeight: 24,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  wild_physalis: {
    id: 'wild_physalis',
    name: 'Rau tầm bóp',
    category: 'wild_veg',
    unit: 'kg',
    basePriceVnd: 48_000,
    minQty: 0.5,
    maxQty: 1.4,
    locations: ['community_forest', 'primary_forest'],
    activities: ['forage_wild_veg'],
    dropWeight: 20,
    rainyBonus: 1.0,
    dryBonus: 1.25,
  },
  wild_peperomia: {
    id: 'wild_peperomia',
    name: 'Rau càng cua',
    category: 'wild_veg',
    unit: 'kg',
    basePriceVnd: 55_000,
    minQty: 0.5,
    maxQty: 1.3,
    locations: ['community_forest', 'primary_forest'],
    activities: ['forage_wild_veg'],
    dropWeight: 18,
    rainyBonus: 1.35,
    dryBonus: 1.0,
  },
  wild_fern: {
    id: 'wild_fern',
    name: 'Rau dớn',
    category: 'wild_veg',
    unit: 'kg',
    basePriceVnd: 65_000,
    minQty: 0.4,
    maxQty: 1.2,
    locations: ['community_forest', 'primary_forest'],
    activities: ['forage_wild_veg'],
    dropWeight: 12,
    rainyBonus: 1.35,
    dryBonus: 1.0,
  },
  herb_plantago: {
    id: 'herb_plantago',
    name: 'Mã Đề',
    category: 'herb',
    unit: 'kg',
    basePriceVnd: 85_000,
    minQty: 0.4,
    maxQty: 0.9,
    locations: ['primary_forest'],
    activities: ['forage_herb'],
    dropWeight: 26,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  herb_eclipta: {
    id: 'herb_eclipta',
    name: 'Cỏ mực',
    category: 'herb',
    unit: 'kg',
    basePriceVnd: 95_000,
    minQty: 0.4,
    maxQty: 0.9,
    locations: ['primary_forest'],
    activities: ['forage_herb'],
    dropWeight: 24,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  herb_phyllanthus: {
    id: 'herb_phyllanthus',
    name: 'Diệp hạ châu',
    category: 'herb',
    unit: 'kg',
    basePriceVnd: 115_000,
    minQty: 0.3,
    maxQty: 0.8,
    locations: ['primary_forest'],
    activities: ['forage_herb'],
    dropWeight: 20,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  herb_passiflora: {
    id: 'herb_passiflora',
    name: 'Lạc Tiên',
    category: 'herb',
    unit: 'kg',
    basePriceVnd: 130_000,
    minQty: 0.3,
    maxQty: 0.8,
    locations: ['primary_forest'],
    activities: ['forage_herb'],
    dropWeight: 18,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  herb_dandelion: {
    id: 'herb_dandelion',
    name: 'Bồ Công Anh',
    category: 'herb',
    unit: 'kg',
    basePriceVnd: 155_000,
    minQty: 0.3,
    maxQty: 0.7,
    locations: ['primary_forest'],
    activities: ['forage_herb'],
    dropWeight: 12,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  river_snail_small: {
    id: 'river_snail_small',
    name: 'Ốc đắng',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 32_000,
    minQty: 0.8,
    maxQty: 2.0,
    locations: ['irrigation_lake'],
    activities: ['catch_snail', 'crab_trap'],
    dropWeight: 30,
    rainyBonus: 1.3,
    dryBonus: 1.0,
  },
  apple_snail: {
    id: 'apple_snail',
    name: 'Ốc bươu đồng',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 52_000,
    minQty: 0.7,
    maxQty: 1.8,
    locations: ['irrigation_lake'],
    activities: ['catch_snail'],
    dropWeight: 25,
    rainyBonus: 1.3,
    dryBonus: 1.0,
  },
  climbing_perch: {
    id: 'climbing_perch',
    name: 'Cá rô đồng',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 75_000,
    minQty: 0.5,
    maxQty: 1.5,
    locations: ['irrigation_lake'],
    activities: ['fish_lake', 'fish_trap', 'cast_net'],
    dropWeight: 30,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  catfish: {
    id: 'catfish',
    name: 'Cá trê đồng',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 85_000,
    minQty: 0.6,
    maxQty: 1.8,
    locations: ['irrigation_lake'],
    activities: ['fish_lake', 'fish_trap', 'cast_net'],
    dropWeight: 26,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  field_crab: {
    id: 'field_crab',
    name: 'Cua đồng',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 110_000,
    minQty: 0.5,
    maxQty: 1.5,
    locations: ['irrigation_lake'],
    activities: ['crab_trap'],
    dropWeight: 35,
    rainyBonus: 1.3,
    dryBonus: 1.0,
  },
  snakehead_fish: {
    id: 'snakehead_fish',
    name: 'Cá lóc đồng',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 135_000,
    minQty: 0.6,
    maxQty: 1.6,
    locations: ['irrigation_lake'],
    activities: ['fish_lake', 'fish_trap', 'cast_net'],
    dropWeight: 16,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  river_carp: {
    id: 'river_carp',
    name: 'Cá chép sông',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 95_000,
    minQty: 0.8,
    maxQty: 2.2,
    locations: ['riverbank'],
    activities: ['fish_river'],
    dropWeight: 50,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  hemibagrus_fish: {
    id: 'hemibagrus_fish',
    name: 'Cá lăng sông',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 210_000,
    minQty: 0.6,
    maxQty: 1.6,
    locations: ['riverbank'],
    activities: ['fish_river'],
    dropWeight: 32,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  giant_river_prawn: {
    id: 'giant_river_prawn',
    name: 'Tôm càng sông',
    category: 'aquatic',
    unit: 'kg',
    basePriceVnd: 290_000,
    minQty: 0.4,
    maxQty: 1.0,
    locations: ['riverbank'],
    activities: ['fish_river'],
    dropWeight: 18,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  firewood: {
    id: 'firewood',
    name: 'Củi khô',
    category: 'material',
    unit: 'bó',
    basePriceVnd: 18_000,
    minQty: 2,
    maxQty: 5,
    locations: ['primary_forest'],
    activities: ['gather_wood'],
    dropWeight: 85,
    rainyBonus: 1.0,
    dryBonus: 1.25,
  },
  hardwood_log: {
    id: 'hardwood_log',
    name: 'Gỗ tốt',
    category: 'material',
    unit: 'khúc',
    basePriceVnd: 120_000,
    minQty: 1,
    maxQty: 1,
    locations: ['primary_forest'],
    activities: ['gather_wood'],
    dropWeight: 15,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  river_sand: {
    id: 'river_sand',
    name: 'Cát xây dựng',
    category: 'material',
    unit: 'bao',
    basePriceVnd: 25_000,
    minQty: 2,
    maxQty: 4,
    locations: ['riverbank'],
    activities: ['scoop_sand'],
    dropWeight: 100,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  river_pebble: {
    id: 'river_pebble',
    name: 'Đá cuội',
    category: 'material',
    unit: 'bao',
    basePriceVnd: 35_000,
    minQty: 1,
    maxQty: 3,
    locations: ['riverbank'],
    activities: ['gather_pebble'],
    dropWeight: 90,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
  ornamental_pebble: {
    id: 'ornamental_pebble',
    name: 'Đá cuội cảnh',
    category: 'material',
    unit: 'viên',
    basePriceVnd: 180_000,
    minQty: 1,
    maxQty: 1,
    locations: ['riverbank'],
    activities: ['gather_pebble'],
    dropWeight: 10,
    rainyBonus: 1.0,
    dryBonus: 1.0,
  },
};

/**
 * @brief Creates the default WorldExplorationState with full stamina (10/10).
 * @return Initialized WorldExplorationState.
 */
export function createInitialWorldState(): WorldExplorationState {
  return {
    stamina: WORLD_MAX_STAMINA,
    maxStamina: WORLD_MAX_STAMINA,
    activeTraps: [],
    bag: [],
  };
}

/**
 * @brief Safely extracts WorldExplorationState from a GardenState (backward compatible with legacy saves).
 * @param state GardenState containing optional worldExploration.
 * @return Validated WorldExplorationState.
 */
export function getWorldState(state: Pick<GardenState, 'worldExploration'>): WorldExplorationState {
  if (!state.worldExploration) {
    return createInitialWorldState();
  }
  return {
    stamina: state.worldExploration.stamina ?? WORLD_MAX_STAMINA,
    maxStamina: state.worldExploration.maxStamina ?? WORLD_MAX_STAMINA,
    activeTraps: Array.isArray(state.worldExploration.activeTraps) ? state.worldExploration.activeTraps : [],
    bag: Array.isArray(state.worldExploration.bag) ? state.worldExploration.bag : [],
  };
}

/**
 * @brief Returns the stamina cost required for an exploration activity at a given location.
 * @param location Target WorldLocationId.
 * @param activity Target WorldActivityId.
 * @return Integer stamina cost.
 */
export function getActivityStaminaCost(location: WorldLocationId, activity: WorldActivityId): number {
  if (activity === 'catch_snail') return 1;
  if (activity === 'forage_wild_veg' && location === 'community_forest') return 1;
  return 2;
}

/**
 * @brief Checks whether an activity requires owning at least one fishing rod in inventory.
 * @param activity Target WorldActivityId.
 * @return True if `fishing_rod` is required.
 */
export function activityRequiresFishingRod(activity: WorldActivityId): boolean {
  return activity === 'fish_lake' || activity === 'fish_river';
}

/**
 * @brief Returns a human-readable Vietnamese label and hint for each WorldActivityId.
 * @param activity Target WorldActivityId.
 * @return Label string in Vietnamese.
 */
export function getWorldActivityLabel(activity: WorldActivityId): string {
  switch (activity) {
    case 'fish_lake':
      return 'Câu cá hồ';
    case 'catch_snail':
      return 'Bắt ốc';
    case 'crab_trap':
      return 'Đặt bẫy cua';
    case 'fish_trap':
      return 'Đặt bẫy cá';
    case 'cast_net':
      return 'Thả lưới';
    case 'forage_wild_veg':
      return 'Hái rau dại';
    case 'forage_herb':
      return 'Kiếm thuốc nam';
    case 'gather_wood':
      return 'Kiếm củi & gỗ';
    case 'scoop_sand':
      return 'Xúc cát';
    case 'gather_pebble':
      return 'Nhặt đá cuội';
    case 'fish_river':
      return 'Câu cá sông';
  }
}

/**
 * @brief Advances exploration stamina (+2/cycle) and active trap countdowns during a world cycle tick.
 * @param world Current WorldExplorationState.
 * @param weather Current cycle weather event (hail/tornado can damage cast nets).
 * @return Updated WorldExplorationState and notification log lines.
 */
export function advanceWorldOneCycle(
  world: WorldExplorationState,
  weather: WeatherEvent,
): { world: WorldExplorationState; logs: string[] } {
  const logs: string[] = [];
  const nextStamina = Math.min(world.maxStamina, world.stamina + WORLD_STAMINA_PER_CYCLE);
  const nextTraps = world.activeTraps.map((trap) => {
    const remaining = Math.max(0, trap.cyclesRemaining - 1);
    const stormHit = trap.kind === 'cast_net' && (weather === 'hail' || weather === 'tornado');
    if (stormHit && !trap.damagedByStorm) {
      logs.push('Thời tiết xấu làm rách lưới thả ở Hồ thuỷ lợi (giảm 40% sản lượng)! ');
    }
    if (trap.cyclesRemaining > 0 && remaining === 0) {
      logs.push(`${getWorldActivityLabel(trap.kind)} tại Hồ thuỷ lợi đã sẵn sàng thu hoạch!`);
    }
    return {
      ...trap,
      cyclesRemaining: remaining,
      damagedByStorm: trap.damagedByStorm || stormHit,
    };
  });

  return {
    world: {
      ...world,
      stamina: nextStamina,
      activeTraps: nextTraps,
    },
    logs,
  };
}

/**
 * @brief Selects a weighted random item from candidates taking seasonal weight bonuses into account.
 * @param candidates Eligible WorldItemSpec entries.
 * @param season Current Garden season ('rainy' | 'dry').
 * @param rng Deterministic/random number generator returning [0, 1).
 * @return Selected WorldItemSpec.
 */
function pickWeightedWorldItem(
  candidates: WorldItemSpec[],
  season: SeasonKind,
  rng: () => number,
): WorldItemSpec {
  const weighted = candidates.map((item) => {
    const mult = season === 'rainy' ? item.rainyBonus : item.dryBonus;
    return { item, weight: Math.max(1, item.dropWeight * mult) };
  });
  const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  let target = rng() * totalWeight;
  for (const entry of weighted) {
    target -= entry.weight;
    if (target <= 0) {
      return entry.item;
    }
  }
  return candidates[candidates.length - 1];
}

/**
 * @brief Rolls harvested quantity for an item with seasonal and primary-forest multipliers.
 * @param item Selected WorldItemSpec.
 * @param location Location where the item was gathered.
 * @param activity Activity performed.
 * @param season Current season ('rainy' | 'dry').
 * @param rng Deterministic/random number generator returning [0, 1).
 * @return Rounded positive quantity in the item's unit.
 */
function rollWorldItemQuantity(
  item: WorldItemSpec,
  location: WorldLocationId,
  activity: WorldActivityId,
  season: SeasonKind,
  rng: () => number,
): number {
  const raw = item.minQty + rng() * (item.maxQty - item.minQty);
  const seasonMult = season === 'rainy' ? item.rainyBonus : item.dryBonus;
  const forestMult = location === 'primary_forest' && activity === 'forage_wild_veg' ? 1.4 : 1.0;

  if (item.unit === 'kg') {
    return Math.max(0.1, Math.round(raw * seasonMult * forestMult * 10) / 10);
  }
  return Math.max(1, Math.round(raw * seasonMult));
}

/**
 * @brief Merges newly gathered item quantities into the exploration bag immutably.
 * @param bag Current bag entries.
 * @param spec Gathered WorldItemSpec.
 * @param qty Gathered positive quantity.
 * @return Updated WorldBagEntry array.
 */
function addItemToBag(bag: WorldBagEntry[], spec: WorldItemSpec, qty: number): WorldBagEntry[] {
  const nextBag = [...bag];
  const existingIdx = nextBag.findIndex((entry) => entry.itemId === spec.id);
  if (existingIdx >= 0) {
    const existing = nextBag[existingIdx];
    const combinedQty =
      spec.unit === 'kg'
        ? Math.round((existing.qty + qty) * 10) / 10
        : Math.round(existing.qty + qty);
    nextBag[existingIdx] = {
      ...existing,
      qty: combinedQty,
      unitPriceVnd: spec.basePriceVnd,
    };
    return nextBag;
  }
  nextBag.push({
    itemId: spec.id,
    name: spec.name,
    category: spec.category,
    unit: spec.unit,
    qty,
    unitPriceVnd: spec.basePriceVnd,
  });
  return nextBag;
}

/**
 * @brief Performs an immediate World Exploration activity, deducting stamina and adding gathered loot to the bag.
 * @param state Current GardenState.
 * @param location Exploration location ID.
 * @param activity Activity ID to perform.
 * @param worldItems Active D1/fallback world items catalog.
 * @param rng Optional deterministic RNG provider for testing.
 * @return Updated GardenState.
 */
export function performWorldActivity(
  state: GardenState,
  location: WorldLocationId,
  activity: WorldActivityId,
  worldItems: Record<string, WorldItemSpec> = DEFAULT_WORLD_ITEMS,
  rng: () => number = Math.random,
): GardenState {
  const world = getWorldState(state);
  const cost = getActivityStaminaCost(location, activity);

  if (world.stamina < cost) {
    return {
      ...state,
      logs: [`Không đủ Thể lực khám phá (cần ${cost} TL, hiện có ${world.stamina}).`, ...state.logs].slice(0, 30),
    };
  }

  if (activityRequiresFishingRod(activity) && (state.inventory.fishing_rod ?? 0) <= 0) {
    return {
      ...state,
      logs: ['Cần mua Cần câu ở Thị trấn (Vật tư & Máy móc) trước khi câu cá!', ...state.logs].slice(0, 30),
    };
  }

  const candidates = Object.values(worldItems).filter(
    (item) => item.locations.includes(location) && item.activities.includes(activity),
  );
  if (candidates.length === 0) {
    return {
      ...state,
      logs: ['Khu vực này hiện chưa có tài nguyên cho hoạt động vừa chọn.', ...state.logs].slice(0, 30),
    };
  }

  const chosen = pickWeightedWorldItem(candidates, state.season, rng);
  const qty = rollWorldItemQuantity(chosen, location, activity, state.season, rng);
  const nextBag = addItemToBag(world.bag, chosen, qty);

  return {
    ...state,
    worldExploration: {
      ...world,
      stamina: world.stamina - cost,
      bag: nextBag,
    },
    logs: [
      `[${getWorldActivityLabel(activity)}] Thu được ${qty} ${chosen.unit} ${chosen.name} (-${cost} TL).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Deploys a passive trap or cast net at Irrigation Lake using an owned tool from inventory.
 * @param state Current GardenState.
 * @param kind Trap or net kind ('crab_trap' | 'fish_trap' | 'cast_net').
 * @return Updated GardenState with the active trap scheduled.
 */
export function deployWorldTrap(state: GardenState, kind: WorldTrapKind): GardenState {
  const world = getWorldState(state);
  const invKey = WORLD_TRAP_INVENTORY_KEYS[kind];
  const owned = state.inventory[invKey] ?? 0;

  if (owned <= 0) {
    return {
      ...state,
      logs: [`Chưa có ${getWorldActivityLabel(kind).toLowerCase()} trong kho. Hãy mua ở Thị trấn!`, ...state.logs].slice(0, 30),
    };
  }

  const currentNets = world.activeTraps.filter((t) => t.kind === 'cast_net').length;
  const currentTraps = world.activeTraps.filter((t) => t.kind !== 'cast_net').length;

  if (kind === 'cast_net' && currentNets >= WORLD_MAX_NETS) {
    return {
      ...state,
      logs: [`Chỉ được thả tối đa ${WORLD_MAX_NETS} tấm lưới tại Hồ thuỷ lợi.`, ...state.logs].slice(0, 30),
    };
  }
  if (kind !== 'cast_net' && currentTraps >= WORLD_MAX_TRAPS) {
    return {
      ...state,
      logs: [`Chỉ được đặt tối đa ${WORLD_MAX_TRAPS} bẫy cua/cá cùng lúc ở Hồ thuỷ lợi.`, ...state.logs].slice(0, 30),
    };
  }

  const duration = WORLD_TRAP_CYCLES[kind];
  const newTrap: ActiveWorldTrap = {
    id: `trap-${kind}-${Date.now()}-${world.activeTraps.length + 1}`,
    kind,
    location: 'irrigation_lake',
    cyclesRemaining: duration,
    totalCycles: duration,
    damagedByStorm: false,
  };

  return {
    ...state,
    inventory: {
      ...state.inventory,
      [invKey]: owned - 1,
    },
    worldExploration: {
      ...world,
      activeTraps: [...world.activeTraps, newTrap],
    },
    logs: [
      `Đã ${getWorldActivityLabel(kind).toLowerCase()} tại Hồ thuỷ lợi (chờ ${duration} cycle để thu).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Collects harvest from a completed trap or net at Irrigation Lake and returns intact equipment to inventory.
 * @param state Current GardenState.
 * @param trapId Active trap identifier.
 * @param worldItems Active D1/fallback world items catalog.
 * @param rng Optional deterministic RNG provider for testing.
 * @return Updated GardenState with collected aquatic yields and updated inventory.
 */
export function collectWorldTrap(
  state: GardenState,
  trapId: string,
  worldItems: Record<string, WorldItemSpec> = DEFAULT_WORLD_ITEMS,
  rng: () => number = Math.random,
): GardenState {
  const world = getWorldState(state);
  const target = world.activeTraps.find((t) => t.id === trapId);
  if (!target || target.cyclesRemaining > 0) return state;

  const candidates = Object.values(worldItems).filter(
    (item) => item.locations.includes('irrigation_lake') && item.activities.includes(target.kind),
  );
  if (candidates.length === 0) return state;

  const rollCount = target.kind === 'crab_trap' ? 1 : target.kind === 'fish_trap' ? 2 : 3;
  let nextBag = [...world.bag];
  const summaryParts: string[] = [];

  for (let i = 0; i < rollCount; i += 1) {
    const chosen = pickWeightedWorldItem(candidates, state.season, rng);
    let qty = rollWorldItemQuantity(chosen, 'irrigation_lake', target.kind, state.season, rng);
    if (target.damagedByStorm) {
      qty = Math.max(0.2, Math.round(qty * 0.6 * 10) / 10);
    }
    nextBag = addItemToBag(nextBag, chosen, qty);
    summaryParts.push(`${qty}${chosen.unit} ${chosen.name}`);
  }

  const invKey = WORLD_TRAP_INVENTORY_KEYS[target.kind];
  const nextInventory = { ...state.inventory };
  if (!(target.kind === 'cast_net' && target.damagedByStorm)) {
    nextInventory[invKey] = (nextInventory[invKey] ?? 0) + 1;
  }

  return {
    ...state,
    inventory: nextInventory,
    worldExploration: {
      ...world,
      activeTraps: world.activeTraps.filter((t) => t.id !== trapId),
      bag: nextBag,
    },
    logs: [
      `Đã gỡ ${getWorldActivityLabel(target.kind).toLowerCase()}: thu ${summaryParts.join(', ')}${target.damagedByStorm ? ' (lưới bị rách do bão)' : ''}.`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Transfers one or all items from the World Exploration bag into the Garden Shipping Bin for sale.
 * @param state Current GardenState.
 * @param itemId Optional specific item ID to transfer; transfers the entire bag when omitted.
 * @return Updated GardenState with items moved to shippingBin.
 */
export function shipWorldBagToBin(state: GardenState, itemId?: string): GardenState {
  const world = getWorldState(state);
  const toShip = itemId ? world.bag.filter((b) => b.itemId === itemId) : world.bag;
  if (toShip.length === 0) return state;

  const remaining = itemId ? world.bag.filter((b) => b.itemId !== itemId) : [];
  const stamped = Date.now();
  const harvestItems = toShip.map((entry, idx) => ({
    id: `world-${stamped}-${idx}-${entry.itemId}`,
    cropId: entry.itemId,
    name: entry.unit === 'kg' ? entry.name : `${entry.name} (${entry.unit})`,
    weightKg: entry.qty,
    appearancePct: 100,
    isOverripe: false,
    unitPriceVnd: entry.unitPriceVnd,
  }));

  return {
    ...state,
    shippingBin: [...state.shippingBin, ...harvestItems],
    worldExploration: {
      ...world,
      bag: remaining,
    },
    logs: [
      `Đã chuyển ${toShip.length} loại chiến lợi phẩm khám phá vào Shipping Bin.`,
      ...state.logs,
    ].slice(0, 30),
  };
}
