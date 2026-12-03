import {
  RESTAURANT_DISHES,
  type RestaurantCustomerReview,
  type RestaurantOrder,
  type RestaurantStaffMember,
  type RestaurantState,
} from '@averoverse-restaurant';
import {
  BUILD_ASSET_BY_ID,
  getRotatedFootprint,
  gridToWorldCenter,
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

  activeChefs.forEach((chef, idx) => {
    const busyOrd = chef.busyOrderId ? orderMap.get(chef.busyOrderId) : undefined;
    const dishSpec = busyOrd ? RESTAURANT_DISHES[busyOrd.dishId] : undefined;
    const isDrink = dishSpec?.itemKind === 'drink';
    const slotList = isDrink ? BAR_MIX_SLOTS : CHEF_COOK_SLOTS;
    const position = slotList[idx % slotList.length] ?? CHEF_COOK_SLOTS[0];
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
      facingAngle: Math.PI, // Facing back counters (-Z)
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
  const spec = BUILD_ASSET_BY_ID[item.assetId];
  const fp = spec ? getRotatedFootprint(spec.width, spec.depth, item.rotation) : { w: 1, d: 1 };
  const center = gridToWorldCenter(item.gx, item.gz, fp.w, fp.d);
  return [center.x, 1.45, center.z];
}

function resolveRoleWorldPos(
  state: RestaurantState,
  role: 'register' | 'diningTable',
  fallback: Vec3Tuple,
): Vec3Tuple {
  const item = state.layout?.items?.find((it) => BUILD_ASSET_BY_ID[it.assetId]?.role === role);
  if (!item) return fallback;
  const spec = BUILD_ASSET_BY_ID[item.assetId];
  const fp = spec ? getRotatedFootprint(spec.width, spec.depth, item.rotation) : { w: 1, d: 1 };
  const center = gridToWorldCenter(item.gx, item.gz, fp.w, fp.d);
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
  const firstFinishedPos =
    finishedTables.length > 0
      ? resolveTableWorldPos(next, finishedTables[0].index)
      : null;
  const registerFallback = resolveRoleWorldPos(next, 'register', [
    STATION_ANCHORS.registerDesk[0],
    1.65,
    STATION_ANCHORS.registerDesk[2],
  ]);

  const revDelta = next.totalRevenueVnd - prev.totalRevenueVnd;
  if (revDelta > 0) {
    events.push({
      id: `fx-money-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'money',
      label: `+${Math.round(revDelta).toLocaleString('en-US')} đ`,
      position: firstFinishedPos ?? registerFallback,
      createdAtMs: nowMs,
      durationMs: 2200,
    });
  }

  // Detect angry-leave tables (waiting_order -> empty without serving)
  const angryTables = prev.tables.filter((pt) => {
    if (pt.status !== 'waiting_order') return false;
    const nt = next.tables.find((t) => t.index === pt.index);
    return nt && nt.status === 'empty';
  });

  // Detect newly added reviews
  const prevReviewIds = new Set((prev.reviews ?? []).map((r) => r.id));
  const newReviews: RestaurantCustomerReview[] = (next.reviews ?? []).filter(
    (r) => !prevReviewIds.has(r.id),
  );
  let angryCursor = 0;
  let happyCursor = 0;
  for (const rev of newReviews.slice(0, 3)) {
    const isAngry = rev.stars <= 1;
    let pos: Vec3Tuple;
    if (isAngry) {
      const tbl = angryTables[angryCursor] ?? angryTables[0];
      angryCursor += 1;
      pos = (tbl ? resolveTableWorldPos(next, tbl.index) : null) ?? registerFallback;
    } else {
      const tbl = finishedTables[happyCursor] ?? finishedTables[0];
      happyCursor += 1;
      pos = (tbl ? resolveTableWorldPos(next, tbl.index) : null) ?? firstFinishedPos ?? registerFallback;
    }
    events.push({
      id: `fx-rev-${rev.id}`,
      kind: isAngry ? 'angry_leave' : 'star_review',
      label: isAngry ? '💢 Rời quán (-0.1★)' : `${'★'.repeat(rev.stars)} ${rev.customerName}`,
      subLabel: rev.tipVnd > 0 ? `Tip +${rev.tipVnd.toLocaleString('en-US')}đ` : undefined,
      position: pos,
      createdAtMs: nowMs,
      durationMs: 2600,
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
