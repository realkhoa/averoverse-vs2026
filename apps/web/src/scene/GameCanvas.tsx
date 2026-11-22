import { ContactShadows, OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { ACESFilmicToneMapping, PCFShadowMap } from 'three';
import { useUiStore } from '../state/ui';
import { GardenScene } from './GardenScene';

/**
 * Render surface.
 *
 * Full-viewport canvas, capped device pixel ratio (a 3D scene on a retina
 * laptop is bounded by fill rate, not by geometry) and ACES tonemapping so the
 * earthy palette does not clip to neon. No post-processing yet: bloom/SSAO are
 * a later, measurable decision, and they cost frames.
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

        <OrbitControls
          makeDefault
          target={[0, 0.7, 0]}
          enablePan={false}
          enableDamping
          dampingFactor={0.075}
          minDistance={7}
          maxDistance={28}
          minPolarAngle={0.4}
          maxPolarAngle={Math.PI / 2.5}
        />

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
