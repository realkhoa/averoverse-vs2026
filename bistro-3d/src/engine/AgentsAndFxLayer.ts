import {
  computeStaffWorkSpeed,
  isStaffExhausted,
  RESTAURANT_DISHES,
  type RestaurantStaffMember,
  type RestaurantState,
  type StaffRole,
} from '@averoverse-restaurant';
import {
  BISTRO_GRID_HEIGHT,
  BISTRO_GRID_WIDTH,
  BistroAgentSimulator,
  getLayoutGridSize,
  gridToWorldCenter,
  type BistroLayoutState,
  type SimDirtyTableInput,
  type SimOrderInput,
  type SimStaffMemberInput,
} from '@averoverse-spatial';
import * as THREE from 'three';
import type { CustomerAssetId, StaffAssetId } from '../assets/assetManifest';
import { getDishVisualSpec } from '../assets/dishGroups';
import type { FloatingFxEvent } from '../store/visualDirector';
import { mountAssetSlotIntoGroup } from './GlbRegistry';
import {
  createCustomerAvatarGroup,
  createDishGroup,
  createStaffAvatarGroup,
} from './ProceduralFactories';
import {
  clearChildSubtrees,
  disposeSubtree,
  getCylinderGeom,
  getStandardMat,
  makeMesh,
  NOOP_RAYCAST,
} from './ThreePool';
import type { WorldOverlayManager } from './WorldOverlayManager';
import {
  applyWorldStatusSprite,
  createWorldStatusSprite,
  tickWorldStatusSprite,
  type WorldIconAnimMode,
  type WorldStatusIconSpec,
} from './WorldIconSprites';

/**
 * @file bistro-3d/src/engine/AgentsAndFxLayer.ts
 * @brief Runs BistroAgentSimulator at 60 FPS directly in Vanilla Three.js with pooled Staff/Customer
 *        models, optional dashed A* debug paths, and DOM-projected FloatingFx badges.
 */

interface StaffActorRecord {
  id: string;
  role: StaffRole;
  root: THREE.Group;
  bodySlot: THREE.Group;
  traySlot: THREE.Group;
  statusSprite: THREE.Sprite;
  statusIconSig: string;
  statusScale: number;
  statusAnim: WorldIconAnimMode;
  phaseOffset: number;
  pathLine: THREE.Line | null;
  lastPathSig: string;
  bodySig: string;
  activeDishId: string | null;
  activeTrayDishId: string;
  currentYaw: number;
  cancelGlb?: () => void;
  cancelDishGlb?: () => void;
  orderMode: 'cook' | 'mix' | 'carry' | 'clean' | 'idle';
  progress01: number;
  unpaid: boolean;
  exhausted: boolean;
}

interface CustomerActorRecord {
  id: string;
  root: THREE.Group;
  bodySlot: THREE.Group;
  pathLine: THREE.Line | null;
  lastPathSig: string;
  visualSig: string;
  currentYaw: number;
  hasSnapped: boolean;
  tableNumber: number | null;
  isLeaving: boolean;
  cancelGlb?: () => void;
}

function resolveCustomerArchetype(name: string | null): CustomerAssetId {
  if (!name) return 'customer_regular';
  if (name.toLowerCase().includes('critic')) return 'customer_critic';
  if (name.toLowerCase().includes('tây')) return 'customer_tourist';
  return 'customer_regular';
}

function updateDashedLine(
  existing: THREE.Line | null,
  group: THREE.Group,
  points: [number, number, number][],
  colorHex: string,
  dashSize: number,
  gapSize: number,
): THREE.Line | null {
  if (points.length < 2) {
    if (existing) {
      group.remove(existing);
      existing.geometry.dispose();
      (existing.material as THREE.Material).dispose();
    }
    return null;
  }

  const vecs = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (!existing) {
    const geom = new THREE.BufferGeometry().setFromPoints(vecs);
    const mat = new THREE.LineDashedMaterial({ color: colorHex, dashSize, gapSize });
    const line = new THREE.Line(geom, mat);
    line.raycast = NOOP_RAYCAST;
    line.computeLineDistances();
    group.add(line);
    return line;
  }

  existing.geometry.setFromPoints(vecs);
  existing.computeLineDistances();
  (existing.material as THREE.LineDashedMaterial).color.set(colorHex);
  return existing;
}

