/**
 * @file src/events/eventHelpers.ts
 * @brief Zero-JSON pure TypeScript helpers for Community Event rewards, recurring cycles (UTC+7), quest metrics, and schedule statuses.
 */

import type {
  CommunityEventQuestMetric,
  CommunityEventRepeatCycle,
  CommunityEventReward,
  CommunityEventStatus,
} from '../../shared/eventTypes';
import type { PokemonTrainerState } from '../../shared/types';
import type { GardenState } from '../garden/gardenEngine';
import { getVnDateKey, getVnIsoWeekKey } from '../pokemon/pokemonQuests';

const VN_OFFSET_MS = 7 * 60 * 60_000;

/**
 * @brief Display labels describing each supported Event repeat schedule.
 */
export const EVENT_REPEAT_CYCLE_LABELS: Readonly<Record<CommunityEventRepeatCycle, string>> = {
  once: '1 lần duy nhất (Once)',
  daily: 'Hàng ngày (Reset 00:00 VN)',
  weekly: 'Hàng tuần (Reset Thứ 2 00:00 VN)',
  monthly: 'Hàng tháng (Reset mùng 1 VN)',
};

/**
 * @brief Human-readable labels explaining each supported Event Quest metric.
 */
export const EVENT_QUEST_METRIC_LABELS: Readonly<Record<CommunityEventQuestMetric, string>> = {
  always_ready: 'Nhận ngay không cần điều kiện',
  pokemon_starter_chosen: 'Đã chọn Pokémon khởi đầu',
  pokemon_pve_wins: 'Tổng số trận thắng PvE (Wild / Boss)',
  pokemon_caught_total: 'Tổng số Pokémon đã bắt',
  pokemon_dex_unique: 'Số loài mở khóa trong Pokédex',
  pokemon_tower_best: 'Tầng Battle Tower cao nhất đạt được',
  pokemon_tower_clears: 'Tổng số lượt thắng tầng Battle Tower',
  pokemon_pvp_wins: 'Tổng số trận thắng PvP (Mirror / Online)',
  pokemon_boss_defeats: 'Số Boss Thế Giới đã hạ gục',
  pokemon_eggs_hatched: 'Số trứng Pokémon đã ấp nở',
  pokemon_raids_joined: 'Số lượt tham gia World Raid Boss',
  pokemon_daily_pve_wins: '[Daily] Thắng trận PvE hôm nay',
  pokemon_daily_catches: '[Daily] Bắt Pokémon hôm nay',
  pokemon_daily_tower_clears: '[Daily] Vượt tầng Battle Tower hôm nay',
  pokemon_daily_dispatches: '[Daily] Lượt cử Pokémon đi Dispatch hôm nay',
  pokemon_daily_egg_hatches: '[Daily] Số trứng ấp nở hôm nay',
  pokemon_weekly_pve_wins: '[Weekly] Thắng PvE trong tuần này',
  pokemon_weekly_tower_pvp: '[Weekly] Điểm Tháp / PvP trong tuần này',
  pokemon_weekly_boss_raid: '[Weekly] Điểm Boss / World Raid tuần này',
  garden_balance_vnd: 'Số dư VNĐ hiện có (Nông trại & Bistro)',
  garden_restaurant_served: 'Tổng số đơn khách đã phục vụ ở Bistro',
};

/**
 * @brief Computes the Vietnam-local (`UTC+7`) cycle identifier scoping recurring claims.
 * @param repeatCycle Repeat cadence (`once`, `daily`, `weekly`, or `monthly`).
 * @param nowMs Current epoch milliseconds.
 * @return Cycle key string such as `'once'`, `'daily:2026-12-03'`, `'weekly:2026-W49'`, or `'monthly:2026-12'`.
 */
export function computeEventCycleKey(
  repeatCycle: CommunityEventRepeatCycle,
  nowMs: number = Date.now(),
): string {
  if (repeatCycle === 'daily') {
    return `daily:${getVnDateKey(nowMs)}`;
  }
  if (repeatCycle === 'weekly') {
    return `weekly:${getVnIsoWeekKey(nowMs)}`;
  }
  if (repeatCycle === 'monthly') {
    return `monthly:${getVnDateKey(nowMs).slice(0, 7)}`;
  }
  return 'once';
}

/**
 * @brief Computes the next UTC+7 calendar reset ISO timestamp for recurring events.
 * @param repeatCycle Repeat cadence.
 * @param nowMs Current epoch milliseconds.
 * @return ISO-8601 UTC timestamp of the next boundary, or `null` when `repeatCycle === 'once'`.
 */
