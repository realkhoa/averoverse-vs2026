/**
 * @file GardenScene.tsx
 * @brief Integrated 3D scene combining agricultural farm fields and bistro dining patio.
 * @details Blends procedural R3F models: crop beds, water well, barrels, harvest crates,
 * dining tables, chairs, cooking equipment, decor monuments, and animated role characters.
 * Supports direct raycasting interactions on props and NPC characters.
 */

import { Grid } from '@react-three/drei';
import { useGameplayStore } from '../state/gameplay';
import type { RenderQuality } from '../state/ui';
import { Cottage } from './Cottage';
import { GameCharacter } from './models/CharacterModel';
import { HarvestCrate, Scarecrow, WaterWell, WoodenBarrel } from './models/FarmModels';
import {
  DecorItem,
  DrinkBar,
  RestaurantChair,
  RestaurantCounter,
  RestaurantFridge,
  RestaurantStove,
  RestaurantTable,
} from './models/RestaurantModels';
import { Plots } from './Plots';

/**
 * @brief Properties for the GardenScene component.
 */
export interface GardenSceneProps {
  quality: RenderQuality;
}

/** Ground size: large enough that the fog hides the edge, cheap to draw (2 triangles). */
const GROUND_SIZE = 140;

/**
 * @brief Renders the complete AveroVerse 3D world: farm garden and bistro restaurant.
 * @param props Render quality setting.
 * @return R3F scene tree.
 */