interface FloatingSpriteRecord {
  id: string;
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  baseX: number;
  baseY: number;
  baseZ: number;
  baseScaleX: number;
  baseScaleY: number;
  createdAtMs: number;
  durationMs: number;
}

function createFloatingFxSpriteResources(fx: FloatingFxEvent): {
  texture: THREE.CanvasTexture;
  material: THREE.SpriteMaterial;
  aspect: number;
} {
  const textColor =
    fx.kind === 'money'
      ? '#4ade80'
      : fx.kind === 'angry_leave'
        ? '#f87171'
        : fx.kind === 'level_up'
          ? '#fde047'
          : '#fef08a';

  const texH = 88;
  const font = '900 44px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  let texW = 320;

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    const measureCtx = canvas.getContext('2d');
    if (measureCtx) {
      measureCtx.font = font;
      const measured = measureCtx.measureText(fx.label).width;
      texW = Math.min(680, Math.max(140, Math.ceil(measured + 40)));
    }
    canvas.width = texW;
    canvas.height = texH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, texW, texH);
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;

      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 3;
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
      ctx.strokeText(fx.label, texW / 2, texH / 2);

      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = textColor;
      ctx.fillText(fx.label, texW / 2, texH / 2);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    return { texture, material, aspect: texW / texH };
  }

  const texture = new THREE.CanvasTexture(new Uint8Array([255, 255, 255, 255]) as unknown as HTMLCanvasElement);
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  return { texture, material, aspect: texW / texH };
}

export class AgentsAndFxLayer {
  readonly group = new THREE.Group();
  readonly staffHitRoots: THREE.Object3D[] = [];
  readonly customerHitRoots: THREE.Object3D[] = [];

  private sim: BistroAgentSimulator | null = null;
  private gridW = BISTRO_GRID_WIDTH;
  private gridH = BISTRO_GRID_HEIGHT;
  private lastLayoutSig = '';
  private staffInputs: SimStaffMemberInput[] = [];
  private orderInputs: SimOrderInput[] = [];
  private dirtyTableInputs: SimDirtyTableInput[] = [];

  private readonly staffActors = new Map<string, StaffActorRecord>();
  private readonly customerActors = new Map<string, CustomerActorRecord>();
  private readonly fxSprites = new Map<string, FloatingSpriteRecord>();
  private readonly finishedFxIds = new Set<string>();
  private readonly _targetVec = new THREE.Vector3();

  private showDebugPaths = false;
  private buildMode = false;
  private nextPhaseIdx = 0;

  sync(params: {
    restaurant: RestaurantState;
    layout: BistroLayoutState;
    showDebugPaths: boolean;
    buildMode: boolean;
  }): void {
    const { restaurant, layout, showDebugPaths, buildMode } = params;
    this.showDebugPaths = showDebugPaths;
    this.buildMode = buildMode;

    const dims = getLayoutGridSize(layout);
    this.gridW = dims.width;
    this.gridH = dims.height;

    const itemsSig = layout.items
      .map((it) => `${it.uid}:${it.assetId}:${it.gx},${it.gz}:${it.rotation}:${it.tableNumber ?? ''}`)
      .join('|');
    const wallsSig = layout.walls
      ? Object.keys(layout.walls)
          .sort()
          .map((k) => `${k}=${layout.walls![k]}`)
          .join(',')
      : '';
    const layoutSig = `${dims.width}x${dims.height}#${itemsSig}#${wallsSig}`;
    if (!this.sim) {
      this.sim = new BistroAgentSimulator(layout);
      this.lastLayoutSig = layoutSig;
    } else if (this.lastLayoutSig !== layoutSig) {
      this.lastLayoutSig = layoutSig;
      this.sim.setLayout(layout);
    }

    this.dirtyTableInputs = buildMode
      ? []
      : restaurant.tables
          .filter((t) => t.status === 'dirty')
          .map((t) => ({
            tableNumber: t.index,
            cleaningWaiterId: t.cleaningWaiterId ?? null,
          }));

    const assignedStaff = restaurant.staffRoster.filter((s) => s.assigned);
    this.staffInputs = assignedStaff.map((s) => ({
      id: s.id,
      name: s.name,
      role: s.role === 'chef' ? 'CHEF' : s.role === 'barista' ? 'BARISTA' : 'WAITER',
      workSpeed: computeStaffWorkSpeed(s),
      station: s.station ?? null,
    }));

    this.orderInputs = buildMode
      ? []
      : restaurant.orders.map((o) => {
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
              : o.status === 'ready'
                ? 'WAITING_SERVE'
                : o.status === 'eating'
                  ? 'EATING'
                  : 'READY_TO_SERVE',
        assignedStaffId: o.status === 'cooking' ? o.chefId : o.status === 'serving' ? o.waiterId : null,
        cookProgressSec: o.cookProgressSec,
        cookDurationSec: o.cookDurationSec,
        serveProgressSec: o.serveProgressSec,
        serveDurationSec: o.serveDurationSec ?? 2.8,
      };
    });

