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
export const BISTRO_MAX_GRID_WIDTH = 20;
export const BISTRO_MAX_GRID_HEIGHT = 16;

export interface BistroExpansionTier {
  level: number;
  width: number;
  height: number;
  label: string;
  costVnd: number;
  requiredLevel: number;
}

export const BISTRO_EXPANSION_TIERS: readonly BistroExpansionTier[] = [
  { level: 0, width: 14, height: 11, label: 'Mặt bằng Tiêu chuẩn (14×11)', costVnd: 0, requiredLevel: 1 },
  { level: 1, width: 16, height: 13, label: 'Mở rộng Sảnh I (16×13)', costVnd: 3_500_000, requiredLevel: 3 },
  { level: 2, width: 18, height: 15, label: 'Mở rộng Sảnh II (18×15)', costVnd: 9_000_000, requiredLevel: 8 },
  { level: 3, width: 20, height: 16, label: 'Đại Sảnh Fine-Dining (20×16)', costVnd: 20_000_000, requiredLevel: 15 },
];

export const ENTRANCE_TILE: GridCoord = { gx: 8, gz: 10 };
export const RESALE_REFUND_RATIO = 0.65;
export const MAX_TABLES_LIMIT = 40;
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
  | 'diningChair'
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

export interface DecorAuraEffect {
  radiusTiles: number;
  /** Multiplier on patience decay for nearby dining tables (e.g. 0.85 = -15% decay) */
  patienceDecayMult?: number;
  /** Additive Tip bonus in percentage points for nearby dining tables (e.g. 5 = +5% tip) */
  tipBonusPct?: number;
  label: string;
}

export interface TableDecorAuraBonus {
  patienceDecayMult: number;
  tipBonusPct: number;
  sourceIds: string[];
}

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
  /** Spatial buff applied to dining tables within `radiusTiles` */
  auraEffect?: DecorAuraEffect;
  /** Optional seamless neighbor connection behavior ('table_4way' or 'chair_lateral') */
  connectMode?: 'table_4way' | 'chair_lateral';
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
  /** Expansion tier index (0..3 -> 14x11 .. 20x16). */
  expansionLevel?: number;
  /** Explicit grid width (14..20) synced with expansionLevel. */
  gridWidth?: number;
  /** Explicit grid height (11..16) synced with expansionLevel. */
  gridHeight?: number;
  items: PlacedBuildItem[];
  surfaces: SurfaceSelection;
  /** Per-tile 1x1 custom floor tiles keyed by "${gx},${gz}" -> SurfaceCatalogItem['id'] */
  floorTiles?: Record<string, string>;
  /** Per-edge interior partitions/doors keyed by "h:${gx},${gz}" or "v:${gx},${gz}" -> InteriorWallAssetId */
  walls?: Record<string, string>;
  /** Per-1m wall segment wallpaper panels keyed by "back:${gx}", "left:${gz}", or "edge:${orient}:${gx},${gz}:${side}" -> WallStyleSurfaceId */
  wallPanels?: Record<string, string>;
  /** Optional v1 compatibility views preserved on normalize if callers read them */
  stations?: Record<StationId, PlacedStation>;
  tables?: PlacedTable[];
  decor?: PlacedDecor[];
}

export interface LayoutGridDimensions {
  expansionLevel: number;
  width: number;
  height: number;
  halfW: number;
  halfD: number;
  entranceTile: GridCoord;
}

