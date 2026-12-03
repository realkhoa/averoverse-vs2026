import * as THREE from 'three';

/**
 * @file bistro-3d/src/engine/ThreePool.ts
 * @brief Shared GeometryPool & MaterialPool + safe GPU disposal utilities for Vanilla Three.js.
 *
 * Pooled resources are tagged `userData.__pooled = true` so `disposeSubtree()` only frees
 * per-instance shaders, textures, or ghost/animated material clones without touching shared pools.
 */

export const NOOP_RAYCAST = () => {};

const geomCache = new Map<string, THREE.BufferGeometry>();
const stdMatCache = new Map<string, THREE.MeshStandardMaterial>();
const basicMatCache = new Map<string, THREE.MeshBasicMaterial>();

function q(n: number): string {
  return Number.isFinite(n) ? n.toFixed(4) : '0';
}

function registerGeom<T extends THREE.BufferGeometry>(key: string, create: () => T): T {
  const cached = geomCache.get(key);
  if (cached) return cached as T;
  const geom = create();
  geom.userData.__pooled = true;
  geomCache.set(key, geom);
  return geom;
}

export function getBoxGeom(w: number, h: number, d: number): THREE.BoxGeometry {
  return registerGeom(`box:${q(w)}:${q(h)}:${q(d)}`, () => new THREE.BoxGeometry(w, h, d));
}

export function getPlaneGeom(w: number, h: number): THREE.PlaneGeometry {
  return registerGeom(`plane:${q(w)}:${q(h)}`, () => new THREE.PlaneGeometry(w, h));
}

export function getCylinderGeom(
  rTop: number,
  rBot: number,
  h: number,
  radialSegments = 10,
): THREE.CylinderGeometry {
  return registerGeom(
    `cyl:${q(rTop)}:${q(rBot)}:${q(h)}:${radialSegments}`,
    () => new THREE.CylinderGeometry(rTop, rBot, h, radialSegments),
  );
}

export function getSphereGeom(
  radius: number,
  wSeg = 12,
  hSeg = 10,
  phiStart = 0,
  phiLength = Math.PI * 2,
  thetaStart = 0,
  thetaLength = Math.PI,
): THREE.SphereGeometry {
  return registerGeom(
    `sph:${q(radius)}:${wSeg}:${hSeg}:${q(phiStart)}:${q(phiLength)}:${q(thetaStart)}:${q(thetaLength)}`,
    () => new THREE.SphereGeometry(radius, wSeg, hSeg, phiStart, phiLength, thetaStart, thetaLength),
  );
}

export function getDodecahedronGeom(radius: number, detail = 0): THREE.DodecahedronGeometry {
  return registerGeom(
    `dod:${q(radius)}:${detail}`,
    () => new THREE.DodecahedronGeometry(radius, detail),
  );
}

export function getOctahedronGeom(radius: number, detail = 0): THREE.OctahedronGeometry {
  return registerGeom(
    `oct:${q(radius)}:${detail}`,
    () => new THREE.OctahedronGeometry(radius, detail),
  );
}

export function getConeGeom(radius: number, height: number, segs = 10): THREE.ConeGeometry {
  return registerGeom(
    `cone:${q(radius)}:${q(height)}:${segs}`,
    () => new THREE.ConeGeometry(radius, height, segs),
  );
}

export function getCapsuleGeom(
  radius: number,
  length: number,
  capSegs = 4,
  radialSegs = 8,
): THREE.CapsuleGeometry {
  return registerGeom(
    `cap:${q(radius)}:${q(length)}:${capSegs}:${radialSegs}`,
    () => new THREE.CapsuleGeometry(radius, length, capSegs, radialSegs),
  );
}

export function getRingGeom(
  innerRadius: number,
  outerRadius: number,
  thetaSegments = 18,
): THREE.RingGeometry {
  return registerGeom(
    `ring:${q(innerRadius)}:${q(outerRadius)}:${thetaSegments}`,
    () => new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments),
  );
}

export interface StandardMatParams {
  color?: string | number;
  roughness?: number;
  metalness?: number;
  emissive?: string | number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
}

