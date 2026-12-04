/**
 * @file src/restaurant/restaurantEngine.ts
 * @brief Pure 3-column Restaurant simulation engine ported from Bistro3D (with shared A* spatial pathfinding & ambience),
 *        sharing wallet (balanceVnd) and server cycle with Garden, and integrated with Market.
 */

import {
  AmbienceBreakdown,
  BISTRO_EXPANSION_TIERS,
  BUILD_ASSET_BY_ID,
  BistroLayoutState,
  BuildCommitPlan,
  DECOR_BY_ID,
  DEFAULT_OWNED_SURFACES,
  DEFAULT_TABLE_COORDS,
  DiningFloorSurfaceId,
  DerivedFacilityCapacities,
  KitchenTileSurfaceId,
  MAX_TABLES_LIMIT,
  RESALE_REFUND_RATIO,
  RestaurantReadinessReport,
  SURFACE_BY_ID,
  SpatialRoutingMetrics,
  StaffStationInfo,
  SurfaceSlot,
  TableDecorAuraBonus,
  WALL_EDGE_BY_ID,
  WallStyleSurfaceId,
  computeBistroAmbience,
  computeBuildCommitPlan,
  computeOrderCookTravelSec,
  computeOrderServeDurationSec,
  computeTableDecorAuras,
  countPlacedSurfaceUnits,
  countPlacedWallUnits,
  createDefaultBistroLayout,
  deriveDefaultOwnedAssetsFromLayout,
  evaluateRestaurantReadiness,
  getLayoutGridSize,
  getRotatedFootprint,
  isInBounds,
  listStaffStations,
  normalizeBistroLayout,
  validateBistroLayout,
} from './bistroSpatialEngine';
import {
  MAX_STAFF_LEVEL,
  RECRUITMENT_POOL_SIZE,
  STAFF_EXHAUSTED_THRESHOLD,
  STAFF_RANK_META,
  STAFF_RESTED_THRESHOLD,
  STAFF_ROLE_LABELS,
  STAFF_STAT_LABELS,
  STAFF_SYSTEM_VERSION,
  STAFF_TRAITS,
  STAFF_TRAIT_LIST,
  awardStaffXp,
  canPromoteStaff,
  computeChefCraftSpeedBonus,
  computeCraftQualityTipBonus,
  computeDiningHospitalityTipBonus,
  computeDiningPatienceScale,
  computeRecruitmentPrestige,
  computeRosterCap,
  computeStaffEnergyDrainPerSec,
  computeStaffEnergyRecoveryPerSec,
  computeStaffWorkSpeed,
  computeTrainingCostVnd,
  computeWaiterCleanSpeedMult,
  createStarterStaffRoster,
  generateRecruitmentCandidates,
  getCandidateRefreshCost,
  getStaffXpForNextLevel,
  hasStaffTrait,
  isStaffExhausted,
  pickTraitsForRoleAndRank,
  type RestaurantStaffMember,
  type StaffCandidate,
  type StaffRank,
  type StaffRankMeta,
  type StaffRecruitmentPoolState,
  type StaffRole,
  type StaffStatKey,
  type StaffStationSlot,
  type StaffStats,
  type StaffTraitId,
  type StaffTraitSpec,
} from './staffSystem';

export {
  MAX_STAFF_LEVEL,
  RECRUITMENT_POOL_SIZE,
  STAFF_EXHAUSTED_THRESHOLD,
  STAFF_RANK_META,
  STAFF_RESTED_THRESHOLD,
  STAFF_ROLE_LABELS,
  STAFF_STAT_LABELS,
  STAFF_SYSTEM_VERSION,
  STAFF_TRAITS,
  STAFF_TRAIT_LIST,
  awardStaffXp,
  canPromoteStaff,
  computeChefCraftSpeedBonus,
  computeCraftQualityTipBonus,
  computeDiningHospitalityTipBonus,
  computeDiningPatienceScale,
  computeRecruitmentPrestige,
  computeRosterCap,
  computeStaffEnergyDrainPerSec,
  computeStaffEnergyRecoveryPerSec,
  computeStaffWorkSpeed,
  computeTrainingCostVnd,
  computeWaiterCleanSpeedMult,
  createStarterStaffRoster,
  generateRecruitmentCandidates,
  getCandidateRefreshCost,
  getStaffXpForNextLevel,
  hasStaffTrait,
  isStaffExhausted,
  type RestaurantStaffMember,
  type StaffCandidate,
  type StaffRank,
  type StaffRankMeta,
  type StaffRecruitmentPoolState,
  type StaffRole,
  type StaffStatKey,
  type StaffStationSlot,
  type StaffStats,
  type StaffTraitId,
  type StaffTraitSpec,
};

export const MAX_ACTIVE_MENU = 10;
export const MAX_TABLES = MAX_TABLES_LIMIT;
export const DISH_MASTERY_THRESHOLDS = [10, 30, 80, 150, 300] as const;
export const DISH_MASTERY_PRICE_BONUS_PER_LEVEL = 0.04;
export const DISH_MASTERY_TIP_BONUS_PER_LEVEL = 0.02;

export interface DishMasteryInfo {
  level: number;
  maxLevel: number;
  sold: number;
  nextThreshold: number | null;
  progressPct: number;
  priceBonusPct: number;
  tipBonusPct: number;
  effectiveSellPriceVnd: number;
}
export const TARGET_STOCK_PER_ACTIVE_INGREDIENT = 10;
export const RUSH_HOUR_WINDOW_MS = 3 * 60 * 1000;
export const MAX_TIP_RATE = 0.45;

export type OrderStatus = 'queued' | 'cooking' | 'ready' | 'serving' | 'eating';
export type CustomerArchetype = 'regular' | 'critic' | 'tourist';

export function resolveCustomerType(name: string | null | undefined): CustomerArchetype {
  if (!name) return 'regular';
  const lower = name.toLowerCase();
  if (lower.includes('critic')) return 'critic';
  if (lower.includes('tây')) return 'tourist';
  return 'regular';
}

export interface RestaurantDishSpec {
  id: string;
  name: string;
  itemKind: 'food' | 'drink';
  requiredTier: number;
  sellPriceVnd: number;
  cookSeconds: number;
  unlockCostVnd: number;
  minLevel: number;
  /** Live Market / Garden item IDs required per serving. */
  ingredients: Record<string, number>;
}

export interface RestaurantTableSlot {
  id: string;
  index: number;
  status: 'empty' | 'waiting_order' | 'eating' | 'dirty';
  customerName: string | null;
  customerType?: CustomerArchetype;
  patiencePct: number;
  eatRemainingSec: number;
  activeOrderId: string | null;
  dirtyRemainingSec?: number;
  cleaningWaiterId?: string | null;
}

export interface RestaurantOrder {
  id: string;
  tableId: string;
  tableIndex: number;
  dishId: string;
  dishName: string;
  priceVnd: number;
  status: OrderStatus;
  cookProgressSec: number;
  cookDurationSec: number;
  serveProgressSec: number;
  serveDurationSec?: number;
  chefId: string | null;
  waiterId: string | null;
  priority?: boolean;
  assistedByOwner?: boolean;
}

export interface RestaurantQuest {
  id: string;
  title: string;
  target: number;
  progress: number;
  rewardVnd: number;
  claimed: boolean;
  metric: 'served' | 'staff_ops' | 'market_buys';
}

export interface RestaurantIngredientCatalogEntry {
  itemId: string;
  usedByDishes: string[];
  inActiveMenu: boolean;
  inFridge: number;
  targetQty: number;
  shortageLastCycle: number;
  isShortage: boolean;
}

export interface RestaurantState {
  staffSystemVersion?: number;
  recruitmentPool?: StaffRecruitmentPoolState;
  autoRotateStaff?: boolean;
  staffActionsCount?: number;
  cycleRevenueVnd: number;
  totalRevenueVnd: number;
  totalServed: number;
  rating: number;
  level: number;
  xp: number;
  tableCount: number;
  stoveTier: number;
  drinkBarTier: number;
  fridgeCapacity: number;
  unlockedDishes: string[];
  activeMenu: string[];
  fridge: Record<string, number>;
  /** Shortages recorded during the current cycle. */
  currentCycleShortages: Record<string, number>;
  /** Shortages from the previous cycle used by Farm Worker to prioritize planting. */
  lastCycleShortages: Record<string, number>;
  staffRoster: RestaurantStaffMember[];
  tables: RestaurantTableSlot[];
  orders: RestaurantOrder[];
  quests: RestaurantQuest[];
  spawnCooldownSec: number;
  marketBuysCount: number;
  cycleIngredientSpendVnd?: number;
  totalIngredientSpendVnd?: number;
  totalPayrollPaidVnd?: number;
  totalUpgradeSpendVnd?: number;
  cycleDishSales?: Record<string, number>;
  totalDishSales?: Record<string, number>;
  /** Total count of settled active cycles across full lifetime for all-cycle average baseline. */
  settledCyclesCount?: number;
  cycleHistory?: RestaurantCycleMetricPoint[];
  reviews?: RestaurantCustomerReview[];
  autoRestockFromMarket?: boolean;
  /** Remaining server cycles of Flower Backyard table vase decor buff (-25% patience decay, +15% tip). */
  flowerDecorCyclesLeft?: number;
  /** Display name of the flower currently decorating Bistro tables. */
  flowerDecorName?: string | null;
  /** Consecutive 4-5 star services without any impatient walkout. */
  serviceStreak?: number;
  /** Highest consecutive 4-5 star service streak reached. */
  bestServiceStreak?: number;
  /** Active menu dish highlighted as Today's Daily Special (+demand, +8% tip, +20% XP). */
  dailySpecialDishId?: string | null;
  /** Operating phase of Bistro: OPEN serves customers; CLOSED (Prep/Build phase) pauses service & upkeep. */
  operatingStatus?: 'OPEN' | 'CLOSED';
  /** Unified v2 flag ensuring server derives capacities from placed layout.items[]. */
  unifiedBuildV2?: boolean;
  /** Persisted 14x11 Bistro floorplan, all placed equipment, tables, partitions & decor. */
  layout?: BistroLayoutState;
  /** Unified server-persisted inventory of all owned buildable assets (keyed by BuildAssetSpec.id). */
  ownedAssets?: Record<string, number>;
  /** Legacy decor counts mirror (kept in sync with ownedAssets for older consumers). */
  ownedDecor?: Record<string, number>;
  /** Owned floor/wall surface IDs. */
  ownedSurfaces?: string[];
  /** Cumulative Ambience maintenance sink paid across settled cycles. */
  totalAmbienceUpkeepVnd?: number;
  /** Cached Ambience score (0..100). */
  ambienceScore?: number;
  lastSimMs?: number;
  logs: string[];
}

export interface RestaurantCustomerReview {
  id: string;
  customerName: string;
  dishName: string;
  stars: 1 | 2 | 3 | 4 | 5;
  comment: string;
  tipVnd: number;
  createdAtMs: number;
}

export interface RestaurantCycleMetricPoint {
  cycle: number;
  revenueVnd: number;
  ingredientSpendVnd: number;
  payrollVnd: number;
  upkeepVnd?: number;
  netProfitVnd: number;
  roiPct: number;
  servedCount: number;
}

export interface DishRoiAnalysis {
  dishId: string;
  name: string;
  itemKind: 'food' | 'drink';
  sellPriceVnd: number;
  cookSeconds: number;
  unlocked: boolean;
  inActiveMenu: boolean;
  marketIngredientCostVnd: number;
  grossProfitVnd: number;
  roiPct: number;
  marginPct: number;
  profitPerSecondVnd: number;
  isSellingAtLoss: boolean;
  isLowMargin: boolean;
  servedCycle: number;
  servedTotal: number;
  masteryLevel: number;
  masteryPriceBonusPct: number;
  masteryTipBonusPct: number;
  masteryNextThreshold: number | null;
  masteryProgressPct: number;
}

export interface RestaurantRoiDashboard {
  dishes: DishRoiAnalysis[];
  lossMenuDishes: DishRoiAnalysis[];
  bestRoiDish: DishRoiAnalysis | null;
  summary: {
    cycleRevenueVnd: number;
    cycleIngredientSpendVnd: number;
    cycleEstimatedPayrollVnd: number;
    cycleNetProfitVnd: number;
    cycleRoiPct: number;
    totalRevenueVnd: number;
    totalIngredientSpendVnd: number;
    totalPayrollPaidVnd: number;
    totalUpgradeSpendVnd: number;
    totalCostVnd: number;
    totalNetProfitVnd: number;
    totalRoiPct: number;
    breakEvenDishesPerCycle: number;
  };
}

export const RESTAURANT_DISHES: Record<string, RestaurantDishSpec> = {
  pho_bo: {
    id: 'pho_bo',
    name: 'Phở Gà Gia Truyền',
    itemKind: 'food',
    requiredTier: 1,
    sellPriceVnd: 95_000,
    cookSeconds: 4.5,
    unlockCostVnd: 0,
    minLevel: 1,
    ingredients: { glutinous_rice: 0.15, chicken_meat: 0.18, coriander: 0.03 },
  },
  com_tam_suon: {
    id: 'com_tam_suon',
    name: 'Cơm Tấm Gà Nướng Trứng',
    itemKind: 'food',
    requiredTier: 1,
    sellPriceVnd: 88_000,
    cookSeconds: 4.0,
    unlockCostVnd: 650_000,
    minLevel: 1,
    ingredients: { glutinous_rice: 0.2, chicken_meat: 0.18, chicken_egg: 1 },
  },
  vit_quay_tieu: {
    id: 'vit_quay_tieu',
    name: 'Vịt Quay Thảo Mộc',
    itemKind: 'food',
    requiredTier: 1,
    sellPriceVnd: 165_000,
    cookSeconds: 5.5,
    unlockCostVnd: 1_200_000,
    minLevel: 2,
    ingredients: { duck_meat: 0.35, basil: 0.03, garlic: 0.04 },
  },
  pasta_truffle: {
    id: 'pasta_truffle',
    name: 'Pasta Kem Bí Ngòi & Spinach',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 185_000,
    cookSeconds: 5.0,
    unlockCostVnd: 1_500_000,
    minLevel: 2,
    ingredients: { zucchini: 0.18, spinach: 0.12, thyme: 0.02 },
  },
  sushi_salmon: {
    id: 'sushi_salmon',
    name: 'Sushi & Sashimi Cá Hồi',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 260_000,
    cookSeconds: 5.5,
    unlockCostVnd: 2_200_000,
    minLevel: 3,
    ingredients: { salmon: 0.22, glutinous_rice: 0.15 },
  },
  steak_rosemary: {
    id: 'steak_rosemary',
    name: 'Bít Tết Bò Hương Thảo & Măng Tây',
    itemKind: 'food',
    requiredTier: 3,
    sellPriceVnd: 380_000,
    cookSeconds: 6.5,
    unlockCostVnd: 3_500_000,
    minLevel: 4,
    ingredients: { beef_meat: 0.25, asparagus: 0.15, baby_potato: 0.2, rosemary: 0.02 },
  },
  lobster_thermidor: {
    id: 'lobster_thermidor',
    name: 'Tôm Càng Đút Lò Trứng Muối',
    itemKind: 'food',
    requiredTier: 3,
    sellPriceVnd: 390_000,
    cookSeconds: 7.0,
    unlockCostVnd: 4_500_000,
    minLevel: 5,
    ingredients: { giant_prawn: 0.35, thyme: 0.02, duck_egg: 2 },
  },
  tra_dao_cam_sa: {
    id: 'tra_dao_cam_sa',
    name: 'Trà Chanh Xoài Mát Lạnh',
    itemKind: 'drink',
    requiredTier: 1,
    sellPriceVnd: 55_000,
    cookSeconds: 2.5,
    unlockCostVnd: 0,
    minLevel: 1,
    ingredients: { mango: 0.15, lemon: 0.08 },
  },
  sinh_to_dau: {
    id: 'sinh_to_dau',
    name: 'Sinh Tố Dâu Chanh Dây',
    itemKind: 'drink',
    requiredTier: 2,
    sellPriceVnd: 78_000,
    cookSeconds: 3.0,
    unlockCostVnd: 900_000,
    minLevel: 2,
    ingredients: { strawberry: 0.18, passion_fruit: 0.12 },
  },
  ruou_vang_bordeaux: {
    id: 'ruou_vang_bordeaux',
    name: 'Rượu Vang Nho Cổ Điển',
    itemKind: 'drink',
    requiredTier: 3,
    sellPriceVnd: 220_000,
    cookSeconds: 3.5,
    unlockCostVnd: 2_800_000,
    minLevel: 4,
    ingredients: { wine_grape: 0.45 },
  },
  bun_rieu_cua: {
    id: 'bun_rieu_cua',
    name: 'Bún Riêu Cua Đồng',
    itemKind: 'food',
    requiredTier: 1,
    sellPriceVnd: 85_000,
    cookSeconds: 4.0,
    unlockCostVnd: 450_000,
    minLevel: 1,
    ingredients: { field_crab: 0.18, tomato: 0.15, water_spinach: 0.12 },
  },
  oc_hap_sa: {
    id: 'oc_hap_sa',
    name: 'Ốc Bươu Hấp Sả Ớt',
    itemKind: 'food',
    requiredTier: 1,
    sellPriceVnd: 110_000,
    cookSeconds: 3.8,
    unlockCostVnd: 750_000,
    minLevel: 1,
    ingredients: { apple_snail: 0.3, chili: 0.03, lemon: 0.05 },
  },
  ca_dieu_hong_hap: {
    id: 'ca_dieu_hong_hap',
    name: 'Cá Diêu Hồng Hấp Xì Dầu',
    itemKind: 'food',
    requiredTier: 1,
    sellPriceVnd: 145_000,
    cookSeconds: 5.0,
    unlockCostVnd: 950_000,
    minLevel: 2,
    ingredients: { tilapia: 0.35, scallion: 0.05, tomato: 0.12 },
  },
  canh_chua_ca_loc: {
    id: 'canh_chua_ca_loc',
    name: 'Canh Chua Cá Lóc Đồng',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 155_000,
    cookSeconds: 5.0,
    unlockCostVnd: 1_350_000,
    minLevel: 2,
    ingredients: { snakehead: 0.3, tomato: 0.15, water_celery: 0.1 },
  },
  chao_ga_hat_sen: {
    id: 'chao_ga_hat_sen',
    name: 'Cháo Gà Hạt Sen',
    itemKind: 'food',
    requiredTier: 1,
    sellPriceVnd: 92_000,
    cookSeconds: 4.2,
    unlockCostVnd: 550_000,
    minLevel: 1,
    ingredients: { glutinous_rice: 0.15, chicken_meat: 0.16, lotus: 0.08 },
  },
  salad_cai_xoong: {
    id: 'salad_cai_xoong',
    name: 'Salad Cải Xoong Củ Dền',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 125_000,
    cookSeconds: 3.2,
    unlockCostVnd: 1_100_000,
    minLevel: 2,
    ingredients: { watercress: 0.18, beetroot: 0.12, parsley: 0.03 },
  },
  sup_bi_do: {
    id: 'sup_bi_do',
    name: 'Súp Bí Đỏ Kem Bông Cải',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 140_000,
    cookSeconds: 4.5,
    unlockCostVnd: 1_400_000,
    minLevel: 3,
    ingredients: { pumpkin: 0.25, broccoli: 0.15, garlic: 0.02 },
  },
  nuoc_rau_ma: {
    id: 'nuoc_rau_ma',
    name: 'Nước Ép Rau Má Đậu Xanh',
    itemKind: 'drink',
    requiredTier: 1,
    sellPriceVnd: 45_000,
    cookSeconds: 2.2,
    unlockCostVnd: 250_000,
    minLevel: 1,
    ingredients: { wild_pennywort: 0.15, green_bean: 0.08 },
  },
  nuoc_ep_dua_hau: {
    id: 'nuoc_ep_dua_hau',
    name: 'Nước Ép Dưa Hấu Bưởi Hồng',
    itemKind: 'drink',
    requiredTier: 1,
    sellPriceVnd: 62_000,
    cookSeconds: 2.5,
    unlockCostVnd: 480_000,
    minLevel: 1,
    ingredients: { watermelon: 0.25, pomelo: 0.15 },
  },
  kem_sau_rieng: {
    id: 'kem_sau_rieng',
    name: 'Kem Sầu Riêng Thượng Hạng',
    itemKind: 'drink',
    requiredTier: 3,
    sellPriceVnd: 168_000,
    cookSeconds: 3.8,
    unlockCostVnd: 2_400_000,
    minLevel: 4,
    ingredients: { durian: 0.22, chicken_egg: 1 },
  },
  pho_bo_dac_biet: {
    id: 'pho_bo_dac_biet',
    name: 'Phở Bò Tái Nạm',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 145_000,
    cookSeconds: 4.5,
    unlockCostVnd: 1_150_000,
    minLevel: 2,
    ingredients: { beef_meat: 0.18, glutinous_rice: 0.15, coriander: 0.03 },
  },
  sua_tuoi_kem_trung: {
    id: 'sua_tuoi_kem_trung',
    name: 'Sữa Tươi Kem Trứng Đường Đen',
    itemKind: 'drink',
    requiredTier: 1,
    sellPriceVnd: 68_000,
    cookSeconds: 2.8,
    unlockCostVnd: 520_000,
    minLevel: 1,
    ingredients: { fresh_milk: 0.25, chicken_egg: 1 },
  },
  banh_mi_bo_toi_pho_mai: {
    id: 'banh_mi_bo_toi_pho_mai',
    name: 'Bánh Mì Bơ Tỏi Phô Mai',
    itemKind: 'food',
    requiredTier: 1,
    sellPriceVnd: 105_000,
    cookSeconds: 3.6,
    unlockCostVnd: 480_000,
    minLevel: 1,
    ingredients: { cow_butter: 0.1, mozzarella_cheese: 0.12, garlic: 0.03 },
  },
  tra_sua_kem_cheese: {
    id: 'tra_sua_kem_cheese',
    name: 'Trà Sữa Kem Cheese Xoài',
    itemKind: 'drink',
    requiredTier: 1,
    sellPriceVnd: 76_000,
    cookSeconds: 2.8,
    unlockCostVnd: 620_000,
    minLevel: 1,
    ingredients: { fresh_milk: 0.2, mozzarella_cheese: 0.08, mango: 0.1 },
  },
  mac_and_cheese: {
    id: 'mac_and_cheese',
    name: 'Mac & Cheese Thảo Mộc',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 165_000,
    cookSeconds: 4.4,
    unlockCostVnd: 1_250_000,
    minLevel: 2,
    ingredients: { cheddar_cheese: 0.18, fresh_milk: 0.15, thyme: 0.02 },
  },
  pizza_bo_pho_mai: {
    id: 'pizza_bo_pho_mai',
    name: 'Pizza Bò Băm Phô Mai Kéo Sợi',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 215_000,
    cookSeconds: 5.2,
    unlockCostVnd: 1_450_000,
    minLevel: 2,
    ingredients: { mozzarella_cheese: 0.2, beef_meat: 0.15, tomato: 0.15, basil: 0.03 },
  },
  khay_pho_mai_ruou_vang: {
    id: 'khay_pho_mai_ruou_vang',
    name: 'Khay Phô Mai & Vang Bordeaux',
    itemKind: 'food',
    requiredTier: 3,
    sellPriceVnd: 460_000,
    cookSeconds: 5.0,
    unlockCostVnd: 3_800_000,
    minLevel: 4,
    ingredients: { aged_cheese: 0.25, wine_grape: 0.35, strawberry: 0.15 },
  },
  tra_hoa_nhai_mat_ong: {
    id: 'tra_hoa_nhai_mat_ong',
    name: 'Trà Hoa Nhài Mật Ong',
    itemKind: 'drink',
    requiredTier: 1,
    sellPriceVnd: 95_000,
    cookSeconds: 2.8,
    unlockCostVnd: 420_000,
    minLevel: 1,
    ingredients: { jasmine_flower: 1, raw_honey: 1 },
  },
  tra_hoa_qua_mat_ong: {
    id: 'tra_hoa_qua_mat_ong',
    name: 'Trà Trái Cây Mật Ong',
    itemKind: 'drink',
    requiredTier: 2,
    sellPriceVnd: 135_000,
    cookSeconds: 3.2,
    unlockCostVnd: 750_000,
    minLevel: 2,
    ingredients: { fruit_honey: 1, mango: 0.2 },
  },
  banh_mat_ong_bo: {
    id: 'banh_mat_ong_bo',
    name: 'Bánh Mật Ong Bơ Sữa',
    itemKind: 'food',
    requiredTier: 2,
    sellPriceVnd: 175_000,
    cookSeconds: 4.0,
    unlockCostVnd: 980_000,
    minLevel: 2,
    ingredients: { raw_honey: 1, fresh_milk: 0.2 },
  },
  kem_phong_lan: {
    id: 'kem_phong_lan',
    name: 'Kem Phong Lan Sữa Ong Chúa',
    itemKind: 'food',
    requiredTier: 3,
    sellPriceVnd: 290_000,
    cookSeconds: 4.5,
    unlockCostVnd: 2_100_000,
    minLevel: 3,
    ingredients: { orchid_flower: 1, royal_jelly: 1, fresh_milk: 0.15 },
  },
};

