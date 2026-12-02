/**
 * @file src/pokemon/pokemonQuests.ts
 * @brief Daily & Weekly Quests, Pokédex Completion Milestones, Reward Disbursement, and Trainer Career Stats helpers.
 */

import type {
  PokemonCareerStats,
  PokemonOwnedInstance,
  PokemonQuestBoardState,
  PokemonQuestKind,
  PokemonQuestProgress,
  PokemonQuestReward,
  PokemonTrainerBag,
  PokemonTrainerState,
} from '../../shared/types';

/**
 * @brief Vietnam timezone offset (`UTC+7`) used for consistent daily and weekly quest resets.
 */
const VN_UTC_OFFSET_MS = 7 * 60 * 60_000;

/**
 * @brief Pokédex species completion thresholds and milestone reward bundles.
 */
export interface DexMilestoneSpec {
  threshold: number;
  title: string;
  reward: PokemonQuestReward;
}

export const DEX_MILESTONES: readonly DexMilestoneSpec[] = [
  {
    threshold: 50,
    title: 'Novice Collector (50 Loài)',
    reward: { yen: 15_000, bp: 10, itemKey: 'ultra-ball', itemQty: 10, itemName: 'Ultra Ball', badgeTitle: 'Novice Collector' },
  },
  {
    threshold: 100,
    title: 'Regional Researcher (100 Loài)',
    reward: { yen: 35_000, bp: 20, itemKey: 'tower-ticket', itemQty: 2, itemName: 'Tower Ticket', badgeTitle: 'Regional Researcher' },
  },
  {
    threshold: 250,
    title: 'Veteran Chronicler (250 Loài)',
    reward: { yen: 80_000, bp: 35, itemKey: 'bottle-cap', itemQty: 3, itemName: 'Bottle Cap', badgeTitle: 'Veteran Chronicler' },
  },
  {
    threshold: 500,
    title: 'Master Taxonomist (500 Loài)',
    reward: { yen: 180_000, bp: 60, itemKey: 'tera-prism', itemQty: 2, itemName: 'Tera Prism', badgeTitle: 'Master Taxonomist' },
  },
  {
    threshold: 800,
    title: 'Grand Archivist (800 Loài)',
    reward: { yen: 350_000, bp: 100, itemKey: 'masterBall', itemQty: 2, itemName: 'Master Ball', badgeTitle: 'Grand Archivist' },
  },
  {
    threshold: 1025,
    title: 'Living Legend 1025 (Đủ Pokédex)',
    reward: { yen: 1_000_000, bp: 250, itemKey: 'gold-bottle-cap', itemQty: 2, itemName: 'Gold Bottle Cap', badgeTitle: 'Living Legend 1025' },
  },
];

/**
 * @brief Computes the Vietnam-local (`UTC+7`) calendar date key `YYYY-MM-DD`.
 * @param nowMs Epoch timestamp in milliseconds.
 * @return Date key string.
 */
