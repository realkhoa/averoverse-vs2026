import type { MarketItemSnapshot } from '@averoverse-market';
import type { RestaurantState } from '@averoverse-restaurant';
import {
  BISTRO_GRID_HEIGHT,
  BISTRO_GRID_WIDTH,
  computeFloorConnectedMask,
  getLayoutGridSize,
  gridToWorldCenter,
  isValidInteriorWallEdge,
  parseWallEdgeKey,
  parseWallPanelKey,
  SURFACE_BY_ID,
  WALL_EDGE_BY_ID,
  wallEdgeToWorldCenter,
  type BistroLayoutState,
  type InteriorWallKind,
} from '@averoverse-spatial';
import * as THREE from 'three';
import { BISTRO_BOUNDS } from '../scene/bistroLayout';
import type { BistroDrawerTab } from '../store/useBistroStore';
import { mountAssetSlotIntoGroup } from './GlbRegistry';
import {
  clearChildSubtrees,
  disposeSubtree,
  getBoxGeom,
  getCylinderGeom,
  getDodecahedronGeom,
  getSphereGeom,
  getStandardMat,
  makeMesh,
  NOOP_RAYCAST,
} from './ThreePool';
import type { OverlayConfig, WorldOverlayManager } from './WorldOverlayManager';
import { elPill } from './WorldOverlayManager';

/**
 * @file bistro-3d/src/engine/EnvironmentLayer.ts
 * @brief Dynamic Isometric Bistro architectural shell with InstancedMesh floor tiles,
 *        wallpaper panels, and full-height translucent X-ray interior walls.
 */

type EnvHoverKind = 'staff' | null;

const MAX_FLOOR_TILES = 320;
const MAX_WALL_PANELS = 420;
const MAX_INT_WALL_PARTS = 720;
const MAX_INT_WALL_ACCENTS = 360;

export type WallViewMode = 'cutaway' | 'full' | 'low';

export class EnvironmentLayer {
  readonly group = new THREE.Group();
  readonly interactiveRoots: THREE.Object3D[] = [];

  private readonly grassMesh: THREE.Mesh;
  private readonly diningFloorMesh: THREE.Mesh;
  private readonly kitchenFloorMesh: THREE.Mesh;
  private readonly backUpperWallMesh: THREE.Mesh;
  private readonly leftUpperWallMesh: THREE.Mesh;
  private readonly backLowerWallMesh: THREE.Mesh;
  private readonly leftLowerWallMesh: THREE.Mesh;
  private readonly entranceMatMesh: THREE.Mesh;
  private readonly openSignBoardMesh: THREE.Mesh;
  private readonly openSignGroup: THREE.Group;
  private readonly rushHourSignGroup: THREE.Group;
  private readonly outerPots: THREE.Group[] = [];

  private readonly floorTileGeom: THREE.BufferGeometry;
  private readonly floorConnectAttr: THREE.InstancedBufferAttribute;
  private readonly floorTilesInst: THREE.InstancedMesh;
  private readonly floorTileMat: THREE.MeshStandardMaterial;
  private readonly wallUpperInst: THREE.InstancedMesh;
  private readonly wallUpperMat: THREE.MeshStandardMaterial;
  private readonly wallLowerInst: THREE.InstancedMesh;
  private readonly wallLowerMat: THREE.MeshStandardMaterial;
  private readonly wallFadeUpperInst: THREE.InstancedMesh;
  private readonly wallFadeUpperMat: THREE.MeshStandardMaterial;
  private readonly wallFadeLowerInst: THREE.InstancedMesh;
  private readonly wallFadeLowerMat: THREE.MeshStandardMaterial;
  private readonly intWallBodyInst: THREE.InstancedMesh;
  private readonly intWallBodyMat: THREE.MeshStandardMaterial;
  private readonly intWallAccentInst: THREE.InstancedMesh;
  private readonly intWallAccentMat: THREE.MeshStandardMaterial;
  private readonly intWallFadeBodyInst: THREE.InstancedMesh;
  private readonly intWallFadeBodyMat: THREE.MeshStandardMaterial;
  private readonly intWallFadeAccentInst: THREE.InstancedMesh;
  private readonly intWallFadeAccentMat: THREE.MeshStandardMaterial;

  private readonly staffBoardGroup = new THREE.Group();

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  private hovered: EnvHoverKind = null;
  private lastLayoutSig = '';
  private lastBoundsSig = '';
  private lastOpen: boolean | null = null;
  private lastRushHour: boolean | null = null;
  private staffCount = 0;
  private staffAssignedCount = 0;
  private cancelGlbFns: Array<() => void> = [];

