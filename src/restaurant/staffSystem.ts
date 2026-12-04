/**
 * @file src/restaurant/staffSystem.ts
 * @brief Pure TypeScript Workforce v2 Staff Management System for AveroVerse Bistro.
 *
 * Replaces legacy Gacha completely with a scalable, deep tycoon workforce model:
 * - 3 specialized roles: `chef` (Stove/Food), `barista` (Drink Bar/Drinks), `waiter` (Register/Service & Cleaning)
 * - Scaling roster cap tied to physical expansion level & Bistro level (8 -> 40+ staff)
 * - Transparent cycle-based Recruitment Board scaled by restaurant prestige (Level + Rating + Ambience)
 * - 4 core stats (`speed`, `technique`, `hospitality`, `stamina`), 14 role & leadership traits
 * - Experience auto-leveling (Lv.1..50), paid stat training, 4-tier Career Promotion (Rank 1..4)
 * - Energy/Stamina (0..100%) with optional Auto-Rotate Shift swapping tired staff with rested bench staff
 */

export type StaffRole = 'chef' | 'barista' | 'waiter';
export type StaffRank = 1 | 2 | 3 | 4;
export type StaffStatKey = 'speed' | 'technique' | 'hospitality' | 'stamina';

export interface StaffStats {
  /** Cooking / mixing / walking / cleaning throughput (1..100). */
  speed: number;
  /** Culinary / drink craft quality boosting 5★ chance & quality tip/price (1..100). */
  technique: number;
  /** Customer warmth slowing patience decay & boosting tips (1..100). */
  hospitality: number;
  /** Energy endurance during shifts & faster off-duty recovery (1..100). */
  stamina: number;
}

export type StaffTraitId =
  | 'wok_master'
  | 'fine_dining_touch'
  | 'thrifty_prep'
  | 'rush_focus'
  | 'latte_artist'
  | 'signature_blend'
  | 'cool_under_pressure'
  | 'swift_runner'
  | 'flash_busser'
  | 'warm_smile'
  | 'vip_charmer'
  | 'head_chef_aura'
  | 'floor_captain_aura'
  | 'iron_will';

export interface StaffTraitSpec {
  id: StaffTraitId;
  name: string;
  role: StaffRole | 'any';
  minRank: StaffRank;
  icon: string;
  desc: string;
}

export interface StaffRankMeta {
  rank: StaffRank;
  label: string;
  shortLabel: string;
  colorHex: string;
  statCap: number;
  maxTrain: number;
  maxTraits: number;
  promoteAtLevel: number | null;
  promoteCostVnd: number;
  baseSalaryVnd: number;
  baseHireCostVnd: number;
}

export interface StaffStationSlot {
  itemUid: string;
  slotIndex: number;
}

export interface RestaurantStaffMember {
  id: string;
  name: string;
  role: StaffRole;
  rank: StaffRank;
  avatar: string;
  appearanceSeed: number;
  level: number;
  xp: number;
  stats: StaffStats;
  trainCount: number;
  traits: StaffTraitId[];
  /** Current shift stamina (0..100). Below 25 triggers fatigue (-30% speed). */
  energy: number;
  hireCostVnd: number;
  cycleSalaryVnd: number;
  assigned: boolean;
  station?: StaffStationSlot | null;
  unpaid: boolean;
  busyOrderId: string | null;
}

export interface StaffCandidate {
  candidateId: string;
  name: string;
  role: StaffRole;
  rank: StaffRank;
  avatar: string;
  appearanceSeed: number;
  level: number;
  stats: StaffStats;
  traits: StaffTraitId[];
  hireCostVnd: number;
  cycleSalaryVnd: number;
}

export interface StaffRecruitmentPoolState {
  cycle: number;
  refreshCount: number;
  candidates: StaffCandidate[];
}

export const STAFF_SYSTEM_VERSION = 2;
export const MAX_STAFF_LEVEL = 50;
export const STAFF_EXHAUSTED_THRESHOLD = 25;
export const STAFF_RESTED_THRESHOLD = 75;
export const RECRUITMENT_POOL_SIZE = 6;

