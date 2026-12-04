/**
 * @file src/events/eventHelpers.ts
 * @brief Zero-JSON pure TypeScript helpers for Community Event rewards, recurring cycles (UTC+7), quest metrics, and schedule statuses.
 */

import type {
  CommunityEventCharmKey,
  CommunityEventPokemonGrant,
  CommunityEventQuestMetric,
  CommunityEventQuestSpec,
  CommunityEventRepeatCycle,
  CommunityEventReward,
  CommunityEventStatus,
  EventCatalogMetricOption,
} from '../../shared/eventTypes';
import type { PokemonTrainerState, StockPortfolioState } from '../../shared/types';
import type { GardenState } from '../garden/gardenEngine';
import type { MutantGardenState } from '../mutant/mutantCatalog';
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
 * @brief Grouped cross-game Quest metric definitions driving both `/api/events/catalog` and UI `<optgroup>` selectors.
 */
export const EVENT_QUEST_METRIC_OPTIONS: readonly EventCatalogMetricOption[] = [
  // Pokémon Lifetime
  { key: 'always_ready', label: 'Nhận ngay không cần điều kiện', group: 'pokemon' },
  { key: 'pokemon_starter_chosen', label: 'Đã chọn Pokémon khởi đầu', group: 'pokemon' },
  { key: 'pokemon_pve_wins', label: 'Tổng số trận thắng PvE (Wild / Boss)', group: 'pokemon' },
  { key: 'pokemon_caught_total', label: 'Tổng số Pokémon đã bắt', group: 'pokemon' },
  { key: 'pokemon_dex_unique', label: 'Số loài mở khóa trong Pokédex', group: 'pokemon' },
  { key: 'pokemon_shiny_caught', label: 'Số Pokémon ★ Shiny đã bắt', group: 'pokemon' },
  { key: 'pokemon_tower_best', label: 'Tầng Battle Tower cao nhất đạt được', group: 'pokemon' },
  { key: 'pokemon_tower_clears', label: 'Tổng số lượt thắng tầng Battle Tower', group: 'pokemon' },
  { key: 'pokemon_pvp_wins', label: 'Tổng số trận thắng PvP (Mirror / Online)', group: 'pokemon' },
  { key: 'pokemon_pvp_elo', label: 'Điểm PvP ELO hiện tại', group: 'pokemon' },
  { key: 'pokemon_boss_defeats', label: 'Số Boss Thế Giới đã hạ gục', group: 'pokemon' },
  { key: 'pokemon_eggs_hatched', label: 'Số trứng Pokémon đã ấp nở', group: 'pokemon' },
  { key: 'pokemon_raids_joined', label: 'Số lượt tham gia World Raid Boss', group: 'pokemon' },
  { key: 'pokemon_raid_damage', label: 'Tổng sát thương gây lên World Raid Boss', group: 'pokemon' },
  { key: 'pokemon_party_max_level', label: 'Level Pokémon cao nhất trong đội hình', group: 'pokemon' },
  // Pokémon Recurring (UTC+7 Daily/Weekly)
  { key: 'pokemon_daily_pve_wins', label: '[Daily] Thắng trận PvE hôm nay', group: 'pokemon_recurring' },
  { key: 'pokemon_daily_catches', label: '[Daily] Bắt Pokémon hôm nay', group: 'pokemon_recurring' },
  { key: 'pokemon_daily_tower_clears', label: '[Daily] Vượt tầng Battle Tower hôm nay', group: 'pokemon_recurring' },
  { key: 'pokemon_daily_dispatches', label: '[Daily] Lượt cử Pokémon Dispatch hôm nay', group: 'pokemon_recurring' },
  { key: 'pokemon_daily_egg_hatches', label: '[Daily] Số trứng ấp nở hôm nay', group: 'pokemon_recurring' },
  { key: 'pokemon_daily_raids', label: '[Daily] Lượt đánh World Raid hôm nay', group: 'pokemon_recurring' },
  { key: 'pokemon_weekly_pve_wins', label: '[Weekly] Thắng PvE trong tuần này', group: 'pokemon_recurring' },
  { key: 'pokemon_weekly_tower_pvp', label: '[Weekly] Điểm Tháp / PvP trong tuần này', group: 'pokemon_recurring' },
  { key: 'pokemon_weekly_boss_raid', label: '[Weekly] Điểm Boss / World Raid tuần này', group: 'pokemon_recurring' },
  // Nông trại, Bistro & Hoa
  { key: 'garden_balance_vnd', label: 'Số dư VNĐ hiện có (Nông trại & Bistro)', group: 'garden' },
  { key: 'garden_cycle', label: 'Số chu kỳ Nông trại đã trải qua', group: 'garden' },
  { key: 'garden_unlocked_plots', label: 'Số ô đất năm Nông trại đã mở khóa', group: 'garden' },
  { key: 'garden_restaurant_served', label: 'Tổng đơn khách đã phục vụ ở Bistro', group: 'garden' },
  { key: 'garden_restaurant_level', label: 'Cấp độ Nhà hàng Bistro', group: 'garden' },
  { key: 'garden_restaurant_revenue', label: 'Tổng doanh thu Nhà hàng Bistro (VNĐ)', group: 'garden' },
  { key: 'garden_restaurant_dishes', label: 'Số món ăn đã mở khóa ở Bistro', group: 'garden' },
  { key: 'garden_restaurant_streak', label: 'Chuỗi phục vụ 4–5 sao cao nhất Bistro', group: 'garden' },
  { key: 'garden_flowers_harvested', label: 'Tổng hoa đã thu hoạch ở Vườn Hoa', group: 'garden' },
  { key: 'garden_honey_collected', label: 'Tổng mật ong đã thu ở Vườn Hoa', group: 'garden' },
  // Vườn Đột Biến
  { key: 'mutant_coins', label: 'Số Coin Vườn Đột Biến hiện có', group: 'mutant' },
  { key: 'mutant_level', label: 'Cấp độ nông dân Vườn Đột Biến', group: 'mutant' },
  { key: 'mutant_planted', label: 'Tổng số cây Vườn Đột Biến đã trồng', group: 'mutant' },
  { key: 'mutant_harvested', label: 'Tổng lượt thu hoạch Vườn Đột Biến', group: 'mutant' },
  { key: 'mutant_earned', label: 'Tổng Coin Vườn Đột Biến đã kiếm', group: 'mutant' },
  { key: 'mutant_discovered_effects', label: 'Số đột biến đã khám phá (Mutant Index)', group: 'mutant' },
  { key: 'mutant_hybrids_count', label: 'Số giống lai Nursery đã tạo', group: 'mutant' },
  { key: 'mutant_daily_harvested', label: '[Daily] Thu hoạch Vườn Đột Biến hôm nay (UTC)', group: 'mutant' },
  // Chứng Khoán
  { key: 'stock_cash_vnd', label: 'Tiền mặt Chứng Khoán hiện có (VNĐ)', group: 'stock' },
  { key: 'stock_positions_count', label: 'Số mã cổ phiếu đang nắm giữ', group: 'stock' },
  { key: 'stock_orders_count', label: 'Tổng số lệnh Chứng Khoán đã khớp', group: 'stock' },
];

