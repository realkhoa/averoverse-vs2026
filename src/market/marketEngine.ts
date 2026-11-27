/**
 * @file src/market/marketEngine.ts
 * @brief Dynamic server-wide market pricing, bid-ask spread balancing, and floor-streak penalty engine.
 */

export const MARKET_FLOOR_1 = 0.7;
export const MARKET_FLOOR_2 = 0.3;
export const MARKET_CEILING = 1.45;
export const MARKET_FLOOR_STREAK_THRESHOLD = 5;
export const MARKET_SPREAD_PCT = 0.15;
export const DEMAND_OFFSET_WEIGHT = 0.85;
export const MAX_STEP_DOWN_NORMAL = 0.12;
export const MAX_STEP_DOWN_DEEP = 0.08;
export const MAX_STEP_UP = 0.1;

export type MarketSourceKind = 'garden' | 'world';

export type MarketPriceStatus =
  | 'scarcity'
  | 'normal'
  | 'oversupply'
  | 'floor_warning'
  | 'deep_crash';

export interface MarketItemSnapshot {
  /** Unique item identifier matching crop ID or world item ID. */
  itemId: string;
  /** Display name in Vietnamese. */
  itemName: string;
  /** Origin catalog ('garden' | 'world'). */
  source: MarketSourceKind;
  /** Measurement unit ('kg', 'con', 'bó', etc.). */
  unit: string;
  /** Base catalog price in VND at 1.00x multiplier. */
  basePriceVnd: number;
  /** Current market multiplier in [0.30, 1.45]. */
  multiplier: number;
  /** Current sell price in VND (basePriceVnd * multiplier). */
  sellPriceVnd: number;
  /** Current buy price in VND for Restaurant / buyers (sellPriceVnd * (1 + spread)). */
  buyPriceVnd: number;
  /** Consecutive cycles stuck at or below the -30% floor (0.70x). */
  floorStreak: number;
  /** Quantity sold in the active cycle so far. */
  soldCurrentCycle: number;
  /** Quantity bought in the active cycle so far. */
  boughtCurrentCycle: number;
  /** Quantity sold in the most recently settled cycle. */
  lastSoldQty: number;
  /** Quantity bought in the most recently settled cycle. */
  lastBoughtQty: number;
  /** Derived market status badge. */
  status: MarketPriceStatus;
}

export interface MarketHistoryPoint {
  /** World cycle number. */
  cycle: number;
  /** Item identifier. */
  itemId: string;
  /** Quantity sold during this cycle. */
  soldQty: number;
  /** Quantity bought during this cycle. */
  boughtQty: number;
  /** Dynamic server average baseline during this cycle. */
  baselineAvg: number;
  /** Resulting market multiplier at cycle close. */
  multiplier: number;
  /** Resulting sell price in VND. */
  sellPriceVnd: number;
  /** Resulting buy price in VND. */
  buyPriceVnd: number;
  /** Consecutive floor streak at cycle close. */
  floorStreak: number;
}

export interface SettleCyclePriceInput {
  /** Base price in VND at 1.00x. */
  basePriceVnd: number;
  /** Previous cycle multiplier. */
  currentMultiplier: number;
  /** Previous consecutive cycles stuck at -30% floor. */
  floorStreak: number;
  /** Total quantity sold across the server in the settled cycle. */
  soldQty: number;
  /** Total quantity bought across the server in the settled cycle. */
  boughtQty: number;
  /** Dynamic server average baseline for this cycle. */
  baselineQty: number;
}

export interface SettleCyclePriceResult {
  /** Updated multiplier after settling this cycle. */
  nextMultiplier: number;
  /** Updated consecutive floor-streak count. */
  nextFloorStreak: number;
  /** Updated sell price in VND. */
  sellPriceVnd: number;
  /** Updated buy price in VND (always strictly >= sellPriceVnd). */
  buyPriceVnd: number;
  /** Derived market status. */
  status: MarketPriceStatus;
}

/**
 * @brief Clamps a numeric value into [min, max].
 * @param value Input number.
 * @param min Lower bound.
 * @param max Upper bound.
 * @return Clamped number.
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * @brief Rounds a multiplier to 4 decimal places for stable storage and display.
 * @param value Raw multiplier.
 * @return Rounded multiplier.
 */