export const STAFF_ROLE_LABELS: Record<StaffRole, { label: string; icon: string; stationHint: string }> = {
  chef: { label: 'Đầu bếp', icon: '👨‍🍳', stationHint: 'Bếp Nấu' },
  barista: { label: 'Pha chế', icon: '🧋', stationHint: 'Quầy Pha Chế' },
  waiter: { label: 'Phục vụ', icon: '🧑‍💼', stationHint: 'Quầy Thu Ngân & Sảnh' },
};

export const STAFF_STAT_LABELS: Record<StaffStatKey, { label: string; short: string; icon: string }> = {
  speed: { label: 'Tốc độ', short: 'TĐ', icon: '⚡' },
  technique: { label: 'Tay nghề', short: 'TN', icon: '🎯' },
  hospitality: { label: 'Hiếu khách', short: 'HK', icon: '💛' },
  stamina: { label: 'Thể lực', short: 'TL', icon: '🔋' },
};

export const STAFF_RANK_META: Record<StaffRank, StaffRankMeta> = {
  1: {
    rank: 1,
    label: 'Tập sự',
    shortLabel: 'Bậc I',
    colorHex: '#78716c',
    statCap: 55,
    maxTrain: 3,
    maxTraits: 1,
    promoteAtLevel: 8,
    promoteCostVnd: 900_000,
    baseSalaryVnd: 85_000,
    baseHireCostVnd: 260_000,
  },
  2: {
    rank: 2,
    label: 'Chính thức',
    shortLabel: 'Bậc II',
    colorHex: '#0284c7',
    statCap: 72,
    maxTrain: 6,
    maxTraits: 2,
    promoteAtLevel: 18,
    promoteCostVnd: 2_800_000,
    baseSalaryVnd: 165_000,
    baseHireCostVnd: 850_000,
  },
  3: {
    rank: 3,
    label: 'Chuyên viên',
    shortLabel: 'Bậc III',
    colorHex: '#9333ea',
    statCap: 88,
    maxTrain: 10,
    maxTraits: 3,
    promoteAtLevel: 32,
    promoteCostVnd: 7_500_000,
    baseSalaryVnd: 310_000,
    baseHireCostVnd: 2_400_000,
  },
  4: {
    rank: 4,
    label: 'Bậc thầy',
    shortLabel: 'Bậc IV',
    colorHex: '#d97706',
    statCap: 100,
    maxTrain: 15,
    maxTraits: 3,
    promoteAtLevel: null,
    promoteCostVnd: 0,
    baseSalaryVnd: 520_000,
    baseHireCostVnd: 6_200_000,
  },
};

