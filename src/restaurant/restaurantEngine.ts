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
  logs: string[];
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
    ingredients: { glutinous_rice: 1, chicken_meat: 1, coriander: 1 },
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
    ingredients: { glutinous_rice: 1, chicken_meat: 1, chicken_egg: 1 },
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
    ingredients: { duck_meat: 1, basil: 1, garlic: 1 },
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
    ingredients: { zucchini: 1, spinach: 1, thyme: 1 },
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
    ingredients: { salmon: 1, glutinous_rice: 1 },
  },
  steak_rosemary: {
    id: 'steak_rosemary',
    name: 'Bít Tết Hương Thảo & Măng Tây',
    itemKind: 'food',
    requiredTier: 3,
    sellPriceVnd: 340_000,
    cookSeconds: 6.5,
    unlockCostVnd: 3_500_000,
    minLevel: 4,
    ingredients: { asparagus: 1, baby_potato: 1, rosemary: 1 },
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
    ingredients: { giant_prawn: 1, thyme: 1, duck_egg: 1 },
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
    ingredients: { mango: 1, lemon: 1 },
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
    ingredients: { strawberry: 1, passion_fruit: 1 },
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
    ingredients: { wine_grape: 2 },
  },
};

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
  return {
    ...createInitialRestaurantState(),
    ...raw,
    currentCycleShortages: raw.currentCycleShortages ?? {},
    lastCycleShortages: raw.lastCycleShortages ?? {},
  };
}

/**
 * @brief Builds the catalog of all ingredients needed by Restaurant recipes, showing active menu targets and shortages.
 * @param state Current RestaurantState.
 * @return Ordered list of RestaurantIngredientCatalogEntry.
 */