/** Resolves the floor grid size and entrance coordinate for a given layout (defaults to 14×11). */
export function getLayoutGridSize(layout?: Partial<BistroLayoutState> | null): LayoutGridDimensions {
  const rawLevel = typeof layout?.expansionLevel === 'number' ? Math.floor(layout.expansionLevel) : -1;
  let tier = rawLevel >= 0 && rawLevel < BISTRO_EXPANSION_TIERS.length ? BISTRO_EXPANSION_TIERS[rawLevel] : undefined;
  if (!tier && typeof layout?.gridWidth === 'number' && typeof layout?.gridHeight === 'number') {
    tier =
      BISTRO_EXPANSION_TIERS.find((t) => t.width === layout.gridWidth && t.height === layout.gridHeight) ??
      BISTRO_EXPANSION_TIERS[0];
  }
  const chosen = tier ?? BISTRO_EXPANSION_TIERS[0];
  const width =
    typeof layout?.gridWidth === 'number'
      ? Math.max(BISTRO_GRID_WIDTH, Math.min(BISTRO_MAX_GRID_WIDTH, Math.floor(layout.gridWidth)))
      : chosen.width;
  const height =
    typeof layout?.gridHeight === 'number'
      ? Math.max(BISTRO_GRID_HEIGHT, Math.min(BISTRO_MAX_GRID_HEIGHT, Math.floor(layout.gridHeight)))
      : chosen.height;
  return {
    expansionLevel: chosen.level,
    width,
    height,
    halfW: width / 2,
    halfD: height / 2,
    entranceTile: { gx: Math.min(width - 2, 8), gz: height - 1 },
  };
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
    width: 1,
    depth: 1,
    defaultPos: { gx: 5, gz: 0 },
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
    width: 3,
    depth: 1,
    walkable: false,
    priceVnd: 2_200_000,
    ambiencePoints: 6,
    assetId: 'stove_tier_2',
    description: 'Bếp công nghiệp 3×1m (3 slot bếp / tối đa 3 đầu bếp), mở khóa món Tier 2 & +12% tốc độ nấu.',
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
    width: 4,
    depth: 1,
    walkable: false,
    priceVnd: 5_500_000,
    ambiencePoints: 9,
    assetId: 'stove_tier_3',
    description: 'Bếp Fine-Dining 4×1m (4 slot bếp / tối đa 4 đầu bếp), mở khóa món Tier 3 & +25% tốc độ nấu.',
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
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 480_000,
    ambiencePoints: 3,
    assetId: 'drink_bar_tier_1',
    description: 'Quầy pha chế gọn 1×1m (1 slot pha chế). Cần có khi Menu bật đồ uống.',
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
    description: 'Quầy pha chế 2×1m: mở khóa đồ uống Tier 2, 2 slot pha chế & +12% tốc độ.',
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
    width: 3,
    depth: 1,
    walkable: false,
    priceVnd: 4_200_000,
    ambiencePoints: 8,
    assetId: 'drink_bar_tier_3',
    description: 'Quầy Bar rượu vang 3×1m: mở khóa đồ uống Tier 3, 3 slot pha chế & +25% tốc độ.',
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
    description: 'Quầy thu ngân thanh toán hóa đơn (4 slot Phục vụ trực ca). Bắt buộc để mở cửa quán.',
    maxStackSuggested: 1,
    tier: 1,
    workSlots: 4,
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
    description: 'Quầy thanh toán hiện đại sang trọng tăng điểm Ambience sảnh (4 slot Phục vụ trực ca).',
    maxStackSuggested: 1,
    tier: 2,
    workSlots: 4,
  },

  // 4. Modular 1×1 Dining Tables & Chairs (Connectable Sets vs Standalone Round/Single Units)
  {
    id: 'table_bistro_wood',
    name: 'Bàn Gỗ Vuông Bistro',
    role: 'diningTable',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 420_000,
    ambiencePoints: 2,
    assetId: 'dining_table',
    description: 'Bàn gỗ vuông 1×1m tự nối mặt bàn liền mạch khi đặt cạnh nhau. Cần có ghế hướng vào để đón khách.',
    maxStackSuggested: 24,
    tier: 1,
    connectMode: 'table_4way',
  },
  {
    id: 'table_marble_cafe',
    name: 'Bàn Tròn Đá Cẩm Thạch',
    role: 'diningTable',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 850_000,
    ambiencePoints: 4,
    assetId: 'dining_table_marble',
    description: 'Bàn tròn đá cẩm thạch 1×1m kiểu đơn độc lập sang trọng (+4 Ambience). Đặt ghế bất kỳ cạnh nào hướng vào.',
    maxStackSuggested: 24,
    tier: 2,
  },
  {
    id: 'table_izakaya_booth',
    name: 'Bàn Dài Fine-Dining',
    role: 'diningTable',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 1_250_000,
    ambiencePoints: 5,
    assetId: 'dining_table_booth',
    description: 'Bàn gỗ gụ viền đồng 1×1m tự nối thành bàn tiệc dài hoặc bàn lớn nhiều ô (+5 Ambience).',
    maxStackSuggested: 24,
    tier: 3,
    connectMode: 'table_4way',
  },
  {
    id: 'chair_bistro_wood',
    name: 'Ghế Gỗ Bistro',
    role: 'diningChair',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 130_000,
    ambiencePoints: 1,
    assetId: 'dining_chair_wood',
    description: 'Ghế đơn gỗ 1×1m gọn gàng. Đặt cạnh bàn và xoay mặt ghế hướng thẳng vào bàn ăn.',
    maxStackSuggested: 32,
    tier: 1,
  },
  {
    id: 'chair_cafe_velvet',
    name: 'Ghế Đệm Café',
    role: 'diningChair',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 260_000,
    ambiencePoints: 2,
    assetId: 'dining_chair_velvet',
    description: 'Ghế đơn bọc nỉ xanh cổ vịt 1×1m êm ái (+2 Ambience). Xoay hướng vào bàn ăn để ghép cặp.',
    maxStackSuggested: 32,
    tier: 2,
  },
  {
    id: 'chair_sofa_booth',
    name: 'Ghế Sofa Nối Dài',
    role: 'diningChair',
    tab: 'seating',
    zone: 'dining',
    category: 'diningComfort',
    width: 1,
    depth: 1,
    walkable: false,
    priceVnd: 450_000,
    ambiencePoints: 3,
    assetId: 'dining_chair_sofa',
    description: 'Băng ghế sofa nhung đỏ 1×1m tự nối liền mạch hai bên khi đặt song song cùng hướng.',
    maxStackSuggested: 32,
    tier: 3,
    connectMode: 'chair_lateral',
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
    auraEffect: {
      radiusTiles: 2.5,
      tipBonusPct: 5,
      label: '🏮 +5% Tip bàn kề cạnh (2.5m)',
    },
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
    auraEffect: {
      radiusTiles: 2.5,
      tipBonusPct: 5,
      label: '💡 +5% Tip bàn kề cạnh (2.5m)',
    },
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
    auraEffect: {
      radiusTiles: 2.5,
      patienceDecayMult: 0.85,
      label: '🎧 -15% tụt kiên nhẫn (2.5m)',
    },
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
    auraEffect: {
      radiusTiles: 2.5,
      patienceDecayMult: 0.85,
      label: '⛲ -15% tụt kiên nhẫn (2.5m)',
    },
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

export const BISTRO_EDGE_MARGIN = 0.24;

export type InteriorWallKind = 'solid' | 'half' | 'door' | 'pass_window';

export type InteriorWallAssetId =
  | 'edge_wall_solid'
  | 'edge_wall_half'
  | 'edge_wall_door'
  | 'edge_wall_pass';

export interface WallEdgeSpec {
  id: InteriorWallAssetId;
  kind: InteriorWallKind;
  name: string;
  priceVnd: number;
  ambiencePoints: number;
  blocksMovement: boolean;
  blocksKitchenSmoke: boolean;
  primaryHex: string;
  accentHex: string;
  description: string;
}

export const WALL_EDGE_CATALOG: WallEdgeSpec[] = [
  {
    id: 'edge_wall_solid',
    kind: 'solid',
    name: 'Tường Ngăn Kín (1m)',
    priceVnd: 12_000,
    ambiencePoints: 2,
    blocksMovement: true,
    blocksKitchenSmoke: true,
    primaryHex: '#7b5e47',
    accentHex: '#f5efe6',
    description:
      'Đặt dọc mép ngoài ô 1×1 để chia phòng kín, không tốn ô đi lại. Chắn hoàn toàn mùi bếp và tự động nối góc chữ L/T.',
  },
  {
    id: 'edge_wall_half',
    kind: 'half',
    name: 'Vách Lửng Gỗ/Kính (1m)',
    priceVnd: 10_000,
    ambiencePoints: 2,
    blocksMovement: true,
    blocksKitchenSmoke: true,
    primaryHex: '#8a5a36',
    accentHex: '#cbd5e1',
    description:
      'Vách ngăn lửng hiện đại đặt trên mép ô, vừa phân khu vừa giữ tầm nhìn thoáng cho không gian quán.',
  },
  {
    id: 'edge_wall_door',
    kind: 'door',
    name: 'Khung Cửa Đi (1m)',
    priceVnd: 18_000,
    ambiencePoints: 3,
    blocksMovement: false,
    blocksKitchenSmoke: true,
    primaryHex: '#5e3c23',
    accentHex: '#d97706',
    description:
      'Đặt trên mép tường ngăn để tạo lối đi thông suốt cho nhân viên & khách mà vẫn giảm ám mùi bếp.',
  },
  {
    id: 'edge_wall_pass',
    kind: 'pass_window',
    name: 'Cửa Sổ Ra Món (1m)',
    priceVnd: 22_000,
    ambiencePoints: 4,
    blocksMovement: true,
    blocksKitchenSmoke: true,
    primaryHex: '#6c4a32',
    accentHex: '#facc15',
    description:
      'Đặt giữa khu bếp và Quầy Ra Món (Pass): chặn người đi xuyên nhưng đầu bếp vẫn truyền đĩa qua cửa sổ!',
  },
];

export const WALL_EDGE_BY_ID: Record<string, WallEdgeSpec> = Object.fromEntries(
  WALL_EDGE_CATALOG.map((w) => [w.id, w])
);

export const DEFAULT_TABLE_COORDS: GridCoord[] = [
  { gx: 7, gz: 2 },
  { gx: 10, gz: 2 },
  { gx: 7, gz: 4 },
  { gx: 10, gz: 4 },
  { gx: 7, gz: 6 },
  { gx: 10, gz: 6 },
  { gx: 7, gz: 8 },
  { gx: 10, gz: 8 },
  { gx: 3, gz: 6 },
  { gx: 3, gz: 8 },
  { gx: 0, gz: 7 },
  { gx: 0, gz: 9 },
];

export function defaultChairAssetForTable(tableAssetId: string): string {
  if (tableAssetId === 'table_izakaya_booth') return 'chair_sofa_booth';
  if (tableAssetId === 'table_marble_cafe') return 'chair_cafe_velvet';
  return 'chair_bistro_wood';
}

export interface TableChairPairingResult {
  validTableUids: Set<string>;
  tableToChairs: Map<string, PlacedBuildItem[]>;
  chairToTable: Map<string, PlacedBuildItem>;
  unpairedTableUids: Set<string>;
  unpairedChairUids: Set<string>;
}

/**
 * Resolves valid table-chair pairs: a 1×1 diningChair pairs with the 1×1 diningTable
 * directly in front of its facing direction (+Z rotated) when unobstructed by a wall.
 */
export function resolveDiningTableChairPairs(
  layout: Pick<BistroLayoutState, 'items' | 'walls'>
): TableChairPairingResult {
  const tableByCoord = new Map<string, PlacedBuildItem>();
  const tables: PlacedBuildItem[] = [];
  const chairs: PlacedBuildItem[] = [];

  for (const item of layout.items) {
    const role = BUILD_ASSET_BY_ID[item.assetId]?.role;
    if (role === 'diningTable') {
      tables.push(item);
      tableByCoord.set(`${item.gx},${item.gz}`, item);
    } else if (role === 'diningChair') {
      chairs.push(item);
    }
  }

  const walls = layout.walls ?? {};
  const validTableUids = new Set<string>();
  const tableToChairs = new Map<string, PlacedBuildItem[]>();
  const chairToTable = new Map<string, PlacedBuildItem>();
  const unpairedTableUids = new Set<string>();
  const unpairedChairUids = new Set<string>();

  for (const chair of chairs) {
    const front = getFrontDirection(chair.rotation);
    const tx = chair.gx + front.dx;
    const tz = chair.gz + front.dz;
    const targetTable = tableByCoord.get(`${tx},${tz}`);
    const edgeK = edgeKeyBetweenCoords(chair.gx, chair.gz, tx, tz);
    const wallSpec = edgeK ? WALL_EDGE_BY_ID[walls[edgeK] ?? ''] : undefined;
    if (targetTable && !wallSpec?.blocksMovement) {
      validTableUids.add(targetTable.uid);
      chairToTable.set(chair.uid, targetTable);
      const list = tableToChairs.get(targetTable.uid);
      if (list) list.push(chair);
      else tableToChairs.set(targetTable.uid, [chair]);
    } else {
      unpairedChairUids.add(chair.uid);
    }
  }

  for (const tbl of tables) {
    if (!validTableUids.has(tbl.uid)) {
      unpairedTableUids.add(tbl.uid);
    }
  }

  return {
    validTableUids,
    tableToChairs,
    chairToTable,
    unpairedTableUids,
    unpairedChairUids,
  };
}

/**
 * Computes a 4-bit local-space neighbor mask for connectable furniture:
 *   bit 1 = localBack (-Z), bit 2 = localRight (+X), bit 4 = localFront (+Z), bit 8 = localLeft (-X).
 * - `table_4way` (square/banquet tables): connects across all 4 orthogonal neighbors of same assetId.
 * - `chair_lateral` (sofa bench): connects ONLY left/right (bits 8 & 2) with same assetId & identical rotation.
 * - Standalone round tables & single chairs always return 0.
 */
export function computeFurnitureConnectMask(
  item: PlacedBuildItem,
  layout: Pick<BistroLayoutState, 'items' | 'walls'>
): number {
  const spec = BUILD_ASSET_BY_ID[item.assetId];
  if (!spec?.connectMode) return 0;

  const front = getFrontDirection(item.rotation);
  const walls = layout.walls ?? {};
  const isBlocked = (nx: number, nz: number): boolean => {
    const ek = edgeKeyBetweenCoords(item.gx, item.gz, nx, nz);
    return Boolean(ek && WALL_EDGE_BY_ID[walls[ek] ?? '']?.blocksMovement);
  };

  const neighborAt = (nx: number, nz: number): PlacedBuildItem | undefined =>
    layout.items.find((o) => o.uid !== item.uid && o.gx === nx && o.gz === nz);

  // Local axes mapped to world grid deltas matching Three.js rotation.y = -(rot * PI / 180)
  const localBack = { dx: -front.dx, dz: -front.dz, bit: 1 };
  const localRight = { dx: front.dz, dz: -front.dx, bit: 2 };
  const localFront = { dx: front.dx, dz: front.dz, bit: 4 };
  const localLeft = { dx: -front.dz, dz: front.dx, bit: 8 };

  const dirs =
    spec.connectMode === 'chair_lateral'
      ? [localRight, localLeft]
      : [localBack, localRight, localFront, localLeft];

  let mask = 0;
  for (const d of dirs) {
    const nx = item.gx + d.dx;
    const nz = item.gz + d.dz;
    if (isBlocked(nx, nz)) continue;
    const nb = neighborAt(nx, nz);
    if (!nb || nb.assetId !== item.assetId) continue;
    if (spec.connectMode === 'chair_lateral' && nb.rotation !== item.rotation) continue;
    mask |= d.bit;
  }
  return mask;
}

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
    { uid: 'init_bar_1', assetId: barId, gx: 5, gz: 0, rotation: 0 },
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
    items.push({
      uid: `init_chair_${i + 1}`,
      assetId: 'chair_bistro_wood',
      gx: pos.gx + 1,
      gz: pos.gz,
      rotation: 90,
    });
  }

  return withLegacyViews({
    version: 3,
    expansionLevel: 0,
    gridWidth: BISTRO_GRID_WIDTH,
    gridHeight: BISTRO_GRID_HEIGHT,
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

function assignSequentialTableNumbers(
  items: PlacedBuildItem[],
  walls?: Record<string, string>
): PlacedBuildItem[] {
  const pairs = resolveDiningTableChairPairs({ items, walls });
  let nextNum = 1;
  return items.map((item) => {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (spec?.role !== 'diningTable') return item;
    if (!pairs.validTableUids.has(item.uid) || nextNum > MAX_TABLES_LIMIT) {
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

function normalizeFloorTiles(
  raw?: Record<string, string>,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    const parts = k.split(',');
    if (parts.length !== 2) continue;
    const gx = Number(parts[0]);
    const gz = Number(parts[1]);
    if (!Number.isInteger(gx) || !Number.isInteger(gz)) continue;
    if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridH) continue;
    const surf = SURFACE_BY_ID[v];
    if (!surf || surf.slot === 'wallStyle') continue;
    out[`${gx},${gz}`] = surf.id;
    count++;
  }
  return count > 0 ? out : undefined;
}

export type ParsedWallPanelKey =
  | { kind: 'back'; gx: number }
  | { kind: 'left'; gz: number }
  | { kind: 'edge'; edgeKey: string; orient: 'h' | 'v'; gx: number; gz: number; side: 'n' | 's' | 'w' | 'e' };

export function parseWallEdgeKey(key: string): { orient: 'h' | 'v'; gx: number; gz: number } | null {
  if (typeof key !== 'string' || key.length < 5) return null;
  const colon = key.indexOf(':');
  if (colon !== 1) return null;
  const orient = key[0];
  if (orient !== 'h' && orient !== 'v') return null;
  const parts = key.slice(2).split(',');
  if (parts.length !== 2) return null;
  const gx = Number(parts[0]);
  const gz = Number(parts[1]);
  if (!Number.isInteger(gx) || !Number.isInteger(gz)) return null;
  return { orient, gx, gz };
}

export function isValidInteriorWallEdge(
  key: string,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): boolean {
  const parsed = parseWallEdgeKey(key);
  if (!parsed) return false;
  if (parsed.orient === 'h') {
    return parsed.gx >= 0 && parsed.gx < gridW && parsed.gz >= 1 && parsed.gz < gridH;
  }
  return parsed.gx >= 1 && parsed.gx < gridW && parsed.gz >= 0 && parsed.gz < gridH;
}

export function parseWallPanelKey(
  key: string,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): ParsedWallPanelKey | null {
  if (typeof key !== 'string') return null;
  if (key.startsWith('back:')) {
    const gx = Number(key.slice(5));
    if (!Number.isInteger(gx) || gx < 0 || gx >= gridW) return null;
    return { kind: 'back', gx };
  }
  if (key.startsWith('left:')) {
    const gz = Number(key.slice(5));
    if (!Number.isInteger(gz) || gz < 0 || gz >= gridH) return null;
    return { kind: 'left', gz };
  }
  if (key.startsWith('edge:')) {
    const rest = key.slice(5);
    const lastColon = rest.lastIndexOf(':');
    if (lastColon <= 0) return null;
    const edgeKey = rest.slice(0, lastColon);
    const side = rest.slice(lastColon + 1);
    const parsed = parseWallEdgeKey(edgeKey);
    if (!parsed || !isValidInteriorWallEdge(edgeKey, gridW, gridH)) return null;
    if (parsed.orient === 'h' && (side === 'n' || side === 's')) {
      return { kind: 'edge', edgeKey, orient: 'h', gx: parsed.gx, gz: parsed.gz, side };
    }
    if (parsed.orient === 'v' && (side === 'w' || side === 'e')) {
      return { kind: 'edge', edgeKey, orient: 'v', gx: parsed.gx, gz: parsed.gz, side };
    }
  }
  return null;
}

function normalizeWallPanels(
  raw?: Record<string, string>,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    const surf = SURFACE_BY_ID[v];
    if (!surf || surf.slot !== 'wallStyle') continue;
    const parsed = parseWallPanelKey(k, gridW, gridH);
    if (!parsed) continue;
    if (parsed.kind === 'back') out[`back:${parsed.gx}`] = surf.id;
    else if (parsed.kind === 'left') out[`left:${parsed.gz}`] = surf.id;
    else out[`edge:${parsed.edgeKey}:${parsed.side}`] = surf.id;
    count++;
  }
  return count > 0 ? out : undefined;
}

function normalizeWallEdges(
  raw?: Record<string, string>,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    const spec = WALL_EDGE_BY_ID[v];
    if (!spec) continue;
    const parsed = parseWallEdgeKey(k);
    if (!parsed || !isValidInteriorWallEdge(`${parsed.orient}:${parsed.gx},${parsed.gz}`, gridW, gridH)) continue;
    out[`${parsed.orient}:${parsed.gx},${parsed.gz}`] = spec.id;
    count++;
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

export function countPlacedWallUnits(layout: BistroLayoutState): Record<string, number> {
  const counts: Record<string, number> = {};
  if (layout.walls) {
    for (const id of Object.values(layout.walls)) {
      if (WALL_EDGE_BY_ID[id]) counts[id] = (counts[id] ?? 0) + 1;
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

  const dims = getLayoutGridSize(rawLayout);
  const floorTiles = normalizeFloorTiles(rawLayout.floorTiles, dims.width, dims.height);
  const wallPanels = normalizeWallPanels(rawLayout.wallPanels, dims.width, dims.height);
  const walls = normalizeWallEdges(rawLayout.walls, dims.width, dims.height);

  // Case A: Unified v2 layout with `items[]`
  if (Array.isArray(rawLayout.items)) {
    const cleanItems: PlacedBuildItem[] = [];
    const seenUids = new Set<string>();
    const occupiedSolidCells = new Set<string>();

    // First collect all non-diningTable items (clamp legacy tables out if they overlap once upgraded to 2x1/2x2)
    const candidateTables: PlacedBuildItem[] = [];
    rawLayout.items.forEach((it, idx) => {
      if (!it || typeof it.assetId !== 'string' || !BUILD_ASSET_BY_ID[it.assetId]) return;
      if (!Number.isFinite(it.gx) || !Number.isFinite(it.gz)) return;
      const spec = BUILD_ASSET_BY_ID[it.assetId]!;
      let uid = typeof it.uid === 'string' && it.uid.length > 0 ? it.uid : `${it.assetId}_${idx}`;
      if (seenUids.has(uid)) uid = `${uid}_${idx}`;
      seenUids.add(uid);
      const item: PlacedBuildItem = {
        uid,
        assetId: it.assetId,
        gx: Math.floor(it.gx),
        gz: Math.floor(it.gz),
        rotation: normalizeRotation(it.rotation),
        tableNumber: typeof it.tableNumber === 'number' ? Math.floor(it.tableNumber) : undefined,
      };
      if (spec.role === 'diningTable') {
        candidateTables.push(item);
      } else {
        cleanItems.push(item);
        if (!spec.walkable) {
          const fp = getRotatedFootprint(spec.width, spec.depth, item.rotation);
          for (let dz = 0; dz < fp.d; dz++) {
            for (let dx = 0; dx < fp.w; dx++) {
              occupiedSolidCells.add(`${item.gx + dx},${item.gz + dz}`);
            }
          }
        }
      }
    });

    // Keep dining tables that fit cleanly within current bounds & don't overlap
    let hasChair = cleanItems.some((it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningChair');
    const placedTables: PlacedBuildItem[] = [];
    for (const tbl of candidateTables) {
      const spec = BUILD_ASSET_BY_ID[tbl.assetId]!;
      const fp = getRotatedFootprint(spec.width, spec.depth, tbl.rotation);
      let canFit = isInBounds(tbl.gx, tbl.gz, fp.w, fp.d, dims.width, dims.height);
      if (canFit) {
        for (let dz = 0; dz < fp.d && canFit; dz++) {
          for (let dx = 0; dx < fp.w; dx++) {
            if (occupiedSolidCells.has(`${tbl.gx + dx},${tbl.gz + dz}`)) {
              canFit = false;
              break;
            }
          }
        }
      }
      if (!canFit) continue;
      for (let dz = 0; dz < fp.d; dz++) {
        for (let dx = 0; dx < fp.w; dx++) {
          occupiedSolidCells.add(`${tbl.gx + dx},${tbl.gz + dz}`);
        }
      }
      cleanItems.push(tbl);
      placedTables.push(tbl);
    }

    // Legacy v1/v2 -> v3 migration: auto-pair tables with facing 1×1 chairs when upgrading old saves
    if (rawLayout.version !== 3 && !hasChair && placedTables.length > 0) {
      const ent = dims.entranceTile;
      const chairDirs: Array<{ dx: number; dz: number; rot: GridRotation }> = [
        { dx: 1, dz: 0, rot: 90 },   // East of table, facing -X (West) into table
        { dx: 0, dz: 1, rot: 180 },  // South of table, facing -Z (North) into table
        { dx: -1, dz: 0, rot: 270 }, // West of table, facing +X (East) into table
        { dx: 0, dz: -1, rot: 0 },   // North of table, facing +Z (South) into table
      ];
      for (let idx = 0; idx < placedTables.length; idx++) {
        const tbl = placedTables[idx];
        const chairAssetId = defaultChairAssetForTable(tbl.assetId);
        for (const cd of chairDirs) {
          const cgx = tbl.gx + cd.dx;
          const cgz = tbl.gz + cd.dz;
          if (!isInBounds(cgx, cgz, 1, 1, dims.width, dims.height)) continue;
          if (cgx === ent.gx && cgz === ent.gz) continue;
          if (occupiedSolidCells.has(`${cgx},${cgz}`)) continue;
          const ek = edgeKeyBetweenCoords(tbl.gx, tbl.gz, cgx, cgz);
          if (ek && WALL_EDGE_BY_ID[walls?.[ek] ?? '']?.blocksMovement) continue;
          occupiedSolidCells.add(`${cgx},${cgz}`);
          cleanItems.push({
            uid: `mig_chair_${idx + 1}_${tbl.uid}`,
            assetId: chairAssetId,
            gx: cgx,
            gz: cgz,
            rotation: cd.rot,
          });
          hasChair = true;
          break;
        }
      }
    }

    const numbered = assignSequentialTableNumbers(cleanItems, walls);
    return withLegacyViews({
      version: 3,
      expansionLevel: dims.expansionLevel,
      gridWidth: dims.width,
      gridHeight: dims.height,
      items: numbered,
      surfaces: normalizeSurfaces(rawLayout.surfaces),
      ...(floorTiles ? { floorTiles } : {}),
      ...(wallPanels ? { wallPanels } : {}),
      ...(walls ? { walls } : {}),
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
  // Ensure legacy drinkBar migrated from gx=3 doesn't collide with wider T2/T3 stove at gx=0
  const migStove = items.find((it) => it.uid === 'mig_stove_1');
  const migBar = items.find((it) => it.uid === 'mig_drinkBar_1');
  if (migStove && migBar) {
    const sSpec = BUILD_ASSET_BY_ID[migStove.assetId];
    const bSpec = BUILD_ASSET_BY_ID[migBar.assetId];
    const sFp = sSpec ? getRotatedFootprint(sSpec.width, sSpec.depth, migStove.rotation) : { w: 2, d: 1 };
    const bFp = bSpec ? getRotatedFootprint(bSpec.width, bSpec.depth, migBar.rotation) : { w: 1, d: 1 };
    const overlapsStove =
      migBar.gx < migStove.gx + sFp.w &&
      migBar.gx + bFp.w > migStove.gx &&
      migBar.gz < migStove.gz + sFp.d &&
      migBar.gz + bFp.d > migStove.gz;
    if (overlapsStove) {
      migBar.gx = Math.min(BISTRO_GRID_WIDTH - bFp.w, migStove.gx + sFp.w + 1);
    }
  }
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
    items.push({
      uid: `mig_chair_${i}`,
      assetId: 'chair_bistro_wood',
      gx: Math.min(BISTRO_GRID_WIDTH - 1, pos.gx + 1),
      gz: pos.gz,
      rotation: 90,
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
    version: 3,
    expansionLevel: 0,
    gridWidth: BISTRO_GRID_WIDTH,
    gridHeight: BISTRO_GRID_HEIGHT,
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
  for (const [wallId, qty] of Object.entries(countPlacedWallUnits(layout))) {
    placed[wallId] = (placed[wallId] ?? 0) + qty;
  }
  if (legacyOwnedDecor) {
    for (const [id, qty] of Object.entries(legacyOwnedDecor)) {
      if (!BUILD_ASSET_BY_ID[id]) continue;
      placed[id] = Math.max(placed[id] ?? 0, Math.max(0, Math.floor(qty)));
    }
  }
  return placed;
}

export interface BuildCommitLineItem {
  id: string;
  name: string;
  kind: 'buy' | 'sell' | 'expand';
  qty: number;
  unitVnd: number;
  totalVnd: number;
}

export interface BuildCommitPlanInput {
  baselineOwnedAssets: Record<string, number>;
  draftLayout: BistroLayoutState;
  pendingSales?: Record<string, number>;
  currentExpansionLevel: number;
  targetExpansionLevel?: number;
  currentBalanceVnd: number;
  playerLevel?: number;
}

export interface BuildCommitPlan {
  placedById: Record<string, number>;
  toBuyById: Record<string, number>;
  toSellById: Record<string, number>;
  warehouseAvailableById: Record<string, number>;
  buyCostVnd: number;
  sellRefundVnd: number;
  expansionCostVnd: number;
  netDeltaVnd: number;
  projectedBalanceVnd: number;
  expansionSteps: BistroExpansionTier[];
  lineItems: BuildCommitLineItem[];
  errors: string[];
}

function lookupCatalogPriceAndName(id: string): { name: string; priceVnd: number } | null {
  const asset = BUILD_ASSET_BY_ID[id];
  if (asset) return { name: asset.name, priceVnd: asset.priceVnd };
  const surf = SURFACE_BY_ID[id];
  if (surf) return { name: surf.name, priceVnd: surf.priceVnd };
  const wall = WALL_EDGE_BY_ID[id];
  if (wall) return { name: wall.name, priceVnd: wall.priceVnd };
  return null;
}

/**
 * Pure diff & cost calculator shared identically between 3D Build Mode HUD and Server Commit validation.
 * Counts placed furniture, 1x1 floor tiles, 1m wall panels, and wall edges against baseline inventory
 * plus any staged 65% resales and floor expansions.
 */
export function computeBuildCommitPlan(input: BuildCommitPlanInput): BuildCommitPlan {
  const errors: string[] = [];
  const placedById: Record<string, number> = {};

  for (const it of input.draftLayout.items) {
    placedById[it.assetId] = (placedById[it.assetId] ?? 0) + 1;
  }
  for (const [surfId, qty] of Object.entries(countPlacedSurfaceUnits(input.draftLayout))) {
    placedById[surfId] = (placedById[surfId] ?? 0) + qty;
  }
  for (const [wallId, qty] of Object.entries(countPlacedWallUnits(input.draftLayout))) {
    placedById[wallId] = (placedById[wallId] ?? 0) + qty;
  }

  const toBuyById: Record<string, number> = {};
  const toSellById: Record<string, number> = {};
  const warehouseAvailableById: Record<string, number> = {};
  const lineItems: BuildCommitLineItem[] = [];

  let buyCostVnd = 0;
  let sellRefundVnd = 0;
  let expansionCostVnd = 0;

  for (const [id, placed] of Object.entries(placedById)) {
    const entry = lookupCatalogPriceAndName(id);
    if (!entry) {
      errors.push(`Vật phẩm không tồn tại trong danh mục: ${id}.`);
      continue;
    }
    const owned = Math.max(0, Math.floor(input.baselineOwnedAssets[id] ?? 0));
    const needBuy = Math.max(0, placed - owned);
    if (needBuy > 0) {
      toBuyById[id] = needBuy;
      const totalVnd = needBuy * entry.priceVnd;
      buyCostVnd += totalVnd;
      lineItems.push({
        id,
        name: entry.name,
        kind: 'buy',
        qty: needBuy,
        unitVnd: entry.priceVnd,
        totalVnd,
      });
    }
  }

  if (input.pendingSales) {
    for (const [id, rawQty] of Object.entries(input.pendingSales)) {
      const qty = Math.floor(Number(rawQty) || 0);
      if (qty <= 0) continue;
      const entry = lookupCatalogPriceAndName(id);
      if (!entry) {
        errors.push(`Không thể bán vật phẩm không tồn tại: ${id}.`);
        continue;
      }
      const owned = Math.max(0, Math.floor(input.baselineOwnedAssets[id] ?? 0));
      const placed = placedById[id] ?? 0;
      const maxSellable = Math.max(0, owned - placed);
      const validQty = Math.min(qty, maxSellable);
      if (qty > maxSellable) {
        errors.push(`Không thể bán ${qty} ${entry.name} (chỉ dư ${maxSellable} trong kho).`);
      }
      if (validQty > 0) {
        toSellById[id] = validQty;
        const unitRefund = Math.round(entry.priceVnd * RESALE_REFUND_RATIO);
        const totalRefund = validQty * unitRefund;
        sellRefundVnd += totalRefund;
        lineItems.push({
          id,
          name: entry.name,
          kind: 'sell',
          qty: validQty,
          unitVnd: unitRefund,
          totalVnd: totalRefund,
        });
      }
    }
  }

  const allKeys = new Set<string>([
    ...Object.keys(input.baselineOwnedAssets),
    ...Object.keys(placedById),
  ]);
  for (const id of allKeys) {
    const owned = Math.max(0, Math.floor(input.baselineOwnedAssets[id] ?? 0));
    const placed = placedById[id] ?? 0;
    const sold = toSellById[id] ?? 0;
    warehouseAvailableById[id] = Math.max(0, owned - placed - sold);
  }

  const curExp = Math.max(0, Math.floor(input.currentExpansionLevel));
  const tgtExp =
    typeof input.targetExpansionLevel === 'number'
      ? Math.floor(input.targetExpansionLevel)
      : curExp;
  const expansionSteps: BistroExpansionTier[] = [];

  if (tgtExp < curExp || tgtExp >= BISTRO_EXPANSION_TIERS.length) {
    errors.push('Cấp độ mở rộng mặt bằng không hợp lệ.');
  } else if (tgtExp > curExp) {
    for (let lvl = curExp + 1; lvl <= tgtExp; lvl++) {
      const tier = BISTRO_EXPANSION_TIERS[lvl];
      if (!tier) continue;
      if (typeof input.playerLevel === 'number' && input.playerLevel < tier.requiredLevel) {
        errors.push(`Cần Bistro Lv.${tier.requiredLevel} để mở rộng ${tier.label}.`);
      }
      expansionCostVnd += tier.costVnd;
      expansionSteps.push(tier);
      lineItems.push({
        id: `expand_tier_${tier.level}`,
        name: tier.label,
        kind: 'expand',
        qty: 1,
        unitVnd: tier.costVnd,
        totalVnd: tier.costVnd,
      });
    }
  }

  const netDeltaVnd = sellRefundVnd - buyCostVnd - expansionCostVnd;
  const projectedBalanceVnd = input.currentBalanceVnd + netDeltaVnd;
  if (projectedBalanceVnd < 0) {
    errors.push(
      `Thiếu ${Math.abs(projectedBalanceVnd).toLocaleString('en-US')} đ để hoàn tất xây dựng.`
    );
  }

  return {
    placedById,
    toBuyById,
    toSellById,
    warehouseAvailableById,
    buyCostVnd,
    sellRefundVnd,
    expansionCostVnd,
    netDeltaVnd,
    projectedBalanceVnd,
    expansionSteps,
    lineItems,
    errors,
  };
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

export function gridToWorldCenter(
  gx: number,
  gz: number,
  w = 1,
  d = 1,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): WorldPoint {
  return {
    x: gx + w / 2 - gridW / 2,
    z: gz + d / 2 - gridH / 2,
  };
}

export function worldToGrid(
  x: number,
  z: number,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): GridCoord {
  return {
    gx: Math.max(0, Math.min(gridW - 1, Math.floor(x + gridW / 2))),
    gz: Math.max(0, Math.min(gridH - 1, Math.floor(z + gridH / 2))),
  };
}

export function isInBounds(
  gx: number,
  gz: number,
  w = 1,
  d = 1,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): boolean {
  return gx >= 0 && gz >= 0 && gx + w <= gridW && gz + d <= gridH;
}

export interface DiningTableAnchors {
  seatWorldPos: WorldPoint;
  seatFacingRad: number;
  dishLocalOffset: [number, number, number];
}

/**
 * Resolves exact local dish center and customer chair seat position for 1×1 modular tables.
 * Uses the paired diningChair's grid center when provided so customers sit squarely on the chair facing the table.
 */
export function getDiningTableAnchors(
  assetId: string,
  gx: number,
  gz: number,
  rotation: GridRotation,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT,
  pairedChair?: Pick<PlacedBuildItem, 'gx' | 'gz' | 'rotation'> | null
): DiningTableAnchors {
  const spec = BUILD_ASSET_BY_ID[assetId];
  const fp = spec ? getRotatedFootprint(spec.width, spec.depth, rotation) : { w: 1, d: 1 };
  const center = gridToWorldCenter(gx, gz, fp.w, fp.d, gridW, gridH);
  const dishY = assetId === 'table_izakaya_booth' ? 0.78 : 0.77;

  if (pairedChair) {
    const seatWorldPos = gridToWorldCenter(pairedChair.gx, pairedChair.gz, 1, 1, gridW, gridH);
    const seatFacingRad = Math.atan2(center.x - seatWorldPos.x, center.z - seatWorldPos.z);
    return {
      seatWorldPos,
      seatFacingRad,
      dishLocalOffset: [0, dishY, 0],
    };
  }

  const front = getFrontDirection(rotation);
  const seatWorldPos: WorldPoint = {
    x: center.x + front.dx * 0.85,
    z: center.z + front.dz * 0.85,
  };
  const seatFacingRad = Math.atan2(center.x - seatWorldPos.x, center.z - seatWorldPos.z);
  return {
    seatWorldPos,
    seatFacingRad,
    dishLocalOffset: [0, dishY, 0],
  };
}

export type SubCellZone = 'center' | 'north' | 'south' | 'west' | 'east';

export interface SubCellHit {
  gx: number;
  gz: number;
  zone: SubCellZone;
  /** Canonical interior wall edge key ("h:gx,gz" or "v:gx,gz"), or null when in center or outer boundary. */
  edgeKey: string | null;
}

/**
 * Classifies a world XZ hit into a tile's Center zone vs its 4 diagonal mitered Edge bands
 * (matching the 1-center + 4-outer-edge grid model).
 */
export function hitPointToSubCell(
  x: number,
  z: number,
  edgeMargin = BISTRO_EDGE_MARGIN,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): SubCellHit {
  const { gx, gz } = worldToGrid(x, z, gridW, gridH);
  const u = Math.max(0, Math.min(0.999999, x + gridW / 2 - gx));
  const v = Math.max(0, Math.min(0.999999, z + gridH / 2 - gz));

  if (u >= edgeMargin && u <= 1 - edgeMargin && v >= edgeMargin && v <= 1 - edgeMargin) {
    return { gx, gz, zone: 'center', edgeKey: null };
  }

  const du = u - 0.5;
  const dv = v - 0.5;
  let zone: SubCellZone;
  let candidate: string;
  if (Math.abs(dv) >= Math.abs(du)) {
    if (dv < 0) {
      zone = 'north';
      candidate = `h:${gx},${gz}`;
    } else {
      zone = 'south';
      candidate = `h:${gx},${gz + 1}`;
    }
  } else if (du < 0) {
    zone = 'west';
    candidate = `v:${gx},${gz}`;
  } else {
    zone = 'east';
    candidate = `v:${gx + 1},${gz}`;
  }

  return {
    gx,
    gz,
    zone,
    edgeKey: isValidInteriorWallEdge(candidate, gridW, gridH) ? candidate : null,
  };
}

export function wallEdgeToWorldCenter(
  edgeKey: string,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): { x: number; z: number; orient: 'h' | 'v'; gx: number; gz: number } | null {
  const parsed = parseWallEdgeKey(edgeKey);
  if (!parsed) return null;
  if (parsed.orient === 'h') {
    return {
      orient: 'h',
      gx: parsed.gx,
      gz: parsed.gz,
      x: parsed.gx + 0.5 - gridW / 2,
      z: parsed.gz - gridH / 2,
    };
  }
  return {
    orient: 'v',
    gx: parsed.gx,
    gz: parsed.gz,
    x: parsed.gx - gridW / 2,
    z: parsed.gz + 0.5 - gridH / 2,
  };
}

export function edgeKeyBetweenCoords(ax: number, az: number, bx: number, bz: number): string | null {
  const dx = bx - ax;
  const dz = bz - az;
  if (Math.abs(dx) + Math.abs(dz) !== 1) return null;
  if (dx === 1) return `v:${bx},${az}`;
  if (dx === -1) return `v:${ax},${az}`;
  if (dz === 1) return `h:${ax},${bz}`;
  return `h:${ax},${az}`;
}

export function hasBlockingWallBetween(
  blockedEdges: ReadonlySet<string> | undefined,
  ax: number,
  az: number,
  bx: number,
  bz: number
): boolean {
  if (!blockedEdges || blockedEdges.size === 0) return false;
  const dx = bx - ax;
  const dz = bz - az;
  if (dx === 0 && dz === 0) return false;
  if (Math.abs(dx) + Math.abs(dz) === 1) {
    const k = edgeKeyBetweenCoords(ax, az, bx, bz);
    return k !== null && blockedEdges.has(k);
  }
  if (Math.abs(dx) === 1 && Math.abs(dz) === 1) {
    const k1 = edgeKeyBetweenCoords(ax, az, bx, az);
    const k2 = edgeKeyBetweenCoords(ax, az, ax, bz);
    const k3 = edgeKeyBetweenCoords(bx, az, bx, bz);
    const k4 = edgeKeyBetweenCoords(ax, bz, bx, bz);
    return (
      (k1 !== null && blockedEdges.has(k1)) ||
      (k2 !== null && blockedEdges.has(k2)) ||
      (k3 !== null && blockedEdges.has(k3)) ||
      (k4 !== null && blockedEdges.has(k4))
    );
  }
  return false;
}

export const CONNECT_BIT_N = 1;
export const CONNECT_BIT_E = 2;
export const CONNECT_BIT_S = 4;
export const CONNECT_BIT_W = 8;

/**
 * 4-bit N/E/S/W connected-texture mask (`0..15`) for tile `(gx, gz)`.
 * A neighbor bit is set when it carries the identical surface ID AND no edge wall splits them.
 */
export function computeFloorConnectedMask(
  gx: number,
  gz: number,
  surfaceId: string,
  getTileSurface: (x: number, z: number) => string | null,
  blockedEdges?: ReadonlySet<string>,
  gridW = BISTRO_GRID_WIDTH,
  gridH = BISTRO_GRID_HEIGHT
): number {
  let mask = 0;
  if (gz > 0 && getTileSurface(gx, gz - 1) === surfaceId && !blockedEdges?.has(`h:${gx},${gz}`)) {
    mask |= CONNECT_BIT_N;
  }
  if (
    gx + 1 < gridW &&
    getTileSurface(gx + 1, gz) === surfaceId &&
    !blockedEdges?.has(`v:${gx + 1},${gz}`)
  ) {
    mask |= CONNECT_BIT_E;
  }
  if (
    gz + 1 < gridH &&
    getTileSurface(gx, gz + 1) === surfaceId &&
    !blockedEdges?.has(`h:${gx},${gz + 1}`)
  ) {
    mask |= CONNECT_BIT_S;
  }
  if (gx > 0 && getTileSurface(gx - 1, gz) === surfaceId && !blockedEdges?.has(`v:${gx},${gz}`)) {
    mask |= CONNECT_BIT_W;
  }
  return mask;
}

// ---------------------------------------------------------------------------
// Multi-Unit Collider Grid & Derived Capabilities
// ---------------------------------------------------------------------------

export interface InteractTileSpec {
  gx: number;
  gz: number;
  kind: 'front' | 'passPickup' | 'passDrop' | 'perimeter';
  facingRad: number;
  /** Adjacent footprint tile of the station/table touching this slot. */
  fromGx?: number;
  fromGz?: number;
}

/**
 * Returns the unit grid direction of an item's local +Z ("front") edge after rotation.
 * Matches Three.js `rotation.y = -(rotation * Math.PI) / 180`.
 */
export function getFrontDirection(rotation: GridRotation): { dx: number; dz: number } {
  if (rotation === 90) return { dx: -1, dz: 0 };
  if (rotation === 180) return { dx: 0, dz: -1 };
  if (rotation === 270) return { dx: 1, dz: 0 };
  return { dx: 0, dz: 1 };
}

function getEdgeCoordsForDir(
  gx: number,
  gz: number,
  w: number,
  d: number,
  dir: { dx: number; dz: number }
): Array<{ gx: number; gz: number; fromGx: number; fromGz: number }> {
  const out: Array<{ gx: number; gz: number; fromGx: number; fromGz: number }> = [];
  if (dir.dz === 1) {
    for (let dx = 0; dx < w; dx++) out.push({ gx: gx + dx, gz: gz + d, fromGx: gx + dx, fromGz: gz + d - 1 });
  } else if (dir.dz === -1) {
    for (let dx = 0; dx < w; dx++) out.push({ gx: gx + dx, gz: gz - 1, fromGx: gx + dx, fromGz: gz });
  } else if (dir.dx === 1) {
    for (let dz = 0; dz < d; dz++) out.push({ gx: gx + w, gz: gz + dz, fromGx: gx + w - 1, fromGz: gz + dz });
  } else {
    for (let dz = 0; dz < d; dz++) out.push({ gx: gx - 1, gz: gz + dz, fromGx: gx, fromGz: gz + dz });
  }
  return out;
}

/**
 * Computes the expected standing/interaction slots (centered on each adjacent 1x1 tile)
 * for a placed item or ghost preview based on its role, rotated footprint, and facing.
 * - `stove`, `drinkBar`, `fridge`, `shippingBin`, `register`: front face only (`+Z` rotated).
 * - `passCounter`: front face (`passPickup` for waiters) + back face (`passDrop` for chefs).
 * - `diningTable`: front seat first + open perimeter sides for waiters/cleaners.
 */
export function getExpectedInteractSlotsForItem(
  role: BuildAssetRole,
  gx: number,
  gz: number,
  w: number,
  d: number,
  rotation: GridRotation
): InteractTileSpec[] {
  const front = getFrontDirection(rotation);
  const faceFrontInward = Math.atan2(-front.dx, -front.dz);
  const back = { dx: -front.dx, dz: -front.dz };
  const faceBackInward = Math.atan2(front.dx, front.dz);

  if (
    role === 'stove' ||
    role === 'drinkBar' ||
    role === 'fridge' ||
    role === 'shippingBin' ||
    role === 'register'
  ) {
    return getEdgeCoordsForDir(gx, gz, w, d, front).map((c) => ({
      gx: c.gx,
      gz: c.gz,
      fromGx: c.fromGx,
      fromGz: c.fromGz,
      kind: 'front',
      facingRad: faceFrontInward,
    }));
  }

  if (role === 'passCounter') {
    const pickup = getEdgeCoordsForDir(gx, gz, w, d, front).map((c) => ({
      gx: c.gx,
      gz: c.gz,
      fromGx: c.fromGx,
      fromGz: c.fromGz,
      kind: 'passPickup' as const,
      facingRad: faceFrontInward,
    }));
    const drop = getEdgeCoordsForDir(gx, gz, w, d, back).map((c) => ({
      gx: c.gx,
      gz: c.gz,
      fromGx: c.fromGx,
      fromGz: c.fromGz,
      kind: 'passDrop' as const,
      facingRad: faceBackInward,
    }));
    return [...pickup, ...drop];
  }

  if (role === 'diningTable') {
    const out: InteractTileSpec[] = [];
    const seen = new Set<string>();
    const dirs: { dx: number; dz: number }[] = [
      front,
      back,
      { dx: -front.dz, dz: front.dx },
      { dx: front.dz, dz: -front.dx },
    ];
    for (const dir of dirs) {
      const fRad = Math.atan2(-dir.dx, -dir.dz);
      for (const c of getEdgeCoordsForDir(gx, gz, w, d, dir)) {
        const k = `${c.gx},${c.gz}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({
          gx: c.gx,
          gz: c.gz,
          fromGx: c.fromGx,
          fromGz: c.fromGz,
          kind: 'perimeter',
          facingRad: fRad,
        });
      }
    }
    return out;
  }

  if (role === 'diningChair') {
    const out: InteractTileSpec[] = [];
    const seen = new Set<string>();
    const approachDirs: { dx: number; dz: number }[] = [
      back,
      { dx: -front.dz, dz: front.dx },
      { dx: front.dz, dz: -front.dx },
    ];
    for (const dir of approachDirs) {
      const fRad = Math.atan2(-dir.dx, -dir.dz);
      for (const c of getEdgeCoordsForDir(gx, gz, w, d, dir)) {
        const k = `${c.gx},${c.gz}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({
          gx: c.gx,
          gz: c.gz,
          fromGx: c.fromGx,
          fromGz: c.fromGz,
          kind: 'perimeter',
          facingRad: fRad,
        });
      }
    }
    return out;
  }

  return [];
}

export interface ColliderGrid {
  width: number;
  height: number;
  cells: TileCellType[][]; // cells[gz][gx]
  occupantIds: (string | null)[][];
  itemInteractTiles: Record<string, GridCoord[]>;
  roleInteractTiles: Record<BuildAssetRole, GridCoord[]>;
  stationInteractTiles: Record<StationId, GridCoord[]>;
  tableInteractTiles: Record<number, GridCoord[]>;
  /** Waiter-facing side of Pass Counters (`+Z` front rotated). */
  passPickupTiles: GridCoord[];
  /** Chef-facing side of Pass Counters (`-Z` back rotated). */
  passDropTiles: GridCoord[];
  /** Inward-facing radian angle per role interact tile (`"${gx},${gz}"`). */
  roleTileFacing: Record<BuildAssetRole, Record<string, number>>;
  passPickupFacing: Record<string, number>;
  passDropFacing: Record<string, number>;
  /** Placed interior wall edges (`"h:gx,gz"` / `"v:gx,gz"`) -> WallEdgeSpec['id'] */
  wallEdges: Record<string, string>;
  wallKinds: Record<string, InteriorWallKind>;
  /** Edge keys that block agent movement (`solid`, `half`, `pass_window`). */
  blockedEdges: Set<string>;
}

function isInteractionBlockedByWall(
  edgeKey: string | null,
  role: BuildAssetRole,
  wallKinds: Record<string, InteriorWallKind>
): boolean {
  if (!edgeKey) return false;
  const kind = wallKinds[edgeKey];
  if (!kind) return false;
  if (kind === 'door') return false;
  if (kind === 'pass_window' && role === 'passCounter') return false;
  return true;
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
    diningChair: factory(),
    wallPartition: factory(),
    decor: factory(),
  };
}

export function buildColliderGrid(rawLayout: BistroLayoutState): ColliderGrid {
  const layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
  const { width, height } = getLayoutGridSize(layout);
  const cells: TileCellType[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => 'WALKABLE' as TileCellType)
  );
  const occupantIds: (string | null)[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => null)
  );

  // 0. Resolve interior edge walls (`walls`) into blockedEdges + wallKinds
  const wallEdges: Record<string, string> = {};
  const wallKinds: Record<string, InteriorWallKind> = {};
  const blockedEdges = new Set<string>();
  if (layout.walls) {
    for (const [edgeKey, wallAssetId] of Object.entries(layout.walls)) {
      const spec = WALL_EDGE_BY_ID[wallAssetId];
      if (!spec || !isValidInteriorWallEdge(edgeKey, width, height)) continue;
      wallEdges[edgeKey] = spec.id;
      wallKinds[edgeKey] = spec.kind;
      if (spec.blocksMovement) {
        blockedEdges.add(edgeKey);
      }
    }
  }

  // 1. Stamp all solid items onto grid
  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || spec.walkable) continue;
    const { w, d } = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    for (let dz = 0; dz < d; dz++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = item.gx + dx;
        const cz = item.gz + dz;
        if (isInBounds(cx, cz, 1, 1, width, height)) {
          cells[cz][cx] = 'SOLID';
          occupantIds[cz][cx] =
            spec.role === 'diningTable' && item.tableNumber
              ? `table:${item.tableNumber}`
              : `${spec.role}:${item.uid}`;
        }
      }
    }
  }

  // 2. Compute directional interactable tiles per placed item and aggregated by role
  const itemInteractTiles: Record<string, GridCoord[]> = {};
  const roleInteractTiles: Record<BuildAssetRole, GridCoord[]> = createEmptyRoleRecord(() => []);
  const roleSeen: Record<BuildAssetRole, Set<string>> = createEmptyRoleRecord(() => new Set<string>());
  const roleTileFacing: Record<BuildAssetRole, Record<string, number>> = createEmptyRoleRecord(() => ({}));
  const tableInteractTiles: Record<number, GridCoord[]> = {};
  const passPickupTiles: GridCoord[] = [];
  const passDropTiles: GridCoord[] = [];
  const passPickupSeen = new Set<string>();
  const passDropSeen = new Set<string>();
  const passPickupFacing: Record<string, number> = {};
  const passDropFacing: Record<string, number> = {};

  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || spec.walkable) continue;
    const { w, d } = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    const list: GridCoord[] = [];
    const seen = new Set<string>();

    const expectedSlots = getExpectedInteractSlotsForItem(
      spec.role,
      item.gx,
      item.gz,
      w,
      d,
      item.rotation
    );

    for (const slot of expectedSlots) {
      if (!isInBounds(slot.gx, slot.gz, 1, 1, width, height) || cells[slot.gz][slot.gx] === 'SOLID') continue;
      if (typeof slot.fromGx === 'number' && typeof slot.fromGz === 'number') {
        const edgeK = edgeKeyBetweenCoords(slot.fromGx, slot.fromGz, slot.gx, slot.gz);
        if (isInteractionBlockedByWall(edgeK, spec.role, wallKinds)) continue;
      }
      const key = `${slot.gx},${slot.gz}`;
      cells[slot.gz][slot.gx] = 'INTERACT';
      const coord = { gx: slot.gx, gz: slot.gz };
      if (!seen.has(key)) {
        seen.add(key);
        list.push(coord);
      }
      if (!roleSeen[spec.role].has(key)) {
        roleSeen[spec.role].add(key);
        roleInteractTiles[spec.role].push(coord);
        roleTileFacing[spec.role][key] = slot.facingRad;
      }
      if (slot.kind === 'passPickup' && !passPickupSeen.has(key)) {
        passPickupSeen.add(key);
        passPickupTiles.push(coord);
        passPickupFacing[key] = slot.facingRad;
      } else if (slot.kind === 'passDrop' && !passDropSeen.has(key)) {
        passDropSeen.add(key);
        passDropTiles.push(coord);
        passDropFacing[key] = slot.facingRad;
      }
    }

    // Legacy fallback: if a storage/bin/register item was placed flush against a wall with 0 open front tiles,
    // fall back to open perimeter tiles so legacy saves stay OPEN while Build Mode previews the red front X.
    if (
      list.length === 0 &&
      (spec.role === 'fridge' || spec.role === 'shippingBin' || spec.role === 'register')
    ) {
      const front = getFrontDirection(item.rotation);
      const fallbackDirs = [
        { dx: -front.dx, dz: -front.dz },
        { dx: -front.dz, dz: front.dx },
        { dx: front.dz, dz: -front.dx },
      ];
      for (const dir of fallbackDirs) {
        const fRad = Math.atan2(-dir.dx, -dir.dz);
        for (const c of getEdgeCoordsForDir(item.gx, item.gz, w, d, dir)) {
          if (!isInBounds(c.gx, c.gz, 1, 1, width, height) || cells[c.gz][c.gx] === 'SOLID') continue;
          const edgeK = edgeKeyBetweenCoords(c.fromGx, c.fromGz, c.gx, c.gz);
          if (isInteractionBlockedByWall(edgeK, spec.role, wallKinds)) continue;
          const key = `${c.gx},${c.gz}`;
          cells[c.gz][c.gx] = 'INTERACT';
          const coord = { gx: c.gx, gz: c.gz };
          if (!seen.has(key)) {
            seen.add(key);
            list.push(coord);
          }
          if (!roleSeen[spec.role].has(key)) {
            roleSeen[spec.role].add(key);
            roleInteractTiles[spec.role].push(coord);
            roleTileFacing[spec.role][key] = fRad;
          }
        }
      }
    }

    itemInteractTiles[item.uid] = list;
    if (spec.role === 'diningTable' && typeof item.tableNumber === 'number') {
      tableInteractTiles[item.tableNumber] = list;
    }
  }

  // Merge paired chair approach tiles into their dining table's interact tiles so connected/flanked tables remain reachable
  const pairs = resolveDiningTableChairPairs(layout);
  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || spec.role !== 'diningTable' || typeof item.tableNumber !== 'number') continue;
    const tblList = itemInteractTiles[item.uid] ?? [];
    const tblSeen = new Set(tblList.map((c) => `${c.gx},${c.gz}`));
    const chairs = pairs.tableToChairs.get(item.uid) ?? [];
    for (const ch of chairs) {
      for (const slot of itemInteractTiles[ch.uid] ?? []) {
        const key = `${slot.gx},${slot.gz}`;
        if (!tblSeen.has(key)) {
          tblSeen.add(key);
          tblList.push(slot);
        }
        if (!roleSeen.diningTable.has(key)) {
          roleSeen.diningTable.add(key);
          roleInteractTiles.diningTable.push(slot);
        }
      }
    }
    itemInteractTiles[item.uid] = tblList;
    tableInteractTiles[item.tableNumber] = tblList;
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
    width,
    height,
    cells,
    occupantIds,
    itemInteractTiles,
    roleInteractTiles,
    stationInteractTiles,
    tableInteractTiles,
    passPickupTiles,
    passDropTiles,
    roleTileFacing,
    passPickupFacing,
    passDropFacing,
    wallEdges,
    wallKinds,
    blockedEdges,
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
  if (!isInBounds(start.gx, start.gz, 1, 1, grid.width, grid.height) || !isInBounds(goal.gx, goal.gz, 1, 1, grid.width, grid.height)) return [];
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
      if (!isInBounds(nx, nz, 1, 1, grid.width, grid.height)) continue;
      if (grid.cells[nz][nx] === 'SOLID') continue;

      if (d.dx !== 0 && d.dz !== 0) {
        if (grid.cells[curr.gz][nx] === 'SOLID' || grid.cells[nz][curr.gx] === 'SOLID') {
          continue;
        }
        if (hasBlockingWallBetween(grid.blockedEdges, curr.gx, curr.gz, nx, nz)) {
          continue;
        }
      } else if (hasBlockingWallBetween(grid.blockedEdges, curr.gx, curr.gz, nx, nz)) {
        continue;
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

function segmentsIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): boolean {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  const qpx = cx - ax;
  const qpz = cz - az;
  if (Math.abs(denom) < 1e-7) {
    // Collinear or parallel
    if (Math.abs(qpx * rZ - qpz * rX) > 1e-5) return false;
    const rr = rX * rX + rZ * rZ;
    if (rr < 1e-7) return false;
    const t0 = (qpx * rX + qpz * rZ) / rr;
    const t1 = t0 + (sX * rX + sZ * rZ) / rr;
    return Math.max(0, Math.min(t0, t1)) <= Math.min(1, Math.max(t0, t1));
  }
  const t = (qpx * sZ - qpz * sX) / denom;
  const u = (qpx * rZ - qpz * rX) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function hasLineOfSight(grid: ColliderGrid, a: GridCoord, b: GridCoord): boolean {
  const ax = a.gx + 0.5;
  const az = a.gz + 0.5;
  const bx = b.gx + 0.5;
  const bz = b.gz + 0.5;

  if (grid.blockedEdges.size > 0) {
    const pad = 0.14;
    for (const edgeKey of grid.blockedEdges) {
      const parsed = parseWallEdgeKey(edgeKey);
      if (!parsed) continue;
      if (parsed.orient === 'h') {
        if (
          segmentsIntersect2D(
            ax,
            az,
            bx,
            bz,
            parsed.gx - pad,
            parsed.gz,
            parsed.gx + 1 + pad,
            parsed.gz
          )
        ) {
          return false;
        }
      } else if (
        segmentsIntersect2D(
          ax,
          az,
          bx,
          bz,
          parsed.gx,
          parsed.gz - pad,
          parsed.gx,
          parsed.gz + 1 + pad
        )
      ) {
        return false;
      }
    }
  }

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
  chairCount: number;
  unpairedTableCount: number;
  unpairedChairCount: number;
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
  const pairs = resolveDiningTableChairPairs(layout);
  let tableCount = 0;
  let chairCount = 0;
  let unpairedTableCount = 0;
  let unpairedChairCount = 0;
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
        if (pairs.validTableUids.has(item.uid)) {
          if (tableCount < MAX_TABLES_LIMIT) tableCount++;
        } else {
          unpairedTableCount++;
        }
        break;
      case 'diningChair':
        chairCount++;
        if (pairs.unpairedChairUids.has(item.uid)) unpairedChairCount++;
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
    chairCount,
    unpairedTableCount,
    unpairedChairCount,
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

/**
 * Computes how many accessible stove cooking slots are actually usable on the floorplan
 * (each placed stove contributes at most `workSlots ?? width` capped by unobstructed front tiles).
 * Directly enforces "1 stove front slot = 1 assignable Chef".
 */
export function getAccessibleStoveSlotCount(
  rawLayout: BistroLayoutState,
  precomputedGrid?: ColliderGrid
): number {
  const layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
  const grid = precomputedGrid ?? buildColliderGrid(layout);
  let slots = 0;
  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || spec.role !== 'stove') continue;
    const cap = spec.workSlots ?? spec.width;
    const openFrontTiles = grid.itemInteractTiles[item.uid]?.length ?? 0;
    slots += Math.min(cap, openFrontTiles);
  }
  return slots;
}

/** Placed asset roles that host assignable Staff work slots. */
export type StaffStationRole = 'stove' | 'drinkBar' | 'register';

export interface StaffStationSlotInfo {
  slotIndex: number;
  /** Floor tile the assigned staff stands on (null if station has no open front tile). */
  tile: GridCoord | null;
  /** Inward facing radian toward the station. */
  facingRad: number;
}

export interface StaffStationInfo {
  itemUid: string;
  assetId: string;
  name: string;
  role: StaffStationRole;
  staffRole: 'chef' | 'barista' | 'waiter';
  slots: StaffStationSlotInfo[];
}

/** Maps a placed asset role to the Staff role allowed on its work slots (null = no staff slots). */
export function getStaffRoleForStation(
  role: BuildAssetRole | undefined
): 'chef' | 'barista' | 'waiter' | null {
  if (role === 'stove') return 'chef';
  if (role === 'drinkBar') return 'barista';
  if (role === 'register') return 'waiter';
  return null;
}

/**
 * Lists every placed station that hosts Staff work slots, using real physical front tiles:
 * - Stove / Drink Bar: `min(workSlots ?? width, open front tiles)` (1 open tile = 1 Chef standing spot).
 * - Register: `workSlots` Waiter shift slots when at least 1 front tile is reachable
 *   (waiters roam the dining room, so slots reuse the register tiles as idle posts).
 */
export function listStaffStations(
  rawLayout: BistroLayoutState,
  precomputedGrid?: ColliderGrid
): StaffStationInfo[] {
  const layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
  const grid = precomputedGrid ?? buildColliderGrid(layout);
  const stations: StaffStationInfo[] = [];
  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec) continue;
    const staffRole = getStaffRoleForStation(spec.role);
    if (!staffRole) continue;
    const role = spec.role as StaffStationRole;
    const tiles = grid.itemInteractTiles[item.uid] ?? [];
    const facingMap = grid.roleTileFacing[role] ?? {};
    const slotCount =
      role === 'register'
        ? tiles.length > 0
          ? Math.max(1, spec.workSlots ?? 2)
          : 0
        : Math.min(spec.workSlots ?? spec.width, tiles.length);
    const slots: StaffStationSlotInfo[] = [];
    for (let i = 0; i < slotCount; i++) {
      const tile = tiles.length > 0 ? tiles[i % tiles.length] : null;
      slots.push({
        slotIndex: i,
        tile: tile ? { gx: tile.gx, gz: tile.gz } : null,
        facingRad: tile ? facingMap[`${tile.gx},${tile.gz}`] ?? 0 : 0,
      });
    }
    stations.push({ itemUid: item.uid, assetId: spec.id, name: spec.name, role, staffRole, slots });
  }
  return stations;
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
  const dims = getLayoutGridSize(layout);
  const errors: string[] = [];
  const occupiedSolid = new Map<string, string>();

  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec) {
      errors.push(`Vật phẩm không hợp lệ: ${item.assetId}.`);
      continue;
    }
    const { w, d } = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    if (!isInBounds(item.gx, item.gz, w, d, dims.width, dims.height)) {
      errors.push(`${spec.name} vượt quá kích thước sàn ${dims.width}×${dims.height}.`);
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
    (it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningTable' && typeof it.tableNumber === 'number'
  );
  if (typeof expectedTableCount === 'number' && placedTables.length !== expectedTableCount) {
    errors.push(`Số bàn hợp lệ (có ghế hướng vào) trên sơ đồ (${placedTables.length}) phải khớp (${expectedTableCount}).`);
  }

  const grid = buildColliderGrid(layout);
  const entTile = dims.entranceTile;

  if (grid.cells[entTile.gz][entTile.gx] === 'SOLID') {
    errors.push(`Lối vào chính (${entTile.gx}, ${entTile.gz}) đang bị vật cản chặn.`);
  }

  const reachableTiles = new Set<string>();
  if (grid.cells[entTile.gz][entTile.gx] !== 'SOLID') {
    const queue: GridCoord[] = [entTile];
    reachableTiles.add(`${entTile.gx},${entTile.gz}`);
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
        if (!isInBounds(nx, nz, 1, 1, dims.width, dims.height) || grid.cells[nz][nx] === 'SOLID') continue;
        if (hasBlockingWallBetween(grid.blockedEdges, c.gx, c.gz, nx, nz)) continue;
        const k = `${nx},${nz}`;
        if (!reachableTiles.has(k)) {
          reachableTiles.add(k);
          queue.push({ gx: nx, gz: nz });
        }
      }
    }
  }

  // Every placed solid operational appliance and paired dining table must be reachable
  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (
      !spec ||
      spec.walkable ||
      spec.role === 'wallPartition' ||
      spec.role === 'decor' ||
      spec.role === 'diningChair' ||
      (spec.role === 'diningTable' && typeof item.tableNumber !== 'number')
    ) {
      continue;
    }
    const label =
      spec.role === 'diningTable' && item.tableNumber ? `Bàn #${item.tableNumber}` : spec.name;
    const tiles = grid.itemInteractTiles[item.uid] ?? [];
    if (tiles.length === 0) {
      errors.push(`${label} bị bao vây kín, không có ô trống xung quanh để đứng.`);
    } else if (!tiles.some((t) => reachableTiles.has(`${t.gx},${t.gz}`))) {
      errors.push(`${label} bị cô lập, không thể đi tới từ cửa vào.`);
    }
  }

  const passChefTargets =
    grid.passDropTiles.length > 0 ? grid.passDropTiles : grid.roleInteractTiles.passCounter;
  const passWaiterTargets =
    grid.passPickupTiles.length > 0 ? grid.passPickupTiles : grid.roleInteractTiles.passCounter;

  // A* distances across multi-unit interact lists (chef drops at back, waiter picks up at front)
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
    passChefTargets
  );
  const drinkBarToPass = findBestPathBetweenInteractLists(
    grid,
    grid.roleInteractTiles.drinkBar,
    passChefTargets
  );

  const passToTableTiles: Record<number, number> = {};
  let sumPassTable = 0;
  let sumEntranceTable = 0;
  let validTables = 0;

  for (const tbl of placedTables) {
    if (typeof tbl.tableNumber !== 'number') continue;
    const tTiles = grid.tableInteractTiles[tbl.tableNumber] ?? [];
    const passRes = findBestPathBetweenInteractLists(grid, passWaiterTargets, tTiles);
    const entRes = findBestPathBetweenInteractLists(grid, [entTile], tTiles);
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
    assignedBaristas?: number;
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
            : validation.grid.passDropTiles.length === 0 || validation.grid.passPickupTiles.length === 0
              ? 'Nên chừa trống cả mặt Bếp (đặt món) và mặt Sảnh (lấy món)'
              : `${capacities.passCounterCount} quầy trung chuyển (2 mặt Bếp/Sảnh)`,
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
      label: 'Bàn & Ghế ghép đôi (≥ 1)',
      required: true,
      passed: capacities.tableCount >= 1 && isRoleReachable('diningTable'),
      detail:
        capacities.tableCount === 0
          ? capacities.unpairedTableCount > 0
            ? 'Hãy đặt Ghế xoay mặt hướng thẳng vào Bàn để kích hoạt bàn phục vụ'
            : 'Chưa đặt cặp Bàn + Ghế nào cho khách'
          : !isRoleReachable('diningTable')
            ? 'Tất cả bàn ăn hợp lệ đang bị chặn lối từ cửa'
            : `${capacities.tableCount} bàn sẵn sàng đón khách`,
      suggestedRole: 'diningTable',
    },
    ...(capacities.unpairedTableCount > 0 || capacities.unpairedChairCount > 0
      ? [
          {
            id: 'opt_unpaired_seating',
            label: 'Ghép cặp Bàn & Ghế',
            required: false,
            passed: false,
            detail: `${capacities.unpairedTableCount} bàn chưa có ghế hướng vào · ${capacities.unpairedChairCount} ghế chưa hướng vào bàn`,
            suggestedRole: 'diningChair' as BuildAssetRole,
          },
        ]
      : []),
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

  if (
    typeof options.assignedChefs === 'number' ||
    typeof options.assignedBaristas === 'number' ||
    typeof options.assignedWaiters === 'number'
  ) {
    const chefs = options.assignedChefs ?? 1;
    const baristas = options.assignedBaristas ?? 0;
    const waiters = options.assignedWaiters ?? 1;
    const needsBarista = hasDrink && capacities.drinkBarCount >= 1;
    const staffOk = chefs >= 1 && waiters >= 1 && (!needsBarista || baristas >= 1);
    checks.push({
      id: 'opt_staff',
      label: 'Nhân sự trực ca',
      required: false,
      passed: staffOk,
      detail: staffOk
        ? `${chefs} Đầu bếp · ${baristas} Pha chế · ${waiters} Phục vụ đang trực`
        : needsBarista && baristas === 0
          ? `Menu có đồ uống nhưng chưa có Pha chế đứng Quầy Bar (${chefs} Bếp · 0 Bar · ${waiters} PV)`
          : `Cần ≥1 Đầu bếp & ≥1 Phục vụ trực ca (${chefs} Bếp · ${baristas} Bar · ${waiters} PV)`,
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
  const wallEdgeUnits = countPlacedWallUnits(layout);
  let wallEdgeBonus = 0;
  for (const [wallId, qty] of Object.entries(wallEdgeUnits)) {
    const wall = WALL_EDGE_BY_ID[wallId];
    if (!wall) continue;
    wallEdgeBonus += Math.min(4, Math.ceil((qty * wall.ambiencePoints) / 4));
  }
  rawCat.surfaces += Math.min(8, customTileBonus) + Math.min(4, wallEdgeBonus);

  // 2. All placed assets contribute Ambience with strict duplicate decay (100% -> 50% -> 20% -> 0%)
  // Tables have gentler diminishing allowance up to 6 identical tables so scaling seating isn't punished unfairly
  const countByAssetId = new Map<string, number>();
  let diminishingItemsCount = 0;
  let decorCount = 0;

  const stoves: Array<{ cx: number; cz: number; gx: number; gz: number }> = [];
  const tables: Array<{ cx: number; cz: number; gx: number; gz: number }> = [];
  const blockers: Array<{ cx: number; cz: number }> = [];

  for (const placed of layout.items) {
    const spec = BUILD_ASSET_BY_ID[placed.assetId];
    if (!spec) continue;
    const fp = getRotatedFootprint(spec.width, spec.depth, placed.rotation);
    const center = {
      cx: placed.gx + fp.w / 2,
      cz: placed.gz + fp.d / 2,
      gx: placed.gx,
      gz: placed.gz,
    };

    if (spec.role === 'stove') stoves.push(center);
    if (spec.role === 'diningTable') tables.push(center);
    if (spec.blocksKitchenSmoke) blockers.push(center);
    if (spec.role === 'decor' || spec.role === 'wallPartition') decorCount++;

    const seenIdx = countByAssetId.get(placed.assetId) ?? 0;
    countByAssetId.set(placed.assetId, seenIdx + 1);

    let mult = 1;
    if (spec.role === 'diningTable' || spec.role === 'diningChair') {
      mult = seenIdx < 6 ? 1 : seenIdx < 10 ? 0.5 : 0.25;
    } else {
      mult = DUPLICATE_DECAY[Math.min(seenIdx, DUPLICATE_DECAY.length - 1)];
      if (seenIdx > 0) diminishingItemsCount++;
    }
    rawCat[spec.category] += spec.ambiencePoints * mult;
  }

  // 3. Kitchen Smoke Rule: stoves near dining tables suffer -3 unless a range_hood/half-wall is nearby
  //    or interior edge walls block smoke propagation between the stove and dining tables.
  const wallEdges = layout.walls ?? {};
  const isSmokeBlockedEdge = (edgeKey: string | null): 'open' | 'door' | 'blocked' => {
    if (!edgeKey) return 'open';
    const wId = wallEdges[edgeKey];
    if (!wId) return 'open';
    const spec = WALL_EDGE_BY_ID[wId];
    if (!spec || !spec.blocksKitchenSmoke) return 'open';
    return spec.kind === 'door' ? 'door' : 'blocked';
  };
  const computeSmokeSpreadTiles = (sx: number, sz: number): Set<string> => {
    const maxCost = 3;
    const bestCost = new Map<string, number>([[`${sx},${sz}`, 0]]);
    const queue: Array<{ gx: number; gz: number; cost: number }> = [{ gx: sx, gz: sz, cost: 0 }];
    const dirs = [
      { dx: 1, dz: 0 },
      { dx: -1, dz: 0 },
      { dx: 0, dz: 1 },
      { dx: 0, dz: -1 },
    ];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const dir of dirs) {
        const nx = cur.gx + dir.dx;
        const nz = cur.gz + dir.dz;
        if (!isInBounds(nx, nz)) continue;
        const edgeState = isSmokeBlockedEdge(edgeKeyBetweenCoords(cur.gx, cur.gz, nx, nz));
        if (edgeState === 'blocked') continue;
        const stepCost = edgeState === 'door' ? 3 : 1;
        const nextCost = cur.cost + stepCost;
        if (nextCost > maxCost) continue;
        const nKey = `${nx},${nz}`;
        if (nextCost < (bestCost.get(nKey) ?? Infinity)) {
          bestCost.set(nKey, nextCost);
          queue.push({ gx: nx, gz: nz, cost: nextCost });
        }
      }
    }
    return new Set(bestCost.keys());
  };

  let smokePenaltyPoints = 0;
  for (const st of stoves) {
    const nearbyTables = tables.filter((tb) => Math.hypot(tb.cx - st.cx, tb.cz - st.cz) <= 2.1);
    if (nearbyTables.length > 0) {
      const hasVentilation = blockers.some((bl) => Math.hypot(bl.cx - st.cx, bl.cz - st.cz) <= 1.8);
      if (!hasVentilation) {
        const hasWalls = Object.keys(wallEdges).length > 0;
        if (!hasWalls) {
          smokePenaltyPoints += 3;
        } else {
          const smokeReachable = computeSmokeSpreadTiles(st.gx, st.gz);
          if (nearbyTables.some((tb) => smokeReachable.has(`${tb.gx},${tb.gz}`))) {
            smokePenaltyPoints += 3;
          }
        }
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

/**
 * Computes per-table spatial buffs granted by nearby Functional Decor items (`auraEffect`).
 * Deduplicates by distinct decor `assetId` per table so spamming identical decor never stacks infinitely:
 *  - Calm sources (`patienceDecayMult`): 1 source -> 0.85, 2+ distinct sources -> 0.80 floor.
 *  - Lighting Tip sources (`tipBonusPct`): +5% per distinct source, capped at +10% per table.
 */
export function computeTableDecorAuras(
  rawLayout: BistroLayoutState,
): Record<number, TableDecorAuraBonus> {
  const layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
  const tables: Array<{ tableNumber: number; cx: number; cz: number }> = [];
  const auraDecor: Array<{ assetId: string; cx: number; cz: number; aura: DecorAuraEffect }> = [];

  let fallbackTableSeq = 0;
  for (const item of layout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec) continue;
    const fp = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    const cx = item.gx + fp.w * 0.5;
    const cz = item.gz + fp.d * 0.5;
    if (spec.role === 'diningTable') {
      fallbackTableSeq += 1;
      tables.push({ tableNumber: item.tableNumber ?? fallbackTableSeq, cx, cz });
    } else if (spec.auraEffect) {
      auraDecor.push({ assetId: item.assetId, cx, cz, aura: spec.auraEffect });
    }
  }

  const result: Record<number, TableDecorAuraBonus> = {};
  if (auraDecor.length === 0 || tables.length === 0) return result;

  for (const tb of tables) {
    const seenIds = new Set<string>();
    let calmSources = 0;
    let bestSingleCalm = 1;
    let tipBonusPct = 0;

    for (const dec of auraDecor) {
      if (seenIds.has(dec.assetId)) continue;
      const dist = Math.hypot(tb.cx - dec.cx, tb.cz - dec.cz);
      if (dist <= dec.aura.radiusTiles + 0.001) {
        seenIds.add(dec.assetId);
        if (typeof dec.aura.patienceDecayMult === 'number' && dec.aura.patienceDecayMult < 1) {
          calmSources += 1;
          bestSingleCalm = Math.min(bestSingleCalm, dec.aura.patienceDecayMult);
        }
        if (typeof dec.aura.tipBonusPct === 'number' && dec.aura.tipBonusPct > 0) {
          tipBonusPct += dec.aura.tipBonusPct;
        }
      }
    }

    if (seenIds.size > 0) {
      const patienceDecayMult =
        calmSources >= 2 ? Math.max(0.8, bestSingleCalm - 0.05) : calmSources === 1 ? bestSingleCalm : 1;
      result[tb.tableNumber] = {
        patienceDecayMult,
        tipBonusPct: Math.min(10, tipBonusPct),
        sourceIds: Array.from(seenIds),
      };
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Multi-Agent Multi-Unit Bistro Simulator (Shared by 2D & 3D)
// ---------------------------------------------------------------------------

export interface SimStaffMemberInput {
  id: string;
  name: string;
  role: 'CHEF' | 'BARISTA' | 'WAITER' | 'HOST';
  workSpeed: number;
  avatarEmoji?: string;
  station?: { itemUid: string; slotIndex: number } | null;
}

export interface SimOrderInput {
  id: string;
  customerName: string;
  customerMood?: string;
  dishId: string;
  dishName: string;
  station: 'stove' | 'drinkBar';
  tableNumber: number;
  status: 'WAITING_COOK' | 'COOKING' | 'WAITING_SERVE' | 'READY_TO_SERVE' | 'EATING' | 'SERVED';
  assignedStaffId?: string | null;
  cookProgressSec: number;
  cookDurationSec: number;
  serveProgressSec?: number;
  serveDurationSec?: number;
}

export interface SimDirtyTableInput {
  tableNumber: number;
  cleaningWaiterId?: string | null;
}

export type AgentVisualState =
  | 'IDLE'
  | 'TO_FRIDGE'
  | 'TO_STATION'
  | 'COOKING'
  | 'TO_PASS'
  | 'TO_TABLE'
  | 'SERVING'
  | 'TO_CLEAN'
  | 'CLEANING'
  | 'ENTERING'
  | 'SEATED'
  | 'LEAVING';

export interface SimulatedAgent {
  id: string;
  kind: 'CHEF' | 'BARISTA' | 'WAITER' | 'HOST' | 'CUSTOMER';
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
  /** Tracks whether a Waiter has physically picked up the current order at Pass Counter before walking to table. */
  pickedUpOrderId?: string | null;
}

const MAX_SIM_PATH_CACHE = 256;

export class BistroAgentSimulator {
  private layout: BistroLayoutState;
  private grid: ColliderGrid;
  private tableChairPairs: TableChairPairingResult;
  private gridW: number;
  private gridH: number;
  private entranceTile: GridCoord;
  private agents = new Map<string, SimulatedAgent>();
  private pathCache = new Map<string, GridCoord[]>();

  constructor(rawLayout: BistroLayoutState) {
    this.layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
    const dims = getLayoutGridSize(this.layout);
    this.gridW = dims.width;
    this.gridH = dims.height;
    this.entranceTile = dims.entranceTile;
    this.grid = buildColliderGrid(this.layout);
    this.tableChairPairs = resolveDiningTableChairPairs(this.layout);
  }

  public setLayout(rawLayout: BistroLayoutState): void {
    this.layout = Array.isArray(rawLayout.items) ? rawLayout : normalizeBistroLayout(rawLayout);
    const dims = getLayoutGridSize(this.layout);
    this.gridW = dims.width;
    this.gridH = dims.height;
    this.entranceTile = dims.entranceTile;
    this.grid = buildColliderGrid(this.layout);
    this.tableChairPairs = resolveDiningTableChairPairs(this.layout);
    this.pathCache.clear();
    for (const agent of this.agents.values()) {
      agent.path = [];
      agent.pathCursor = 0;
      if (agent.kind === 'CUSTOMER' && agent.state === 'SEATED' && typeof agent.tableNumber === 'number') {
        const seatPose = this.getTableSeatPose(agent.tableNumber);
        if (seatPose) {
          agent.seatWorldPos = seatPose.seatPos;
          agent.seatFacingRad = seatPose.facingRad;
          agent.facingRad = seatPose.facingRad;
          continue;
        }
      }
      const curGrid = worldToGrid(agent.x, agent.z, this.gridW, this.gridH);
      if (this.grid.cells[curGrid.gz][curGrid.gx] === 'SOLID') {
        const nearest = this.findNearestWalkable(curGrid);
        const wc = gridToWorldCenter(nearest.gx, nearest.gz, 1, 1, this.gridW, this.gridH);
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

  public getAgent(id: string): SimulatedAgent | undefined {
    return this.agents.get(id);
  }

  private findNearestWalkable(origin: GridCoord): GridCoord {
    for (let r = 0; r <= 6; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const gx = origin.gx + dx;
          const gz = origin.gz + dz;
          if (isInBounds(gx, gz, 1, 1, this.gridW, this.gridH) && this.grid.cells[gz][gx] !== 'SOLID') {
            return { gx, gz };
          }
        }
      }
    }
    return this.entranceTile;
  }

  private pickNearestInteractTile(
    from: GridCoord,
    candidates: GridCoord[],
    claimedTiles?: Set<string>
  ): GridCoord | null {
    if (candidates.length === 0) return null;
    const unclaimed = claimedTiles
      ? candidates.filter((c) => !claimedTiles.has(`${c.gx},${c.gz}`))
      : candidates;
    const pool = unclaimed.length > 0 ? unclaimed : candidates;
    let best = pool[0];
    let bestDist = Infinity;
    for (const c of pool) {
      const d = Math.hypot(c.gx - from.gx, c.gz - from.gz);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (claimedTiles) {
      claimedTiles.add(`${best.gx},${best.gz}`);
    }
    return best;
  }

  private pickPreferredOrNearestInteractTile(
    from: GridCoord,
    preferred: GridCoord | null,
    candidates: GridCoord[],
    claimedTiles?: Set<string>
  ): GridCoord | null {
    if (preferred) {
      const pKey = `${preferred.gx},${preferred.gz}`;
      if (!claimedTiles || !claimedTiles.has(pKey)) {
        if (claimedTiles) claimedTiles.add(pKey);
        return preferred;
      }
    }
    return this.pickNearestInteractTile(from, candidates, claimedTiles);
  }

  /** Returns all interact tiles across placed items of `role` in placement order, 1 tile per physical slot. */
  private getAllRoleFrontSlots(role: BuildAssetRole): GridCoord[] {
    const out: GridCoord[] = [];
    for (const item of this.layout.items) {
      if (BUILD_ASSET_BY_ID[item.assetId]?.role !== role) continue;
      for (const tile of this.grid.itemInteractTiles[item.uid] ?? []) {
        out.push(tile);
      }
    }
    return out.length > 0 ? out : this.grid.roleInteractTiles[role] ?? [];
  }

  /** Picks interact tiles for a specific multi-unit instance or slot index (spreading chefs 1-to-1 across stove slots!). */
  private getUnitInteractTiles(role: BuildAssetRole, staffIdx: number): GridCoord[] {
    if (role === 'stove' || role === 'drinkBar') {
      const allSlots = this.getAllRoleFrontSlots(role);
      if (allSlots.length === 0) return [];
      const assigned = allSlots[staffIdx % allSlots.length];
      return [assigned, ...allSlots.filter((t) => t.gx !== assigned.gx || t.gz !== assigned.gz)];
    }
    const units = this.layout.items.filter((it) => BUILD_ASSET_BY_ID[it.assetId]?.role === role);
    if (units.length === 0) return this.grid.roleInteractTiles[role] ?? [];
    const chosen = units[staffIdx % units.length];
    return this.grid.itemInteractTiles[chosen.uid] ?? this.grid.roleInteractTiles[role] ?? [];
  }

  private getCachedPath(start: GridCoord, target: GridCoord): GridCoord[] {
    if (start.gx === target.gx && start.gz === target.gz) return [target];
    const cacheKey = `${start.gx},${start.gz}->${target.gx},${target.gz}`;
    const hit = this.pathCache.get(cacheKey);
    if (hit) return hit;
    const computed = findPathAStar(this.grid, start, target);
    if (this.pathCache.size >= MAX_SIM_PATH_CACHE) {
      const oldest = this.pathCache.keys().next().value;
      if (oldest !== undefined) this.pathCache.delete(oldest);
    }
    this.pathCache.set(cacheKey, computed);
    return computed;
  }

  private setTarget(agent: SimulatedAgent, target: GridCoord | null): void {
    if (!target) {
      agent.path = [];
      agent.pathCursor = 0;
      return;
    }
    const targetWorld = gridToWorldCenter(target.gx, target.gz, 1, 1, this.gridW, this.gridH);
    if (Math.hypot(agent.x - targetWorld.x, agent.z - targetWorld.z) < 0.2) {
      agent.path = [];
      agent.pathCursor = 0;
      return;
    }
    const currentLast = agent.path[agent.path.length - 1];
    if (
      currentLast &&
      currentLast.gx === target.gx &&
      currentLast.gz === target.gz &&
      agent.path.length > 0 &&
      agent.pathCursor < agent.path.length
    ) {
      return;
    }
    const start = this.findNearestWalkable(worldToGrid(agent.x, agent.z, this.gridW, this.gridH));
    const path = this.getCachedPath(start, target);
    agent.path = path;
    agent.pathCursor = path.length > 1 ? 1 : 0;
  }

  public step(
    dt: number,
    staffOnDuty: SimStaffMemberInput[],
    orders: SimOrderInput[],
    dirtyTables: SimDirtyTableInput[] = []
  ): void {
    const safeDt = Math.min(0.25, Math.max(0.008, dt));
    const activeIds = new Set<string>();
    const activeStaffIds = new Set(staffOnDuty.map((s) => s.id));
    const claimedOrderIds = new Set<string>();
    const claimedDirtyTables = new Set<number>();
    const claimedStationTiles = new Set<string>();

    staffOnDuty.forEach((staff, idx) => {
      const key = `staff:${staff.id}`;
      activeIds.add(key);

      let agent = this.agents.get(key);
      if (!agent) {
        const assignedTile = this.getAssignedStationSlotTile(staff)?.tile ?? null;
        const homeTile = assignedTile ?? this.getDefaultHomeTile(staff.role, idx);
        const wc = gridToWorldCenter(homeTile.gx, homeTile.gz, 1, 1, this.gridW, this.gridH);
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

      this.assignStaffTarget(
        agent,
        staff,
        idx,
        orders,
        dirtyTables,
        activeStaffIds,
        claimedOrderIds,
        claimedDirtyTables,
        claimedStationTiles
      );
      const speed =
        (staff.role === 'WAITER' ? BASE_WAITER_WALK_SPEED_TILES_PER_SEC : BASE_CHEF_WALK_SPEED_TILES_PER_SEC) *
        Math.max(0.8, Math.min(2.2, staff.workSpeed));
      this.advanceAgentMovement(agent, safeDt, speed);
    });

    const activeTableOrders = new Map<number, SimOrderInput>();
    for (const o of orders) {
      if (o.status !== 'SERVED' && !activeTableOrders.has(o.tableNumber)) {
        activeTableOrders.set(o.tableNumber, o);
      }
    }

    const entWorld = gridToWorldCenter(this.entranceTile.gx, this.entranceTile.gz, 1, 1, this.gridW, this.gridH);

    for (const [tableNum, order] of activeTableOrders.entries()) {
      const custKey = `cust:${order.id}`;
      activeIds.add(custKey);

      let agent = this.agents.get(custKey);
      if (!agent) {
        for (const [oldKey, existing] of Array.from(this.agents.entries())) {
          if (
            existing.kind === 'CUSTOMER' &&
            existing.state !== 'LEAVING' &&
            existing.tableNumber === tableNum
          ) {
            this.agents.delete(oldKey);
            existing.id = custKey;
            existing.label = order.customerName;
            existing.assignedOrderId = order.id;
            this.agents.set(custKey, existing);
            agent = existing;
            break;
          }
        }
      }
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

      const seatPose = this.getTableSeatPose(tableNum);
      if (agent.state === 'SEATED' && seatPose) {
        agent.path = [];
        agent.pathCursor = 0;
        agent.seatWorldPos = seatPose.seatPos;
        agent.seatFacingRad = seatPose.facingRad;
        agent.facingRad = seatPose.facingRad;
      } else {
        const tTiles = this.grid.tableInteractTiles[tableNum] ?? [];
        const curGrid = worldToGrid(agent.x, agent.z, this.gridW, this.gridH);
        const targetTile = this.pickNearestInteractTile(curGrid, tTiles);
        if (targetTile) {
          const wc = gridToWorldCenter(targetTile.gx, targetTile.gz, 1, 1, this.gridW, this.gridH);
          const distToTile = Math.hypot(agent.x - wc.x, agent.z - wc.z);
          if (distToTile < 0.42) {
            agent.state = 'SEATED';
            agent.path = [];
            agent.pathCursor = 0;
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
      this.setTarget(agent, this.entranceTile);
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
    const pairedChair = this.tableChairPairs.tableToChairs.get(t.uid)?.[0] ?? null;
    const anchors = getDiningTableAnchors(
      t.assetId,
      t.gx,
      t.gz,
      t.rotation,
      this.gridW,
      this.gridH,
      pairedChair
    );
    return { seatPos: anchors.seatWorldPos, facingRad: anchors.seatFacingRad };
  }

  private getTableWorldPos(tableNumber: number): WorldPoint | null {
    const t = this.layout.items.find(
      (it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningTable' && it.tableNumber === tableNumber
    );
    if (!t) return null;
    const spec = BUILD_ASSET_BY_ID[t.assetId];
    const fp = spec ? getRotatedFootprint(spec.width, spec.depth, t.rotation) : { w: 2, d: 1 };
    return gridToWorldCenter(t.gx, t.gz, fp.w, fp.d, this.gridW, this.gridH);
  }

  private getAssignedStationSlotTile(
    staff: SimStaffMemberInput
  ): { tile: GridCoord; role: BuildAssetRole } | null {
    if (!staff.station) return null;
    const item = this.layout.items.find((it) => it.uid === staff.station!.itemUid);
    const spec = item ? BUILD_ASSET_BY_ID[item.assetId] : undefined;
    if (!item || !spec) return null;
    const tiles = this.grid.itemInteractTiles[item.uid] ?? [];
    if (tiles.length === 0) return null;
    const idx = Math.max(0, Math.min(tiles.length - 1, staff.station.slotIndex));
    return { tile: tiles[idx], role: spec.role };
  }

  private getDefaultHomeTile(role: SimStaffMemberInput['role'], idx: number): GridCoord {
    if (role === 'CHEF') {
      const stoveSlots = this.getAllRoleFrontSlots('stove');
      if (stoveSlots.length > 0) return stoveSlots[idx % stoveSlots.length];
    }
    if (role === 'BARISTA') {
      const barSlots = this.getAllRoleFrontSlots('drinkBar');
      if (barSlots.length > 0) return barSlots[idx % barSlots.length];
    }
    if (role === 'HOST') {
      const regTiles = this.grid.roleInteractTiles.register;
      if (regTiles.length > 0) return regTiles[idx % regTiles.length];
    }
    const passTiles =
      this.grid.passPickupTiles.length > 0
        ? this.grid.passPickupTiles
        : this.grid.roleInteractTiles.passCounter;
    if (passTiles.length > 0) return passTiles[idx % passTiles.length];
    return this.entranceTile;
  }

  private getPassChefTiles(): GridCoord[] {
    return this.grid.passDropTiles.length > 0
      ? this.grid.passDropTiles
      : this.grid.roleInteractTiles.passCounter;
  }

  private getPassWaiterTiles(): GridCoord[] {
    return this.grid.passPickupTiles.length > 0
      ? this.grid.passPickupTiles
      : this.grid.roleInteractTiles.passCounter;
  }

  private faceInteractTileIfArrived(
    agent: SimulatedAgent,
    target: GridCoord | null,
    facingMap: Record<string, number>,
    threshold = 0.38
  ): void {
    if (!target) return;
    const wc = gridToWorldCenter(target.gx, target.gz, 1, 1, this.gridW, this.gridH);
    if (Math.hypot(agent.x - wc.x, agent.z - wc.z) < threshold) {
      const fRad = facingMap[`${target.gx},${target.gz}`];
      if (typeof fRad === 'number') {
        agent.facingRad = fRad;
      }
    }
  }

  private assignStaffTarget(
    agent: SimulatedAgent,
    staff: SimStaffMemberInput,
    staffIdx: number,
    orders: SimOrderInput[],
    dirtyTables: SimDirtyTableInput[],
    activeStaffIds: Set<string>,
    claimedOrderIds: Set<string>,
    claimedDirtyTables: Set<number>,
    claimedStationTiles: Set<string>
  ): void {
    const curGrid = worldToGrid(agent.x, agent.z, this.gridW, this.gridH);

    if (staff.role === 'CHEF' || staff.role === 'BARISTA') {
      const expectedStation: 'stove' | 'drinkBar' = staff.role === 'BARISTA' ? 'drinkBar' : 'stove';
      const activeCook =
        orders.find(
          (o) =>
            o.status === 'COOKING' &&
            o.station === expectedStation &&
            o.assignedStaffId === staff.id &&
            !claimedOrderIds.has(o.id)
        ) ??
        orders.find(
          (o) =>
            o.status === 'COOKING' &&
            o.station === expectedStation &&
            (!o.assignedStaffId || !activeStaffIds.has(o.assignedStaffId)) &&
            !claimedOrderIds.has(o.id)
        );

      if (!activeCook) {
        agent.state = 'IDLE';
        agent.carryingDishName = null;
        agent.assignedOrderId = null;
        const assigned = this.getAssignedStationSlotTile(staff);
        const homeRole = assigned?.role ?? expectedStation;
        const stationTiles = assigned
          ? [assigned.tile]
          : this.getUnitInteractTiles(expectedStation, staffIdx);
        const preferred = assigned?.tile ?? stationTiles[0] ?? null;
        const home =
          this.pickPreferredOrNearestInteractTile(curGrid, preferred, stationTiles, claimedStationTiles) ??
          this.getDefaultHomeTile(staff.role, staffIdx);
        this.faceInteractTileIfArrived(agent, home, this.grid.roleTileFacing[homeRole]);
        this.setTarget(agent, home);
        return;
      }

      claimedOrderIds.add(activeCook.id);
      agent.assignedOrderId = activeCook.id;
      const ratio =
        activeCook.cookDurationSec > 0 ? activeCook.cookProgressSec / activeCook.cookDurationSec : 0.5;

      if (ratio < 0.22) {
        agent.state = 'TO_FRIDGE';
        agent.carryingDishName = null;
        const target = this.pickNearestInteractTile(
          curGrid,
          this.grid.roleInteractTiles.fridge,
          claimedStationTiles
        );
        this.faceInteractTileIfArrived(agent, target, this.grid.roleTileFacing.fridge);
        this.setTarget(agent, target);
      } else if (ratio < 0.85) {
        const stationRole: BuildAssetRole =
          activeCook.station === 'drinkBar' ? 'drinkBar' : 'stove';
        const assigned = this.getAssignedStationSlotTile(staff);
        const stationTiles =
          assigned && assigned.role === stationRole
            ? [assigned.tile]
            : this.getUnitInteractTiles(stationRole, staffIdx);
        const preferred = stationTiles[0] ?? null;
        const target = this.pickPreferredOrNearestInteractTile(
          curGrid,
          preferred,
          stationTiles,
          claimedStationTiles
        );
        if (target) {
          const wc = gridToWorldCenter(target.gx, target.gz);
          const atStation = Math.hypot(agent.x - wc.x, agent.z - wc.z) < 0.35;
          agent.state = atStation ? 'COOKING' : 'TO_STATION';
          agent.carryingDishName = atStation ? null : activeCook.dishName;
          if (atStation) {
            this.faceInteractTileIfArrived(agent, target, this.grid.roleTileFacing[stationRole]);
          }
          this.setTarget(agent, target);
        }
      } else {
        agent.state = 'TO_PASS';
        agent.carryingDishName = activeCook.dishName;
        const target = this.pickNearestInteractTile(
          curGrid,
          this.getPassChefTiles(),
          claimedStationTiles
        );
        this.faceInteractTileIfArrived(
          agent,
          target,
          this.grid.passDropTiles.length > 0
            ? this.grid.passDropFacing
            : this.grid.roleTileFacing.passCounter
        );
        this.setTarget(agent, target);
      }
      return;
    }

    if (staff.role === 'WAITER') {
      const readyOrder =
        orders.find(
          (o) =>
            o.status === 'READY_TO_SERVE' &&
            o.assignedStaffId === staff.id &&
            !claimedOrderIds.has(o.id)
        ) ??
        orders.find(
          (o) =>
            o.status === 'READY_TO_SERVE' &&
            (!o.assignedStaffId || !activeStaffIds.has(o.assignedStaffId)) &&
            !claimedOrderIds.has(o.id)
        );

      if (!readyOrder) {
        agent.pickedUpOrderId = null;
        const dirtyTarget =
          dirtyTables.find(
            (d) => d.cleaningWaiterId === staff.id && !claimedDirtyTables.has(d.tableNumber)
          ) ??
          dirtyTables.find(
            (d) =>
              (!d.cleaningWaiterId || !activeStaffIds.has(d.cleaningWaiterId)) &&
              !claimedDirtyTables.has(d.tableNumber)
          );
        if (dirtyTarget) {
          claimedDirtyTables.add(dirtyTarget.tableNumber);
          agent.assignedOrderId = null;
          agent.tableNumber = dirtyTarget.tableNumber;
          agent.carryingDishName = null;
          const tTiles = this.grid.tableInteractTiles[dirtyTarget.tableNumber] ?? [];
          const target = this.pickNearestInteractTile(curGrid, tTiles, claimedStationTiles);
          if (target) {
            const wc = gridToWorldCenter(target.gx, target.gz);
            const atTable = Math.hypot(agent.x - wc.x, agent.z - wc.z) < 0.42;
            agent.state = atTable ? 'CLEANING' : 'TO_CLEAN';
            if (atTable) {
              const tw = this.getTableWorldPos(dirtyTarget.tableNumber);
              if (tw) {
                agent.facingRad = Math.atan2(tw.x - agent.x, tw.z - agent.z);
              }
            }
            this.setTarget(agent, target);
            return;
          }
        }

        agent.state = 'IDLE';
        agent.carryingDishName = null;
        agent.assignedOrderId = null;
        const passTiles = this.getPassWaiterTiles();
        const preferred = passTiles.length > 0 ? passTiles[staffIdx % passTiles.length] : null;
        const home =
          this.pickPreferredOrNearestInteractTile(curGrid, preferred, passTiles, claimedStationTiles) ??
          this.getDefaultHomeTile('WAITER', staffIdx);
        this.faceInteractTileIfArrived(
          agent,
          home,
          this.grid.passPickupTiles.length > 0
            ? this.grid.passPickupFacing
            : this.grid.roleTileFacing.passCounter
        );
        this.setTarget(agent, home);
        return;
      }

      claimedOrderIds.add(readyOrder.id);
      agent.assignedOrderId = readyOrder.id;
      agent.tableNumber = readyOrder.tableNumber;
      const serveProg = readyOrder.serveProgressSec ?? 0;
      const serveDur = readyOrder.serveDurationSec ?? 3.5;
      const ratio = serveDur > 0 ? serveProg / serveDur : 0.5;
      const passTarget = this.pickNearestInteractTile(curGrid, this.getPassWaiterTiles());
      const passWorld = passTarget ? gridToWorldCenter(passTarget.gx, passTarget.gz) : null;
      const distToPass = passWorld ? Math.hypot(agent.x - passWorld.x, agent.z - passWorld.z) : 0;

      // Require waiter to physically visit Pass Counter first unless already nearby or order is near completion
      if (agent.pickedUpOrderId !== readyOrder.id) {
        if (!passTarget || distToPass <= 0.65 || (ratio < 0.15 && distToPass <= 1.15) || ratio >= 0.72) {
          agent.pickedUpOrderId = readyOrder.id;
        }
      }

      if (agent.pickedUpOrderId !== readyOrder.id && passTarget) {
        claimedStationTiles.add(`${passTarget.gx},${passTarget.gz}`);
        agent.state = 'TO_PASS';
        agent.carryingDishName = null;
        this.setTarget(agent, passTarget);
      } else {
        const tTiles = this.grid.tableInteractTiles[readyOrder.tableNumber] ?? [];
        const target = this.pickNearestInteractTile(curGrid, tTiles, claimedStationTiles);
        agent.carryingDishName = readyOrder.dishName;
        if (target) {
          const wc = gridToWorldCenter(target.gx, target.gz);
          const atTable = Math.hypot(agent.x - wc.x, agent.z - wc.z) < 0.42;
          agent.state = atTable ? 'SERVING' : 'TO_TABLE';
          if (atTable) {
            const tw = this.getTableWorldPos(readyOrder.tableNumber);
            if (tw) {
              agent.facingRad = Math.atan2(tw.x - agent.x, tw.z - agent.z);
            }
          }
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
    const targetWorld = gridToWorldCenter(wp.gx, wp.gz, 1, 1, this.gridW, this.gridH);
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
            const nxWorld = ag.x + px;
            const nzWorld = ag.z + pz;
            const oldG = worldToGrid(ag.x, ag.z, this.gridW, this.gridH);
            const g = worldToGrid(nxWorld, nzWorld, this.gridW, this.gridH);
            if (this.grid.cells[g.gz][g.gx] === 'SOLID') return;
            if (
              (oldG.gx !== g.gx || oldG.gz !== g.gz) &&
              hasBlockingWallBetween(this.grid.blockedEdges, oldG.gx, oldG.gz, g.gx, g.gz)
            ) {
              return;
            }
            if (this.grid.blockedEdges.size > 0) {
              const u = nxWorld + this.gridW / 2 - g.gx;
              const v = nzWorld + this.gridH / 2 - g.gz;
              const pad = 0.16;
              if (u < pad && this.grid.blockedEdges.has(`v:${g.gx},${g.gz}`)) return;
              if (u > 1 - pad && this.grid.blockedEdges.has(`v:${g.gx + 1},${g.gz}`)) return;
              if (v < pad && this.grid.blockedEdges.has(`h:${g.gx},${g.gz}`)) return;
              if (v > 1 - pad && this.grid.blockedEdges.has(`h:${g.gx},${g.gz + 1}`)) return;
            }
            ag.x = nxWorld;
            ag.z = nzWorld;
          };
          tryMove(a, -nx * push, -nz * push);
          tryMove(b, nx * push, nz * push);
        }
      }
    }
  }
}
