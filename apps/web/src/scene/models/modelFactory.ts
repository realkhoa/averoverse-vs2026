/**
 * @file modelFactory.ts
 * @brief Procedural 3D model builders for AveroVerse.
 * @details Constructs composite Three.js geometry for restaurant furniture, kitchen equipment,
 * characters, farm crops, and agricultural decor. Zero external asset files needed.
 * Adapted and extended from bistro3d (public/js/rendering/modelFactory.js).
 * @see file:///E:/sourcecode/bistro3d/public/js/rendering/modelFactory.js
 */

import * as THREE from 'three';
import { SHARED_MATERIALS } from './sharedMaterials';

/**
 * @brief Traverses a group and enables castShadow & receiveShadow on all child meshes.
 * @param group The root group to apply shadow flags to.
 * @return The same group for method chaining.
 */
export function enableShadows<T extends THREE.Object3D>(group: T): T {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  return group;
}

// ---------------- DISH MODEL ----------------

/**
 * @brief Constructs a procedural food dish (plate and warm food).
 * @return A THREE.Group containing the plate and food mesh.
 */
export function createDishMesh(): THREE.Group {
  const dish = new THREE.Group();
  dish.name = 'dish';

  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.1, 0.03, 12),
    SHARED_MATERIALS.clothWhite,
  );
  plate.position.y = 0.015;

  const food = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), SHARED_MATERIALS.foodWarm);
  food.scale.set(1, 0.6, 1);
  food.position.y = 0.05;

  dish.add(plate, food);
  return enableShadows(dish);
}

// ---------------- TABLES ----------------

/**
 * @brief Internal configuration options for procedural table builder.
 */
export interface TableVariantOptions {
  topMat: THREE.Material;
  clothMat: THREE.Material;
  legMat: THREE.Material;
  goldTrim?: boolean;
  candle?: boolean;
}

/**
 * @brief Core helper to build parametric restaurant table variants.
 * @param options Material and decoration options.
 * @return A complete table THREE.Group.
 */
export function buildTableVariant({
  topMat,
  clothMat,
  legMat,
  goldTrim = false,
  candle = false,
}: TableVariantOptions): THREE.Group {
  const group = new THREE.Group();
  group.name = 'table';

  const top = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.78), topMat);
  top.position.y = 0.48;

  const placemat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.015, 0.46), clothMat);
  placemat.position.set(0, 0.515, 0);
  group.add(top, placemat);

  if (goldTrim) {
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.82, 0.03, 0.82),
      SHARED_MATERIALS.royalGold,
    );
    trim.position.y = 0.46;
    group.add(trim);
  }

  if (candle) {
    const holder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.05, 0.08, 8),
      SHARED_MATERIALS.brass,
    );
    holder.position.set(0.24, 0.55, -0.24);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), SHARED_MATERIALS.flame);
    glow.position.set(0.24, 0.61, -0.24);
    group.add(holder, glow);
  }

  const legGeo = new THREE.BoxGeometry(0.06, 0.46, 0.06);
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.31, -0.31],
    [0.31, -0.31],
    [-0.31, 0.31],
    [0.31, 0.31],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, 0.23, lz);
    group.add(leg);
  }

  const servedDish = createDishMesh();
  servedDish.position.set(0, 0.525, 0);
  servedDish.visible = false;
  group.add(servedDish);
  group.userData.servedDish = servedDish;

  return enableShadows(group);
}

/**
 * @brief Creates a standard light wood table.
 * @return Procedural table THREE.Group.
 */
export function createTableModel(): THREE.Group {
  return buildTableVariant({
    topMat: SHARED_MATERIALS.woodLight,
    clothMat: SHARED_MATERIALS.clothWhite,
    legMat: SHARED_MATERIALS.woodDark,
  });
}

/**
 * @brief Creates a classic bistro candlelit table.
 * @return Procedural bistro table THREE.Group.
 */
export function createBistroTableModel(): THREE.Group {
  return buildTableVariant({
    topMat: SHARED_MATERIALS.woodDark,
    clothMat: SHARED_MATERIALS.clothWine,
    legMat: SHARED_MATERIALS.darkMetal,
    candle: true,
  });
}

/**
 * @brief Creates an opulent royal dining table with marble top and gold trim.
 * @return Procedural royal table THREE.Group.
 */
export function createRoyalTableModel(): THREE.Group {
  return buildTableVariant({
    topMat: SHARED_MATERIALS.marble,
    clothMat: SHARED_MATERIALS.clothWhite,
    legMat: SHARED_MATERIALS.royalGold,
    goldTrim: true,
    candle: true,
  });
}

/**
 * @brief Creates a couple's elongated dining table.
 * @return Procedural couple table THREE.Group.
 */
export function createCoupleTableModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'table_couple';

  const top = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.06, 0.8), SHARED_MATERIALS.woodDark);
  top.position.y = 0.48;

  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.03, 0.84), SHARED_MATERIALS.royalGold);
  trim.position.y = 0.46;

  const runner = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.015, 0.34),
    SHARED_MATERIALS.clothWine,
  );
  runner.position.y = 0.515;

  const holder = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.05, 0.1, 8),
    SHARED_MATERIALS.brass,
  );
  holder.position.set(0, 0.56, 0);

  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), SHARED_MATERIALS.flame);
  flame.position.set(0, 0.63, 0);

  const legGeo = new THREE.BoxGeometry(0.07, 0.46, 0.07);
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.75, -0.3],
    [0.75, -0.3],
    [-0.75, 0.3],
    [0.75, 0.3],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, SHARED_MATERIALS.darkMetal);
    leg.position.set(lx, 0.23, lz);
    group.add(leg);
  }

  const servedDish = createDishMesh();
  servedDish.position.set(-0.42, 0.525, 0);
  servedDish.visible = false;
  group.add(top, trim, runner, holder, flame, servedDish);
  group.userData.servedDish = servedDish;

  return enableShadows(group);
}

/**
 * @brief Creates a large banquet celebration table.
 * @return Procedural banquet table THREE.Group.
 */
export function createBanquetTableModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'table_banquet';

  const top = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.07, 1.82), SHARED_MATERIALS.marble);
  top.position.y = 0.49;

  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.04, 1.86), SHARED_MATERIALS.royalGold);
  trim.position.y = 0.46;

  const runner = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.015, 1.3), SHARED_MATERIALS.velvetRed);
  runner.position.y = 0.53;

  const centerpiece = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.12, 0.16, 10),
    SHARED_MATERIALS.royalGold,
  );
  centerpiece.position.y = 0.6;

  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), SHARED_MATERIALS.flame);
  flame.position.y = 0.72;

  const legGeo = new THREE.BoxGeometry(0.09, 0.46, 0.09);
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.76, -0.76],
    [0.76, -0.76],
    [-0.76, 0.76],
    [0.76, 0.76],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, SHARED_MATERIALS.royalGold);
    leg.position.set(lx, 0.23, lz);
    group.add(leg);
  }

  const servedDish = createDishMesh();
  servedDish.position.set(-0.45, 0.54, 0.45);
  servedDish.visible = false;
  group.add(top, trim, runner, centerpiece, flame, servedDish);
  group.userData.servedDish = servedDish;

  return enableShadows(group);
}

/**
 * @brief Creates a Zen Teak table equipped with a crystal teapot.
 * @return Procedural Zen table THREE.Group.
 */