    const orderById = new Map(restaurant.orders.map((o) => [o.id, o]));
    const seenStaff = new Set<string>();
    this.staffHitRoots.length = 0;

    for (const member of assignedStaff) {
      seenStaff.add(member.id);
      const isMaker = member.role === 'chef' || member.role === 'barista';
      const ord =
        (member.busyOrderId ? orderById.get(member.busyOrderId) : undefined) ??
        restaurant.orders.find((o) =>
          isMaker
            ? o.status === 'cooking' && o.chefId === member.id
            : o.status === 'serving' && o.waiterId === member.id,
        );
      let orderMode: 'cook' | 'mix' | 'carry' | 'clean' | 'idle' = 'idle';
      let progress01 = 0;
      if (ord) {
        const dish = RESTAURANT_DISHES[ord.dishId];
        if (isMaker && ord.status === 'cooking') {
          orderMode = member.role === 'barista' || dish?.itemKind === 'drink' ? 'mix' : 'cook';
          progress01 = ord.cookDurationSec > 0 ? Math.min(1, ord.cookProgressSec / ord.cookDurationSec) : 0;
        } else if (member.role === 'waiter' && ord.status === 'serving') {
          orderMode = 'carry';
          const dur = ord.serveDurationSec ?? 2.8;
          progress01 = dur > 0 ? Math.min(1, ord.serveProgressSec / dur) : 0;
        }
      } else if (member.role === 'waiter' && member.busyOrderId?.startsWith('clean:')) {
        orderMode = 'clean';
      }
      this.upsertStaffActor(member, ord?.dishId ?? null, orderMode, progress01);
    }

