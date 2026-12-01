import {
  activityRequiresFishingRod,
  advanceWorldOneCycle,
  collectWorldTrap,
  createInitialWorldState,
  DEFAULT_WORLD_ITEMS,
  deployWorldTrap,
  getActivityStaminaCost,
  getWorldState,
  performWorldActivity,
  shipWorldBagToBin,
  WORLD_LOCATIONS,
  WORLD_TOOL_PRICES,
  type WorldActivityId,
  type WorldExplorationState,
  type WorldItemSpec,
  type WorldLocationId,
} from './worldEngine';
import type { GardenActionPayload } from '../../shared/types';
import {
  ALL_RESTAURANT_INGREDIENT_IDS,
  createInitialRestaurantState,
  getFridgeUsedCount,
  getIngredientFridgeUnitWeightKg,
  getRestaurantState,
  settleRestaurantCycle,
  type RestaurantState,
} from '../restaurant/restaurantEngine';
import {
  advanceFlowerBackyardOneCycle,
  applyFlowerBackyardAction,
  createInitialFlowerBackyardState,
  getFlowerBackyardOrchardBuff,
  isFlowerBackyardAction,
  runWorkerFlowerAndApiaryAutomation,
  type FlowerBackyardState,
} from './flowerBackyardEngine';

/**
 * @file src/garden/gardenEngine.ts
 * @brief Complete farming simulation engine, crop catalog, weather, and economy logic for Garden.tsx.
 */

export type SeasonKind = 'rainy' | 'dry';
export type WeatherEvent = 'sunny' | 'rain' | 'hail' | 'tornado' | 'locust';
export type PlotZone = 'annual' | 'perennial' | 'wetland';
export type AttachmentKind =
  | 'net'
  | 'trellis'
  | 'sprinkler'
  | 'drip_line'
  | 'mulch'
  | 'greenhouse'
  | 'wind_stake'
  | 'grow_light'
  | 'bee_box'
  | 'compost_bin'
  | 'pheromone_trap'
  | 'soil_sensor';

export interface PlotAttachmentSpec {
  /** Unique attachment identifier stored in plot.attachments and inventory. */
  id: AttachmentKind;
  /** Vietnamese display name. */
  name: string;
  /** Short badge label for compact cards. */
  shortLabel: string;
  /** Functional grouping for Shop and tooltips. */
  category: 'protection' | 'irrigation' | 'boost';
  /** Purchase price in VND at Town Shop. */
  price: number;
  /** Clear Vietnamese explanation of mechanical effects. */
  description: string;
}

export type StarterTool = 'hoe' | 'shovel' | 'pickaxe' | 'axe' | 'watering_can';

export interface CropSpec {
  id: string;
  name: string;
  zone: PlotZone;
  /** Days (cycles) to harvest stage. */
  harvestCycles: number;
  /** Days (cycles) to go to seed; null if not applicable. */
  seedCycles: number | null;
  /** Spacing in cm (used to compute plants per 2x5m = 10m² plot). */
  spacingCm: number;
  /** Seeds per standard packet. */
  packetSize: number;
  /** Standard packet price (VND). */
  packetPrice: number;
  /** Large packet price (VND, 5x seeds). */
  largePacketPrice: number;
  /** Base sell price per kg (VND). */
  basePricePerKg: number;
  /** Average kg per mature plant. */
  kgPerPlant: number;
  /** Requires trellis attachment. */
  needsTrellis?: boolean;
  /** Multi-harvest count before plant dies (1 = single harvest). */
  maxHarvests: number;
  /** Perennial: cycles per stage growth (5) and fruit cycle (10). */
  isPerennial?: boolean;
  /** Optional custom SVG markup stored in D1 garden_crops.icon_svg. */
  iconSvg?: string;
  /** Optional external/R2 URL for a dedicated crop icon stored in D1 garden_crops.icon_url. */
  iconUrl?: string;
}

export interface CropStageMilestone {
  /** Stage or cycle interval label (e.g. '25 cycle', '60 cycle', 'Mỗi 10 cycle'). */
  stageLabel: string;
  /** Harvest yield description at this stage (e.g. 'Thu rau', 'Thu hạt (+2,000 hạt)'). */
  yieldLabel: string;
  /** Numeric stage threshold when applicable (null for recurring perennial intervals). */
  requiredStage: number | null;
}

export interface GardenPlot {
  id: string;
  zone: PlotZone;
  index: number;
  tilled: boolean;
  baseFertilized: boolean;
  topFertilized: boolean;
  usedTray: boolean;
  cropId: string | null;
  stage: number;
  /** Cycles spent without water; >= 2 kills the crop. */
  dryCycles: number;
  wateredThisCycle: boolean;
  /** Plant density (0..100%). */
  densityPct: number;
  /** Exact number of surviving plants in this plot. */
  plantCount: number;
  /** Number of fruits ready to harvest (for perennial or fruiting crops). */
  fruitCount: number;
  /** Visual quality (0..100%). */
  appearancePct: number;
  /** Soil fertility multiplier (0.85..1.25). */
  fertility: number;
  hasPest: boolean;
  /** Whether this crop has ever been bitten by pests (permanent -10% sell price penalty on non-perennials). */
  wasPestBitten?: boolean;
  harvestCount: number;
  /** Perennial: fruit readiness counter (0..10). */
  fruitTimer: number;
  hasFruit: boolean;
  attachments: AttachmentKind[];
  /** Optional per-plot crop override for Farm Worker auto-planting (null/undefined = auto highest ROI). */
  workerCropId?: string | null;
  /** Per-plot harvest mode for Farm Worker ('sell' = produce for sale, 'seed' = wait for seed stage). */
  workerHarvestMode?: 'sell' | 'seed';
}

export type FishPondStatus =
  | 'locked'
  | 'building'
  | 'needs_treatment'
  | 'needs_water'
  | 'pumping'
  | 'ready';

export interface FishSpeciesSpec {
  /** Unique fish species identifier. */
  id: string;
  /** Vietnamese display name. */
  name: string;
  /** Number of fingerlings stocked per cage. */
  fryCount: number;
  /** Cost in VND to stock one cage with fingerlings. */
  fryPrice: number;
  /** Feed cost in VND per cycle for this cage. */
  feedCostPerCycle: number;
  /** Cycles required to reach harvest maturity. */
  harvestCycles: number;
  /** Average harvest weight per surviving fish in kg. */
  kgPerFish: number;
  /** Base sell price in VND per kg. */
  basePricePerKg: number;
}

export interface FishCageState {
  /** Unique cage ID (e.g. 'cage-1'). */
  id: string;
  /** 1-based cage number. */
  index: number;
  /** Currently stocked fish species ID or null when empty. */
  speciesId: string | null;
  /** Surviving fish count in this cage. */
  stockCount: number;
  /** Growth progress in cycles. */
  stage: number;
  /** Whether this cage has been fed for the current cycle. */
  fedThisCycle: boolean;
  /** Consecutive cycles spent without feed (>= 3 kills the stock). */
  hungryCycles: number;
}

export type ChickenCoopStatus = 'locked' | 'building' | 'ready';
export type ChickenFlockType = 'layer_hen' | 'broiler_chicken';

export interface CoopMaterialSpec {
  /** Inventory key (uses 'cat_song' for sand so World Exploration river sand counts directly). */
  key: string;
  /** Vietnamese display name. */
  name: string;
  /** Required quantity to construct the chicken coop. */
  requiredQty: number;
  /** Measurement unit label. */
  unit: string;
  /** Unit price in VND when purchased from Town. */
  unitPriceVnd: number;
}

export interface ChickenSpeciesSpec {
  /** Flock type identifier. */
  id: ChickenFlockType;
  /** Vietnamese display name. */
  name: string;
  /** Number of birds stocked per coop slot. */
  birdCount: number;
  /** Purchase price in VND when buying chicks/pullets directly. */
  stockPrice: number;
  /** Feed cost in VND per cycle for this slot. */
  feedCostPerCycle: number;
  /** Cycles to lay eggs (for layer_hen) or reach slaughter weight (for broiler_chicken). */
  harvestCycles: number;
  /** Maximum egg-laying batches before replacing layer_hen flock (1 for broiler). */
  maxBatches: number;
  /** Average kg per bird (broiler) or eggs per batch (layer). */
  yieldPerBatch: number;
  /** Base sell price per kg (meat) or per egg. */
  baseUnitPriceVnd: number;
}

export interface ChickenFlockSlot {
  /** Unique slot ID (e.g. 'coop-1'). */
  id: string;
  /** 1-based slot index. */
  index: number;
  /** Active flock type or null when empty. */
  flockType: ChickenFlockType | null;
  /** Surviving bird count. */
  birdCount: number;
  /** Cycles progressed in current batch/growth. */
  stage: number;
  /** Number of egg batches already laid (for layer_hen). */
  batchesDone: number;
  /** Whether this slot has been fed for the current cycle. */
  fedThisCycle: boolean;
  /** Consecutive cycles spent without feed (>= 3 kills the flock). */
  hungryCycles: number;
}

export interface ChickenIncubatorState {
  /** Whether an egg batch is currently incubating. */
  active: boolean;
  /** Cycles remaining until chicks hatch. */
  cyclesRemaining: number;
  /** Total cycles for this incubation run. */
  totalCycles: number;
  /** Number of eggs placed into the incubator. */
  eggsUsed: number;
}

export interface ChickenCoopState {
  status: ChickenCoopStatus;
  cyclesRemaining: number;
  totalCycles: number;
  cleanlinessPct: number;
  needsBedding: boolean;
  lastBeddingSeasonIndex: number;
  slots?: ChickenFlockSlot[];
  incubator?: ChickenIncubatorState;
}

export type DuckCoopStatus = 'locked' | 'building' | 'ready';
export type DuckFlockType = 'layer_duck' | 'meat_duck';
export type DuckMaterialGroup = 'A' | 'B' | 'C' | 'D';

export interface DuckMaterialSpec {
  /** BOM group ('A' floor/drainage, 'B' wall/mesh, 'C' roof/frame, 'D' equipment). */
  group: DuckMaterialGroup;
  /** Inventory key (reuses shared keys like mat_cement, cat_song, mat_brick, etc.). */
  key: string;
  /** Vietnamese display name. */
  name: string;
  /** Required quantity for construction. */
  requiredQty: number;
  /** Unit label. */
  unit: string;
  /** Unit price in VND. */
  unitPriceVnd: number;
}

export interface DuckSpeciesSpec {
  /** Flock type identifier. */
  id: DuckFlockType;
  /** Vietnamese display name. */
  name: string;
  /** Number of ducks stocked per slot. */
  birdCount: number;
  /** Purchase price in VND when buying ducklings directly. */
  stockPrice: number;
  /** Feed cost in VND per cycle. */
  feedCostPerCycle: number;
  /** Cycles to lay eggs (layer_duck) or reach slaughter weight (meat_duck). */
  harvestCycles: number;
  /** Maximum egg-laying batches before replacing layer_duck flock. */
  maxBatches: number;
  /** Eggs per batch (layer_duck) or kg per bird (meat_duck). */
  yieldPerBatch: number;
  /** Base sell price per egg or per kg. */
  baseUnitPriceVnd: number;
}

export interface DuckFlockSlot {
  /** Unique slot ID (e.g. 'duck-1'). */
  id: string;
  /** 1-based slot index. */
  index: number;
  /** Active flock type or null when empty. */
  flockType: DuckFlockType | null;
  /** Surviving duck count. */
  birdCount: number;
  /** Cycles progressed in current batch/growth. */
  stage: number;
  /** Number of egg batches already laid. */
  batchesDone: number;
  /** Whether fed in the current cycle. */
  fedThisCycle: boolean;
  /** Consecutive cycles spent without feed (>= 3 kills the flock). */
  hungryCycles: number;
}

export interface DuckIncubatorState {
  /** Whether a duck egg batch is currently incubating. */
  active: boolean;
  /** Cycles remaining until ducklings hatch. */
  cyclesRemaining: number;
  /** Total cycles for this incubation run. */
  totalCycles: number;
  /** Number of duck eggs placed into the incubator. */
  eggsUsed: number;
}

export interface DuckCoopState {
  status: DuckCoopStatus;
  cyclesRemaining: number;
  totalCycles: number;
  cleanlinessPct: number;
  needsBedding: boolean;
  lastBeddingSeasonIndex: number;
  slots?: DuckFlockSlot[];
  incubator?: DuckIncubatorState;
}

export type CowBarnStatus = 'locked' | 'building' | 'ready';
export type CowFlockType = 'dairy_cow' | 'beef_cattle';
export type CowCheeseKind = 'cow_butter' | 'mozzarella_cheese' | 'cheddar_cheese' | 'aged_cheese';

export interface CowCheeseRecipeSpec {
  /** Dairy product ID matching COW_MARKET_PRODUCTS & Bistro recipes. */
  id: CowCheeseKind;
  /** Vietnamese display name. */
  name: string;
  /** Cycles required to mature in the Cheese Vat / Butter Churn. */
  ageCycles: number;
  /** Fresh milk consumed per batch (kg). */
  milkInputKg: number;
  /** Dairy output yielded per batch (kg). */
  outputKg: number;
  /** Base Market price per kg (VND). */
  basePricePerKg: number;
  /** Short badge hint. */
  desc: string;
}

export interface CowCheeseVatState {
  /** Whether a dairy batch is actively aging/churning. */
  active: boolean;
  /** Selected target dairy product ('cow_butter' 1c, 'mozzarella_cheese' 2c, 'cheddar_cheese' 4c, 'aged_cheese' 7c). */
  targetKind: CowCheeseKind;
  /** Cycles progressed since loading milk. */
  cyclesElapsed: number;
  /** Fresh milk kg loaded into this batch. */
  milkUsedKg: number;
}

export interface CowMaterialSpec {
  /** Inventory key matching Garden inventory / World bag. */
  key: string;
  /** Vietnamese display name for 90m² Cattle Barn BOM. */
  name: string;
  /** Quantity required to construct the 90m² Cattle Barn. */
  requiredQty: number;
  /** Measurement unit. */
  unit: string;
  /** Shop unit price in VND. */
  unitPriceVnd: number;
}

export interface CowSpeciesSpec {
  id: CowFlockType;
  name: string;
  cowCount: number;
  stockPrice: number;
  feedCostPerCycle: number;
  harvestCycles: number;
  maxBatches: number;
  yieldPerBatch: number;
  baseUnitPriceVnd: number;
}

export interface CowHerdSlot {
  id: string;
  index: number;
  flockType: CowFlockType | null;
  cowCount: number;
  stage: number;
  batchesDone: number;
  fedThisCycle: boolean;
  hungryCycles: number;
}

export interface CowBarnState {
  status: CowBarnStatus;
  cyclesRemaining: number;
  totalCycles: number;
  cleanlinessPct: number;
  needsCleaning: boolean;
  slots?: CowHerdSlot[];
  cheeseVat?: CowCheeseVatState;
  autoCheeseTarget?: CowCheeseKind | null;
}

export interface FishPondState {
  status: FishPondStatus;
  cyclesRemaining: number;
  totalCycles: number;
  waterQualityPct: number;
  needsSeasonTreatment: boolean;
  lastTreatedSeasonIndex: number;
  cages?: FishCageState[];
}

export interface HarvestItem {
  id: string;
  cropId: string;
  name: string;
  weightKg: number;
  appearancePct: number;
  isOverripe: boolean;
  unitPriceVnd: number;
}

export interface FarmWorkerTasks {
  water: boolean;
  pest: boolean;
  harvest: boolean;
  plant: boolean;
  fertilize: boolean;
  sell: boolean;
  expandPlot: boolean;
  equipAttachments: boolean;
  fishPond: boolean;
  chickenCoop: boolean;
  duckCoop: boolean;
  cowBarn: boolean;
  worldExplore: boolean;
  prioritizeRestaurant: boolean;
}

export interface FarmWorkerState {
  hired: boolean;
  cyclesRemaining: number;
  autoRenew: boolean;
  tasks: FarmWorkerTasks;
}

export interface GardenState {
  balanceVnd: number;
  cycle: number;
  season: SeasonKind;
  weather: WeatherEvent;
  waterSource: 'clean' | 'well';
  waterLevel: number;
  maxWater: number;
  unlockedAnnualPlots: number;
  fishPondUnlocked: boolean;
  fishPond?: FishPondState;
  farmWorker?: FarmWorkerState;
  chickenCoop?: ChickenCoopState;
  duckCoop?: DuckCoopState;
  cowBarn?: CowBarnState;
  worldExploration?: WorldExplorationState;
  restaurant?: RestaurantState;
  flowerBackyard?: FlowerBackyardState;
  hasBirds: boolean;
  inventory: Record<string, number>;
  shippingBin: HarvestItem[];
  plots: GardenPlot[];
  logs: string[];
  lastTickMs: number;
}

export const CYCLE_DURATION_MS = 12 * 60 * 1000; // 12 minutes
export const SEASON_LENGTH_CYCLES = 10;
export const INITIAL_ANNUAL_PLOTS = 10;
export const MAX_ANNUAL_PLOTS = 30;
export const INITIAL_PERENNIAL_PLOTS = 4;
export const MAX_PERENNIAL_PLOTS = 20;
export const INITIAL_WETLAND_PLOTS = 3;
export const MAX_WETLAND_PLOTS = 20;
export const FISH_POND_BUILD_CYCLES = 20;
export const FISH_POND_PUMP_CYCLES = 5;
export const INITIAL_FISH_CAGES = 3;
export const MAX_FISH_CAGES = 12;
export const FISH_CAGE_EXPAND_BASE_PRICE = 2_500_000;
export const COOP_BUILD_CYCLES = 8;
export const COOP_LABOR_AND_EXTRAS_COST = 6_500_000;
export const COOP_BEDDING_MAINTENANCE_COST = 300_000;
export const COOP_INCUBATE_CYCLES = 5;
export const COOP_INCUBATE_EGGS = 35;
export const COOP_INCUBATE_COST = 80_000;
export const INITIAL_COOP_SLOTS = 3;
export const MAX_COOP_SLOTS = 10;
export const COOP_SLOT_EXPAND_BASE_PRICE = 1_500_000;
export const DUCK_BUILD_CYCLES = 10;
export const DUCK_LABOR_AND_EXTRAS_COST = 5_500_000;
export const DUCK_BEDDING_MAINTENANCE_COST = 350_000;
export const DUCK_INCUBATE_CYCLES = 6;
export const DUCK_INCUBATE_EGGS = 35;
export const DUCK_INCUBATE_COST = 90_000;
export const INITIAL_DUCK_SLOTS = 3;
export const MAX_DUCK_SLOTS = 10;
export const DUCK_SLOT_EXPAND_BASE_PRICE = 1_800_000;
export const COW_BARN_AREA_M2 = 90;
export const COW_BUILD_CYCLES = 10;
export const COW_LABOR_AND_EXTRAS_COST = 6_500_000;
export const COW_CLEAN_COST = 420_000;
export const INITIAL_COW_SLOTS = 2;
export const MAX_COW_SLOTS = 6;
export const COW_SLOT_EXPAND_BASE_PRICE = 4_500_000;
export const PLOT_AREA_M2 = 10; // 2m x 5m

export const SHOP_PRICES = {
  baseFertilizer: 45_000,
  topFertilizer: 55_000,
  pesticide: 35_000,
  nurseryTray: 80_000,
  net: 250_000,
  trellis: 320_000,
  sprinkler: 650_000,
  drip_line: 780_000,
  mulch: 140_000,
  greenhouse: 950_000,
  wind_stake: 180_000,
  grow_light: 850_000,
  bee_box: 520_000,
  compost_bin: 420_000,
  pheromone_trap: 120_000,
  soil_sensor: 480_000,
  cleanWaterRefill: 15_000,
  digWell: 1_800_000,
  expandPlot: 450_000,
  hireWorker: 500_000,
  fishPondUnlock: 50_000_000,
  fishPondTreatment: 10_000_000,
  fishPondPump: 20_000_000,
  fishPondSeasonMaintenance: 1_000_000,
} as const;

export const PLOT_ATTACHMENTS: Record<AttachmentKind, PlotAttachmentSpec> = {
  net: {
    id: 'net',
    name: 'Lưới che côn trùng',
    shortLabel: 'Lưới che',
    category: 'protection',
    price: SHOP_PRICES.net,
    description: '+10% tốc độ mọc, chặn 100% sâu bệnh & dịch châu chấu.',
  },
  trellis: {
    id: 'trellis',
    name: 'Giàn leo',
    shortLabel: 'Giàn leo',
    category: 'protection',
    price: SHOP_PRICES.trellis,
    description: 'Bắt buộc cho cây leo giàn (Đậu que, Cà chua, Dưa leo, Khổ qua).',
  },
  sprinkler: {
    id: 'sprinkler',
    name: 'Máy tưới tự động',
    shortLabel: 'Máy phun',
    category: 'irrigation',
    price: SHOP_PRICES.sprinkler,
    description: 'Tự động tưới nước mỗi cycle khi còn nước sạch hoặc đã đào giếng.',
  },
  drip_line: {
    id: 'drip_line',
    name: 'Hệ thống tưới nhỏ giọt',
    shortLabel: 'Nhỏ giọt',
    category: 'irrigation',
    price: SHOP_PRICES.drip_line,
    description: 'Tự tưới tiết kiệm 50% nước sạch & tăng hiệu quả phân thúc lên +25%.',
  },
  mulch: {
    id: 'mulch',
    name: 'Màng phủ rơm rạ',
    shortLabel: 'Phủ rơm',
    category: 'irrigation',
    price: SHOP_PRICES.mulch,
    description: 'Chịu hạn +1 cycle, vẫn mọc khi thiếu 1 cycle nước, hồi độ phì về 1.00x (chế tạo được từ Trấu).',
  },
  greenhouse: {
    id: 'greenhouse',
    name: 'Nhà màng mini',
    shortLabel: 'Nhà màng',
    category: 'protection',
    price: SHOP_PRICES.greenhouse,
    description: 'Chống 100% mưa đá, giảm 75% thiệt hại lốc xoáy & bỏ phạt tốc độ mùa khô.',
  },
  wind_stake: {
    id: 'wind_stake',
    name: 'Cọc chống gió',
    shortLabel: 'Chống gió',
    category: 'protection',
    price: SHOP_PRICES.wind_stake,
    description: 'Giảm 80% thiệt hại lốc xoáy (100% với cây lâu năm hoặc khi kết hợp Nhà màng).',
  },
  grow_light: {
    id: 'grow_light',
    name: 'Đèn quang hợp LED',
    shortLabel: 'Đèn LED',
    category: 'boost',
    price: SHOP_PRICES.grow_light,
    description: '+20% tốc độ mọc, cây lâu năm ra trái nhanh ~1.5x & hồi ngoại quan nhanh hơn.',
  },
  bee_box: {
    id: 'bee_box',
    name: 'Tổ ong thụ phấn',
    shortLabel: 'Tổ ong',
    category: 'boost',
    price: SHOP_PRICES.bee_box,
    description: '+20% sản lượng thu hoạch (kg & quả) và +30% lượng hạt giống khi lấy hạt.',
  },
  compost_bin: {
    id: 'compost_bin',
    name: 'Hộp ủ phân trùn quế',
    shortLabel: 'Ủ phân',
    category: 'boost',
    price: SHOP_PRICES.compost_bin,
    description: 'Tự động bồi bổ +0.03x độ phì đất mỗi cycle (tối đa 1.25x).',
  },
  pheromone_trap: {
    id: 'pheromone_trap',
    name: 'Bẫy đèn sinh học',
    shortLabel: 'Bẫy đèn',
    category: 'protection',
    price: SHOP_PRICES.pheromone_trap,
    description: 'Phòng sâu giá rẻ: giảm xác suất phát sinh sâu bệnh mỗi cycle từ 14% xuống 3%.',
  },
  soil_sensor: {
    id: 'soil_sensor',
    name: 'Cảm biến đất IoT',
    shortLabel: 'IoT Sensor',
    category: 'boost',
    price: SHOP_PRICES.soil_sensor,
    description: 'Dự báo cycle thu & giá trị Market trực tiếp; hồi ngoại quan tới 100% & tránh bán lúc giá đáy (<85%).',
  },
};

export const FISH_SPECIES: Record<string, FishSpeciesSpec> = {
  tilapia: {
    id: 'tilapia',
    name: 'Cá Rô phi',
    fryCount: 400,
    fryPrice: 1_200_000,
    feedCostPerCycle: 120_000,
    harvestCycles: 10,
    kgPerFish: 0.8,
    basePricePerKg: 45_000,
  },
  carp: {
    id: 'carp',
    name: 'Cá Chép',
    fryCount: 350,
    fryPrice: 1_800_000,
    feedCostPerCycle: 160_000,
    harvestCycles: 14,
    kgPerFish: 1.2,
    basePricePerKg: 58_000,
  },
  giant_prawn: {
    id: 'giant_prawn',
    name: 'Tôm Càng Xanh',
    fryCount: 500,
    fryPrice: 2_400_000,
    feedCostPerCycle: 200_000,
    harvestCycles: 16,
    kgPerFish: 0.22,
    basePricePerKg: 250_000,
  },
  snakehead: {
    id: 'snakehead',
    name: 'Cá Lóc đồng',
    fryCount: 300,
    fryPrice: 2_800_000,
    feedCostPerCycle: 240_000,
    harvestCycles: 18,
    kgPerFish: 1.4,
    basePricePerKg: 88_000,
  },
  salmon: {
    id: 'salmon',
    name: 'Cá Hồi (Bếp Tây)',
    fryCount: 200,
    fryPrice: 4_500_000,
    feedCostPerCycle: 380_000,
    harvestCycles: 22,
    kgPerFish: 2.4,
    basePricePerKg: 165_000,
  },
};

export const COOP_MATERIALS: CoopMaterialSpec[] = [
  { key: 'mat_cement', name: 'Xi măng PCB40', requiredQty: 16, unit: 'bao', unitPriceVnd: 95_000 },
  { key: 'mat_brick', name: 'Gạch ống', requiredQty: 800, unit: 'viên', unitPriceVnd: 1_400 },
  { key: 'cat_song', name: 'Cát xây + tô + nền', requiredQty: 2, unit: 'm³', unitPriceVnd: 320_000 },
  { key: 'mat_stone', name: 'Đá 1×2', requiredQty: 2, unit: 'm³', unitPriceVnd: 380_000 },
  { key: 'mat_roof_sheet', name: 'Tôn lợp', requiredQty: 30, unit: 'm²', unitPriceVnd: 115_000 },
  { key: 'mat_wire_mesh', name: 'Lưới thép', requiredQty: 28, unit: 'm²', unitPriceVnd: 48_000 },
  { key: 'mat_steel_box', name: 'Thép hộp', requiredQty: 25, unit: 'cây', unitPriceVnd: 185_000 },
  { key: 'mat_rice_husk', name: 'Trấu lót nền', requiredQty: 2, unit: 'm³', unitPriceVnd: 90_000 },
];

export const CHICKEN_SPECIES: Record<ChickenFlockType, ChickenSpeciesSpec> = {
  layer_hen: {
    id: 'layer_hen',
    name: 'Gà đẻ trứng (Gà ta)',
    birdCount: 30,
    stockPrice: 450_000,
    feedCostPerCycle: 45_000,
    harvestCycles: 3,
    maxBatches: 20,
    yieldPerBatch: 28, // eggs per 3 cycles
    baseUnitPriceVnd: 4_500,
  },
  broiler_chicken: {
    id: 'broiler_chicken',
    name: 'Gà thịt thả vườn',
    birdCount: 40,
    stockPrice: 600_000,
    feedCostPerCycle: 60_000,
    harvestCycles: 14,
    maxBatches: 1,
    yieldPerBatch: 2.0, // kg per surviving bird
    baseUnitPriceVnd: 95_000,
  },
};

export const CHICKEN_MARKET_PRODUCTS = [
  { id: 'chicken_egg', name: 'Trứng gà ta', unit: 'quả', basePriceVnd: 4_500 },
  { id: 'chicken_meat', name: 'Thịt gà ta', unit: 'kg', basePriceVnd: 95_000 },
] as const;

