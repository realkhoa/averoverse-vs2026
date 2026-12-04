import type { SurfaceCatalogItem, WallEdgeSpec } from '@averoverse-spatial';
import { BUILD_ASSET_BY_ID } from '@averoverse-spatial';
import * as THREE from 'three';
import type { AssetId, CustomerAssetId, DecorAssetId } from '../assets/assetManifest';
import type { DishVisualSpec } from '../assets/dishGroups';
import { mountAssetSlotIntoGroup } from './GlbRegistry';
import {
  getBoxGeom,
  getCapsuleGeom,
  getConeGeom,
  getConnectedFurnitureMat,
  getCylinderGeom,
  getDodecahedronGeom,
  getOctahedronGeom,
  getPlaneGeom,
  getRingGeom,
  getSphereGeom,
  getStandardMat,
  makeMesh,
} from './ThreePool';

/**
 * @file bistro-3d/src/engine/ProceduralFactories.ts
 * @brief Pure Vanilla Three.js procedural geometry/material-pooled factories for all Bistro models,
 *        characters, dishes, 3D floor tiles, and 3D wallpaper panels.
 */

export interface ProceduralBuilt {
  group: THREE.Group;
  tick?: (elapsedSec: number) => void;
}

export function createFlowerVaseGroup(
  position: [number, number, number] = [0, 0, 0],
  flowerColor = '#f472b6',
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(position[0], position[1], position[2]);
  g.add(
    makeMesh(getCylinderGeom(0.055, 0.075, 0.16, 8), getStandardMat({ color: '#e0f2fe', roughness: 0.3 }), {
      pos: [0, 0.08, 0],
      castShadow: true,
    }),
    makeMesh(getCylinderGeom(0.015, 0.015, 0.14, 6), getStandardMat({ color: '#22c55e', roughness: 0.8 }), {
      pos: [0, 0.2, 0],
    }),
    makeMesh(
      getDodecahedronGeom(0.075, 0),
      getStandardMat({ color: flowerColor, emissive: flowerColor, emissiveIntensity: 0.25, roughness: 0.5 }),
      { pos: [0, 0.27, 0], castShadow: true },
    ),
  );
  return g;
}

export function createDiningTableGroup({
  hasFlower = false,
  flowerColor = '#f472b6',
  highlighted = false,
  variant = 'wood',
  connectMask = 0,
}: {
  hasFlower?: boolean;
  flowerColor?: string;
  highlighted?: boolean;
  variant?: 'wood' | 'marble' | 'booth';
  connectMask?: number;
}): ProceduralBuilt {
  const g = new THREE.Group();

  // Standalone 1×1 Round Marble Bistro Table (never connects to neighbors)
  if (variant === 'marble') {
    const topColor = highlighted ? '#f59e0b' : '#f8fafc';
    const rimMat = getStandardMat({ color: highlighted ? '#fbbf24' : '#d97706', metalness: 0.45, roughness: 0.35 });
    const legMat = getStandardMat({ color: '#334155', metalness: 0.25, roughness: 0.5 });

    g.add(
      makeMesh(
        getCylinderGeom(0.42, 0.42, 0.055, 20),
        getStandardMat({ color: topColor, roughness: 0.24 }),
        { pos: [0, 0.725, 0], castShadow: true, receiveShadow: true },
      ),
      makeMesh(getCylinderGeom(0.435, 0.435, 0.025, 20), rimMat, { pos: [0, 0.7, 0] }),
      makeMesh(getCylinderGeom(0.065, 0.095, 0.66, 12), legMat, { pos: [0, 0.35, 0], castShadow: true }),
      makeMesh(getCylinderGeom(0.26, 0.29, 0.05, 16), legMat, { pos: [0, 0.025, 0], castShadow: true, receiveShadow: true }),
      makeMesh(getCylinderGeom(0.22, 0.22, 0.015, 16), rimMat, { pos: [0, 0.055, 0] }),
    );
    if (hasFlower) {
      g.add(createFlowerVaseGroup([0.14, 0.755, -0.1], flowerColor));
    }
    return { group: g };
  }

  // 4-way connectable 1×1 Square Bistro Wood or Mahogany Fine-Dining Table
  // Mask bits: 1=Back(-Z), 2=Right(+X), 4=Front(+Z), 8=Left(-X)
  const hasBack = (connectMask & 1) !== 0;
  const hasRight = (connectMask & 2) !== 0;
  const hasFront = (connectMask & 4) !== 0;
  const hasLeft = (connectMask & 8) !== 0;

  const x0 = hasLeft ? -0.502 : -0.44;
  const x1 = hasRight ? 0.502 : 0.44;
  const z0 = hasBack ? -0.502 : -0.44;
  const z1 = hasFront ? 0.502 : 0.44;
  const topW = x1 - x0;
  const topD = z1 - z0;
  const topCx = (x0 + x1) / 2;
  const topCz = (z0 + z1) / 2;

  const isFine = variant === 'booth';
  const topMat = getConnectedFurnitureMat(isFine ? 'fine_table' : 'wood_table', connectMask, highlighted);
  const legMat = getStandardMat({ color: isFine ? '#451a03' : '#78350f', roughness: 0.68 });
  const trimGoldMat = getStandardMat({ color: '#d97706', metalness: 0.45, roughness: 0.35 });

  g.add(
    makeMesh(getBoxGeom(topW, 0.07, topD), topMat, {
      pos: [topCx, 0.72, topCz],
      castShadow: true,
      receiveShadow: true,
    }),
  );

  // Exposed-side under-apron rails (omitted on connected sides for continuous table underside)
  const apronMat = getStandardMat({ color: isFine ? '#5c2b14' : '#92400e', roughness: 0.72 });
  if (!hasBack) g.add(makeMesh(getBoxGeom(topW - 0.04, 0.06, 0.04), apronMat, { pos: [topCx, 0.66, -0.4] }));
  if (!hasFront) g.add(makeMesh(getBoxGeom(topW - 0.04, 0.06, 0.04), apronMat, { pos: [topCx, 0.66, 0.4] }));
  if (!hasLeft) g.add(makeMesh(getBoxGeom(0.04, 0.06, topD - 0.04), apronMat, { pos: [-0.4, 0.66, topCz] }));
  if (!hasRight) g.add(makeMesh(getBoxGeom(0.04, 0.06, topD - 0.04), apronMat, { pos: [0.4, 0.66, topCz] }));

  // Render outer corner legs only where neither adjacent edge is connected
  const legGeom = getBoxGeom(0.08, 0.68, 0.08);
  const corners: Array<{ cond: boolean; x: number; z: number }> = [
    { cond: !hasLeft && !hasBack, x: -0.37, z: -0.37 },
    { cond: !hasRight && !hasBack, x: 0.37, z: -0.37 },
    { cond: !hasLeft && !hasFront, x: -0.37, z: 0.37 },
    { cond: !hasRight && !hasFront, x: 0.37, z: 0.37 },
  ];
  let legCount = 0;
  for (const c of corners) {
    if (!c.cond) continue;
    g.add(makeMesh(legGeom, legMat, { pos: [c.x, 0.34, c.z], castShadow: true }));
    if (isFine) {
      g.add(makeMesh(getBoxGeom(0.1, 0.03, 0.1), trimGoldMat, { pos: [c.x, 0.015, c.z] }));
    }
    legCount++;
  }
  if (legCount === 0) {
    g.add(makeMesh(getCylinderGeom(0.07, 0.09, 0.68, 10), legMat, { pos: [0, 0.34, 0], castShadow: true }));
  }

  if (hasFlower) {
    g.add(createFlowerVaseGroup([-0.2, 0.76, -0.18], flowerColor));
  }
  return { group: g };
}

/**
 * 1×1m Modular Dining Chair / Connectable Sofa Bench.
 * Front always points toward local +Z (so Three.js yaw aligns it straight toward the adjacent dining table).
 */