export function GardenScene({ quality }: GardenSceneProps) {
  const interactWell = useGameplayStore((state) => state.interactWell);
  const interactBarrel = useGameplayStore((state) => state.interactBarrel);
  const interactCrate = useGameplayStore((state) => state.interactCrate);
  const interactScarecrow = useGameplayStore((state) => state.interactScarecrow);
  const interactCharacter = useGameplayStore((state) => state.interactCharacter);
  const cookDish = useGameplayStore((state) => state.cookDish);

  const setPointer = () => {
    document.body.style.cursor = 'pointer';
  };
  const resetPointer = () => {
    document.body.style.cursor = 'auto';
  };

  return (
    <>
      <Lighting quality={quality} />

      {/* Terrestrial Ground Plane */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[GROUND_SIZE, GROUND_SIZE]} />
        <meshStandardMaterial color="#2c3724" roughness={0.97} metalness={0} />
      </mesh>

      {/* Grid overlay with edge fade-out */}
      <Grid
        position={[0, 0.02, 0]}
        args={[GROUND_SIZE, GROUND_SIZE]}
        cellSize={1.35}
        cellThickness={0.5}
        cellColor="#3a4834"
        sectionSize={6.75}
        sectionThickness={0.9}
        sectionColor="#4d5f42"
        fadeDistance={46}
        fadeStrength={1.4}
        infiniteGrid={false}
      />

      {/* Central Interactive Agricultural Plots */}
      <Plots />

      {/* Farmhouse Cottage */}
      <Cottage position={[-6.2, 0, -4.2]} rotationY={0.62} />

      {/* Farm Production & Logistics Area */}
      <group
        onClick={(e) => {
          e.stopPropagation();
          interactWell();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <WaterWell position={[-6.0, 0, 1.2]} />
      </group>

      <group
        onClick={(e) => {
          e.stopPropagation();
          interactScarecrow();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <Scarecrow position={[-4.8, 0, -1.8]} rotationY={0.4} />
      </group>

      <group
        onClick={(e) => {
          e.stopPropagation();
          interactCrate();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <HarvestCrate content="carrots" position={[-4.5, 0, 3.2]} rotationY={0.2} />
        <HarvestCrate content="pumpkins" position={[-3.6, 0, 3.6]} rotationY={-0.3} />
      </group>

      <group
        onClick={(e) => {
          e.stopPropagation();
          interactBarrel();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <WoodenBarrel position={[-5.6, 0, 3.0]} />
        <WoodenBarrel position={[-5.8, 0, 2.3]} />
      </group>

      <group
        onClick={(e) => {
          e.stopPropagation();
          interactCharacter('farmer');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <GameCharacter jobRole="farmer" position={[-2.8, 0, 0.2]} rotationY={Math.PI / 3} />
      </group>

      {/* Bistro Stall & Kitchen Preparation Area */}
      <Cottage position={[5.9, 0, -4.2]} variant="stall" rotationY={-0.6} />

      {/* Clickable Cooking Stove */}
      <group
        onClick={(e) => {
          e.stopPropagation();
          cookDish();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <RestaurantStove variant="master" position={[5.9, 0, -2.6]} rotationY={Math.PI} />
      </group>

      <RestaurantCounter variant="warmer" position={[4.6, 0, -2.6]} rotationY={Math.PI} />
      <RestaurantFridge variant="pro" position={[7.2, 0, -2.6]} rotationY={Math.PI} />
      <DrinkBar variant="cafe" position={[8.4, 0, -3.2]} rotationY={-0.6} />

      <group
        onClick={(e) => {
          e.stopPropagation();
          interactCharacter('chef');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <GameCharacter jobRole="chef" position={[5.9, 0, -1.8]} rotationY={0} />
      </group>

      {/* Outdoor Bistro Dining Patio */}
      <RestaurantTable variant="bistro" position={[5.6, 0, 1.8]} />
      <RestaurantChair variant="velvet" position={[4.85, 0, 1.8]} rotationY={Math.PI / 2} />
      <RestaurantChair variant="velvet" position={[6.35, 0, 1.8]} rotationY={-Math.PI / 2} />

      <group
        onClick={(e) => {
          e.stopPropagation();
          interactCharacter('customer');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <GameCharacter jobRole="customer" position={[4.85, 0, 1.8]} rotationY={Math.PI / 2} />
      </group>

      <RestaurantTable variant="festival_sakura" position={[8.4, 0, 1.8]} />
      <RestaurantChair
        variant="festival_lantern"
        position={[7.65, 0, 1.8]}
        rotationY={Math.PI / 2}
      />
      <RestaurantChair
        variant="festival_lantern"
        position={[9.15, 0, 1.8]}
        rotationY={-Math.PI / 2}
      />

      <group
        onClick={(e) => {
          e.stopPropagation();
          interactCharacter('customer');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <GameCharacter
          jobRole="customer"
          colorHex={0xd97706}
          position={[9.15, 0, 1.8]}
          rotationY={-Math.PI / 2}
        />
      </group>

      <group
        onClick={(e) => {
          e.stopPropagation();
          interactCharacter('waiter');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPointer();
        }}
        onPointerOut={resetPointer}
      >
        <GameCharacter jobRole="waiter" position={[6.8, 0, 0.4]} rotationY={-Math.PI / 4} />
      </group>

      {/* Courtyard Decor & Landscape Ornaments */}
      <DecorItem variant="lamp" position={[4.2, 0, 0.5]} />
      <DecorItem variant="lamp" position={[7.2, 0, 3.2]} />
      <DecorItem variant="fountain" position={[7.0, 0, 4.8]} />
      <DecorItem variant="sakura_tree" position={[9.4, 0, -1.0]} />

      {/* North and South boundary boundary fence posts */}
      {[-10.8, -6.75, -2.7, 2.7, 6.75, 10.8].map((x) => (
        <mesh key={`north-${x}`} position={[x, 0.55, -8.4]} castShadow>
          <boxGeometry args={[0.16, 1.1, 0.16]} />
          <meshStandardMaterial color="#60492f" roughness={0.9} />
        </mesh>
      ))}
      {[-10.8, -6.75, -2.7, 2.7, 6.75, 10.8].map((x) => (
        <mesh key={`south-${x}`} position={[x, 0.55, 8.4]} castShadow>
          <boxGeometry args={[0.16, 1.1, 0.16]} />
          <meshStandardMaterial color="#60492f" roughness={0.9} />
        </mesh>
      ))}
    </>
  );
}

/**
 * @brief Scene lighting setup including ambient, hemisphere, and shadow directional lights.
 * @param quality Visual fidelity tier for shadow maps.
 * @return R3F lighting elements.
 */
function Lighting({ quality }: { quality: RenderQuality }) {
  return (
    <>
      <hemisphereLight args={['#d8ead0', '#20291b', 1.1]} />
      <ambientLight intensity={0.3} />
      <directionalLight
        castShadow
        position={[11, 16, 9]}
        intensity={2.3}
        color="#ffe6bd"
        shadow-mapSize={quality === 'high' ? [2048, 2048] : [1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      >
        <orthographicCamera attach="shadow-camera" args={[-16, 16, 16, -16, 1, 50]} />
      </directionalLight>
      {/* Cool rim light from opposite side */}
      <directionalLight position={[-10, 7, -11]} intensity={0.55} color="#a9cfe4" />
    </>
  );
}
