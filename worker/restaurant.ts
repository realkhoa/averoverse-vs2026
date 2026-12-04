import type { GardenWorldInfo, RestaurantActionPayload } from '../shared/types';
import {
  transferShippingBinToFridge,
  type CropSpec,
  type GardenState,
} from '../src/garden/gardenEngine';
import type { WorldItemSpec } from '../src/garden/worldEngine';
import {
  applyRestaurantSurface,
  assistRestaurantTable,
  assignStaffToSlot,
  buyRestaurantAsset,
  buyRestaurantDecor,
  buyRestaurantSurface,
  claimRestaurantQuest,
  commitRestaurantBuild,
  expandRestaurantFloor,
  getRestaurantAmbienceOverview,
  getRestaurantState,
  prioritizeRestaurantOrder,
  pullStaffGacha,
  saveRestaurantLayout,
  sellRestaurantAsset,
  setRestaurantDailySpecial,
  setRestaurantOperatingStatus,
  toggleMenuDish,
  toggleStaffShiftWithResult,
  unlockRestaurantDish,
  upgradeRestaurantFacility,
} from '../src/restaurant/restaurantEngine';
import {
  loadOrCreatePlayerGarden,
  savePlayerGarden,
} from './garden';
import {
  executeUnifiedMarketTrade,
  processKitchenAutoRestockWithMarket,
  type MarketOverviewResponse,
} from './market';

/**
 * @file worker/restaurant.ts
 * @brief Authoritative Cloudflare Worker D1 service for AveroVerse Restaurant, shared across 2D and future 3D UIs.
 */

export interface RestaurantActionResult {
  ok: boolean;
  world: GardenWorldInfo;
  state: GardenState;
  market?: MarketOverviewResponse;
  actionLog: string;
  actionMeta?: Record<string, unknown>;
}

/**
 * @brief Executes an authoritative Restaurant action against D1-persisted GardenState and Market.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Authenticated user ID or guest ID.
 * @param username Player username or guest handle.
 * @param displayName Player display name.
 * @param action Restaurant action payload.
 * @return Updated world info, authoritative GardenState, optional Market overview, ok flag, and log message.
 */
export interface RestaurantActionOptions {
  preloaded?: {
    world: GardenWorldInfo;
    state: GardenState;
    crops: Record<string, CropSpec>;
    worldItems: Record<string, WorldItemSpec>;
  };
  skipPersist?: boolean;
}