/**
 * @brief Human-readable labels explaining each supported Event Quest metric.
 */
export const EVENT_QUEST_METRIC_LABELS: Readonly<Record<CommunityEventQuestMetric, string>> = Object.fromEntries(
  EVENT_QUEST_METRIC_OPTIONS.map((opt) => [opt.key, opt.label]),
) as Record<CommunityEventQuestMetric, string>;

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

const VALID_CHARMS = new Set<CommunityEventCharmKey>(['shiny-charm', 'exp-charm', 'amulet-crown']);

const CHARM_DISPLAY_NAMES: Readonly<Record<CommunityEventCharmKey, string>> = {
  'shiny-charm': 'Shiny Charm (3x Shiny)',
  'exp-charm': 'Exp. Charm (+50% EXP)',
  'amulet-crown': 'Amulet Crown (+35% ¥)',
};

/**
 * @brief Clamps non-negative integer counts inside a reward payload and removes zero/empty entries.
 * @param raw Candidate reward object from admin input or DB JSON.
 * @return Normalized {@link CommunityEventReward}.
 */
export function sanitizeEventReward(raw: Partial<CommunityEventReward> | null | undefined): CommunityEventReward {
  const toNonNegInt = (val: unknown, max = 1_000_000_000): number | undefined => {
    const n = Math.floor(Number(val ?? 0));
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return Math.min(max, n);
  };

  const sanitizeMap = (
    input: unknown,
    maxQty = 9999,
    preserveCase = false,
  ): Record<string, number> | undefined => {
    if (!input || typeof input !== 'object') return undefined;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      const slug = preserveCase ? k.trim() : k.trim().toLowerCase();
      const qty = toNonNegInt(v, maxQty);
      if (slug && qty) {
        clean[slug] = qty;
      }
    }
    return Object.keys(clean).length > 0 ? clean : undefined;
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
  const great = toNonNegInt(raw?.greatBalls, 9999);
  if (great) out.greatBalls = great;
  const ultra = toNonNegInt(raw?.ultraBalls, 9999);
  if (ultra) out.ultraBalls = ultra;
  const master = toNonNegInt(raw?.masterBalls, 999);
  if (master) out.masterBalls = master;
  const potions = toNonNegInt(raw?.pokemonPotions, 9999);
  if (potions) out.pokemonPotions = potions;
  const superPotions = toNonNegInt(raw?.pokemonSuperPotions, 9999);
  if (superPotions) out.pokemonSuperPotions = superPotions;
  const revives = toNonNegInt(raw?.pokemonRevives, 9999);
  if (revives) out.pokemonRevives = revives;

  const pokemonItems = sanitizeMap(raw?.pokemonItems, 999, false);
  if (pokemonItems) out.pokemonItems = pokemonItems;
  const pokemonBerries = sanitizeMap(raw?.pokemonBerries, 9999, false);
  if (pokemonBerries) out.pokemonBerries = pokemonBerries;

  if (Array.isArray(raw?.pokemonUnlockCharms)) {
    const charms = Array.from(
      new Set(
        raw.pokemonUnlockCharms.filter((c): c is CommunityEventCharmKey =>
          VALID_CHARMS.has(c as CommunityEventCharmKey),
        ),
      ),
    );
    if (charms.length > 0) out.pokemonUnlockCharms = charms;
  }

  if (Array.isArray(raw?.pokemonGrants)) {
    const cleanGrants: CommunityEventPokemonGrant[] = [];
    for (const g of raw.pokemonGrants.slice(0, 6)) {
      if (!g || typeof g !== 'object') continue;
      const dexId = toNonNegInt(g.dexId, 1025);
      const name = typeof g.name === 'string' ? g.name.trim().toLowerCase().slice(0, 40) : '';
      if (!dexId || !name) continue;
      const types = Array.isArray(g.types)
        ? g.types.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 2)
        : ['normal'];
      const level = toNonNegInt(g.level ?? 5, 200) ?? 5;
      cleanGrants.push({
        dexId,
        name,
        types: types.length > 0 ? types : ['normal'],
        ...(g.baseStats ? { baseStats: { ...g.baseStats } } : {}),
        ...(Array.isArray(g.moves) && g.moves.length > 0 ? { moves: g.moves.slice(0, 4) } : {}),
        level,
        ...(g.isShiny ? { isShiny: true } : {}),
      });
    }
    if (cleanGrants.length > 0) out.pokemonGrants = cleanGrants;
  }

  const vnd = toNonNegInt(raw?.gardenVnd, 1_000_000_000);
  if (vnd) out.gardenVnd = vnd;
  const gardenInventory = sanitizeMap(raw?.gardenInventory, 99999, true);
  if (gardenInventory) out.gardenInventory = gardenInventory;
  const bistroGachaTickets = toNonNegInt(raw?.bistroGachaTickets, 999);
  if (bistroGachaTickets) out.bistroGachaTickets = bistroGachaTickets;
  const bistroXp = toNonNegInt(raw?.bistroXp, 1_000_000);
  if (bistroXp) out.bistroXp = bistroXp;
  const flowerSeeds = sanitizeMap(raw?.flowerSeeds, 9999, false);
  if (flowerSeeds) out.flowerSeeds = flowerSeeds;
  const flowerBundles = sanitizeMap(raw?.flowerBundles, 9999, false);
  if (flowerBundles) out.flowerBundles = flowerBundles;

  const mutantCoins = toNonNegInt(raw?.mutantCoins, 1_000_000_000);
  if (mutantCoins) out.mutantCoins = mutantCoins;
  const mutantSeeds = sanitizeMap(raw?.mutantSeeds, 9999, true);
  if (mutantSeeds) out.mutantSeeds = mutantSeeds;
  const mutantSupplies = sanitizeMap(raw?.mutantSupplies, 9999, true);
  if (mutantSupplies) out.mutantSupplies = mutantSupplies;
  const mutantTools = sanitizeMap(raw?.mutantTools, 99, true);
  if (mutantTools) out.mutantTools = mutantTools;

  const stockCashVnd = toNonNegInt(raw?.stockCashVnd, 1_000_000_000);
  if (stockCashVnd) out.stockCashVnd = stockCashVnd;

  return out;
}