export function getRestaurantIngredientCatalog(
  state: RestaurantState,
): RestaurantIngredientCatalogEntry[] {
  const byId = new Map<
    string,
    { usedByDishes: string[]; inActiveMenu: boolean; targetQty: number }
  >();

  for (const dish of Object.values(RESTAURANT_DISHES)) {
    const isActive = state.activeMenu.includes(dish.id);
    for (const [itemId, qtyPerServing] of Object.entries(dish.ingredients)) {
      const existing = byId.get(itemId) ?? {
        usedByDishes: [],
        inActiveMenu: false,
        targetQty: 0,
      };
      existing.usedByDishes.push(dish.name);
      if (isActive) {
        existing.inActiveMenu = true;
        existing.targetQty += qtyPerServing * TARGET_STOCK_PER_ACTIVE_INGREDIENT;
      }
      byId.set(itemId, existing);
    }
  }

  return Array.from(byId.entries())
    .map(([itemId, info]) => {
      const inFridge = state.fridge[itemId] ?? 0;
      const shortageLastCycle = state.lastCycleShortages[itemId] ?? 0;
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

/**
 * @brief Computes total fridge items currently stored.
 * @param fridge Inventory map.
 * @return Sum of item quantities.
 */
export function getFridgeUsedCount(fridge: Record<string, number>): number {
  return Object.values(fridge).reduce((sum, v) => sum + Math.max(0, v), 0);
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
  const nextMenu =
    state.activeMenu.length < MAX_ACTIVE_MENU ? [...state.activeMenu, dishId] : state.activeMenu;
  return {
    state: {
      ...state,
      unlockedDishes: [...state.unlockedDishes, dishId],
      activeMenu: nextMenu,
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
  if (state.activeMenu.length >= MAX_ACTIVE_MENU) return state;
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
  const space = Math.max(0, state.fridgeCapacity - used);
  const buyQty = Math.min(qty, space);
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
  return {
    state: {
      ...state,
      gachaTickets: useTicket ? state.gachaTickets - 1 : state.gachaTickets,
      pityCounter: pity,
      staffRoster: roster,
      gachaPullsCount: nextPulls,
      quests: state.quests.map((q) =>
        q.metric === 'gacha' ? { ...q, progress: Math.min(q.target, nextPulls) } : q,
      ),
      logs: [`Gacha (${count}x): ${pulledNames.slice(0, 3).join(', ')}${count > 3 ? '...' : ''}`, ...state.logs].slice(0, 25),
    },
    nextBalanceVnd: useTicket ? balanceVnd : balanceVnd - cost,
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
      logs: [`Đã mở rộng Tủ lạnh lên ${state.fridgeCapacity + 40} món (-${cost.toLocaleString('en-US')} đ).`, ...state.logs].slice(0, 25),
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
  const logs = [...prev.logs];
  const roster = prev.staffRoster.map((s) => ({ ...s }));
  const tables = prev.tables.map((t) => ({ ...t }));
  const orders = prev.orders.map((o) => ({ ...o }));

  // 1. Spawn customers at empty tables & record ingredient shortages
  let spawnCooldownSec = prev.spawnCooldownSec - safeDt * (isRushHour ? 1.65 : 1);
  if (spawnCooldownSec <= 0) {
    const emptyTable = tables.find((t) => t.status === 'empty');
    if (emptyTable && prev.activeMenu.length > 0) {
      const menuDishes = prev.activeMenu
        .map((id) => RESTAURANT_DISHES[id])
        .filter((d): d is RestaurantDishSpec => Boolean(d));

      const availableDishes = menuDishes.filter((d) =>
        Object.entries(d.ingredients).every(([k, req]) => (fridge[k] ?? 0) >= req),
      );

      // Track any missing ingredients across active menu dishes so Farm Worker prioritizes them next cycle
      for (const d of menuDishes) {
        for (const [k, req] of Object.entries(d.ingredients)) {
          if ((fridge[k] ?? 0) < req) {
            currentShortages[k] = (currentShortages[k] ?? 0) + (req - (fridge[k] ?? 0));
          }
        }
      }

      if (availableDishes.length > 0) {
        const dish = availableDishes[Math.floor(rng() * availableDishes.length)];
        for (const [k, req] of Object.entries(dish.ingredients)) {
          fridge[k] = Math.max(0, (fridge[k] ?? 0) - req);
        }
        const orderId = `ord-${Date.now()}-${Math.floor(rng() * 10000)}`;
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
    }
    spawnCooldownSec = 3.2;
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
      if (ord.serveProgressSec >= 1.8) {
        ord.status = 'eating';
        if (waiter) waiter.busyOrderId = null;
        const tbl = tables.find((t) => t.id === ord.tableId);
        if (tbl) {
          tbl.status = 'eating';
          tbl.eatRemainingSec = 3.0;
        }
      }
    }
  }

  // 4. Advance table patience & eating completion
  const remainingOrders: RestaurantOrder[] = [];
  const completedOrderIds = new Set<string>();

  for (const tbl of tables) {
    if (tbl.status === 'waiting_order') {
      tbl.patiencePct = Math.max(0, tbl.patiencePct - safeDt * 2.2);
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
          const tip = Math.round(doneOrd.priceVnd * (rating >= 4.5 ? 0.12 : 0.05));
          const earned = doneOrd.priceVnd + tip;
          nextBalance += earned;
          cycleRevenueVnd += earned;
          totalRevenueVnd += earned;
          totalServed += 1;
          xp += 15;
          if (xp >= level * 120) {
            xp -= level * 120;
            level += 1;
          }
          rating = Math.min(5, Math.round((rating + 0.02) * 100) / 100);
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
 * @brief Settles Restaurant staff payroll and snapshots ingredient shortages at the end of each shared server cycle.
 * @param prev Current RestaurantState.
 * @param balanceVnd Shared player balance in VND.
 * @return Updated RestaurantState, nextBalanceVnd, and optional summary log.
 */
export function settleRestaurantCycle(
  prev: RestaurantState,
  balanceVnd: number,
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

  // Snapshot both active-serving shortages and below-target active-menu ingredients for Farm Worker priority
  const nextShortages: Record<string, number> = { ...prev.currentCycleShortages };
  for (const dishId of prev.activeMenu) {
    const spec = RESTAURANT_DISHES[dishId];
    if (!spec) continue;
    for (const [itemId, req] of Object.entries(spec.ingredients)) {
      const target = req * TARGET_STOCK_PER_ACTIVE_INGREDIENT;
      const inFridge = prev.fridge[itemId] ?? 0;
      if (inFridge < target) {
        nextShortages[itemId] = Math.max(nextShortages[itemId] ?? 0, target - inFridge);
      }
    }
  }

  const summaryLog =
    prev.cycleRevenueVnd > 0 || payroll > 0
      ? `Bistro chốt cycle: Doanh thu ${prev.cycleRevenueVnd.toLocaleString('en-US')} đ · Lương ${payroll.toLocaleString('en-US')} đ.`
      : null;

  return {
    state: {
      ...prev,
      cycleRevenueVnd: 0,
      lastCycleShortages: nextShortages,
      currentCycleShortages: {},
      staffRoster: roster,
      logs: summaryLog ? [summaryLog, ...prev.logs].slice(0, 25) : prev.logs,
    },
    nextBalanceVnd: nextBalance,
    summaryLog,
  };
}