export function computeNextEventResetIso(
  repeatCycle: CommunityEventRepeatCycle,
  nowMs: number = Date.now(),
): string | null {
  if (repeatCycle === 'once') return null;
  const vn = new Date(nowMs + VN_OFFSET_MS);
  const y = vn.getUTCFullYear();
  const m = vn.getUTCMonth();
  const d = vn.getUTCDate();

  let nextVnBoundaryMs: number;
  if (repeatCycle === 'daily') {
    nextVnBoundaryMs = Date.UTC(y, m, d + 1, 0, 0, 0);
  } else if (repeatCycle === 'weekly') {
    const dayOfWeek = vn.getUTCDay(); // 0=Sun..6=Sat
    const daysUntilMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
    nextVnBoundaryMs = Date.UTC(y, m, d + daysUntilMonday, 0, 0, 0);
  } else {
    nextVnBoundaryMs = Date.UTC(y, m + 1, 1, 0, 0, 0);
  }
  return new Date(nextVnBoundaryMs - VN_OFFSET_MS).toISOString();
}

/**
 * @brief Scopes a raw claim key (`direct`, `bonus`, `quest:<id>`) by active repeat cycle key.
 * @param claimKey Base claim key.
 * @param cycleKey Active cycle identifier returned by {@link computeEventCycleKey}.
 * @return Scoped claim key stored in `community_event_claims.claim_key`.
 */
export function buildScopedClaimKey(claimKey: string, cycleKey: string): string {
  return cycleKey === 'once' ? claimKey : `${claimKey}@${cycleKey}`;
}

/**
 * @brief Clamps non-negative integer counts inside a reward payload and removes zero entries.
 * @param raw Candidate reward object from admin input or DB JSON.
 * @return Normalized {@link CommunityEventReward}.
 */
export function sanitizeEventReward(raw: Partial<CommunityEventReward> | null | undefined): CommunityEventReward {
  const toNonNegInt = (val: unknown, max = 1_000_000_000): number | undefined => {
    const n = Math.floor(Number(val ?? 0));
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return Math.min(max, n);
  };

  const out: CommunityEventReward = {};
  const yen = toNonNegInt(raw?.pokemonYen, 100_000_000);
  if (yen) out.pokemonYen = yen;
  const tickets = toNonNegInt(raw?.towerTickets, 999);
  if (tickets) out.towerTickets = tickets;
  const bp = toNonNegInt(raw?.pokemonBp, 1_000_000);
  if (bp) out.pokemonBp = bp;
  const red = toNonNegInt(raw?.redBalls, 9999);
  if (red) out.redBalls = red;
  const ultra = toNonNegInt(raw?.ultraBalls, 9999);
  if (ultra) out.ultraBalls = ultra;
  const master = toNonNegInt(raw?.masterBalls, 999);
  if (master) out.masterBalls = master;
  const vnd = toNonNegInt(raw?.gardenVnd, 1_000_000_000);
  if (vnd) out.gardenVnd = vnd;

  if (raw?.pokemonItems && typeof raw.pokemonItems === 'object') {
    const cleanItems: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw.pokemonItems)) {
      const slug = k.trim().toLowerCase();
      const qty = toNonNegInt(v, 999);
      if (slug && qty) {
        cleanItems[slug] = qty;
      }
    }
    if (Object.keys(cleanItems).length > 0) {
      out.pokemonItems = cleanItems;
    }
  }

  return out;
}

/**
 * @brief Returns true when a sanitized reward object grants at least one currency, ball, ticket, or item.
 * @param reward Candidate {@link CommunityEventReward}.
 * @return True if non-empty.
 */
export function hasAnyReward(reward: CommunityEventReward | null | undefined): boolean {
  if (!reward) return false;
  return Boolean(
    (reward.pokemonYen && reward.pokemonYen > 0) ||
      (reward.towerTickets && reward.towerTickets > 0) ||
      (reward.pokemonBp && reward.pokemonBp > 0) ||
      (reward.redBalls && reward.redBalls > 0) ||
      (reward.ultraBalls && reward.ultraBalls > 0) ||
      (reward.masterBalls && reward.masterBalls > 0) ||
      (reward.gardenVnd && reward.gardenVnd > 0) ||
      (reward.pokemonItems && Object.keys(reward.pokemonItems).length > 0),
  );
}

/**
 * @brief Converts a {@link CommunityEventReward} into crisp Vietnamese badge strings for display & audit logs.
 * @param reward Sanitized reward bundle.
 * @return List of formatted reward labels.
 */
export function formatRewardParts(reward: CommunityEventReward | null | undefined): string[] {
  if (!reward) return [];
  const parts: string[] = [];
  if (reward.pokemonYen && reward.pokemonYen > 0) {
    parts.push(`+${reward.pokemonYen.toLocaleString('en-US')} ¥`);
  }
  if (reward.towerTickets && reward.towerTickets > 0) {
    parts.push(`+${reward.towerTickets} Vé Leo Tháp`);
  }
  if (reward.pokemonBp && reward.pokemonBp > 0) {
    parts.push(`+${reward.pokemonBp.toLocaleString('en-US')} BP`);
  }
  if (reward.redBalls && reward.redBalls > 0) {
    parts.push(`+${reward.redBalls} Red Ball`);
  }
  if (reward.ultraBalls && reward.ultraBalls > 0) {
    parts.push(`+${reward.ultraBalls} Ultra Ball`);
  }
  if (reward.masterBalls && reward.masterBalls > 0) {
    parts.push(`+${reward.masterBalls} Master Ball`);
  }
  if (reward.gardenVnd && reward.gardenVnd > 0) {
    parts.push(`+${reward.gardenVnd.toLocaleString('en-US')}đ VNĐ`);
  }
  if (reward.pokemonItems) {
    for (const [slug, qty] of Object.entries(reward.pokemonItems)) {
      if (qty > 0) {
        parts.push(`+${qty}x ${slug}`);
      }
    }
  }
  return parts;
}

