import {
  computeBuyPrice,
  computeDynamicServerBaseline,
  DEMAND_OFFSET_WEIGHT,
  getMarketPriceStatus,
  MARKET_SPREAD_PCT,
  settleItemCyclePrice,
  type MarketHistoryPoint,
  type MarketItemSnapshot,
  type MarketSourceKind,
} from '../src/market/marketEngine';
import {
  CHICKEN_MARKET_PRODUCTS,
  COW_MARKET_PRODUCTS,
  DUCK_MARKET_PRODUCTS,
  FISH_SPECIES,
  type CropSpec,
  type GardenState,
} from '../src/garden/gardenEngine';
import {
  autoRestockRestaurantFromMarket,
  buyIngredientIntoFridge,
  getRestaurantState,
} from '../src/restaurant/restaurantEngine';
import type { WorldItemSpec } from '../src/garden/worldEngine';
import type { GardenWorldInfo } from '../shared/types';
import { ensureBotsSeeded, runBotsTurn } from './bots';
import {
  getSharedWorldInfo,
  loadGardenCrops,
  loadGardenWorldItems,
  loadOrCreatePlayerGarden,
  savePlayerGarden,
} from './garden';

/**
 * @file worker/market.ts
 * @brief Cloudflare D1 persistence, cycle-by-cycle settlement, and trade tracking for the dynamic Market.
 */

interface MarketMetaRow {
  last_settled_cycle: number;
  baseline_ema_qty: number;
}

interface MarketItemRow {
  item_id: string;
  item_name: string;
  source: MarketSourceKind;
  unit: string;
  base_price_vnd: number;
  multiplier: number;
  floor_streak: number;
  sold_current_cycle: number;
  bought_current_cycle: number;
  last_sold_qty: number;
  last_bought_qty: number;
  updated_cycle: number;
}

interface MarketHistoryRow {
  cycle: number;
  item_id: string;
  sold_qty: number;
  bought_qty: number;
  baseline_avg: number;
  multiplier: number;
  sell_price_vnd: number;
  buy_price_vnd: number;
  floor_streak: number;
}

export interface MarketOverviewResponse {
  /** Current shared server cycle. */
  cycle: number;
  /** Dynamic server-wide average volume baseline. */
  baselineQty: number;
  /** Configured bid-ask spread percentage for buyers/Restaurant. */
  spreadPct: number;
  /** Current snapshots for all tracked Garden and World items. */
  items: MarketItemSnapshot[];
  /** Recent per-cycle price and volume history keyed by itemId. */
  historyByItem: Record<string, MarketHistoryPoint[]>;
}

/**
 * @brief Executes prepared statements using D1 batch when available, falling back to sequential execution in mock tests.
 * @param db Cloudflare D1 database binding.
 * @param stmts Prepared statements to execute.
 */
async function executeBatch(db: D1Database, stmts: D1PreparedStatement[]): Promise<void> {
  if (stmts.length === 0) return;
  if (typeof db.batch === 'function') {
    await db.batch(stmts);
    return;
  }
  for (const stmt of stmts) {
    await stmt.run();
  }
}

/**
 * @brief Ensures all enabled crops and world items exist in market_items and updates catalog metadata.
 * @param db Cloudflare D1 database binding.
 * @param currentCycle Current shared server cycle.
 * @param crops Active Garden crop catalog.
 * @param worldItems Active World item catalog.
 */
