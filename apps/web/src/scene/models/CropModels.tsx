/**
 * @file CropModels.tsx
 * @brief React Three Fiber components for agricultural crops and vegetative stages.
 * @details Declarative R3F components rendering procedural crops (carrots, tomatoes, wheat,
 * pumpkins, berries) across their growth cycles (seed, sprout, mature).
 */

import { useMemo } from 'react';
import { type CropStage, type CropType, createCropMesh } from './modelFactory';
import type { TransformProps } from './RestaurantModels';
import { SHARED_MATERIALS } from './sharedMaterials';

/**
 * @brief Properties for rendering a crop mesh.
 */
export interface CropMeshProps extends TransformProps {
  crop?: CropType;
  stage?: CropStage;
}

/**
 * @brief Renders a single crop plant at a specific vegetative stage.
 * @param props Crop variety, stage, and spatial coordinates.
 * @return R3F primitive object.
 */
export function CropMesh({
  crop = 'carrot',
  stage = 'mature',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: CropMeshProps) {
  const model = useMemo(() => createCropMesh(crop, stage), [crop, stage]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

/**
 * @brief Properties for rendering a dedicated crop plot bed.
 */
export interface CropPlotProps {
  crop?: CropType;
  stage?: CropStage;
  position: [number, number, number];
  isWatered?: boolean;
}

/**
 * @brief Renders an agricultural soil bed containing growing or harvestable crops.
 * @param props Soil bed position, crop type, stage, and moisture state.
 * @return R3F group containing soil base and crop model.
 */
export function CropPlot({
  crop = 'carrot',
  stage = 'mature',
  position,
  isWatered = false,
}: CropPlotProps) {
  const soilMat = isWatered ? SHARED_MATERIALS.soilWet : SHARED_MATERIALS.soilDark;

  return (
    <group position={position}>
      {/* Tilled soil mound */}
      <mesh position={[0, 0.07, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.12, 0.14, 1.12]} />
        <primitive object={soilMat} attach="material" />
      </mesh>

      {/* Furrow lines */}
      <mesh position={[0, 0.15, 0]} receiveShadow>
        <boxGeometry args={[1.02, 0.02, 0.08]} />
        <primitive object={SHARED_MATERIALS.soilWet} attach="material" />
      </mesh>

      {/* Living crop flora */}
      <CropMesh crop={crop} stage={stage} position={[0, 0.14, 0]} />
    </group>
  );
}
