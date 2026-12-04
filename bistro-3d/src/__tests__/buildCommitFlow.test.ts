import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  commitRestaurantBuild,
  createInitialRestaurantState,
  getRestaurantState,
} from '@averoverse-restaurant';
import {
  BISTRO_EXPANSION_TIERS,
  BUILD_ASSET_BY_ID,
  ENTRANCE_TILE,
  RESALE_REFUND_RATIO,
  computeBuildCommitPlan,
  normalizeBistroLayout,
} from '@averoverse-spatial';
import { setApiBaseUrlOverride, setStoredAuthToken } from '../sdk/config';
import { useBistroStore } from '../store/useBistroStore';

function makeReadyBaseState() {
  const base = createInitialRestaurantState();
  const layout = normalizeBistroLayout(base.layout, {
    tableCount: base.tableCount,
    stoveTier: base.stoveTier,
    drinkBarTier: base.drinkBarTier,
    fridgeCapacity: base.fridgeCapacity,
  });
  return {
    ...base,
    level: 5,
    unifiedBuildV2: true,
    operatingStatus: 'CLOSED' as const,
    layout,
  };
}

describe('Atomic Build Mode: computeBuildCommitPlan & commitRestaurantBuild', () => {
  it('allows storing an item and re-placing it cleanly at 0 VND cost without ownership error', () => {
    const state = makeReadyBaseState();
    const layout = state.layout!;
    const table = layout.items.find((it) => it.assetId === 'table_bistro_wood')!;
    expect(table).toBeTruthy();

    // Remove and re-place under a fresh UID (simulating store to Kho -> place from Shop tab)
    const editedLayout = {
      ...layout,
      items: [
        ...layout.items.filter((it) => it.uid !== table.uid),
        {
          uid: 'table_replaced_uid',
          assetId: table.assetId,
          gx: table.gx,
          gz: table.gz,
          rotation: table.rotation,
        },
      ],
    };

    const res = commitRestaurantBuild(state, 1_000_000, {
      layout: editedLayout,
      desiredOperatingStatus: 'OPEN',
    });

    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.nextBalanceVnd).toBe(1_000_000);
    expect(res.plan?.buyCostVnd).toBe(0);
    expect(res.state.layout?.items.some((it) => it.uid === 'table_replaced_uid')).toBe(true);
  });

  it('allows storing an item from the floor and selling it at 65% in the same atomic commit', () => {
    const state = makeReadyBaseState();
    const layout = state.layout!;
    const removedTable = layout.items.find((it) => it.assetId === 'table_bistro_wood')!;
    const initialOwnedCount = state.ownedAssets?.table_bistro_wood ?? 0;
    expect(initialOwnedCount).toBeGreaterThan(0);

    const editedLayout = {
      ...layout,
      items: layout.items.filter((it) => it.uid !== removedTable.uid),
    };
    const expectedRefund = Math.round(BUILD_ASSET_BY_ID.table_bistro_wood.priceVnd * RESALE_REFUND_RATIO);

    const res = commitRestaurantBuild(state, 500_000, {
      layout: editedLayout,
      pendingSales: { table_bistro_wood: 1 },
      desiredOperatingStatus: 'OPEN',
    });

    expect(res.ok).toBe(true);
    expect(res.nextBalanceVnd).toBe(500_000 + expectedRefund);
    expect(res.state.ownedAssets?.table_bistro_wood).toBe(initialOwnedCount - 1);
    expect(res.summary?.soldCount).toBe(1);
  });

  it('nets 65% resale refund against new purchases in the same commit and rejects cleanly when insufficient', () => {
    const state = makeReadyBaseState();
    const layout = state.layout!;
    const extraDecor = {
      uid: 'olive_tree_to_sell',
      assetId: 'olive_potted_tree',
      gx: 12,
      gz: 9,
      rotation: 0 as const,
    };
    const stateWithExtra = {
      ...state,
      ownedAssets: {
        ...(state.ownedAssets ?? {}),
        olive_potted_tree: ((state.ownedAssets ?? {}).olive_potted_tree ?? 0) + 1,
      },
      layout: normalizeBistroLayout({
        ...layout,
        items: [...layout.items, extraDecor],
      }),
    };

    const refund = Math.round(BUILD_ASSET_BY_ID.olive_potted_tree.priceVnd * RESALE_REFUND_RATIO);
    const tablePrice = BUILD_ASSET_BY_ID.table_marble_cafe.priceVnd;
    const chairPrice = BUILD_ASSET_BY_ID.chair_cafe_velvet.priceVnd;
    const netCost = tablePrice + chairPrice - refund;

    const layoutWithSwap = {
      ...stateWithExtra.layout!,
      items: [
        ...stateWithExtra.layout!.items.filter((it) => it.uid !== extraDecor.uid),
        {
          uid: 'new_cafe_table_1',
          assetId: 'table_marble_cafe',
          gx: 1,
          gz: 9,
          rotation: 0 as const,
        },
        {
          uid: 'new_cafe_chair_1',
          assetId: 'chair_cafe_velvet',
          gx: 0,
          gz: 9,
          rotation: 90 as const,
        },
      ],
    };

    // Exact affordable balance after netting resale
    const exactOk = commitRestaurantBuild(stateWithExtra, Math.max(0, netCost), {
      layout: layoutWithSwap,
      pendingSales: { olive_potted_tree: 1 },
    });
    expect(exactOk.ok).toBe(true);
    expect(exactOk.nextBalanceVnd).toBe(Math.max(0, netCost) - netCost);

    // Insufficient balance -> clean reject with zero state/balance mutation
    if (netCost > 0) {
      const failRes = commitRestaurantBuild(stateWithExtra, netCost - 1, {
        layout: layoutWithSwap,
        pendingSales: { olive_potted_tree: 1 },
      });
      expect(failRes.ok).toBe(false);
      expect(failRes.nextBalanceVnd).toBe(netCost - 1);
      expect(failRes.state).toBe(stateWithExtra);
    }
  });

  it('supports staged floor expansion on commit and prevents spoofing dimensions without valid expansion level', () => {
    const state = makeReadyBaseState();
    const tier1 = BISTRO_EXPANSION_TIERS[1];
    const placedOutsideOldGrid = {
      ...state.layout!,
      items: [
        ...state.layout!.items,
        {
          uid: 'olive_in_expanded_zone',
          assetId: 'olive_potted_tree',
          gx: tier1.width - 1,
          gz: tier1.height - 1,
          rotation: 0 as const,
        },
      ],
    };

    // Legitimate expansion (level 5 >= required 3, plenty of balance)
    const expOk = commitRestaurantBuild(state, tier1.costVnd + 500_000, {
      layout: placedOutsideOldGrid,
      targetExpansionLevel: 1,
    });
    expect(expOk.ok).toBe(true);
    expect(expOk.state.layout?.gridWidth).toBe(tier1.width);
    expect(expOk.state.layout?.expansionLevel).toBe(1);
    expect(expOk.nextBalanceVnd).toBe(
      tier1.costVnd + 500_000 - tier1.costVnd - BUILD_ASSET_BY_ID.olive_potted_tree.priceVnd,
    );

    // Spoofing larger gridWidth without targetExpansionLevel is clamped and rejected as out-of-bounds
    const spoofedRes = commitRestaurantBuild(state, 50_000_000, {
      layout: {
        ...placedOutsideOldGrid,
        expansionLevel: 1,
        gridWidth: tier1.width,
        gridHeight: tier1.height,
      },
      targetExpansionLevel: 0,
    });
    expect(spoofedRes.ok).toBe(false);
    expect(spoofedRes.nextBalanceVnd).toBe(50_000_000);

    // Level requirement enforced
    const lowLevelRes = commitRestaurantBuild(
      { ...state, level: tier1.requiredLevel - 1 },
      50_000_000,
      {
        layout: placedOutsideOldGrid,
        targetExpansionLevel: 1,
      },
    );
    expect(lowLevelRes.ok).toBe(false);
  });

  it('reclaims staged resale units cleanly when computeBuildCommitPlan evaluates remaining warehouse stock', () => {
    const state = makeReadyBaseState();
    const layout = state.layout!;
    const table = layout.items.find((it) => it.assetId === 'table_bistro_wood')!;
    const edited = { ...layout, items: layout.items.filter((it) => it.uid !== table.uid) };
    const plan = computeBuildCommitPlan({
      baselineOwnedAssets: state.ownedAssets ?? {},
      draftLayout: edited,
      pendingSales: { table_bistro_wood: 1 },
      currentExpansionLevel: 0,
      targetExpansionLevel: 0,
      currentBalanceVnd: 1_000_000,
      playerLevel: 5,
    });
    expect(plan.toSellById.table_bistro_wood).toBe(1);
    expect(plan.warehouseAvailableById.table_bistro_wood).toBe(0);
    expect(plan.netDeltaVnd).toBe(
      Math.round(BUILD_ASSET_BY_ID.table_bistro_wood.priceVnd * RESALE_REFUND_RATIO),
    );
  });

  it('rejects blocked entrance / BFS errors with zero balance or inventory mutation and reopens only when ready', () => {
    const state = makeReadyBaseState();
    const layout = state.layout!;
    const blockedLayout = {
      ...layout,
      items: [
        ...layout.items,
        {
          uid: 'blocking_olive_tree',
          assetId: 'olive_potted_tree',
          gx: ENTRANCE_TILE.gx,
          gz: ENTRANCE_TILE.gz,
          rotation: 0 as const,
        },
      ],
    };

    const failRes = commitRestaurantBuild(state, 2_000_000, {
      layout: blockedLayout,
      desiredOperatingStatus: 'OPEN',
    });
    expect(failRes.ok).toBe(false);
    expect(failRes.nextBalanceVnd).toBe(2_000_000);
    expect(failRes.state).toBe(state);

    // When ready and desiredOperatingStatus is OPEN, commits and sets OPEN
    const readyOk = commitRestaurantBuild(state, 2_000_000, {
      layout,
      desiredOperatingStatus: 'OPEN',
    });
    expect(readyOk.ok).toBe(true);
    expect(readyOk.state.operatingStatus).toBe('OPEN');
  });
});