/**
 * @brief Returns true when a sanitized reward object grants at least one cross-game currency, item, charm, seed, or Pokémon.
 * @param reward Candidate {@link CommunityEventReward}.
 * @return True if non-empty.
 */
export function hasAnyReward(reward: CommunityEventReward | null | undefined): boolean {
  if (!reward) return false;
  const hasEntries = (m: Record<string, number> | undefined) => Boolean(m && Object.keys(m).length > 0);
  return Boolean(
    (reward.pokemonYen && reward.pokemonYen > 0) ||
      (reward.towerTickets && reward.towerTickets > 0) ||
      (reward.pokemonBp && reward.pokemonBp > 0) ||
      (reward.redBalls && reward.redBalls > 0) ||
      (reward.greatBalls && reward.greatBalls > 0) ||
      (reward.ultraBalls && reward.ultraBalls > 0) ||
      (reward.masterBalls && reward.masterBalls > 0) ||
      (reward.pokemonPotions && reward.pokemonPotions > 0) ||
      (reward.pokemonSuperPotions && reward.pokemonSuperPotions > 0) ||
      (reward.pokemonRevives && reward.pokemonRevives > 0) ||
      hasEntries(reward.pokemonItems) ||
      hasEntries(reward.pokemonBerries) ||
      (reward.pokemonUnlockCharms && reward.pokemonUnlockCharms.length > 0) ||
      (reward.pokemonGrants && reward.pokemonGrants.length > 0) ||
      (reward.gardenVnd && reward.gardenVnd > 0) ||
      hasEntries(reward.gardenInventory) ||
      (reward.bistroGachaTickets && reward.bistroGachaTickets > 0) ||
      (reward.bistroXp && reward.bistroXp > 0) ||
      hasEntries(reward.flowerSeeds) ||
      hasEntries(reward.flowerBundles) ||
      (reward.mutantCoins && reward.mutantCoins > 0) ||
      hasEntries(reward.mutantSeeds) ||
      hasEntries(reward.mutantSupplies) ||
      hasEntries(reward.mutantTools) ||
      (reward.stockCashVnd && reward.stockCashVnd > 0),
  );
}