async function syncMarketCatalog(
  db: D1Database,
  currentCycle: number,
  crops: Record<string, CropSpec>,
  worldItems: Record<string, WorldItemSpec>,
): Promise<void> {
  const statements: D1PreparedStatement[] = [];

  for (const crop of Object.values(crops)) {
    statements.push(
      db
        .prepare(
          `INSERT INTO market_items (
             item_id, item_name, source, unit, base_price_vnd, multiplier, floor_streak, updated_cycle
           ) VALUES (?1, ?2, 'garden', 'kg', ?3, 1.0, 0, ?4)
           ON CONFLICT(item_id) DO UPDATE SET
             item_name = excluded.item_name,
             base_price_vnd = excluded.base_price_vnd`,
        )
        .bind(crop.id, crop.name, crop.basePricePerKg, currentCycle),
    );
  }

  for (const item of Object.values(worldItems)) {
    statements.push(
      db
        .prepare(
          `INSERT INTO market_items (
             item_id, item_name, source, unit, base_price_vnd, multiplier, floor_streak, updated_cycle
           ) VALUES (?1, ?2, 'world', ?3, ?4, 1.0, 0, ?5)
           ON CONFLICT(item_id) DO UPDATE SET
             item_name = excluded.item_name,
             unit = excluded.unit,
             base_price_vnd = excluded.base_price_vnd`,
        )
        .bind(item.id, item.name, item.unit, item.basePriceVnd, currentCycle),
    );
  }

  for (const fish of Object.values(FISH_SPECIES)) {
    statements.push(
      db
        .prepare(
          `INSERT INTO market_items (
             item_id, item_name, source, unit, base_price_vnd, multiplier, floor_streak, updated_cycle
           ) VALUES (?1, ?2, 'world', 'kg', ?3, 1.0, 0, ?4)
           ON CONFLICT(item_id) DO UPDATE SET
             item_name = excluded.item_name,
             unit = 'kg',
             base_price_vnd = excluded.base_price_vnd`,
        )
        .bind(fish.id, fish.name, fish.basePricePerKg, currentCycle),
    );
  }

  for (const prod of [...CHICKEN_MARKET_PRODUCTS, ...DUCK_MARKET_PRODUCTS, ...COW_MARKET_PRODUCTS]) {
    statements.push(
      db
        .prepare(
          `INSERT INTO market_items (
             item_id, item_name, source, unit, base_price_vnd, multiplier, floor_streak, updated_cycle
           ) VALUES (?1, ?2, 'world', ?3, ?4, 1.0, 0, ?5)
           ON CONFLICT(item_id) DO UPDATE SET
             item_name = excluded.item_name,
             unit = excluded.unit,
             base_price_vnd = excluded.base_price_vnd`,
        )
        .bind(prod.id, prod.name, prod.unit, prod.basePriceVnd, currentCycle),
    );
  }

  await executeBatch(db, statements);
}

/**
 * @brief Settles any unclosed server cycles in market_items and records market_history snapshots.
 * @param db Cloudflare D1 database binding.
 * @param targetCycle Current shared server cycle.
 * @param crops Active Garden crop catalog.
 * @param worldItems Active World item catalog.
 * @return Updated market_meta state.
 */
