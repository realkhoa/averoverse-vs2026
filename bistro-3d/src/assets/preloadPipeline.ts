import type { RestaurantState } from '@averoverse-restaurant';
import {
  BistroAgentSimulator,
  computeBistroAmbience,
  evaluateRestaurantReadiness,
  normalizeBistroLayout,
} from '@averoverse-spatial';
import { useGLTF } from '@react-three/drei';
import { audioController } from '../platform/platformAdapter';
import { ASSET_MANIFEST } from './assetManifest';

/**
 * @file bistro-3d/src/assets/preloadPipeline.ts
 * @brief Preloads enabled GLB models, BGM audio, web fonts, and warms spatial A* / ambience caches
 *        before mounting the 3D scene so players enter a stutter-free Bistro.
 */

export interface PreloadProgressUpdate {
  ratio: number; // 0..1
  label: string;
  glbLoaded: number;
  glbTotal: number;
}

export interface PreloadSummary {
  registeredAssets: number;
  glbPreloaded: number;
  tableCount: number;
  ambienceScore: number;
  canOpen: boolean;
}

export function collectPreloadGlbUrls(): string[] {
  const urls = new Set<string>();
  for (const entry of Object.values(ASSET_MANIFEST)) {
    if (entry.mode === 'glb' && entry.glbUrl) {
      urls.add(entry.glbUrl);
    }
  }
  return Array.from(urls);
}

function waitWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve();
      }
    }, timeoutMs);
    promise
      .then(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      });
  });
}

export async function runBistroPreloadPipeline(
  restaurant: RestaurantState,
  onProgress?: (u: PreloadProgressUpdate) => void,
): Promise<PreloadSummary> {
  const entries = Object.values(ASSET_MANIFEST);
  const glbUrls = collectPreloadGlbUrls();
  const glbTotal = glbUrls.length;
  let glbLoaded = 0;

  onProgress?.({
    ratio: 0.05,
    label:
      glbTotal > 0
        ? `Đang nạp 0/${glbTotal} mô hình 3D (.glb)...`
        : `Đang kiểm tra ${entries.length} tài nguyên Bistro 3D...`,
    glbLoaded: 0,
    glbTotal,
  });

  // Stage A: Preload any GLB URLs enabled in ASSET_MANIFEST
  if (typeof window !== 'undefined' && glbTotal > 0) {
    for (const url of glbUrls) {
      try {
        useGLTF.preload(url);
      } catch {
        // Ignore single model preload failure; GlbErrorBoundary falls back cleanly
      }
      glbLoaded += 1;
      onProgress?.({
        ratio: 0.05 + (glbLoaded / glbTotal) * 0.4,
        label: `Đang nạp mô hình 3D (${glbLoaded}/${glbTotal})...`,
        glbLoaded,
        glbTotal,
      });
    }
  } else {
    onProgress?.({
      ratio: 0.45,
      label: `Đã xác nhận ${entries.length} tài nguyên Low-Poly sẵn sàng.`,
      glbLoaded: 0,
      glbTotal,
    });
  }

  // Stage B: Preload background audio buffer
  onProgress?.({
    ratio: 0.52,
    label: 'Đang nạp nhạc nền Amber Hour Restaurant...',
    glbLoaded,
    glbTotal,
  });
  await audioController.preloadMusic(1800);
  onProgress?.({
    ratio: 0.65,
    label: 'Đã chuẩn bị âm thanh & hiệu ứng Bistro.',
    glbLoaded,
    glbTotal,
  });

  // Stage C: Wait for fonts with bounded timeout
  if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
    await waitWithTimeout(document.fonts.ready, 1200);
  }
  onProgress?.({
    ratio: 0.8,
    label: 'Đang dựng lưới A* Pathfinding & kiểm tra Ambience...',
    glbLoaded,
    glbTotal,
  });

  // Stage D: Warm spatial grid, BFS readiness & Ambience caches on synced layout
  const layout = normalizeBistroLayout(restaurant.layout, {
    tableCount: restaurant.tableCount,
    stoveTier: restaurant.stoveTier,
    drinkBarTier: restaurant.drinkBarTier,
    fridgeCapacity: restaurant.fridgeCapacity,
  });
  const readiness = evaluateRestaurantReadiness(layout);
  const ambience = computeBistroAmbience(layout, undefined, readiness.validation.metrics);
  const sim = new BistroAgentSimulator(layout);
  sim.step(0.016, [], []);

  onProgress?.({
    ratio: 1,
    label: 'Hoàn tất đồng bộ & sẵn sàng vào bếp!',
    glbLoaded,
    glbTotal,
  });

  return {
    registeredAssets: entries.length,
    glbPreloaded: glbLoaded,
    tableCount: readiness.capacities.tableCount,
    ambienceScore: ambience.score,
    canOpen: readiness.canOpen,
  };
}
