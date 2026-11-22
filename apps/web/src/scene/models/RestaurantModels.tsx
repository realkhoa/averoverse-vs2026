/**
 * @file RestaurantModels.tsx
 * @brief React Three Fiber wrappers for procedural restaurant furniture and appliances.
 * @details Declarative R3F components wrapping procedural Three.js groups created by modelFactory.
 */

import { useMemo } from 'react';
import {
  createBanquetTableModel,
  createBenchChairModel,
  createBistroTableModel,
  createChairModel,
  createCounterModel,
  createCoupleTableModel,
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
  createGoldenStatueModel,
  createLampModel,
  createMasterStoveModel,
  createMolecularStoveModel,
  createMoonlightDrinkBarMesh,
  createPlantModel,
  createRoyalTableModel,
  createSakuraTreeModel,
  createSofaChairModel,
  createStoveModel,
  createTableModel,
  createTwinStoveModel,
  createVelvetChairModel,
  createWarmerCounterModel,
  createZenBambooChairModel,
  createZenTeakTableModel,
} from './modelFactory';

/**
 * @brief Common spatial transform properties for 3D scene elements.
 */
export interface TransformProps {
  position?: [number, number, number];
  rotationY?: number;
  scale?: number;
}

// ---------------- TABLE COMPONENT ----------------

/**
 * @brief Table style variant keys.
 */
export type TableVariant =
  | 'standard'
  | 'bistro'
  | 'royal'
  | 'couple'
  | 'banquet'
  | 'zen_teak'
  | 'festival_sakura';

/**
 * @brief Properties for the RestaurantTable component.
 */
export interface RestaurantTableProps extends TransformProps {
  variant?: TableVariant;
}

/**
 * @brief Renders a procedural restaurant table in the R3F scene.
 * @param props Variant and spatial transform coordinates.
 * @return R3F primitive object.
 */