export function createZenTeakTableModel(): THREE.Group {
  const group = buildTableVariant({
    topMat: SHARED_MATERIALS.woodDark,
    clothMat: SHARED_MATERIALS.copper,
    legMat: SHARED_MATERIALS.woodDark,
    goldTrim: false,
  });
  group.name = 'table_zen_teak';

  const teapot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.11, 0.11, 10),
    SHARED_MATERIALS.crystalCyan,
  );
  teapot.position.set(0.18, 0.57, -0.15);
  group.add(teapot);

  return enableShadows(group);
}

/**
 * @brief Creates a festival sakura table with pink runner and blossom ornament.
 * @return Procedural sakura table THREE.Group.
 */
export function createFestivalSakuraTableModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'table_festival_sakura';

  const top = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.06, 0.84), SHARED_MATERIALS.woodDark);
  top.position.y = 0.48;

  const goldEdge = new THREE.Mesh(
    new THREE.BoxGeometry(1.86, 0.035, 0.88),
    SHARED_MATERIALS.royalGold,
  );
  goldEdge.position.y = 0.455;

  const sakuraRunner = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.015, 0.38),
    SHARED_MATERIALS.sakuraPink,
  );
  sakuraRunner.position.y = 0.515;

  const blossomBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.14, 8),
    SHARED_MATERIALS.royalGold,
  );
  blossomBase.position.y = 0.59;

  const blossomCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 10, 8),
    SHARED_MATERIALS.sakuraLight,
  );
  blossomCrown.position.y = 0.72;

  const legGeo = new THREE.BoxGeometry(0.07, 0.46, 0.07);
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.76, -0.32],
    [0.76, -0.32],
    [-0.76, 0.32],
    [0.76, 0.32],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, SHARED_MATERIALS.royalGold);
    leg.position.set(lx, 0.23, lz);
    group.add(leg);
  }

  const servedDish = createDishMesh();
  servedDish.position.set(-0.46, 0.525, 0);
  servedDish.visible = false;
  group.add(top, goldEdge, sakuraRunner, blossomBase, blossomCrown, servedDish);
  group.userData.servedDish = servedDish;

  return enableShadows(group);
}

// ---------------- CHAIRS ----------------

/**
 * @brief Internal options for procedural chair builder.
 */
export interface ChairVariantOptions {
  seatMat: THREE.Material;
  backMat: THREE.Material;
  legMat: THREE.Material;
  armrests?: boolean;
}

/**
 * @brief Core helper to build parametric chair variants.
 * @param options Material and armrest options.
 * @return Procedural chair THREE.Group.
 */
export function buildChairVariant({
  seatMat,
  backMat,
  legMat,
  armrests = false,
}: ChairVariantOptions): THREE.Group {
  const group = new THREE.Group();
  group.name = 'chair';

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.44), seatMat);
  seat.position.y = 0.29;

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.07), backMat);
  backrest.position.set(0, 0.52, -0.18);

  const legGeo = new THREE.BoxGeometry(0.05, 0.28, 0.05);
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.16, -0.16],
    [0.16, -0.16],
    [-0.16, 0.16],
    [0.16, 0.16],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, 0.14, lz);
    group.add(leg);
  }

  if (armrests) {
    for (const sx of [-0.21, 0.21]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.36), backMat);
      arm.position.set(sx, 0.38, -0.02);
      group.add(arm);
    }
  }

  group.add(seat, backrest);
  return enableShadows(group);
}

/**
 * @brief Creates a classic wooden dining chair.
 * @return Procedural chair THREE.Group.
 */
export function createChairModel(): THREE.Group {
  return buildChairVariant({
    seatMat: SHARED_MATERIALS.woodLight,
    backMat: SHARED_MATERIALS.woodDark,
    legMat: SHARED_MATERIALS.woodDark,
  });
}

/**
 * @brief Creates a velvet-cushioned red dining chair.
 * @return Procedural velvet chair THREE.Group.
 */
export function createVelvetChairModel(): THREE.Group {
  return buildChairVariant({
    seatMat: SHARED_MATERIALS.velvetRed,
    backMat: SHARED_MATERIALS.velvetRed,
    legMat: SHARED_MATERIALS.woodDark,
  });
}

/**
 * @brief Creates an armchair sofa with cream leather and gold legs.
 * @return Procedural sofa chair THREE.Group.
 */
export function createSofaChairModel(): THREE.Group {
  return buildChairVariant({
    seatMat: SHARED_MATERIALS.creamLeather,
    backMat: SHARED_MATERIALS.creamLeather,
    legMat: SHARED_MATERIALS.royalGold,
    armrests: true,
  });
}

/**
 * @brief Creates a long banquet bench chair with red velvet and gold trim.
 * @return Procedural bench chair THREE.Group.
 */
export function createBenchChairModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'chair_bench';

  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.09, 0.52), SHARED_MATERIALS.velvetRed);
  seat.position.y = 0.29;

  const backrest = new THREE.Mesh(
    new THREE.BoxGeometry(1.74, 0.46, 0.09),
    SHARED_MATERIALS.velvetRed,
  );
  backrest.position.set(0, 0.52, -0.22);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 0.11), SHARED_MATERIALS.royalGold);
  trim.position.set(0, 0.75, -0.22);

  const legGeo = new THREE.BoxGeometry(0.06, 0.28, 0.06);
  const legCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.78, -0.2],
    [0.78, -0.2],
    [-0.78, 0.2],
    [0.78, 0.2],
  ];
  for (const [lx, lz] of legCoords) {
    const leg = new THREE.Mesh(legGeo, SHARED_MATERIALS.royalGold);
    leg.position.set(lx, 0.14, lz);
    group.add(leg);
  }

  for (const sx of [-0.84, 0.84]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.46), SHARED_MATERIALS.royalGold);
    arm.position.set(sx, 0.4, -0.02);
    group.add(arm);
  }

  group.add(seat, backrest, trim);
  return enableShadows(group);
}

/**
 * @brief Creates a Zen bamboo arm-chair with green cushion.
 * @return Procedural Zen bamboo chair THREE.Group.
 */
export function createZenBambooChairModel(): THREE.Group {
  return buildChairVariant({
    seatMat: SHARED_MATERIALS.leafGreen,
    backMat: SHARED_MATERIALS.woodLight,
    legMat: SHARED_MATERIALS.woodLight,
    armrests: true,
  });
}

/**
 * @brief Creates a festival lantern chair with a glowing paper lantern.
 * @return Procedural lantern chair THREE.Group.
 */
export function createFestivalLanternChairModel(): THREE.Group {
  const group = buildChairVariant({
    seatMat: SHARED_MATERIALS.velvetRed,
    backMat: SHARED_MATERIALS.royalGold,
    legMat: SHARED_MATERIALS.woodDark,
    armrests: true,
  });
  group.name = 'chair_festival_lantern';

  const lanternPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.26, 8),
    SHARED_MATERIALS.royalGold,
  );
  lanternPost.position.set(0.22, 0.78, -0.18);

  const lanternGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 8, 8),
    SHARED_MATERIALS.lampShade,
  );
  lanternGlow.position.set(0.22, 0.92, -0.18);

  group.add(lanternPost, lanternGlow);
  return enableShadows(group);
}

// ---------------- STOVES ----------------

/**
 * @brief Internal options for procedural cooking stove builder.
 */
export interface StoveVariantOptions {
  bodyMat: THREE.Material;
  topMat: THREE.Material;
  burnerMat: THREE.Material;
  potMat: THREE.Material;
  hood?: boolean;
  goldTrim?: boolean;
}

/**
 * @brief Core helper to build parametric kitchen cooking stoves.
 * @param options Materials and fixture options.
 * @return Procedural stove THREE.Group.
 */