export const DUCK_COOP_MATERIALS: DuckMaterialSpec[] = [
  // A. Phần nền và thoát nước
  { group: 'A', key: 'mat_cement', name: 'Xi măng PCB40 (nền)', requiredQty: 11, unit: 'bao', unitPriceVnd: 95_000 },
  { group: 'A', key: 'cat_song', name: 'Cát xây dựng', requiredQty: 1, unit: 'm³', unitPriceVnd: 320_000 },
  { group: 'A', key: 'mat_stone', name: 'Đá 1×2', requiredQty: 2, unit: 'm³', unitPriceVnd: 380_000 },
  { group: 'A', key: 'mat_crack_mesh', name: 'Lưới thép chống nứt', requiredQty: 20, unit: 'm²', unitPriceVnd: 35_000 },
  { group: 'A', key: 'mat_pvc_d90', name: 'Ống PVC thoát nước D90', requiredQty: 8, unit: 'm', unitPriceVnd: 65_000 },
  { group: 'A', key: 'mat_floor_drain', name: 'Phễu thu nước', requiredQty: 3, unit: 'cái', unitPriceVnd: 85_000 },
  { group: 'A', key: 'mat_trash_grate', name: 'Song chắn rác', requiredQty: 2, unit: 'cái', unitPriceVnd: 110_000 },
  // B. Phần tường và lưới
  { group: 'B', key: 'mat_brick', name: 'Gạch ống', requiredQty: 620, unit: 'viên', unitPriceVnd: 1_400 },
  { group: 'B', key: 'mat_mortar_cement', name: 'Xi măng xây tô', requiredQty: 5, unit: 'bao', unitPriceVnd: 92_000 },
  { group: 'B', key: 'mat_plaster_sand', name: 'Cát xây tô', requiredQty: 1, unit: 'm³', unitPriceVnd: 320_000 },
  { group: 'B', key: 'mat_b40_mesh', name: 'Lưới B40', requiredQty: 28, unit: 'm²', unitPriceVnd: 45_000 },
  { group: 'B', key: 'mat_door_steel', name: 'Thép hộp khung cửa', requiredQty: 3, unit: 'cây', unitPriceVnd: 170_000 },
  { group: 'B', key: 'mat_coop_door', name: 'Cửa chuồng', requiredQty: 1, unit: 'bộ', unitPriceVnd: 650_000 },
  // C. Phần mái và khung
  { group: 'C', key: 'mat_roof_sheet', name: 'Tôn lợp mái', requiredQty: 30, unit: 'm²', unitPriceVnd: 115_000 },
  { group: 'C', key: 'mat_steel_40x80', name: 'Thép hộp 40×80', requiredQty: 7, unit: 'cây', unitPriceVnd: 320_000 },
  { group: 'C', key: 'mat_steel_30x60', name: 'Thép hộp 30×60', requiredQty: 9, unit: 'cây', unitPriceVnd: 230_000 },
  { group: 'C', key: 'mat_steel_30x30', name: 'Thép hộp 30×30', requiredQty: 7, unit: 'cây', unitPriceVnd: 165_000 },
  { group: 'C', key: 'mat_roof_screw', name: 'Vít bắn tôn', requiredQty: 120, unit: 'chiếc', unitPriceVnd: 1_200 },
  { group: 'C', key: 'mat_anchor_bolt', name: 'Bản mã, bu lông', requiredQty: 1, unit: 'bộ', unitPriceVnd: 450_000 },
  // D. Thiết bị chăn nuôi
  { group: 'D', key: 'eq_feeder', name: 'Máng ăn', requiredQty: 4, unit: 'cái', unitPriceVnd: 120_000 },
  { group: 'D', key: 'eq_drinker', name: 'Máng uống', requiredQty: 4, unit: 'cái', unitPriceVnd: 135_000 },
  { group: 'D', key: 'eq_water_tank', name: 'Bồn chứa nước 1.000L', requiredQty: 1, unit: 'cái', unitPriceVnd: 1_850_000 },
  { group: 'D', key: 'eq_vent_fan', name: 'Quạt thông gió', requiredQty: 2, unit: 'cái', unitPriceVnd: 480_000 },
  { group: 'D', key: 'eq_light_bulb', name: 'Đèn chiếu sáng', requiredQty: 3, unit: 'bóng', unitPriceVnd: 85_000 },
  { group: 'D', key: 'mat_rice_husk', name: 'Trấu lót nền', requiredQty: 2, unit: 'm³', unitPriceVnd: 90_000 },
  { group: 'D', key: 'eq_rain_tarp', name: 'Bạt che mưa', requiredQty: 1, unit: 'bộ', unitPriceVnd: 520_000 },
];

export const DUCK_SPECIES: Record<DuckFlockType, DuckSpeciesSpec> = {
  layer_duck: {
    id: 'layer_duck',
    name: 'Vịt siêu trứng',
    birdCount: 30,
    stockPrice: 520_000,
    feedCostPerCycle: 55_000,
    harvestCycles: 3,
    maxBatches: 20,
    yieldPerBatch: 28,
    baseUnitPriceVnd: 5_500,
  },
  meat_duck: {
    id: 'meat_duck',
    name: 'Vịt thịt (Vịt xiêm)',
    birdCount: 40,
    stockPrice: 720_000,
    feedCostPerCycle: 75_000,
    harvestCycles: 15,
    maxBatches: 1,
    yieldPerBatch: 2.6,
    baseUnitPriceVnd: 90_000,
  },
};

export const DUCK_MARKET_PRODUCTS = [
  { id: 'duck_egg', name: 'Trứng vịt', unit: 'quả', basePriceVnd: 5_500 },
  { id: 'duck_meat', name: 'Thịt vịt xiêm', unit: 'kg', basePriceVnd: 90_000 },
] as const;

export const COW_BARN_MATERIALS: CowMaterialSpec[] = [
  { key: 'mat_cement', name: 'Xi măng PCB40', requiredQty: 110, unit: 'bao', unitPriceVnd: 95_000 },
  { key: 'cat_song', name: 'Cát xây dựng', requiredQty: 11, unit: 'm³', unitPriceVnd: 320_000 },
  { key: 'mat_stone', name: 'Đá 1×2', requiredQty: 10, unit: 'm³', unitPriceVnd: 380_000 },
  { key: 'mat_crushed_stone', name: 'Đá cấp phối làm nền', requiredQty: 9, unit: 'm³', unitPriceVnd: 290_000 },
  { key: 'mat_brick', name: 'Gạch xây', requiredQty: 1750, unit: 'viên', unitPriceVnd: 1_400 },
  { key: 'mat_rebar_kg', name: 'Thép xây dựng (móng, nền)', requiredQty: 600, unit: 'kg', unitPriceVnd: 20_000 },
  { key: 'mat_truss_steel_kg', name: 'Thép hộp làm khung mái', requiredQty: 1350, unit: 'kg', unitPriceVnd: 24_000 },
  { key: 'mat_roof_sheet', name: 'Tôn lợp mái', requiredQty: 110, unit: 'm²', unitPriceVnd: 115_000 },
  { key: 'mat_purlin_kg', name: 'Xà gồ mái', requiredQty: 275, unit: 'kg', unitPriceVnd: 23_000 },
  { key: 'mat_wall_mesh', name: 'Tôn hoặc lưới làm vách', requiredQty: 25, unit: 'm²', unitPriceVnd: 65_000 },
  { key: 'mat_pvc_d90', name: 'Ống PVC thoát nước', requiredQty: 35, unit: 'm', unitPriceVnd: 65_000 },
  { key: 'mat_barn_gate', name: 'Cửa, cổng chuồng', requiredQty: 2, unit: 'bộ', unitPriceVnd: 1_850_000 },
];

export const COW_SPECIES: Record<CowFlockType, CowSpeciesSpec> = {
  dairy_cow: {
    id: 'dairy_cow',
    name: 'Bò sữa Holstein',
    cowCount: 3,
    stockPrice: 8_500_000,
    feedCostPerCycle: 180_000,
    harvestCycles: 3,
    maxBatches: 25,
    yieldPerBatch: 45,
    baseUnitPriceVnd: 28_000,
  },
  beef_cattle: {
    id: 'beef_cattle',
    name: 'Bò thịt 3B vỗ béo',
    cowCount: 4,
    stockPrice: 12_000_000,
    feedCostPerCycle: 240_000,
    harvestCycles: 18,
    maxBatches: 1,
    yieldPerBatch: 55,
    baseUnitPriceVnd: 240_000,
  },
};

export const COW_CHEESE_MILK_KG = 10;

export const COW_CHEESE_RECIPES: Record<CowCheeseKind, CowCheeseRecipeSpec> = {
  cow_butter: {
    id: 'cow_butter',
    name: 'Bơ Sữa Bò',
    ageCycles: 1,
    milkInputKg: COW_CHEESE_MILK_KG,
    outputKg: 3.5,
    basePricePerKg: 115_000,
    desc: 'Ép nhanh 1 cycle: 10kg sữa -> 3.5kg Bơ Sữa Bò (~402.5k đ).',
  },
  mozzarella_cheese: {
    id: 'mozzarella_cheese',
    name: 'Phô Mai Mozzarella Tươi',
    ageCycles: 2,
    milkInputKg: COW_CHEESE_MILK_KG,
    outputKg: 5.0,
    basePricePerKg: 95_000,
    desc: 'Ủ 2 cycle: 10kg sữa -> 5.0kg Mozzarella kéo sợi (~475k đ).',
  },
  cheddar_cheese: {
    id: 'cheddar_cheese',
    name: 'Phô Mai Cheddar Ủ',
    ageCycles: 4,
    milkInputKg: COW_CHEESE_MILK_KG,
    outputKg: 3.5,
    basePricePerKg: 195_000,
    desc: 'Ủ 4 cycle: 10kg sữa -> 3.5kg Cheddar đậm vị (~682.5k đ).',
  },
  aged_cheese: {
    id: 'aged_cheese',
    name: 'Phô Mai Ủ Lâu Năm',
    ageCycles: 7,
    milkInputKg: COW_CHEESE_MILK_KG,
    outputKg: 2.5,
    basePricePerKg: 360_000,
    desc: 'Ủ 7 cycle: 10kg sữa -> 2.5kg Phô mai thượng hạng (~900k đ).',
  },
};

export const COW_MARKET_PRODUCTS = [
  { id: 'fresh_milk', name: 'Sữa bò tươi', unit: 'kg', basePriceVnd: 28_000 },
  { id: 'beef_meat', name: 'Thịt bò', unit: 'kg', basePriceVnd: 240_000 },
  { id: 'cow_butter', name: 'Bơ Sữa Bò', unit: 'kg', basePriceVnd: 115_000 },
  { id: 'mozzarella_cheese', name: 'Phô Mai Mozzarella Tươi', unit: 'kg', basePriceVnd: 95_000 },
  { id: 'cheddar_cheese', name: 'Phô Mai Cheddar Ủ', unit: 'kg', basePriceVnd: 195_000 },
  { id: 'aged_cheese', name: 'Phô Mai Ủ Lâu Năm', unit: 'kg', basePriceVnd: 360_000 },
] as const;

export const CROPS: Record<string, CropSpec> = {
  cabbage: {
    id: 'cabbage',
    name: 'Rau cải',
    zone: 'annual',
    harvestCycles: 25,
    seedCycles: 60,
    spacingCm: 10,
    packetSize: 2000,
    packetPrice: 60_000,
    largePacketPrice: 250_000,
    basePricePerKg: 18_000,
    kgPerPlant: 0.25,
    maxHarvests: 1,
  },
  green_bean: {
    id: 'green_bean',
    name: 'Đậu que',
    zone: 'annual',
    harvestCycles: 20,
    seedCycles: 50,
    spacingCm: 25,
    packetSize: 30,
    packetPrice: 45_000,
    largePacketPrice: 190_000,
    basePricePerKg: 32_000,
    kgPerPlant: 0.45,
    needsTrellis: true,
    maxHarvests: 4,
  },
  tomato: {
    id: 'tomato',
    name: 'Cà chua',
    zone: 'annual',
    harvestCycles: 30,
    seedCycles: 65,
    spacingCm: 40,
    packetSize: 50,
    packetPrice: 70_000,
    largePacketPrice: 300_000,
    basePricePerKg: 26_000,
    kgPerPlant: 0.85,
    needsTrellis: true,
    maxHarvests: 5,
  },
  water_spinach: {
    id: 'water_spinach',
    name: 'Rau muống',
    zone: 'wetland',
    harvestCycles: 14,
    seedCycles: 40,
    spacingCm: 15,
    packetSize: 500,
    packetPrice: 35_000,
    largePacketPrice: 150_000,
    basePricePerKg: 15_000,
    kgPerPlant: 0.18,
    maxHarvests: 6,
  },
  taro: {
    id: 'taro',
    name: 'Khoai môn',
    zone: 'wetland',
    harvestCycles: 35,
    seedCycles: null,
    spacingCm: 45,
    packetSize: 20,
    packetPrice: 95_000,
    largePacketPrice: 420_000,
    basePricePerKg: 38_000,
    kgPerPlant: 1.1,
    maxHarvests: 1,
  },
  mango: {
    id: 'mango',
    name: 'Xoài Cát (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 480_000,
    largePacketPrice: 2_100_000,
    basePricePerKg: 55_000,
    kgPerPlant: 18,
    maxHarvests: 999,
    isPerennial: true,
  },
  pomelo: {
    id: 'pomelo',
    name: 'Bưởi Da Xanh (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 560_000,
    largePacketPrice: 2_500_000,
    basePricePerKg: 48_000,
    kgPerPlant: 24,
    maxHarvests: 999,
    isPerennial: true,
  },
  lettuce: {
    id: 'lettuce',
    name: 'Xà lách',
    zone: 'annual',
    harvestCycles: 18,
    seedCycles: 45,
    spacingCm: 15,
    packetSize: 1000,
    packetPrice: 45_000,
    largePacketPrice: 190_000,
    basePricePerKg: 22_000,
    kgPerPlant: 0.3,
    maxHarvests: 1,
  },
  scallion: {
    id: 'scallion',
    name: 'Hành lá',
    zone: 'annual',
    harvestCycles: 15,
    seedCycles: 40,
    spacingCm: 10,
    packetSize: 1500,
    packetPrice: 50_000,
    largePacketPrice: 210_000,
    basePricePerKg: 24_000,
    kgPerPlant: 0.12,
    maxHarvests: 5,
  },
  carrot: {
    id: 'carrot',
    name: 'Cà rốt',
    zone: 'annual',
    harvestCycles: 32,
    seedCycles: 70,
    spacingCm: 12,
    packetSize: 1000,
    packetPrice: 65_000,
    largePacketPrice: 280_000,
    basePricePerKg: 20_000,
    kgPerPlant: 0.28,
    maxHarvests: 1,
  },
  cucumber: {
    id: 'cucumber',
    name: 'Dưa leo',
    zone: 'annual',
    harvestCycles: 22,
    seedCycles: 55,
    spacingCm: 35,
    packetSize: 40,
    packetPrice: 55_000,
    largePacketPrice: 230_000,
    basePricePerKg: 21_000,
    kgPerPlant: 1.1,
    needsTrellis: true,
    maxHarvests: 5,
  },
  bitter_melon: {
    id: 'bitter_melon',
    name: 'Khổ qua',
    zone: 'annual',
    harvestCycles: 28,
    seedCycles: 60,
    spacingCm: 40,
    packetSize: 30,
    packetPrice: 60_000,
    largePacketPrice: 250_000,
    basePricePerKg: 29_000,
    kgPerPlant: 0.95,
    needsTrellis: true,
    maxHarvests: 6,
  },
  chili: {
    id: 'chili',
    name: 'Ớt hiểm',
    zone: 'annual',
    harvestCycles: 35,
    seedCycles: 75,
    spacingCm: 35,
    packetSize: 80,
    packetPrice: 75_000,
    largePacketPrice: 320_000,
    basePricePerKg: 68_000,
    kgPerPlant: 0.35,
    maxHarvests: 8,
  },
  watermelon: {
    id: 'watermelon',
    name: 'Dưa hấu',
    zone: 'annual',
    harvestCycles: 42,
    seedCycles: 75,
    spacingCm: 50,
    packetSize: 25,
    packetPrice: 90_000,
    largePacketPrice: 390_000,
    basePricePerKg: 16_000,
    kgPerPlant: 3.5,
    maxHarvests: 1,
  },
  water_celery: {
    id: 'water_celery',
    name: 'Cần nước',
    zone: 'wetland',
    harvestCycles: 16,
    seedCycles: 42,
    spacingCm: 15,
    packetSize: 600,
    packetPrice: 40_000,
    largePacketPrice: 170_000,
    basePricePerKg: 19_000,
    kgPerPlant: 0.2,
    maxHarvests: 5,
  },
  lotus: {
    id: 'lotus',
    name: 'Sen lấy ngó/hạt',
    zone: 'wetland',
    harvestCycles: 40,
    seedCycles: 70,
    spacingCm: 50,
    packetSize: 20,
    packetPrice: 120_000,
    largePacketPrice: 520_000,
    basePricePerKg: 46_000,
    kgPerPlant: 1.3,
    maxHarvests: 1,
  },
  guava: {
    id: 'guava',
    name: 'Ổi Lê (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 320_000,
    largePacketPrice: 1_450_000,
    basePricePerKg: 30_000,
    kgPerPlant: 16,
    maxHarvests: 999,
    isPerennial: true,
  },
  rambutan: {
    id: 'rambutan',
    name: 'Chôm Chôm (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 680_000,
    largePacketPrice: 3_100_000,
    basePricePerKg: 44_000,
    kgPerPlant: 28,
    maxHarvests: 999,
    isPerennial: true,
  },
  durian: {
    id: 'durian',
    name: 'Sầu Riêng Ri6 (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 1_450_000,
    largePacketPrice: 6_800_000,
    basePricePerKg: 115_000,
    kgPerPlant: 32,
    maxHarvests: 999,
    isPerennial: true,
  },
  coriander: {
    id: 'coriander',
    name: 'Ngò rí',
    zone: 'annual',
    harvestCycles: 12,
    seedCycles: 32,
    spacingCm: 10,
    packetSize: 1200,
    packetPrice: 38_000,
    largePacketPrice: 165_000,
    basePricePerKg: 35_000,
    kgPerPlant: 0.09,
    maxHarvests: 1,
  },
  basil: {
    id: 'basil',
    name: 'Húng quế',
    zone: 'annual',
    harvestCycles: 14,
    seedCycles: 36,
    spacingCm: 15,
    packetSize: 800,
    packetPrice: 42_000,
    largePacketPrice: 180_000,
    basePricePerKg: 40_000,
    kgPerPlant: 0.14,
    maxHarvests: 6,
  },
  garlic: {
    id: 'garlic',
    name: 'Tỏi ta',
    zone: 'annual',
    harvestCycles: 34,
    seedCycles: null,
    spacingCm: 12,
    packetSize: 150,
    packetPrice: 110_000,
    largePacketPrice: 480_000,
    basePricePerKg: 65_000,
    kgPerPlant: 0.16,
    maxHarvests: 1,
  },
  sweet_corn: {
    id: 'sweet_corn',
    name: 'Bắp nếp',
    zone: 'annual',
    harvestCycles: 30,
    seedCycles: 58,
    spacingCm: 30,
    packetSize: 100,
    packetPrice: 68_000,
    largePacketPrice: 290_000,
    basePricePerKg: 22_000,
    kgPerPlant: 0.85,
    maxHarvests: 2,
  },
  sweet_potato: {
    id: 'sweet_potato',
    name: 'Khoai lang mật',
    zone: 'annual',
    harvestCycles: 38,
    seedCycles: null,
    spacingCm: 30,
    packetSize: 60,
    packetPrice: 85_000,
    largePacketPrice: 360_000,
    basePricePerKg: 24_000,
    kgPerPlant: 1.2,
    maxHarvests: 1,
  },
  strawberry: {
    id: 'strawberry',
    name: 'Dâu tây Đà Lạt',
    zone: 'annual',
    harvestCycles: 26,
    seedCycles: null,
    spacingCm: 25,
    packetSize: 40,
    packetPrice: 145_000,
    largePacketPrice: 620_000,
    basePricePerKg: 140_000,
    kgPerPlant: 0.35,
    maxHarvests: 6,
  },
  luffa: {
    id: 'luffa',
    name: 'Mướp hương',
    zone: 'annual',
    harvestCycles: 24,
    seedCycles: 56,
    spacingCm: 40,
    packetSize: 35,
    packetPrice: 52_000,
    largePacketPrice: 220_000,
    basePricePerKg: 24_000,
    kgPerPlant: 1.2,
    needsTrellis: true,
    maxHarvests: 6,
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Bí đỏ',
    zone: 'annual',
    harvestCycles: 36,
    seedCycles: 72,
    spacingCm: 50,
    packetSize: 25,
    packetPrice: 75_000,
    largePacketPrice: 320_000,
    basePricePerKg: 21_000,
    kgPerPlant: 2.8,
    needsTrellis: true,
    maxHarvests: 2,
  },
  passion_fruit: {
    id: 'passion_fruit',
    name: 'Chanh dây',
    zone: 'annual',
    harvestCycles: 32,
    seedCycles: 68,
    spacingCm: 45,
    packetSize: 30,
    packetPrice: 95_000,
    largePacketPrice: 410_000,
    basePricePerKg: 38_000,
    kgPerPlant: 1.5,
    needsTrellis: true,
    maxHarvests: 7,
  },
  water_lily: {
    id: 'water_lily',
    name: 'Bông súng',
    zone: 'wetland',
    harvestCycles: 20,
    seedCycles: null,
    spacingCm: 35,
    packetSize: 30,
    packetPrice: 65_000,
    largePacketPrice: 280_000,
    basePricePerKg: 34_000,
    kgPerPlant: 0.65,
    maxHarvests: 5,
  },
  water_chestnut: {
    id: 'water_chestnut',
    name: 'Củ ấu',
    zone: 'wetland',
    harvestCycles: 38,
    seedCycles: null,
    spacingCm: 40,
    packetSize: 25,
    packetPrice: 90_000,
    largePacketPrice: 390_000,
    basePricePerKg: 42_000,
    kgPerPlant: 1.0,
    maxHarvests: 1,
  },
  glutinous_rice: {
    id: 'glutinous_rice',
    name: 'Lúa nếp thơm',
    zone: 'wetland',
    harvestCycles: 42,
    seedCycles: 45,
    spacingCm: 15,
    packetSize: 800,
    packetPrice: 55_000,
    largePacketPrice: 235_000,
    basePricePerKg: 28_000,
    kgPerPlant: 0.25,
    maxHarvests: 1,
  },
  longan: {
    id: 'longan',
    name: 'Nhãn Xuồng (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 420_000,
    largePacketPrice: 1_900_000,
    basePricePerKg: 52_000,
    kgPerPlant: 22,
    maxHarvests: 999,
    isPerennial: true,
  },
  star_apple: {
    id: 'star_apple',
    name: 'Vú Sữa Lò Rèn (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 620_000,
    largePacketPrice: 2_800_000,
    basePricePerKg: 60_000,
    kgPerPlant: 24,
    maxHarvests: 999,
    isPerennial: true,
  },
  mangosteen: {
    id: 'mangosteen',
    name: 'Măng Cụt (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 980_000,
    largePacketPrice: 4_500_000,
    basePricePerKg: 88_000,
    kgPerPlant: 25,
    maxHarvests: 999,
    isPerennial: true,
  },
  rosemary: {
    id: 'rosemary',
    name: 'Hương thảo (Rosemary)',
    zone: 'annual',
    harvestCycles: 20,
    seedCycles: null,
    spacingCm: 20,
    packetSize: 120,
    packetPrice: 68_000,
    largePacketPrice: 290_000,
    basePricePerKg: 120_000,
    kgPerPlant: 0.15,
    maxHarvests: 8,
  },
  thyme: {
    id: 'thyme',
    name: 'Cỏ xạ hương (Thyme)',
    zone: 'annual',
    harvestCycles: 18,
    seedCycles: null,
    spacingCm: 15,
    packetSize: 300,
    packetPrice: 62_000,
    largePacketPrice: 265_000,
    basePricePerKg: 135_000,
    kgPerPlant: 0.1,
    maxHarvests: 8,
  },
  parsley: {
    id: 'parsley',
    name: 'Mùi tây (Parsley)',
    zone: 'annual',
    harvestCycles: 14,
    seedCycles: 36,
    spacingCm: 12,
    packetSize: 1000,
    packetPrice: 45_000,
    largePacketPrice: 195_000,
    basePricePerKg: 55_000,
    kgPerPlant: 0.14,
    maxHarvests: 4,
  },
  spinach: {
    id: 'spinach',
    name: 'Cải bó xôi (Spinach)',
    zone: 'annual',
    harvestCycles: 16,
    seedCycles: 42,
    spacingCm: 15,
    packetSize: 800,
    packetPrice: 48_000,
    largePacketPrice: 210_000,
    basePricePerKg: 48_000,
    kgPerPlant: 0.24,
    maxHarvests: 3,
  },
  broccoli: {
    id: 'broccoli',
    name: 'Bông cải xanh (Broccoli)',
    zone: 'annual',
    harvestCycles: 28,
    seedCycles: 60,
    spacingCm: 35,
    packetSize: 150,
    packetPrice: 72_000,
    largePacketPrice: 310_000,
    basePricePerKg: 44_000,
    kgPerPlant: 0.65,
    maxHarvests: 1,
  },
  beetroot: {
    id: 'beetroot',
    name: 'Củ dền đỏ (Beetroot)',
    zone: 'annual',
    harvestCycles: 30,
    seedCycles: 64,
    spacingCm: 15,
    packetSize: 400,
    packetPrice: 58_000,
    largePacketPrice: 250_000,
    basePricePerKg: 36_000,
    kgPerPlant: 0.38,
    maxHarvests: 1,
  },
  baby_potato: {
    id: 'baby_potato',
    name: 'Khoai tây bi (Baby Potato)',
    zone: 'annual',
    harvestCycles: 32,
    seedCycles: null,
    spacingCm: 25,
    packetSize: 80,
    packetPrice: 88_000,
    largePacketPrice: 380_000,
    basePricePerKg: 32_000,
    kgPerPlant: 1.1,
    maxHarvests: 1,
  },
  asparagus: {
    id: 'asparagus',
    name: 'Măng tây xanh (Asparagus)',
    zone: 'annual',
    harvestCycles: 36,
    seedCycles: null,
    spacingCm: 25,
    packetSize: 50,
    packetPrice: 150_000,
    largePacketPrice: 650_000,
    basePricePerKg: 145_000,
    kgPerPlant: 0.42,
    maxHarvests: 6,
  },
  zucchini: {
    id: 'zucchini',
    name: 'Bí ngòi xanh (Zucchini)',
    zone: 'annual',
    harvestCycles: 22,
    seedCycles: 54,
    spacingCm: 45,
    packetSize: 30,
    packetPrice: 76_000,
    largePacketPrice: 325_000,
    basePricePerKg: 42_000,
    kgPerPlant: 1.4,
    needsTrellis: true,
    maxHarvests: 6,
  },
  wine_grape: {
    id: 'wine_grape',
    name: 'Nho làm vang (Wine Grape)',
    zone: 'annual',
    harvestCycles: 38,
    seedCycles: null,
    spacingCm: 50,
    packetSize: 20,
    packetPrice: 180_000,
    largePacketPrice: 780_000,
    basePricePerKg: 110_000,
    kgPerPlant: 1.6,
    needsTrellis: true,
    maxHarvests: 8,
  },
  watercress: {
    id: 'watercress',
    name: 'Cải xoong (Watercress)',
    zone: 'wetland',
    harvestCycles: 14,
    seedCycles: null,
    spacingCm: 12,
    packetSize: 900,
    packetPrice: 46_000,
    largePacketPrice: 195_000,
    basePricePerKg: 52_000,
    kgPerPlant: 0.18,
    maxHarvests: 6,
  },
  lemon: {
    id: 'lemon',
    name: 'Chanh vàng Tây (Lâu năm)',
    zone: 'perennial',
    harvestCycles: 10,
    seedCycles: null,
    spacingCm: 400,
    packetSize: 1,
    packetPrice: 540_000,
    largePacketPrice: 2_450_000,
    basePricePerKg: 68_000,
    kgPerPlant: 20,
    maxHarvests: 999,
    isPerennial: true,
  },
};

/**
 * @brief Computes how many plants fit in a 2m x 5m (10m²) plot based on spacing in cm.
 * @param spacingCm Plant-to-plant spacing in centimeters.
 * @return Integer plant capacity per plot.
 */
export function computePlotPlantCapacity(spacingCm: number): number {
  const step = Math.max(5, spacingCm);
  return Math.max(1, Math.floor(200 / step) * Math.floor(500 / step));
}

/**
 * @brief Computes the harvest sell price per kg for a plot, applying appearance quality and the permanent -10% pest-bite penalty on non-perennial crops.
 * @param spec Crop specification from CROPS.
 * @param plot Plot appearance percentage and pest-bite history.
 * @param forSeeds Whether harvesting overripe crops for seeds (1/10 base price).
 * @return Unit sell price in VND per kg.
 */
export function computeHarvestUnitPrice(
  spec: CropSpec,
  plot: Pick<GardenPlot, 'appearancePct' | 'wasPestBitten'>,
  forSeeds = false,
): number {
  if (forSeeds) {
    return Math.round(spec.basePricePerKg / 10);
  }
  const baseQualityPrice = Math.round(spec.basePricePerKg * (plot.appearancePct / 100));
  if (!spec.isPerennial && plot.wasPestBitten) {
    return Math.round(baseQualityPrice * 0.9);
  }
  return baseQualityPrice;
}

/**
 * @brief Resolves the Vietnamese primary harvest yield category for a crop based on crop type and id.
 * @param spec Crop specification from CROPS or D1.
 * @return Short harvest category label (e.g. 'Thu rau', 'Thu củ', 'Thu quả').
 */
export function getCropPrimaryYieldLabel(spec: CropSpec): string {
  if (spec.isPerennial) return 'Thu quả';
  if (spec.id === 'lotus') return 'Thu ngó/hạt sen';
  if (spec.id === 'carrot' || spec.id === 'taro') return 'Thu củ';
  if (
    spec.id === 'cabbage' ||
    spec.id === 'water_spinach' ||
    spec.id === 'lettuce' ||
    spec.id === 'scallion' ||
    spec.id === 'water_celery'
  ) {
    return 'Thu rau';
  }
  if (
    spec.id === 'green_bean' ||
    spec.id === 'tomato' ||
    spec.id === 'cucumber' ||
    spec.id === 'bitter_melon' ||
    spec.id === 'chili' ||
    spec.id === 'watermelon'
  ) {
    return 'Thu quả';
  }
  return 'Thu nông sản';
}

/**
 * @brief Builds ordered harvest stage milestones describing what each crop yields at each stage.
 * @param spec Crop specification from CROPS or D1.
 * @return Array of stage milestones for display in crop info cards.
 */
export function getCropStageMilestones(spec: CropSpec): CropStageMilestone[] {
  if (spec.isPerennial) {
    return [
      { stageLabel: `Mỗi ${spec.harvestCycles} cycle`, yieldLabel: 'Thu quả (lặp lại)', requiredStage: null },
      { stageLabel: 'Mỗi 5 cycle', yieldLabel: 'Tăng +1 Stage (tối đa 100)', requiredStage: null },
    ];
  }

  const primaryLabel = getCropPrimaryYieldLabel(spec);
  const milestones: CropStageMilestone[] = [
    {
      stageLabel: `${spec.harvestCycles} cycle`,
      yieldLabel: spec.maxHarvests > 1 ? `${primaryLabel} (${spec.maxHarvests} lứa)` : primaryLabel,
      requiredStage: spec.harvestCycles,
    },
  ];

  if (spec.seedCycles !== null) {
    milestones.push({
      stageLabel: `${spec.seedCycles} cycle`,
      yieldLabel: `Thu hạt (~${getSeedsPerPlant(spec).toLocaleString('en-US')} hạt/cây, bán thân 1/10 giá)`,
      requiredStage: spec.seedCycles,
    });
  }

  return milestones;
}