export function RestaurantTable({
  variant = 'standard',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: RestaurantTableProps) {
  const model = useMemo(() => {
    switch (variant) {
      case 'bistro':
        return createBistroTableModel();
      case 'royal':
        return createRoyalTableModel();
      case 'couple':
        return createCoupleTableModel();
      case 'banquet':
        return createBanquetTableModel();
      case 'zen_teak':
        return createZenTeakTableModel();
      case 'festival_sakura':
        return createFestivalSakuraTableModel();
      default:
        return createTableModel();
    }
  }, [variant]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

// ---------------- CHAIR COMPONENT ----------------

/**
 * @brief Chair style variant keys.
 */
export type ChairVariant =
  | 'standard'
  | 'velvet'
  | 'sofa'
  | 'bench'
  | 'zen_bamboo'
  | 'festival_lantern';

/**
 * @brief Properties for the RestaurantChair component.
 */
export interface RestaurantChairProps extends TransformProps {
  variant?: ChairVariant;
}

/**
 * @brief Renders a procedural dining chair in the R3F scene.
 * @param props Chair variant and transform coordinates.
 * @return R3F primitive object.
 */
export function RestaurantChair({
  variant = 'standard',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: RestaurantChairProps) {
  const model = useMemo(() => {
    switch (variant) {
      case 'velvet':
        return createVelvetChairModel();
      case 'sofa':
        return createSofaChairModel();
      case 'bench':
        return createBenchChairModel();
      case 'zen_bamboo':
        return createZenBambooChairModel();
      case 'festival_lantern':
        return createFestivalLanternChairModel();
      default:
        return createChairModel();
    }
  }, [variant]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

// ---------------- STOVE COMPONENT ----------------

/**
 * @brief Kitchen cooking stove variant keys.
 */
export type StoveVariant = 'standard' | 'twin' | 'master' | 'molecular';

/**
 * @brief Properties for the RestaurantStove component.
 */
export interface RestaurantStoveProps extends TransformProps {
  variant?: StoveVariant;
}

/**
 * @brief Renders a cooking stove in the kitchen area.
 * @param props Stove variant and transform coordinates.
 * @return R3F primitive object.
 */
export function RestaurantStove({
  variant = 'standard',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: RestaurantStoveProps) {
  const model = useMemo(() => {
    switch (variant) {
      case 'twin':
        return createTwinStoveModel();
      case 'master':
        return createMasterStoveModel();
      case 'molecular':
        return createMolecularStoveModel();
      default:
        return createStoveModel();
    }
  }, [variant]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

// ---------------- COUNTER COMPONENT ----------------

/**
 * @brief Preparation and warming counter variant keys.
 */
export type CounterVariant = 'standard' | 'warmer' | 'crystal';

/**
 * @brief Properties for the RestaurantCounter component.
 */
export interface RestaurantCounterProps extends TransformProps {
  variant?: CounterVariant;
}

/**
 * @brief Renders a serving counter in the R3F scene.
 * @param props Counter variant and transform coordinates.
 * @return R3F primitive object.
 */
export function RestaurantCounter({
  variant = 'standard',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: RestaurantCounterProps) {
  const model = useMemo(() => {
    switch (variant) {
      case 'warmer':
        return createWarmerCounterModel();
      case 'crystal':
        return createCrystalCounterModel();
      default:
        return createCounterModel();
    }
  }, [variant]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

// ---------------- FRIDGE COMPONENT ----------------

/**
 * @brief Refrigerator storage variant keys.
 */
export type FridgeVariant = 'standard' | 'pro' | 'industrial' | 'cryo';

/**
 * @brief Properties for the RestaurantFridge component.
 */
export interface RestaurantFridgeProps extends TransformProps {
  variant?: FridgeVariant;
}

/**
 * @brief Renders an ingredient refrigeration unit.
 * @param props Fridge variant and transform coordinates.
 * @return R3F primitive object.
 */
export function RestaurantFridge({
  variant = 'standard',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: RestaurantFridgeProps) {
  const model = useMemo(() => {
    switch (variant) {
      case 'pro':
        return createFridgeProMesh();
      case 'industrial':
        return createFridgeIndustrialMesh();
      case 'cryo':
        return createCryoFridgeMesh();
      default:
        return createFridgeMesh();
    }
  }, [variant]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

// ---------------- DRINK BAR COMPONENT ----------------

/**
 * @brief Beverage preparation bar variant keys.
 */
export type DrinkBarVariant = 'standard' | 'cafe' | 'mixology' | 'moonlight';

/**
 * @brief Properties for the DrinkBar component.
 */
export interface DrinkBarProps extends TransformProps {
  variant?: DrinkBarVariant;
}

/**
 * @brief Renders a drink preparation bar in the R3F scene.
 * @param props Drink bar variant and transform coordinates.
 * @return R3F primitive object.
 */
export function DrinkBar({
  variant = 'standard',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: DrinkBarProps) {
  const model = useMemo(() => {
    switch (variant) {
      case 'cafe':
        return createDrinkBarCafeMesh();
      case 'mixology':
        return createDrinkBarMixologyMesh();
      case 'moonlight':
        return createMoonlightDrinkBarMesh();
      default:
        return createDrinkBarMesh();
    }
  }, [variant]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

// ---------------- DECOR COMPONENT ----------------

/**
 * @brief Decorative element variant keys.
 */
export type DecorVariant =
  | 'plant'
  | 'lamp'
  | 'sakura_tree'
  | 'fountain'
  | 'golden_statue'
  | 'dragon_festival';

/**
 * @brief Properties for the DecorItem component.
 */
export interface DecorItemProps extends TransformProps {
  variant?: DecorVariant;
}

/**
 * @brief Renders ornamental decor items (fountains, statues, potted plants, lamps).
 * @param props Decor variant and transform coordinates.
 * @return R3F primitive object.
 */
export function DecorItem({
  variant = 'plant',
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
}: DecorItemProps) {
  const model = useMemo(() => {
    switch (variant) {
      case 'lamp':
        return createLampModel();
      case 'sakura_tree':
        return createSakuraTreeModel();
      case 'fountain':
        return createFountainModel();
      case 'golden_statue':
        return createGoldenStatueModel();
      case 'dragon_festival':
        return createDragonFestivalStatueModel();
      default:
        return createPlantModel();
    }
  }, [variant]);

  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}

// ---------------- DISH COMPONENT ----------------

/**
 * @brief Renders a plated culinary dish.
 * @param props Transform coordinates.
 * @return R3F primitive object.
 */
export function Dish({ position = [0, 0, 0], rotationY = 0, scale = 1 }: TransformProps) {
  const model = useMemo(() => createDishMesh(), []);
  return <primitive object={model} position={position} rotation-y={rotationY} scale={scale} />;
}
