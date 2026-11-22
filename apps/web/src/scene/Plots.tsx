/**
 * @file Plots.tsx
 * @brief Interactive agricultural soil beds and dynamic living crop flora.
 * @details Renders interactive soil plots connected to the reactive gameplay store.
 * Supports mouse/touch pointer raycasting: hover glow, click-to-water, click-to-harvest,
 * and growth state visual updates.
 */

import type { ThreeEvent } from '@react-three/fiber';
import { useState } from 'react';
import { type PlotState, useGameplayStore } from '../state/gameplay';
import { CropMesh } from './models/CropModels';

const BED_SIZE = 1.12;

interface SinglePlotProps {
  readonly plot: PlotState;
}

/**
 * @brief Individual interactive soil plot with pointer raycasting and dynamic crop mesh.
 * @param props Component properties containing the plot state.
 * @return R3F scene element.
 */
function SinglePlot({ plot }: SinglePlotProps) {
  const [isHovered, setIsHovered] = useState(false);
  const interactPlot = useGameplayStore((state) => state.interactPlot);
  const setHoveredPlot = useGameplayStore((state) => state.setHoveredPlot);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    interactPlot(plot.id);
  };

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    setIsHovered(true);
    setHoveredPlot(plot.id);
    document.body.style.cursor = 'pointer';
  };

  const handlePointerOut = () => {
    setIsHovered(false);
    setHoveredPlot(null);
    document.body.style.cursor = 'auto';
  };

  // Soil color nuances:
  // - Hovered: Warmer highlight tone
  // - Watered: Deep rich moisture tone
  // - Dry: Standard loamy brown
  const soilColor = isHovered ? '#61432f' : plot.watered ? '#38261a' : '#4a3325';

  return (
    <group position={[plot.x, 0, plot.z]}>
      {/* Clickable and raycast-target soil bed */}
      <mesh
        position={[0, 0.07, 0]}
        castShadow
        receiveShadow
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <boxGeometry args={[BED_SIZE, 0.14, BED_SIZE]} />
        <meshStandardMaterial
          color={soilColor}
          roughness={0.9}
          metalness={0.05}
          emissive={isHovered ? '#3b2816' : '#000000'}
          emissiveIntensity={isHovered ? 0.3 : 0}
        />
      </mesh>

      {/* Raised planting ridge */}
      <mesh position={[0, 0.15, 0]} receiveShadow>
        <boxGeometry args={[BED_SIZE * 0.92, 0.02, 0.08]} />
        <meshStandardMaterial color="#2d1d13" roughness={1} />
      </mesh>

      {/* Hover selection indicator ring */}
      {isHovered ? (
        <mesh position={[0, 0.155, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[BED_SIZE * 0.45, BED_SIZE * 0.52, 24]} />
          <meshBasicMaterial
            color={plot.stage === 'mature' ? '#ffaa00' : '#4ade80'}
            transparent
            opacity={0.8}
          />
        </mesh>
      ) : null}

      {/* Ready-to-harvest floating visual marker */}
      {plot.stage === 'mature' ? (
        <mesh position={[0, 0.85, 0]}>
          <sphereGeometry args={[0.06, 12, 12]} />
          <meshBasicMaterial color="#f59e0b" />
        </mesh>
      ) : null}

      {/* Living procedural crop mesh */}
      <CropMesh crop={plot.crop} stage={plot.stage} position={[0, 0.14, 0]} />
    </group>
  );
}

/**
 * @brief Renders the entire interactive agricultural plot area with raycasting.
 * @return R3F scene fragment.
 */
export function Plots() {
  const plots = useGameplayStore((state) => state.plots);

  return (
    <group name="interactive_farm_plots">
      {plots.map((plot) => (
        <SinglePlot key={`plot-${plot.id}`} plot={plot} />
      ))}
    </group>
  );
}