export async function syncAndSettleMarket(
  db: D1Database,
  targetCycle: number,
  crops: Record<string, CropSpec>,
  worldItems: Record<string, WorldItemSpec>,
): Promise<{ lastSettledCycle: number; baselineQty: number }> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO market_meta (id, last_settled_cycle, baseline_ema_qty)
       VALUES (1, ?1, 10)`,
    )
    .bind(targetCycle)
    .run();

  await syncMarketCatalog(db, targetCycle, crops, worldItems);

  const meta = await db
    .prepare('SELECT last_settled_cycle, baseline_ema_qty FROM market_meta WHERE id = 1 LIMIT 1')
    .first<MarketMetaRow>();

  let lastSettled = meta?.last_settled_cycle ?? targetCycle;
  let baselineQty = meta?.baseline_ema_qty ?? 10;

  if (lastSettled >= targetCycle) {
    await ensureBotsSeeded(db, targetCycle, crops);
    return { lastSettledCycle: lastSettled, baselineQty };
  }

  const itemRes = await db
    .prepare(
      `SELECT item_id, item_name, source, unit, base_price_vnd, multiplier, floor_streak,
              sold_current_cycle, bought_current_cycle, last_sold_qty, last_bought_qty, updated_cycle
       FROM market_items`,
    )
    .all<MarketItemRow>();

  const rows = itemRes.results ?? [];
  const gap = targetCycle - lastSettled;
  const maxSteps = 12;
  const startCycle = gap > maxSteps ? targetCycle - maxSteps : lastSettled;

  for (let c = startCycle; c < targetCycle; c += 1) {
    const isFirstStepFromRecorded = c === startCycle;
    const currentMultipliers: Record<string, number> = {};
    for (const r of rows) {
      currentMultipliers[r.item_id] = r.multiplier;
    }
    const botSold = await runBotsTurn(db, c, crops, currentMultipliers);

    const stepVolumes = rows.map((r) => {
      const playerSold = isFirstStepFromRecorded ? r.sold_current_cycle : 0;
      const sold = playerSold + (botSold[r.item_id] ?? 0);
      const bought = isFirstStepFromRecorded ? r.bought_current_cycle : 0;
      return Math.max(0, sold - bought * DEMAND_OFFSET_WEIGHT);
    });
    baselineQty = computeDynamicServerBaseline(baselineQty, stepVolumes);

    const historyStmts: D1PreparedStatement[] = [];
    for (const r of rows) {
      const playerSold = isFirstStepFromRecorded ? r.sold_current_cycle : 0;
      const sold = playerSold + (botSold[r.item_id] ?? 0);
      const bought = isFirstStepFromRecorded ? r.bought_current_cycle : 0;
      const settled = settleItemCyclePrice({
        basePriceVnd: r.base_price_vnd,
        currentMultiplier: r.multiplier,
        floorStreak: r.floor_streak,
        soldQty: sold,
        boughtQty: bought,
        baselineQty,
      });

      r.multiplier = settled.nextMultiplier;
      r.floor_streak = settled.nextFloorStreak;
      r.last_sold_qty = sold;
      r.last_bought_qty = bought;
      r.sold_current_cycle = 0;
      r.bought_current_cycle = 0;
      r.updated_cycle = c + 1;

      historyStmts.push(
        db
          .prepare(
            `INSERT OR REPLACE INTO market_history (
               cycle, item_id, sold_qty, bought_qty, baseline_avg, multiplier, sell_price_vnd, buy_price_vnd, floor_streak
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
          )
          .bind(
            c,
            r.item_id,
            sold,
            bought,
            baselineQty,
            settled.nextMultiplier,
            settled.sellPriceVnd,
            settled.buyPriceVnd,
            settled.nextFloorStreak,
          ),
      );
    }

    await executeBatch(db, historyStmts);
  }

  const updateItemStmts = rows.map((r) =>
    db
      .prepare(
        `UPDATE market_items
         SET multiplier = ?1,
             floor_streak = ?2,
             sold_current_cycle = 0,
             bought_current_cycle = 0,
             last_sold_qty = ?3,
             last_bought_qty = ?4,
             updated_cycle = ?5
         WHERE item_id = ?6`,
      )
      .bind(r.multiplier, r.floor_streak, r.last_sold_qty, r.last_bought_qty, targetCycle, r.item_id),
  );

  await executeBatch(db, updateItemStmts);

  await db
    .prepare(
      `UPDATE market_meta
       SET last_settled_cycle = ?1, baseline_ema_qty = ?2, updated_at = ?3
       WHERE id = 1`,
    )
    .bind(targetCycle, baselineQty, new Date().toISOString())
    .run();

  lastSettled = targetCycle;
  return { lastSettledCycle: lastSettled, baselineQty };
}

/**
 * @brief Converts a MarketItemRow into a typed MarketItemSnapshot with derived sell/buy prices and status.
 * @param row Database row from market_items.
 * @return Typed MarketItemSnapshot.
 */
function mapMarketRow(row: MarketItemRow): MarketItemSnapshot {
  const sellPriceVnd = Math.max(1, Math.round(row.base_price_vnd * row.multiplier));
  const buyPriceVnd = computeBuyPrice(sellPriceVnd);
  return {
    itemId: row.item_id,
    itemName: row.item_name,
    source: row.source,
    unit: row.unit,
    basePriceVnd: row.base_price_vnd,
    multiplier: row.multiplier,
    sellPriceVnd,
    buyPriceVnd,
    floorStreak: row.floor_streak,
    soldCurrentCycle: row.sold_current_cycle,
    boughtCurrentCycle: row.bought_current_cycle,
    lastSoldQty: row.last_sold_qty,
    lastBoughtQty: row.last_bought_qty,
    status: getMarketPriceStatus(row.multiplier, row.floor_streak),
  };
}

/**
 * @brief Loads the live Market overview including dynamic server baseline, items, and recent cycle history.
 * @param db Cloudflare D1 database binding.
 * @param currentCycle Current shared server cycle.
 * @param crops Active Garden crop catalog.
 * @param worldItems Active World item catalog.
 * @return MarketOverviewResponse ready for frontend rendering.
 */
