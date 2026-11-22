/**
 * @file FarmModels.tsx
 * @brief React Three Fiber components for farm decor, water well, barrels, and harvest crates.
 * @details Declarative R3F elements for agricultural atmosphere and logistics.
 */

import { useMemo } from 'react';
import {
  createBarrelModel,
  createCrateModel,
  createScarecrowModel,
  createWaterWellModel,
} from './modelFactory';
import type { TransformProps } from './RestaurantModels';

/**
 * @brief Properties for rendering a harvest storage crate.
 */
export interface HarvestCrateProps extends TransformProps {
  content?: 'carrots' | 'tomatoes' | 'wheat' | 'pumpkins' | 'empty';
}

/**
 * @brief Renders a wooden harvest produce crate in the scene.
 * @param props Content produce type and transform coordinates.
 * @return R3F primitive object.
 */
export function HarvestCrate({
  content = 'carrots',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: HarvestCrateProps) {
  const model = useMemo(() => createCrateModel(content), [content]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

/**
 * @brief Renders a rustic wooden barrel with metal hoops.
 * @param props Transform coordinates.
 * @return R3F primitive object.
 */
export function WoodenBarrel({ position = [0, 0, 0], rotationY = 0, scale = 1 }: TransformProps) {
  const model = useMemo(() => createBarrelModel(), []);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

/**
 * @brief Renders a farm water well with stone masonry and canopy roof.
 * @param props Transform coordinates.
 * @return R3F primitive object.
 */
export function WaterWell({ position = [0, 0, 0], rotationY = 0, scale = 1 }: TransformProps) {
  const model = useMemo(() => createWaterWellModel(), []);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

/**
 * @brief Renders a whimsical garden scarecrow.
 * @param props Transform coordinates.
 * @return R3F primitive object.
 */
export function Scarecrow({ position = [0, 0, 0], rotationY = 0, scale = 1 }: TransformProps) {
  const model = useMemo(() => createScarecrowModel(), []);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}
