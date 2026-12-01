/**
 * @file src/restaurant/restaurantEngine.ts
 * @brief Pure 3-column Restaurant simulation engine ported from Bistro3D (without 3D/pathfinding),
 *        sharing wallet (balanceVnd) and server cycle with Garden, and integrated with Market.
 */

export const MAX_ACTIVE_MENU = 10;
export const MAX_STAFF_PER_ROLE = 4;
export const MAX_STAFF_LEVEL = 20;
export const MAX_STAFF_STARS = 5;
export const MAX_TABLES = 12;
export const GACHA_SINGLE_COST_VND = 350_000;
export const GACHA_TEN_COST_VND = 3_150_000;
export const GACHA_PITY_LIMIT = 30;
export const TARGET_STOCK_PER_ACTIVE_INGREDIENT = 10;
export const RUSH_HOUR_WINDOW_MS = 3 * 60 * 1000;

export type StaffRole = 'chef' | 'waiter';
export type StaffRarity = 'N' | 'R' | 'SR' | 'SSR';
export type OrderStatus = 'queued' | 'cooking' | 'ready' | 'serving' | 'eating';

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

export interface StaffTemplate {
  templateId: string;
  name: string;
  role: StaffRole;
  rarity: StaffRarity;
  avatar: string;
  workSpeed: number;
  cycleSalaryVnd: number;
  traitDesc: string;
}

export interface RestaurantStaffMember {
  id: string;
  templateId: string;
  name: string;
  role: StaffRole;
  rarity: StaffRarity;
  avatar: string;
  level: number;
  stars: number;
  assigned: boolean;
  unpaid: boolean;
  busyOrderId: string | null;
}

export interface RestaurantTableSlot {
  id: string;
  index: number;
  status: 'empty' | 'waiting_order' | 'eating';
  customerName: string | null;
  patiencePct: number;
  eatRemainingSec: number;
  activeOrderId: string | null;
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
  chefId: string | null;
  waiterId: string | null;
}