  constructor() {
    // 1. Exterior grass base (scaled dynamically per expansion tier)
    this.grassMesh = makeMesh(
      getBoxGeom(1, 0.32, 1),
      getStandardMat({ color: '#365314', roughness: 0.95 }),
      { pos: [0, -0.22, 0], receiveShadow: true },
    );
    this.group.add(this.grassMesh);

    // 2. Dynamic Base Floors
    this.diningFloorMesh = makeMesh(
      getBoxGeom(1, 0.08, 1),
      getStandardMat({ color: '#8c5832', roughness: 0.8 }),
      { pos: [0, -0.04, 0], receiveShadow: true },
    );
    this.group.add(this.diningFloorMesh);

    this.kitchenFloorMesh = makeMesh(
      getBoxGeom(6.0, 0.02, 7.0),
      getStandardMat({ color: '#31363f', roughness: 0.65 }),
      { pos: [-4.0, 0.005, -2.0], receiveShadow: true },
    );
    this.group.add(this.kitchenFloorMesh);

    // 3. InstancedMesh for custom 1x1 Connected Floor Tiles (1 single draw call for up to 154 tiles)
    this.floorTileGeom = getBoxGeom(1.0, 0.006, 1.0).clone();
    this.floorConnectAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLOOR_TILES), 1);
    this.floorTileGeom.setAttribute('aConnectMask', this.floorConnectAttr);

    this.floorTileMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 });
    this.floorTileMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aConnectMask;
