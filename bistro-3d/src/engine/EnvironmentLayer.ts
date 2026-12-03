import type { MarketItemSnapshot } from '@averoverse-market';
import { countLossMenuDishes, type RestaurantState } from '@averoverse-restaurant';
import {
  BISTRO_GRID_HEIGHT,
  BISTRO_GRID_WIDTH,
  computeFloorConnectedMask,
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
import { BISTRO_BOUNDS, STATION_ANCHORS } from '../scene/bistroLayout';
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
 * @brief Isometric Bistro architectural shell with InstancedMesh 1x1 floor tiles & 1m wallpaper panels.
 */

type EnvHoverKind = 'menu' | 'review' | 'staff' | null;

const MAX_FLOOR_TILES = BISTRO_GRID_WIDTH * BISTRO_GRID_HEIGHT;
const MAX_WALL_PANELS = 256;
const MAX_INT_WALL_PARTS = 560;
const MAX_INT_WALL_ACCENTS = 280;

export type WallViewMode = 'cutaway' | 'full' | 'low';

export class EnvironmentLayer {
  readonly group = new THREE.Group();
  readonly interactiveRoots: THREE.Object3D[] = [];

  private readonly diningFloorMesh: THREE.Mesh;
  private readonly kitchenFloorMesh: THREE.Mesh;
  private readonly backUpperWallMesh: THREE.Mesh;
  private readonly leftUpperWallMesh: THREE.Mesh;
  private readonly backLowerWallMesh: THREE.Mesh;
  private readonly leftLowerWallMesh: THREE.Mesh;
  private readonly openSignBoardMesh: THREE.Mesh;
  private readonly openSignGroup: THREE.Group;
  private readonly rushHourSignGroup: THREE.Group;

  private readonly floorTileGeom: THREE.BufferGeometry;
  private readonly floorConnectAttr: THREE.InstancedBufferAttribute;
  private readonly floorTilesInst: THREE.InstancedMesh;
  private readonly floorTileMat: THREE.MeshStandardMaterial;
  private readonly wallUpperInst: THREE.InstancedMesh;
  private readonly wallUpperMat: THREE.MeshStandardMaterial;
  private readonly wallLowerInst: THREE.InstancedMesh;
  private readonly wallLowerMat: THREE.MeshStandardMaterial;
  private readonly intWallBodyInst: THREE.InstancedMesh;
  private readonly intWallBodyMat: THREE.MeshStandardMaterial;
  private readonly intWallAccentInst: THREE.InstancedMesh;
  private readonly intWallAccentMat: THREE.MeshStandardMaterial;

  private readonly menuBoardGroup = new THREE.Group();
  private readonly reviewBoardGroup = new THREE.Group();
  private readonly staffBoardGroup = new THREE.Group();

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  private hovered: EnvHoverKind = null;
  private lastLayoutSig = '';
  private lastOpen: boolean | null = null;
  private lastLossCount = -1;
  private lastRushHour: boolean | null = null;
  private activeMenuLen = 0;
  private rating = 5;
  private gachaTickets = 0;
  private cancelGlbFns: Array<() => void> = [];

  constructor() {
    // 1. Exterior grass base (static)
    const grass = makeMesh(
      getBoxGeom(BISTRO_BOUNDS.width + 2.4, 0.32, BISTRO_BOUNDS.depth + 2.4),
      getStandardMat({ color: '#365314', roughness: 0.95 }),
      { pos: [0, -0.22, 0], receiveShadow: true },
    );
    grass.matrixAutoUpdate = false;
    grass.updateMatrix();
    this.group.add(grass);

    // 2. Dynamic Base Floors
    this.diningFloorMesh = makeMesh(
      getBoxGeom(BISTRO_BOUNDS.width, 0.08, BISTRO_BOUNDS.depth),
      getStandardMat({ color: '#8c5832', roughness: 0.8 }),
      { pos: [0, -0.04, 0], receiveShadow: true },
    );
    this.diningFloorMesh.matrixAutoUpdate = false;
    this.diningFloorMesh.updateMatrix();
    this.group.add(this.diningFloorMesh);

    this.kitchenFloorMesh = makeMesh(
      getBoxGeom(6.0, 0.02, 7.0),
      getStandardMat({ color: '#31363f', roughness: 0.65 }),
      { pos: [-4.0, 0.005, -2.0], receiveShadow: true },
    );
    this.kitchenFloorMesh.matrixAutoUpdate = false;
    this.kitchenFloorMesh.updateMatrix();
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

    // 4. Walls (flush strictly outside grid bounds [-7,+7] x [-5.5,+5.5])
    this.backUpperWallMesh = makeMesh(
      getBoxGeom(
        BISTRO_BOUNDS.width + BISTRO_BOUNDS.wallThickness,
        BISTRO_BOUNDS.wallHeight - 1.1,
        BISTRO_BOUNDS.wallThickness - 0.02,
      ),
      getStandardMat({ color: '#fef3c7', roughness: 0.85 }),
      {
        pos: [
          -BISTRO_BOUNDS.wallThickness / 2,
          2.25,
          -BISTRO_BOUNDS.halfD - (BISTRO_BOUNDS.wallThickness + 0.02) / 2,
        ],
        castShadow: true,
        receiveShadow: true,
      },
    );
    this.backUpperWallMesh.matrixAutoUpdate = false;
    this.backUpperWallMesh.updateMatrix();

    this.leftUpperWallMesh = makeMesh(
      getBoxGeom(
        BISTRO_BOUNDS.wallThickness - 0.02,
        BISTRO_BOUNDS.wallHeight - 1.1,
        BISTRO_BOUNDS.depth + 0.02,
      ),
      getStandardMat({ color: '#fde68a', roughness: 0.85 }),
      {
        pos: [-BISTRO_BOUNDS.halfW - (BISTRO_BOUNDS.wallThickness + 0.02) / 2, 2.25, -0.01],
        castShadow: true,
        receiveShadow: true,
      },
    );
    this.leftUpperWallMesh.matrixAutoUpdate = false;
    this.leftUpperWallMesh.updateMatrix();

    this.backLowerWallMesh = makeMesh(
      getBoxGeom(BISTRO_BOUNDS.width + BISTRO_BOUNDS.wallThickness, 1.1, BISTRO_BOUNDS.wallThickness),
      getStandardMat({ color: '#92400e', roughness: 0.75 }),
      {
        pos: [-BISTRO_BOUNDS.wallThickness / 2, 0.55, -BISTRO_BOUNDS.halfD - BISTRO_BOUNDS.wallThickness / 2],
        castShadow: true,
        receiveShadow: true,
      },
    );
    this.backLowerWallMesh.matrixAutoUpdate = false;
    this.backLowerWallMesh.updateMatrix();

    this.leftLowerWallMesh = makeMesh(
      getBoxGeom(BISTRO_BOUNDS.wallThickness, 1.1, BISTRO_BOUNDS.depth),
      getStandardMat({ color: '#92400e', roughness: 0.75 }),
      {
        pos: [-BISTRO_BOUNDS.halfW - BISTRO_BOUNDS.wallThickness / 2, 0.55, 0],
        castShadow: true,
        receiveShadow: true,
      },
    );
    this.leftLowerWallMesh.matrixAutoUpdate = false;
    this.leftLowerWallMesh.updateMatrix();

    this.group.add(
      this.backUpperWallMesh,
      this.leftUpperWallMesh,
      this.backLowerWallMesh,
      this.leftLowerWallMesh,
    );

    // 5. InstancedMesh for custom 1m Wallpaper Panels (2 draw calls total)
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

    this.group.add(this.wallUpperInst, this.wallLowerInst);

    // 5b. InstancedMesh for Edge-Based Interior Walls, Doors, Pass Windows & Corner Pillars (2 draw calls)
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

    this.group.add(this.intWallBodyInst, this.intWallAccentInst);

    // 6. Entrance Mat & OPEN/CLOSED Signpost
    const mat = makeMesh(
      getBoxGeom(1.8, 0.03, 1.1),
      getStandardMat({ color: '#b91c1c', roughness: 0.9 }),
      { pos: STATION_ANCHORS.entranceMat, receiveShadow: true },
    );
    this.group.add(mat);

    this.openSignGroup = new THREE.Group();
    this.openSignGroup.position.set(
      STATION_ANCHORS.entranceMat[0],
      0.35,
      STATION_ANCHORS.entranceMat[2] + 0.72,
    );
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
    this.rushHourSignGroup.position.set(-2.0, 2.85, -BISTRO_BOUNDS.halfD + 0.02);
    this.rushHourSignGroup.visible = false;
    this.rushHourSignGroup.add(
      makeMesh(
        getBoxGeom(2.3, 0.48, 0.08),
        getStandardMat({ color: '#7f1d1d', emissive: '#ef4444', emissiveIntensity: 1.2 }),
      ),
    );
    this.group.add(this.rushHourSignGroup);

    // 9. Interactive Wall Boards (Menu, Review, Staff)
    this.setupInteractiveBoard(this.menuBoardGroup, STATION_ANCHORS.menuBoard, 'menu_board', 'menu', 'menu', () => {
      const g = new THREE.Group();
      g.add(
        makeMesh(getBoxGeom(0.12, 1.25, 1.85), getStandardMat({ color: '#78350f', roughness: 0.7 }), {
          castShadow: true,
        }),
        makeMesh(
          getBoxGeom(0.03, 1.08, 1.68),
          getStandardMat({ color: '#1e293b', emissive: '#0f172a', emissiveIntensity: 0.2 }),
          { pos: [0.07, 0, 0] },
        ),
      );
      return { group: g };
    });

    this.setupInteractiveBoard(this.reviewBoardGroup, STATION_ANCHORS.reviewBoard, 'review_board', 'review', 'social', () => {
      const g = new THREE.Group();
      g.add(
        makeMesh(getBoxGeom(0.12, 1.05, 1.45), getStandardMat({ color: '#78350f', roughness: 0.7 }), {
          castShadow: true,
        }),
        makeMesh(
          getBoxGeom(0.03, 0.88, 1.28),
          getStandardMat({ color: '#fef3c7', emissive: '#000000', emissiveIntensity: 0.25 }),
          { pos: [0.07, 0, 0] },
        ),
      );
      return { group: g };
    });

    this.setupInteractiveBoard(this.staffBoardGroup, STATION_ANCHORS.staffBoard, 'staff_board', 'staff', 'gacha', () => {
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

    // 10. Exterior Decorative Potted Bushes (static)
    const potGeom = getCylinderGeom(0.35, 0.26, 0.5, 8);
    const potMat = getStandardMat({ color: '#b45309', roughness: 0.8 });
    const bushGeom = getDodecahedronGeom(0.45, 0);
    const bushMat = getStandardMat({ color: '#15803d', roughness: 0.85 });
    for (const pos of [
      [-7.75, 0, 5.2],
      [7.6, 0, 5.2],
      [7.6, 0, -5.2],
    ] as [number, number, number][]) {
      const bg = new THREE.Group();
      bg.position.set(pos[0], pos[1], pos[2]);
      bg.add(
        makeMesh(potGeom, potMat, { pos: [0, 0.25, 0], castShadow: true }),
        makeMesh(bushGeom, bushMat, { pos: [0, 0.72, 0], castShadow: true }),
      );
      this.group.add(bg);
    }
  }

  private setupInteractiveBoard(
    group: THREE.Group,
    pos: [number, number, number],
    assetId: 'menu_board' | 'review_board' | 'staff_board',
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
    marketByItem: Record<string, MarketItemSnapshot>,
    isRushHour: boolean,
    wallViewMode: WallViewMode = 'cutaway',
    cameraPos?: THREE.Vector3,
  ): void {
    this.activeMenuLen = restaurant.activeMenu.length;
    this.rating = restaurant.rating;
    this.gachaTickets = restaurant.gachaTickets;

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

    const prices: Record<string, number> = {};
    for (const [id, snap] of Object.entries(marketByItem)) {
      prices[id] = snap.buyPriceVnd;
    }
    const lossCount = countLossMenuDishes(restaurant.activeMenu, prices);
    if (this.lastLossCount !== lossCount) {
      this.lastLossCount = lossCount;
      // Update procedural fallback face if present
      const faceMesh = this.menuBoardGroup.children[0]?.children[1] as THREE.Mesh | undefined;
      if (faceMesh && faceMesh.isMesh) {
        faceMesh.material = getStandardMat({
          color: '#1e293b',
          emissive: lossCount > 0 ? '#991b1b' : '#0f172a',
          emissiveIntensity: lossCount > 0 ? 0.55 : 0.2,
        });
      }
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

    // 0. Build wall lookup + blockedEdges for connected floor masks and cutaway heights
    const placedWalls = layout.walls ?? {};
    const blockedEdges = new Set<string>();
    const edgeHeights = new Map<string, number>();

    const computeEdgeTargetHeight = (kind: InteriorWallKind, wx: number, wz: number): number => {
      if (wallViewMode === 'low') {
        return kind === 'half' ? 0.36 : 0.44;
      }
      if (wallViewMode === 'full') {
        return kind === 'half' ? 1.12 : 3.2;
      }
      // cutaway mode: Foreground walls toward camera sit low (~0.62m), background walls mid-height (~1.38m)
      const isForeground = wx * camDirX + wz * camDirZ >= -1.2;
      if (isForeground) {
        return kind === 'half' ? 0.56 : 0.62;
      }
      if (kind === 'half') return 1.05;
      if (kind === 'pass_window') return 0.98;
      return 1.38;
    };

    // 1. Update InstancedMesh Interior Edge Walls + Door Frames + Pass Windows + Corner Pillars
    let bodyIdx = 0;
    let accentIdx = 0;

    const pushWallBody = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rotY: number,
      hex: string,
    ) => {
      if (bodyIdx >= MAX_INT_WALL_PARTS || sy <= 0.01) return;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.set(sx, sy, sz);
      this.dummy.updateMatrix();
      this.intWallBodyInst.setMatrixAt(bodyIdx, this.dummy.matrix);
      this.tmpColor.set(hex);
      this.intWallBodyInst.setColorAt(bodyIdx, this.tmpColor);
      bodyIdx += 1;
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
    ) => {
      if (accentIdx >= MAX_INT_WALL_ACCENTS || sy <= 0.01) return;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, rotY, 0);
      this.dummy.scale.set(sx, sy, sz);
      this.dummy.updateMatrix();
      this.intWallAccentInst.setMatrixAt(accentIdx, this.dummy.matrix);
      this.tmpColor.set(hex);
      this.intWallAccentInst.setColorAt(accentIdx, this.tmpColor);
      accentIdx += 1;
    };

    const vertexIncidents = new Map<
      string,
      { vx: number; vz: number; maxH: number; count: number; color: string }
    >();
    const noteVertex = (vx: number, vz: number, h: number, color: string) => {
      const k = `${vx},${vz}`;
      const existing = vertexIncidents.get(k);
      if (existing) {
        existing.count += 1;
        if (h > existing.maxH) existing.maxH = h;
      } else {
        vertexIncidents.set(k, { vx, vz, maxH: h, count: 1, color });
      }
    };

    for (const [edgeKey, wallAssetId] of Object.entries(placedWalls)) {
      const spec = WALL_EDGE_BY_ID[wallAssetId];
      if (!spec || !isValidInteriorWallEdge(edgeKey)) continue;
      const center = wallEdgeToWorldCenter(edgeKey);
      const parsed = parseWallEdgeKey(edgeKey);
      if (!center || !parsed) continue;
      if (spec.blocksMovement) blockedEdges.add(edgeKey);

      const rotY = center.orient === 'v' ? Math.PI / 2 : 0;
      const wallH = computeEdgeTargetHeight(spec.kind, center.x, center.z);
      edgeHeights.set(edgeKey, wallH);

      if (spec.kind === 'solid') {
        pushWallBody(center.x, wallH / 2, center.z, 1.0, wallH, 0.14, rotY, spec.primaryHex);
        pushWallAccent(center.x, wallH + 0.02, center.z, 1.02, 0.04, 0.17, rotY, spec.accentHex);
      } else if (spec.kind === 'half') {
        pushWallBody(center.x, wallH / 2, center.z, 1.0, wallH, 0.14, rotY, spec.primaryHex);
        pushWallAccent(center.x, wallH + 0.025, center.z, 1.0, 0.05, 0.18, rotY, spec.accentHex);
      } else if (spec.kind === 'door') {
        // Left & right door jambs centered cleanly along edge (open center passage!)
        const jambOff = 0.42;
        const jdx = center.orient === 'h' ? jambOff : 0;
        const jdz = center.orient === 'v' ? jambOff : 0;
        pushWallBody(center.x - jdx, wallH / 2, center.z - jdz, 0.16, wallH, 0.16, rotY, spec.primaryHex);
        pushWallBody(center.x + jdx, wallH / 2, center.z + jdz, 0.16, wallH, 0.16, rotY, spec.primaryHex);
        // Header transom only when wall is in full height mode
        if (wallViewMode === 'full' && wallH > 2.4) {
          pushWallBody(center.x, wallH - 0.45, center.z, 1.0, 0.9, 0.14, rotY, spec.primaryHex);
        }
        // Subtle brass threshold floor plate so doorway reads clearly even in cutaway/low views
        pushWallAccent(center.x, 0.022, center.z, 0.68, 0.015, 0.18, rotY, spec.accentHex);
      } else {
        // pass_window: waist-high service wall + prominent yellow pass shelf + upper header when full height
        pushWallBody(center.x, wallH / 2, center.z, 1.0, wallH, 0.16, rotY, spec.primaryHex);
        pushWallAccent(center.x, wallH + 0.03, center.z, 1.0, 0.06, 0.24, rotY, spec.accentHex);
        if (wallViewMode === 'full') {
          pushWallBody(center.x, 2.75, center.z, 1.0, 0.9, 0.14, rotY, spec.primaryHex);
        }
      }

      if (parsed.orient === 'h') {
        noteVertex(parsed.gx, parsed.gz, wallH, spec.primaryHex);
        noteVertex(parsed.gx + 1, parsed.gz, wallH, spec.primaryHex);
      } else {
        noteVertex(parsed.gx, parsed.gz, wallH, spec.primaryHex);
        noteVertex(parsed.gx, parsed.gz + 1, wallH, spec.primaryHex);
      }
    }

    // Corner junction pillars & clean wall endcaps at grid vertices (vx, vz)
    for (const v of vertexIncidents.values()) {
      const touchesOuterShell = v.vx === 0 || v.vz === 0;
      if (v.count >= 2 || touchesOuterShell || v.count === 1) {
        const px = v.vx - BISTRO_BOUNDS.halfW;
        const pz = v.vz - BISTRO_BOUNDS.halfD;
        pushWallBody(px, v.maxH / 2, pz, 0.17, v.maxH, 0.17, 0, v.color);
      }
    }

    this.intWallBodyInst.count = bodyIdx;
    this.intWallAccentInst.count = accentIdx;
    this.intWallBodyInst.instanceMatrix.needsUpdate = true;
    this.intWallAccentInst.instanceMatrix.needsUpdate = true;
    if (this.intWallBodyInst.instanceColor) this.intWallBodyInst.instanceColor.needsUpdate = true;
    if (this.intWallAccentInst.instanceColor) this.intWallAccentInst.instanceColor.needsUpdate = true;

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
        const wc = gridToWorldCenter(gx, gz, 1, 1);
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
    if (layout.wallPanels) {
      for (const [k, surfId] of Object.entries(layout.wallPanels)) {
        if (panelIdx >= MAX_WALL_PANELS) break;
        const surf = SURFACE_BY_ID[surfId];
        if (!surf || surf.slot !== 'wallStyle') continue;
        const parsed = parseWallPanelKey(k);
        if (!parsed) continue;

        if (parsed.kind === 'back') {
          const posAlong = -BISTRO_BOUNDS.halfW + 0.5 + parsed.gx;
          this.dummy.position.set(posAlong, 2.25, -BISTRO_BOUNDS.halfD - 0.016);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(1, 1, 1);
          this.dummy.updateMatrix();
          this.wallUpperInst.setMatrixAt(panelIdx, this.dummy.matrix);

          this.dummy.position.set(posAlong, 0.55, -BISTRO_BOUNDS.halfD + 0.003);
          this.dummy.updateMatrix();
          this.wallLowerInst.setMatrixAt(panelIdx, this.dummy.matrix);
        } else if (parsed.kind === 'left') {
          const posAlong = -BISTRO_BOUNDS.halfD + 0.5 + parsed.gz;
          this.dummy.position.set(-BISTRO_BOUNDS.halfW - 0.016, 2.25, posAlong);
          this.dummy.rotation.set(0, Math.PI / 2, 0);
          this.dummy.scale.set(1, 1, 1);
          this.dummy.updateMatrix();
          this.wallUpperInst.setMatrixAt(panelIdx, this.dummy.matrix);

          this.dummy.position.set(-BISTRO_BOUNDS.halfW + 0.003, 0.55, posAlong);
          this.dummy.updateMatrix();
          this.wallLowerInst.setMatrixAt(panelIdx, this.dummy.matrix);
        } else {
          // Interior edge wallpaper panel aligned with edgeHeight
          if (!placedWalls[parsed.edgeKey]) continue;
          const ec = wallEdgeToWorldCenter(parsed.edgeKey);
          const wh = edgeHeights.get(parsed.edgeKey) ?? 1.2;
          if (!ec || wh < 0.3) continue;
          const lowerH = Math.min(1.09, wh * 0.48);
          const upperH = Math.max(0, wh - lowerH);
          const rotY = parsed.orient === 'v' ? Math.PI / 2 : 0;
          const offset = 0.075;
          const ox = parsed.orient === 'v' ? (parsed.side === 'w' ? -offset : offset) : 0;
          const oz = parsed.orient === 'h' ? (parsed.side === 'n' ? -offset : offset) : 0;

          this.dummy.rotation.set(0, rotY, 0);
          this.dummy.position.set(ec.x + ox, lowerH / 2, ec.z + oz);
          this.dummy.scale.set(0.96, lowerH / 1.09, 1);
          this.dummy.updateMatrix();
          this.wallLowerInst.setMatrixAt(panelIdx, this.dummy.matrix);

          this.dummy.position.set(ec.x + ox, lowerH + upperH / 2, ec.z + oz);
          this.dummy.scale.set(0.96, upperH > 0.02 ? upperH / 2.28 : 0.001, 1);
          this.dummy.updateMatrix();
          this.wallUpperInst.setMatrixAt(panelIdx, this.dummy.matrix);
        }

        this.tmpColor.set(surf.primaryHex);
        this.wallUpperInst.setColorAt(panelIdx, this.tmpColor);
        this.tmpColor.set(surf.secondaryHex);
        this.wallLowerInst.setColorAt(panelIdx, this.tmpColor);
        panelIdx += 1;
      }
    }
    this.wallUpperInst.count = panelIdx;
    this.wallLowerInst.count = panelIdx;
    this.wallUpperInst.instanceMatrix.needsUpdate = true;
    this.wallLowerInst.instanceMatrix.needsUpdate = true;
    if (this.wallUpperInst.instanceColor) this.wallUpperInst.instanceColor.needsUpdate = true;
    if (this.wallLowerInst.instanceColor) this.wallLowerInst.instanceColor.needsUpdate = true;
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

    if (this.hovered === 'menu' || this.lastLossCount > 0) {
      const label =
        this.hovered === 'menu'
          ? `📜 Thực đơn (${this.activeMenuLen})`
          : `⚠️ ${this.lastLossCount} món lỗ`;
      const border = this.lastLossCount > 0 ? 'var(--wax)' : 'var(--gold)';
      configs.push({
        key: 'env:menu_board',
        anchorObj: this.menuBoardGroup,
        localOffset: [0.2, 0.82, 0],
        distanceFactor: 14,
        zIndexRange: [10, 1],
        contentSig: `menu:${label}:${border}`,
        renderContent: (el) => {
          el.innerHTML = '';
          el.appendChild(elPill(label, { borderColor: border }));
        },
      });
    }

    if (this.hovered === 'review') {
      const label = `⭐ Sổ Khách (${this.rating.toFixed(2)}★)`;
      configs.push({
        key: 'env:review_board',
        anchorObj: this.reviewBoardGroup,
        localOffset: [0.2, 0.72, 0],
        distanceFactor: 14,
        zIndexRange: [10, 1],
        contentSig: `review:${label}`,
        renderContent: (el) => {
          el.innerHTML = '';
          el.appendChild(elPill(label, { borderColor: 'var(--gold)' }));
        },
      });
    }

    if (this.hovered === 'staff') {
      const label = `✨ Tuyển dụng & Gacha (${this.gachaTickets} vé)`;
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
    clearChildSubtrees(this.menuBoardGroup);
    clearChildSubtrees(this.reviewBoardGroup);
    clearChildSubtrees(this.staffBoardGroup);
    disposeSubtree(this.group);
    this.floorTileGeom.dispose();
    this.floorTileMat.dispose();
    this.wallUpperMat.dispose();
    this.wallLowerMat.dispose();
    this.intWallBodyMat.dispose();
    this.intWallAccentMat.dispose();
  }
}