/** @brief Canonical D1 event ID for the Battle Tower Conquest event (`tower-conquest`). */
export const TOWER_CONQUEST_EVENT_ID = 'tower-conquest';

/** @brief Zero-JSON human-readable labels for curated Pokémon items granted by Events. */
const ITEM_SLUG_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  'rare-candy': 'Rare Candy',
  'sitrus-berry': 'Sitrus Berry',
  'leppa-berry': 'Leppa Berry',
  nugget: 'Nugget',
  'fire-stone': 'Fire Stone',
  'water-stone': 'Water Stone',
  'thunder-stone': 'Thunder Stone',
  'leaf-stone': 'Leaf Stone',
  'moon-stone': 'Moon Stone',
  'sun-stone': 'Sun Stone',
  'shiny-stone': 'Shiny Stone',
  'dusk-stone': 'Dusk Stone',
  'dawn-stone': 'Dawn Stone',
  'bottle-cap': 'Bottle Cap',
  'gold-bottle-cap': 'Gold Bottle Cap',
  'ability-patch': 'Ability Patch',
  'focus-sash': 'Focus Sash',
  'rocky-helmet': 'Rocky Helmet',
  'assault-vest': 'Assault Vest',
  'life-orb': 'Life Orb',
  'choice-band': 'Choice Band',
  'choice-specs': 'Choice Specs',
  'choice-scarf': 'Choice Scarf',
  'shiny-prism': 'Shiny Prism',
};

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
  if (reward.greatBalls && reward.greatBalls > 0) {
    parts.push(`+${reward.greatBalls} Great Ball`);
  }
  if (reward.ultraBalls && reward.ultraBalls > 0) {
    parts.push(`+${reward.ultraBalls} Ultra Ball`);
  }
  if (reward.masterBalls && reward.masterBalls > 0) {
    parts.push(`+${reward.masterBalls} Master Ball`);
  }
  if (reward.pokemonPotions && reward.pokemonPotions > 0) {
    parts.push(`+${reward.pokemonPotions} Potion`);
  }
  if (reward.pokemonSuperPotions && reward.pokemonSuperPotions > 0) {
    parts.push(`+${reward.pokemonSuperPotions} Super Potion`);
  }
  if (reward.pokemonRevives && reward.pokemonRevives > 0) {
    parts.push(`+${reward.pokemonRevives} Revive`);
  }
  if (reward.pokemonItems) {
    for (const [slug, qty] of Object.entries(reward.pokemonItems)) {
      if (qty > 0) {
        parts.push(`+${qty}x ${ITEM_SLUG_DISPLAY_NAMES[slug] ?? slug}`);
      }
    }
  }
  if (reward.pokemonBerries) {
    for (const [slug, qty] of Object.entries(reward.pokemonBerries)) {
      if (qty > 0) {
        parts.push(`+${qty}x ${ITEM_SLUG_DISPLAY_NAMES[slug] ?? slug}`);
      }
    }
  }
  if (reward.pokemonUnlockCharms) {
    for (const charm of reward.pokemonUnlockCharms) {
      parts.push(`Mở khóa ${CHARM_DISPLAY_NAMES[charm] ?? charm}`);
    }
  }
  if (reward.pokemonGrants) {
    for (const mon of reward.pokemonGrants) {
      parts.push(
        `+${mon.isShiny ? '★ ' : ''}${mon.name.toUpperCase()} Lv.${mon.level ?? 5}`,
      );
    }
  }
  if (reward.gardenVnd && reward.gardenVnd > 0) {
    parts.push(`+${reward.gardenVnd.toLocaleString('en-US')}đ VNĐ Nông trại`);
  }
  if (reward.bistroGachaTickets && reward.bistroGachaTickets > 0) {
    parts.push(`+${(reward.bistroGachaTickets * 350_000).toLocaleString('en-US')}đ Quỹ Nhân Sự Bistro`);
  }
  if (reward.bistroXp && reward.bistroXp > 0) {
    parts.push(`+${reward.bistroXp.toLocaleString('en-US')} EXP Bistro`);
  }
  if (reward.gardenInventory) {
    for (const [key, qty] of Object.entries(reward.gardenInventory)) {
      if (qty > 0) parts.push(`+${qty}x Farm:${key}`);
    }
  }
  if (reward.flowerSeeds) {
    for (const [key, qty] of Object.entries(reward.flowerSeeds)) {
      if (qty > 0) parts.push(`+${qty}x Hạt hoa:${key}`);
    }
  }
  if (reward.flowerBundles) {
    for (const [key, qty] of Object.entries(reward.flowerBundles)) {
      if (qty > 0) parts.push(`+${qty}x Bó hoa:${key}`);
    }
  }
  if (reward.mutantCoins && reward.mutantCoins > 0) {
    parts.push(`+${reward.mutantCoins.toLocaleString('en-US')} Coin Đột Biến`);
  }
  if (reward.mutantSeeds) {
    for (const [key, qty] of Object.entries(reward.mutantSeeds)) {
      if (qty > 0) parts.push(`+${qty}x Hạt ĐB:${key}`);
    }
  }
  if (reward.mutantSupplies) {
    for (const [key, qty] of Object.entries(reward.mutantSupplies)) {
      if (qty > 0) parts.push(`+${qty}x Vật tư ĐB:${key}`);
    }
  }
  if (reward.mutantTools) {
    for (const [key, qty] of Object.entries(reward.mutantTools)) {
      if (qty > 0) parts.push(`+${qty}x Dụng cụ ĐB:${key}`);
    }
  }
  if (reward.stockCashVnd && reward.stockCashVnd > 0) {
    parts.push(`+${reward.stockCashVnd.toLocaleString('en-US')}đ VNĐ Chứng khoán`);
  }
  return parts;
}

