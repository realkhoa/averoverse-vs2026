import {
  RESTAURANT_DISHES,
  type RestaurantCustomerReview,
  type RestaurantOrder,
  type RestaurantStaffMember,
  type RestaurantState,
} from '@averoverse-restaurant';
import {
  BUILD_ASSET_BY_ID,
  getLayoutGridSize,
  getRotatedFootprint,
  gridToWorldCenter,
  listStaffStations,
  normalizeBistroLayout,
} from '@averoverse-spatial';
import {
  BAR_MIX_SLOTS,
  CHEF_COOK_SLOTS,
  interpolateWaiterServePath,
  STATION_ANCHORS,
  WAITER_IDLE_SLOTS,
  type Vec3Tuple,
} from '../scene/bistroLayout';

/**
 * @file bistro-3d/src/store/visualDirector.ts
 * @brief Pure reconciler converting RestaurantState snapshots into 3D agent poses and floating FX events.
 */

export type AgentAnimState = 'idle' | 'walk' | 'cook' | 'mix' | 'carry' | 'tired';

export interface StaffVisualPose {
  staffId: string;
  templateId: string;
  name: string;
  role: 'chef' | 'waiter';
  rarity: RestaurantStaffMember['rarity'];
  stars: number;
  level: number;
  unpaid: boolean;
  anim: AgentAnimState;
  position: Vec3Tuple;
  facingAngle: number;
  progress01: number;
  carryingDishId: string | null;
}

export type FloatingFxKind = 'money' | 'star_review' | 'angry_leave' | 'level_up';

export interface FloatingFxEvent {
  id: string;
  kind: FloatingFxKind;
  label: string;
  subLabel?: string;
  position: Vec3Tuple;
  createdAtMs: number;
  durationMs: number;
}