export function getStandardMat(params: StandardMatParams): THREE.MeshStandardMaterial {
  const colorStr =
    typeof params.color === 'number'
      ? `#${params.color.toString(16).padStart(6, '0')}`
      : (params.color ?? '#ffffff').toLowerCase();
  const roughness = params.roughness ?? 1;
  const metalness = params.metalness ?? 0;
  const emissiveStr =
    typeof params.emissive === 'number'
      ? `#${params.emissive.toString(16).padStart(6, '0')}`
      : (params.emissive ?? '#000000').toLowerCase();
  const emissiveIntensity = params.emissiveIntensity ?? (params.emissive ? 1 : 0);
  const transparent = Boolean(params.transparent);
  const opacity = params.opacity ?? 1;
  const depthWrite = params.depthWrite ?? true;

  const key = `std:${colorStr}:r${q(roughness)}:m${q(metalness)}:e${emissiveStr}:ei${q(emissiveIntensity)}:t${transparent ? 1 : 0}:o${q(opacity)}:dw${depthWrite ? 1 : 0}`;
  const cached = stdMatCache.get(key);
  if (cached) return cached;

  const mat = new THREE.MeshStandardMaterial({
    color: colorStr,
    roughness,
    metalness,
    emissive: emissiveStr,
    emissiveIntensity,
    transparent,
    opacity,
    depthWrite,
  });
  mat.userData.__pooled = true;
  stdMatCache.set(key, mat);
  return mat;
}

export type ConnectedFurnitureVariant = 'wood_table' | 'fine_table' | 'sofa_seat' | 'sofa_back';

/**
 * Generates and pools seamless procedural CanvasTexture-backed MeshStandardMaterials
 * for connectable 1×1 square/banquet tables (4-way) and sofa benches (lateral left/right).
 * Outer border trim/bevel/piping is drawn ONLY on unconnected sides of `connectMask`:
 *   bit 1 = Back (-Z / top UV), bit 2 = Right (+X), bit 4 = Front (+Z / bottom UV), bit 8 = Left (-X).
 */
export function getConnectedFurnitureMat(
  variant: ConnectedFurnitureVariant,
  connectMask: number,
  highlighted = false,
): THREE.MeshStandardMaterial {
  const mask = connectMask & 0x0f;
  const key = `conn:${variant}:${mask}:${highlighted ? 1 : 0}`;
  const cached = stdMatCache.get(key);
  if (cached) return cached;

  const baseFallback =
    highlighted
      ? '#f59e0b'
      : variant === 'wood_table'
        ? '#b46936'
        : variant === 'fine_table'
          ? '#7c2d12'
          : '#991b1b';

  if (typeof document === 'undefined') {
    const fallback = new THREE.MeshStandardMaterial({
      color: baseFallback,
      roughness: variant === 'fine_table' ? 0.42 : variant === 'wood_table' ? 0.58 : 0.78,
    });
    fallback.userData.__pooled = true;
    stdMatCache.set(key, fallback);
    return fallback;
  }

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const hasBack = (mask & 1) !== 0;
    const hasRight = (mask & 2) !== 0;
    const hasFront = (mask & 4) !== 0;
    const hasLeft = (mask & 8) !== 0;

    if (variant === 'wood_table') {
      ctx.fillStyle = highlighted ? '#f59e0b' : '#b46936';
      ctx.fillRect(0, 0, size, size);
      // Continuous horizontal wood plank grain so left/right joins match seamlessly
      ctx.fillStyle = highlighted ? 'rgba(120, 53, 15, 0.25)' : 'rgba(92, 45, 16, 0.22)';
      for (let y = 16; y < size; y += 32) {
        ctx.fillRect(0, y, size, 3);
      }
      ctx.fillStyle = 'rgba(255, 240, 214, 0.1)';
      for (let y = 6; y < size; y += 32) {
        ctx.fillRect(0, y, size, 6);
      }
      // Subtle edge molding ONLY on exposed outer boundaries
      const trimW = 9;
      ctx.fillStyle = highlighted ? '#fde68a' : '#78350f';
      if (!hasBack) ctx.fillRect(0, 0, size, trimW);
      if (!hasFront) ctx.fillRect(0, size - trimW, size, trimW);
      if (!hasLeft) ctx.fillRect(0, 0, trimW, size);
      if (!hasRight) ctx.fillRect(size - trimW, 0, trimW, size);
    } else if (variant === 'fine_table') {
      ctx.fillStyle = highlighted ? '#d97706' : '#7c2d12';
      ctx.fillRect(0, 0, size, size);
      // Rich mahogany sheen bands
      ctx.fillStyle = 'rgba(255, 237, 213, 0.07)';
      for (let i = 0; i < size; i += 16) {
        ctx.fillRect(i, 0, 5, size);
      }
      // Gold runner inlay along connected axis or subtle center crest on isolated tile
      ctx.fillStyle = '#eab308';
      const hasHoriz = hasLeft || hasRight;
      const hasVert = hasBack || hasFront;
      if (hasHoriz && !hasVert) {
        ctx.fillRect(0, size * 0.44, size, size * 0.12);
      } else if (hasVert && !hasHoriz) {
        ctx.fillRect(size * 0.44, 0, size * 0.12, size);
      }
      // Brass trim along exposed outer edges ONLY
      const trimW = 8;
      ctx.fillStyle = '#f59e0b';
      if (!hasBack) ctx.fillRect(0, 0, size, trimW);
      if (!hasFront) ctx.fillRect(0, size - trimW, size, trimW);
      if (!hasLeft) ctx.fillRect(0, 0, trimW, size);
      if (!hasRight) ctx.fillRect(size - trimW, 0, trimW, size);
    } else {
      // sofa_seat or sofa_back: plush crimson velvet with stitched quilting & end piping only on unconnected ends
      ctx.fillStyle = highlighted ? '#d97706' : '#991b1b';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(size * 0.5 - 1, 0, 2, size);
      ctx.fillRect(0, size * 0.5 - 1, size, 2);
      ctx.fillStyle = '#f59e0b';
      if (!hasLeft) ctx.fillRect(0, 0, 7, size);
      if (!hasRight) ctx.fillRect(size - 7, 0, 7, size);
      if (variant === 'sofa_back') {
        ctx.fillRect(0, 0, size, 6);
      } else {
        ctx.fillRect(0, size - 6, size, 6);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: variant === 'fine_table' ? 0.4 : variant === 'wood_table' ? 0.58 : 0.78,
    metalness: variant === 'fine_table' ? 0.08 : 0,
  });
  mat.userData.__pooled = true;
  stdMatCache.set(key, mat);
  return mat;
}

