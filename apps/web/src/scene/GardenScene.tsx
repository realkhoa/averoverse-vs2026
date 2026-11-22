import { Grid } from '@react-three/drei';
import type { RenderQuality } from '../state/ui';
import { Cottage } from './Cottage';
import { Plots } from './Plots';

export interface GardenSceneProps {
  quality: RenderQuality;
}

/** Ground size: large enough that the fog hides the edge, cheap to draw (2 triangles). */
const GROUND_SIZE = 140;

/**
 * The garden, in placeholder form.
 *
 * Geometry only: plots, a cottage and a market stall. There is no simulation
 * behind any of it yet — no crops, no timers, no interactions. That is the
 * point of this stage: the render budget and the camera are validated before
 * gameplay decides what has to be drawn every frame.
 */
export function GardenScene({ quality }: GardenSceneProps) {
  return (
    <>
      <Lighting quality={quality} />

      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[GROUND_SIZE, GROUND_SIZE]} />
        <meshStandardMaterial color="#2c3724" roughness={0.97} metalness={0} />
      </mesh>

      {/* The grid fades out before the ground edge, so there is no hard horizon. */}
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

      <Plots />
      <Cottage position={[-6.2, 0, -4.2]} rotationY={0.62} />
      <Cottage position={[5.9, 0, -4.2]} variant="stall" rotationY={-0.6} />

      {/* Boundary posts: cheap geometry that still communicates "plot of land". */}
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
      {/* Cool rim light from the opposite side keeps silhouettes readable. */}
      <directionalLight position={[-10, 7, -11]} intensity={0.55} color="#a9cfe4" />
    </>
  );
}