/**
 * @brief Rounds an ingredient stock quantity cleanly to 3 decimal places to prevent float drift.
 * @param val Raw stock quantity in kg or units.
 * @return Rounded non-negative quantity.
 */
export function roundStockQty(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.round(val * 1000) / 1000;
}

/**
 * @brief Formats an ingredient portion weight/unit cleanly in grams, kg, or eggs.
 * @param itemId Ingredient item ID.
 * @param qty Portion quantity (kg or egg count).
 * @return Human-readable Vietnamese portion label.
 */
export function formatIngredientPortion(itemId: string, qty: number): string {
  const clean = roundStockQty(qty);
  if (itemId === 'chicken_egg' || itemId === 'duck_egg') {
    return `${clean} quả`;
  }
  if (clean > 0 && clean < 1) {
    return `${Math.round(clean * 1000)}g`;
  }
  return `${clean} kg`;
}

const CUSTOMER_NAMES = ['Anh Khoa', 'Chị Mai', 'Bác Tuấn', 'Cô Hương', 'Minh Trí', 'Ngọc Diệp', 'Food Critic', 'Khách Tây'];

/**
 * @brief Set of all ingredient IDs used by any Restaurant recipe.
 */
export const ALL_RESTAURANT_INGREDIENT_IDS: Set<string> = new Set(
  Object.values(RESTAURANT_DISHES).flatMap((d) => Object.keys(d.ingredients)),
);

/**
 * @brief Creates a fresh RestaurantTableSlot.
 * @param index 1-based table number.
 * @return Initialized empty RestaurantTableSlot.
 */
export function createEmptyTable(index: number): RestaurantTableSlot {
  return {
    id: `table-${index}`,
    index,
    status: 'empty',
    customerName: null,
    patiencePct: 100,
    eatRemainingSec: 0,
    activeOrderId: null,
  };
}

function createInitialRestaurantQuests(): RestaurantQuest[] {
  return [
    { id: 'q_serve_10', title: 'Phục vụ 10 lượt khách', target: 10, progress: 0, rewardVnd: 800_000, claimed: false, metric: 'served' },
    { id: 'q_market_5', title: 'Nhập hàng 5 lần từ Chợ Market', target: 5, progress: 0, rewardVnd: 600_000, claimed: false, metric: 'market_buys' },
    { id: 'q_staff_3', title: 'Tuyển dụng hoặc đào tạo nhân sự 3 lần', target: 3, progress: 0, rewardVnd: 900_000, claimed: false, metric: 'staff_ops' },
  ];
}

/**
 * @brief Creates the initial RestaurantState synced with Garden wallet & server cycles.
 * @return Initialized RestaurantState.
 */
export function createInitialRestaurantState(): RestaurantState {
  const defaultLayout = createDefaultBistroLayout(4);
  return {
    staffSystemVersion: STAFF_SYSTEM_VERSION,
    recruitmentPool: {
      cycle: 1,
      refreshCount: 0,
      candidates: generateRecruitmentCandidates('init:c1:r0', RECRUITMENT_POOL_SIZE, 1, 4.5, 26),
    },
    autoRotateStaff: true,
    staffActionsCount: 0,
    cycleRevenueVnd: 0,
    totalRevenueVnd: 0,
    totalServed: 0,
    rating: 4.5,
    level: 1,
    xp: 0,
    tableCount: 4,
    stoveTier: 1,
    drinkBarTier: 1,
    fridgeCapacity: 60,
    unlockedDishes: ['pho_bo', 'tra_dao_cam_sa'],
    activeMenu: ['pho_bo', 'tra_dao_cam_sa'],
    fridge: {
      glutinous_rice: 8,
      chicken_meat: 6,
      coriander: 6,
      mango: 6,
      lemon: 6,
    },
    currentCycleShortages: {},
    lastCycleShortages: {},
    staffRoster: createStarterStaffRoster(),
    tables: Array.from({ length: 4 }, (_, i) => createEmptyTable(i + 1)),
    orders: [],
    quests: createInitialRestaurantQuests(),
    spawnCooldownSec: 1.5,
    marketBuysCount: 0,
    cycleIngredientSpendVnd: 0,
    totalIngredientSpendVnd: 0,
    totalPayrollPaidVnd: 0,
    totalUpgradeSpendVnd: 0,
    cycleDishSales: {},
    totalDishSales: {},
    settledCyclesCount: 0,
    cycleHistory: [],
    reviews: [],
    autoRestockFromMarket: false,
    serviceStreak: 0,
    bestServiceStreak: 0,
    dailySpecialDishId: null,
    operatingStatus: 'OPEN',
    unifiedBuildV2: true,
    layout: defaultLayout,
    ownedAssets: deriveDefaultOwnedAssetsFromLayout(defaultLayout),
    ownedDecor: {},
    ownedSurfaces: [...DEFAULT_OWNED_SURFACES],
    totalAmbienceUpkeepVnd: 0,
    ambienceScore: 26,
    lastSimMs: Date.now(),
    logs: ['Khai trương AveroVerse Bistro! Dùng chung ví VNĐ & Cycle với Vườn.'],
  };
}

function menuKindsPresent(activeMenu: string[]): { hasFood: boolean; hasDrink: boolean } {
  let hasFood = false;
  let hasDrink = false;
  for (const dishId of activeMenu) {
    const spec = RESTAURANT_DISHES[dishId];
    if (!spec) continue;
    if (spec.itemKind === 'drink') hasDrink = true;
    else hasFood = true;
  }
  return { hasFood, hasDrink };
}

function syncTableSlotsToCount(existing: RestaurantTableSlot[], count: number): RestaurantTableSlot[] {
  const map = new Map(existing.map((t) => [t.index, t]));
  const result: RestaurantTableSlot[] = [];
  for (let i = 1; i <= count; i++) {
    result.push(map.get(i) ?? createEmptyTable(i));
  }
  return result;
}

/**
 * Enforces strict 1-to-1 ownership between assigned staff (`busyOrderId`) and active cooking/serving
 * orders or dirty tables, healing stale `busyOrderId` deadlocks and preventing duplicate staff tasks.
 */
function reconcileStaffOrderLocks(
  roster: RestaurantStaffMember[],
  orders: RestaurantOrder[],
  tables: RestaurantTableSlot[],
): void {
  const assignedById = new Map<string, RestaurantStaffMember>();
  for (const s of roster) {
    if (s.assigned) assignedById.set(s.id, s);
  }
  const claimedStaffIds = new Set<string>();
  const staffToLock = new Map<string, string>();

  for (const ord of orders) {
    if (ord.status === 'cooking') {
      const maker = ord.chefId ? assignedById.get(ord.chefId) : undefined;
      const dish = RESTAURANT_DISHES[ord.dishId];
      const expectedRole: StaffRole = dish?.itemKind === 'drink' ? 'barista' : 'chef';
      if (maker && maker.role === expectedRole && !claimedStaffIds.has(maker.id)) {
        claimedStaffIds.add(maker.id);
        staffToLock.set(maker.id, ord.id);
      } else {
        ord.status = 'queued';
        ord.chefId = null;
      }
    } else if (ord.status === 'serving') {
      const waiter = ord.waiterId ? assignedById.get(ord.waiterId) : undefined;
      if (waiter && waiter.role === 'waiter' && !claimedStaffIds.has(waiter.id)) {
        claimedStaffIds.add(waiter.id);
        staffToLock.set(waiter.id, ord.id);
      } else {
        ord.status = 'ready';
        ord.waiterId = null;
      }
    }
  }

  for (const tbl of tables) {
    if (tbl.status === 'dirty') {
      const waiter = tbl.cleaningWaiterId ? assignedById.get(tbl.cleaningWaiterId) : undefined;
      if (waiter && waiter.role === 'waiter' && !claimedStaffIds.has(waiter.id)) {
        claimedStaffIds.add(waiter.id);
        staffToLock.set(waiter.id, `clean:${tbl.id}`);
      } else {
        tbl.cleaningWaiterId = null;
      }
    } else if (tbl.cleaningWaiterId) {
      tbl.cleaningWaiterId = null;
    }
  }

  for (const s of roster) {
    s.busyOrderId = s.assigned ? (staffToLock.get(s.id) ?? null) : null;
  }
}

/**
 * Returns the maximum number of staff assignable across placed stations of a given role
 * (`chef` -> Stoves, `barista` -> Drink Bars, `waiter` -> Registers).
 */
export function getRoleSlotCapacity(
  state: Pick<RestaurantState, 'layout' | 'tableCount' | 'stoveTier' | 'drinkBarTier' | 'fridgeCapacity'>,
  role: StaffRole,
): number {
  const layout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  return listStaffStations(layout)
    .filter((s) => s.staffRole === role)
    .reduce((sum, s) => sum + s.slots.length, 0);
}

export function getChefSlotCapacity(
  state: Pick<RestaurantState, 'layout' | 'tableCount' | 'stoveTier' | 'drinkBarTier' | 'fridgeCapacity'>,
): number {
  return getRoleSlotCapacity(state, 'chef');
}

export function getBaristaSlotCapacity(
  state: Pick<RestaurantState, 'layout' | 'tableCount' | 'stoveTier' | 'drinkBarTier' | 'fridgeCapacity'>,
): number {
  return getRoleSlotCapacity(state, 'barista');
}

export function getWaiterSlotCapacity(
  state: Pick<RestaurantState, 'layout' | 'tableCount' | 'stoveTier' | 'drinkBarTier' | 'fridgeCapacity'>,
): number {
  return getRoleSlotCapacity(state, 'waiter');
}

/**
 * Validates explicit per-station slot assignments without auto-reordering existing staff.
 * Only benches staff whose station was removed, blocked, or shrunk.
 * Unassigned starter/migrated staff with `station === undefined && assigned` are placed into open matching slots.
 */
function reconcileStationSlots(
  roster: RestaurantStaffMember[],
  stations: StaffStationInfo[],
): void {
  const stationByUid = new Map(stations.map((s) => [s.itemUid, s]));
  const occupied = new Set<string>();
  const needsAutoPlace: RestaurantStaffMember[] = [];

  for (const member of roster) {
    if (member.station) {
      const st = stationByUid.get(member.station.itemUid);
      const valid =
        st !== undefined &&
        st.staffRole === member.role &&
        member.station.slotIndex >= 0 &&
        member.station.slotIndex < st.slots.length;
      const key = `${member.station.itemUid}:${member.station.slotIndex}`;
      if (valid && !occupied.has(key)) {
        occupied.add(key);
        member.assigned = true;
      } else {
        member.station = null;
        member.assigned = false;
        member.busyOrderId = null;
      }
    } else if (member.station === undefined && member.assigned) {
      needsAutoPlace.push(member);
    } else {
      member.station = null;
      member.assigned = false;
      member.busyOrderId = null;
    }
  }

  if (needsAutoPlace.length > 0) {
    needsAutoPlace.sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return computeStaffWorkSpeed(b) - computeStaffWorkSpeed(a);
    });
    const orderedStations = [...stations].sort((a, b) => {
      const rank = (r: StaffStationInfo['role']) => (r === 'stove' ? 0 : r === 'drinkBar' ? 1 : 2);
      return rank(a.role) - rank(b.role);
    });
    for (const member of needsAutoPlace) {
      let placed = false;
      for (const st of orderedStations) {
        if (st.staffRole !== member.role) continue;
        for (const sl of st.slots) {
          const key = `${st.itemUid}:${sl.slotIndex}`;
          if (occupied.has(key)) continue;
          occupied.add(key);
          member.station = { itemUid: st.itemUid, slotIndex: sl.slotIndex };
          member.assigned = true;
          placed = true;
          break;
        }
        if (placed) break;
      }
      if (!placed) {
        member.station = null;
        member.assigned = false;
        member.busyOrderId = null;
      }
    }
  }
}

export interface StationSlotBoardEntry {
  slotIndex: number;
  occupant: RestaurantStaffMember | null;
}

export interface StationBoardItem {
  itemUid: string;
  assetId: string;
  name: string;
  role: StaffStationInfo['role'];
  staffRole: StaffRole;
  slots: StationSlotBoardEntry[];
}

export interface StationSlotBoard {
  stations: StationBoardItem[];
  availableChefs: RestaurantStaffMember[];
  availableBaristas: RestaurantStaffMember[];
  availableWaiters: RestaurantStaffMember[];
}

/**
 * Builds the station-by-station staff assignment board used by both 3D Live Mode and 2D Text UI.
 */
export function getStationSlotBoard(state: RestaurantState): StationSlotBoard {
  const layout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const stations = listStaffStations(layout);
  const roster = state.staffRoster.map((s) => ({
    ...s,
    stats: { ...s.stats },
    traits: [...s.traits],
    station: s.station ? { ...s.station } : s.station,
  }));
  reconcileStationSlots(roster, stations);

  const byKey = new Map<string, RestaurantStaffMember>();
  for (const m of roster) {
    if (m.station) {
      byKey.set(`${m.station.itemUid}:${m.station.slotIndex}`, m);
    }
  }

  const sortStaff = (a: RestaurantStaffMember, b: RestaurantStaffMember) => {
    if (b.rank !== a.rank) return b.rank - a.rank;
    return computeStaffWorkSpeed(b) - computeStaffWorkSpeed(a);
  };

  return {
    stations: stations.map((st) => ({
      itemUid: st.itemUid,
      assetId: st.assetId,
      name: st.name,
      role: st.role,
      staffRole: st.staffRole,
      slots: st.slots.map((sl) => ({
        slotIndex: sl.slotIndex,
        occupant: byKey.get(`${st.itemUid}:${sl.slotIndex}`) ?? null,
      })),
    })),
    availableChefs: roster.filter((s) => s.role === 'chef' && !s.station).sort(sortStaff),
    availableBaristas: roster.filter((s) => s.role === 'barista' && !s.station).sort(sortStaff),
    availableWaiters: roster.filter((s) => s.role === 'waiter' && !s.station).sort(sortStaff),
  };
}

interface CachedSpatialContext {
  readiness: RestaurantReadinessReport;
  ambience: AmbienceBreakdown;
  tableAuras: Record<number, TableDecorAuraBonus>;
}

const MAX_SPATIAL_CACHE_ENTRIES = 64;
const layoutReadinessCache = new Map<string, RestaurantReadinessReport>();
const layoutAmbienceCache = new Map<string, AmbienceBreakdown>();
const layoutTableAurasCache = new Map<string, Record<number, TableDecorAuraBonus>>();

function setBoundedCache<T>(cache: Map<string, T>, key: string, value: T): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_SPATIAL_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function buildLayoutItemsSignature(layout: BistroLayoutState): string {
  const dims = getLayoutGridSize(layout);
  const itemsPart = layout.items
    .map((it) => `${it.uid}:${it.assetId}@${it.gx},${it.gz}:${it.rotation}:${it.tableNumber ?? ''}`)
    .join(';');
  return `${dims.width}x${dims.height}|${itemsPart}`;
}

function isAlreadyNormalizedLayout(layout?: BistroLayoutState | null): layout is BistroLayoutState {
  return Boolean(
    layout &&
      layout.version === 3 &&
      typeof layout.gridWidth === 'number' &&
      typeof layout.gridHeight === 'number' &&
      Array.isArray(layout.items) &&
      layout.items.length > 0 &&
      layout.surfaces &&
      typeof layout.surfaces.kitchenTile === 'string' &&
      typeof layout.surfaces.diningFloor === 'string' &&
      typeof layout.surfaces.wallStyle === 'string',
  );
}

function buildLayoutSurfaceOverrideSignature(layout: BistroLayoutState): string {
  const floorKeys = layout.floorTiles ? Object.keys(layout.floorTiles).sort() : [];
  const wallKeys = layout.wallPanels ? Object.keys(layout.wallPanels).sort() : [];
  const fSig = floorKeys.map((k) => `${k}=${layout.floorTiles![k]}`).join(',');
  const wSig = wallKeys.map((k) => `${k}=${layout.wallPanels![k]}`).join(',');
  return `${fSig}|${wSig}`;
}

function getCachedSpatialContext(
  layout: BistroLayoutState,
  activeMenuHasFood: boolean,
  activeMenuHasDrink: boolean,
): CachedSpatialContext {
  const itemsSig = buildLayoutItemsSignature(layout);
  const readinessKey = `${activeMenuHasFood ? 1 : 0}:${activeMenuHasDrink ? 1 : 0}|${itemsSig}`;

  let readiness = layoutReadinessCache.get(readinessKey);
  if (!readiness) {
    readiness = evaluateRestaurantReadiness(layout, {
      activeMenuHasFood,
      activeMenuHasDrink,
    });
    setBoundedCache(layoutReadinessCache, readinessKey, readiness);
  }

  const surfSig = buildLayoutSurfaceOverrideSignature(layout);
  const ambienceKey = `${readinessKey}|${layout.surfaces.diningFloor}|${layout.surfaces.kitchenTile}|${layout.surfaces.wallStyle}|${surfSig}`;
  let ambience = layoutAmbienceCache.get(ambienceKey);
  if (!ambience) {
    ambience = computeBistroAmbience(layout, undefined, readiness.validation.metrics);
    setBoundedCache(layoutAmbienceCache, ambienceKey, ambience);
  }

  let tableAuras = layoutTableAurasCache.get(itemsSig);
  if (!tableAuras) {
    tableAuras = computeTableDecorAuras(layout);
    setBoundedCache(layoutTableAurasCache, itemsSig, tableAuras);
  }

  return { readiness, ambience, tableAuras };
}

/**
 * Computes Dish Mastery Lv.0..Lv.5 from cumulative `totalDishSales[dishId]`.
 * Each Mastery level increases sell price by +4% (max +20%) and Tip rate by +2% (max +10%).
 */
