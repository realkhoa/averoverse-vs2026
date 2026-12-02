import { RUSH_HOUR_WINDOW_MS } from '@averoverse-restaurant';
import { Canvas } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { audioController, getRecommendedDpr } from '../platform/platformAdapter';
import { useBistroStore } from '../store/useBistroStore';
import { BistroEnvironment } from './BistroEnvironment';
import { BuildGridOverlay3D } from './BuildGridOverlay3D';
import { CameraRig } from './CameraRig';
import { FloatingEffects3D } from './FloatingEffects3D';
import { LightingAndWeather } from './LightingAndWeather';
import { PlacedAssets3D } from './stations/PlacedAssets3D';
import { StaffAgents3D } from './stations/StaffAgents3D';

/**
 * @file bistro-3d/src/scene/BistroCanvas.tsx
 * @brief Root WebGL Three.js Canvas configured for Isometric Cozy Low-Poly and mobile GPU budgets.
 */

export function BistroCanvas() {
  const worldSeason = useBistroStore((s) => s.world.season);
  const nextCycleAtMs = useBistroStore((s) => s.nextCycleAtMs);
  const rushHourWindowMs = useBistroStore((s) => s.catalog?.rushHourWindowMs ?? RUSH_HOUR_WINDOW_MS);
  const setSelectedTableIndex = useBistroStore((s) => s.setSelectedTableIndex);
  const setCanvasReady = useBistroStore((s) => s.setCanvasReady);
  const [isRushHour, setIsRushHour] = useState(false);

  useEffect(() => {
    const check = () => {
      const rem = nextCycleAtMs - Date.now();
      setIsRushHour(rem > 0 && rem <= rushHourWindowMs);
    };
    check();
    const timer = setInterval(check, 1000);
    return () => clearInterval(timer);
  }, [nextCycleAtMs, rushHourWindowMs]);

  return (
    <div
      className="absolute inset-0"
      onPointerDown={() => audioController.unlockAndStart()}
    >
      <Canvas
        shadows
        dpr={getRecommendedDpr()}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        camera={{ position: [14.5, 13.5, 14.5], fov: 32, near: 0.5, far: 120 }}
        onCreated={() => {
          requestAnimationFrame(() => setCanvasReady(true));
        }}
        onPointerMissed={() => setSelectedTableIndex(null)}
      >
        <LightingAndWeather season={worldSeason} isRushHour={isRushHour} />
        <CameraRig />
        <BistroEnvironment isRushHour={isRushHour} />
        <PlacedAssets3D />
        <BuildGridOverlay3D />
        <StaffAgents3D />
        <FloatingEffects3D />
      </Canvas>
    </div>
  );
}
