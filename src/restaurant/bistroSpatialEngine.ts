/**
 * Pure TypeScript Unified Restaurant Construction, Spatial Pathfinding,
 * Multi-Unit Collider Grid, Open/Close Readiness Checklist,
 * Anti-Inflation Ambience Economy, and Multi-Agent Bistro Simulator.
 *
 * Single source of truth shared across:
 * 1. Authoritative server simulation (`src/restaurant/restaurantEngine.ts`, Cloudflare Worker)
 * 2. 2D Read-Only Live Mini-Simulator & Text UI (`src/restaurant/BistroFloorplan2D.tsx`, `src/pages/Restaurant.tsx`)
 * 3. 3D Isometric Bistro Construction & Live Client (`bistro-3d/`)
 *
 * Zero DOM / React / Three.js / gardenEngine dependencies.
 */

export const BISTRO_GRID_WIDTH = 14; // gx: 0..13 -> world X [-7..7] (1m per tile)
export const BISTRO_GRID_HEIGHT = 11; // gz: 0..10 -> world Z [-5.5..5.5] (1m per tile)

export const ENTRANCE_TILE: GridCoord = { gx: 8, gz: 10 };
export const RESALE_REFUND_RATIO = 0.65;
export const MAX_TABLES_LIMIT = 12;
export const MAX_FRIDGE_TOTAL_CAPACITY_KG = 320;

export const BASE_CHEF_WALK_SPEED_TILES_PER_SEC = 2.6;
export const BASE_WAITER_WALK_SPEED_TILES_PER_SEC = 2.9;

export type GridRotation = 0 | 90 | 180 | 270;

export interface GridCoord {
  gx: number;
  gz: number;
}

export interface WorldPoint {
  x: number;
  z: number;
}

export type TileCellType = 'WALKABLE' | 'SOLID' | 'INTERACT';

export type StationId =
  | 'stove'
  | 'drinkBar'
  | 'passCounter'
  | 'fridge'
  | 'shippingBin'
  | 'registerDesk';

export type BuildAssetRole =
  | 'stove'
  | 'drinkBar'
  | 'fridge'
  | 'shippingBin'
  | 'passCounter'
  | 'register'
  | 'diningTable'
  | 'wallPartition'
  | 'decor';

export type BuildCatalogTab =
  | 'kitchen'
  | 'storage'
  | 'service'
  | 'seating'
  | 'structure'
  | 'decor';

export type AmbienceCategory =
  | 'kitchenEquip'
  | 'diningComfort'
  | 'surfaces'
  | 'lightingMood'
  | 'greeneryArt';

export type DecorZone = 'kitchen' | 'dining' | 'any';

export interface BuildAssetSpec {
  id: string;
  name: string;
  role: BuildAssetRole;
  tab: BuildCatalogTab;
  zone: DecorZone;
  category: AmbienceCategory;
  width: number;
  depth: number;
  /** True for ceiling-mounted, wall-hung, or floor-rug items that do not block walking. */
  walkable: boolean;
  priceVnd: number;
  ambiencePoints: number;
  /** AssetId in bistro-3d/src/assets/assetManifest.ts */
  assetId: string;
  description: string;
  maxStackSuggested: number;
  tier?: 1 | 2 | 3;
  /** Simultaneous orders this unit can cook/mix */
  workSlots?: number;
  /** Work speed multiplier contributed when chefs use this station */
  speedBonus?: number;
  /** Fridge cold storage contribution in kg */
  capacityKg?: number;
  /** Shields adjacent dining tables from kitchen smoke penalty */
  blocksKitchenSmoke?: boolean;
}

export type DecorCatalogItem = BuildAssetSpec;

export interface PlacedBuildItem {
  uid: string;
  assetId: string;
  gx: number;
  gz: number;
  rotation: GridRotation;
  /** Sequential dining table number (1..12) assigned dynamically for role === 'diningTable'. */
  tableNumber?: number;
}

export interface PlacedStation {
  stationId: StationId;
  gx: number;
  gz: number;
  rotation: GridRotation;
}

export interface PlacedTable {
  tableNumber: number;
  gx: number;
  gz: number;
  rotation: GridRotation;
}

export interface PlacedDecor {
  uid: string;
  decorId: string;
  gx: number;
  gz: number;
  rotation: GridRotation;
}

export type DiningFloorSurfaceId = 'oak_plank' | 'terracotta_checker' | 'bamboo_tatami' | 'marble_slate';
export type KitchenTileSurfaceId = 'quarry_slate' | 'cream_mosaic' | 'charcoal_hex' | 'copper_terrazzo';
export type WallStyleSurfaceId = 'warm_cream' | 'cedar_wainscot' | 'sage_plaster' | 'izakaya_charcoal';

export interface SurfaceSelection {
  diningFloor: DiningFloorSurfaceId;
  kitchenTile: KitchenTileSurfaceId;
  wallStyle: WallStyleSurfaceId;
}

export interface BistroLayoutState {
  version: number;
  items: PlacedBuildItem[];
  surfaces: SurfaceSelection;
  /** Per-tile 1x1 custom floor tiles keyed by "${gx},${gz}" -> SurfaceCatalogItem['id'] */
  floorTiles?: Record<string, string>;
  /** Per-1m wall segment wallpaper panels keyed by "back:${gx}" or "left:${gz}" -> WallStyleSurfaceId */
  wallPanels?: Record<string, string>;
  /** Optional v1 compatibility views preserved on normalize if callers read them */
  stations?: Record<StationId, PlacedStation>;
  tables?: PlacedTable[];
  decor?: PlacedDecor[];
}

export interface StationSpec {
  id: StationId;
  name: string;
  zone: DecorZone;
  width: number;
  depth: number;
  defaultPos: GridCoord;
  defaultRotation: GridRotation;
}

export const STATION_SPECS: Record<StationId, StationSpec> = {
  stove: {
    id: 'stove',
    name: 'Bếp Nấu Chính',
    zone: 'kitchen',
    width: 2,
    depth: 1,
    defaultPos: { gx: 0, gz: 0 },
    defaultRotation: 0,
  },
  drinkBar: {
    id: 'drinkBar',
    name: 'Quầy Pha Chế',
    zone: 'kitchen',
    width: 2,
    depth: 1,
    defaultPos: { gx: 3, gz: 0 },
    defaultRotation: 0,
  },
  fridge: {
    id: 'fridge',
    name: 'Tủ Lạnh Kho',
    zone: 'kitchen',
    width: 1,
    depth: 1,
    defaultPos: { gx: 0, gz: 3 },
    defaultRotation: 0,
  },
  shippingBin: {
    id: 'shippingBin',
    name: 'Thùng Giao Vườn',
    zone: 'kitchen',
    width: 1,
    depth: 1,
    defaultPos: { gx: 0, gz: 5 },
    defaultRotation: 0,
  },
  passCounter: {
    id: 'passCounter',
    name: 'Quầy Ra Món (Pass)',
    zone: 'any',
    width: 2,
    depth: 1,
    defaultPos: { gx: 4, gz: 3 },
    defaultRotation: 0,
  },
  registerDesk: {
    id: 'registerDesk',
    name: 'Quầy Thu Ngân',
    zone: 'dining',
    width: 2,
    depth: 1,
    defaultPos: { gx: 9, gz: 0 },
    defaultRotation: 0,
  },
};

export type SurfaceSlot = 'diningFloor' | 'kitchenTile' | 'wallStyle';

export interface SurfaceCatalogItem {
  id: DiningFloorSurfaceId | KitchenTileSurfaceId | WallStyleSurfaceId;
  slot: SurfaceSlot;
  name: string;
  priceVnd: number;
  ambiencePoints: number;
  primaryHex: string;
  secondaryHex: string;
  description: string;
}

// ---------------------------------------------------------------------------
// Unified Construction Catalog (Appliances, Storage, Counters, Tables, Walls & Decor)
// ---------------------------------------------------------------------------