export function getDishMasteryInfo(dishId: string, soldCount: number): DishMasteryInfo {
  const dish = RESTAURANT_DISHES[dishId];
  const basePrice = dish?.sellPriceVnd ?? 0;
  const sold = Math.max(0, Math.floor(Number.isFinite(soldCount) ? soldCount : 0));
  const maxLevel = DISH_MASTERY_THRESHOLDS.length;

  let level = 0;
  for (let i = 0; i < maxLevel; i++) {
    if (sold >= DISH_MASTERY_THRESHOLDS[i]) {
      level = i + 1;
    } else {
      break;
    }
  }

  const prevFloor = level > 0 ? DISH_MASTERY_THRESHOLDS[level - 1] : 0;
  const nextThreshold = level < maxLevel ? DISH_MASTERY_THRESHOLDS[level] : null;
  const progressPct =
    nextThreshold === null
      ? 100
      : Math.max(0, Math.min(100, Math.round(((sold - prevFloor) / Math.max(1, nextThreshold - prevFloor)) * 100)));

  const priceBonusPct = Math.round(level * DISH_MASTERY_PRICE_BONUS_PER_LEVEL * 100);
  const tipBonusPct = Math.round(level * DISH_MASTERY_TIP_BONUS_PER_LEVEL * 100);
  const effectiveSellPriceVnd = Math.round(basePrice * (1 + level * DISH_MASTERY_PRICE_BONUS_PER_LEVEL));

  return {
    level,
    maxLevel,
    sold,
    nextThreshold,
    progressPct,
    priceBonusPct,
    tipBonusPct,
    effectiveSellPriceVnd,
  };
}

/**
 * @brief Safely normalizes an optional RestaurantState (auto-migrating legacy saves to unifiedBuildV2).
 * @param raw Optional RestaurantState.
 * @return Normalized RestaurantState.
 */
export function getRestaurantState(raw?: RestaurantState | null): RestaurantState {
  if (!raw) return createInitialRestaurantState();
  const base = createInitialRestaurantState();
  const needsStaffReset =
    !raw.staffSystemVersion ||
    raw.staffSystemVersion < STAFF_SYSTEM_VERSION ||
    !Array.isArray(raw.staffRoster);

  const wasAlreadyNormalized = isAlreadyNormalizedLayout(raw.layout);
  const normalizedLayout =
    raw.unifiedBuildV2 && wasAlreadyNormalized && raw.layout
      ? raw.layout
      : normalizeBistroLayout(raw.layout, {
          tableCount: raw.tableCount ?? base.tableCount,
          stoveTier: raw.stoveTier ?? base.stoveTier,
          drinkBarTier: raw.drinkBarTier ?? base.drinkBarTier,
          fridgeCapacity: raw.fridgeCapacity ?? base.fridgeCapacity,
        });

  const ownedSurfaces = Array.from(
    new Set([...DEFAULT_OWNED_SURFACES, ...(raw.ownedSurfaces ?? [])])
  );

  // Merge ownedAssets (auto-deriving from layout + legacy ownedDecor if save predates unifiedBuildV2)
  const ownedAssets = raw.unifiedBuildV2 && raw.ownedAssets
    ? { ...raw.ownedAssets }
    : deriveDefaultOwnedAssetsFromLayout(normalizedLayout, raw.ownedDecor);
  // Safety: ensure every placed item count is backed by ownedAssets on migration (v1/v2 -> v3 auto-paired chairs)
  if (!raw.unifiedBuildV2 || !wasAlreadyNormalized) {
    for (const it of normalizedLayout.items) {
      const placedQty = normalizedLayout.items.filter((x) => x.assetId === it.assetId).length;
      ownedAssets[it.assetId] = Math.max(ownedAssets[it.assetId] ?? 0, placedQty);
    }
  }

  const menuInfo = menuKindsPresent(raw.activeMenu ?? base.activeMenu);
  const { readiness, ambience } = getCachedSpatialContext(
    normalizedLayout,
    menuInfo.hasFood,
    menuInfo.hasDrink,
  );
  const cap = readiness.capacities;

  const operatingStatus: 'OPEN' | 'CLOSED' =
    raw.operatingStatus === 'CLOSED' || !readiness.canOpen ? 'CLOSED' : 'OPEN';

  const useRawCounts = Boolean(raw.unifiedBuildV2 && wasAlreadyNormalized);
  const resolvedTableCount = useRawCounts && typeof raw.tableCount === 'number' ? raw.tableCount : cap.tableCount;
  const syncedTables = syncTableSlotsToCount(
    raw.tables ?? base.tables,
    resolvedTableCount,
  ).map((t) => ({ ...t }));
  const stations = listStaffStations(normalizedLayout, readiness.validation.grid);

  // Clean reset migration for legacy Gacha rosters (user opted for clean Workforce v2 reset)
  const rawRoster = needsStaffReset
    ? createStarterStaffRoster().map((s) => ({ ...s, station: undefined }))
    : raw.staffRoster;
  const cleanedRoster: RestaurantStaffMember[] = rawRoster.map((s) => ({
    ...s,
    stats: {
      speed: s.stats?.speed ?? 30,
      technique: s.stats?.technique ?? 30,
      hospitality: s.stats?.hospitality ?? 30,
      stamina: s.stats?.stamina ?? 30,
    },
    traits: Array.isArray(s.traits) ? [...s.traits] : [],
    energy: typeof s.energy === 'number' && Number.isFinite(s.energy) ? Math.max(0, Math.min(100, s.energy)) : 100,
    xp: typeof s.xp === 'number' && Number.isFinite(s.xp) ? Math.max(0, s.xp) : 0,
    trainCount: typeof s.trainCount === 'number' ? Math.max(0, s.trainCount) : 0,
    station: s.station ? { ...s.station } : s.station,
  }));
  reconcileStationSlots(cleanedRoster, stations);
  const cleanedOrders = (raw.orders ?? base.orders).map((o) => ({ ...o }));
  reconcileStaffOrderLocks(cleanedRoster, cleanedOrders, syncedTables);

  // Clean quest list: replace legacy q_gacha_3 with q_staff_3
  const rawQuests = Array.isArray(raw.quests) ? raw.quests : base.quests;
  const staffActionsCount = needsStaffReset ? 0 : Math.max(0, raw.staffActionsCount ?? 0);
  const cleanedQuests: RestaurantQuest[] = rawQuests.map((q) => {
    const legacyMetric = String((q as { metric?: unknown }).metric ?? '');
    if (q.id === 'q_gacha_3' || legacyMetric === 'gacha') {
      return {
        id: 'q_staff_3',
        title: 'Tuyển dụng hoặc đào tạo nhân sự 3 lần',
        target: 3,
        progress: Math.min(3, staffActionsCount),
        rewardVnd: 900_000,
        claimed: false,
        metric: 'staff_ops',
      };
    }
    return {
      id: q.id,
      title: q.title,
      target: q.target,
      progress: q.progress,
      rewardVnd: q.rewardVnd,
      claimed: Boolean(q.claimed),
      metric:
        q.metric === 'served' || q.metric === 'market_buys' || q.metric === 'staff_ops'
          ? q.metric
          : 'served',
    };
  });

  const resolvedLevel = raw.level ?? base.level;
  const resolvedRating = raw.rating ?? base.rating;
  const recruitmentPool: StaffRecruitmentPoolState =
    !needsStaffReset && raw.recruitmentPool && Array.isArray(raw.recruitmentPool.candidates)
      ? raw.recruitmentPool
      : {
          cycle: 1,
          refreshCount: 0,
          candidates: generateRecruitmentCandidates(
            `migrated:c1:r0:l${resolvedLevel}`,
            RECRUITMENT_POOL_SIZE,
            resolvedLevel,
            resolvedRating,
            ambience.score,
          ),
        };

  return {
    ...base,
    ...raw,
    staffSystemVersion: STAFF_SYSTEM_VERSION,
    recruitmentPool,
    autoRotateStaff: raw.autoRotateStaff ?? true,
    staffActionsCount,
    unifiedBuildV2: true,
    operatingStatus,
    tableCount: resolvedTableCount,
    stoveTier: useRawCounts && typeof raw.stoveTier === 'number' ? raw.stoveTier : cap.stoveTier,
    drinkBarTier: useRawCounts && typeof raw.drinkBarTier === 'number' ? raw.drinkBarTier : cap.drinkBarTier,
    fridgeCapacity: useRawCounts && typeof raw.fridgeCapacity === 'number' ? raw.fridgeCapacity : cap.fridgeCapacityKg,
    tables: syncedTables,
    orders: cleanedOrders,
    staffRoster: cleanedRoster,
    quests: cleanedQuests,
    currentCycleShortages: raw.currentCycleShortages ?? {},
    lastCycleShortages: raw.lastCycleShortages ?? {},
    cycleIngredientSpendVnd: raw.cycleIngredientSpendVnd ?? 0,
    totalIngredientSpendVnd: raw.totalIngredientSpendVnd ?? 0,
    totalPayrollPaidVnd: raw.totalPayrollPaidVnd ?? 0,
    totalUpgradeSpendVnd: raw.totalUpgradeSpendVnd ?? 0,
    totalAmbienceUpkeepVnd: raw.totalAmbienceUpkeepVnd ?? 0,
    cycleDishSales: raw.cycleDishSales ?? {},
    totalDishSales: raw.totalDishSales ?? {},
    settledCyclesCount: Math.max(raw.settledCyclesCount ?? 0, raw.cycleHistory?.length ?? 0),
    cycleHistory: raw.cycleHistory ?? [],
    reviews: raw.reviews ?? [],
    autoRestockFromMarket: raw.autoRestockFromMarket ?? false,
    serviceStreak: Math.max(0, raw.serviceStreak ?? 0),
    bestServiceStreak: Math.max(raw.bestServiceStreak ?? 0, raw.serviceStreak ?? 0),
    dailySpecialDishId:
      raw.dailySpecialDishId && (raw.activeMenu ?? base.activeMenu).includes(raw.dailySpecialDishId)
        ? raw.dailySpecialDishId
        : null,
    layout: normalizedLayout,
    ownedAssets,
    ownedDecor: raw.ownedDecor ?? {},
    ownedSurfaces,
    ambienceScore: ambience.score,
    lastSimMs: raw.lastSimMs ?? Date.now(),
  };
}

export interface RestaurantBaselineSummary {
  /** Total count of settled active cycles used in all-cycle average computation. */
  settledCycles: number;
  /** Average total servings per cycle across all cycles. */
  avgServedPerCycle: number;
  /** Target servings baseline for a specific active dish (includes 1.25x Rush Hour buffer, min TARGET_STOCK_PER_ACTIVE_INGREDIENT). */
  getDishTargetServings: (dishId: string) => number;
}

/**
 * @brief Computes dynamic Fridge stock baseline from the average servings across all observed cycles.
 * @details Falls back to TARGET_STOCK_PER_ACTIVE_INGREDIENT before any dish has been served, and scales
 *          dynamically with `max(historicalAllCycleAvg, currentCycleServed) * 1.25` once traffic grows.
 * @param state Current RestaurantState.
 * @return RestaurantBaselineSummary with all-cycle averages and per-dish target helper.
 */
export function getRestaurantBaselineSummary(state: RestaurantState): RestaurantBaselineSummary {
  const settledCycles = Math.max(state.settledCyclesCount ?? 0, state.cycleHistory?.length ?? 0);
  const currentTotalServed = Object.values(state.cycleDishSales ?? {}).reduce((s, n) => s + n, 0);
  const settledTotalServed = Math.max(0, state.totalServed - currentTotalServed);
  const historicalAvg = settledCycles > 0 ? settledTotalServed / settledCycles : 0;
  const avgTotalServedPerCycle = Math.max(historicalAvg, currentTotalServed);
  const activeCount = Math.max(1, state.activeMenu.length);
  const equalShare = avgTotalServedPerCycle / activeCount;

  const getDishTargetServings = (dishId: string): number => {
    if (avgTotalServedPerCycle <= 0) {
      return TARGET_STOCK_PER_ACTIVE_INGREDIENT;
    }
    const currentDishSales = state.cycleDishSales?.[dishId] ?? 0;
    const totalDish = state.totalDishSales?.[dishId] ?? currentDishSales;
    const settledDish = Math.max(0, totalDish - currentDishSales);
    const dishHistAvg = settledCycles > 0 ? settledDish / settledCycles : 0;
    const dishBaseline = Math.max(dishHistAvg, currentDishSales, equalShare);
    return Math.max(TARGET_STOCK_PER_ACTIVE_INGREDIENT, Math.ceil(dishBaseline * 1.25));
  };

  return {
    settledCycles,
    avgServedPerCycle: Math.round(avgTotalServedPerCycle * 10) / 10,
    getDishTargetServings,
  };
}

/**
 * @brief Builds the catalog of all ingredients needed by Restaurant recipes, showing all-cycle baseline targets and shortages.
 * @param state Current RestaurantState.
 * @return Ordered list of RestaurantIngredientCatalogEntry.
 */
export function getRestaurantIngredientCatalog(
  state: RestaurantState,
): RestaurantIngredientCatalogEntry[] {
  const baseline = getRestaurantBaselineSummary(state);
  const byId = new Map<
    string,
    { usedByDishes: string[]; inActiveMenu: boolean; targetQty: number }
  >();

  for (const dish of Object.values(RESTAURANT_DISHES)) {
    const isActive = state.activeMenu.includes(dish.id);
    const dishTargetServings = isActive ? baseline.getDishTargetServings(dish.id) : 0;
    for (const [itemId, qtyPerServing] of Object.entries(dish.ingredients)) {
      const existing = byId.get(itemId) ?? {
        usedByDishes: [],
        inActiveMenu: false,
        targetQty: 0,
      };
      existing.usedByDishes.push(dish.name);
      if (isActive) {
        existing.inActiveMenu = true;
        existing.targetQty = roundStockQty(existing.targetQty + qtyPerServing * dishTargetServings);
      }
      byId.set(itemId, existing);
    }
  }

  return Array.from(byId.entries())
    .map(([itemId, info]) => {
      const inFridge = roundStockQty(state.fridge[itemId] ?? 0);
      const shortageLastCycle = roundStockQty(state.lastCycleShortages[itemId] ?? 0);
      return {
        itemId,
        usedByDishes: info.usedByDishes,
        inActiveMenu: info.inActiveMenu,
        inFridge,
        targetQty: info.targetQty,
        shortageLastCycle,
        isShortage: shortageLastCycle > 0 || (info.inActiveMenu && inFridge < info.targetQty),
      };
    })
    .sort((a, b) => Number(b.inActiveMenu) - Number(a.inActiveMenu) || b.shortageLastCycle - a.shortageLastCycle);
}

const EGG_FRIDGE_WEIGHT_KG = 0.1;

/**
 * @brief Returns the fridge capacity weight (in kg) consumed per unit of an ingredient.
 * @details Eggs are counted per piece on the menu/market but occupy 0.1 kg (10 eggs = 1 kg) in the fridge.
 * @param itemId Ingredient item ID.
 * @return Weight in kg per unit.
 */
export function getIngredientFridgeUnitWeightKg(itemId: string): number {
  return itemId === 'chicken_egg' || itemId === 'duck_egg' ? EGG_FRIDGE_WEIGHT_KG : 1;
}

/**
 * @brief Computes total fridge capacity weight (in kg) occupied by a given quantity of an ingredient.
 * @param itemId Ingredient item ID.
 * @param qty Ingredient quantity (kg or pieces for eggs).
 * @return Equivalent weight in kg rounded to 3 decimals.
 */
export function getIngredientFridgeWeightKg(itemId: string, qty: number): number {
  return roundStockQty(Math.max(0, qty) * getIngredientFridgeUnitWeightKg(itemId));
}

/**
 * @brief Computes total fridge capacity used (in kg) across all stored ingredients.
 * @param fridge Inventory map keyed by itemId.
 * @return Total occupied fridge capacity in kg.
 */
export function getFridgeUsedCount(fridge: Record<string, number>): number {
  return roundStockQty(
    Object.entries(fridge).reduce(
      (sum, [itemId, qty]) => sum + getIngredientFridgeWeightKg(itemId, qty),
      0,
    ),
  );
}

/**
 * @brief Unlocks a new dish recipe using shared Garden/Restaurant balanceVnd.
 * @param state Current RestaurantState.
 * @param balanceVnd Shared player balance in VND.
 * @param dishId Target dish ID.
 * @return Updated RestaurantState and nextBalanceVnd.
 */