    for (const [id, rec] of this.staffActors.entries()) {
      if (!seenStaff.has(id)) {
        rec.cancelGlb?.();
        rec.cancelDishGlb?.();
        if (rec.pathLine) {
          this.group.remove(rec.pathLine);
          rec.pathLine.geometry.dispose();
          (rec.pathLine.material as THREE.Material).dispose();
        }
        this.group.remove(rec.root);
        disposeSubtree(rec.root);
        this.staffActors.delete(id);
      }
    }
  }

  private syncStaffTray(rec: StaffActorRecord, dishId: string): void {
    if (rec.activeTrayDishId === dishId) return;
    rec.activeTrayDishId = dishId;
    rec.cancelDishGlb?.();
    clearChildSubtrees(rec.traySlot);
    if (dishId) {
      const dishSpec = getDishVisualSpec(dishId);
      rec.traySlot.add(
        makeMesh(
          getCylinderGeom(0.24, 0.22, 0.03, 12),
          getStandardMat({ color: '#cbd5e1', metalness: 0.5, roughness: 0.25 }),
          { castShadow: true },
        ),
      );
      const dishHolder = new THREE.Group();
      dishHolder.position.set(0, 0.02, 0);
      rec.traySlot.add(dishHolder);
      rec.cancelDishGlb = mountAssetSlotIntoGroup(dishHolder, dishSpec.archetype, () =>
        createDishGroup(dishSpec),
      );
    }
  }

  private updateStaffStatusSprite(rec: StaffActorRecord): void {
    let spec: WorldStatusIconSpec | null = null;
    if (!this.buildMode) {
      if (rec.unpaid) {
        spec = { icon: '⚠️', scale: 0.44, anim: 'bounce' };
      } else if (rec.exhausted) {
        spec = { icon: '💤', scale: 0.44, anim: 'pulse' };
      } else if (rec.orderMode === 'carry') {
        spec = { icon: '🍽️', scale: 0.42, anim: 'none' };
      } else if (rec.orderMode === 'clean') {
        spec = { icon: '🧹', scale: 0.42, anim: 'pulse' };
      } else if (rec.orderMode === 'mix') {
        spec = { icon: '🍹', scale: 0.42, anim: 'none' };
      } else if (rec.orderMode === 'cook') {
        spec = { icon: '🔥', scale: 0.42, anim: 'pulse' };
      }
    }
    const sig = spec ? `${spec.icon}:${spec.anim ?? 'none'}` : '';
    if (rec.statusIconSig === sig) {
      rec.statusSprite.visible = Boolean(spec);
      return;
    }
    rec.statusIconSig = sig;
    const applied = applyWorldStatusSprite(rec.statusSprite, spec, [0, 1.66, 0]);
    rec.statusScale = applied.scale;
    rec.statusAnim = applied.anim;
  }

  private upsertStaffActor(
    member: RestaurantStaffMember,
    activeDishId: string | null,
    orderMode: 'cook' | 'mix' | 'carry' | 'clean' | 'idle',
    progress01: number,
  ): void {
    const rank = member.rank ?? 1;
    const assetId = `${member.role}_r${rank}` as StaffAssetId;
    const exhausted = isStaffExhausted(member);
    const dimmed = member.unpaid || exhausted;
    const bodySig = `${assetId}:${member.role}:${rank}:${dimmed ? 1 : 0}`;

    let rec = this.staffActors.get(member.id);
    if (!rec) {
      const root = new THREE.Group();
      root.userData.__agentKind = 'staff';
      const bodySlot = new THREE.Group();
      const traySlot = new THREE.Group();
      traySlot.position.set(0, 0.86, 0.34);
      const statusSprite = createWorldStatusSprite(24);
      statusSprite.position.set(0, 1.66, 0);
      root.add(bodySlot, traySlot, statusSprite);
      this.group.add(root);

      rec = {
        id: member.id,
        role: member.role,
        root,
        bodySlot,
        traySlot,
        statusSprite,
        statusIconSig: '',
        statusScale: 0.42,
        statusAnim: 'none',
        phaseOffset: (this.nextPhaseIdx++ * 0.91) % (Math.PI * 2),
        pathLine: null,
        lastPathSig: '',
        bodySig: '',
        activeDishId,
        activeTrayDishId: '',
        currentYaw: 0,
        orderMode,
        progress01,
        unpaid: member.unpaid,
        exhausted,
      };
      this.staffActors.set(member.id, rec);
    }

    rec.role = member.role;
    rec.orderMode = orderMode;
    rec.activeDishId = activeDishId;
    rec.progress01 = progress01;
    rec.unpaid = member.unpaid;
    rec.exhausted = exhausted;
    if (!this.buildMode) {
      rec.root.userData.__staffStationUid = member.station?.itemUid ?? null;
      this.staffHitRoots.push(rec.root);
    }

    if (rec.bodySig !== bodySig) {
      rec.bodySig = bodySig;
      rec.cancelGlb?.();
      clearChildSubtrees(rec.bodySlot);
      rec.cancelGlb = mountAssetSlotIntoGroup(rec.bodySlot, assetId, () =>
        createStaffAvatarGroup(member.role, rank, dimmed),
      );
    }

    this.updateStaffStatusSprite(rec);

    const simAgent = this.sim?.getAgent(`staff:${member.id}`);
    const isMaker = member.role === 'chef' || member.role === 'barista';
    const shouldShowTray =
      activeDishId &&
      (simAgent
        ? (isMaker && simAgent.state === 'TO_PASS') ||
          (member.role === 'waiter' &&
            (simAgent.state === 'TO_TABLE' || simAgent.state === 'SERVING'))
        : orderMode === 'carry');
    this.syncStaffTray(rec, shouldShowTray ? activeDishId : '');
  }

  tick(elapsedSec: number, delta: number): void {
    const sim = this.sim;
    if (!sim) return;

    sim.step(delta, this.staffInputs, this.orderInputs, this.dirtyTableInputs);

    // 1. Update Staff transforms at 60 FPS using O(1) agent lookup
    for (const rec of this.staffActors.values()) {
      const agent = sim.getAgent(`staff:${rec.id}`);
      if (!agent) continue;

      if (agent.state === 'TO_CLEAN' || agent.state === 'CLEANING') {
        rec.orderMode = 'clean';
      } else if (agent.state === 'TO_TABLE' || agent.state === 'SERVING') {
        rec.orderMode = 'carry';
      }
      this.updateStaffStatusSprite(rec);
      if (rec.statusSprite.visible) {
        tickWorldStatusSprite(
          rec.statusSprite,
          elapsedSec,
          1.66,
          rec.statusScale,
          rec.statusAnim,
          rec.phaseOffset,
        );
      }

      const isMaker = rec.role === 'chef' || rec.role === 'barista';
      const trayDish =
        rec.activeDishId &&
        ((isMaker && agent.state === 'TO_PASS') ||
          (rec.role === 'waiter' && (agent.state === 'TO_TABLE' || agent.state === 'SERVING')))
          ? rec.activeDishId
          : '';
      this.syncStaffTray(rec, trayDish);

      let bobY = 0;
      if (agent.state === 'COOKING' || agent.state === 'SERVING' || agent.state === 'CLEANING') {
        bobY = Math.abs(Math.sin(elapsedSec * 9)) * 0.06;
      } else if (agent.path.length > 1) {
        bobY = Math.abs(Math.sin(agent.bobPhase)) * 0.06;
      } else {
        bobY = Math.sin(elapsedSec * 2.5) * 0.02;
      }

      this._targetVec.set(agent.x, bobY, agent.z);
      rec.root.position.lerp(this._targetVec, Math.min(1, delta * 14));

      let diff = agent.facingRad - rec.currentYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      rec.currentYaw += diff * Math.min(1, delta * 12);
      rec.root.rotation.y = rec.currentYaw;

      if (this.showDebugPaths && agent.path.length > 1) {
        const sig = `${agent.state}:${agent.pathCursor}:${agent.path.length}`;
        if (sig !== rec.lastPathSig) {
          rec.lastPathSig = sig;
          const pts: [number, number, number][] = [[agent.x, 0.08, agent.z]];
          for (let i = agent.pathCursor; i < agent.path.length; i++) {
            const w = gridToWorldCenter(agent.path[i].gx, agent.path[i].gz, 1, 1, this.gridW, this.gridH);
            pts.push([w.x, 0.08, w.z]);
          }
          const pathColor =
            agent.kind === 'CHEF'
              ? '#f97316'
              : agent.kind === 'BARISTA'
                ? '#14b8a6'
                : '#38bdf8';
          rec.pathLine = updateDashedLine(
            rec.pathLine,
            this.group,
            pts,
            pathColor,
            0.25,
            0.15,
          );
        }
      } else if (rec.lastPathSig !== '') {
        rec.lastPathSig = '';
        rec.pathLine = updateDashedLine(rec.pathLine, this.group, [], '#ffffff', 0.25, 0.15);
      }
    }

    // 2. Sync & Update Customers at 60 FPS
    const custAgents = sim.getAgents().filter((a) => a.kind === 'CUSTOMER');
    const seenCust = new Set<string>();
    this.customerHitRoots.length = 0;

    for (const agent of custAgents) {
      seenCust.add(agent.id);
      const isSeated = agent.state === 'SEATED';
      const isLeaving = agent.state === 'LEAVING';
      const archetype = resolveCustomerArchetype(agent.label);
      const visualSig = `${archetype}:${isSeated ? 1 : 0}`;

      let rec = this.customerActors.get(agent.id);
      if (!rec) {
        const root = new THREE.Group();
        const bodySlot = new THREE.Group();
        root.add(bodySlot);
        this.group.add(root);
        rec = {
          id: agent.id,
          root,
          bodySlot,
          pathLine: null,
          lastPathSig: '',
          visualSig: '',
          currentYaw: Math.PI,
          hasSnapped: false,
          tableNumber: agent.tableNumber,
          isLeaving,
        };
        this.customerActors.set(agent.id, rec);
      }

      rec.tableNumber = agent.tableNumber;
      rec.isLeaving = isLeaving;
      rec.root.userData.__customerTable = agent.tableNumber;
      if (!this.buildMode && agent.tableNumber != null) {
        this.customerHitRoots.push(rec.root);
      }

      rec.root.scale.set(isSeated ? 0.76 : 0.88, 0.92, isSeated ? 0.76 : 0.88);
      if (rec.visualSig !== visualSig) {
        rec.visualSig = visualSig;
        rec.cancelGlb?.();
        clearChildSubtrees(rec.bodySlot);
        rec.cancelGlb = mountAssetSlotIntoGroup(rec.bodySlot, archetype, () =>
          createCustomerAvatarGroup(archetype, isSeated),
        );
      }

      const seatedNow = agent.state === 'SEATED' && Boolean(agent.seatWorldPos);
      const targetX = seatedNow && agent.seatWorldPos ? agent.seatWorldPos.x : agent.x;
      const targetZ = seatedNow && agent.seatWorldPos ? agent.seatWorldPos.z : agent.z;
      const targetY =
        !seatedNow && agent.path.length > 1 ? Math.abs(Math.sin(agent.bobPhase)) * 0.065 : 0;
      const targetYaw =
        seatedNow && agent.seatFacingRad !== undefined ? agent.seatFacingRad : agent.facingRad;

      if (seatedNow) {
        rec.bodySlot.position.y = Math.sin(elapsedSec * 3.2 + (agent.tableNumber ?? 1)) * 0.014;
      } else if (rec.bodySlot.position.y !== 0) {
        rec.bodySlot.position.y = 0;
      }

      if (!rec.hasSnapped) {
        rec.hasSnapped = true;
        rec.root.position.set(targetX, targetY, targetZ);
        rec.currentYaw = targetYaw;
        rec.root.rotation.y = targetYaw;
      } else {
        this._targetVec.set(targetX, targetY, targetZ);
        rec.root.position.lerp(this._targetVec, Math.min(1, delta * 14));

        let diff = targetYaw - rec.currentYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rec.currentYaw += diff * Math.min(1, delta * 12);
        rec.root.rotation.y = rec.currentYaw;
      }

      if (this.showDebugPaths && agent.path.length > 1 && !seatedNow) {
        const sig = `${agent.state}:${agent.pathCursor}:${agent.path.length}`;
        if (sig !== rec.lastPathSig) {
          rec.lastPathSig = sig;
          const pts: [number, number, number][] = [[agent.x, 0.08, agent.z]];
          for (let i = agent.pathCursor; i < agent.path.length; i++) {
            const w = gridToWorldCenter(agent.path[i].gx, agent.path[i].gz, 1, 1, this.gridW, this.gridH);
            pts.push([w.x, 0.08, w.z]);
          }
          rec.pathLine = updateDashedLine(
            rec.pathLine,
            this.group,
            pts,
            isLeaving ? '#f43f5e' : '#22c55e',
            0.22,
            0.14,
          );
        }
      } else if (rec.lastPathSig !== '') {
        rec.lastPathSig = '';
        rec.pathLine = updateDashedLine(rec.pathLine, this.group, [], '#ffffff', 0.22, 0.14);
      }
    }

    for (const [id, rec] of this.customerActors.entries()) {
      if (!seenCust.has(id)) {
        rec.cancelGlb?.();
        if (rec.pathLine) {
          this.group.remove(rec.pathLine);
          rec.pathLine.geometry.dispose();
          (rec.pathLine.material as THREE.Material).dispose();
        }
        this.group.remove(rec.root);
        disposeSubtree(rec.root);
        this.customerActors.delete(id);
      }
    }

    // 3. Animate in-world 3D camera-facing Floating FX sprites at 60 FPS
    this.tickFxSprites();
  }

  private removeFxSprite(id: string): void {
    const rec = this.fxSprites.get(id);
    if (!rec) return;
    this.group.remove(rec.sprite);
    rec.material.dispose();
    rec.texture.dispose();
    this.fxSprites.delete(id);
  }

  private markFxFinished(id: string): void {
    this.finishedFxIds.add(id);
    if (this.finishedFxIds.size > 64) {
      const oldest = this.finishedFxIds.values().next().value;
      if (oldest !== undefined) this.finishedFxIds.delete(oldest);
    }
  }

  private tickFxSprites(): void {
    if (this.fxSprites.size === 0) return;
    const now = Date.now();
    for (const [id, rec] of this.fxSprites.entries()) {
      const elapsed = Math.max(0, now - rec.createdAtMs);
      const t = rec.durationMs > 0 ? Math.min(1, elapsed / rec.durationMs) : 1;
      if (t >= 1) {
        this.markFxFinished(id);
        this.removeFxSprite(id);
        continue;
      }
      const liftY = 1.25 * (1 - Math.pow(1 - t, 2.2));
      const pop =
        t < 0.14
          ? 0.65 + (t / 0.14) * 0.45
          : t < 0.25
            ? 1.1 - ((t - 0.14) / 0.11) * 0.1
            : 1.0;
      const opacity = t > 0.7 ? Math.max(0, 1 - (t - 0.7) / 0.3) : t < 0.08 ? t / 0.08 : 1;

      rec.sprite.position.set(rec.baseX, rec.baseY + liftY, rec.baseZ);
      rec.sprite.scale.set(rec.baseScaleX * pop, rec.baseScaleY * pop, 1);
      rec.material.opacity = opacity;
    }
  }

  private syncFxSprites(floatingFx: FloatingFxEvent[], hideFx: boolean): void {
    const seenIds = new Set<string>();
    const now = Date.now();

    for (const fx of floatingFx) {
      if (this.finishedFxIds.has(fx.id)) continue;
      if (now - fx.createdAtMs >= fx.durationMs) {
        this.markFxFinished(fx.id);
        continue;
      }
      seenIds.add(fx.id);
      let rec = this.fxSprites.get(fx.id);
      if (!rec) {
        const { texture, material, aspect } = createFloatingFxSpriteResources(fx);
        const sprite = new THREE.Sprite(material);
        sprite.raycast = NOOP_RAYCAST;
        sprite.renderOrder = 28;
        const baseScaleY = fx.kind === 'level_up' ? 0.62 : fx.kind === 'money' ? 0.56 : 0.48;
        const baseScaleX = baseScaleY * aspect;
        sprite.position.set(fx.position[0], fx.position[1], fx.position[2]);
        sprite.scale.set(baseScaleX, baseScaleY, 1);
        this.group.add(sprite);
        rec = {
          id: fx.id,
          sprite,
          material,
          texture,
          baseX: fx.position[0],
          baseY: fx.position[1],
          baseZ: fx.position[2],
          baseScaleX,
          baseScaleY,
          createdAtMs: fx.createdAtMs,
          durationMs: fx.durationMs,
        };
        this.fxSprites.set(fx.id, rec);
      }
      rec.sprite.visible = !hideFx;
    }

    for (const id of Array.from(this.fxSprites.keys())) {
      if (!seenIds.has(id)) {
        this.removeFxSprite(id);
      }
    }
    this.tickFxSprites();
  }

  syncOverlays(
    overlays: WorldOverlayManager,
    _hideWorldHtml: boolean,
    hideFxHtml: boolean,
    floatingFx: FloatingFxEvent[],
  ): void {
    // Staff status icons & Floating FX are now 100% WebGL world-space THREE.Sprites
    overlays.removeByPrefix('agent:');
    overlays.removeByPrefix('fx:');
    this.syncFxSprites(floatingFx, hideFxHtml || this.buildMode);
  }

  dispose(): void {
    for (const id of Array.from(this.fxSprites.keys())) {
      this.removeFxSprite(id);
    }
    this.finishedFxIds.clear();
    for (const rec of this.staffActors.values()) {
      rec.cancelGlb?.();
      rec.cancelDishGlb?.();
      if (rec.pathLine) {
        rec.pathLine.geometry.dispose();
        (rec.pathLine.material as THREE.Material).dispose();
      }
      disposeSubtree(rec.root);
    }
    for (const rec of this.customerActors.values()) {
      rec.cancelGlb?.();
      if (rec.pathLine) {
        rec.pathLine.geometry.dispose();
        (rec.pathLine.material as THREE.Material).dispose();
      }
      disposeSubtree(rec.root);
    }
    this.staffActors.clear();
    this.customerActors.clear();
    this.staffHitRoots.length = 0;
    this.customerHitRoots.length = 0;
  }
}