export function getVnDateKey(nowMs: number = Date.now()): string {
  const vn = new Date(nowMs + VN_UTC_OFFSET_MS);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * @brief Computes the Vietnam-local (`UTC+7`) ISO-8601 week key `YYYY-WXX`.
 * @param nowMs Epoch timestamp in milliseconds.
 * @return ISO week identifier string.
 */
export function getVnIsoWeekKey(nowMs: number = Date.now()): string {
  const vn = new Date(nowMs + VN_UTC_OFFSET_MS);
  const date = new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * @brief Builds the default 4 Daily Quests for the given UTC+7 date key.
 * @return Fresh array of daily `PokemonQuestProgress` entries.
 */
function buildDailyQuests(): PokemonQuestProgress[] {
  return [
    {
      id: 'd-pve-win',
      title: 'Thắng 5 trận PvE Wild/Boss',
      period: 'daily',
      kind: 'pve_win',
      target: 5,
      progress: 0,
      claimed: false,
      reward: { yen: 3_500, itemKey: 'ultra-ball', itemQty: 2, itemName: 'Ultra Ball' },
    },
    {
      id: 'd-catch-mon',
      title: 'Bắt thành công 3 Pokémon hoang dã',
      period: 'daily',
      kind: 'catch_mon',
      target: 3,
      progress: 0,
      claimed: false,
      reward: { yen: 2_500, itemKey: 'greatBall', itemQty: 3, itemName: 'Great Ball' },
    },
    {
      id: 'd-tower-clear',
      title: 'Vượt 3 tầng Battle Tower',
      period: 'daily',
      kind: 'tower_clear',
      target: 3,
      progress: 0,
      claimed: false,
      reward: { yen: 4_000, bp: 6, itemKey: 'tower-ticket', itemQty: 1, itemName: 'Tower Ticket' },
    },
    {
      id: 'd-farm-hatch',
      title: 'Thu hoạch Berry hoặc Ấp nở Trứng (2 điểm)',
      period: 'daily',
      kind: 'farm_or_hatch',
      target: 2,
      progress: 0,
      claimed: false,
      reward: { yen: 3_000, itemKey: 'rare-candy', itemQty: 2, itemName: 'Rare Candy' },
    },
  ];
}

/**
 * @brief Builds the default 3 Weekly Quests for the current ISO week.
 * @return Fresh array of weekly `PokemonQuestProgress` entries.
 */
function buildWeeklyQuests(): PokemonQuestProgress[] {
  return [
    {
      id: 'w-pve-25',
      title: 'Thắng 25 trận PvE bất kỳ trong tuần',
      period: 'weekly',
      kind: 'pve_win',
      target: 25,
      progress: 0,
      claimed: false,
      reward: { yen: 25_000, bp: 15, itemKey: 'ability-capsule', itemQty: 1, itemName: 'Ability Capsule' },
    },
    {
      id: 'w-tower-pvp',
      title: 'Tích 10 điểm Tháp (+1/tầng) hoặc thắng Mirror/PvP (+3/trận)',
      period: 'weekly',
      kind: 'pvp_or_mirror',
      target: 10,
      progress: 0,
      claimed: false,
      reward: { yen: 30_000, bp: 25, itemKey: 'bottle-cap', itemQty: 1, itemName: 'Bottle Cap' },
    },
    {
      id: 'w-boss-raid',
      title: 'Hạ 2 World Boss hoặc tham chiến World Raid',
      period: 'weekly',
      kind: 'boss_or_raid',
      target: 2,
      progress: 0,
      claimed: false,
      reward: { yen: 35_000, bp: 20, itemKey: 'tera-prism', itemQty: 1, itemName: 'Tera Prism' },
    },
  ];
}

/**
 * @brief Synchronizes quest board against current UTC+7 day and ISO week keys, resetting expired segments seamlessly.
 * @param board Existing optional quest board snapshot.
 * @param nowMs Current epoch milliseconds.
 * @return Synchronized `PokemonQuestBoardState` containing 4 daily + 3 weekly entries.
 */
export function syncQuestBoard(
  board: PokemonQuestBoardState | undefined,
  nowMs: number = Date.now(),
): PokemonQuestBoardState {
  const dailyKey = getVnDateKey(nowMs);
  const weeklyKey = getVnIsoWeekKey(nowMs);
  const prevItems = Array.isArray(board?.items) ? board.items : [];

  const dailyDefaults = buildDailyQuests();
  const weeklyDefaults = buildWeeklyQuests();

  const dailyItems = dailyDefaults.map((def) => {
    if (board?.dailyKey === dailyKey) {
      const saved = prevItems.find((q) => q.id === def.id && q.period === 'daily');
      if (saved) {
        return {
          ...def,
          progress: Math.max(0, Math.min(def.target, Math.floor(saved.progress || 0))),
          claimed: Boolean(saved.claimed),
        };
      }
    }
    return def;
  });

  const weeklyItems = weeklyDefaults.map((def) => {
    if (board?.weeklyKey === weeklyKey) {
      const saved = prevItems.find((q) => q.id === def.id && q.period === 'weekly');
      if (saved) {
        return {
          ...def,
          progress: Math.max(0, Math.min(def.target, Math.floor(saved.progress || 0))),
          claimed: Boolean(saved.claimed),
        };
      }
    }
    return def;
  });

  return {
    dailyKey,
    weeklyKey,
    items: [...dailyItems, ...weeklyItems],
  };
}

/**
 * @brief Increments quest progress counters for all matching daily and weekly quest kinds.
 * @param board Existing or synced quest board.
 * @param deltas Partial map of quest kinds to positive delta increments.
 * @param nowMs Current epoch milliseconds.
 * @return Updated `PokemonQuestBoardState`.
 */
export function applyQuestIncrement(
  board: PokemonQuestBoardState | undefined,
  deltas: Partial<Record<PokemonQuestKind, number>>,
  nowMs: number = Date.now(),
): PokemonQuestBoardState {
  const synced = syncQuestBoard(board, nowMs);
  const entries = Object.entries(deltas).filter(([, v]) => typeof v === 'number' && v > 0);
  if (entries.length === 0) return synced;

  return {
    ...synced,
    items: synced.items.map((item) => {
      const inc = deltas[item.kind];
      if (!inc || inc <= 0) return item;
      return {
        ...item,
        progress: Math.min(item.target, item.progress + inc),
      };
    }),
  };
}

/**
 * @brief Adds a quest or milestone item reward into `PokemonTrainerBag`, supporting both legacy PokéBalls and catalog items.
 * @param bag Source bag snapshot (not mutated in place).
 * @param reward Reward specification containing optional itemKey/itemQty.
 * @return Cloned `PokemonTrainerBag` with granted items added.
 */
export function applyRewardItemToBag(bag: PokemonTrainerBag, reward: PokemonQuestReward): PokemonTrainerBag {
  const nextBag: PokemonTrainerBag = {
    ...bag,
    berries: { ...(bag.berries ?? {}) },
    items: { ...(bag.items ?? {}) },
  };
  if (!reward.itemKey || !reward.itemQty || reward.itemQty <= 0) {
    return nextBag;
  }
  const qty = Math.floor(reward.itemQty);
  if (reward.itemKey === 'redBall' || reward.itemKey === 'red-ball') {
    nextBag.redBall = (nextBag.redBall ?? 0) + qty;
  } else if (reward.itemKey === 'greatBall' || reward.itemKey === 'great-ball') {
    nextBag.greatBall = (nextBag.greatBall ?? 0) + qty;
  } else if (reward.itemKey === 'masterBall' || reward.itemKey === 'master-ball') {
    nextBag.masterBall = (nextBag.masterBall ?? 0) + qty;
  } else {
    nextBag.items![reward.itemKey] = (nextBag.items![reward.itemKey] ?? 0) + qty;
  }
  return nextBag;
}

/**
 * @brief Incrementally updates lifetime career counters, elemental affinity wins, and Ace partner battle counts.
 * @param prevStats Existing career stats record.
 * @param delta Numeric counter increments and optional active lead info.
 * @return Normalized updated `PokemonCareerStats`.
 */
export function applyCareerDelta(
  prevStats: PokemonCareerStats | undefined,
  delta: {
    totalPveWins?: number;
    totalCaught?: number;
    totalShinyCaught?: number;
    totalEggsHatched?: number;
    totalTowerClears?: number;
    totalBossDefeats?: number;
    totalRaidDamage?: number;
    totalRaidsJoined?: number;
    totalMirrorWins?: number;
    pvpOnlineWins?: number;
    pvpOnlineLosses?: number;
    leadUid?: string;
    leadTypes?: string[];
    leadWinsDelta?: number;
  },
): PokemonCareerStats {
  const cur: PokemonCareerStats = {
    totalPveWins: (prevStats?.totalPveWins ?? 0) + (delta.totalPveWins ?? 0),
    totalCaught: (prevStats?.totalCaught ?? 0) + (delta.totalCaught ?? 0),
    totalShinyCaught: (prevStats?.totalShinyCaught ?? 0) + (delta.totalShinyCaught ?? 0),
    totalEggsHatched: (prevStats?.totalEggsHatched ?? 0) + (delta.totalEggsHatched ?? 0),
    totalTowerClears: (prevStats?.totalTowerClears ?? 0) + (delta.totalTowerClears ?? 0),
    totalBossDefeats: (prevStats?.totalBossDefeats ?? 0) + (delta.totalBossDefeats ?? 0),
    totalRaidDamage: (prevStats?.totalRaidDamage ?? 0) + (delta.totalRaidDamage ?? 0),
    totalRaidsJoined: (prevStats?.totalRaidsJoined ?? 0) + (delta.totalRaidsJoined ?? 0),
    totalMirrorWins: (prevStats?.totalMirrorWins ?? 0) + (delta.totalMirrorWins ?? 0),
    pvpOnlineWins: (prevStats?.pvpOnlineWins ?? 0) + (delta.pvpOnlineWins ?? 0),
    pvpOnlineLosses: (prevStats?.pvpOnlineLosses ?? 0) + (delta.pvpOnlineLosses ?? 0),
    winsByType: { ...(prevStats?.winsByType ?? {}) },
    partnerBattles: { ...(prevStats?.partnerBattles ?? {}) },
  };

  if (delta.leadUid && (delta.leadWinsDelta ?? 0) > 0) {
    const inc = delta.leadWinsDelta!;
    cur.partnerBattles![delta.leadUid] = (cur.partnerBattles![delta.leadUid] ?? 0) + inc;
    for (const typeName of delta.leadTypes ?? []) {
      const normalized = typeName.trim().toLowerCase();
      if (!normalized) continue;
      cur.winsByType![normalized] = (cur.winsByType![normalized] ?? 0) + inc;
    }
  }

  return cur;
}

/**
 * @brief Resolves a trainer's MVP Ace Pokémon (by recorded victories or highest party slot) and top 3 elemental affinities.
 * @param trainer Trainer state snapshot.
 * @return Resolved MVP summary + sorted top elemental types.
 */
export function resolveMvpAndTopTypes(trainer: Pick<PokemonTrainerState, 'party' | 'box' | 'careerStats'>): {
  mvpMon: PokemonOwnedInstance | null;
  mvpWins: number;
  topTypes: Array<{ type: string; wins: number }>;
} {
  const roster = [...(trainer.party ?? []), ...(trainer.box ?? [])];
  const partnerMap = trainer.careerStats?.partnerBattles ?? {};
  let bestMon: PokemonOwnedInstance | null = null;
  let bestWins = -1;

  for (const mon of roster) {
    const w = partnerMap[mon.uid] ?? 0;
    if (w > bestWins) {
      bestWins = w;
      bestMon = mon;
    }
  }
  if ((!bestMon || bestWins <= 0) && trainer.party.length > 0) {
    bestMon = trainer.party[0]!;
    bestWins = partnerMap[bestMon.uid] ?? 0;
  }

  const winsByType = trainer.careerStats?.winsByType ?? {};
  const topTypes = Object.entries(winsByType)
    .filter(([, count]) => typeof count === 'number' && count > 0)
    .map(([type, wins]) => ({ type, wins }))
    .sort((a, b) => b.wins - a.wins)
    .slice(0, 3);

  return {
    mvpMon: bestMon,
    mvpWins: Math.max(0, bestWins),
    topTypes,
  };
}
