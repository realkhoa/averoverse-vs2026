import {
  BUILD_CATALOG,
  SURFACE_BY_ID,
  SURFACE_CATALOG,
  WALL_EDGE_BY_ID,
  WALL_EDGE_CATALOG,
  type BuildCatalogTab,
} from '@averoverse-spatial';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import {
  createFloorTilePreviewGroup,
  createWallEdgePreviewGroup,
  createWallpaperPreviewGroup,
  mountBuildAssetModel,
} from '../engine/ProceduralFactories';
import { clearChildSubtrees } from '../engine/ThreePool';

/**
 * @file bistro-3d/src/hud/BuildThumbnailStudio.tsx
 * @brief Imperative Vanilla Three.js offscreen thumbnail photographer.
 *        Renders furniture, 3D floor tiles, and 3D wallpaper panels into cached PNGs using
 *        a single temporary WebGLRenderer and disposes GPU resources immediately after completion.
 */

const SURFACE_KEY_PREFIX = 'surface:';
const WALLEDGE_KEY_PREFIX = 'walledge:';
const THUMBNAIL_CACHE = new Map<string, string>();
const FAILED_IDS = new Set<string>();
const listeners = new Set<() => void>();
let cacheVersion = 0;

function notifyListeners(): void {
  cacheVersion += 1;
  for (const fn of listeners) {
    fn();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshotVersion(): number {
  return cacheVersion;
}

export function useReal3DThumbnail(catalogAssetId: string): string | null {
  useSyncExternalStore(subscribe, getSnapshotVersion, getSnapshotVersion);
  return THUMBNAIL_CACHE.get(catalogAssetId) ?? null;
}

export function useSurface3DThumbnail(surfaceId: string): string | null {
  useSyncExternalStore(subscribe, getSnapshotVersion, getSnapshotVersion);
  return THUMBNAIL_CACHE.get(`${SURFACE_KEY_PREFIX}${surfaceId}`) ?? null;
}

export function useWallEdge3DThumbnail(wallId: string): string | null {
  useSyncExternalStore(subscribe, getSnapshotVersion, getSnapshotVersion);
  return THUMBNAIL_CACHE.get(`${WALLEDGE_KEY_PREFIX}${wallId}`) ?? null;
}

const ISO_VIEW_DIR = new THREE.Vector3(1.0, 0.85, 1.15).normalize();

function hasWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function collectPendingKeys(
  activeTab: BuildCatalogTab | 'surfaces' | 'inventory',
): string[] {
  const ordered: string[] = [];
  const added = new Set<string>();

  const pushIfNeeded = (key: string) => {
    if (added.has(key) || THUMBNAIL_CACHE.has(key) || FAILED_IDS.has(key)) return;
    added.add(key);
    ordered.push(key);
  };

  if (activeTab === 'surfaces') {
    for (const surf of SURFACE_CATALOG) {
      pushIfNeeded(`${SURFACE_KEY_PREFIX}${surf.id}`);
    }
  } else {
    if (activeTab === 'structure') {
      for (const wall of WALL_EDGE_CATALOG) {
        pushIfNeeded(`${WALLEDGE_KEY_PREFIX}${wall.id}`);
      }
    }
    for (const item of BUILD_CATALOG) {
      if (item.tab === activeTab) pushIfNeeded(item.id);
    }
  }
  for (const wall of WALL_EDGE_CATALOG) {
    pushIfNeeded(`${WALLEDGE_KEY_PREFIX}${wall.id}`);
  }
  for (const item of BUILD_CATALOG) {
    pushIfNeeded(item.id);
  }
  for (const surf of SURFACE_CATALOG) {
    pushIfNeeded(`${SURFACE_KEY_PREFIX}${surf.id}`);
  }
  return ordered;
}

export function BuildThumbnailStudio({
  activeTab,
}: {
  activeTab: BuildCatalogTab | 'surfaces' | 'inventory';
}) {
  const version = useSyncExternalStore(subscribe, getSnapshotVersion, getSnapshotVersion);
  const webglReady = useMemo(() => hasWebGLSupport(), []);
  const pendingCount = useMemo(() => {
    void version;
    return webglReady ? collectPendingKeys(activeTab).length : 0;
  }, [webglReady, activeTab, version]);

  useEffect(() => {
    if (!webglReady || pendingCount === 0) return;

    let cancelled = false;
    let rafId = 0;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(1);
    renderer.setSize(160, 160, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 50);

    const ambient = new THREE.AmbientLight('#fff7ed', 1.15);
    const hemi = new THREE.HemisphereLight('#fffbeb', '#78350f', 0.7);
    const keyLight = new THREE.DirectionalLight('#fff3d6', 1.85);
    keyLight.position.set(4, 7, 5);
    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.65);
    fillLight.position.set(-4, 3, -3);
    const holder = new THREE.Group();
    scene.add(ambient, hemi, keyLight, fillLight, holder);

    const box = new THREE.Box3();
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();

    const stepCapture = () => {
      if (cancelled || !renderer) return;
      const queue = collectPendingKeys(activeTab);
      if (queue.length === 0) {
        cleanup();
        return;
      }

      // Render up to 3 thumbnails per frame for snappy progressive hydration without jank
      const batch = queue.slice(0, 3);
      for (const targetKey of batch) {
        clearChildSubtrees(holder);
        let cancelSlot: (() => void) | undefined;

        if (targetKey.startsWith(SURFACE_KEY_PREFIX)) {
          const surf = SURFACE_BY_ID[targetKey.slice(SURFACE_KEY_PREFIX.length)];
          if (surf) {
            holder.add(
              surf.slot === 'wallStyle'
                ? createWallpaperPreviewGroup(surf)
                : createFloorTilePreviewGroup(surf),
            );
          }
        } else if (targetKey.startsWith(WALLEDGE_KEY_PREFIX)) {
          const wall = WALL_EDGE_BY_ID[targetKey.slice(WALLEDGE_KEY_PREFIX.length)];
          if (wall) {
            holder.add(createWallEdgePreviewGroup(wall));
          }
        } else {
          cancelSlot = mountBuildAssetModel(holder, { catalogAssetId: targetKey });
        }

        holder.updateMatrixWorld(true);
        box.setFromObject(holder);
        if (!box.isEmpty()) {
          box.getCenter(center);
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z, 0.45);
          const halfFovRad = ((camera.fov || 34) * Math.PI) / 360;
          const dist = ((maxDim * 0.62) / Math.tan(halfFovRad)) * 1.16;
          camera.position.copy(center).addScaledVector(ISO_VIEW_DIR, dist);
          camera.lookAt(center);
          camera.updateMatrixWorld(true);
        }

        renderer.render(scene, camera);
        try {
          const dataUrl = renderer.domElement.toDataURL('image/png');
          if (dataUrl.startsWith('data:image/png')) {
            THUMBNAIL_CACHE.set(targetKey, dataUrl);
          } else {
            FAILED_IDS.add(targetKey);
          }
        } catch {
          FAILED_IDS.add(targetKey);
        }

        cancelSlot?.();
      }

      clearChildSubtrees(holder);
      notifyListeners();

      if (!cancelled && collectPendingKeys(activeTab).length > 0) {
        rafId = requestAnimationFrame(stepCapture);
      } else {
        cleanup();
      }
    };

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      clearChildSubtrees(holder);
      renderer?.dispose();
      renderer = null;
    };

    rafId = requestAnimationFrame(stepCapture);
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [webglReady, pendingCount > 0, activeTab]);

  return null;
}
