import { RUSH_HOUR_WINDOW_MS } from '@averoverse-restaurant';
import { normalizeBistroLayout, SURFACE_BY_ID } from '@averoverse-spatial';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BistroGraphicsSettings } from '../platform/graphicsConfig';
import { audioController } from '../platform/platformAdapter';
import {
  selectActiveRestaurant,
  selectBuildCommitPlan,
  useBistroStore,
  type BistroDrawerTab,
} from '../store/useBistroStore';
import { AgentsAndFxLayer } from './AgentsAndFxLayer';
import { BuildController3D } from './BuildController3D';
import { EnvironmentLayer } from './EnvironmentLayer';
import { StationsLayer, type StationHitMeta } from './StationsLayer';
import { WeatherAndLighting } from './WeatherAndLighting';
import { disposeWorldIconSpriteCache } from './WorldIconSprites';
import { WorldOverlayManager } from './WorldOverlayManager';

/**
 * @file bistro-3d/src/engine/BistroWorldEngine.ts
 * @brief Root Vanilla Three.js engine (`three` + `OrbitControls`), decoupled from React reconciliation.
 *        Runs 60 FPS transforms, A* agents, InstancedMesh surfaces, and raycasting imperatively.
 */

const DEFAULT_CAM_POS = new THREE.Vector3(14.5, 13.5, 14.5);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.4, 0.2);
const DRAG_THRESHOLD_PX = 6;

const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();

function findAncestorData<T>(obj: THREE.Object3D | null, key: string): T | null {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (curr.userData && key in curr.userData) {
      return curr.userData[key] as T;
    }
    curr = curr.parent;
  }
  return null;
}