export const BUILD_CATALOG: BuildAssetSpec[] = [
  // 1. Kitchen Cooking & Mixing Stations
  {
    id: 'stove_t1',
    name: 'Bếp Gas Tiêu Chuẩn (T1)',
    role: 'stove',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 600_000,
    ambiencePoints: 3,
    assetId: 'stove_tier_1',
    description: 'Bếp nấu cơ bản 2×1m (2 slot nấu song song). Bắt buộc để mở món ăn.',
    maxStackSuggested: 3,
    tier: 1,
    workSlots: 2,
    speedBonus: 1.0,
  },
  {
    id: 'stove_t2',
    name: 'Bếp Inox Công Nghiệp (T2)',
    role: 'stove',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 2_200_000,
    ambiencePoints: 6,
    assetId: 'stove_tier_2',
    description: 'Mở khóa món Tier 2, 3 slot nấu song song & +12% tốc độ nấu.',
    maxStackSuggested: 2,
    tier: 2,
    workSlots: 3,
    speedBonus: 1.12,
  },
  {
    id: 'stove_t3',
    name: 'Bếp Fine-Dining Đồng/Đá (T3)',
    role: 'stove',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 5_500_000,
    ambiencePoints: 9,
    assetId: 'stove_tier_3',
    description: 'Mở khóa toàn bộ món Tier 3, 4 slot nấu song song & +25% tốc độ nấu.',
    maxStackSuggested: 2,
    tier: 3,
    workSlots: 4,
    speedBonus: 1.25,
  },
  {
    id: 'drink_bar_t1',
    name: 'Quầy Pha Chế Trà Chanh (T1)',
    role: 'drinkBar',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 480_000,
    ambiencePoints: 3,
    assetId: 'drink_bar_tier_1',
    description: 'Pha chế đồ uống Tier 1 (1 slot pha chế). Cần có khi Menu bật đồ uống.',
    maxStackSuggested: 2,
    tier: 1,
    workSlots: 1,
    speedBonus: 1.0,
  },
  {
    id: 'drink_bar_t2',
    name: 'Quầy Sinh Tố & Máy Xay (T2)',
    role: 'drinkBar',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 1_600_000,
    ambiencePoints: 5,
    assetId: 'drink_bar_tier_2',
    description: 'Mở khóa đồ uống Tier 2, 2 slot pha chế & +12% tốc độ.',
    maxStackSuggested: 2,
    tier: 2,
    workSlots: 2,
    speedBonus: 1.12,
  },
  {
    id: 'drink_bar_t3',
    name: 'Quầy Bar Rượu Vang (T3)',
    role: 'drinkBar',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 4_200_000,
    ambiencePoints: 8,
    assetId: 'drink_bar_tier_3',
    description: 'Mở khóa toàn bộ đồ uống Tier 3, 3 slot pha chế & +25% tốc độ.',
    maxStackSuggested: 2,
    tier: 3,
    workSlots: 3,
    speedBonus: 1.25,
  },

  // 2. Storage & Farm Logistics
  {
    id: 'fridge_t1',
    name: 'Tủ Lạnh Gia Đình (∞)',
    role: 'fridge',
    tab: 'storage',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 450_000,
    ambiencePoints: 2,
    assetId: 'fridge_tier_1',
    description: 'Kho lạnh lưu trữ nguyên liệu không giới hạn (+2 Ambience). Đặt thêm tủ để tăng thẩm mỹ bếp.',
    maxStackSuggested: 4,
    tier: 1,
    capacityKg: 60,
  },
  {
    id: 'fridge_t2',
    name: 'Tủ Lạnh Đôi Inox (∞)',
    role: 'fridge',
    tab: 'storage',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 1_100_000,
    ambiencePoints: 4,
    assetId: 'fridge_tier_2',
    description: 'Tủ lạnh inox công nghiệp gọn 1×1m, lưu trữ không giới hạn (+4 Ambience).',
    maxStackSuggested: 3,
    tier: 2,
    capacityKg: 120,
  },
  {
    id: 'fridge_t3',
    name: 'Kho Lạnh Công Nghiệp (∞)',
    role: 'fridge',
    tab: 'storage',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 2_200_000,
    ambiencePoints: 6,
    assetId: 'fridge_tier_3',
    description: 'Kho lạnh 2×1m cho bếp quy mô lớn, lưu trữ không giới hạn (+6 Ambience).',
    maxStackSuggested: 2,
    tier: 3,
    capacityKg: 180,
  },
  {
    id: 'shipping_bin',
    name: 'Thùng Giao Vườn',
    role: 'shippingBin',
    tab: 'storage',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 200_000,
    ambiencePoints: 2,
    assetId: 'shipping_bin',
    description: 'Điểm nhận nông sản 0đ trực tiếp từ Vườn sang Tủ lạnh.',
    maxStackSuggested: 2,
  },

  // 3. Service & Register Counters
  {
    id: 'pass_counter_wood',
    name: 'Quầy Ra Món Gỗ Sồi',
    role: 'passCounter',
    tab: 'service',
    zone: 'any',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 320_000,
    ambiencePoints: 3,
    assetId: 'pass_counter',
    description: 'Điểm trung chuyển món ăn giữa Bếp và Phục vụ. Bắt buộc để mở cửa.',
    maxStackSuggested: 2,
    tier: 1,
  },
  {
    id: 'pass_counter_brass',
    name: 'Quầy Ra Món Đèn Hâm Đồng',
    role: 'passCounter',
    tab: 'service',
    zone: 'any',
    category: 'kitchenEquip',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 850_000,
    ambiencePoints: 6,
    assetId: 'pass_counter_brass',
    description: 'Quầy ra món cao cấp mạ đồng giữ nóng thức ăn.',
    maxStackSuggested: 2,
    tier: 2,
  },
  {
    id: 'register_wood',
    name: 'Quầy Thanh Toán Cổ Điển',
    role: 'register',
    tab: 'service',
    zone: 'dining',
    category: 'diningComfort',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 380_000,
    ambiencePoints: 3,
    assetId: 'register_desk',
    description: 'Quầy thu ngân thanh toán hóa đơn. Bắt buộc để mở cửa quán.',
    maxStackSuggested: 1,
    tier: 1,
  },
  {
    id: 'register_pos_brass',
    name: 'Quầy Thu Ngân POS Đồng',
    role: 'register',
    tab: 'service',
    zone: 'dining',
    category: 'diningComfort',
    width: 2,
    depth: 1,
    walkable: false,
    priceVnd: 950_000,
    ambiencePoints: 6,
    assetId: 'register_pos_brass',
    description: 'Quầy thanh toán hiện đại sang trọng tăng điểm Ambience sảnh.',
    maxStackSuggested: 1,
    tier: 2,
  },

  // 4. All-in-One Dining Table + Chairs Sets (1x1m)
  {
    id: 'table_bistro_wood',
    name: 'Bộ Bàn Ghế Gỗ Bistro',
    role: 'diningTable',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 550_000,
    ambiencePoints: 2,
    assetId: 'dining_table',
    description: 'Bộ bàn ăn + ghế gỗ ấm áp (1 chỗ nhóm). Đặt thêm bàn để tăng công suất đón khách (tối đa 12 bàn).',
    maxStackSuggested: 12,
    tier: 1,
  },
  {
    id: 'table_marble_cafe',
    name: 'Bộ Bàn Đá Cẩm Thạch',
    role: 'diningTable',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 1_150_000,
    ambiencePoints: 4,
    assetId: 'dining_table_marble',
    description: 'Bàn mặt đá cẩm thạch & ghế bọc nỉ tăng +4 Ambience mỗi bộ.',
    maxStackSuggested: 6,
    tier: 2,
  },
  {
    id: 'table_izakaya_booth',
    name: 'Bộ Bàn Booth Gỗ VIP',
    role: 'diningTable',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 1_850_000,
    ambiencePoints: 6,
    assetId: 'dining_table_booth',
    description: 'Bàn salon riêng tư cao cấp chuẩn Fine-Dining (+6 Ambience).',
    maxStackSuggested: 4,
    tier: 3,
  },

  // 5. Partitions & Flooring Rugs (Structure)
  {
    id: 'kitchen_half_wall',
    name: 'Vách Lửng Ngăn Khu Bếp',
    role: 'wallPartition',
    tab: 'structure',
    zone: 'any',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 160_000,
    ambiencePoints: 3,
    assetId: 'decor_kitchen_wall',
    description: 'Vách gạch/gỗ tách khu Bếp khỏi Bàn ăn, ngăn mùi khói bếp lan ra sảnh.',
    maxStackSuggested: 6,
    blocksKitchenSmoke: true,
  },
  {
    id: 'bamboo_screen',
    name: 'Vách Ngăn Tre Nứa',
    role: 'wallPartition',
    tab: 'structure',
    zone: 'any',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 190_000,
    ambiencePoints: 4,
    assetId: 'decor_bamboo_screen',
    description: 'Phân tách không gian riêng tư tinh tế & chắn mùi bếp nhẹ.',
    maxStackSuggested: 4,
    blocksKitchenSmoke: true,
  },
  {
    id: 'warm_runner_rug',
    name: 'Thảm Dệt Lối Đi',
    role: 'decor',
    tab: 'structure',
    zone: 'dining',
    category: 'diningComfort',
    width: 2,
    depth: 1,
    walkable: true,
    priceVnd: 280_000,
    ambiencePoints: 5,
    assetId: 'decor_runner_rug',
    description: 'Thảm trải sàn êm chân, không cản đường di chuyển.',
    maxStackSuggested: 2,
  },

  // 6. Kitchen & Dining Functional/Mood Decor
  {
    id: 'prep_island',
    name: 'Đảo Sơ Chế Thép',
    role: 'decor',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 180_000,
    ambiencePoints: 4,
    assetId: 'decor_prep_island',
    description: 'Bàn inox sơ chế nguyên liệu sạch sẽ giữa khu bếp.',
    maxStackSuggested: 2,
  },
  {
    id: 'copper_pot_rack',
    name: 'Giá Treo Nồi Đồng',
    role: 'decor',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: true,
    priceVnd: 220_000,
    ambiencePoints: 5,
    assetId: 'decor_copper_pot_rack',
    description: 'Giá treo trên cao không cản lối đi, tăng độ chuyên nghiệp của bếp.',
    maxStackSuggested: 2,
  },
  {
    id: 'spice_shelf',
    name: 'Kệ Gia Vị Thảo Mộc',
    role: 'decor',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 120_000,
    ambiencePoints: 3,
    assetId: 'decor_spice_shelf',
    description: 'Lọ gia vị, tiêu, thảo mộc sắp xếp gọn gàng.',
    maxStackSuggested: 2,
  },
  {
    id: 'dish_sink',
    name: 'Bồn Rửa Công Nghiệp',
    role: 'decor',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 240_000,
    ambiencePoints: 5,
    assetId: 'decor_dish_sink',
    description: 'Bồn rửa 2 ngăn chuẩn vệ sinh an toàn bếp.',
    maxStackSuggested: 1,
  },
  {
    id: 'range_hood',
    name: 'Máy Hút Mùi Đồng',
    role: 'decor',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: true,
    priceVnd: 320_000,
    ambiencePoints: 6,
    assetId: 'decor_range_hood',
    description: 'Treo trần hút khói bếp (đi xuyên & xóa phạt Ám mùi bếp quanh bếp).',
    maxStackSuggested: 2,
    blocksKitchenSmoke: true,
  },
  {
    id: 'wine_barrel',
    name: 'Thùng Rượu Gỗ Sồi',
    role: 'decor',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 260_000,
    ambiencePoints: 4,
    assetId: 'decor_wine_barrel',
    description: 'Thùng ủ gia vị & vang nấu kiểu cổ điển.',
    maxStackSuggested: 2,
  },
  {
    id: 'knife_magnet_board',
    name: 'Bảng Dao Bếp Nhật',
    role: 'decor',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: true,
    priceVnd: 160_000,
    ambiencePoints: 3,
    assetId: 'decor_knife_board',
    description: 'Thanh nam châm gắn tường gọn gàng (không cản bước).',
    maxStackSuggested: 2,
  },
  {
    id: 'espresso_cart',
    name: 'Xe Đẩy Espresso',
    role: 'decor',
    tab: 'kitchen',
    zone: 'kitchen',
    category: 'kitchenEquip',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 350_000,
    ambiencePoints: 6,
    assetId: 'decor_espresso_cart',
    description: 'Góc pha cà phê thủ công cạnh quầy nước.',
    maxStackSuggested: 1,
  },
  {
    id: 'kitchen_herb_box',
    name: 'Khay Rau Thơm Bếp',
    role: 'decor',
    tab: 'decor',
    zone: 'kitchen',
    category: 'greeneryArt',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 140_000,
    ambiencePoints: 4,
    assetId: 'decor_herb_box',
    description: 'Hương thảo, húng quế tươi ngay cạnh bếp.',
    maxStackSuggested: 2,
  },
  {
    id: 'chef_chalkboard',
    name: 'Bảng Thực Đơn Phấn',
    role: 'decor',
    tab: 'decor',
    zone: 'any',
    category: 'greeneryArt',
    width: 1,
    depth: 1,
    walkable: true,
    priceVnd: 150_000,
    ambiencePoints: 4,
    assetId: 'decor_chalkboard',
    description: 'Bảng đen ghi món đặc biệt trong ngày.',
    maxStackSuggested: 2,
  },
  {
    id: 'olive_potted_tree',
    name: 'Cây Ô-Liu Chậu Gốm',
    role: 'decor',
    tab: 'decor',
    zone: 'dining',
    category: 'greeneryArt',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 220_000,
    ambiencePoints: 5,
    assetId: 'decor_olive_tree',
    description: 'Tạo mảng xanh thư giãn trong khu vực bàn ăn.',
    maxStackSuggested: 3,
  },
  {
    id: 'izakaya_lantern_cluster',
    name: 'Đèn Lồng Ấm Áp',
    role: 'decor',
    tab: 'decor',
    zone: 'any',
    category: 'lightingMood',
    width: 1,
    depth: 1,
    walkable: true,
    priceVnd: 210_000,
    ambiencePoints: 5,
    assetId: 'decor_lantern_cluster',
    description: 'Đèn lồng treo cao tỏa ánh sáng vàng dịu.',
    maxStackSuggested: 3,
  },
  {
    id: 'brass_floor_lamp',
    name: 'Đèn Sàn Đồng Cổ',
    role: 'decor',
    tab: 'decor',
    zone: 'dining',
    category: 'lightingMood',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 240_000,
    ambiencePoints: 5,
    assetId: 'decor_brass_lamp',
    description: 'Ánh sáng ấm góc bàn ăn tối sang trọng.',
    maxStackSuggested: 2,
  },
  {
    id: 'vintage_gramophone',
    name: 'Máy Hát Đĩa Cổ',
    role: 'decor',
    tab: 'decor',
    zone: 'dining',
    category: 'lightingMood',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 420_000,
    ambiencePoints: 7,
    assetId: 'decor_gramophone',
    description: 'Phát nhạc Jazz nhẹ giúp thực khách thư thái.',
    maxStackSuggested: 1,
  },
  {
    id: 'koi_fountain',
    name: 'Tiểu Cảnh Nước Mini',
    role: 'decor',
    tab: 'decor',
    zone: 'dining',
    category: 'greeneryArt',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 480_000,
    ambiencePoints: 7,
    assetId: 'decor_koi_fountain',
    description: 'Tiếng nước chảy nhẹ nhàng, điểm nhấn cao cấp.',
    maxStackSuggested: 1,
  },
  {
    id: 'dessert_display_case',
    name: 'Tủ Kính Tráng Miệng',
    role: 'decor',
    tab: 'decor',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 340_000,
    ambiencePoints: 6,
    assetId: 'decor_dessert_case',
    description: 'Trưng bày bánh ngọt thủ công kích thích vị giác.',
    maxStackSuggested: 1,
  },
  {
    id: 'flower_arch_stand',
    name: 'Cổng Hoa Chào Khách',
    role: 'decor',
    tab: 'decor',
    zone: 'dining',
    category: 'greeneryArt',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 380_000,
    ambiencePoints: 6,
    assetId: 'decor_flower_stand',
    description: 'Kệ hoa tươi trang trí gần lối vào nhà hàng.',
    maxStackSuggested: 2,
  },
];

export const BUILD_ASSET_BY_ID: Record<string, BuildAssetSpec> = Object.fromEntries(
  BUILD_CATALOG.map((item) => [item.id, item])
);

const LEGACY_DECOR_IDS = new Set([
  'prep_island',
  'copper_pot_rack',
  'spice_shelf',
  'dish_sink',
  'range_hood',
  'wine_barrel',
  'knife_magnet_board',
  'espresso_cart',
  'kitchen_herb_box',
  'chef_chalkboard',
  'olive_potted_tree',
  'bamboo_screen',
  'izakaya_lantern_cluster',
  'brass_floor_lamp',
  'warm_runner_rug',
  'vintage_gramophone',
  'koi_fountain',
  'dessert_display_case',
  'flower_arch_stand',
]);

/** Backward-compatible 19 decor entries view for legacy tests & helpers */
export const DECOR_CATALOG: BuildAssetSpec[] = BUILD_CATALOG.filter((item) =>
  LEGACY_DECOR_IDS.has(item.id)
);

export const DECOR_BY_ID: Record<string, BuildAssetSpec> = Object.fromEntries(
  DECOR_CATALOG.map((item) => [item.id, item])
);