export function buildStoveVariant({
  bodyMat,
  topMat,
  burnerMat,
  potMat,
  hood = false,
  goldTrim = false,
}: StoveVariantOptions): THREE.Group {
  const group = new THREE.Group();
  group.name = 'stove';

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.62, 0.8), bodyMat);
  body.position.y = 0.31;

  const top = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.05, 0.82), topMat);
  top.position.y = 0.63;

  const backSplash = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.35, 0.08), bodyMat);
  backSplash.position.set(0, 0.8, -0.37);

  group.add(body, top, backSplash);

  if (goldTrim) {
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.05, 0.84),
      SHARED_MATERIALS.royalGold,
    );
    trim.position.y = 0.58;
    group.add(trim);
  }

  for (const bx of [-0.2, 0.2]) {
    const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 12), burnerMat);
    burner.position.set(bx, 0.665, 0.05);
    group.add(burner);
  }

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.18, 12), potMat);
  pot.position.set(-0.2, 0.76, 0.05);

  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.03, 12),
    SHARED_MATERIALS.steel,
  );
  lid.position.set(-0.2, 0.86, 0.05);
  group.add(pot, lid);

  if (hood) {
    const pot2 = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.15, 12), potMat);
    pot2.position.set(0.2, 0.74, 0.05);

    const hoodTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.12, 0.55),
      goldTrim ? SHARED_MATERIALS.royalGold : SHARED_MATERIALS.steel,
    );
    hoodTop.position.set(0, 1.32, -0.1);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.35, 0.2), bodyMat);
    chimney.position.set(0, 1.12, -0.28);
    group.add(pot2, hoodTop, chimney);
  }

  const steamPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), SHARED_MATERIALS.steam);
    puff.position.set(-0.2 + (i - 1) * 0.05, 0.95 + i * 0.12, 0.05);
    puff.visible = false;
    group.add(puff);
    steamPuffs.push(puff);
  }
  group.userData.steamPuffs = steamPuffs;

  return enableShadows(group);
}

/**
 * @brief Creates a standard stainless steel kitchen stove.
 * @return Procedural stove THREE.Group.
 */
export function createStoveModel(): THREE.Group {
  return buildStoveVariant({
    bodyMat: SHARED_MATERIALS.steel,
    topMat: SHARED_MATERIALS.darkMetal,
    burnerMat: SHARED_MATERIALS.flame,
    potMat: SHARED_MATERIALS.darkMetal,
  });
}

/**
 * @brief Creates a modern induction twin stove with exhaust hood.
 * @return Procedural twin stove THREE.Group.
 */
export function createTwinStoveModel(): THREE.Group {
  return buildStoveVariant({
    bodyMat: SHARED_MATERIALS.darkMetal,
    topMat: SHARED_MATERIALS.glassBlack,
    burnerMat: SHARED_MATERIALS.inductionBlue,
    potMat: SHARED_MATERIALS.copper,
    hood: true,
  });
}

/**
 * @brief Creates an executive master chef stove with gold trim.
 * @return Procedural master stove THREE.Group.
 */
export function createMasterStoveModel(): THREE.Group {
  return buildStoveVariant({
    bodyMat: SHARED_MATERIALS.glassBlack,
    topMat: SHARED_MATERIALS.darkMetal,
    burnerMat: SHARED_MATERIALS.flame,
    potMat: SHARED_MATERIALS.royalGold,
    hood: true,
    goldTrim: true,
  });
}

/**
 * @brief Creates a futuristic molecular gastronomy stove with cyan glowing core.
 * @return Procedural molecular stove THREE.Group.
 */
export function createMolecularStoveModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'stove_molecular';

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 0.72), SHARED_MATERIALS.glassBlack);
  body.position.y = 0.36;

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.05, 0.76), SHARED_MATERIALS.royalGold);
  trim.position.y = 0.73;

  const coreGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14),
    SHARED_MATERIALS.crystalCyan,
  );
  coreGlow.position.set(-0.18, 0.77, 0);

  const ringRight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14),
    SHARED_MATERIALS.inductionBlue,
  );
  ringRight.position.set(0.18, 0.77, 0);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    SHARED_MATERIALS.crystalCyan,
  );
  dome.position.set(-0.18, 0.79, 0);

  const puff1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), SHARED_MATERIALS.steam);
  puff1.position.set(-0.18, 1.0, 0);
  puff1.visible = false;

  const puff2 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), SHARED_MATERIALS.steam);
  puff2.position.set(0.18, 1.02, 0);
  puff2.visible = false;

  group.add(body, trim, coreGlow, ringRight, dome, puff1, puff2);
  group.userData.steamPuffs = [puff1, puff2];

  return enableShadows(group);
}

// ---------------- COUNTERS ----------------

/**
 * @brief Internal options for procedural counter builder.
 */
export interface CounterVariantOptions {
  baseMat: THREE.Material;
  topMat: THREE.Material;
  trimMat: THREE.Material;
  slotCount?: number;
  warmerBar?: boolean;
}

/**
 * @brief Core helper to build parametric food serving and warming counters.
 * @param options Material and slot configuration options.
 * @return Procedural counter THREE.Group.
 */
export function buildCounterVariant({
  baseMat,
  topMat,
  trimMat,
  slotCount = 2,
  warmerBar = false,
}: CounterVariantOptions): THREE.Group {
  const group = new THREE.Group();
  group.name = 'counter';

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 0.72), baseMat);
  base.position.y = 0.31;

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.07, 0.78), topMat);
  counterTop.position.y = 0.65;

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, 0.04), trimMat);
  trim.position.set(0, 0.73, -0.34);

  group.add(base, counterTop, trim);

  if (warmerBar) {
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), trimMat);
    postL.position.set(-0.4, 0.88, -0.26);

    const postR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), trimMat);
    postR.position.set(0.4, 0.88, -0.26);

    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.05, 0.12),
      slotCount >= 4 ? SHARED_MATERIALS.crystalCyan : SHARED_MATERIALS.warmerGlow,
    );
    bar.position.set(0, 1.1, -0.14);
    group.add(postL, postR, bar);
  }

  const slotPositions: ReadonlyArray<readonly [number, number]> =
    slotCount === 4
      ? [
          [-0.24, -0.12],
          [0.24, -0.12],
          [-0.24, 0.16],
          [0.24, 0.16],
        ]
      : slotCount === 3
        ? [
            [-0.27, 0.05],
            [0, 0.05],
            [0.27, 0.05],
          ]
        : [
            [-0.22, 0.04],
            [0.22, 0.04],
          ];

  const dishSlots: THREE.Group[] = [];
  for (const [sx, sz] of slotPositions) {
    const slotDish = createDishMesh();
    slotDish.position.set(sx, 0.69, sz);
    slotDish.visible = false;
    group.add(slotDish);
    dishSlots.push(slotDish);
  }
  group.userData.dishSlots = dishSlots;

  return enableShadows(group);
}

/**
 * @brief Creates a 2-slot wooden food preparation counter.
 * @return Procedural counter THREE.Group.
 */
export function createCounterModel(): THREE.Group {
  return buildCounterVariant({
    baseMat: SHARED_MATERIALS.woodDark,
    topMat: SHARED_MATERIALS.marble,
    trimMat: SHARED_MATERIALS.brass,
    slotCount: 2,
  });
}

/**
 * @brief Creates a 3-slot heated food warmer counter.
 * @return Procedural warmer counter THREE.Group.
 */
export function createWarmerCounterModel(): THREE.Group {
  return buildCounterVariant({
    baseMat: SHARED_MATERIALS.clothWine,
    topMat: SHARED_MATERIALS.marble,
    trimMat: SHARED_MATERIALS.brass,
    slotCount: 3,
    warmerBar: true,
  });
}