export function createDiningChairGroup({
  variant = 'wood',
  connectMask = 0,
  highlighted = false,
}: {
  variant?: 'wood' | 'velvet' | 'sofa';
  connectMask?: number;
  highlighted?: boolean;
}): ProceduralBuilt {
  const g = new THREE.Group();

  // Connectable crimson velvet Sofa Bench (connects laterally Left=8 / Right=2)
  if (variant === 'sofa') {
    const hasRight = (connectMask & 2) !== 0;
    const hasLeft = (connectMask & 8) !== 0;
    const x0 = hasLeft ? -0.502 : -0.44;
    const x1 = hasRight ? 0.502 : 0.44;
    const w = x1 - x0;
    const cx = (x0 + x1) / 2;

    const frameMat = getStandardMat({ color: '#5c2b14', roughness: 0.7 });
    const trimGoldMat = getStandardMat({ color: '#d97706', metalness: 0.45, roughness: 0.35 });
    const seatMat = getConnectedFurnitureMat('sofa_seat', connectMask, highlighted);
    const backMat = getConnectedFurnitureMat('sofa_back', connectMask, highlighted);

    g.add(
      makeMesh(getBoxGeom(w, 0.22, 0.58), frameMat, { pos: [cx, 0.19, -0.02], castShadow: true, receiveShadow: true }),
      makeMesh(getBoxGeom(w, 0.14, 0.52), seatMat, { pos: [cx, 0.37, 0.02], castShadow: true, receiveShadow: true }),
      makeMesh(getBoxGeom(w, 0.58, 0.16), backMat, { pos: [cx, 0.66, -0.23], castShadow: true, receiveShadow: true }),
      makeMesh(getBoxGeom(w, 0.04, 0.18), trimGoldMat, { pos: [cx, 0.04, 0.24] }),
    );

    if (!hasLeft) {
      g.add(
        makeMesh(getBoxGeom(0.11, 0.34, 0.56), frameMat, { pos: [-0.39, 0.45, -0.01], castShadow: true }),
        makeMesh(getBoxGeom(0.08, 0.06, 0.08), frameMat, { pos: [-0.38, 0.04, 0.2] }),
        makeMesh(getBoxGeom(0.08, 0.06, 0.08), frameMat, { pos: [-0.38, 0.04, -0.24] }),
      );
    }
    if (!hasRight) {
      g.add(
        makeMesh(getBoxGeom(0.11, 0.34, 0.56), frameMat, { pos: [0.39, 0.45, -0.01], castShadow: true }),
        makeMesh(getBoxGeom(0.08, 0.06, 0.08), frameMat, { pos: [0.38, 0.04, 0.2] }),
        makeMesh(getBoxGeom(0.08, 0.06, 0.08), frameMat, { pos: [0.38, 0.04, -0.24] }),
      );
    }
    return { group: g };
  }

  // Standalone single chair (Wood or Teal Velvet Café), front facing +Z
  const isVelvet = variant === 'velvet';
  const cushionMat = getStandardMat({
    color: highlighted ? '#f59e0b' : isVelvet ? '#0f766e' : '#d97706',
    roughness: isVelvet ? 0.68 : 0.72,
  });
  const legMat = getStandardMat({
    color: isVelvet ? '#1e293b' : '#78350f',
    roughness: isVelvet ? 0.45 : 0.75,
    metalness: isVelvet ? 0.2 : 0,
  });

  g.add(
    makeMesh(getBoxGeom(0.5, 0.08, 0.48), cushionMat, { pos: [0, 0.42, 0.02], castShadow: true, receiveShadow: true }),
    makeMesh(getBoxGeom(0.48, isVelvet ? 0.54 : 0.5, 0.09), isVelvet ? cushionMat : legMat, {
      pos: [0, 0.7, -0.2],
      castShadow: true,
    }),
  );
  if (!isVelvet) {
    g.add(makeMesh(getBoxGeom(0.5, 0.1, 0.11), cushionMat, { pos: [0, 0.92, -0.2], castShadow: true }));
  }

  const cLegGeom = getBoxGeom(0.055, 0.4, 0.055);
  for (const pos of [
    [-0.19, 0.2, -0.18],
    [0.19, 0.2, -0.18],
    [-0.19, 0.2, 0.2],
    [0.19, 0.2, 0.2],
  ] as [number, number, number][]) {
    g.add(makeMesh(cLegGeom, legMat, { pos, castShadow: true }));
  }
  return { group: g };
}

export function createStoveGroup(
  tier: number,
  cooking: boolean,
  width = 2,
  depth = 1,
): ProceduralBuilt {
  const g = new THREE.Group();
  const w = Math.max(1, width);
  const d = Math.max(1, depth);
  const bodyW = Math.max(0.84, w - 0.08);
  const bodyD = Math.max(0.76, d - 0.16);
  const counterColor = tier === 1 ? '#e2e8f0' : tier === 2 ? '#94a3b8' : '#334155';
  const trimColor = tier === 3 ? '#f59e0b' : tier === 2 ? '#cbd5e1' : '#64748b';
  const slotsX = Math.max(1, Math.round(w));
  const slotsZ = Math.max(1, Math.round(d));

  g.add(
    makeMesh(
      getBoxGeom(bodyW, 0.86, bodyD),
      getStandardMat({ color: counterColor, roughness: 0.45, metalness: tier >= 2 ? 0.45 : 0.1 }),
      { pos: [0, 0.43, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(bodyW + 0.06, 0.07, bodyD + 0.06),
      getStandardMat({ color: tier === 3 ? '#1e293b' : trimColor, roughness: 0.3, metalness: 0.3 }),
      { pos: [0, 0.895, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(bodyW + 0.04, 0.16, 0.06),
      getStandardMat({ color: tier === 3 ? '#d97706' : '#64748b', metalness: 0.45, roughness: 0.35 }),
      { pos: [0, 1.0, -bodyD / 2 + 0.01], castShadow: true },
    ),
  );

  const burnerGeom = getCylinderGeom(0.2, 0.22, 0.04, 12);
  const burnerMat = getStandardMat({
    color: '#1f2937',
    emissive: cooking ? '#f97316' : '#000000',
    emissiveIntensity: cooking ? 0.9 : 0,
  });
  const potGeom = getCylinderGeom(0.16, 0.14, 0.2, 10);
  const potMat = getStandardMat({
    color: tier === 3 ? '#f59e0b' : '#cbd5e1',
    metalness: 0.6,
    roughness: 0.25,
  });
  const doorGeom = getBoxGeom(0.68, 0.44, 0.03);
  const doorMat = getStandardMat({
    color: tier === 3 ? '#475569' : '#64748b',
    metalness: 0.5,
    roughness: 0.35,
  });
  const knobGeom = getCylinderGeom(0.035, 0.035, 0.03, 8);
  const knobMat = getStandardMat({ color: tier === 3 ? '#fbbf24' : '#0f172a', metalness: 0.6 });

  const burnerCenters: Array<{ x: number; z: number }> = [];
  for (let ix = 0; ix < slotsX; ix++) {
    const cx = -w / 2 + 0.5 + ix;
    // Front cabinet door & control knobs per 1m bay
    g.add(
      makeMesh(doorGeom, doorMat, { pos: [cx, 0.42, bodyD / 2 + 0.01] }),
      makeMesh(knobGeom, knobMat, { pos: [cx - 0.18, 0.78, bodyD / 2 + 0.02], rot: [Math.PI / 2, 0, 0] }),
      makeMesh(knobGeom, knobMat, { pos: [cx + 0.18, 0.78, bodyD / 2 + 0.02], rot: [Math.PI / 2, 0, 0] }),
    );
    for (let iz = 0; iz < slotsZ; iz++) {
      const cz = slotsZ === 1 ? 0.02 : -d / 2 + 0.5 + iz;
      burnerCenters.push({ x: cx, z: cz });
      const bg = new THREE.Group();
      bg.position.set(cx, 0.95, cz);
      bg.add(makeMesh(burnerGeom, burnerMat));
      bg.add(makeMesh(potGeom, potMat, { pos: [0, 0.12, 0], castShadow: true }));
      g.add(bg);
    }
  }

  let tick: ((elapsedSec: number) => void) | undefined;
  if (cooking && burnerCenters.length > 0) {
    const puffs: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; cx: number; cz: number; phase: number; speed: number; baseScale: number }[] = [];
    for (let i = 0; i < burnerCenters.length; i++) {
      const b = burnerCenters[i];
      const baseScale = 0.095 + (i % 2) * 0.015;
      const mat = new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#fef3c7',
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        roughness: 0.9,
      });
      const m = makeMesh(getDodecahedronGeom(baseScale, 0), mat, {
        pos: [b.x, 1.28, b.z],
        noRaycast: true,
      });
      g.add(m);
      puffs.push({ mesh: m, mat, cx: b.x, cz: b.z, phase: (i * 0.31) % 1, speed: 0.85 + (i % 3) * 0.1, baseScale });
    }
    tick = (t: number) => {
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        const life = (t * p.speed + p.phase) % 1;
        p.mesh.position.set(
          p.cx + Math.sin(t * 2.4 + i * 1.7) * 0.08,
          1.22 + life * 0.82,
          p.cz + Math.cos(t * 2.1 + i) * 0.06,
        );
        const s = p.baseScale * (0.65 + life * 0.95) * (1 - life * 0.45);
        p.mesh.scale.setScalar(Math.max(0.01, s / p.baseScale));
        p.mat.opacity = Math.sin(life * Math.PI) * 0.58;
      }
    };
  }

  if (tier >= 2) {
    const hood = new THREE.Group();
    hood.position.set(0, 2.08, -0.06);
    const hoodW = Math.max(0.84, w - 0.12);
    const hoodD = Math.max(0.7, d - 0.18);
    const hoodMat = getStandardMat({
      color: tier === 3 ? '#d97706' : '#94a3b8',
      metalness: 0.55,
      roughness: 0.3,
    });
    const ductMat = getStandardMat({
      color: tier === 3 ? '#b45309' : '#64748b',
      metalness: 0.5,
      roughness: 0.35,
    });
    hood.add(makeMesh(getBoxGeom(hoodW, 0.24, hoodD), hoodMat, { castShadow: true }));
    const ductCount = w >= 4 ? 2 : 1;
    const ductGeom = getBoxGeom(0.56, 0.68, 0.42);
    for (let i = 0; i < ductCount; i++) {
      const dx = ductCount === 1 ? 0 : -w * 0.25 + i * (w * 0.5);
      hood.add(makeMesh(ductGeom, ductMat, { pos: [dx, 0.44, 0], castShadow: true }));
    }
    g.add(hood);
  }

  return { group: g, tick };
}