/**
 * @brief Formats a concise one-line stage harvest summary for compact cards and seed shop rows.
 * @param spec Crop specification from CROPS or D1.
 * @return Formatted Vietnamese stage summary (e.g. '25 cycle: Thu rau · 60 cycle: Thu hạt').
 */
export function formatCropHarvestStages(spec: CropSpec): string {
  if (spec.isPerennial) {
    return `Mỗi ${spec.harvestCycles} cycle: Thu quả · Mỗi 5 cycle: +1 Stage (max 100)`;
  }
  const primaryLabel = getCropPrimaryYieldLabel(spec);
  const base = `${spec.harvestCycles} cycle: ${primaryLabel}${spec.maxHarvests > 1 ? ` (${spec.maxHarvests} lứa)` : ''}`;
  return spec.seedCycles !== null ? `${base} · ${spec.seedCycles} cycle: Thu hạt` : base;
}

/** Realistic seed count produced by a single mature seed-bearing plant per crop ID. */
export const SEEDS_PER_PLANT: Record<string, number> = {
  cabbage: 1200,
  carrot: 1000,
  lettuce: 800,
  scallion: 600,
  water_celery: 500,
  water_spinach: 350,
  chili: 300,
  tomato: 250,
  watermelon: 200,
  cucumber: 180,
  bitter_melon: 60,
  green_bean: 45,
  lotus: 35,
  coriander: 700,
  basil: 500,
  sweet_corn: 220,
  luffa: 80,
  pumpkin: 120,
  passion_fruit: 150,
  glutinous_rice: 450,
  parsley: 650,
  spinach: 550,
  broccoli: 300,
  beetroot: 350,
  zucchini: 90,
};

/**
 * @brief Resolves the surviving plant count on a plot (1 for perennial trees).
 * @param spec Crop specification from CROPS or D1.
 * @param plot Plot plantCount and densityPct values.
 * @return Integer surviving plant count for the plot.
 */
export function getPlotPlantCount(
  spec: CropSpec,
  plot: Pick<GardenPlot, 'plantCount' | 'densityPct'>,
): number {
  if (spec.isPerennial) return 1;
  if (plot.plantCount > 0) return plot.plantCount;
  return Math.max(1, Math.round((computePlotPlantCapacity(spec.spacingCm) * plot.densityPct) / 100));
}

/**
 * @brief Returns the realistic average seeds produced per plant when harvested for seeds.
 * @param spec Crop specification from CROPS or D1.
 * @return Seeds yielded per surviving plant (0 when seed harvest is unsupported).
 */
export function getSeedsPerPlant(spec: CropSpec): number {
  if (spec.isPerennial || spec.seedCycles === null) return 0;
  return SEEDS_PER_PLANT[spec.id] ?? Math.max(50, Math.round(spec.packetSize * 0.5));
}

/**
 * @brief Estimates total harvestable produce weight in kilograms for a plot.
 * @param spec Crop specification from CROPS or D1.
 * @param plot Plot stage, fertility, density, plantCount, and harvestCount fields.
 * @return Estimated harvest weight in kg rounded to 1 decimal place.
 */
export function estimateHarvestWeightKg(
  spec: CropSpec,
  plot: Pick<GardenPlot, 'stage' | 'fertility' | 'densityPct' | 'plantCount' | 'harvestCount'> & {
    attachments?: AttachmentKind[];
  },
): number {
  const beeMult = plot.attachments?.includes('bee_box') ? 1.2 : 1;
  if (spec.isPerennial) {
    return Math.round(spec.kgPerPlant * (0.7 + plot.stage * 0.01) * plot.fertility * beeMult * 10) / 10;
  }
  const plants = getPlotPlantCount(spec, plot);
  const decayFactor = Math.max(0.45, 1 - plot.harvestCount * 0.15);
  return Math.round(plants * spec.kgPerPlant * plot.fertility * decayFactor * beeMult * 10) / 10;
}

/**
 * @brief Estimates total seeds harvested from all surviving plants on a plot at seed stage.
 * @param spec Crop specification from CROPS or D1.
 * @param plot Plot plantCount, densityPct, fertility, and optional attachments fields.
 * @return Total seed count (0 when crop does not support seed harvesting).
 */
export function estimateSeedHarvestCount(
  spec: CropSpec,
  plot: Pick<GardenPlot, 'plantCount' | 'densityPct' | 'fertility'> & {
    attachments?: AttachmentKind[];
  },
): number {
  if (spec.isPerennial || spec.seedCycles === null) return 0;
  const beeSeedMult = plot.attachments?.includes('bee_box') ? 1.3 : 1;
  return Math.max(1, Math.round(getPlotPlantCount(spec, plot) * getSeedsPerPlant(spec) * plot.fertility * beeSeedMult));
}

/**
 * @brief Computes effective per-cycle growth step for annual/wetland crops factoring season, weather, fertilizer, and plot attachments.
 * @param plot Target GardenPlot with attachments and topFertilized flags.
 * @param season Current world season ('rainy' | 'dry').
 * @param weather Current cycle weather event (defaults to 'sunny').
 * @return Numeric stage growth increment per watered cycle.
 */
export function estimatePlotCycleSpeed(
  plot: Pick<GardenPlot, 'attachments' | 'topFertilized'>,
  season: SeasonKind,
  weather: WeatherEvent = 'sunny',
): number {
  let step = 1;
  if (weather === 'rain') step += 1;
  if (season === 'rainy') step *= 1.25;
  if (season === 'dry' && !plot.attachments.includes('greenhouse')) step *= 0.9;
  if (plot.attachments.includes('net')) step *= 1.1;
  if (plot.attachments.includes('grow_light')) step *= 1.2;
  if (plot.topFertilized) {
    step *= plot.attachments.includes('drip_line') ? 1.25 : 1.15;
  }
  return step;
}

export interface SoilSensorTelemetry {
  /** Effective stage progression per cycle under current season & attachments. */
  growthPerCycle: number;
  /** Estimated cycles remaining to reach produce harvest (0 when already mature). */
  cyclesToHarvest: number;
  /** Estimated cycles remaining to reach seed harvest (null when crop has no seed stage). */
  cyclesToSeed: number | null;
  /** Estimated harvest sale revenue in VND using live Market multiplier. */
  estimatedValueVnd: number;
}

/**
 * @brief Computes IoT Soil Sensor forecast metrics (growth speed, ETA cycles, live VND value) for a planted plot.
 * @param plot Planted GardenPlot equipped with soil_sensor.
 * @param spec CropSpec of the planted crop.
 * @param season Current Garden season.
 * @param marketMult Live market price multiplier (defaults to 1).
 * @return SoilSensorTelemetry summary object.
 */
export function computeSoilSensorTelemetry(
  plot: GardenPlot,
  spec: CropSpec,
  season: SeasonKind,
  marketMult = 1,
): SoilSensorTelemetry {
  const estKg = estimateHarvestWeightKg(spec, plot);
  const unitPrice = computeHarvestUnitPrice(spec, plot, false);
  const estimatedValueVnd = Math.round(estKg * unitPrice * marketMult);

  if (spec.isPerennial) {
    const fruitStep = plot.attachments.includes('grow_light') ? 1.5 : 1;
    const cyclesToHarvest = plot.hasFruit ? 0 : Math.max(1, Math.ceil((10 - plot.fruitTimer) / fruitStep));
    return {
      growthPerCycle: fruitStep,
      cyclesToHarvest,
      cyclesToSeed: null,
      estimatedValueVnd,
    };
  }

  const growthPerCycle = Math.round(estimatePlotCycleSpeed(plot, season, 'sunny') * 100) / 100;
  const cyclesToHarvest =
    plot.stage >= spec.harvestCycles
      ? 0
      : Math.max(1, Math.ceil((spec.harvestCycles - plot.stage) / Math.max(0.1, growthPerCycle)));
  const cyclesToSeed =
    spec.seedCycles === null
      ? null
      : plot.stage >= spec.seedCycles
        ? 0
        : Math.max(1, Math.ceil((spec.seedCycles - plot.stage) / Math.max(0.1, growthPerCycle)));

  return {
    growthPerCycle,
    cyclesToHarvest,
    cyclesToSeed,
    estimatedValueVnd,
  };
}

/**
 * @brief Crafts 1 Mulch plot attachment from 1 Rice Husk Bedding unit (mat_rice_husk) in inventory.
 * @param state Current GardenState.
 * @return Updated GardenState with decremented mat_rice_husk and +1 mulch, or logged message if insufficient.
 */