function roundMultiplier(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * @brief Computes the Restaurant / buyer purchase price from the current sell price using a bid-ask spread.
 * @param sellPriceVnd Current market sell price in VND.
 * @param spreadPct Spread ratio above sell price (defaults to MARKET_SPREAD_PCT = 0.15).
 * @return Buy price in VND, guaranteed strictly higher than sellPriceVnd when sellPriceVnd > 0.
 */
export function computeBuyPrice(sellPriceVnd: number, spreadPct = MARKET_SPREAD_PCT): number {
  const safeSell = Math.max(0, Math.round(sellPriceVnd));
  if (safeSell === 0) return 0;
  const rawBuy = Math.round(safeSell * (1 + Math.max(0.01, spreadPct)));
  return Math.max(safeSell + 1, rawBuy);
}

/**
 * @brief Derives a human-readable market status classification from multiplier and floor streak.
 * @param multiplier Current price multiplier.
 * @param floorStreak Consecutive cycles at the -30% floor.
 * @return MarketPriceStatus value.
 */
export function getMarketPriceStatus(multiplier: number, floorStreak: number): MarketPriceStatus {
  if (multiplier < MARKET_FLOOR_1 - 0.005) {
    return 'deep_crash';
  }
  if (multiplier <= MARKET_FLOOR_1 + 0.005 && floorStreak >= 1) {
    return 'floor_warning';
  }
  if (multiplier < 0.95) {
    return 'oversupply';
  }
  if (multiplier > 1.05) {
    return 'scarcity';
  }
  return 'normal';
}

/**
 * @brief Computes the dynamic server-wide EMA baseline from per-item net supply volumes in the settled cycle.
 * @details Averages all active positive volumes in the current cycle (falling back to 0 if no trades occurred)
 *          and blends 35% with the previous EMA baseline (65%) so thresholds adapt as server population grows.
 * @param prevBaseline Previous EMA baseline quantity.
 * @param itemVolumes Array of per-item traded/net volumes for the settled cycle.
 * @return Updated positive baseline quantity (minimum 1).
 */
export function computeDynamicServerBaseline(prevBaseline: number, itemVolumes: number[]): number {
  const safePrev = Number.isFinite(prevBaseline) && prevBaseline > 0 ? prevBaseline : 10;
  const activeVolumes = itemVolumes.filter((v) => Number.isFinite(v) && v > 0);
  if (activeVolumes.length === 0) {
    // Slowly decay baseline toward a modest floor when the server is idle, never dropping below 1.
    return Math.max(1, Math.round((safePrev * 0.9 + 1 * 0.1) * 100) / 100);
  }
  const cycleAvg = activeVolumes.reduce((sum, v) => sum + v, 0) / activeVolumes.length;
  const next = safePrev * 0.65 + cycleAvg * 0.35;
  return Math.max(1, Math.round(next * 100) / 100);
}

/**
 * @brief Settles a single item's market price multiplier and floor streak for a completed cycle.
 * @details
 *  - Oversupply (`netSupply > baselineQty`): drops up to -12%/cycle toward the -30% floor (`0.70x`).
 *  - Stuck at -30% floor for > 5 consecutive cycles (`floorStreak > 5`): unlocks deep crash down to -70% (`0.30x`).
 *  - Undersupply / zero sales (`soldQty === 0` or `netSupply < 0.75 * baselineQty`): recovers & rises toward +45% (`1.45x`).
 * @param input Cycle volume and prior price state.
 * @return Updated multiplier, floor streak, sell/buy prices, and status.
 */
export function settleItemCyclePrice(input: SettleCyclePriceInput): SettleCyclePriceResult {
  const safeBaseline = Math.max(1, input.baselineQty);
  const netSupply = input.soldQty - input.boughtQty * DEMAND_OFFSET_WEIGHT;
  let nextMultiplier = clamp(input.currentMultiplier, MARKET_FLOOR_2, MARKET_CEILING);
  let nextFloorStreak = Math.max(0, Math.floor(input.floorStreak));

  if (netSupply > safeBaseline) {
    const excessRatio = (netSupply - safeBaseline) / safeBaseline;
    const isAtFloor1 = nextMultiplier <= MARKET_FLOOR_1 + 0.005;

    if (isAtFloor1) {
      nextFloorStreak += 1;
      if (nextFloorStreak > MARKET_FLOOR_STREAK_THRESHOLD) {
        const deepStep = Math.min(MAX_STEP_DOWN_DEEP, 0.03 + excessRatio * 0.04);
        nextMultiplier = Math.max(MARKET_FLOOR_2, nextMultiplier - deepStep);
      } else {
        nextMultiplier = MARKET_FLOOR_1;
      }
    } else {
      const stepDown = Math.min(MAX_STEP_DOWN_NORMAL, 0.03 + excessRatio * 0.07);
      nextMultiplier = Math.max(MARKET_FLOOR_1, nextMultiplier - stepDown);
      if (nextMultiplier <= MARKET_FLOOR_1 + 0.005) {
        nextMultiplier = MARKET_FLOOR_1;
        nextFloorStreak = Math.max(1, nextFloorStreak + 1);
      } else {
        nextFloorStreak = 0;
      }
    }
  } else if (input.soldQty <= 0 || netSupply < safeBaseline * 0.75) {
    const deficitRatio =
      input.soldQty <= 0
        ? 1
        : clamp((safeBaseline * 0.75 - netSupply) / (safeBaseline * 0.75), 0.1, 1);
    const stepUp = Math.min(MAX_STEP_UP, 0.025 + deficitRatio * 0.065);
    nextMultiplier = Math.min(MARKET_CEILING, nextMultiplier + stepUp);
    nextFloorStreak = nextMultiplier > MARKET_FLOOR_1 + 0.02 ? 0 : Math.max(0, nextFloorStreak - 1);
  } else {
    // Balanced zone: gentle mean reversion toward 1.00x
    if (nextMultiplier < 0.99) {
      nextMultiplier = Math.min(1, nextMultiplier + 0.02);
    } else if (nextMultiplier > 1.01) {
      nextMultiplier = Math.max(1, nextMultiplier - 0.02);
    }
    if (nextMultiplier > MARKET_FLOOR_1 + 0.02) {
      nextFloorStreak = 0;
    }
  }

  nextMultiplier = roundMultiplier(clamp(nextMultiplier, MARKET_FLOOR_2, MARKET_CEILING));
  const sellPriceVnd = Math.max(1, Math.round(input.basePriceVnd * nextMultiplier));
  const buyPriceVnd = computeBuyPrice(sellPriceVnd);
  const status = getMarketPriceStatus(nextMultiplier, nextFloorStreak);

  return {
    nextMultiplier,
    nextFloorStreak,
    sellPriceVnd,
    buyPriceVnd,
    status,
  };
}