export async function getMarketOverview(
  db: D1Database,
  currentCycle: number,
  crops: Record<string, CropSpec>,
  worldItems: Record<string, WorldItemSpec>,
): Promise<MarketOverviewResponse> {
  const { baselineQty } = await syncAndSettleMarket(db, currentCycle, crops, worldItems);

  const [itemRes, historyRes] = await Promise.all([
    db
      .prepare(
        `SELECT item_id, item_name, source, unit, base_price_vnd, multiplier, floor_streak,
                sold_current_cycle, bought_current_cycle, last_sold_qty, last_bought_qty, updated_cycle
         FROM market_items
         ORDER BY source ASC, item_name ASC`,
      )
      .all<MarketItemRow>(),
    db
      .prepare(
        `SELECT cycle, item_id, sold_qty, bought_qty, baseline_avg, multiplier, sell_price_vnd, buy_price_vnd, floor_streak
         FROM market_history
         WHERE cycle >= ?1
         ORDER BY cycle ASC`,
      )
      .bind(Math.max(1, currentCycle - 24))
      .all<MarketHistoryRow>(),
  ]);

  const items = (itemRes.results ?? []).map(mapMarketRow);
  const historyByItem: Record<string, MarketHistoryPoint[]> = {};

  for (const h of historyRes.results ?? []) {
    if (!historyByItem[h.item_id]) {
      historyByItem[h.item_id] = [];
    }
    historyByItem[h.item_id].push({
      cycle: h.cycle,
      itemId: h.item_id,
      soldQty: h.sold_qty,
      boughtQty: h.bought_qty,
      baselineAvg: h.baseline_avg,
      multiplier: h.multiplier,
      sellPriceVnd: h.sell_price_vnd,
      buyPriceVnd: h.buy_price_vnd,
      floorStreak: h.floor_streak,
    });
  }

  return {
    cycle: currentCycle,
    baselineQty,
    spreadPct: MARKET_SPREAD_PCT,
    items,
    historyByItem,
  };
}

/**
 * @brief Records sell or buy volume into the active cycle's market counters.
 * @param db Cloudflare D1 database binding.
 * @param currentCycle Current shared server cycle.
 * @param crops Active Garden crop catalog.
 * @param worldItems Active World item catalog.
 * @param side Trade direction ('sell' for Garden/World supply, 'buy' for Restaurant/buyer demand).
 * @param trades List of item IDs and positive quantities.
 * @return Updated MarketOverviewResponse.
 */
export async function recordMarketTrade(
  db: D1Database,
  currentCycle: number,
  crops: Record<string, CropSpec>,
  worldItems: Record<string, WorldItemSpec>,
  side: 'sell' | 'buy',
  trades: Array<{ itemId: string; qty: number }>,
): Promise<MarketOverviewResponse> {
  await syncAndSettleMarket(db, currentCycle, crops, worldItems);

  const column = side === 'sell' ? 'sold_current_cycle' : 'bought_current_cycle';
  const stmts: D1PreparedStatement[] = [];

  for (const entry of trades) {
    const qty = Number(entry.qty);
    if (!entry.itemId || !Number.isFinite(qty) || qty <= 0) continue;
    stmts.push(
      db
        .prepare(
          `UPDATE market_items
           SET ${column} = ${column} + ?1
           WHERE item_id = ?2`,
        )
        .bind(qty, entry.itemId),
    );
  }

  await executeBatch(db, stmts);

  return getMarketOverview(db, currentCycle, crops, worldItems);
}

/**
 * @brief Centralized Market buy/sell handler that atomically updates Market volume AND player Bistro Fridge / balanceVnd.
 * @param db Cloudflare D1 database binding.
 * @param side Trade direction ('sell' or 'buy').
 * @param trades Line items with itemId and positive quantity.
 * @param player Optional player identity; when provided for 'buy', deducts balanceVnd and stocks Restaurant fridge.
 * @return Updated MarketOverviewResponse, world info, and optional updated GardenState.
 */
