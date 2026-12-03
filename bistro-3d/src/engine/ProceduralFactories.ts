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
}: {
  hasFlower?: boolean;
  flowerColor?: string;
  highlighted?: boolean;
  variant?: 'wood' | 'marble' | 'booth';
}): ProceduralBuilt {
  const g = new THREE.Group();
  const topColor = highlighted
    ? '#f59e0b'
    : variant === 'marble'
      ? '#f1f5f9'
      : variant === 'booth'
        ? '#7c2d12'
        : '#b46936';
  const chairColor =
    variant === 'marble' ? '#0f766e' : variant === 'booth' ? '#991b1b' : '#d97706';

  g.add(
    makeMesh(
      getBoxGeom(1.15, 0.08, 0.92),
      getStandardMat({ color: topColor, roughness: variant === 'marble' ? 0.28 : 0.65 }),
      { pos: [0, 0.72, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(0.42, 0.015, 0.94),
      getStandardMat({ color: variant === 'booth' ? '#f59e0b' : '#fef3c7', roughness: 0.85 }),
      { pos: [0, 0.765, 0], receiveShadow: true },
    ),
  );

  const legGeom = getBoxGeom(0.08, 0.68, 0.08);
  const legMat = getStandardMat({ color: variant === 'marble' ? '#334155' : '#78350f', roughness: 0.75 });
  for (const pos of [
    [-0.46, 0.34, -0.35],
    [0.46, 0.34, -0.35],
    [-0.46, 0.34, 0.35],
    [0.46, 0.34, 0.35],
  ] as [number, number, number][]) {
    g.add(makeMesh(legGeom, legMat, { pos, castShadow: true }));
  }

  const seatW = variant === 'booth' ? 0.78 : 0.48;
  const seatGeom = getBoxGeom(seatW, 0.08, 0.44);
  const backGeom = getBoxGeom(seatW, 0.56, 0.08);
  const chairMat = getStandardMat({ color: chairColor, roughness: 0.7 });
  const cLegGeom = getBoxGeom(0.05, 0.4, 0.05);
  const cLegMat = getStandardMat({ color: '#78350f', roughness: 0.75 });

  // Customer chair (+Z)
  const frontChair = new THREE.Group();
  frontChair.position.set(0, 0, 0.68);
  frontChair.add(
    makeMesh(seatGeom, chairMat, { pos: [0, 0.4, 0], castShadow: true, receiveShadow: true }),
    makeMesh(backGeom, chairMat, { pos: [0, 0.68, 0.19], castShadow: true }),
  );
  for (const pos of [
    [-0.18, 0.2, -0.16],
    [0.18, 0.2, -0.16],
    [-0.18, 0.2, 0.16],
    [0.18, 0.2, 0.16],
  ] as [number, number, number][]) {
    frontChair.add(makeMesh(cLegGeom, cLegMat, { pos, castShadow: true }));
  }
  g.add(frontChair);

  // Opposite chair (-Z)
  const backChair = new THREE.Group();
  backChair.position.set(0, 0, -0.68);
  backChair.rotation.set(0, Math.PI, 0);
  backChair.add(
    makeMesh(seatGeom, chairMat, { pos: [0, 0.4, 0], castShadow: true, receiveShadow: true }),
    makeMesh(backGeom, chairMat, { pos: [0, 0.68, 0.19], castShadow: true }),
  );
  g.add(backChair);

  if (hasFlower) {
    g.add(createFlowerVaseGroup([0.32, 0.77, -0.18], flowerColor));
  }

  return { group: g };
}

const STEAM_PUFFS = [
  { x: -0.45, z: 0.02, phase: 0.0, speed: 0.85, baseScale: 0.11 },
  { x: -0.15, z: -0.04, phase: 0.35, speed: 0.95, baseScale: 0.095 },
  { x: 0.18, z: 0.03, phase: 0.68, speed: 0.8, baseScale: 0.11 },
  { x: 0.45, z: -0.02, phase: 0.9, speed: 1.0, baseScale: 0.09 },
];

export function createStoveGroup(tier: number, cooking: boolean): ProceduralBuilt {
  const g = new THREE.Group();
  const counterColor = tier === 1 ? '#e2e8f0' : tier === 2 ? '#94a3b8' : '#334155';
  const trimColor = tier === 3 ? '#f59e0b' : tier === 2 ? '#cbd5e1' : '#64748b';
  const burnerCount = tier >= 3 ? 4 : tier === 2 ? 3 : 2;
  const startX = -((burnerCount - 1) * 0.65) / 2;

  g.add(
    makeMesh(
      getBoxGeom(3.2, 0.92, 1.2),
      getStandardMat({ color: counterColor, roughness: 0.45, metalness: tier >= 2 ? 0.45 : 0.1 }),
      { pos: [0, 0.46, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(3.3, 0.08, 1.28),
      getStandardMat({ color: tier === 3 ? '#1e293b' : trimColor, roughness: 0.3, metalness: 0.3 }),
      { pos: [0, 0.95, 0], castShadow: true, receiveShadow: true },
    ),
  );

  const burnerGeom = getCylinderGeom(0.22, 0.24, 0.04, 12);
  const burnerMat = getStandardMat({
    color: '#1f2937',
    emissive: cooking ? '#f97316' : '#000000',
    emissiveIntensity: cooking ? 0.9 : 0,
  });
  const potGeom = getCylinderGeom(0.18, 0.16, 0.22, 10);
  const potMat = getStandardMat({
    color: tier === 3 ? '#f59e0b' : '#cbd5e1',
    metalness: 0.6,
    roughness: 0.25,
  });

  for (let idx = 0; idx < burnerCount; idx++) {
    const bg = new THREE.Group();
    bg.position.set(startX + idx * 0.65, 1.0, 0);
    bg.add(makeMesh(burnerGeom, burnerMat));
    bg.add(makeMesh(potGeom, potMat, { pos: [0, 0.13, 0], castShadow: true }));
    g.add(bg);
  }

  let tick: ((elapsedSec: number) => void) | undefined;
  if (cooking) {
    const puffs: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }[] = [];
    for (let i = 0; i < STEAM_PUFFS.length; i++) {
      const cfg = STEAM_PUFFS[i];
      // Non-pooled per-puff material because opacity animates per particle independently
      const mat = new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#fef3c7',
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        roughness: 0.9,
      });
      const m = makeMesh(getDodecahedronGeom(cfg.baseScale, 0), mat, {
        pos: [cfg.x, 1.3, cfg.z],
        noRaycast: true,
      });
      g.add(m);
      puffs.push({ mesh: m, mat });
    }
    tick = (t: number) => {
      for (let i = 0; i < STEAM_PUFFS.length; i++) {
        const cfg = STEAM_PUFFS[i];
        const { mesh, mat } = puffs[i];
        const life = (t * cfg.speed + cfg.phase) % 1;
        mesh.position.set(
          cfg.x + Math.sin(t * 2.4 + i * 1.7) * 0.08,
          1.26 + life * 0.85,
          cfg.z + Math.cos(t * 2.1 + i) * 0.06,
        );
        const s = cfg.baseScale * (0.65 + life * 0.95) * (1 - life * 0.45);
        mesh.scale.setScalar(Math.max(0.01, s / cfg.baseScale));
        mat.opacity = Math.sin(life * Math.PI) * 0.58;
      }
    };
  }

  if (tier >= 2) {
    const hood = new THREE.Group();
    hood.position.set(0, 2.15, -0.1);
    hood.add(
      makeMesh(
        getBoxGeom(3.0, 0.26, 1.0),
        getStandardMat({ color: tier === 3 ? '#d97706' : '#94a3b8', metalness: 0.55, roughness: 0.3 }),
        { castShadow: true },
      ),
      makeMesh(
        getBoxGeom(0.85, 0.7, 0.55),
        getStandardMat({ color: tier === 3 ? '#b45309' : '#64748b', metalness: 0.5, roughness: 0.35 }),
        { pos: [0, 0.45, 0], castShadow: true },
      ),
    );
    g.add(hood);
  }

  return { group: g, tick };
}

const BAR_SPARKLES = [
  { x: -0.62, z: 0.08, phase: 0.0, color: '#38bdf8' },
  { x: -0.42, z: -0.04, phase: 0.42, color: '#facc15' },
  { x: -0.78, z: -0.05, phase: 0.78, color: '#67e8f9' },
];

export function createDrinkBarGroup(tier: number, mixing: boolean): ProceduralBuilt {
  const g = new THREE.Group();
  const baseColor = tier === 1 ? '#d97706' : tier === 2 ? '#0f766e' : '#312e81';
  const topColor = tier === 3 ? '#fef3c7' : '#fde68a';

  g.add(
    makeMesh(getBoxGeom(2.8, 1.04, 1.1), getStandardMat({ color: baseColor, roughness: 0.6 }), {
      pos: [0, 0.52, 0],
      castShadow: true,
      receiveShadow: true,
    }),
    makeMesh(getBoxGeom(2.95, 0.1, 1.22), getStandardMat({ color: topColor, roughness: 0.35 }), {
      pos: [0, 1.08, 0.04],
      castShadow: true,
      receiveShadow: true,
    }),
    makeMesh(
      getBoxGeom(0.55, 0.4, 0.42),
      getStandardMat({
        color: tier === 3 ? '#f59e0b' : '#e2e8f0',
        metalness: 0.5,
        roughness: 0.25,
        emissive: mixing ? '#38bdf8' : '#000000',
        emissiveIntensity: mixing ? 0.35 : 0,
      }),
      { pos: [-0.6, 1.32, -0.1], castShadow: true },
    ),
  );

  const bottleGeom = getCylinderGeom(0.06, 0.08, 0.34, 8);
  const colors = ['#ef4444', '#22c55e', '#f59e0b', '#a855f7'].slice(0, tier + 1);
  colors.forEach((col, i) => {
    g.add(
      makeMesh(bottleGeom, getStandardMat({ color: col, roughness: 0.2 }), {
        pos: [0.25 + i * 0.28, 1.29, -0.15],
        castShadow: true,
      }),
    );
  });

  let tick: ((elapsedSec: number) => void) | undefined;
  if (mixing) {
    const sparks: THREE.Mesh[] = [];
    const sparkGeom = getOctahedronGeom(0.055, 0);
    for (let i = 0; i < BAR_SPARKLES.length; i++) {
      const cfg = BAR_SPARKLES[i];
      const m = makeMesh(
        sparkGeom,
        getStandardMat({ color: cfg.color, emissive: cfg.color, emissiveIntensity: 1.1, roughness: 0.2 }),
        { pos: [cfg.x, 1.56, cfg.z], noRaycast: true },
      );
      g.add(m);
      sparks.push(m);
    }
    tick = (t: number) => {
      for (let i = 0; i < BAR_SPARKLES.length; i++) {
        const cfg = BAR_SPARKLES[i];
        const m = sparks[i];
        const life = (t * 1.15 + cfg.phase) % 1;
        m.position.set(
          cfg.x + Math.sin(t * 3.2 + i * 2.1) * 0.09,
          1.52 + life * 0.52,
          cfg.z + Math.cos(t * 2.7 + i) * 0.08,
        );
        m.rotation.y = t * 2.8 + i;
        m.rotation.x = t * 1.9;
        m.scale.setScalar(Math.max(0.05, Math.sin(life * Math.PI)));
      }
    };
  }

  return { group: g, tick };
}

export function createFridgeGroup(capacityKg: number, alertRed: boolean): ProceduralBuilt {
  const g = new THREE.Group();
  const width = capacityKg >= 220 ? 1.8 : capacityKg >= 140 ? 1.5 : 1.2;
  const height = capacityKg >= 220 ? 2.35 : capacityKg >= 140 ? 2.15 : 1.95;
  const bodyColor = capacityKg >= 220 ? '#38bdf8' : capacityKg >= 140 ? '#cbd5e1' : '#f1f5f9';

  g.add(
    makeMesh(getBoxGeom(width, height, 1.05), getStandardMat({ color: bodyColor, roughness: 0.3, metalness: 0.25 }), {
      pos: [0, height / 2, 0],
      castShadow: true,
      receiveShadow: true,
    }),
    makeMesh(getBoxGeom(0.05, 0.45, 0.06), getStandardMat({ color: '#475569', metalness: 0.7, roughness: 0.2 }), {
      pos: [0.18, height * 0.56, 0.55],
    }),
    makeMesh(
      getBoxGeom(width * 0.65, 0.07, 0.03),
      getStandardMat({
        color: alertRed ? '#ef4444' : '#22c55e',
        emissive: alertRed ? '#ef4444' : '#22c55e',
        emissiveIntensity: 1.1,
      }),
      { pos: [0, height - 0.14, 0.54] },
    ),
  );
  return { group: g };
}

export function createShippingBinGroup(hasCookableItems: boolean): ProceduralBuilt {
  const g = new THREE.Group();
  g.add(
    makeMesh(getBoxGeom(0.96, 0.72, 0.8), getStandardMat({ color: '#92400e', roughness: 0.8 }), {
      pos: [0, 0.36, 0],
      castShadow: true,
      receiveShadow: true,
    }),
    makeMesh(
      getBoxGeom(1.04, 0.08, 0.86),
      getStandardMat({
        color: '#b45309',
        emissive: hasCookableItems ? '#22c55e' : '#000000',
        emissiveIntensity: hasCookableItems ? 0.5 : 0,
        roughness: 0.7,
      }),
      { pos: [0, 0.75, 0], rot: [0.08, 0, 0], castShadow: true },
    ),
  );
  if (hasCookableItems) {
    g.add(
      makeMesh(
        getOctahedronGeom(0.13, 0),
        getStandardMat({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 1.0 }),
        { pos: [0, 0.92, 0] },
      ),
    );
  }
  return { group: g };
}

export function createRegisterDeskGroup(brass = false): ProceduralBuilt {
  const g = new THREE.Group();
  g.add(
    makeMesh(
      getBoxGeom(1.45, 0.96, 0.82),
      getStandardMat({ color: brass ? '#334155' : '#78350f', roughness: brass ? 0.45 : 0.7, metalness: brass ? 0.3 : 0 }),
      { pos: [0, 0.48, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(1.54, 0.07, 0.9),
      getStandardMat({ color: brass ? '#f59e0b' : '#fde68a', metalness: brass ? 0.55 : 0, roughness: 0.35 }),
      { pos: [0, 0.99, 0], castShadow: true },
    ),
    makeMesh(
      getBoxGeom(0.45, 0.32, 0.32),
      getStandardMat({ color: brass ? '#d97706' : '#1e293b', metalness: brass ? 0.5 : 0.2, roughness: 0.4 }),
      { pos: [0, 1.18, 0], castShadow: true },
    ),
    makeMesh(
      getPlaneGeom(0.34, 0.18),
      getStandardMat({ color: '#22c55e', emissive: '#16a34a', emissiveIntensity: 0.8 }),
      { pos: [0, 1.24, 0.17] },
    ),
  );
  return { group: g };
}

export function createPassCounterGroup(brass = false): ProceduralBuilt {
  const g = new THREE.Group();
  g.add(
    makeMesh(
      getBoxGeom(1.9, 0.9, 0.72),
      getStandardMat({ color: brass ? '#334155' : '#78350f', roughness: brass ? 0.45 : 0.72, metalness: brass ? 0.35 : 0 }),
      { pos: [0, 0.45, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getBoxGeom(1.98, 0.08, 0.82),
      getStandardMat({ color: brass ? '#f59e0b' : '#fde68a', metalness: brass ? 0.6 : 0, roughness: 0.35 }),
      { pos: [0, 0.93, 0], castShadow: true, receiveShadow: true },
    ),
    makeMesh(
      getSphereGeom(0.06, 10, 8),
      getStandardMat({ color: '#f59e0b', metalness: 0.7, roughness: 0.25 }),
      { pos: [0.68, 1.0, 0.14], castShadow: true },
    ),
    makeMesh(
      getBoxGeom(1.1, 0.06, 0.14),
      getStandardMat({ color: '#b45309', metalness: 0.55, roughness: 0.35 }),
      { pos: [-0.3, 1.38, 0] },
    ),
  );
  if (brass) {
    g.add(
      makeMesh(
        getBoxGeom(0.9, 0.04, 0.1),
        getStandardMat({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 1.0 }),
        { pos: [-0.3, 1.28, 0] },
      ),
    );
  }
  const poleGeom = getCylinderGeom(0.025, 0.025, 0.48, 8);
  const poleMat = getStandardMat({ color: '#475569', metalness: 0.5 });
  g.add(
    makeMesh(poleGeom, poleMat, { pos: [-0.65, 1.15, -0.26] }),
    makeMesh(poleGeom, poleMat, { pos: [0.05, 1.15, -0.26] }),
  );
  return { group: g };
}

export function createStaffAvatarGroup(
  role: 'chef' | 'waiter',
  rarity: 'N' | 'R' | 'SR' | 'SSR',
  unpaid: boolean,
): ProceduralBuilt {
  const g = new THREE.Group();
  const rarityAura =
    rarity === 'SSR'
      ? '#facc15'
      : rarity === 'SR'
        ? '#c084fc'
        : rarity === 'R'
          ? '#38bdf8'
          : '#94a3b8';
  const outfitColor = unpaid
    ? '#64748b'
    : role === 'chef'
      ? '#f8fafc'
      : rarity === 'SSR'
        ? '#7c2d12'
        : '#0f172a';
  const apronColor = unpaid
    ? '#475569'
    : role === 'chef'
      ? rarity === 'SSR'
        ? '#f59e0b'
        : '#ea580c'
      : '#e2e8f0';

  const legGeom = getCapsuleGeom(0.065, 0.24, 4, 8);
  const legMat = getStandardMat({ color: '#1e293b', roughness: 0.8 });

  g.add(
    makeMesh(
      getRingGeom(0.28, 0.36, 18),
      getStandardMat({ color: rarityAura, emissive: rarityAura, emissiveIntensity: rarity === 'SSR' ? 0.9 : 0.45 }),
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
  } else {
    g.add(
      makeMesh(
        getCylinderGeom(0.17, 0.19, 0.08, 12),
        getStandardMat({ color: rarity === 'SSR' ? '#facc15' : '#334155', roughness: 0.45 }),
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

  const scaledSlot = new THREE.Group();
  let slotId: AssetId = visualAssetId;
  let createProc: () => ProceduralBuilt;

  if (spec.role === 'stove') {
    scaledSlot.scale.set(0.62, 0.9, 0.85);
    createProc = () => createStoveGroup(tier, Boolean(opts.isCooking));
  } else if (spec.role === 'drinkBar') {
    scaledSlot.scale.set(0.7, 0.9, 0.85);
    createProc = () => createDrinkBarGroup(tier, Boolean(opts.isMixing));
  } else if (spec.role === 'fridge') {
    scaledSlot.scale.set(spec.width === 2 ? 0.96 : 0.68, 0.9, 0.78);
    createProc = () => createFridgeGroup(unitCapacityKg, Boolean(opts.alertRed));
  } else if (spec.role === 'shippingBin') {
    scaledSlot.scale.set(0.85, 0.9, 0.85);
    slotId = 'shipping_bin';
    createProc = () => createShippingBinGroup(Boolean(opts.hasCookableItems));
  } else if (spec.role === 'passCounter') {
    createProc = () => createPassCounterGroup(brass);
  } else if (spec.role === 'register') {
    createProc = () => createRegisterDeskGroup(brass);
  } else if (spec.role === 'diningTable') {
    scaledSlot.scale.set(0.72, 0.92, 0.72);
    createProc = () =>
      createDiningTableGroup({
        hasFlower: opts.hasFlowerDecor,
        highlighted: opts.isTableSel,
        variant: tableVariant,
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
