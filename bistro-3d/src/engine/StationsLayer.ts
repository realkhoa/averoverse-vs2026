import {
  ALL_RESTAURANT_INGREDIENT_IDS,
  getFridgeUsedCount,
  resolveCustomerType,
  RESTAURANT_DISHES,
  type CustomerArchetype,
  type RestaurantState,
} from '@averoverse-restaurant';
import {
  BUILD_ASSET_BY_ID,
  getRotatedFootprint,
  gridToWorldCenter,
  type BistroLayoutState,
} from '@averoverse-spatial';
import * as THREE from 'three';
import { getDishVisualSpec } from '../assets/dishGroups';
import type { ShippingBinItem } from '../sdk/types';
import type { SelectedBuildTarget } from '../store/useBistroStore';
import { mountAssetSlotIntoGroup } from './GlbRegistry';
import { createDishGroup, mountBuildAssetModel } from './ProceduralFactories';
import {
  clearChildSubtrees,
  disposeSubtree,
  getBoxGeom,
  getStandardMat,
  NOOP_RAYCAST,
} from './ThreePool';
import type { OverlayConfig, WorldOverlayManager } from './WorldOverlayManager';
import { elPill } from './WorldOverlayManager';

/**
 * @file bistro-3d/src/engine/StationsLayer.ts
 * @brief Imperative Vanilla Three.js renderer for all placed items in `BistroLayoutState.items[]`.
 *        Handles spring pop-in animation, stove/bar particles, table dishes, and 3D hover/click hits.
 */

const POP_DURATION_SEC = 0.26;

export interface StationHitMeta {
  uid: string;
  role: string;
  tblNum?: number;
  isTableSel?: boolean;
  cookableCount?: number;
}

interface StationRecord {
  uid: string;
  root: THREE.Group;
  modelSlot: THREE.Group;
  dishSlot: THREE.Group;
  haloMesh: THREE.Mesh;
  modelSig: string;
  dishSig: string;
  animKey: string;
  popElapsed: number;
  animating: boolean;
  tickFn?: (elapsedSec: number) => void;
  cancelGlb?: () => void;
  cancelDishGlb?: () => void;
  meta: StationHitMeta;
  overlayBuilder?: (isHovered: boolean, hideWorldHtml: boolean) => OverlayConfig | null;
}

export class StationsLayer {
  readonly group = new THREE.Group();
  readonly interactiveRoots: THREE.Object3D[] = [];
  private readonly records = new Map<string, StationRecord>();
  private hoveredUid: string | null = null;
  private lastHideHtml = false;

  setHoveredUid(uid: string | null): void {
    this.hoveredUid = uid;
  }

  getHoveredUid(): string | null {
    return this.hoveredUid;
  }