export const STAFF_TRAITS: Record<StaffTraitId, StaffTraitSpec> = {
  wok_master: {
    id: 'wok_master',
    name: 'Chảo Lửa',
    role: 'chef',
    minRank: 1,
    icon: '🔥',
    desc: '+20% tốc độ nấu món ăn nóng tại Bếp',
  },
  fine_dining_touch: {
    id: 'fine_dining_touch',
    name: 'Fine-Dining',
    role: 'chef',
    minRank: 2,
    icon: '🍽️',
    desc: '+15% tốc độ món Tier 3 & +6% giá trị món',
  },
  thrifty_prep: {
    id: 'thrifty_prep',
    name: 'Tiết Kiệm Bếp',
    role: 'chef',
    minRank: 1,
    icon: '🥬',
    desc: '15% cơ hội hoàn lại nguyên liệu khi nấu xong',
  },
  rush_focus: {
    id: 'rush_focus',
    name: 'Vững Tâm Rush',
    role: 'chef',
    minRank: 2,
    icon: '⚡',
    desc: '+12% tốc độ & miễn giảm tốc mệt mỏi giờ Cao điểm',
  },
  latte_artist: {
    id: 'latte_artist',
    name: 'Nghệ Nhân Bar',
    role: 'barista',
    minRank: 1,
    icon: '🧋',
    desc: '+25% tốc độ pha chế đồ uống',
  },
  signature_blend: {
    id: 'signature_blend',
    name: 'Công Thức Độc Bản',
    role: 'barista',
    minRank: 1,
    icon: '✨',
    desc: '+10% tiền tip cho mọi đơn đồ uống',
  },
  cool_under_pressure: {
    id: 'cool_under_pressure',
    name: 'Bền Bỉ Quầy Bar',
    role: 'barista',
    minRank: 2,
    icon: '🧊',
    desc: 'Giảm 35% hao hụt thể lực trong Rush Hour',
  },
  swift_runner: {
    id: 'swift_runner',
    name: 'Chạy Bàn Thần Tốc',
    role: 'waiter',
    minRank: 1,
    icon: '💨',
    desc: '+22% tốc độ bưng món & di chuyển trên sảnh',
  },
  flash_busser: {
    id: 'flash_busser',
    name: 'Dọn Bàn Chớp Nhoáng',
    role: 'waiter',
    minRank: 1,
    icon: '🧹',
    desc: '+40% tốc độ dọn bàn bẩn',
  },
  warm_smile: {
    id: 'warm_smile',
    name: 'Nụ Cười Hiếu Khách',
    role: 'waiter',
    minRank: 2,
    icon: '😊',
    desc: 'Làm chậm 15% tốc độ tụt kiên nhẫn của khách',
  },
  vip_charmer: {
    id: 'vip_charmer',
    name: 'Chiều Khách VIP',
    role: 'waiter',
    minRank: 2,
    icon: '🎩',
    desc: '+15% tiền tip từ Food Critic & Khách Tây',
  },
  head_chef_aura: {
    id: 'head_chef_aura',
    name: 'Bếp Trưởng Dẫn Dắt',
    role: 'chef',
    minRank: 3,
    icon: '👑',
    desc: 'Aura: +8% tốc độ cho toàn bộ Đầu bếp & Pha chế đang trực',
  },
  floor_captain_aura: {
    id: 'floor_captain_aura',
    name: 'Quản Lý Sảnh',
    role: 'waiter',
    minRank: 3,
    icon: '🌟',
    desc: 'Aura: +6% tip & -10% tụt kiên nhẫn toàn sảnh',
  },
  iron_will: {
    id: 'iron_will',
    name: 'Thể Lực Thép',
    role: 'any',
    minRank: 2,
    icon: '💪',
    desc: 'Hồi thể lực nhanh hơn 30% & giảm hao thể lực 20%',
  },
};

export const STAFF_TRAIT_LIST: StaffTraitSpec[] = Object.values(STAFF_TRAITS);

const CHEF_NAMES = [
  'Minh Quân',
  'Đức Hùng',
  'Quốc Bảo',
  'Tuấn Kiệt',
  'Khánh Vy',
  'Kenji Sato',
  'Pierre Laurent',
  'Hoàng Nam',
  'Ngọc Anh',
  'Gia Huy',
  'Thanh Tùng',
  'Hải Đăng',
];

const BARISTA_NAMES = [
  'Thanh Thảo',
  'Nhật Linh',
  'Bảo Trâm',
  'Hữu Phước',
  'Mỹ Duyên',
  'Yuki Tanaka',
  'Chí Công',
  'Phương Nhi',
  'Tấn Phát',
  'Khả Hân',
  'Minh Châu',
  'Quang Vinh',
];

const WAITER_NAMES = [
  'Hoài An',
  'Thùy Linh',
  'Văn Khải',
  'Kim Ngân',
  'Élodie Trần',
  'Charles Vũ',
  'Anh Thư',
  'Trung Hiếu',
  'Diễm My',
  'Đình Phong',
  'Bích Ngọc',
  'Hồng Phúc',
];

const ROLE_AVATARS: Record<StaffRole, readonly string[]> = {
  chef: ['👨‍🍳', '🧑🏻‍🍳', '👩‍🍳', '🧑‍🍳'],
  barista: ['🧋', '☕', '🍸', '🍹'],
  waiter: ['🧑‍💼', '👩', '🤵', '🧑'],
};