export async function executeRestaurantAction(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  action: RestaurantActionPayload,
  options?: RestaurantActionOptions,
): Promise<RestaurantActionResult> {
  const loaded =
    options?.preloaded ??
    (await loadOrCreatePlayerGarden(db, ownerId, username, displayName, false, false));
  let nextState: GardenState = loaded.state;
  const currentRest = getRestaurantState(nextState.restaurant);
  let actionLog = `Restaurant ${action.type}`;
  let actionMeta: Record<string, unknown> | undefined;
  let ok = true;

  switch (action.type) {
    case 'unlock_dish': {
      const res = unlockRestaurantDish(currentRest, nextState.balanceVnd, action.dishId);
      ok = res.state.unlockedDishes.length > currentRest.unlockedDishes.length;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = ok ? `Unlocked dish ${action.dishId}` : res.state.logs[0] ?? `Cannot unlock dish ${action.dishId}`;
      break;
    }
    case 'toggle_menu': {
      const nextRest = toggleMenuDish(currentRest, action.dishId);
      ok = nextRest !== currentRest;
      nextState = { ...nextState, restaurant: nextRest };
      actionLog = ok ? `Toggled menu dish ${action.dishId}` : `Cannot toggle menu dish ${action.dishId}`;
      break;
    }
    case 'buy_ingredient': {
      const qty = Math.max(1, Math.min(200, Math.round(Number(action.qty) || 0)));
      const unified = await executeUnifiedMarketTrade(
        db,
        'buy',
        [{ itemId: action.itemId, qty }],
        { ownerId, username, displayName },
      );
      const bought = (unified.boughtCount ?? 0) > 0;
      const boughtQty = unified.boughtQtyTotal ?? qty;
      const updatedState = unified.state ?? nextState;
      return {
        ok: bought,
        world: unified.world,
        state: updatedState,
        market: unified.overview,
        actionLog: bought
          ? `Bought ${boughtQty}x ${action.itemId} via unified Market`
          : unified.failureReason ?? updatedState.restaurant?.logs[0] ?? `Failed to buy ${action.itemId}`,
      };
    }
    case 'transfer_from_garden': {
      const overview = getRestaurantAmbienceOverview(currentRest);
      if (overview.capacities.shippingBinCount === 0) {
        ok = false;
        actionLog = 'Cần đặt Thùng Giao Vườn (Shipping Bin) trong quán để nhận nông sản từ Vườn.';
        break;
      }
      nextState = transferShippingBinToFridge(nextState, action.targetCropId);
      ok =
        nextState !== loaded.state &&
        nextState.shippingBin.length !== loaded.state.shippingBin.length;
      actionLog = ok
        ? 'Transferred produce from Garden shippingBin to Restaurant fridge'
        : 'No transferable produce in Shipping Bin';
      break;
    }
    case 'gacha_pull': {
      const count = action.count === 10 ? 10 : 1;
      const res = pullStaffGacha(currentRest, nextState.balanceVnd, count);
      ok =
        res.state.staffRoster.length > currentRest.staffRoster.length ||
        res.state.gachaPullsCount > currentRest.gachaPullsCount;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = ok ? `Pulled staff gacha (${count}x)` : res.state.logs[0] ?? 'Insufficient funds for Gacha';
      if (ok) {
        actionMeta = { pulledResults: res.pulledResults };
      }
      break;
    }
    case 'toggle_shift': {
      const res = toggleStaffShiftWithResult(currentRest, action.staffId);
      ok = res.ok;
      nextState = { ...nextState, restaurant: res.state };
      actionLog = res.ok
        ? `Toggled shift for ${action.staffId}`
        : res.error ?? `Cannot toggle shift for ${action.staffId}`;
      break;
    }
    case 'assign_staff_slot': {
      const res = assignStaffToSlot(currentRest, action.itemUid, action.slotIndex, action.staffId);
      ok = res.ok;
      nextState = { ...nextState, restaurant: res.state };
      actionLog = res.ok
        ? `Assigned ${action.staffId ?? 'empty'} to ${action.itemUid}#${action.slotIndex}`
        : res.error ?? `Cannot assign staff slot on ${action.itemUid}#${action.slotIndex}`;
      break;
    }
    case 'upgrade_facility': {
      const res = upgradeRestaurantFacility(currentRest, nextState.balanceVnd, action.kind);
      ok = res.nextBalanceVnd < nextState.balanceVnd;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = ok ? `Upgraded restaurant ${action.kind}` : `Cannot upgrade restaurant ${action.kind}`;
      break;
    }
    case 'expand_floor': {
      const res = expandRestaurantFloor(currentRest, nextState.balanceVnd);
      ok = res.ok;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = res.ok ? 'Expanded restaurant floor' : res.error ?? 'Cannot expand restaurant floor';
      break;
    }
    case 'claim_quest': {
      const res = claimRestaurantQuest(currentRest, nextState.balanceVnd, action.questId);
      ok =
        res.nextBalanceVnd > nextState.balanceVnd ||
        res.state.gachaTickets > currentRest.gachaTickets;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = ok ? `Claimed restaurant quest ${action.questId}` : `Cannot claim quest ${action.questId}`;
      break;
    }
    case 'toggle_auto_restock': {
      const nextFlag = !(currentRest.autoRestockFromMarket ?? false);
      nextState = {
        ...nextState,
        restaurant: {
          ...currentRest,
          autoRestockFromMarket: nextFlag,
          logs: [
            nextFlag
              ? 'Đã BẬT Tự động nhập Market khi nguyên liệu sắp hết (tính vào Dư mua server).'
              : 'Đã TẮT Tự động nhập Market.',
            ...currentRest.logs,
          ].slice(0, 25),
        },
      };
      actionLog = `Toggled autoRestockFromMarket=${nextFlag}`;
      break;
    }
    case 'buy_decor': {
      const res = buyRestaurantDecor(currentRest, nextState.balanceVnd, action.decorId);
      ok = !res.error;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? `Bought decor ${action.decorId}` : res.error ?? 'Cannot buy decor';
      break;
    }
    case 'buy_asset': {
      const res = buyRestaurantAsset(currentRest, nextState.balanceVnd, action.assetId);
      ok = !res.error;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? `Bought asset ${action.assetId}` : res.error ?? 'Cannot buy asset';
      break;
    }
    case 'sell_asset': {
      const res = sellRestaurantAsset(currentRest, nextState.balanceVnd, action.assetId);
      ok = !res.error;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? `Sold asset ${action.assetId}` : res.error ?? 'Cannot sell asset';
      break;
    }
    case 'set_operating_status': {
      const res = setRestaurantOperatingStatus(currentRest, action.status);
      ok = res.ok;
      nextState = { ...nextState, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? `Status ${action.status}` : res.error ?? 'Cannot change operating status';
      actionMeta = { readiness: res.readiness };
      break;
    }
    case 'buy_surface': {
      const res = buyRestaurantSurface(currentRest, nextState.balanceVnd, action.surfaceId);
      ok = !res.error;
      nextState = { ...nextState, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? `Bought surface ${action.surfaceId}` : res.error ?? 'Cannot buy surface';
      break;
    }
    case 'apply_surface': {
      const res = applyRestaurantSurface(currentRest, action.surfaceId);
      ok = !res.error;
      nextState = { ...nextState, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? `Applied surface ${action.surfaceId}` : res.error ?? 'Cannot apply surface';
      break;
    }
    case 'save_layout': {
      const res = saveRestaurantLayout(currentRest, action.layout);
      ok = res.valid;
      nextState = { ...nextState, restaurant: res.state };
      actionLog = res.valid
        ? res.state.logs[0] ?? 'Saved custom Bistro layout'
        : res.errors[0] ?? 'Invalid layout';
      actionMeta = res.valid
        ? { ambience: res.ambience, metrics: res.metrics, readiness: res.readiness }
        : { errors: res.errors, readiness: res.readiness };
      break;
    }
    case 'commit_build': {
      const res = commitRestaurantBuild(currentRest, nextState.balanceVnd, action);
      ok = res.ok;
      if (res.ok) {
        nextState = {
          ...nextState,
          balanceVnd: res.nextBalanceVnd,
          restaurant: res.state,
        };
      }
      actionLog = res.ok
        ? res.state.logs[0] ?? 'Saved Bistro layout'
        : res.errors[0] ?? 'Bố cục chưa hợp lệ';
      actionMeta = res.ok
        ? {
            ambience: res.ambience,
            metrics: res.metrics,
            readiness: res.readiness,
            summary: res.summary,
          }
        : { errors: res.errors, readiness: res.readiness };
      break;
    }
    case 'set_daily_special': {
      const res = setRestaurantDailySpecial(currentRest, action.dishId);
      ok = res.ok;
      nextState = { ...nextState, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? 'Updated daily special' : res.error ?? 'Cannot set daily special';
      break;
    }
    case 'prioritize_order': {
      const tableIndex = Math.max(1, Math.round(Number(action.tableIndex) || 0));
      const res = prioritizeRestaurantOrder(currentRest, tableIndex);
      ok = res.ok;
      nextState = { ...nextState, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? `Prioritized table #${tableIndex}` : res.error ?? 'Cannot prioritize order';
      break;
    }
    case 'assist_table': {
      const tableIndex = Math.max(1, Math.round(Number(action.tableIndex) || 0));
      const res = assistRestaurantTable(currentRest, tableIndex);
      ok = res.ok;
      nextState = { ...nextState, restaurant: res.state };
      actionLog = ok ? res.state.logs[0] ?? `Assisted table #${tableIndex}` : res.error ?? 'Cannot assist table';
      if (res.mode) actionMeta = { mode: res.mode };
      break;
    }
    case 'tick': {
      // Server-authoritative wall-clock progression already ran in loadOrCreatePlayerGarden;
      // ensure restaurant object is always materialized on nextState before saving.
      nextState = {
        ...nextState,
        restaurant: currentRest,
      };
      actionLog = 'Restaurant server sync';
      break;
    }
    default: {
      return {
        ok: false,
        world: loaded.world,
        state: nextState,
        actionLog: `Unknown restaurant action: ${String((action as { type?: unknown }).type ?? '')}`,
      };
    }
  }

  const normalizedState: GardenState = {
    ...nextState,
    cycle: loaded.world.cycle,
    season: loaded.world.season,
  };

  const shouldPersist = !options?.skipPersist && !(action.type === 'commit_build' && !ok);
  if (shouldPersist) {
    await savePlayerGarden(db, ownerId, username, displayName, normalizedState, loaded.world);
  }

  if (normalizedState.restaurant?.autoRestockFromMarket) {
    const restockRes = await processKitchenAutoRestockWithMarket(
      db,
      { ownerId, username, displayName },
      normalizedState,
      loaded.world,
      loaded.crops,
      loaded.worldItems,
    );
    return {
      ok,
      world: loaded.world,
      state: restockRes.state,
      market: restockRes.overview,
      actionLog,
      ...(actionMeta ? { actionMeta } : {}),
    };
  }

  return {
    ok,
    world: loaded.world,
    state: normalizedState,
    actionLog,
    ...(actionMeta ? { actionMeta } : {}),
  };
}