describe('Client Build Mode Sandbox Store (Zero premature network writes)', () => {
  beforeEach(() => {
    setApiBaseUrlOverride(null);
    setStoredAuthToken('test-token');
    const rest = makeReadyBaseState();
    useBistroStore.setState({
      user: { id: 'u1', username: 'chef', email: 'chef@averoverse.test', displayName: 'Chef', createdAt: '' },
      visitingOwner: null,
      buildMode: false,
      draftLayout: null,
      draftBaselineLayout: null,
      draftPendingSales: {},
      draftTargetExpansionLevel: 0,
      draftHistoryPast: [],
      draftHistoryFuture: [],
      buildSaveStatus: 'idle',
      buildSaveErrors: [],
      buildExitConfirmOpen: false,
      gardenState: {
        cycle: 1,
        season: 'rainy',
        balanceVnd: 10_000_000,
        shippingBin: [],
        restaurant: rest,
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('edits, sells, undoes, redoes, and cancels locally with ZERO fetch calls', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const store = useBistroStore.getState();
    store.enterBuildMode();
    expect(useBistroStore.getState().buildMode).toBe(true);

    const firstTable = useBistroStore
      .getState()
      .draftLayout!.items.find((it) => it.assetId === 'table_bistro_wood')!;

    // Store table -> stage sell -> undo -> redo
    useBistroStore.getState().setSelectedBuildTarget({ kind: 'placed_item', uid: firstTable.uid });
    useBistroStore.getState().storeSelectedItem();
    useBistroStore.getState().stageSellAsset('table_bistro_wood');

    expect(useBistroStore.getState().draftPendingSales.table_bistro_wood).toBe(1);
    useBistroStore.getState().undoBuildDraft();
    expect(useBistroStore.getState().draftPendingSales.table_bistro_wood).toBeUndefined();
    useBistroStore.getState().redoBuildDraft();
    expect(useBistroStore.getState().draftPendingSales.table_bistro_wood).toBe(1);

    // Zero network requests fired during sandbox editing & cancel
    useBistroStore.getState().exitBuildMode();
    expect(useBistroStore.getState().buildMode).toBe(false);
    expect(useBistroStore.getState().gardenState.balanceVnd).toBe(10_000_000);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps draft intact if server rejects Save and exits only after ok: true response', async () => {
    const store = useBistroStore.getState();
    store.enterBuildMode();

    const firstTable = useBistroStore
      .getState()
      .draftLayout!.items.find((it) => it.assetId === 'table_bistro_wood')!;
    useBistroStore.getState().setSelectedBuildTarget({ kind: 'placed_item', uid: firstTable.uid });
    useBistroStore.getState().storeSelectedItem();
    useBistroStore.getState().stageSellAsset('table_bistro_wood');

    // 1. Server rejects commit_build -> client MUST stay in Build Mode with draft preserved
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            actionLog: 'Số dư trên server đã thay đổi.',
            actionMeta: { errors: ['Số dư trên server đã thay đổi.'] },
            world: { cycle: 1, season: 'rainy', remainingMs: 500_000 },
            state: useBistroStore.getState().gardenState,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const rejected = await useBistroStore.getState().saveDraftLayoutToServer();
    expect(rejected).toBe(false);
    expect(useBistroStore.getState().buildMode).toBe(true);
    expect(useBistroStore.getState().buildSaveStatus).toBe('error');
    expect(useBistroStore.getState().buildSaveErrors).toEqual(['Số dư trên server đã thay đổi.']);
    expect(useBistroStore.getState().draftPendingSales.table_bistro_wood).toBe(1);

    // 2. Server validates and accepts -> applies authoritative state and closes Build Mode
    const prevRest = getRestaurantState(useBistroStore.getState().gardenState.restaurant);
    const committed = commitRestaurantBuild(prevRest, 10_000_000, {
      layout: useBistroStore.getState().draftLayout!,
      pendingSales: useBistroStore.getState().draftPendingSales,
      targetExpansionLevel: useBistroStore.getState().draftTargetExpansionLevel,
      desiredOperatingStatus: 'OPEN',
    });
    expect(committed.ok).toBe(true);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            actionLog: committed.state.logs[0],
            world: { cycle: 1, season: 'rainy', remainingMs: 495_000 },
            state: {
              ...useBistroStore.getState().gardenState,
              balanceVnd: committed.nextBalanceVnd,
              restaurant: committed.state,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const accepted = await useBistroStore.getState().saveDraftLayoutToServer();
    expect(accepted).toBe(true);
    expect(useBistroStore.getState().buildMode).toBe(false);
    expect(useBistroStore.getState().gardenState.balanceVnd).toBe(committed.nextBalanceVnd);
    expect(useBistroStore.getState().gardenState.restaurant?.operatingStatus).toBe('OPEN');
  });
});
