import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Grid, Sparkles, AlertTriangle } from 'lucide-react';
import {
  BISTRO_GRID_HEIGHT,
  BISTRO_GRID_WIDTH,
  BUILD_ASSET_BY_ID,
  BistroAgentSimulator,
  BistroLayoutState,
  ENTRANCE_TILE,
  SURFACE_BY_ID,
  computeBistroAmbience,
  evaluateRestaurantReadiness,
  getRotatedFootprint,
  gridToWorldCenter,
  normalizeBistroLayout,
  type BuildAssetRole,
  type SimOrderInput,
  type SimStaffMemberInput,
} from './bistroSpatialEngine';
import {
  RESTAURANT_DISHES,
  computeStaffWorkSpeed,
  type RestaurantState,
} from './restaurantEngine';

interface BistroFloorplan2DProps {
  restaurant: RestaurantState;
}

const TILE_PX = 40;
const CANVAS_W = BISTRO_GRID_WIDTH * TILE_PX;
const CANVAS_H = BISTRO_GRID_HEIGHT * TILE_PX;

const ROLE_COLORS: Record<BuildAssetRole, string> = {
  stove: '#ea580c',
  drinkBar: '#0ea5e9',
  fridge: '#38bdf8',
  shippingBin: '#84cc16',
  passCounter: '#f59e0b',
  register: '#a855f7',
  diningTable: '#92400e',
  wallPartition: '#78716c',
  decor: '#15803d',
};

const ROLE_LABELS: Record<BuildAssetRole, string> = {
  stove: 'BẾP',
  drinkBar: 'NƯỚC',
  fridge: 'TỦ LẠNH',
  shippingBin: 'VƯỜN',
  passCounter: 'RA MÓN',
  register: 'THU NGÂN',
  diningTable: 'BÀN',
  wallPartition: 'VÁCH',
  decor: 'DECOR',
};

function formatVnd(vnd: number): string {
  return `${Math.round(vnd).toLocaleString('en-US')} đ`;
}

/**
 * Read-Only 2D Live Simulator synced 1-1 with Bistro 3D's Unified layout, A* pathfinding, and Ambience.
 */
