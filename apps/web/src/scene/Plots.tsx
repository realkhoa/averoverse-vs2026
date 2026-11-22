/**
 * @file Plots.tsx
 * @brief Agricultural soil beds and crop flora rendering.
 * @details Renders instanced dirt plots combined with procedural crops (carrots, tomatoes,
 * wheat, pumpkins, berries) across vegetative stages.
 */

import { Instance, Instances } from '@react-three/drei';
import { CropMesh } from './models/CropModels';
import type { CropStage, CropType } from './models/modelFactory';

const COLUMNS = 6;
const ROWS = 4;
const SPACING = 1.35;
const BED = 1.12;

interface PlotSlot {
  x: number;
  z: number;
  crop: CropType;
  stage: CropStage;
}

const PLOT_CROPS: CropType[] = ['carrot', 'tomato', 'wheat', 'pumpkin', 'berry', 'carrot'];

const positions: Array<[number, number, number]> = [];
const plotSlots: PlotSlot[] = [];

for (let row = 0; row < ROWS; row += 1) {
  for (let column = 0; column < COLUMNS; column += 1) {
    const x = (column - (COLUMNS - 1) / 2) * SPACING;
    const z = (row - (ROWS - 1) / 2) * SPACING;
    positions.push([x, 0.07, z]);

    // Distribute stages across rows:
    // Row 0 & 1: Mature harvestable crops
    // Row 2: Growing sprouts
    // Row 3: Fresh seedlings / seeds
    const stage: CropStage = row <= 1 ? 'mature' : row === 2 ? 'sprout' : 'seed';
    const crop = PLOT_CROPS[column % PLOT_CROPS.length] ?? 'carrot';

    plotSlots.push({ x, z, crop, stage });
  }
}

/**
 * @brief Renders the farm agricultural beds with instanced soil and growing crops.
 * @return R3F scene fragment.
 */
export function Plots() {
  return (
    <group name="farm_plots">
      {/* Instanced soil bed cubes: 24 beds in 1 draw call */}
      <Instances limit={positions.length} castShadow receiveShadow>
        <boxGeometry args={[BED, 0.14, BED]} />
        <meshStandardMaterial color="#4a3325" roughness={1} metalness={0} />
        {positions.map((position) => (
          <Instance key={`plot-${position.join(':')}`} position={position} />
        ))}
      </Instances>

      {/* Instanced furrow ridges: 24 ridges in 1 draw call */}
      <Instances limit={positions.length} receiveShadow>
        <boxGeometry args={[BED * 0.92, 0.02, 0.07]} />
        <meshStandardMaterial color="#38261a" roughness={1} />
        {positions.map(([x, y, z]) => (
          <Instance key={`furrow-${x}:${z}`} position={[x, y + 0.08, z]} />
        ))}
      </Instances>

      {/* Procedural living crops across vegetative stages */}
      {plotSlots.map((slot) => (
        <CropMesh
          key={`crop-${slot.x}:${slot.z}`}
          crop={slot.crop}
          stage={slot.stage}
          position={[slot.x, 0.14, slot.z]}
        />
      ))}
    </group>
  );
}
