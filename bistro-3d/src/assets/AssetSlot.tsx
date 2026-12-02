import { useGLTF } from '@react-three/drei';
import { Component, Suspense, useMemo, type ReactNode } from 'react';
import { ASSET_MANIFEST, type AssetId, type AssetManifestEntry } from './assetManifest';

/**
 * @file bistro-3d/src/assets/AssetSlot.tsx
 * @brief Drop-in 3D asset slot wrapper that renders a GLB model when enabled or falls back to procedural geometry.
 */

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class GlbErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function GlbModelInstance({ entry }: { entry: AssetManifestEntry }) {
  const gltf = useGLTF(entry.glbUrl);
  const cloned = useMemo(() => {
    const scene = gltf.scene.clone(true);
    scene.traverse((obj) => {
      if ('isMesh' in obj && obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return scene;
  }, [gltf.scene]);

  return (
    <primitive
      object={cloned}
      position={entry.positionOffset}
      rotation={entry.rotationOffset}
      scale={entry.scale}
    />
  );
}

export interface AssetSlotProps {
  id: AssetId;
  procedural: () => ReactNode;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number] | number;
}

export function AssetSlot({ id, procedural, position, rotation, scale }: AssetSlotProps) {
  const entry = ASSET_MANIFEST[id];
  const fallbackNode = <>{procedural()}</>;

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {entry.mode === 'glb' && entry.glbUrl ? (
        <GlbErrorBoundary fallback={fallbackNode}>
          <Suspense fallback={fallbackNode}>
            <GlbModelInstance entry={entry} />
          </Suspense>
        </GlbErrorBoundary>
      ) : (
        fallbackNode
      )}
    </group>
  );
}