/**
 * @brief Creates a 4-slot crystal luxury counter with royal gold trim.
 * @return Procedural crystal counter THREE.Group.
 */
export function createCrystalCounterModel(): THREE.Group {
  return buildCounterVariant({
    baseMat: SHARED_MATERIALS.marble,
    topMat: SHARED_MATERIALS.crystalCyan,
    trimMat: SHARED_MATERIALS.royalGold,
    slotCount: 4,
    warmerBar: true,
  });
}

// ---------------- FRIDGES ----------------

/**
 * @brief Creates a standard stainless steel kitchen refrigerator.
 * @return Procedural fridge THREE.Group.
 */
export function createFridgeMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'fridge';

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.32, 0.62), SHARED_MATERIALS.steel);
  body.position.y = 0.66;

  const doorLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.69, 0.03, 0.63),
    SHARED_MATERIALS.darkMetal,
  );
  doorLine.position.y = 0.88;

  const handleTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.24, 0.06),
    SHARED_MATERIALS.darkMetal,
  );
  handleTop.position.set(0.24, 1.08, 0.32);

  const handleBot = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.22, 0.06),
    SHARED_MATERIALS.darkMetal,
  );
  handleBot.position.set(0.24, 0.66, 0.32);

  const frostBadge = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.06, 0.03),
    SHARED_MATERIALS.crystalCyan,
  );
  frostBadge.position.set(-0.18, 1.2, 0.32);

  group.add(body, doorLine, handleTop, handleBot, frostBadge);
  return enableShadows(group);
}

/**
 * @brief Creates a professional transparent double-door display fridge.
 * @return Procedural pro fridge THREE.Group.
 */
export function createFridgeProMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'fridge_pro';

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.42, 0.64), SHARED_MATERIALS.darkMetal);
  frame.position.y = 0.71;

  const leftGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 1.12, 0.04),
    SHARED_MATERIALS.waterBlue,
  );
  leftGlass.position.set(-0.18, 0.74, 0.31);

  const rightGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 1.12, 0.04),
    SHARED_MATERIALS.waterBlue,
  );
  rightGlass.position.set(0.18, 0.74, 0.31);

  const topSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.14, 0.06),
    SHARED_MATERIALS.crystalCyan,
  );
  topSign.position.set(0, 1.35, 0.31);

  const divider = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.2, 0.06), SHARED_MATERIALS.steel);
  divider.position.set(0, 0.74, 0.32);

  group.add(frame, leftGlass, rightGlass, topSign, divider);
  return enableShadows(group);
}

/**
 * @brief Creates a heavy industrial storage fridge with gold latches.
 * @return Procedural industrial fridge THREE.Group.
 */
export function createFridgeIndustrialMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'fridge_industrial';

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.52, 0.7), SHARED_MATERIALS.glassBlack);
  base.position.y = 0.76;

  const goldTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.08, 0.72),
    SHARED_MATERIALS.royalGold,
  );
  goldTrim.position.y = 1.48;

  const frostPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 1.16, 0.05),
    SHARED_MATERIALS.crystalCyan,
  );
  frostPanel.position.set(0, 0.78, 0.34);

  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.08), SHARED_MATERIALS.royalGold);
  latch.position.set(0.28, 0.8, 0.37);

  group.add(base, goldTrim, frostPanel, latch);
  return enableShadows(group);
}

/**
 * @brief Creates a futuristic cryo-refrigeration unit with energy core.
 * @return Procedural cryo fridge THREE.Group.
 */
export function createCryoFridgeMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'fridge_cryo';

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.44, 0.66), SHARED_MATERIALS.steel);
  body.position.y = 0.72;

  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 1.24, 0.05),
    SHARED_MATERIALS.crystalCyan,
  );
  glass.position.set(0, 0.74, 0.33);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.7), SHARED_MATERIALS.royalGold);
  crown.position.y = 1.46;

  const core = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.9, 0.08),
    SHARED_MATERIALS.inductionBlue,
  );
  core.position.set(0, 0.76, 0.35);

  group.add(body, glass, crown, core);
  return enableShadows(group);
}

// ---------------- DRINK BARS ----------------

/**
 * @brief Creates a beverage bar equipped with blender and shaker.
 * @return Procedural drink bar THREE.Group.
 */
export function createDrinkBarMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'drink_bar';

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 0.62), SHARED_MATERIALS.woodLight);
  base.position.y = 0.36;

  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.08, 0.66),
    SHARED_MATERIALS.marble,
  );
  counterTop.position.y = 0.74;

  const shaker = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.05, 0.22, 10),
    SHARED_MATERIALS.steel,
  );
  shaker.position.set(-0.2, 0.89, 0.05);

  const blender = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.07, 0.28, 12),
    SHARED_MATERIALS.waterBlue,
  );
  blender.position.set(0.16, 0.92, -0.05);

  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), SHARED_MATERIALS.steam);
  puff.position.set(0.16, 1.12, -0.05);
  puff.visible = false;

  group.add(base, counterTop, shaker, blender, puff);
  group.userData.steamPuffs = [puff];
  return enableShadows(group);
}

/**
 * @brief Creates an espresso coffee & matcha bar.
 * @return Procedural cafe drink bar THREE.Group.
 */
export function createDrinkBarCafeMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'drink_bar_cafe';

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.74, 0.64), SHARED_MATERIALS.woodDark);
  base.position.y = 0.37;

  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.08, 0.68),
    SHARED_MATERIALS.copper,
  );
  counterTop.position.y = 0.75;

  const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.26), SHARED_MATERIALS.steel);
  espresso.position.set(-0.16, 0.94, -0.06);

  const matchaJar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.08, 0.22, 10),
    SHARED_MATERIALS.leafGreen,
  );
  matchaJar.position.set(0.22, 0.9, 0.08);

  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), SHARED_MATERIALS.steam);
  puff.position.set(-0.16, 1.16, -0.06);
  puff.visible = false;

  group.add(base, counterTop, espresso, matchaJar, puff);
  group.userData.steamPuffs = [puff];
  return enableShadows(group);
}

/**
 * @brief Creates a mixology cocktail bar with glassware and spirits.
 * @return Procedural mixology bar THREE.Group.
 */
export function createDrinkBarMixologyMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'drink_bar_mixology';

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.76, 0.66), SHARED_MATERIALS.glassBlack);
  base.position.y = 0.38;

  const topTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.08, 0.7),
    SHARED_MATERIALS.royalGold,
  );
  topTrim.position.y = 0.76;

  const bottleRed = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, 0.32, 10),
    SHARED_MATERIALS.velvetRed,
  );
  bottleRed.position.set(-0.22, 0.96, -0.1);

  const bottleCyan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, 0.3, 10),
    SHARED_MATERIALS.crystalCyan,
  );
  bottleCyan.position.set(0.0, 0.95, -0.1);

  const cocktailGlass = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.16, 12),
    SHARED_MATERIALS.waterBlue,
  );
  cocktailGlass.position.set(0.22, 0.92, 0.1);
  cocktailGlass.rotation.x = Math.PI;

  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), SHARED_MATERIALS.steam);
  puff.position.set(0.22, 1.1, 0.1);
  puff.visible = false;

  group.add(base, topTrim, bottleRed, bottleCyan, cocktailGlass, puff);
  group.userData.steamPuffs = [puff];
  return enableShadows(group);
}

/**
 * @brief Creates a romantic moonlight cocktail bar with arch and crescent ornament.
 * @return Procedural moonlight bar THREE.Group.
 */
export function createMoonlightDrinkBarMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'drink_bar_moonlight';

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.76, 0.66), SHARED_MATERIALS.glassBlack);
  base.position.y = 0.38;

  const topTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.08, 0.7),
    SHARED_MATERIALS.royalGold,
  );
  topTrim.position.y = 0.76;

  const archLeft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8),
    SHARED_MATERIALS.royalGold,
  );
  archLeft.position.set(-0.34, 1.04, -0.22);

  const archRight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8),
    SHARED_MATERIALS.royalGold,
  );
  archRight.position.set(0.34, 1.04, -0.22);

  const crescent = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.08, 0.08),
    SHARED_MATERIALS.crystalCyan,
  );
  crescent.position.set(0, 1.32, -0.22);

  const shaker = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.05, 0.24, 10),
    SHARED_MATERIALS.crystalCyan,
  );
  shaker.position.set(0, 0.92, 0.06);

  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), SHARED_MATERIALS.steam);
  puff.position.set(0, 1.12, 0.06);
  puff.visible = false;

  group.add(base, topTrim, archLeft, archRight, crescent, shaker, puff);
  group.userData.steamPuffs = [puff];
  return enableShadows(group);
}

// ---------------- DECOR & WONDERS ----------------

/**
 * @brief Creates a potted indoor plant with terracotta pot and tiered green foliage.
 * @return Procedural plant THREE.Group.
 */
export function createPlantModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'decor_plant';

  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.16, 0.28, 10),
    SHARED_MATERIALS.potClay,
  );
  pot.position.y = 0.14;

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.07, 0.35, 8),
    SHARED_MATERIALS.woodDark,
  );
  trunk.position.y = 0.4;

  const leaf1 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.42, 7), SHARED_MATERIALS.leafGreen);
  leaf1.position.y = 0.62;

  const leaf2 = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.36, 7), SHARED_MATERIALS.leafLight);
  leaf2.position.y = 0.85;

  group.add(pot, trunk, leaf1, leaf2);
  return enableShadows(group);
}

/**
 * @brief Creates a freestanding vintage brass floor lamp with glowing lampshade.
 * @return Procedural lamp THREE.Group.
 */
export function createLampModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'decor_lamp';

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.2, 0.06, 12),
    SHARED_MATERIALS.brass,
  );
  base.position.y = 0.03;

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.045, 1.05, 8),
    SHARED_MATERIALS.brass,
  );
  pole.position.y = 0.55;

  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.24, 0.26, 10),
    SHARED_MATERIALS.lampShade,
  );
  shade.position.y = 1.12;

  group.add(base, pole, shade);
  return enableShadows(group);
}

/**
 * @brief Creates an ornamental blooming sakura bonsai in a wooden planter.
 * @return Procedural sakura tree THREE.Group.
 */
export function createSakuraTreeModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'decor_sakura_tree';

  const planter = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.24, 0.56),
    SHARED_MATERIALS.woodDark,
  );
  planter.position.y = 0.12;

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.09, 0.65, 8),
    SHARED_MATERIALS.woodDark,
  );
  trunk.position.y = 0.52;

  const crown1 = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.34, 0),
    SHARED_MATERIALS.sakuraPink,
  );
  crown1.position.set(0, 0.96, 0);

  const crown2 = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.24, 0),
    SHARED_MATERIALS.sakuraLight,
  );
  crown2.position.set(0.18, 1.12, 0.1);

  group.add(planter, trunk, crown1, crown2);
  return enableShadows(group);
}

/**
 * @brief Creates a multi-tiered marble courtyard water fountain.
 * @return Procedural fountain THREE.Group.
 */
export function createFountainModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'decor_fountain';

  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.42, 0.22, 16),
    SHARED_MATERIALS.marble,
  );
  basin.position.y = 0.11;

  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.37, 0.37, 0.04, 16),
    SHARED_MATERIALS.waterBlue,
  );
  water.position.y = 0.21;

  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.13, 0.52, 12),
    SHARED_MATERIALS.marble,
  );
  pillar.position.y = 0.44;

  const topBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.12, 0.12, 14),
    SHARED_MATERIALS.marble,
  );
  topBowl.position.y = 0.7;

  const spout = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.08, 0.3, 10),
    SHARED_MATERIALS.crystalCyan,
  );
  spout.position.y = 0.88;

  group.add(basin, water, pillar, topBowl, spout);
  return enableShadows(group);
}

/**
 * @brief Creates a golden master chef monument statue on an obsidian pedestal.
 * @return Procedural golden statue THREE.Group.
 */
export function createGoldenStatueModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'decor_golden_statue';

  const pedestal = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.32, 0.62),
    SHARED_MATERIALS.glassBlack,
  );
  pedestal.position.y = 0.16;

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.66), SHARED_MATERIALS.royalGold);
  trim.position.y = 0.33;

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.48, 10),
    SHARED_MATERIALS.royalGold,
  );
  body.position.y = 0.6;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), SHARED_MATERIALS.royalGold);
  head.position.y = 0.94;

  const hat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.11, 0.18, 10),
    SHARED_MATERIALS.royalGold,
  );
  hat.position.y = 1.12;

  group.add(pedestal, trim, body, head, hat);
  return enableShadows(group);
}

/**
 * @brief Creates an auspicious festival dragon pillar monument with flaming braziers.
 * @return Procedural dragon statue THREE.Group.
 */
export function createDragonFestivalStatueModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'decor_dragon_festival';

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.24, 1.78), SHARED_MATERIALS.marble);
  plinth.position.y = 0.12;

  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.06, 1.84), SHARED_MATERIALS.royalGold);
  trim.position.y = 0.26;

  const stage = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.22, 1.24), SHARED_MATERIALS.velvetRed);
  stage.position.y = 0.4;

  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.28, 0.78, 12),
    SHARED_MATERIALS.crystalCyan,
  );
  spire.position.y = 0.9;

  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), SHARED_MATERIALS.royalGold);
  crown.position.y = 1.36;

  const pillarCoords: ReadonlyArray<readonly [number, number]> = [
    [-0.64, -0.64],
    [0.64, -0.64],
    [-0.64, 0.64],
    [0.64, 0.64],
  ];
  for (const [px, pz] of pillarCoords) {
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.07, 0.68, 8),
      SHARED_MATERIALS.royalGold,
    );
    pillar.position.set(px, 0.62, pz);

    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), SHARED_MATERIALS.flame);
    orb.position.set(px, 1.0, pz);
    group.add(pillar, orb);
  }

  group.add(plinth, trim, stage, spire, crown);
  return enableShadows(group);
}

// ---------------- CHARACTERS ----------------

/**
 * @brief Valid character job roles in AveroVerse.
 */
export type CharacterRole = 'chef' | 'waiter' | 'customer' | 'farmer' | 'gardener';

/**
 * @brief Character rarity tier determining visual prestige effects.
 */
export type CharacterRarity = 'N' | 'R' | 'SR' | 'SSR';

/**
 * @brief Configuration parameters for procedural character builder.
 */
export interface CharacterOptions {
  role?: CharacterRole;
  colorHex?: number;
  rarity?: CharacterRarity;
}

/**
 * @brief Constructs a stylized voxel/low-poly character mesh.
 * @details Builds articulated limbs, head, and role-specific accessories such as
 * chef toque, waiter tray with dish, or farmer straw hat and dungarees.
 * @param options Role, outfit color, and rarity aura settings.
 * @return Procedural character THREE.Group.
 */