export const SURFACE_CATALOG: SurfaceCatalogItem[] = [
  // Dining Floors (sold & placed per 1x1m floor tile)
  {
    id: 'oak_plank',
    slot: 'diningFloor',
    name: 'Gạch Vân Gỗ Sồi 1×1',
    priceVnd: 5_000,
    ambiencePoints: 4,
    primaryHex: '#624833',
    secondaryHex: '#4f3928',
    description: 'Viên lát sàn gỗ sồi ấm áp 1×1m (giá theo từng viên).',
  },
  {
    id: 'terracotta_checker',
    slot: 'diningFloor',
    name: 'Gạch Đất Nung Bistro 1×1',
    priceVnd: 12_000,
    ambiencePoints: 6,
    primaryHex: '#8d533b',
    secondaryHex: '#d3b292',
    description: 'Viên gạch đất nung kiểu quán Pháp ấm cúng (giá theo từng viên).',
  },
  {
    id: 'bamboo_tatami',
    slot: 'diningFloor',
    name: 'Tấm Chiếu Tre Tatami 1×1',
    priceVnd: 15_000,
    ambiencePoints: 7,
    primaryHex: '#928855',
    secondaryHex: '#6d663e',
    description: 'Viên sàn tatami thanh tịnh kiểu Izakaya (giá theo từng viên).',
  },
  {
    id: 'marble_slate',
    slot: 'diningFloor',
    name: 'Gạch Đá Cẩm Thạch 1×1',
    priceVnd: 22_000,
    ambiencePoints: 8,
    primaryHex: '#373b44',
    secondaryHex: '#525763',
    description: 'Viên đá cẩm thạch sang trọng chuẩn fine-dining (giá theo từng viên).',
  },
  // Kitchen Tiles (sold & placed per 1x1m floor tile)
  {
    id: 'quarry_slate',
    slot: 'kitchenTile',
    name: 'Gạch Bếp Xám 1×1',
    priceVnd: 5_000,
    ambiencePoints: 3,
    primaryHex: '#31363f',
    secondaryHex: '#252930',
    description: 'Viên gạch bếp chống trượt, bền bỉ (giá theo từng viên).',
  },
  {
    id: 'cream_mosaic',
    slot: 'kitchenTile',
    name: 'Gạch Men Kem Mosaic 1×1',
    priceVnd: 10_000,
    ambiencePoints: 5,
    primaryHex: '#9c9382',
    secondaryHex: '#7d7567',
    description: 'Viên gạch men sáng sạch cho khu bếp (giá theo từng viên).',
  },
  {
    id: 'charcoal_hex',
    slot: 'kitchenTile',
    name: 'Gạch Lục Giác Than 1×1',
    priceVnd: 14_000,
    ambiencePoints: 6,
    primaryHex: '#242931',
    secondaryHex: '#3f4754',
    description: 'Viên gạch lục giác phong cách bếp mở (giá theo từng viên).',
  },
  {
    id: 'copper_terrazzo',
    slot: 'kitchenTile',
    name: 'Gạch Đá Mài Đồng 1×1',
    priceVnd: 20_000,
    ambiencePoints: 7,
    primaryHex: '#4f4640',
    secondaryHex: '#b37a52',
    description: 'Viên đá mài terrazzo cao cấp (giá theo từng viên).',
  },
  // Wall Styles (sold & applied per 1m wall wallpaper panel)
  {
    id: 'warm_cream',
    slot: 'wallStyle',
    name: 'Giấy Dán Tường Kem Ấm',
    priceVnd: 5_000,
    ambiencePoints: 3,
    primaryHex: '#d4be98',
    secondaryHex: '#634935',
    description: 'Mảng giấy dán tường màu kem dịu mắt (tính theo từng mảng tường 1m).',
  },
  {
    id: 'cedar_wainscot',
    slot: 'wallStyle',
    name: 'Giấy Tường Ốp Gỗ Tuyết Tùng',
    priceVnd: 15_000,
    ambiencePoints: 5,
    primaryHex: '#875c3e',
    secondaryHex: '#4f3322',
    description: 'Mảng giấy dán vân gỗ tuyết tùng sang trọng (tính theo từng mảng tường 1m).',
  },
  {
    id: 'sage_plaster',
    slot: 'wallStyle',
    name: 'Giấy Tường Xanh Xô Thơm',
    priceVnd: 18_000,
    ambiencePoints: 6,
    primaryHex: '#7e917d',
    secondaryHex: '#4b5a4b',
    description: 'Mảng giấy dán tường xanh mát tự nhiên (tính theo từng mảng tường 1m).',
  },
  {
    id: 'izakaya_charcoal',
    slot: 'wallStyle',
    name: 'Giấy Tường Gỗ Đen Izakaya',
    priceVnd: 24_000,
    ambiencePoints: 7,
    primaryHex: '#2f2d2b',
    secondaryHex: '#b77d48',
    description: 'Mảng giấy dán tối làm nổi bật ánh đèn vàng (tính theo từng mảng tường 1m).',
  },
];

export const SURFACE_BY_ID: Record<string, SurfaceCatalogItem> = Object.fromEntries(
  SURFACE_CATALOG.map((item) => [item.id, item])
);

export const DEFAULT_OWNED_SURFACES: string[] = ['oak_plank', 'quarry_slate', 'warm_cream'];

export const DEFAULT_TABLE_COORDS: GridCoord[] = [
  { gx: 7, gz: 2 },
  { gx: 9, gz: 2 },
  { gx: 11, gz: 2 },
  { gx: 7, gz: 4 },
  { gx: 9, gz: 4 },
  { gx: 11, gz: 4 },
  { gx: 7, gz: 6 },
  { gx: 9, gz: 6 },
  { gx: 11, gz: 6 },
  { gx: 7, gz: 8 },
  { gx: 9, gz: 8 },
  { gx: 11, gz: 8 },
];

export interface LegacyLayoutHints {
  tableCount?: number;
  stoveTier?: number;
  drinkBarTier?: number;
  fridgeCapacity?: number;
}

function stoveAssetForTier(tier = 1): string {
  if (tier >= 3) return 'stove_t3';
  if (tier === 2) return 'stove_t2';
  return 'stove_t1';
}

function drinkBarAssetForTier(tier = 1): string {
  if (tier >= 3) return 'drink_bar_t3';
  if (tier === 2) return 'drink_bar_t2';
  return 'drink_bar_t1';
}

function fridgeAssetsForCapacity(capKg = 60): string[] {
  if (capKg >= 220) return ['fridge_t3', 'fridge_t2'];
  if (capKg >= 140) return ['fridge_t3'];
  if (capKg >= 100) return ['fridge_t2'];
  return ['fridge_t1'];
}

export function createDefaultBistroLayout(
  tableCountOrHints: number | LegacyLayoutHints = 4
): BistroLayoutState {
  const hints: LegacyLayoutHints =
    typeof tableCountOrHints === 'number' ? { tableCount: tableCountOrHints } : tableCountOrHints;
  const clampedTables = Math.max(0, Math.min(MAX_TABLES_LIMIT, Math.floor(hints.tableCount ?? 4)));
  const stoveId = stoveAssetForTier(hints.stoveTier ?? 1);
  const barId = drinkBarAssetForTier(hints.drinkBarTier ?? 1);
  const fridgeIds = fridgeAssetsForCapacity(hints.fridgeCapacity ?? 60);

  const items: PlacedBuildItem[] = [
    { uid: 'init_stove_1', assetId: stoveId, gx: 0, gz: 0, rotation: 0 },
    { uid: 'init_bar_1', assetId: barId, gx: 3, gz: 0, rotation: 0 },
    { uid: 'init_fridge_1', assetId: fridgeIds[0], gx: 0, gz: 3, rotation: 0 },
    ...(fridgeIds[1]
      ? [{ uid: 'init_fridge_2', assetId: fridgeIds[1], gx: 2, gz: 3, rotation: 0 as GridRotation }]
      : []),
    { uid: 'init_bin_1', assetId: 'shipping_bin', gx: 0, gz: 5, rotation: 0 },
    { uid: 'init_pass_1', assetId: 'pass_counter_wood', gx: 4, gz: 3, rotation: 0 },
    { uid: 'init_reg_1', assetId: 'register_wood', gx: 9, gz: 0, rotation: 0 },
  ];

  for (let i = 0; i < clampedTables; i++) {
    const pos = DEFAULT_TABLE_COORDS[i] ?? { gx: 7, gz: 2 };
    items.push({
      uid: `init_table_${i + 1}`,
      assetId: 'table_bistro_wood',
      gx: pos.gx,
      gz: pos.gz,
      rotation: 0,
      tableNumber: i + 1,
    });
  }

  return withLegacyViews({
    version: 2,
    items,
    surfaces: {
      diningFloor: 'oak_plank',
      kitchenTile: 'quarry_slate',
      wallStyle: 'warm_cream',
    },
  });
}

function normalizeRotation(rot: unknown): GridRotation {
  if (rot === 90 || rot === 180 || rot === 270) return rot;
  return 0;
}

function normalizeSurfaces(rawSurfaces?: Partial<SurfaceSelection> | null): SurfaceSelection {
  return {
    diningFloor:
      rawSurfaces?.diningFloor && SURFACE_BY_ID[rawSurfaces.diningFloor]?.slot === 'diningFloor'
        ? rawSurfaces.diningFloor
        : 'oak_plank',
    kitchenTile:
      rawSurfaces?.kitchenTile && SURFACE_BY_ID[rawSurfaces.kitchenTile]?.slot === 'kitchenTile'
        ? rawSurfaces.kitchenTile
        : 'quarry_slate',
    wallStyle:
      rawSurfaces?.wallStyle && SURFACE_BY_ID[rawSurfaces.wallStyle]?.slot === 'wallStyle'
        ? rawSurfaces.wallStyle
        : 'warm_cream',
  };
}

function assignSequentialTableNumbers(items: PlacedBuildItem[]): PlacedBuildItem[] {
  let nextNum = 1;
  return items.map((item) => {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (spec?.role !== 'diningTable') return item;
    if (nextNum > MAX_TABLES_LIMIT) {
      return { ...item, tableNumber: undefined };
    }
    const num = nextNum++;
    return { ...item, tableNumber: num };
  });
}

function withLegacyViews(layout: BistroLayoutState): BistroLayoutState {
  const firstByRole = (role: BuildAssetRole): PlacedBuildItem | undefined =>
    layout.items.find((it) => BUILD_ASSET_BY_ID[it.assetId]?.role === role);

  const stove = firstByRole('stove');
  const drinkBar = firstByRole('drinkBar');
  const fridge = firstByRole('fridge');
  const bin = firstByRole('shippingBin');
  const pass = firstByRole('passCounter');
  const reg = firstByRole('register');

  const stations: Record<StationId, PlacedStation> = {
    stove: stove
      ? { stationId: 'stove', gx: stove.gx, gz: stove.gz, rotation: stove.rotation }
      : { stationId: 'stove', ...STATION_SPECS.stove.defaultPos, rotation: 0 },
    drinkBar: drinkBar
      ? { stationId: 'drinkBar', gx: drinkBar.gx, gz: drinkBar.gz, rotation: drinkBar.rotation }
      : { stationId: 'drinkBar', ...STATION_SPECS.drinkBar.defaultPos, rotation: 0 },
    fridge: fridge
      ? { stationId: 'fridge', gx: fridge.gx, gz: fridge.gz, rotation: fridge.rotation }
      : { stationId: 'fridge', ...STATION_SPECS.fridge.defaultPos, rotation: 0 },
    shippingBin: bin
      ? { stationId: 'shippingBin', gx: bin.gx, gz: bin.gz, rotation: bin.rotation }
      : { stationId: 'shippingBin', ...STATION_SPECS.shippingBin.defaultPos, rotation: 0 },
    passCounter: pass
      ? { stationId: 'passCounter', gx: pass.gx, gz: pass.gz, rotation: pass.rotation }
      : { stationId: 'passCounter', ...STATION_SPECS.passCounter.defaultPos, rotation: 0 },
    registerDesk: reg
      ? { stationId: 'registerDesk', gx: reg.gx, gz: reg.gz, rotation: reg.rotation }
      : { stationId: 'registerDesk', ...STATION_SPECS.registerDesk.defaultPos, rotation: 0 },
  };

  const tables: PlacedTable[] = layout.items
    .filter((it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningTable' && typeof it.tableNumber === 'number')
    .map((it) => ({
      tableNumber: it.tableNumber!,
      gx: it.gx,
      gz: it.gz,
      rotation: it.rotation,
    }));

  const decor: PlacedDecor[] = layout.items
    .filter((it) => {
      const role = BUILD_ASSET_BY_ID[it.assetId]?.role;
      return role === 'decor' || role === 'wallPartition';
    })
    .map((it) => ({
      uid: it.uid,
      decorId: it.assetId,
      gx: it.gx,
      gz: it.gz,
      rotation: it.rotation,
    }));

  return {
    ...layout,
    stations,
    tables,
    decor,
  };
}

function normalizeFloorTiles(raw?: Record<string, string>): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    const parts = k.split(',');
    if (parts.length !== 2) continue;
    const gx = Number(parts[0]);
    const gz = Number(parts[1]);
    if (!Number.isInteger(gx) || !Number.isInteger(gz)) continue;
    if (gx < 0 || gx >= BISTRO_GRID_WIDTH || gz < 0 || gz >= BISTRO_GRID_HEIGHT) continue;
    const surf = SURFACE_BY_ID[v];
    if (!surf || surf.slot === 'wallStyle') continue;
    out[`${gx},${gz}`] = surf.id;
    count++;
  }
  return count > 0 ? out : undefined;
}

