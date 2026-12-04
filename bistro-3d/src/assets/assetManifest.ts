import type { DishArchetypeId } from './dishGroups';

/**
 * @file bistro-3d/src/assets/assetManifest.ts
 * @brief Central Asset Registry enabling 2-line swap from procedural low-poly blocks to .glb 3D models.
 */

export type FacilityAssetId =
  | 'stove_tier_1'
  | 'stove_tier_2'
  | 'stove_tier_3'
  | 'drink_bar_tier_1'
  | 'drink_bar_tier_2'
  | 'drink_bar_tier_3'
  | 'fridge_tier_1'
  | 'fridge_tier_2'
  | 'fridge_tier_3'
  | 'shipping_bin'
  | 'pass_counter'
  | 'pass_counter_brass'
  | 'register_desk'
  | 'register_pos_brass';

export type FurnitureAssetId =
  | 'dining_table'
  | 'dining_table_marble'
  | 'dining_table_booth'
  | 'dining_chair_wood'
  | 'dining_chair_velvet'
  | 'dining_chair_sofa'
  | 'flower_vase'
  | 'menu_board'
  | 'review_board'
  | 'staff_board';

export type DecorAssetId =
  | 'decor_kitchen_wall'
  | 'decor_prep_island'
  | 'decor_copper_pot_rack'
  | 'decor_spice_shelf'
  | 'decor_dish_sink'
  | 'decor_range_hood'
  | 'decor_wine_barrel'
  | 'decor_knife_board'
  | 'decor_espresso_cart'
  | 'decor_herb_box'
  | 'decor_chalkboard'
  | 'decor_olive_tree'
  | 'decor_bamboo_screen'
  | 'decor_lantern_cluster'
  | 'decor_brass_lamp'
  | 'decor_runner_rug'
  | 'decor_gramophone'
  | 'decor_koi_fountain'
  | 'decor_dessert_case'
  | 'decor_flower_stand';

export type StaffAssetId =
  | 'chef_r1'
  | 'chef_r2'
  | 'chef_r3'
  | 'chef_r4'
  | 'barista_r1'
  | 'barista_r2'
  | 'barista_r3'
  | 'barista_r4'
  | 'waiter_r1'
  | 'waiter_r2'
  | 'waiter_r3'
  | 'waiter_r4';

export type CustomerAssetId = 'customer_regular' | 'customer_critic' | 'customer_tourist';

export type AssetId =
  | FacilityAssetId
  | FurnitureAssetId
  | DecorAssetId
  | StaffAssetId
  | CustomerAssetId
  | DishArchetypeId;

export type AssetCategory = 'facility' | 'furniture' | 'decor' | 'staff' | 'customer' | 'dish';

export interface AssetManifestEntry {
  id: AssetId;
  category: AssetCategory;
  mode: 'procedural' | 'glb';
  glbUrl: string;
  scale: [number, number, number];
  positionOffset: [number, number, number];
  rotationOffset: [number, number, number];
  boundsMeters: [number, number, number];
  animationMap?: Record<string, string>;
  notes: string;
}

const DEFAULT_SCALE: [number, number, number] = [1, 1, 1];
const ZERO_VEC: [number, number, number] = [0, 0, 0];

const STAFF_ANIMS = {
  idle: 'Idle',
  walk: 'Walk',
  cook: 'Cook',
  mix: 'Mix',
  carry: 'Carry',
  tired: 'Tired',
};

const CUSTOMER_ANIMS = {
  idle: 'SitIdle',
  eat: 'Eat',
};

