import type { GardenActionPayload, GardenWorldInfo } from '../shared/types';
import { applyGardenActionPure, type GardenState } from '../src/garden/gardenEngine';
import { loadOrCreatePlayerGarden, savePlayerGarden } from './garden';
import {
  executeUnifiedMarketTrade,
  getMarketOverview,
  type MarketOverviewResponse,
} from './market';

/**
 * @file worker/gardenActions.ts
 * @brief Authoritative server-side Garden action processor backed by Cloudflare D1 and unified Market pricing.
 */

export interface GardenActionResult {
  /** Whether the requested action succeeded validation and mutated state. */
  ok: boolean;
  /** Current shared server world clock metadata. */
  world: GardenWorldInfo;
  /** Authoritative updated GardenState persisted in D1. */
  state: GardenState;
  /** Latest live Market overview after any sell action. */
  market: MarketOverviewResponse;
  /** Human-readable action summary for server logs and client notifications. */
  actionLog: string;
}

/**
 * @brief Executes an authoritative Garden/Livestock/World/Town action against D1 state and Market pricing.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Authenticated user ID or guest ID.
 * @param username Player username or guest handle.
 * @param displayName Player display name.
 * @param action Validated GardenActionPayload command.
 * @return Authoritative GardenActionResult containing world, state, market, ok flag, and actionLog.
 */
export async function executeGardenAction(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  action: GardenActionPayload,
): Promise<GardenActionResult> {
  const loaded = await loadOrCreatePlayerGarden(db, ownerId, username, displayName, false);
  const market = await getMarketOverview(
    db,
    loaded.world.cycle,
    loaded.crops,
    loaded.worldItems,
  );

  const multipliers: Record<string, number> = {};
  for (const snap of market.items) {
    multipliers[snap.itemId] = snap.multiplier;
  }

  const applied = applyGardenActionPure(
    loaded.state,
    action,
    loaded.crops,
    loaded.worldItems,
    multipliers,
  );

  let nextMarket = market;
  if (applied.ok && action.type === 'sell_shipping_bin' && loaded.state.shippingBin.length > 0) {
    const aggregated = new Map<string, number>();
    for (const item of loaded.state.shippingBin) {
      aggregated.set(item.cropId, (aggregated.get(item.cropId) ?? 0) + item.weightKg);
    }
    const tradeLines = Array.from(aggregated.entries()).map(([itemId, qty]) => ({
      itemId,
      qty,
    }));
    if (tradeLines.length > 0) {
      const unified = await executeUnifiedMarketTrade(db, 'sell', tradeLines);
      nextMarket = unified.overview;
    }
  }

  const world = await savePlayerGarden(db, ownerId, username, displayName, applied.state);

  return {
    ok: applied.ok,
    world,
    state: applied.state,
    market: nextMarket,
    actionLog: applied.actionLog,
  };
}
