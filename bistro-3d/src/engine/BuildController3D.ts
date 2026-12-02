import {
  BISTRO_GRID_HEIGHT,
  BISTRO_GRID_WIDTH,
  BUILD_ASSET_BY_ID,
  getRotatedFootprint,
  gridToWorldCenter,
  SURFACE_BY_ID,
  validateBistroLayout,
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
  varying vec2 vGridUv;
  void main() {
    vGridUv = uv * vec2(${BISTRO_GRID_WIDTH}.0, ${BISTRO_GRID_HEIGHT}.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GRID_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vGridUv;

  void main() {
    vec2 cell = abs(fract(vGridUv - 0.5) - 0.5);
    vec2 fw = max(fwidth(vGridUv), vec2(0.0025));

    vec2 innerDist = cell / fw;
    float innerLine = 1.0 - min(min(innerDist.x, innerDist.y), 1.0);

    vec2 haloDist = max(cell - fw * 0.55, 0.0) / fw;
    float haloLine = 1.0 - min(min(haloDist.x, haloDist.y), 1.0);

    float borderX = min(vGridUv.x, ${BISTRO_GRID_WIDTH}.0 - vGridUv.x) / fw.x;
    float borderY = min(vGridUv.y, ${BISTRO_GRID_HEIGHT}.0 - vGridUv.y) / fw.y;
    float isPerimeter = 1.0 - clamp(min(borderX, borderY) * 0.5, 0.0, 1.0);

    vec2 tileIdx = floor(vGridUv);
    float checker = mod(tileIdx.x + tileIdx.y, 2.0);
    float checkerAlpha = checker > 0.5 ? 0.04 : 0.0;

    vec3 haloColor = vec3(0.07, 0.05, 0.03);
    vec3 lineColor = mix(vec3(0.99, 0.91, 0.62), vec3(0.98, 0.75, 0.14), isPerimeter);

    vec3 outColor = mix(vec3(1.0, 0.96, 0.85), haloColor, clamp(haloLine, 0.0, 1.0));
    outColor = mix(outColor, lineColor, clamp(innerLine * 1.15, 0.0, 1.0));

    float lineAlpha = max(innerLine * 0.82, haloLine * 0.34);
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
): { side: 'back' | 'left'; x: number; z: number } | null {
  if (!isPlacingWallpaper || !hoverWallKey) return null;
  if (hoverWallKey.startsWith('back:')) {
    const gx = Number(hoverWallKey.slice(5));
    if (!Number.isInteger(gx) || gx < 0 || gx >= BISTRO_GRID_WIDTH) return null;
    return { side: 'back', x: -BISTRO_BOUNDS.halfW + 0.5 + gx, z: -BISTRO_BOUNDS.halfD + 0.025 };
  }
  if (hoverWallKey.startsWith('left:')) {
    const gz = Number(hoverWallKey.slice(5));
    if (!Number.isInteger(gz) || gz < 0 || gz >= BISTRO_GRID_HEIGHT) return null;
    return { side: 'left', x: -BISTRO_BOUNDS.halfW + 0.025, z: -BISTRO_BOUNDS.halfD + 0.5 + gz };
  }
  return null;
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
  private readonly collidersInst: THREE.InstancedMesh;
  private readonly hoverCellMesh: THREE.Mesh;

  private readonly ghostRoot = new THREE.Group();
  private readonly ghostFootprintMesh: THREE.Mesh;
  private readonly ghostModelHolder = new THREE.Group();

  private readonly floorTileGhostGroup = new THREE.Group();
  private readonly floorTileGhostBox: THREE.Mesh;
  private readonly floorTileGhostPlane: THREE.Mesh;

  private readonly wallGuideGroup = new THREE.Group();
  private readonly wallPreviewGroup = new THREE.Group();
  private readonly wallPreviewUpper: THREE.Mesh;
  private readonly wallPreviewLower: THREE.Mesh;

  private readonly selectedItemAnchor = new THREE.Group();
  private readonly dummy = new THREE.Object3D();

  private active = false;
  private placingWallpaper = false;
  private currentGhostAssetId: string | null = null;
  private currentGhostValid: boolean | null = null;
  private cancelGhostGlb: (() => void) | null = null;
  private overlayConfigs: OverlayConfig[] = [];

  constructor() {
    this.group.visible = false;

    // 1. AA Grid Plane
    this.gridMat = new THREE.ShaderMaterial({
      vertexShader: GRID_VERTEX_SHADER,
      fragmentShader: GRID_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const gridMesh = new THREE.Mesh(
      getPlaneGeom(BISTRO_GRID_WIDTH, BISTRO_GRID_HEIGHT),
      this.gridMat,
    );
    gridMesh.position.set(0, 0.028, 0);
    gridMesh.rotation.set(-Math.PI / 2, 0, 0);
    gridMesh.renderOrder = 4;
    gridMesh.raycast = NOOP_RAYCAST;
    this.group.add(gridMesh);

    // 2. InstancedMesh Solid Colliders (1 single draw call)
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
      BISTRO_GRID_WIDTH * BISTRO_GRID_HEIGHT,
    );
    this.collidersInst.count = 0;
    this.collidersInst.renderOrder = 3;
    this.collidersInst.frustumCulled = false;
    this.collidersInst.raycast = NOOP_RAYCAST;
    this.group.add(this.collidersInst);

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

    // 6. Wall Segment Dividers + Preview
    const divMat = getBasicMat({ color: '#fde68a', transparent: true, opacity: 0.55, depthWrite: false });
    const backDivGeom = getBoxGeom(0.02, BISTRO_BOUNDS.wallHeight, 0.008);
    const leftDivGeom = getBoxGeom(0.008, BISTRO_BOUNDS.wallHeight, 0.02);
    for (let i = 0; i <= BISTRO_GRID_WIDTH; i++) {
      const m = new THREE.Mesh(backDivGeom, divMat);
      m.position.set(-BISTRO_BOUNDS.halfW + i, BISTRO_BOUNDS.wallHeight / 2, -BISTRO_BOUNDS.halfD + 0.012);
      m.raycast = NOOP_RAYCAST;
      this.wallGuideGroup.add(m);
    }
    for (let i = 0; i <= BISTRO_GRID_HEIGHT; i++) {
      const m = new THREE.Mesh(leftDivGeom, divMat);
      m.position.set(-BISTRO_BOUNDS.halfW + 0.012, BISTRO_BOUNDS.wallHeight / 2, -BISTRO_BOUNDS.halfD + i);
      m.raycast = NOOP_RAYCAST;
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

    // 7. Raycast Planes (invisible, colorWrite=false)
    const invisMat = getBasicMat({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
    this.backWallRaycastMesh = new THREE.Mesh(
      getPlaneGeom(BISTRO_BOUNDS.width, BISTRO_BOUNDS.wallHeight),
      invisMat,
    );
    this.backWallRaycastMesh.position.set(0, BISTRO_BOUNDS.wallHeight / 2, -BISTRO_BOUNDS.halfD + 0.015);
    this.backWallRaycastMesh.userData.__buildHit = 'backWall';

    this.leftWallRaycastMesh = new THREE.Mesh(
      getPlaneGeom(BISTRO_BOUNDS.depth, BISTRO_BOUNDS.wallHeight),
      invisMat,
    );
    this.leftWallRaycastMesh.position.set(-BISTRO_BOUNDS.halfW + 0.015, BISTRO_BOUNDS.wallHeight / 2, 0);
    this.leftWallRaycastMesh.rotation.set(0, Math.PI / 2, 0);
    this.leftWallRaycastMesh.userData.__buildHit = 'leftWall';

    this.wallGuideGroup.add(this.backWallRaycastMesh, this.leftWallRaycastMesh);
    this.wallGuideGroup.visible = false;
    this.group.add(this.wallGuideGroup);

    this.floorRaycastMesh = new THREE.Mesh(
      getPlaneGeom(BISTRO_GRID_WIDTH, BISTRO_GRID_HEIGHT),
      invisMat,
    );
    this.floorRaycastMesh.position.set(0, 0.02, 0);
    this.floorRaycastMesh.rotation.set(-Math.PI / 2, 0, 0);
    this.floorRaycastMesh.userData.__buildHit = 'floor';
    this.group.add(this.floorRaycastMesh);

    this.group.add(this.selectedItemAnchor);
  }

  getRaycastTargets(): THREE.Object3D[] {
    if (!this.active) return [];
    return this.placingWallpaper
      ? [this.backWallRaycastMesh, this.leftWallRaycastMesh]
      : [this.floorRaycastMesh];
  }

  private ensureGhostModel(assetId: string, valid: boolean): void {
    if (this.currentGhostAssetId !== assetId) {
      this.currentGhostAssetId = assetId;
      this.currentGhostValid = null;
      this.cancelGhostGlb?.();
      clearChildSubtrees(this.ghostModelHolder);
      this.cancelGhostGlb = mountBuildAssetModel(this.ghostModelHolder, { catalogAssetId: assetId });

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

  sync(params: {
    buildMode: boolean;
    draftLayout: BistroLayoutState | null;
    selectedBuildTarget: SelectedBuildTarget | null;
    buildRotation: GridRotation;
    hoverGridCell: { gx: number; gz: number } | null;
    hoverWallKey: string | null;
    balanceVnd: number;
    onRotate: () => void;
  }): void {
    const {
      buildMode,
      draftLayout,
      selectedBuildTarget,
      buildRotation,
      hoverGridCell,
      hoverWallKey,
      balanceVnd,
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
    const validation = validateBistroLayout(draftLayout);

    // Update SOLID collider instances
    let colIdx = 0;
    for (let gz = 0; gz < BISTRO_GRID_HEIGHT; gz++) {
      for (let gx = 0; gx < BISTRO_GRID_WIDTH; gx++) {
        if (validation.grid.cells[gz]?.[gx] !== 'SOLID') continue;
        const wc = gridToWorldCenter(gx, gz, 1, 1);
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

    let ghostFootprint = { w: 1, d: 1 };
    let isWalkableAsset = false;
    let movingUid: string | null = null;
    let movingPlacedItem: BistroLayoutState['items'][number] | null = null;
    let previewCatalogAssetId: string | null = null;
    let badgeY = 1.85;
    let buyPriceHint: number | null = null;

    const surfaceUnitSpec =
      selectedBuildTarget?.kind === 'surface_unit'
        ? SURFACE_BY_ID[selectedBuildTarget.surfaceId] ?? null
        : null;
    const isPlacingWallpaper = Boolean(surfaceUnitSpec && surfaceUnitSpec.slot === 'wallStyle');
    const isPlacingFloorTile = Boolean(surfaceUnitSpec && surfaceUnitSpec.slot !== 'wallStyle');
    this.placingWallpaper = isPlacingWallpaper;

    if (selectedBuildTarget?.kind === 'new_asset') {
      const sp = BUILD_ASSET_BY_ID[selectedBuildTarget.assetId];
      if (sp) {
        previewCatalogAssetId = selectedBuildTarget.assetId;
        ghostFootprint = getRotatedFootprint(sp.width, sp.depth, buildRotation);
        isWalkableAsset = sp.walkable;
        badgeY = badgeHeightForRole(sp.role);
        if (selectedBuildTarget.mode === 'buy') buyPriceHint = sp.priceVnd;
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
      if (selectedBuildTarget.mode === 'buy') buyPriceHint = surfaceUnitSpec.priceVnd;
    }

    let ghostWorld: { x: number; z: number } | null = null;
    let ghostCell: { gx: number; gz: number } | null = null;
    let ghostValid = true;
    if (hoverGridCell && selectedBuildTarget && !isPlacingWallpaper) {
      const px = Math.min(BISTRO_GRID_WIDTH - ghostFootprint.w, hoverGridCell.gx);
      const pz = Math.min(BISTRO_GRID_HEIGHT - ghostFootprint.d, hoverGridCell.gz);
      ghostCell = { gx: px, gz: pz };
      ghostWorld = gridToWorldCenter(px, pz, ghostFootprint.w, ghostFootprint.d);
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
      if (buyPriceHint !== null && balanceVnd < buyPriceHint) {
        ghostValid = false;
      }
    }

    // Hover cursor indicator
    if (hoverGridCell && !selectedBuildTarget) {
      const wc = gridToWorldCenter(hoverGridCell.gx, hoverGridCell.gz, 1, 1);
      this.hoverCellMesh.position.set(wc.x, 0.031, wc.z);
      this.hoverCellMesh.visible = true;
    } else {
      this.hoverCellMesh.visible = false;
    }

    const isSameSpotAsMoving = Boolean(
      movingPlacedItem &&
        ghostCell &&
        ghostCell.gx === movingPlacedItem.gx &&
        ghostCell.gz === movingPlacedItem.gz,
    );

    // Ghost Furniture Preview
    if (ghostWorld && selectedBuildTarget && previewCatalogAssetId && !isSameSpotAsMoving) {
      this.ghostRoot.position.set(ghostWorld.x, 0, ghostWorld.z);
      this.ghostFootprintMesh.scale.set(ghostFootprint.w * 0.94, ghostFootprint.d * 0.94, 1);
      this.ghostFootprintMesh.material = getBasicMat({
        color: ghostValid ? '#22c55e' : '#ef4444',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      this.ghostModelHolder.rotation.set(0, -(buildRotation * Math.PI) / 180, 0);
      this.ensureGhostModel(previewCatalogAssetId, ghostValid);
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
      if (buyPriceHint !== null) {
        this.overlayConfigs.push({
          key: 'build:ghost_price',
          anchorObj: this.ghostRoot,
          localOffset: [0, badgeY + 0.38, 0],
          distanceFactor: 14,
          zIndexRange: [20, 4],
          contentSig: `gp:${buyPriceHint}:${ghostValid ? 1 : 0}`,
          renderContent: (el) => {
            el.innerHTML = '';
            el.appendChild(
              makePriceHintNode(
                ghostValid ? `Đặt: -${formatVnd(buyPriceHint!)}` : 'Không thể đặt',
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

      if (buyPriceHint !== null) {
        this.overlayConfigs.push({
          key: 'build:tile_price',
          anchorObj: this.floorTileGhostGroup,
          localOffset: [0, 0.72, 0],
          distanceFactor: 14,
          zIndexRange: [20, 4],
          contentSig: `tp:${buyPriceHint}:${ghostValid ? 1 : 0}`,
          renderContent: (el) => {
            el.innerHTML = '';
            el.appendChild(
              makePriceHintNode(
                ghostValid ? `Lát 1×1: -${formatVnd(buyPriceHint!)}` : 'Không đủ tiền',
                ghostValid,
              ),
            );
          },
        });
      }
    } else {
      this.floorTileGhostGroup.visible = false;
    }

    // 1m Wall Wallpaper Guides & Preview
    this.wallGuideGroup.visible = isPlacingWallpaper;
    const wallPreview = resolveWallPreview(isPlacingWallpaper, hoverWallKey);
    const wallCanBuy = buyPriceHint === null || balanceVnd >= buyPriceHint;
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

      if (buyPriceHint !== null) {
        this.overlayConfigs.push({
          key: 'build:wall_price',
          anchorObj: this.wallPreviewGroup,
          localOffset: [0, 2.1, 0],
          distanceFactor: 14,
          zIndexRange: [20, 4],
          contentSig: `wp:${buyPriceHint}:${wallCanBuy ? 1 : 0}`,
          renderContent: (el) => {
            el.innerHTML = '';
            el.appendChild(
              makePriceHintNode(
                wallCanBuy ? `Dán mảng 1m: -${formatVnd(buyPriceHint!)}` : 'Không đủ tiền',
                wallCanBuy,
              ),
            );
          },
        });
      }
    } else {
      this.wallPreviewGroup.visible = false;
    }

    // Selected Placed Item Interactive Rotate Badge
    if (movingPlacedItem && (!ghostWorld || isSameSpotAsMoving)) {
      const selWorld = gridToWorldCenter(
        movingPlacedItem.gx,
        movingPlacedItem.gz,
        ghostFootprint.w,
        ghostFootprint.d,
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
    return worldToGrid(point.x, point.z);
  }

  hitToWallKey(side: 'backWall' | 'leftWall', point: THREE.Vector3): string {
    if (side === 'backWall') {
      const gx = Math.max(0, Math.min(BISTRO_GRID_WIDTH - 1, Math.floor(point.x + BISTRO_BOUNDS.halfW)));
      return `back:${gx}`;
    }
    const gz = Math.max(0, Math.min(BISTRO_GRID_HEIGHT - 1, Math.floor(point.z + BISTRO_BOUNDS.halfD)));
    return `left:${gz}`;
  }

  dispose(): void {
    this.cancelGhostGlb?.();
    clearChildSubtrees(this.ghostModelHolder);
    this.gridMat.dispose();
    this.floorTileGhostBox.material instanceof THREE.Material && this.floorTileGhostBox.material.dispose();
    this.wallPreviewUpper.material instanceof THREE.Material && this.wallPreviewUpper.material.dispose();
    this.wallPreviewLower.material instanceof THREE.Material && this.wallPreviewLower.material.dispose();
    disposeSubtree(this.group);
  }
}