export function createDrinkBarGroup(
  tier: number,
  mixing: boolean,
  width = 1,
  depth = 1,
): ProceduralBuilt {
  const g = new THREE.Group();
  const w = Math.max(1, width);
  const d = Math.max(1, depth);
  const bodyW = Math.max(0.84, w - 0.08);
  const bodyD = Math.max(0.74, d - 0.18);
  const baseColor = tier === 1 ? '#d97706' : tier === 2 ? '#0f766e' : '#312e81';
  const topColor = tier === 3 ? '#fef3c7' : '#fde68a';
  const slotsX = Math.max(1, Math.round(w));

  g.add(
    makeMesh(getBoxGeom(bodyW, 0.96, bodyD), getStandardMat({ color: baseColor, roughness: 0.6 }), {
      pos: [0, 0.48, 0],
      castShadow: true,
      receiveShadow: true,
    }),
    makeMesh(getBoxGeom(bodyW + 0.06, 0.09, bodyD + 0.08), getStandardMat({ color: topColor, roughness: 0.35 }), {
      pos: [0, 1.0, 0.02],
      castShadow: true,
      receiveShadow: true,
    }),
  );

  // Per-1m station equipment centered on each physical tile bay
  const machineGeom = getBoxGeom(0.36, 0.34, 0.32);
  const machineMat = getStandardMat({
    color: tier === 3 ? '#f59e0b' : '#e2e8f0',
    metalness: 0.5,
    roughness: 0.25,
    emissive: mixing ? '#38bdf8' : '#000000',
    emissiveIntensity: mixing ? 0.35 : 0,
  });
  const bottleGeom = getCylinderGeom(0.055, 0.07, 0.3, 8);
  const bottlePalette = ['#ef4444', '#22c55e', '#f59e0b', '#a855f7'];
  const stationCenters: number[] = [];

  for (let ix = 0; ix < slotsX; ix++) {
    const cx = -w / 2 + 0.5 + ix;
    stationCenters.push(cx);
    g.add(makeMesh(machineGeom, machineMat, { pos: [cx - 0.14, 1.21, -0.06], castShadow: true }));
    g.add(
      makeMesh(
        bottleGeom,
        getStandardMat({ color: bottlePalette[ix % bottlePalette.length], roughness: 0.2 }),
        { pos: [cx + 0.22, 1.19, -0.1], castShadow: true },
      ),
    );
  }

  let tick: ((elapsedSec: number) => void) | undefined;
  if (mixing && stationCenters.length > 0) {
    const sparks: { mesh: THREE.Mesh; cx: number; phase: number }[] = [];
    const sparkGeom = getOctahedronGeom(0.055, 0);
    const sparkPalette = ['#38bdf8', '#facc15', '#67e8f9'];
    for (let i = 0; i < stationCenters.length; i++) {
      const m = makeMesh(
        sparkGeom,
        getStandardMat({
          color: sparkPalette[i % sparkPalette.length],
          emissive: sparkPalette[i % sparkPalette.length],
          emissiveIntensity: 1.1,
          roughness: 0.2,
        }),
        { pos: [stationCenters[i], 1.48, 0], noRaycast: true },
      );
      g.add(m);
      sparks.push({ mesh: m, cx: stationCenters[i], phase: (i * 0.37) % 1 });
    }
    tick = (t: number) => {
      for (let i = 0; i < sparks.length; i++) {
        const sp = sparks[i];
        const life = (t * 1.15 + sp.phase) % 1;
        sp.mesh.position.set(
          sp.cx - 0.1 + Math.sin(t * 3.2 + i * 2.1) * 0.09,
          1.45 + life * 0.48,
          Math.cos(t * 2.7 + i) * 0.08,
        );
        sp.mesh.rotation.y = t * 2.8 + i;
        sp.mesh.rotation.x = t * 1.9;
        sp.mesh.scale.setScalar(Math.max(0.05, Math.sin(life * Math.PI)));
      }
    };
  }

  return { group: g, tick };
}