function normalizeWallPanels(raw?: Record<string, string>): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    const surf = SURFACE_BY_ID[v];
    if (!surf || surf.slot !== 'wallStyle') continue;
    if (k.startsWith('back:')) {
      const gx = Number(k.slice(5));
      if (!Number.isInteger(gx) || gx < 0 || gx >= BISTRO_GRID_WIDTH) continue;
      out[`back:${gx}`] = surf.id;
      count++;
    } else if (k.startsWith('left:')) {
      const gz = Number(k.slice(5));
      if (!Number.isInteger(gz) || gz < 0 || gz >= BISTRO_GRID_HEIGHT) continue;
      out[`left:${gz}`] = surf.id;
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

export function countPlacedSurfaceUnits(layout: BistroLayoutState): Record<string, number> {
  const counts: Record<string, number> = {};
  if (layout.floorTiles) {
    for (const id of Object.values(layout.floorTiles)) {
      if (SURFACE_BY_ID[id]) counts[id] = (counts[id] ?? 0) + 1;
    }
  }
  if (layout.wallPanels) {
    for (const id of Object.values(layout.wallPanels)) {
      if (SURFACE_BY_ID[id]) counts[id] = (counts[id] ?? 0) + 1;
    }
  }
  return counts;
}

export function normalizeBistroLayout(
  rawLayout: Partial<BistroLayoutState> | undefined | null,
  hintsInput: number | LegacyLayoutHints = 4
): BistroLayoutState {
  const hints: LegacyLayoutHints =
    typeof hintsInput === 'number' ? { tableCount: hintsInput } : hintsInput;

  if (!rawLayout || typeof rawLayout !== 'object') {
    return createDefaultBistroLayout(hints);
  }

  const floorTiles = normalizeFloorTiles(rawLayout.floorTiles);
  const wallPanels = normalizeWallPanels(rawLayout.wallPanels);

  // Case A: Unified v2 layout with `items[]`
  if (Array.isArray(rawLayout.items)) {
    const cleanItems: PlacedBuildItem[] = [];
    const seenUids = new Set<string>();
    rawLayout.items.forEach((it, idx) => {
      if (!it || typeof it.assetId !== 'string' || !BUILD_ASSET_BY_ID[it.assetId]) return;
      if (!Number.isFinite(it.gx) || !Number.isFinite(it.gz)) return;
      let uid = typeof it.uid === 'string' && it.uid.length > 0 ? it.uid : `${it.assetId}_${idx}`;
      if (seenUids.has(uid)) uid = `${uid}_${idx}`;
      seenUids.add(uid);
      cleanItems.push({
        uid,
        assetId: it.assetId,
        gx: Math.floor(it.gx),
        gz: Math.floor(it.gz),
        rotation: normalizeRotation(it.rotation),
        tableNumber: typeof it.tableNumber === 'number' ? Math.floor(it.tableNumber) : undefined,
      });
    });

    const numbered = assignSequentialTableNumbers(cleanItems);
    return withLegacyViews({
      version: 2,
      items: numbered,
      surfaces: normalizeSurfaces(rawLayout.surfaces),
      ...(floorTiles ? { floorTiles } : {}),
      ...(wallPanels ? { wallPanels } : {}),
    });
  }

  // Case B: Migrate v1 layout (`stations` + `tables` + `decor`) -> v2 `items[]`
  const fallback = createDefaultBistroLayout(hints);
  const items: PlacedBuildItem[] = [];
  const rawStations = rawLayout.stations;

  const addStationOrFallback = (sid: StationId, assetId: string) => {
    const st = rawStations?.[sid];
    if (st && Number.isFinite(st.gx) && Number.isFinite(st.gz)) {
      items.push({
        uid: `mig_${sid}_1`,
        assetId,
        gx: Math.floor(st.gx),
        gz: Math.floor(st.gz),
        rotation: normalizeRotation(st.rotation),
      });
    } else {
      const def = fallback.items.find((f) => f.uid === `init_${sid === 'drinkBar' ? 'bar' : sid === 'passCounter' ? 'pass' : sid === 'registerDesk' ? 'reg' : sid === 'shippingBin' ? 'bin' : sid}_1`);
      if (def) items.push({ ...def });
    }
  };

  addStationOrFallback('stove', stoveAssetForTier(hints.stoveTier ?? 1));
  addStationOrFallback('drinkBar', drinkBarAssetForTier(hints.drinkBarTier ?? 1));
  const fridgeIds = fridgeAssetsForCapacity(hints.fridgeCapacity ?? 60);
  addStationOrFallback('fridge', fridgeIds[0]);
  if (fridgeIds[1]) {
    items.push({ uid: 'mig_fridge_2', assetId: fridgeIds[1], gx: 2, gz: 3, rotation: 0 });
  }
  addStationOrFallback('shippingBin', 'shipping_bin');
  addStationOrFallback('passCounter', 'pass_counter_wood');
  addStationOrFallback('registerDesk', 'register_wood');

  const targetTableCount = Math.max(
    1,
    Math.min(MAX_TABLES_LIMIT, Math.floor(hints.tableCount ?? rawLayout.tables?.length ?? 4))
  );
  const rawTablesMap = new Map<number, PlacedTable>();
  if (Array.isArray(rawLayout.tables)) {
    for (const t of rawLayout.tables) {
      if (t && Number.isFinite(t.tableNumber) && Number.isFinite(t.gx) && Number.isFinite(t.gz)) {
        const num = Math.floor(t.tableNumber);
        if (num >= 1 && num <= targetTableCount && !rawTablesMap.has(num)) {
          rawTablesMap.set(num, {
            tableNumber: num,
            gx: Math.floor(t.gx),
            gz: Math.floor(t.gz),
            rotation: normalizeRotation(t.rotation),
          });
        }
      }
    }
  }
  for (let i = 1; i <= targetTableCount; i++) {
    const t = rawTablesMap.get(i);
    const pos = t ?? DEFAULT_TABLE_COORDS[i - 1] ?? { gx: 7, gz: 2 };
    items.push({
      uid: `mig_table_${i}`,
      assetId: 'table_bistro_wood',
      gx: pos.gx,
      gz: pos.gz,
      rotation: t?.rotation ?? 0,
      tableNumber: i,
    });
  }

  if (Array.isArray(rawLayout.decor)) {
    rawLayout.decor.forEach((d, idx) => {
      if (d && typeof d.decorId === 'string' && BUILD_ASSET_BY_ID[d.decorId] && Number.isFinite(d.gx) && Number.isFinite(d.gz)) {
        items.push({
          uid: typeof d.uid === 'string' && d.uid.length > 0 ? d.uid : `mig_dec_${idx}`,
          assetId: d.decorId,
          gx: Math.floor(d.gx),
          gz: Math.floor(d.gz),
          rotation: normalizeRotation(d.rotation),
        });
      }
    });
  }

  return withLegacyViews({
    version: 2,
    items: assignSequentialTableNumbers(items),
    surfaces: normalizeSurfaces(rawLayout.surfaces),
  });
}

export function deriveDefaultOwnedAssetsFromLayout(
  layout: BistroLayoutState,
  legacyOwnedDecor?: Record<string, number>
): Record<string, number> {
  const placed: Record<string, number> = {};
  for (const it of layout.items) {
    placed[it.assetId] = (placed[it.assetId] ?? 0) + 1;
  }
  if (legacyOwnedDecor) {
    for (const [id, qty] of Object.entries(legacyOwnedDecor)) {
      if (!BUILD_ASSET_BY_ID[id]) continue;
      placed[id] = Math.max(placed[id] ?? 0, Math.max(0, Math.floor(qty)));
    }
  }
  return placed;
}

export function getRotatedFootprint(
  width: number,
  depth: number,
  rotation: GridRotation
): { w: number; d: number } {
  if (rotation === 90 || rotation === 270) {
    return { w: depth, d: width };
  }
  return { w: width, d: depth };
}

export function gridToWorldCenter(gx: number, gz: number, w = 1, d = 1): WorldPoint {
  return {
    x: gx + w / 2 - BISTRO_GRID_WIDTH / 2,
    z: gz + d / 2 - BISTRO_GRID_HEIGHT / 2,
  };
}

export function worldToGrid(x: number, z: number): GridCoord {
  return {
    gx: Math.max(0, Math.min(BISTRO_GRID_WIDTH - 1, Math.floor(x + BISTRO_GRID_WIDTH / 2))),
    gz: Math.max(0, Math.min(BISTRO_GRID_HEIGHT - 1, Math.floor(z + BISTRO_GRID_HEIGHT / 2))),
  };
}

export function isInBounds(gx: number, gz: number, w = 1, d = 1): boolean {
  return gx >= 0 && gz >= 0 && gx + w <= BISTRO_GRID_WIDTH && gz + d <= BISTRO_GRID_HEIGHT;
}

// ---------------------------------------------------------------------------
// Multi-Unit Collider Grid & Derived Capabilities
// ---------------------------------------------------------------------------

export interface ColliderGrid {
  width: number;
  height: number;
  cells: TileCellType[][]; // cells[gz][gx]
  occupantIds: (string | null)[][];
  itemInteractTiles: Record<string, GridCoord[]>;
  roleInteractTiles: Record<BuildAssetRole, GridCoord[]>;
  stationInteractTiles: Record<StationId, GridCoord[]>;
  tableInteractTiles: Record<number, GridCoord[]>;
}

function createEmptyRoleRecord<T>(factory: () => T): Record<BuildAssetRole, T> {
  return {
    stove: factory(),
    drinkBar: factory(),
    fridge: factory(),
    shippingBin: factory(),
    passCounter: factory(),
    register: factory(),
    diningTable: factory(),
    wallPartition: factory(),
    decor: factory(),
  };
}

export function buildColliderGrid(rawLayout: BistroLayoutState): ColliderGrid {
  const layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
  const cells: TileCellType[][] = Array.from({ length: BISTRO_GRID_HEIGHT }, () =>
    Array.from({ length: BISTRO_GRID_WIDTH }, () => 'WALKABLE' as TileCellType)
  );
  const occupantIds: (string | null)[][] = Array.from({ length: BISTRO_GRID_HEIGHT }, () =>
    Array.from({ length: BISTRO_GRID_WIDTH }, () => null)
  );

  // 1. Stamp all solid items onto grid
  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || spec.walkable) continue;
    const { w, d } = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    for (let dz = 0; dz < d; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = item.gx + dx;
        const cz = item.gz + dz;
        if (isInBounds(cx, cz)) {
          cells[cz][cx] = 'SOLID';
          occupantIds[cz][cx] =
            spec.role === 'diningTable' && item.tableNumber
              ? `table:${item.tableNumber}`
              : `${spec.role}:${item.uid}`;
        }
      }
    }
  }

  // 2. Compute interactable tiles per placed item and aggregated by role
  const itemInteractTiles: Record<string, GridCoord[]> = {};
  const roleInteractTiles: Record<BuildAssetRole, GridCoord[]> = createEmptyRoleRecord(() => []);
  const roleSeen: Record<BuildAssetRole, Set<string>> = createEmptyRoleRecord(() => new Set<string>());
  const tableInteractTiles: Record<number, GridCoord[]> = {};

  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || spec.walkable) continue;
    const { w, d } = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    const list: GridCoord[] = [];
    const seen = new Set<string>();

    const tryAdd = (gx: number, gz: number) => {
      if (!isInBounds(gx, gz) || cells[gz][gx] === 'SOLID') return;
      const key = `${gx},${gz}`;
      if (seen.has(key)) return;
      seen.add(key);
      cells[gz][gx] = 'INTERACT';
      const coord = { gx, gz };
      list.push(coord);
      if (!roleSeen[spec.role].has(key)) {
        roleSeen[spec.role].add(key);
        roleInteractTiles[spec.role].push(coord);
      }
    };

    for (let dx = 0; dx < w; dx++) {
      tryAdd(item.gx + dx, item.gz + d);
      tryAdd(item.gx + dx, item.gz - 1);
    }
    for (let dz = 0; dz < d; dz++) {
      tryAdd(item.gx - 1, item.gz + dz);
      tryAdd(item.gx + w, item.gz + dz);
    }

    itemInteractTiles[item.uid] = list;
    if (spec.role === 'diningTable' && typeof item.tableNumber === 'number') {
      tableInteractTiles[item.tableNumber] = list;
    }
  }

  const stationInteractTiles: Record<StationId, GridCoord[]> = {
    stove: roleInteractTiles.stove,
    drinkBar: roleInteractTiles.drinkBar,
    fridge: roleInteractTiles.fridge,
    shippingBin: roleInteractTiles.shippingBin,
    passCounter: roleInteractTiles.passCounter,
    registerDesk: roleInteractTiles.register,
  };

  return {
    width: BISTRO_GRID_WIDTH,
    height: BISTRO_GRID_HEIGHT,
    cells,
    occupantIds,
    itemInteractTiles,
    roleInteractTiles,
    stationInteractTiles,
    tableInteractTiles,
  };
}

