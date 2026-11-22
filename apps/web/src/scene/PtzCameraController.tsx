/**
 * @file PtzCameraController.tsx
 * @brief Three.js in-canvas camera controller implementing Pan, Tilt, and Zoom (PTZ).
 * @details Integrates OrbitControls with smooth lerping preset transitions, keyboard hotkeys,
 * mouse drag mappings, and reactive commands dispatched from useCameraStore.
 */

import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { type ComponentRef, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useCameraStore } from '../state/camera';

/**
 * @brief In-canvas camera controller bridging OrbitControls with PTZ state.
 * @return R3F OrbitControls instance with event listeners.
 */
export function PtzCameraController() {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera } = useThree();

  // Active smooth animation targets
  const transitionTargetRef = useRef<THREE.Vector3 | null>(null);
  const transitionPosRef = useRef<THREE.Vector3 | null>(null);

  // Subscribe to store transition triggers
  useEffect(() => {
    return useCameraStore.subscribe((state, prevState) => {
      if (
        state.transitionVersion !== prevState.transitionVersion &&
        state.targetFocus &&
        state.targetPosition
      ) {
        transitionTargetRef.current = new THREE.Vector3(...state.targetFocus);
        transitionPosRef.current = new THREE.Vector3(...state.targetPosition);
      }
    });
  }, []);

  // Keyboard navigation listener (WASD, Arrows, Q/E, R/F, +/-, Space)
  useEffect(() => {
    /**
     * @brief Handles keydown events for PTZ camera navigation.
     * @param e Keyboard event.
     */
    function handleKeyDown(e: KeyboardEvent) {
      // Ignore key events when typing inside input or textarea elements
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea') return;

      const panStep = 0.8;
      const rotStep = 0.08;
      const tiltStep = 0.06;
      const zoomStep = 1.0;

      switch (e.code) {
        // Pan forward/backward/left/right
        case 'KeyW':
        case 'ArrowUp':
          useCameraStore.getState().pan(0, -panStep);
          break;
        case 'KeyS':
        case 'ArrowDown':
          useCameraStore.getState().pan(0, panStep);
          break;
        case 'KeyA':
        case 'ArrowLeft':
          useCameraStore.getState().pan(-panStep, 0);
          break;
        case 'KeyD':
        case 'ArrowRight':
          useCameraStore.getState().pan(panStep, 0);
          break;

        // Orbit Rotate (Yaw)
        case 'KeyQ':
          useCameraStore.getState().rotate(rotStep);
          break;
        case 'KeyE':
          useCameraStore.getState().rotate(-rotStep);
          break;

        // Tilt Pitch
        case 'KeyR':
          useCameraStore.getState().tilt(-tiltStep);
          break;
        case 'KeyF':
          useCameraStore.getState().tilt(tiltStep);
          break;

        // Zoom In / Out
        case 'Equal':
        case 'NumpadAdd':
          useCameraStore.getState().zoom(-zoomStep);
          break;
        case 'Minus':
        case 'NumpadSubtract':
          useCameraStore.getState().zoom(zoomStep);
          break;

        // Reset to Overview
        case 'Space':
        case 'Home':
          e.preventDefault();
          useCameraStore.getState().reset();
          break;
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Per-frame camera animation and delta consumption
  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    // 1. Smooth lerping towards preset focus target and position
    if (transitionTargetRef.current && transitionPosRef.current) {
      const lerpFactor = 1 - Math.exp(-6.5 * delta);
      controls.target.lerp(transitionTargetRef.current, lerpFactor);
      camera.position.lerp(transitionPosRef.current, lerpFactor);

      if (
        controls.target.distanceTo(transitionTargetRef.current) < 0.03 &&
        camera.position.distanceTo(transitionPosRef.current) < 0.03
      ) {
        controls.target.copy(transitionTargetRef.current);
        camera.position.copy(transitionPosRef.current);
        transitionTargetRef.current = null;
        transitionPosRef.current = null;
      }
      controls.update();
      return;
    }

    // 2. Consume incremental delta commands from HUD / Keyboard
    const { panX, panZ, tilt, rotate, zoom } = useCameraStore.getState().consumeDeltas();

    if (panX !== 0 || panZ !== 0) {
      // Calculate view-aligned pan vector along the ground plane
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();

      const right = new THREE.Vector3();
      right.crossVectors(forward, camera.up).normalize();

      const move = new THREE.Vector3();
      move.addScaledVector(right, panX);
      move.addScaledVector(forward, -panZ);

      controls.target.add(move);
      camera.position.add(move);
    }

    if (rotate !== 0) {
      // Orbit azimuth rotation around target
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotate);
      camera.position.copy(controls.target).add(offset);
    }

    if (tilt !== 0) {
      // Orbit polar tilt
      const offset = camera.position.clone().sub(controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.phi = Math.max(0.35, Math.min(Math.PI / 2.3, spherical.phi + tilt));
      offset.setFromSpherical(spherical);
      camera.position.copy(controls.target).add(offset);
    }

    if (zoom !== 0) {
      // Dolly zoom distance
      const offset = camera.position.clone().sub(controls.target);
      const currentDist = offset.length();
      const newDist = Math.max(
        controls.minDistance,
        Math.min(controls.maxDistance, currentDist + zoom),
      );
      offset.setLength(newDist);
      camera.position.copy(controls.target).add(offset);
    }

    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={[0, 0.7, 0]}
      enablePan={true}
      panSpeed={1.0}
      screenSpacePanning={false}
      enableDamping={true}
      dampingFactor={0.075}
      minDistance={5}
      maxDistance={35}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI / 2.3}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      }}
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
    />
  );
}