export interface RestaurantQuest {
  id: string;
  title: string;
  target: number;
  progress: number;
  rewardVnd: number;
  rewardTickets: number;
  claimed: boolean;
  metric: 'served' | 'gacha' | 'market_buys';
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
  gachaTickets: number;
  pityCounter: number;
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
  gachaPullsCount: number;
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

export const STAFF_POOL: StaffTemplate[] = [
  { templateId: 'chef_n_minh', name: 'Bếp Phụ Minh', role: 'chef', rarity: 'N', avatar: '🧑🏻‍🍳', workSpeed: 1.0, cycleSalaryVnd: 90_000, traitDesc: 'Nấu ổn định mọi món cơ bản' },
  { templateId: 'chef_r_hung', name: 'Đầu Bếp Hùng', role: 'chef', rarity: 'R', avatar: '👨‍🍳', workSpeed: 1.25, cycleSalaryVnd: 150_000, traitDesc: '+25% tốc độ nấu món Việt' },
  { templateId: 'chef_sr_kai', name: 'Bếp Trưởng Kai', role: 'chef', rarity: 'SR', avatar: '🧑‍🍳', workSpeed: 1.55, cycleSalaryVnd: 260_000, traitDesc: '+55% tốc độ chế biến món Âu & Hải sản' },
  { templateId: 'chef_ssr_lumiere', name: 'Michelin Chef Lumière', role: 'chef', rarity: 'SSR', avatar: '🌟', workSpeed: 2.0, cycleSalaryVnd: 450_000, traitDesc: 'Tốc độ gấp đôi, tăng sao đánh giá khách' },
  { templateId: 'waiter_n_an', name: 'Phục Vụ An', role: 'waiter', rarity: 'N', avatar: '🧑', workSpeed: 1.0, cycleSalaryVnd: 75_000, traitDesc: 'Phục vụ bàn nhanh nhẹn' },
  { templateId: 'waiter_r_linh', name: 'Phục Vụ Linh', role: 'waiter', rarity: 'R', avatar: '👩', workSpeed: 1.3, cycleSalaryVnd: 130_000, traitDesc: '+30% tốc độ dọn & bưng món' },
  { templateId: 'waiter_sr_elodie', name: 'Quản Lý Sảnh Élodie', role: 'waiter', rarity: 'SR', avatar: '🤵', workSpeed: 1.65, cycleSalaryVnd: 220_000, traitDesc: 'Giữ kiên nhẫn khách hàng tốt hơn' },
  { templateId: 'waiter_ssr_charles', name: 'Maître D’ Charles', role: 'waiter', rarity: 'SSR', avatar: '👑', workSpeed: 2.1, cycleSalaryVnd: 380_000, traitDesc: 'Tăng +15% tip từ khách hàng' },
];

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

/**
 * @brief Creates the initial RestaurantState synced with Garden wallet & server cycles.
 * @return Initialized RestaurantState.
 */
export function createInitialRestaurantState(): RestaurantState {
  return {
    gachaTickets: 2,
    pityCounter: 0,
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
    staffRoster: [
      {
        id: 'staff-init-chef',
        templateId: 'chef_n_minh',
        name: 'Bếp Phụ Minh',
        role: 'chef',
        rarity: 'N',
        avatar: '🧑🏻‍🍳',
        level: 1,
        stars: 1,
        assigned: true,
        unpaid: false,
        busyOrderId: null,
      },
      {
        id: 'staff-init-chef-2',
        templateId: 'chef_r_hung',
        name: 'Đầu Bếp Hùng',
        role: 'chef',
        rarity: 'R',
        avatar: '👨‍🍳',
        level: 1,
        stars: 1,
        assigned: true,
        unpaid: false,
        busyOrderId: null,
      },
      {
        id: 'staff-init-waiter',
        templateId: 'waiter_n_an',
        name: 'Phục Vụ An',
        role: 'waiter',
        rarity: 'N',
        avatar: '🧑',
        level: 1,
        stars: 1,
        assigned: true,
        unpaid: false,
        busyOrderId: null,
      },
      {
        id: 'staff-init-waiter-2',
        templateId: 'waiter_r_linh',
        name: 'Phục Vụ Linh',
        role: 'waiter',
        rarity: 'R',
        avatar: '👩',
        level: 1,
        stars: 1,
        assigned: true,
        unpaid: false,
        busyOrderId: null,
      },
    ],
    tables: Array.from({ length: 4 }, (_, i) => createEmptyTable(i + 1)),
    orders: [],
    quests: [
      { id: 'q_serve_10', title: 'Phục vụ 10 lượt khách', target: 10, progress: 0, rewardVnd: 800_000, rewardTickets: 1, claimed: false, metric: 'served' },
      { id: 'q_market_5', title: 'Nhập hàng 5 lần từ Chợ Market', target: 5, progress: 0, rewardVnd: 600_000, rewardTickets: 1, claimed: false, metric: 'market_buys' },
      { id: 'q_gacha_3', title: 'Chiêu mộ Gacha 3 lần', target: 3, progress: 0, rewardVnd: 500_000, rewardTickets: 1, claimed: false, metric: 'gacha' },
    ],
    spawnCooldownSec: 1.5,
    marketBuysCount: 0,
    gachaPullsCount: 0,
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
    lastSimMs: Date.now(),
    logs: ['Khai trương AveroVerse Bistro! Dùng chung ví VNĐ & Cycle với Vườn.'],
  };
}

/**
 * @brief Safely normalizes an optional RestaurantState (backward compatible with older Garden saves).
 * @param raw Optional RestaurantState.
 * @return Normalized RestaurantState.
 */
export function getRestaurantState(raw?: RestaurantState | null): RestaurantState {
  if (!raw) return createInitialRestaurantState();
  const base = createInitialRestaurantState();
  let roster = raw.staffRoster ?? base.staffRoster;
  if (
    roster.length === 2 &&
    (raw.gachaPullsCount ?? 0) === 0 &&
    !roster.some((s) => s.id === 'staff-init-chef-2')
  ) {
    roster = base.staffRoster;
  }
  return {
    ...base,
    ...raw,
    staffRoster: roster,
    currentCycleShortages: raw.currentCycleShortages ?? {},
    lastCycleShortages: raw.lastCycleShortages ?? {},
    cycleIngredientSpendVnd: raw.cycleIngredientSpendVnd ?? 0,
    totalIngredientSpendVnd: raw.totalIngredientSpendVnd ?? 0,
    totalPayrollPaidVnd: raw.totalPayrollPaidVnd ?? 0,
    totalUpgradeSpendVnd: raw.totalUpgradeSpendVnd ?? 0,
    cycleDishSales: raw.cycleDishSales ?? {},
    totalDishSales: raw.totalDishSales ?? {},
    settledCyclesCount: Math.max(raw.settledCyclesCount ?? 0, raw.cycleHistory?.length ?? 0),
    cycleHistory: raw.cycleHistory ?? [],
    reviews: raw.reviews ?? [],
    autoRestockFromMarket: raw.autoRestockFromMarket ?? false,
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

/**
 * @brief Computes effective work speed multiplier for a staff member based on level and star rank.
 * @param member RestaurantStaffMember.
 * @return Speed multiplier >= 1.0.
 */
export function computeStaffWorkSpeed(member: RestaurantStaffMember): number {
  const tpl = STAFF_POOL.find((t) => t.templateId === member.templateId);
  const base = tpl?.workSpeed ?? 1;
  const starMult = 1 + (member.stars - 1) * 0.14;
  const levelMult = 1 + (member.level - 1) * 0.04;
  return base * starMult * levelMult * (member.unpaid ? 0.5 : 1);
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
    return { ...state, activeMenu: state.activeMenu.filter((id) => id !== dishId) };
  }
  return { ...state, activeMenu: [...state.activeMenu, dishId] };
}

/**
 * @brief Purchases an ingredient into the Restaurant Fridge from Market using shared balanceVnd.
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
  const used = getFridgeUsedCount(state.fridge);
  const spaceKg = Math.max(0, roundStockQty(state.fridgeCapacity - used));
  const unitWeightKg = getIngredientFridgeUnitWeightKg(itemId);
  const maxUnitsBySpace =
    unitWeightKg < 1
      ? Math.floor(spaceKg / unitWeightKg + 1e-9)
      : roundStockQty(spaceKg / unitWeightKg);
  const buyQty = Math.min(qty, maxUnitsBySpace);
  if (buyQty <= 0) {
    return {
      state: {
        ...state,
        logs: ['Tủ lạnh đã đầy! Hãy nâng cấp sức chứa tủ lạnh trước khi nhập thêm.', ...state.logs].slice(0, 25),
      },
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
        [itemId]: (state.fridge[itemId] ?? 0) + buyQty,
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
 * @brief Performs a Gacha recruitment pull (1x or 10x) using tickets or shared balanceVnd.
 * @param state Current RestaurantState.
 * @param balanceVnd Shared player balance in VND.
 * @param count 1 or 10 pulls.
 * @param rng Random provider (0..1).
 * @return Updated RestaurantState and nextBalanceVnd.
 */
export function pullStaffGacha(
  state: RestaurantState,
  balanceVnd: number,
  count: 1 | 10,
  rng: () => number = Math.random,
): { state: RestaurantState; nextBalanceVnd: number } {
  const cost = count === 10 ? GACHA_TEN_COST_VND : GACHA_SINGLE_COST_VND;
  const useTicket = count === 1 && state.gachaTickets > 0;
  if (!useTicket && balanceVnd < cost) {
    return {
      state: {
        ...state,
        logs: [`Không đủ tiền quay Gacha (cần ${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd,
    };
  }

  let pity = state.pityCounter;
  const roster = state.staffRoster.map((s) => ({ ...s }));
  const pulledNames: string[] = [];

  for (let i = 0; i < count; i += 1) {
    pity += 1;
    let rarity: StaffRarity = 'N';
    if (pity >= GACHA_PITY_LIMIT) {
      rarity = 'SSR';
      pity = 0;
    } else {
      const r = rng();
      if (r < 0.04) {
        rarity = 'SSR';
        pity = 0;
      } else if (r < 0.18) {
        rarity = 'SR';
      } else if (r < 0.48) {
        rarity = 'R';
      }
    }
    const candidates = STAFF_POOL.filter((t) => t.rarity === rarity);
    const tpl = candidates[Math.floor(rng() * candidates.length)] ?? STAFF_POOL[0];
    pulledNames.push(`${tpl.name} (${tpl.rarity})`);

    const existing = roster.find((m) => m.templateId === tpl.templateId);
    if (existing) {
      existing.stars = Math.min(MAX_STAFF_STARS, existing.stars + 1);
      existing.level = Math.min(MAX_STAFF_LEVEL, existing.level + 1);
    } else {
      const sameRoleActive = roster.filter((m) => m.role === tpl.role && m.assigned).length;
      roster.push({
        id: `staff-${Date.now()}-${i}-${Math.floor(rng() * 1000)}`,
        templateId: tpl.templateId,
        name: tpl.name,
        role: tpl.role,
        rarity: tpl.rarity,
        avatar: tpl.avatar,
        level: 1,
        stars: 1,
        assigned: sameRoleActive < MAX_STAFF_PER_ROLE,
        unpaid: false,
        busyOrderId: null,
      });
    }
  }

  const nextPulls = state.gachaPullsCount + count;
  const actualSpent = useTicket ? 0 : cost;
  return {
    state: {
      ...state,
      gachaTickets: useTicket ? state.gachaTickets - 1 : state.gachaTickets,
      pityCounter: pity,
      staffRoster: roster,
      gachaPullsCount: nextPulls,
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + actualSpent,
      quests: state.quests.map((q) =>
        q.metric === 'gacha' ? { ...q, progress: Math.min(q.target, nextPulls) } : q,
      ),
      logs: [`Gacha (${count}x): ${pulledNames.slice(0, 3).join(', ')}${count > 3 ? '...' : ''}`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd - actualSpent,
  };
}

/**
 * @brief Toggles whether a staff member is assigned to active Restaurant shift (respecting max 4 per role).
 * @param state Current RestaurantState.
 * @param staffId Target staff member ID.
 * @return Updated RestaurantState.
 */
export function toggleStaffShift(state: RestaurantState, staffId: string): RestaurantState {
  const target = state.staffRoster.find((s) => s.id === staffId);
  if (!target) return state;
  if (!target.assigned) {
    const activeCount = state.staffRoster.filter((s) => s.role === target.role && s.assigned).length;
    if (activeCount >= MAX_STAFF_PER_ROLE) return state;
  }
  return {
    ...state,
    staffRoster: state.staffRoster.map((s) =>
      s.id === staffId ? { ...s, assigned: !s.assigned, busyOrderId: null } : s,
    ),
  };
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
  if (kind === 'table') {
    if (state.tableCount >= MAX_TABLES) return { state, nextBalanceVnd: balanceVnd };
    const cost = 900_000 + (state.tableCount - 4) * 600_000;
    if (balanceVnd < cost) return { state, nextBalanceVnd: balanceVnd };
    const nextCount = state.tableCount + 1;
    return {
      state: {
        ...state,
        tableCount: nextCount,
        tables: [...state.tables, createEmptyTable(nextCount)],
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
    return {
      state: {
        ...state,
        stoveTier: state.stoveTier + 1,
        totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + cost,
        logs: [`Đã nâng cấp Bếp lên Tier ${state.stoveTier + 1} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd - cost,
    };
  }
  if (kind === 'drinkBar') {
    if (state.drinkBarTier >= 3) return { state, nextBalanceVnd: balanceVnd };
    const cost = state.drinkBarTier === 1 ? 1_600_000 : 4_200_000;
    if (balanceVnd < cost) return { state, nextBalanceVnd: balanceVnd };
    return {
      state: {
        ...state,
        drinkBarTier: state.drinkBarTier + 1,
        totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + cost,
        logs: [`Đã nâng cấp Quầy Nước lên Tier ${state.drinkBarTier + 1} (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
      },
      nextBalanceVnd: balanceVnd - cost,
    };
  }
  const cost = 800_000 + Math.floor((state.fridgeCapacity - 60) / 40) * 500_000;
  if (state.fridgeCapacity >= 260 || balanceVnd < cost) return { state, nextBalanceVnd: balanceVnd };
  return {
    state: {
      ...state,
      fridgeCapacity: state.fridgeCapacity + 40,
      totalUpgradeSpendVnd: (state.totalUpgradeSpendVnd ?? 0) + cost,
      logs: [`Đã mở rộng Tủ lạnh lên ${state.fridgeCapacity + 40} kg (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd - cost,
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
      gachaTickets: state.gachaTickets + q.rewardTickets,
      quests: state.quests.map((item) => (item.id === questId ? { ...item, claimed: true } : item)),
      logs: [`Nhận thưởng nhiệm vụ "${q.title}": +${q.rewardVnd.toLocaleString('en-US')} đ & +${q.rewardTickets} Vé Gacha!`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: balanceVnd + q.rewardVnd,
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
  const fridge = { ...prev.fridge };
  const currentShortages = { ...prev.currentCycleShortages };
  const cycleDishSales = { ...(prev.cycleDishSales ?? {}) };
  const totalDishSales = { ...(prev.totalDishSales ?? {}) };
  const reviews = [...(prev.reviews ?? [])];
  const logs = [...prev.logs];
  const roster = prev.staffRoster.map((s) => ({ ...s }));
  const tables = prev.tables.map((t) => ({ ...t }));
  const orders = prev.orders.map((o) => ({ ...o }));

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
        const availableDishes = menuDishes.filter((d) =>
          Object.entries(d.ingredients).every(([k, req]) => (fridge[k] ?? 0) >= req),
        );
        if (availableDishes.length === 0) {
          checkedEmpty = true;
          break;
        }
        spawnedAny = true;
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
        const dish = pool[Math.floor(rng() * pool.length)];
        for (const [k, req] of Object.entries(dish.ingredients)) {
          fridge[k] = roundStockQty((fridge[k] ?? 0) - req);
        }
        const orderId = `ord-${Date.now()}-${g}-${Math.floor(rng() * 10000)}`;
        emptyTable.status = 'waiting_order';
        emptyTable.customerName = CUSTOMER_NAMES[Math.floor(rng() * CUSTOMER_NAMES.length)];
        emptyTable.patiencePct = 100;
        emptyTable.activeOrderId = orderId;
        orders.push({
          id: orderId,
          tableId: emptyTable.id,
          tableIndex: emptyTable.index,
          dishId: dish.id,
          dishName: dish.name,
          priceVnd: dish.sellPriceVnd,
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

  // 2. Assign idle chefs to queued orders & advance cooking
  const activeChefs = roster.filter((s) => s.role === 'chef' && s.assigned);
  for (const ord of orders) {
    if (ord.status === 'queued') {
      const idleChef = activeChefs.find((c) => !c.busyOrderId);
      if (idleChef) {
        idleChef.busyOrderId = ord.id;
        ord.chefId = idleChef.id;
        ord.status = 'cooking';
      }
    } else if (ord.status === 'cooking') {
      const chef = roster.find((c) => c.id === ord.chefId);
      const speed = chef ? computeStaffWorkSpeed(chef) : 1;
      ord.cookProgressSec += safeDt * speed;
      if (ord.cookProgressSec >= ord.cookDurationSec) {
        ord.cookProgressSec = ord.cookDurationSec;
        ord.status = 'ready';
        if (chef) chef.busyOrderId = null;
      }
    }
  }

  // 3. Assign idle waiters to ready orders & advance serving
  const activeWaiters = roster.filter((s) => s.role === 'waiter' && s.assigned);
  for (const ord of orders) {
    if (ord.status === 'ready') {
      const idleWaiter = activeWaiters.find((w) => !w.busyOrderId);
      if (idleWaiter) {
        idleWaiter.busyOrderId = ord.id;
        ord.waiterId = idleWaiter.id;
        ord.status = 'serving';
      }
    } else if (ord.status === 'serving') {
      const waiter = roster.find((w) => w.id === ord.waiterId);
      const speed = waiter ? computeStaffWorkSpeed(waiter) : 1;
      ord.serveProgressSec += safeDt * speed;
      if (ord.serveProgressSec >= 2.8) {
        ord.status = 'eating';
        if (waiter) waiter.busyOrderId = null;
        const tbl = tables.find((t) => t.id === ord.tableId);
        if (tbl) {
          tbl.status = 'eating';
          tbl.eatRemainingSec = 11.5;
        }
      }
    }
  }

  // 4. Advance table patience & eating completion
  const remainingOrders: RestaurantOrder[] = [];
  const completedOrderIds = new Set<string>();

  const hasFlowerDecor = (prev.flowerDecorCyclesLeft ?? 0) > 0;
  const patienceDecayScale = hasFlowerDecor ? 0.75 : 1;

  for (const tbl of tables) {
    if (tbl.status === 'waiting_order') {
      tbl.patiencePct = Math.max(0, tbl.patiencePct - safeDt * 0.85 * patienceDecayScale);
      if (tbl.patiencePct <= 0 && tbl.activeOrderId) {
        completedOrderIds.add(tbl.activeOrderId);
        const lostOrd = orders.find((o) => o.id === tbl.activeOrderId);
        if (lostOrd?.chefId) {
          const c = roster.find((s) => s.id === lostOrd.chefId);
          if (c) c.busyOrderId = null;
        }
        if (lostOrd?.waiterId) {
          const w = roster.find((s) => s.id === lostOrd.waiterId);
          if (w) w.busyOrderId = null;
        }
        rating = Math.max(1, Math.round((rating - 0.1) * 10) / 10);
        reviews.unshift({
          id: `rev-${Date.now()}-${Math.floor(rng() * 10000)}`,
          customerName: tbl.customerName ?? `Khách Bàn #${tbl.index}`,
          dishName: lostOrd?.dishName ?? 'Món ăn',
          stars: 1,
          comment: `Đợi ${lostOrd?.dishName ?? 'món'} quá lâu, đành rời quán (-0.1 ⭐).`,
          tipVnd: 0,
          createdAtMs: Date.now(),
        });
        tbl.status = 'empty';
        tbl.customerName = null;
        tbl.activeOrderId = null;
        logs.unshift(`Bàn #${tbl.index} mất kiên nhẫn rời quán (-0.1 ⭐).`);
      }
    } else if (tbl.status === 'eating') {
      tbl.eatRemainingSec -= safeDt;
      if (tbl.eatRemainingSec <= 0 && tbl.activeOrderId) {
        const doneOrd = orders.find((o) => o.id === tbl.activeOrderId);
        if (doneOrd) {
          const baseTipRate = rating >= 4.5 ? 0.12 : 0.05;
          const tipRate = hasFlowerDecor ? baseTipRate + 0.15 : baseTipRate;
          const tip = Math.round(doneOrd.priceVnd * tipRate);
          const earned = doneOrd.priceVnd + tip;
          nextBalance += earned;
          cycleRevenueVnd += earned;
          totalRevenueVnd += earned;
          totalServed += 1;
          cycleDishSales[doneOrd.dishId] = (cycleDishSales[doneOrd.dishId] ?? 0) + 1;
          totalDishSales[doneOrd.dishId] = (totalDishSales[doneOrd.dishId] ?? 0) + 1;
          xp += 15;
          if (xp >= level * 120) {
            xp -= level * 120;
            level += 1;
          }
          rating = Math.min(5, Math.round((rating + 0.02) * 100) / 100);
          const stars: 3 | 4 | 5 = tbl.patiencePct >= 75 ? 5 : tbl.patiencePct >= 45 ? 4 : 3;
          const comment =
            stars === 5
              ? `${doneOrd.dishName} xuất sắc, phục vụ cực nhanh!`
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
        tbl.status = 'empty';
        tbl.customerName = null;
        tbl.activeOrderId = null;
        tbl.patiencePct = 100;
      }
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
      fridge,
      currentCycleShortages: currentShortages,
      cycleDishSales,
      totalDishSales,
      reviews: reviews.slice(0, 30),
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
  if (safeTotal <= 0 || prev.activeMenu.length === 0) {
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
  const hasActivity =
    prev.totalServed > 0 ||
    prev.cycleRevenueVnd > 0 ||
    prev.orders.length > 0 ||
    prev.tables.some((t) => t.status !== 'empty');
  const roster = prev.staffRoster.map((member) => {
    if (!member.assigned || !hasActivity) return member;
    const tpl = STAFF_POOL.find((t) => t.templateId === member.templateId);
    const salary = tpl?.cycleSalaryVnd ?? 90_000;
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

  const ingredientSpendVnd = prev.cycleIngredientSpendVnd ?? 0;
  const cycleCost = ingredientSpendVnd + payroll;
  const netProfitVnd = prev.cycleRevenueVnd - cycleCost;
  const roiPct =
    cycleCost > 0
      ? Math.round((netProfitVnd / cycleCost) * 1000) / 10
      : prev.cycleRevenueVnd > 0
        ? 100
        : 0;
  const servedCount = Object.values(prev.cycleDishSales ?? {}).reduce((s, n) => s + n, 0);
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
          netProfitVnd,
          roiPct,
          servedCount,
        },
      ].slice(-30)
    : existingHistory;

  const summaryLog =
    prev.cycleRevenueVnd > 0 || payroll > 0
      ? `Bistro chốt cycle: Doanh thu ${prev.cycleRevenueVnd.toLocaleString('en-US')} đ · Lương ${payroll.toLocaleString('en-US')} đ · Lãi ròng ${netProfitVnd >= 0 ? '+' : ''}${netProfitVnd.toLocaleString('en-US')} đ (ROI ${roiPct >= 0 ? '+' : ''}${roiPct}%).`
      : null;

  return {
    state: {
      ...prev,
      cycleRevenueVnd: 0,
      cycleIngredientSpendVnd: 0,
      cycleDishSales: {},
      settledCyclesCount: nextSettledCyclesCount,
      cycleHistory: nextHistory,
      totalPayrollPaidVnd: (prev.totalPayrollPaidVnd ?? 0) + payroll,
      lastCycleShortages: nextShortages,
      currentCycleShortages: {},
      staffRoster: roster,
      logs: summaryLog ? [summaryLog, ...prev.logs].slice(0, 25) : prev.logs,
    },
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

/**
 * @brief Computes real-time Restaurant ROI, break-even metrics, and per-dish Market cost vs sell price loss alerts.
 * @param state Current RestaurantState.
 * @param marketBuyPrices Map of itemId -> current live Market buyPriceVnd.
 * @return RestaurantRoiDashboard analytics object.
 */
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
      const grossProfitVnd = dish.sellPriceVnd - marketIngredientCostVnd;
      const roiPct =
        marketIngredientCostVnd > 0
          ? Math.round((grossProfitVnd / marketIngredientCostVnd) * 1000) / 10
          : 999;
      const marginPct =
        dish.sellPriceVnd > 0
          ? Math.round((grossProfitVnd / dish.sellPriceVnd) * 1000) / 10
          : 0;
      const profitPerSecondVnd = Math.round(grossProfitVnd / Math.max(0.5, dish.cookSeconds));
      return {
        dishId: dish.id,
        name: dish.name,
        itemKind: dish.itemKind,
        sellPriceVnd: dish.sellPriceVnd,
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
        servedTotal: totalSalesMap[dish.id] ?? 0,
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
    const tpl = STAFF_POOL.find((t) => t.templateId === member.templateId);
    return sum + (tpl?.cycleSalaryVnd ?? 90_000);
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