/**
 * 8-way A* pathfinder with strict corner-cutting prevention + line-of-sight smoothing.
 */
export function findPathAStar(
  grid: ColliderGrid,
  start: GridCoord,
  goal: GridCoord
): GridCoord[] {
  if (!isInBounds(start.gx, start.gz) || !isInBounds(goal.gx, goal.gz)) return [];
  if (grid.cells[goal.gz][goal.gx] === 'SOLID') return [];
  if (start.gx === goal.gx && start.gz === goal.gz) return [start];

  const key = (gx: number, gz: number) => `${gx},${gz}`;
  const heuristic = (ax: number, az: number, bx: number, bz: number) => {
    const dx = Math.abs(ax - bx);
    const dz = Math.abs(az - bz);
    return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
  };

  interface Node {
    gx: number;
    gz: number;
    g: number;
    f: number;
  }

  const open: Node[] = [{ gx: start.gx, gz: start.gz, g: 0, f: heuristic(start.gx, start.gz, goal.gx, goal.gz) }];
  const gScore = new Map<string, number>([[key(start.gx, start.gz), 0]]);
  const cameFrom = new Map<string, GridCoord>();
  const closed = new Set<string>();

  const dirs = [
    { dx: 1, dz: 0, cost: 1 },
    { dx: -1, dz: 0, cost: 1 },
    { dx: 0, dz: 1, cost: 1 },
    { dx: 0, dz: -1, cost: 1 },
    { dx: 1, dz: 1, cost: Math.SQRT2 },
    { dx: 1, dz: -1, cost: Math.SQRT2 },
    { dx: -1, dz: 1, cost: Math.SQRT2 },
    { dx: -1, dz: -1, cost: Math.SQRT2 },
  ];

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const curr = open.splice(bestIdx, 1)[0];
    const cKey = key(curr.gx, curr.gz);
    if (curr.gx === goal.gx && curr.gz === goal.gz) {
      const rawPath: GridCoord[] = [{ gx: curr.gx, gz: curr.gz }];
      let k = cKey;
      while (cameFrom.has(k)) {
        const prev = cameFrom.get(k)!;
        rawPath.push(prev);
        k = key(prev.gx, prev.gz);
      }
      rawPath.reverse();
      return smoothPath(grid, rawPath);
    }

    if (closed.has(cKey)) continue;
    closed.add(cKey);

    for (const d of dirs) {
      const nx = curr.gx + d.dx;
      const nz = curr.gz + d.dz;
      if (!isInBounds(nx, nz)) continue;
      if (grid.cells[nz][nx] === 'SOLID') continue;

      if (d.dx !== 0 && d.dz !== 0) {
        if (grid.cells[curr.gz][nx] === 'SOLID' || grid.cells[nz][curr.gx] === 'SOLID') {
          continue;
        }
      }

      const nKey = key(nx, nz);
      if (closed.has(nKey)) continue;

      const tentativeG = curr.g + d.cost;
      const prevG = gScore.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nKey, { gx: curr.gx, gz: curr.gz });
        gScore.set(nKey, tentativeG);
        open.push({
          gx: nx,
          gz: nz,
          g: tentativeG,
          f: tentativeG + heuristic(nx, nz, goal.gx, goal.gz),
        });
      }
    }
  }

  return [];
}

function hasLineOfSight(grid: ColliderGrid, a: GridCoord, b: GridCoord): boolean {
  const steps = Math.max(Math.abs(b.gx - a.gx), Math.abs(b.gz - a.gz)) * 3;
  if (steps === 0) return true;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = a.gx + (b.gx - a.gx) * t + 0.5;
    const pz = a.gz + (b.gz - a.gz) * t + 0.5;
    const offsets = [
      [0, 0],
      [0.2, 0],
      [-0.2, 0],
      [0, 0.2],
      [0, -0.2],
    ];
    for (const [ox, oz] of offsets) {
      const cgx = Math.floor(px + ox);
      const cgz = Math.floor(pz + oz);
      if (!isInBounds(cgx, cgz) || grid.cells[cgz][cgx] === 'SOLID') {
        return false;
      }
    }
  }
  return true;
}

function smoothPath(grid: ColliderGrid, path: GridCoord[]): GridCoord[] {
  if (path.length <= 2) return path;
  const result: GridCoord[] = [path[0]];
  let anchorIdx = 0;
  while (anchorIdx < path.length - 1) {
    let furthest = anchorIdx + 1;
    for (let i = path.length - 1; i > anchorIdx + 1; i--) {
      if (hasLineOfSight(grid, path[anchorIdx], path[i])) {
        furthest = i;
        break;
      }
    }
    result.push(path[furthest]);
    anchorIdx = furthest;
  }
  return result;
}

export function computePathLengthTiles(path: GridCoord[]): number {
  if (path.length <= 1) return 0;
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i].gx - path[i - 1].gx, path[i].gz - path[i - 1].gz);
  }
  return total;
}

export function findBestPathBetweenInteractLists(
  grid: ColliderGrid,
  fromList: GridCoord[],
  toList: GridCoord[]
): { path: GridCoord[]; distanceTiles: number } {
  let bestPath: GridCoord[] = [];
  let bestDist = Infinity;
  for (const a of fromList) {
    for (const b of toList) {
      const path = findPathAStar(grid, a, b);
      if (path.length > 0) {
        const dist = computePathLengthTiles(path);
        if (dist < bestDist) {
          bestDist = dist;
          bestPath = path;
        }
      }
    }
  }
  return {
    path: bestPath,
    distanceTiles: Number.isFinite(bestDist) ? bestDist : 0,
  };
}

export interface SpatialRoutingMetrics {
  fridgeToStoveTiles: number;
  fridgeToDrinkBarTiles: number;
  stoveToPassTiles: number;
  drinkBarToPassTiles: number;
  passToTableTiles: Record<number, number>;
  avgPassToTableTiles: number;
  entranceToAvgTableTiles: number;
  flowRating: 'Tối ưu' | 'Khá tốt' | 'Xa vừa' | 'Rộng rãi';
}

export interface DerivedFacilityCapacities {
  tableCount: number;
  stoveCount: number;
  stoveTier: number;
  stoveSlots: number;
  stoveSpeedBonus: number;
  drinkBarCount: number;
  drinkBarTier: number;
  drinkBarSlots: number;
  drinkBarSpeedBonus: number;
  fridgeCount: number;
  fridgeCapacityKg: number;
  passCounterCount: number;
  registerCount: number;
  shippingBinCount: number;
}

export function deriveFacilityCapacities(rawLayout: BistroLayoutState): DerivedFacilityCapacities {
  const layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
  let tableCount = 0;
  let stoveCount = 0;
  let stoveTier = 0;
  let stoveSlots = 0;
  let stoveSpeedWeighted = 0;
  let drinkBarCount = 0;
  let drinkBarTier = 0;
  let drinkBarSlots = 0;
  let drinkBarSpeedWeighted = 0;
  let fridgeCount = 0;
  let fridgeCapacityRaw = 0;
  let passCounterCount = 0;
  let registerCount = 0;
  let shippingBinCount = 0;

  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec) continue;
    switch (spec.role) {
      case 'diningTable':
        if (tableCount < MAX_TABLES_LIMIT) tableCount++;
        break;
      case 'stove': {
        stoveCount++;
        stoveTier = Math.max(stoveTier, spec.tier ?? 1);
        const slots = spec.workSlots ?? 2;
        stoveSlots += slots;
        stoveSpeedWeighted += (spec.speedBonus ?? 1.0) * slots;
        break;
      }
      case 'drinkBar': {
        drinkBarCount++;
        drinkBarTier = Math.max(drinkBarTier, spec.tier ?? 1);
        const slots = spec.workSlots ?? 1;
        drinkBarSlots += slots;
        drinkBarSpeedWeighted += (spec.speedBonus ?? 1.0) * slots;
        break;
      }
      case 'fridge':
        fridgeCount++;
        fridgeCapacityRaw += spec.capacityKg ?? 60;
        break;
      case 'passCounter':
        passCounterCount++;
        break;
      case 'register':
        registerCount++;
        break;
      case 'shippingBin':
        shippingBinCount++;
        break;
      default:
        break;
    }
  }

  return {
    tableCount,
    stoveCount,
    stoveTier,
    stoveSlots,
    stoveSpeedBonus: stoveSlots > 0 ? Number((stoveSpeedWeighted / stoveSlots).toFixed(3)) : 1.0,
    drinkBarCount,
    drinkBarTier,
    drinkBarSlots,
    drinkBarSpeedBonus:
      drinkBarSlots > 0 ? Number((drinkBarSpeedWeighted / drinkBarSlots).toFixed(3)) : 1.0,
    fridgeCount,
    fridgeCapacityKg: Math.min(MAX_FRIDGE_TOTAL_CAPACITY_KG, fridgeCapacityRaw),
    passCounterCount,
    registerCount,
    shippingBinCount,
  };
}

export interface LayoutValidationResult {
  valid: boolean;
  errors: string[];
  grid: ColliderGrid;
  reachableTiles: Set<string>;
  metrics: SpatialRoutingMetrics;
}

/**
 * Validates bounds, zero solid overlaps, and computes BFS reachability from entrance + A* distances.
 * When expectedTableCount is passed (legacy callers), also enforces exact table count match.
 */
