import { createInitialRestaurantState, RESTAURANT_DISHES } from '@averoverse-restaurant';
import {
  BUILD_CATALOG,
  BistroAgentSimulator,
  DECOR_CATALOG,
  ENTRANCE_TILE,
  createDefaultBistroLayout,
  gridToWorldCenter,
} from '@averoverse-spatial';
import { describe, expect, it } from 'vitest';
import { ASSET_MANIFEST, type AssetId } from '../assets/assetManifest';
import { DISH_VISUAL_MAP, getDishVisualSpec } from '../assets/dishGroups';
import { collectPreloadGlbUrls, runBistroPreloadPipeline } from '../assets/preloadPipeline';
import { getTableAnchor, interpolateWaiterServePath, TABLE_SLOTS } from '../scene/bistroLayout';
import { computeStaffVisualPoses, diffRestaurantFloatingFx } from '../store/visualDirector';

describe('bistro-3d asset & visual director contracts', () => {
  it('maps every dish in RESTAURANT_DISHES to a valid 3D dish archetype in ASSET_MANIFEST', () => {
    const dishIds = Object.keys(RESTAURANT_DISHES);
    expect(dishIds.length).toBe(31);
    for (const dishId of dishIds) {
      expect(DISH_VISUAL_MAP[dishId]).toBeDefined();
      const visual = getDishVisualSpec(dishId);
      expect(ASSET_MANIFEST[visual.archetype]).toBeDefined();
      expect(ASSET_MANIFEST[visual.archetype].category).toBe('dish');
    }
  });

  it('provides 12 deterministic dining table anchors and smooth aisle serve paths', () => {
    expect(TABLE_SLOTS.length).toBe(12);
    const t1 = getTableAnchor(1);
    const t12 = getTableAnchor(12);
    expect(t1.index).toBe(1);
    expect(t12.index).toBe(12);
    expect(t1.position[0]).not.toBe(t12.position[0]);

    const start = interpolateWaiterServePath([-2, 0, -2.75], 4, 0);
    const mid = interpolateWaiterServePath([-2, 0, -2.75], 4, 0.35);
    const end = interpolateWaiterServePath([-2, 0, -2.75], 4, 1);
    expect(start).toEqual([-2, 0, -2.75]);
    expect(mid[2]).toBeCloseTo(-1.7, 5);
    expect(end[0]).toBeCloseTo(t12.index > 0 ? getTableAnchor(4).position[0] + getTableAnchor(4).waiterStopOffset[0] : 0, 4);
  });

  it('computes staff poses (cook, mix, carry) and emits floating FX on revenue/reviews/level-up', () => {
    const base = createInitialRestaurantState();
    const chefId = base.staffRoster.find((s) => s.role === 'chef')!.id;
    const waiterId = base.staffRoster.find((s) => s.role === 'waiter')!.id;

    const busyState = {
      ...base,
      staffRoster: base.staffRoster.map((s) =>
        s.id === chefId
          ? { ...s, busyOrderId: 'ord-cook' }
          : s.id === waiterId
            ? { ...s, busyOrderId: 'ord-serve' }
            : s,
      ),
      orders: [
        {
          id: 'ord-cook',
          tableId: 'table-1',
          tableIndex: 1,
          dishId: 'tra_dao_cam_sa',
          dishName: 'Trà Chanh Xoài Mát Lạnh',
          priceVnd: 55_000,
          status: 'cooking' as const,
          cookProgressSec: 1.25,
          cookDurationSec: 2.5,
          serveProgressSec: 0,
          chefId,
          waiterId: null,
        },
        {
          id: 'ord-serve',
          tableId: 'table-2',
          tableIndex: 2,
          dishId: 'pho_bo',
          dishName: 'Phở Gà Gia Truyền',
          priceVnd: 95_000,
          status: 'serving' as const,
          cookProgressSec: 4.5,
          cookDurationSec: 4.5,
          serveProgressSec: 1.4,
          chefId: null,
          waiterId,
        },
      ],
    };

    const poses = computeStaffVisualPoses(busyState);
    const chefPose = poses.find((p) => p.staffId === chefId);
    const waiterPose = poses.find((p) => p.staffId === waiterId);
    expect(chefPose?.anim).toBe('mix');
    expect(chefPose?.progress01).toBeCloseTo(0.5, 4);
    expect(waiterPose?.anim).toBe('carry');
    expect(waiterPose?.carryingDishId).toBe('pho_bo');

    const afterServe = {
      ...base,
      level: base.level + 1,
      totalRevenueVnd: base.totalRevenueVnd + 106_400,
      reviews: [
        {
          id: 'rev-new-1',
          customerName: 'Anh Khoa',
          dishName: 'Phở Gà Gia Truyền',
          stars: 5 as const,
          comment: 'Tuyệt vời',
          tipVnd: 11_400,
          createdAtMs: 1000,
        },
      ],
    };
    const fx = diffRestaurantFloatingFx(base, afterServe, 2000);
    expect(fx.some((e) => e.kind === 'money')).toBe(true);
    expect(fx.some((e) => e.kind === 'star_review')).toBe(false);
    expect(fx.some((e) => e.kind === 'level_up')).toBe(true);

    // Multi-table finish on expanded 16×13 floor splits revenue above each finished table at expanded world coords
    const expPrev = {
      ...base,
      layout: {
        ...base.layout!,
        expansionLevel: 1,
        gridWidth: 16,
        gridHeight: 13,
      },
      tables: base.tables.map((t, i) =>
        i < 2
          ? {
              ...t,
              status: 'eating' as const,
              eatRemainingSec: 0.1,
              activeOrderId: `ord-exp-${i + 1}`,
            }
          : t,
      ),
      orders: [
        {
          id: 'ord-exp-1',
          tableId: base.tables[0].id,
          tableIndex: 1,
          dishId: 'pho_bo',
          dishName: 'Phở Bò',
          priceVnd: 100_000,
          status: 'eating' as const,
          cookProgressSec: 4,
          cookDurationSec: 4,
          serveProgressSec: 2,
          chefId: null,
          waiterId: null,
        },
        {
          id: 'ord-exp-2',
          tableId: base.tables[1].id,
          tableIndex: 2,
          dishId: 'tra_dao_cam_sa',
          dishName: 'Trà Đào',
          priceVnd: 50_000,
          status: 'eating' as const,
          cookProgressSec: 3,
          cookDurationSec: 3,
          serveProgressSec: 2,
          chefId: null,
          waiterId: null,
        },
      ],
    };
    const expNext = {
      ...expPrev,
      totalRevenueVnd: expPrev.totalRevenueVnd + 150_000,
      tables: expPrev.tables.map((t, i) => (i < 2 ? { ...t, status: 'dirty' as const } : t)),
    };
    const expFx = diffRestaurantFloatingFx(expPrev, expNext, 3000).filter((e) => e.kind === 'money');
    expect(expFx).toHaveLength(2);
    expect(expFx.map((e) => e.label)).toEqual(['+100,000 đ', '+50,000 đ']);
    const tbl1 = expPrev.layout.items.find((it) => it.tableNumber === 1)!;
    const expectedPos1 = gridToWorldCenter(tbl1.gx, tbl1.gz, 1, 1, 16, 13);
    expect(expFx[0].position[0]).toBeCloseTo(expectedPos1.x, 4);
    expect(expFx[0].position[2]).toBeCloseTo(expectedPos1.z, 4);
  });

  it('registers all unified BUILD_CATALOG and 19 DECOR_CATALOG items in ASSET_MANIFEST and steps multi-unit simulator cleanly', () => {
    expect(DECOR_CATALOG.length).toBe(19);
    expect(BUILD_CATALOG.length).toBeGreaterThanOrEqual(35);
    for (const item of BUILD_CATALOG) {
      const entry = ASSET_MANIFEST[item.assetId as AssetId];
      expect(entry).toBeDefined();
    }
    for (const item of DECOR_CATALOG) {
      const entry = ASSET_MANIFEST[item.assetId as AssetId];
      expect(entry).toBeDefined();
      expect(entry.category).toBe('decor');
    }
    expect(ASSET_MANIFEST.pass_counter).toBeDefined();
    expect(ASSET_MANIFEST.pass_counter_brass).toBeDefined();
    expect(ASSET_MANIFEST.register_pos_brass).toBeDefined();
    expect(ASSET_MANIFEST.dining_table_marble).toBeDefined();
    expect(ASSET_MANIFEST.dining_table_booth).toBeDefined();
    expect(ASSET_MANIFEST.dining_chair_wood).toBeDefined();
    expect(ASSET_MANIFEST.dining_chair_velvet).toBeDefined();
    expect(ASSET_MANIFEST.dining_chair_sofa).toBeDefined();
    expect(ASSET_MANIFEST.decor_kitchen_wall).toBeDefined();

    const sim = new BistroAgentSimulator(createDefaultBistroLayout(4));
    sim.step(
      0.1,
      [
        { id: 'c1', name: 'Hung', role: 'CHEF', workSpeed: 1.2 },
        { id: 'w1', name: 'An', role: 'WAITER', workSpeed: 1.0 },
      ],
      [
        {
          id: 'ord-1',
          customerName: 'Anh Khoa',
          dishId: 'pho_bo',
          dishName: 'Phở Bò',
          station: 'stove',
          tableNumber: 1,
          status: 'COOKING',
          assignedStaffId: 'c1',
          cookProgressSec: 0.4,
          cookDurationSec: 5,
        },
      ],
    );
    const agents = sim.getAgents();
    expect(agents.length).toBeGreaterThanOrEqual(2);
    for (const ag of agents) {
      expect(Number.isFinite(ag.x)).toBe(true);
      expect(Number.isFinite(ag.z)).toBe(true);
    }
  });

  it('collects GLB URLs and runs Bistro preload pipeline with monotonic progress in Node/browser', async () => {
    const glbUrls = collectPreloadGlbUrls();
    expect(Array.isArray(glbUrls)).toBe(true);
    expect(glbUrls.length).toBe(0); // Default manifest ships in procedural mode

    const rest = createInitialRestaurantState();
    const ratios: number[] = [];
    const summary = await runBistroPreloadPipeline(rest, (u) => {
      ratios.push(u.ratio);
    });

    expect(ratios.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < ratios.length; i++) {
      expect(ratios[i]).toBeGreaterThanOrEqual(ratios[i - 1]);
    }
    expect(ratios[ratios.length - 1]).toBe(1);
    expect(summary.registeredAssets).toBe(Object.keys(ASSET_MANIFEST).length);
    expect(summary.tableCount).toBe(rest.tableCount);
    expect(summary.canOpen).toBe(true);
  });

  it('simulates full customer lifecycle: ENTERING from entrance -> SEATED -> EATING -> LEAVING exit despawn', () => {
    const sim = new BistroAgentSimulator(createDefaultBistroLayout(4));
    const entWorld = gridToWorldCenter(ENTRANCE_TILE.gx, ENTRANCE_TILE.gz);

    const activeOrder = {
      id: 'ord-walk-1',
      customerName: 'Chị Mai',
      dishId: 'pho_bo',
      dishName: 'Phở Bò',
      station: 'stove' as const,
      tableNumber: 1,
      status: 'WAITING_COOK' as const,
      assignedStaffId: null,
      cookProgressSec: 0,
      cookDurationSec: 5,
    };

    // 1. Spawn at entrance
    sim.step(0.05, [], [activeOrder]);
    let cust = sim.getAgents().find((a) => a.id === 'cust:ord-walk-1');
    expect(cust).toBeDefined();
    expect(cust?.state).toBe('ENTERING');
    expect(Math.hypot((cust?.x ?? 0) - entWorld.x, (cust?.z ?? 0) - entWorld.z)).toBeLessThan(0.5);

    // 2. Walk via A* until seated
    for (let i = 0; i < 60; i++) {
      sim.step(0.15, [], [activeOrder]);
      cust = sim.getAgents().find((a) => a.id === 'cust:ord-walk-1');
      if (cust?.state === 'SEATED') break;
    }
    expect(cust?.state).toBe('SEATED');
    expect(cust?.seatWorldPos).toBeTruthy();

    // 3. Remain SEATED while eating while idle staff stays IDLE
    sim.step(
      0.15,
      [{ id: 'w1', name: 'An', role: 'WAITER', workSpeed: 1 }],
      [{ ...activeOrder, status: 'EATING' }],
    );
    cust = sim.getAgents().find((a) => a.id === 'cust:ord-walk-1');
    const waiter = sim.getAgents().find((a) => a.id === 'staff:w1');
    expect(cust?.state).toBe('SEATED');
    expect(waiter?.state).toBe('IDLE');

    // 4. Order completes -> customer transitions to LEAVING and walks back to entrance to despawn
    sim.step(0.15, [], []);
    cust = sim.getAgents().find((a) => a.id === 'cust:ord-walk-1');
    expect(cust?.state).toBe('LEAVING');

    for (let i = 0; i < 80; i++) {
      sim.step(0.15, [], []);
      cust = sim.getAgents().find((a) => a.id === 'cust:ord-walk-1');
      if (!cust) break;
    }
    expect(cust).toBeUndefined();
  });

  it('positions chef and barista at their assigned real station slot tiles in visualDirector', () => {
    const base = createInitialRestaurantState();
    const poses = computeStaffVisualPoses(base);
    const chef1 = poses.find((p) => p.staffId === 'staff-start-chef-1')!;
    const barista1 = poses.find((p) => p.staffId === 'staff-start-barista-1')!;
    const expectedStoveTile0 = gridToWorldCenter(0, 1);
    const expectedBarTile0 = gridToWorldCenter(5, 1);
    expect(chef1.position[0]).toBeCloseTo(expectedStoveTile0.x, 4);
    expect(chef1.position[2]).toBeCloseTo(expectedStoveTile0.z, 4);
    expect(barista1.position[0]).toBeCloseTo(expectedBarTile0.x, 4);
    expect(barista1.position[2]).toBeCloseTo(expectedBarTile0.z, 4);

    // Move chef-1 to stove slot 1 (gx=1, gz=1)
    const movedChefState = {
      ...base,
      staffRoster: base.staffRoster.map((s) =>
        s.id === 'staff-start-chef-1'
          ? { ...s, station: { itemUid: 'init_stove_1', slotIndex: 1 } }
          : s,
      ),
    };
    const movedPoses = computeStaffVisualPoses(movedChefState);
    const movedChef = movedPoses.find((p) => p.staffId === 'staff-start-chef-1')!;
    const expectedStoveTile1 = gridToWorldCenter(1, 1);
    expect(movedChef.position[0]).toBeCloseTo(expectedStoveTile1.x, 4);
    expect(movedChef.position[2]).toBeCloseTo(expectedStoveTile1.z, 4);
  });
});
