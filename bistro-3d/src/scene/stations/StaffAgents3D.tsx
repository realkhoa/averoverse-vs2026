import { Html, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import {
  computeStaffWorkSpeed,
  getRestaurantState,
  RESTAURANT_DISHES,
  type RestaurantStaffMember,
} from '@averoverse-restaurant';
import {
  BistroAgentSimulator,
  gridToWorldCenter,
  normalizeBistroLayout,
  type AgentVisualState,
  type SimOrderInput,
  type SimStaffMemberInput,
} from '@averoverse-spatial';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { AssetSlot } from '../../assets/AssetSlot';
import type { CustomerAssetId, StaffAssetId } from '../../assets/assetManifest';
import { getDishVisualSpec } from '../../assets/dishGroups';
import {
  ProceduralCustomerAvatar,
  ProceduralDishMesh,
  ProceduralStaffAvatar,
} from '../../assets/proceduralModels';
import { useBistroStore } from '../../store/useBistroStore';

/**
 * @file bistro-3d/src/scene/stations/StaffAgents3D.tsx
 * @brief Runs shared A* BistroAgentSimulator at 60fps so Chefs walk Fridge->Stove/Bar->PassCounter
 *        and Waiters walk PassCounter->Table around colliders, synced with 2D & Server simulation.
 */

function StaffAgentActor({
  member,
  simRef,
  activeDishId,
  orderMode,
  progress01,
  hideWorldHtml,
  showDebugPaths,
}: {
  member: RestaurantStaffMember;
  simRef: React.MutableRefObject<BistroAgentSimulator | null>;
  activeDishId: string | null;
  orderMode: 'cook' | 'mix' | 'carry' | 'idle';
  progress01: number;
  hideWorldHtml: boolean;
  showDebugPaths: boolean;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const currentYaw = useRef(0);
  const [debugPathPoints, setDebugPathPoints] = useState<[number, number, number][]>([]);

  useFrame(({ clock }, delta) => {
    const grp = groupRef.current;
    const sim = simRef.current;
    if (!grp || !sim) return;

    const agent = sim.getAgents().find((a) => a.id === `staff:${member.id}`);
    if (!agent) return;

    const t = clock.getElapsedTime();
    let bobY = 0;
    if (agent.state === 'COOKING' || agent.state === 'SERVING') {
      bobY = Math.abs(Math.sin(t * 9)) * 0.06;
    } else if (agent.path.length > 1) {
      bobY = Math.abs(Math.sin(agent.bobPhase)) * 0.06;
    } else {
      bobY = Math.sin(t * 2.5) * 0.02;
    }

    grp.position.lerp(new THREE.Vector3(agent.x, bobY, agent.z), Math.min(1, delta * 14));

    let diff = agent.facingRad - currentYaw.current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    currentYaw.current += diff * Math.min(1, delta * 12);
    grp.rotation.y = currentYaw.current;

    if (showDebugPaths && agent.path.length > 1) {
      const pts: [number, number, number][] = [[agent.x, 0.08, agent.z]];
      for (let i = agent.pathCursor; i < agent.path.length; i++) {
        const w = gridToWorldCenter(agent.path[i].gx, agent.path[i].gz);
        pts.push([w.x, 0.08, w.z]);
      }
      if (pts.length >= 2) {
        setDebugPathPoints(pts);
      }
    } else if (debugPathPoints.length > 0) {
      setDebugPathPoints([]);
    }
  });

  const dishSpec = activeDishId ? getDishVisualSpec(activeDishId) : null;
  const assetId = (member.templateId || (member.role === 'chef' ? 'chef_n_minh' : 'waiter_n_an')) as StaffAssetId;

  return (
    <>
      {showDebugPaths && debugPathPoints.length >= 2 && (
        <Line
          points={debugPathPoints}
          color={member.role === 'chef' ? '#f97316' : '#38bdf8'}
          lineWidth={2}
          dashed
          dashSize={0.25}
          gapSize={0.15}
        />
      )}
      <group ref={groupRef}>
        <AssetSlot
          id={assetId}
          procedural={() => (
            <ProceduralStaffAvatar role={member.role} rarity={member.rarity} unpaid={member.unpaid} />
          )}
        />

        {/* Carried Serving Tray & Dish */}
        {orderMode === 'carry' && dishSpec && (
          <group position={[0, 0.86, 0.34]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.24, 0.22, 0.03, 12]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.5} roughness={0.25} />
            </mesh>
            <AssetSlot
              id={dishSpec.archetype}
              position={[0, 0.02, 0]}
              procedural={() => <ProceduralDishMesh spec={dishSpec} />}
            />
          </group>
        )}

        {/* Compact Cook Progress / Unpaid Pip */}
        {!hideWorldHtml && (orderMode === 'cook' || orderMode === 'mix' || member.unpaid) && (
          <Html center position={[0, 1.82, 0]} distanceFactor={14} zIndexRange={[10, 1]} style={{ pointerEvents: 'none' }}>
            <div className="rounded-lg bg-[#25160e]/90 border border-amber-400/50 px-1.5 py-0.5 text-[9px] text-amber-100 whitespace-nowrap shadow">
              {member.unpaid ? (
                <span className="text-red-300 font-bold">💤 0.5x</span>
              ) : (
                <div className="flex items-center gap-1 font-mono">
                  <span>{orderMode === 'mix' ? '🍹' : '🔥'}</span>
                  <div className="w-8 h-1.5 bg-black/50 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400"
                      style={{ width: `${Math.round(progress01 * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </Html>
        )}
      </group>
    </>
  );
}

interface CustomerDescriptor {
  id: string;
  label: string;
  tableNumber: number | null;
  state: AgentVisualState;
}

function resolveCustomerArchetype(name: string | null): CustomerAssetId {
  if (!name) return 'customer_regular';
  if (name.toLowerCase().includes('critic')) return 'customer_critic';
  if (name.toLowerCase().includes('tây')) return 'customer_tourist';
  return 'customer_regular';
}

function CustomerAgentActor({
  descriptor,
  simRef,
  showDebugPaths,
  onSelectTable,
}: {
  descriptor: CustomerDescriptor;
  simRef: React.MutableRefObject<BistroAgentSimulator | null>;
  showDebugPaths: boolean;
  onSelectTable: (tableNumber: number | null) => void;
}) {
  const groupRef = useRef<THREE.Group | null>(null);
  const targetVecRef = useRef(new THREE.Vector3());
  const currentYaw = useRef(Math.PI);
  const hasSnappedRef = useRef(false);
  const lastPathSig = useRef('');
  const [debugPathPoints, setDebugPathPoints] = useState<[number, number, number][]>([]);

  const isSeated = descriptor.state === 'SEATED';
  const isLeaving = descriptor.state === 'LEAVING';
  const archetype = resolveCustomerArchetype(descriptor.label);

  useFrame((_, delta) => {
    const grp = groupRef.current;
    const sim = simRef.current;
    if (!grp || !sim) return;

    const agent = sim.getAgents().find((a) => a.id === descriptor.id);
    if (!agent) return;

    const seatedNow = agent.state === 'SEATED' && Boolean(agent.seatWorldPos);
    const targetX = seatedNow && agent.seatWorldPos ? agent.seatWorldPos.x : agent.x;
    const targetZ = seatedNow && agent.seatWorldPos ? agent.seatWorldPos.z : agent.z;
    const targetY =
      !seatedNow && agent.path.length > 1 ? Math.abs(Math.sin(agent.bobPhase)) * 0.065 : 0;
    const targetYaw =
      seatedNow && agent.seatFacingRad !== undefined ? agent.seatFacingRad : agent.facingRad;

    if (!hasSnappedRef.current) {
      hasSnappedRef.current = true;
      grp.position.set(targetX, targetY, targetZ);
      currentYaw.current = targetYaw;
      grp.rotation.y = targetYaw;
    } else {
      targetVecRef.current.set(targetX, targetY, targetZ);
      grp.position.lerp(targetVecRef.current, Math.min(1, delta * 14));

      let diff = targetYaw - currentYaw.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      currentYaw.current += diff * Math.min(1, delta * 12);
      grp.rotation.y = currentYaw.current;
    }

    if (showDebugPaths && agent.path.length > 1 && !seatedNow) {
      const sig = `${agent.state}:${agent.pathCursor}:${agent.path.length}`;
      if (sig !== lastPathSig.current) {
        lastPathSig.current = sig;
        const pts: [number, number, number][] = [[agent.x, 0.08, agent.z]];
        for (let i = agent.pathCursor; i < agent.path.length; i++) {
          const w = gridToWorldCenter(agent.path[i].gx, agent.path[i].gz);
          pts.push([w.x, 0.08, w.z]);
        }
        setDebugPathPoints(pts.length >= 2 ? pts : []);
      }
    } else if (lastPathSig.current !== '') {
      lastPathSig.current = '';
      setDebugPathPoints([]);
    }
  });

  return (
    <>
      {showDebugPaths && debugPathPoints.length >= 2 && (
        <Line
          points={debugPathPoints}
          color={isLeaving ? '#f43f5e' : '#22c55e'}
          lineWidth={2}
          dashed
          dashSize={0.22}
          gapSize={0.14}
        />
      )}
      <group
        ref={groupRef}
        scale={isSeated ? [0.76, 0.92, 0.76] : [0.88, 0.92, 0.88]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectTable(descriptor.tableNumber);
        }}
      >
        <AssetSlot
          id={archetype}
          procedural={() => <ProceduralCustomerAvatar archetype={archetype} seated={isSeated} />}
        />
      </group>
    </>
  );
}

export function StaffAgents3D() {
  const activeGarden = useBistroStore((s) => s.visitingState ?? s.gardenState);
  const cozyMode = useBistroStore((s) => s.cozyMode);
  const activeDrawer = useBistroStore((s) => s.activeDrawer);
  const authModalOpen = useBistroStore((s) => s.authModalOpen);
  const buildMode = useBistroStore((s) => s.buildMode);
  const draftLayout = useBistroStore((s) => s.draftLayout);
  const showDebugPaths = useBistroStore((s) => s.showDebugPaths);
  const setActiveDrawer = useBistroStore((s) => s.setActiveDrawer);
  const selectedTableIndex = useBistroStore((s) => s.selectedTableIndex);
  const setSelectedTableIndex = useBistroStore((s) => s.setSelectedTableIndex);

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

  const simRef = useRef<BistroAgentSimulator | null>(null);
  if (!simRef.current) {
    simRef.current = new BistroAgentSimulator(activeLayout);
  }

  useEffect(() => {
    simRef.current?.setLayout(activeLayout);
  }, [activeLayout]);

  const latestSimInputsRef = useRef<{
    staffInputs: SimStaffMemberInput[];
    orderInputs: SimOrderInput[];
  }>({ staffInputs: [], orderInputs: [] });

  const [customerDescriptors, setCustomerDescriptors] = useState<CustomerDescriptor[]>([]);
  const lastCustomerSigRef = useRef('');

  const assignedStaff = useMemo(
    () => restaurant.staffRoster.filter((s) => s.assigned),
    [restaurant.staffRoster],
  );

  useEffect(() => {
    const staffInputs: SimStaffMemberInput[] = assignedStaff.map((s) => ({
      id: s.id,
      name: s.name,
      role: s.role === 'chef' ? 'CHEF' : 'WAITER',
      workSpeed: computeStaffWorkSpeed(s),
    }));

    const orderInputs: SimOrderInput[] = restaurant.orders.map((o) => {
      const dish = RESTAURANT_DISHES[o.dishId];
      return {
        id: o.id,
        customerName:
          restaurant.tables.find((t) => t.id === o.tableId)?.customerName ?? `Khách #${o.tableIndex}`,
        dishId: o.dishId,
        dishName: o.dishName,
        station: dish?.itemKind === 'drink' ? 'drinkBar' : 'stove',
        tableNumber: o.tableIndex,
        status:
          o.status === 'queued'
            ? 'WAITING_COOK'
            : o.status === 'cooking'
              ? 'COOKING'
              : o.status === 'eating'
                ? 'EATING'
                : 'READY_TO_SERVE',
        assignedStaffId: o.status === 'cooking' ? o.chefId : o.waiterId,
        cookProgressSec: o.cookProgressSec,
        cookDurationSec: o.cookDurationSec,
        serveProgressSec: o.serveProgressSec,
        serveDurationSec: o.serveDurationSec ?? 2.8,
      };
    });

    latestSimInputsRef.current = { staffInputs, orderInputs };
  }, [assignedStaff, restaurant.orders, restaurant.tables]);

  useFrame((_, delta) => {
    const sim = simRef.current;
    if (!sim) return;
    const { staffInputs, orderInputs } = latestSimInputsRef.current;
    sim.step(delta, staffInputs, orderInputs);

    const custAgents = sim.getAgents().filter((a) => a.kind === 'CUSTOMER');
    const sig = custAgents
      .map((c) => `${c.id}:${c.state === 'SEATED' ? 1 : 0}:${c.state === 'LEAVING' ? 1 : 0}:${c.tableNumber ?? 0}`)
      .join('|');
    if (sig !== lastCustomerSigRef.current) {
      lastCustomerSigRef.current = sig;
      setCustomerDescriptors(
        custAgents.map((c) => ({
          id: c.id,
          label: c.label,
          tableNumber: c.tableNumber,
          state: c.state,
        })),
      );
    }
  });

  const orderById = useMemo(
    () => new Map(restaurant.orders.map((o) => [o.id, o])),
    [restaurant.orders],
  );

  return (
    <group>
      <group
        onClick={(e) => {
          if (buildMode) return;
          e.stopPropagation();
          setActiveDrawer('gacha');
        }}
      >
        {assignedStaff.map((member) => {
          const ord = member.busyOrderId ? orderById.get(member.busyOrderId) : undefined;
          let orderMode: 'cook' | 'mix' | 'carry' | 'idle' = 'idle';
          let progress01 = 0;
          if (ord) {
            const dish = RESTAURANT_DISHES[ord.dishId];
            if (member.role === 'chef' && ord.status === 'cooking') {
              orderMode = dish?.itemKind === 'drink' ? 'mix' : 'cook';
              progress01 = ord.cookDurationSec > 0 ? Math.min(1, ord.cookProgressSec / ord.cookDurationSec) : 0;
            } else if (member.role === 'waiter' && ord.status === 'serving') {
              orderMode = 'carry';
              const dur = ord.serveDurationSec ?? 2.8;
              progress01 = dur > 0 ? Math.min(1, ord.serveProgressSec / dur) : 0;
            }
          }
          return (
            <StaffAgentActor
              key={member.id}
              member={member}
              simRef={simRef}
              activeDishId={ord?.dishId ?? null}
              orderMode={orderMode}
              progress01={progress01}
              hideWorldHtml={hideWorldHtml}
              showDebugPaths={showDebugPaths}
            />
          );
        })}
      </group>

      {customerDescriptors.map((cust) => (
        <CustomerAgentActor
          key={cust.id}
          descriptor={cust}
          simRef={simRef}
          showDebugPaths={showDebugPaths}
          onSelectTable={(tblNum) => {
            if (buildMode || tblNum == null) return;
            setSelectedTableIndex(selectedTableIndex === tblNum ? null : tblNum);
          }}
        />
      ))}
    </group>
  );
}