  sync(params: {
    restaurant: RestaurantState;
    layout: BistroLayoutState;
    shippingBin: ShippingBinItem[];
    buildMode: boolean;
    selectedBuildTarget: SelectedBuildTarget | null;
    selectedTableIndex: number | null;
  }): void {
    const {
      restaurant,
      layout,
      shippingBin,
      buildMode,
      selectedBuildTarget,
      selectedTableIndex,
    } = params;

    const hasFlowerDecor = (restaurant.flowerDecorCyclesLeft ?? 0) > 0;
    const orderById = new Map(restaurant.orders.map((o) => [o.id, o]));
    const isCookingFood = restaurant.orders.some(
      (o) => o.status === 'cooking' && RESTAURANT_DISHES[o.dishId]?.itemKind !== 'drink',
    );
    const isMixingDrink = restaurant.orders.some(
      (o) => o.status === 'cooking' && RESTAURANT_DISHES[o.dishId]?.itemKind === 'drink',
    );
    const fridgeUsed = getFridgeUsedCount(restaurant.fridge);
    const cookableMenuCount = restaurant.activeMenu.filter((dishId) => {
      const spec = RESTAURANT_DISHES[dishId];
      if (!spec) return false;
      return Object.entries(spec.ingredients).every(([k, req]) => (restaurant.fridge[k] ?? 0) >= req);
    }).length;
    const cookableBinCount = shippingBin.filter((it) =>
      ALL_RESTAURANT_INGREDIENT_IDS.has(it.cropId),
    ).length;
    const alertRed = fridgeUsed >= restaurant.fridgeCapacity || cookableMenuCount === 0;

    const seen = new Set<string>();
    this.interactiveRoots.length = 0;

    for (const item of layout.items) {
      const spec = BUILD_ASSET_BY_ID[item.assetId];
      if (!spec) continue;
      seen.add(item.uid);

      const fp = getRotatedFootprint(spec.width, spec.depth, item.rotation);
      const worldPos = gridToWorldCenter(item.gx, item.gz, fp.w, fp.d);
      const yaw = -(item.rotation * Math.PI) / 180;
      const isBuildSelected =
        buildMode &&
        selectedBuildTarget?.kind === 'placed_item' &&
        selectedBuildTarget.uid === item.uid;
      const animKey = `${item.gx}:${item.gz}:${item.rotation}`;

      let rec = this.records.get(item.uid);
      if (!rec) {
        const root = new THREE.Group();
        const modelSlot = new THREE.Group();
        const dishSlot = new THREE.Group();
        dishSlot.scale.set(0.72, 0.92, 0.72);
        const haloMesh = new THREE.Mesh(
          getBoxGeom(1, 0.08, 1),
          getStandardMat({ color: '#38bdf8', transparent: true, opacity: 0.48 }),
        );
        haloMesh.position.set(0, 0.05, 0);
        haloMesh.raycast = NOOP_RAYCAST;
        haloMesh.visible = false;
        root.add(modelSlot, dishSlot, haloMesh);
        this.group.add(root);

        rec = {
          uid: item.uid,
          root,
          modelSlot,
          dishSlot,
          haloMesh,
          modelSig: '',
          dishSig: '',
          animKey: '',
          popElapsed: buildMode ? 0 : POP_DURATION_SEC,
          animating: buildMode,
          meta: { uid: item.uid, role: spec.role },
        };
        root.userData.__stationUid = item.uid;
        this.records.set(item.uid, rec);
      }

      rec.root.position.set(worldPos.x, 0, worldPos.z);
      rec.root.rotation.set(0, yaw, 0);
      if (rec.animKey !== animKey) {
        if (rec.animKey !== '' && buildMode) {
          rec.popElapsed = 0;
          rec.animating = true;
        }
        rec.animKey = animKey;
      }

      rec.haloMesh.visible = isBuildSelected;
      rec.haloMesh.scale.set(fp.w + 0.08, 1, fp.d + 0.08);

      const tblNum = spec.role === 'diningTable' ? (item.tableNumber ?? 1) : undefined;
      const tbl = tblNum !== undefined ? restaurant.tables.find((t) => t.index === tblNum) : undefined;
      const activeOrder = tbl?.activeOrderId ? orderById.get(tbl.activeOrderId) : undefined;
      const isTableSel = Boolean(isBuildSelected || (tblNum !== undefined && selectedTableIndex === tblNum));

      rec.meta = {
        uid: item.uid,
        role: spec.role,
        tblNum,
        isTableSel,
        cookableCount: spec.role === 'shippingBin' ? cookableBinCount : undefined,
      };
      rec.root.userData.__stationMeta = rec.meta;
      this.interactiveRoots.push(rec.root);

      const modelSig = `${item.assetId}:${spec.role === 'stove' ? (isCookingFood ? 1 : 0) : 0}:${
        spec.role === 'drinkBar' ? (isMixingDrink ? 1 : 0) : 0
      }:${spec.role === 'fridge' ? (alertRed ? 1 : 0) : 0}:${
        spec.role === 'shippingBin' ? (cookableBinCount > 0 ? 1 : 0) : 0
      }:${spec.role === 'diningTable' ? `${hasFlowerDecor ? 1 : 0}:${isTableSel ? 1 : 0}` : ''}`;

      if (rec.modelSig !== modelSig) {
        rec.modelSig = modelSig;
        rec.cancelGlb?.();
        clearChildSubtrees(rec.modelSlot);
        rec.tickFn = undefined;
        rec.cancelGlb = mountBuildAssetModel(rec.modelSlot, {
          catalogAssetId: item.assetId,
          isCooking: isCookingFood,
          isMixing: isMixingDrink,
          alertRed,
          hasCookableItems: cookableBinCount > 0,
          hasFlowerDecor,
          isTableSel,
          onTickChanged: (fn) => {
            rec!.tickFn = fn;
          },
        });
      }

      // Dining table served dish overlay
      const nextDishId =
        spec.role === 'diningTable' && tbl?.status === 'eating' && activeOrder?.dishId
          ? activeOrder.dishId
          : '';
      if (rec.dishSig !== nextDishId) {
        rec.dishSig = nextDishId;
        rec.cancelDishGlb?.();
        clearChildSubtrees(rec.dishSlot);
        if (nextDishId) {
          const dishSpec = getDishVisualSpec(nextDishId);
          const wrap = new THREE.Group();
          wrap.position.set(0, 0.77, 0.08);
          rec.dishSlot.add(wrap);
          rec.cancelDishGlb = mountAssetSlotIntoGroup(wrap, dishSpec.archetype, () =>
            createDishGroup(dishSpec),
          );
        }
      }

      // Overlay builder
      const totalCap = restaurant.fridgeCapacity;
      const workSlots = spec.workSlots ?? 2;
      const specName = spec.name;
      const tblStatus = tbl?.status ?? null;
      const patiencePct = Math.round(tbl?.patiencePct ?? 100);
      const eatRem = Math.max(0, Math.round(tbl?.eatRemainingSec ?? 0));
      const custType: CustomerArchetype = tbl
        ? (tbl.customerType ?? resolveCustomerType(tbl.customerName))
        : 'regular';
      const dishName = activeOrder?.dishName ?? null;
      const orderPriority = Boolean(activeOrder?.priority);

      const capturedRec = rec;
      rec.overlayBuilder = (isHovered, hideWorldHtml) => {
        if (hideWorldHtml) return null;

        if (spec.role === 'stove') {
          if (!isHovered) return null;
          const label = `🍳 ${specName} (${workSlots} slot)`;
          return {
            key: `station:${capturedRec.uid}`,
            anchorObj: capturedRec.root,
            localOffset: [0, 2.4, 0],
            distanceFactor: 14,
            zIndexRange: [10, 1],
            contentSig: `stove:${label}`,
            renderContent: (el) => {
              el.innerHTML = '';
              el.appendChild(elPill(label, { borderColor: 'var(--gold)' }));
            },
          };
        }

        if (spec.role === 'drinkBar') {
          if (!isHovered) return null;
          const label = `🍹 ${specName} (${workSlots} slot)`;
          return {
            key: `station:${capturedRec.uid}`,
            anchorObj: capturedRec.root,
            localOffset: [0, 2.2, 0],
            distanceFactor: 14,
            zIndexRange: [10, 1],
            contentSig: `bar:${label}`,
            renderContent: (el) => {
              el.innerHTML = '';
              el.appendChild(elPill(label, { borderColor: 'var(--ceramic)' }));
            },
          };
        }

        if (spec.role === 'fridge') {
          if (!isHovered && !alertRed) return null;
          const sig = isHovered ? `f:h:${fridgeUsed}/${totalCap}:${alertRed ? 1 : 0}` : 'f:alert';
          return {
            key: `station:${capturedRec.uid}`,
            anchorObj: capturedRec.root,
            localOffset: [0, 2.35, 0],
            distanceFactor: 14,
            zIndexRange: [10, 1],
            contentSig: sig,
            renderContent: (el) => {
              el.innerHTML = '';
              if (isHovered) {
                el.appendChild(
                  elPill(`🧊 ${fridgeUsed}/${totalCap} kg`, {
                    borderColor: alertRed ? 'var(--wax)' : 'var(--ceramic)',
                  }),
                );
              } else {
                const badge = document.createElement('div');
                badge.className =
                  'flex h-6 w-6 items-center justify-center rounded-full bg-[#c23b2b] border-2 border-white text-xs font-extrabold text-white shadow-lg animate-bounce';
                badge.textContent = '!';
                el.appendChild(badge);
              }
            },
          };
        }

        if (spec.role === 'shippingBin') {
          const hasItems = cookableBinCount > 0;
          if (!isHovered && !hasItems) return null;
          const sig = isHovered ? `bin:h:${cookableBinCount}` : 'bin:ready';
          return {
            key: `station:${capturedRec.uid}`,
            anchorObj: capturedRec.root,
            localOffset: [0, 1.35, 0],
            distanceFactor: 14,
            zIndexRange: [10, 1],
            contentSig: sig,
            renderContent: (el) => {
              el.innerHTML = '';
              if (isHovered) {
                el.appendChild(
                  elPill(`🌱 Bin Vườn (${cookableBinCount} lô)`, { borderColor: 'var(--herb)' }),
                );
              } else {
                const badge = document.createElement('div');
                badge.className =
                  'flex h-6 w-6 items-center justify-center rounded-full bg-[#2e7d52] border-2 border-white text-[11px] font-extrabold text-white shadow-lg animate-bounce';
                badge.textContent = '🌱';
                el.appendChild(badge);
              }
            },
          };
        }

        if (spec.role === 'register') {
          if (!isHovered) return null;
          const label = `📒 ${specName} & ROI`;
          return {
            key: `station:${capturedRec.uid}`,
            anchorObj: capturedRec.root,
            localOffset: [0, 1.65, 0],
            distanceFactor: 14,
            zIndexRange: [10, 1],
            contentSig: `reg:${label}`,
            renderContent: (el) => {
              el.innerHTML = '';
              el.appendChild(elPill(label, { borderColor: 'var(--gold)' }));
            },
          };
        }

        if (spec.role === 'diningTable') {
          const showStatus =
            tblStatus !== null && (tblStatus !== 'empty' || isTableSel || isHovered);
          if (!showStatus || tblNum === undefined) return null;
          const custIcon = custType === 'critic' ? '🎩' : custType === 'tourist' ? '🧳' : '';
          const sig = `tbl:${tblNum}:${tblStatus}:${patiencePct}:${eatRem}:${isHovered ? 1 : 0}:${
            isTableSel ? 1 : 0
          }:${custIcon}:${dishName ?? ''}:${orderPriority ? 1 : 0}`;
          return {
            key: `station:${capturedRec.uid}`,
            anchorObj: capturedRec.root,
            localOffset: [0, 1.78, 0],
            distanceFactor: 14,
            zIndexRange: [10, 1],
            contentSig: sig,
            renderContent: (el) => {
              el.innerHTML = '';
              if (tblStatus === 'waiting_order') {
                const box = document.createElement('div');
                box.className = `rounded-lg bg-[#25160e]/90 border px-1.5 py-0.5 text-[9px] text-amber-50 shadow whitespace-nowrap min-w-[54px] ${
                  orderPriority ? 'border-amber-300' : 'border-amber-400/60'
                }`;
                if (isHovered || isTableSel || custIcon || orderPriority) {
                  const row = document.createElement('div');
                  row.className = 'font-bold text-amber-200 mb-0.5 flex items-center justify-between gap-1';
                  const left = document.createElement('span');
                  left.textContent = `${custIcon ? `${custIcon} ` : ''}#${tblNum}${
                    (isHovered || isTableSel) && dishName ? ` · ${dishName}` : ''
                  }`;
                  row.appendChild(left);
                  if (orderPriority) {
                    const bolt = document.createElement('span');
                    bolt.className = 'text-amber-300';
                    bolt.textContent = '⚡';
                    row.appendChild(bolt);
                  }
                  box.appendChild(row);
                }
                const track = document.createElement('div');
                track.className = 'h-1.5 w-full rounded-full bg-black/45 overflow-hidden';
                const fill = document.createElement('div');
                fill.className = `h-full transition-all ${
                  patiencePct < 35
                    ? 'bg-red-500'
                    : patiencePct < 65
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`;
                fill.style.width = `${Math.max(0, Math.min(100, patiencePct))}%`;
                track.appendChild(fill);
                box.appendChild(track);
                el.appendChild(box);
              } else if (tblStatus === 'eating') {
                const div = document.createElement('div');
                div.className =
                  'rounded-lg bg-[#25160e]/90 border border-emerald-400/60 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300 shadow whitespace-nowrap';
                div.textContent = `🍽️ ${eatRem}s`;
                el.appendChild(div);
              } else {
                const div = document.createElement('div');
                div.className =
                  'rounded-lg bg-[#25160e]/90 border border-amber-400/50 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 shadow whitespace-nowrap';
                div.textContent = `Bàn #${tblNum} · Trống`;
                el.appendChild(div);
              }
            },
          };
        }

        return null;
      };
    }

    // Remove deleted items and dispose GPU resources cleanly
    for (const [uid, rec] of this.records.entries()) {
      if (!seen.has(uid)) {
        rec.cancelGlb?.();
        rec.cancelDishGlb?.();
        this.group.remove(rec.root);
        disposeSubtree(rec.root);
        this.records.delete(uid);
      }
    }
  }