export function computeStaffVisualPoses(state: RestaurantState): StaffVisualPose[] {
  const activeChefs = state.staffRoster.filter((s) => s.role === 'chef' && s.assigned);
  const activeWaiters = state.staffRoster.filter((s) => s.role === 'waiter' && s.assigned);
  const orderMap = new Map<string, RestaurantOrder>();
  for (const ord of state.orders) {
    orderMap.set(ord.id, ord);
  }

  const poses: StaffVisualPose[] = [];
  const stationSlotMap = new Map<string, { tile: { gx: number; gz: number } | null; facingRad: number }>();
  if (state.layout) {
    const normLayout = normalizeBistroLayout(state.layout, {
      tableCount: state.tableCount,
      stoveTier: state.stoveTier,
      drinkBarTier: state.drinkBarTier,
      fridgeCapacity: state.fridgeCapacity,
    });
    for (const st of listStaffStations(normLayout)) {
      for (const sl of st.slots) {
        stationSlotMap.set(`${st.itemUid}:${sl.slotIndex}`, sl);
      }
    }
  }

  activeChefs.forEach((chef, idx) => {
    const busyOrd = chef.busyOrderId ? orderMap.get(chef.busyOrderId) : undefined;
    const dishSpec = busyOrd ? RESTAURANT_DISHES[busyOrd.dishId] : undefined;
    const isDrink = dishSpec?.itemKind === 'drink';
    const mappedSlot = chef.station
      ? stationSlotMap.get(`${chef.station.itemUid}:${chef.station.slotIndex}`)
      : undefined;
    const slotList = isDrink ? BAR_MIX_SLOTS : CHEF_COOK_SLOTS;
    let position: Vec3Tuple = slotList[idx % slotList.length] ?? CHEF_COOK_SLOTS[0];
    let facingAngle = Math.PI;
    if (mappedSlot?.tile) {
      const wc = gridToWorldCenter(mappedSlot.tile.gx, mappedSlot.tile.gz);
      position = [wc.x, 0, wc.z];
      facingAngle = mappedSlot.facingRad;
    }
    const progress01 =
      busyOrd && busyOrd.cookDurationSec > 0
        ? Math.max(0, Math.min(1, busyOrd.cookProgressSec / busyOrd.cookDurationSec))
        : 0;

    let anim: AgentAnimState = chef.unpaid ? 'tired' : 'idle';
    if (busyOrd && busyOrd.status === 'cooking') {
      anim = isDrink ? 'mix' : 'cook';
    }

    poses.push({
      staffId: chef.id,
      templateId: chef.templateId,
      name: chef.name,
      role: 'chef',
      rarity: chef.rarity,
      stars: chef.stars,
      level: chef.level,
      unpaid: chef.unpaid,
      anim,
      position,
      facingAngle,
      progress01,
      carryingDishId: null,
    });
  });

  activeWaiters.forEach((waiter, idx) => {
    const busyOrd = waiter.busyOrderId ? orderMap.get(waiter.busyOrderId) : undefined;
    const idlePos = WAITER_IDLE_SLOTS[idx % WAITER_IDLE_SLOTS.length] ?? WAITER_IDLE_SLOTS[0];

    if (busyOrd && busyOrd.status === 'serving') {
      const progress01 = Math.max(0, Math.min(1, busyOrd.serveProgressSec / 2.8));
      const pos = interpolateWaiterServePath(STATION_ANCHORS.passCounter, busyOrd.tableIndex, progress01);
      const dx = pos[0] - STATION_ANCHORS.passCounter[0];
      const dz = pos[2] - STATION_ANCHORS.passCounter[2];
      const facingAngle = Math.atan2(dx, dz);
      poses.push({
        staffId: waiter.id,
        templateId: waiter.templateId,
        name: waiter.name,
        role: 'waiter',
        rarity: waiter.rarity,
        stars: waiter.stars,
        level: waiter.level,
        unpaid: waiter.unpaid,
        anim: 'carry',
        position: pos,
        facingAngle,
        progress01,
        carryingDishId: busyOrd.dishId,
      });
    } else {
      poses.push({
        staffId: waiter.id,
        templateId: waiter.templateId,
        name: waiter.name,
        role: 'waiter',
        rarity: waiter.rarity,
        stars: waiter.stars,
        level: waiter.level,
        unpaid: waiter.unpaid,
        anim: waiter.unpaid ? 'tired' : 'idle',
        position: idlePos,
        facingAngle: 0, // Facing dining hall (+Z)
        progress01: 0,
        carryingDishId: null,
      });
    }
  });

  return poses;
}

function resolveTableWorldPos(state: RestaurantState, tableNumber: number): Vec3Tuple | null {
  const item = state.layout?.items?.find(
    (it) => BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningTable' && it.tableNumber === tableNumber,
  );
  if (!item) return null;
  const dims = getLayoutGridSize(state.layout);
  const spec = BUILD_ASSET_BY_ID[item.assetId];
  const fp = spec ? getRotatedFootprint(spec.width, spec.depth, item.rotation) : { w: 1, d: 1 };
  const center = gridToWorldCenter(item.gx, item.gz, fp.w, fp.d, dims.width, dims.height);
  return [center.x, 1.45, center.z];
}

function resolveRoleWorldPos(
  state: RestaurantState,
  role: 'register' | 'diningTable',
  fallback: Vec3Tuple,
): Vec3Tuple {
  const item = state.layout?.items?.find((it) => BUILD_ASSET_BY_ID[it.assetId]?.role === role);
  if (!item) return fallback;
  const dims = getLayoutGridSize(state.layout);
  const spec = BUILD_ASSET_BY_ID[item.assetId];
  const fp = spec ? getRotatedFootprint(spec.width, spec.depth, item.rotation) : { w: 1, d: 1 };
  const center = gridToWorldCenter(item.gx, item.gz, fp.w, fp.d, dims.width, dims.height);
  return [center.x, 1.5, center.z];
}