export function validateBistroLayout(
  rawLayout: BistroLayoutState,
  expectedTableCount?: number
): LayoutValidationResult {
  const layout = Array.isArray(rawLayout.items)
    ? rawLayout
    : normalizeBistroLayout(rawLayout, expectedTableCount ?? 4);
  const errors: string[] = [];
  const occupiedSolid = new Map<string, string>();

  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec) {
      errors.push(`Vật phẩm không hợp lệ: ${item.assetId}.`);
      continue;
    }
    const { w, d } = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    if (!isInBounds(item.gx, item.gz, w, d)) {
      errors.push(`${spec.name} vượt quá kích thước sàn 14×11.`);
      continue;
    }
    if (spec.walkable) continue;
    const label =
      spec.role === 'diningTable' && item.tableNumber ? `Bàn #${item.tableNumber}` : spec.name;
    for (let dz = 0; dz < d; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const key = `${item.gx + dx},${item.gz + dz}`;
        if (occupiedSolid.has(key)) {
          errors.push(`${label} bị đè lên ${occupiedSolid.get(key)} tại ô (${item.gx + dx}, ${item.gz + dz}).`);
        } else {
          occupiedSolid.set(key, label);
        }
      }
    }
  }

  const placedTables = layout.items.filter(
    (it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningTable'
  );
  if (typeof expectedTableCount === 'number' && placedTables.length !== expectedTableCount) {
    errors.push(`Số bàn trên sơ đồ (${placedTables.length}) phải khớp (${expectedTableCount}).`);
  }

  const grid = buildColliderGrid(layout);

  if (grid.cells[ENTRANCE_TILE.gz][ENTRANCE_TILE.gx] === 'SOLID') {
    errors.push(`Lối vào chính (${ENTRANCE_TILE.gx}, ${ENTRANCE_TILE.gz}) đang bị vật cản chặn.`);
  }

  const reachableTiles = new Set<string>();
  if (grid.cells[ENTRANCE_TILE.gz][ENTRANCE_TILE.gx] !== 'SOLID') {
    const queue: GridCoord[] = [ENTRANCE_TILE];
    reachableTiles.add(`${ENTRANCE_TILE.gx},${ENTRANCE_TILE.gz}`);
    while (queue.length > 0) {
      const c = queue.shift()!;
      const dirs = [
        { dx: 1, dz: 0 },
        { dx: -1, dz: 0 },
        { dx: 0, dz: 1 },
        { dx: 0, dz: -1 },
      ];
      for (const dir of dirs) {
        const nx = c.gx + dir.dx;
        const nz = c.gz + dir.dz;
        if (!isInBounds(nx, nz) || grid.cells[nz][nx] === 'SOLID') continue;
        const k = `${nx},${nz}`;
        if (!reachableTiles.has(k)) {
          reachableTiles.add(k);
          queue.push({ gx: nx, gz: nz });
        }
      }
    }
  }

  // Every placed solid operational appliance/table must be reachable
  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || spec.walkable || spec.role === 'wallPartition' || spec.role === 'decor') continue;
    const label =
      spec.role === 'diningTable' && item.tableNumber ? `Bàn #${item.tableNumber}` : spec.name;
    const tiles = grid.itemInteractTiles[item.uid] ?? [];
    if (tiles.length === 0) {
      errors.push(`${label} bị bao vây kín, không có ô trống xung quanh để đứng.`);
    } else if (!tiles.some((t) => reachableTiles.has(`${t.gx},${t.gz}`))) {
      errors.push(`${label} bị cô lập, không thể đi tới từ cửa vào.`);
    }
  }

  // A* distances across multi-unit interact lists
  const fridgeToStove = findBestPathBetweenInteractLists(
    grid,
    grid.roleInteractTiles.fridge,
    grid.roleInteractTiles.stove
  );
  const fridgeToDrinkBar = findBestPathBetweenInteractLists(
    grid,
    grid.roleInteractTiles.fridge,
    grid.roleInteractTiles.drinkBar
  );
  const stoveToPass = findBestPathBetweenInteractLists(
    grid,
    grid.roleInteractTiles.stove,
    grid.roleInteractTiles.passCounter
  );
  const drinkBarToPass = findBestPathBetweenInteractLists(
    grid,
    grid.roleInteractTiles.drinkBar,
    grid.roleInteractTiles.passCounter
  );

  const passToTableTiles: Record<number, number> = {};
  let sumPassTable = 0;
  let sumEntranceTable = 0;
  let validTables = 0;

  for (const tbl of placedTables) {
    if (typeof tbl.tableNumber !== 'number') continue;
    const tTiles = grid.tableInteractTiles[tbl.tableNumber] ?? [];
    const passRes = findBestPathBetweenInteractLists(grid, grid.roleInteractTiles.passCounter, tTiles);
    const entRes = findBestPathBetweenInteractLists(grid, [ENTRANCE_TILE], tTiles);
    passToTableTiles[tbl.tableNumber] = Number(passRes.distanceTiles.toFixed(2));
    if (passRes.path.length > 0) {
      sumPassTable += passRes.distanceTiles;
      sumEntranceTable += entRes.distanceTiles;
      validTables++;
    }
  }

  const avgPassToTableTiles = validTables > 0 ? Number((sumPassTable / validTables).toFixed(2)) : 6;
  const entranceToAvgTableTiles = validTables > 0 ? Number((sumEntranceTable / validTables).toFixed(2)) : 6;
  const combinedTrip = fridgeToStove.distanceTiles + stoveToPass.distanceTiles + avgPassToTableTiles;

  let flowRating: SpatialRoutingMetrics['flowRating'] = 'Khá tốt';
  if (combinedTrip <= 10.5) flowRating = 'Tối ưu';
  else if (combinedTrip <= 15.0) flowRating = 'Khá tốt';
  else if (combinedTrip <= 20.0) flowRating = 'Xa vừa';
  else flowRating = 'Rộng rãi';

  return {
    valid: errors.length === 0,
    errors,
    grid,
    reachableTiles,
    metrics: {
      fridgeToStoveTiles: Number(fridgeToStove.distanceTiles.toFixed(2)),
      fridgeToDrinkBarTiles: Number(fridgeToDrinkBar.distanceTiles.toFixed(2)),
      stoveToPassTiles: Number(stoveToPass.distanceTiles.toFixed(2)),
      drinkBarToPassTiles: Number(drinkBarToPass.distanceTiles.toFixed(2)),
      passToTableTiles,
      avgPassToTableTiles,
      entranceToAvgTableTiles,
      flowRating,
    },
  };
}

// ---------------------------------------------------------------------------
// Open / Close Readiness Checklist Validator
// ---------------------------------------------------------------------------

export interface ReadinessCheckItem {
  id: string;
  label: string;
  required: boolean;
  passed: boolean;
  detail: string;
  suggestedRole?: BuildAssetRole;
}

export interface RestaurantReadinessReport {
  canOpen: boolean;
  hardMissingCount: number;
  warningCount: number;
  checks: ReadinessCheckItem[];
  capacities: DerivedFacilityCapacities;
  validation: LayoutValidationResult;
}

export function evaluateRestaurantReadiness(
  rawLayout: BistroLayoutState,
  options: {
    activeMenuHasFood?: boolean;
    activeMenuHasDrink?: boolean;
    assignedChefs?: number;
    assignedWaiters?: number;
  } = {}
): RestaurantReadinessReport {
  const layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
  const capacities = deriveFacilityCapacities(layout);
  const validation = validateBistroLayout(layout);
  const reachable = validation.reachableTiles;

  const isRoleReachable = (role: BuildAssetRole): boolean => {
    const tiles = validation.grid.roleInteractTiles[role] ?? [];
    return tiles.some((t) => reachable.has(`${t.gx},${t.gz}`));
  };

  const hasFood = options.activeMenuHasFood ?? true;
  const hasDrink = options.activeMenuHasDrink ?? false;
  const drinkRequired = hasDrink && !hasFood;

  const checks: ReadinessCheckItem[] = [
    {
      id: 'req_stove',
      label: 'Bếp Nấu ăn (≥ 1)',
      required: true,
      passed: capacities.stoveCount >= 1 && isRoleReachable('stove'),
      detail:
        capacities.stoveCount === 0
          ? 'Chưa đặt Bếp nấu nào trên sàn'
          : !isRoleReachable('stove')
            ? 'Bếp đang bị chặn lối đi'
            : `${capacities.stoveCount} bếp (Tier ${capacities.stoveTier} · ${capacities.stoveSlots} slot nấu)`,
      suggestedRole: 'stove',
    },
    {
      id: 'req_fridge',
      label: 'Tủ Lạnh Kho (≥ 1)',
      required: true,
      passed: capacities.fridgeCount >= 1 && isRoleReachable('fridge'),
      detail:
        capacities.fridgeCount === 0
          ? 'Chưa đặt Tủ lạnh nào trên sàn'
          : !isRoleReachable('fridge')
            ? 'Tủ lạnh đang bị chặn lối đi'
            : `${capacities.fridgeCount} tủ (kho lạnh không giới hạn)`,
      suggestedRole: 'fridge',
    },
    {
      id: 'req_pass',
      label: 'Quầy Ra Món Pass (≥ 1)',
      required: true,
      passed: capacities.passCounterCount >= 1 && isRoleReachable('passCounter'),
      detail:
        capacities.passCounterCount === 0
          ? 'Chưa đặt Quầy Ra Món để chuyển đồ ăn'
          : !isRoleReachable('passCounter')
            ? 'Quầy Ra Món đang bị chặn lối'
            : `${capacities.passCounterCount} quầy trung chuyển`,
      suggestedRole: 'passCounter',
    },
    {
      id: 'req_register',
      label: 'Quầy Thanh Toán (≥ 1)',
      required: true,
      passed: capacities.registerCount >= 1 && isRoleReachable('register'),
      detail:
        capacities.registerCount === 0
          ? 'Chưa đặt Quầy Thu Ngân'
          : !isRoleReachable('register')
            ? 'Quầy Thu Ngân đang bị chặn lối'
            : `${capacities.registerCount} quầy thu ngân`,
      suggestedRole: 'register',
    },
    {
      id: 'req_table',
      label: 'Bàn & Ghế ăn (≥ 1)',
      required: true,
      passed: capacities.tableCount >= 1 && isRoleReachable('diningTable'),
      detail:
        capacities.tableCount === 0
          ? 'Chưa đặt Bàn ăn nào cho khách'
          : !isRoleReachable('diningTable')
            ? 'Tất cả bàn ăn đang bị chặn lối từ cửa'
            : `${capacities.tableCount} bàn sẵn sàng đón khách`,
      suggestedRole: 'diningTable',
    },
    {
      id: 'req_paths',
      label: 'Lối đi thông suốt (BFS)',
      required: true,
      passed: validation.valid,
      detail: validation.valid
        ? `Thông thoáng (${validation.metrics.flowRating})`
        : validation.errors[0] ?? 'Có vật thể đè lên nhau hoặc bị cô lập',
    },
    {
      id: 'opt_drink_bar',
      label: drinkRequired ? 'Quầy Pha Chế (Bắt buộc cho Menu nước)' : 'Quầy Pha Chế (Theo Menu)',
      required: drinkRequired,
      passed: !hasDrink || (capacities.drinkBarCount >= 1 && isRoleReachable('drinkBar')),
      detail: !hasDrink
        ? 'Menu không bật món nước'
        : capacities.drinkBarCount === 0
          ? drinkRequired
            ? 'Menu chỉ toàn đồ uống nhưng chưa có Quầy Pha Chế!'
            : 'Chưa đặt Quầy Pha Chế (món nước sẽ tạm ẩn khi khách gọi)'
          : !isRoleReachable('drinkBar')
            ? 'Quầy Pha Chế đang bị chặn lối'
            : `${capacities.drinkBarCount} quầy (Tier ${capacities.drinkBarTier} · ${capacities.drinkBarSlots} slot)`,
      suggestedRole: 'drinkBar',
    },
    {
      id: 'opt_shipping_bin',
      label: 'Thùng Giao Vườn (Tùy chọn)',
      required: false,
      passed: capacities.shippingBinCount >= 1,
      detail:
        capacities.shippingBinCount >= 1
          ? 'Đã kết nối nông sản 0đ từ Vườn'
          : 'Chưa đặt Thùng Giao Vườn (tạm không nhận nông sản từ Vườn)',
      suggestedRole: 'shippingBin',
    },
  ];

  if (typeof options.assignedChefs === 'number' || typeof options.assignedWaiters === 'number') {
    const chefs = options.assignedChefs ?? 1;
    const waiters = options.assignedWaiters ?? 1;
    checks.push({
      id: 'opt_staff',
      label: 'Nhân sự trực ca',
      required: false,
      passed: chefs >= 1 && waiters >= 1,
      detail:
        chefs >= 1 && waiters >= 1
          ? `${chefs} Đầu bếp · ${waiters} Phục vụ đang trực`
          : `Cần ≥1 Đầu bếp và ≥1 Phục vụ trực ca (hiện ${chefs} Bếp, ${waiters} PV)`,
    });
  }

  const hardMissingCount = checks.filter((c) => c.required && !c.passed).length;
  const warningCount = checks.filter((c) => !c.required && !c.passed).length;

  return {
    canOpen: hardMissingCount === 0,
    hardMissingCount,
    warningCount,
    checks,
    capacities,
    validation,
  };
}

// ---------------------------------------------------------------------------
// Cách B: Real A* Pathfinding Travel Time Integration (Synced 2D, 3D, Server)
// ---------------------------------------------------------------------------

export function computeOrderCookTravelSec(
  metrics: SpatialRoutingMetrics,
  station: 'stove' | 'drinkBar',
  chefWorkSpeed = 1
): number {
  const tripTiles =
    station === 'drinkBar'
      ? metrics.fridgeToDrinkBarTiles + metrics.drinkBarToPassTiles
      : metrics.fridgeToStoveTiles + metrics.stoveToPassTiles;
  const effectiveSpeed = BASE_CHEF_WALK_SPEED_TILES_PER_SEC * Math.max(0.6, chefWorkSpeed);
  return Math.max(1.2, Math.min(12.0, Number((tripTiles / effectiveSpeed).toFixed(2))));
}

export function computeOrderServeDurationSec(
  metrics: SpatialRoutingMetrics,
  tableNumber: number,
  waiterWorkSpeed = 1
): number {
  const oneWayTiles = metrics.passToTableTiles[tableNumber] ?? metrics.avgPassToTableTiles;
  const effectiveSpeed = BASE_WAITER_WALK_SPEED_TILES_PER_SEC * Math.max(0.6, waiterWorkSpeed);
  const raw = 1.0 + Math.max(1, oneWayTiles) / effectiveSpeed;
  return Math.max(1.8, Math.min(9.5, Number(raw.toFixed(2))));
}