  tick(elapsedSec: number, delta: number): void {
    for (const rec of this.records.values()) {
      if (rec.animating) {
        rec.popElapsed += delta;
        const progress = Math.min(1, rec.popElapsed / POP_DURATION_SEC);
        if (progress >= 1) {
          rec.root.scale.setScalar(1);
          rec.animating = false;
        } else {
          const s =
            progress < 0.65
              ? 0.76 + (progress / 0.65) * 0.3
              : 1.06 - ((progress - 0.65) / 0.35) * 0.06;
          rec.root.scale.setScalar(s);
        }
      }
      rec.tickFn?.(elapsedSec);
    }
  }

  syncOverlays(overlays: WorldOverlayManager, hideWorldHtml: boolean): void {
    this.lastHideHtml = hideWorldHtml;
    if (hideWorldHtml) {
      overlays.removeByPrefix('station:');
      return;
    }
    const configs: OverlayConfig[] = [];
    for (const rec of this.records.values()) {
      if (!rec.overlayBuilder) continue;
      const cfg = rec.overlayBuilder(this.hoveredUid === rec.uid, this.lastHideHtml);
      if (cfg) configs.push(cfg);
    }
    overlays.syncNamespace('station:', configs);
  }

  dispose(): void {
    for (const rec of this.records.values()) {
      rec.cancelGlb?.();
      rec.cancelDishGlb?.();
      disposeSubtree(rec.root);
    }
    this.records.clear();
    this.interactiveRoots.length = 0;
  }
}