export function createFridgeGroup(
  capacityKg: number,
  alertRed: boolean,
  width = 1,
  depth = 1,
): ProceduralBuilt {
  const g = new THREE.Group();
  const w = Math.max(1, width);
  const d = Math.max(1, depth);
  const bodyW = Math.max(0.82, w - 0.12);
  const bodyD = Math.max(0.74, d - 0.18);
  const height = capacityKg >= 180 ? 2.25 : capacityKg >= 120 ? 2.05 : 1.9;
  const bodyColor = capacityKg >= 180 ? '#38bdf8' : capacityKg >= 120 ? '#cbd5e1' : '#f1f5f9';

  g.add(
    makeMesh(
      getBoxGeom(bodyW, height, bodyD),
      getStandardMat({ color: bodyColor, roughness: 0.3, metalness: 0.25 }),
      { pos: [0, height / 2, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(bodyW * 0.72, 0.07, 0.03),
      getStandardMat({
        color: alertRed ? '#ef4444' : '#22c55e',
        emissive: alertRed ? '#ef4444' : '#22c55e',
        emissiveIntensity: 1.1,
      }),
      { pos: [0, height - 0.14, bodyD / 2 + 0.01] },
    ),
  );

  const handleGeom = getBoxGeom(0.05, 0.45, 0.05);
  const handleMat = getStandardMat({ color: '#475569', metalness: 0.7, roughness: 0.2 });
  const doorCols = Math.max(1, Math.round(w));
  for (let i = 0; i < doorCols; i++) {
    const hx = doorCols === 1 ? 0.2 : -w / 2 + 0.5 + i + (i % 2 === 0 ? 0.22 : -0.22);
    g.add(makeMesh(handleGeom, handleMat, { pos: [hx, height * 0.56, bodyD / 2 + 0.03] }));
  }
  return { group: g };
}

export function createShippingBinGroup(hasCookableItems: boolean): ProceduralBuilt {
  const g = new THREE.Group();
  g.add(
    makeMesh(getBoxGeom(0.86, 0.68, 0.78), getStandardMat({ color: '#92400e', roughness: 0.8 }), {
      pos: [0, 0.34, 0],
      castShadow: true,
      receiveShadow: true,
    }),
    makeMesh(
      getBoxGeom(0.92, 0.08, 0.84),
      getStandardMat({
        color: '#b45309',
        emissive: hasCookableItems ? '#22c55e' : '#000000',
        emissiveIntensity: hasCookableItems ? 0.5 : 0,
        roughness: 0.7,
      }),
      { pos: [0, 0.71, 0], rot: [0.08, 0, 0], castShadow: true },
    ),
  );
  if (hasCookableItems) {
    g.add(
      makeMesh(
        getOctahedronGeom(0.13, 0),
        getStandardMat({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 1.0 }),
        { pos: [0, 0.88, 0] },
      ),
    );
  }
  return { group: g };
}

export function createRegisterDeskGroup(
  brass = false,
  width = 2,
  depth = 1,
): ProceduralBuilt {
  const g = new THREE.Group();
  const w = Math.max(1, width);
  const d = Math.max(1, depth);
  const bodyW = Math.max(0.84, w - 0.16);
  const bodyD = Math.max(0.7, d - 0.22);
  g.add(
    makeMesh(
      getBoxGeom(bodyW, 0.92, bodyD),
      getStandardMat({ color: brass ? '#334155' : '#78350f', roughness: brass ? 0.45 : 0.7, metalness: brass ? 0.3 : 0 }),
      { pos: [0, 0.46, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(bodyW + 0.08, 0.07, bodyD + 0.08),
      getStandardMat({ color: brass ? '#f59e0b' : '#fde68a', metalness: brass ? 0.55 : 0, roughness: 0.35 }),
      { pos: [0, 0.95, 0], castShadow: true },
    ),
    makeMesh(
      getBoxGeom(0.45, 0.32, 0.32),
      getStandardMat({ color: brass ? '#d97706' : '#1e293b', metalness: brass ? 0.5 : 0.2, roughness: 0.4 }),
      { pos: [0, 1.14, 0], castShadow: true },
    ),
    makeMesh(
      getPlaneGeom(0.34, 0.18),
      getStandardMat({ color: '#22c55e', emissive: '#16a34a', emissiveIntensity: 0.8 }),
      { pos: [0, 1.2, 0.17] },
    ),
  );
  return { group: g };
}

export function createPassCounterGroup(
  brass = false,
  width = 2,
  depth = 1,
): ProceduralBuilt {
  const g = new THREE.Group();
  const w = Math.max(1, width);
  const d = Math.max(1, depth);
  const bodyW = Math.max(0.84, w - 0.08);
  const bodyD = Math.max(0.68, d - 0.24);
  const gantryW = Math.max(0.6, bodyW - 0.36);

  g.add(
    makeMesh(
      getBoxGeom(bodyW, 0.88, bodyD),
      getStandardMat({ color: brass ? '#334155' : '#78350f', roughness: brass ? 0.45 : 0.72, metalness: brass ? 0.35 : 0 }),
      { pos: [0, 0.44, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(bodyW + 0.06, 0.08, bodyD + 0.08),
      getStandardMat({ color: brass ? '#f59e0b' : '#fde68a', metalness: brass ? 0.6 : 0, roughness: 0.35 }),
      { pos: [0, 0.91, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getSphereGeom(0.06, 10, 8),
      getStandardMat({ color: '#f59e0b', metalness: 0.7, roughness: 0.25 }),
      { pos: [bodyW / 2 - 0.22, 0.98, 0.14], castShadow: true },
    ),
    makeMesh(
      getBoxGeom(gantryW, 0.06, 0.14),
      getStandardMat({ color: '#b45309', metalness: 0.55, roughness: 0.35 }),
      { pos: [-0.08, 1.36, 0] },
    ),
  );
  if (brass) {
    g.add(
      makeMesh(
        getBoxGeom(Math.max(0.4, gantryW - 0.16), 0.04, 0.1),
        getStandardMat({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 1.0 }),
        { pos: [-0.08, 1.26, 0] },
      ),
    );
  }
  const poleGeom = getCylinderGeom(0.025, 0.025, 0.48, 8);
  const poleMat = getStandardMat({ color: '#475569', metalness: 0.5 });
  const poleHalfSpan = Math.max(0.22, gantryW / 2 - 0.1);
  g.add(
    makeMesh(poleGeom, poleMat, { pos: [-0.08 - poleHalfSpan, 1.13, -bodyD / 2 + 0.1] }),
    makeMesh(poleGeom, poleMat, { pos: [-0.08 + poleHalfSpan, 1.13, -bodyD / 2 + 0.1] }),
  );
  return { group: g };
}

export function createStaffAvatarGroup(
  role: 'chef' | 'barista' | 'waiter',
  rank: 1 | 2 | 3 | 4,
  dimmed: boolean,
): ProceduralBuilt {
  const g = new THREE.Group();
  const rankAura =
    rank === 4
      ? '#facc15'
      : rank === 3
        ? '#c084fc'
        : rank === 2
          ? '#38bdf8'
          : '#94a3b8';
  const outfitColor = dimmed
    ? '#64748b'
    : role === 'chef'
      ? '#f8fafc'
      : role === 'barista'
        ? '#134e4a'
        : rank === 4
          ? '#7c2d12'
          : '#0f172a';
  const apronColor = dimmed
    ? '#475569'
    : role === 'chef'
      ? rank === 4
        ? '#f59e0b'
        : '#ea580c'
      : role === 'barista'
        ? rank === 4
          ? '#f59e0b'
          : '#0d9488'
        : '#e2e8f0';

  const legGeom = getCapsuleGeom(0.065, 0.24, 4, 8);
  const legMat = getStandardMat({ color: '#1e293b', roughness: 0.8 });

  g.add(
    makeMesh(
      getRingGeom(0.28, 0.36, 18),
      getStandardMat({
        color: rankAura,
        emissive: rankAura,
        emissiveIntensity: rank === 4 ? 0.9 : rank === 3 ? 0.6 : 0.4,
      }),
      { pos: [0, 0.02, 0], rot: [-Math.PI / 2, 0, 0] },
    ),
    makeMesh(legGeom, legMat, { pos: [-0.1, 0.22, 0], castShadow: true }),
    makeMesh(legGeom, legMat, { pos: [0.1, 0.22, 0], castShadow: true }),
    makeMesh(getCapsuleGeom(0.2, 0.32, 6, 10), getStandardMat({ color: outfitColor, roughness: 0.65 }), {
      pos: [0, 0.68, 0],
      castShadow: true,
    }),
    makeMesh(getBoxGeom(0.28, 0.42, 0.08), getStandardMat({ color: apronColor, roughness: 0.7 }), {
      pos: [0, 0.64, 0.16],
      castShadow: true,
    }),
    makeMesh(getSphereGeom(0.19, 12, 12), getStandardMat({ color: '#fed7aa', roughness: 0.6 }), {
      pos: [0, 1.12, 0],
      castShadow: true,
    }),
  );

  if (role === 'chef') {
    const toque = new THREE.Group();
    toque.position.set(0, 1.32, 0);
    const whiteMat = getStandardMat({ color: '#ffffff', roughness: 0.5 });
    toque.add(
      makeMesh(getCylinderGeom(0.15, 0.15, 0.12, 10), whiteMat, { castShadow: true }),
      makeMesh(getSphereGeom(0.17, 10, 8), whiteMat, { pos: [0, 0.11, 0], castShadow: true }),
    );
    g.add(toque);
  } else if (role === 'barista') {
    const capColor = rank === 4 ? '#f59e0b' : '#0f766e';
    g.add(
      makeMesh(
        getCylinderGeom(0.18, 0.19, 0.07, 12),
        getStandardMat({ color: capColor, roughness: 0.5 }),
        { pos: [0, 1.29, 0], castShadow: true },
      ),
      makeMesh(
        getBoxGeom(0.22, 0.03, 0.14),
        getStandardMat({ color: '#134e4a', roughness: 0.55 }),
        { pos: [0, 1.26, 0.14], castShadow: true },
      ),
    );
  } else {
    g.add(
      makeMesh(
        getCylinderGeom(0.17, 0.19, 0.08, 12),
        getStandardMat({ color: rank === 4 ? '#facc15' : '#334155', roughness: 0.45 }),
        { pos: [0, 1.28, 0.02], castShadow: true },
      ),
    );
  }

  return { group: g };
}

export function createCustomerAvatarGroup(
  archetype: CustomerAssetId,
  seated = true,
): ProceduralBuilt {
  const g = new THREE.Group();
  const shirtColor =
    archetype === 'customer_critic'
      ? '#7e22ce'
      : archetype === 'customer_tourist'
        ? '#0ea5e9'
        : '#f97316';
  const hatColor = archetype === 'customer_tourist' ? '#fde047' : '#292524';
  const hatGeom = getSphereGeom(0.175, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);

  if (!seated) {
    const legGeom = getCapsuleGeom(0.06, 0.24, 4, 8);
    const legMat = getStandardMat({ color: '#334155', roughness: 0.8 });
    g.add(
      makeMesh(legGeom, legMat, { pos: [-0.09, 0.22, 0], castShadow: true }),
      makeMesh(legGeom, legMat, { pos: [0.09, 0.22, 0], castShadow: true }),
      makeMesh(getCapsuleGeom(0.17, 0.28, 6, 10), getStandardMat({ color: shirtColor, roughness: 0.7 }), {
        pos: [0, 0.66, 0],
        castShadow: true,
      }),
      makeMesh(getSphereGeom(0.17, 12, 12), getStandardMat({ color: '#fdba74', roughness: 0.6 }), {
        pos: [0, 1.06, 0],
        castShadow: true,
      }),
      makeMesh(hatGeom, getStandardMat({ color: hatColor, roughness: 0.75 }), {
        pos: [0, 1.15, 0],
        castShadow: true,
      }),
    );
    return { group: g };
  }

  const pantsMat = getStandardMat({ color: '#334155', roughness: 0.8 });
  const shoeMat = getStandardMat({ color: '#1e293b', roughness: 0.85 });
  const shirtMat = getStandardMat({ color: shirtColor, roughness: 0.7 });

  g.add(
    // Pelvis resting squarely on chair cushion
    makeMesh(getBoxGeom(0.3, 0.14, 0.24), pantsMat, {
      pos: [0, 0.45, -0.02],
      castShadow: true,
    }),
    // Bent thighs extending forward toward table (+Z)
    makeMesh(getBoxGeom(0.11, 0.11, 0.28), pantsMat, {
      pos: [-0.09, 0.43, 0.11],
      castShadow: true,
    }),
    makeMesh(getBoxGeom(0.11, 0.11, 0.28), pantsMat, {
      pos: [0.09, 0.43, 0.11],
      castShadow: true,
    }),
    // Hanging shins in front of chair edge
    makeMesh(getBoxGeom(0.1, 0.28, 0.1), pantsMat, {
      pos: [-0.09, 0.23, 0.22],
      castShadow: true,
    }),
    makeMesh(getBoxGeom(0.1, 0.28, 0.1), pantsMat, {
      pos: [0.09, 0.23, 0.22],
      castShadow: true,
    }),
    // Shoes resting near floor
    makeMesh(getBoxGeom(0.1, 0.06, 0.14), shoeMat, {
      pos: [-0.09, 0.06, 0.24],
      castShadow: true,
    }),
    makeMesh(getBoxGeom(0.1, 0.06, 0.14), shoeMat, {
      pos: [0.09, 0.06, 0.24],
      castShadow: true,
    }),
    // Torso & arms angled toward table
    makeMesh(getCapsuleGeom(0.17, 0.26, 6, 10), shirtMat, {
      pos: [0, 0.76, 0.02],
      castShadow: true,
    }),
    makeMesh(getBoxGeom(0.08, 0.08, 0.22), shirtMat, {
      pos: [-0.18, 0.73, 0.12],
      castShadow: true,
    }),
    makeMesh(getBoxGeom(0.08, 0.08, 0.22), shirtMat, {
      pos: [0.18, 0.73, 0.12],
      castShadow: true,
    }),
    // Head & hat
    makeMesh(getSphereGeom(0.17, 12, 12), getStandardMat({ color: '#fdba74', roughness: 0.6 }), {
      pos: [0, 1.13, 0.04],
      castShadow: true,
    }),
    makeMesh(hatGeom, getStandardMat({ color: hatColor, roughness: 0.75 }), {
      pos: [0, 1.22, 0.04],
      castShadow: true,
    }),
  );
  return { group: g };
}

export function createDirtyPlatesGroup(): ProceduralBuilt {
  const g = new THREE.Group();
  const dirtyPlateMat = getStandardMat({ color: '#e2e8f0', roughness: 0.55 });
  const leftoverMat = getStandardMat({ color: '#92400e', roughness: 0.85 });
  const napkinMat = getStandardMat({ color: '#cbd5e1', roughness: 0.9 });

  g.add(
    makeMesh(getCylinderGeom(0.14, 0.11, 0.03, 12), dirtyPlateMat, {
      pos: [-0.08, 0.015, 0],
      castShadow: true,
    }),
    makeMesh(getCylinderGeom(0.12, 0.09, 0.03, 12), dirtyPlateMat, {
      pos: [-0.04, 0.042, 0.02],
      rot: [0.06, 0, -0.05],
      castShadow: true,
    }),
    makeMesh(getCylinderGeom(0.045, 0.04, 0.09, 10), dirtyPlateMat, {
      pos: [0.15, 0.045, -0.04],
      castShadow: true,
    }),
    makeMesh(getBoxGeom(0.07, 0.018, 0.06), napkinMat, {
      pos: [0.12, 0.01, 0.08],
      rot: [0, 0.4, 0],
    }),
    makeMesh(getBoxGeom(0.05, 0.015, 0.04), leftoverMat, {
      pos: [-0.04, 0.06, 0.02],
    }),
  );
  return { group: g };
}

export function createDishGroup(spec: DishVisualSpec): ProceduralBuilt {
  const g = new THREE.Group();
  const { archetype, primaryColor, accentColor } = spec;

  if (
    archetype === 'dish_tea_juice' ||
    archetype === 'dish_smoothie_boba' ||
    archetype === 'dish_wine_dessert'
  ) {
    const isStem = archetype === 'dish_wine_dessert';
    if (isStem) {
      g.add(
        makeMesh(getCylinderGeom(0.04, 0.055, 0.08, 8), getStandardMat({ color: '#e2e8f0', roughness: 0.2 }), {
          pos: [0, 0.04, 0],
          castShadow: true,
        }),
      );
    }
    g.add(
      makeMesh(getCylinderGeom(0.065, 0.05, 0.18, 10), getStandardMat({ color: primaryColor, roughness: 0.25 }), {
        pos: [0, isStem ? 0.14 : 0.1, 0],
        castShadow: true,
      }),
      makeMesh(getCylinderGeom(0.008, 0.008, 0.1, 6), getStandardMat({ color: accentColor }), {
        pos: [0.03, isStem ? 0.24 : 0.21, 0],
        rot: [0, 0, -0.25],
      }),
    );
    return { group: g };
  }

  if (archetype === 'dish_soup_bowl' || archetype === 'dish_salad') {
    g.add(
      makeMesh(getCylinderGeom(0.15, 0.09, 0.11, 12), getStandardMat({ color: '#f8fafc', roughness: 0.3 }), {
        pos: [0, 0.06, 0],
        castShadow: true,
      }),
      makeMesh(getCylinderGeom(0.135, 0.135, 0.025, 12), getStandardMat({ color: primaryColor, roughness: 0.4 }), {
        pos: [0, 0.105, 0],
      }),
      makeMesh(getSphereGeom(0.045, 8, 8), getStandardMat({ color: accentColor, roughness: 0.6 }), {
        pos: [0.02, 0.125, -0.02],
      }),
    );
    return { group: g };
  }

  if (archetype === 'dish_platter') {
    g.add(
      makeMesh(getBoxGeom(0.34, 0.04, 0.22), getStandardMat({ color: '#92400e', roughness: 0.7 }), {
        pos: [0, 0.025, 0],
        castShadow: true,
      }),
    );
    const pieceGeom = getBoxGeom(0.06, 0.05, 0.11);
    [-0.08, 0, 0.08].forEach((ox, i) => {
      g.add(
        makeMesh(pieceGeom, getStandardMat({ color: i === 1 ? accentColor : primaryColor, roughness: 0.5 }), {
          pos: [ox, 0.065, 0],
          castShadow: true,
        }),
      );
    });
    return { group: g };
  }

  g.add(
    makeMesh(getCylinderGeom(0.18, 0.14, 0.035, 14), getStandardMat({ color: '#f8fafc', roughness: 0.25 }), {
      pos: [0, 0.02, 0],
      castShadow: true,
    }),
    makeMesh(getCylinderGeom(0.12, 0.13, 0.04, 10), getStandardMat({ color: primaryColor, roughness: 0.55 }), {
      pos: [0, 0.055, 0],
      castShadow: true,
    }),
    makeMesh(getDodecahedronGeom(0.04, 0), getStandardMat({ color: accentColor, roughness: 0.6 }), {
      pos: [0.04, 0.085, 0.02],
    }),
  );
  return { group: g };
}

export function createDecorGroup(assetId: DecorAssetId): ProceduralBuilt {
  const g = new THREE.Group();
  switch (assetId) {
    case 'decor_kitchen_wall':
      g.add(
        makeMesh(getBoxGeom(0.94, 1.3, 0.22), getStandardMat({ color: '#94a3b8', roughness: 0.75 }), {
          pos: [0, 0.65, 0],
          castShadow: true,
          receiveShadow: true,
        }),
        makeMesh(getBoxGeom(0.98, 0.08, 0.28), getStandardMat({ color: '#78350f', roughness: 0.65 }), {
          pos: [0, 1.33, 0],
          castShadow: true,
        }),
      );
      break;
    case 'decor_prep_island':
      g.add(
        makeMesh(getBoxGeom(0.86, 0.88, 0.82), getStandardMat({ color: '#94a3b8', metalness: 0.45, roughness: 0.35 }), {
          pos: [0, 0.44, 0],
          castShadow: true,
          receiveShadow: true,
        }),
        makeMesh(getBoxGeom(0.92, 0.06, 0.88), getStandardMat({ color: '#e2e8f0', metalness: 0.6, roughness: 0.25 }), {
          pos: [0, 0.9, 0],
          castShadow: true,
        }),
        makeMesh(getBoxGeom(0.38, 0.04, 0.28), getStandardMat({ color: '#b45309', roughness: 0.7 }), {
          pos: [-0.14, 0.96, 0.04],
          castShadow: true,
        }),
      );
      break;
    case 'decor_copper_pot_rack':
      g.add(
        makeMesh(getBoxGeom(0.88, 0.05, 0.6), getStandardMat({ color: '#334155', metalness: 0.6 }), {
          pos: [0, 2.35, 0],
          castShadow: true,
        }),
      );
      for (const x of [-0.24, 0, 0.24]) {
        g.add(
          makeMesh(
            getCylinderGeom(0.11, 0.1, 0.14, 10),
            getStandardMat({ color: '#d97706', metalness: 0.7, roughness: 0.25 }),
            { pos: [x, 2.1, 0], castShadow: true },
          ),
        );
      }
      break;
    case 'decor_spice_shelf': {
      g.add(
        makeMesh(getBoxGeom(0.82, 1.4, 0.36), getStandardMat({ color: '#78350f', roughness: 0.75 }), {
          pos: [0, 0.7, -0.18],
          castShadow: true,
        }),
      );
      const jarColors = ['#dc2626', '#16a34a', '#f59e0b'];
      const jarGeom = getCylinderGeom(0.05, 0.05, 0.14, 8);
      [0.45, 0.85, 1.2].forEach((y, row) => {
        [-0.22, 0, 0.22].forEach((x, col) => {
          g.add(
            makeMesh(jarGeom, getStandardMat({ color: jarColors[(row + col) % 3] }), {
              pos: [x, y, 0.02],
              castShadow: true,
            }),
          );
        });
      });
      break;
    }
    case 'decor_dish_sink':
      g.add(
        makeMesh(getBoxGeom(0.88, 0.88, 0.78), getStandardMat({ color: '#cbd5e1', metalness: 0.5, roughness: 0.35 }), {
          pos: [0, 0.44, 0],
          castShadow: true,
          receiveShadow: true,
        }),
        makeMesh(getBoxGeom(0.72, 0.05, 0.56), getStandardMat({ color: '#38bdf8', roughness: 0.2 }), {
          pos: [0, 0.9, 0],
        }),
        makeMesh(getCylinderGeom(0.025, 0.03, 0.32, 8), getStandardMat({ color: '#94a3b8', metalness: 0.8, roughness: 0.2 }), {
          pos: [0, 1.08, -0.26],
          castShadow: true,
        }),
      );
      break;
    case 'decor_range_hood':
      g.add(
        makeMesh(getCylinderGeom(0.25, 0.48, 0.45, 4), getStandardMat({ color: '#b45309', metalness: 0.65, roughness: 0.3 }), {
          pos: [0, 2.05, 0],
          castShadow: true,
        }),
        makeMesh(getCylinderGeom(0.16, 0.16, 0.55, 8), getStandardMat({ color: '#475569', metalness: 0.5 }), {
          pos: [0, 2.53, 0],
        }),
      );
      break;
    case 'decor_wine_barrel':
      g.add(
        makeMesh(getCylinderGeom(0.34, 0.3, 0.92, 12), getStandardMat({ color: '#92400e', roughness: 0.8 }), {
          pos: [0, 0.46, 0],
          castShadow: true,
          receiveShadow: true,
        }),
        makeMesh(getCylinderGeom(0.35, 0.35, 0.06, 12), getStandardMat({ color: '#334155', metalness: 0.6 }), {
          pos: [0, 0.25, 0],
        }),
        makeMesh(getCylinderGeom(0.35, 0.35, 0.06, 12), getStandardMat({ color: '#334155', metalness: 0.6 }), {
          pos: [0, 0.68, 0],
        }),
      );
      break;
    case 'decor_knife_board':
      g.add(
        makeMesh(getBoxGeom(0.75, 0.1, 0.06), getStandardMat({ color: '#1e293b', metalness: 0.4 }), {
          pos: [0, 1.45, -0.35],
          castShadow: true,
        }),
      );
      for (const x of [-0.2, 0, 0.2]) {
        g.add(
          makeMesh(getBoxGeom(0.05, 0.22, 0.02), getStandardMat({ color: '#e2e8f0', metalness: 0.8 }), {
            pos: [x, 1.31, -0.32],
          }),
        );
      }
      break;
    case 'decor_espresso_cart':
      g.add(
        makeMesh(getBoxGeom(0.84, 0.84, 0.72), getStandardMat({ color: '#78350f', roughness: 0.7 }), {
          pos: [0, 0.42, 0],
          castShadow: true,
        }),
        makeMesh(getBoxGeom(0.52, 0.38, 0.42), getStandardMat({ color: '#dc2626', metalness: 0.45, roughness: 0.35 }), {
          pos: [0, 1.04, 0],
          castShadow: true,
        }),
      );
      break;
    case 'decor_herb_box':
      g.add(
        makeMesh(getBoxGeom(0.78, 0.56, 0.66), getStandardMat({ color: '#a16207', roughness: 0.85 }), {
          pos: [0, 0.28, 0],
          castShadow: true,
        }),
        makeMesh(getDodecahedronGeom(0.18, 0), getStandardMat({ color: '#16a34a', roughness: 0.75 }), {
          pos: [-0.18, 0.64, 0],
          castShadow: true,
        }),
        makeMesh(getDodecahedronGeom(0.18, 0), getStandardMat({ color: '#22c55e', roughness: 0.75 }), {
          pos: [0.16, 0.64, 0],
          castShadow: true,
        }),
      );
      break;
    case 'decor_chalkboard':
      g.add(
        makeMesh(getBoxGeom(0.76, 0.98, 0.06), getStandardMat({ color: '#78350f', roughness: 0.7 }), {
          pos: [0, 1.35, -0.34],
          castShadow: true,
        }),
        makeMesh(getBoxGeom(0.64, 0.84, 0.02), getStandardMat({ color: '#14532d', roughness: 0.85 }), {
          pos: [0, 1.35, -0.305],
        }),
      );
      break;
    case 'decor_olive_tree':
      g.add(
        makeMesh(getCylinderGeom(0.26, 0.2, 0.48, 10), getStandardMat({ color: '#c2410c', roughness: 0.8 }), {
          pos: [0, 0.24, 0],
          castShadow: true,
        }),
        makeMesh(getCylinderGeom(0.06, 0.08, 0.55, 8), getStandardMat({ color: '#78350f', roughness: 0.9 }), {
          pos: [0, 0.72, 0],
          castShadow: true,
        }),
        makeMesh(getDodecahedronGeom(0.42, 1), getStandardMat({ color: '#4d7c0f', roughness: 0.75 }), {
          pos: [0, 1.25, 0],
          castShadow: true,
        }),
      );
      break;
    case 'decor_bamboo_screen':
      g.add(
        makeMesh(getBoxGeom(0.9, 1.52, 0.1), getStandardMat({ color: '#a16207', roughness: 0.75 }), {
          pos: [0, 0.76, 0],
          castShadow: true,
          receiveShadow: true,
        }),
      );
      for (const x of [-0.28, 0, 0.28]) {
        g.add(
          makeMesh(getCylinderGeom(0.04, 0.04, 1.44, 6), getStandardMat({ color: '#84cc16', roughness: 0.7 }), {
            pos: [x, 0.78, 0.06],
            castShadow: true,
          }),
        );
      }
      break;
    case 'decor_lantern_cluster':
      [-0.18, 0.18].forEach((x, idx) => {
        g.add(
          makeMesh(
            getSphereGeom(0.16, 10, 8),
            getStandardMat({ color: '#ef4444', emissive: '#f97316', emissiveIntensity: 1.1 }),
            { pos: [x, idx === 0 ? 2.26 : 2.15, 0] },
          ),
        );
      });
      break;
    case 'decor_brass_lamp':
      g.add(
        makeMesh(getCylinderGeom(0.2, 0.22, 0.08, 12), getStandardMat({ color: '#b45309', metalness: 0.7, roughness: 0.3 }), {
          pos: [0, 0.05, 0],
          castShadow: true,
        }),
        makeMesh(getCylinderGeom(0.03, 0.03, 1.44, 8), getStandardMat({ color: '#d97706', metalness: 0.7, roughness: 0.3 }), {
          pos: [0, 0.78, 0],
          castShadow: true,
        }),
        makeMesh(getConeGeom(0.25, 0.28, 10), getStandardMat({ color: '#fef3c7', emissive: '#fbbf24', emissiveIntensity: 0.9 }), {
          pos: [0, 1.52, 0],
          castShadow: true,
        }),
      );
      break;
    case 'decor_runner_rug':
      g.add(
        makeMesh(getBoxGeom(1.82, 0.03, 0.82), getStandardMat({ color: '#991b1b', roughness: 0.92 }), {
          pos: [0, 0.025, 0],
          receiveShadow: true,
        }),
        makeMesh(getBoxGeom(1.55, 0.02, 0.62), getStandardMat({ color: '#f59e0b', roughness: 0.85 }), {
          pos: [0, 0.035, 0],
          receiveShadow: true,
        }),
      );
      break;
    case 'decor_gramophone':
      g.add(
        makeMesh(getBoxGeom(0.64, 0.8, 0.64), getStandardMat({ color: '#78350f', roughness: 0.75 }), {
          pos: [0, 0.4, 0],
          castShadow: true,
        }),
        makeMesh(getBoxGeom(0.42, 0.22, 0.42), getStandardMat({ color: '#92400e', roughness: 0.6 }), {
          pos: [0, 0.92, 0],
          castShadow: true,
        }),
        makeMesh(getConeGeom(0.22, 0.34, 12), getStandardMat({ color: '#fbbf24', metalness: 0.75, roughness: 0.25 }), {
          pos: [0, 1.18, 0.04],
          rot: [0.45, 0, 0],
          castShadow: true,
        }),
      );
      break;
    case 'decor_koi_fountain':
      g.add(
        makeMesh(getCylinderGeom(0.4, 0.42, 0.4, 12), getStandardMat({ color: '#475569', roughness: 0.8 }), {
          pos: [0, 0.2, 0],
          castShadow: true,
          receiveShadow: true,
        }),
        makeMesh(getCylinderGeom(0.34, 0.34, 0.04, 12), getStandardMat({ color: '#38bdf8', roughness: 0.15 }), {
          pos: [0, 0.41, 0],
        }),
        makeMesh(getDodecahedronGeom(0.18, 0), getStandardMat({ color: '#64748b', roughness: 0.85 }), {
          pos: [0, 0.58, -0.1],
          castShadow: true,
        }),
      );
      break;
    case 'decor_dessert_case':
      g.add(
        makeMesh(getBoxGeom(0.86, 0.72, 0.72), getStandardMat({ color: '#fde68a', roughness: 0.6 }), {
          pos: [0, 0.36, 0],
          castShadow: true,
        }),
        makeMesh(
          getBoxGeom(0.8, 0.48, 0.66),
          getStandardMat({ color: '#e0f2fe', transparent: true, opacity: 0.45, roughness: 0.15 }),
          { pos: [0, 0.96, 0] },
        ),
        makeMesh(getCylinderGeom(0.1, 0.1, 0.12, 10), getStandardMat({ color: '#f472b6' }), {
          pos: [-0.18, 0.84, 0],
          castShadow: true,
        }),
        makeMesh(getCylinderGeom(0.1, 0.1, 0.12, 10), getStandardMat({ color: '#fbbf24' }), {
          pos: [0.16, 0.84, 0],
          castShadow: true,
        }),
      );
      break;
    case 'decor_flower_stand':
    default:
      g.add(
        makeMesh(getBoxGeom(0.74, 0.92, 0.56), getStandardMat({ color: '#92400e', roughness: 0.75 }), {
          pos: [0, 0.46, 0],
          castShadow: true,
        }),
      );
      ['#f472b6', '#facc15', '#fb7185'].forEach((col, i) => {
        g.add(
          makeMesh(getDodecahedronGeom(0.16, 0), getStandardMat({ color: col }), {
            pos: [-0.18 + i * 0.18, 1.04, 0],
            castShadow: true,
          }),
        );
      });
      break;
  }
  return { group: g };
}

export interface BuildAssetFactoryOptions {
  catalogAssetId: string;
  isCooking?: boolean;
  isMixing?: boolean;
  alertRed?: boolean;
  hasCookableItems?: boolean;
  hasFlowerDecor?: boolean;
  isTableSel?: boolean;
  connectMask?: number;
  onTickChanged?: (tick: ((elapsedSec: number) => void) | undefined) => void;
}

export function mountBuildAssetModel(
  parent: THREE.Group,
  opts: BuildAssetFactoryOptions,
): () => void {
  const spec = BUILD_ASSET_BY_ID[opts.catalogAssetId];
  if (!spec) return () => {};

  const visualAssetId = spec.assetId as AssetId;
  const tier = spec.tier ?? 1;
  const unitCapacityKg = spec.capacityKg ?? 60;
  const brass = visualAssetId === 'pass_counter_brass' || visualAssetId === 'register_pos_brass';
  const tableVariant =
    visualAssetId === 'dining_table_marble'
      ? 'marble'
      : visualAssetId === 'dining_table_booth'
        ? 'booth'
        : 'wood';
  const chairVariant =
    visualAssetId === 'dining_chair_velvet'
      ? 'velvet'
      : visualAssetId === 'dining_chair_sofa'
        ? 'sofa'
        : 'wood';
  const connectMask = opts.connectMask ?? 0;

  const scaledSlot = new THREE.Group();
  let slotId: AssetId = visualAssetId;
  let createProc: () => ProceduralBuilt;

  if (spec.role === 'stove') {
    createProc = () => createStoveGroup(tier, Boolean(opts.isCooking), spec.width, spec.depth);
  } else if (spec.role === 'drinkBar') {
    createProc = () => createDrinkBarGroup(tier, Boolean(opts.isMixing), spec.width, spec.depth);
  } else if (spec.role === 'fridge') {
    createProc = () => createFridgeGroup(unitCapacityKg, Boolean(opts.alertRed), spec.width, spec.depth);
  } else if (spec.role === 'shippingBin') {
    slotId = 'shipping_bin';
    createProc = () => createShippingBinGroup(Boolean(opts.hasCookableItems));
  } else if (spec.role === 'passCounter') {
    createProc = () => createPassCounterGroup(brass, spec.width, spec.depth);
  } else if (spec.role === 'register') {
    createProc = () => createRegisterDeskGroup(brass, spec.width, spec.depth);
  } else if (spec.role === 'diningTable') {
    createProc = () =>
      createDiningTableGroup({
        hasFlower: opts.hasFlowerDecor,
        highlighted: opts.isTableSel,
        variant: tableVariant,
        connectMask,
      });
  } else if (spec.role === 'diningChair') {
    createProc = () =>
      createDiningChairGroup({
        variant: chairVariant,
        highlighted: opts.isTableSel,
        connectMask,
      });
  } else {
    createProc = () => createDecorGroup(visualAssetId as DecorAssetId);
  }

  parent.add(scaledSlot);
  return mountAssetSlotIntoGroup(scaledSlot, slotId, createProc, opts.onTickChanged);
}

/** 3D Floor Tile model for thumbnail snapshot studio */
export function createFloorTilePreviewGroup(surf: SurfaceCatalogItem): THREE.Group {
  const g = new THREE.Group();
  const isChecker = surf.id === 'terracotta_checker';
  const isPlank = surf.id === 'oak_plank' || surf.id === 'bamboo_tatami';
  const isMosaic =
    surf.id === 'cream_mosaic' || surf.id === 'charcoal_hex' || surf.id === 'copper_terrazzo';

  g.add(
    makeMesh(getBoxGeom(1.0, 0.08, 1.0), getStandardMat({ color: surf.secondaryHex, roughness: 0.85 }), {
      pos: [0, 0.04, 0],
    }),
  );

  if (isChecker) {
    const tileGeom = getBoxGeom(0.45, 0.05, 0.45);
    for (let rx = 0; rx < 2; rx++) {
      for (let rz = 0; rz < 2; rz++) {
        g.add(
          makeMesh(
            tileGeom,
            getStandardMat({ color: (rx + rz) % 2 === 0 ? surf.primaryHex : surf.secondaryHex, roughness: 0.5 }),
            { pos: [(rx - 0.5) * 0.47, 0.105, (rz - 0.5) * 0.47] },
          ),
        );
      }
    }
  } else if (isPlank) {
    const plankGeom = getBoxGeom(0.94, 0.05, 0.205);
    for (let idx = 0; idx < 4; idx++) {
      g.add(
        makeMesh(
          plankGeom,
          getStandardMat({ color: idx % 2 === 0 ? surf.primaryHex : surf.secondaryHex, roughness: 0.68 }),
          { pos: [0, 0.105, -0.35 + idx * 0.233] },
        ),
      );
    }
  } else if (isMosaic) {
    const subGeom = getBoxGeom(0.28, 0.05, 0.28);
    for (let rx = -1; rx <= 1; rx++) {
      for (let rz = -1; rz <= 1; rz++) {
        g.add(
          makeMesh(
            subGeom,
            getStandardMat({ color: (rx + rz) % 2 === 0 ? surf.primaryHex : surf.secondaryHex, roughness: 0.35 }),
            { pos: [rx * 0.31, 0.105, rz * 0.31] },
          ),
        );
      }
    }
  } else {
    g.add(
      makeMesh(getBoxGeom(0.92, 0.05, 0.92), getStandardMat({ color: surf.primaryHex, roughness: 0.3 }), {
        pos: [0, 0.105, 0],
      }),
    );
  }
  return g;
}

/** 3D Wallpaper Panel model for thumbnail snapshot studio */
export function createWallpaperPreviewGroup(surf: SurfaceCatalogItem): THREE.Group {
  const g = new THREE.Group();
  const trimMat = getStandardMat({ color: surf.secondaryHex, roughness: 0.55 });
  g.add(
    makeMesh(getBoxGeom(0.96, 1.15, 0.1), getStandardMat({ color: surf.secondaryHex, roughness: 0.8 }), {
      pos: [0, 0.58, -0.02],
    }),
    makeMesh(getBoxGeom(0.92, 0.72, 0.04), getStandardMat({ color: surf.primaryHex, roughness: 0.85 }), {
      pos: [0, 0.8, 0.05],
    }),
    makeMesh(getBoxGeom(0.92, 0.38, 0.05), trimMat, { pos: [0, 0.22, 0.05] }),
    makeMesh(getBoxGeom(0.94, 0.05, 0.065), trimMat, { pos: [0, 0.42, 0.06] }),
  );
  for (const x of [-0.28, 0.28]) {
    g.add(
      makeMesh(getBoxGeom(0.18, 0.46, 0.02), trimMat, { pos: [x, 0.8, 0.075] }),
    );
  }
  return g;
}

/** 3D Interior Edge Wall / Door / Pass Window model for thumbnail snapshot studio */
export function createWallEdgePreviewGroup(wall: WallEdgeSpec): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = getStandardMat({ color: wall.primaryHex, roughness: 0.78 });
  const accentMat = getStandardMat({ color: wall.accentHex, roughness: 0.48 });

  // Mini floor tile edge base showing the outer seam placement
  g.add(
    makeMesh(getBoxGeom(1.0, 0.04, 0.44), getStandardMat({ color: '#475569', roughness: 0.85 }), {
      pos: [0, 0.02, 0],
    }),
  );

  if (wall.kind === 'solid') {
    g.add(
      makeMesh(getBoxGeom(0.96, 1.18, 0.14), bodyMat, { pos: [0, 0.63, 0] }),
      makeMesh(getBoxGeom(1.0, 0.06, 0.17), accentMat, { pos: [0, 1.24, 0] }),
    );
  } else if (wall.kind === 'half') {
    g.add(
      makeMesh(getBoxGeom(0.96, 0.62, 0.14), bodyMat, { pos: [0, 0.35, 0] }),
      makeMesh(getBoxGeom(0.98, 0.07, 0.19), accentMat, { pos: [0, 0.68, 0] }),
    );
  } else if (wall.kind === 'door') {
    g.add(
      makeMesh(getBoxGeom(0.16, 1.15, 0.16), bodyMat, { pos: [-0.4, 0.6, 0] }),
      makeMesh(getBoxGeom(0.16, 1.15, 0.16), bodyMat, { pos: [0.4, 0.6, 0] }),
      makeMesh(getBoxGeom(0.96, 0.22, 0.16), bodyMat, { pos: [0, 1.12, 0] }),
      makeMesh(getBoxGeom(0.66, 0.03, 0.18), accentMat, { pos: [0, 0.05, 0] }),
    );
  } else {
    g.add(
      makeMesh(getBoxGeom(0.96, 0.56, 0.15), bodyMat, { pos: [0, 0.32, 0] }),
      makeMesh(getBoxGeom(1.0, 0.07, 0.24), accentMat, { pos: [0, 0.62, 0] }),
      makeMesh(getBoxGeom(0.12, 0.62, 0.14), bodyMat, { pos: [-0.42, 0.92, 0] }),
      makeMesh(getBoxGeom(0.12, 0.62, 0.14), bodyMat, { pos: [0.42, 0.92, 0] }),
      makeMesh(getBoxGeom(0.96, 0.2, 0.14), bodyMat, { pos: [0, 1.18, 0] }),
    );
  }
  return g;
}
