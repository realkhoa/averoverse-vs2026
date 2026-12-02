import { Html } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import {
  ALL_RESTAURANT_INGREDIENT_IDS,
  getFridgeUsedCount,
  getRestaurantState,
  resolveCustomerType,
  RESTAURANT_DISHES,
} from '@averoverse-restaurant';
import {
  BUILD_ASSET_BY_ID,
  getRotatedFootprint,
  gridToWorldCenter,
  normalizeBistroLayout,
} from '@averoverse-spatial';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { AssetSlot } from '../../assets/AssetSlot';
import type { DecorAssetId, FacilityAssetId } from '../../assets/assetManifest';
import { getDishVisualSpec } from '../../assets/dishGroups';
import {
  ProceduralDecorMesh,
  ProceduralDiningTable,
  ProceduralDishMesh,
  ProceduralDrinkBar,
  ProceduralFridge,
  ProceduralPassCounter,
  ProceduralRegisterDesk,
  ProceduralShippingBin,
  ProceduralStove,
} from '../../assets/proceduralModels';
import { useBistroStore } from '../../store/useBistroStore';

/**
 * @file bistro-3d/src/scene/stations/PlacedAssets3D.tsx
 * @brief Unified 3D renderer for ALL items in BistroLayoutState.items[] (multi-stove, multi-fridge,
 *        multi-bar, counters, tables, partitions & decor).
 */

const POP_DURATION_SEC = 0.26;