export interface BasicMatParams {
  color?: string | number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  colorWrite?: boolean;
  side?: THREE.Side;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
}

export function getBasicMat(params: BasicMatParams): THREE.MeshBasicMaterial {
  const colorStr =
    typeof params.color === 'number'
      ? `#${params.color.toString(16).padStart(6, '0')}`
      : (params.color ?? '#ffffff').toLowerCase();
  const transparent = Boolean(params.transparent);
  const opacity = params.opacity ?? 1;
  const depthWrite = params.depthWrite ?? true;
  const colorWrite = params.colorWrite ?? true;
  const side = params.side ?? THREE.FrontSide;
  const po = Boolean(params.polygonOffset);
  const pof = params.polygonOffsetFactor ?? 0;
  const pou = params.polygonOffsetUnits ?? 0;

  const key = `bas:${colorStr}:t${transparent ? 1 : 0}:o${q(opacity)}:dw${depthWrite ? 1 : 0}:cw${colorWrite ? 1 : 0}:s${side}:po${po ? 1 : 0}:${pof}:${pou}`;
  const cached = basicMatCache.get(key);
  if (cached) return cached;

  const mat = new THREE.MeshBasicMaterial({
    color: colorStr,
    transparent,
    opacity,
    depthWrite,
    colorWrite,
    side,
    polygonOffset: po,
    polygonOffsetFactor: pof,
    polygonOffsetUnits: pou,
  });
  mat.userData.__pooled = true;
  basicMatCache.set(key, mat);
  return mat;
}

function disposeSingleMaterial(mat: THREE.Material): void {
  if (mat.userData.__pooled) return;
  const anyMat = mat as unknown as Record<string, unknown>;
  for (const field of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
    const tex = anyMat[field];
    if (tex && tex instanceof THREE.Texture && !tex.userData.__pooled) {
      tex.dispose();
    }
  }
  mat.dispose();
}

export function disposeSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData.__pooled) {
      mesh.geometry.dispose();
    }
    const rawMat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(rawMat)) {
      for (const m of rawMat) {
        if (m) disposeSingleMaterial(m);
      }
    } else if (rawMat) {
      disposeSingleMaterial(rawMat);
    }
  });
}

export function clearChildSubtrees(parent: THREE.Object3D): void {
  while (parent.children.length > 0) {
    const child = parent.children[parent.children.length - 1];
    parent.remove(child);
    disposeSubtree(child);
  }
}

export function makeMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  opts?: {
    pos?: [number, number, number];
    rot?: [number, number, number];
    scale?: [number, number, number] | number;
    castShadow?: boolean;
    receiveShadow?: boolean;
    renderOrder?: number;
    noRaycast?: boolean;
  },
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  if (opts?.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
  if (opts?.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
  if (opts?.scale !== undefined) {
    if (typeof opts.scale === 'number') m.scale.setScalar(opts.scale);
    else m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
  }
  if (opts?.castShadow) m.castShadow = true;
  if (opts?.receiveShadow) m.receiveShadow = true;
  if (opts?.renderOrder !== undefined) m.renderOrder = opts.renderOrder;
  if (opts?.noRaycast) m.raycast = NOOP_RAYCAST;
  return m;
}
