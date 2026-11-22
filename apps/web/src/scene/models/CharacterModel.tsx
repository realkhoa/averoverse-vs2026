/**
 * @file CharacterModel.tsx
 * @brief React Three Fiber character and NPC component for AveroVerse.
 * @details Declarative R3F wrapper rendering articulated voxel/low-poly characters
 * representing Chefs, Waiters, Customers, and Farmers.
 */

import { useMemo } from 'react';
import { type CharacterRarity, type CharacterRole, createCharacterModel } from './modelFactory';
import type { TransformProps } from './RestaurantModels';

/**
 * @brief Properties for the GameCharacter component.
 */
export interface GameCharacterProps extends TransformProps {
  jobRole?: CharacterRole;
  rarity?: CharacterRarity;
  colorHex?: number;
}

/**
 * @brief Renders a stylized game character or NPC in the 3D world.
 * @param props Job role, rarity prestige aura, custom color, and spatial transform.
 * @return R3F primitive object.
 */
export function GameCharacter({
  jobRole = 'customer',
  rarity = 'N',
  colorHex,
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: GameCharacterProps) {
  const model = useMemo(
    () => createCharacterModel({ role: jobRole, rarity, colorHex }),
    [jobRole, rarity, colorHex],
  );

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}
