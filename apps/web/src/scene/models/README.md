# AveroVerse Procedural 3D Model System

Procedural 3D geometric model system and React Three Fiber (R3F) component library for AveroVerse.

---

## 1. Overview & Purpose

The `models` module provides a zero-download, memory-efficient procedural 3D art pipeline for AveroVerse. Instead of fetching multi-megabyte GLTF/GLB binary assets across the network during initial boot, this system programmatically constructs rich, stylized isometric 3D models using Three.js primitive geometries (`BoxGeometry`, `CylinderGeometry`, `SphereGeometry`, `ConeGeometry`, `DodecahedronGeometry`).

### Key Capabilities

- **Full Bistro & Restaurant Ecosystem**: Tables, chairs, cooking stoves, warming counters, ingredient refrigerators, drink bars, and dining decor adapted from `bistro3d`.
- **Extended Agricultural & Crop Pipeline**: Five crop varieties (`carrot`, `tomato`, `wheat`, `pumpkin`, `berry`) modelled across three distinct growth phases (`seed`, `sprout`, `mature`).
- **Farm Infrastructure & Atmosphere**: Water well with canopy roof, produce harvest crates, wooden barrels, and garden scarecrow.
- **Articulated Voxel Characters**: Parametric characters supporting `chef`, `waiter`, `customer`, `farmer`, and `gardener` roles with accessories (chef toque, waiter tray, straw hat, hoe, aura rings).
- **Shared PBR Material Palette**: Centralized `SHARED_MATERIALS` dictionary sharing materials to minimize draw calls and GPU memory overhead.

---

## 2. Prerequisites & Dependencies

- **Runtime**: Node.js $\ge 22.0.0$, pnpm $\ge 10.0.0$ or Bun runtime.
- **Libraries**:
  - `three`: `^0.187.0`
  - `@react-three/fiber`: `^9.8.2`
  - `@react-three/drei`: `^10.7.9`
  - `react`: `^19.3.1`
- **Hardware Requirements**:
  - WebGL 2.0 capable browser or GPU with hardware instancing support.
  - Standard fill-rate and memory footprint: $< 15\text{MB}$ GPU VRAM across all procedural assets.

---

## 3. Component & API Reference

### R3F Components

| Component               | Props                                                          | Default                                              | Description                                                                                            |
| :---------------------- | :------------------------------------------------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| `<RestaurantTable />`   | `variant`, `position`, `rotationY`, `scale`                    | `variant="standard"`                                 | Tables: `standard`, `bistro`, `royal`, `couple`, `banquet`, `zen_teak`, `festival_sakura`.             |
| `<RestaurantChair />`   | `variant`, `position`, `rotationY`, `scale`                    | `variant="standard"`                                 | Chairs: `standard`, `velvet`, `sofa`, `bench`, `zen_bamboo`, `festival_lantern`.                       |
| `<RestaurantStove />`   | `variant`, `position`, `rotationY`, `scale`                    | `variant="standard"`                                 | Stoves: `standard`, `twin`, `master`, `molecular` (with steam puff nodes).                             |
| `<RestaurantCounter />` | `variant`, `position`, `rotationY`, `scale`                    | `variant="standard"`                                 | Counters: `standard` (2 slots), `warmer` (3 slots), `crystal` (4 slots).                               |
| `<RestaurantFridge />`  | `variant`, `position`, `rotationY`, `scale`                    | `variant="standard"`                                 | Refrigeration: `standard`, `pro` (glass), `industrial`, `cryo`.                                        |
| `<DrinkBar />`          | `variant`, `position`, `rotationY`, `scale`                    | `variant="standard"`                                 | Beverage stations: `standard`, `cafe`, `mixology`, `moonlight`.                                        |
| `<DecorItem />`         | `variant`, `position`, `rotationY`, `scale`                    | `variant="plant"`                                    | Ornaments: `plant`, `lamp`, `sakura_tree`, `fountain`, `golden_statue`, `dragon_festival`.             |
| `<CropMesh />`          | `crop`, `stage`, `position`, `rotationY`, `scale`              | `crop="carrot"`, `stage="mature"`                    | Flora: crops (`carrot`, `tomato`, `wheat`, `pumpkin`, `berry`) in `seed`, `sprout`, or `mature` stage. |
| `<CropPlot />`          | `crop`, `stage`, `position`, `isWatered`                       | `crop="carrot"`, `stage="mature"`, `isWatered=false` | Soil bed + furrow lines + growing crop flora.                                                          |
| `<HarvestCrate />`      | `content`, `position`, `rotationY`, `scale`                    | `content="carrots"`                                  | Produce storage crate: `carrots`, `tomatoes`, `wheat`, `pumpkins`, `empty`.                            |
| `<WaterWell />`         | `position`, `rotationY`, `scale`                               | `position=[0,0,0]`                                   | Stone masonry farm water well with bucket and canopy roof.                                             |
| `<WoodenBarrel />`      | `position`, `rotationY`, `scale`                               | `position=[0,0,0]`                                   | Rustic wooden barrel with iron reinforcement hoops.                                                    |
| `<Scarecrow />`         | `position`, `rotationY`, `scale`                               | `position=[0,0,0]`                                   | Garden scarecrow with floppy hat, cross-timber, and tunic.                                             |
| `<GameCharacter />`     | `role`, `rarity`, `colorHex`, `position`, `rotationY`, `scale` | `role="customer"`, `rarity="N"`                      | Articulated voxel character (`chef`, `waiter`, `customer`, `farmer`, `gardener`).                      |

