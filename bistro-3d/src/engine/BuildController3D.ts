import {
  BISTRO_EDGE_MARGIN,
  BISTRO_GRID_HEIGHT,
  BISTRO_GRID_WIDTH,
  BISTRO_MAX_GRID_HEIGHT,
  BISTRO_MAX_GRID_WIDTH,
  BUILD_ASSET_BY_ID,
  computeFurnitureConnectMask,
  edgeKeyBetweenCoords,
  getExpectedInteractSlotsForItem,
  getFrontDirection,
  getLayoutGridSize,
  getRotatedFootprint,
  gridToWorldCenter,
  hitPointToSubCell,
  isInBounds,
  parseWallPanelKey,
  resolveDiningTableChairPairs,
  SURFACE_BY_ID,
  validateBistroLayout,
  WALL_EDGE_BY_ID,
  wallEdgeToWorldCenter,
  worldToGrid,
  type BistroLayoutState,
  type GridRotation,
} from '@averoverse-spatial';
import * as THREE from 'three';
import { formatVnd } from '../hud/format';
import { BISTRO_BOUNDS } from '../scene/bistroLayout';
import type { SelectedBuildTarget } from '../store/useBistroStore';
import { mountBuildAssetModel } from './ProceduralFactories';
import {
  clearChildSubtrees,
  disposeSubtree,
  getBasicMat,
  getBoxGeom,
  getConeGeom,
  getPlaneGeom,
  NOOP_RAYCAST,
} from './ThreePool';
import type { OverlayConfig, WorldOverlayManager } from './WorldOverlayManager';

/**
 * @file bistro-3d/src/engine/BuildController3D.ts
 * @brief Imperative Vanilla Three.js Build Mode controller: AA 14x11 grid shader, InstancedMesh colliders,
 *        translucent 3D ghost preview, 1x1 floor tile / 1m wallpaper segment preview, and raycast targets.
 */

const GRID_VERTEX_SHADER = /* glsl */ `
  uniform vec2 uGridSize;
  varying vec2 vGridUv;
  void main() {
    vGridUv = uv * uGridSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GRID_FRAGMENT_SHADER = /* glsl */ `
  uniform vec2 uGridSize;
  uniform float uSubEdgeAlpha;
  uniform float uEdgeMargin;
  varying vec2 vGridUv;

  void main() {
    vec2 cell = abs(fract(vGridUv - 0.5) - 0.5);
    vec2 fw = max(fwidth(vGridUv), vec2(0.0025));

    vec2 innerDist = cell / fw;
    float innerLine = 1.0 - min(min(innerDist.x, innerDist.y), 1.0);

    vec2 haloDist = max(cell - fw * 0.55, 0.0) / fw;
    float haloLine = 1.0 - min(min(haloDist.x, haloDist.y), 1.0);

    float borderX = min(vGridUv.x, uGridSize.x - vGridUv.x) / fw.x;
    float borderY = min(vGridUv.y, uGridSize.y - vGridUv.y) / fw.y;
    float isPerimeter = 1.0 - clamp(min(borderX, borderY) * 0.5, 0.0, 1.0);

    // 1-Center + 4-Mitered Edge Sub-Cell pattern (Minecraft/Bistro Edge Partition Grid)
    vec2 fuv = fract(vGridUv);
    float m = uEdgeMargin;
    float insideBandX = step(m - 0.012, fuv.x) * step(fuv.x, 1.0 - m + 0.012);
    float insideBandY = step(m - 0.012, fuv.y) * step(fuv.y, 1.0 - m + 0.012);
    float centerRectX = min(abs(fuv.x - m), abs(fuv.x - (1.0 - m))) / fw.x;
    float centerRectY = min(abs(fuv.y - m), abs(fuv.y - (1.0 - m))) / fw.y;
    float subCenterBorder = max(
      (1.0 - clamp(centerRectX, 0.0, 1.0)) * insideBandY,
      (1.0 - clamp(centerRectY, 0.0, 1.0)) * insideBandX
    );

    vec2 centered = fuv - 0.5;
    float inOuterBand = step(0.5 - m, max(abs(centered.x), abs(centered.y)));
    float diagFw = max(fw.x, fw.y) * 1.4142;
    float diagA = 1.0 - clamp(abs(centered.x - centered.y) / diagFw, 0.0, 1.0);
    float diagB = 1.0 - clamp(abs(centered.x + centered.y) / diagFw, 0.0, 1.0);
    float subMiter = max(diagA, diagB) * inOuterBand;
    float subLine = max(subCenterBorder, subMiter) * uSubEdgeAlpha;

    vec2 tileIdx = floor(vGridUv);
    float checker = mod(tileIdx.x + tileIdx.y, 2.0);
    float checkerAlpha = checker > 0.5 ? 0.04 : 0.0;

    vec3 haloColor = vec3(0.07, 0.05, 0.03);
    vec3 lineColor = mix(vec3(0.99, 0.91, 0.62), vec3(0.98, 0.75, 0.14), isPerimeter);
    vec3 subColor = vec3(0.49, 0.83, 0.99);

    vec3 outColor = mix(vec3(1.0, 0.96, 0.85), haloColor, clamp(haloLine, 0.0, 1.0));
    outColor = mix(outColor, subColor, clamp(subLine * 0.85, 0.0, 1.0));
    outColor = mix(outColor, lineColor, clamp(innerLine * 1.15, 0.0, 1.0));

    float lineAlpha = max(max(innerLine * 0.82, haloLine * 0.34), subLine * 0.68);
    float alpha = max(checkerAlpha, lineAlpha);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(outColor, alpha);
  }