export function createCharacterModel({
  role = 'customer',
  colorHex,
  rarity = 'N',
}: CharacterOptions = {}): THREE.Group {
  const group = new THREE.Group();
  group.name = `character_${role}`;

  const shirtColor =
    role === 'chef'
      ? 0xffffff
      : role === 'waiter'
        ? 0x2c4268
        : role === 'farmer' || role === 'gardener'
          ? 0x2a5298 // Denim blue dungarees
          : (colorHex ?? 0x4ea8de);

  const pantsColor =
    role === 'chef'
      ? 0x2e323d
      : role === 'farmer' || role === 'gardener'
        ? 0x5a4230 // Work boots/trousers
        : 0x222630;

  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.11), pantsMat);
  leftLeg.position.set(-0.07, 0.12, 0);

  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.11), pantsMat);
  rightLeg.position.set(0.07, 0.12, 0);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.18), shirtMat);
  torso.position.y = 0.4;

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), SHARED_MATERIALS.skin);
  head.position.y = 0.7;

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.08), shirtMat);
  leftArm.position.set(-0.19, 0.39, 0);

  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.08), shirtMat);
  rightArm.position.set(0.19, 0.39, 0);

  group.add(leftLeg, rightLeg, torso, head, leftArm, rightArm);
  group.userData.parts = { leftLeg, rightLeg, torso, head, leftArm, rightArm };

  if (role === 'chef') {
    const hatBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.1, 10),
      SHARED_MATERIALS.clothWhite,
    );
    hatBase.position.y = 0.86;

    const hatPuff = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 8),
      SHARED_MATERIALS.clothWhite,
    );
    hatPuff.position.y = 0.96;
    group.add(hatBase, hatPuff);
  } else if (role === 'waiter') {
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.22, 0.03),
      SHARED_MATERIALS.clothWhite,
    );
    apron.position.set(0, 0.3, 0.1);

    const tray = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.14, 0.02, 12),
      SHARED_MATERIALS.steel,
    );
    tray.position.set(0.18, 0.45, 0.2);

    const carriedDish = createDishMesh();
    carriedDish.position.set(0.18, 0.46, 0.2);
    carriedDish.visible = true;

    group.add(apron, tray, carriedDish);
    group.userData.carriedDish = carriedDish;
  } else if (role === 'farmer' || role === 'gardener') {
    // Farmer straw hat with round brim and cone crown
    const hatBrim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.02, 12),
      SHARED_MATERIALS.strawHatYellow,
    );
    hatBrim.position.y = 0.84;

    const hatCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.15, 0.1, 10),
      SHARED_MATERIALS.strawHatYellow,
    );
    hatCrown.position.y = 0.9;
    group.add(hatBrim, hatCrown);

    // Farming tool (hoe/rake) in hand
    const toolHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.65, 6),
      SHARED_MATERIALS.woodDark,
    );
    toolHandle.position.set(0.22, 0.35, 0.12);
    toolHandle.rotation.x = 0.2;

    const toolHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.05, 0.02),
      SHARED_MATERIALS.ironTool,
    );
    toolHead.position.set(0.22, 0.67, 0.18);
    group.add(toolHandle, toolHead);
  } else {
    // Default customer with styled hair
    const hairColors = [0x3b2a20, 0xd49b4b, 0x1d1e24, 0x8f432b];
    const hairColor = hairColors[Math.floor(Math.random() * hairColors.length)];
    const hair = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.09, 0.25),
      new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.85 }),
    );
    hair.position.y = 0.14;
    head.add(hair);
  }

  if (rarity === 'SR' || rarity === 'SSR') {
    const auraColor = rarity === 'SSR' ? 0xf59e0b : 0xa855f7;
    const auraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.34, 24),
      new THREE.MeshBasicMaterial({
        color: auraColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      }),
    );
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.015;
    group.add(auraRing);
  }

  return enableShadows(group);
}

// ---------------- EXTENDED AGRICULTURAL & CROP MODELS ----------------

/**
 * @brief Supported agricultural crop varieties in AveroVerse.
 */
export type CropType = 'carrot' | 'tomato' | 'wheat' | 'pumpkin' | 'berry';

/**
 * @brief Biological growth stage of a crop.
 */
export type CropStage = 'seed' | 'sprout' | 'mature';

/**
 * @brief Constructs procedural crop geometry corresponding to its variety and growth stage.
 * @param type The crop species.
 * @param stage Current vegetative phase (seed, sprout, or mature fruit).
 * @return Procedural crop THREE.Group.
 */
export function createCropMesh(
  type: CropType = 'carrot',
  stage: CropStage = 'mature',
): THREE.Group {
  const group = new THREE.Group();
  group.name = `crop_${type}_${stage}`;

  if (stage === 'seed') {
    // Tiny sprout mound with dual young cotyledon leaves
    const soilMound = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.16, 0.04, 8),
      SHARED_MATERIALS.soilWet,
    );
    soilMound.position.y = 0.02;

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.02, 0.08, 6),
      SHARED_MATERIALS.sproutGreen,
    );
    stem.position.y = 0.07;

    const leafL = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.01, 0.03),
      SHARED_MATERIALS.sproutGreen,
    );
    leafL.position.set(-0.025, 0.11, 0);
    leafL.rotation.z = -0.4;

    const leafR = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.01, 0.03),
      SHARED_MATERIALS.sproutGreen,
    );
    leafR.position.set(0.025, 0.11, 0);
    leafR.rotation.z = 0.4;

    group.add(soilMound, stem, leafL, leafR);
    return enableShadows(group);
  }

  if (stage === 'sprout') {
    // Mid-stage vegetative growth: taller stem with 4 leafy branches
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.035, 0.26, 6),
      SHARED_MATERIALS.stemGreen,
    );
    stem.position.y = 0.13;

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const leaf = new THREE.Mesh(
        new THREE.ConeGeometry(0.06, 0.14, 5),
        SHARED_MATERIALS.leafLight,
      );
      leaf.position.set(Math.cos(angle) * 0.07, 0.18 + i * 0.02, Math.sin(angle) * 0.07);
      leaf.rotation.x = Math.sin(angle) * 0.5;
      leaf.rotation.z = -Math.cos(angle) * 0.5;
      group.add(leaf);
    }

    group.add(stem);
    return enableShadows(group);
  }

  // --- MATURE STAGE PER CROP VARIETY ---
  if (type === 'carrot') {
    // 3 bright orange carrot tops protruding from the fertile soil with feathery green fronds
    const carrotCoords: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [-0.14, -0.09],
      [0.14, 0.09],
    ];
    for (const [cx, cz] of carrotCoords) {
      const root = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.16, 7),
        SHARED_MATERIALS.carrotOrange,
      );
      root.position.set(cx, 0.06, cz);
      root.rotation.x = Math.PI; // point down into ground

      const frond1 = new THREE.Mesh(
        new THREE.ConeGeometry(0.06, 0.22, 6),
        SHARED_MATERIALS.leafGreen,
      );
      frond1.position.set(cx, 0.18, cz);

      const frond2 = new THREE.Mesh(
        new THREE.ConeGeometry(0.04, 0.16, 6),
        SHARED_MATERIALS.leafLight,
      );
      frond2.position.set(cx + 0.02, 0.16, cz - 0.02);
      frond2.rotation.z = 0.25;

      group.add(root, frond1, frond2);
    }
  } else if (type === 'tomato') {
    // Wooden stake trellis support with bushy tomato vines and red round fruit
    const stake = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.65, 0.03),
      SHARED_MATERIALS.woodDark,
    );
    stake.position.y = 0.32;

    const foliage = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24, 0),
      SHARED_MATERIALS.leafGreen,
    );
    foliage.position.y = 0.36;

    const foliageTop = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.18, 0),
      SHARED_MATERIALS.leafLight,
    );
    foliageTop.position.set(0.04, 0.48, 0.02);

    group.add(stake, foliage, foliageTop);

    // Hanging ripe red tomatoes
    const tomatoGeo = new THREE.SphereGeometry(0.065, 8, 8);
    const tomatoCoords: ReadonlyArray<readonly [number, number, number]> = [
      [-0.15, 0.28, 0.12],
      [0.16, 0.32, 0.1],
      [-0.08, 0.42, -0.14],
      [0.12, 0.22, -0.12],
    ];
    for (const [tx, ty, tz] of tomatoCoords) {
      const tomato = new THREE.Mesh(tomatoGeo, SHARED_MATERIALS.tomatoRed);
      tomato.position.set(tx, ty, tz);

      const calyx = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.01, 5),
        SHARED_MATERIALS.stemGreen,
      );
      calyx.position.set(tx, ty + 0.06, tz);
      group.add(tomato, calyx);
    }
  } else if (type === 'wheat') {
    // Clustered golden wheat stalks with heavy drooping grains
    for (let i = 0; i < 9; i++) {
      const ox = ((i % 3) - 1) * 0.12 + (Math.random() - 0.5) * 0.04;
      const oz = (Math.floor(i / 3) - 1) * 0.12 + (Math.random() - 0.5) * 0.04;
      const height = 0.45 + (i % 3) * 0.05;

      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.018, height, 5),
        SHARED_MATERIALS.wheatGold,
      );
      stem.position.set(ox, height / 2, oz);

      const grainEar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.02, 0.16, 6),
        SHARED_MATERIALS.wheatGold,
      );
      grainEar.position.set(ox, height + 0.06, oz);
      grainEar.rotation.z = (Math.random() - 0.5) * 0.3;

      group.add(stem, grainEar);
    }
  } else if (type === 'pumpkin') {
    // Large ribbed orange pumpkin with coiled green vine
    const pumpkin = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      SHARED_MATERIALS.pumpkinOrange,
    );
    pumpkin.scale.set(1.15, 0.8, 1.15);
    pumpkin.position.y = 0.18;

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.04, 0.12, 6),
      SHARED_MATERIALS.stemGreen,
    );
    stem.position.set(0.02, 0.38, 0);
    stem.rotation.z = -0.3;

    // Vine leaves around the pumpkin base
    const leaf1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.02, 0.16),
      SHARED_MATERIALS.leafGreen,
    );
    leaf1.position.set(-0.25, 0.05, 0.15);
    leaf1.rotation.y = 0.4;

    const leaf2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.02, 0.14),
      SHARED_MATERIALS.leafLight,
    );
    leaf2.position.set(0.28, 0.04, -0.18);
    leaf2.rotation.y = -0.6;

    group.add(pumpkin, stem, leaf1, leaf2);
  } else if (type === 'berry') {
    // Dense berry bush laden with ripe purple berries
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.28, 0),
      SHARED_MATERIALS.leafGreen,
    );
    bush.position.y = 0.28;

    group.add(bush);

    const berryGeo = new THREE.SphereGeometry(0.04, 6, 6);
    const berryCoords: ReadonlyArray<readonly [number, number, number]> = [
      [0.2, 0.28, 0.12],
      [-0.18, 0.32, 0.15],
      [0.08, 0.44, 0.16],
      [-0.12, 0.24, -0.2],
      [0.16, 0.35, -0.15],
    ];
    for (const [bx, by, bz] of berryCoords) {
      const berry = new THREE.Mesh(berryGeo, SHARED_MATERIALS.berryPurple);
      berry.position.set(bx, by, bz);
      group.add(berry);
    }
  }

  return enableShadows(group);
}