### Procedural Builder Functions (`modelFactory.ts`)

| Function                      | Parameters                         | Return Type   | Purpose                                       |
| :---------------------------- | :--------------------------------- | :------------ | :-------------------------------------------- |
| `createTableModel()`          | None                               | `THREE.Group` | Standard light wood dining table.             |
| `createBistroTableModel()`    | None                               | `THREE.Group` | Candlelit bistro dining table.                |
| `createStoveModel()`          | None                               | `THREE.Group` | Stainless steel kitchen cooking stove.        |
| `createCropMesh(crop, stage)` | `crop: CropType, stage: CropStage` | `THREE.Group` | Parametric crop mesh geometry.                |
| `createCharacterModel(opts)`  | `opts?: CharacterOptions`          | `THREE.Group` | Articulated humanoid with attire accessories. |
| `createCrateModel(content)`   | `content?: string`                 | `THREE.Group` | Slatted harvest storage crate.                |
| `createWaterWellModel()`      | None                               | `THREE.Group` | Courtyard/farm water well.                    |

---

## 4. Usage Examples

### Example 1: Displaying an Outdoor Bistro Dining Area

```tsx
import { RestaurantTable, RestaurantChair, GameCharacter, DecorItem } from './models';

export function DiningPatio() {
  return (
    <group position={[6, 0, -2]}>
      <RestaurantTable variant="bistro" position={[0, 0, 0]} />
      <RestaurantChair variant="velvet" position={[-0.75, 0, 0]} rotationY={Math.PI / 2} />
      <RestaurantChair variant="velvet" position={[0.75, 0, 0]} rotationY={-Math.PI / 2} />
      <DecorItem variant="lamp" position={[1.2, 0, -1.2]} />
      <GameCharacter role="customer" position={[-0.75, 0, 0]} rotationY={Math.PI / 2} />
    </group>
  );
}
```

### Example 2: Planting Crops on Agricultural Plots

```tsx
import { CropPlot, WaterWell, Scarecrow } from './models';

export function FarmFields() {
  return (
    <group>
      <WaterWell position={[-4, 0, -2]} />
      <Scarecrow position={[4, 0, -2]} />

      {/* Growing Tomato Bed */}
      <CropPlot crop="tomato" stage="mature" position={[-1.5, 0, 0]} isWatered={true} />

      {/* Sprouting Carrot Bed */}
      <CropPlot crop="carrot" stage="sprout" position={[0, 0, 0]} isWatered={false} />

      {/* Fresh Seedling Bed */}
      <CropPlot crop="wheat" stage="seed" position={[1.5, 0, 0]} isWatered={true} />
    </group>
  );
}
```

---

## 5. Output Structure & Schema

```
apps/web/src/scene/models/
├── sharedMaterials.ts     # Centralized PBR material instances
├── modelFactory.ts        # Pure Three.js procedural builders & OCP registry
├── RestaurantModels.tsx   # R3F components for dining & kitchen items
├── CropModels.tsx         # R3F components for crops and biological stages
├── FarmModels.tsx         # R3F components for well, barrels, crates, scarecrow
├── CharacterModel.tsx     # R3F components for voxel characters and NPCs
├── index.ts               # Public barrel exports
└── README.md              # Module documentation (this file)
```

Each generated `THREE.Group` object adheres to standard Three.js scenegraph conventions:

- `group.name`: Unique identifier string (e.g. `crop_tomato_mature`, `table_bistro`).
- `group.userData`: Metadata for gameplay interaction (e.g., `dishSlots`, `servedDish`, `steamPuffs`, `parts`).
- Automatic shadows: `enableShadows()` guarantees `castShadow = true` and `receiveShadow = true` across all inner meshes.

---

## 6. Troubleshooting & Edge Cases

1. **Missing WebGL Context in Unit Tests**:
   - When rendering offscreen in JSDOM or headless environments, `WebGLRenderer` creation may fail. The system automatically falls back to `buildSvgFallbackThumbnail()` SVG data URIs.
2. **Shadow Acne & Bias**:
   - If shadow striations appear on flat tops, tune `directionalLight.shadow.bias` (recommended `-0.0005`) and `normalBias` (`0.02`) on the scene light source.
3. **Instancing vs. Individual Groups**:
   - Soil beds in `Plots.tsx` use Drei `Instances` for raw bed geometry ($24$ plots in $2$ draw calls). Individual flora meshes (`CropPlot`) are placed as child groups for interactive state transitions (growth, harvesting, particle effects).