/**
 * @brief Computes a player's live progression number for lifetime, daily, or weekly Event Quest metrics.
 * @param metric Target {@link CommunityEventQuestMetric}.
 * @param trainer Hydrated {@link PokemonTrainerState}.
 * @param garden Optional hydrated {@link GardenState}.
 * @param nowMs Current epoch milliseconds for evaluating UTC+7 daily/weekly date keys.
 * @return Non-negative current progress value.
 */
export function evaluateQuestMetricValue(
  metric: CommunityEventQuestMetric,
  trainer: PokemonTrainerState,
  garden?: GardenState | null,
  nowMs: number = Date.now(),
): number {
  const stats = trainer.careerStats ?? {};
  const todayKey = getVnDateKey(nowMs);
  const weekKey = getVnIsoWeekKey(nowMs);
  const board = trainer.questBoard;

  const dailyBoardProgress = (questId: string): number => {
    if (!board || board.dailyKey !== todayKey) return 0;
    return board.items.find((q) => q.id === questId && q.period === 'daily')?.progress ?? 0;
  };
  const weeklyBoardProgress = (questId: string): number => {
    if (!board || board.weeklyKey !== weekKey) return 0;
    return board.items.find((q) => q.id === questId && q.period === 'weekly')?.progress ?? 0;
  };

  switch (metric) {
    case 'always_ready':
      return 1;
    case 'pokemon_starter_chosen':
      return trainer.starterChosen ? 1 : 0;
    case 'pokemon_pve_wins':
      return Math.max(trainer.pveWins ?? 0, stats.totalPveWins ?? 0);
    case 'pokemon_caught_total':
      return Math.max(stats.totalCaught ?? 0, trainer.caughtDexIds?.length ?? 0);
    case 'pokemon_dex_unique':
      return trainer.caughtDexIds?.length ?? 0;
    case 'pokemon_tower_best':
      return trainer.battleTowerBest ?? 0;
    case 'pokemon_tower_clears':
      return stats.totalTowerClears ?? 0;
    case 'pokemon_pvp_wins':
      return Math.max((trainer.pvpWins ?? 0) + (stats.pvpOnlineWins ?? 0), stats.totalMirrorWins ?? 0);
    case 'pokemon_boss_defeats':
      return Math.max(trainer.defeatedBossZones?.length ?? 0, stats.totalBossDefeats ?? 0);
    case 'pokemon_eggs_hatched':
      return stats.totalEggsHatched ?? 0;
    case 'pokemon_raids_joined':
      return stats.totalRaidsJoined ?? 0;
    case 'pokemon_daily_pve_wins':
      return dailyBoardProgress('d-pve-win');
    case 'pokemon_daily_catches':
      return dailyBoardProgress('d-catch-mon');
    case 'pokemon_daily_tower_clears':
      return dailyBoardProgress('d-tower-clear');
    case 'pokemon_daily_dispatches':
      return trainer.dailyDispatchDate === todayKey ? (trainer.dailyDispatchCount ?? 0) : 0;
    case 'pokemon_daily_egg_hatches':
      return trainer.dailyEggHatchDate === todayKey ? (trainer.dailyEggHatchCount ?? 0) : 0;
    case 'pokemon_weekly_pve_wins':
      return weeklyBoardProgress('w-pve-25');
    case 'pokemon_weekly_tower_pvp':
      return weeklyBoardProgress('w-tower-pvp');
    case 'pokemon_weekly_boss_raid':
      return weeklyBoardProgress('w-boss-raid');
    case 'garden_balance_vnd':
      return Math.max(0, Math.floor(garden?.balanceVnd ?? 0));
    case 'garden_restaurant_served':
      return Math.max(0, Math.floor(garden?.restaurant?.totalServed ?? 0));
  }
}

/**
 * @brief Determines the effective runtime lifecycle state of an Event given its enable flag and schedule window.
 * @param event Event scheduling metadata.
 * @param nowMs Current server timestamp in epoch milliseconds.
 * @return {@link CommunityEventStatus}.
 */
export function resolveEventStatus(
  event: { enabled: boolean; startsAt?: string | null; endsAt?: string | null },
  nowMs: number = Date.now(),
): CommunityEventStatus {
  if (!event.enabled) return 'disabled';
  if (event.startsAt) {
    const startMs = Date.parse(event.startsAt);
    if (Number.isFinite(startMs) && nowMs < startMs) {
      return 'upcoming';
    }
  }
  if (event.endsAt) {
    const endMs = Date.parse(event.endsAt);
    if (Number.isFinite(endMs) && nowMs > endMs) {
      return 'ended';
    }
  }
  return 'active';
}