/**
 * @brief Computes a player's live progression number across Pokémon, Garden/Bistro/Flowers, Mutant Garden, and Stock metrics.
 * @param metric Target {@link CommunityEventQuestMetric}.
 * @param trainer Hydrated {@link PokemonTrainerState}.
 * @param garden Optional hydrated {@link GardenState}.
 * @param nowMs Current epoch milliseconds for evaluating UTC+7 / UTC daily & weekly keys.
 * @param mutant Optional hydrated {@link MutantGardenState}.
 * @param stock Optional hydrated {@link StockPortfolioState}.
 * @return Non-negative current progress value.
 */
export function evaluateQuestMetricValue(
  metric: CommunityEventQuestMetric,
  trainer: PokemonTrainerState,
  garden?: GardenState | null,
  nowMs: number = Date.now(),
  mutant?: MutantGardenState | null,
  stock?: StockPortfolioState | null,
): number {
  const stats = trainer.careerStats ?? {};
  const todayKey = getVnDateKey(nowMs);
  const weekKey = getVnIsoWeekKey(nowMs);
  const utcDayKey = new Date(nowMs).toISOString().slice(0, 10);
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
    case 'pokemon_shiny_caught':
      return stats.totalShinyCaught ?? 0;
    case 'pokemon_tower_best':
      return trainer.battleTowerBest ?? 0;
    case 'pokemon_tower_clears':
      return stats.totalTowerClears ?? 0;
    case 'pokemon_pvp_wins':
      return Math.max((trainer.pvpWins ?? 0) + (stats.pvpOnlineWins ?? 0), stats.totalMirrorWins ?? 0);
    case 'pokemon_pvp_elo':
      return Math.max(0, Math.floor(trainer.pvpElo ?? 1000));
    case 'pokemon_boss_defeats':
      return Math.max(trainer.defeatedBossZones?.length ?? 0, stats.totalBossDefeats ?? 0);
    case 'pokemon_eggs_hatched':
      return stats.totalEggsHatched ?? 0;
    case 'pokemon_raids_joined':
      return stats.totalRaidsJoined ?? 0;
    case 'pokemon_raid_damage':
      return Math.max(0, Math.floor(stats.totalRaidDamage ?? 0));
    case 'pokemon_party_max_level':
      return (trainer.party ?? []).reduce((mx, m) => Math.max(mx, m.level ?? 0), 0);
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
    case 'pokemon_daily_raids':
      return trainer.dailyRaidDate === todayKey ? (trainer.dailyRaidCount ?? 0) : 0;
    case 'pokemon_weekly_pve_wins':
      return weeklyBoardProgress('w-pve-25');
    case 'pokemon_weekly_tower_pvp':
      return weeklyBoardProgress('w-tower-pvp');
    case 'pokemon_weekly_boss_raid':
      return weeklyBoardProgress('w-boss-raid');
    case 'garden_balance_vnd':
      return Math.max(0, Math.floor(garden?.balanceVnd ?? 0));
    case 'garden_cycle':
      return Math.max(0, Math.floor(garden?.cycle ?? 0));
    case 'garden_unlocked_plots':
      return Math.max(0, Math.floor(garden?.unlockedAnnualPlots ?? 0));
    case 'garden_restaurant_served':
      return Math.max(0, Math.floor(garden?.restaurant?.totalServed ?? 0));
    case 'garden_restaurant_level':
      return Math.max(0, Math.floor(garden?.restaurant?.level ?? 1));
    case 'garden_restaurant_revenue':
      return Math.max(0, Math.floor(garden?.restaurant?.totalRevenueVnd ?? 0));
    case 'garden_restaurant_dishes':
      return garden?.restaurant?.unlockedDishes?.length ?? 0;
    case 'garden_restaurant_streak':
      return Math.max(0, Math.floor(garden?.restaurant?.bestServiceStreak ?? 0));
    case 'garden_flowers_harvested':
      return Math.max(0, Math.floor(garden?.flowerBackyard?.totalFlowersHarvested ?? 0));
    case 'garden_honey_collected':
      return Math.max(0, Math.floor(garden?.flowerBackyard?.totalHoneyCollected ?? 0));
    case 'mutant_coins':
      return Math.max(0, Math.floor(mutant?.coins ?? 0));
    case 'mutant_level':
      return Math.max(0, Math.floor(mutant?.farmingLevel ?? 1));
    case 'mutant_planted':
      return Math.max(0, Math.floor(mutant?.stats?.planted ?? 0));
    case 'mutant_harvested':
      return Math.max(0, Math.floor(mutant?.stats?.harvested ?? 0));
    case 'mutant_earned':
      return Math.max(0, Math.floor(mutant?.stats?.earned ?? 0));
    case 'mutant_discovered_effects':
      return mutant?.discoveredEffects?.length ?? 0;
    case 'mutant_hybrids_count':
      return mutant?.hybrids?.length ?? 0;
    case 'mutant_daily_harvested':
      return mutant?.dailyQuests?.dayKey === utcDayKey ? (mutant.dailyQuests.harvested ?? 0) : 0;
    case 'stock_cash_vnd':
      return Math.max(0, Math.floor(stock?.cashVnd ?? 0));
    case 'stock_positions_count':
      return stock?.positions?.length ?? 0;
    case 'stock_orders_count':
      return stock?.orders?.length ?? 0;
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

interface TowerMilestoneEntry {
  floor: number;
  description: string;
  reward: CommunityEventReward;
}

const TOWER_FIRST_100_MILESTONES: readonly TowerMilestoneEntry[] = [
  {
    floor: 1,
    description: 'Khởi động Battle Tower: chút lộ phí nhập môn cùng Red Ball & Sitrus Berry.',
    reward: { pokemonYen: 5_000, redBalls: 5, pokemonItems: { 'sitrus-berry': 2 } },
  },
  {
    floor: 5,
    description: 'Thử thách sớm Tầng 5: tiếp sức Ultra Ball, Rare Candy & Leppa Berry.',
    reward: { pokemonYen: 10_000, ultraBalls: 3, pokemonItems: { 'rare-candy': 1, 'leppa-berry': 2 } },
  },
  {
    floor: 10,
    description: 'Mốc 10 tầng đầu: tặng Vé Leo Tháp, 5 BP và Fire Stone.',
    reward: { pokemonYen: 15_000, pokemonBp: 5, towerTickets: 1, pokemonItems: { 'fire-stone': 1 } },
  },
  {
    floor: 15,
    description: 'Vượt Tầng 15: nhận Water Stone, Ultra Ball & Rare Candy.',
    reward: { pokemonYen: 18_000, ultraBalls: 4, pokemonItems: { 'water-stone': 1, 'rare-candy': 1 } },
  },
  {
    floor: 20,
    description: 'Mốc 20 tầng: tặng Vé Leo Tháp, Thunder Stone & chút vốn VNĐ Bistro.',
    reward: {
      pokemonYen: 22_000,
      pokemonBp: 8,
      towerTickets: 1,
      gardenVnd: 15_000,
      pokemonItems: { 'thunder-stone': 1 },
    },
  },
  {
    floor: 25,
    description: 'Tứ kết 100 tầng: nhận Leaf Stone, BP & Rare Candy.',
    reward: { pokemonYen: 25_000, pokemonBp: 10, pokemonItems: { 'leaf-stone': 1, 'rare-candy': 2 } },
  },
  {
    floor: 30,
    description: 'Mốc 30 tầng: tặng Vé Leo Tháp, Moon Stone & Ultra Ball.',
    reward: {
      pokemonYen: 30_000,
      pokemonBp: 12,
      towerTickets: 1,
      ultraBalls: 5,
      pokemonItems: { 'moon-stone': 1 },
    },
  },
  {
    floor: 35,
    description: 'Vượt Tầng 35: bổ sung Sun Stone & Rare Candy.',
    reward: { pokemonYen: 35_000, pokemonBp: 12, pokemonItems: { 'sun-stone': 1, 'rare-candy': 2 } },
  },
  {
    floor: 40,
    description: 'Mốc 40 tầng: tặng Vé Leo Tháp & 1 Bottle Cap rèn IV.',
    reward: { pokemonYen: 40_000, pokemonBp: 15, towerTickets: 1, pokemonItems: { 'bottle-cap': 1 } },
  },
  {
    floor: 45,
    description: 'Áp sát Tầng 50: Shiny Stone, Rare Candy & quỹ VNĐ Bistro.',
    reward: {
      pokemonYen: 45_000,
      pokemonBp: 15,
      gardenVnd: 25_000,
      pokemonItems: { 'shiny-stone': 1, 'rare-candy': 2 },
    },
  },
  {
    floor: 50,
    description: 'Đại mốc Tầng 50: tặng Vé Leo Tháp, 1 Master Ball & 3 Nugget!',
    reward: {
      pokemonYen: 60_000,
      pokemonBp: 25,
      towerTickets: 1,
      masterBalls: 1,
      pokemonItems: { nugget: 3 },
    },
  },
  {
    floor: 55,
    description: 'Nửa sau Battle Tower: Dusk Stone, Ultra Ball & Rare Candy.',
    reward: { pokemonYen: 50_000, pokemonBp: 15, ultraBalls: 6, pokemonItems: { 'dusk-stone': 1, 'rare-candy': 2 } },
  },
  {
    floor: 60,
    description: 'Mốc 60 tầng: tặng Vé Leo Tháp, Dawn Stone & Sitrus Berry.',
    reward: {
      pokemonYen: 55_000,
      pokemonBp: 20,
      towerTickets: 1,
      pokemonItems: { 'dawn-stone': 1, 'sitrus-berry': 5 },
    },
  },
  {
    floor: 65,
    description: 'Vượt Tầng 65: Rare Candy, Nugget & VNĐ Bistro.',
    reward: {
      pokemonYen: 60_000,
      pokemonBp: 20,
      gardenVnd: 35_000,
      pokemonItems: { 'rare-candy': 3, nugget: 2 },
    },
  },
  {
    floor: 70,
    description: 'Mốc 70 tầng: tặng Vé Leo Tháp & 1 Bottle Cap.',
    reward: { pokemonYen: 65_000, pokemonBp: 25, towerTickets: 1, pokemonItems: { 'bottle-cap': 1 } },
  },
  {
    floor: 75,
    description: 'Tam phần tư 100 tầng: Ultra Ball, Rare Candy & Leppa Berry.',
    reward: {
      pokemonYen: 70_000,
      pokemonBp: 25,
      ultraBalls: 8,
      pokemonItems: { 'rare-candy': 3, 'leppa-berry': 5 },
    },
  },
  {
    floor: 80,
    description: 'Mốc 80 tầng: tặng Vé Leo Tháp & 1 Ability Patch đổi Trait.',
    reward: { pokemonYen: 75_000, pokemonBp: 30, towerTickets: 1, pokemonItems: { 'ability-patch': 1 } },
  },
  {
    floor: 85,
    description: 'Chặng nước rút: Rare Candy, Nugget & VNĐ Bistro.',
    reward: {
      pokemonYen: 80_000,
      pokemonBp: 30,
      gardenVnd: 50_000,
      pokemonItems: { 'rare-candy': 4, nugget: 3 },
    },
  },
  {
    floor: 90,
    description: 'Mốc 90 tầng: tặng Vé Leo Tháp & 1 Bottle Cap.',
    reward: { pokemonYen: 90_000, pokemonBp: 35, towerTickets: 1, pokemonItems: { 'bottle-cap': 1 } },
  },
  {
    floor: 95,
    description: 'Ngưỡng cửa Tầng 100: 10 Ultra Ball & 5 Rare Candy.',
    reward: { pokemonYen: 100_000, pokemonBp: 35, ultraBalls: 10, pokemonItems: { 'rare-candy': 5 } },
  },
  {
    floor: 100,
    description: 'Hoàn tất 100 tầng đầu tiên: Vé Leo Tháp, 1 Master Ball & 1 Gold Bottle Cap!',
    reward: {
      pokemonYen: 150_000,
      pokemonBp: 60,
      towerTickets: 1,
      masterBalls: 1,
      pokemonItems: { 'gold-bottle-cap': 1 },
    },
  },
];

/**
 * @brief Builds the 21 curated Battle Tower milestone quests spanning Floors 1 to 100 with diverse rewards.
 * @return Ordered list of {@link CommunityEventQuestSpec} stored as base quests in D1.
 */
export function buildTowerConquestFirst100Quests(): CommunityEventQuestSpec[] {
  return TOWER_FIRST_100_MILESTONES.map((entry) => ({
    id: `q-tower-f${entry.floor}`,
    title: `Chinh Phục Tầng ${entry.floor} Battle Tower`,
    description: entry.description,
    metric: 'pokemon_tower_best',
    target: entry.floor,
    reward: {
      ...entry.reward,
      ...(entry.reward.pokemonItems ? { pokemonItems: { ...entry.reward.pokemonItems } } : {}),
    },
  }));
}

/**
 * @brief Generates an endless Battle Tower milestone quest for floors above 100 (every 10 floors).
 * @details Rewards scale cleanly in PokéYen and BP without inflating endgame shops, guaranteeing +1 Tower Ticket every 10 floors and +1 Master Ball every 50 floors.
 * @param floor Target Battle Tower floor greater than 100 and divisible by 10.
 * @return Dynamically synthesized {@link CommunityEventQuestSpec}.
 */
export function buildTowerConquestEndlessMilestone(floor: number): CommunityEventQuestSpec {
  const normalizedFloor = Math.max(110, Math.floor(floor / 10) * 10);
  const step = Math.floor((normalizedFloor - 100) / 10);
  const isFiftyMilestone = normalizedFloor % 50 === 0;
  const reward: CommunityEventReward = {
    pokemonYen: Math.min(200_000, 40_000 + step * 5_000),
    pokemonBp: Math.min(40, 10 + step),
    towerTickets: 1,
    ...(isFiftyMilestone ? { masterBalls: 1 } : {}),
  };

  return {
    id: `q-tower-f${normalizedFloor}`,
    title: `Chinh Phục Tầng ${normalizedFloor} Battle Tower`,
    description: isFiftyMilestone
      ? `Mốc Vô Hạn 50 tầng #${normalizedFloor}: thưởng PokéYen + BP + 1 Vé Leo Tháp + 1 Master Ball!`
      : `Mốc Vô Hạn #${normalizedFloor}: thưởng PokéYen + BP + 1 Vé Leo Tháp.`,
    metric: 'pokemon_tower_best',
    target: normalizedFloor,
    reward,
  };
}

/**
 * @brief Appends dynamic Battle Tower endless milestones (F110, F120, ...) ahead of the player's current record.
 * @param baseQuests Stored quests from D1 `community_events.quests_json` (e.g., Floors 1–100 plus any Admin edits).
 * @param towerBest Player's highest Battle Tower floor record.
 * @param claimedKeys Claim keys already recorded for this player in `community_event_claims`.
 * @return Combined ordered list of base quests and dynamic endless milestones up to the lookahead horizon.
 */
export function expandTowerConquestQuests(
  baseQuests: CommunityEventQuestSpec[],
  towerBest: number,
  claimedKeys: ReadonlySet<string>,
): CommunityEventQuestSpec[] {
  let maxClaimedFloor = 0;
  for (const key of claimedKeys) {
    const match = /^quest:q-tower-f(\d+)/.exec(key);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxClaimedFloor) {
        maxClaimedFloor = parsed;
      }
    }
  }

  const anchorFloor = Math.max(Math.max(0, Math.floor(towerBest || 0)), maxClaimedFloor);
  const horizonFloor = Math.min(10_000, Math.max(200, Math.ceil((anchorFloor + 50) / 50) * 50));

  const seenIds = new Set(baseQuests.map((q) => q.id));
  const combined = [...baseQuests];
  for (let floor = 110; floor <= horizonFloor; floor += 10) {
    const id = `q-tower-f${floor}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    combined.push(buildTowerConquestEndlessMilestone(floor));
  }
  return combined;
}
