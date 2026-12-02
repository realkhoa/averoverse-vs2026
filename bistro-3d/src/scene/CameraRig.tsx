import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useBistroStore } from '../store/useBistroStore';

/**
 * @file bistro-3d/src/scene/CameraRig.tsx
 * @brief Isometric Cozy OrbitControls with clamped pan/polar bounds and touch/desktop smooth damping.
 */

const DEFAULT_CAM_POS = new THREE.Vector3(14.5, 13.5, 14.5);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.4, 0.2);

export function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const cameraTarget = useBistroStore((s) => s.cameraTarget);
  const cameraPresetVersion = useBistroStore((s) => s.cameraPresetVersion);
  const desiredTargetRef = useRef(DEFAULT_TARGET.clone());
  const resettingRef = useRef(false);

  useEffect(() => {
    if (cameraTarget) {
      desiredTargetRef.current.set(cameraTarget[0], cameraTarget[1] + 0.4, cameraTarget[2]);
    }
  }, [cameraTarget]);

  useEffect(() => {
    if (cameraPresetVersion > 0) {
      desiredTargetRef.current.copy(DEFAULT_TARGET);
      resettingRef.current = true;
    }
  }, [cameraPresetVersion]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    // Clamp pan within the diorama island
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -6.5, 6.5);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, -0.2, 2.5);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, -5.0, 5.0);

    if (resettingRef.current) {
      const step = Math.min(1, delta * 5);
      camera.position.lerp(DEFAULT_CAM_POS, step);
      controls.target.lerp(DEFAULT_TARGET, step);
      if (camera.position.distanceTo(DEFAULT_CAM_POS) < 0.08) {
        resettingRef.current = false;
      }
    } else if (cameraTarget) {
      const step = Math.min(1, delta * 4);
      controls.target.lerp(desiredTargetRef.current, step);
    }

    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={9}
      maxDistance={28}
      minPolarAngle={0.42}
      maxPolarAngle={1.18}
      minAzimuthAngle={-0.35}
      maxAzimuthAngle={Math.PI * 0.65}
      rotateSpeed={0.65}
      panSpeed={0.75}
      zoomSpeed={0.85}
    />
  );
}
