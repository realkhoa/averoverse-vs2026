import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

/**
 * @file bistro-3d/src/scene/LightingAndWeather.tsx
 * @brief Warm isometric lighting shifting during Rush Hour + InstancedMesh rainy/dry exterior weather.
 */

const PARTICLE_COUNT = 70;

export function LightingAndWeather({
  season,
  isRushHour,
}: {
  season: 'rainy' | 'dry';
  isRushHour: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
        x: ((i * 37) % 19) - 9.5,
        y: ((i * 53) % 10) + 0.5,
        z: ((i * 29) % 16) - 8,
        speed: 4.5 + (i % 5) * 0.9,
      })),
    [],
  );

  useFrame(({ clock }, delta) => {
    const inst = meshRef.current;
    if (!inst) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const p = seeds[i];
      if (season === 'rainy') {
        p.y -= delta * p.speed * 2.1;
        if (p.y < 0) p.y = 9.5;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, 0, -0.15);
        dummy.scale.set(0.025, 0.35, 0.025);
      } else {
        p.y -= delta * 0.45;
        if (p.y < 0.2) p.y = 8.5;
        dummy.position.set(p.x + Math.sin(t + i) * 0.35, p.y, p.z + Math.cos(t * 0.8 + i) * 0.25);
        dummy.rotation.set(t * 0.6 + i, t * 0.4, 0.4);
        dummy.scale.set(0.09, 0.03, 0.09);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <color attach="background" args={[isRushHour ? '#291a14' : season === 'rainy' ? '#17202a' : '#241e18']} />
      <fog attach="fog" args={[isRushHour ? '#291a14' : season === 'rainy' ? '#17202a' : '#241e18', 24, 52]} />

      <hemisphereLight
        args={[
          isRushHour ? '#fed7aa' : season === 'rainy' ? '#bae6fd' : '#fef3c7',
          '#3b281d',
          isRushHour ? 0.95 : 0.78,
        ]}
      />
      <directionalLight
        position={[11, 16, 9]}
        intensity={isRushHour ? 1.55 : season === 'rainy' ? 1.05 : 1.35}
        color={isRushHour ? '#fdba74' : season === 'rainy' ? '#e0f2fe' : '#fffbeb'}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={2}
        shadow-camera-far={42}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={11}
        shadow-camera-bottom={-11}
        shadow-bias={-0.0005}
      />
      {/* Warm interior cozy fill light */}
      <pointLight
        position={[0, 3.6, 0]}
        intensity={isRushHour ? 16 : 9}
        distance={18}
        decay={2}
        color={isRushHour ? '#fb923c' : '#fde68a'}
      />

      <instancedMesh ref={meshRef} args={[undefined, undefined, PARTICLE_COUNT]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial
          color={season === 'rainy' ? '#7dd3fc' : '#facc15'}
          transparent
          opacity={season === 'rainy' ? 0.38 : 0.45}
        />
      </instancedMesh>
    </>
  );
}
