/**
 * @file models.test.ts
 * @brief Comprehensive unit tests for procedural 3D model factories, materials, and registries.
 */

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildSvgFallbackThumbnail,
  type CropStage,
  type CropType,
  createBanquetTableModel,
  createBarrelModel,
  createBenchChairModel,
  createBistroTableModel,
  createChairModel,
  createCharacterModel,
  createCounterModel,
  createCoupleTableModel,
  createCrateModel,
  createCropMesh,
  createCryoFridgeMesh,
  createCrystalCounterModel,
  createDishMesh,
  createDragonFestivalStatueModel,
  createDrinkBarCafeMesh,
  createDrinkBarMesh,
  createDrinkBarMixologyMesh,
  createFestivalLanternChairModel,
  createFestivalSakuraTableModel,
  createFountainModel,
  createFridgeIndustrialMesh,
  createFridgeMesh,
  createFridgeProMesh,
  createFurnitureMesh,
  createGoldenStatueModel,
  createLampModel,
  createMasterStoveModel,
  createMolecularStoveModel,
  createMoonlightDrinkBarMesh,
  createPlantModel,
  createRoyalTableModel,
  createSakuraTreeModel,
  createScarecrowModel,
  createSofaChairModel,
  createStoveModel,
  createTableModel,
  createTwinStoveModel,
  createVelvetChairModel,
  createWarmerCounterModel,
  createWaterWellModel,
  createZenBambooChairModel,
  createZenTeakTableModel,
  enableShadows,
  registerFurnitureModel,
} from '../src/scene/models/modelFactory';
import { getSharedMaterial, SHARED_MATERIALS } from '../src/scene/models/sharedMaterials';

describe('sharedMaterials', () => {
  it('instantiates the foundational material palette correctly', () => {
    expect(SHARED_MATERIALS.woodDark).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(SHARED_MATERIALS.royalGold.metalness).toBeCloseTo(0.78);
    expect(SHARED_MATERIALS.clothWine.roughness).toBeCloseTo(0.85);
    expect(SHARED_MATERIALS.steam.transparent).toBe(true);
    expect(SHARED_MATERIALS.steam.opacity).toBeCloseTo(0.55);
  });

  it('includes extended agricultural and crop materials', () => {
    expect(SHARED_MATERIALS.tomatoRed).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(SHARED_MATERIALS.carrotOrange).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(SHARED_MATERIALS.wheatGold).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(SHARED_MATERIALS.pumpkinOrange).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(SHARED_MATERIALS.berryPurple).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(SHARED_MATERIALS.dungareesBlue).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(SHARED_MATERIALS.strawHatYellow).toBeInstanceOf(THREE.MeshStandardMaterial);
  });

  it('retrieves materials via getSharedMaterial helper', () => {
    const mat = getSharedMaterial('royalGold');
    expect(mat).toBe(SHARED_MATERIALS.royalGold);
  });
});

describe('modelFactory core utilities', () => {
  it('enableShadows sets shadow flags on all child meshes', () => {
    const group = new THREE.Group();
    const mesh1 = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const childGroup = new THREE.Group();
    const mesh2 = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshBasicMaterial());
    childGroup.add(mesh2);
    group.add(mesh1, childGroup);

    enableShadows(group);

    expect(mesh1.castShadow).toBe(true);
    expect(mesh1.receiveShadow).toBe(true);
    expect(mesh2.castShadow).toBe(true);
    expect(mesh2.receiveShadow).toBe(true);
  });

  it('createDishMesh builds a composite plate and food', () => {
    const dish = createDishMesh();
    expect(dish).toBeInstanceOf(THREE.Group);
    expect(dish.name).toBe('dish');
    expect(dish.children.length).toBe(2);
  });
});