export const BistroFloorplan2D: React.FC<BistroFloorplan2DProps> = ({ restaurant }) => {
  const [showColliders, setShowColliders] = useState(false);
  const [showPaths, setShowPaths] = useState(true);

  const activeLayout = useMemo(
    () =>
      normalizeBistroLayout(restaurant.layout, {
        tableCount: restaurant.tableCount,
        stoveTier: restaurant.stoveTier,
        drinkBarTier: restaurant.drinkBarTier,
        fridgeCapacity: restaurant.fridgeCapacity,
      }),
    [
      restaurant.layout,
      restaurant.tableCount,
      restaurant.stoveTier,
      restaurant.drinkBarTier,
      restaurant.fridgeCapacity,
    ]
  );

  const readiness = useMemo(() => {
    let hasFood = false;
    let hasDrink = false;
    for (const id of restaurant.activeMenu) {
      const sp = RESTAURANT_DISHES[id];
      if (!sp) continue;
      if (sp.itemKind === 'drink') hasDrink = true;
      else hasFood = true;
    }
    return evaluateRestaurantReadiness(activeLayout, {
      activeMenuHasFood: hasFood,
      activeMenuHasDrink: hasDrink,
    });
  }, [activeLayout, restaurant.activeMenu]);

  const ambience = useMemo(
    () => computeBistroAmbience(activeLayout, undefined, readiness.validation.metrics),
    [activeLayout, readiness.validation.metrics]
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simulatorRef = useRef<BistroAgentSimulator | null>(null);
  const latestRestaurantRef = useRef(restaurant);
  latestRestaurantRef.current = restaurant;

  const latestOverlayRef = useRef({
    activeLayout,
    readiness,
    showColliders,
    showPaths,
  });
  latestOverlayRef.current = {
    activeLayout,
    readiness,
    showColliders,
    showPaths,
  };

  useEffect(() => {
    if (!simulatorRef.current) {
      simulatorRef.current = new BistroAgentSimulator(activeLayout);
    } else {
      simulatorRef.current.setLayout(activeLayout);
    }
  }, [activeLayout]);

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.1, Math.max(0.008, (now - lastTs) / 1000));
      lastTs = now;

      const sim = simulatorRef.current;
      const canvas = canvasRef.current;
      const rest = latestRestaurantRef.current;
      const ov = latestOverlayRef.current;

      if (sim && canvas) {
        const staffInputs: SimStaffMemberInput[] = rest.staffRoster
          .filter((s) => s.assigned)
          .map((s) => ({
            id: s.id,
            name: s.name,
            role: s.role === 'chef' ? 'CHEF' : 'WAITER',
            workSpeed: computeStaffWorkSpeed(s),
            avatarEmoji: s.avatar,
          }));

        const orderInputs: SimOrderInput[] = rest.orders.map((o) => {
          const dish = RESTAURANT_DISHES[o.dishId];
          return {
            id: o.id,
            customerName:
              rest.tables.find((t) => t.id === o.tableId)?.customerName ?? `Khách #${o.tableIndex}`,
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

        sim.step(dt, staffInputs, orderInputs);
        renderReadOnlyCanvas(canvas.getContext('2d'), sim, rest, ov);
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const isOpen = restaurant.operatingStatus !== 'CLOSED' && readiness.canOpen;

  return (
    <div className="space-y-2">
      {/* Compact Telemetry & Debug Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-200/40 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className={`badge badge-sm font-mono font-bold ${isOpen ? 'badge-success' : 'badge-error'}`}>
            {isOpen ? '🟢 OPEN' : '🔴 CLOSED'}
          </span>
          <span className="badge badge-sm badge-warning gap-1 font-mono">
            <Sparkles className="h-3 w-3" />
            Ambience {ambience.score}/100 ({ambience.tierName})
          </span>
          <span className="badge badge-sm badge-ghost font-mono">
            Tip +{ambience.tipBonusPct}% · Bảo trì {formatVnd(ambience.upkeepPerCycleVnd)}/c
          </span>
          <span className="badge badge-sm badge-info font-mono">
            {readiness.capacities.stoveCount} Bếp ({readiness.capacities.stoveSlots} slot) ·{' '}
            {readiness.capacities.fridgeCapacityKg}kg Kho · {readiness.capacities.tableCount} Bàn
          </span>
          {ambience.smokePenaltyPoints > 0 && (
            <span className="badge badge-sm badge-error gap-1 font-mono">
              <AlertTriangle className="h-3 w-3" /> Ám mùi -{ambience.smokePenaltyPoints}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowColliders((v) => !v)}
            className={`btn btn-xs h-6 min-h-0 gap-1 ${showColliders ? 'btn-accent' : 'btn-outline'}`}
          >
            <Grid className="h-3 w-3" />
            Collider
          </button>
          <button
            type="button"
            onClick={() => setShowPaths((v) => !v)}
            className={`btn btn-xs h-6 min-h-0 gap-1 ${showPaths ? 'btn-info' : 'btn-outline'}`}
          >
            <Eye className="h-3 w-3" />
            A* Path
          </button>
        </div>
      </div>

      {/* Live 14x11 Read-Only Simulation Canvas */}
      <div className="rounded-sm border border-base-300 bg-base-300/40 p-2 flex flex-col items-center">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full max-w-[640px] rounded-sm border border-base-300 shadow-inner"
          style={{ aspectRatio: `${BISTRO_GRID_WIDTH} / ${BISTRO_GRID_HEIGHT}` }}
        />
        <div className="mt-1 flex flex-wrap items-center justify-between w-full max-w-[640px] text-[10px] opacity-75 px-1">
          <span>Mô phỏng 2D đồng bộ trực tiếp với bố cục & xây dựng từ Bistro 3D</span>
          <span className="font-mono">
            Tủ→Bếp: {readiness.validation.metrics.fridgeToStoveTiles}m · Bếp→Pass:{' '}
            {readiness.validation.metrics.stoveToPassTiles}m · Pass→Bàn: ~
            {readiness.validation.metrics.avgPassToTableTiles}m ({readiness.validation.metrics.flowRating})
          </span>
        </div>
      </div>
    </div>
  );
};

function renderReadOnlyCanvas(
  ctx: CanvasRenderingContext2D | null,
  sim: BistroAgentSimulator,
  rest: RestaurantState,
  ov: {
    activeLayout: BistroLayoutState;
    readiness: ReturnType<typeof evaluateRestaurantReadiness>;
    showColliders: boolean;
    showPaths: boolean;
  }
) {
  if (!ctx) return;
  const { activeLayout, readiness, showColliders, showPaths } = ov;
  const grid = readiness.validation.grid;

  const diningSurf = SURFACE_BY_ID[activeLayout.surfaces.diningFloor];
  const kitchenSurf = SURFACE_BY_ID[activeLayout.surfaces.kitchenTile];
  const wallSurf = SURFACE_BY_ID[activeLayout.surfaces.wallStyle];

  for (let gz = 0; gz < BISTRO_GRID_HEIGHT; gz++) {
    for (let gx = 0; gx < BISTRO_GRID_WIDTH; gx++) {
      const isKitchenZone = gx <= 5 && gz <= 6;
      const surf = isKitchenZone ? kitchenSurf : diningSurf;
      const isAlt = (gx + gz) % 2 === 0;
      ctx.fillStyle = isAlt ? (surf?.primaryHex ?? '#5a4230') : (surf?.secondaryHex ?? '#4a3626');
      ctx.fillRect(gx * TILE_PX, gz * TILE_PX, TILE_PX, TILE_PX);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.strokeRect(gx * TILE_PX, gz * TILE_PX, TILE_PX, TILE_PX);

      if (showColliders) {
        const c = grid.cells[gz][gx];
        if (c === 'SOLID') {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
          ctx.fillRect(gx * TILE_PX + 2, gz * TILE_PX + 2, TILE_PX - 4, TILE_PX - 4);
        } else if (c === 'INTERACT') {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
          ctx.fillRect(gx * TILE_PX + 2, gz * TILE_PX + 2, TILE_PX - 4, TILE_PX - 4);
        }
      }
    }
  }

  ctx.strokeStyle = wallSurf?.primaryHex ?? '#d4be98';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, CANVAS_W - 4, CANVAS_H - 4);

  // Entrance marker
  ctx.fillStyle = '#10b981';
  ctx.fillRect(ENTRANCE_TILE.gx * TILE_PX + 4, (ENTRANCE_TILE.gz + 1) * TILE_PX - 7, TILE_PX - 8, 6);
  ctx.fillStyle = '#ecfdf5';
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('CỬA VÀO', (ENTRANCE_TILE.gx + 0.5) * TILE_PX, (ENTRANCE_TILE.gz + 0.72) * TILE_PX);

  // 1. Walkable items (ceiling / wall / rug)
  for (const item of activeLayout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || !spec.walkable) continue;
    const { w, d } = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    const x = item.gx * TILE_PX + 3;
    const y = item.gz * TILE_PX + 3;
    ctx.fillStyle = 'rgba(251, 191, 36, 0.26)';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, w * TILE_PX - 6, d * TILE_PX - 6);
    ctx.strokeRect(x, y, w * TILE_PX - 6, d * TILE_PX - 6);
  }

  // 2. Solid Equipment, Partitions & Decor
  for (const item of activeLayout.items) {
    const spec = BUILD_ASSET_BY_ID[item.assetId];
    if (!spec || spec.walkable) continue;
    if (spec.role === 'diningTable') {
      const tblNum = item.tableNumber ?? 1;
      const tblState = rest.tables.find((t) => t.index === tblNum);
      const cx = (item.gx + 0.5) * TILE_PX;
      const cy = (item.gz + 0.5) * TILE_PX;
      ctx.beginPath();
      ctx.arc(cx, cy, TILE_PX * 0.34, 0, Math.PI * 2);
      ctx.fillStyle =
        tblState?.status === 'eating'
          ? '#22c55e'
          : tblState?.status === 'waiting_order'
            ? '#eab308'
            : '#92400e';
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`#${tblNum}`, cx, cy + 3);
      continue;
    }

    const { w, d } = getRotatedFootprint(spec.width, spec.depth, item.rotation);
    const x = item.gx * TILE_PX + 3;
    const y = item.gz * TILE_PX + 3;
    const rw = w * TILE_PX - 6;
    const rh = d * TILE_PX - 6;
    ctx.fillStyle = ROLE_COLORS[spec.role];
    ctx.fillRect(x, y, rw, rh);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, rw, rh);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ROLE_LABELS[spec.role], x + rw / 2, y + rh / 2 + 3);
  }

  // 3. A* Paths & Live Agents
  const agents = sim.getAgents();
  if (showPaths) {
    for (const ag of agents) {
      if (ag.path.length <= 1) continue;
      ctx.beginPath();
      const sx = (ag.x + BISTRO_GRID_WIDTH / 2) * TILE_PX;
      const sy = (ag.z + BISTRO_GRID_HEIGHT / 2) * TILE_PX;
      ctx.moveTo(sx, sy);
      for (let i = ag.pathCursor; i < ag.path.length; i++) {
        const pt = gridToWorldCenter(ag.path[i].gx, ag.path[i].gz);
        ctx.lineTo((pt.x + BISTRO_GRID_WIDTH / 2) * TILE_PX, (pt.z + BISTRO_GRID_HEIGHT / 2) * TILE_PX);
      }
      ctx.strokeStyle =
        ag.kind === 'CHEF'
          ? 'rgba(249, 115, 22, 0.78)'
          : ag.kind === 'WAITER'
            ? 'rgba(56, 189, 248, 0.78)'
            : 'rgba(163, 230, 53, 0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  for (const ag of agents) {
    const px = (ag.x + BISTRO_GRID_WIDTH / 2) * TILE_PX;
    const py = (ag.z + BISTRO_GRID_HEIGHT / 2) * TILE_PX;
    ctx.beginPath();
    ctx.arc(px, py, ag.kind === 'CUSTOMER' ? 8 : 10, 0, Math.PI * 2);
    ctx.fillStyle =
      ag.kind === 'CHEF'
        ? '#f97316'
        : ag.kind === 'WAITER'
          ? '#0284c7'
          : ag.kind === 'HOST'
            ? '#9333ea'
            : '#22c55e';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (ag.carryingDishName) {
      ctx.beginPath();
      ctx.arc(px + 7, py - 7, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fde047';
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    const shortTag =
      ag.kind === 'CHEF' ? 'Bếp' : ag.kind === 'WAITER' ? 'PV' : ag.label.split(' ').pop() ?? 'Khách';
    ctx.fillText(shortTag, px, py + 3);
  }
}