// ---------------------------------------------------------------------------
// Detailed Anti-Inflation Ambience Economy + Kitchen Smoke Rule
// ---------------------------------------------------------------------------

export interface AmbienceBreakdown {
  score: number; // 0..100 integer
  tierName: 'Mộc Mạc' | 'Ấm Cúng' | 'Tinh Tế' | 'Sang Trọng' | 'Michelin Cozy';
  categories: {
    kitchenEquip: { points: number; cap: number; label: string };
    diningComfort: { points: number; cap: number; label: string };
    surfaces: { points: number; cap: number; label: string };
    lightingMood: { points: number; cap: number; label: string };
    greeneryArt: { points: number; cap: number; label: string };
  };
  tipBonusPct: number; // 0 .. +10%
  patienceDecayScale: number; // 1.00 down to 0.85 (-15% max)
  upkeepPerCycleVnd: number;
  flowPenaltyOrBonus: number;
  smokePenaltyPoints: number;
  decorCount: number;
  diminishingItemsCount: number;
}

const CATEGORY_CAPS: Record<AmbienceCategory, { cap: number; label: string }> = {
  kitchenEquip: { cap: 24, label: 'Thiết bị & Decor Bếp' },
  diningComfort: { cap: 22, label: 'Bàn ghế & Tiện nghi' },
  surfaces: { cap: 20, label: 'Sàn, Gạch & Tường' },
  lightingMood: { cap: 18, label: 'Ánh sáng & Âm thanh' },
  greeneryArt: { cap: 16, label: 'Cây xanh & Nghệ thuật' },
};

const DUPLICATE_DECAY = [1.0, 0.5, 0.2, 0];

export function computeBistroAmbience(
  rawLayout: BistroLayoutState,
  _legacyFacilities?: { tableCount: number; stoveLevel: number; drinkBarLevel: number; fridgeLevel: number },
  metrics?: SpatialRoutingMetrics
): AmbienceBreakdown {
  const layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
  const rawCat: Record<AmbienceCategory, number> = {
    kitchenEquip: 0,
    diningComfort: 0,
    surfaces: 0,
    lightingMood: 0,
    greeneryArt: 0,
  };

  // 1. Surfaces (Dining Floor + Kitchen Tile + Wall Style + custom 1x1 tiles/wallpaper panels)
  const diningSurf = SURFACE_BY_ID[layout.surfaces.diningFloor];
  const kitchenSurf = SURFACE_BY_ID[layout.surfaces.kitchenTile];
  const wallSurf = SURFACE_BY_ID[layout.surfaces.wallStyle];
  rawCat.surfaces +=
    (diningSurf?.ambiencePoints ?? 4) +
    (kitchenSurf?.ambiencePoints ?? 3) +
    (wallSurf?.ambiencePoints ?? 3);

  const customSurfaceUnits = countPlacedSurfaceUnits(layout);
  let customTileBonus = 0;
  for (const [surfId, unitQty] of Object.entries(customSurfaceUnits)) {
    const surf = SURFACE_BY_ID[surfId];
    if (!surf) continue;
    customTileBonus += Math.min(3, Math.ceil((unitQty * surf.ambiencePoints) / 16));
  }
  rawCat.surfaces += Math.min(8, customTileBonus);

  // 2. All placed assets contribute Ambience with strict duplicate decay (100% -> 50% -> 20% -> 0%)
  // Tables have gentler diminishing allowance up to 6 identical tables so scaling seating isn't punished unfairly
  const countByAssetId = new Map<string, number>();
  let diminishingItemsCount = 0;
  let decorCount = 0;

  const stoves: Array<{ cx: number; cz: number }> = [];
  const tables: Array<{ cx: number; cz: number }> = [];
  const blockers: Array<{ cx: number; cz: number }> = [];

  for (const placed of layout.items) {
    const spec = BUILD_ASSET_BY_ID[placed.assetId];
    if (!spec) continue;
    const fp = getRotatedFootprint(spec.width, spec.depth, placed.rotation);
    const center = { cx: placed.gx + fp.w / 2, cz: placed.gz + fp.d / 2 };

    if (spec.role === 'stove') stoves.push(center);
    if (spec.role === 'diningTable') tables.push(center);
    if (spec.blocksKitchenSmoke) blockers.push(center);
    if (spec.role === 'decor' || spec.role === 'wallPartition') decorCount++;

    const seenIdx = countByAssetId.get(placed.assetId) ?? 0;
    countByAssetId.set(placed.assetId, seenIdx + 1);

    let mult = 1;
    if (spec.role === 'diningTable') {
      mult = seenIdx < 6 ? 1 : seenIdx < 10 ? 0.5 : 0.25;
    } else {
      mult = DUPLICATE_DECAY[Math.min(seenIdx, DUPLICATE_DECAY.length - 1)];
      if (seenIdx > 0) diminishingItemsCount++;
    }
    rawCat[spec.category] += spec.ambiencePoints * mult;
  }

  // 3. Kitchen Smoke Rule: stoves placed right next to dining tables without a range_hood or half-wall suffer -3
  let smokePenaltyPoints = 0;
  for (const st of stoves) {
    const nearTable = tables.some((tb) => Math.hypot(tb.cx - st.cx, tb.cz - st.cz) <= 2.1);
    if (nearTable) {
      const hasVentilation = blockers.some((bl) => Math.hypot(bl.cx - st.cx, bl.cz - st.cz) <= 1.8);
      if (!hasVentilation) {
        smokePenaltyPoints += 3;
      }
    }
  }
  smokePenaltyPoints = Math.min(6, smokePenaltyPoints);

  // 4. Layout ergonomics bonus/penalty
  let flowPenaltyOrBonus = 0;
  if (metrics) {
    if (metrics.flowRating === 'Tối ưu') flowPenaltyOrBonus = 3;
    else if (metrics.flowRating === 'Khá tốt') flowPenaltyOrBonus = 1;
    else if (metrics.flowRating === 'Rộng rãi') flowPenaltyOrBonus = -2;
  }
  rawCat.diningComfort = Math.max(0, rawCat.diningComfort + flowPenaltyOrBonus - smokePenaltyPoints);

  const clamped = {
    kitchenEquip: Math.min(CATEGORY_CAPS.kitchenEquip.cap, Math.round(rawCat.kitchenEquip)),
    diningComfort: Math.min(CATEGORY_CAPS.diningComfort.cap, Math.round(rawCat.diningComfort)),
    surfaces: Math.min(CATEGORY_CAPS.surfaces.cap, Math.round(rawCat.surfaces)),
    lightingMood: Math.min(CATEGORY_CAPS.lightingMood.cap, Math.round(rawCat.lightingMood)),
    greeneryArt: Math.min(CATEGORY_CAPS.greeneryArt.cap, Math.round(rawCat.greeneryArt)),
  };

  const score = Math.max(
    0,
    Math.min(
      100,
      clamped.kitchenEquip +
        clamped.diningComfort +
        clamped.surfaces +
        clamped.lightingMood +
        clamped.greeneryArt
    )
  );

  let tierName: AmbienceBreakdown['tierName'] = 'Mộc Mạc';
  if (score >= 85) tierName = 'Michelin Cozy';
  else if (score >= 65) tierName = 'Sang Trọng';
  else if (score >= 45) tierName = 'Tinh Tế';
  else if (score >= 25) tierName = 'Ấm Cúng';

  const tipBonusPct = Number(((score / 100) * 10).toFixed(2));
  const patienceDecayScale = Number((1 - (score / 100) * 0.15).toFixed(3));
  const upkeepPerCycleVnd = Math.max(0, score - 15) * 1500;

  return {
    score,
    tierName,
    categories: {
      kitchenEquip: { points: clamped.kitchenEquip, cap: CATEGORY_CAPS.kitchenEquip.cap, label: CATEGORY_CAPS.kitchenEquip.label },
      diningComfort: { points: clamped.diningComfort, cap: CATEGORY_CAPS.diningComfort.cap, label: CATEGORY_CAPS.diningComfort.label },
      surfaces: { points: clamped.surfaces, cap: CATEGORY_CAPS.surfaces.cap, label: CATEGORY_CAPS.surfaces.label },
      lightingMood: { points: clamped.lightingMood, cap: CATEGORY_CAPS.lightingMood.cap, label: CATEGORY_CAPS.lightingMood.label },
      greeneryArt: { points: clamped.greeneryArt, cap: CATEGORY_CAPS.greeneryArt.cap, label: CATEGORY_CAPS.greeneryArt.label },
    },
    tipBonusPct,
    patienceDecayScale,
    upkeepPerCycleVnd,
    flowPenaltyOrBonus,
    smokePenaltyPoints,
    decorCount,
    diminishingItemsCount,
  };
}

// ---------------------------------------------------------------------------
// Multi-Agent Multi-Unit Bistro Simulator (Shared by 2D & 3D)
// ---------------------------------------------------------------------------

export interface SimStaffMemberInput {
  id: string;
  name: string;
  role: 'CHEF' | 'WAITER' | 'HOST';
  workSpeed: number;
  avatarEmoji?: string;
}

export interface SimOrderInput {
  id: string;
  customerName: string;
  customerMood?: string;
  dishId: string;
  dishName: string;
  station: 'stove' | 'drinkBar';
  tableNumber: number;
  status: 'WAITING_COOK' | 'COOKING' | 'READY_TO_SERVE' | 'EATING' | 'SERVED';
  assignedStaffId?: string | null;
  cookProgressSec: number;
  cookDurationSec: number;
  serveProgressSec?: number;
  serveDurationSec?: number;
}

export type AgentVisualState =
  | 'IDLE'
  | 'TO_FRIDGE'
  | 'TO_STATION'
  | 'COOKING'
  | 'TO_PASS'
  | 'TO_TABLE'
  | 'SERVING'
  | 'ENTERING'
  | 'SEATED'
  | 'LEAVING';

export interface SimulatedAgent {
  id: string;
  kind: 'CHEF' | 'WAITER' | 'HOST' | 'CUSTOMER';
  label: string;
  x: number;
  z: number;
  facingRad: number;
  state: AgentVisualState;
  carryingDishName: string | null;
  assignedOrderId: string | null;
  tableNumber: number | null;
  path: GridCoord[];
  pathCursor: number;
  bobPhase: number;
  seatWorldPos?: WorldPoint | null;
  seatFacingRad?: number;
  leaveElapsedSec?: number;
}

export class BistroAgentSimulator {
  private layout: BistroLayoutState;
  private grid: ColliderGrid;
  private agents = new Map<string, SimulatedAgent>();

  constructor(rawLayout: BistroLayoutState) {
    this.layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
    this.grid = buildColliderGrid(this.layout);
  }

  public setLayout(rawLayout: BistroLayoutState): void {
    this.layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
    this.grid = buildColliderGrid(this.layout);
    for (const agent of this.agents.values()) {
      agent.path = [];
      agent.pathCursor = 0;
      const curGrid = worldToGrid(agent.x, agent.z);
      if (this.grid.cells[curGrid.gz][curGrid.gx] === 'SOLID') {
        const nearest = this.findNearestWalkable(curGrid);
        const wc = gridToWorldCenter(nearest.gx, nearest.gz);
        agent.x = wc.x;
        agent.z = wc.z;
      }
    }
  }

  public getGrid(): ColliderGrid {
    return this.grid;
  }

  public getAgents(): SimulatedAgent[] {
    return Array.from(this.agents.values());
  }