describe('restaurant tables and chairs', () => {
  it('builds all 7 table variants with userData.servedDish', () => {
    const builders = [
      createTableModel,
      createBistroTableModel,
      createRoyalTableModel,
      createCoupleTableModel,
      createBanquetTableModel,
      createZenTeakTableModel,
      createFestivalSakuraTableModel,
    ];

    for (const builder of builders) {
      const table = builder();
      expect(table).toBeInstanceOf(THREE.Group);
      expect(table.children.length).toBeGreaterThan(3);
      expect(table.userData.servedDish).toBeDefined();
      expect(table.userData.servedDish.visible).toBe(false);
    }
  });

  it('builds all 6 chair variants', () => {
    const builders = [
      createChairModel,
      createVelvetChairModel,
      createSofaChairModel,
      createBenchChairModel,
      createZenBambooChairModel,
      createFestivalLanternChairModel,
    ];

    for (const builder of builders) {
      const chair = builder();
      expect(chair).toBeInstanceOf(THREE.Group);
      expect(chair.children.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('kitchen equipment & decor', () => {
  it('builds stoves with steam puff nodes', () => {
    const stoves = [
      createStoveModel(),
      createTwinStoveModel(),
      createMasterStoveModel(),
      createMolecularStoveModel(),
    ];

    for (const stove of stoves) {
      expect(stove).toBeInstanceOf(THREE.Group);
      expect(Array.isArray(stove.userData.steamPuffs)).toBe(true);
      expect(stove.userData.steamPuffs.length).toBeGreaterThan(0);
    }
  });

  it('builds counters with configured dish slots', () => {
    const c2 = createCounterModel();
    const c3 = createWarmerCounterModel();
    const c4 = createCrystalCounterModel();

    expect(c2.userData.dishSlots).toHaveLength(2);
    expect(c3.userData.dishSlots).toHaveLength(3);
    expect(c4.userData.dishSlots).toHaveLength(4);
  });

  it('builds refrigerators and drink bars', () => {
    const fridges = [
      createFridgeMesh(),
      createFridgeProMesh(),
      createFridgeIndustrialMesh(),
      createCryoFridgeMesh(),
    ];
    for (const f of fridges) {
      expect(f).toBeInstanceOf(THREE.Group);
      expect(f.children.length).toBeGreaterThan(2);
    }

    const drinkBars = [
      createDrinkBarMesh(),
      createDrinkBarCafeMesh(),
      createDrinkBarMixologyMesh(),
      createMoonlightDrinkBarMesh(),
    ];
    for (const d of drinkBars) {
      expect(d).toBeInstanceOf(THREE.Group);
      expect(d.userData.steamPuffs).toBeDefined();
    }
  });

  it('builds architectural ornaments and wonders', () => {
    const decors = [
      createPlantModel(),
      createLampModel(),
      createSakuraTreeModel(),
      createFountainModel(),
      createGoldenStatueModel(),
      createDragonFestivalStatueModel(),
    ];
    for (const d of decors) {
      expect(d).toBeInstanceOf(THREE.Group);
      expect(d.children.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('characters and roles', () => {
  it('builds chef with chef toque hat', () => {
    const chef = createCharacterModel({ role: 'chef' });
    expect(chef.name).toBe('character_chef');
    expect(chef.userData.parts).toBeDefined();
    expect(chef.children.length).toBeGreaterThan(6); // base limbs + chef hat base & puff
  });

  it('builds waiter with apron and carried dish', () => {
    const waiter = createCharacterModel({ role: 'waiter' });
    expect(waiter.name).toBe('character_waiter');
    expect(waiter.userData.carriedDish).toBeDefined();
    expect(waiter.userData.carriedDish.name).toBe('dish');
  });

  it('builds farmer with straw hat and farming tool', () => {
    const farmer = createCharacterModel({ role: 'farmer' });
    expect(farmer.name).toBe('character_farmer');
    expect(farmer.children.length).toBeGreaterThan(7);
  });

  it('builds customer with hair and applies rarity aura ring', () => {
    const customerSSR = createCharacterModel({ role: 'customer', rarity: 'SSR' });
    expect(
      customerSSR.children.some((c) => (c as THREE.Mesh).geometry instanceof THREE.RingGeometry),
    ).toBe(true);

    const customerN = createCharacterModel({ role: 'customer', rarity: 'N' });
    expect(
      customerN.children.some((c) => (c as THREE.Mesh).geometry instanceof THREE.RingGeometry),
    ).toBe(false);
  });
});

describe('extended agricultural crops & farm decor', () => {
  const cropVarieties: CropType[] = ['carrot', 'tomato', 'wheat', 'pumpkin', 'berry'];
  const cropStages: CropStage[] = ['seed', 'sprout', 'mature'];

  it('builds all crop varieties across every growth stage', () => {
    for (const crop of cropVarieties) {
      for (const stage of cropStages) {
        const mesh = createCropMesh(crop, stage);
        expect(mesh).toBeInstanceOf(THREE.Group);
        expect(mesh.name).toBe(`crop_${crop}_${stage}`);
        expect(mesh.children.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('builds harvest storage crates with different contents', () => {
    const contents: Array<'carrots' | 'tomatoes' | 'wheat' | 'pumpkins' | 'empty'> = [
      'carrots',
      'tomatoes',
      'wheat',
      'pumpkins',
      'empty',
    ];

    for (const content of contents) {
      const crate = createCrateModel(content);
      expect(crate).toBeInstanceOf(THREE.Group);
      expect(crate.name).toBe(`crate_${content}`);
      expect(crate.children.length).toBeGreaterThanOrEqual(5); // 5 walls minimum
    }
  });

  it('builds wooden barrel, water well, and scarecrow', () => {
    const barrel = createBarrelModel();
    expect(barrel.name).toBe('barrel');
    expect(barrel.children.length).toBe(4); // body + 3 hoops

    const well = createWaterWellModel();
    expect(well.name).toBe('water_well');
    expect(well.children.length).toBe(8);

    const scarecrow = createScarecrowModel();
    expect(scarecrow.name).toBe('scarecrow');
    expect(scarecrow.children.length).toBe(8);
  });
});

describe('model registry and SVG fallback thumbnail', () => {
  it('resolves models from registry and allows custom registration', () => {
    const table = createFurnitureMesh('table_bistro');
    expect(table).toBeInstanceOf(THREE.Group);

    registerFurnitureModel('custom_test_item', () => {
      const g = new THREE.Group();
      g.name = 'custom_item';
      return g;
    });

    const custom = createFurnitureMesh('custom_test_item');
    expect(custom.name).toBe('custom_item');

    // Unknown falls back to plant
    const unknown = createFurnitureMesh('non_existent_key_123');
    expect(unknown.name).toBe('decor_plant');
  });

  it('generates valid SVG fallback thumbnail data URIs', () => {
    const dataUri = buildSvgFallbackThumbnail('bistro_table');
    expect(dataUri).toMatch(/^data:image\/svg\+xml/);
    expect(decodeURIComponent(dataUri)).toContain('bistro_table');
  });
});