// ---------------- FARM ENVIRONMENT & DECOR ----------------

/**
 * @brief Constructs a wooden harvest storage crate filled with farm produce.
 * @param content Type of produce loaded inside the crate.
 * @return Procedural crate THREE.Group.
 */
export function createCrateModel(
  content: 'carrots' | 'tomatoes' | 'wheat' | 'pumpkins' | 'empty' = 'carrots',
): THREE.Group {
  const group = new THREE.Group();
  group.name = `crate_${content}`;

  // Slatted wooden container
  const bottom = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.04, 0.48),
    SHARED_MATERIALS.woodLight,
  );
  bottom.position.y = 0.02;

  const wallFront = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.34, 0.04),
    SHARED_MATERIALS.woodDark,
  );
  wallFront.position.set(0, 0.19, 0.22);

  const wallBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.34, 0.04),
    SHARED_MATERIALS.woodDark,
  );
  wallBack.position.set(0, 0.19, -0.22);

  const wallLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.34, 0.44),
    SHARED_MATERIALS.woodDark,
  );
  wallLeft.position.set(-0.32, 0.19, 0);

  const wallRight = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.34, 0.44),
    SHARED_MATERIALS.woodDark,
  );
  wallRight.position.set(0.32, 0.19, 0);

  group.add(bottom, wallFront, wallBack, wallLeft, wallRight);

  // Fill contents
  if (content === 'carrots') {
    const carrotGeo = new THREE.ConeGeometry(0.035, 0.18, 6);
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Mesh(carrotGeo, SHARED_MATERIALS.carrotOrange);
      c.position.set(((i % 4) - 1.5) * 0.13, 0.26, (Math.floor(i / 4) - 0.5) * 0.16);
      c.rotation.z = (Math.random() - 0.5) * 0.4;
      group.add(c);
    }
  } else if (content === 'tomatoes') {
    const tomatoGeo = new THREE.SphereGeometry(0.065, 8, 8);
    for (let i = 0; i < 8; i++) {
      const t = new THREE.Mesh(tomatoGeo, SHARED_MATERIALS.tomatoRed);
      t.position.set(((i % 4) - 1.5) * 0.13, 0.28, (Math.floor(i / 4) - 0.5) * 0.16);
      group.add(t);
    }
  } else if (content === 'wheat') {
    const strawBed = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.18, 0.4),
      SHARED_MATERIALS.wheatGold,
    );
    strawBed.position.y = 0.26;
    group.add(strawBed);
  } else if (content === 'pumpkins') {
    const p1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      SHARED_MATERIALS.pumpkinOrange,
    );
    p1.scale.set(1.1, 0.8, 1.1);
    p1.position.set(-0.14, 0.25, 0);

    const p2 = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 8),
      SHARED_MATERIALS.pumpkinOrange,
    );
    p2.scale.set(1.1, 0.8, 1.1);
    p2.position.set(0.14, 0.25, 0);
    group.add(p1, p2);
  }

  return enableShadows(group);
}

/**
 * @brief Constructs a traditional rustic wooden barrel with steel binding hoops.
 * @return Procedural barrel THREE.Group.
 */
export function createBarrelModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'barrel';

  // Bulging barrel profile using cylinder
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.22, 0.65, 12),
    SHARED_MATERIALS.woodDark,
  );
  body.position.y = 0.325;

  // Metal reinforcement hoops
  const hoopGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.03, 12);
  const hoopTop = new THREE.Mesh(hoopGeo, SHARED_MATERIALS.darkMetal);
  hoopTop.position.y = 0.52;

  const hoopMid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.03, 12),
    SHARED_MATERIALS.darkMetal,
  );
  hoopMid.position.y = 0.33;

  const hoopBot = new THREE.Mesh(hoopGeo, SHARED_MATERIALS.darkMetal);
  hoopBot.position.y = 0.14;

  group.add(body, hoopTop, hoopMid, hoopBot);
  return enableShadows(group);
}

/**
 * @brief Constructs an agricultural water well with stone curb, canopy roof, and bucket.
 * @return Procedural water well THREE.Group.
 */