export function diffRestaurantFloatingFx(
  prev: RestaurantState | null,
  next: RestaurantState,
  nowMs = Date.now(),
): FloatingFxEvent[] {
  if (!prev) return [];
  const events: FloatingFxEvent[] = [];

  // Detect newly completed eating tables & revenue burst
  const finishedTables = prev.tables.filter((pt) => {
    if (pt.status !== 'eating') return false;
    const nt = next.tables.find((t) => t.index === pt.index);
    return nt && (nt.status === 'dirty' || nt.status === 'empty');
  });
  const registerFallback = resolveRoleWorldPos(next, 'register', [
    STATION_ANCHORS.registerDesk[0],
    1.65,
    STATION_ANCHORS.registerDesk[2],
  ]);

  const revDelta = next.totalRevenueVnd - prev.totalRevenueVnd;
  if (revDelta > 0) {
    if (finishedTables.length <= 1) {
      const pos =
        finishedTables.length === 1
          ? resolveTableWorldPos(next, finishedTables[0].index) ?? registerFallback
          : registerFallback;
      events.push({
        id: `fx-money-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'money',
        label: `+${Math.round(revDelta).toLocaleString('en-US')} đ`,
        position: pos,
        createdAtMs: nowMs,
        durationMs: 2200,
      });
    } else {
      const prevOrderById = new Map(prev.orders.map((o) => [o.id, o]));
      const weights = finishedTables.map((ft) => {
        const ord = ft.activeOrderId ? prevOrderById.get(ft.activeOrderId) : undefined;
        return Math.max(1, ord?.priceVnd ?? 1);
      });
      const totalWeight = weights.reduce((acc, w) => acc + w, 0);
      let allocated = 0;
      const totalRounded = Math.round(revDelta);
      finishedTables.forEach((ft, idx) => {
        const isLast = idx === finishedTables.length - 1;
        const share = isLast
          ? Math.max(0, totalRounded - allocated)
          : Math.round((totalRounded * weights[idx]) / totalWeight);
        allocated += share;
        if (share <= 0) return;
        const pos = resolveTableWorldPos(next, ft.index) ?? registerFallback;
        events.push({
          id: `fx-money-${nowMs}-${ft.index}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'money',
          label: `+${share.toLocaleString('en-US')} đ`,
          position: pos,
          createdAtMs: nowMs,
          durationMs: 2200,
        });
      });
    }
  }

  // Detect angry-leave tables (waiting_order -> empty without serving)
  const angryTables = prev.tables.filter((pt) => {
    if (pt.status !== 'waiting_order') return false;
    const nt = next.tables.find((t) => t.index === pt.index);
    return nt && nt.status === 'empty';
  });

  // Only surface angry-leave floating FX from reviews; happy completions only show the money float above
  const prevReviewIds = new Set((prev.reviews ?? []).map((r) => r.id));
  const newReviews: RestaurantCustomerReview[] = (next.reviews ?? []).filter(
    (r) => !prevReviewIds.has(r.id),
  );
  let angryCursor = 0;
  for (const rev of newReviews.slice(0, 3)) {
    if (rev.stars > 1) continue;
    const tbl = angryTables[angryCursor] ?? angryTables[0];
    angryCursor += 1;
    const pos: Vec3Tuple = (tbl ? resolveTableWorldPos(next, tbl.index) : null) ?? registerFallback;
    events.push({
      id: `fx-rev-${rev.id}`,
      kind: 'angry_leave',
      label: '💢 Rời quán',
      position: pos,
      createdAtMs: nowMs,
      durationMs: 2200,
    });
  }

  // Detect level up
  if (next.level > prev.level) {
    events.push({
      id: `fx-lvl-${next.level}-${nowMs}`,
      kind: 'level_up',
      label: `🎉 Bistro Lv.${next.level}!`,
      position: [0, 2.4, 0],
      createdAtMs: nowMs,
      durationMs: 3200,
    });
  }

  return events;
}
