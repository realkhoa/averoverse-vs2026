import { Html } from '@react-three/drei';
import { computeRestaurantRoiDashboard, getRestaurantState } from '@averoverse-restaurant';
import { SURFACE_BY_ID, normalizeBistroLayout } from '@averoverse-spatial';
import { useMemo, useState } from 'react';
import { AssetSlot } from '../assets/AssetSlot';
import { useBistroStore } from '../store/useBistroStore';
import { BISTRO_BOUNDS, STATION_ANCHORS } from './bistroLayout';

/**
 * @file bistro-3d/src/scene/BistroEnvironment.tsx
 * @brief Cutaway Isometric Cozy Bistro architectural shell, dynamic surface skins, entrance OPEN/CLOSED sign & wall boards.
 */

type EnvHoverKind = 'menu' | 'review' | 'staff' | null;

export function BistroEnvironment({ isRushHour }: { isRushHour: boolean }) {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const marketByItem = useBistroStore((s) => s.marketByItem);
  const setActiveDrawer = useBistroStore((s) => s.setActiveDrawer);
  const cozyMode = useBistroStore((s) => s.cozyMode);
  const activeDrawer = useBistroStore((s) => s.activeDrawer);
  const authModalOpen = useBistroStore((s) => s.authModalOpen);
  const buildMode = useBistroStore((s) => s.buildMode);
  const draftLayout = useBistroStore((s) => s.draftLayout);
  const [hovered, setHovered] = useState<EnvHoverKind>(null);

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

  const diningSurf = SURFACE_BY_ID[activeLayout.surfaces.diningFloor];
  const kitchenSurf = SURFACE_BY_ID[activeLayout.surfaces.kitchenTile];
  const wallSurf = SURFACE_BY_ID[activeLayout.surfaces.wallStyle];
  const isOpen = restaurant.operatingStatus !== 'CLOSED';

  const lossCount = useMemo(() => {
    const prices: Record<string, number> = {};
    for (const [id, snap] of Object.entries(marketByItem)) {
      prices[id] = snap.buyPriceVnd;
    }
    return computeRestaurantRoiDashboard(restaurant, prices).lossMenuDishes.length;
  }, [restaurant, marketByItem]);

  return (
    <group>
      {/* Exterior Patio / Grass Base */}
      <mesh position={[0, -0.22, 0]} receiveShadow>
        <boxGeometry args={[BISTRO_BOUNDS.width + 2.4, 0.32, BISTRO_BOUNDS.depth + 2.4]} />
        <meshStandardMaterial color="#365314" roughness={0.95} />
      </mesh>

      {/* Main Dining Floor (Dynamic Surface Skin) */}
      <mesh position={[0, -0.04, 0]} receiveShadow>
        <boxGeometry args={[BISTRO_BOUNDS.width, 0.08, BISTRO_BOUNDS.depth]} />
        <meshStandardMaterial color={diningSurf?.primaryHex ?? '#8c5832'} roughness={0.8} />
      </mesh>

      {/* Kitchen Zone Floor Strip (gx 0..5, gz 0..6 -> x[-7..-1], z[-5.5..1.5]) */}
      <mesh position={[-4.0, 0.005, -2.0]} receiveShadow>
        <boxGeometry args={[6.0, 0.02, 7.0]} />
        <meshStandardMaterial color={kitchenSurf?.primaryHex ?? '#31363f'} roughness={0.65} />
      </mesh>

      {/* Back Wall (-Z) */}
      <mesh position={[0, BISTRO_BOUNDS.wallHeight / 2, -BISTRO_BOUNDS.halfD]} castShadow receiveShadow>
        <boxGeometry args={[BISTRO_BOUNDS.width, BISTRO_BOUNDS.wallHeight, 0.24]} />
        <meshStandardMaterial color={wallSurf?.primaryHex ?? '#fef3c7'} roughness={0.85} />
      </mesh>
      {/* Left Wall (-X) */}
      <mesh position={[-BISTRO_BOUNDS.halfW, BISTRO_BOUNDS.wallHeight / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.24, BISTRO_BOUNDS.wallHeight, BISTRO_BOUNDS.depth]} />
        <meshStandardMaterial color={wallSurf?.primaryHex ?? '#fde68a'} roughness={0.85} />
      </mesh>

      {/* Warm Wainscoting Trim */}
      <mesh position={[0, 0.55, -BISTRO_BOUNDS.halfD + 0.13]} receiveShadow>
        <boxGeometry args={[BISTRO_BOUNDS.width - 0.2, 1.1, 0.04]} />
        <meshStandardMaterial color={wallSurf?.secondaryHex ?? '#92400e'} roughness={0.75} />
      </mesh>
      <mesh position={[-BISTRO_BOUNDS.halfW + 0.13, 0.55, 0]} receiveShadow>
        <boxGeometry args={[0.04, 1.1, BISTRO_BOUNDS.depth - 0.2]} />
        <meshStandardMaterial color={wallSurf?.secondaryHex ?? '#92400e'} roughness={0.75} />
      </mesh>

      {/* Cozy Entrance Mat & Diegetic OPEN / CLOSED Board */}
      <mesh position={STATION_ANCHORS.entranceMat} receiveShadow>
        <boxGeometry args={[1.8, 0.03, 1.1]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.9} />
      </mesh>
      <group position={[STATION_ANCHORS.entranceMat[0], 0.35, STATION_ANCHORS.entranceMat[2] + 0.72]}>
        <mesh position={[-0.42, 0, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.7, 6]} />
          <meshStandardMaterial color="#78350f" />
        </mesh>
        <mesh position={[0.42, 0, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.7, 6]} />
          <meshStandardMaterial color="#78350f" />
        </mesh>
        <mesh position={[0, 0.15, 0]} castShadow>
          <boxGeometry args={[1.05, 0.42, 0.08]} />
          <meshStandardMaterial
            color={isOpen ? '#14532d' : '#7f1d1d'}
            emissive={isOpen ? '#22c55e' : '#ef4444'}
            emissiveIntensity={0.45}
          />
        </mesh>
        {!hideWorldHtml && (
          <Html center position={[0, 0.42, 0]} distanceFactor={15} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
            <div
              className="rounded-lg px-2 py-0.5 font-display text-[9px] font-extrabold tracking-wider text-white shadow border whitespace-nowrap"
              style={{
                background: isOpen ? '#15803d' : '#b91c1c',
                borderColor: 'rgba(255,255,255,0.45)',
              }}
            >
              {isOpen ? '🟢 OPEN' : '🔴 CLOSED'}
            </div>
          </Html>
        )}
      </group>

      {/* Hanging Pendant Lamps */}
      {[-2.2, 0.8, 3.8].map((lx, idx) => (
        <group key={idx} position={[lx, 3.1, 1.2]}>
          <mesh position={[0, 0.25, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.5, 6]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
          <mesh castShadow>
            <coneGeometry args={[0.26, 0.22, 10]} />
            <meshStandardMaterial color="#f59e0b" metalness={0.3} roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.06, 0]}>
            <sphereGeometry args={[0.08, 8, 8]} />
            <meshStandardMaterial color="#fef08a" emissive="#facc15" emissiveIntensity={1.2} />
          </mesh>
        </group>
      ))}

      {/* Rush Hour Neon Sign on Back Wall */}
      {isRushHour && (
        <group position={[-2.0, 2.85, -BISTRO_BOUNDS.halfD + 0.18]}>
          <mesh>
            <boxGeometry args={[2.3, 0.48, 0.08]} />
            <meshStandardMaterial color="#7f1d1d" emissive="#ef4444" emissiveIntensity={1.2} />
          </mesh>
          {!hideWorldHtml && (
            <Html center position={[0, 0, 0.08]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
              <div className="px-2 py-0.5 rounded-lg bg-[#c23b2b] border border-amber-200/70 text-[10px] font-extrabold tracking-wider text-amber-50 shadow animate-pulse whitespace-nowrap">
                🔥 RUSH HOUR
              </div>
            </Html>
          )}
        </group>
      )}

      {/* Interactive Wall Menu Board -> Opens Menu Panel */}
      <group
        position={STATION_ANCHORS.menuBoard}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered('menu');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered((prev) => (prev === 'menu' ? null : prev));
        }}
        onClick={(e) => {
          e.stopPropagation();
          setActiveDrawer('menu');
        }}
      >
        <AssetSlot
          id="menu_board"
          procedural={() => (
            <group>
              <mesh castShadow>
                <boxGeometry args={[0.12, 1.25, 1.85]} />
                <meshStandardMaterial color="#78350f" roughness={0.7} />
              </mesh>
              <mesh position={[0.07, 0, 0]}>
                <boxGeometry args={[0.03, 1.08, 1.68]} />
                <meshStandardMaterial
                  color="#1e293b"
                  emissive={lossCount > 0 ? '#991b1b' : '#0f172a'}
                  emissiveIntensity={lossCount > 0 ? 0.55 : 0.2}
                />
              </mesh>
            </group>
          )}
        />
        {!hideWorldHtml && (hovered === 'menu' || lossCount > 0) && (
          <Html center position={[0.2, 0.82, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
            <div className="rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: lossCount > 0 ? 'var(--wax)' : 'var(--gold)' }}>
              {hovered === 'menu' ? `📜 Thực đơn (${restaurant.activeMenu.length})` : `⚠️ ${lossCount} món lỗ`}
            </div>
          </Html>
        )}
      </group>

      {/* Interactive Review Star Board -> Opens Social & Reviews */}
      <group
        position={STATION_ANCHORS.reviewBoard}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered('review');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered((prev) => (prev === 'review' ? null : prev));
        }}
        onClick={(e) => {
          e.stopPropagation();
          setActiveDrawer('social');
        }}
      >
        <AssetSlot
          id="review_board"
          procedural={() => (
            <group>
              <mesh castShadow>
                <boxGeometry args={[0.12, 1.05, 1.45]} />
                <meshStandardMaterial color="#78350f" roughness={0.7} />
              </mesh>
              <mesh position={[0.07, 0, 0]}>
                <boxGeometry args={[0.03, 0.88, 1.28]} />
                <meshStandardMaterial
                  color="#fef3c7"
                  emissive={restaurant.rating >= 4.5 ? '#facc15' : '#000000'}
                  emissiveIntensity={0.25}
                />
              </mesh>
            </group>
          )}
        />
        {!hideWorldHtml && hovered === 'review' && (
          <Html center position={[0.2, 0.72, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
            <div className="rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: 'var(--gold)' }}>
              ⭐ Sổ Khách ({restaurant.rating.toFixed(2)}★)
            </div>
          </Html>
        )}
      </group>

      {/* Interactive Recruitment / Staff Board -> Opens Staff & Gacha */}
      <group
        position={STATION_ANCHORS.staffBoard}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered('staff');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered((prev) => (prev === 'staff' ? null : prev));
        }}
        onClick={(e) => {
          e.stopPropagation();
          setActiveDrawer('gacha');
        }}
      >
        <AssetSlot
          id="staff_board"
          procedural={() => (
            <group>
              <mesh castShadow>
                <boxGeometry args={[1.65, 1.05, 0.12]} />
                <meshStandardMaterial color="#78350f" roughness={0.7} />
              </mesh>
              <mesh position={[0, 0, 0.07]}>
                <boxGeometry args={[1.48, 0.88, 0.03]} />
                <meshStandardMaterial color="#312e81" emissive="#4f46e5" emissiveIntensity={0.35} />
              </mesh>
            </group>
          )}
        />
        {!hideWorldHtml && hovered === 'staff' && (
          <Html center position={[0, 0.74, 0.15]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
            <div className="rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2" style={{ background: 'var(--hud-pill-bg)', color: 'var(--hud-pill-text)', borderColor: 'var(--wine)' }}>
              ✨ Tuyển dụng & Gacha ({restaurant.gachaTickets} vé)
            </div>
          </Html>
        )}
      </group>

      {/* Exterior Decorative Potted Bushes */}
      {[
        [-7.6, 0, 5.2],
        [7.6, 0, 5.2],
        [7.6, 0, -5.2],
      ].map((pos, idx) => (
        <group key={idx} position={pos as [number, number, number]}>
          <mesh position={[0, 0.25, 0]} castShadow>
            <cylinderGeometry args={[0.35, 0.26, 0.5, 8]} />
            <meshStandardMaterial color="#b45309" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.72, 0]} castShadow>
            <dodecahedronGeometry args={[0.45, 0]} />
            <meshStandardMaterial color="#15803d" roughness={0.85} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
