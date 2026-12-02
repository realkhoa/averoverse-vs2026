import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ASSET_MANIFEST, type AssetId } from '../assets/assetManifest';
import { clearChildSubtrees } from './ThreePool';

/**
 * @file bistro-3d/src/engine/GlbRegistry.ts
 * @brief Singleton Three.js GLTFLoader cache + async slot mounting with immediate procedural fallback.
 */

const loader = new GLTFLoader();
const glbCache = new Map<string, THREE.Group>();
const pendingLoads = new Map<string, Promise<THREE.Group | null>>();

export function preloadGlb(url: string): Promise<THREE.Group | null> {
  const hit = glbCache.get(url);
  if (hit) return Promise.resolve(hit);
  const existing = pendingLoads.get(url);
  if (existing) return existing;

  const p = new Promise<THREE.Group | null>((resolve) => {
    loader.load(
      url,
      (gltf) => {
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (mesh.geometry) mesh.geometry.userData.__pooled = true;
            const raw = mesh.material;
            if (Array.isArray(raw)) {
              for (const m of raw) {
                if (m) m.userData.__pooled = true;
              }
            } else if (raw) {
              raw.userData.__pooled = true;
            }
          }
        });
        glbCache.set(url, gltf.scene);
        resolve(gltf.scene);
      },
      undefined,
      () => {
        resolve(null);
      },
    );
  });

  pendingLoads.set(url, p);
  return p;
}

export interface MountedAssetSlot {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Populates a THREE.Group using a cached/async GLB when `ASSET_MANIFEST[id].mode === 'glb'`,
 * rendering `createProcedural()` immediately as fallback or primary model.
 */
export function mountAssetSlotIntoGroup(
  container: THREE.Group,
  id: AssetId,
  createProcedural: () => { group: THREE.Group; tick?: (elapsedSec: number) => void },
  onTickChanged?: (tick: ((elapsedSec: number) => void) | undefined) => void,
): () => void {
  let cancelled = false;
  const entry = ASSET_MANIFEST[id];

  const mountFallback = () => {
    clearChildSubtrees(container);
    const built = createProcedural();
    container.add(built.group);
    onTickChanged?.(built.tick);
  };

  if (entry.mode === 'glb' && entry.glbUrl) {
    const cached = glbCache.get(entry.glbUrl);
    if (cached) {
      const cloned = cached.clone(true);
      cloned.position.set(entry.positionOffset[0], entry.positionOffset[1], entry.positionOffset[2]);
      cloned.rotation.set(entry.rotationOffset[0], entry.rotationOffset[1], entry.rotationOffset[2]);
      cloned.scale.set(entry.scale[0], entry.scale[1], entry.scale[2]);
      clearChildSubtrees(container);
      container.add(cloned);
      onTickChanged?.(undefined);
    } else {
      mountFallback();
      void preloadGlb(entry.glbUrl).then((loaded) => {
        if (cancelled || !loaded) return;
        const cloned = loaded.clone(true);
        cloned.position.set(entry.positionOffset[0], entry.positionOffset[1], entry.positionOffset[2]);
        cloned.rotation.set(entry.rotationOffset[0], entry.rotationOffset[1], entry.rotationOffset[2]);
        cloned.scale.set(entry.scale[0], entry.scale[1], entry.scale[2]);
        clearChildSubtrees(container);
        container.add(cloned);
        onTickChanged?.(undefined);
      });
    }
  } else {
    mountFallback();
  }

  return () => {
    cancelled = true;
  };
}