varying float vConnectMask;
varying vec3 vLocalTilePos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vConnectMask = aConnectMask;
vLocalTilePos = position;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying float vConnectMask;
varying vec3 vLocalTilePos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
if (vLocalTilePos.y > 0.0) {
  float m = floor(vConnectMask + 0.5);
  float hasN = mod(m, 2.0);
  float hasE = mod(floor(m / 2.0), 2.0);
  float hasS = mod(floor(m / 4.0), 2.0);
  float hasW = mod(floor(m / 8.0), 2.0);
  float u = vLocalTilePos.x + 0.5;
  float v = vLocalTilePos.z + 0.5;
  float edgeW = 0.048;
  float exposed = 0.0;
  if (v < edgeW && hasN < 0.5) exposed = 1.0;
  if ((1.0 - v) < edgeW && hasS < 0.5) exposed = 1.0;
  if (u < edgeW && hasW < 0.5) exposed = 1.0;
  if ((1.0 - u) < edgeW && hasE < 0.5) exposed = 1.0;
  if (exposed > 0.5) {
    diffuseColor.rgb *= 0.68;
  }
}`,
        );
    };
    this.floorTilesInst = new THREE.InstancedMesh(
      this.floorTileGeom,
      this.floorTileMat,
      MAX_FLOOR_TILES,
    );
    this.floorTilesInst.count = 0;
    this.floorTilesInst.receiveShadow = true;
    this.floorTilesInst.frustumCulled = false;
    this.floorTilesInst.raycast = NOOP_RAYCAST;
    this.group.add(this.floorTilesInst);

    // 4. Outer Walls (scaled dynamically per expansion tier, strictly outside grid bounds)
    this.backUpperWallMesh = makeMesh(
      getBoxGeom(1, BISTRO_BOUNDS.wallHeight - 1.1, BISTRO_BOUNDS.wallThickness - 0.02),
      getStandardMat({ color: '#fef3c7', roughness: 0.85 }),
      { castShadow: true, receiveShadow: true },
    );
    this.leftUpperWallMesh = makeMesh(
      getBoxGeom(BISTRO_BOUNDS.wallThickness - 0.02, BISTRO_BOUNDS.wallHeight - 1.1, 1),
      getStandardMat({ color: '#fde68a', roughness: 0.85 }),
      { castShadow: true, receiveShadow: true },
    );
    this.backLowerWallMesh = makeMesh(
      getBoxGeom(1, 1.1, BISTRO_BOUNDS.wallThickness),
      getStandardMat({ color: '#92400e', roughness: 0.75 }),
      { castShadow: true, receiveShadow: true },
    );
    this.leftLowerWallMesh = makeMesh(
      getBoxGeom(BISTRO_BOUNDS.wallThickness, 1.1, 1),
      getStandardMat({ color: '#92400e', roughness: 0.75 }),
      { castShadow: true, receiveShadow: true },
    );

    this.group.add(
      this.backUpperWallMesh,
      this.leftUpperWallMesh,
      this.backLowerWallMesh,
      this.leftLowerWallMesh,
    );

    // 5. InstancedMesh for custom 1m Wallpaper Panels (opaque + translucent X-ray layers)
    this.wallUpperMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
    this.wallUpperInst = new THREE.InstancedMesh(
      getBoxGeom(0.99, 2.28, 0.006),
      this.wallUpperMat,
      MAX_WALL_PANELS,
    );
    this.wallUpperInst.count = 0;
    this.wallUpperInst.receiveShadow = true;
    this.wallUpperInst.frustumCulled = false;
    this.wallUpperInst.raycast = NOOP_RAYCAST;

    this.wallLowerMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.74 });
    this.wallLowerInst = new THREE.InstancedMesh(
      getBoxGeom(0.99, 1.09, 0.005),
      this.wallLowerMat,
      MAX_WALL_PANELS,
    );
    this.wallLowerInst.count = 0;
    this.wallLowerInst.receiveShadow = true;
    this.wallLowerInst.frustumCulled = false;
    this.wallLowerInst.raycast = NOOP_RAYCAST;

    this.wallFadeUpperMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.8,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.wallFadeUpperInst = new THREE.InstancedMesh(
      getBoxGeom(0.99, 2.28, 0.006),
      this.wallFadeUpperMat,
      MAX_WALL_PANELS,
    );
    this.wallFadeUpperInst.count = 0;
    this.wallFadeUpperInst.renderOrder = 8;
    this.wallFadeUpperInst.frustumCulled = false;
    this.wallFadeUpperInst.raycast = NOOP_RAYCAST;

    this.wallFadeLowerMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.74,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.wallFadeLowerInst = new THREE.InstancedMesh(
      getBoxGeom(0.99, 1.09, 0.005),
      this.wallFadeLowerMat,
      MAX_WALL_PANELS,
    );
    this.wallFadeLowerInst.count = 0;
    this.wallFadeLowerInst.renderOrder = 8;
    this.wallFadeLowerInst.frustumCulled = false;
    this.wallFadeLowerInst.raycast = NOOP_RAYCAST;

    this.group.add(
      this.wallUpperInst,
      this.wallLowerInst,
      this.wallFadeUpperInst,
      this.wallFadeLowerInst,
    );

    // 5b. InstancedMesh for Edge-Based Interior Walls (full-height opaque + full-height translucent fade)
    this.intWallBodyMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 });
    this.intWallBodyInst = new THREE.InstancedMesh(
      getBoxGeom(1, 1, 1),
      this.intWallBodyMat,
      MAX_INT_WALL_PARTS,
    );
    this.intWallBodyInst.count = 0;
    this.intWallBodyInst.castShadow = true;
    this.intWallBodyInst.receiveShadow = true;
    this.intWallBodyInst.frustumCulled = false;
    this.intWallBodyInst.raycast = NOOP_RAYCAST;

    this.intWallAccentMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.48 });
    this.intWallAccentInst = new THREE.InstancedMesh(
      getBoxGeom(1, 1, 1),
      this.intWallAccentMat,
      MAX_INT_WALL_ACCENTS,
    );
    this.intWallAccentInst.count = 0;
    this.intWallAccentInst.receiveShadow = true;
    this.intWallAccentInst.frustumCulled = false;
    this.intWallAccentInst.raycast = NOOP_RAYCAST;

    this.intWallFadeBodyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.82,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.intWallFadeBodyInst = new THREE.InstancedMesh(
      getBoxGeom(1, 1, 1),
      this.intWallFadeBodyMat,
      MAX_INT_WALL_PARTS,
    );
    this.intWallFadeBodyInst.count = 0;
    this.intWallFadeBodyInst.renderOrder = 7;
    this.intWallFadeBodyInst.frustumCulled = false;
    this.intWallFadeBodyInst.raycast = NOOP_RAYCAST;

    this.intWallFadeAccentMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.48,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    this.intWallFadeAccentInst = new THREE.InstancedMesh(
      getBoxGeom(1, 1, 1),
      this.intWallFadeAccentMat,
      MAX_INT_WALL_ACCENTS,
    );
    this.intWallFadeAccentInst.count = 0;
    this.intWallFadeAccentInst.renderOrder = 7;
    this.intWallFadeAccentInst.frustumCulled = false;
    this.intWallFadeAccentInst.raycast = NOOP_RAYCAST;

    this.group.add(
      this.intWallBodyInst,
      this.intWallAccentInst,
      this.intWallFadeBodyInst,
      this.intWallFadeAccentInst,
    );

    // 6. Entrance Mat & OPEN/CLOSED Signpost
    this.entranceMatMesh = makeMesh(
      getBoxGeom(1.8, 0.03, 1.1),
      getStandardMat({ color: '#b91c1c', roughness: 0.9 }),
      { pos: [1.5, 0.02, 4.9], receiveShadow: true },
    );
    this.group.add(this.entranceMatMesh);

    this.openSignGroup = new THREE.Group();
    const postGeom = getCylinderGeom(0.04, 0.04, 0.7, 6);
    const postMat = getStandardMat({ color: '#78350f' });
    this.openSignBoardMesh = makeMesh(
      getBoxGeom(1.05, 0.42, 0.08),
      getStandardMat({ color: '#14532d', emissive: '#22c55e', emissiveIntensity: 0.45 }),
      { pos: [0, 0.15, 0], castShadow: true },
    );
    this.openSignGroup.add(
      makeMesh(postGeom, postMat, { pos: [-0.42, 0, 0], castShadow: true }),
      makeMesh(postGeom, postMat, { pos: [0.42, 0, 0], castShadow: true }),
      this.openSignBoardMesh,
    );
    this.group.add(this.openSignGroup);

    // 7. Hanging Pendant Lamps (static)
    const cordGeom = getCylinderGeom(0.02, 0.02, 0.5, 6);
    const cordMat = getStandardMat({ color: '#1e293b' });
    const shadeGeom = getCylinderGeom(0.04, 0.26, 0.22, 10);
    const shadeMat = getStandardMat({ color: '#f59e0b', metalness: 0.3, roughness: 0.4 });
    const bulbGeom = getSphereGeom(0.08, 8, 8);
    const bulbMat = getStandardMat({ color: '#fef08a', emissive: '#facc15', emissiveIntensity: 1.2 });
    for (const lx of [-2.2, 0.8, 3.8]) {
      const lg = new THREE.Group();
      lg.position.set(lx, 3.1, 1.2);
      lg.add(
        makeMesh(cordGeom, cordMat, { pos: [0, 0.25, 0] }),
        makeMesh(shadeGeom, shadeMat, { castShadow: true }),
        makeMesh(bulbGeom, bulbMat, { pos: [0, -0.06, 0] }),
      );
      this.group.add(lg);
    }

    // 8. Rush Hour Neon Sign
    this.rushHourSignGroup = new THREE.Group();
    this.rushHourSignGroup.visible = false;
    this.rushHourSignGroup.add(
      makeMesh(
        getBoxGeom(2.3, 0.48, 0.08),
        getStandardMat({ color: '#7f1d1d', emissive: '#ef4444', emissiveIntensity: 1.2 }),
      ),
    );
    this.group.add(this.rushHourSignGroup);

    // 9. Staff Board on back wall (Menu & Review wall boards removed)
    this.setupInteractiveBoard(this.staffBoardGroup, [2.25, 2.05, -5.46], 'staff_board', 'staff', 'staff', () => {
      const g = new THREE.Group();
      g.add(
        makeMesh(getBoxGeom(1.65, 1.05, 0.12), getStandardMat({ color: '#78350f', roughness: 0.7 }), {
          castShadow: true,
        }),
        makeMesh(
          getBoxGeom(1.48, 0.88, 0.03),
          getStandardMat({ color: '#312e81', emissive: '#4f46e5', emissiveIntensity: 0.35 }),
          { pos: [0, 0, 0.07] },
        ),
      );
      return { group: g };
    });

    // 10. Exterior Decorative Potted Bushes (repositioned dynamically with expansion)
    const potGeom = getCylinderGeom(0.35, 0.26, 0.5, 8);
    const potMat = getStandardMat({ color: '#b45309', roughness: 0.8 });
    const bushGeom = getDodecahedronGeom(0.45, 0);
    const bushMat = getStandardMat({ color: '#15803d', roughness: 0.85 });
    for (let i = 0; i < 3; i++) {
      const bg = new THREE.Group();
      bg.add(
        makeMesh(potGeom, potMat, { pos: [0, 0.25, 0], castShadow: true }),
        makeMesh(bushGeom, bushMat, { pos: [0, 0.72, 0], castShadow: true }),
      );
      this.group.add(bg);
      this.outerPots.push(bg);
    }

    this.applyRoomBounds(BISTRO_GRID_WIDTH, BISTRO_GRID_HEIGHT);
  }

  private applyRoomBounds(gridW: number, gridH: number): void {
    const boundsSig = `${gridW}x${gridH}`;
    if (this.lastBoundsSig === boundsSig) return;
    this.lastBoundsSig = boundsSig;

    const halfW = gridW / 2;
    const halfD = gridH / 2;
    const wallT = BISTRO_BOUNDS.wallThickness;

    this.grassMesh.scale.set(gridW + 2.4, 1, gridH + 2.4);
    this.diningFloorMesh.scale.set(gridW, 1, gridH);
    this.kitchenFloorMesh.position.set(-halfW + 3.0, 0.005, -halfD + 3.5);

    this.backUpperWallMesh.scale.set(gridW + wallT, 1, 1);
    this.backUpperWallMesh.position.set(-wallT / 2, 2.25, -halfD - (wallT + 0.02) / 2);

    this.leftUpperWallMesh.scale.set(1, 1, gridH + 0.02);
    this.leftUpperWallMesh.position.set(-halfW - (wallT + 0.02) / 2, 2.25, -0.01);

    this.backLowerWallMesh.scale.set(gridW + wallT, 1, 1);
    this.backLowerWallMesh.position.set(-wallT / 2, 0.55, -halfD - wallT / 2);

    this.leftLowerWallMesh.scale.set(1, 1, gridH);
    this.leftLowerWallMesh.position.set(-halfW - wallT / 2, 0.55, 0);

    const entTileGx = Math.min(gridW - 2, 8);
    const entWorld = gridToWorldCenter(entTileGx, gridH - 1, 1, 1, gridW, gridH);
    this.entranceMatMesh.position.set(entWorld.x, 0.02, halfD - 0.55);
    this.openSignGroup.position.set(entWorld.x, 0.35, halfD + 0.16);
    this.rushHourSignGroup.position.set(-2.0, 2.85, -halfD + 0.02);
    this.staffBoardGroup.position.set(2.25, 2.05, -halfD + 0.04);

    const potCoords: [number, number, number][] = [
      [-halfW - 0.75, 0, halfD - 0.3],
      [halfW + 0.6, 0, halfD - 0.3],
      [halfW + 0.6, 0, -halfD + 0.3],
    ];
    this.outerPots.forEach((p, idx) => {
      const c = potCoords[idx];
      if (c) p.position.set(c[0], c[1], c[2]);
    });
  }

  private setupInteractiveBoard(
    group: THREE.Group,
    pos: [number, number, number],
    assetId: 'staff_board',
    hoverKind: EnvHoverKind,
    drawer: BistroDrawerTab,
    createFallback: () => { group: THREE.Group },
  ): void {
    group.position.set(pos[0], pos[1], pos[2]);
    group.userData.__envBoard = { hoverKind, drawer };
    this.cancelGlbFns.push(mountAssetSlotIntoGroup(group, assetId, createFallback));
    this.group.add(group);
    this.interactiveRoots.push(group);
  }

  setHover(kind: EnvHoverKind): void {
    this.hovered = kind;
  }

  getHover(): EnvHoverKind {
    return this.hovered;
  }

  syncState(
    restaurant: RestaurantState,
    layout: BistroLayoutState,
    _marketByItem: Record<string, MarketItemSnapshot>,
    isRushHour: boolean,
    wallViewMode: WallViewMode = 'cutaway',
    cameraPos?: THREE.Vector3,
  ): void {
    this.staffCount = restaurant.staffRoster.length;
    this.staffAssignedCount = restaurant.staffRoster.filter((s) => s.assigned).length;

    const dims = getLayoutGridSize(layout);
    this.applyRoomBounds(dims.width, dims.height);

    const isOpen = restaurant.operatingStatus !== 'CLOSED';
    if (this.lastOpen !== isOpen) {
      this.lastOpen = isOpen;
      this.openSignBoardMesh.material = getStandardMat({
        color: isOpen ? '#14532d' : '#7f1d1d',
        emissive: isOpen ? '#22c55e' : '#ef4444',
        emissiveIntensity: 0.45,
      });
    }

    if (this.lastRushHour !== isRushHour) {
      this.lastRushHour = isRushHour;
      this.rushHourSignGroup.visible = isRushHour;
    }

    const camX = cameraPos?.x ?? 16;
    const camZ = cameraPos?.z ?? 17;
    const camLen = Math.hypot(camX, camZ) || 1;
    const camDirX = camX / camLen;
    const camDirZ = camZ / camLen;
    const camOctant =
      wallViewMode === 'cutaway' ? Math.round((Math.atan2(camDirX, camDirZ) * 4) / Math.PI) : 0;

    // Update dynamic surface materials & InstancedMesh tiles/walls/panels only when layout or view mode changes
    const layoutSig = JSON.stringify({
      gw: dims.width,
      gh: dims.height,
      s: layout.surfaces,
      ft: layout.floorTiles ?? {},
      wp: layout.wallPanels ?? {},
      w: layout.walls ?? {},
      vm: wallViewMode,
      co: camOctant,
    });
    if (layoutSig === this.lastLayoutSig) return;
    this.lastLayoutSig = layoutSig;

    const diningSurf = SURFACE_BY_ID[layout.surfaces.diningFloor];
    const kitchenSurf = SURFACE_BY_ID[layout.surfaces.kitchenTile];
    const wallSurf = SURFACE_BY_ID[layout.surfaces.wallStyle];

    this.diningFloorMesh.material = getStandardMat({
      color: diningSurf?.primaryHex ?? '#8c5832',
      roughness: 0.8,
    });
    this.kitchenFloorMesh.material = getStandardMat({
      color: kitchenSurf?.primaryHex ?? '#31363f',
      roughness: 0.65,
    });
    this.backUpperWallMesh.material = getStandardMat({
      color: wallSurf?.primaryHex ?? '#fef3c7',
      roughness: 0.85,
    });
    this.leftUpperWallMesh.material = getStandardMat({
      color: wallSurf?.primaryHex ?? '#fde68a',
      roughness: 0.85,
    });
    const wainscotMat = getStandardMat({
      color: wallSurf?.secondaryHex ?? '#92400e',
      roughness: 0.75,
    });
    this.backLowerWallMesh.material = wainscotMat;
    this.leftLowerWallMesh.material = wainscotMat;

    // 0. Build wall lookup + blockedEdges + X-ray fade metadata (walls keep full height for wall decor)
    const placedWalls = layout.walls ?? {};
    const blockedEdges = new Set<string>();
    const edgeMeta = new Map<string, { wallH: number; faded: boolean }>();

    const computeRealWallHeight = (kind: InteriorWallKind): number =>
      kind === 'half' ? 1.12 : 3.2;

    const shouldFadeEdge = (wx: number, wz: number): boolean => {
      if (wallViewMode === 'full') return false;
      if (wallViewMode === 'low') return true;
      return wx * camDirX + wz * camDirZ >= -1.2;
    };

    // 1. Update InstancedMesh Interior Edge Walls (solid vs translucent X-ray)
    let bodyIdx = 0;
    let accentIdx = 0;
    let fadeBodyIdx = 0;
    let fadeAccentIdx = 0;

    const pushWallBody = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rotY: number,
      hex: string,
      faded: boolean,
    ) => {
      if (sy <= 0.01) return;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.set(sx, sy, sz);
      this.dummy.updateMatrix();
      this.tmpColor.set(hex);
      if (faded) {
        if (fadeBodyIdx >= MAX_INT_WALL_PARTS) return;
        this.intWallFadeBodyInst.setMatrixAt(fadeBodyIdx, this.dummy.matrix);
        this.intWallFadeBodyInst.setColorAt(fadeBodyIdx, this.tmpColor);
        fadeBodyIdx += 1;
      } else {
        if (bodyIdx >= MAX_INT_WALL_PARTS) return;
        this.intWallBodyInst.setMatrixAt(bodyIdx, this.dummy.matrix);
        this.intWallBodyInst.setColorAt(bodyIdx, this.tmpColor);
        bodyIdx += 1;
      }
    };

    const pushWallAccent = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rotY: number,
      hex: string,
      faded: boolean,
    ) => {
      if (sy <= 0.01) return;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.set(sx, sy, sz);
      this.dummy.updateMatrix();
      this.tmpColor.set(hex);
      if (faded) {
        if (fadeAccentIdx >= MAX_INT_WALL_ACCENTS) return;
        this.intWallFadeAccentInst.setMatrixAt(fadeAccentIdx, this.dummy.matrix);
        this.intWallFadeAccentInst.setColorAt(fadeAccentIdx, this.tmpColor);
        fadeAccentIdx += 1;
      } else {
        if (accentIdx >= MAX_INT_WALL_ACCENTS) return;
        this.intWallAccentInst.setMatrixAt(accentIdx, this.dummy.matrix);
        this.intWallAccentInst.setColorAt(accentIdx, this.tmpColor);
        accentIdx += 1;
      }
    };

    const vertexIncidents = new Map<
      string,
      { vx: number; vz: number; maxH: number; count: number; color: string; allFaded: boolean }
    >();
    const noteVertex = (vx: number, vz: number, h: number, color: string, faded: boolean) => {
      const k = `${vx},${vz}`;
      const existing = vertexIncidents.get(k);
      if (existing) {
        existing.count += 1;
        if (h > existing.maxH) existing.maxH = h;
        existing.allFaded = existing.allFaded && faded;
      } else {
        vertexIncidents.set(k, { vx, vz, maxH: h, count: 1, color, allFaded: faded });
      }
    };

    for (const [edgeKey, wallAssetId] of Object.entries(placedWalls)) {
      const spec = WALL_EDGE_BY_ID[wallAssetId];
      if (!spec || !isValidInteriorWallEdge(edgeKey, dims.width, dims.height)) continue;
      const center = wallEdgeToWorldCenter(edgeKey, dims.width, dims.height);
      const parsed = parseWallEdgeKey(edgeKey);
      if (!center || !parsed) continue;
      if (spec.blocksMovement) blockedEdges.add(edgeKey);

      const rotY = center.orient === 'v' ? Math.PI / 2 : 0;
      const wallH = computeRealWallHeight(spec.kind);
      const faded = shouldFadeEdge(center.x, center.z);
      edgeMeta.set(edgeKey, { wallH, faded });

      if (spec.kind === 'solid') {
        pushWallBody(center.x, wallH / 2, center.z, 1.0, wallH, 0.14, rotY, spec.primaryHex, faded);
        pushWallAccent(center.x, wallH + 0.02, center.z, 1.02, 0.04, 0.17, rotY, spec.accentHex, faded);
      } else if (spec.kind === 'half') {
        pushWallBody(center.x, wallH / 2, center.z, 1.0, wallH, 0.14, rotY, spec.primaryHex, faded);
        pushWallAccent(center.x, wallH + 0.025, center.z, 1.0, 0.05, 0.18, rotY, spec.accentHex, faded);
      } else if (spec.kind === 'door') {
        const jambOff = 0.42;
        const jdx = center.orient === 'h' ? jambOff : 0;
        const jdz = center.orient === 'v' ? jambOff : 0;
        pushWallBody(center.x - jdx, wallH / 2, center.z - jdz, 0.16, wallH, 0.16, rotY, spec.primaryHex, faded);
        pushWallBody(center.x + jdx, wallH / 2, center.z + jdz, 0.16, wallH, 0.16, rotY, spec.primaryHex, faded);
        pushWallBody(center.x, 2.75, center.z, 1.0, 0.9, 0.14, rotY, spec.primaryHex, faded);
        pushWallAccent(center.x, 0.022, center.z, 0.68, 0.015, 0.18, rotY, spec.accentHex, false);
      } else {
        // pass_window: waist-high service wall + pass shelf + upper header (translucent when faded)
        pushWallBody(center.x, 0.525, center.z, 1.0, 1.05, 0.16, rotY, spec.primaryHex, faded);
        pushWallAccent(center.x, 1.08, center.z, 1.0, 0.06, 0.24, rotY, spec.accentHex, faded);
        pushWallBody(center.x, 2.75, center.z, 1.0, 0.9, 0.14, rotY, spec.primaryHex, faded);
      }

      if (parsed.orient === 'h') {
        noteVertex(parsed.gx, parsed.gz, wallH, spec.primaryHex, faded);
        noteVertex(parsed.gx + 1, parsed.gz, wallH, spec.primaryHex, faded);
      } else {
        noteVertex(parsed.gx, parsed.gz, wallH, spec.primaryHex, faded);
        noteVertex(parsed.gx, parsed.gz + 1, wallH, spec.primaryHex, faded);
      }
    }

    // Corner junction pillars & clean wall endcaps at grid vertices (vx, vz)
    for (const v of vertexIncidents.values()) {
      const touchesOuterShell = v.vx === 0 || v.vz === 0;
      if (v.count >= 2 || touchesOuterShell || v.count === 1) {
        const px = v.vx - dims.halfW;
        const pz = v.vz - dims.halfD;
        pushWallBody(px, v.maxH / 2, pz, 0.17, v.maxH, 0.17, 0, v.color, v.allFaded);
      }
    }

    this.intWallBodyInst.count = bodyIdx;
    this.intWallAccentInst.count = accentIdx;
    this.intWallFadeBodyInst.count = fadeBodyIdx;
    this.intWallFadeAccentInst.count = fadeAccentIdx;
    this.intWallBodyInst.instanceMatrix.needsUpdate = true;
    this.intWallAccentInst.instanceMatrix.needsUpdate = true;
    this.intWallFadeBodyInst.instanceMatrix.needsUpdate = true;
    this.intWallFadeAccentInst.instanceMatrix.needsUpdate = true;
    if (this.intWallBodyInst.instanceColor) this.intWallBodyInst.instanceColor.needsUpdate = true;
    if (this.intWallAccentInst.instanceColor) this.intWallAccentInst.instanceColor.needsUpdate = true;
    if (this.intWallFadeBodyInst.instanceColor) this.intWallFadeBodyInst.instanceColor.needsUpdate = true;
    if (this.intWallFadeAccentInst.instanceColor) this.intWallFadeAccentInst.instanceColor.needsUpdate = true;

    // 2. Update InstancedMesh for Connected 1x1 Floor Tiles (16-state N/E/S/W autotile)
    const floorTileMap = layout.floorTiles ?? {};
    const getTileSurf = (tx: number, tz: number): string | null => floorTileMap[`${tx},${tz}`] ?? null;

    let tileIdx = 0;
    if (layout.floorTiles) {
      for (const [k, surfId] of Object.entries(layout.floorTiles)) {
        if (tileIdx >= MAX_FLOOR_TILES) break;
        const [gxStr, gzStr] = k.split(',');
        const gx = Number(gxStr);
        const gz = Number(gzStr);
        const surf = SURFACE_BY_ID[surfId];
        if (!surf || !Number.isInteger(gx) || !Number.isInteger(gz)) continue;
        const wc = gridToWorldCenter(gx, gz, 1, 1, dims.width, dims.height);
        const useAlt =
          (surf.id === 'terracotta_checker' || surf.id === 'cream_mosaic') && (gx + gz) % 2 === 1;
        this.dummy.position.set(wc.x, 0.017, wc.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.floorTilesInst.setMatrixAt(tileIdx, this.dummy.matrix);
        this.tmpColor.set(useAlt ? surf.secondaryHex : surf.primaryHex);
        this.floorTilesInst.setColorAt(tileIdx, this.tmpColor);

        const mask = computeFloorConnectedMask(gx, gz, surf.id, getTileSurf, blockedEdges);
        this.floorConnectAttr.setX(tileIdx, mask);
        tileIdx += 1;
      }
    }
    this.floorTilesInst.count = tileIdx;
    this.floorConnectAttr.needsUpdate = true;
    this.floorTilesInst.instanceMatrix.needsUpdate = true;
    if (this.floorTilesInst.instanceColor) this.floorTilesInst.instanceColor.needsUpdate = true;

    // 3. Update InstancedMesh for 1m Wallpaper Panels (outer shell + interior edge walls)
    let panelIdx = 0;
    let fadePanelIdx = 0;
    const pushWallpaperPanel = (
      lowerPos: [number, number, number],
      lowerScale: [number, number, number],
      upperPos: [number, number, number],
      upperScale: [number, number, number],
      rotY: number,
      primaryHex: string,
      secondaryHex: string,
      faded: boolean,
    ) => {
      const idx = faded ? fadePanelIdx : panelIdx;
      if (idx >= MAX_WALL_PANELS) return;
      const uInst = faded ? this.wallFadeUpperInst : this.wallUpperInst;
      const lInst = faded ? this.wallFadeLowerInst : this.wallLowerInst;

      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.position.set(lowerPos[0], lowerPos[1], lowerPos[2]);
      this.dummy.scale.set(lowerScale[0], lowerScale[1], lowerScale[2]);
      this.dummy.updateMatrix();
      lInst.setMatrixAt(idx, this.dummy.matrix);

      this.dummy.position.set(upperPos[0], upperPos[1], upperPos[2]);
      this.dummy.scale.set(upperScale[0], upperScale[1], upperScale[2]);
      this.dummy.updateMatrix();
      uInst.setMatrixAt(idx, this.dummy.matrix);

      this.tmpColor.set(primaryHex);
      uInst.setColorAt(idx, this.tmpColor);
      this.tmpColor.set(secondaryHex);
      lInst.setColorAt(idx, this.tmpColor);

      if (faded) fadePanelIdx += 1;
      else panelIdx += 1;
    };

    if (layout.wallPanels) {
      for (const [k, surfId] of Object.entries(layout.wallPanels)) {
        const surf = SURFACE_BY_ID[surfId];
        if (!surf || surf.slot !== 'wallStyle') continue;
        const parsed = parseWallPanelKey(k, dims.width, dims.height);
        if (!parsed) continue;

        if (parsed.kind === 'back') {
          const posAlong = -dims.halfW + 0.5 + parsed.gx;
          pushWallpaperPanel(
            [posAlong, 0.55, -dims.halfD + 0.003],
            [1, 1, 1],
            [posAlong, 2.25, -dims.halfD - 0.016],
            [1, 1, 1],
            0,
            surf.primaryHex,
            surf.secondaryHex,
            false,
          );
        } else if (parsed.kind === 'left') {
          const posAlong = -dims.halfD + 0.5 + parsed.gz;
          pushWallpaperPanel(
            [-dims.halfW + 0.003, 0.55, posAlong],
            [1, 1, 1],
            [-dims.halfW - 0.016, 2.25, posAlong],
            [1, 1, 1],
            Math.PI / 2,
            surf.primaryHex,
            surf.secondaryHex,
            false,
          );
        } else {
          if (!placedWalls[parsed.edgeKey]) continue;
          const ec = wallEdgeToWorldCenter(parsed.edgeKey, dims.width, dims.height);
          const meta = edgeMeta.get(parsed.edgeKey);
          const wh = meta?.wallH ?? 3.2;
          const faded = meta?.faded ?? false;
          if (!ec || wh < 0.3) continue;
          const lowerH = Math.min(1.09, wh * 0.48);
          const upperH = Math.max(0, wh - lowerH);
          const rotY = parsed.orient === 'v' ? Math.PI / 2 : 0;
          const offset = 0.075;
          const ox = parsed.orient === 'v' ? (parsed.side === 'w' ? -offset : offset) : 0;
          const oz = parsed.orient === 'h' ? (parsed.side === 'n' ? -offset : offset) : 0;

          pushWallpaperPanel(
            [ec.x + ox, lowerH / 2, ec.z + oz],
            [0.96, lowerH / 1.09, 1],
            [ec.x + ox, lowerH + upperH / 2, ec.z + oz],
            [0.96, upperH > 0.02 ? upperH / 2.28 : 0.001, 1],
            rotY,
            surf.primaryHex,
            surf.secondaryHex,
            faded,
          );
        }
      }
    }
    this.wallUpperInst.count = panelIdx;
    this.wallLowerInst.count = panelIdx;
    this.wallFadeUpperInst.count = fadePanelIdx;
    this.wallFadeLowerInst.count = fadePanelIdx;
    this.wallUpperInst.instanceMatrix.needsUpdate = true;
    this.wallLowerInst.instanceMatrix.needsUpdate = true;
    this.wallFadeUpperInst.instanceMatrix.needsUpdate = true;
    this.wallFadeLowerInst.instanceMatrix.needsUpdate = true;
    if (this.wallUpperInst.instanceColor) this.wallUpperInst.instanceColor.needsUpdate = true;
    if (this.wallLowerInst.instanceColor) this.wallLowerInst.instanceColor.needsUpdate = true;
    if (this.wallFadeUpperInst.instanceColor) this.wallFadeUpperInst.instanceColor.needsUpdate = true;
    if (this.wallFadeLowerInst.instanceColor) this.wallFadeLowerInst.instanceColor.needsUpdate = true;
  }

  syncOverlays(overlays: WorldOverlayManager, hideWorldHtml: boolean): void {
    if (hideWorldHtml) {
      overlays.removeByPrefix('env:');
      return;
    }

    const configs: OverlayConfig[] = [];
    const isOpen = this.lastOpen !== false;
    configs.push({
      key: 'env:open_sign',
      anchorObj: this.openSignGroup,
      localOffset: [0, 0.42, 0],
      distanceFactor: 15,
      zIndexRange: [10, 1],
      contentSig: `open:${isOpen ? 1 : 0}`,
      renderContent: (el) => {
        el.innerHTML = '';
        const div = document.createElement('div');
        div.className =
          'rounded-lg px-2 py-0.5 font-display text-[9px] font-extrabold tracking-wider text-white shadow border whitespace-nowrap';
        div.style.background = isOpen ? '#15803d' : '#b91c1c';
        div.style.borderColor = 'rgba(255,255,255,0.45)';
        div.textContent = isOpen ? '🟢 OPEN' : '🔴 CLOSED';
        el.appendChild(div);
      },
    });

    if (this.lastRushHour) {
      configs.push({
        key: 'env:rush_hour',
        anchorObj: this.rushHourSignGroup,
        localOffset: [0, 0, 0.08],
        distanceFactor: 14,
        zIndexRange: [10, 1],
        contentSig: 'rush:1',
        renderContent: (el) => {
          el.innerHTML = '';
          const div = document.createElement('div');
          div.className =
            'px-2 py-0.5 rounded-lg bg-[#c23b2b] border border-amber-200/70 text-[10px] font-extrabold tracking-wider text-amber-50 shadow animate-pulse whitespace-nowrap';
          div.textContent = '🔥 RUSH HOUR';
          el.appendChild(div);
        },
      });
    }

    if (this.hovered === 'staff') {
      const label = `👥 Quản lý Nhân sự (${this.staffAssignedCount}/${this.staffCount} trực ca)`;
      configs.push({
        key: 'env:staff_board',
        anchorObj: this.staffBoardGroup,
        localOffset: [0, 0.74, 0.15],
        distanceFactor: 14,
        zIndexRange: [10, 1],
        contentSig: `staff:${label}`,
        renderContent: (el) => {
          el.innerHTML = '';
          el.appendChild(elPill(label, { borderColor: 'var(--wine)' }));
        },
      });
    }

    overlays.syncNamespace('env:', configs);
  }

  dispose(): void {
    for (const cancel of this.cancelGlbFns) cancel();
    this.cancelGlbFns = [];
    clearChildSubtrees(this.staffBoardGroup);
    disposeSubtree(this.group);
    this.floorTileGeom.dispose();
    this.floorTileMat.dispose();
    this.wallUpperMat.dispose();
    this.wallLowerMat.dispose();
    this.wallFadeUpperMat.dispose();
    this.wallFadeLowerMat.dispose();
    this.intWallBodyMat.dispose();
    this.intWallAccentMat.dispose();
    this.intWallFadeBodyMat.dispose();
    this.intWallFadeAccentMat.dispose();
  }
}