export async function executeUnifiedMarketTrade(
  db: D1Database,
  side: 'sell' | 'buy',
  trades: Array<{ itemId: string; qty: number }>,
  player?: { ownerId: string; username: string; displayName: string },
): Promise<{
  overview: MarketOverviewResponse;
  world: GardenWorldInfo;
  state?: GardenState;
  boughtCount?: number;
  boughtQtyTotal?: number;
  failureReason?: string;
}> {
  const [world, crops, worldItems] = await Promise.all([
    getSharedWorldInfo(db),
    loadGardenCrops(db),
    loadGardenWorldItems(db),
  ]);

  if (side === 'buy' && player?.ownerId) {
    const [loaded, mkt] = await Promise.all([
      loadOrCreatePlayerGarden(db, player.ownerId, player.username, player.displayName),
      getMarketOverview(db, world.cycle, crops, worldItems),
    ]);

    let nextState = loaded.state;
    const boughtLines: Array<{ itemId: string; qty: number }> = [];
    let boughtQtyTotal = 0;

    for (const entry of trades) {
      const qty = Math.max(1, Math.min(500, Math.round(Number(entry.qty) || 0)));
      if (!entry.itemId || qty <= 0) continue;
      const snap = mkt.items.find((i) => i.itemId === entry.itemId);
      const buyPrice = snap?.buyPriceVnd ?? 50_000;
      const currentRest = getRestaurantState(nextState.restaurant);
      const res = buyIngredientIntoFridge(
        currentRest,
        nextState.balanceVnd,
        entry.itemId,
        qty,
        buyPrice,
      );
      nextState = {
        ...nextState,
        balanceVnd: res.nextBalanceVnd,
        restaurant: res.state,
      };
      if (res.boughtQty > 0) {
        boughtLines.push({ itemId: entry.itemId, qty: res.boughtQty });
        boughtQtyTotal += res.boughtQty;
      }
    }

    if (boughtLines.length > 0) {
      await savePlayerGarden(db, player.ownerId, player.username, player.displayName, nextState);
    }

    const overview =
      boughtLines.length > 0
        ? await recordMarketTrade(db, world.cycle, crops, worldItems, 'buy', boughtLines)
        : mkt;

    return {
      overview,
      world,
      state: nextState,
      boughtCount: boughtLines.length,
      boughtQtyTotal,
      failureReason: boughtLines.length === 0 ? nextState.restaurant?.logs[0] : undefined,
    };
  }

  const overview = await recordMarketTrade(db, world.cycle, crops, worldItems, side, trades);
  return { overview, world, boughtCount: 0 };
}

/**
 * @brief Runs kitchen auto-restock for a player through the unified Market handler so D1 bought_current_cycle always settles and updates.
 * @param db Cloudflare D1 database binding.
 * @param player Player identity.
 * @param state Current GardenState.
 * @param world Shared world info.
 * @param crops Active Garden crop catalog.
 * @param worldItems Active World item catalog.
 * @return Updated GardenState and fresh MarketOverviewResponse.
 */
export async function processKitchenAutoRestockWithMarket(
  db: D1Database,
  player: { ownerId: string; username: string; displayName: string },
  state: GardenState,
  world: GardenWorldInfo,
  crops: Record<string, CropSpec>,
  worldItems: Record<string, WorldItemSpec>,
): Promise<{ state: GardenState; overview: MarketOverviewResponse; boughtCount: number }> {
  const overview = await getMarketOverview(db, world.cycle, crops, worldItems);
  const rest = getRestaurantState(state.restaurant);
  if (!rest.autoRestockFromMarket) {
    return { state, overview, boughtCount: 0 };
  }
  const buyPrices: Record<string, number> = {};
  for (const item of overview.items) {
    buyPrices[item.itemId] = item.buyPriceVnd;
  }
  const autoRes = autoRestockRestaurantFromMarket(rest, state.balanceVnd, buyPrices);
  if (autoRes.boughtLines.length === 0) {
    return { state, overview, boughtCount: 0 };
  }
  const nextState: GardenState = {
    ...state,
    balanceVnd: autoRes.nextBalanceVnd,
    restaurant: autoRes.state,
  };
  await savePlayerGarden(db, player.ownerId, player.username, player.displayName, nextState);
  const updatedOverview = await recordMarketTrade(
    db,
    world.cycle,
    crops,
    worldItems,
    'buy',
    autoRes.boughtLines,
  );
  return { state: nextState, overview: updatedOverview, boughtCount: autoRes.boughtLines.length };
}