`;

interface OrigGhostMatState {
  opacity: number;
  emissiveIntensity: number;
}

function badgeHeightForRole(role?: string): number {
  if (role === 'fridge' || role === 'stove' || role === 'wallPartition') return 2.3;
  if (role === 'drinkBar' || role === 'register' || role === 'passCounter') return 1.95;
  return 1.75;
}

function resolveWallPreview(
  isPlacingWallpaper: boolean,
  hoverWallKey: string | null,
  gridW: number,
  gridH: number,
): { side: 'back' | 'left'; x: number; z: number } | null {
  if (!isPlacingWallpaper || !hoverWallKey) return null;
  const parsed = parseWallPanelKey(hoverWallKey, gridW, gridH);
  if (!parsed) return null;
  const halfW = gridW / 2;
  const halfD = gridH / 2;
  if (parsed.kind === 'back') {
    return { side: 'back', x: -halfW + 0.5 + parsed.gx, z: -halfD + 0.025 };
  }
  if (parsed.kind === 'left') {
    return { side: 'left', x: -halfW + 0.025, z: -halfD + 0.5 + parsed.gz };
  }
  const edgeCenter = wallEdgeToWorldCenter(parsed.edgeKey, gridW, gridH);
  if (!edgeCenter) return null;
  const faceOffset = 0.085;
  if (parsed.orient === 'h') {
    const zShift = parsed.side === 'n' ? -faceOffset : faceOffset;
    return { side: 'back', x: edgeCenter.x, z: edgeCenter.z + zShift };
  }
  const xShift = parsed.side === 'w' ? -faceOffset : faceOffset;
  return { side: 'left', x: edgeCenter.x + xShift, z: edgeCenter.z };
}

function makeRotateBadgeNode(rotationDeg: number, clickable: boolean, onRotate?: () => void): HTMLElement {
  const el = document.createElement(clickable ? 'button' : 'div');
  if (clickable && el instanceof HTMLButtonElement) {
    el.type = 'button';
    el.title = 'Chạm hoặc nhấn phím R để xoay';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onRotate?.();
    });
  }
  el.className = clickable
    ? 'flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold shadow-lg whitespace-nowrap cursor-pointer hover:brightness-110 active:scale-95 transition'
    : 'flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold shadow-lg whitespace-nowrap';
  el.style.background = 'rgba(37, 22, 14, 0.92)';
  el.style.borderColor = '#f59e0b';
  el.style.color = '#fef3c7';

  const icon = document.createElement('span');
  icon.textContent = '↻';
  icon.className = 'text-amber-300 font-extrabold';

  const kbd = document.createElement('kbd');
  kbd.className =
    'rounded bg-amber-400/20 border border-amber-300/50 px-1 font-mono text-[9px] leading-tight text-amber-200';
  kbd.textContent = 'R';

  const deg = document.createElement('span');
  deg.className = 'font-num text-amber-100/90';
  deg.textContent = `${rotationDeg}°`;

  el.append(icon, kbd, deg);
  return el;
}

function makePriceHintNode(text: string, valid: boolean): HTMLDivElement {
  const div = document.createElement('div');
  div.className = 'font-num rounded-full border px-2 py-0.5 text-[10px] font-extrabold shadow whitespace-nowrap';
  div.style.background = valid ? 'rgba(21, 128, 61, 0.92)' : 'rgba(185, 28, 28, 0.92)';
  div.style.borderColor = 'rgba(255,255,255,0.45)';
  div.style.color = '#fff';
  div.textContent = text;
  return div;
}

export class BuildController3D {
  readonly group = new THREE.Group();
  readonly floorRaycastMesh: THREE.Mesh;
  readonly backWallRaycastMesh: THREE.Mesh;
  readonly leftWallRaycastMesh: THREE.Mesh;

  private readonly gridMat: THREE.ShaderMaterial;
  private readonly gridMesh: THREE.Mesh;
  private readonly collidersInst: THREE.InstancedMesh;
  private readonly unpairedGeom: THREE.RingGeometry;
  private readonly unpairedInst: THREE.InstancedMesh;
  private readonly hoverCellMesh: THREE.Mesh;

  private readonly ghostRoot = new THREE.Group();
  private readonly ghostFootprintMesh: THREE.Mesh;
  private readonly ghostModelHolder = new THREE.Group();

  private readonly floorTileGhostGroup = new THREE.Group();
  private readonly floorTileGhostBox: THREE.Mesh;
  private readonly floorTileGhostPlane: THREE.Mesh;

  private readonly wallGuideGroup = new THREE.Group();
  private readonly backDivs: THREE.Mesh[] = [];
  private readonly leftDivs: THREE.Mesh[] = [];
  private readonly wallPreviewGroup = new THREE.Group();
  private readonly wallPreviewUpper: THREE.Mesh;
  private readonly wallPreviewLower: THREE.Mesh;

  private readonly selectedItemAnchor = new THREE.Group();
  private readonly auraRadiusGroup = new THREE.Group();
  private readonly auraDiscMesh: THREE.Mesh;
  private readonly auraOutlineMesh: THREE.Mesh;
  private readonly auraDiscGeom: THREE.CircleGeometry;
  private readonly auraOutlineGeom: THREE.RingGeometry;
  private readonly auraDiscMat: THREE.MeshBasicMaterial;
  private readonly auraOutlineMat: THREE.MeshBasicMaterial;
  private readonly interactMarkersGroup = new THREE.Group();
  private readonly interactSlotPool: Array<{
    group: THREE.Group;
    pad: THREE.Mesh;
    barA: THREE.Mesh;
    barB: THREE.Mesh;
  }> = [];
  private readonly frontArrowHolder = new THREE.Group();
  private readonly frontArrowMesh: THREE.Mesh;
  private readonly edgeWallGhostGroup = new THREE.Group();
  private readonly edgeFloorBandMesh: THREE.Mesh;
  private readonly edgeWallMainMesh: THREE.Mesh;
  private readonly edgeWallSecondaryMesh: THREE.Mesh;
  private readonly dummy = new THREE.Object3D();

  private active = false;
  private placingWallpaper = false;
  private gridW = BISTRO_GRID_WIDTH;
  private gridH = BISTRO_GRID_HEIGHT;
  private currentGhostAssetId: string | null = null;
  private currentGhostConnectMask = 0;
  private currentGhostValid: boolean | null = null;
  private cancelGhostGlb: (() => void) | null = null;
  private overlayConfigs: OverlayConfig[] = [];

  constructor() {
    this.group.visible = false;

    // 1. AA Grid Plane (with 1 Center + 4 Mitered Outer Edge Sub-Grid Shader)
    this.gridMat = new THREE.ShaderMaterial({
      uniforms: {
        uGridSize: { value: new THREE.Vector2(BISTRO_GRID_WIDTH, BISTRO_GRID_HEIGHT) },
        uSubEdgeAlpha: { value: 0.28 },
        uEdgeMargin: { value: BISTRO_EDGE_MARGIN },
      },
      vertexShader: GRID_VERTEX_SHADER,
      fragmentShader: GRID_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.gridMesh = new THREE.Mesh(getPlaneGeom(1, 1), this.gridMat);
    this.gridMesh.position.set(0, 0.028, 0);
    this.gridMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.gridMesh.renderOrder = 4;
    this.gridMesh.raycast = NOOP_RAYCAST;
    this.group.add(this.gridMesh);

    // 2. InstancedMesh Solid Colliders (1 single draw call, capacity up to 20x16)
    this.collidersInst = new THREE.InstancedMesh(
      getPlaneGeom(0.92, 0.92),
      getBasicMat({
        color: '#ef4444',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      BISTRO_MAX_GRID_WIDTH * BISTRO_MAX_GRID_HEIGHT,
    );
    this.collidersInst.count = 0;
    this.collidersInst.renderOrder = 3;
    this.collidersInst.frustumCulled = false;
    this.collidersInst.raycast = NOOP_RAYCAST;
    this.group.add(this.collidersInst);

    // 2b. Unpaired Table / Chair Amber Ring Highlight (1 draw call)
    this.unpairedGeom = new THREE.RingGeometry(0.3, 0.44, 24);
    this.unpairedInst = new THREE.InstancedMesh(
      this.unpairedGeom,
      getBasicMat({
        color: '#f59e0b',
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      64,
    );
    this.unpairedInst.count = 0;
    this.unpairedInst.renderOrder = 4;
    this.unpairedInst.frustumCulled = false;
    this.unpairedInst.raycast = NOOP_RAYCAST;
    this.group.add(this.unpairedInst);

    // 3. Hovered Cell Cursor Highlight
    this.hoverCellMesh = new THREE.Mesh(
      getPlaneGeom(0.96, 0.96),
      getBasicMat({ color: '#38bdf8', transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.hoverCellMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.hoverCellMesh.renderOrder = 5;
    this.hoverCellMesh.visible = false;
    this.hoverCellMesh.raycast = NOOP_RAYCAST;
    this.group.add(this.hoverCellMesh);

    // 4. Furniture Ghost Group
    this.ghostFootprintMesh = new THREE.Mesh(
      getPlaneGeom(1, 1),
      getBasicMat({ color: '#22c55e', transparent: true, opacity: 0.34, depthWrite: false }),
    );
    this.ghostFootprintMesh.position.set(0, 0.032, 0);
    this.ghostFootprintMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.ghostFootprintMesh.renderOrder = 5;
    this.ghostFootprintMesh.raycast = NOOP_RAYCAST;
    this.ghostRoot.add(this.ghostFootprintMesh, this.ghostModelHolder);
    this.ghostRoot.visible = false;
    this.group.add(this.ghostRoot);

    // 5. 1x1 Floor Tile Ghost Group
    this.floorTileGhostBox = new THREE.Mesh(
      getBoxGeom(0.96, 0.012, 0.96),
      new THREE.MeshStandardMaterial({ color: '#22c55e', transparent: true, opacity: 0.78, depthWrite: false }),
    );
    this.floorTileGhostBox.position.set(0, 0.025, 0);
    this.floorTileGhostBox.raycast = NOOP_RAYCAST;
    this.floorTileGhostPlane = new THREE.Mesh(
      getPlaneGeom(0.96, 0.96),
      getBasicMat({ color: '#22c55e', transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.floorTileGhostPlane.position.set(0, 0.034, 0);
    this.floorTileGhostPlane.rotation.set(-Math.PI / 2, 0, 0);
    this.floorTileGhostPlane.renderOrder = 5;
    this.floorTileGhostPlane.raycast = NOOP_RAYCAST;
    this.floorTileGhostGroup.add(this.floorTileGhostBox, this.floorTileGhostPlane);
    this.floorTileGhostGroup.visible = false;
    this.group.add(this.floorTileGhostGroup);

    // 6. Wall Segment Dividers + Preview (pre-allocated up to max grid bounds)
    const divMat = getBasicMat({ color: '#fde68a', transparent: true, opacity: 0.55, depthWrite: false });
    const backDivGeom = getBoxGeom(0.02, BISTRO_BOUNDS.wallHeight, 0.008);
    const leftDivGeom = getBoxGeom(0.008, BISTRO_BOUNDS.wallHeight, 0.02);
    for (let i = 0; i <= BISTRO_MAX_GRID_WIDTH; i++) {
      const m = new THREE.Mesh(backDivGeom, divMat);
      m.raycast = NOOP_RAYCAST;
      this.backDivs.push(m);
      this.wallGuideGroup.add(m);
    }
    for (let i = 0; i <= BISTRO_MAX_GRID_HEIGHT; i++) {
      const m = new THREE.Mesh(leftDivGeom, divMat);
      m.raycast = NOOP_RAYCAST;
      this.leftDivs.push(m);
      this.wallGuideGroup.add(m);
    }

    this.wallPreviewUpper = new THREE.Mesh(
      getBoxGeom(0.96, 2.24, 0.02),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', transparent: true, opacity: 0.78, depthWrite: false }),
    );
    this.wallPreviewUpper.position.set(0, 2.25, 0);
    this.wallPreviewUpper.raycast = NOOP_RAYCAST;

    this.wallPreviewLower = new THREE.Mesh(
      getBoxGeom(0.96, 1.06, 0.02),
      new THREE.MeshStandardMaterial({ color: '#92400e', transparent: true, opacity: 0.78, depthWrite: false }),
    );
    this.wallPreviewLower.position.set(0, 0.55, 0);
    this.wallPreviewLower.raycast = NOOP_RAYCAST;

    this.wallPreviewGroup.add(this.wallPreviewUpper, this.wallPreviewLower);
    this.wallPreviewGroup.visible = false;
    this.wallGuideGroup.add(this.wallPreviewGroup);

    // 7. Raycast Planes (invisible, colorWrite=false, unit width scaled dynamically)
    const invisMat = getBasicMat({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
    this.backWallRaycastMesh = new THREE.Mesh(
      getPlaneGeom(1, BISTRO_BOUNDS.wallHeight),
      invisMat,
    );
    this.backWallRaycastMesh.userData.__buildHit = 'backWall';

    this.leftWallRaycastMesh = new THREE.Mesh(
      getPlaneGeom(1, BISTRO_BOUNDS.wallHeight),
      invisMat,
    );
    this.leftWallRaycastMesh.rotation.set(0, Math.PI / 2, 0);
    this.leftWallRaycastMesh.userData.__buildHit = 'leftWall';

    this.wallGuideGroup.add(this.backWallRaycastMesh, this.leftWallRaycastMesh);
    this.wallGuideGroup.visible = false;
    this.group.add(this.wallGuideGroup);

    this.floorRaycastMesh = new THREE.Mesh(
      getPlaneGeom(1, 1),
      invisMat,
    );
    this.floorRaycastMesh.position.set(0, 0.02, 0);
    this.floorRaycastMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.floorRaycastMesh.userData.__buildHit = 'floor';
    this.group.add(this.floorRaycastMesh);

    this.applyGridBounds(BISTRO_GRID_WIDTH, BISTRO_GRID_HEIGHT);

    this.group.add(this.selectedItemAnchor);

    // 8. Functional Decor Aura Radius Preview Ring (unit radius scaled dynamically by auraEffect.radiusTiles)
    this.auraDiscGeom = new THREE.CircleGeometry(1, 44);
    this.auraDiscMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    this.auraDiscMesh = new THREE.Mesh(this.auraDiscGeom, this.auraDiscMat);
    this.auraDiscMesh.position.set(0, 0.036, 0);
    this.auraDiscMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.auraDiscMesh.renderOrder = 6;
    this.auraDiscMesh.raycast = NOOP_RAYCAST;

    this.auraOutlineGeom = new THREE.RingGeometry(0.96, 1.0, 44);
    this.auraOutlineMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.auraOutlineMesh = new THREE.Mesh(this.auraOutlineGeom, this.auraOutlineMat);
    this.auraOutlineMesh.position.set(0, 0.038, 0);
    this.auraOutlineMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.auraOutlineMesh.renderOrder = 6;
    this.auraOutlineMesh.raycast = NOOP_RAYCAST;

    this.auraRadiusGroup.add(this.auraDiscMesh, this.auraOutlineMesh);
    this.auraRadiusGroup.visible = false;
    this.group.add(this.auraRadiusGroup);

    // 9. Pooled Directional Interact Tile Slots ('X' markers) & Front Facing Arrow
    const padGeom = getPlaneGeom(0.84, 0.84);
    const barGeom = getBoxGeom(0.46, 0.012, 0.065);
    const initMat = getBasicMat({ color: '#22d3ee', transparent: true, opacity: 0.28, depthWrite: false });
    const initBarMat = getBasicMat({ color: '#22d3ee', transparent: true, opacity: 0.92, depthWrite: false });
    for (let i = 0; i < 12; i++) {
      const slotGrp = new THREE.Group();
      const pad = new THREE.Mesh(padGeom, initMat);
      pad.position.set(0, 0.036, 0);
      pad.rotation.set(-Math.PI / 2, 0, 0);
      pad.renderOrder = 6;
      pad.raycast = NOOP_RAYCAST;

      const barA = new THREE.Mesh(barGeom, initBarMat);
      barA.position.set(0, 0.044, 0);
      barA.rotation.set(0, Math.PI / 4, 0);
      barA.renderOrder = 7;
      barA.raycast = NOOP_RAYCAST;

      const barB = new THREE.Mesh(barGeom, initBarMat);
      barB.position.set(0, 0.044, 0);
      barB.rotation.set(0, -Math.PI / 4, 0);
      barB.renderOrder = 7;
      barB.raycast = NOOP_RAYCAST;

      slotGrp.add(pad, barA, barB);
      slotGrp.visible = false;
      this.interactMarkersGroup.add(slotGrp);
      this.interactSlotPool.push({ group: slotGrp, pad, barA, barB });
    }

    this.frontArrowMesh = new THREE.Mesh(
      getConeGeom(0.14, 0.24, 3),
      getBasicMat({ color: '#facc15', transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.frontArrowMesh.position.set(0, 0.06, 0);
    this.frontArrowMesh.rotation.set(Math.PI / 2, 0, 0);
    this.frontArrowMesh.renderOrder = 8;
    this.frontArrowMesh.raycast = NOOP_RAYCAST;
    this.frontArrowHolder.add(this.frontArrowMesh);
    this.frontArrowHolder.visible = false;
    this.interactMarkersGroup.add(this.frontArrowHolder);

    this.interactMarkersGroup.visible = false;
    this.group.add(this.interactMarkersGroup);

    // 10. Edge Wall Ghost Group (shared Unit Box + Band, scaled per edge orientation & wall kind)
    this.edgeFloorBandMesh = new THREE.Mesh(
      getPlaneGeom(1.0, 0.34),
      getBasicMat({ color: '#38bdf8', transparent: true, opacity: 0.42, depthWrite: false }),
    );
    this.edgeFloorBandMesh.position.set(0, 0.036, 0);
    this.edgeFloorBandMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.edgeFloorBandMesh.renderOrder = 6;
    this.edgeFloorBandMesh.raycast = NOOP_RAYCAST;

    this.edgeWallMainMesh = new THREE.Mesh(
      getBoxGeom(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#22c55e', transparent: true, opacity: 0.58, depthWrite: false }),
    );
    this.edgeWallMainMesh.raycast = NOOP_RAYCAST;

    this.edgeWallSecondaryMesh = new THREE.Mesh(
      getBoxGeom(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#facc15', transparent: true, opacity: 0.52, depthWrite: false }),
    );
    this.edgeWallSecondaryMesh.raycast = NOOP_RAYCAST;

    this.edgeWallGhostGroup.add(
      this.edgeFloorBandMesh,
      this.edgeWallMainMesh,
      this.edgeWallSecondaryMesh,
    );
    this.edgeWallGhostGroup.visible = false;
    this.group.add(this.edgeWallGhostGroup);
  }

  getRaycastTargets(): THREE.Object3D[] {
    if (!this.active) return [];
    return this.placingWallpaper
      ? [this.backWallRaycastMesh, this.leftWallRaycastMesh, this.floorRaycastMesh]
      : [this.floorRaycastMesh];
  }

  private ensureGhostModel(assetId: string, valid: boolean, connectMask = 0): void {
    if (this.currentGhostAssetId !== assetId || this.currentGhostConnectMask !== connectMask) {
      this.currentGhostAssetId = assetId;
      this.currentGhostConnectMask = connectMask;
      this.currentGhostValid = null;
      this.cancelGhostGlb?.();
      clearChildSubtrees(this.ghostModelHolder);
      this.cancelGhostGlb = mountBuildAssetModel(this.ghostModelHolder, {
        catalogAssetId: assetId,
        connectMask,
      });

      this.ghostModelHolder.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.raycast = NOOP_RAYCAST;
        const raw = mesh.material;
        const arr = Array.isArray(raw) ? raw : [raw];
        const cloned = arr.map((m) => m.clone());
        mesh.userData.__ghostOrig = cloned.map((m) => ({
          opacity: m.opacity ?? 1,
          emissiveIntensity:
            'emissiveIntensity' in m && typeof (m as THREE.MeshStandardMaterial).emissiveIntensity === 'number'
              ? (m as THREE.MeshStandardMaterial).emissiveIntensity
              : 0,
        })) satisfies OrigGhostMatState[];
        mesh.material = Array.isArray(raw) ? cloned : cloned[0];
      });
    }

    if (this.currentGhostValid !== valid) {
      this.currentGhostValid = valid;
      this.ghostModelHolder.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const origStates = (mesh.userData.__ghostOrig as OrigGhostMatState[] | undefined) ?? [];
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((mat, idx) => {
          if (!mat) return;
          const orig = origStates[idx] ?? { opacity: 1, emissiveIntensity: 0 };
          mat.transparent = true;
          mat.depthWrite = false;
          mat.opacity = Math.min(orig.opacity, valid ? 0.62 : 0.44);
          if ('emissive' in mat && (mat as THREE.MeshStandardMaterial).emissive instanceof THREE.Color) {
            const std = mat as THREE.MeshStandardMaterial;
            std.emissive.set(valid ? '#22c55e' : '#ef4444');
            std.emissiveIntensity = valid ? Math.max(orig.emissiveIntensity * 0.35, 0.14) : 0.42;
          }
          mat.needsUpdate = true;
        });
      });
    }
  }

  private applyGridBounds(gridW: number, gridH: number): void {
    const halfW = gridW / 2;
    const halfD = gridH / 2;
    this.gridW = gridW;
    this.gridH = gridH;
    (this.gridMat.uniforms.uGridSize.value as THREE.Vector2).set(gridW, gridH);
    this.gridMesh.scale.set(gridW, gridH, 1);
    this.floorRaycastMesh.scale.set(gridW, gridH, 1);

    this.backWallRaycastMesh.scale.set(gridW, 1, 1);
    this.backWallRaycastMesh.position.set(0, BISTRO_BOUNDS.wallHeight / 2, -halfD + 0.015);
    this.leftWallRaycastMesh.scale.set(gridH, 1, 1);
    this.leftWallRaycastMesh.position.set(-halfW + 0.015, BISTRO_BOUNDS.wallHeight / 2, 0);

    for (let i = 0; i < this.backDivs.length; i++) {
      const m = this.backDivs[i];
      m.visible = i <= gridW;
      if (i <= gridW) m.position.set(-halfW + i, BISTRO_BOUNDS.wallHeight / 2, -halfD + 0.012);
    }
    for (let i = 0; i < this.leftDivs.length; i++) {
      const m = this.leftDivs[i];
      m.visible = i <= gridH;
      if (i <= gridH) m.position.set(-halfW + 0.012, BISTRO_BOUNDS.wallHeight / 2, -halfD + i);
    }
  }

  sync(params: {
    buildMode: boolean;
    draftLayout: BistroLayoutState | null;
    selectedBuildTarget: SelectedBuildTarget | null;
    buildRotation: GridRotation;
    hoverGridCell: { gx: number; gz: number } | null;
    hoverWallKey: string | null;
    hoverEdgeKey?: string | null;
    balanceVnd: number;
    projectedBalanceVnd?: number;
    ownedAssets?: Record<string, number>;
    warehouseAvailableById?: Record<string, number>;
    pendingSales?: Record<string, number>;
    onRotate: () => void;
  }): void {
    const {
      buildMode,
      draftLayout,
      selectedBuildTarget,
      buildRotation,
      hoverGridCell,
      hoverWallKey,
      hoverEdgeKey = null,
      balanceVnd,
      projectedBalanceVnd,
      ownedAssets = {},
      warehouseAvailableById,
      pendingSales = {},
      onRotate,
    } = params;

    this.overlayConfigs = [];
    if (!buildMode || !draftLayout) {
      this.active = false;
      this.group.visible = false;
      return;
    }

    this.active = true;
    this.group.visible = true;
    const dims = getLayoutGridSize(draftLayout);
    this.applyGridBounds(dims.width, dims.height);
    const validation = validateBistroLayout(draftLayout);
    const effectiveBalance = projectedBalanceVnd ?? balanceVnd;

    // Update SOLID collider instances
    let colIdx = 0;
    for (let gz = 0; gz < dims.height; gz++) {
      for (let gx = 0; gx < dims.width; gx++) {
        if (validation.grid.cells[gz]?.[gx] !== 'SOLID') continue;
        const wc = gridToWorldCenter(gx, gz, 1, 1, dims.width, dims.height);
        this.dummy.position.set(wc.x, 0.024, wc.z);
        this.dummy.rotation.set(-Math.PI / 2, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.collidersInst.setMatrixAt(colIdx, this.dummy.matrix);
        colIdx += 1;
      }
    }
    this.collidersInst.count = colIdx;
    this.collidersInst.instanceMatrix.needsUpdate = true;

    // Update Unpaired Dining Table / Chair Rings
    const pairing = resolveDiningTableChairPairs(draftLayout);
    let unpairedIdx = 0;
    for (const item of draftLayout.items) {
      if (unpairedIdx >= 64) break;
      if (!pairing.unpairedTableUids.has(item.uid) && !pairing.unpairedChairUids.has(item.uid)) {
        continue;
      }
      const sp = BUILD_ASSET_BY_ID[item.assetId];
      const fp = sp ? getRotatedFootprint(sp.width, sp.depth, item.rotation) : { w: 1, d: 1 };
      const wc = gridToWorldCenter(item.gx, item.gz, fp.w, fp.d, dims.width, dims.height);
      this.dummy.position.set(wc.x, 0.036, wc.z);
      this.dummy.rotation.set(-Math.PI / 2, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.unpairedInst.setMatrixAt(unpairedIdx, this.dummy.matrix);
      unpairedIdx += 1;
    }
    this.unpairedInst.count = unpairedIdx;
    this.unpairedInst.instanceMatrix.needsUpdate = true;

    const resolveUnitCostHint = (
      id: string,
      priceVnd: number,
      mode: 'buy' | 'warehouse' | undefined,
      placedFallbackCount: number,
      verbLabel: string,
    ): { label: string; affordable: boolean } => {
      const hasStock = warehouseAvailableById
        ? (warehouseAvailableById[id] ?? 0) + (pendingSales[id] ?? 0) > 0
        : (ownedAssets[id] ?? 0) - placedFallbackCount > 0;
      if (hasStock) {
        return { label: `${verbLabel} (Kho 0đ)`, affordable: true };
      }
      if (mode === 'warehouse') {
        return { label: 'Hết hàng trong kho', affordable: false };
      }
      if (effectiveBalance >= priceVnd) {
        return { label: `${verbLabel}: -${formatVnd(priceVnd)}`, affordable: true };
      }
      return { label: 'Không đủ tiền', affordable: false };
    };

    let ghostFootprint = { w: 1, d: 1 };
    let isWalkableAsset = false;
    let movingUid: string | null = null;
    let movingPlacedItem: BistroLayoutState['items'][number] | null = null;
    let previewCatalogAssetId: string | null = null;
    let badgeY = 1.85;
    let ghostPriceInfo: { label: string; affordable: boolean } | null = null;

    const surfaceUnitSpec =
      selectedBuildTarget?.kind === 'surface_unit'
        ? SURFACE_BY_ID[selectedBuildTarget.surfaceId] ?? null
        : null;
    const isPlacingWallpaper = Boolean(surfaceUnitSpec && surfaceUnitSpec.slot === 'wallStyle');
    const isPlacingFloorTile = Boolean(surfaceUnitSpec && surfaceUnitSpec.slot !== 'wallStyle');
    const wallEdgeSpec =
      selectedBuildTarget?.kind === 'wall_edge'
        ? WALL_EDGE_BY_ID[selectedBuildTarget.wallAssetId] ?? null
        : null;
    const isPlacingWallEdge = Boolean(wallEdgeSpec);
    this.placingWallpaper = isPlacingWallpaper;
    this.gridMat.uniforms.uSubEdgeAlpha.value = isPlacingWallEdge ? 0.95 : 0.28;

    if (selectedBuildTarget?.kind === 'new_asset') {
      const sp = BUILD_ASSET_BY_ID[selectedBuildTarget.assetId];
      if (sp) {
        previewCatalogAssetId = selectedBuildTarget.assetId;
        ghostFootprint = getRotatedFootprint(sp.width, sp.depth, buildRotation);
        isWalkableAsset = sp.walkable;
        badgeY = badgeHeightForRole(sp.role);
        const placedCount = draftLayout.items.filter((x) => x.assetId === sp.id).length;
        ghostPriceInfo = resolveUnitCostHint(
          sp.id,
          sp.priceVnd,
          selectedBuildTarget.mode,
          placedCount,
          'Đặt',
        );
      }
    } else if (selectedBuildTarget?.kind === 'placed_item') {
      movingUid = selectedBuildTarget.uid;
      movingPlacedItem = draftLayout.items.find((x) => x.uid === movingUid) ?? null;
      const sp = movingPlacedItem ? BUILD_ASSET_BY_ID[movingPlacedItem.assetId] : null;
      if (movingPlacedItem && sp) {
        previewCatalogAssetId = movingPlacedItem.assetId;
        ghostFootprint = getRotatedFootprint(sp.width, sp.depth, buildRotation);
        isWalkableAsset = sp.walkable;
        badgeY = badgeHeightForRole(sp.role);
      }
    } else if (selectedBuildTarget?.kind === 'surface_unit' && surfaceUnitSpec) {
      isWalkableAsset = true;
      const placedTileCount = Object.values(draftLayout.floorTiles ?? {}).filter(
        (id) => id === surfaceUnitSpec.id,
      ).length + Object.values(draftLayout.wallPanels ?? {}).filter((id) => id === surfaceUnitSpec.id).length;
      ghostPriceInfo = resolveUnitCostHint(
        surfaceUnitSpec.id,
        surfaceUnitSpec.priceVnd,
        selectedBuildTarget.mode,
        placedTileCount,
        surfaceUnitSpec.slot === 'wallStyle' ? 'Dán 1m' : 'Lát 1×1',
      );
    }

    let ghostWorld: { x: number; z: number } | null = null;
    let ghostCell: { gx: number; gz: number } | null = null;
    let ghostValid = true;
    if (hoverGridCell && selectedBuildTarget && !isPlacingWallpaper) {
      const px = Math.min(dims.width - ghostFootprint.w, hoverGridCell.gx);
      const pz = Math.min(dims.height - ghostFootprint.d, hoverGridCell.gz);
      ghostCell = { gx: px, gz: pz };
      ghostWorld = gridToWorldCenter(px, pz, ghostFootprint.w, ghostFootprint.d, dims.width, dims.height);
      if (!isWalkableAsset) {
        for (let dz = 0; dz < ghostFootprint.d; dz++) {
          for (let dx = 0; dx < ghostFootprint.w; dx++) {
            const cell = validation.grid.cells[pz + dz]?.[px + dx];
            const occ = validation.grid.occupantIds[pz + dz]?.[px + dx];
            if (cell === 'SOLID' && (!movingUid || !occ?.endsWith(movingUid))) {
              ghostValid = false;
            }
          }
        }
      }
      if (ghostPriceInfo && !ghostPriceInfo.affordable) {
        ghostValid = false;
      }
    }

    // Hover cursor indicator
    if (hoverGridCell && !selectedBuildTarget && !hoverEdgeKey) {
      const wc = gridToWorldCenter(hoverGridCell.gx, hoverGridCell.gz, 1, 1, dims.width, dims.height);
      this.hoverCellMesh.position.set(wc.x, 0.031, wc.z);
      this.hoverCellMesh.visible = true;
    } else {
      this.hoverCellMesh.visible = false;
    }

    // Edge Wall Ghost Preview
    const edgeCenter = hoverEdgeKey ? wallEdgeToWorldCenter(hoverEdgeKey, dims.width, dims.height) : null;
    if (isPlacingWallEdge && wallEdgeSpec && edgeCenter) {
      const existingWallId = draftLayout.walls?.[hoverEdgeKey!] ?? null;
      const isToggleRemove = existingWallId === wallEdgeSpec.id;
      const placed = Object.values(draftLayout.walls ?? {}).filter((id) => id === wallEdgeSpec.id).length;
      const hasStock = warehouseAvailableById
        ? (warehouseAvailableById[wallEdgeSpec.id] ?? 0) + (pendingSales[wallEdgeSpec.id] ?? 0) > 0
        : (ownedAssets[wallEdgeSpec.id] ?? 0) - placed > 0;
      const canBuy = selectedBuildTarget?.kind === 'wall_edge' && selectedBuildTarget.mode === 'warehouse'
        ? hasStock
        : hasStock || effectiveBalance >= wallEdgeSpec.priceVnd;
      const valid = isToggleRemove || canBuy;

      this.edgeWallGhostGroup.position.set(edgeCenter.x, 0, edgeCenter.z);
      this.edgeWallGhostGroup.rotation.set(0, edgeCenter.orient === 'v' ? Math.PI / 2 : 0, 0);
      this.edgeFloorBandMesh.material = getBasicMat({
        color: isToggleRemove ? '#f59e0b' : valid ? '#22c55e' : '#ef4444',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });

      const mainMat = this.edgeWallMainMesh.material as THREE.MeshStandardMaterial;
      const secMat = this.edgeWallSecondaryMesh.material as THREE.MeshStandardMaterial;
      mainMat.color.set(isToggleRemove ? '#f59e0b' : valid ? wallEdgeSpec.primaryHex : '#ef4444');
      secMat.color.set(isToggleRemove ? '#fbbf24' : valid ? wallEdgeSpec.accentHex : '#fca5a5');

      if (wallEdgeSpec.kind === 'solid') {
        this.edgeWallMainMesh.scale.set(1.0, 2.7, 0.14);
        this.edgeWallMainMesh.position.set(0, 1.35, 0);
        this.edgeWallSecondaryMesh.visible = false;
      } else if (wallEdgeSpec.kind === 'half') {
        this.edgeWallMainMesh.scale.set(1.0, 1.12, 0.14);
        this.edgeWallMainMesh.position.set(0, 0.56, 0);
        this.edgeWallSecondaryMesh.scale.set(0.96, 0.1, 0.18);
        this.edgeWallSecondaryMesh.position.set(0, 1.12, 0);
        this.edgeWallSecondaryMesh.visible = true;
      } else if (wallEdgeSpec.kind === 'door') {
        this.edgeWallMainMesh.scale.set(1.0, 0.65, 0.14);
        this.edgeWallMainMesh.position.set(0, 2.38, 0);
        this.edgeWallSecondaryMesh.scale.set(0.84, 2.02, 0.08);
        this.edgeWallSecondaryMesh.position.set(0, 1.01, 0);
        this.edgeWallSecondaryMesh.visible = true;
      } else {
        // pass_window
        this.edgeWallMainMesh.scale.set(1.0, 1.02, 0.16);
        this.edgeWallMainMesh.position.set(0, 0.51, 0);
        this.edgeWallSecondaryMesh.scale.set(1.0, 0.72, 0.14);
        this.edgeWallSecondaryMesh.position.set(0, 2.34, 0);
        this.edgeWallSecondaryMesh.visible = true;
      }
      this.edgeWallGhostGroup.visible = true;

      const label = isToggleRemove
        ? 'Bấm gỡ về kho'
        : !canBuy
          ? 'Không đủ tiền / hết kho'
          : existingWallId
            ? hasStock
              ? 'Thay từ kho (0đ)'
              : `Thay thế (-${formatVnd(wallEdgeSpec.priceVnd)})`
            : hasStock
              ? 'Đặt từ kho (0đ)'
              : `Đặt (-${formatVnd(wallEdgeSpec.priceVnd)})`;
      this.overlayConfigs.push({
        key: 'build:edge_price',
        anchorObj: this.edgeWallGhostGroup,
        localOffset: [0, 2.1, 0],
        distanceFactor: 14,
        zIndexRange: [20, 4],
        contentSig: `ep:${hoverEdgeKey}:${label}:${valid ? 1 : 0}`,
        renderContent: (el) => {
          el.innerHTML = '';
          el.appendChild(makePriceHintNode(label, valid));
        },
      });
    } else {
      this.edgeWallGhostGroup.visible = false;
    }

    const isSameSpotAsMoving = Boolean(
      movingPlacedItem &&
        ghostCell &&
        ghostCell.gx === movingPlacedItem.gx &&
        ghostCell.gz === movingPlacedItem.gz,
    );

    // Ghost Furniture Preview
    if (ghostWorld && selectedBuildTarget && previewCatalogAssetId && !isSameSpotAsMoving) {
      const ghostConnectMask = ghostCell
        ? computeFurnitureConnectMask(
            {
              uid: movingUid ?? '__ghost__',
              assetId: previewCatalogAssetId,
              gx: ghostCell.gx,
              gz: ghostCell.gz,
              rotation: buildRotation,
            },
            draftLayout,
          )
        : 0;
      this.ghostRoot.position.set(ghostWorld.x, 0, ghostWorld.z);
      this.ghostFootprintMesh.scale.set(ghostFootprint.w * 0.94, ghostFootprint.d * 0.94, 1);
      this.ghostFootprintMesh.material = getBasicMat({
        color: ghostValid ? '#22c55e' : '#ef4444',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      this.ghostModelHolder.rotation.set(0, -(buildRotation * Math.PI) / 180, 0);
      this.ensureGhostModel(previewCatalogAssetId, ghostValid, ghostConnectMask);
      this.ghostRoot.visible = true;

      this.overlayConfigs.push({
        key: 'build:ghost_rot',
        anchorObj: this.ghostRoot,
        localOffset: [0, badgeY, 0],
        distanceFactor: 14,
        zIndexRange: [20, 4],
        contentSig: `rot:${buildRotation}`,
        renderContent: (el) => {
          el.innerHTML = '';
          el.appendChild(makeRotateBadgeNode(buildRotation, false));
        },
      });
      if (ghostPriceInfo !== null) {
        this.overlayConfigs.push({
          key: 'build:ghost_price',
          anchorObj: this.ghostRoot,
          localOffset: [0, badgeY + 0.38, 0],
          distanceFactor: 14,
          zIndexRange: [20, 4],
          contentSig: `gp:${ghostPriceInfo.label}:${ghostValid ? 1 : 0}`,
          renderContent: (el) => {
            el.innerHTML = '';
            el.appendChild(
              makePriceHintNode(
                ghostValid ? ghostPriceInfo!.label : ghostPriceInfo!.affordable ? 'Vị trí bị chặn' : ghostPriceInfo!.label,
                ghostValid,
              ),
            );
          },
        });
      }
    } else {
      this.ghostRoot.visible = false;
    }

    // 1x1 Floor Tile Ghost Preview
    if (ghostWorld && isPlacingFloorTile && surfaceUnitSpec) {
      this.floorTileGhostGroup.position.set(ghostWorld.x, 0, ghostWorld.z);
      const boxMat = this.floorTileGhostBox.material as THREE.MeshStandardMaterial;
      boxMat.color.set(ghostValid ? surfaceUnitSpec.primaryHex : '#ef4444');
      this.floorTileGhostPlane.material = getBasicMat({
        color: ghostValid ? '#22c55e' : '#ef4444',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      this.floorTileGhostGroup.visible = true;

      if (ghostPriceInfo !== null) {
        this.overlayConfigs.push({
          key: 'build:tile_price',
          anchorObj: this.floorTileGhostGroup,
          localOffset: [0, 0.72, 0],
          distanceFactor: 14,
          zIndexRange: [20, 4],
          contentSig: `tp:${ghostPriceInfo.label}:${ghostValid ? 1 : 0}`,
          renderContent: (el) => {
            el.innerHTML = '';
            el.appendChild(makePriceHintNode(ghostPriceInfo!.label, ghostValid));
          },
        });
      }
    } else {
      this.floorTileGhostGroup.visible = false;
    }

    // 1m Wall Wallpaper Guides & Preview
    this.wallGuideGroup.visible = isPlacingWallpaper;
    const wallPreview = resolveWallPreview(isPlacingWallpaper, hoverWallKey, dims.width, dims.height);
    const wallCanBuy = ghostPriceInfo === null || ghostPriceInfo.affordable;
    if (isPlacingWallpaper && wallPreview && surfaceUnitSpec) {
      this.wallPreviewGroup.position.set(wallPreview.x, 0, wallPreview.z);
      this.wallPreviewGroup.rotation.set(0, wallPreview.side === 'left' ? Math.PI / 2 : 0, 0);
      (this.wallPreviewUpper.material as THREE.MeshStandardMaterial).color.set(
        wallCanBuy ? surfaceUnitSpec.primaryHex : '#ef4444',
      );
      (this.wallPreviewLower.material as THREE.MeshStandardMaterial).color.set(
        wallCanBuy ? surfaceUnitSpec.secondaryHex : '#ef4444',
      );
      this.wallPreviewGroup.visible = true;

      if (ghostPriceInfo !== null) {
        this.overlayConfigs.push({
          key: 'build:wall_price',
          anchorObj: this.wallPreviewGroup,
          localOffset: [0, 2.1, 0],
          distanceFactor: 14,
          zIndexRange: [20, 4],
          contentSig: `wp:${ghostPriceInfo.label}:${wallCanBuy ? 1 : 0}`,
          renderContent: (el) => {
            el.innerHTML = '';
            el.appendChild(makePriceHintNode(ghostPriceInfo!.label, wallCanBuy));
          },
        });
      }
    } else {
      this.wallPreviewGroup.visible = false;
    }

    // Directional Interact Slots ('X' markers on floor) + Front Arrow for ghost or selected placed item
    const activePreviewSpec = previewCatalogAssetId ? BUILD_ASSET_BY_ID[previewCatalogAssetId] : null;
    const activeAnchorCell =
      ghostCell && selectedBuildTarget && !isSameSpotAsMoving
        ? ghostCell
        : movingPlacedItem
          ? { gx: movingPlacedItem.gx, gz: movingPlacedItem.gz }
          : null;
    const activeWorldCenter =
      ghostWorld && selectedBuildTarget && !isSameSpotAsMoving
        ? ghostWorld
        : movingPlacedItem
          ? gridToWorldCenter(
              movingPlacedItem.gx,
              movingPlacedItem.gz,
              ghostFootprint.w,
              ghostFootprint.d,
              dims.width,
              dims.height,
            )
          : null;

    if (activePreviewSpec && !activePreviewSpec.walkable && activeAnchorCell && activeWorldCenter) {
      const expectedSlots = getExpectedInteractSlotsForItem(
        activePreviewSpec.role,
        activeAnchorCell.gx,
        activeAnchorCell.gz,
        ghostFootprint.w,
        ghostFootprint.d,
        buildRotation,
      );
      const displaySlots =
        activePreviewSpec.role === 'diningTable' ? expectedSlots.slice(0, 1) : expectedSlots;

      this.interactMarkersGroup.visible = displaySlots.length > 0;
      for (let i = 0; i < this.interactSlotPool.length; i++) {
        const slot = displaySlots[i];
        const marker = this.interactSlotPool[i];
        if (!slot) {
          marker.group.visible = false;
          continue;
        }
        const inBounds = isInBounds(slot.gx, slot.gz, dims.width, dims.height);
        const occ = inBounds ? validation.grid.occupantIds[slot.gz]?.[slot.gx] : null;
        const edgeK =
          typeof slot.fromGx === 'number' && typeof slot.fromGz === 'number'
            ? edgeKeyBetweenCoords(slot.fromGx, slot.fromGz, slot.gx, slot.gz)
            : null;
        const wallKind = edgeK ? validation.grid.wallKinds[edgeK] : undefined;
        const blockedByWall = Boolean(
          wallKind &&
            wallKind !== 'door' &&
            !(wallKind === 'pass_window' && activePreviewSpec.role === 'passCounter'),
        );
        const isSolidOther =
          !inBounds ||
          blockedByWall ||
          (validation.grid.cells[slot.gz]?.[slot.gx] === 'SOLID' &&
            (!movingUid || !occ?.endsWith(movingUid)));

        const colorHex = isSolidOther
          ? '#ef4444'
          : slot.kind === 'passDrop'
            ? '#f59e0b'
            : slot.kind === 'passPickup'
              ? '#38bdf8'
              : slot.kind === 'perimeter'
                ? '#22c55e'
                : '#22d3ee';

        marker.pad.material = getBasicMat({
          color: colorHex,
          transparent: true,
          opacity: isSolidOther ? 0.34 : 0.24,
          depthWrite: false,
        });
        const barMat = getBasicMat({
          color: colorHex,
          transparent: true,
          opacity: 0.94,
          depthWrite: false,
        });
        marker.barA.material = barMat;
        marker.barB.material = barMat;

        const sw = gridToWorldCenter(slot.gx, slot.gz, 1, 1, dims.width, dims.height);
        marker.group.position.set(sw.x, 0, sw.z);
        marker.group.visible = true;
      }

      if (displaySlots.length > 0 || activePreviewSpec.role === 'diningChair') {
        const frontDir = getFrontDirection(buildRotation);
        const halfEdge =
          Math.abs(frontDir.dx) > 0 ? ghostFootprint.w * 0.5 : ghostFootprint.d * 0.5;
        this.frontArrowHolder.position.set(
          activeWorldCenter.x + frontDir.dx * (halfEdge + 0.14),
          0,
          activeWorldCenter.z + frontDir.dz * (halfEdge + 0.14),
        );
        this.frontArrowHolder.rotation.set(0, -(buildRotation * Math.PI) / 180, 0);
        this.frontArrowHolder.visible = true;

        if (activePreviewSpec.role === 'diningChair') {
          const tx = activeAnchorCell.gx + frontDir.dx;
          const tz = activeAnchorCell.gz + frontDir.dz;
          const targetTbl = draftLayout.items.find(
            (it) => it.gx === tx && it.gz === tz && BUILD_ASSET_BY_ID[it.assetId]?.role === 'diningTable',
          );
          const ek = edgeKeyBetweenCoords(activeAnchorCell.gx, activeAnchorCell.gz, tx, tz);
          const wallSpec = ek ? WALL_EDGE_BY_ID[draftLayout.walls?.[ek] ?? ''] : undefined;
          const isPaired = Boolean(targetTbl && !wallSpec?.blocksMovement);
          const anchorObj =
            ghostWorld && !isSameSpotAsMoving ? this.ghostRoot : this.selectedItemAnchor;
          this.overlayConfigs.push({
            key: 'build:chair_pair',
            anchorObj,
            localOffset: [0, badgeY + 0.72, 0],
            distanceFactor: 14,
            zIndexRange: [20, 4],
            contentSig: `cp:${isPaired ? 1 : 0}`,
            renderContent: (el) => {
              el.innerHTML = '';
              el.appendChild(
                makePriceHintNode(isPaired ? '✓ Khớp bàn' : '↻ Xoay hướng vào bàn', isPaired),
              );
            },
          });
        }
      } else {
        this.frontArrowHolder.visible = false;
      }
    } else {
      this.interactMarkersGroup.visible = false;
    }

    // Functional Decor Aura Radius Ring (when placing or inspecting an aura decor item)
    const activeAuraSpec = previewCatalogAssetId
      ? BUILD_ASSET_BY_ID[previewCatalogAssetId]?.auraEffect ?? null
      : null;
    if (activeAuraSpec) {
      let auraPos: { x: number; z: number } | null = null;
      if (ghostWorld && !isSameSpotAsMoving) {
        auraPos = ghostWorld;
      } else if (movingPlacedItem) {
        auraPos = gridToWorldCenter(
          movingPlacedItem.gx,
          movingPlacedItem.gz,
          ghostFootprint.w,
          ghostFootprint.d,
          dims.width,
          dims.height,
        );
      }
      if (auraPos) {
        const isTipAura = Boolean(activeAuraSpec.tipBonusPct && activeAuraSpec.tipBonusPct > 0);
        const auraHex = isTipAura ? '#f59e0b' : '#38bdf8';
        this.auraDiscMat.color.set(auraHex);
        this.auraOutlineMat.color.set(auraHex);
        this.auraRadiusGroup.position.set(auraPos.x, 0, auraPos.z);
        this.auraRadiusGroup.scale.set(activeAuraSpec.radiusTiles, 1, activeAuraSpec.radiusTiles);
        this.auraRadiusGroup.visible = true;
      } else {
        this.auraRadiusGroup.visible = false;
      }
    } else {
      this.auraRadiusGroup.visible = false;
    }

    // Selected Placed Item Interactive Rotate Badge
    if (movingPlacedItem && (!ghostWorld || isSameSpotAsMoving)) {
      const selWorld = gridToWorldCenter(
        movingPlacedItem.gx,
        movingPlacedItem.gz,
        ghostFootprint.w,
        ghostFootprint.d,
        dims.width,
        dims.height,
      );
      this.selectedItemAnchor.position.set(selWorld.x, 0, selWorld.z);
      this.overlayConfigs.push({
        key: 'build:sel_rot',
        anchorObj: this.selectedItemAnchor,
        localOffset: [0, badgeY, 0],
        distanceFactor: 14,
        zIndexRange: [20, 4],
        interactive: true,
        contentSig: `selrot:${buildRotation}`,
        renderContent: (el) => {
          el.innerHTML = '';
          el.appendChild(makeRotateBadgeNode(buildRotation, true, onRotate));
        },
      });
    }
  }

  syncOverlays(overlays: WorldOverlayManager): void {
    if (!this.active) {
      overlays.removeByPrefix('build:');
      return;
    }
    overlays.syncNamespace('build:', this.overlayConfigs);
  }

  worldPointToGrid(point: THREE.Vector3): { gx: number; gz: number } {
    return worldToGrid(point.x, point.z, this.gridW, this.gridH);
  }

  hitToEdgeKey(point: THREE.Vector3, edgeMargin = BISTRO_EDGE_MARGIN): string | null {
    return hitPointToSubCell(point.x, point.z, edgeMargin, this.gridW, this.gridH).edgeKey;
  }

  hitToWallKey(
    side: 'backWall' | 'leftWall' | 'floor',
    point: THREE.Vector3,
    interiorWalls?: Record<string, string>,
  ): string | null {
    const halfW = this.gridW / 2;
    const halfD = this.gridH / 2;
    if (side === 'backWall') {
      const gx = Math.max(0, Math.min(this.gridW - 1, Math.floor(point.x + halfW)));
      return `back:${gx}`;
    }
    if (side === 'leftWall') {
      const gz = Math.max(0, Math.min(this.gridH - 1, Math.floor(point.z + halfD)));
      return `left:${gz}`;
    }
    if (!interiorWalls) return null;
    const sub = hitPointToSubCell(point.x, point.z, 0.44, this.gridW, this.gridH);
    if (!sub.edgeKey || !interiorWalls[sub.edgeKey]) return null;
    const face =
      sub.zone === 'north' ? 's' : sub.zone === 'south' ? 'n' : sub.zone === 'west' ? 'e' : 'w';
    return `edge:${sub.edgeKey}:${face}`;
  }

  dispose(): void {
    this.cancelGhostGlb?.();
    clearChildSubtrees(this.ghostModelHolder);
    this.gridMat.dispose();
    this.unpairedGeom.dispose();
    this.floorTileGhostBox.material instanceof THREE.Material && this.floorTileGhostBox.material.dispose();
    this.wallPreviewUpper.material instanceof THREE.Material && this.wallPreviewUpper.material.dispose();
    this.wallPreviewLower.material instanceof THREE.Material && this.wallPreviewLower.material.dispose();
    this.edgeWallMainMesh.material instanceof THREE.Material && this.edgeWallMainMesh.material.dispose();
    this.edgeWallSecondaryMesh.material instanceof THREE.Material && this.edgeWallSecondaryMesh.material.dispose();
    this.auraDiscGeom.dispose();
    this.auraOutlineGeom.dispose();
    this.auraDiscMat.dispose();
    this.auraOutlineMat.dispose();
    disposeSubtree(this.group);
  }
}