function fnv1aHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRng(seedStr: string): () => number {
  let a = fnv1aHash(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Total roster cap (on-duty + rested bench) scaling dynamically with physical expansion & Bistro level.
 */
export function computeRosterCap(level: number, expansionLevel: number): number {
  const safeLevel = Math.max(1, Math.floor(level || 1));
  const safeExp = Math.max(0, Math.floor(expansionLevel || 0));
  return 8 + safeExp * 6 + Math.floor((safeLevel - 1) / 5) * 2;
}

/**
 * Computes restaurant recruitment prestige from Level, Rating, and Ambience score,
 * controlling the probability distribution of higher-rank candidates on the Hiring Board.
 */
export function computeRecruitmentPrestige(
  level: number,
  rating: number,
  ambienceScore: number,
): {
  score: number;
  tierLabel: string;
  rankWeights: Record<StaffRank, number>;
} {
  const safeLvl = Math.max(1, level || 1);
  const safeRating = Math.max(1, Math.min(5, rating || 4));
  const safeAmb = Math.max(0, Math.min(100, ambienceScore || 20));
  const score = Math.round(
    Math.min(100, safeLvl * 2.2 + (safeRating - 2.5) * 14 + safeAmb * 0.42),
  );

  if (safeLvl >= 15 && safeRating >= 4.6 && safeAmb >= 70) {
    return {
      score,
      tierLabel: 'Đẳng cấp Michelin',
      rankWeights: { 1: 0.14, 2: 0.34, 3: 0.34, 4: 0.18 },
    };
  }
  if (safeLvl >= 8 && safeRating >= 4.2 && safeAmb >= 48) {
    return {
      score,
      tierLabel: 'Nhà hàng Danh tiếng',
      rankWeights: { 1: 0.28, 2: 0.42, 3: 0.24, 4: 0.06 },
    };
  }
  if (safeLvl >= 3 && safeRating >= 3.8 && safeAmb >= 30) {
    return {
      score,
      tierLabel: 'Quán Quen Uy Tín',
      rankWeights: { 1: 0.52, 2: 0.36, 3: 0.12, 4: 0 },
    };
  }
  return {
    score,
    tierLabel: 'Bistro Khởi Nghiệp',
    rankWeights: { 1: 0.78, 2: 0.22, 3: 0, 4: 0 },
  };
}

export function getCandidateRefreshCost(refreshCount: number): number {
  return 80_000 + Math.max(0, Math.floor(refreshCount || 0)) * 60_000;
}

export function getStaffXpForNextLevel(level: number): number {
  const safeLvl = Math.max(1, Math.floor(level || 1));
  return 60 + (safeLvl - 1) * 35;
}

function pickRankFromWeights(weights: Record<StaffRank, number>, r: number): StaffRank {
  let acc = weights[1];
  if (r < acc) return 1;
  acc += weights[2];
  if (r < acc) return 2;
  acc += weights[3];
  if (r < acc) return 3;
  return 4;
}

export function pickTraitsForRoleAndRank(
  role: StaffRole,
  rank: StaffRank,
  existing: StaffTraitId[],
  targetCount: number,
  rng: () => number,
): StaffTraitId[] {
  const out = [...existing];
  const eligible = STAFF_TRAIT_LIST.filter(
    (t) =>
      (t.role === role || t.role === 'any') &&
      t.minRank <= rank &&
      !out.includes(t.id),
  );
  // Prefer role-specific high-rank traits first
  const pool = [...eligible];
  while (out.length < targetCount && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    const chosen = pool.splice(idx, 1)[0];
    if (chosen) out.push(chosen.id);
  }
  return out;
}

function buildRoleWeightedStats(role: StaffRole, rank: StaffRank, rng: () => number): StaffStats {
  const baseMin = rank === 1 ? 22 : rank === 2 ? 38 : rank === 3 ? 54 : 68;
  const spread = rank === 1 ? 16 : rank === 2 ? 18 : rank === 3 ? 18 : 20;
  const cap = STAFF_RANK_META[rank].statCap;
  const roll = (bonus = 0) =>
    Math.min(cap, Math.max(12, Math.round(baseMin + bonus + rng() * spread)));

  if (role === 'chef') {
    return {
      speed: roll(5),
      technique: roll(7),
      hospitality: roll(-6),
      stamina: roll(3),
    };
  }
  if (role === 'barista') {
    return {
      speed: roll(6),
      technique: roll(6),
      hospitality: roll(2),
      stamina: roll(0),
    };
  }
  return {
    speed: roll(6),
    technique: roll(-4),
    hospitality: roll(8),
    stamina: roll(4),
  };
}

/**
 * Deterministically generates Recruitment Board candidates for the current server cycle & refresh count.
 * Always guarantees at least 1 chef, 1 barista, and 1 waiter when `count >= 3`.
 */
export function generateRecruitmentCandidates(
  seedKey: string,
  count: number,
  level: number,
  rating: number,
  ambienceScore: number,
): StaffCandidate[] {
  const rng = createSeededRng(seedKey);
  const prestige = computeRecruitmentPrestige(level, rating, ambienceScore);
  const roles: StaffRole[] = [];
  const guaranteed: StaffRole[] = ['chef', 'barista', 'waiter'];
  for (let i = 0; i < count; i += 1) {
    if (i < guaranteed.length) {
      roles.push(guaranteed[i]);
    } else {
      const r = rng();
      roles.push(r < 0.36 ? 'chef' : r < 0.64 ? 'barista' : 'waiter');
    }
  }

  const usedNames = new Set<string>();
  const candidates: StaffCandidate[] = [];

  for (let i = 0; i < roles.length; i += 1) {
    const role = roles[i];
    const rank = pickRankFromWeights(prestige.rankWeights, rng());
    const meta = STAFF_RANK_META[rank];
    const namePool = role === 'chef' ? CHEF_NAMES : role === 'barista' ? BARISTA_NAMES : WAITER_NAMES;

    let chosenName = namePool[Math.floor(rng() * namePool.length)] ?? 'Nhân viên';
    if (usedNames.has(chosenName)) {
      const alt = namePool.find((n) => !usedNames.has(n));
      if (alt) chosenName = alt;
    }
    usedNames.add(chosenName);

    const avatars = ROLE_AVATARS[role];
    const avatar = avatars[Math.floor(rng() * avatars.length)] ?? '🧑';
    const stats = buildRoleWeightedStats(role, rank, rng);
    const avgStat = (stats.speed + stats.technique + stats.hospitality + stats.stamina) / 4;
    const traitCount = rank === 1 ? 1 : rank === 2 ? (rng() < 0.65 ? 2 : 1) : rank === 3 ? 2 : 3;
    const traits = pickTraitsForRoleAndRank(role, rank, [], traitCount, rng);

    const startLevel =
      rank === 1
        ? 1 + Math.floor(rng() * 3)
        : rank === 2
          ? 8 + Math.floor(rng() * 5)
          : rank === 3
            ? 18 + Math.floor(rng() * 6)
            : 32 + Math.floor(rng() * 6);

    const statFactor = 0.85 + avgStat / 120;
    const hireCostVnd = Math.round((meta.baseHireCostVnd * statFactor) / 10_000) * 10_000;
    const cycleSalaryVnd = Math.round((meta.baseSalaryVnd * statFactor) / 5_000) * 5_000;
    const appearanceSeed = Math.floor(rng() * 1_000_000);

    candidates.push({
      candidateId: `cand_${fnv1aHash(`${seedKey}:${i}:${chosenName}`).toString(36)}`,
      name: chosenName,
      role,
      rank,
      avatar,
      appearanceSeed,
      level: startLevel,
      stats,
      traits,
      hireCostVnd,
      cycleSalaryVnd,
    });
  }

  return candidates;
}

/**
 * Clean Workforce v2 starter team aligned 1-to-1 with `createDefaultBistroLayout` stations:
 * 1 Chef (`init_stove_1:0`), 1 Barista (`init_bar_1:0`), 2 Waiters (`init_reg_1:0` & `init_reg_1:1`).
 */
export function createStarterStaffRoster(): RestaurantStaffMember[] {
  return [
    {
      id: 'staff-start-chef-1',
      name: 'Bếp Minh Quân',
      role: 'chef',
      rank: 1,
      avatar: '👨‍🍳',
      appearanceSeed: 101,
      level: 1,
      xp: 0,
      stats: { speed: 34, technique: 36, hospitality: 20, stamina: 35 },
      trainCount: 0,
      traits: ['wok_master'],
      energy: 100,
      hireCostVnd: 260_000,
      cycleSalaryVnd: 85_000,
      assigned: true,
      station: { itemUid: 'init_stove_1', slotIndex: 0 },
      unpaid: false,
      busyOrderId: null,
    },
    {
      id: 'staff-start-barista-1',
      name: 'Pha Chế Thanh Thảo',
      role: 'barista',
      rank: 1,
      avatar: '🧋',
      appearanceSeed: 202,
      level: 1,
      xp: 0,
      stats: { speed: 35, technique: 35, hospitality: 28, stamina: 34 },
      trainCount: 0,
      traits: ['latte_artist'],
      energy: 100,
      hireCostVnd: 260_000,
      cycleSalaryVnd: 85_000,
      assigned: true,
      station: { itemUid: 'init_bar_1', slotIndex: 0 },
      unpaid: false,
      busyOrderId: null,
    },
    {
      id: 'staff-start-waiter-1',
      name: 'Phục Vụ Hoài An',
      role: 'waiter',
      rank: 1,
      avatar: '🧑‍💼',
      appearanceSeed: 303,
      level: 1,
      xp: 0,
      stats: { speed: 34, technique: 22, hospitality: 36, stamina: 36 },
      trainCount: 0,
      traits: ['swift_runner'],
      energy: 100,
      hireCostVnd: 240_000,
      cycleSalaryVnd: 75_000,
      assigned: true,
      station: { itemUid: 'init_reg_1', slotIndex: 0 },
      unpaid: false,
      busyOrderId: null,
    },
    {
      id: 'staff-start-waiter-2',
      name: 'Phục Vụ Thùy Linh',
      role: 'waiter',
      rank: 1,
      avatar: '👩',
      appearanceSeed: 404,
      level: 1,
      xp: 0,
      stats: { speed: 32, technique: 24, hospitality: 38, stamina: 34 },
      trainCount: 0,
      traits: ['flash_busser'],
      energy: 100,
      hireCostVnd: 240_000,
      cycleSalaryVnd: 75_000,
      assigned: true,
      station: { itemUid: 'init_reg_1', slotIndex: 1 },
      unpaid: false,
      busyOrderId: null,
    },
  ];
}

export function isStaffExhausted(member: Pick<RestaurantStaffMember, 'energy'>): boolean {
  return (member.energy ?? 100) < STAFF_EXHAUSTED_THRESHOLD;
}

export function hasStaffTrait(
  member: Pick<RestaurantStaffMember, 'traits'> | undefined | null,
  trait: StaffTraitId,
): boolean {
  return Boolean(member?.traits?.includes(trait));
}

/**
 * Computes effective work speed multiplier (>= 0.35) from speed stat, level, traits, energy, unpaid penalty, and zone aura.
 */
export function computeStaffWorkSpeed(
  member: RestaurantStaffMember,
  opts?: { isRushHour?: boolean; hasKitchenAura?: boolean },
): number {
  const speedStat = Math.max(1, Math.min(100, member.stats?.speed ?? 30));
  const base = 0.8 + (speedStat / 100) * 1.45; // 0.81x .. 2.25x
  const levelMult = 1 + Math.max(0, (member.level ?? 1) - 1) * 0.005;

  let traitMult = 1;
  if (member.role === 'chef' && hasStaffTrait(member, 'wok_master')) traitMult *= 1.12;
  if (member.role === 'barista' && hasStaffTrait(member, 'latte_artist')) traitMult *= 1.25;
  if (member.role === 'waiter' && hasStaffTrait(member, 'swift_runner')) traitMult *= 1.22;
  if (opts?.isRushHour && hasStaffTrait(member, 'rush_focus')) traitMult *= 1.12;

  const ignoreFatigue = Boolean(opts?.isRushHour && hasStaffTrait(member, 'rush_focus'));
  const fatigueMult = !ignoreFatigue && isStaffExhausted(member) ? 0.7 : 1;
  const unpaidMult = member.unpaid ? 0.5 : 1;
  const auraMult =
    opts?.hasKitchenAura && (member.role === 'chef' || member.role === 'barista') ? 1.08 : 1;

  return Math.max(0.35, base * levelMult * traitMult * fatigueMult * unpaidMult * auraMult);
}

/**
 * Extra speed bonus when a chef cooks a dish matching their specialized trait.
 */
export function computeChefCraftSpeedBonus(
  member: RestaurantStaffMember | undefined,
  dishRequiredTier: number,
  dishItemKind: 'food' | 'drink',
): number {
  if (!member || member.unpaid) return 1;
  let mult = 1;
  if (dishItemKind === 'food') {
    if (hasStaffTrait(member, 'wok_master') && dishRequiredTier <= 2) mult *= 1.08;
    if (hasStaffTrait(member, 'fine_dining_touch') && dishRequiredTier >= 3) mult *= 1.15;
  }
  return mult;
}

/**
 * Craft quality tip/value bonus driven by the maker's `technique` stat and traits.
 */
export function computeCraftQualityTipBonus(
  maker: RestaurantStaffMember | undefined,
  dishItemKind: 'food' | 'drink',
): number {
  if (!maker || maker.unpaid) return 0;
  const tech = Math.max(0, Math.min(100, maker.stats?.technique ?? 25));
  let bonus = (tech / 100) * 0.08; // up to +8%
  if (dishItemKind === 'drink' && hasStaffTrait(maker, 'signature_blend')) bonus += 0.1;
  if (dishItemKind === 'food' && hasStaffTrait(maker, 'fine_dining_touch')) bonus += 0.06;
  return bonus;
}

/**
 * Dining room patience decay multiplier from active waiters' hospitality & traits.
 */
export function computeDiningPatienceScale(activeWaiters: RestaurantStaffMember[]): number {
  const paidWaiters = activeWaiters.filter((w) => w.assigned && !w.unpaid);
  if (paidWaiters.length === 0) return 1;
  const avgHosp =
    paidWaiters.reduce((sum, w) => sum + (w.stats?.hospitality ?? 25), 0) / paidWaiters.length;
  let scale = 1 - Math.min(0.14, (avgHosp / 100) * 0.14);
  if (paidWaiters.some((w) => hasStaffTrait(w, 'warm_smile'))) scale *= 0.85;
  if (paidWaiters.some((w) => hasStaffTrait(w, 'floor_captain_aura'))) scale *= 0.9;
  return Math.max(0.62, scale);
}

/**
 * Dining room tip bonus from active waiters' hospitality, VIP charmer, and Floor Captain aura.
 */
export function computeDiningHospitalityTipBonus(
  activeWaiters: RestaurantStaffMember[],
  customerType: 'regular' | 'critic' | 'tourist',
): number {
  const paidWaiters = activeWaiters.filter((w) => w.assigned && !w.unpaid);
  if (paidWaiters.length === 0) return 0;
  const avgHosp =
    paidWaiters.reduce((sum, w) => sum + (w.stats?.hospitality ?? 25), 0) / paidWaiters.length;
  let bonus = (avgHosp / 100) * 0.08;
  if (paidWaiters.some((w) => hasStaffTrait(w, 'floor_captain_aura'))) bonus += 0.06;
  if (
    (customerType === 'critic' || customerType === 'tourist') &&
    paidWaiters.some((w) => hasStaffTrait(w, 'vip_charmer'))
  ) {
    bonus += 0.15;
  }
  return bonus;
}

export function computeWaiterCleanSpeedMult(waiter: RestaurantStaffMember): number {
  return hasStaffTrait(waiter, 'flash_busser') ? 1.4 : 1;
}

export function computeStaffEnergyDrainPerSec(
  member: RestaurantStaffMember,
  isBusy: boolean,
  isRushHour: boolean,
): number {
  const stamina = Math.max(1, Math.min(100, member.stats?.stamina ?? 30));
  const staminaMitigation = 1 - (stamina / 100) * 0.48; // up to -48% drain at 100 stamina
  let base = isBusy ? 0.42 : 0.06;
  if (isRushHour) {
    base *= hasStaffTrait(member, 'cool_under_pressure') ? 0.9 : 1.32;
  }
  if (hasStaffTrait(member, 'iron_will')) {
    base *= 0.8;
  }
  return Math.max(0.02, base * staminaMitigation);
}

export function computeStaffEnergyRecoveryPerSec(member: RestaurantStaffMember): number {
  const stamina = Math.max(1, Math.min(100, member.stats?.stamina ?? 30));
  const base = 2.2 + (stamina / 100) * 1.4;
  return hasStaffTrait(member, 'iron_will') ? base * 1.3 : base;
}

export function computeTrainingCostVnd(member: RestaurantStaffMember): number {
  const rankFactor = member.rank === 1 ? 1 : member.rank === 2 ? 2.1 : member.rank === 3 ? 4.0 : 6.8;
  const raw = 180_000 * rankFactor * (1 + member.trainCount * 0.35);
  return Math.round(raw / 10_000) * 10_000;
}

export function canPromoteStaff(member: RestaurantStaffMember): {
  eligible: boolean;
  nextRank: StaffRank | null;
  costVnd: number;
  requiredLevel: number | null;
  reason?: string;
} {
  const meta = STAFF_RANK_META[member.rank];
  if (!meta.promoteAtLevel || member.rank >= 4) {
    return {
      eligible: false,
      nextRank: null,
      costVnd: 0,
      requiredLevel: null,
      reason: 'Đã đạt bậc tối đa (Bậc thầy).',
    };
  }
  const nextRank = (member.rank + 1) as StaffRank;
  if (member.level < meta.promoteAtLevel) {
    return {
      eligible: false,
      nextRank,
      costVnd: meta.promoteCostVnd,
      requiredLevel: meta.promoteAtLevel,
      reason: `Cần đạt Lv.${meta.promoteAtLevel} để thăng chức.`,
    };
  }
  return {
    eligible: true,
    nextRank,
    costVnd: meta.promoteCostVnd,
    requiredLevel: meta.promoteAtLevel,
  };
}

/**
 * Grants XP to a staff member from real work and auto-levels up (boosting primary role stats within rank cap).
 */
export function awardStaffXp(member: RestaurantStaffMember, xpGain: number): RestaurantStaffMember {
  if (xpGain <= 0 || member.level >= MAX_STAFF_LEVEL) return member;
  let level = member.level;
  let xp = member.xp + Math.round(xpGain);
  const stats: StaffStats = { ...member.stats };
  const cap = STAFF_RANK_META[member.rank].statCap;

  while (level < MAX_STAFF_LEVEL && xp >= getStaffXpForNextLevel(level)) {
    xp -= getStaffXpForNextLevel(level);
    level += 1;
    // Grow primary stats for role on level up
    if (member.role === 'chef') {
      stats.speed = Math.min(cap, stats.speed + 1);
      stats.technique = Math.min(cap, stats.technique + 1);
      if (level % 2 === 0) stats.stamina = Math.min(cap, stats.stamina + 1);
    } else if (member.role === 'barista') {
      stats.speed = Math.min(cap, stats.speed + 1);
      stats.technique = Math.min(cap, stats.technique + 1);
      if (level % 2 === 0) stats.hospitality = Math.min(cap, stats.hospitality + 1);
    } else {
      stats.speed = Math.min(cap, stats.speed + 1);
      stats.hospitality = Math.min(cap, stats.hospitality + 1);
      if (level % 2 === 0) stats.stamina = Math.min(cap, stats.stamina + 1);
    }
  }
  if (level >= MAX_STAFF_LEVEL) xp = 0;

  return {
    ...member,
    level,
    xp,
    stats,
  };
}