export function createWaterWellModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'water_well';

  // Circular stone masonry base
  const stoneWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.72, 0.58, 14),
    SHARED_MATERIALS.stoneMasonry,
  );
  stoneWall.position.y = 0.29;

  // Interior water plane
  const waterSurface = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 0.02, 12),
    SHARED_MATERIALS.waterBlue,
  );
  waterSurface.position.y = 0.42;

  // Dual timber support pillars
  const postGeo = new THREE.BoxGeometry(0.08, 1.3, 0.08);
  const postL = new THREE.Mesh(postGeo, SHARED_MATERIALS.woodDark);
  postL.position.set(-0.58, 0.9, 0);

  const postR = new THREE.Mesh(postGeo, SHARED_MATERIALS.woodDark);
  postR.position.set(0.58, 0.9, 0);

  // Crossbeam windlass
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), SHARED_MATERIALS.woodDark);
  beam.position.set(0, 1.48, 0);

  // Spool and rope
  const spool = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.38, 8),
    SHARED_MATERIALS.woodLight,
  );
  spool.rotation.z = Math.PI / 2;
  spool.position.set(0, 1.38, 0);

  // Hanging water bucket
  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.07, 0.14, 8),
    SHARED_MATERIALS.woodDark,
  );
  bucket.position.set(0, 0.95, 0);

  // Pitched gable shingle roof canopy
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.45, 4), SHARED_MATERIALS.woodDark);
  roof.position.set(0, 1.76, 0);
  roof.rotation.y = Math.PI / 4;

  group.add(stoneWall, waterSurface, postL, postR, beam, spool, bucket, roof);
  return enableShadows(group);
}

/**
 * @brief Constructs a whimsical garden scarecrow dressed in straw hat and tunic.
 * @return Procedural scarecrow THREE.Group.
 */
export function createScarecrowModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'scarecrow';

  // Vertical wooden stake
  const verticalStake = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 1.4, 6),
    SHARED_MATERIALS.woodDark,
  );
  verticalStake.position.y = 0.7;

  // Horizontal arm cross-pole
  const crossPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6),
    SHARED_MATERIALS.woodDark,
  );
  crossPole.position.set(0, 1.05, 0);
  crossPole.rotation.z = Math.PI / 2;

  // Tattered cloth tunic
  const tunic = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.18), SHARED_MATERIALS.clothWine);
  tunic.position.set(0, 0.95, 0);

  // Straw head sack
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 8),
    SHARED_MATERIALS.strawHatYellow,
  );
  head.position.set(0, 1.3, 0);

  // Floppy worn straw hat
  const hatBrim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.02, 10),
    SHARED_MATERIALS.strawHatYellow,
  );
  hatBrim.position.set(0, 1.42, 0);
  hatBrim.rotation.z = 0.15;

  const hatCrown = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.18, 8),
    SHARED_MATERIALS.strawHatYellow,
  );
  hatCrown.position.set(0.03, 1.52, 0);
  hatCrown.rotation.z = 0.15;

  // Straw sticking out of sleeves
  const strawL = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.14, 5),
    SHARED_MATERIALS.strawYellow,
  );
  strawL.position.set(-0.52, 1.05, 0);
  strawL.rotation.z = Math.PI / 2;

  const strawR = new THREE.Mesh(
    new THREE.ConeGeometry(0.06, 0.14, 5),
    SHARED_MATERIALS.strawYellow,
  );
  strawR.position.set(0.52, 1.05, 0);
  strawR.rotation.z = -Math.PI / 2;

  group.add(verticalStake, crossPole, tunic, head, hatBrim, hatCrown, strawL, strawR);
  return enableShadows(group);
}

// ---------------- OCP MODEL REGISTRY & THUMBNAILS ----------------

/**
 * @brief Type definition for a procedural model builder function.
 */
export type ModelBuilderFn = () => THREE.Group;

/**
 * @brief Open-Closed Principle (OCP) Registry mapping keys to 3D model builders.
 */
export const MODEL_BUILDERS: Record<string, ModelBuilderFn> = {
  // Tables
  table: createTableModel,
  table_bistro: createBistroTableModel,
  table_royal: createRoyalTableModel,
  table_couple: createCoupleTableModel,
  table_banquet: createBanquetTableModel,
  table_zen_teak: createZenTeakTableModel,
  table_festival_sakura: createFestivalSakuraTableModel,

  // Chairs
  chair: createChairModel,
  chair_velvet: createVelvetChairModel,
  chair_sofa: createSofaChairModel,
  chair_bench: createBenchChairModel,
  chair_zen_bamboo: createZenBambooChairModel,
  chair_festival_lantern: createFestivalLanternChairModel,

  // Stoves
  stove: createStoveModel,
  stove_twin: createTwinStoveModel,
  stove_master: createMasterStoveModel,
  stove_molecular: createMolecularStoveModel,

  // Counters
  counter: createCounterModel,
  counter_warmer: createWarmerCounterModel,
  counter_crystal: createCrystalCounterModel,

  // Fridges
  fridge: createFridgeMesh,
  fridge_pro: createFridgeProMesh,
  fridge_industrial: createFridgeIndustrialMesh,
  fridge_cryo: createCryoFridgeMesh,

  // Drink Bars
  drink_bar: createDrinkBarMesh,
  drink_bar_cafe: createDrinkBarCafeMesh,
  drink_bar_mixology: createDrinkBarMixologyMesh,
  drink_bar_moonlight: createMoonlightDrinkBarMesh,

  // Decor & Wonders
  plant: createPlantModel,
  lamp: createLampModel,
  sakura_tree: createSakuraTreeModel,
  fountain: createFountainModel,
  golden_statue: createGoldenStatueModel,
  statue_dragon_festival: createDragonFestivalStatueModel,

  // Farm Elements
  water_well: createWaterWellModel,
  barrel: createBarrelModel,
  scarecrow: createScarecrowModel,
  crate_carrots: () => createCrateModel('carrots'),
  crate_tomatoes: () => createCrateModel('tomatoes'),
  crate_wheat: () => createCrateModel('wheat'),
  crate_pumpkins: () => createCrateModel('pumpkins'),
};

/**
 * @brief Registers a new 3D procedural builder under a designated type identifier.
 * @param type The unique model key.
 * @param builderFn The factory function returning a THREE.Group.
 */
export function registerFurnitureModel(type: string, builderFn: ModelBuilderFn): void {
  MODEL_BUILDERS[type] = builderFn;
}

/**
 * @brief Constructs a registered furniture or decor mesh by type key.
 * @param type Unique item type key.
 * @return Instantiated procedural THREE.Group (falls back to plant if unregistered).
 */
export function createFurnitureMesh(type: string): THREE.Group {
  const builder = MODEL_BUILDERS[type] || createPlantModel;
  return builder();
}

/**
 * @brief SVG fallback thumbnail generator for headless/non-WebGL environments.
 * @param type Item type identifier.
 * @return Encoded SVG data URI.
 */
export function buildSvgFallbackThumbnail(type: string): string {
  const safeLabel = String(type || 'item').slice(0, 14);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="136" height="96" viewBox="0 0 136 96">
    <rect x="4" y="4" width="128" height="88" rx="12" fill="#1e293b" stroke="#f5b942" stroke-opacity="0.45" stroke-width="2"/>
    <polygon points="68,18 98,34 68,50 38,34" fill="#f5b942" opacity="0.88"/>
    <polygon points="38,34 68,50 68,74 38,58" fill="#d97706" opacity="0.85"/>
    <polygon points="98,34 68,50 68,74 98,58" fill="#b45309" opacity="0.9"/>
    <text x="68" y="86" text-anchor="middle" font-family="sans-serif" font-size="10" fill="#e2e8f0">${safeLabel}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