export class BistroWorldEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly lighting: WeatherAndLighting;
  private readonly environment = new EnvironmentLayer();
  private readonly stations = new StationsLayer();
  private readonly buildCtrl = new BuildController3D();
  private readonly agents = new AgentsAndFxLayer();
  private readonly overlays: WorldOverlayManager;

  private readonly desiredTarget = DEFAULT_TARGET.clone();
  private resettingCamera = false;
  private lastCameraPresetVersion = 0;
  private lastCameraTarget: [number, number, number] | null = null;
  private lastGraphicsSig = '';

  private width = 1;
  private height = 1;
  private isRushHour = false;
  private rafId = 0;
  private lastFrameMs = performance.now();
  private lastRenderMs = performance.now();
  private elapsedSec = 0;
  private fpsFrameCount = 0;
  private fpsSampleTimer = 0;
  private rushTimer = 0;
  private fxPruneTimer = 0;

  private pointerDownPos: { x: number; y: number; button: number; pointerId: number } | null = null;
  private lastHoverGridSig = '';
  private lastHoverWallKey: string | null = null;
  private lastHoverEdgeKey: string | null = null;
  private lastCamOctant = 999;
  private resizeObserver: ResizeObserver;
  private unsubStore: () => void;
  private disposed = false;

  constructor(container: HTMLElement, overlayContainer: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'block h-full w-full touch-none outline-none';
    container.appendChild(this.canvas);

    const initState = useBistroStore.getState();
    const gfx = initState.graphicsSettings;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: gfx.preset !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = gfx.shadowsEnabled;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, gfx.dprMax));

    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);
    this.renderer.setSize(this.width, this.height, false);

    this.camera = new THREE.PerspectiveCamera(32, this.width / this.height, 0.5, 120);
    this.camera.position.copy(DEFAULT_CAM_POS);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 9;
    this.controls.maxDistance = 36;
    this.controls.minPolarAngle = 0.42;
    this.controls.maxPolarAngle = 1.18;
    this.controls.minAzimuthAngle = -0.35;
    this.controls.maxAzimuthAngle = Math.PI * 0.65;
    this.controls.rotateSpeed = 0.65;
    this.controls.panSpeed = 0.75;
    this.controls.zoomSpeed = 0.85;
    this.controls.update();

    this.lighting = new WeatherAndLighting(this.scene);
    this.scene.add(
      this.environment.group,
      this.stations.group,
      this.buildCtrl.group,
      this.agents.group,
    );
    this.overlays = new WorldOverlayManager(overlayContainer);

    // ResizeObserver for crisp layout/orientation updates
    this.resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (w === this.width && h === this.height) return;
      this.width = w;
      this.height = h;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.overlays.updateAll(this.camera, w, h);
    });
    this.resizeObserver.observe(container);

    // Canvas pointer listeners (drag-guarded OrbitControls vs Raycast clicks)
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);

    // Store synchronization
    this.syncFromStore();
    this.unsubStore = useBistroStore.subscribe(() => this.syncFromStore());

    this.rushTimer = window.setInterval(() => {
      const st = useBistroStore.getState();
      const rushWindow = st.catalog?.rushHourWindowMs ?? RUSH_HOUR_WINDOW_MS;
      const rem = st.nextCycleAtMs - Date.now();
      const nextRush = rem > 0 && rem <= rushWindow;
      if (nextRush !== this.isRushHour) {
        this.isRushHour = nextRush;
        this.syncFromStore();
      }
    }, 1000);

    this.fxPruneTimer = window.setInterval(() => {
      if (useBistroStore.getState().floatingFx.length > 0) {
        useBistroStore.getState().pruneFloatingFx(Date.now());
      }
    }, 400);

    // Initial Rush Hour check & notify LoadingScreen canvasReady
    const rushWindow = initState.catalog?.rushHourWindowMs ?? RUSH_HOUR_WINDOW_MS;
    const rem = initState.nextCycleAtMs - Date.now();
    this.isRushHour = rem > 0 && rem <= rushWindow;
    this.syncFromStore();

    this.rafId = requestAnimationFrame(this.loop);
    requestAnimationFrame(() => {
      if (!this.disposed) {
        useBistroStore.getState().setCanvasReady(true);
      }
    });
  }

  private applyGraphics(gfx: BistroGraphicsSettings): void {
    const sig = `${gfx.preset}:${gfx.dprMax}:${gfx.shadowsEnabled}:${gfx.shadowMapSize}:${gfx.fpsLimit}:${gfx.showFpsCounter}`;
    if (sig === this.lastGraphicsSig) return;
    this.lastGraphicsSig = sig;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, gfx.dprMax));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.shadowMap.enabled = gfx.shadowsEnabled;
    this.renderer.shadowMap.needsUpdate = true;

    window.clearInterval(this.fpsSampleTimer);
    this.fpsFrameCount = 0;
    if (gfx.showFpsCounter) {
      let lastSampleAt = performance.now();
      this.fpsSampleTimer = window.setInterval(() => {
        const now = performance.now();
        const elapsed = Math.max(0.1, (now - lastSampleAt) / 1000);
        const fps = Math.round(this.fpsFrameCount / elapsed);
        this.fpsFrameCount = 0;
        lastSampleAt = now;
        useBistroStore.getState().setMeasuredFps(fps);
      }, 500);
    } else {
      useBistroStore.getState().setMeasuredFps(null);
    }
  }

  private syncFromStore(): void {
    if (this.disposed) return;
    const st = useBistroStore.getState();
    const gfx = st.graphicsSettings;
    this.applyGraphics(gfx);

    if (st.cameraTarget !== this.lastCameraTarget) {
      this.lastCameraTarget = st.cameraTarget;
      if (st.cameraTarget) {
        this.desiredTarget.set(st.cameraTarget[0], st.cameraTarget[1] + 0.4, st.cameraTarget[2]);
      }
    }
    if (st.cameraPresetVersion !== this.lastCameraPresetVersion) {
      this.lastCameraPresetVersion = st.cameraPresetVersion;
      if (st.cameraPresetVersion > 0) {
        this.desiredTarget.copy(DEFAULT_TARGET);
        this.resettingCamera = true;
      }
    }

    this.lighting.configure({
      season: st.world.season,
      isRushHour: this.isRushHour,
      shadowsEnabled: gfx.shadowsEnabled,
      shadowMapSize: gfx.shadowMapSize,
      weatherParticles: gfx.weatherParticles,
    });

    const restaurant = selectActiveRestaurant(st);
    const activeLayout =
      st.buildMode && st.draftLayout
        ? st.draftLayout
        : restaurant.layout?.version === 3
          ? restaurant.layout
          : normalizeBistroLayout(restaurant.layout, {
              tableCount: restaurant.tableCount,
              stoveTier: restaurant.stoveTier,
              drinkBarTier: restaurant.drinkBarTier,
              fridgeCapacity: restaurant.fridgeCapacity,
            });

    const hideWorldHtml = Boolean(st.cozyMode || st.activeDrawer || st.authModalOpen || st.buildMode);
    const hideFxHtml = Boolean(st.activeDrawer || st.authModalOpen);

    this.environment.syncState(
      restaurant,
      activeLayout,
      st.marketByItem,
      this.isRushHour,
      st.wallViewMode,
      this.camera.position,
    );
    this.environment.syncOverlays(this.overlays, hideWorldHtml);

    const shippingBin = (st.visitingState ?? st.gardenState).shippingBin;
    this.stations.sync({
      restaurant,
      layout: activeLayout,
      shippingBin,
      buildMode: st.buildMode,
      selectedBuildTarget: st.selectedBuildTarget,
      selectedTableIndex: st.selectedTableIndex,
      selectedStationUid: st.selectedStationUid,
    });
    this.stations.syncOverlays(this.overlays, hideWorldHtml);

    const commitPlan = st.buildMode ? selectBuildCommitPlan(st) : null;
    this.buildCtrl.sync({
      buildMode: st.buildMode,
      draftLayout: st.draftLayout,
      selectedBuildTarget: st.selectedBuildTarget,
      buildRotation: st.buildRotation,
      hoverGridCell: st.hoverGridCell,
      hoverWallKey: st.hoverWallKey,
      hoverEdgeKey: st.hoverEdgeKey,
      balanceVnd: st.gardenState.balanceVnd,
      projectedBalanceVnd: commitPlan?.projectedBalanceVnd,
      ownedAssets: restaurant.ownedAssets ?? {},
      warehouseAvailableById: commitPlan?.warehouseAvailableById,
      pendingSales: st.draftPendingSales,
      onRotate: st.rotateBuildTarget,
    });
    this.buildCtrl.syncOverlays(this.overlays);

    this.agents.sync({
      restaurant,
      layout: activeLayout,
      showDebugPaths: st.showDebugPaths,
      buildMode: st.buildMode,
    });
    this.agents.syncOverlays(this.overlays, hideWorldHtml, hideFxHtml, st.floatingFx);
  }

  private setPointerNdc(clientX: number, clientY: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    return true;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    audioController.unlockAndStart();
    if (e.button !== 0) return;
    this.pointerDownPos = {
      x: e.clientX,
      y: e.clientY,
      button: e.button,
      pointerId: e.pointerId,
    };
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.setPointerNdc(e.clientX, e.clientY)) return;
    const st = useBistroStore.getState();

    if (st.buildMode) {
      const isEdgeTool = st.selectedBuildTarget?.kind === 'wall_edge';
      const isWallpaperTool =
        st.selectedBuildTarget?.kind === 'surface_unit' &&
        SURFACE_BY_ID[st.selectedBuildTarget.surfaceId]?.slot === 'wallStyle';
      const targets = this.buildCtrl.getRaycastTargets();
      if (targets.length > 0) {
        const hits = _raycaster.intersectObjects(targets, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const hitType = hit.object.userData.__buildHit as 'floor' | 'backWall' | 'leftWall';
          if (hitType === 'floor') {
            if (isEdgeTool) {
              const ek = this.buildCtrl.hitToEdgeKey(hit.point, 0.44);
              if (ek !== this.lastHoverEdgeKey) {
                this.lastHoverEdgeKey = ek;
                st.setHoverEdgeKey(ek);
              }
            } else if (isWallpaperTool) {
              const wk = this.buildCtrl.hitToWallKey('floor', hit.point, st.draftLayout?.walls);
              if (wk !== this.lastHoverWallKey) {
                this.lastHoverWallKey = wk;
                st.setHoverWallKey(wk);
              }
            } else {
              if (this.lastHoverEdgeKey !== null) {
                this.lastHoverEdgeKey = null;
                st.setHoverEdgeKey(null);
              }
              const cell = this.buildCtrl.worldPointToGrid(hit.point);
              const sig = `${cell.gx},${cell.gz}`;
              if (sig !== this.lastHoverGridSig) {
                this.lastHoverGridSig = sig;
                st.setHoverGridCell(cell);
              }
            }
          } else {
            const wk = this.buildCtrl.hitToWallKey(hitType, hit.point);
            if (wk !== this.lastHoverWallKey) {
              this.lastHoverWallKey = wk;
              st.setHoverWallKey(wk);
            }
          }
          this.canvas.style.cursor = 'crosshair';
          return;
        }
      }
      if (this.lastHoverGridSig !== '') {
        this.lastHoverGridSig = '';
        st.setHoverGridCell(null);
      }
      if (this.lastHoverWallKey !== null) {
        this.lastHoverWallKey = null;
        st.setHoverWallKey(null);
      }
      if (this.lastHoverEdgeKey !== null) {
        this.lastHoverEdgeKey = null;
        st.setHoverEdgeKey(null);
      }
      this.canvas.style.cursor = 'grab';
      return;
    }

    const targets = [...this.environment.interactiveRoots, ...this.stations.interactiveRoots];
    const hits = _raycaster.intersectObjects(targets, true);
    let nextEnvHover: 'staff' | null = null;
    let nextStationUid: string | null = null;

    for (const hit of hits) {
      const board = findAncestorData<{ hoverKind: 'staff' }>(
        hit.object,
        '__envBoard',
      );
      if (board) {
        nextEnvHover = board.hoverKind;
        break;
      }
      const meta = findAncestorData<StationHitMeta>(hit.object, '__stationMeta');
      if (meta) {
        nextStationUid = meta.uid;
        break;
      }
    }

    let overlayDirty = false;
    if (this.environment.getHover() !== nextEnvHover) {
      this.environment.setHover(nextEnvHover);
      overlayDirty = true;
    }
    if (this.stations.getHoveredUid() !== nextStationUid) {
      this.stations.setHoveredUid(nextStationUid);
      overlayDirty = true;
    }
    if (overlayDirty) {
      const hideWorldHtml = Boolean(st.cozyMode || st.activeDrawer || st.authModalOpen || st.buildMode);
      this.environment.syncOverlays(this.overlays, hideWorldHtml);
      this.stations.syncOverlays(this.overlays, hideWorldHtml);
    }

    this.canvas.style.cursor = nextEnvHover || nextStationUid ? 'pointer' : 'grab';
  };

  private handlePointerLeave = (): void => {
    const st = useBistroStore.getState();
    if (this.lastHoverGridSig !== '') {
      this.lastHoverGridSig = '';
      st.setHoverGridCell(null);
    }
    if (this.lastHoverWallKey !== null) {
      this.lastHoverWallKey = null;
      st.setHoverWallKey(null);
    }
    if (this.lastHoverEdgeKey !== null) {
      this.lastHoverEdgeKey = null;
      st.setHoverEdgeKey(null);
    }
    if (this.environment.getHover() !== null || this.stations.getHoveredUid() !== null) {
      this.environment.setHover(null);
      this.stations.setHoveredUid(null);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const down = this.pointerDownPos;
    this.pointerDownPos = null;
    if (!down || e.button !== 0 || down.pointerId !== e.pointerId) return;

    // Guard OrbitControls drag vs click/tap threshold (desktop & mobile)
    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (dist > DRAG_THRESHOLD_PX) return;

    if (!this.setPointerNdc(e.clientX, e.clientY)) return;
    const st = useBistroStore.getState();

    if (st.buildMode) {
      if (st.selectedBuildTarget) {
        const hits = _raycaster.intersectObjects(this.buildCtrl.getRaycastTargets(), false);
        if (hits.length > 0) {
          const hit = hits[0];
          const hitType = hit.object.userData.__buildHit as 'floor' | 'backWall' | 'leftWall';
          if (hitType === 'floor') {
            if (st.selectedBuildTarget.kind === 'wall_edge') {
              const ek = this.buildCtrl.hitToEdgeKey(hit.point, 0.44);
              if (ek) st.placeOrRemoveWallEdge(ek);
            } else if (
              st.selectedBuildTarget.kind === 'surface_unit' &&
              SURFACE_BY_ID[st.selectedBuildTarget.surfaceId]?.slot === 'wallStyle'
            ) {
              const wk = this.buildCtrl.hitToWallKey('floor', hit.point, st.draftLayout?.walls);
              if (wk) st.placeWallPanel(wk);
            } else {
              const cell = this.buildCtrl.worldPointToGrid(hit.point);
              st.placeOrMoveAtCell(cell.gx, cell.gz);
            }
          } else {
            const wk = this.buildCtrl.hitToWallKey(hitType, hit.point);
            if (wk) st.placeWallPanel(wk);
          }
        }
        return;
      }

      const itemHits = _raycaster.intersectObjects(this.stations.interactiveRoots, true);
      if (itemHits.length > 0) {
        const meta = findAncestorData<StationHitMeta>(itemHits[0].object, '__stationMeta');
        if (meta) {
          st.setSelectedBuildTarget({ kind: 'placed_item', uid: meta.uid });
        }
      }
      return;
    }

    const targets = [
      ...this.environment.interactiveRoots,
      ...this.stations.interactiveRoots,
      ...this.agents.staffHitRoots,
      ...this.agents.customerHitRoots,
    ];
    const hits = _raycaster.intersectObjects(targets, true);
    if (hits.length === 0) {
      st.setSelectedTableIndex(null);
      st.setSelectedStationUid(null);
      return;
    }

    const first = hits[0].object;
    const board = findAncestorData<{ drawer: BistroDrawerTab }>(first, '__envBoard');
    if (board) {
      st.setActiveDrawer(board.drawer);
      return;
    }

    const meta = findAncestorData<StationHitMeta>(first, '__stationMeta');
    if (meta) {
      if (meta.role === 'stove' || meta.role === 'drinkBar' || meta.role === 'register') {
        st.setSelectedStationUid(st.selectedStationUid === meta.uid ? null : meta.uid);
      } else if (meta.role === 'fridge') st.setActiveDrawer('fridge');
      else if (meta.role === 'shippingBin') {
        if (!st.visitingOwner && (meta.cookableCount ?? 0) > 0) {
          void st.dispatchRestaurantAction({ type: 'transfer_from_garden' });
        } else {
          st.setActiveDrawer('fridge');
        }
      } else if (meta.role === 'diningTable' && meta.tblNum !== undefined) {
        st.setSelectedTableIndex(meta.isTableSel ? null : meta.tblNum);
      }
      return;
    }

    if (findAncestorData<string>(first, '__agentKind') === 'staff') {
      const stationUid = findAncestorData<string | null>(first, '__staffStationUid');
      if (stationUid) {
        st.setSelectedStationUid(st.selectedStationUid === stationUid ? null : stationUid);
      }
      return;
    }

    const custTbl = findAncestorData<number | null>(first, '__customerTable');
    if (custTbl != null) {
      st.setSelectedTableIndex(st.selectedTableIndex === custTbl ? null : custTbl);
    }
  };

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    if (typeof document !== 'undefined' && document.hidden) {
      this.lastFrameMs = nowMs;
      return;
    }

    const st = useBistroStore.getState();
    const fpsLimit = st.graphicsSettings.fpsLimit;
    if (fpsLimit > 0) {
      const intervalMs = 1000 / fpsLimit;
      if (nowMs - this.lastRenderMs < intervalMs - 1.5) return;
      this.lastRenderMs = nowMs - ((nowMs - this.lastRenderMs) % intervalMs);
    }

    const delta = Math.min(0.1, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedSec += delta;

    // Camera pan bounds & reset interpolation
    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -6.5, 6.5);
    this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, -0.2, 2.5);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -5.0, 5.0);

    if (this.resettingCamera) {
      const step = Math.min(1, delta * 5);
      this.camera.position.lerp(DEFAULT_CAM_POS, step);
      this.controls.target.lerp(DEFAULT_TARGET, step);
      if (this.camera.position.distanceTo(DEFAULT_CAM_POS) < 0.08) {
        this.resettingCamera = false;
      }
    } else if (this.lastCameraTarget) {
      this.controls.target.lerp(this.desiredTarget, Math.min(1, delta * 4));
    }

    this.controls.update();

    if (st.wallViewMode === 'cutaway') {
      const camLen = Math.hypot(this.camera.position.x, this.camera.position.z) || 1;
      const octant = Math.round(
        (Math.atan2(this.camera.position.x / camLen, this.camera.position.z / camLen) * 4) / Math.PI,
      );
      if (octant !== this.lastCamOctant) {
        this.lastCamOctant = octant;
        const restaurant = selectActiveRestaurant(st);
        const activeLayout =
          st.buildMode && st.draftLayout
            ? st.draftLayout
            : restaurant.layout?.version === 3
              ? restaurant.layout
              : normalizeBistroLayout(restaurant.layout, {
                  tableCount: restaurant.tableCount,
                  stoveTier: restaurant.stoveTier,
                  drinkBarTier: restaurant.drinkBarTier,
                  fridgeCapacity: restaurant.fridgeCapacity,
                });
        if (activeLayout.walls && Object.keys(activeLayout.walls).length > 0) {
          this.environment.syncState(
            restaurant,
            activeLayout,
            st.marketByItem,
            this.isRushHour,
            st.wallViewMode,
            this.camera.position,
          );
        }
      }
    }

    this.lighting.tick(this.elapsedSec, delta);
    this.stations.tick(this.elapsedSec, delta);
    this.agents.tick(this.elapsedSec, delta);

    const hideWorldHtml = Boolean(st.cozyMode || st.activeDrawer || st.authModalOpen || st.buildMode);
    const hideFxHtml = Boolean(st.activeDrawer || st.authModalOpen);
    this.agents.syncOverlays(this.overlays, hideWorldHtml, hideFxHtml, st.floatingFx);

    this.renderer.render(this.scene, this.camera);
    this.overlays.updateAll(this.camera, this.width, this.height);

    if (st.graphicsSettings.showFpsCounter) {
      this.fpsFrameCount += 1;
    }
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearInterval(this.fpsSampleTimer);
    window.clearInterval(this.rushTimer);
    window.clearInterval(this.fxPruneTimer);
    this.unsubStore();
    this.resizeObserver.disconnect();

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);

    this.lighting.dispose();
    this.environment.dispose();
    this.stations.dispose();
    this.buildCtrl.dispose();
    this.agents.dispose();
    this.overlays.dispose();
    disposeWorldIconSpriteCache();
    this.controls.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