function AnimatedBuildGroup({
  position,
  rotation,
  animateKey,
  buildMode,
  onPointerOver,
  onPointerOut,
  onClick,
  children,
}: {
  position: [number, number, number];
  rotation: [number, number, number];
  animateKey: string;
  buildMode: boolean;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  children: ReactNode;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const prevKeyRef = useRef<string | null>(null);
  const popElapsedRef = useRef<number>(buildMode ? 0 : POP_DURATION_SEC);
  const animatingRef = useRef<boolean>(buildMode);

  useEffect(() => {
    if (prevKeyRef.current === null) {
      prevKeyRef.current = animateKey;
      if (buildMode) {
        popElapsedRef.current = 0;
        animatingRef.current = true;
      }
      return;
    }
    if (prevKeyRef.current !== animateKey) {
      prevKeyRef.current = animateKey;
      if (buildMode) {
        popElapsedRef.current = 0;
        animatingRef.current = true;
      }
    }
  }, [animateKey, buildMode]);

  useFrame((_, delta) => {
    const grp = groupRef.current;
    if (!grp || !animatingRef.current) return;

    popElapsedRef.current += delta;
    const progress = Math.min(1, popElapsedRef.current / POP_DURATION_SEC);
    if (progress >= 1) {
      grp.scale.setScalar(1);
      animatingRef.current = false;
      return;
    }
    const scale =
      progress < 0.65
        ? 0.76 + (progress / 0.65) * 0.3
        : 1.06 - ((progress - 0.65) / 0.35) * 0.06;
    grp.scale.setScalar(scale);
  });

  return (
    <group
      ref={groupRef}
      position={position}
      rotation={rotation}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      onClick={onClick}
    >
      {children}
    </group>
  );
}

export function PlacedAssets3D() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const visitingOwner = useBistroStore((s) => s.visitingOwner);
  const buildMode = useBistroStore((s) => s.buildMode);
  const draftLayout = useBistroStore((s) => s.draftLayout);
  const selectedBuildTarget = useBistroStore((s) => s.selectedBuildTarget);
  const setSelectedBuildTarget = useBistroStore((s) => s.setSelectedBuildTarget);
  const selectedTableIndex = useBistroStore((s) => s.selectedTableIndex);
  const setSelectedTableIndex = useBistroStore((s) => s.setSelectedTableIndex);
  const setActiveDrawer = useBistroStore((s) => s.setActiveDrawer);
  const dispatchRestaurantAction = useBistroStore((s) => s.dispatchRestaurantAction);
  const cozyMode = useBistroStore((s) => s.cozyMode);
  const activeDrawer = useBistroStore((s) => s.activeDrawer);
  const authModalOpen = useBistroStore((s) => s.authModalOpen);
  const [hoveredUid, setHoveredUid] = useState<string | null>(null);

  const hideWorldHtml = Boolean(cozyMode || activeDrawer || authModalOpen || buildMode);

  const restaurant = useMemo(
    () => getRestaurantState(activeGarden.restaurant),
    [activeGarden.restaurant],
  );

  const activeLayout = useMemo(
    () =>
      buildMode && draftLayout
        ? draftLayout
        : normalizeBistroLayout(restaurant.layout, {
            tableCount: restaurant.tableCount,
            stoveTier: restaurant.stoveTier,
            drinkBarTier: restaurant.drinkBarTier,
            fridgeCapacity: restaurant.fridgeCapacity,
          }),
    [
      buildMode,
      draftLayout,
      restaurant.layout,
      restaurant.tableCount,
      restaurant.stoveTier,
      restaurant.drinkBarTier,
      restaurant.fridgeCapacity,
    ],
  );

  const hasFlowerDecor = (restaurant.flowerDecorCyclesLeft ?? 0) > 0;
  const orderById = useMemo(
    () => new Map(restaurant.orders.map((o) => [o.id, o])),
    [restaurant.orders],
  );
  const cookingFoodCount = useMemo(
    () =>
      restaurant.orders.filter(
        (o) => o.status === 'cooking' && RESTAURANT_DISHES[o.dishId]?.itemKind !== 'drink',
      ).length,
    [restaurant.orders],
  );
  const mixingDrinkCount = useMemo(
    () =>
      restaurant.orders.filter(
        (o) => o.status === 'cooking' && RESTAURANT_DISHES[o.dishId]?.itemKind === 'drink',
      ).length,
    [restaurant.orders],
  );
  const fridgeUsed = useMemo(() => getFridgeUsedCount(restaurant.fridge), [restaurant.fridge]);
  const cookableMenuCount = useMemo(
    () =>
      restaurant.activeMenu.filter((dishId) => {
        const spec = RESTAURANT_DISHES[dishId];
        if (!spec) return false;
        return Object.entries(spec.ingredients).every(
          ([k, req]) => (restaurant.fridge[k] ?? 0) >= req,
        );
      }).length,
    [restaurant.activeMenu, restaurant.fridge],
  );
  const cookableBinItems = useMemo(
    () => activeGarden.shippingBin.filter((it) => ALL_RESTAURANT_INGREDIENT_IDS.has(it.cropId)),
    [activeGarden.shippingBin],
  );
  const alertRed = fridgeUsed >= restaurant.fridgeCapacity || cookableMenuCount === 0;

  return (
    <group>
      {activeLayout.items.map((item) => {
        const spec = BUILD_ASSET_BY_ID[item.assetId];
        if (!spec) return null;

        const fp = getRotatedFootprint(spec.width, spec.depth, item.rotation);
        const worldPos = gridToWorldCenter(item.gx, item.gz, fp.w, fp.d);
        const yaw = -(item.rotation * Math.PI) / 180;
        const isBuildSelected =
          buildMode &&
          selectedBuildTarget?.kind === 'placed_item' &&
          selectedBuildTarget.uid === item.uid;
        const isHovered = hoveredUid === item.uid;
        const animateKey = `${item.gx}:${item.gz}:${item.rotation}`;

        const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHoveredUid(item.uid);
        };
        const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHoveredUid((prev) => (prev === item.uid ? null : prev));
        };

        const selectionHalo = isBuildSelected ? (
          <mesh position={[0, 0.05, 0]}>
            <boxGeometry args={[fp.w + 0.08, 0.08, fp.d + 0.08]} />
            <meshStandardMaterial color="#38bdf8" transparent opacity={0.48} />
          </mesh>
        ) : null;

        // 1. Stove Units (multi-unit capable)
        if (spec.role === 'stove') {
          const tier = spec.tier ?? 1;
          return (
            <AnimatedBuildGroup
              key={item.uid}
              position={[worldPos.x, 0, worldPos.z]}
              rotation={[0, yaw, 0]}
              animateKey={animateKey}
              buildMode={buildMode}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={(e) => {
                e.stopPropagation();
                if (buildMode) setSelectedBuildTarget({ kind: 'placed_item', uid: item.uid });
                else setActiveDrawer('upgrades');
              }}
            >
              <group scale={[0.62, 0.9, 0.85]}>
                <AssetSlot
                  id={spec.assetId as FacilityAssetId}
                  procedural={() => <ProceduralStove tier={tier} cooking={cookingFoodCount > 0} />}
                />
              </group>
              {selectionHalo}
              {!hideWorldHtml && isHovered && (
                <Html center position={[0, 2.4, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
                  <div className="rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: 'var(--gold)' }}>
                    🍳 {spec.name} ({spec.workSlots} slot)
                  </div>
                </Html>
              )}
            </AnimatedBuildGroup>
          );
        }

        // 2. Drink Bar Units (multi-unit capable)
        if (spec.role === 'drinkBar') {
          const tier = spec.tier ?? 1;
          return (
            <AnimatedBuildGroup
              key={item.uid}
              position={[worldPos.x, 0, worldPos.z]}
              rotation={[0, yaw, 0]}
              animateKey={animateKey}
              buildMode={buildMode}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={(e) => {
                e.stopPropagation();
                if (buildMode) setSelectedBuildTarget({ kind: 'placed_item', uid: item.uid });
                else setActiveDrawer('upgrades');
              }}
            >
              <group scale={[0.7, 0.9, 0.85]}>
                <AssetSlot
                  id={spec.assetId as FacilityAssetId}
                  procedural={() => <ProceduralDrinkBar tier={tier} mixing={mixingDrinkCount > 0} />}
                />
              </group>
              {selectionHalo}
              {!hideWorldHtml && isHovered && (
                <Html center position={[0, 2.2, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
                  <div className="rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: 'var(--ceramic)' }}>
                    🍹 {spec.name} ({spec.workSlots} slot)
                  </div>
                </Html>
              )}
            </AnimatedBuildGroup>
          );
        }

        // 3. Fridges (multi-unit cumulative storage)
        if (spec.role === 'fridge') {
          return (
            <AnimatedBuildGroup
              key={item.uid}
              position={[worldPos.x, 0, worldPos.z]}
              rotation={[0, yaw, 0]}
              animateKey={animateKey}
              buildMode={buildMode}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={(e) => {
                e.stopPropagation();
                if (buildMode) setSelectedBuildTarget({ kind: 'placed_item', uid: item.uid });
                else setActiveDrawer('fridge');
              }}
            >
              <group scale={[spec.width === 2 ? 0.96 : 0.68, 0.9, 0.78]}>
                <AssetSlot
                  id={spec.assetId as FacilityAssetId}
                  procedural={() => (
                    <ProceduralFridge capacityKg={spec.capacityKg ?? 60} alertRed={alertRed} />
                  )}
                />
              </group>
              {selectionHalo}
              {!hideWorldHtml && (isHovered || alertRed) && (
                <Html center position={[0, 2.35, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
                  {isHovered ? (
                    <div className="rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: alertRed ? 'var(--wax)' : 'var(--ceramic)' }}>
                      🧊 {fridgeUsed}/{restaurant.fridgeCapacity} kg
                    </div>
                  ) : (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#c23b2b] border-2 border-white text-xs font-extrabold text-white shadow-lg animate-bounce">
                      !
                    </div>
                  )}
                </Html>
              )}
            </AnimatedBuildGroup>
          );
        }

        // 4. Shipping Bin
        if (spec.role === 'shippingBin') {
          return (
            <AnimatedBuildGroup
              key={item.uid}
              position={[worldPos.x, 0, worldPos.z]}
              rotation={[0, yaw, 0]}
              animateKey={animateKey}
              buildMode={buildMode}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={(e) => {
                e.stopPropagation();
                if (buildMode) {
                  setSelectedBuildTarget({ kind: 'placed_item', uid: item.uid });
                } else if (!visitingOwner && cookableBinItems.length > 0) {
                  void dispatchRestaurantAction({ type: 'transfer_from_garden' });
                } else {
                  setActiveDrawer('fridge');
                }
              }}
            >
              <group scale={[0.85, 0.9, 0.85]}>
                <AssetSlot
                  id="shipping_bin"
                  procedural={() => (
                    <ProceduralShippingBin hasCookableItems={cookableBinItems.length > 0} />
                  )}
                />
              </group>
              {selectionHalo}
              {!hideWorldHtml && (isHovered || cookableBinItems.length > 0) && (
                <Html center position={[0, 1.35, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
                  {isHovered ? (
                    <div className="rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: 'var(--herb)' }}>
                      🌱 Bin Vườn ({cookableBinItems.length} lô)
                    </div>
                  ) : (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2e7d52] border-2 border-white text-[11px] font-extrabold text-white shadow-lg animate-bounce">
                      🌱
                    </div>
                  )}
                </Html>
              )}
            </AnimatedBuildGroup>
          );
        }

        // 5. Pass Counter
        if (spec.role === 'passCounter') {
          return (
            <AnimatedBuildGroup
              key={item.uid}
              position={[worldPos.x, 0, worldPos.z]}
              rotation={[0, yaw, 0]}
              animateKey={animateKey}
              buildMode={buildMode}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={(e) => {
                if (buildMode) {
                  e.stopPropagation();
                  setSelectedBuildTarget({ kind: 'placed_item', uid: item.uid });
                }
              }}
            >
              <AssetSlot
                id={spec.assetId as FacilityAssetId}
                procedural={() => (
                  <ProceduralPassCounter brass={item.assetId === 'pass_counter_brass'} />
                )}
              />
              {selectionHalo}
            </AnimatedBuildGroup>
          );
        }

        // 6. Cash Register / POS
        if (spec.role === 'register') {
          return (
            <AnimatedBuildGroup
              key={item.uid}
              position={[worldPos.x, 0, worldPos.z]}
              rotation={[0, yaw, 0]}
              animateKey={animateKey}
              buildMode={buildMode}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={(e) => {
                e.stopPropagation();
                if (buildMode) setSelectedBuildTarget({ kind: 'placed_item', uid: item.uid });
                else setActiveDrawer('roi');
              }}
            >
              <AssetSlot
                id={spec.assetId as FacilityAssetId}
                procedural={() => (
                  <ProceduralRegisterDesk brass={item.assetId === 'register_pos_brass'} />
                )}
              />
              {selectionHalo}
              {!hideWorldHtml && isHovered && (
                <Html center position={[0, 1.65, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
                  <div className="rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: 'var(--gold)' }}>
                    📒 {spec.name} & ROI
                  </div>
                </Html>
              )}
            </AnimatedBuildGroup>
          );
        }

        // 7. Dining Table + Chairs Sets (wood / marble / booth)
        if (spec.role === 'diningTable') {
          const tblNum = item.tableNumber ?? 1;
          const tbl = restaurant.tables.find((t) => t.index === tblNum);
          const activeOrder = tbl?.activeOrderId ? orderById.get(tbl.activeOrderId) : undefined;
          const dishSpec = activeOrder ? getDishVisualSpec(activeOrder.dishId) : null;
          const isTableSel = isBuildSelected || selectedTableIndex === tblNum;
          const showStatus = !hideWorldHtml && tbl && (tbl.status !== 'empty' || isTableSel || isHovered);
          const custType = tbl ? (tbl.customerType ?? resolveCustomerType(tbl.customerName)) : 'regular';
          const custIcon = custType === 'critic' ? '🎩' : custType === 'tourist' ? '🧳' : '';
          const tableVariant =
            item.assetId === 'table_marble_cafe'
              ? 'marble'
              : item.assetId === 'table_izakaya_booth'
                ? 'booth'
                : 'wood';

          return (
            <AnimatedBuildGroup
              key={item.uid}
              position={[worldPos.x, 0, worldPos.z]}
              rotation={[0, yaw, 0]}
              animateKey={animateKey}
              buildMode={buildMode}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={(e) => {
                e.stopPropagation();
                if (buildMode) setSelectedBuildTarget({ kind: 'placed_item', uid: item.uid });
                else setSelectedTableIndex(isTableSel ? null : tblNum);
              }}
            >
              <group scale={[0.72, 0.92, 0.72]}>
                <AssetSlot
                  id={spec.assetId as FacilityAssetId}
                  procedural={() => (
                    <ProceduralDiningTable
                      hasFlower={hasFlowerDecor}
                      highlighted={isTableSel}
                      variant={tableVariant}
                    />
                  )}
                />
                {tbl?.status === 'eating' && dishSpec && (
                  <AssetSlot
                    id={dishSpec.archetype}
                    position={[0, 0.77, 0.08]}
                    procedural={() => <ProceduralDishMesh spec={dishSpec} />}
                  />
                )}
              </group>
              {selectionHalo}
              {showStatus && (
                <Html center position={[0, 1.78, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
                  {tbl.status === 'waiting_order' ? (
                    <div
                      className={`rounded-lg bg-[#25160e]/90 border px-1.5 py-0.5 text-[9px] text-amber-50 shadow whitespace-nowrap min-w-[54px] ${
                        activeOrder?.priority ? 'border-amber-300' : 'border-amber-400/60'
                      }`}
                    >
                      {(isHovered || isTableSel || custIcon || activeOrder?.priority) && (
                        <div className="font-bold text-amber-200 mb-0.5 flex items-center justify-between gap-1">
                          <span>
                            {custIcon ? `${custIcon} ` : ''}#{tbl.index}
                            {(isHovered || isTableSel) && activeOrder ? ` · ${activeOrder.dishName}` : ''}
                          </span>
                          {activeOrder?.priority && <span className="text-amber-300">⚡</span>}
                        </div>
                      )}
                      <div className="h-1.5 w-full rounded-full bg-black/45 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            tbl.patiencePct < 35
                              ? 'bg-red-500'
                              : tbl.patiencePct < 65
                                ? 'bg-amber-400'
                                : 'bg-emerald-400'
                          }`}
                          style={{ width: `${Math.max(0, Math.min(100, tbl.patiencePct))}%` }}
                        />
                      </div>
                    </div>
                  ) : tbl.status === 'eating' ? (
                    <div className="rounded-lg bg-[#25160e]/90 border border-emerald-400/60 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300 shadow whitespace-nowrap">
                      🍽️ {tbl.eatRemainingSec.toFixed(0)}s
                    </div>
                  ) : (
                    <div className="rounded-lg bg-[#25160e]/90 border border-amber-400/50 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 shadow whitespace-nowrap">
                      Bàn #{tbl.index} · Trống
                    </div>
                  )}
                </Html>
              )}
            </AnimatedBuildGroup>
          );
        }

        // 8. Partitions & Decor items
        const decorAssetId = spec.assetId as DecorAssetId;
        return (
          <AnimatedBuildGroup
            key={item.uid}
            position={[worldPos.x, 0, worldPos.z]}
            rotation={[0, yaw, 0]}
            animateKey={animateKey}
            buildMode={buildMode}
            onClick={(e) => {
              if (!buildMode) return;
              e.stopPropagation();
              setSelectedBuildTarget({ kind: 'placed_item', uid: item.uid });
            }}
          >
            <AssetSlot
              id={decorAssetId}
              procedural={() => <ProceduralDecorMesh assetId={decorAssetId} />}
            />
            {selectionHalo}
          </AnimatedBuildGroup>
        );
      })}
    </group>
  );
}