  private findNearestWalkable(origin: GridCoord): GridCoord {
    for (let r = 0; r <= 6; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const gx = origin.gx + dx;
          const gz = origin.gz + dz;
          if (isInBounds(gx, gz) && this.grid.cells[gz][gx] !== 'SOLID') {
            return { gx, gz };
          }
        }
      }
    }
    return ENTRANCE_TILE;
  }

  private pickNearestInteractTile(from: GridCoord, candidates: GridCoord[]): GridCoord | null {
    if (candidates.length === 0) return null;
    let best = candidates[0];
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.gx - from.gx, c.gz - from.gz);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  /** Picks interact tiles for a specific multi-unit instance (distributing multiple chefs across multiple stoves!) */
  private getUnitInteractTiles(role: BuildAssetRole, unitIdx: number): GridCoord[] {
    const units = this.layout.items.filter((it) => BUILD_ASSET_BY_ID[it.assetId]?.role === role);
    if (units.length === 0) return this.grid.roleInteractTiles[role] ?? [];
    const chosen = units[unitIdx % units.length];
    return this.grid.itemInteractTiles[chosen.uid] ?? this.grid.roleInteractTiles[role] ?? [];
  }

  private setTarget(agent: SimulatedAgent, target: GridCoord | null): void {
    if (!target) {
      agent.path = [];
      agent.pathCursor = 0;
      return;
    }
    const start = this.findNearestWalkable(worldToGrid(agent.x, agent.z));
    const currentLast = agent.path[agent.path.length - 1];
    if (currentLast && currentLast.gx === target.gx && currentLast.gz === target.gz && agent.path.length > 0) {
      return;
    }
    const path = findPathAStar(this.grid, start, target);
    agent.path = path;
    agent.pathCursor = path.length > 1 ? 1 : 0;
  }

  public step(
    dt: number,
    staffOnDuty: SimStaffMemberInput[],
    orders: SimOrderInput[]
  ): void {
    const safeDt = Math.min(0.25, Math.max(0.008, dt));
    const activeIds = new Set<string>();

    staffOnDuty.forEach((staff, idx) => {
      const key = `staff:${staff.id}`;
      activeIds.add(key);

      let agent = this.agents.get(key);
      if (!agent) {
        const homeTile = this.getDefaultHomeTile(staff.role, idx);
        const wc = gridToWorldCenter(homeTile.gx, homeTile.gz);
        agent = {
          id: key,
          kind: staff.role,
          label: staff.name,
          x: wc.x,
          z: wc.z,
          facingRad: 0,
          state: 'IDLE',
          carryingDishName: null,
          assignedOrderId: null,
          tableNumber: null,
          path: [],
          pathCursor: 0,
          bobPhase: idx * 1.3,
        };
        this.agents.set(key, agent);
      }

      this.assignStaffTarget(agent, staff, idx, orders);
      const speed =
        (staff.role === 'WAITER' ? BASE_WAITER_WALK_SPEED_TILES_PER_SEC : BASE_CHEF_WALK_SPEED_TILES_PER_SEC) *
        Math.max(0.75, Math.min(1.6, staff.workSpeed));
      this.advanceAgentMovement(agent, safeDt, speed);
    });

    const activeTableOrders = new Map<number, SimOrderInput>();
    for (const o of orders) {
      if (o.status !== 'SERVED' && !activeTableOrders.has(o.tableNumber)) {
        activeTableOrders.set(o.tableNumber, o);
      }
    }

    const entWorld = gridToWorldCenter(ENTRANCE_TILE.gx, ENTRANCE_TILE.gz);

    for (const [tableNum, order] of activeTableOrders.entries()) {
      const custKey = `cust:${order.id}`;
      activeIds.add(custKey);

      let agent = this.agents.get(custKey);
      if (!agent) {
        agent = {
          id: custKey,
          kind: 'CUSTOMER',
          label: order.customerName,
          x: entWorld.x,
          z: entWorld.z,
          facingRad: Math.PI,
          state: 'ENTERING',
          carryingDishName: null,
          assignedOrderId: order.id,
          tableNumber: tableNum,
          path: [],
          pathCursor: 0,
          bobPhase: tableNum * 0.9,
          seatWorldPos: null,
          leaveElapsedSec: 0,
        };
        this.agents.set(custKey, agent);
      }

      agent.assignedOrderId = order.id;
      agent.tableNumber = tableNum;
      agent.leaveElapsedSec = 0;

      const tTiles = this.grid.tableInteractTiles[tableNum] ?? [];
      const curGrid = worldToGrid(agent.x, agent.z);
      const targetTile = this.pickNearestInteractTile(curGrid, tTiles);
      if (targetTile) {
        const wc = gridToWorldCenter(targetTile.gx, targetTile.gz);
        const distToTile = Math.hypot(agent.x - wc.x, agent.z - wc.z);
        const seatThreshold = agent.state === 'SEATED' ? 0.45 : 0.28;
        if (distToTile < seatThreshold) {
          agent.state = 'SEATED';
          agent.path = [];
          agent.pathCursor = 0;
          const seatPose = this.getTableSeatPose(tableNum);
          if (seatPose) {
            agent.seatWorldPos = seatPose.seatPos;
            agent.seatFacingRad = seatPose.facingRad;
            agent.facingRad = seatPose.facingRad;
          } else {
            const tableWorld = this.getTableWorldPos(tableNum);
            if (tableWorld) {
              agent.facingRad = Math.atan2(tableWorld.x - agent.x, tableWorld.z - agent.z);
            }
          }
        } else {
          agent.state = 'ENTERING';
          agent.seatWorldPos = null;
          this.setTarget(agent, targetTile);
        }
      }
      this.advanceAgentMovement(agent, safeDt, 2.2);
    }

    for (const [id, agent] of Array.from(this.agents.entries())) {
      if (activeIds.has(id)) continue;
      if (agent.kind !== 'CUSTOMER') {
        this.agents.delete(id);
        continue;
      }

      agent.state = 'LEAVING';
      agent.seatWorldPos = null;
      agent.assignedOrderId = null;
      agent.leaveElapsedSec = (agent.leaveElapsedSec ?? 0) + safeDt;
      this.setTarget(agent, ENTRANCE_TILE);
      this.advanceAgentMovement(agent, safeDt, 2.35);

      const distToExit = Math.hypot(agent.x - entWorld.x, agent.z - entWorld.z);
      if (distToExit < 0.35 || agent.path.length === 0 || agent.leaveElapsedSec > 14) {
        this.agents.delete(id);
      }
    }

    this.applySeparationSteering(safeDt);
  }

  private getTableSeatPose(tableNumber: number): { seatPos: WorldPoint; facingRad: number } | null {
    const t = this.layout.items.find(
      (it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningTable' && it.tableNumber === tableNumber
    );
    if (!t) return null;
    const spec = BUILD_ASSET_BY_ID[t.assetId];
    const fp = spec ? getRotatedFootprint(spec.width, spec.depth, t.rotation) : { w: 1, d: 1 };
    const tableCenter = gridToWorldCenter(t.gx, t.gz, fp.w, fp.d);
    const yaw = -(t.rotation * Math.PI) / 180;
    const chairOffset = 0.49;
    const seatPos: WorldPoint = {
      x: tableCenter.x + Math.sin(yaw) * chairOffset,
      z: tableCenter.z + Math.cos(yaw) * chairOffset,
    };
    const facingRad = Math.atan2(tableCenter.x - seatPos.x, tableCenter.z - seatPos.z);
    return { seatPos, facingRad };
  }

  private getTableWorldPos(tableNumber: number): WorldPoint | null {
    const t = this.layout.items.find(
      (it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningTable' && it.tableNumber === tableNumber
    );
    if (!t) return null;
    return gridToWorldCenter(t.gx, t.gz);
  }

  private getDefaultHomeTile(role: SimStaffMemberInput['role'], idx: number): GridCoord {
    if (role === 'CHEF') {
      const stoveTiles = this.getUnitInteractTiles('stove', idx);
      if (stoveTiles.length > 0) return stoveTiles[idx % stoveTiles.length];
    }
    if (role === 'HOST') {
      const regTiles = this.grid.roleInteractTiles.register;
      if (regTiles.length > 0) return regTiles[idx % regTiles.length];
    }
    const passTiles = this.grid.roleInteractTiles.passCounter;
    if (passTiles.length > 0) return passTiles[idx % passTiles.length];
    return ENTRANCE_TILE;
  }

  private assignStaffTarget(
    agent: SimulatedAgent,
    staff: SimStaffMemberInput,
    staffIdx: number,
    orders: SimOrderInput[]
  ): void {
    const curGrid = worldToGrid(agent.x, agent.z);

    if (staff.role === 'CHEF') {
      const activeCook =
        orders.find((o) => o.status === 'COOKING' && o.assignedStaffId === staff.id) ??
        orders.find((o) => o.status === 'COOKING');

      if (!activeCook) {
        agent.state = 'IDLE';
        agent.carryingDishName = null;
        agent.assignedOrderId = null;
        const home = this.getDefaultHomeTile('CHEF', staffIdx);
        this.setTarget(agent, home);
        return;
      }

      agent.assignedOrderId = activeCook.id;
      const ratio =
        activeCook.cookDurationSec > 0 ? activeCook.cookProgressSec / activeCook.cookDurationSec : 0.5;

      if (ratio < 0.22) {
        agent.state = 'TO_FRIDGE';
        agent.carryingDishName = null;
        const target = this.pickNearestInteractTile(curGrid, this.grid.roleInteractTiles.fridge);
        this.setTarget(agent, target);
      } else if (ratio < 0.85) {
        const stationRole: BuildAssetRole =
          activeCook.station === 'drinkBar' ? 'drinkBar' : 'stove';
        const stationTiles = this.getUnitInteractTiles(stationRole, staffIdx);
        const target = this.pickNearestInteractTile(curGrid, stationTiles);
        if (target) {
          const wc = gridToWorldCenter(target.gx, target.gz);
          const atStation = Math.hypot(agent.x - wc.x, agent.z - wc.z) < 0.35;
          agent.state = atStation ? 'COOKING' : 'TO_STATION';
          agent.carryingDishName = atStation ? null : activeCook.dishName;
          this.setTarget(agent, target);
        }
      } else {
        agent.state = 'TO_PASS';
        agent.carryingDishName = activeCook.dishName;
        const target = this.pickNearestInteractTile(curGrid, this.grid.roleInteractTiles.passCounter);
        this.setTarget(agent, target);
      }
      return;
    }

    if (staff.role === 'WAITER') {
      const readyOrder =
        orders.find((o) => o.status === 'READY_TO_SERVE' && o.assignedStaffId === staff.id) ??
        orders.find((o) => o.status === 'READY_TO_SERVE');

      if (!readyOrder) {
        agent.state = 'IDLE';
        agent.carryingDishName = null;
        agent.assignedOrderId = null;
        const home = this.getDefaultHomeTile('WAITER', staffIdx);
        this.setTarget(agent, home);
        return;
      }

      agent.assignedOrderId = readyOrder.id;
      agent.tableNumber = readyOrder.tableNumber;
      const serveProg = readyOrder.serveProgressSec ?? 0;
      const serveDur = readyOrder.serveDurationSec ?? 3.5;
      const ratio = serveDur > 0 ? serveProg / serveDur : 0.5;

      if (ratio < 0.25) {
        agent.state = 'TO_PASS';
        agent.carryingDishName = null;
        const target = this.pickNearestInteractTile(curGrid, this.grid.roleInteractTiles.passCounter);
        this.setTarget(agent, target);
      } else {
        const tTiles = this.grid.tableInteractTiles[readyOrder.tableNumber] ?? [];
        const target = this.pickNearestInteractTile(curGrid, tTiles);
        agent.carryingDishName = readyOrder.dishName;
        if (target) {
          const wc = gridToWorldCenter(target.gx, target.gz);
          agent.state = Math.hypot(agent.x - wc.x, agent.z - wc.z) < 0.35 ? 'SERVING' : 'TO_TABLE';
          this.setTarget(agent, target);
        }
      }
      return;
    }

    agent.state = 'IDLE';
    agent.carryingDishName = null;
    const reg = this.pickNearestInteractTile(curGrid, this.grid.roleInteractTiles.register);
    this.setTarget(agent, reg);
  }

  private advanceAgentMovement(agent: SimulatedAgent, dt: number, speedTilesPerSec: number): void {
    if (agent.path.length === 0 || agent.pathCursor >= agent.path.length) {
      return;
    }
    const wp = agent.path[agent.pathCursor];
    const targetWorld = gridToWorldCenter(wp.gx, wp.gz);
    const dx = targetWorld.x - agent.x;
    const dz = targetWorld.z - agent.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.08) {
      agent.x = targetWorld.x;
      agent.z = targetWorld.z;
      agent.pathCursor++;
      return;
    }

    const stepDist = Math.min(dist, speedTilesPerSec * dt);
    agent.x += (dx / dist) * stepDist;
    agent.z += (dz / dist) * stepDist;
    agent.facingRad = Math.atan2(dx, dz);
    agent.bobPhase += dt * speedTilesPerSec * 4.2;
  }

  private applySeparationSteering(dt: number): void {
    const list = Array.from(this.agents.values());
    const minRadius = 0.56;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.state === 'SEATED' || b.state === 'SEATED') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < minRadius) {
          const push = ((minRadius - dist) / minRadius) * 1.4 * dt;
          const nx = dx / dist;
          const nz = dz / dist;
          const tryMove = (ag: SimulatedAgent, px: number, pz: number) => {
            const g = worldToGrid(ag.x + px, ag.z + pz);
            if (this.grid.cells[g.gz][g.gx] !== 'SOLID') {
              ag.x += px;
              ag.z += pz;
            }
          };
          tryMove(a, -nx * push, -nz * push);
          tryMove(b, nx * push, nz * push);
        }
      }
    }
  }
}