export function unlockRestaurantDish(
  state: RestaurantState,
  balanceVnd: number,
  dishId: string,
): { state: RestaurantState; nextBalanceVnd: number } {
  const spec = RESTAURANT_DISHES[dishId];
  if (!spec || state.unlockedDishes.includes(dishId)) {
    return { state, nextBalanceVnd: balanceVnd };
  }
  const currentTier = spec.itemKind === 'food' ? state.stoveTier : state.drinkBarTier;
  if (currentTier < spec.requiredTier) {
    return {
      state: {
        ...state,
        logs: [`Cần nâng cấp ${spec.itemKind === 'food' ? 'Bếp' : 'Quầy nước'} lên Tier ${spec.requiredTier} để mở ${spec.name}.`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd,
    };
  }
  if (balanceVnd < spec.unlockCostVnd) {
    return {
      state: {
        ...state,
        logs: [`Không đủ tiền nghiên cứu ${spec.name} (${spec.unlockCostVnd.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd,
    };
  }
  const nextMenu = state.activeMenu.includes(dishId)
    ? state.activeMenu
    : [...state.activeMenu, dishId];
  return {
    state: {
      ...state,
      unlockedDishes: [...state.unlockedDishes, dishId],
      activeMenu: nextMenu,
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + spec.unlockCostVnd,
      logs: [`Đã nghiên cứu mở khóa món ${spec.name}!`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd - spec.unlockCostVnd,
  };
}

/**
 * @brief Toggles an unlocked dish on or off the active serving menu (max 10 dishes).
 * @param state Current RestaurantState.
 * @param dishId Target dish ID.
 * @return Updated RestaurantState.
 */
export function toggleMenuDish(state: RestaurantState, dishId: string): RestaurantState {
  if (!state.unlockedDishes.includes(dishId)) return state;
  const exists = state.activeMenu.includes(dishId);
  if (exists) {
    if (state.activeMenu.length <= 1) return state;
    return {
      ...state,
      activeMenu: state.activeMenu.filter((id) => id !== dishId),
      dailySpecialDishId:
        state.dailySpecialDishId === dishId ? null : (state.dailySpecialDishId ?? null),
    };
  }
  if (state.activeMenu.length >= MAX_ACTIVE_MENU) return state;
  return { ...state, activeMenu: [...state.activeMenu, dishId] };
}

/**
 * @brief Purchases an ingredient into the Bistro fridge from Market using shared balanceVnd.
 * @details Bistro fridge storage is unlimited, so purchases are constrained only by valid quantity and balanceVnd.
 * @param state Current RestaurantState.
 * @param balanceVnd Shared player balance in VND.
 * @param itemId Market item ID.
 * @param qty Quantity to buy.
 * @param unitBuyPriceVnd Live Market buyPriceVnd per unit.
 * @return Updated RestaurantState, nextBalanceVnd, and actual boughtQty.
 */
export function buyIngredientIntoFridge(
  state: RestaurantState,
  balanceVnd: number,
  itemId: string,
  qty: number,
  unitBuyPriceVnd: number,
): { state: RestaurantState; nextBalanceVnd: number; boughtQty: number } {
  const buyQty = Number.isFinite(qty) && qty > 0 ? roundStockQty(qty) : 0;
  if (buyQty <= 0) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      boughtQty: 0,
    };
  }
  const totalCost = Math.round(buyQty * unitBuyPriceVnd);
  if (balanceVnd < totalCost) {
    return {
      state: {
        ...state,
        logs: [`Không đủ tiền nhập nguyên liệu (cần ${totalCost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd,
      boughtQty: 0,
    };
  }
  const nextBuys = state.marketBuysCount + 1;
  return {
    state: {
      ...state,
      fridge: {
        ...state.fridge,
        [itemId]: roundStockQty((state.fridge[itemId] ?? 0) + buyQty),
      },
      marketBuysCount: nextBuys,
      cycleIngredientSpendVnd: (state.cycleIngredientSpendVnd ?? 0) + totalCost,
      totalIngredientSpendVnd: (state.totalIngredientSpendVnd ?? 0) + totalCost,
      quests: state.quests.map((q) =>
        q.metric === 'market_buys' ? { ...q, progress: Math.min(q.target, nextBuys) } : q,
      ),
      logs: [`Đã nhập ${buyQty}x ${itemId} từ Market (-${totalCost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd - totalCost,
    boughtQty: buyQty,
  };
}

/**
 * Ensures the Recruitment Board matches the current server cycle and always has fresh candidates.
 */
export function ensureStaffRecruitmentPool(
  state: RestaurantState,
  cycle: number,
  ownerSeed = 'bistro',
): RestaurantState {
  const safeCycle = Math.max(1, Math.floor(cycle || 1));
  if (
    state.recruitmentPool &&
    state.recruitmentPool.cycle === safeCycle &&
    Array.isArray(state.recruitmentPool.candidates)
  ) {
    return state;
  }
  const ambience = state.ambienceScore ?? 26;
  const candidates = generateRecruitmentCandidates(
    `${ownerSeed}:c${safeCycle}:r0`,
    RECRUITMENT_POOL_SIZE,
    state.level,
    state.rating,
    ambience,
  );
  return {
    ...state,
    recruitmentPool: {
      cycle: safeCycle,
      refreshCount: 0,
      candidates,
    },
  };
}

/**
 * Pays a scaling fee to refresh the Recruitment Board with a brand new batch of candidates.
 */
export function refreshStaffCandidates(
  state: RestaurantState,
  balanceVnd: number,
  cycle: number,
  ownerSeed = 'bistro',
): { state: RestaurantState; nextBalanceVnd: number; ok: boolean; error?: string } {
  const hydrated = ensureStaffRecruitmentPool(state, cycle, ownerSeed);
  const pool = hydrated.recruitmentPool!;
  const cost = getCandidateRefreshCost(pool.refreshCount);
  if (balanceVnd < cost) {
    return {
      state: hydrated,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Không đủ ${cost.toLocaleString('en-US')} đ để làm mới hồ sơ ứng viên.`,
    };
  }
  const nextRefresh = pool.refreshCount + 1;
  const candidates = generateRecruitmentCandidates(
    `${ownerSeed}:c${pool.cycle}:r${nextRefresh}`,
    RECRUITMENT_POOL_SIZE,
    hydrated.level,
    hydrated.rating,
    hydrated.ambienceScore ?? 26,
  );
  return {
    ok: true,
    nextBalanceVnd: balanceVnd - cost,
    state: {
      ...hydrated,
      recruitmentPool: {
        cycle: pool.cycle,
        refreshCount: nextRefresh,
        candidates,
      },
      totalUpgradeSpendVnd: (hydrated.totalUpgradeSpendVnd ?? 0) + cost,
      logs: [
        `📋 Đã làm mới Sàn Tuyển Dụng (${candidates.length} ứng viên mới · -${cost.toLocaleString('en-US')} đ).`,
        ...hydrated.logs,
      ].slice(0, 25),
    },
  };
}

/**
 * Hires a transparent candidate from the Recruitment Board into `staffRoster`,
 * respecting scaling roster cap and auto-assigning into an open matching station slot if available.
 */
export function hireStaffCandidate(
  state: RestaurantState,
  balanceVnd: number,
  candidateId: string,
  cycle = 1,
  ownerSeed = 'bistro',
): { state: RestaurantState; nextBalanceVnd: number; ok: boolean; error?: string; hired?: RestaurantStaffMember } {
  const hydrated = ensureStaffRecruitmentPool(state, cycle, ownerSeed);
  const pool = hydrated.recruitmentPool!;
  const candidate = pool.candidates.find((c) => c.candidateId === candidateId);
  if (!candidate) {
    return {
      state: hydrated,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: 'Hồ sơ ứng viên này không còn khả dụng. Hãy làm mới danh sách.',
    };
  }
  const dims = getLayoutGridSize(hydrated.layout);
  const cap = computeRosterCap(hydrated.level, dims.expansionLevel);
  if (hydrated.staffRoster.length >= cap) {
    return {
      state: hydrated,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Biên chế nhân sự đã đầy (${hydrated.staffRoster.length}/${cap}). Mở rộng mặt bằng hoặc sa thải bớt để tuyển thêm.`,
    };
  }
  if (balanceVnd < candidate.hireCostVnd) {
    return {
      state: hydrated,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Không đủ ${candidate.hireCostVnd.toLocaleString('en-US')} đ phí ký hợp đồng tuyển ${candidate.name}.`,
    };
  }

  const newMember: RestaurantStaffMember = {
    id: `staff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: candidate.name,
    role: candidate.role,
    rank: candidate.rank,
    avatar: candidate.avatar,
    appearanceSeed: candidate.appearanceSeed,
    level: candidate.level,
    xp: 0,
    stats: { ...candidate.stats },
    trainCount: 0,
    traits: [...candidate.traits],
    energy: 100,
    hireCostVnd: candidate.hireCostVnd,
    cycleSalaryVnd: candidate.cycleSalaryVnd,
    assigned: false,
    station: null,
    unpaid: false,
    busyOrderId: null,
  };

  // Auto-assign to first free matching station slot so newly hired staff can start immediately
  const board = getStationSlotBoard(hydrated);
  for (const st of board.stations) {
    if (st.staffRole !== newMember.role) continue;
    const freeSlot = st.slots.find((sl) => !sl.occupant);
    if (freeSlot) {
      newMember.station = { itemUid: st.itemUid, slotIndex: freeSlot.slotIndex };
      newMember.assigned = true;
      break;
    }
  }

  const nextStaffOps = (hydrated.staffActionsCount ?? 0) + 1;
  const roleLabel = STAFF_ROLE_LABELS[newMember.role].label;
  const rankLabel = STAFF_RANK_META[newMember.rank].label;

  return {
    ok: true,
    nextBalanceVnd: balanceVnd - candidate.hireCostVnd,
    hired: newMember,
    state: {
      ...hydrated,
      staffRoster: [...hydrated.staffRoster, newMember],
      recruitmentPool: {
        ...pool,
        candidates: pool.candidates.filter((c) => c.candidateId !== candidateId),
      },
      staffActionsCount: nextStaffOps,
      totalUpgradeSpendVnd: (hydrated.totalUpgradeSpendVnd ?? 0) + candidate.hireCostVnd,
      quests: hydrated.quests.map((q) =>
        q.metric === 'staff_ops' ? { ...q, progress: Math.min(q.target, nextStaffOps) } : q,
      ),
      logs: [
        `🤝 Đã tuyển ${roleLabel} ${newMember.name} (${rankLabel} Lv.${newMember.level}) -${candidate.hireCostVnd.toLocaleString('en-US')} đ!`,
        ...hydrated.logs,
      ].slice(0, 25),
    },
  };
}

/**
 * Dismisses a staff member from the roster, freeing roster cap, station slot, and ongoing payroll.
 */
export function dismissStaffMember(
  state: RestaurantState,
  staffId: string,
): { state: RestaurantState; ok: boolean; error?: string } {
  const target = state.staffRoster.find((s) => s.id === staffId);
  if (!target) {
    return { state, ok: false, error: 'Không tìm thấy nhân sự.' };
  }
  if (target.busyOrderId) {
    return { state, ok: false, error: `${target.name} đang xử lý đơn, chưa thể sa thải lúc này.` };
  }
  const sameRoleCount = state.staffRoster.filter((s) => s.role === target.role).length;
  if (sameRoleCount <= 1) {
    return {
      state,
      ok: false,
      error: `Không thể sa thải ${STAFF_ROLE_LABELS[target.role].label} cuối cùng của quán.`,
    };
  }
  const nextRoster = state.staffRoster
    .filter((s) => s.id !== staffId)
    .map((s) => ({ ...s, station: s.station ? { ...s.station } : s.station }));
  const nextTables = state.tables.map((t) => ({ ...t }));
  const nextOrders = state.orders.map((o) => ({ ...o }));
  reconcileStaffOrderLocks(nextRoster, nextOrders, nextTables);
  return {
    ok: true,
    state: {
      ...state,
      staffRoster: nextRoster,
      tables: nextTables,
      orders: nextOrders,
      logs: [`👋 Đã thanh lý hợp đồng với ${target.name}.`, ...state.logs].slice(0, 25),
    },
  };
}

/**
 * Trains a specific stat (`speed`, `technique`, `hospitality`, `stamina`) for a staff member.
 * Increases stat within current rank cap and adjusts salary modestly (+6%) for realistic ROI balance.
 */
export function trainStaffMember(
  state: RestaurantState,
  balanceVnd: number,
  staffId: string,
  stat: StaffStatKey,
): { state: RestaurantState; nextBalanceVnd: number; ok: boolean; error?: string } {
  const target = state.staffRoster.find((s) => s.id === staffId);
  if (!target) {
    return { state, nextBalanceVnd: balanceVnd, ok: false, error: 'Không tìm thấy nhân sự.' };
  }
  const meta = STAFF_RANK_META[target.rank];
  if (target.trainCount >= meta.maxTrain) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `${target.name} đã đạt giới hạn đào tạo của ${meta.label} (${meta.maxTrain}/${meta.maxTrain}). Hãy thăng chức!`,
    };
  }
  if (target.stats[stat] >= meta.statCap) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Chỉ số ${STAFF_STAT_LABELS[stat].label} đã chạm trần ${meta.statCap} của ${meta.label}.`,
    };
  }
  const cost = computeTrainingCostVnd(target);
  if (balanceVnd < cost) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Không đủ ${cost.toLocaleString('en-US')} đ để đào tạo ${target.name}.`,
    };
  }

  const gain = 5;
  const nextVal = Math.min(meta.statCap, target.stats[stat] + gain);
  const nextSalary = Math.round((target.cycleSalaryVnd * 1.06) / 5_000) * 5_000;
  const nextStaffOps = (state.staffActionsCount ?? 0) + 1;

  return {
    ok: true,
    nextBalanceVnd: balanceVnd - cost,
    state: {
      ...state,
      staffRoster: state.staffRoster.map((s) =>
        s.id === staffId
          ? {
              ...s,
              stats: { ...s.stats, [stat]: nextVal },
              trainCount: s.trainCount + 1,
              cycleSalaryVnd: nextSalary,
            }
          : s,
      ),
      staffActionsCount: nextStaffOps,
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + cost,
      quests: state.quests.map((q) =>
        q.metric === 'staff_ops' ? { ...q, progress: Math.min(q.target, nextStaffOps) } : q,
      ),
      logs: [
        `🎓 Đào tạo ${target.name}: ${STAFF_STAT_LABELS[stat].label} → ${nextVal} (-${cost.toLocaleString('en-US')} đ).`,
        ...state.logs,
      ].slice(0, 25),
    },
  };
}

/**
 * Promotes a staff member to the next career rank (1 -> 2 -> 3 -> 4), raising stat/training caps
 * and unlocking an additional role-appropriate Trait (including Leadership Auras at Rank 3+).
 */
export function promoteStaffMember(
  state: RestaurantState,
  balanceVnd: number,
  staffId: string,
  rng: () => number = Math.random,
): { state: RestaurantState; nextBalanceVnd: number; ok: boolean; error?: string } {
  const target = state.staffRoster.find((s) => s.id === staffId);
  if (!target) {
    return { state, nextBalanceVnd: balanceVnd, ok: false, error: 'Không tìm thấy nhân sự.' };
  }
  const check = canPromoteStaff(target);
  if (!check.eligible || !check.nextRank) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: check.reason ?? 'Chưa đủ điều kiện thăng chức.',
    };
  }
  if (balanceVnd < check.costVnd) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Không đủ ${check.costVnd.toLocaleString('en-US')} đ để thăng chức ${target.name}.`,
    };
  }

  const nextRank = check.nextRank;
  const nextMeta = STAFF_RANK_META[nextRank];
  const nextTraits = pickTraitsForRoleAndRank(
    target.role,
    nextRank,
    target.traits,
    nextMeta.maxTraits,
    rng,
  );
  const boost = (val: number) => Math.min(nextMeta.statCap, val + 4);
  const nextStats: StaffStats = {
    speed: boost(target.stats.speed),
    technique: boost(target.stats.technique),
    hospitality: boost(target.stats.hospitality),
    stamina: boost(target.stats.stamina),
  };
  const nextSalary = Math.max(
    nextMeta.baseSalaryVnd,
    Math.round((target.cycleSalaryVnd * 1.35) / 5_000) * 5_000,
  );
  const nextStaffOps = (state.staffActionsCount ?? 0) + 1;

  return {
    ok: true,
    nextBalanceVnd: balanceVnd - check.costVnd,
    state: {
      ...state,
      staffRoster: state.staffRoster.map((s) =>
        s.id === staffId
          ? {
              ...s,
              rank: nextRank,
              stats: nextStats,
              traits: nextTraits,
              energy: 100,
              cycleSalaryVnd: nextSalary,
            }
          : s,
      ),
      staffActionsCount: nextStaffOps,
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + check.costVnd,
      quests: state.quests.map((q) =>
        q.metric === 'staff_ops' ? { ...q, progress: Math.min(q.target, nextStaffOps) } : q,
      ),
      logs: [
        `🏅 Thăng chức ${target.name} lên ${nextMeta.label} (+4 mọi chỉ số${
          nextTraits.length > target.traits.length ? ' · mở khóa Kỹ năng mới' : ''
        })!`,
        ...state.logs,
      ].slice(0, 25),
    },
  };
}

export function toggleAutoRotateStaff(state: RestaurantState): RestaurantState {
  const next = !(state.autoRotateStaff ?? true);
  return {
    ...state,
    autoRotateStaff: next,
    logs: [
      next
        ? '🔄 Đã BẬT Tự động xoay ca khi nhân sự mệt mỏi (<25% thể lực).'
        : '⏸️ Đã TẮT Tự động xoay ca nhân sự.',
      ...state.logs,
    ].slice(0, 25),
  };
}

/**
 * @brief Assigns, moves, swaps, or removes a Staff member on a specific placed station slot.
 *        Does not reorder or auto-bench unrelated staff.
 */
export function assignStaffToSlot(
  state: RestaurantState,
  itemUid: string,
  slotIndex: number,
  staffId: string | null,
): { state: RestaurantState; ok: boolean; error?: string } {
  const layout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const stations = listStaffStations(layout);
  const targetStation = stations.find((s) => s.itemUid === itemUid);
  if (!targetStation || slotIndex < 0 || slotIndex >= targetStation.slots.length) {
    return {
      state,
      ok: false,
      error: 'Slot vị trí này không tồn tại hoặc đang bị chặn lối.',
    };
  }

  const roster = state.staffRoster.map((s) => ({
    ...s,
    stats: { ...s.stats },
    traits: [...s.traits],
    station: s.station ? { ...s.station } : s.station,
  }));
  const tables = state.tables.map((t) => ({ ...t }));
  const orders = state.orders.map((o) => ({ ...o }));
  reconcileStationSlots(roster, stations);

  const currentOcc = roster.find(
    (s) => s.station?.itemUid === itemUid && s.station?.slotIndex === slotIndex,
  );

  if (staffId === null) {
    if (currentOcc) {
      currentOcc.station = null;
      currentOcc.assigned = false;
      currentOcc.busyOrderId = null;
    }
    reconcileStaffOrderLocks(roster, orders, tables);
    return {
      ok: true,
      state: { ...state, staffRoster: roster, orders, tables },
    };
  }

  const targetStaff = roster.find((s) => s.id === staffId);
  if (!targetStaff) {
    return { state, ok: false, error: 'Không tìm thấy nhân sự.' };
  }
  if (targetStaff.role !== targetStation.staffRole) {
    return {
      state,
      ok: false,
      error: `Vị trí này chỉ nhận ${STAFF_ROLE_LABELS[targetStation.staffRole].label}.`,
    };
  }

  if (currentOcc && currentOcc.id === targetStaff.id) {
    return { ok: true, state: { ...state, staffRoster: roster, orders, tables } };
  }

  if (currentOcc) {
    currentOcc.station = null;
    currentOcc.assigned = false;
    currentOcc.busyOrderId = null;
  }

  targetStaff.station = { itemUid, slotIndex };
  targetStaff.assigned = true;
  targetStaff.busyOrderId = null;
  reconcileStaffOrderLocks(roster, orders, tables);

  return {
    ok: true,
    state: { ...state, staffRoster: roster, orders, tables },
  };
}

/**
 * @brief Backward-compatible wrapper toggling staff shift assignment using station slots.
 */
export function toggleStaffShiftWithResult(
  state: RestaurantState,
  staffId: string,
): { state: RestaurantState; ok: boolean; error?: string } {
  const target = state.staffRoster.find((s) => s.id === staffId);
  if (!target) {
    return { state, ok: false, error: 'Không tìm thấy nhân sự.' };
  }
  if (target.station) {
    return assignStaffToSlot(state, target.station.itemUid, target.station.slotIndex, null);
  }
  if (target.assigned) {
    return {
      ok: true,
      state: {
        ...state,
        staffRoster: state.staffRoster.map((s) =>
          s.id === staffId ? { ...s, assigned: false, station: null, busyOrderId: null } : s,
        ),
      },
    };
  }

  const board = getStationSlotBoard(state);
  const orderedStations = [...board.stations].sort((a, b) => {
    const rank = (r: StaffStationInfo['role']) => (r === 'stove' ? 0 : r === 'drinkBar' ? 1 : 2);
    return rank(a.role) - rank(b.role);
  });
  for (const st of orderedStations) {
    if (st.staffRole !== target.role) continue;
    const freeSlot = st.slots.find((sl) => !sl.occupant);
    if (freeSlot) {
      return assignStaffToSlot(state, st.itemUid, freeSlot.slotIndex, staffId);
    }
  }

  const cap = getRoleSlotCapacity(state, target.role);
  const roleInfo = STAFF_ROLE_LABELS[target.role];
  return {
    state,
    ok: false,
    error:
      cap === 0
        ? `Chưa có slot ${roleInfo.stationHint}! Hãy đặt thêm trong Xây Dựng 3D.`
        : `Hết slot ${roleInfo.stationHint} (${cap}/${cap})! Đặt thêm hoặc nâng cấp thiết bị để xếp thêm ${roleInfo.label}.`,
  };
}

/**
 * @brief Backward-compatible wrapper toggling staff shift assignment.
 */
export function toggleStaffShift(state: RestaurantState, staffId: string): RestaurantState {
  return toggleStaffShiftWithResult(state, staffId).state;
}

/**
 * @brief Upgrades Restaurant capacity or equipment using shared balanceVnd.
 * @param state Current RestaurantState.
 * @param balanceVnd Shared player balance in VND.
 * @param kind Upgrade target ('table' | 'stove' | 'drinkBar' | 'fridge').
 * @return Updated RestaurantState and nextBalanceVnd.
 */
export function upgradeRestaurantFacility(
  state: RestaurantState,
  balanceVnd: number,
  kind: 'table' | 'stove' | 'drinkBar' | 'fridge',
): { state: RestaurantState; nextBalanceVnd: number } {
  const curLayout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const ownedAssets = {
    ...(state.ownedAssets ?? deriveDefaultOwnedAssetsFromLayout(curLayout, state.ownedDecor)),
  };

  if (kind === 'table') {
    if (state.tableCount >= MAX_TABLES) return { state, nextBalanceVnd: balanceVnd };
    const cost = 900_000 + Math.max(0, state.tableCount - 4) * 600_000;
    if (balanceVnd < cost) return { state, nextBalanceVnd: balanceVnd };
    const nextCount = state.tableCount + 1;
    const dims = getLayoutGridSize(curLayout);
    const grid = validateBistroLayout(curLayout).grid;
    const preferred = DEFAULT_TABLE_COORDS[nextCount - 1] ?? { gx: 7, gz: 2 };
    let gx = preferred.gx;
    let gz = preferred.gz;
    const fitsAt = (cx: number, cz: number) =>
      cx >= 0 &&
      cz >= 0 &&
      cx + 2 <= dims.width &&
      cz + 1 <= dims.height &&
      grid.cells[cz]?.[cx] !== 'SOLID' &&
      grid.cells[cz]?.[cx + 1] !== 'SOLID';
    if (!fitsAt(gx, gz)) {
      outer: for (let tz = 1; tz <= dims.height - 2; tz++) {
        for (let tx = 6; tx <= dims.width - 2; tx++) {
          if (fitsAt(tx, tz)) {
            gx = tx;
            gz = tz;
            break outer;
          }
        }
      }
    }
    const nowSlug = Date.now().toString(36);
    const nextLayout = normalizeBistroLayout({
      ...curLayout,
      items: [
        ...curLayout.items,
        {
          uid: `table_${nextCount}_${nowSlug}`,
          assetId: 'table_bistro_wood',
          gx,
          gz,
          rotation: 0,
          tableNumber: nextCount,
        },
        {
          uid: `chair_${nextCount}_${nowSlug}`,
          assetId: 'chair_bistro_wood',
          gx: gx + 1,
          gz,
          rotation: 90,
        },
      ],
    });
    ownedAssets.table_bistro_wood = (ownedAssets.table_bistro_wood ?? 0) + 1;
    ownedAssets.chair_bistro_wood = (ownedAssets.chair_bistro_wood ?? 0) + 1;
    return {
      state: {
        ...state,
        tableCount: nextCount,
        tables: [...state.tables, createEmptyTable(nextCount)],
        layout: nextLayout,
        ownedAssets,
        totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + cost,
        logs: [`Đã mở thêm Bàn #${nextCount} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd - cost,
    };
  }
  if (kind === 'stove') {
    if (state.stoveTier >= 3) return { state, nextBalanceVnd: balanceVnd };
    const cost = state.stoveTier === 1 ? 2_200_000 : 5_500_000;
    if (balanceVnd < cost) return { state, nextBalanceVnd: balanceVnd };
    const nextTier = state.stoveTier + 1;
    const nextAssetId = nextTier === 2 ? 'stove_t2' : 'stove_t3';
    const nextSpec = BUILD_ASSET_BY_ID[nextAssetId]!;
    const dims = getLayoutGridSize(curLayout);
    let replaced = false;
    const nextItems = curLayout.items.map((it) => {
      if (!replaced && BUILD_ASSET_BY_ID[it.assetId]?.role === 'stove') {
        replaced = true;
        const fp = getRotatedFootprint(nextSpec.width, nextSpec.depth, it.rotation);
        const clampedGx = Math.max(0, Math.min(dims.width - fp.w, it.gx));
        const clampedGz = Math.max(0, Math.min(dims.height - fp.d, it.gz));
        return { ...it, assetId: nextAssetId, gx: clampedGx, gz: clampedGz };
      }
      return it;
    });
    if (!replaced) {
      nextItems.push({ uid: `upg_stove_${Date.now()}`, assetId: nextAssetId, gx: 0, gz: 0, rotation: 0 });
    }
    // Prevent wider stove upgrade (3x1 / 4x1) from colliding with drinkBar sitting too close at gx=3..4
    const upgStove = nextItems.find((it) => it.assetId === nextAssetId);
    const barItem = nextItems.find((it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'drinkBar');
    if (upgStove && barItem) {
      const sSpec = BUILD_ASSET_BY_ID[upgStove.assetId]!;
      const bSpec = BUILD_ASSET_BY_ID[barItem.assetId]!;
      const sFp = getRotatedFootprint(sSpec.width, sSpec.depth, upgStove.rotation);
      const bFp = getRotatedFootprint(bSpec.width, bSpec.depth, barItem.rotation);
      const overlaps =
        barItem.gx < upgStove.gx + sFp.w &&
        barItem.gx + bFp.w > upgStove.gx &&
        barItem.gz < upgStove.gz + sFp.d &&
        barItem.gz + bFp.d > upgStove.gz;
      if (overlaps && isInBounds(upgStove.gx + sFp.w + 1, barItem.gz, bFp.w, bFp.d, dims.width, dims.height)) {
        barItem.gx = upgStove.gx + sFp.w + 1;
      }
    }
    ownedAssets[nextAssetId] = (ownedAssets[nextAssetId] ?? 0) + 1;
    return {
      state: {
        ...state,
        stoveTier: nextTier,
        layout: normalizeBistroLayout({ ...curLayout, items: nextItems }),
        ownedAssets,
        totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + cost,
        logs: [`Đã nâng cấp Bếp lên Tier ${nextTier} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd - cost,
    };
  }
  if (kind === 'drinkBar') {
    if (state.drinkBarTier >= 3) return { state, nextBalanceVnd: balanceVnd };
    const cost = state.drinkBarTier === 1 ? 1_600_000 : 4_200_000;
    if (balanceVnd < cost) return { state, nextBalanceVnd: balanceVnd };
    const nextTier = state.drinkBarTier + 1;
    const nextAssetId = nextTier === 2 ? 'drink_bar_t2' : 'drink_bar_t3';
    const nextSpec = BUILD_ASSET_BY_ID[nextAssetId]!;
    const dims = getLayoutGridSize(curLayout);
    let replaced = false;
    const nextItems = curLayout.items.map((it) => {
      if (!replaced && BUILD_ASSET_BY_ID[it.assetId]?.role === 'drinkBar') {
        replaced = true;
        const fp = getRotatedFootprint(nextSpec.width, nextSpec.depth, it.rotation);
        const clampedGx = Math.max(0, Math.min(dims.width - fp.w, it.gx));
        const clampedGz = Math.max(0, Math.min(dims.height - fp.d, it.gz));
        return { ...it, assetId: nextAssetId, gx: clampedGx, gz: clampedGz };
      }
      return it;
    });
    if (!replaced) {
      nextItems.push({ uid: `upg_bar_${Date.now()}`, assetId: nextAssetId, gx: 5, gz: 0, rotation: 0 });
    }
    ownedAssets[nextAssetId] = (ownedAssets[nextAssetId] ?? 0) + 1;
    return {
      state: {
        ...state,
        drinkBarTier: nextTier,
        layout: normalizeBistroLayout({ ...curLayout, items: nextItems }),
        ownedAssets,
        totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + cost,
        logs: [`Đã nâng cấp Quầy Nước lên Tier ${nextTier} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd - cost,
    };
  }
  const cost = 800_000 + Math.floor(Math.max(0, state.fridgeCapacity - 60) / 40) * 500_000;
  if (state.fridgeCapacity >= 260 || balanceVnd < cost) return { state, nextBalanceVnd: balanceVnd };
  ownedAssets.fridge_t1 = (ownedAssets.fridge_t1 ?? 0) + 1;
  return {
    state: {
      ...state,
      fridgeCapacity: state.fridgeCapacity + 60,
      ownedAssets,
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + cost,
      logs: [`Đã mở rộng Tủ lạnh (+60 kg, -${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd - cost,
  };
}

/**
 * @brief Expands the physical restaurant floor grid (`14×11 → 16×13 → 18×15 → 20×16`) using shared balanceVnd.
 */
export function expandRestaurantFloor(
  state: RestaurantState,
  balanceVnd: number,
): { state: RestaurantState; nextBalanceVnd: number; ok: boolean; error?: string } {
  const curLayout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const dims = getLayoutGridSize(curLayout);
  const nextTier = BISTRO_EXPANSION_TIERS[dims.expansionLevel + 1];
  if (!nextTier) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Nhà hàng đã đạt diện tích tối đa (${dims.width}×${dims.height}m).`,
    };
  }
  if (state.level < nextTier.requiredLevel) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Cần Bistro Lv.${nextTier.requiredLevel} để mở rộng ${nextTier.label}.`,
    };
  }
  if (balanceVnd < nextTier.costVnd) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      ok: false,
      error: `Chưa đủ ${nextTier.costVnd.toLocaleString('en-US')} đ để mở rộng nhà hàng.`,
    };
  }

  const expandedLayout = normalizeBistroLayout({
    ...curLayout,
    expansionLevel: nextTier.level,
    gridWidth: nextTier.width,
    gridHeight: nextTier.height,
  });
  const menuInfo = menuKindsPresent(state.activeMenu);
  const { ambience } = getCachedSpatialContext(expandedLayout, menuInfo.hasFood, menuInfo.hasDrink);

  return {
    ok: true,
    nextBalanceVnd: balanceVnd - nextTier.costVnd,
    state: {
      ...state,
      layout: expandedLayout,
      ambienceScore: ambience.score,
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + nextTier.costVnd,
      logs: [
        `🏗️ Đã mở rộng mặt bằng lên ${nextTier.width}×${nextTier.height}m (-${nextTier.costVnd.toLocaleString('en-US')} đ)!`,
        ...state.logs,
      ].slice(0, 25),
    },
  };
}

/**
 * @brief Claims a completed Restaurant quest reward into shared balanceVnd and gachaTickets.
 * @param state Current RestaurantState.
 * @param balanceVnd Shared player balance in VND.
 * @param questId Target quest ID.
 * @return Updated RestaurantState and nextBalanceVnd.
 */
export function claimRestaurantQuest(
  state: RestaurantState,
  balanceVnd: number,
  questId: string,
): { state: RestaurantState; nextBalanceVnd: number } {
  const q = state.quests.find((item) => item.id === questId);
  if (!q || q.claimed || q.progress < q.target) return { state, nextBalanceVnd: balanceVnd };
  return {
    state: {
      ...state,
      quests: state.quests.map((item) => (item.id === questId ? { ...item, claimed: true } : item)),
      logs: [`Nhận thưởng nhiệm vụ "${q.title}": +${q.rewardVnd.toLocaleString('en-US')} đ!`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd + q.rewardVnd,
  };
}

/**
 * @brief Sets or clears Today's Daily Special dish from the active menu (+demand, +8% tip, +20% XP).
 */
export function setRestaurantDailySpecial(
  state: RestaurantState,
  dishId: string | null,
): { state: RestaurantState; ok: boolean; error?: string } {
  if (dishId === null || dishId === state.dailySpecialDishId) {
    return {
      state: {
        ...state,
        dailySpecialDishId: null,
        logs: ['Đã gỡ Món Đặc Biệt hôm nay.', ...state.logs].slice(0, 25),
      },
      ok: true,
    };
  }
  const spec = RESTAURANT_DISHES[dishId];
  if (!spec || !state.activeMenu.includes(dishId)) {
    return { state, ok: false, error: 'Món này cần nằm trong Thực đơn đang bán.' };
  }
  return {
    state: {
      ...state,
      dailySpecialDishId: dishId,
      logs: [`⭐ Đặt Món Đặc Biệt Hôm Nay: ${spec.name} (+nhu cầu, +8% tip, +20% XP).`, ...state.logs].slice(0, 25),
    },
    ok: true,
  };
}

/**
 * @brief Toggles rush priority on a waiting table's active order (+15% prep/serve speed & queue jump).
 */
export function prioritizeRestaurantOrder(
  state: RestaurantState,
  tableIndex: number,
): { state: RestaurantState; ok: boolean; error?: string } {
  const tbl = state.tables.find((t) => t.index === tableIndex);
  if (!tbl || tbl.status !== 'waiting_order' || !tbl.activeOrderId) {
    return { state, ok: false, error: `Bàn #${tableIndex} hiện không có đơn đang chờ.` };
  }
  const ord = state.orders.find((o) => o.id === tbl.activeOrderId);
  if (!ord || ord.status === 'eating') {
    return { state, ok: false, error: 'Đơn này đã phục vụ xong.' };
  }
  const nextPriority = !ord.priority;
  return {
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === ord.id ? { ...o, priority: nextPriority } : o)),
      logs: [
        nextPriority
          ? `⚡ Đã đánh dấu Ưu tiên đơn Bàn #${tableIndex} (${ord.dishName}).`
          : `Bỏ ưu tiên đơn Bàn #${tableIndex}.`,
        ...state.logs,
      ].slice(0, 25),
    },
    ok: true,
  };
}

/**
 * @brief Owner hands-on table care: greets waiting guests (+18% patience) or expedites ready/serving dishes (1x per order).
 */
export function assistRestaurantTable(
  state: RestaurantState,
  tableIndex: number,
): { state: RestaurantState; ok: boolean; error?: string; mode?: 'greet' | 'expedite' } {
  const tbl = state.tables.find((t) => t.index === tableIndex);
  if (!tbl || tbl.status !== 'waiting_order' || !tbl.activeOrderId) {
    return { state, ok: false, error: `Bàn #${tableIndex} không cần hỗ trợ lúc này.` };
  }
  const ord = state.orders.find((o) => o.id === tbl.activeOrderId);
  if (!ord || ord.status === 'eating') {
    return { state, ok: false, error: 'Đơn này đã được phục vụ xong.' };
  }
  if (ord.assistedByOwner) {
    return { state, ok: false, error: 'Đơn này đã được chủ quán chăm sóc rồi.' };
  }

  if (ord.status === 'queued' || ord.status === 'cooking') {
    const nextPatience = Math.min(100, Math.round((tbl.patiencePct + 18) * 10) / 10);
    return {
      state: {
        ...state,
        tables: state.tables.map((t) =>
          t.index === tableIndex ? { ...t, patiencePct: nextPatience } : t,
        ),
        orders: state.orders.map((o) =>
          o.id === ord.id ? { ...o, assistedByOwner: true } : o,
        ),
        logs: [`🍵 Chủ quán chăm sóc Bàn #${tableIndex}: +18% kiên nhẫn cho khách!`, ...state.logs].slice(0, 25),
      },
      ok: true,
      mode: 'greet',
    };
  }

  const targetDur = ord.serveDurationSec ?? 2.8;
  const boostSec = Math.max(1.0, targetDur * 0.4);
  const nextPatience = Math.min(100, Math.round((tbl.patiencePct + 10) * 10) / 10);
  const nextServeProg = Math.min(Math.max(0, targetDur - 0.15), ord.serveProgressSec + boostSec);
  return {
    state: {
      ...state,
      tables: state.tables.map((t) =>
        t.index === tableIndex ? { ...t, patiencePct: nextPatience } : t,
      ),
      orders: state.orders.map((o) =>
        o.id === ord.id
          ? { ...o, assistedByOwner: true, serveProgressSec: nextServeProg }
          : o,
      ),
      logs: [`🏃 Phụ đẩy món Bàn #${tableIndex}: +tốc bưng bàn & +10% kiên nhẫn!`, ...state.logs].slice(0, 25),
    },
    ok: true,
    mode: 'expedite',
  };
}

/**
 * @brief Advances the 3-column Restaurant simulation by dt seconds using shared balanceVnd.
 * @param prev Current RestaurantState.
 * @param dt Elapsed simulation seconds.
 * @param balanceVnd Shared Garden/Restaurant balance in VND.
 * @param isRushHour Whether server cycle is currently in peak rush window.
 * @param rng Deterministic random provider (0..1).
 * @return Next RestaurantState and updated balanceVnd.
 */
export function stepRestaurantSimulation(
  prev: RestaurantState,
  dt: number,
  balanceVnd: number,
  isRushHour = false,
  rng: () => number = Math.random,
): { state: RestaurantState; nextBalanceVnd: number } {
  const safeDt = Math.max(0, Math.min(2, dt));
  let nextBalance = balanceVnd;
  let cycleRevenueVnd = prev.cycleRevenueVnd;
  let totalRevenueVnd = prev.totalRevenueVnd;
  let totalServed = prev.totalServed;
  let rating = prev.rating;
  let xp = prev.xp;
  let level = prev.level;
  let serviceStreak = Math.max(0, prev.serviceStreak ?? 0);
  let bestServiceStreak = Math.max(prev.bestServiceStreak ?? 0, serviceStreak);
  const activeSpecialDishId =
    prev.dailySpecialDishId && prev.activeMenu.includes(prev.dailySpecialDishId)
      ? prev.dailySpecialDishId
      : null;
  const fridge = { ...prev.fridge };
  const currentShortages = { ...prev.currentCycleShortages };
  const cycleDishSales = { ...(prev.cycleDishSales ?? {}) };
  const totalDishSales = { ...(prev.totalDishSales ?? {}) };
  const reviews = [...(prev.reviews ?? [])];
  const logs = [...prev.logs];
  const roster: RestaurantStaffMember[] = prev.staffRoster.map((s) => ({
    ...s,
    stats: { ...s.stats },
    traits: [...s.traits],
    station: s.station ? { ...s.station } : s.station,
  }));
  const tables = prev.tables.map((t) => ({ ...t }));
  const orders = prev.orders.map((o) => ({ ...o }));

  const layout = isAlreadyNormalizedLayout(prev.layout)
    ? prev.layout
    : normalizeBistroLayout(prev.layout, {
        tableCount: tables.length,
        stoveTier: prev.stoveTier,
        drinkBarTier: prev.drinkBarTier,
        fridgeCapacity: prev.fridgeCapacity,
      });
  const menuInfo = menuKindsPresent(prev.activeMenu);
  const { readiness, ambience, tableAuras } = getCachedSpatialContext(
    layout,
    menuInfo.hasFood,
    menuInfo.hasDrink,
  );
  const layoutValidation = readiness.validation;
  const capacities = readiness.capacities;
  const stations = listStaffStations(layout, layoutValidation.grid);
  const stationByUid = new Map(stations.map((s) => [s.itemUid, s]));
  reconcileStationSlots(roster, stations);
  reconcileStaffOrderLocks(roster, orders, tables);

  // Prep / Build / Missing-Equipment Phase (CLOSED): pause service cleanly and let staff recover stamina
  if (prev.operatingStatus === 'CLOSED' || !readiness.canOpen) {
    for (const s of roster) {
      if (s.energy < 100) {
        const rec = computeStaffEnergyRecoveryPerSec(s) * safeDt;
        s.energy = Math.min(100, Math.round((s.energy + rec) * 100) / 100);
      }
    }
    return {
      state: {
        ...prev,
        operatingStatus: 'CLOSED',
        ambienceScore: ambience.score,
        dailySpecialDishId: activeSpecialDishId,
        staffRoster: roster,
        lastSimMs: Date.now(),
      },
      nextBalanceVnd: balanceVnd,
    };
  }

  // 1. Spawn customers at empty tables & record ingredient shortages
  // Final 3 minutes of each cycle = Rush Hour (faster arrivals, up to 2 groups per wave)
  let spawnCooldownSec = prev.spawnCooldownSec - safeDt * (isRushHour ? 2.4 : 1);
  if (spawnCooldownSec <= 0) {
    const emptyTables = tables.filter((t) => t.status === 'empty');
    if (emptyTables.length > 0 && prev.activeMenu.length > 0) {
      const menuDishes = prev.activeMenu
        .map((id) => RESTAURANT_DISHES[id])
        .filter((d): d is RestaurantDishSpec => Boolean(d));

      // Track any missing ingredients across active menu dishes so Farm Worker prioritizes them next cycle
      for (const d of menuDishes) {
        for (const [k, req] of Object.entries(d.ingredients)) {
          if ((fridge[k] ?? 0) < req) {
            currentShortages[k] = roundStockQty((currentShortages[k] ?? 0) + (req - (fridge[k] ?? 0)));
          }
        }
      }

      const maxGroupsThisWave = isRushHour ? 2 : 1;
      let spawnedAny = false;
      let checkedEmpty = false;

      for (let g = 0; g < Math.min(maxGroupsThisWave, emptyTables.length); g += 1) {
        const emptyTable = emptyTables[g];
        const availableDishes = menuDishes.filter(
          (d) =>
            (d.itemKind === 'drink' ? capacities.drinkBarCount > 0 : capacities.stoveCount > 0) &&
            Object.entries(d.ingredients).every(([k, req]) => (fridge[k] ?? 0) >= req),
        );
        if (availableDishes.length === 0) {
          checkedEmpty = true;
          break;
        }
        spawnedAny = true;

        const customerName = CUSTOMER_NAMES[Math.floor(rng() * CUSTOMER_NAMES.length)];
        const customerType = resolveCustomerType(customerName);

        let dish: RestaurantDishSpec | undefined;
        const specialDish = activeSpecialDishId
          ? availableDishes.find((d) => d.id === activeSpecialDishId)
          : undefined;
        if (specialDish && rng() < 0.45) {
          dish = specialDish;
        } else if (customerType === 'tourist') {
          const tier2Plus = availableDishes.filter((d) => d.requiredTier >= 2);
          if (tier2Plus.length > 0 && rng() < 0.7) {
            dish = tier2Plus[Math.floor(rng() * tier2Plus.length)];
          }
        }

        if (!dish) {
          // Spread orders evenly across available dishes & alternate food/drink instead of repeating one dish
          const lastOrder = orders[orders.length - 1];
          const activeCountByDish: Record<string, number> = {};
          for (const o of orders) {
            activeCountByDish[o.dishId] = (activeCountByDish[o.dishId] ?? 0) + 1;
          }
          const scored = availableDishes.map((d) => ({
            dish: d,
            count: (cycleDishSales[d.id] ?? 0) + (activeCountByDish[d.id] ?? 0),
          }));
          const minCount = Math.min(...scored.map((s) => s.count));
          let pool = scored.filter((s) => s.count <= minCount).map((s) => s.dish);
          if (lastOrder && pool.length > 1) {
            const lastSpec = RESTAURANT_DISHES[lastOrder.dishId];
            const oppositeKindPool = pool.filter((d) => d.itemKind !== lastSpec?.itemKind);
            if (oppositeKindPool.length > 0) {
              pool = oppositeKindPool;
            }
          }
          dish = pool[Math.floor(rng() * pool.length)];
        }

        for (const [k, req] of Object.entries(dish.ingredients)) {
          fridge[k] = roundStockQty((fridge[k] ?? 0) - req);
        }
        const orderId = `ord-${Date.now()}-${g}-${Math.floor(rng() * 10000)}`;
        emptyTable.status = 'waiting_order';
        emptyTable.customerName = customerName;
        emptyTable.customerType = customerType;
        emptyTable.patiencePct = 100;
        emptyTable.activeOrderId = orderId;
        const masteryInfo = getDishMasteryInfo(dish.id, totalDishSales[dish.id] ?? 0);
        orders.push({
          id: orderId,
          tableId: emptyTable.id,
          tableIndex: emptyTable.index,
          dishId: dish.id,
          dishName: dish.name,
          priceVnd: masteryInfo.effectiveSellPriceVnd,
          status: 'queued',
          cookProgressSec: 0,
          cookDurationSec: dish.cookSeconds,
          serveProgressSec: 0,
          chefId: null,
          waiterId: null,
        });
      }

      if (!spawnedAny && checkedEmpty) {
        const missingMsg = 'Khách ghé quán nhưng Tủ lạnh đang thiếu nguyên liệu cho các món trên Menu!';
        if (logs[0] !== missingMsg) {
          logs.unshift(missingMsg);
        }
      }
    }
    spawnCooldownSec = isRushHour
      ? Math.max(3.5, 6.8 - tables.length * 0.25)
      : Math.max(4.5, 9.5 - tables.length * 0.45);
  }

  const tableById = new Map(tables.map((t) => [t.id, t]));

  const hasKitchenAura = roster.some(
    (s) => s.assigned && !s.unpaid && !isStaffExhausted(s) && hasStaffTrait(s, 'head_chef_aura'),
  );
  const staffSpeedOpts = { isRushHour, hasKitchenAura };

  const grantStaffXp = (member: RestaurantStaffMember | undefined, amount: number): void => {
    if (!member || member.unpaid || amount <= 0) return;
    const idx = roster.findIndex((r) => r.id === member.id);
    if (idx < 0) return;
    const prevLvl = roster[idx].level;
    const nextMember = awardStaffXp(roster[idx], amount);
    roster[idx] = nextMember;
    if (nextMember.level > prevLvl) {
      logs.unshift(`⭐ ${nextMember.name} lên Cấp ${nextMember.level}!`);
    }
  };

  // 2. Assign idle chefs (stove <-> food) & baristas (drinkBar <-> drink) strictly bound to matching station role
  const activeStoveChefs = roster.filter(
    (s) =>
      s.role === 'chef' &&
      s.assigned &&
      s.station &&
      stationByUid.get(s.station.itemUid)?.role === 'stove',
  );
  const activeBarBaristas = roster.filter(
    (s) =>
      s.role === 'barista' &&
      s.assigned &&
      s.station &&
      stationByUid.get(s.station.itemUid)?.role === 'drinkBar',
  );
  let cookingStoveCount = orders.filter(
    (o) => o.status === 'cooking' && RESTAURANT_DISHES[o.dishId]?.itemKind !== 'drink',
  ).length;
  let cookingBarCount = orders.filter(
    (o) => o.status === 'cooking' && RESTAURANT_DISHES[o.dishId]?.itemKind === 'drink',
  ).length;

  const startedCookingThisTick = new Set<string>();
  const queuedOrders = orders
    .filter((o) => o.status === 'queued')
    .sort((a, b) => {
      const priDiff = (a.priority ? 0 : 1) - (b.priority ? 0 : 1);
      if (priDiff !== 0) return priDiff;
      return (tableById.get(a.tableId)?.patiencePct ?? 100) - (tableById.get(b.tableId)?.patiencePct ?? 100);
    });

  for (const ord of queuedOrders) {
    const dish = RESTAURANT_DISHES[ord.dishId];
    const station = dish?.itemKind === 'drink' ? 'drinkBar' : 'stove';
    const hasOpenSlot =
      station === 'drinkBar'
        ? cookingBarCount < Math.max(1, capacities.drinkBarSlots)
        : cookingStoveCount < Math.max(1, capacities.stoveSlots);
    if (!hasOpenSlot) continue;

    const pool = station === 'drinkBar' ? activeBarBaristas : activeStoveChefs;
    const freeMakers = pool.filter((c) => !c.busyOrderId);
    if (freeMakers.length === 0) continue;

    let bestMaker = freeMakers[0];
    let bestScore =
      computeStaffWorkSpeed(bestMaker, staffSpeedOpts) *
      computeChefCraftSpeedBonus(bestMaker, dish?.requiredTier ?? 1, dish?.itemKind ?? 'food');
    for (let i = 1; i < freeMakers.length; i += 1) {
      const cand = freeMakers[i];
      const sc =
        computeStaffWorkSpeed(cand, staffSpeedOpts) *
        computeChefCraftSpeedBonus(cand, dish?.requiredTier ?? 1, dish?.itemKind ?? 'food');
      if (sc > bestScore) {
        bestMaker = cand;
        bestScore = sc;
      }
    }

    bestMaker.busyOrderId = ord.id;
    ord.chefId = bestMaker.id;
    ord.status = 'cooking';
    startedCookingThisTick.add(ord.id);
    if (station === 'drinkBar') cookingBarCount++;
    else cookingStoveCount++;
    if (ord.cookProgressSec === 0) {
      const travelSec = computeOrderCookTravelSec(
        layoutValidation.metrics,
        station,
        computeStaffWorkSpeed(bestMaker, staffSpeedOpts),
      );
      ord.cookDurationSec = Math.round(((dish?.cookSeconds ?? ord.cookDurationSec) + travelSec) * 10) / 10;
    }
  }

  for (const ord of orders) {
    if (ord.status === 'cooking' && !startedCookingThisTick.has(ord.id)) {
      const dish = RESTAURANT_DISHES[ord.dishId];
      const station = dish?.itemKind === 'drink' ? 'drinkBar' : 'stove';
      const maker = roster.find((c) => c.id === ord.chefId);
      const equipBonus = station === 'drinkBar' ? capacities.drinkBarSpeedBonus : capacities.stoveSpeedBonus;
      const specialtyMult = computeChefCraftSpeedBonus(
        maker,
        dish?.requiredTier ?? 1,
        dish?.itemKind ?? 'food',
      );
      const priorityMult = ord.priority ? 1.15 : 1;
      const speed =
        (maker ? computeStaffWorkSpeed(maker, staffSpeedOpts) : 1) *
        equipBonus *
        specialtyMult *
        priorityMult;
      ord.cookProgressSec += safeDt * speed;
      if (ord.cookProgressSec >= ord.cookDurationSec) {
        ord.cookProgressSec = ord.cookDurationSec;
        ord.status = 'ready';
        if (maker && maker.busyOrderId === ord.id) maker.busyOrderId = null;
        if (maker && !maker.unpaid && dish && hasStaffTrait(maker, 'thrifty_prep') && rng() < 0.15) {
          for (const [k, req] of Object.entries(dish.ingredients)) {
            fridge[k] = roundStockQty((fridge[k] ?? 0) + req);
          }
        }
        grantStaffXp(maker, 8);
      }
    }
  }

  // 3. Assign fastest idle waiters (sorted by priority & urgency) to ready orders & advance serving
  const activeWaiters = roster.filter((s) => s.role === 'waiter' && s.assigned);
  const pickFastestIdleWaiter = (): RestaurantStaffMember | undefined => {
    let best: RestaurantStaffMember | undefined;
    let bestSpeed = -1;
    for (const w of activeWaiters) {
      if (w.busyOrderId) continue;
      const sp = computeStaffWorkSpeed(w, staffSpeedOpts);
      if (sp > bestSpeed) {
        best = w;
        bestSpeed = sp;
      }
    }
    return best;
  };
  const startedServingThisTick = new Set<string>();
  const readyOrders = orders
    .filter((o) => o.status === 'ready')
    .sort((a, b) => {
      const priDiff = (a.priority ? 0 : 1) - (b.priority ? 0 : 1);
      if (priDiff !== 0) return priDiff;
      return (tableById.get(a.tableId)?.patiencePct ?? 100) - (tableById.get(b.tableId)?.patiencePct ?? 100);
    });

  for (const ord of readyOrders) {
    const idleWaiter = pickFastestIdleWaiter();
    if (!idleWaiter) break;
    idleWaiter.busyOrderId = ord.id;
    ord.waiterId = idleWaiter.id;
    ord.status = 'serving';
    startedServingThisTick.add(ord.id);
    ord.serveDurationSec = computeOrderServeDurationSec(
      layoutValidation.metrics,
      ord.tableIndex,
      1,
    );
  }

  for (const ord of orders) {
    if (ord.status === 'serving' && !startedServingThisTick.has(ord.id)) {
      const waiter = roster.find((w) => w.id === ord.waiterId);
      const speed =
        (waiter ? computeStaffWorkSpeed(waiter, staffSpeedOpts) : 1) * (ord.priority ? 1.15 : 1);
      const targetServeSec = ord.serveDurationSec ?? 2.8;
      ord.serveProgressSec += safeDt * speed;
      if (ord.serveProgressSec >= targetServeSec) {
        ord.status = 'eating';
        if (waiter && waiter.busyOrderId === ord.id) waiter.busyOrderId = null;
        grantStaffXp(waiter, 7);
        const tbl = tables.find((t) => t.id === ord.tableId);
        if (tbl) {
          tbl.status = 'eating';
          tbl.eatRemainingSec = 11.5;
        }
      }
    }
  }

  // 3b. Auto-assign idle waiters to dirty tables and advance cleaning (dish_sink & flash_busser accelerate dishwashing)
  const dishSinkCount = layout.items.filter((it) => it.assetId === 'dish_sink').length;
  const baseDirtyCleanSec = Number((3.2 * Math.max(0.55, 1 - dishSinkCount * 0.25)).toFixed(2));
  const startedCleaningTableIds = new Set<string>();

  // Release any orphan clean:* lock on waiters if table is no longer dirty
  const dirtyTableIdSet = new Set(tables.filter((t) => t.status === 'dirty').map((t) => t.id));
  for (const w of roster) {
    if (w.busyOrderId?.startsWith('clean:') && !dirtyTableIdSet.has(w.busyOrderId.slice(6))) {
      w.busyOrderId = null;
    }
  }

  const dirtyTablesSorted = tables
    .filter((t) => t.status === 'dirty')
    .sort((a, b) => (a.dirtyRemainingSec ?? baseDirtyCleanSec) - (b.dirtyRemainingSec ?? baseDirtyCleanSec));

  for (const tbl of dirtyTablesSorted) {
    const assignedWaiter = tbl.cleaningWaiterId
      ? activeWaiters.find((w) => w.id === tbl.cleaningWaiterId)
      : undefined;
    if (!assignedWaiter) {
      tbl.cleaningWaiterId = null;
      const idleWaiter = pickFastestIdleWaiter();
      if (idleWaiter) {
        tbl.cleaningWaiterId = idleWaiter.id;
        idleWaiter.busyOrderId = `clean:${tbl.id}`;
        startedCleaningTableIds.add(tbl.id);
      }
    }
  }

  for (const tbl of tables) {
    if (tbl.status !== 'dirty' || !tbl.cleaningWaiterId) continue;
    if (startedCleaningTableIds.has(tbl.id) && safeDt < 0.5) continue;
    const waiter = activeWaiters.find((w) => w.id === tbl.cleaningWaiterId);
    if (!waiter) {
      tbl.cleaningWaiterId = null;
      continue;
    }
    const cleanSpeed =
      computeStaffWorkSpeed(waiter, staffSpeedOpts) * computeWaiterCleanSpeedMult(waiter);
    const nextRem = Math.max(0, (tbl.dirtyRemainingSec ?? baseDirtyCleanSec) - safeDt * cleanSpeed);
    tbl.dirtyRemainingSec = Number(nextRem.toFixed(2));
    if (nextRem <= 0) {
      tbl.status = 'empty';
      tbl.dirtyRemainingSec = 0;
      tbl.cleaningWaiterId = null;
      if (waiter.busyOrderId === `clean:${tbl.id}`) {
        waiter.busyOrderId = null;
      }
      grantStaffXp(waiter, 4);
    }
  }

  // 4. Advance table patience & eating completion (with Workforce v2 Stats/Traits, Archetypes, Streak & MAX_TIP_RATE cap)
  const remainingOrders: RestaurantOrder[] = [];
  const completedOrderIds = new Set<string>();

  const hasFlowerDecor = (prev.flowerDecorCyclesLeft ?? 0) > 0;
  const basePatienceDecayScale = Math.max(0.65, (hasFlowerDecor ? 0.75 : 1) * ambience.patienceDecayScale);
  const staffPatienceScale = computeDiningPatienceScale(activeWaiters);

  for (const tbl of tables) {
    if (tbl.status === 'waiting_order') {
      const customerType = tbl.customerType ?? resolveCustomerType(tbl.customerName);
      const tableAura = tableAuras[tbl.index];
      const archetypeDecayMult =
        customerType === 'critic' ? 1.25 : customerType === 'tourist' ? 0.9 : 1.0;
      const effectivePatienceScale = Math.max(
        0.5,
        basePatienceDecayScale *
          staffPatienceScale *
          (tableAura?.patienceDecayMult ?? 1) *
          archetypeDecayMult,
      );
      tbl.patiencePct = Math.max(0, tbl.patiencePct - safeDt * 0.85 * effectivePatienceScale);
      if (tbl.patiencePct <= 0 && tbl.activeOrderId) {
        completedOrderIds.add(tbl.activeOrderId);
        const lostOrd = orders.find((o) => o.id === tbl.activeOrderId);
        if (lostOrd?.chefId) {
          const c = roster.find((s) => s.id === lostOrd.chefId);
          if (c && c.busyOrderId === lostOrd.id) c.busyOrderId = null;
        }
        if (lostOrd?.waiterId) {
          const w = roster.find((s) => s.id === lostOrd.waiterId);
          if (w && w.busyOrderId === lostOrd.id) w.busyOrderId = null;
        }
        serviceStreak = 0;
        const ratingPenalty = customerType === 'critic' ? 0.2 : 0.1;
        rating = Math.max(1, Math.round((rating - ratingPenalty) * 10) / 10);
        reviews.unshift({
          id: `rev-${Date.now()}-${Math.floor(rng() * 10000)}`,
          customerName: tbl.customerName ?? `Khách Bàn #${tbl.index}`,
          dishName: lostOrd?.dishName ?? 'Món ăn',
          stars: 1,
          comment:
            customerType === 'critic'
              ? `Critic đợi ${lostOrd?.dishName ?? 'món'} quá lâu, đánh giá 1★ (-0.2 ⭐)!`
              : `Đợi ${lostOrd?.dishName ?? 'món'} quá lâu, đành rời quán (-0.1 ⭐).`,
          tipVnd: 0,
          createdAtMs: Date.now(),
        });
        tbl.status = 'empty';
        tbl.customerName = null;
        tbl.customerType = undefined;
        tbl.activeOrderId = null;
        logs.unshift(
          customerType === 'critic'
            ? `Food Critic Bàn #${tbl.index} mất kiên nhẫn rời quán (-0.2 ⭐)!`
            : `Bàn #${tbl.index} mất kiên nhẫn rời quán (-0.1 ⭐).`,
        );
      }
    } else if (tbl.status === 'eating') {
      tbl.eatRemainingSec -= safeDt;
      if (tbl.eatRemainingSec <= 0 && tbl.activeOrderId) {
        const doneOrd = orders.find((o) => o.id === tbl.activeOrderId);
        const customerType = tbl.customerType ?? resolveCustomerType(tbl.customerName);
        if (doneOrd) {
          const doneDish = RESTAURANT_DISHES[doneOrd.dishId];
          const maker = doneOrd.chefId ? roster.find((s) => s.id === doneOrd.chefId) : undefined;
          const isMasterQuality = Boolean(
            maker &&
              !maker.unpaid &&
              (maker.stats.technique >= 70 ||
                maker.rank >= 4 ||
                hasStaffTrait(maker, 'fine_dining_touch') ||
                hasStaffTrait(maker, 'signature_blend')),
          );
          let stars: 3 | 4 | 5 = tbl.patiencePct >= 75 ? 5 : tbl.patiencePct >= 45 ? 4 : 3;
          if (isMasterQuality && tbl.patiencePct >= 35) {
            stars = Math.max(4, stars) as 3 | 4 | 5;
          }
          if (stars >= 4) {
            serviceStreak += 1;
            bestServiceStreak = Math.max(bestServiceStreak, serviceStreak);
          }

          const tableAura = tableAuras[tbl.index];
          const masteryInfo = getDishMasteryInfo(doneOrd.dishId, totalDishSales[doneOrd.dishId] ?? 0);
          const baseTipRate = rating >= 4.5 ? 0.12 : 0.05;
          const ambienceTipBoost = ambience.tipBonusPct / 100;
          const auraTipBoost = (tableAura?.tipBonusPct ?? 0) / 100;
          const masteryTipBoost = masteryInfo.tipBonusPct / 100;
          const flowerBoost = hasFlowerDecor ? 0.15 : 0;
          const hospitalityBoost = computeDiningHospitalityTipBonus(activeWaiters, customerType);
          const craftQualityBoost = computeCraftQualityTipBonus(
            maker,
            doneDish?.itemKind ?? 'food',
          );
          const specialBoost = activeSpecialDishId === doneOrd.dishId ? 0.08 : 0;
          const streakTipBoost = Math.min(0.08, Math.floor(serviceStreak / 5) * 0.02);
          const archetypeTipBoost =
            customerType === 'critic' && tbl.patiencePct >= 60
              ? 0.15
              : customerType === 'tourist'
                ? 0.1
                : 0;
          const tipRate = Math.min(
            MAX_TIP_RATE,
            baseTipRate +
              ambienceTipBoost +
              auraTipBoost +
              masteryTipBoost +
              flowerBoost +
              hospitalityBoost +
              craftQualityBoost +
              specialBoost +
              streakTipBoost +
              archetypeTipBoost,
          );
          const tip = Math.round(doneOrd.priceVnd * tipRate);
          const earned = doneOrd.priceVnd + tip;
          nextBalance += earned;
          cycleRevenueVnd += earned;
          totalRevenueVnd += earned;
          totalServed += 1;
          cycleDishSales[doneOrd.dishId] = (cycleDishSales[doneOrd.dishId] ?? 0) + 1;
          totalDishSales[doneOrd.dishId] = (totalDishSales[doneOrd.dishId] ?? 0) + 1;

          const baseXp = customerType === 'critic' && stars >= 4 ? 25 : 15;
          const streakXpMult = 1 + Math.min(0.25, Math.floor(serviceStreak / 5) * 0.05);
          const specialXpMult = activeSpecialDishId === doneOrd.dishId ? 1.2 : 1;
          xp += Math.round(baseXp * streakXpMult * specialXpMult);
          while (xp >= level * 120) {
            xp -= level * 120;
            level += 1;
          }

          const baseRatingGain = customerType === 'critic' && stars >= 4 ? 0.05 : 0.02;
          const masterRatingGain = isMasterQuality ? 0.01 : 0;
          rating = Math.min(5, Math.round((rating + baseRatingGain + masterRatingGain) * 100) / 100);

          const comment =
            stars === 5
              ? customerType === 'critic'
                ? `Critic khen ngợi ${doneOrd.dishName}: đẳng cấp Michelin!`
                : `${doneOrd.dishName} xuất sắc, phục vụ cực nhanh!`
              : stars === 4
                ? `${doneOrd.dishName} ngon, không gian ấm cúng.`
                : `${doneOrd.dishName} tạm ổn, lần sau ra món nhanh hơn nhé.`;
          reviews.unshift({
            id: `rev-${Date.now()}-${Math.floor(rng() * 10000)}`,
            customerName: tbl.customerName ?? `Khách Bàn #${tbl.index}`,
            dishName: doneOrd.dishName,
            stars,
            comment,
            tipVnd: tip,
            createdAtMs: Date.now(),
          });
          completedOrderIds.add(doneOrd.id);
        }
        tbl.status = 'dirty';
        tbl.dirtyRemainingSec = baseDirtyCleanSec;
        tbl.cleaningWaiterId = null;
        tbl.customerName = null;
        tbl.customerType = undefined;
        tbl.activeOrderId = null;
        tbl.patiencePct = 100;
      }
    }
  }

  // 5. Update staff stamina / energy & perform Auto-Rotate Shift for exhausted idle staff
  for (const s of roster) {
    if (s.assigned) {
      const drain = computeStaffEnergyDrainPerSec(s, Boolean(s.busyOrderId), isRushHour) * safeDt;
      s.energy = Math.max(0, Math.round((s.energy - drain) * 100) / 100);
    } else if (s.energy < 100) {
      const rec = computeStaffEnergyRecoveryPerSec(s) * safeDt;
      s.energy = Math.min(100, Math.round((s.energy + rec) * 100) / 100);
    }
  }

  if (prev.autoRotateStaff !== false) {
    for (const tired of roster) {
      if (
        !tired.assigned ||
        !tired.station ||
        tired.busyOrderId ||
        tired.energy >= STAFF_EXHAUSTED_THRESHOLD
      ) {
        continue;
      }
      const replacement = roster
        .filter(
          (cand) =>
            !cand.assigned &&
            !cand.station &&
            !cand.unpaid &&
            cand.role === tired.role &&
            cand.energy >= STAFF_RESTED_THRESHOLD,
        )
        .sort((a, b) => b.energy - a.energy || b.level - a.level)[0];
      if (!replacement) continue;
      replacement.assigned = true;
      replacement.station = { ...tired.station };
      tired.assigned = false;
      tired.station = null;
      logs.unshift(
        `🔄 Xoay ca tự động: ${replacement.name} (${Math.round(replacement.energy)}%) thay ${tired.name} (${Math.round(tired.energy)}%).`,
      );
    }
  }

  for (const ord of orders) {
    if (!completedOrderIds.has(ord.id)) {
      remainingOrders.push(ord);
    }
  }

  return {
    state: {
      ...prev,
      cycleRevenueVnd,
      totalRevenueVnd,
      totalServed,
      rating,
      level,
      xp,
      serviceStreak,
      bestServiceStreak,
      dailySpecialDishId: activeSpecialDishId,
      fridge,
      currentCycleShortages: currentShortages,
      cycleDishSales,
      totalDishSales,
      reviews: reviews.slice(0, 30),
      ambienceScore: ambience.score,
      lastSimMs: Date.now(),
      staffRoster: roster,
      tables,
      orders: remainingOrders,
      quests: prev.quests.map((q) =>
        q.metric === 'served' ? { ...q, progress: Math.min(q.target, totalServed) } : q,
      ),
      spawnCooldownSec,
      logs: logs.slice(0, 25),
    },
    nextBalanceVnd: nextBalance,
  };
}

/**
 * @brief Advances Restaurant simulation across a multi-second or full-cycle server catch-up duration.
 * @param prev Current RestaurantState.
 * @param totalSec Elapsed seconds to simulate (clamped to 1 cycle = 720s).
 * @param balanceVnd Shared player balance in VND.
 * @param isRushHour Whether the cycle is in rush hour.
 * @param rng Optional deterministic RNG.
 * @return Updated RestaurantState and nextBalanceVnd.
 */
export function simulateRestaurantDuration(
  prev: RestaurantState,
  totalSec: number,
  balanceVnd: number,
  isRushHour = false,
  rng: () => number = Math.random,
): { state: RestaurantState; nextBalanceVnd: number } {
  const safeTotal = Math.max(0, Math.min(720, totalSec));
  if (safeTotal <= 0 || prev.activeMenu.length === 0 || prev.operatingStatus === 'CLOSED') {
    return { state: { ...prev, lastSimMs: Date.now() }, nextBalanceVnd: balanceVnd };
  }
  let rest = prev;
  let bal = balanceVnd;
  let rem = safeTotal;
  while (rem > 0) {
    const slice = Math.min(2.0, rem);
    const res = stepRestaurantSimulation(rest, slice, bal, isRushHour, rng);
    rest = res.state;
    bal = res.nextBalanceVnd;
    rem -= slice;
    if (rest.operatingStatus === 'CLOSED') break;
  }
  return {
    state: { ...rest, lastSimMs: Date.now() },
    nextBalanceVnd: bal,
  };
}

/**
 * @brief Automatically restocks low-stock active-menu ingredients from Market when autoRestockFromMarket is enabled.
 * @param prev Current RestaurantState.
 * @param balanceVnd Shared player balance in VND.
 * @param marketBuyPrices Live Market buyPriceVnd map keyed by itemId.
 * @return Updated RestaurantState, nextBalanceVnd, and exact boughtLines to record into Market D1.
 */
export function autoRestockRestaurantFromMarket(
  prev: RestaurantState,
  balanceVnd: number,
  marketBuyPrices: Record<string, number>,
): {
  state: RestaurantState;
  nextBalanceVnd: number;
  boughtLines: Array<{ itemId: string; qty: number }>;
} {
  if (!prev.autoRestockFromMarket) {
    return { state: prev, nextBalanceVnd: balanceVnd, boughtLines: [] };
  }
  let state = prev;
  let nextBalance = balanceVnd;
  const boughtLines: Array<{ itemId: string; qty: number }> = [];
  const catalog = getRestaurantIngredientCatalog(state);

  for (const entry of catalog) {
    if (!entry.inActiveMenu || entry.targetQty <= 0) continue;
    const itemId = entry.itemId;
    const currentQty = state.fridge[itemId] ?? 0;
    const triggerThreshold = roundStockQty(entry.targetQty * 0.7);
    if (currentQty >= triggerThreshold) continue;

    const unitPrice = marketBuyPrices[itemId] ?? FALLBACK_INGREDIENT_BUY_PRICE_VND[itemId] ?? 50_000;
    const deficit = Math.max(0.1, entry.targetQty - currentQty);
    const minBatch = itemId === 'chicken_egg' || itemId === 'duck_egg' ? 10 : 1;
    const desiredQty = Math.max(minBatch, Math.ceil(deficit));
    const maxAffordable = Math.floor(nextBalance / Math.max(1, unitPrice));
    const buyQty = Math.min(desiredQty, maxAffordable);
    if (buyQty <= 0) continue;

    const res = buyIngredientIntoFridge(state, nextBalance, itemId, buyQty, unitPrice);
    if (res.boughtQty > 0) {
      state = res.state;
      nextBalance = res.nextBalanceVnd;
      boughtLines.push({ itemId, qty: res.boughtQty });
    }
  }

  return { state, nextBalanceVnd: nextBalance, boughtLines };
}

/**
 * @brief Settles Restaurant staff payroll and snapshots ingredient shortages at the end of each shared server cycle.
 * @param prev Current RestaurantState.
 * @param balanceVnd Shared player balance in VND.
 * @return Updated RestaurantState, nextBalanceVnd, and optional summary log.
 */
export function settleRestaurantCycle(
  prev: RestaurantState,
  balanceVnd: number,
  cycleNumber?: number,
): { state: RestaurantState; nextBalanceVnd: number; summaryLog: string | null } {
  let nextBalance = balanceVnd;
  let payroll = 0;
  const servedCount = Object.values(prev.cycleDishSales ?? {}).reduce((s, n) => s + n, 0);
  const hadCycleService =
    prev.cycleRevenueVnd > 0 ||
    servedCount > 0 ||
    prev.orders.length > 0 ||
    prev.tables.some((t) => t.status !== 'empty');
  const hasActivity =
    prev.operatingStatus === 'CLOSED'
      ? hadCycleService
      : prev.totalServed > 0 || hadCycleService;

  const roster = prev.staffRoster.map((member) => {
    if (!member.assigned || !hasActivity) return member;
    const salary = member.cycleSalaryVnd ?? STAFF_RANK_META[member.rank ?? 1].baseSalaryVnd;
    if (nextBalance >= salary) {
      nextBalance -= salary;
      payroll += salary;
      return { ...member, unpaid: false };
    }
    return { ...member, unpaid: true };
  });

  // Snapshot both active-serving shortages and below-baseline active-menu ingredients for Farm Worker priority
  const nextShortages: Record<string, number> = { ...prev.currentCycleShortages };
  const catalogAtSettle = getRestaurantIngredientCatalog(prev);
  for (const entry of catalogAtSettle) {
    if (!entry.inActiveMenu || entry.targetQty <= 0) continue;
    if (entry.inFridge < entry.targetQty) {
      nextShortages[entry.itemId] = Math.max(
        nextShortages[entry.itemId] ?? 0,
        roundStockQty(entry.targetQty - entry.inFridge),
      );
    }
  }

  const normalizedLayout = isAlreadyNormalizedLayout(prev.layout)
    ? prev.layout
    : normalizeBistroLayout(prev.layout, prev.tableCount);
  const menuInfo = menuKindsPresent(prev.activeMenu);
  const { ambience: ambienceBreakdown } = getCachedSpatialContext(
    normalizedLayout,
    menuInfo.hasFood,
    menuInfo.hasDrink,
  );
  let upkeepPaid = 0;
  if (hasActivity && ambienceBreakdown.upkeepPerCycleVnd > 0) {
    upkeepPaid = Math.min(nextBalance, ambienceBreakdown.upkeepPerCycleVnd);
    nextBalance -= upkeepPaid;
  }

  const ingredientSpendVnd = prev.cycleIngredientSpendVnd ?? 0;
  const cycleCost = ingredientSpendVnd + payroll + upkeepPaid;
  const netProfitVnd = prev.cycleRevenueVnd - cycleCost;
  const roiPct =
    cycleCost > 0
      ? Math.round((netProfitVnd / cycleCost) * 1000) / 10
      : prev.cycleRevenueVnd > 0
        ? 100
        : 0;
  const existingHistory = prev.cycleHistory ?? [];
  const nextSettledCyclesCount = hasActivity
    ? (prev.settledCyclesCount ?? existingHistory.length) + 1
    : (prev.settledCyclesCount ?? existingHistory.length);
  const nextHistory = hasActivity
    ? [
        ...existingHistory,
        {
          cycle: cycleNumber ?? (existingHistory[existingHistory.length - 1]?.cycle ?? 0) + 1,
          revenueVnd: prev.cycleRevenueVnd,
          ingredientSpendVnd,
          payrollVnd: payroll,
          upkeepVnd: upkeepPaid,
          netProfitVnd,
          roiPct,
          servedCount,
        },
      ].slice(-30)
    : existingHistory;

  const summaryLog =
    prev.cycleRevenueVnd > 0 || payroll > 0 || upkeepPaid > 0
      ? `Bistro chốt cycle: Doanh thu ${prev.cycleRevenueVnd.toLocaleString('en-US')} đ · Lương ${payroll.toLocaleString('en-US')} đ${upkeepPaid > 0 ? ` · Bảo trì ${upkeepPaid.toLocaleString('en-US')} đ` : ''} · Lãi ròng ${netProfitVnd >= 0 ? '+' : ''}${netProfitVnd.toLocaleString('en-US')} đ (ROI ${roiPct >= 0 ? '+' : ''}${roiPct}%).`
      : null;

  const nextStateBase: RestaurantState = {
    ...prev,
    cycleRevenueVnd: 0,
    cycleIngredientSpendVnd: 0,
    cycleDishSales: {},
    settledCyclesCount: nextSettledCyclesCount,
    cycleHistory: nextHistory,
    totalPayrollPaidVnd: (prev.totalPayrollPaidVnd ?? 0) + payroll,
    totalAmbienceUpkeepVnd: (prev.totalAmbienceUpkeepVnd ?? 0) + upkeepPaid,
    ambienceScore: ambienceBreakdown.score,
    lastCycleShortages: nextShortages,
    currentCycleShortages: {},
    staffRoster: roster,
    logs: summaryLog ? [summaryLog, ...prev.logs].slice(0, 25) : prev.logs,
  };

  const hydratedState =
    typeof cycleNumber === 'number'
      ? ensureStaffRecruitmentPool(nextStateBase, cycleNumber + 1)
      : nextStateBase;

  return {
    state: hydratedState,
    nextBalanceVnd: nextBalance,
    summaryLog,
  };
}

const FALLBACK_INGREDIENT_BUY_PRICE_VND: Record<string, number> = {
  glutinous_rice: 12_000,
  chicken_meat: 35_000,
  chicken_egg: 6_000,
  duck_meat: 55_000,
  duck_egg: 8_000,
  salmon: 120_000,
  giant_prawn: 150_000,
  coriander: 8_000,
  basil: 9_000,
  garlic: 14_000,
  zucchini: 24_000,
  spinach: 28_000,
  thyme: 38_000,
  asparagus: 65_000,
  baby_potato: 32_000,
  rosemary: 42_000,
  mango: 18_000,
  lemon: 12_000,
  strawberry: 26_000,
  passion_fruit: 22_000,
  wine_grape: 68_000,
  field_crab: 45_000,
  apple_snail: 38_000,
  tilapia: 48_000,
  snakehead: 72_000,
  tomato: 16_000,
  water_spinach: 12_000,
  chili: 28_000,
  scallion: 18_000,
  water_celery: 20_000,
  lotus: 45_000,
  watercress: 24_000,
  beetroot: 26_000,
  parsley: 30_000,
  pumpkin: 18_000,
  broccoli: 28_000,
  wild_pennywort: 15_000,
  green_bean: 22_000,
  watermelon: 14_000,
  pomelo: 26_000,
  durian: 85_000,
  fresh_milk: 28_000,
  beef_meat: 240_000,
  cow_butter: 115_000,
  mozzarella_cheese: 95_000,
  cheddar_cheese: 195_000,
  aged_cheese: 360_000,
};

export interface RestaurantConfigSpec {
  maxActiveMenu: number;
  staffSystemVersion: number;
  recruitmentPoolSize: number;
  maxStaffLevel: number;
  maxTables: number;
  targetStockPerActiveIngredient: number;
  rushHourWindowMs: number;
  serveDurationSec: number;
  eatDurationSec: number;
  facilities: {
    table: {
      baseCount: number;
      maxCount: number;
      baseCostVnd: number;
      stepCostVnd: number;
    };
    stove: {
      maxTier: number;
      tierCostsVnd: Record<number, number>;
    };
    drinkBar: {
      maxTier: number;
      tierCostsVnd: Record<number, number>;
    };
    fridge: {
      baseCapacityKg: number;
      maxCapacityKg: number;
      stepCapacityKg: number;
      baseCostVnd: number;
      stepCostVnd: number;
    };
  };
  fallbackIngredientBuyPriceVnd: Record<string, number>;
}

export const RESTAURANT_CONFIG: RestaurantConfigSpec = {
  maxActiveMenu: MAX_ACTIVE_MENU,
  staffSystemVersion: STAFF_SYSTEM_VERSION,
  recruitmentPoolSize: RECRUITMENT_POOL_SIZE,
  maxStaffLevel: MAX_STAFF_LEVEL,
  maxTables: MAX_TABLES,
  targetStockPerActiveIngredient: TARGET_STOCK_PER_ACTIVE_INGREDIENT,
  rushHourWindowMs: RUSH_HOUR_WINDOW_MS,
  serveDurationSec: 2.8,
  eatDurationSec: 11.5,
  facilities: {
    table: {
      baseCount: 4,
      maxCount: MAX_TABLES,
      baseCostVnd: 900_000,
      stepCostVnd: 600_000,
    },
    stove: {
      maxTier: 3,
      tierCostsVnd: { 2: 2_200_000, 3: 5_500_000 },
    },
    drinkBar: {
      maxTier: 3,
      tierCostsVnd: { 2: 1_600_000, 3: 4_200_000 },
    },
    fridge: {
      baseCapacityKg: 60,
      maxCapacityKg: 260,
      stepCapacityKg: 40,
      baseCostVnd: 800_000,
      stepCostVnd: 500_000,
    },
  },
  fallbackIngredientBuyPriceVnd: { ...FALLBACK_INGREDIENT_BUY_PRICE_VND },
};

/**
 * @brief Computes real-time Restaurant ROI, break-even metrics, and per-dish Market cost vs sell price loss alerts.
 * @param state Current RestaurantState.
 * @param marketBuyPrices Map of itemId -> current live Market buyPriceVnd.
 * @return RestaurantRoiDashboard analytics object.
 */
export function countLossMenuDishes(
  activeMenu: string[],
  marketBuyPrices: Record<string, number> = {},
): number {
  let lossCount = 0;
  for (const dishId of activeMenu) {
    const dish = RESTAURANT_DISHES[dishId];
    if (!dish) continue;
    let cost = 0;
    for (const [itemId, req] of Object.entries(dish.ingredients)) {
      const unitPrice = marketBuyPrices[itemId] ?? FALLBACK_INGREDIENT_BUY_PRICE_VND[itemId] ?? 20_000;
      cost += unitPrice * req;
    }
    if (dish.sellPriceVnd - Math.round(cost) < 0) {
      lossCount += 1;
    }
  }
  return lossCount;
}

export function computeRestaurantRoiDashboard(
  state: RestaurantState,
  marketBuyPrices: Record<string, number> = {},
): RestaurantRoiDashboard {
  const cycleSalesMap = state.cycleDishSales ?? {};
  const totalSalesMap = state.totalDishSales ?? {};

  const dishes: DishRoiAnalysis[] = Object.values(RESTAURANT_DISHES)
    .map((dish) => {
      let marketIngredientCostVnd = 0;
      for (const [itemId, req] of Object.entries(dish.ingredients)) {
        const unitPrice = marketBuyPrices[itemId] ?? FALLBACK_INGREDIENT_BUY_PRICE_VND[itemId] ?? 20_000;
        marketIngredientCostVnd += unitPrice * req;
      }
      marketIngredientCostVnd = Math.round(marketIngredientCostVnd);
      const servedTotal = totalSalesMap[dish.id] ?? 0;
      const mastery = getDishMasteryInfo(dish.id, servedTotal);
      const effectiveSellPriceVnd = mastery.effectiveSellPriceVnd;
      const grossProfitVnd = effectiveSellPriceVnd - marketIngredientCostVnd;
      const roiPct =
        marketIngredientCostVnd > 0
          ? Math.round((grossProfitVnd / marketIngredientCostVnd) * 1000) / 10
          : 999;
      const marginPct =
        effectiveSellPriceVnd > 0
          ? Math.round((grossProfitVnd / effectiveSellPriceVnd) * 1000) / 10
          : 0;
      const profitPerSecondVnd = Math.round(grossProfitVnd / Math.max(0.5, dish.cookSeconds));
      return {
        dishId: dish.id,
        name: dish.name,
        itemKind: dish.itemKind,
        sellPriceVnd: effectiveSellPriceVnd,
        cookSeconds: dish.cookSeconds,
        unlocked: state.unlockedDishes.includes(dish.id),
        inActiveMenu: state.activeMenu.includes(dish.id),
        marketIngredientCostVnd,
        grossProfitVnd,
        roiPct,
        marginPct,
        profitPerSecondVnd,
        isSellingAtLoss: grossProfitVnd < 0,
        isLowMargin: grossProfitVnd >= 0 && marginPct < 15,
        servedCycle: cycleSalesMap[dish.id] ?? 0,
        servedTotal,
        masteryLevel: mastery.level,
        masteryPriceBonusPct: mastery.priceBonusPct,
        masteryTipBonusPct: mastery.tipBonusPct,
        masteryNextThreshold: mastery.nextThreshold,
        masteryProgressPct: mastery.progressPct,
      };
    })
    .sort((a, b) => {
      if (a.inActiveMenu !== b.inActiveMenu) return a.inActiveMenu ? -1 : 1;
      return b.roiPct - a.roiPct;
    });

  const lossMenuDishes = dishes.filter((d) => d.inActiveMenu && d.isSellingAtLoss);
  const unlockedSorted = dishes.filter((d) => d.unlocked).sort((a, b) => b.roiPct - a.roiPct);
  const bestRoiDish = unlockedSorted[0] ?? null;

  const cycleEstimatedPayrollVnd = state.staffRoster.reduce((sum, member) => {
    if (!member.assigned) return sum;
    return sum + (member.cycleSalaryVnd ?? STAFF_RANK_META[member.rank ?? 1].baseSalaryVnd);
  }, 0);

  const cycleIngredientSpendVnd = state.cycleIngredientSpendVnd ?? 0;
  const cycleCost = cycleIngredientSpendVnd + cycleEstimatedPayrollVnd;
  const cycleNetProfitVnd = state.cycleRevenueVnd - cycleCost;
  const cycleRoiPct =
    cycleCost > 0 ? Math.round((cycleNetProfitVnd / cycleCost) * 1000) / 10 : 0;

  const totalIngredientSpendVnd = state.totalIngredientSpendVnd ?? 0;
  const totalPayrollPaidVnd = state.totalPayrollPaidVnd ?? 0;
  const totalUpgradeSpendVnd = state.totalUpgradeSpendVnd ?? 0;
  const totalCostVnd = totalIngredientSpendVnd + totalPayrollPaidVnd + totalUpgradeSpendVnd;
  const totalNetProfitVnd = state.totalRevenueVnd - totalCostVnd;
  const totalRoiPct =
    totalCostVnd > 0 ? Math.round((totalNetProfitVnd / totalCostVnd) * 1000) / 10 : 0;

  const activeDishes = dishes.filter((d) => d.inActiveMenu && d.grossProfitVnd > 0);
  const avgActiveGrossProfit =
    activeDishes.length > 0
      ? activeDishes.reduce((s, d) => s + d.grossProfitVnd, 0) / activeDishes.length
      : 50_000;
  const breakEvenDishesPerCycle =
    cycleEstimatedPayrollVnd > 0
      ? Math.ceil(cycleEstimatedPayrollVnd / Math.max(1, avgActiveGrossProfit))
      : 0;

  return {
    dishes,
    lossMenuDishes,
    bestRoiDish,
    summary: {
      cycleRevenueVnd: state.cycleRevenueVnd,
      cycleIngredientSpendVnd,
      cycleEstimatedPayrollVnd,
      cycleNetProfitVnd,
      cycleRoiPct,
      totalRevenueVnd: state.totalRevenueVnd,
      totalIngredientSpendVnd,
      totalPayrollPaidVnd,
      totalUpgradeSpendVnd,
      totalCostVnd,
      totalNetProfitVnd,
      totalRoiPct,
      breakEvenDishesPerCycle,
    },
  };
}

/**
 * Returns full normalized v2 layout, BFS/A* routing validation, readiness checklist, and Ambience breakdown.
 */
export function getRestaurantAmbienceOverview(state: RestaurantState): {
  layout: BistroLayoutState;
  validation: ReturnType<typeof validateBistroLayout>;
  ambience: AmbienceBreakdown;
  metrics: SpatialRoutingMetrics;
  readiness: RestaurantReadinessReport;
  capacities: DerivedFacilityCapacities;
} {
  const layout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const menuInfo = menuKindsPresent(state.activeMenu);
  const chefs = state.staffRoster.filter((s) => s.role === 'chef' && s.assigned).length;
  const baristas = state.staffRoster.filter((s) => s.role === 'barista' && s.assigned).length;
  const waiters = state.staffRoster.filter((s) => s.role === 'waiter' && s.assigned).length;
  const readiness = evaluateRestaurantReadiness(layout, {
    activeMenuHasFood: menuInfo.hasFood,
    activeMenuHasDrink: menuInfo.hasDrink,
    assignedChefs: chefs,
    assignedBaristas: baristas,
    assignedWaiters: waiters,
  });
  const ambience = computeBistroAmbience(layout, undefined, readiness.validation.metrics);
  return {
    layout,
    validation: readiness.validation,
    ambience,
    metrics: readiness.validation.metrics,
    readiness,
    capacities: readiness.capacities,
  };
}

/**
 * Transitions the Restaurant between OPEN and CLOSED (Prep Phase).
 * Enforces mandatory readiness checklist before allowing OPEN.
 */
export function setRestaurantOperatingStatus(
  state: RestaurantState,
  status: 'OPEN' | 'CLOSED',
): { state: RestaurantState; ok: boolean; error?: string; readiness: RestaurantReadinessReport } {
  const overview = getRestaurantAmbienceOverview(state);
  if (status === 'OPEN' && !overview.readiness.canOpen) {
    const missing = overview.readiness.checks
      .filter((c) => c.required && !c.passed)
      .map((c) => c.label)
      .join(', ');
    return {
      state: { ...state, operatingStatus: 'CLOSED' },
      ok: false,
      error: `Chưa thể mở cửa! Thiếu/lỗi: ${missing}.`,
      readiness: overview.readiness,
    };
  }
  const resetForClose =
    status === 'CLOSED'
      ? {
          tables: state.tables.map((t) => createEmptyTable(t.index)),
          orders: [] as RestaurantOrder[],
          staffRoster: state.staffRoster.map((s) => ({ ...s, busyOrderId: null })),
          spawnCooldownSec: 1.5,
        }
      : {};
  return {
    state: {
      ...state,
      ...resetForClose,
      operatingStatus: status,
      ambienceScore: overview.ambience.score,
      logs: [
        status === 'OPEN'
          ? '🟢 Nhà hàng đã MỞ CỬA đón khách!'
          : '🔴 Nhà hàng tạm ĐÓNG CỬA để sửa sang bố cục.',
        ...state.logs,
      ].slice(0, 25),
    },
    ok: true,
    readiness: overview.readiness,
  };
}

/**
 * Purchases any unified buildable asset (stove, fridge, table, counter, partition, decor)
 * into server-persisted `ownedAssets` using shared VND wallet.
 */
export function buyRestaurantAsset(
  state: RestaurantState,
  balanceVnd: number,
  assetId: string,
): { state: RestaurantState; nextBalanceVnd: number; error?: string } {
  const item = BUILD_ASSET_BY_ID[assetId] ?? SURFACE_BY_ID[assetId] ?? WALL_EDGE_BY_ID[assetId];
  if (!item) {
    return { state, nextBalanceVnd: balanceVnd, error: 'Vật phẩm xây dựng không tồn tại.' };
  }
  if (balanceVnd < item.priceVnd) {
    return { state, nextBalanceVnd: balanceVnd, error: 'Số dư VNĐ không đủ.' };
  }
  const curLayout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const ownedAssets = {
    ...(state.ownedAssets ?? deriveDefaultOwnedAssetsFromLayout(curLayout, state.ownedDecor)),
  };
  ownedAssets[assetId] = (ownedAssets[assetId] ?? 0) + 1;

  const ownedDecor = { ...(state.ownedDecor ?? {}) };
  if (DECOR_BY_ID[assetId]) {
    ownedDecor[assetId] = ownedAssets[assetId];
  }

  const ownedSurfaces = SURFACE_BY_ID[assetId]
    ? Array.from(new Set([...DEFAULT_OWNED_SURFACES, ...(state.ownedSurfaces ?? []), assetId]))
    : state.ownedSurfaces;

  return {
    state: {
      ...state,
      unifiedBuildV2: true,
      ownedAssets,
      ownedDecor,
      ...(ownedSurfaces ? { ownedSurfaces } : {}),
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + item.priceVnd,
      logs: [`Đã mua ${item.name} (-${item.priceVnd.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd - item.priceVnd,
  };
}

/**
 * Sells an unplaced asset currently stored in `ownedAssets` back for 65% of its purchase price.
 * Refuses to sell items that are currently placed on the floorplan.
 */
export function sellRestaurantAsset(
  state: RestaurantState,
  balanceVnd: number,
  assetId: string,
): { state: RestaurantState; nextBalanceVnd: number; error?: string } {
  const item = BUILD_ASSET_BY_ID[assetId] ?? SURFACE_BY_ID[assetId] ?? WALL_EDGE_BY_ID[assetId];
  if (!item) {
    return { state, nextBalanceVnd: balanceVnd, error: 'Vật phẩm không tồn tại.' };
  }
  const curLayout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const ownedAssets = {
    ...(state.ownedAssets ?? deriveDefaultOwnedAssetsFromLayout(curLayout, state.ownedDecor)),
  };
  const ownedCount = ownedAssets[assetId] ?? 0;
  const surfacePlacedCounts = SURFACE_BY_ID[assetId] ? countPlacedSurfaceUnits(curLayout) : null;
  const wallPlacedCounts = WALL_EDGE_BY_ID[assetId] ? countPlacedWallUnits(curLayout) : null;
  const placedCount = surfacePlacedCounts
    ? surfacePlacedCounts[assetId] ?? 0
    : wallPlacedCounts
      ? wallPlacedCounts[assetId] ?? 0
      : curLayout.items.filter((it) => it.assetId === assetId).length;
  if (ownedCount - placedCount <= 0) {
    return {
      state,
      nextBalanceVnd: balanceVnd,
      error: `Hãy cất ${item.name} từ sàn vào kho trước khi bán lại.`,
    };
  }
  const refund = Math.round(item.priceVnd * RESALE_REFUND_RATIO);
  ownedAssets[assetId] = ownedCount - 1;
  const ownedDecor = { ...(state.ownedDecor ?? {}) };
  if (DECOR_BY_ID[assetId]) {
    ownedDecor[assetId] = ownedAssets[assetId];
  }

  return {
    state: {
      ...state,
      unifiedBuildV2: true,
      ownedAssets,
      ownedDecor,
      logs: [`Đã bán ${item.name} (+${refund.toLocaleString('en-US')} đ · hoàn 65%).`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd + refund,
  };
}

/**
 * Legacy decor purchase wrapper delegating into unified `buyRestaurantAsset`.
 */
export function buyRestaurantDecor(
  state: RestaurantState,
  balanceVnd: number,
  decorId: string,
): { state: RestaurantState; nextBalanceVnd: number; error?: string } {
  return buyRestaurantAsset(state, balanceVnd, decorId);
}

/**
 * Purchases a wall/floor surface skin and activates it immediately.
 */
export function buyRestaurantSurface(
  state: RestaurantState,
  balanceVnd: number,
  surfaceId: string,
): { state: RestaurantState; nextBalanceVnd: number; error?: string } {
  const item = SURFACE_BY_ID[surfaceId];
  if (!item) {
    return { state, nextBalanceVnd: balanceVnd, error: 'Loại sàn/tường không tồn tại.' };
  }
  const owned = new Set([...DEFAULT_OWNED_SURFACES, ...(state.ownedSurfaces ?? [])]);
  if (owned.has(surfaceId)) {
    return { ...applyRestaurantSurface(state, surfaceId), nextBalanceVnd: balanceVnd };
  }
  if (balanceVnd < item.priceVnd) {
    return { state, nextBalanceVnd: balanceVnd, error: 'Số dư VNĐ không đủ.' };
  }
  owned.add(surfaceId);
  const currentLayout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const nextLayout = applySurfaceSlot(currentLayout, item.slot, item.id);
  const overview = getRestaurantAmbienceOverview({ ...state, layout: nextLayout });
  return {
    state: {
      ...state,
      ownedSurfaces: Array.from(owned),
      layout: nextLayout,
      ambienceScore: overview.ambience.score,
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + item.priceVnd,
      logs: [`Đã mở khóa & áp dụng ${item.name} (-${item.priceVnd.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd - item.priceVnd,
  };
}

function applySurfaceSlot(
  layout: BistroLayoutState,
  slot: SurfaceSlot,
  id: string,
): BistroLayoutState {
  if (slot === 'diningFloor') {
    return { ...layout, surfaces: { ...layout.surfaces, diningFloor: id as DiningFloorSurfaceId } };
  }
  if (slot === 'kitchenTile') {
    return { ...layout, surfaces: { ...layout.surfaces, kitchenTile: id as KitchenTileSurfaceId } };
  }
  return { ...layout, surfaces: { ...layout.surfaces, wallStyle: id as WallStyleSurfaceId } };
}

/**
 * Applies an already-owned wall/floor skin onto the Bistro layout.
 */
export function applyRestaurantSurface(
  state: RestaurantState,
  surfaceId: string,
): { state: RestaurantState; error?: string } {
  const item = SURFACE_BY_ID[surfaceId];
  if (!item) return { state, error: 'Loại sàn/tường không tồn tại.' };
  const owned = new Set([...DEFAULT_OWNED_SURFACES, ...(state.ownedSurfaces ?? [])]);
  if (!owned.has(surfaceId)) {
    return { state, error: 'Bạn chưa sở hữu vật liệu sàn/tường này.' };
  }
  const currentLayout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const nextLayout = applySurfaceSlot(currentLayout, item.slot, item.id);
  const ambience = computeBistroAmbience(nextLayout);
  return {
    state: {
      ...state,
      layout: nextLayout,
      ambienceScore: ambience.score,
      logs: [`Đã đổi sang ${item.name}.`, ...state.logs].slice(0, 25),
    },
  };
}

/**
 * Validates and persists a customized 14x11 Unified Bistro layout on the server.
 * Checks asset ownership counts (`ownedAssets`), surface ownership, zero collisions & BFS reachability.
 * Updates derived capacities (`tableCount`, `stoveTier`, `drinkBarTier`, `fridgeCapacity`) and forces CLOSED if readiness fails.
 */
export function saveRestaurantLayout(
  state: RestaurantState,
  rawLayout: BistroLayoutState,
): {
  state: RestaurantState;
  valid: boolean;
  errors: string[];
  ambience?: AmbienceBreakdown;
  metrics?: SpatialRoutingMetrics;
  readiness?: RestaurantReadinessReport;
} {
  // Check asset ownership counts across ALL placed items
  const prevLayout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const prevDims = getLayoutGridSize(prevLayout);
  const clampedTier = BISTRO_EXPANSION_TIERS[prevDims.expansionLevel] ?? BISTRO_EXPANSION_TIERS[0];
  const normalized = normalizeBistroLayout(
    {
      ...rawLayout,
      expansionLevel: clampedTier.level,
      gridWidth: clampedTier.width,
      gridHeight: clampedTier.height,
    },
    {
      tableCount: state.tableCount,
      stoveTier: state.stoveTier,
      drinkBarTier: state.drinkBarTier,
      fridgeCapacity: state.fridgeCapacity,
    },
  );
  const errors: string[] = [];

  // Check surface ownership
  const ownedSurfaces = new Set([...DEFAULT_OWNED_SURFACES, ...(state.ownedSurfaces ?? [])]);
  if (!ownedSurfaces.has(normalized.surfaces.diningFloor)) {
    errors.push('Sàn khu ăn uống chưa được mở khóa.');
  }
  if (!ownedSurfaces.has(normalized.surfaces.kitchenTile)) {
    errors.push('Gạch bếp chưa được mở khóa.');
  }
  if (!ownedSurfaces.has(normalized.surfaces.wallStyle)) {
    errors.push('Kiểu tường chưa được mở khóa.');
  }

  const ownedAssets =
    state.unifiedBuildV2 && state.ownedAssets
      ? state.ownedAssets
      : deriveDefaultOwnedAssetsFromLayout(prevLayout, state.ownedDecor);

  const usedCounts: Record<string, number> = {};
  for (const placed of normalized.items) {
    usedCounts[placed.assetId] = (usedCounts[placed.assetId] ?? 0) + 1;
  }
  for (const [surfId, unitQty] of Object.entries(countPlacedSurfaceUnits(normalized))) {
    usedCounts[surfId] = (usedCounts[surfId] ?? 0) + unitQty;
  }
  for (const [wallId, wallQty] of Object.entries(countPlacedWallUnits(normalized))) {
    usedCounts[wallId] = (usedCounts[wallId] ?? 0) + wallQty;
  }
  for (const [assetId, count] of Object.entries(usedCounts)) {
    const owned = ownedAssets[assetId] ?? state.ownedDecor?.[assetId] ?? 0;
    if (count > owned) {
      const label =
        BUILD_ASSET_BY_ID[assetId]?.name ??
        SURFACE_BY_ID[assetId]?.name ??
        WALL_EDGE_BY_ID[assetId]?.name ??
        assetId;
      errors.push(`Bạn chỉ sở hữu ${owned} ${label} (đang đặt ${count}).`);
    }
  }

  const menuInfo = menuKindsPresent(state.activeMenu);
  const chefs = state.staffRoster.filter((s) => s.role === 'chef' && s.assigned).length;
  const baristas = state.staffRoster.filter((s) => s.role === 'barista' && s.assigned).length;
  const waiters = state.staffRoster.filter((s) => s.role === 'waiter' && s.assigned).length;
  const readiness = evaluateRestaurantReadiness(normalized, {
    activeMenuHasFood: menuInfo.hasFood,
    activeMenuHasDrink: menuInfo.hasDrink,
    assignedChefs: chefs,
    assignedBaristas: baristas,
    assignedWaiters: waiters,
  });
  const allErrors = [...errors, ...readiness.validation.errors];
  if (allErrors.length > 0) {
    return { state, valid: false, errors: allErrors, readiness };
  }

  const cap = readiness.capacities;
  if (cap.tableCount > MAX_TABLES) {
    return {
      state,
      valid: false,
      errors: [`Tối đa ${MAX_TABLES} bàn ăn trên sàn.`],
      readiness,
    };
  }

  const ambience = computeBistroAmbience(normalized, undefined, readiness.validation.metrics);
  const nextOperatingStatus: 'OPEN' | 'CLOSED' = !readiness.canOpen
    ? 'CLOSED'
    : state.operatingStatus ?? 'OPEN';
  const stations = listStaffStations(normalized, readiness.validation.grid);
  const syncedTables = syncTableSlotsToCount(state.tables, cap.tableCount);
  const syncedRoster = state.staffRoster.map((s) => ({
    ...s,
    station: s.station ? { ...s.station } : s.station,
  }));
  const syncedOrders = state.orders.map((o) => ({ ...o }));
  reconcileStationSlots(syncedRoster, stations);
  reconcileStaffOrderLocks(syncedRoster, syncedOrders, syncedTables);

  return {
    state: {
      ...state,
      unifiedBuildV2: true,
      ownedAssets: { ...ownedAssets },
      layout: normalized,
      tableCount: cap.tableCount,
      stoveTier: cap.stoveTier,
      drinkBarTier: cap.drinkBarTier,
      fridgeCapacity: cap.fridgeCapacityKg,
      tables: syncedTables,
      orders: syncedOrders,
      staffRoster: syncedRoster,
      operatingStatus: nextOperatingStatus,
      ambienceScore: ambience.score,
      logs: [
        nextOperatingStatus === 'CLOSED' && !readiness.canOpen
          ? `Đã lưu sơ đồ tạm đóng (còn thiếu ${readiness.hardMissingCount} mục để mở cửa).`
          : `Đã lưu sơ đồ Bistro (${ambience.score}/100 Ambience · ${cap.tableCount} bàn · ${cap.stoveSlots} slot bếp).`,
        ...state.logs,
      ].slice(0, 25),
    },
    valid: true,
    errors: [],
    ambience,
    metrics: readiness.validation.metrics,
    readiness,
  };
}

export interface CommitRestaurantBuildPayload {
  layout: BistroLayoutState;
  pendingSales?: Record<string, number>;
  targetExpansionLevel?: number;
  desiredOperatingStatus?: 'OPEN' | 'CLOSED';
}

export interface CommitRestaurantBuildResult {
  ok: boolean;
  state: RestaurantState;
  nextBalanceVnd: number;
  errors: string[];
  ambience?: AmbienceBreakdown;
  metrics?: SpatialRoutingMetrics;
  readiness?: RestaurantReadinessReport;
  plan?: BuildCommitPlan;
  summary?: {
    boughtCount: number;
    soldCount: number;
    expansionLabel: string | null;
    netDeltaVnd: number;
  };
}

/**
 * Atomic server-authoritative build commit:
 * Validates expansion tier, surface unlocks, warehouse vs needed purchases, staged 65% resales,
 * net VND affordability, spatial collisions, BFS reachability, and table-chair pairing BEFORE mutating state.
 * Reopens restaurant automatically when `desiredOperatingStatus === 'OPEN'` and readiness passes.
 */
export function commitRestaurantBuild(
  state: RestaurantState,
  balanceVnd: number,
  payload: CommitRestaurantBuildPayload,
): CommitRestaurantBuildResult {
  const prevLayout = normalizeBistroLayout(state.layout, {
    tableCount: state.tableCount,
    stoveTier: state.stoveTier,
    drinkBarTier: state.drinkBarTier,
    fridgeCapacity: state.fridgeCapacity,
  });
  const prevDims = getLayoutGridSize(prevLayout);
  const baselineOwnedAssets =
    state.unifiedBuildV2 && state.ownedAssets
      ? { ...state.ownedAssets }
      : deriveDefaultOwnedAssetsFromLayout(prevLayout, state.ownedDecor);

  const requestedExpansion =
    typeof payload.targetExpansionLevel === 'number'
      ? Math.floor(payload.targetExpansionLevel)
      : prevDims.expansionLevel;
  const expansionValid =
    requestedExpansion >= prevDims.expansionLevel &&
    requestedExpansion < BISTRO_EXPANSION_TIERS.length;
  const effectiveExpansionLevel = expansionValid ? requestedExpansion : prevDims.expansionLevel;
  const targetTier = BISTRO_EXPANSION_TIERS[effectiveExpansionLevel] ?? BISTRO_EXPANSION_TIERS[0];

  // Enforce authoritative server dimensions matching validated expansion tier
  const normalized = normalizeBistroLayout(
    {
      ...payload.layout,
      expansionLevel: targetTier.level,
      gridWidth: targetTier.width,
      gridHeight: targetTier.height,
    },
    {
      tableCount: state.tableCount,
      stoveTier: state.stoveTier,
      drinkBarTier: state.drinkBarTier,
      fridgeCapacity: state.fridgeCapacity,
    },
  );

  const errors: string[] = [];
  if (!expansionValid) {
    errors.push('Cấp độ mở rộng mặt bằng không hợp lệ.');
  }

  const ownedSurfaces = new Set([...DEFAULT_OWNED_SURFACES, ...(state.ownedSurfaces ?? [])]);
  if (!ownedSurfaces.has(normalized.surfaces.diningFloor)) {
    errors.push('Sàn khu ăn uống chưa được mở khóa.');
  }
  if (!ownedSurfaces.has(normalized.surfaces.kitchenTile)) {
    errors.push('Gạch bếp chưa được mở khóa.');
  }
  if (!ownedSurfaces.has(normalized.surfaces.wallStyle)) {
    errors.push('Kiểu tường chưa được mở khóa.');
  }

  const plan = computeBuildCommitPlan({
    baselineOwnedAssets,
    draftLayout: normalized,
    pendingSales: payload.pendingSales,
    currentExpansionLevel: prevDims.expansionLevel,
    targetExpansionLevel: effectiveExpansionLevel,
    currentBalanceVnd: balanceVnd,
    playerLevel: state.level,
  });
  errors.push(...plan.errors);

  const menuInfo = menuKindsPresent(state.activeMenu);
  const chefs = state.staffRoster.filter((s) => s.role === 'chef' && s.assigned).length;
  const baristas = state.staffRoster.filter((s) => s.role === 'barista' && s.assigned).length;
  const waiters = state.staffRoster.filter((s) => s.role === 'waiter' && s.assigned).length;
  const readiness = evaluateRestaurantReadiness(normalized, {
    activeMenuHasFood: menuInfo.hasFood,
    activeMenuHasDrink: menuInfo.hasDrink,
    assignedChefs: chefs,
    assignedBaristas: baristas,
    assignedWaiters: waiters,
  });
  errors.push(...readiness.validation.errors);

  const cap = readiness.capacities;
  if (cap.tableCount > MAX_TABLES) {
    errors.push(`Tối đa ${MAX_TABLES} bàn ăn trên sàn.`);
  }

  if (errors.length > 0) {
    return {
      ok: false,
      state,
      nextBalanceVnd: balanceVnd,
      errors,
      readiness,
      plan,
    };
  }

  const nextOwnedAssets: Record<string, number> = { ...baselineOwnedAssets };
  let boughtCount = 0;
  let soldCount = 0;
  for (const [id, qty] of Object.entries(plan.toBuyById)) {
    if (qty > 0) {
      nextOwnedAssets[id] = (nextOwnedAssets[id] ?? 0) + qty;
      boughtCount += qty;
    }
  }
  for (const [id, qty] of Object.entries(plan.toSellById)) {
    if (qty > 0) {
      const rem = (nextOwnedAssets[id] ?? 0) - qty;
      if (rem > 0) nextOwnedAssets[id] = rem;
      else delete nextOwnedAssets[id];
      soldCount += qty;
    }
  }
  for (const [id, qty] of Object.entries(nextOwnedAssets)) {
    if (qty <= 0) delete nextOwnedAssets[id];
  }

  const nextBalanceVnd = balanceVnd + plan.netDeltaVnd;
  const ambience = computeBistroAmbience(normalized, undefined, readiness.validation.metrics);
  const desired = payload.desiredOperatingStatus;
  const nextOperatingStatus: 'OPEN' | 'CLOSED' = !readiness.canOpen
    ? 'CLOSED'
    : desired === 'OPEN'
      ? 'OPEN'
      : desired === 'CLOSED'
        ? 'CLOSED'
        : state.operatingStatus ?? 'OPEN';

  const stations = listStaffStations(normalized, readiness.validation.grid);
  const syncedTables = syncTableSlotsToCount(state.tables, cap.tableCount);
  const syncedRoster = state.staffRoster.map((s) => ({
    ...s,
    station: s.station ? { ...s.station } : s.station,
  }));
  const syncedOrders = state.orders.map((o) => ({ ...o }));
  reconcileStationSlots(syncedRoster, stations);
  reconcileStaffOrderLocks(syncedRoster, syncedOrders, syncedTables);

  const expansionLabel =
    plan.expansionSteps.length > 0
      ? `${targetTier.width}×${targetTier.height}m`
      : null;

  const billParts: string[] = [];
  if (expansionLabel) billParts.push(`Mở rộng ${expansionLabel}`);
  if (boughtCount > 0) billParts.push(`Mua +${boughtCount} món`);
  if (soldCount > 0) billParts.push(`Bán ${soldCount} món`);
  if (plan.netDeltaVnd < 0) {
    billParts.push(`-${Math.abs(plan.netDeltaVnd).toLocaleString('en-US')} đ`);
  } else if (plan.netDeltaVnd > 0) {
    billParts.push(`+${plan.netDeltaVnd.toLocaleString('en-US')} đ`);
  }
  const billNote = billParts.length > 0 ? ` (${billParts.join(' · ')})` : '';
  const statusNote =
    nextOperatingStatus === 'CLOSED' && !readiness.canOpen
      ? ` — Tạm đóng (thiếu ${readiness.hardMissingCount} mục mở cửa)`
      : nextOperatingStatus === 'OPEN'
        ? ' — Đã mở cửa đón khách!'
        : '';

  return {
    ok: true,
    nextBalanceVnd,
    errors: [],
    ambience,
    metrics: readiness.validation.metrics,
    readiness,
    plan,
    summary: {
      boughtCount,
      soldCount,
      expansionLabel,
      netDeltaVnd: plan.netDeltaVnd,
    },
    state: {
      ...state,
      unifiedBuildV2: true,
      ownedAssets: nextOwnedAssets,
      layout: normalized,
      tableCount: cap.tableCount,
      stoveTier: cap.stoveTier,
      drinkBarTier: cap.drinkBarTier,
      fridgeCapacity: cap.fridgeCapacityKg,
      tables: syncedTables,
      orders: syncedOrders,
      staffRoster: syncedRoster,
      operatingStatus: nextOperatingStatus,
      ambienceScore: ambience.score,
      totalUpgradeSpendVnd:
        (state.totalUpgradeSpendVnd ?? 0) + plan.buyCostVnd + plan.expansionCostVnd,
      logs: [
        `🏗️ Lưu bố cục ${ambience.score}/100 Amb · ${cap.tableCount} bàn${billNote}${statusNote}`,
        ...state.logs,
      ].slice(0, 25),
    },
  };
}
