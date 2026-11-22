/**
 * @file GameCanvas.tsx
 * @brief Main 3D viewport canvas surface for AveroVerse.
 * @details Configures WebGL renderer, ACES tonemapping, shadow maps, fog, garden scene,
 * and PtzCameraController (Pan, Tilt, Zoom).
 */

import { ContactShadows } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { ACESFilmicToneMapping, PCFShadowMap } from 'three';
import { useUiStore } from '../state/ui';
import { GardenScene } from './GardenScene';
import { PtzCameraController } from './PtzCameraController';

/**
 * @brief Main render surface for the 3D game world.
 * @return React container wrapping R3F Canvas.
 */
export function GameCanvas() {
  const quality = useUiStore((state) => state.quality);

  return (
    <div className="scene-layer" aria-hidden="true">
      <Canvas
        // three r187 removed PCFSoftShadowMap; PCF is the closest supported type.
        shadows={{ type: PCFShadowMap }}
        dpr={quality === 'high' ? [1, 2] : [1, 1.5]}
        camera={{ position: [7.8, 9.2, 11.2], fov: 42, near: 0.1, far: 160 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.toneMapping = ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.15;
        }}
      >
        <color attach="background" args={['#18211a']} />
        <fog attach="fog" args={['#18211a', 28, 62]} />

        <GardenScene quality={quality} />

        {/* Pan, Tilt, Zoom interactive camera controller */}
        <PtzCameraController />

        {quality === 'high' ? (
          <ContactShadows
            position={[0, 0.012, 0]}
            scale={40}
            blur={2.6}
            opacity={0.4}
            far={10}
            resolution={512}
            frames={1}
          />
        ) : null}
      </Canvas>
    </div>
  );
}