export const ASSET_MANIFEST: Record<AssetId, AssetManifestEntry> = {
  // Facilities
  stove_tier_1: {
    id: 'stove_tier_1',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/stove_tier_1.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [2.0, 1.5, 1.0],
    notes: 'Bếp gas Tier 1 (2×1m, mặc định)',
  },
  stove_tier_2: {
    id: 'stove_tier_2',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/stove_tier_2.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [3.0, 2.2, 1.0],
    notes: 'Bếp inox công nghiệp + máy hút mùi Tier 2 (3×1m)',
  },
  stove_tier_3: {
    id: 'stove_tier_3',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/stove_tier_3.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [4.0, 2.3, 1.0],
    notes: 'Bếp Fine-Dining đồng/đá cẩm thạch Tier 3 (4×1m)',
  },
  drink_bar_tier_1: {
    id: 'drink_bar_tier_1',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/drink_bar_tier_1.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 1.3, 1.0],
    notes: 'Quầy trà chanh Tier 1 (1×1m)',
  },
  drink_bar_tier_2: {
    id: 'drink_bar_tier_2',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/drink_bar_tier_2.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [2.0, 1.4, 1.0],
    notes: 'Quầy sinh tố & máy xay Tier 2 (2×1m)',
  },
  drink_bar_tier_3: {
    id: 'drink_bar_tier_3',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/drink_bar_tier_3.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [3.0, 1.5, 1.0],
    notes: 'Quầy Bar rượu vang & tủ kính Tier 3 (3×1m)',
  },
  fridge_tier_1: {
    id: 'fridge_tier_1',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/fridge_tier_1.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 1.9, 1.0],
    notes: 'Tủ lạnh 1×1m',
  },
  fridge_tier_2: {
    id: 'fridge_tier_2',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/fridge_tier_2.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 2.05, 1.0],
    notes: 'Tủ lạnh đôi inox 1×1m',
  },
  fridge_tier_3: {
    id: 'fridge_tier_3',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/fridge_tier_3.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [2.0, 2.25, 1.0],
    notes: 'Kho lạnh công nghiệp 2×1m',
  },
  shipping_bin: {
    id: 'shipping_bin',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/shipping_bin.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 0.85, 1.0],
    notes: 'Thùng Shipping Bin kết nối Vườn',
  },
  register_desk: {
    id: 'register_desk',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/register_desk.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [2.0, 1.25, 1.0],
    notes: 'Quầy thu ngân & ROI Dashboard (2×1m)',
  },
  pass_counter: {
    id: 'pass_counter',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/pass_counter.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [2.0, 1.4, 1.0],
    notes: 'Quầy ra món Pass Counter nối Bếp và Phòng ăn (2×1m)',
  },
  pass_counter_brass: {
    id: 'pass_counter_brass',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/pass_counter_brass.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [2.0, 1.4, 1.0],
    notes: 'Quầy ra món đèn hâm đồng cao cấp (2×1m)',
  },
  register_pos_brass: {
    id: 'register_pos_brass',
    category: 'facility',
    mode: 'procedural',
    glbUrl: '/models/facilities/register_pos_brass.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [2.0, 1.3, 1.0],
    notes: 'Quầy thu ngân POS đồng cổ cao cấp (2×1m)',
  },

  // 20 Kitchen, Wall & Dining Decor Assets (2-line swappable to .glb)
  decor_kitchen_wall: {
    id: 'decor_kitchen_wall',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_kitchen_wall.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.96, 1.35, 0.22],
    notes: 'Vách lửng gạch/gỗ ngăn mùi bếp',
  },
  decor_prep_island: {
    id: 'decor_prep_island',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_prep_island.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.9, 0.95, 0.9],
    notes: 'Đảo sơ chế thép inox',
  },
  decor_copper_pot_rack: {
    id: 'decor_copper_pot_rack',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_copper_pot_rack.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.9, 0.6, 0.8],
    notes: 'Giá treo nồi đồng trên cao',
  },
  decor_spice_shelf: {
    id: 'decor_spice_shelf',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_spice_shelf.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.85, 1.45, 0.55],
    notes: 'Kệ gia vị & thảo mộc bếp',
  },
  decor_dish_sink: {
    id: 'decor_dish_sink',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_dish_sink.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.9, 1.1, 0.8],
    notes: 'Bồn rửa công nghiệp 2 ngăn',
  },
  decor_range_hood: {
    id: 'decor_range_hood',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_range_hood.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.9, 0.75, 0.85],
    notes: 'Máy hút mùi đồng treo trần',
  },
  decor_wine_barrel: {
    id: 'decor_wine_barrel',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_wine_barrel.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.75, 0.95, 0.75],
    notes: 'Thùng rượu gỗ sồi ủ gia vị',
  },
  decor_knife_board: {
    id: 'decor_knife_board',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_knife_board.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.75, 0.45, 0.2],
    notes: 'Bảng nam châm dao bếp Nhật',
  },
  decor_espresso_cart: {
    id: 'decor_espresso_cart',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_espresso_cart.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.88, 1.28, 0.76],
    notes: 'Xe đẩy Espresso thủ công',
  },
  decor_herb_box: {
    id: 'decor_herb_box',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_herb_box.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.82, 0.78, 0.72],
    notes: 'Khay trồng rau thơm cạnh bếp',
  },
  decor_chalkboard: {
    id: 'decor_chalkboard',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_chalkboard.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.72, 1.25, 0.3],
    notes: 'Bảng thực đơn viết phấn',
  },
  decor_olive_tree: {
    id: 'decor_olive_tree',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_olive_tree.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.85, 1.75, 0.85],
    notes: 'Cây Ô-liu chậu gốm',
  },
  decor_bamboo_screen: {
    id: 'decor_bamboo_screen',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_bamboo_screen.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.92, 1.55, 0.25],
    notes: 'Vách ngăn tre nứa',
  },
  decor_lantern_cluster: {
    id: 'decor_lantern_cluster',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_lantern_cluster.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.7, 0.8, 0.7],
    notes: 'Chùm đèn lồng Izakaya treo cao',
  },
  decor_brass_lamp: {
    id: 'decor_brass_lamp',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_brass_lamp.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.55, 1.7, 0.55],
    notes: 'Đèn sàn đồng cổ',
  },
  decor_runner_rug: {
    id: 'decor_runner_rug',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_runner_rug.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.85, 0.04, 0.85],
    notes: 'Thảm dệt lối đi 2x1',
  },
  decor_gramophone: {
    id: 'decor_gramophone',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_gramophone.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.7, 1.32, 0.7],
    notes: 'Máy hát đĩa cổ trên kệ gỗ',
  },
  decor_koi_fountain: {
    id: 'decor_koi_fountain',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_koi_fountain.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.88, 0.85, 0.88],
    notes: 'Tiểu cảnh thác nước mini',
  },
  decor_dessert_case: {
    id: 'decor_dessert_case',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_dessert_case.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.9, 1.25, 0.78],
    notes: 'Tủ kính bánh ngọt tráng miệng',
  },
  decor_flower_stand: {
    id: 'decor_flower_stand',
    category: 'decor',
    mode: 'procedural',
    glbUrl: '/models/decor/decor_flower_stand.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.85, 1.4, 0.75],
    notes: 'Kệ hoa tươi chào khách',
  },

  // Furniture & Interactive Boards
  dining_table: {
    id: 'dining_table',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/dining_table.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 0.85, 1.0],
    notes: 'Bàn gỗ vuông 1×1m hỗ trợ nối 4 hướng',
  },
  dining_table_marble: {
    id: 'dining_table_marble',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/dining_table_marble.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 0.85, 1.0],
    notes: 'Bàn tròn đá cẩm thạch 1×1m độc lập',
  },
  dining_table_booth: {
    id: 'dining_table_booth',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/dining_table_booth.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 0.85, 1.0],
    notes: 'Bàn dài Fine-Dining viền đồng 1×1m nối 4 hướng',
  },
  dining_chair_wood: {
    id: 'dining_chair_wood',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/dining_chair_wood.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 0.95, 1.0],
    notes: 'Ghế đơn gỗ Bistro 1×1m',
  },
  dining_chair_velvet: {
    id: 'dining_chair_velvet',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/dining_chair_velvet.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 0.95, 1.0],
    notes: 'Ghế đơn đệm nỉ Café 1×1m',
  },
  dining_chair_sofa: {
    id: 'dining_chair_sofa',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/dining_chair_sofa.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.0, 0.95, 1.0],
    notes: 'Ghế Sofa nhung nối dài 2 bên 1×1m',
  },
  flower_vase: {
    id: 'flower_vase',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/flower_vase.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.24, 0.36, 0.24],
    notes: 'Bình hoa tươi từ Flower Backyard',
  },
  menu_board: {
    id: 'menu_board',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/menu_board.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.2, 1.4, 2.0],
    notes: 'Bảng Menu treo tường',
  },
  review_board: {
    id: 'review_board',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/review_board.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.2, 1.2, 1.6],
    notes: 'Bảng Sao Đánh Giá khách hàng',
  },
  staff_board: {
    id: 'staff_board',
    category: 'furniture',
    mode: 'procedural',
    glbUrl: '/models/furniture/staff_board.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [1.8, 1.2, 0.2],
    notes: 'Bảng Quản lý Nhân sự & Ca trực',
  },

  // Staff Workforce v2 Avatars (3 roles × 4 ranks)
  chef_r1: {
    id: 'chef_r1',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/chef_r1.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.65, 1.45, 0.65],
    animationMap: STAFF_ANIMS,
    notes: 'Đầu Bếp Bậc 1 (Tập sự)',
  },
  chef_r2: {
    id: 'chef_r2',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/chef_r2.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.65, 1.5, 0.65],
    animationMap: STAFF_ANIMS,
    notes: 'Đầu Bếp Bậc 2 (Chính thức)',
  },
  chef_r3: {
    id: 'chef_r3',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/chef_r3.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.65, 1.55, 0.65],
    animationMap: STAFF_ANIMS,
    notes: 'Đầu Bếp Bậc 3 (Chuyên gia)',
  },
  chef_r4: {
    id: 'chef_r4',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/chef_r4.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.7, 1.65, 0.7],
    animationMap: STAFF_ANIMS,
    notes: 'Đầu Bếp Bậc 4 (Bậc thầy)',
  },
  barista_r1: {
    id: 'barista_r1',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/barista_r1.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.62, 1.44, 0.62],
    animationMap: STAFF_ANIMS,
    notes: 'Pha Chế Bậc 1 (Tập sự)',
  },
  barista_r2: {
    id: 'barista_r2',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/barista_r2.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.62, 1.48, 0.62],
    animationMap: STAFF_ANIMS,
    notes: 'Pha Chế Bậc 2 (Chính thức)',
  },
  barista_r3: {
    id: 'barista_r3',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/barista_r3.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.64, 1.52, 0.64],
    animationMap: STAFF_ANIMS,
    notes: 'Pha Chế Bậc 3 (Chuyên gia)',
  },
  barista_r4: {
    id: 'barista_r4',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/barista_r4.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.66, 1.6, 0.66],
    animationMap: STAFF_ANIMS,
    notes: 'Pha Chế Bậc 4 (Bậc thầy)',
  },
  waiter_r1: {
    id: 'waiter_r1',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/waiter_r1.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.6, 1.42, 0.6],
    animationMap: STAFF_ANIMS,
    notes: 'Phục Vụ Bậc 1 (Tập sự)',
  },
  waiter_r2: {
    id: 'waiter_r2',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/waiter_r2.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.6, 1.44, 0.6],
    animationMap: STAFF_ANIMS,
    notes: 'Phục Vụ Bậc 2 (Chính thức)',
  },
  waiter_r3: {
    id: 'waiter_r3',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/waiter_r3.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.62, 1.5, 0.62],
    animationMap: STAFF_ANIMS,
    notes: 'Phục Vụ Bậc 3 (Chuyên gia)',
  },
  waiter_r4: {
    id: 'waiter_r4',
    category: 'staff',
    mode: 'procedural',
    glbUrl: '/models/staff/waiter_r4.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.65, 1.58, 0.65],
    animationMap: STAFF_ANIMS,
    notes: 'Phục Vụ Bậc 4 (Bậc thầy)',
  },

  // Customer Archetypes (3)
  customer_regular: {
    id: 'customer_regular',
    category: 'customer',
    mode: 'procedural',
    glbUrl: '/models/customers/customer_regular.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.6, 1.35, 0.6],
    animationMap: CUSTOMER_ANIMS,
    notes: 'Khách quen thường',
  },
  customer_critic: {
    id: 'customer_critic',
    category: 'customer',
    mode: 'procedural',
    glbUrl: '/models/customers/customer_critic.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.6, 1.4, 0.6],
    animationMap: CUSTOMER_ANIMS,
    notes: 'Food Critic',
  },
  customer_tourist: {
    id: 'customer_tourist',
    category: 'customer',
    mode: 'procedural',
    glbUrl: '/models/customers/customer_tourist.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.6, 1.4, 0.6],
    animationMap: CUSTOMER_ANIMS,
    notes: 'Khách Tây / Du khách',
  },

  // 10 Dish Archetypes
  dish_soup_bowl: {
    id: 'dish_soup_bowl',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_soup_bowl.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.34, 0.18, 0.34],
    notes: 'Tô phở / bún / canh / súp / cháo',
  },
  dish_rice_grill: {
    id: 'dish_rice_grill',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_rice_grill.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.38, 0.14, 0.38],
    notes: 'Đĩa cơm tấm / vịt quay / bít tết',
  },
  dish_seafood: {
    id: 'dish_seafood',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_seafood.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.42, 0.16, 0.3],
    notes: 'Đĩa hải sản / tôm càng / cá / ốc',
  },
  dish_pasta: {
    id: 'dish_pasta',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_pasta.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.36, 0.15, 0.36],
    notes: 'Đĩa Pasta / Mac & Cheese',
  },
  dish_platter: {
    id: 'dish_platter',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_platter.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.44, 0.14, 0.3],
    notes: 'Khay gỗ Sushi / Phô mai rượu vang',
  },
  dish_bakery_pizza: {
    id: 'dish_bakery_pizza',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_bakery_pizza.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.42, 0.12, 0.42],
    notes: 'Pizza / Bánh mì bơ tỏi / Bánh mật ong',
  },
  dish_salad: {
    id: 'dish_salad',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_salad.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.34, 0.16, 0.34],
    notes: 'Bát Salad cải xoong',
  },
  dish_tea_juice: {
    id: 'dish_tea_juice',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_tea_juice.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.16, 0.28, 0.16],
    notes: 'Ly trà / nước ép trái cây',
  },
  dish_smoothie_boba: {
    id: 'dish_smoothie_boba',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_smoothie_boba.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.16, 0.3, 0.16],
    notes: 'Ly sinh tố / trà sữa kem cheese',
  },
  dish_wine_dessert: {
    id: 'dish_wine_dessert',
    category: 'dish',
    mode: 'procedural',
    glbUrl: '/models/dishes/dish_wine_dessert.glb',
    scale: DEFAULT_SCALE,
    positionOffset: ZERO_VEC,
    rotationOffset: ZERO_VEC,
    boundsMeters: [0.18, 0.32, 0.18],
    notes: 'Ly rượu vang / ly kem',
  },
};

export function getAssetEntry(id: AssetId): AssetManifestEntry {
  return ASSET_MANIFEST[id];
}