export function craftMulchFromRiceHusk(state: GardenState): GardenState {
  const huskQty = state.inventory.mat_rice_husk ?? 0;
  if (huskQty < 1) {
    return {
      ...state,
      logs: ['Không đủ Trấu lót nền (cần 1 m³) để ép Màng phủ rơm rạ!', ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    inventory: {
      ...state.inventory,
      mat_rice_husk: huskQty - 1,
      mulch: (state.inventory.mulch ?? 0) + 1,
    },
    logs: ['Đã tận dụng 1 Trấu lót nền chế tạo +1 Màng phủ rơm rạ (0 đ).', ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Creates a fresh starter GardenPlot with slight natural soil fertility variation.
 * @param zone Plot zone category.
 * @param index 1-based plot index within the zone.
 * @return Initialized GardenPlot.
 */
export function createEmptyPlot(zone: PlotZone, index: number): GardenPlot {
  const fertility = Math.round((0.9 + ((index * 17) % 30) / 100) * 100) / 100;
  return {
    id: `${zone}-${index}`,
    zone,
    index,
    tilled: false,
    baseFertilized: false,
    topFertilized: false,
    usedTray: false,
    cropId: null,
    stage: 0,
    dryCycles: 0,
    wateredThisCycle: false,
    densityPct: 100,
    plantCount: 0,
    fruitCount: 0,
    appearancePct: 100,
    fertility,
    hasPest: false,
    wasPestBitten: false,
    harvestCount: 0,
    fruitTimer: 0,
    hasFruit: false,
    attachments: [],
  };
}

/**
 * @brief Clears crop and seasonal soil-prep state from a plot after harvest or crop death while preserving installed attachments and soil fertility.
 * @param plot Existing GardenPlot to clear.
 * @return Reset GardenPlot with `attachments` and `fertility` preserved.
 */
export function clearCropFromPlot(plot: GardenPlot): GardenPlot {
  return {
    ...createEmptyPlot(plot.zone, plot.index),
    id: plot.id,
    fertility: plot.fertility,
    attachments: [...plot.attachments],
    workerCropId: plot.workerCropId,
    workerHarvestMode: plot.workerHarvestMode,
  };
}

/**
 * @brief Computes the price to unlock the next plot in an expandable zone (450,000 VND base, doubling for each subsequent expansion).
 * @param unlockedCount Current number of unlocked plots in the target zone.
 * @param zone Expandable plot zone ('annual' starts at 10, 'perennial' starts at 4, 'wetland' starts at 3).
 * @return Price in VND to unlock the next plot.
 */
export function computeExpandPlotPrice(
  unlockedCount: number,
  zone: PlotZone = 'annual',
): number {
  const initialCount =
    zone === 'perennial'
      ? INITIAL_PERENNIAL_PLOTS
      : zone === 'wetland'
        ? INITIAL_WETLAND_PLOTS
        : INITIAL_ANNUAL_PLOTS;
  const expansionsDone = Math.max(0, unlockedCount - initialCount);
  return SHOP_PRICES.expandPlot * Math.pow(2, expansionsDone);
}

/**
 * @brief Creates the default locked FishPondState.
 * @return Initialized locked FishPondState.
 */
export function createInitialFishPondState(): FishPondState {
  return {
    status: 'locked',
    cyclesRemaining: 0,
    totalCycles: 0,
    waterQualityPct: 100,
    needsSeasonTreatment: false,
    lastTreatedSeasonIndex: 0,
    cages: Array.from({ length: INITIAL_FISH_CAGES }, (_, i) => createEmptyFishCage(i + 1)),
  };
}

/**
 * @brief Creates an empty fish cage slot for the Fish Pond.
 * @param index 1-based cage index.
 * @return Initialized empty FishCageState.
 */
export function createEmptyFishCage(index: number): FishCageState {
  return {
    id: `cage-${index}`,
    index,
    speciesId: null,
    stockCount: 0,
    stage: 0,
    fedThisCycle: false,
    hungryCycles: 0,
  };
}

/**
 * @brief Resolves the Fish Pond's cages array with backward-compatible 3-cage initialization.
 * @param pond FishPondState object.
 * @return Array of FishCageState.
 */
export function getFishPondCages(pond: FishPondState): FishCageState[] {
  if (pond.cages && pond.cages.length > 0) {
    return pond.cages;
  }
  return Array.from({ length: INITIAL_FISH_CAGES }, (_, i) => createEmptyFishCage(i + 1));
}

/**
 * @brief Computes the VND cost to expand the Fish Pond by 1 additional cage (starts at 2.5M, +1.5M per cage).
 * @param currentCount Current number of cages in the pond.
 * @return Expansion price in VND.
 */
export function computeExpandFishCagePrice(currentCount: number): number {
  const extraCount = Math.max(0, currentCount - INITIAL_FISH_CAGES);
  return FISH_CAGE_EXPAND_BASE_PRICE + extraCount * 1_500_000;
}

/**
 * @brief Computes expected ROI for raising a fish species in one pond cage.
 * @param spec FishSpeciesSpec definition.
 * @param marketMultipliers Optional live Market price multipliers.
 * @return Numeric ROI ratio.
 */
export function computeFishCageRoi(
  spec: FishSpeciesSpec,
  marketMultipliers?: Record<string, number>,
): number {
  const totalCost = spec.fryPrice + spec.feedCostPerCycle * spec.harvestCycles;
  const mult = marketMultipliers?.[spec.id] ?? 1;
  const revenue = spec.fryCount * spec.kgPerFish * spec.basePricePerKg * mult;
  return (revenue - totalCost) / Math.max(1, totalCost);
}

/**
 * @brief Selects the highest-ROI fish species given current Market multipliers.
 * @param marketMultipliers Optional live Market price multipliers.
 * @return Best FishSpeciesSpec.
 */
export function selectBestRoiFishSpecies(marketMultipliers?: Record<string, number>): FishSpeciesSpec {
  const list = Object.values(FISH_SPECIES);
  list.sort((a, b) => computeFishCageRoi(b, marketMultipliers) - computeFishCageRoi(a, marketMultipliers));
  return list[0];
}

/**
 * @brief Expands a ready Fish Pond by +1 cage up to MAX_FISH_CAGES (12).
 * @param state Current GardenState.
 * @return Updated GardenState with the new cage unlocked.
 */
export function expandFishPondCage(state: GardenState): GardenState {
  const pond = getFishPondState(state);
  if (pond.status !== 'ready') return state;
  const cages = getFishPondCages(pond);
  if (cages.length >= MAX_FISH_CAGES) return state;
  const cost = computeExpandFishCagePrice(cages.length);
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền mở thêm lồng cá (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  const nextIndex = cages.length + 1;
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    fishPond: {
      ...pond,
      cages: [...cages, createEmptyFishCage(nextIndex)],
    },
    logs: [`Đã mở rộng thêm Lồng cá #${nextIndex} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Stocks an empty Fish Pond cage with fingerlings of the chosen species.
 * @param state Current GardenState.
 * @param cageId Target cage ID.
 * @param speciesId Target FishSpeciesSpec ID.
 * @return Updated GardenState with stocked cage and deducted balance.
 */
export function stockFishCage(state: GardenState, cageId: string, speciesId: string): GardenState {
  const pond = getFishPondState(state);
  if (pond.status !== 'ready') return state;
  const spec = FISH_SPECIES[speciesId];
  if (!spec) return state;
  const cages = getFishPondCages(pond);
  const target = cages.find((c) => c.id === cageId);
  if (!target || target.speciesId !== null) return state;
  if (state.balanceVnd < spec.fryPrice) {
    return {
      ...state,
      logs: [`Không đủ tiền mua giống ${spec.name} (cần ${spec.fryPrice.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - spec.fryPrice,
    fishPond: {
      ...pond,
      cages: cages.map((c) =>
        c.id === cageId
          ? {
              ...c,
              speciesId: spec.id,
              stockCount: spec.fryCount,
              stage: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            }
          : c,
      ),
    },
    logs: [
      `Đã thả ${spec.fryCount} con giống ${spec.name} vào Lồng #${target.index} (-${spec.fryPrice.toLocaleString('en-US')} đ).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Feeds a stocked Fish Pond cage for the current cycle.
 * @param state Current GardenState.
 * @param cageId Target cage ID.
 * @return Updated GardenState with fed status and deducted feed cost.
 */
export function feedFishCage(state: GardenState, cageId: string): GardenState {
  const pond = getFishPondState(state);
  if (pond.status !== 'ready') return state;
  const cages = getFishPondCages(pond);
  const target = cages.find((c) => c.id === cageId);
  if (!target || !target.speciesId || target.fedThisCycle) return state;
  const spec = FISH_SPECIES[target.speciesId];
  if (!spec) return state;
  if (state.balanceVnd < spec.feedCostPerCycle) {
    return {
      ...state,
      logs: [
        `Không đủ tiền mua thức ăn cho Lồng #${target.index} (${spec.feedCostPerCycle.toLocaleString('en-US')} đ).`,
        ...state.logs,
      ].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - spec.feedCostPerCycle,
    fishPond: {
      ...pond,
      cages: cages.map((c) => (c.id === cageId ? { ...c, fedThisCycle: true, hungryCycles: 0 } : c)),
    },
    logs: [
      `Đã cho Lồng #${target.index} (${spec.name}) ăn (-${spec.feedCostPerCycle.toLocaleString('en-US')} đ).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Harvests a mature Fish Pond cage into the Shipping Bin, factoring in water quality.
 * @param state Current GardenState.
 * @param cageId Target cage ID.
 * @return Updated GardenState with harvested fish in shippingBin and reset cage.
 */
export function harvestFishCage(state: GardenState, cageId: string): GardenState {
  const pond = getFishPondState(state);
  if (pond.status !== 'ready') return state;
  const cages = getFishPondCages(pond);
  const target = cages.find((c) => c.id === cageId);
  if (!target || !target.speciesId) return state;
  const spec = FISH_SPECIES[target.speciesId];
  if (!spec || target.stage < spec.harvestCycles) return state;

  const qualityFactor = pond.waterQualityPct >= 80 ? 1 : pond.waterQualityPct >= 50 ? 0.85 : 0.7;
  const weightKg = Math.round(target.stockCount * spec.kgPerFish * qualityFactor * 10) / 10;
  const item: HarvestItem = {
    id: `fish-${Date.now()}-${target.id}`,
    cropId: spec.id,
    name: spec.name,
    weightKg,
    appearancePct: Math.round(pond.waterQualityPct),
    isOverripe: false,
    unitPriceVnd: spec.basePricePerKg,
  };

  return {
    ...state,
    shippingBin: [...state.shippingBin, item],
    fishPond: {
      ...pond,
      cages: cages.map((c) => (c.id === cageId ? createEmptyFishCage(c.index) : c)),
    },
    logs: [
      `Thu hoạch Lồng #${target.index}: ${weightKg}kg ${spec.name} (Nước ${pond.waterQualityPct}%) vào Shipping Bin!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Safely resolves FishPondState from a GardenState (backward compatible with legacy saves).
 * @param state Partial GardenState containing optional fishPond.
 * @return Validated FishPondState.
 */
export function getFishPondState(state: Pick<GardenState, 'fishPond'>): FishPondState {
  return state.fishPond ?? createInitialFishPondState();
}

/**
 * @brief Creates an empty Chicken Coop flock slot.
 * @param index 1-based slot index.
 * @return Initialized empty ChickenFlockSlot.
 */
export function createEmptyChickenSlot(index: number): ChickenFlockSlot {
  return {
    id: `coop-${index}`,
    index,
    flockType: null,
    birdCount: 0,
    stage: 0,
    batchesDone: 0,
    fedThisCycle: false,
    hungryCycles: 0,
  };
}

/**
 * @brief Creates the default locked ChickenCoopState with 3 initial slots and idle incubator.
 * @return Initialized locked ChickenCoopState.
 */
export function createInitialChickenCoopState(): ChickenCoopState {
  return {
    status: 'locked',
    cyclesRemaining: 0,
    totalCycles: 0,
    cleanlinessPct: 100,
    needsBedding: false,
    lastBeddingSeasonIndex: 0,
    slots: Array.from({ length: INITIAL_COOP_SLOTS }, (_, i) => createEmptyChickenSlot(i + 1)),
    incubator: {
      active: false,
      cyclesRemaining: 0,
      totalCycles: COOP_INCUBATE_CYCLES,
      eggsUsed: 0,
    },
  };
}

/**
 * @brief Safely resolves ChickenCoopState from a GardenState (backward compatible with legacy saves).
 * @param state Partial GardenState containing optional chickenCoop.
 * @return Normalized ChickenCoopState.
 */
export function getChickenCoopState(state: Pick<GardenState, 'chickenCoop'>): ChickenCoopState {
  const raw = state.chickenCoop;
  if (!raw) return createInitialChickenCoopState();
  return {
    ...raw,
    slots: raw.slots && raw.slots.length > 0
      ? raw.slots
      : Array.from({ length: INITIAL_COOP_SLOTS }, (_, i) => createEmptyChickenSlot(i + 1)),
    incubator: raw.incubator ?? {
      active: false,
      cyclesRemaining: 0,
      totalCycles: COOP_INCUBATE_CYCLES,
      eggsUsed: 0,
    },
  };
}

/**
 * @brief Returns the Chicken Coop slots list.
 * @param coop ChickenCoopState object.
 * @return Array of ChickenFlockSlot.
 */
export function getCoopSlots(coop: ChickenCoopState): ChickenFlockSlot[] {
  if (coop.slots && coop.slots.length > 0) return coop.slots;
  return Array.from({ length: INITIAL_COOP_SLOTS }, (_, i) => createEmptyChickenSlot(i + 1));
}

/**
 * @brief Computes the VND cost to expand the Chicken Coop by +1 slot (starts at 1.5M, +1M per extra slot).
 * @param currentCount Current slot count.
 * @return Expansion price in VND.
 */
export function computeExpandCoopSlotPrice(currentCount: number): number {
  const extra = Math.max(0, currentCount - INITIAL_COOP_SLOTS);
  return COOP_SLOT_EXPAND_BASE_PRICE + extra * 1_000_000;
}

/**
 * @brief Resolves how much of a Coop material the player owns (checking both inventory and World bag sand).
 * @param state Current GardenState.
 * @param key Material inventory key.
 * @return Owned quantity.
 */
export function getOwnedCoopMaterialQty(state: GardenState, key: string): number {
  const invQty = state.inventory[key] ?? 0;
  if (key !== 'cat_song') return invQty;
  const worldSand = (state.worldExploration?.bag ?? [])
    .filter((b) => b.itemId === 'cat_song')
    .reduce((sum, b) => sum + b.qty, 0);
  return invQty + worldSand;
}

/**
 * @brief Computes total VND needed to buy all missing Chicken Coop construction materials.
 * @param state Current GardenState.
 * @return Total VND cost for missing materials.
 */
export function computeMissingCoopMaterialsCost(state: GardenState): number {
  return COOP_MATERIALS.reduce((sum, mat) => {
    const owned = getOwnedCoopMaterialQty(state, mat.key);
    const missing = Math.max(0, mat.requiredQty - owned);
    return sum + missing * mat.unitPriceVnd;
  }, 0);
}

/**
 * @brief Purchases all missing Chicken Coop materials from Town into inventory.
 * @param state Current GardenState.
 * @return Updated GardenState with materials stocked and VND deducted.
 */
export function buyMissingCoopMaterials(state: GardenState): GardenState {
  const cost = computeMissingCoopMaterialsCost(state);
  if (cost <= 0) return state;
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền mua đủ vật liệu Chuồng gà (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  const nextInv = { ...state.inventory };
  for (const mat of COOP_MATERIALS) {
    const owned = getOwnedCoopMaterialQty(state, mat.key);
    const missing = Math.max(0, mat.requiredQty - owned);
    if (missing > 0) {
      nextInv[mat.key] = (nextInv[mat.key] ?? 0) + missing;
    }
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    inventory: nextInv,
    logs: [`Đã mua đủ toàn bộ vật liệu xây Chuồng gà (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Starts Chicken Coop construction (8 cycles) after consuming required BOM materials and 6.5M labor/foundation cost.
 * @param state Current GardenState.
 * @return Updated GardenState in 'building' status, or unchanged with log if requirements are unmet.
 */
export function startChickenCoopConstruction(state: GardenState): GardenState {
  const coop = getChickenCoopState(state);
  if (coop.status !== 'locked') return state;

  for (const mat of COOP_MATERIALS) {
    if (getOwnedCoopMaterialQty(state, mat.key) < mat.requiredQty) {
      return {
        ...state,
        logs: [`Chưa đủ ${mat.name} (cần ${mat.requiredQty} ${mat.unit}) để khởi công Chuồng gà.`, ...state.logs].slice(0, 30),
      };
    }
  }
  if (state.balanceVnd < COOP_LABOR_AND_EXTRAS_COST) {
    return {
      ...state,
      logs: [
        `Không đủ ${COOP_LABOR_AND_EXTRAS_COST.toLocaleString('en-US')} đ chi phí móng, rào sân, điện nước & nhân công.`,
        ...state.logs,
      ].slice(0, 30),
    };
  }

  const nextInv = { ...state.inventory };
  let nextWorld = state.worldExploration ? { ...state.worldExploration, bag: [...state.worldExploration.bag] } : undefined;
  for (const mat of COOP_MATERIALS) {
    let remainingToConsume = mat.requiredQty;
    const fromInv = Math.min(remainingToConsume, nextInv[mat.key] ?? 0);
    nextInv[mat.key] = (nextInv[mat.key] ?? 0) - fromInv;
    remainingToConsume -= fromInv;
    if (remainingToConsume > 0 && mat.key === 'cat_song' && nextWorld) {
      nextWorld = {
        ...nextWorld,
        bag: nextWorld.bag
          .map((b) => {
            if (b.itemId !== 'cat_song' || remainingToConsume <= 0) return b;
            const take = Math.min(remainingToConsume, b.qty);
            remainingToConsume -= take;
            return { ...b, qty: b.qty - take };
          })
          .filter((b) => b.qty > 0),
      };
    }
  }

  return {
    ...state,
    balanceVnd: state.balanceVnd - COOP_LABOR_AND_EXTRAS_COST,
    inventory: nextInv,
    worldExploration: nextWorld ?? state.worldExploration,
    chickenCoop: {
      ...coop,
      status: 'building',
      cyclesRemaining: COOP_BUILD_CYCLES,
      totalCycles: COOP_BUILD_CYCLES,
    },
    logs: [
      `Đã khởi công Chuồng gà (-${COOP_LABOR_AND_EXTRAS_COST.toLocaleString('en-US')} đ công & hạ tầng). Hoàn thành sau ${COOP_BUILD_CYCLES} cycle.`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Replaces rice husk bedding in the Chicken Coop to restore 100% cleanliness.
 * @param state Current GardenState.
 * @return Updated GardenState with refreshed bedding and cleanliness.
 */
export function cleanChickenCoopBedding(state: GardenState): GardenState {
  const coop = getChickenCoopState(state);
  if (coop.status !== 'ready') return state;
  const seasonIndex = Math.floor((state.cycle - 1) / SEASON_LENGTH_CYCLES);
  const husks = state.inventory.mat_rice_husk ?? 0;
  if (husks >= 1) {
    return {
      ...state,
      inventory: { ...state.inventory, mat_rice_husk: husks - 1 },
      chickenCoop: {
        ...coop,
        cleanlinessPct: 100,
        needsBedding: false,
        lastBeddingSeasonIndex: seasonIndex,
      },
      logs: ['Đã thay 1 m³ trấu mới cho Chuồng gà (Độ sạch 100%).', ...state.logs].slice(0, 30),
    };
  }
  if (state.balanceVnd < COOP_BEDDING_MAINTENANCE_COST) {
    return {
      ...state,
      logs: [`Không đủ tiền thay trấu Chuồng gà (${COOP_BEDDING_MAINTENANCE_COST.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - COOP_BEDDING_MAINTENANCE_COST,
    chickenCoop: {
      ...coop,
      cleanlinessPct: 100,
      needsBedding: false,
      lastBeddingSeasonIndex: seasonIndex,
    },
    logs: [
      `Đã thay trấu & vệ sinh Chuồng gà (-${COOP_BEDDING_MAINTENANCE_COST.toLocaleString('en-US')} đ).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Expands the ready Chicken Coop by +1 flock slot up to MAX_COOP_SLOTS (10).
 * @param state Current GardenState.
 * @return Updated GardenState with the new coop slot unlocked.
 */
export function expandChickenCoopSlot(state: GardenState): GardenState {
  const coop = getChickenCoopState(state);
  if (coop.status !== 'ready') return state;
  const slots = getCoopSlots(coop);
  if (slots.length >= MAX_COOP_SLOTS) return state;
  const cost = computeExpandCoopSlotPrice(slots.length);
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền mở rộng ô Chuồng gà (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  const nextIdx = slots.length + 1;
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    chickenCoop: {
      ...coop,
      slots: [...slots, createEmptyChickenSlot(nextIdx)],
    },
    logs: [`Đã mở rộng Ô Chuồng gà #${nextIdx} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Stocks an empty Chicken Coop slot using hatched chicks from inventory if enough, or buying chicks.
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @param flockType Target ChickenFlockType ('layer_hen' | 'broiler_chicken').
 * @return Updated GardenState with stocked flock.
 */
export function stockChickenSlot(
  state: GardenState,
  slotId: string,
  flockType: ChickenFlockType,
): GardenState {
  const coop = getChickenCoopState(state);
  if (coop.status !== 'ready') return state;
  const spec = CHICKEN_SPECIES[flockType];
  const slots = getCoopSlots(coop);
  const target = slots.find((s) => s.id === slotId);
  if (!target || target.flockType !== null) return state;

  const chicksInStock = state.inventory.chicken_chicks ?? 0;
  const useHatched = chicksInStock >= spec.birdCount;
  if (!useHatched && state.balanceVnd < spec.stockPrice) {
    return {
      ...state,
      logs: [`Không đủ tiền mua giống ${spec.name} (cần ${spec.stockPrice.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }

  return {
    ...state,
    balanceVnd: useHatched ? state.balanceVnd : state.balanceVnd - spec.stockPrice,
    inventory: useHatched
      ? { ...state.inventory, chicken_chicks: chicksInStock - spec.birdCount }
      : state.inventory,
    chickenCoop: {
      ...coop,
      slots: slots.map((s) =>
        s.id === slotId
          ? {
              ...s,
              flockType,
              birdCount: spec.birdCount,
              stage: 0,
              batchesDone: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            }
          : s,
      ),
    },
    logs: [
      useHatched
        ? `Đã thả ${spec.birdCount} gà con tự ấp vào Ô #${target.index} (${spec.name}, miễn phí giống!).`
        : `Đã thả ${spec.birdCount} con ${spec.name} vào Ô #${target.index} (-${spec.stockPrice.toLocaleString('en-US')} đ).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Feeds a stocked Chicken Coop slot for the current cycle.
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @return Updated GardenState with fed status and deducted feed cost.
 */
export function feedChickenSlot(state: GardenState, slotId: string): GardenState {
  const coop = getChickenCoopState(state);
  if (coop.status !== 'ready') return state;
  const slots = getCoopSlots(coop);
  const target = slots.find((s) => s.id === slotId);
  if (!target || !target.flockType || target.fedThisCycle) return state;
  const spec = CHICKEN_SPECIES[target.flockType];
  if (state.balanceVnd < spec.feedCostPerCycle) {
    return {
      ...state,
      logs: [`Không đủ tiền mua cám cho Ô gà #${target.index} (${spec.feedCostPerCycle.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - spec.feedCostPerCycle,
    chickenCoop: {
      ...coop,
      slots: slots.map((s) => (s.id === slotId ? { ...s, fedThisCycle: true, hungryCycles: 0 } : s)),
    },
    logs: [
      `Đã cho Ô gà #${target.index} ăn (-${spec.feedCostPerCycle.toLocaleString('en-US')} đ).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Harvests mature broiler chicken meat from a Chicken Coop slot into the Shipping Bin.
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @return Updated GardenState with chicken meat added to shippingBin and slot cleared.
 */
export function harvestChickenSlot(state: GardenState, slotId: string): GardenState {
  const coop = getChickenCoopState(state);
  if (coop.status !== 'ready') return state;
  const slots = getCoopSlots(coop);
  const target = slots.find((s) => s.id === slotId);
  if (!target || target.flockType !== 'broiler_chicken') return state;
  const spec = CHICKEN_SPECIES.broiler_chicken;
  if (target.stage < spec.harvestCycles) return state;

  const cleanFactor = coop.cleanlinessPct >= 70 ? 1 : 0.8;
  const weightKg = Math.round(target.birdCount * spec.yieldPerBatch * cleanFactor * 10) / 10;
  const item: HarvestItem = {
    id: `coop-meat-${Date.now()}-${target.id}`,
    cropId: 'chicken_meat',
    name: 'Thịt gà ta',
    weightKg,
    appearancePct: Math.round(coop.cleanlinessPct),
    isOverripe: false,
    unitPriceVnd: spec.baseUnitPriceVnd,
  };

  return {
    ...state,
    shippingBin: [...state.shippingBin, item],
    chickenCoop: {
      ...coop,
      slots: slots.map((s) => (s.id === slotId ? createEmptyChickenSlot(s.index) : s)),
    },
    logs: [
      `Xuất chuồng Ô #${target.index}: ${weightKg}kg Thịt gà ta (Sạch ${coop.cleanlinessPct}%) vào Shipping Bin!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Starts a 5-cycle chick incubation batch using 35 laid eggs from inventory (80,000 VND heating fee).
 * @param state Current GardenState.
 * @return Updated GardenState with active incubator.
 */
export function startChickenIncubation(state: GardenState): GardenState {
  const coop = getChickenCoopState(state);
  if (coop.status !== 'ready') return state;
  if (coop.incubator?.active) return state;
  const eggsInStock = state.inventory.chicken_egg_stock ?? 0;
  if (eggsInStock < COOP_INCUBATE_EGGS) {
    return {
      ...state,
      logs: [`Cần tối thiểu ${COOP_INCUBATE_EGGS} trứng trong ổ kho (hiện có ${eggsInStock}) để ấp nở gà con.`, ...state.logs].slice(0, 30),
    };
  }
  if (state.balanceVnd < COOP_INCUBATE_COST) {
    return {
      ...state,
      logs: [`Không đủ ${COOP_INCUBATE_COST.toLocaleString('en-US')} đ chi phí sưởi ấp trứng.`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - COOP_INCUBATE_COST,
    inventory: {
      ...state.inventory,
      chicken_egg_stock: eggsInStock - COOP_INCUBATE_EGGS,
    },
    chickenCoop: {
      ...coop,
      incubator: {
        active: true,
        cyclesRemaining: COOP_INCUBATE_CYCLES,
        totalCycles: COOP_INCUBATE_CYCLES,
        eggsUsed: COOP_INCUBATE_EGGS,
      },
    },
    logs: [
      `Đã đưa ${COOP_INCUBATE_EGGS} trứng vào lò ấp (-${COOP_INCUBATE_COST.toLocaleString('en-US')} đ). Nở sau ${COOP_INCUBATE_CYCLES} cycle!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Creates an empty Duck Coop flock slot.
 * @param index 1-based slot index.
 * @return Initialized empty DuckFlockSlot.
 */
export function createEmptyDuckSlot(index: number): DuckFlockSlot {
  return {
    id: `duck-${index}`,
    index,
    flockType: null,
    birdCount: 0,
    stage: 0,
    batchesDone: 0,
    fedThisCycle: false,
    hungryCycles: 0,
  };
}

/**
 * @brief Creates the default locked DuckCoopState with 3 initial slots and idle incubator.
 * @return Initialized locked DuckCoopState.
 */
export function createInitialDuckCoopState(): DuckCoopState {
  return {
    status: 'locked',
    cyclesRemaining: 0,
    totalCycles: 0,
    cleanlinessPct: 100,
    needsBedding: false,
    lastBeddingSeasonIndex: 0,
    slots: Array.from({ length: INITIAL_DUCK_SLOTS }, (_, i) => createEmptyDuckSlot(i + 1)),
    incubator: {
      active: false,
      cyclesRemaining: 0,
      totalCycles: DUCK_INCUBATE_CYCLES,
      eggsUsed: 0,
    },
  };
}

/**
 * @brief Safely resolves DuckCoopState from a GardenState (backward compatible with legacy saves).
 * @param state Partial GardenState containing optional duckCoop.
 * @return Normalized DuckCoopState.
 */
export function getDuckCoopState(state: Pick<GardenState, 'duckCoop'>): DuckCoopState {
  const raw = state.duckCoop;
  if (!raw) return createInitialDuckCoopState();
  return {
    ...raw,
    slots: raw.slots && raw.slots.length > 0
      ? raw.slots
      : Array.from({ length: INITIAL_DUCK_SLOTS }, (_, i) => createEmptyDuckSlot(i + 1)),
    incubator: raw.incubator ?? {
      active: false,
      cyclesRemaining: 0,
      totalCycles: DUCK_INCUBATE_CYCLES,
      eggsUsed: 0,
    },
  };
}

/**
 * @brief Returns the Duck Coop slots list.
 * @param coop DuckCoopState object.
 * @return Array of DuckFlockSlot.
 */
export function getDuckSlots(coop: DuckCoopState): DuckFlockSlot[] {
  if (coop.slots && coop.slots.length > 0) return coop.slots;
  return Array.from({ length: INITIAL_DUCK_SLOTS }, (_, i) => createEmptyDuckSlot(i + 1));
}

/**
 * @brief Computes the VND cost to expand the Duck Coop by +1 slot (starts at 1.8M, +1.2M per extra slot).
 * @param currentCount Current slot count.
 * @return Expansion price in VND.
 */
export function computeExpandDuckSlotPrice(currentCount: number): number {
  const extra = Math.max(0, currentCount - INITIAL_DUCK_SLOTS);
  return DUCK_SLOT_EXPAND_BASE_PRICE + extra * 1_200_000;
}

/**
 * @brief Computes total VND needed to buy all missing Duck Coop materials across groups A, B, C, and D.
 * @param state Current GardenState.
 * @return Total VND cost for missing materials.
 */
export function computeMissingDuckMaterialsCost(state: GardenState): number {
  return DUCK_COOP_MATERIALS.reduce((sum, mat) => {
    const owned = getOwnedCoopMaterialQty(state, mat.key);
    const missing = Math.max(0, mat.requiredQty - owned);
    return sum + missing * mat.unitPriceVnd;
  }, 0);
}

/**
 * @brief Purchases all missing Duck Coop materials into inventory.
 * @param state Current GardenState.
 * @return Updated GardenState with materials stocked and VND deducted.
 */
export function buyMissingDuckMaterials(state: GardenState): GardenState {
  const cost = computeMissingDuckMaterialsCost(state);
  if (cost <= 0) return state;
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền mua đủ vật liệu Chuồng vịt (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  const nextInv = { ...state.inventory };
  for (const mat of DUCK_COOP_MATERIALS) {
    const owned = getOwnedCoopMaterialQty(state, mat.key);
    const missing = Math.max(0, mat.requiredQty - owned);
    if (missing > 0) {
      nextInv[mat.key] = (nextInv[mat.key] ?? 0) + missing;
    }
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    inventory: nextInv,
    logs: [`Đã mua đủ 4 nhóm vật liệu xây Chuồng vịt (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Starts Duck Coop construction (10 cycles) after consuming all 4 BOM groups and 5.5M labor/slope cost.
 * @param state Current GardenState.
 * @return Updated GardenState in 'building' status.
 */
export function startDuckCoopConstruction(state: GardenState): GardenState {
  const coop = getDuckCoopState(state);
  if (coop.status !== 'locked') return state;

  for (const mat of DUCK_COOP_MATERIALS) {
    if (getOwnedCoopMaterialQty(state, mat.key) < mat.requiredQty) {
      return {
        ...state,
        logs: [`Chưa đủ ${mat.name} (cần ${mat.requiredQty} ${mat.unit}) để khởi công Chuồng vịt.`, ...state.logs].slice(0, 30),
      };
    }
  }
  if (state.balanceVnd < DUCK_LABOR_AND_EXTRAS_COST) {
    return {
      ...state,
      logs: [`Không đủ ${DUCK_LABOR_AND_EXTRAS_COST.toLocaleString('en-US')} đ chi phí nhân công & tạo dốc nền 1.5-2%.`, ...state.logs].slice(0, 30),
    };
  }

  const nextInv = { ...state.inventory };
  let nextWorld = state.worldExploration ? { ...state.worldExploration, bag: [...state.worldExploration.bag] } : undefined;
  for (const mat of DUCK_COOP_MATERIALS) {
    let rem = mat.requiredQty;
    const fromInv = Math.min(rem, nextInv[mat.key] ?? 0);
    nextInv[mat.key] = (nextInv[mat.key] ?? 0) - fromInv;
    rem -= fromInv;
    if (rem > 0 && mat.key === 'cat_song' && nextWorld) {
      nextWorld = {
        ...nextWorld,
        bag: nextWorld.bag
          .map((b) => {
            if (b.itemId !== 'cat_song' || rem <= 0) return b;
            const take = Math.min(rem, b.qty);
            rem -= take;
            return { ...b, qty: b.qty - take };
          })
          .filter((b) => b.qty > 0),
      };
    }
  }

  return {
    ...state,
    balanceVnd: state.balanceVnd - DUCK_LABOR_AND_EXTRAS_COST,
    inventory: nextInv,
    worldExploration: nextWorld ?? state.worldExploration,
    duckCoop: {
      ...coop,
      status: 'building',
      cyclesRemaining: DUCK_BUILD_CYCLES,
      totalCycles: DUCK_BUILD_CYCLES,
    },
    logs: [
      `Đã khởi công Chuồng vịt (-${DUCK_LABOR_AND_EXTRAS_COST.toLocaleString('en-US')} đ công & dốc nền). Hoàn thành sau ${DUCK_BUILD_CYCLES} cycle.`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Cleans drainage channels and replaces rice husk bedding in the Duck Coop.
 * @param state Current GardenState.
 * @return Updated GardenState with 100% cleanliness.
 */
export function cleanDuckCoopBedding(state: GardenState): GardenState {
  const coop = getDuckCoopState(state);
  if (coop.status !== 'ready') return state;
  const seasonIndex = Math.floor((state.cycle - 1) / SEASON_LENGTH_CYCLES);
  const husks = state.inventory.mat_rice_husk ?? 0;
  if (husks >= 1) {
    return {
      ...state,
      inventory: { ...state.inventory, mat_rice_husk: husks - 1 },
      duckCoop: {
        ...coop,
        cleanlinessPct: 100,
        needsBedding: false,
        lastBeddingSeasonIndex: seasonIndex,
      },
      logs: ['Đã xịt rửa rãnh thoát & thay 1 m³ trấu cho Chuồng vịt (Độ sạch 100%).', ...state.logs].slice(0, 30),
    };
  }
  if (state.balanceVnd < DUCK_BEDDING_MAINTENANCE_COST) {
    return {
      ...state,
      logs: [`Không đủ tiền vệ sinh Chuồng vịt (${DUCK_BEDDING_MAINTENANCE_COST.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - DUCK_BEDDING_MAINTENANCE_COST,
    duckCoop: {
      ...coop,
      cleanlinessPct: 100,
      needsBedding: false,
      lastBeddingSeasonIndex: seasonIndex,
    },
    logs: [
      `Đã xịt rửa rãnh & thay trấu Chuồng vịt (-${DUCK_BEDDING_MAINTENANCE_COST.toLocaleString('en-US')} đ).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Expands the ready Duck Coop by +1 slot up to MAX_DUCK_SLOTS (10).
 * @param state Current GardenState.
 * @return Updated GardenState with the new duck slot unlocked.
 */
export function expandDuckCoopSlot(state: GardenState): GardenState {
  const coop = getDuckCoopState(state);
  if (coop.status !== 'ready') return state;
  const slots = getDuckSlots(coop);
  if (slots.length >= MAX_DUCK_SLOTS) return state;
  const cost = computeExpandDuckSlotPrice(slots.length);
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền mở rộng Ô Chuồng vịt (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  const nextIdx = slots.length + 1;
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    duckCoop: {
      ...coop,
      slots: [...slots, createEmptyDuckSlot(nextIdx)],
    },
    logs: [`Đã mở rộng Ô Chuồng vịt #${nextIdx} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Stocks an empty Duck Coop slot using hatched ducklings or buying ducklings.
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @param flockType Target DuckFlockType ('layer_duck' | 'meat_duck').
 * @return Updated GardenState with stocked flock.
 */
export function stockDuckSlot(
  state: GardenState,
  slotId: string,
  flockType: DuckFlockType,
): GardenState {
  const coop = getDuckCoopState(state);
  if (coop.status !== 'ready') return state;
  const spec = DUCK_SPECIES[flockType];
  const slots = getDuckSlots(coop);
  const target = slots.find((s) => s.id === slotId);
  if (!target || target.flockType !== null) return state;

  const ducklings = state.inventory.duck_chicks ?? 0;
  const useHatched = ducklings >= spec.birdCount;
  if (!useHatched && state.balanceVnd < spec.stockPrice) {
    return {
      ...state,
      logs: [`Không đủ tiền mua giống ${spec.name} (cần ${spec.stockPrice.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }

  return {
    ...state,
    balanceVnd: useHatched ? state.balanceVnd : state.balanceVnd - spec.stockPrice,
    inventory: useHatched
      ? { ...state.inventory, duck_chicks: ducklings - spec.birdCount }
      : state.inventory,
    duckCoop: {
      ...coop,
      slots: slots.map((s) =>
        s.id === slotId
          ? {
              ...s,
              flockType,
              birdCount: spec.birdCount,
              stage: 0,
              batchesDone: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            }
          : s,
      ),
    },
    logs: [
      useHatched
        ? `Đã thả ${spec.birdCount} vịt con tự ấp vào Ô #${target.index} (${spec.name}, miễn phí giống!).`
        : `Đã thả ${spec.birdCount} con ${spec.name} vào Ô #${target.index} (-${spec.stockPrice.toLocaleString('en-US')} đ).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Feeds a stocked Duck Coop slot for the current cycle.
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @return Updated GardenState with fed status and deducted feed cost.
 */
export function feedDuckSlot(state: GardenState, slotId: string): GardenState {
  const coop = getDuckCoopState(state);
  if (coop.status !== 'ready') return state;
  const slots = getDuckSlots(coop);
  const target = slots.find((s) => s.id === slotId);
  if (!target || !target.flockType || target.fedThisCycle) return state;
  const spec = DUCK_SPECIES[target.flockType];
  if (state.balanceVnd < spec.feedCostPerCycle) {
    return {
      ...state,
      logs: [`Không đủ tiền mua thức ăn cho Ô vịt #${target.index} (${spec.feedCostPerCycle.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - spec.feedCostPerCycle,
    duckCoop: {
      ...coop,
      slots: slots.map((s) => (s.id === slotId ? { ...s, fedThisCycle: true, hungryCycles: 0 } : s)),
    },
    logs: [`Đã cho Ô vịt #${target.index} ăn (-${spec.feedCostPerCycle.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Harvests mature meat ducks from a Duck Coop slot into the Shipping Bin (+10% when Fish Pond is ready).
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @return Updated GardenState with duck meat added to shippingBin and slot cleared.
 */
export function harvestDuckSlot(state: GardenState, slotId: string): GardenState {
  const coop = getDuckCoopState(state);
  if (coop.status !== 'ready') return state;
  const slots = getDuckSlots(coop);
  const target = slots.find((s) => s.id === slotId);
  if (!target || target.flockType !== 'meat_duck') return state;
  const spec = DUCK_SPECIES.meat_duck;
  if (target.stage < spec.harvestCycles) return state;

  const cleanFactor = coop.cleanlinessPct >= 70 ? 1 : 0.8;
  const pondBonus = getFishPondState(state).status === 'ready' ? 1.1 : 1;
  const weightKg = Math.round(target.birdCount * spec.yieldPerBatch * cleanFactor * pondBonus * 10) / 10;
  const item: HarvestItem = {
    id: `duck-meat-${Date.now()}-${target.id}`,
    cropId: 'duck_meat',
    name: 'Thịt vịt xiêm',
    weightKg,
    appearancePct: Math.round(coop.cleanlinessPct),
    isOverripe: false,
    unitPriceVnd: spec.baseUnitPriceVnd,
  };

  return {
    ...state,
    shippingBin: [...state.shippingBin, item],
    duckCoop: {
      ...coop,
      slots: slots.map((s) => (s.id === slotId ? createEmptyDuckSlot(s.index) : s)),
    },
    logs: [
      `Xuất chuồng Ô vịt #${target.index}: ${weightKg}kg Thịt vịt xiêm vào Shipping Bin!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Creates a fresh empty CowHerdSlot.
 * @param index 1-based slot number.
 * @return Initialized empty CowHerdSlot.
 */
export function createEmptyCowSlot(index: number): CowHerdSlot {
  return {
    id: `cow-${index}`,
    index,
    flockType: null,
    cowCount: 0,
    stage: 0,
    batchesDone: 0,
    fedThisCycle: false,
    hungryCycles: 0,
  };
}

/**
 * @brief Creates the default locked 90m² Cattle Barn state.
 * @return Initialized locked CowBarnState.
 */
export function createInitialCowBarnState(): CowBarnState {
  return {
    status: 'locked',
    cyclesRemaining: 0,
    totalCycles: 0,
    cleanlinessPct: 100,
    needsCleaning: false,
    slots: Array.from({ length: INITIAL_COW_SLOTS }, (_, i) => createEmptyCowSlot(i + 1)),
    cheeseVat: { active: false, targetKind: 'mozzarella_cheese', cyclesElapsed: 0, milkUsedKg: 0 },
    autoCheeseTarget: null,
  };
}

/**
 * @brief Safely resolves CowBarnState from a GardenState (backward compatible with legacy saves).
 * @param state Partial GardenState containing optional cowBarn.
 * @return Normalized CowBarnState.
 */
export function getCowBarnState(state: Pick<GardenState, 'cowBarn'>): CowBarnState {
  const base = createInitialCowBarnState();
  if (!state.cowBarn) return base;
  return {
    ...base,
    ...state.cowBarn,
    slots:
      state.cowBarn.slots && state.cowBarn.slots.length > 0
        ? state.cowBarn.slots.map((s) => ({ ...s }))
        : base.slots,
    cheeseVat: state.cowBarn.cheeseVat ? { ...state.cowBarn.cheeseVat } : base.cheeseVat,
    autoCheeseTarget: state.cowBarn.autoCheeseTarget ?? null,
  };
}

/**
 * @brief Returns normalized CowHerdSlot list from a CowBarnState.
 * @param barn CowBarnState.
 * @return Array of CowHerdSlot items.
 */
export function getCowSlots(barn: CowBarnState): CowHerdSlot[] {
  return barn.slots && barn.slots.length > 0
    ? barn.slots
    : Array.from({ length: INITIAL_COW_SLOTS }, (_, i) => createEmptyCowSlot(i + 1));
}

/**
 * @brief Computes expansion price for adding the next Cow Barn slot.
 * @param currentSlotCount Current number of cow slots.
 * @return VND price to unlock +1 slot.
 */
export function computeExpandCowSlotPrice(currentSlotCount: number): number {
  const extra = Math.max(0, currentSlotCount - INITIAL_COW_SLOTS);
  return COW_SLOT_EXPAND_BASE_PRICE + extra * 2_000_000;
}

/**
 * @brief Computes total VND needed to buy all missing 90m² Cattle Barn construction materials.
 * @param state Current GardenState.
 * @return Total VND cost for missing materials.
 */
export function computeMissingCowMaterialsCost(state: GardenState): number {
  return COW_BARN_MATERIALS.reduce((sum, mat) => {
    const owned = getOwnedCoopMaterialQty(state, mat.key);
    const missing = Math.max(0, mat.requiredQty - owned);
    return sum + missing * mat.unitPriceVnd;
  }, 0);
}

/**
 * @brief Purchases all missing 90m² Cattle Barn materials into inventory.
 * @param state Current GardenState.
 * @return Updated GardenState with purchased materials, or unchanged with log if balance is insufficient.
 */
export function buyMissingCowMaterials(state: GardenState): GardenState {
  const cost = computeMissingCowMaterialsCost(state);
  if (cost <= 0) return state;
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền mua đủ vật tư Chuồng bò 90m² (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  const nextInv = { ...state.inventory };
  for (const mat of COW_BARN_MATERIALS) {
    const owned = getOwnedCoopMaterialQty(state, mat.key);
    const missing = Math.max(0, mat.requiredQty - owned);
    if (missing > 0) {
      nextInv[mat.key] = (nextInv[mat.key] ?? 0) + missing;
    }
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    inventory: nextInv,
    logs: [
      `Đã mua đủ vật tư xây Chuồng bò 90m² (-${cost.toLocaleString('en-US')} đ). Sẵn sàng khởi công!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Starts 90m² Cattle Barn construction (10 cycles) after consuming the 12 BOM items and 6.5M labor cost.
 * @param state Current GardenState.
 * @return Updated GardenState in 'building' status, or unchanged with log if requirements are unmet.
 */
export function startCowBarnConstruction(state: GardenState): GardenState {
  const barn = getCowBarnState(state);
  if (barn.status !== 'locked') return state;

  for (const mat of COW_BARN_MATERIALS) {
    if (getOwnedCoopMaterialQty(state, mat.key) < mat.requiredQty) {
      return {
        ...state,
        logs: [`Chưa đủ ${mat.name} (cần ${mat.requiredQty} ${mat.unit}) để khởi công Chuồng bò.`, ...state.logs].slice(0, 30),
      };
    }
  }
  if (state.balanceVnd < COW_LABOR_AND_EXTRAS_COST) {
    return {
      ...state,
      logs: [
        `Không đủ ${COW_LABOR_AND_EXTRAS_COST.toLocaleString('en-US')} đ chi phí nhân công dựng khung thép & đổ nền 10cm.`,
        ...state.logs,
      ].slice(0, 30),
    };
  }

  const nextInv = { ...state.inventory };
  let nextWorld = state.worldExploration ? { ...state.worldExploration, bag: [...state.worldExploration.bag] } : undefined;
  for (const mat of COW_BARN_MATERIALS) {
    let rem = mat.requiredQty;
    const fromInv = Math.min(rem, nextInv[mat.key] ?? 0);
    nextInv[mat.key] = (nextInv[mat.key] ?? 0) - fromInv;
    rem -= fromInv;
    if (rem > 0 && mat.key === 'cat_song' && nextWorld) {
      nextWorld = {
        ...nextWorld,
        bag: nextWorld.bag
          .map((b) => {
            if (b.itemId !== 'river_sand' || rem <= 0) return b;
            const take = Math.min(rem, b.qty);
            rem -= take;
            return { ...b, qty: b.qty - take };
          })
          .filter((b) => b.qty > 0),
      };
    }
  }

  return {
    ...state,
    balanceVnd: state.balanceVnd - COW_LABOR_AND_EXTRAS_COST,
    inventory: nextInv,
    worldExploration: nextWorld ?? state.worldExploration,
    cowBarn: {
      ...barn,
      status: 'building',
      cyclesRemaining: COW_BUILD_CYCLES,
      totalCycles: COW_BUILD_CYCLES,
    },
    logs: [
      `Đã khởi công Chuồng bò 90m² (-${COW_LABOR_AND_EXTRAS_COST.toLocaleString('en-US')} đ nhân công & nền bê tông). Hoàn thành sau ${COW_BUILD_CYCLES} cycle.`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Washes the concrete floor & PVC drainage of the ready Cow Barn, recovering +1 organic base fertilizer.
 * @param state Current GardenState.
 * @return Updated GardenState with 100% cleanliness and +1 baseFertilizer.
 */
export function cleanCowBarn(state: GardenState): GardenState {
  const barn = getCowBarnState(state);
  if (barn.status !== 'ready') return state;
  if (state.balanceVnd < COW_CLEAN_COST) {
    return {
      ...state,
      logs: [`Không đủ tiền rửa Chuồng bò (${COW_CLEAN_COST.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - COW_CLEAN_COST,
    inventory: {
      ...state.inventory,
      baseFertilizer: (state.inventory.baseFertilizer ?? 0) + 1,
    },
    cowBarn: {
      ...barn,
      cleanlinessPct: 100,
      needsCleaning: false,
    },
    logs: [
      `Đã xịt rửa nền bê tông Chuồng bò 90m² (-${COW_CLEAN_COST.toLocaleString('en-US')} đ), ủ được +1 Phân bón lót hữu cơ!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Expands the ready Cattle Barn by +1 slot up to MAX_COW_SLOTS (6).
 * @param state Current GardenState.
 * @return Updated GardenState with the new cow slot unlocked.
 */
export function expandCowBarnSlot(state: GardenState): GardenState {
  const barn = getCowBarnState(state);
  if (barn.status !== 'ready') return state;
  const slots = getCowSlots(barn);
  if (slots.length >= MAX_COW_SLOTS) return state;
  const cost = computeExpandCowSlotPrice(slots.length);
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền mở rộng Ô Chuồng bò #${slots.length + 1} (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  const nextIdx = slots.length + 1;
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    cowBarn: {
      ...barn,
      slots: [...slots, createEmptyCowSlot(nextIdx)],
    },
    logs: [`Đã mở rộng Ô Chuồng bò #${nextIdx} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Stocks an empty Cattle Barn slot with dairy cows or beef cattle.
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @param flockType Target CowFlockType ('dairy_cow' | 'beef_cattle').
 * @return Updated GardenState with stocked herd.
 */
export function stockCowSlot(
  state: GardenState,
  slotId: string,
  flockType: CowFlockType,
): GardenState {
  const barn = getCowBarnState(state);
  if (barn.status !== 'ready') return state;
  const spec = COW_SPECIES[flockType];
  const slots = getCowSlots(barn);
  const target = slots.find((s) => s.id === slotId);
  if (!target || target.flockType !== null) return state;

  if (state.balanceVnd < spec.stockPrice) {
    return {
      ...state,
      logs: [`Không đủ tiền mua giống ${spec.name} (cần ${spec.stockPrice.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }

  return {
    ...state,
    balanceVnd: state.balanceVnd - spec.stockPrice,
    cowBarn: {
      ...barn,
      slots: slots.map((s) =>
        s.id === slotId
          ? {
              ...s,
              flockType,
              cowCount: spec.cowCount,
              stage: 0,
              batchesDone: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            }
          : s,
      ),
    },
    logs: [
      `Đã nhập ${spec.cowCount} con ${spec.name} vào Ô bò #${target.index} (-${spec.stockPrice.toLocaleString('en-US')} đ).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Feeds a stocked Cattle Barn slot for the current cycle.
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @return Updated GardenState with fed status and deducted feed cost.
 */
export function feedCowSlot(state: GardenState, slotId: string): GardenState {
  const barn = getCowBarnState(state);
  if (barn.status !== 'ready') return state;
  const slots = getCowSlots(barn);
  const target = slots.find((s) => s.id === slotId);
  if (!target || !target.flockType || target.fedThisCycle) return state;
  const spec = COW_SPECIES[target.flockType];
  if (state.balanceVnd < spec.feedCostPerCycle) {
    return {
      ...state,
      logs: [`Không đủ tiền mua cỏ & cám cho Ô bò #${target.index} (${spec.feedCostPerCycle.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - spec.feedCostPerCycle,
    cowBarn: {
      ...barn,
      slots: slots.map((s) => (s.id === slotId ? { ...s, fedThisCycle: true, hungryCycles: 0 } : s)),
    },
    logs: [`Đã cho Ô bò #${target.index} ăn (-${spec.feedCostPerCycle.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Harvests mature beef cattle from a Cattle Barn slot into the Shipping Bin.
 * @param state Current GardenState.
 * @param slotId Target slot ID.
 * @return Updated GardenState with beef_meat added to shippingBin and slot cleared.
 */
export function harvestCowSlot(state: GardenState, slotId: string): GardenState {
  const barn = getCowBarnState(state);
  if (barn.status !== 'ready') return state;
  const slots = getCowSlots(barn);
  const target = slots.find((s) => s.id === slotId);
  if (!target || target.flockType !== 'beef_cattle') return state;
  const spec = COW_SPECIES.beef_cattle;
  if (target.stage < spec.harvestCycles) return state;

  const cleanFactor = barn.cleanlinessPct >= 70 ? 1 : 0.8;
  const weightKg = Math.round(target.cowCount * spec.yieldPerBatch * cleanFactor * 10) / 10;
  const item: HarvestItem = {
    id: `cow-meat-${Date.now()}-${target.id}`,
    cropId: 'beef_meat',
    name: 'Thịt bò',
    weightKg,
    appearancePct: Math.round(barn.cleanlinessPct),
    isOverripe: false,
    unitPriceVnd: spec.baseUnitPriceVnd,
  };

  return {
    ...state,
    shippingBin: [...state.shippingBin, item],
    cowBarn: {
      ...barn,
      slots: slots.map((s) => (s.id === slotId ? createEmptyCowSlot(s.index) : s)),
    },
    logs: [
      `Xuất chuồng Ô bò #${target.index}: ${weightKg}kg Thịt bò vào Shipping Bin!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Computes total available Fresh Milk (kg) across Garden Shipping Bin and Restaurant Fridge.
 * @param state Current GardenState.
 * @return Total fresh_milk kg available for Cheese Vat loading.
 */
export function getAvailableFreshMilkKg(state: Pick<GardenState, 'shippingBin' | 'restaurant'>): number {
  const binKg = state.shippingBin
    .filter((i) => i.cropId === 'fresh_milk')
    .reduce((sum, i) => sum + i.weightKg, 0);
  const fridgeKg = state.restaurant?.fridge?.fresh_milk ?? 0;
  return Math.round((binKg + fridgeKg) * 1000) / 1000;
}

/**
 * @brief Consumes required fresh_milk kg from Shipping Bin first, falling back to Restaurant Fridge if needed.
 * @param shippingBin Mutable or source shippingBin array.
 * @param fridge Optional restaurant fridge map.
 * @param neededKg Exact milk kg required.
 * @return Updated shippingBin and fridge, or null when total fresh milk is insufficient.
 */
function consumeFreshMilkFromStocks(
  shippingBin: HarvestItem[],
  fridge: Record<string, number> | undefined,
  neededKg: number,
): { nextBin: HarvestItem[]; nextFridge: Record<string, number> | undefined } | null {
  const binTotal = shippingBin
    .filter((i) => i.cropId === 'fresh_milk')
    .reduce((sum, i) => sum + i.weightKg, 0);
  const fridgeTotal = fridge?.fresh_milk ?? 0;
  if (binTotal + fridgeTotal + 1e-6 < neededKg) {
    return null;
  }

  let rem = neededKg;
  const nextBin: HarvestItem[] = [];
  for (const item of shippingBin) {
    if (item.cropId !== 'fresh_milk' || rem <= 0) {
      nextBin.push(item);
      continue;
    }
    const take = Math.min(item.weightKg, rem);
    const left = Math.round((item.weightKg - take) * 1000) / 1000;
    rem = Math.round((rem - take) * 1000) / 1000;
    if (left > 0.001) {
      nextBin.push({ ...item, weightKg: left });
    }
  }

  let nextFridge = fridge;
  if (rem > 0 && fridge) {
    const newFridgeMilk = Math.max(0, Math.round(((fridge.fresh_milk ?? 0) - rem) * 1000) / 1000);
    nextFridge = { ...fridge, fresh_milk: newFridgeMilk };
  }

  return { nextBin, nextFridge };
}

/**
 * @brief Resolves the highest mature CowCheeseKind currently unlocked in the Cheese Vat.
 * @param vat Active CowCheeseVatState.
 * @return Mature CowCheeseKind or null if still fermenting before earliest harvest stage.
 */
export function resolveMatureCheeseKind(vat?: CowCheeseVatState | null): CowCheeseKind | null {
  if (!vat || !vat.active) return null;
  if (vat.targetKind === 'cow_butter') {
    return vat.cyclesElapsed >= COW_CHEESE_RECIPES.cow_butter.ageCycles ? 'cow_butter' : null;
  }
  if (vat.cyclesElapsed >= COW_CHEESE_RECIPES.aged_cheese.ageCycles) return 'aged_cheese';
  if (vat.cyclesElapsed >= COW_CHEESE_RECIPES.cheddar_cheese.ageCycles) return 'cheddar_cheese';
  if (vat.cyclesElapsed >= COW_CHEESE_RECIPES.mozzarella_cheese.ageCycles) return 'mozzarella_cheese';
  return null;
}

/**
 * @brief Loads 10kg fresh milk into the 90m² Cow Barn Cheese Vat / Butter Churn for fermentation.
 * @param state Current GardenState.
 * @param targetKind Selected CowCheeseKind recipe goal.
 * @return Updated GardenState with active Cheese Vat, or logged error if busy or low on milk.
 */
export function startCowCheeseBatch(state: GardenState, targetKind: CowCheeseKind): GardenState {
  const barn = getCowBarnState(state);
  if (barn.status !== 'ready') return state;
  if (barn.cheeseVat?.active) {
    return {
      ...state,
      logs: ['Bể ủ Phô Mai đang hoạt động! Hãy đợi xong mẻ hiện tại hoặc thu hoạch trước.', ...state.logs].slice(0, 30),
    };
  }
  const spec = COW_CHEESE_RECIPES[targetKind];
  const consumed = consumeFreshMilkFromStocks(
    state.shippingBin,
    state.restaurant?.fridge,
    spec.milkInputKg,
  );
  if (!consumed) {
    const avail = getAvailableFreshMilkKg(state);
    return {
      ...state,
      logs: [
        `Cần ${spec.milkInputKg}kg Sữa bò tươi (Shipping Bin hoặc Tủ lạnh) để làm ${spec.name} (hiện có ${avail}kg).`,
        ...state.logs,
      ].slice(0, 30),
    };
  }

  return {
    ...state,
    shippingBin: consumed.nextBin,
    restaurant:
      consumed.nextFridge && state.restaurant
        ? { ...state.restaurant, fridge: consumed.nextFridge }
        : state.restaurant,
    cowBarn: {
      ...barn,
      cheeseVat: {
        active: true,
        targetKind,
        cyclesElapsed: 0,
        milkUsedKg: spec.milkInputKg,
      },
    },
    logs: [
      `Đã đổ ${spec.milkInputKg}kg Sữa bò tươi vào Bể ủ mục tiêu ${spec.name} (${spec.ageCycles} cycle).`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Harvests mature cheese or butter from the Cow Barn Cheese Vat into the Shipping Bin.
 * @param state Current GardenState.
 * @return Updated GardenState with finished dairy product added to shippingBin.
 */
export function harvestCowCheeseBatch(state: GardenState): GardenState {
  const barn = getCowBarnState(state);
  if (barn.status !== 'ready' || !barn.cheeseVat?.active) return state;
  const matureKind = resolveMatureCheeseKind(barn.cheeseVat);
  if (!matureKind) return state;

  const spec = COW_CHEESE_RECIPES[matureKind];
  const cleanFactor = barn.cleanlinessPct >= 70 ? 1 : 0.9;
  const weightKg = Math.round(spec.outputKg * cleanFactor * 10) / 10;
  const item: HarvestItem = {
    id: `cow-cheese-${Date.now()}`,
    cropId: spec.id,
    name: spec.name,
    weightKg,
    appearancePct: Math.round(barn.cleanlinessPct),
    isOverripe: false,
    unitPriceVnd: spec.basePricePerKg,
  };

  return {
    ...state,
    shippingBin: [...state.shippingBin, item],
    cowBarn: {
      ...barn,
      cheeseVat: {
        active: false,
        targetKind: barn.cheeseVat.targetKind,
        cyclesElapsed: 0,
        milkUsedKg: 0,
      },
    },
    logs: [
      `Thu hoạch Bể ủ Phô Mai: +${weightKg}kg ${spec.name} vào Shipping Bin!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Sets the Farm Worker's automatic cheese-making target for the Cow Barn.
 * @param state Current GardenState.
 * @param targetKind Desired CowCheeseKind or null to leave fresh milk un-churned.
 * @return Updated GardenState.
 */
export function setCowAutoCheeseTarget(
  state: GardenState,
  targetKind: CowCheeseKind | null,
): GardenState {
  const barn = getCowBarnState(state);
  return {
    ...state,
    cowBarn: {
      ...barn,
      autoCheeseTarget: targetKind,
    },
  };
}

/**
 * @brief Starts a 6-cycle duckling incubation batch using 35 duck eggs from inventory (90,000 VND heating fee).
 * @param state Current GardenState.
 * @return Updated GardenState with active duck incubator.
 */
export function startDuckIncubation(state: GardenState): GardenState {
  const coop = getDuckCoopState(state);
  if (coop.status !== 'ready' || coop.incubator?.active) return state;
  const eggsInStock = state.inventory.duck_egg_stock ?? 0;
  if (eggsInStock < DUCK_INCUBATE_EGGS) {
    return {
      ...state,
      logs: [`Cần tối thiểu ${DUCK_INCUBATE_EGGS} trứng vịt trong kho (hiện có ${eggsInStock}) để ấp nở vịt con.`, ...state.logs].slice(0, 30),
    };
  }
  if (state.balanceVnd < DUCK_INCUBATE_COST) {
    return {
      ...state,
      logs: [`Không đủ ${DUCK_INCUBATE_COST.toLocaleString('en-US')} đ chi phí sưởi ấp trứng vịt.`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - DUCK_INCUBATE_COST,
    inventory: {
      ...state.inventory,
      duck_egg_stock: eggsInStock - DUCK_INCUBATE_EGGS,
    },
    duckCoop: {
      ...coop,
      incubator: {
        active: true,
        cyclesRemaining: DUCK_INCUBATE_CYCLES,
        totalCycles: DUCK_INCUBATE_CYCLES,
        eggsUsed: DUCK_INCUBATE_EGGS,
      },
    },
    logs: [
      `Đã đưa ${DUCK_INCUBATE_EGGS} trứng vịt vào lò ấp (-${DUCK_INCUBATE_COST.toLocaleString('en-US')} đ). Nở sau ${DUCK_INCUBATE_CYCLES} cycle!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Unlocks the Fish Pond and starts the 20-cycle construction phase (50,000,000 VND).
 * @param state Current GardenState.
 * @return Updated GardenState with construction started, or unchanged if ineligible/insufficient funds.
 */
export function startFishPondConstruction(state: GardenState): GardenState {
  const pond = getFishPondState(state);
  if (pond.status !== 'locked') return state;
  const cost = SHOP_PRICES.fishPondUnlock;
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền xây Hồ cá (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    fishPondUnlocked: true,
    fishPond: {
      ...pond,
      status: 'building',
      cyclesRemaining: FISH_POND_BUILD_CYCLES,
      totalCycles: FISH_POND_BUILD_CYCLES,
    },
    logs: [
      `Đã mở & khởi công xây dựng Hồ cá (-${cost.toLocaleString('en-US')} đ). Chờ hoàn thành sau ${FISH_POND_BUILD_CYCLES} cycle.`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Applies initial pond bed/sanitation treatment after construction finishes (10,000,000 VND).
 * @param state Current GardenState.
 * @return Updated GardenState ready for water pumping.
 */
export function treatNewFishPond(state: GardenState): GardenState {
  const pond = getFishPondState(state);
  if (pond.status !== 'needs_treatment') return state;
  const cost = SHOP_PRICES.fishPondTreatment;
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền xử lí Hồ cá mới xây (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    fishPond: {
      ...pond,
      status: 'needs_water',
      cyclesRemaining: 0,
      totalCycles: 0,
    },
    logs: [
      `Đã xử lí khử khuẩn Hồ cá (-${cost.toLocaleString('en-US')} đ). Sẵn sàng bơm nước!`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Starts pumping water into the treated Fish Pond for 5 cycles (20,000,000 VND).
 * @param state Current GardenState.
 * @return Updated GardenState in 'pumping' status.
 */
export function startFishPondPumping(state: GardenState): GardenState {
  const pond = getFishPondState(state);
  if (pond.status !== 'needs_water') return state;
  const cost = SHOP_PRICES.fishPondPump;
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền bơm nước vào Hồ cá (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    fishPond: {
      ...pond,
      status: 'pumping',
      cyclesRemaining: FISH_POND_PUMP_CYCLES,
      totalCycles: FISH_POND_PUMP_CYCLES,
    },
    logs: [
      `Đã bắt đầu bơm nước vào Hồ cá (-${cost.toLocaleString('en-US')} đ). Chờ ${FISH_POND_PUMP_CYCLES} cycle để đầy hồ.`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Performs seasonal water quality maintenance on an active Fish Pond (1,000,000 VND per season).
 * @param state Current GardenState.
 * @return Updated GardenState with waterQualityPct restored to 100%.
 */
export function treatFishPondSeasonWater(state: GardenState): GardenState {
  const pond = getFishPondState(state);
  if (pond.status !== 'ready' || !pond.needsSeasonTreatment) return state;
  const cost = SHOP_PRICES.fishPondSeasonMaintenance;
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền xử lý nước Hồ cá đầu mùa (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 30),
    };
  }
  const currentSeasonIndex = Math.floor((state.cycle - 1) / SEASON_LENGTH_CYCLES);
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    fishPond: {
      ...pond,
      waterQualityPct: 100,
      needsSeasonTreatment: false,
      lastTreatedSeasonIndex: currentSeasonIndex,
    },
    logs: [
      `Đã xử lý nước Hồ cá định kỳ mùa mới (-${cost.toLocaleString('en-US')} đ). Chất lượng nước: 100%.`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Creates the default idle FarmWorkerState.
 * @return Initialized FarmWorkerState.
 */
export function createInitialFarmWorkerState(): FarmWorkerState {
  return {
    hired: false,
    cyclesRemaining: 0,
    autoRenew: false,
    tasks: {
      water: true,
      pest: true,
      harvest: true,
      plant: false,
      fertilize: false,
      sell: false,
      expandPlot: false,
      equipAttachments: false,
      fishPond: false,
      chickenCoop: false,
      duckCoop: false,
      cowBarn: false,
      worldExplore: false,
      prioritizeRestaurant: true,
    },
  };
}

/**
 * @brief Safely resolves FarmWorkerState from a GardenState (backward compatible with legacy saves).
 * @param state Partial GardenState containing optional farmWorker.
 * @return Normalized FarmWorkerState.
 */
export function getFarmWorkerState(state: Pick<GardenState, 'farmWorker'>): FarmWorkerState {
  const raw = state.farmWorker;
  if (!raw) {
    return createInitialFarmWorkerState();
  }
  return {
    hired: Boolean(raw.hired),
    cyclesRemaining: raw.cyclesRemaining ?? 0,
    autoRenew: Boolean(raw.autoRenew),
    tasks: {
      water: raw.tasks?.water ?? true,
      pest: raw.tasks?.pest ?? true,
      harvest: raw.tasks?.harvest ?? true,
      plant: raw.tasks?.plant ?? false,
      fertilize: raw.tasks?.fertilize ?? false,
      sell: raw.tasks?.sell ?? false,
      expandPlot: raw.tasks?.expandPlot ?? false,
      equipAttachments: raw.tasks?.equipAttachments ?? false,
      fishPond: raw.tasks?.fishPond ?? false,
      chickenCoop: raw.tasks?.chickenCoop ?? false,
      duckCoop: raw.tasks?.duckCoop ?? false,
      cowBarn: raw.tasks?.cowBarn ?? false,
      worldExplore: raw.tasks?.worldExplore ?? false,
      prioritizeRestaurant: raw.tasks?.prioritizeRestaurant ?? true,
    },
  };
}

/**
 * @brief Transfers cookable produce/fish/eggs/meat directly from Garden Shipping Bin into the Restaurant Fridge at 0 VND cost.
 * @param state Current GardenState.
 * @param targetCropId Optional specific item ID to transfer (omit to transfer all cookable items).
 * @return Updated GardenState with transferred items removed from shippingBin and added to restaurant.fridge.
 */
export function transferShippingBinToFridge(state: GardenState, targetCropId?: string): GardenState {
  const restaurant = getRestaurantState(state.restaurant);
  const fridge = { ...restaurant.fridge };
  let spaceLeft = Math.max(0, restaurant.fridgeCapacity - getFridgeUsedCount(fridge));
  if (spaceLeft <= 0 || state.shippingBin.length === 0) return state;

  let transferredUnits = 0;
  const remainingBin: HarvestItem[] = [];

  for (const item of state.shippingBin) {
    const matchesTarget = !targetCropId || item.cropId === targetCropId;
    const isCookable = ALL_RESTAURANT_INGREDIENT_IDS.has(item.cropId);
    if (!matchesTarget || !isCookable || spaceLeft <= 0) {
      remainingBin.push(item);
      continue;
    }
    const rawWeight = Number.isFinite(item.weightKg) && item.weightKg > 0 ? item.weightKg : 1;
    const units = Math.round(rawWeight * 1000) / 1000;
    const unitWeightKg = getIngredientFridgeUnitWeightKg(item.cropId);
    const maxUnitsBySpace =
      unitWeightKg < 1
        ? Math.floor(spaceLeft / unitWeightKg + 1e-9)
        : Math.round((spaceLeft / unitWeightKg) * 1000) / 1000;
    const take = Math.min(units, maxUnitsBySpace);
    if (take <= 0) {
      remainingBin.push(item);
      continue;
    }
    fridge[item.cropId] = Math.round(((fridge[item.cropId] ?? 0) + take) * 1000) / 1000;
    const consumedKg = Math.round(take * unitWeightKg * 1000) / 1000;
    spaceLeft = Math.max(0, Math.round((spaceLeft - consumedKg) * 1000) / 1000);
    transferredUnits = Math.round((transferredUnits + take) * 1000) / 1000;
    if (take < units) {
      remainingBin.push({ ...item, weightKg: Math.round((units - take) * 1000) / 1000 });
    }
  }

  if (transferredUnits === 0) return state;

  return {
    ...state,
    shippingBin: remainingBin,
    restaurant: {
      ...restaurant,
      fridge,
      logs: [`Nhận ${transferredUnits} đơn vị nguyên liệu tươi từ Vườn vào Tủ lạnh.`, ...restaurant.logs].slice(0, 25),
    },
    logs: [`Đã chuyển thẳng ${transferredUnits} nguyên liệu từ Shipping Bin sang Tủ lạnh Nhà hàng (0 đ).`, ...state.logs].slice(0, 30),
  };
}

/**
 * @brief Computes expected Return on Investment (ROI) for planting a crop on a given plot.
 * @details ROI = (expectedTotalRevenue - seedCost) / seedCost, factoring in plot plant capacity,
 *          soil fertility, maxHarvests, and optional live Market price multipliers.
 * @param spec Crop specification from CROPS or D1.
 * @param plot Target plot fertility.
 * @param marketMultipliers Optional map of itemId -> market price multiplier.
 * @return Numeric ROI ratio (higher is more profitable per VND spent on seeds).
 */
export function computeCropPlotRoi(
  spec: CropSpec,
  plot: Pick<GardenPlot, 'fertility'>,
  marketMultipliers?: Record<string, number>,
): number {
  const plants = spec.isPerennial ? 1 : computePlotPlantCapacity(spec.spacingCm);
  const seedCostPerPlant = spec.packetPrice / Math.max(1, spec.packetSize);
  const totalSeedCost = Math.max(1, plants * seedCostPerPlant);
  const marketMult = marketMultipliers?.[spec.id] ?? 1;
  const expectedKgPerHarvest = spec.isPerennial
    ? spec.kgPerPlant * (0.7 + spec.harvestCycles * 0.01) * plot.fertility
    : plants * spec.kgPerPlant * plot.fertility;
  const expectedRevenue =
    expectedKgPerHarvest * spec.basePricePerKg * marketMult * Math.max(1, spec.maxHarvests);
  return (expectedRevenue - totalSeedCost) / totalSeedCost;
}

/**
 * @brief Selects the highest-ROI eligible crop for an empty plot, respecting zone and trellis constraints.
 * @param plot Target empty GardenPlot.
 * @param cropsCatalog Active crop catalog map.
 * @param marketMultipliers Optional live Market multipliers.
 * @return Best eligible CropSpec or null if none can be planted on this plot.
 */
export function selectBestRoiCropForPlot(
  plot: GardenPlot,
  cropsCatalog: Record<string, CropSpec> = CROPS,
  marketMultipliers?: Record<string, number>,
): CropSpec | null {
  const candidates = Object.values(cropsCatalog).filter(
    (c) => c.zone === plot.zone && (!c.needsTrellis || plot.attachments.includes('trellis')),
  );
  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) => computeCropPlotRoi(b, plot, marketMultipliers) - computeCropPlotRoi(a, plot, marketMultipliers),
  );
  return candidates[0];
}

/**
 * @brief Hires or extends the Farm Worker contract for 1 full season (10 cycles) at 500,000 VND.
 * @param state Current GardenState.
 * @return Updated GardenState with active Farm Worker and deducted balance, or logged error when balance is insufficient.
 */
export function hireFarmWorker(state: GardenState): GardenState {
  const worker = getFarmWorkerState(state);
  const cost = SHOP_PRICES.hireWorker;
  if (state.balanceVnd < cost) {
    return {
      ...state,
      logs: [`Không đủ tiền thuê nhân viên (cần ${cost.toLocaleString('en-US')} đ/mùa).`, ...state.logs].slice(0, 30),
    };
  }
  const nextRemaining = (worker.hired ? worker.cyclesRemaining : 0) + SEASON_LENGTH_CYCLES;
  return {
    ...state,
    balanceVnd: state.balanceVnd - cost,
    farmWorker: {
      ...worker,
      hired: true,
      cyclesRemaining: nextRemaining,
    },
    logs: [
      `Đã thuê nhân viên làm vườn 1 mùa (${SEASON_LENGTH_CYCLES} cycle, -${cost.toLocaleString('en-US')} đ). Tổng còn: ${nextRemaining} cycle.`,
      ...state.logs,
    ].slice(0, 30),
  };
}

/**
 * @brief Toggles one automated Farm Worker task ('water' | 'pest' | 'harvest').
 * @param state Current GardenState.
 * @param task Task key to toggle.
 * @return Updated GardenState with toggled task flag.
 */
export function toggleFarmWorkerTask(state: GardenState, task: keyof FarmWorkerTasks): GardenState {
  const worker = getFarmWorkerState(state);
  return {
    ...state,
    farmWorker: {
      ...worker,
      tasks: {
        ...worker.tasks,
        [task]: !worker.tasks[task],
      },
    },
  };
}

/**
 * @brief Toggles automatic per-season renewal (500,000 VND) for the Farm Worker contract.
 * @param state Current GardenState.
 * @return Updated GardenState with toggled autoRenew flag.
 */
export function toggleFarmWorkerAutoRenew(state: GardenState): GardenState {
  const worker = getFarmWorkerState(state);
  return {
    ...state,
    farmWorker: {
      ...worker,
      autoRenew: !worker.autoRenew,
    },
  };
}

/**
 * @brief Configures per-plot Farm Worker automation preferences (target crop and sell vs. seed harvest mode).
 * @param state Current GardenState.
 * @param plotId Target plot ID.
 * @param config Partial worker configuration for the plot.
 * @return Updated GardenState with updated plot configuration.
 */
export function setPlotWorkerConfig(
  state: GardenState,
  plotId: string,
  config: { workerCropId?: string | null; workerHarvestMode?: 'sell' | 'seed' },
): GardenState {
  return {
    ...state,
    plots: state.plots.map((p) => {
      if (p.id !== plotId) return p;
      return {
        ...p,
        workerCropId: config.workerCropId !== undefined ? config.workerCropId : p.workerCropId,
        workerHarvestMode:
          config.workerHarvestMode !== undefined ? config.workerHarvestMode : p.workerHarvestMode,
      };
    }),
  };
}

/**
 * @brief Creates the initial GardenState with 10,000,000 VND, 10 annual plots, perennial land, and wetland.
 * @param cropsCatalog Optional crop catalog map (defaults to built-in CROPS).
 * @return Initialized GardenState.
 */
export function createInitialGardenState(cropsCatalog: Record<string, CropSpec> = CROPS): GardenState {
  const plots: GardenPlot[] = [
    ...Array.from({ length: 10 }, (_, i) => createEmptyPlot('annual', i + 1)),
    ...Array.from({ length: 4 }, (_, i) => createEmptyPlot('perennial', i + 1)),
    ...Array.from({ length: 3 }, (_, i) => createEmptyPlot('wetland', i + 1)),
  ];

  return {
    balanceVnd: 10_000_000,
    cycle: 1,
    season: 'rainy',
    weather: 'rain',
    waterSource: 'clean',
    waterLevel: 10,
    maxWater: 10,
    unlockedAnnualPlots: 10,
    fishPondUnlocked: false,
    fishPond: createInitialFishPondState(),
    chickenCoop: createInitialChickenCoopState(),
    duckCoop: createInitialDuckCoopState(),
    cowBarn: createInitialCowBarnState(),
    farmWorker: createInitialFarmWorkerState(),
    worldExploration: createInitialWorldState(),
    restaurant: createInitialRestaurantState(),
    flowerBackyard: createInitialFlowerBackyardState(),
    hasBirds: false,
    inventory: {
      seed_cabbage: cropsCatalog.cabbage?.packetSize ?? 2000,
      nurseryTray: 1,
      baseFertilizer: 2,
      pesticide: 1,
    },
    shippingBin: [],
    plots,
    logs: ['Chào mừng đến AveroVerse Garden! Vốn khởi đầu: 10,000,000 VND.'],
    lastTickMs: Date.now(),
  };
}

/**
 * @brief Advances the garden simulation by one 12-minute cycle, applying weather, watering, pests, and growth.
 * @param prev Current GardenState.
 * @param rng Optional deterministic random provider (0..1) for testing.
 * @param cropsCatalog Optional crop catalog map (defaults to built-in CROPS).
 * @param marketMultipliers Optional live Market price multipliers for Farm Worker ROI selection.
 * @return Next GardenState after advancing 1 cycle.
 */
export function advanceOneCycle(
  prev: GardenState,
  rng: () => number = Math.random,
  cropsCatalog: Record<string, CropSpec> = CROPS,
  marketMultipliers?: Record<string, number>,
): GardenState {
  const nextCycle = prev.cycle + 1;
  const seasonIndex = Math.floor((nextCycle - 1) / SEASON_LENGTH_CYCLES);
  const season: SeasonKind = seasonIndex % 2 === 0 ? 'rainy' : 'dry';
  const cycleInSeason = ((nextCycle - 1) % SEASON_LENGTH_CYCLES) + 1;

  // Determine weather event
  let weather: WeatherEvent = season === 'rainy' ? 'rain' : 'sunny';
  const roll = rng();
  if (season === 'rainy' && cycleInSeason >= 9 && roll < 0.25) {
    weather = roll < 0.15 ? 'hail' : 'tornado';
  } else if (season === 'dry' && roll < 0.05) {
    weather = 'locust';
  }

  const logs = [...prev.logs];
  logs.unshift(`[Cycle #${nextCycle}] Mùa ${season === 'rainy' ? 'Mưa' : 'Khô'} · Thời tiết: ${weather.toUpperCase()}`);

  const hasPerennial = prev.plots.some((p) => p.zone === 'perennial' && p.cropId !== null);
  const fbBuff = getFlowerBackyardOrchardBuff(prev.flowerBackyard);
  const hasBirds = prev.hasBirds || (hasPerennial && rng() < 0.45);
  let waterLevel = prev.waterLevel;
  let balanceVnd = prev.balanceVnd;
  const inventory = { ...prev.inventory };
  const shippingBin = [...prev.shippingBin];
  const worker = getFarmWorkerState(prev);
  const workerActive = worker.hired && worker.cyclesRemaining > 0;
  let workerWateredCount = 0;
  let workerPestClearedCount = 0;
  let workerHarvestedCount = 0;
  let workerPlantedCount = 0;
  let workerBaseFertCount = 0;
  let workerTopFertCount = 0;
  let workerSeedHarvestedCount = 0;
  let workerExpandedCount = 0;
  let workerEquippedCount = 0;

  let workingPlots = [...prev.plots];
  let unlockedAnnualPlots = prev.unlockedAnnualPlots;

  if (workerActive && worker.tasks.expandPlot) {
    const annualCount = workingPlots.filter((p) => p.zone === 'annual').length;
    if (annualCount < MAX_ANNUAL_PLOTS) {
      const annualPrice = computeExpandPlotPrice(annualCount, 'annual');
      if (balanceVnd >= annualPrice) {
        balanceVnd -= annualPrice;
        workingPlots.push(createEmptyPlot('annual', annualCount + 1));
        unlockedAnnualPlots = annualCount + 1;
        workerExpandedCount += 1;
      }
    }
    const perennialCount = workingPlots.filter((p) => p.zone === 'perennial').length;
    if (perennialCount < MAX_PERENNIAL_PLOTS) {
      const perennialPrice = computeExpandPlotPrice(perennialCount, 'perennial');
      if (balanceVnd >= perennialPrice) {
        balanceVnd -= perennialPrice;
        workingPlots.push(createEmptyPlot('perennial', perennialCount + 1));
        workerExpandedCount += 1;
      }
    }
    const wetlandCount = workingPlots.filter((p) => p.zone === 'wetland').length;
    if (wetlandCount < MAX_WETLAND_PLOTS) {
      const wetlandPrice = computeExpandPlotPrice(wetlandCount, 'wetland');
      if (balanceVnd >= wetlandPrice) {
        balanceVnd -= wetlandPrice;
        workingPlots.push(createEmptyPlot('wetland', wetlandCount + 1));
        workerExpandedCount += 1;
      }
    }
  }

  if (workerActive && worker.tasks.equipAttachments) {
    const optionalFromInventory: AttachmentKind[] = [
      'greenhouse',
      'wind_stake',
      'mulch',
      'drip_line',
      'grow_light',
      'bee_box',
      'compost_bin',
      'pheromone_trap',
      'soil_sensor',
    ];
    workingPlots = workingPlots.map((plot) => {
      const desiredAttachments: AttachmentKind[] =
        plot.zone === 'annual' ? ['net', 'trellis', 'sprinkler'] : ['net', 'sprinkler'];
      const nextAttachments = [...plot.attachments];
      for (const att of desiredAttachments) {
        if (nextAttachments.includes(att)) continue;
        if ((inventory[att] ?? 0) > 0) {
          inventory[att] -= 1;
          nextAttachments.push(att);
          workerEquippedCount += 1;
        } else if (balanceVnd >= SHOP_PRICES[att]) {
          balanceVnd -= SHOP_PRICES[att];
          nextAttachments.push(att);
          workerEquippedCount += 1;
        }
      }
      for (const att of optionalFromInventory) {
        if (nextAttachments.includes(att)) continue;
        if ((inventory[att] ?? 0) > 0) {
          inventory[att] -= 1;
          nextAttachments.push(att);
          workerEquippedCount += 1;
        }
      }
      return nextAttachments.length === plot.attachments.length
        ? plot
        : { ...plot, attachments: nextAttachments };
    });
  }

  const shortages = prev.restaurant?.lastCycleShortages ?? {};

  const tryWorkerPlantOnEmptyPlot = (emptyPlot: GardenPlot): GardenPlot => {
    const roiCandidates = Object.values(cropsCatalog)
      .filter((c) => c.zone === emptyPlot.zone && (!c.needsTrellis || emptyPlot.attachments.includes('trellis')))
      .sort((a, b) => {
        if (worker.tasks.prioritizeRestaurant) {
          const shortA = shortages[a.id] ?? 0;
          const shortB = shortages[b.id] ?? 0;
          if ((shortA > 0) !== (shortB > 0)) return shortB - shortA;
          if (shortA !== shortB) return shortB - shortA;
        }
        return (
          computeCropPlotRoi(b, emptyPlot, marketMultipliers) -
          computeCropPlotRoi(a, emptyPlot, marketMultipliers)
        );
      });
    const preferred =
      emptyPlot.workerCropId && cropsCatalog[emptyPlot.workerCropId]
        ? cropsCatalog[emptyPlot.workerCropId]
        : null;
    const preferredEligible =
      preferred &&
      preferred.zone === emptyPlot.zone &&
      (!preferred.needsTrellis || emptyPlot.attachments.includes('trellis'))
        ? preferred
        : null;
    const candidates = preferredEligible
      ? [preferredEligible, ...roiCandidates.filter((c) => c.id !== preferredEligible.id)]
      : roiCandidates;

    for (const best of candidates) {
      const neededSeeds = best.isPerennial ? 1 : computePlotPlantCapacity(best.spacingCm);
      const seedKey = `seed_${best.id}`;
      const inStock = inventory[seedKey] ?? 0;
      if (inStock < neededSeeds && balanceVnd < best.packetPrice) {
        continue;
      }
      if (inStock < neededSeeds) {
        balanceVnd -= best.packetPrice;
        inventory[seedKey] = inStock + best.packetSize;
      }
      inventory[seedKey] = Math.max(0, (inventory[seedKey] ?? 0) - neededSeeds);
      workerPlantedCount += 1;

      let planted: GardenPlot = {
        ...emptyPlot,
        tilled: true,
        cropId: best.id,
        stage: 1,
        dryCycles: 0,
        wateredThisCycle: weather === 'rain',
        densityPct: 100,
        plantCount: neededSeeds,
        appearancePct: 100,
        harvestCount: 0,
        hasFruit: false,
        fruitCount: 0,
        fruitTimer: 0,
        hasPest: false,
        wasPestBitten: false,
      };

      if (worker.tasks.fertilize) {
        if (!planted.baseFertilized) {
          if ((inventory.baseFertilizer ?? 0) > 0) {
            inventory.baseFertilizer -= 1;
            planted = {
              ...planted,
              baseFertilized: true,
              fertility: Math.round((planted.fertility + 0.1) * 100) / 100,
            };
            workerBaseFertCount += 1;
          } else if (balanceVnd >= SHOP_PRICES.baseFertilizer) {
            balanceVnd -= SHOP_PRICES.baseFertilizer;
            planted = {
              ...planted,
              baseFertilized: true,
              fertility: Math.round((planted.fertility + 0.1) * 100) / 100,
            };
            workerBaseFertCount += 1;
          }
        }
        if (!planted.topFertilized) {
          if ((inventory.topFertilizer ?? 0) > 0) {
            inventory.topFertilizer -= 1;
            planted = { ...planted, topFertilized: true };
            workerTopFertCount += 1;
          } else if (balanceVnd >= SHOP_PRICES.topFertilizer) {
            balanceVnd -= SHOP_PRICES.topFertilizer;
            planted = { ...planted, topFertilized: true };
            workerTopFertCount += 1;
          }
        }
      }

      if (worker.tasks.water && !planted.wateredThisCycle) {
        if (prev.waterSource === 'well') {
          planted.wateredThisCycle = true;
          workerWateredCount += 1;
        } else if (waterLevel > 0) {
          waterLevel -= 1;
          planted.wateredThisCycle = true;
          workerWateredCount += 1;
        } else if (balanceVnd >= SHOP_PRICES.cleanWaterRefill) {
          balanceVnd -= SHOP_PRICES.cleanWaterRefill;
          waterLevel = Math.max(0, prev.maxWater - 1);
          planted.wateredThisCycle = true;
          workerWateredCount += 1;
        }
      }

      return planted;
    }

    return { ...emptyPlot, wateredThisCycle: false };
  };

  const applyPlotSoilAttachments = (targetPlot: GardenPlot): GardenPlot => {
    let nextFertility = targetPlot.fertility;
    if (targetPlot.attachments.includes('mulch') && nextFertility < 1.0) {
      nextFertility = Math.min(1.0, Math.round((nextFertility + 0.02) * 100) / 100);
    }
    if (targetPlot.attachments.includes('compost_bin') && nextFertility < 1.25) {
      nextFertility = Math.min(1.25, Math.round((nextFertility + 0.03) * 100) / 100);
    }
    return nextFertility === targetPlot.fertility ? targetPlot : { ...targetPlot, fertility: nextFertility };
  };

  const plots = workingPlots.map((plot) => {
    const soilUpdatedPlot = applyPlotSoilAttachments(plot);
    if (!soilUpdatedPlot.cropId) {
      if (workerActive && worker.tasks.plant) {
        return tryWorkerPlantOnEmptyPlot(soilUpdatedPlot);
      }
      return { ...soilUpdatedPlot, wateredThisCycle: false };
    }

    const spec = cropsCatalog[soilUpdatedPlot.cropId];
    if (!spec) return soilUpdatedPlot;

    let next = { ...soilUpdatedPlot };

    // Farm worker auto base-fertilize & top-fertilize on planted plots
    if (workerActive && worker.tasks.fertilize) {
      if (!next.baseFertilized) {
        if ((inventory.baseFertilizer ?? 0) > 0) {
          inventory.baseFertilizer -= 1;
          next.baseFertilized = true;
          next.fertility = Math.round((next.fertility + 0.1) * 100) / 100;
          workerBaseFertCount += 1;
        } else if (balanceVnd >= SHOP_PRICES.baseFertilizer) {
          balanceVnd -= SHOP_PRICES.baseFertilizer;
          next.baseFertilized = true;
          next.fertility = Math.round((next.fertility + 0.1) * 100) / 100;
          workerBaseFertCount += 1;
        }
      }
      if (!next.topFertilized) {
        if ((inventory.topFertilizer ?? 0) > 0) {
          inventory.topFertilizer -= 1;
          next.topFertilized = true;
          workerTopFertCount += 1;
        } else if (balanceVnd >= SHOP_PRICES.topFertilizer) {
          balanceVnd -= SHOP_PRICES.topFertilizer;
          next.topFertilized = true;
          workerTopFertCount += 1;
        }
      }
    }

    // Auto-irrigation (Sprinkler or 50%-water-saving Drip Line) & Rain forgiveness
    const hasSprinkler = next.attachments.includes('sprinkler');
    const hasDripLine = next.attachments.includes('drip_line');
    const hasAutoIrrigation = hasSprinkler || hasDripLine;
    const dripSavesWaterThisCycle = hasDripLine && nextCycle % 2 === 0;
    if (hasAutoIrrigation && (prev.waterSource === 'well' || waterLevel > 0 || dripSavesWaterThisCycle)) {
      if (prev.waterSource === 'clean' && !dripSavesWaterThisCycle && waterLevel > 0) {
        waterLevel = Math.max(0, waterLevel - 1);
      }
      next.wateredThisCycle = true;
    }

    if (weather === 'rain') {
      next.wateredThisCycle = true;
    }

    // Farm worker auto-watering before drought death check
    if (workerActive && worker.tasks.water && !next.wateredThisCycle) {
      if (prev.waterSource === 'well') {
        next.wateredThisCycle = true;
        workerWateredCount += 1;
      } else if (waterLevel > 0) {
        waterLevel -= 1;
        next.wateredThisCycle = true;
        workerWateredCount += 1;
      } else if (balanceVnd >= SHOP_PRICES.cleanWaterRefill) {
        balanceVnd -= SHOP_PRICES.cleanWaterRefill;
        waterLevel = Math.max(0, prev.maxWater - 1);
        next.wateredThisCycle = true;
        workerWateredCount += 1;
      }
    }

    const hasMulch = next.attachments.includes('mulch');
    const maxDryAllowed = (season === 'rainy' ? 2 : 1) + (hasMulch ? 1 : 0);
    if (next.wateredThisCycle) {
      next.dryCycles = 0;
    } else {
      next.dryCycles += 1;
    }

    // 2 days (3 with mulch) without water -> crop dies
    const fatalDryThreshold = hasMulch ? 3 : 2;
    if (next.dryCycles > maxDryAllowed && next.dryCycles >= fatalDryThreshold) {
      logs.unshift(`Plot #${next.index} (${spec.name}) đã chết do thiếu nước quá ${fatalDryThreshold} cycle!`);
      return clearCropFromPlot(next);
    }

    const hasNet = next.attachments.includes('net');
    const hasGreenhouse = next.attachments.includes('greenhouse');
    const hasWindStake = next.attachments.includes('wind_stake');
    const hasPheromoneTrap = next.attachments.includes('pheromone_trap');

    // Hazards: Locusts destroy plots without net
    if (weather === 'locust' && !hasNet) {
      logs.unshift(`Dịch châu chấu ăn sạch Plot #${next.index} (${spec.name}) vì chưa rào lưới che!`);
      return clearCropFromPlot(next);
    }

    // Hazards: Hail (blocked 100% by greenhouse) & Tornado (reduced 75% by greenhouse, 80% by wind_stake, 100% on perennials or combined)
    if (weather === 'hail' && !hasGreenhouse) {
      next.appearancePct = Math.max(25, next.appearancePct - 25);
      next.densityPct = Math.max(40, next.densityPct - 20);
      next.plantCount = Math.max(1, Math.round((computePlotPlantCapacity(spec.spacingCm) * next.densityPct) / 100));
    } else if (weather === 'tornado') {
      const tornadoImmune = (hasGreenhouse && hasWindStake) || (spec.isPerennial && hasWindStake);
      if (!tornadoImmune) {
        const appLoss = hasWindStake ? 5 : hasGreenhouse ? 6 : 25;
        const densLoss = hasWindStake ? 4 : hasGreenhouse ? 5 : 20;
        next.appearancePct = Math.max(25, next.appearancePct - appLoss);
        next.densityPct = Math.max(40, next.densityPct - densLoss);
        next.plantCount = Math.max(1, Math.round((computePlotPlantCapacity(spec.spacingCm) * next.densityPct) / 100));
      }
    }

    // Pests (shade net prevents pests 100%; pheromone trap lowers spawn chance from 14% to 3%; birds help eat pests)
    const pestSpawnChance = hasPheromoneTrap ? 0.03 : 0.14;
    if (hasNet) {
      next.hasPest = false;
    } else if (!next.hasPest && rng() < pestSpawnChance) {
      next.hasPest = true;
    }
    if (next.hasPest && hasBirds && rng() < 0.5) {
      next.hasPest = false;
    }
    if (workerActive && worker.tasks.pest && next.hasPest) {
      next.hasPest = false;
      workerPestClearedCount += 1;
    }
    if (next.hasPest) {
      next.appearancePct = Math.max(20, next.appearancePct - 8);
      next.wasPestBitten = true;
    }

    // Growth calculation (mulch allows surviving/growing across 1 dry cycle)
    if (next.wateredThisCycle || season === 'rainy' || (hasMulch && next.dryCycles <= 1)) {
      if (spec.isPerennial) {
        if (next.stage < 100 && nextCycle % 5 === 0) {
          next.stage = Math.min(100, next.stage + 1);
        }
        const fruitStep =
          (next.attachments.includes('grow_light') && nextCycle % 2 === 0 ? 2 : 1) +
          (rng() < fbBuff.extraFruitCycleChance ? 1 : 0);
        next.fruitTimer += fruitStep;
        if (next.fruitTimer >= 10) {
          const beeBoost = (next.attachments.includes('bee_box') ? 1.2 : 1) * fbBuff.yieldMultiplier;
          next.hasFruit = true;
          next.fruitCount = Math.max(8, Math.round((12 + next.stage * 0.4) * next.fertility * beeBoost));
          next.fruitTimer = 0;
        }
      } else {
        const step = estimatePlotCycleSpeed(next, season, weather);
        next.stage = Math.round((next.stage + step) * 10) / 10;
      }

      if (!next.hasPest && weather !== 'hail' && weather !== 'tornado' && next.appearancePct < 100) {
        const damaged = 100 - next.appearancePct;
        const hasBoostRecovery = next.attachments.includes('soil_sensor') || next.attachments.includes('grow_light');
        const recRate = next.attachments.includes('grow_light') ? 0.45 : 0.3;
        const maxApp = next.attachments.includes('soil_sensor') ? 100 : 99;
        const recovery = hasBoostRecovery
          ? Math.max(1, Math.floor(damaged * recRate))
          : Math.floor(damaged * recRate);
        next.appearancePct = Math.min(maxApp, next.appearancePct + recovery);
      }
    }

    const autoWatered =
      weather === 'rain' ||
      (hasAutoIrrigation && (waterLevel > 0 || prev.waterSource === 'well' || hasDripLine));

    next.wateredThisCycle = autoWatered;

    // Farm worker auto-harvest into Shipping Bin
    if (workerActive && worker.tasks.harvest) {
      if (spec.isPerennial && next.hasFruit) {
        const weightKg = estimateHarvestWeightKg(spec, next);
        const unitPriceVnd = computeHarvestUnitPrice(spec, next, false);
        shippingBin.push({
          id: `worker-${nextCycle}-${next.id}-${Date.now()}-${workerHarvestedCount}`,
          cropId: spec.id,
          name: spec.name,
          weightKg,
          appearancePct: next.appearancePct,
          isOverripe: false,
          unitPriceVnd,
        });
        next.hasFruit = false;
        next.fruitCount = 0;
        next.fruitTimer = 0;
        workerHarvestedCount += 1;
      } else if (!spec.isPerennial) {
        const wantsSeeds = next.workerHarvestMode === 'seed' && spec.seedCycles !== null;
        if (wantsSeeds) {
          if (next.stage >= spec.seedCycles!) {
            const harvestedSeeds = estimateSeedHarvestCount(spec, next);
            const weightKg = estimateHarvestWeightKg(spec, next);
            const unitPriceVnd = computeHarvestUnitPrice(spec, next, true);
            inventory[`seed_${spec.id}`] = (inventory[`seed_${spec.id}`] ?? 0) + harvestedSeeds;
            shippingBin.push({
              id: `worker-seed-${nextCycle}-${next.id}-${Date.now()}-${workerHarvestedCount}`,
              cropId: spec.id,
              name: `${spec.name} (Lấy hạt)`,
              weightKg,
              appearancePct: next.appearancePct,
              isOverripe: true,
              unitPriceVnd,
            });
            workerHarvestedCount += 1;
            workerSeedHarvestedCount += 1;
            return clearCropFromPlot(next);
          }
        } else if (next.stage >= spec.harvestCycles) {
          const marketMult = marketMultipliers?.[spec.id] ?? 1;
          const holdForMarket =
            next.attachments.includes('soil_sensor') &&
            spec.maxHarvests === 1 &&
            !worker.tasks.prioritizeRestaurant &&
            marketMult < 0.85 &&
            next.stage < spec.harvestCycles + 2;
          if (holdForMarket) {
            logs.unshift(
              `Cảm biến IoT giữ Plot #${next.index} (${spec.name}) chờ giá Market hồi (${Math.round(marketMult * 100)}%).`,
            );
            return next;
          }
          const weightKg = estimateHarvestWeightKg(spec, next);
          const unitPriceVnd = computeHarvestUnitPrice(spec, next, false);
          shippingBin.push({
            id: `worker-${nextCycle}-${next.id}-${Date.now()}-${workerHarvestedCount}`,
            cropId: spec.id,
            name: spec.name,
            weightKg,
            appearancePct: next.appearancePct,
            isOverripe: false,
            unitPriceVnd,
          });
          workerHarvestedCount += 1;
          const nextHarvestCount = next.harvestCount + 1;
          if (nextHarvestCount >= spec.maxHarvests) {
            const cleared = clearCropFromPlot(next);
            return worker.tasks.plant ? tryWorkerPlantOnEmptyPlot(cleared) : cleared;
          }
          next.stage = Math.max(1, spec.harvestCycles - 6);
          next.harvestCount = nextHarvestCount;
        }
      }
    }

    return next;
  });

  let workerFishStocked = 0;
  let workerFishFed = 0;
  let workerFishHarvested = 0;

  let nextFishPond: FishPondState = { ...getFishPondState(prev) };
  if (nextFishPond.status === 'building') {
    const remaining = Math.max(0, nextFishPond.cyclesRemaining - 1);
    if (remaining <= 0) {
      nextFishPond = { ...nextFishPond, status: 'needs_treatment', cyclesRemaining: 0, totalCycles: 0 };
      logs.unshift('Hồ cá đã xây xong! Cần xử lí hồ (10,000,000 đ) trước khi bơm nước.');
    } else {
      nextFishPond = { ...nextFishPond, cyclesRemaining: remaining };
    }
  } else if (nextFishPond.status === 'pumping') {
    const remaining = Math.max(0, nextFishPond.cyclesRemaining - 1);
    if (remaining <= 0) {
      nextFishPond = {
        ...nextFishPond,
        status: 'ready',
        cyclesRemaining: 0,
        totalCycles: 0,
        waterQualityPct: 100,
        needsSeasonTreatment: false,
        lastTreatedSeasonIndex: seasonIndex,
        cages: getFishPondCages(nextFishPond),
      };
      logs.unshift('Hồ cá đã bơm đầy nước và sẵn sàng hoạt động!');
    } else {
      nextFishPond = { ...nextFishPond, cyclesRemaining: remaining };
    }
  } else if (nextFishPond.status === 'ready') {
    if (seasonIndex > nextFishPond.lastTreatedSeasonIndex && !nextFishPond.needsSeasonTreatment) {
      nextFishPond = {
        ...nextFishPond,
        needsSeasonTreatment: true,
        waterQualityPct: Math.max(20, nextFishPond.waterQualityPct - 20),
      };
      logs.unshift('Sang mùa mới: Cần xử lý nước Hồ cá (1,000,000 đ) để duy trì chất lượng nước.');
    } else if (nextFishPond.needsSeasonTreatment) {
      nextFishPond = {
        ...nextFishPond,
        waterQualityPct: Math.max(20, nextFishPond.waterQualityPct - 5),
      };
    }

    let cages = getFishPondCages(nextFishPond).map((c) => ({ ...c }));

    // Farm Worker auto-maintenance, expansion, stocking, and feeding
    if (workerActive && worker.tasks.fishPond) {
      if (nextFishPond.needsSeasonTreatment && balanceVnd >= SHOP_PRICES.fishPondSeasonMaintenance) {
        balanceVnd -= SHOP_PRICES.fishPondSeasonMaintenance;
        nextFishPond.needsSeasonTreatment = false;
        nextFishPond.waterQualityPct = 100;
        nextFishPond.lastTreatedSeasonIndex = seasonIndex;
      }

      if (worker.tasks.expandPlot && cages.length < MAX_FISH_CAGES) {
        const expandCost = computeExpandFishCagePrice(cages.length);
        if (balanceVnd >= expandCost) {
          balanceVnd -= expandCost;
          cages.push(createEmptyFishCage(cages.length + 1));
          workerExpandedCount += 1;
        }
      }

      const bestFish =
        worker.tasks.prioritizeRestaurant && (shortages.salmon ?? 0) > 0
          ? FISH_SPECIES.salmon
          : worker.tasks.prioritizeRestaurant && (shortages.giant_prawn ?? 0) > 0
            ? FISH_SPECIES.giant_prawn
            : selectBestRoiFishSpecies(marketMultipliers);
      for (let i = 0; i < cages.length; i += 1) {
        const cage = cages[i];
        if (!cage.speciesId) {
          if (balanceVnd >= bestFish.fryPrice) {
            balanceVnd -= bestFish.fryPrice;
            cages[i] = {
              ...cage,
              speciesId: bestFish.id,
              stockCount: bestFish.fryCount,
              stage: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            };
            workerFishStocked += 1;
          }
        } else if (!cage.fedThisCycle) {
          const spec = FISH_SPECIES[cage.speciesId];
          if (spec && balanceVnd >= spec.feedCostPerCycle) {
            balanceVnd -= spec.feedCostPerCycle;
            cage.fedThisCycle = true;
            cage.hungryCycles = 0;
            workerFishFed += 1;
          }
        }
      }
    }

    // Advance fish cages growth / starvation
    cages = cages.map((cage) => {
      if (!cage.speciesId) return cage;
      const spec = FISH_SPECIES[cage.speciesId];
      if (!spec) return createEmptyFishCage(cage.index);

      let nextCage = { ...cage };
      if (nextCage.fedThisCycle) {
        nextCage.stage += 1;
        nextCage.hungryCycles = 0;
        nextCage.fedThisCycle = false;
        if (nextFishPond.waterQualityPct < 50) {
          nextCage.stockCount = Math.max(1, Math.round(nextCage.stockCount * 0.95));
        }
      } else {
        nextCage.hungryCycles += 1;
        nextCage.stockCount = Math.max(1, Math.round(nextCage.stockCount * 0.95));
        if (nextCage.hungryCycles >= 3) {
          logs.unshift(`Lồng cá #${nextCage.index} (${spec.name}) đã chết sạch do bỏ đói quá 3 cycle!`);
          return createEmptyFishCage(nextCage.index);
        }
      }

      if (workerActive && worker.tasks.fishPond && nextCage.stage >= spec.harvestCycles) {
        const qualityFactor =
          nextFishPond.waterQualityPct >= 80 ? 1 : nextFishPond.waterQualityPct >= 50 ? 0.85 : 0.7;
        const weightKg = Math.round(nextCage.stockCount * spec.kgPerFish * qualityFactor * 10) / 10;
        shippingBin.push({
          id: `worker-fish-${nextCycle}-${nextCage.id}-${Date.now()}-${workerFishHarvested}`,
          cropId: spec.id,
          name: spec.name,
          weightKg,
          appearancePct: Math.round(nextFishPond.waterQualityPct),
          isOverripe: false,
          unitPriceVnd: spec.basePricePerKg,
        });
        workerFishHarvested += 1;
        return createEmptyFishCage(nextCage.index);
      }

      return nextCage;
    });

    // Pre-feed occupied cages for the new cycle when Farm Worker manages Fish Pond
    if (workerActive && worker.tasks.fishPond) {
      for (const cage of cages) {
        if (cage.speciesId && !cage.fedThisCycle) {
          const spec = FISH_SPECIES[cage.speciesId];
          if (spec && balanceVnd >= spec.feedCostPerCycle) {
            balanceVnd -= spec.feedCostPerCycle;
            cage.fedThisCycle = true;
            cage.hungryCycles = 0;
            workerFishFed += 1;
          }
        }
      }
    }

    nextFishPond.cages = cages;
  }

  let workerCoopStocked = 0;
  let workerCoopFed = 0;
  let workerCoopEggs = 0;
  let workerCoopMeat = 0;
  let nextChickenCoop: ChickenCoopState = {
    ...getChickenCoopState(prev),
    slots: getCoopSlots(getChickenCoopState(prev)).map((s) => ({ ...s })),
    incubator: { ...(getChickenCoopState(prev).incubator ?? { active: false, cyclesRemaining: 0, totalCycles: COOP_INCUBATE_CYCLES, eggsUsed: 0 }) },
  };

  if (nextChickenCoop.status === 'building') {
    const rem = Math.max(0, nextChickenCoop.cyclesRemaining - 1);
    if (rem <= 0) {
      nextChickenCoop = {
        ...nextChickenCoop,
        status: 'ready',
        cyclesRemaining: 0,
        totalCycles: 0,
        cleanlinessPct: 100,
        needsBedding: false,
        lastBeddingSeasonIndex: seasonIndex,
      };
      logs.unshift('Chuồng gà đã xây xong và sẵn sàng thả gà giống!');
    } else {
      nextChickenCoop = { ...nextChickenCoop, cyclesRemaining: rem };
    }
  } else if (nextChickenCoop.status === 'ready') {
    if (seasonIndex > nextChickenCoop.lastBeddingSeasonIndex && !nextChickenCoop.needsBedding) {
      nextChickenCoop.needsBedding = true;
      nextChickenCoop.cleanlinessPct = Math.max(30, nextChickenCoop.cleanlinessPct - 20);
      logs.unshift('Sang mùa mới: Chuồng gà cần thay trấu vệ sinh.');
    } else if (nextChickenCoop.needsBedding) {
      nextChickenCoop.cleanlinessPct = Math.max(30, nextChickenCoop.cleanlinessPct - 5);
    }

    // Advance egg incubator
    if (nextChickenCoop.incubator?.active) {
      const rem = Math.max(0, nextChickenCoop.incubator.cyclesRemaining - 1);
      if (rem <= 0) {
        const hatched = Math.max(1, Math.round(nextChickenCoop.incubator.eggsUsed * 0.85));
        inventory.chicken_chicks = (inventory.chicken_chicks ?? 0) + hatched;
        logs.unshift(`Ổ ấp đã nở thành công ${hatched} gà con giống vào kho!`);
        nextChickenCoop.incubator = {
          active: false,
          cyclesRemaining: 0,
          totalCycles: COOP_INCUBATE_CYCLES,
          eggsUsed: 0,
        };
      } else {
        nextChickenCoop.incubator = { ...nextChickenCoop.incubator, cyclesRemaining: rem };
      }
    }

    let slots = getCoopSlots(nextChickenCoop);

    // Farm Worker Chicken Coop automation
    if (workerActive && worker.tasks.chickenCoop) {
      if (nextChickenCoop.needsBedding) {
        if ((inventory.mat_rice_husk ?? 0) >= 1) {
          inventory.mat_rice_husk -= 1;
          nextChickenCoop.needsBedding = false;
          nextChickenCoop.cleanlinessPct = 100;
          nextChickenCoop.lastBeddingSeasonIndex = seasonIndex;
        } else if (balanceVnd >= COOP_BEDDING_MAINTENANCE_COST) {
          balanceVnd -= COOP_BEDDING_MAINTENANCE_COST;
          nextChickenCoop.needsBedding = false;
          nextChickenCoop.cleanlinessPct = 100;
          nextChickenCoop.lastBeddingSeasonIndex = seasonIndex;
        }
      }

      if (worker.tasks.expandPlot && slots.length < MAX_COOP_SLOTS) {
        const expandCost = computeExpandCoopSlotPrice(slots.length);
        if (balanceVnd >= expandCost) {
          balanceVnd -= expandCost;
          slots.push(createEmptyChickenSlot(slots.length + 1));
          workerExpandedCount += 1;
        }
      }

      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        if (!slot.flockType) {
          const desiredType: ChickenFlockType = i === 0 ? 'layer_hen' : 'broiler_chicken';
          const spec = CHICKEN_SPECIES[desiredType];
          const chicks = inventory.chicken_chicks ?? 0;
          if (chicks >= spec.birdCount) {
            inventory.chicken_chicks = chicks - spec.birdCount;
            slots[i] = {
              ...slot,
              flockType: desiredType,
              birdCount: spec.birdCount,
              stage: 0,
              batchesDone: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            };
            workerCoopStocked += 1;
          } else if (balanceVnd >= spec.stockPrice) {
            balanceVnd -= spec.stockPrice;
            slots[i] = {
              ...slot,
              flockType: desiredType,
              birdCount: spec.birdCount,
              stage: 0,
              batchesDone: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            };
            workerCoopStocked += 1;
          }
        } else if (!slot.fedThisCycle) {
          const spec = CHICKEN_SPECIES[slot.flockType];
          if (balanceVnd >= spec.feedCostPerCycle) {
            balanceVnd -= spec.feedCostPerCycle;
            slot.fedThisCycle = true;
            slot.hungryCycles = 0;
            workerCoopFed += 1;
          }
        }
      }

      if (
        !nextChickenCoop.incubator?.active &&
        (inventory.chicken_egg_stock ?? 0) >= COOP_INCUBATE_EGGS &&
        balanceVnd >= COOP_INCUBATE_COST
      ) {
        inventory.chicken_egg_stock -= COOP_INCUBATE_EGGS;
        balanceVnd -= COOP_INCUBATE_COST;
        nextChickenCoop.incubator = {
          active: true,
          cyclesRemaining: COOP_INCUBATE_CYCLES,
          totalCycles: COOP_INCUBATE_CYCLES,
          eggsUsed: COOP_INCUBATE_EGGS,
        };
      }
    }

    // Advance chicken flock slots
    slots = slots.map((slot) => {
      if (!slot.flockType) return slot;
      const spec = CHICKEN_SPECIES[slot.flockType];
      const nextSlot = { ...slot };
      if (nextSlot.fedThisCycle) {
        nextSlot.stage += 1;
        nextSlot.hungryCycles = 0;
        nextSlot.fedThisCycle = false;
      } else {
        nextSlot.hungryCycles += 1;
        nextSlot.birdCount = Math.max(1, Math.round(nextSlot.birdCount * 0.92));
        if (nextSlot.hungryCycles >= 3) {
          logs.unshift(`Ô gà #${nextSlot.index} (${spec.name}) đã chết sạch do bỏ đói quá 3 cycle!`);
          return createEmptyChickenSlot(nextSlot.index);
        }
      }

      const cleanFactor = nextChickenCoop.cleanlinessPct >= 70 ? 1 : 0.8;
      if (nextSlot.flockType === 'layer_hen' && nextSlot.stage >= spec.harvestCycles) {
        const eggs = Math.max(1, Math.round(spec.yieldPerBatch * cleanFactor));
        // Store 50% in egg stock for hatching and ship 50% to Shipping Bin for sale
        const toIncubatorStock = Math.floor(eggs / 2);
        const toSell = eggs - toIncubatorStock;
        inventory.chicken_egg_stock = (inventory.chicken_egg_stock ?? 0) + toIncubatorStock;
        if (toSell > 0) {
          shippingBin.push({
            id: `coop-egg-${nextCycle}-${nextSlot.id}-${Date.now()}`,
            cropId: 'chicken_egg',
            name: 'Trứng gà ta',
            weightKg: toSell,
            appearancePct: Math.round(nextChickenCoop.cleanlinessPct),
            isOverripe: false,
            unitPriceVnd: spec.baseUnitPriceVnd,
          });
        }
        workerCoopEggs += eggs;
        nextSlot.batchesDone += 1;
        nextSlot.stage = 0;
        if (nextSlot.batchesDone >= spec.maxBatches) {
          return createEmptyChickenSlot(nextSlot.index);
        }
      } else if (
        nextSlot.flockType === 'broiler_chicken' &&
        nextSlot.stage >= spec.harvestCycles &&
        workerActive &&
        worker.tasks.chickenCoop
      ) {
        const weightKg = Math.round(nextSlot.birdCount * spec.yieldPerBatch * cleanFactor * 10) / 10;
        shippingBin.push({
          id: `coop-meat-${nextCycle}-${nextSlot.id}-${Date.now()}`,
          cropId: 'chicken_meat',
          name: 'Thịt gà ta',
          weightKg,
          appearancePct: Math.round(nextChickenCoop.cleanlinessPct),
          isOverripe: false,
          unitPriceVnd: spec.baseUnitPriceVnd,
        });
        workerCoopMeat += 1;
        return createEmptyChickenSlot(nextSlot.index);
      }

      return nextSlot;
    });

    // Pre-feed occupied slots for the new cycle when Farm Worker manages Chicken Coop
    if (workerActive && worker.tasks.chickenCoop) {
      for (const slot of slots) {
        if (slot.flockType && !slot.fedThisCycle) {
          const spec = CHICKEN_SPECIES[slot.flockType];
          if (balanceVnd >= spec.feedCostPerCycle) {
            balanceVnd -= spec.feedCostPerCycle;
            slot.fedThisCycle = true;
            slot.hungryCycles = 0;
            workerCoopFed += 1;
          }
        }
      }
    }

    nextChickenCoop.slots = slots;
  }

  let workerDuckStocked = 0;
  let workerDuckFed = 0;
  let workerDuckEggs = 0;
  let workerDuckMeat = 0;
  let nextDuckCoop: DuckCoopState = {
    ...getDuckCoopState(prev),
    slots: getDuckSlots(getDuckCoopState(prev)).map((s) => ({ ...s })),
    incubator: { ...(getDuckCoopState(prev).incubator ?? { active: false, cyclesRemaining: 0, totalCycles: DUCK_INCUBATE_CYCLES, eggsUsed: 0 }) },
  };

  if (nextDuckCoop.status === 'building') {
    const rem = Math.max(0, nextDuckCoop.cyclesRemaining - 1);
    if (rem <= 0) {
      nextDuckCoop = {
        ...nextDuckCoop,
        status: 'ready',
        cyclesRemaining: 0,
        totalCycles: 0,
        cleanlinessPct: 100,
        needsBedding: false,
        lastBeddingSeasonIndex: seasonIndex,
      };
      logs.unshift('Chuồng vịt đã xây xong (nền dốc thoát nước + thiết bị đầy đủ) và sẵn sàng thả vịt!');
    } else {
      nextDuckCoop = { ...nextDuckCoop, cyclesRemaining: rem };
    }
  } else if (nextDuckCoop.status === 'ready') {
    if (seasonIndex > nextDuckCoop.lastBeddingSeasonIndex && !nextDuckCoop.needsBedding) {
      nextDuckCoop.needsBedding = true;
      nextDuckCoop.cleanlinessPct = Math.max(25, nextDuckCoop.cleanlinessPct - 25);
      logs.unshift('Sang mùa mới: Chuồng vịt cần xịt rửa rãnh thoát nước & thay trấu.');
    } else if (nextDuckCoop.needsBedding) {
      nextDuckCoop.cleanlinessPct = Math.max(25, nextDuckCoop.cleanlinessPct - 6);
    }

    if (nextDuckCoop.incubator?.active) {
      const rem = Math.max(0, nextDuckCoop.incubator.cyclesRemaining - 1);
      if (rem <= 0) {
        const hatched = Math.max(1, Math.round(nextDuckCoop.incubator.eggsUsed * 0.85));
        inventory.duck_chicks = (inventory.duck_chicks ?? 0) + hatched;
        logs.unshift(`Ổ ấp vịt đã nở thành công ${hatched} vịt con giống vào kho!`);
        nextDuckCoop.incubator = {
          active: false,
          cyclesRemaining: 0,
          totalCycles: DUCK_INCUBATE_CYCLES,
          eggsUsed: 0,
        };
      } else {
        nextDuckCoop.incubator = { ...nextDuckCoop.incubator, cyclesRemaining: rem };
      }
    }

    let duckSlots = getDuckSlots(nextDuckCoop);

    if (workerActive && worker.tasks.duckCoop) {
      if (nextDuckCoop.needsBedding) {
        if ((inventory.mat_rice_husk ?? 0) >= 1) {
          inventory.mat_rice_husk -= 1;
          nextDuckCoop.needsBedding = false;
          nextDuckCoop.cleanlinessPct = 100;
          nextDuckCoop.lastBeddingSeasonIndex = seasonIndex;
        } else if (balanceVnd >= DUCK_BEDDING_MAINTENANCE_COST) {
          balanceVnd -= DUCK_BEDDING_MAINTENANCE_COST;
          nextDuckCoop.needsBedding = false;
          nextDuckCoop.cleanlinessPct = 100;
          nextDuckCoop.lastBeddingSeasonIndex = seasonIndex;
        }
      }

      if (worker.tasks.expandPlot && duckSlots.length < MAX_DUCK_SLOTS) {
        const expandCost = computeExpandDuckSlotPrice(duckSlots.length);
        if (balanceVnd >= expandCost) {
          balanceVnd -= expandCost;
          duckSlots.push(createEmptyDuckSlot(duckSlots.length + 1));
          workerExpandedCount += 1;
        }
      }

      for (let i = 0; i < duckSlots.length; i += 1) {
        const slot = duckSlots[i];
        if (!slot.flockType) {
          const desiredType: DuckFlockType = i === 0 ? 'layer_duck' : 'meat_duck';
          const spec = DUCK_SPECIES[desiredType];
          const ducklings = inventory.duck_chicks ?? 0;
          if (ducklings >= spec.birdCount) {
            inventory.duck_chicks = ducklings - spec.birdCount;
            duckSlots[i] = {
              ...slot,
              flockType: desiredType,
              birdCount: spec.birdCount,
              stage: 0,
              batchesDone: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            };
            workerDuckStocked += 1;
          } else if (balanceVnd >= spec.stockPrice) {
            balanceVnd -= spec.stockPrice;
            duckSlots[i] = {
              ...slot,
              flockType: desiredType,
              birdCount: spec.birdCount,
              stage: 0,
              batchesDone: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            };
            workerDuckStocked += 1;
          }
        } else if (!slot.fedThisCycle) {
          const spec = DUCK_SPECIES[slot.flockType];
          if (balanceVnd >= spec.feedCostPerCycle) {
            balanceVnd -= spec.feedCostPerCycle;
            slot.fedThisCycle = true;
            slot.hungryCycles = 0;
            workerDuckFed += 1;
          }
        }
      }

      if (
        !nextDuckCoop.incubator?.active &&
        (inventory.duck_egg_stock ?? 0) >= DUCK_INCUBATE_EGGS &&
        balanceVnd >= DUCK_INCUBATE_COST
      ) {
        inventory.duck_egg_stock -= DUCK_INCUBATE_EGGS;
        balanceVnd -= DUCK_INCUBATE_COST;
        nextDuckCoop.incubator = {
          active: true,
          cyclesRemaining: DUCK_INCUBATE_CYCLES,
          totalCycles: DUCK_INCUBATE_CYCLES,
          eggsUsed: DUCK_INCUBATE_EGGS,
        };
      }
    }

    const pondBonus = nextFishPond.status === 'ready' ? 1.1 : 1;
    duckSlots = duckSlots.map((slot) => {
      if (!slot.flockType) return slot;
      const spec = DUCK_SPECIES[slot.flockType];
      const nextSlot = { ...slot };
      if (nextSlot.fedThisCycle) {
        nextSlot.stage += 1;
        nextSlot.hungryCycles = 0;
        nextSlot.fedThisCycle = false;
      } else {
        nextSlot.hungryCycles += 1;
        nextSlot.birdCount = Math.max(1, Math.round(nextSlot.birdCount * 0.92));
        if (nextSlot.hungryCycles >= 3) {
          logs.unshift(`Ô vịt #${nextSlot.index} (${spec.name}) đã chết sạch do bỏ đói quá 3 cycle!`);
          return createEmptyDuckSlot(nextSlot.index);
        }
      }

      const cleanFactor = nextDuckCoop.cleanlinessPct >= 70 ? 1 : 0.8;
      if (nextSlot.flockType === 'layer_duck' && nextSlot.stage >= spec.harvestCycles) {
        const eggs = Math.max(1, Math.round(spec.yieldPerBatch * cleanFactor * pondBonus));
        const toIncubator = Math.floor(eggs / 2);
        const toSell = eggs - toIncubator;
        inventory.duck_egg_stock = (inventory.duck_egg_stock ?? 0) + toIncubator;
        if (toSell > 0) {
          shippingBin.push({
            id: `duck-egg-${nextCycle}-${nextSlot.id}-${Date.now()}`,
            cropId: 'duck_egg',
            name: 'Trứng vịt',
            weightKg: toSell,
            appearancePct: Math.round(nextDuckCoop.cleanlinessPct),
            isOverripe: false,
            unitPriceVnd: spec.baseUnitPriceVnd,
          });
        }
        workerDuckEggs += eggs;
        nextSlot.batchesDone += 1;
        nextSlot.stage = 0;
        if (nextSlot.batchesDone >= spec.maxBatches) {
          return createEmptyDuckSlot(nextSlot.index);
        }
      } else if (
        nextSlot.flockType === 'meat_duck' &&
        nextSlot.stage >= spec.harvestCycles &&
        workerActive &&
        worker.tasks.duckCoop
      ) {
        const weightKg = Math.round(nextSlot.birdCount * spec.yieldPerBatch * cleanFactor * pondBonus * 10) / 10;
        shippingBin.push({
          id: `duck-meat-${nextCycle}-${nextSlot.id}-${Date.now()}`,
          cropId: 'duck_meat',
          name: 'Thịt vịt xiêm',
          weightKg,
          appearancePct: Math.round(nextDuckCoop.cleanlinessPct),
          isOverripe: false,
          unitPriceVnd: spec.baseUnitPriceVnd,
        });
        workerDuckMeat += 1;
        return createEmptyDuckSlot(nextSlot.index);
      }

      return nextSlot;
    });

    // Pre-feed occupied slots for the new cycle when Farm Worker manages Duck Coop
    if (workerActive && worker.tasks.duckCoop) {
      for (const slot of duckSlots) {
        if (slot.flockType && !slot.fedThisCycle) {
          const spec = DUCK_SPECIES[slot.flockType];
          if (balanceVnd >= spec.feedCostPerCycle) {
            balanceVnd -= spec.feedCostPerCycle;
            slot.fedThisCycle = true;
            slot.hungryCycles = 0;
            workerDuckFed += 1;
          }
        }
      }
    }

    nextDuckCoop.slots = duckSlots;
  }

  let workerCowStocked = 0;
  let workerCowFed = 0;
  let workerCowMilk = 0;
  let workerCowMeat = 0;
  let nextCowBarn: CowBarnState = {
    ...getCowBarnState(prev),
    slots: getCowSlots(getCowBarnState(prev)).map((s) => ({ ...s })),
  };

  if (nextCowBarn.status === 'building') {
    const rem = Math.max(0, nextCowBarn.cyclesRemaining - 1);
    if (rem <= 0) {
      nextCowBarn = {
        ...nextCowBarn,
        status: 'ready',
        cyclesRemaining: 0,
        totalCycles: 0,
        cleanlinessPct: 100,
        needsCleaning: false,
      };
      logs.unshift('Chuồng bò 90m² mái tôn 2 dốc đã hoàn thiện! Sẵn sàng nhập bò sữa & bò thịt.');
    } else {
      nextCowBarn.cyclesRemaining = rem;
    }
  } else if (nextCowBarn.status === 'ready') {
    nextCowBarn.cleanlinessPct = Math.max(25, nextCowBarn.cleanlinessPct - 8);
    if (nextCowBarn.cleanlinessPct < 70) {
      nextCowBarn.needsCleaning = true;
    }

    let cowSlots = getCowSlots(nextCowBarn);

    if (workerActive && worker.tasks.cowBarn) {
      if (nextCowBarn.needsCleaning && balanceVnd >= COW_CLEAN_COST) {
        balanceVnd -= COW_CLEAN_COST;
        inventory.baseFertilizer = (inventory.baseFertilizer ?? 0) + 1;
        nextCowBarn.cleanlinessPct = 100;
        nextCowBarn.needsCleaning = false;
      }

      if (worker.tasks.expandPlot && cowSlots.length < MAX_COW_SLOTS) {
        const expandCost = computeExpandCowSlotPrice(cowSlots.length);
        if (balanceVnd >= expandCost) {
          balanceVnd -= expandCost;
          cowSlots.push(createEmptyCowSlot(cowSlots.length + 1));
          workerExpandedCount += 1;
        }
      }

      const preferBeef =
        worker.tasks.prioritizeRestaurant &&
        (shortages.beef_meat ?? 0) > (shortages.fresh_milk ?? 0);
      const preferDairy =
        worker.tasks.prioritizeRestaurant &&
        (shortages.fresh_milk ?? 0) > (shortages.beef_meat ?? 0);

      for (let i = 0; i < cowSlots.length; i += 1) {
        const slot = cowSlots[i];
        if (!slot.flockType) {
          const desiredType: CowFlockType = preferBeef
            ? 'beef_cattle'
            : preferDairy
              ? 'dairy_cow'
              : i === 0
                ? 'dairy_cow'
                : 'beef_cattle';
          const spec = COW_SPECIES[desiredType];
          if (balanceVnd >= spec.stockPrice) {
            balanceVnd -= spec.stockPrice;
            cowSlots[i] = {
              ...slot,
              flockType: desiredType,
              cowCount: spec.cowCount,
              stage: 0,
              batchesDone: 0,
              fedThisCycle: true,
              hungryCycles: 0,
            };
            workerCowStocked += 1;
          }
        } else if (!slot.fedThisCycle) {
          const spec = COW_SPECIES[slot.flockType];
          if (balanceVnd >= spec.feedCostPerCycle) {
            balanceVnd -= spec.feedCostPerCycle;
            slot.fedThisCycle = true;
            slot.hungryCycles = 0;
            workerCowFed += 1;
          }
        }
      }
    }

    cowSlots = cowSlots.map((slot) => {
      if (!slot.flockType) return slot;
      const spec = COW_SPECIES[slot.flockType];
      const nextSlot = { ...slot };
      if (nextSlot.fedThisCycle) {
        nextSlot.stage += 1;
        nextSlot.hungryCycles = 0;
        nextSlot.fedThisCycle = false;
      } else {
        nextSlot.hungryCycles += 1;
        nextSlot.cowCount = Math.max(1, nextSlot.cowCount - 1);
        if (nextSlot.hungryCycles >= 3) {
          logs.unshift(`Ô bò #${nextSlot.index} (${spec.name}) đã mất đàn do bỏ đói quá 3 cycle!`);
          return createEmptyCowSlot(nextSlot.index);
        }
      }

      const cleanFactor = nextCowBarn.cleanlinessPct >= 70 ? 1 : 0.8;
      if (nextSlot.flockType === 'dairy_cow' && nextSlot.stage >= spec.harvestCycles) {
        const milkKg = Math.max(5, Math.round(spec.yieldPerBatch * (nextSlot.cowCount / spec.cowCount) * cleanFactor * 10) / 10);
        shippingBin.push({
          id: `cow-milk-${nextCycle}-${nextSlot.id}-${Date.now()}`,
          cropId: 'fresh_milk',
          name: 'Sữa bò tươi',
          weightKg: milkKg,
          appearancePct: Math.round(nextCowBarn.cleanlinessPct),
          isOverripe: false,
          unitPriceVnd: spec.baseUnitPriceVnd,
        });
        workerCowMilk += milkKg;
        nextSlot.batchesDone += 1;
        nextSlot.stage = 0;
        if (nextSlot.batchesDone >= spec.maxBatches) {
          return createEmptyCowSlot(nextSlot.index);
        }
      } else if (
        nextSlot.flockType === 'beef_cattle' &&
        nextSlot.stage >= spec.harvestCycles &&
        workerActive &&
        worker.tasks.cowBarn
      ) {
        const weightKg = Math.round(nextSlot.cowCount * spec.yieldPerBatch * cleanFactor * 10) / 10;
        shippingBin.push({
          id: `cow-meat-${nextCycle}-${nextSlot.id}-${Date.now()}`,
          cropId: 'beef_meat',
          name: 'Thịt bò',
          weightKg,
          appearancePct: Math.round(nextCowBarn.cleanlinessPct),
          isOverripe: false,
          unitPriceVnd: spec.baseUnitPriceVnd,
        });
        workerCowMeat += 1;
        return createEmptyCowSlot(nextSlot.index);
      }

      return nextSlot;
    });

    // Pre-feed occupied cow slots for the new cycle when Farm Worker manages Cow Barn
    if (workerActive && worker.tasks.cowBarn) {
      for (const slot of cowSlots) {
        if (slot.flockType && !slot.fedThisCycle) {
          const spec = COW_SPECIES[slot.flockType];
          if (balanceVnd >= spec.feedCostPerCycle) {
            balanceVnd -= spec.feedCostPerCycle;
            slot.fedThisCycle = true;
            slot.hungryCycles = 0;
            workerCowFed += 1;
          }
        }
      }
    }

    // Advance Cheese Vat fermentation & optional Farm Worker auto-harvest / auto-load
    let nextVat: CowCheeseVatState = nextCowBarn.cheeseVat
      ? { ...nextCowBarn.cheeseVat }
      : { active: false, targetKind: 'mozzarella_cheese', cyclesElapsed: 0, milkUsedKg: 0 };

    if (nextVat.active) {
      nextVat.cyclesElapsed += 1;
      const goalSpec = COW_CHEESE_RECIPES[nextVat.targetKind];
      if (workerActive && worker.tasks.cowBarn && nextVat.cyclesElapsed >= goalSpec.ageCycles) {
        const cleanFactor = nextCowBarn.cleanlinessPct >= 70 ? 1 : 0.9;
        const weightKg = Math.round(goalSpec.outputKg * cleanFactor * 10) / 10;
        shippingBin.push({
          id: `cow-cheese-${nextCycle}-${Date.now()}`,
          cropId: goalSpec.id,
          name: goalSpec.name,
          weightKg,
          appearancePct: Math.round(nextCowBarn.cleanlinessPct),
          isOverripe: false,
          unitPriceVnd: goalSpec.basePricePerKg,
        });
        logs.unshift(`Bể ủ Phô Mai hoàn thành ${weightKg}kg ${goalSpec.name} vào Shipping Bin!`);
        nextVat = { active: false, targetKind: nextVat.targetKind, cyclesElapsed: 0, milkUsedKg: 0 };
      } else if (nextVat.cyclesElapsed === goalSpec.ageCycles) {
        logs.unshift(`Bể ủ Phô Mai đã chín đủ mốc ${goalSpec.name}! Hãy vào Chuồng bò thu hoạch.`);
      }
    }

    if (!nextVat.active && workerActive && worker.tasks.cowBarn && nextCowBarn.autoCheeseTarget) {
      const autoSpec = COW_CHEESE_RECIPES[nextCowBarn.autoCheeseTarget];
      const consumed = consumeFreshMilkFromStocks(shippingBin, undefined, autoSpec.milkInputKg);
      if (consumed) {
        shippingBin.length = 0;
        shippingBin.push(...consumed.nextBin);
        nextVat = {
          active: true,
          targetKind: autoSpec.id,
          cyclesElapsed: 0,
          milkUsedKg: autoSpec.milkInputKg,
        };
        logs.unshift(`Nhân viên tự đổ ${autoSpec.milkInputKg}kg sữa vào Bể ủ ${autoSpec.name}.`);
      }
    }

    nextCowBarn.cheeseVat = nextVat;
    nextCowBarn.slots = cowSlots;
  }

  const worldResult = advanceWorldOneCycle(getWorldState(prev), weather);
  for (let i = worldResult.logs.length - 1; i >= 0; i -= 1) {
    logs.unshift(worldResult.logs[i]);
  }
  let nextWorld = worldResult.world;
  let workerWorldTrips = 0;

  if (workerActive && worker.tasks.worldExplore) {
    const hasRod = (inventory.fishing_rod ?? 0) > 0;
    const allWorldSpecs = Object.values(DEFAULT_WORLD_ITEMS);
    const eligibleActivities: Array<{ locId: WorldLocationId; actId: WorldActivityId; score: number }> = [];

    for (const loc of WORLD_LOCATIONS) {
      for (const actId of loc.directActivities) {
        if (activityRequiresFishingRod(actId) && !hasRod) continue;
        const cost = getActivityStaminaCost(loc.id, actId);
        const matchingDrops = allWorldSpecs.filter(
          (it) => it.locations.includes(loc.id) && it.activities.includes(actId),
        );
        const avgValue =
          matchingDrops.length > 0
            ? matchingDrops.reduce((sum, it) => {
                const avgQty = (it.minQty + it.maxQty) / 2;
                const sBonus = season === 'rainy' ? it.rainyBonus : it.dryBonus;
                const mMult = marketMultipliers?.[it.id] ?? 1;
                return sum + avgQty * it.basePriceVnd * sBonus * mMult;
              }, 0) / matchingDrops.length
            : 0;
        eligibleActivities.push({
          locId: loc.id,
          actId,
          score: avgValue / Math.max(1, cost),
        });
      }
    }

    eligibleActivities.sort((a, b) => b.score - a.score);
    let tempState: GardenState = {
      ...prev,
      season,
      weather,
      inventory,
      shippingBin,
      worldExploration: nextWorld,
      logs,
    };

    for (let trip = 0; trip < 2; trip += 1) {
      const currentStamina = getWorldState(tempState).stamina;
      const chosen = eligibleActivities.find((a) => currentStamina >= getActivityStaminaCost(a.locId, a.actId));
      if (!chosen) break;
      tempState = performWorldActivity(tempState, chosen.locId, chosen.actId, DEFAULT_WORLD_ITEMS, rng);
      workerWorldTrips += 1;
    }

    if (worker.tasks.harvest || worker.tasks.sell) {
      tempState = shipWorldBagToBin(tempState);
      shippingBin.length = 0;
      shippingBin.push(...tempState.shippingBin);
    }
    nextWorld = getWorldState(tempState);
  }

  let nextFarmWorker: FarmWorkerState = {
    ...worker,
    tasks: { ...worker.tasks },
  };
  if (workerActive) {
    let workerSoldCount = 0;
    let workerSoldEarned = 0;
    if (worker.tasks.sell && shippingBin.length > 0) {
      workerSoldCount = shippingBin.length;
      workerSoldEarned = shippingBin.reduce((sum, item) => {
        const mult = marketMultipliers?.[item.cropId] ?? 1;
        return sum + Math.round(item.weightKg * item.unitPriceVnd * mult);
      }, 0);
      balanceVnd += workerSoldEarned;
      shippingBin.length = 0;
    }

    const doneParts: string[] = [];
    if (workerExpandedCount > 0) doneParts.push(`mua thêm ${workerExpandedCount} ô đất`);
    if (workerEquippedCount > 0) doneParts.push(`gắn ${workerEquippedCount} phụ kiện`);
    if (workerPlantedCount > 0) doneParts.push(`trồng ${workerPlantedCount} ô (ROI cao nhất)`);
    if (workerBaseFertCount > 0) doneParts.push(`bón lót ${workerBaseFertCount} ô`);
    if (workerTopFertCount > 0) doneParts.push(`bón thúc ${workerTopFertCount} ô`);
    if (workerWateredCount > 0) doneParts.push(`tưới ${workerWateredCount} ô`);
    if (workerPestClearedCount > 0) doneParts.push(`bắt sâu ${workerPestClearedCount} ô`);
    if (workerHarvestedCount > 0) {
      doneParts.push(
        workerSeedHarvestedCount > 0
          ? `thu hoạch ${workerHarvestedCount} ô (${workerSeedHarvestedCount} ô lấy hạt)`
          : `thu hoạch ${workerHarvestedCount} ô`,
      );
    }
    if (workerFishStocked > 0) doneParts.push(`thả giống ${workerFishStocked} lồng cá`);
    if (workerFishFed > 0) doneParts.push(`cho ăn ${workerFishFed} lồng cá`);
    if (workerFishHarvested > 0) doneParts.push(`thu hoạch ${workerFishHarvested} lồng cá`);
    if (workerCoopStocked > 0) doneParts.push(`thả ${workerCoopStocked} đàn gà`);
    if (workerCoopFed > 0) doneParts.push(`cho ăn ${workerCoopFed} ô gà`);
    if (workerCoopEggs > 0) doneParts.push(`thu ${workerCoopEggs} trứng gà`);
    if (workerCoopMeat > 0) doneParts.push(`xuất ${workerCoopMeat} ô gà thịt`);
    if (workerDuckStocked > 0) doneParts.push(`thả ${workerDuckStocked} đàn vịt`);
    if (workerDuckFed > 0) doneParts.push(`cho ăn ${workerDuckFed} ô vịt`);
    if (workerDuckEggs > 0) doneParts.push(`thu ${workerDuckEggs} trứng vịt`);
    if (workerDuckMeat > 0) doneParts.push(`xuất ${workerDuckMeat} ô vịt thịt`);
    if (workerCowStocked > 0) doneParts.push(`nhập ${workerCowStocked} ô bò`);
    if (workerCowFed > 0) doneParts.push(`cho ăn ${workerCowFed} ô bò`);
    if (workerCowMilk > 0) doneParts.push(`vắt ${workerCowMilk}kg sữa bò`);
    if (workerCowMeat > 0) doneParts.push(`xuất ${workerCowMeat} ô bò thịt`);
    if (workerWorldTrips > 0) doneParts.push(`khai phá Thế giới (${workerWorldTrips} chuyến)`);
    if (workerSoldCount > 0) {
      doneParts.push(`bán ${workerSoldCount} lô (+${workerSoldEarned.toLocaleString('en-US')} đ)`);
    }
    if (doneParts.length > 0) {
      logs.unshift(`Nhân viên làm vườn: ${doneParts.join(', ')}.`);
    }

    const remaining = Math.max(0, worker.cyclesRemaining - 1);
    if (remaining <= 0) {
      if (worker.autoRenew && balanceVnd >= SHOP_PRICES.hireWorker) {
        balanceVnd -= SHOP_PRICES.hireWorker;
        nextFarmWorker.hired = true;
        nextFarmWorker.cyclesRemaining = SEASON_LENGTH_CYCLES;
        logs.unshift(
          `Nhân viên tự động gia hạn thêm 1 mùa (${SEASON_LENGTH_CYCLES} cycle, -${SHOP_PRICES.hireWorker.toLocaleString('en-US')} đ).`,
        );
      } else {
        nextFarmWorker.hired = false;
        nextFarmWorker.cyclesRemaining = 0;
        logs.unshift('Hết hạn thuê nhân viên làm vườn (500,000 đ/mùa). Hãy thuê lại nếu cần!');
      }
    } else {
      nextFarmWorker.cyclesRemaining = remaining;
    }
  }

  const fbAdvance = advanceFlowerBackyardOneCycle(
    prev.flowerBackyard,
    hasPerennial,
    weather === 'rain',
    rng,
  );
  if (fbAdvance.logs.length > 0) {
    logs.unshift(...fbAdvance.logs);
  }
  let nextFlowerBackyard = fbAdvance.state;

  const settledRestaurant = prev.restaurant
    ? settleRestaurantCycle(getRestaurantState(prev.restaurant), balanceVnd, prev.cycle)
    : null;
  let nextRestaurant = settledRestaurant ? settledRestaurant.state : prev.restaurant;
  if (settledRestaurant) {
    balanceVnd = settledRestaurant.nextBalanceVnd;
    if (settledRestaurant.summaryLog) {
      logs.unshift(settledRestaurant.summaryLog);
    }
  }
  if (nextRestaurant && (nextRestaurant.flowerDecorCyclesLeft ?? 0) > 0) {
    const nextDecorCycles = Math.max(0, (nextRestaurant.flowerDecorCyclesLeft ?? 0) - 1);
    nextRestaurant = {
      ...nextRestaurant,
      flowerDecorCyclesLeft: nextDecorCycles,
      flowerDecorName: nextDecorCycles > 0 ? nextRestaurant.flowerDecorName : null,
    };
  }

  if (workerActive) {
    const fbAuto = runWorkerFlowerAndApiaryAutomation({
      flowerBackyard: nextFlowerBackyard,
      balanceVnd,
      waterLevel,
      waterSource: prev.waterSource,
      tasks: worker.tasks,
      ...(nextRestaurant
        ? {
            bistroFridge: nextRestaurant.fridge,
            bistroFridgeCapacity: nextRestaurant.fridgeCapacity,
            bistroDecor: {
              cyclesLeft: nextRestaurant.flowerDecorCyclesLeft ?? 0,
              flowerName: nextRestaurant.flowerDecorName ?? null,
            },
          }
        : {}),
    });
    nextFlowerBackyard = fbAuto.flowerBackyard;
    balanceVnd = fbAuto.balanceVnd;
    waterLevel = fbAuto.waterLevel;
    if (nextRestaurant && (fbAuto.bistroFridge || fbAuto.bistroDecor)) {
      nextRestaurant = {
        ...nextRestaurant,
        ...(fbAuto.bistroFridge ? { fridge: fbAuto.bistroFridge } : {}),
        ...(fbAuto.bistroDecor
          ? {
              flowerDecorCyclesLeft: fbAuto.bistroDecor.cyclesLeft,
              flowerDecorName: fbAuto.bistroDecor.flowerName,
            }
          : {}),
      };
    }
    if (fbAuto.summaryParts.length > 0) {
      logs.unshift(`Nhân viên Sân Sau: ${fbAuto.summaryParts.join(', ')}.`);
    }
  }

  return {
    ...prev,
    balanceVnd,
    cycle: nextCycle,
    season,
    weather,
    waterLevel,
    unlockedAnnualPlots,
    fishPond: nextFishPond,
    chickenCoop: nextChickenCoop,
    duckCoop: nextDuckCoop,
    cowBarn: nextCowBarn,
    farmWorker: nextFarmWorker,
    worldExploration: nextWorld,
    restaurant: nextRestaurant,
    flowerBackyard: nextFlowerBackyard,
    hasBirds,
    inventory,
    shippingBin,
    plots,
    logs: logs.slice(0, 30),
    lastTickMs: prev.lastTickMs + CYCLE_DURATION_MS,
  };
}

const SHOP_SUPPLY_LABELS: Record<string, { price: number; label: string }> = {
  baseFertilizer: { price: SHOP_PRICES.baseFertilizer, label: 'Phân bón lót' },
  topFertilizer: { price: SHOP_PRICES.topFertilizer, label: 'Phân bón thúc' },
  nurseryTray: { price: SHOP_PRICES.nurseryTray, label: 'Rổ ươm' },
  pesticide: { price: SHOP_PRICES.pesticide, label: 'Thuốc trừ sâu' },
  fishing_rod: { price: WORLD_TOOL_PRICES.fishing_rod, label: 'Cần câu' },
  crab_trap: { price: WORLD_TOOL_PRICES.crab_trap, label: 'Bẫy cua' },
  fish_trap: { price: WORLD_TOOL_PRICES.fish_trap, label: 'Bẫy cá (Lờ cá)' },
  fishing_net: { price: WORLD_TOOL_PRICES.fishing_net, label: 'Lưới đánh cá' },
};

/**
 * @brief Applies any authoritative GardenActionPayload against a GardenState without client trust.
 * @param prev Current GardenState.
 * @param action Discriminated GardenActionPayload.
 * @param cropsCatalog Active crop catalog (from D1 or CROPS fallback).
 * @param worldItems Active world exploration items catalog.
 * @param marketMultipliers Live Market price multipliers keyed by itemId (used for sell_shipping_bin).
 * @return Next GardenState, ok flag, and concise actionLog string.
 */
export function applyGardenActionPure(
  prev: GardenState,
  action: GardenActionPayload,
  cropsCatalog: Record<string, CropSpec> = CROPS,
  worldItems: Record<string, WorldItemSpec> = DEFAULT_WORLD_ITEMS,
  marketMultipliers: Record<string, number> = {},
): { state: GardenState; ok: boolean; actionLog: string } {
  const fail = (msg: string): { state: GardenState; ok: boolean; actionLog: string } => ({
    state: {
      ...prev,
      logs: [msg, ...prev.logs].slice(0, 30),
    },
    ok: false,
    actionLog: msg,
  });

  const succeed = (
    nextState: GardenState,
    msg?: string,
  ): { state: GardenState; ok: boolean; actionLog: string } => ({
    state: msg
      ? {
          ...nextState,
          logs: [msg, ...nextState.logs].slice(0, 30),
        }
      : nextState,
    ok: true,
    actionLog: msg ?? nextState.logs[0] ?? `Garden ${action.type}`,
  });

  if (isFlowerBackyardAction(action)) {
    const rest = getRestaurantState(prev.restaurant);
    const res = applyFlowerBackyardAction(
      {
        balanceVnd: prev.balanceVnd,
        waterLevel: prev.waterLevel,
        flowerBackyard: prev.flowerBackyard,
        bistroFridge: rest.fridge,
        bistroFridgeCapacity: rest.fridgeCapacity,
        bistroDecor: {
          cyclesLeft: rest.flowerDecorCyclesLeft ?? 0,
          flowerName: rest.flowerDecorName ?? null,
        },
      },
      action,
    );
    if (!res.ok) return fail(res.actionLog);
    const nextRest =
      res.bistroFridge || res.bistroDecor
        ? {
            ...rest,
            ...(res.bistroFridge ? { fridge: res.bistroFridge } : {}),
            ...(res.bistroDecor
              ? {
                  flowerDecorCyclesLeft: res.bistroDecor.cyclesLeft,
                  flowerDecorName: res.bistroDecor.flowerName,
                }
              : {}),
          }
        : prev.restaurant;
    return succeed(
      {
        ...prev,
        balanceVnd: res.balanceVnd,
        waterLevel: res.waterLevel,
        flowerBackyard: res.flowerBackyard,
        ...(nextRest ? { restaurant: nextRest } : {}),
      },
      res.actionLog,
    );
  }

  const fromHelper = (
    nextState: GardenState,
  ): { state: GardenState; ok: boolean; actionLog: string } => {
    const unchanged =
      nextState === prev ||
      (nextState.balanceVnd === prev.balanceVnd &&
        nextState.inventory === prev.inventory &&
        nextState.shippingBin === prev.shippingBin &&
        nextState.fishPond === prev.fishPond &&
        nextState.chickenCoop === prev.chickenCoop &&
        nextState.duckCoop === prev.duckCoop &&
        nextState.cowBarn === prev.cowBarn &&
        nextState.farmWorker === prev.farmWorker &&
        nextState.worldExploration === prev.worldExploration &&
        nextState.restaurant === prev.restaurant &&
        nextState.plots === prev.plots);
    if (unchanged) {
      return {
        state: nextState,
        ok: false,
        actionLog: nextState.logs[0] ?? 'Thao tác không thể thực hiện.',
      };
    }
    return succeed(nextState);
  };

  const updateSinglePlot = (
    plotId: string,
    updater: (plot: GardenPlot) => GardenPlot,
    logMsg: string,
    patch?: Partial<GardenState>,
  ) =>
    succeed(
      {
        ...prev,
        ...patch,
        plots: prev.plots.map((p) => (p.id === plotId ? updater(p) : p)),
      },
      logMsg,
    );

  switch (action.type) {
    case 'refill_water': {
      if (prev.waterSource === 'clean' && prev.balanceVnd < SHOP_PRICES.cleanWaterRefill) {
        return fail('Không đủ tiền mua nước sạch!');
      }
      const msg =
        prev.waterSource === 'well'
          ? 'Đã múc đầy bình từ giếng (Miễn phí).'
          : `Đã nạp nước sạch (-${SHOP_PRICES.cleanWaterRefill.toLocaleString('en-US')} đ).`;
      return succeed(
        {
          ...prev,
          balanceVnd:
            prev.waterSource === 'clean'
              ? prev.balanceVnd - SHOP_PRICES.cleanWaterRefill
              : prev.balanceVnd,
          waterLevel: prev.maxWater,
        },
        msg,
      );
    }

    case 'dig_well': {
      if (prev.waterSource === 'well') {
        return fail('Vườn đã có giếng nước ngầm!');
      }
      if (prev.balanceVnd < SHOP_PRICES.digWell) {
        return fail(`Không đủ tiền đào giếng (cần ${SHOP_PRICES.digWell.toLocaleString('en-US')} đ).`);
      }
      return succeed(
        {
          ...prev,
          balanceVnd: prev.balanceVnd - SHOP_PRICES.digWell,
          waterSource: 'well',
          waterLevel: prev.maxWater,
        },
        `Đã đào giếng thành công (-${SHOP_PRICES.digWell.toLocaleString('en-US')} đ)!`,
      );
    }

    case 'till_plot': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      if (!plot || plot.tilled || plot.zone !== 'annual') {
        return fail('Ô đất không thể cuốc.');
      }
      return updateSinglePlot(
        plot.id,
        (p) => ({ ...p, tilled: true }),
        `Đã cuốc đất Plot #${plot.index}.`,
      );
    }

    case 'base_fertilize': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      const cnt = prev.inventory.baseFertilizer ?? 0;
      if (!plot || plot.baseFertilized || cnt <= 0) {
        return fail('Không đủ phân bón lót hoặc plot đã bón lót.');
      }
      return updateSinglePlot(
        plot.id,
        (p) => ({
          ...p,
          baseFertilized: true,
          fertility: Math.round((p.fertility + 0.1) * 100) / 100,
        }),
        `Đã bón lót cải tạo đất Plot #${plot.index}.`,
        { inventory: { ...prev.inventory, baseFertilizer: cnt - 1 } },
      );
    }

    case 'top_fertilize': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      const cnt = prev.inventory.topFertilizer ?? 0;
      if (!plot || !plot.cropId || plot.topFertilized || cnt <= 0) {
        return fail('Không thể bón thúc cho ô đất này.');
      }
      return updateSinglePlot(
        plot.id,
        (p) => ({ ...p, topFertilized: true }),
        `Đã bón thúc Plot #${plot.index}.`,
        { inventory: { ...prev.inventory, topFertilizer: cnt - 1 } },
      );
    }

    case 'clear_pest': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      if (!plot || !plot.hasPest) {
        return fail('Ô đất không có sâu bệnh.');
      }
      return updateSinglePlot(
        plot.id,
        (p) => ({ ...p, hasPest: false }),
        `Đã bắt sâu trên Plot #${plot.index}.`,
      );
    }

    case 'thin_perennial_fruit': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      const spec = plot?.cropId ? cropsCatalog[plot.cropId] : undefined;
      if (!plot || !spec?.isPerennial || !plot.hasFruit) {
        return fail('Không có quả trên cây lâu năm để dưỡng cây.');
      }
      return updateSinglePlot(
        plot.id,
        (p) => ({ ...p, hasFruit: false, stage: Math.min(100, p.stage + 1) }),
        `Đã vặt quả dưỡng cây ${spec.name} (+1 Stage).`,
      );
    }

    case 'water_plot': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      if (!plot || !plot.cropId) {
        return fail('Chọn ô đất đang trồng cây để tưới.');
      }
      if (prev.waterSource === 'clean' && prev.waterLevel <= 0) {
        return fail('Bình hết nước! Hãy nạp nước sạch hoặc đào giếng.');
      }
      return updateSinglePlot(
        plot.id,
        (p) => ({ ...p, wateredThisCycle: true, dryCycles: 0 }),
        `Đã tưới nước Plot #${plot.index}.`,
        prev.waterSource === 'clean' ? { waterLevel: Math.max(0, prev.waterLevel - 1) } : undefined,
      );
    }

    case 'plant_plot': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      const spec = cropsCatalog[action.cropId];
      if (!plot || plot.cropId || !spec || spec.zone !== plot.zone) {
        return fail('Ô đất hoặc giống cây không hợp lệ để gieo trồng.');
      }
      if (!plot.tilled && plot.zone === 'annual') {
        return fail('Hãy dùng Cuốc để cuốc đất trước khi gieo!');
      }
      if (spec.needsTrellis && !plot.attachments.includes('trellis')) {
        return fail(`${spec.name} cần gắn Giàn leo trước khi trồng!`);
      }
      const invKey = `seed_${spec.id}`;
      const availableSeeds = prev.inventory[invKey] ?? 0;
      if (availableSeeds <= 0) {
        return fail(`Hết giống ${spec.name}! Hãy vào Thị trấn mua thêm.`);
      }
      const capacity = spec.isPerennial ? 1 : computePlotPlantCapacity(spec.spacingCm);
      const usedSeeds = Math.min(availableSeeds, capacity);
      const trays = prev.inventory.nurseryTray ?? 0;
      const actuallyUsedTray = !spec.isPerennial && Boolean(action.useNurseryTray) && trays > 0;
      const survivalFactor = spec.isPerennial ? 1 : actuallyUsedTray ? 1 : 0.72;
      const plantCount = Math.max(1, Math.round(usedSeeds * survivalFactor));
      const densityPct = Math.max(1, Math.round((plantCount / capacity) * 100));
      const remainingSeeds = availableSeeds - usedSeeds;
      const nextInv = { ...prev.inventory, [invKey]: remainingSeeds };
      if (actuallyUsedTray) {
        nextInv.nurseryTray = trays - 1;
      }

      return updateSinglePlot(
        plot.id,
        (p) => ({
          ...p,
          cropId: spec.id,
          stage: spec.isPerennial ? 1 : 0,
          usedTray: actuallyUsedTray,
          densityPct,
          plantCount,
          fruitCount: spec.isPerennial ? 12 : 0,
          appearancePct: 100,
          dryCycles: 0,
          hasPest: false,
          wasPestBitten: false,
          hasFruit: Boolean(spec.isPerennial),
          fruitTimer: 0,
          harvestCount: 0,
        }),
        `Đã gieo ${usedSeeds.toLocaleString()} hạt ${spec.name} trên Plot #${plot.index} → Mọc ${plantCount.toLocaleString()}/${capacity.toLocaleString()} cây (${densityPct}%). Còn lại: ${remainingSeeds.toLocaleString()} hạt.`,
        { inventory: nextInv },
      );
    }

    case 'harvest_plot': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      const spec = plot?.cropId ? cropsCatalog[plot.cropId] : undefined;
      if (!plot || !spec) {
        return fail('Ô đất chưa có cây trưởng thành để thu hoạch.');
      }
      if (spec.isPerennial) {
        if (!plot.hasFruit) return fail('Cây lâu năm chưa có quả để thu.');
        const fbBuff = getFlowerBackyardOrchardBuff(prev.flowerBackyard);
        const baseWeightKg = estimateHarvestWeightKg(spec, plot);
        const weightKg = Math.round(baseWeightKg * fbBuff.yieldMultiplier * 10) / 10;
        const unitPrice = computeHarvestUnitPrice(spec, plot, false);
        const item: HarvestItem = {
          id: `harv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          cropId: spec.id,
          name: spec.name,
          weightKg,
          appearancePct: plot.appearancePct,
          isOverripe: false,
          unitPriceVnd: unitPrice,
        };
        return updateSinglePlot(
          plot.id,
          (p) => ({ ...p, hasFruit: false, fruitCount: 0, fruitTimer: 0 }),
          `Thu hoạch ${plot.fruitCount || 12} quả (${weightKg}kg) ${spec.name} vào Shipping Bin.`,
          { shippingBin: [...prev.shippingBin, item] },
        );
      }

      const forSeeds = Boolean(action.forSeeds);
      const readyHarvest = plot.stage >= spec.harvestCycles;
      const readySeed = spec.seedCycles !== null && plot.stage >= spec.seedCycles;
      if ((!forSeeds && !readyHarvest) || (forSeeds && !readySeed)) {
        return fail('Cây chưa đạt giai đoạn thu hoạch tương ứng.');
      }

      const weightKg = estimateHarvestWeightKg(spec, plot);
      const harvestedSeeds = forSeeds ? estimateSeedHarvestCount(spec, plot) : 0;
      const pricePerKg = computeHarvestUnitPrice(spec, plot, forSeeds);
      const item: HarvestItem = {
        id: `harv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        cropId: spec.id,
        name: forSeeds ? `${spec.name} (Lấy hạt)` : spec.name,
        weightKg,
        appearancePct: plot.appearancePct,
        isOverripe: forSeeds,
        unitPriceVnd: pricePerKg,
      };
      const nextInv = { ...prev.inventory };
      if (forSeeds && harvestedSeeds > 0) {
        nextInv[`seed_${spec.id}`] = (nextInv[`seed_${spec.id}`] ?? 0) + harvestedSeeds;
      }
      const nextHarvestCount = plot.harvestCount + 1;
      const dies = forSeeds || nextHarvestCount >= spec.maxHarvests;

      return updateSinglePlot(
        plot.id,
        (p) =>
          dies
            ? clearCropFromPlot(p)
            : { ...p, stage: Math.max(1, spec.harvestCycles - 6), harvestCount: nextHarvestCount },
        forSeeds
          ? `Thu hạt ${spec.name} (+${harvestedSeeds.toLocaleString()} hạt từ ${getPlotPlantCount(spec, plot).toLocaleString()} cây) & chuyển thân cây vào Shipping Bin (giá 1/10).`
          : `Thu hoạch ${weightKg}kg ${spec.name} (Ngoại hình ${plot.appearancePct}%${!spec.isPerennial && plot.wasPestBitten ? ', từng bị sâu cắn -10% giá' : ''}) vào Shipping Bin.`,
        { shippingBin: [...prev.shippingBin, item], inventory: nextInv },
      );
    }

    case 'attach_plot': {
      const plot = prev.plots.find((p) => p.id === action.plotId);
      const kind = action.kind as AttachmentKind;
      const spec = PLOT_ATTACHMENTS[kind];
      if (!plot || !spec || plot.attachments.includes(kind)) {
        return fail('Phụ kiện không hợp lệ hoặc đã gắn sẵn trên plot.');
      }
      const invCount = prev.inventory[kind] ?? 0;
      if (invCount <= 0) {
        return fail(`Chưa có phụ kiện ${spec.name} trong túi. Hãy mua ở Thị trấn!`);
      }
      const canAutoWater =
        (kind === 'sprinkler' || kind === 'drip_line') &&
        (prev.waterSource === 'well' || prev.waterLevel > 0);
      return updateSinglePlot(
        plot.id,
        (p) => ({
          ...p,
          attachments: [...p.attachments, kind],
          ...(kind === 'net' ? { hasPest: false } : {}),
          ...(canAutoWater ? { wateredThisCycle: true, dryCycles: 0 } : {}),
        }),
        `Đã gắn ${spec.name} lên Plot #${plot.index}.`,
        { inventory: { ...prev.inventory, [kind]: invCount - 1 } },
      );
    }

    case 'set_plot_worker_config': {
      const nextState = setPlotWorkerConfig(prev, action.plotId, {
        workerCropId: action.workerCropId,
        workerHarvestMode: action.workerHarvestMode,
      });
      return succeed(nextState);
    }

    case 'buy_shop_item': {
      const qty = Math.max(1, Math.min(100, Math.round(Number(action.qty ?? 1) || 1)));
      const attachmentSpec = PLOT_ATTACHMENTS[action.itemKey as AttachmentKind];
      const supplyMeta =
        attachmentSpec
          ? { price: attachmentSpec.price, label: attachmentSpec.name }
          : SHOP_SUPPLY_LABELS[action.itemKey];
      if (!supplyMeta) {
        return fail(`Vật tư không hợp lệ: ${action.itemKey}`);
      }
      const totalCost = supplyMeta.price * qty;
      if (prev.balanceVnd < totalCost) {
        return fail(`Không đủ tiền mua ${supplyMeta.label} (cần ${totalCost.toLocaleString('en-US')} đ).`);
      }
      return succeed(
        {
          ...prev,
          balanceVnd: prev.balanceVnd - totalCost,
          inventory: {
            ...prev.inventory,
            [action.itemKey]: (prev.inventory[action.itemKey] ?? 0) + qty,
          },
        },
        `Đã mua ${qty}x ${supplyMeta.label} (-${totalCost.toLocaleString('en-US')} đ).`,
      );
    }

    case 'buy_seed_packet': {
      const crop = cropsCatalog[action.cropId];
      if (!crop) {
        return fail(`Giống cây không tồn tại: ${action.cropId}`);
      }
      const isLarge = Boolean(action.large) && !crop.isPerennial;
      const cost = isLarge ? crop.largePacketPrice : crop.packetPrice;
      const seedCount = crop.packetSize * (isLarge ? 5 : 1);
      if (prev.balanceVnd < cost) {
        return fail(`Không đủ tiền mua giống ${crop.name} (cần ${cost.toLocaleString('en-US')} đ).`);
      }
      const key = `seed_${crop.id}`;
      return succeed(
        {
          ...prev,
          balanceVnd: prev.balanceVnd - cost,
          inventory: {
            ...prev.inventory,
            [key]: (prev.inventory[key] ?? 0) + seedCount,
          },
        },
        `Đã mua ${seedCount}x ${crop.isPerennial ? 'Cây giống' : 'Hạt'} ${crop.name} (-${cost.toLocaleString('en-US')} đ).`,
      );
    }

    case 'craft_mulch':
      return fromHelper(craftMulchFromRiceHusk(prev));

    case 'expand_plot': {
      const zone = action.zone;
      const currentCount =
        zone === 'annual'
          ? prev.unlockedAnnualPlots
          : prev.plots.filter((p) => p.zone === zone).length;
      const maxCount =
        zone === 'annual'
          ? MAX_ANNUAL_PLOTS
          : zone === 'perennial'
            ? MAX_PERENNIAL_PLOTS
            : MAX_WETLAND_PLOTS;
      if (currentCount >= maxCount) {
        return fail(`Đã mở tối đa ${maxCount} ô đất khu vực ${zone}.`);
      }
      const price = computeExpandPlotPrice(currentCount, zone);
      if (prev.balanceVnd < price) {
        return fail(`Không đủ tiền mở rộng đất (cần ${price.toLocaleString('en-US')} đ).`);
      }
      const nextIdx = currentCount + 1;
      const zoneLabel =
        zone === 'annual' ? 'Plot' : zone === 'perennial' ? 'Bãi lâu năm Plot' : 'Bãi ngập nước Plot';
      return succeed(
        {
          ...prev,
          balanceVnd: prev.balanceVnd - price,
          unlockedAnnualPlots: zone === 'annual' ? nextIdx : prev.unlockedAnnualPlots,
          plots: [...prev.plots, createEmptyPlot(zone, nextIdx)],
        },
        `Đã mở rộng thêm ${zoneLabel} #${nextIdx} (-${price.toLocaleString('en-US')} đ).`,
      );
    }

    case 'sell_shipping_bin': {
      if (prev.shippingBin.length === 0) {
        return fail('Shipping Bin đang trống.');
      }
      const totalEarned = prev.shippingBin.reduce((sum, item) => {
        const mult = marketMultipliers[item.cropId] ?? 1;
        return sum + Math.round(item.weightKg * item.unitPriceVnd * mult);
      }, 0);
      return succeed(
        {
          ...prev,
          balanceVnd: prev.balanceVnd + totalEarned,
          shippingBin: [],
        },
        `Shipping Bin đã bán xong (theo giá Market): +${totalEarned.toLocaleString('en-US')} đ!`,
      );
    }

    case 'transfer_to_fridge':
      return fromHelper(transferShippingBinToFridge(prev, action.targetCropId));
    case 'hire_worker':
      return fromHelper(hireFarmWorker(prev));
    case 'toggle_worker_task':
      return fromHelper(toggleFarmWorkerTask(prev, action.task as keyof FarmWorkerTasks));
    case 'toggle_worker_auto_renew':
      return fromHelper(toggleFarmWorkerAutoRenew(prev));
    case 'fish_pond_build':
      return fromHelper(startFishPondConstruction(prev));
    case 'fish_pond_treat':
      return fromHelper(treatNewFishPond(prev));
    case 'fish_pond_pump':
      return fromHelper(startFishPondPumping(prev));
    case 'fish_pond_season_water':
      return fromHelper(treatFishPondSeasonWater(prev));
    case 'fish_pond_expand':
      return fromHelper(expandFishPondCage(prev));
    case 'fish_pond_stock':
      return fromHelper(stockFishCage(prev, action.cageId, action.speciesId));
    case 'fish_pond_feed':
      return fromHelper(feedFishCage(prev, action.cageId));
    case 'fish_pond_harvest':
      return fromHelper(harvestFishCage(prev, action.cageId));
    case 'chicken_buy_materials':
      return fromHelper(buyMissingCoopMaterials(prev));
    case 'chicken_build':
      return fromHelper(startChickenCoopConstruction(prev));
    case 'chicken_clean':
      return fromHelper(cleanChickenCoopBedding(prev));
    case 'chicken_expand':
      return fromHelper(expandChickenCoopSlot(prev));
    case 'chicken_incubate':
      return fromHelper(startChickenIncubation(prev));
    case 'chicken_stock':
      return fromHelper(stockChickenSlot(prev, action.slotId, action.flockType));
    case 'chicken_feed':
      return fromHelper(feedChickenSlot(prev, action.slotId));
    case 'chicken_harvest':
      return fromHelper(harvestChickenSlot(prev, action.slotId));
    case 'duck_buy_materials':
      return fromHelper(buyMissingDuckMaterials(prev));
    case 'duck_build':
      return fromHelper(startDuckCoopConstruction(prev));
    case 'duck_clean':
      return fromHelper(cleanDuckCoopBedding(prev));
    case 'duck_expand':
      return fromHelper(expandDuckCoopSlot(prev));
    case 'duck_incubate':
      return fromHelper(startDuckIncubation(prev));
    case 'duck_stock':
      return fromHelper(stockDuckSlot(prev, action.slotId, action.flockType));
    case 'duck_feed':
      return fromHelper(feedDuckSlot(prev, action.slotId));
    case 'duck_harvest':
      return fromHelper(harvestDuckSlot(prev, action.slotId));
    case 'cow_buy_materials':
      return fromHelper(buyMissingCowMaterials(prev));
    case 'cow_build':
      return fromHelper(startCowBarnConstruction(prev));
    case 'cow_clean':
      return fromHelper(cleanCowBarn(prev));
    case 'cow_expand':
      return fromHelper(expandCowBarnSlot(prev));
    case 'cow_stock':
      return fromHelper(stockCowSlot(prev, action.slotId, action.flockType));
    case 'cow_feed':
      return fromHelper(feedCowSlot(prev, action.slotId));
    case 'cow_harvest':
      return fromHelper(harvestCowSlot(prev, action.slotId));
    case 'cow_cheese_start':
      return fromHelper(startCowCheeseBatch(prev, action.targetKind));
    case 'cow_cheese_harvest':
      return fromHelper(harvestCowCheeseBatch(prev));
    case 'cow_cheese_auto':
      return fromHelper(setCowAutoCheeseTarget(prev, action.targetKind));
    case 'world_activity':
      return fromHelper(
        performWorldActivity(
          prev,
          action.locationId as WorldLocationId,
          action.activityId as WorldActivityId,
          worldItems,
        ),
      );
    case 'world_deploy_trap':
      return fromHelper(deployWorldTrap(prev, action.trapKind));
    case 'world_collect_trap':
      return fromHelper(collectWorldTrap(prev, action.trapId, worldItems));
    case 'world_ship_bag':
      return fromHelper(shipWorldBagToBin(prev, action.itemId));
    case 'reset_garden': {
      const fresh = createInitialGardenState(cropsCatalog);
      return succeed(
        {
          ...fresh,
          cycle: prev.cycle,
          season: prev.season,
        },
        'Đã tạo lại nông trại mới (Reset 10,000,000 đ).',
      );
    }
    default:
      return fail('Hành động Garden không hợp lệ.');
  }
}
