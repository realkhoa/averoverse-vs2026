import * as THREE from 'three';
import { NOOP_RAYCAST } from './ThreePool';

/**
 * @file bistro-3d/src/engine/WorldIconSprites.ts
 * @brief Pooled CanvasTexture + SpriteMaterial cache for crisp world-space 3D status icons
 *        rendered directly by the WebGL camera above dining tables, stations, and active staff.
 *
 * All pooled materials and textures are tagged `userData.__pooled = true` so `disposeSubtree()`
 * never frees shared entries prematurely; `disposeWorldIconSpriteCache()` cleans them up on engine teardown.
 */

export type WorldIconAnimMode = 'none' | 'pulse' | 'bounce';

export interface WorldStatusIconSpec {
  /** Emoji or short symbol (e.g. '🍜', '🧽', '🔥', '🍹', '💤', '⚠️', '!'). */
  icon: string;
  /** Optional circular badge fill hex (used for urgent alerts like Fridge '!' or Shipping Bin '🌱'). */
  badgeBg?: string;
  /** Optional circular badge border hex (defaults to '#ffffff' when badgeBg is set). */
  badgeBorder?: string;
  /** Optional text color override when rendering non-emoji characters like '!'. */
  textColor?: string;
  /** World-space scale in meters (defaults to 0.44). */
  scale?: number;
  /** Optional continuous world-space animation mode driven at 60 FPS. */
  anim?: WorldIconAnimMode;
}

interface CachedIconEntry {
  texture: THREE.CanvasTexture;
  material: THREE.SpriteMaterial;
}

const iconCache = new Map<string, CachedIconEntry>();
let emptyPlaceholderMat: THREE.SpriteMaterial | null = null;

function getEmptyPlaceholderMat(): THREE.SpriteMaterial {
  if (!emptyPlaceholderMat) {
    emptyPlaceholderMat = new THREE.SpriteMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
    });
    emptyPlaceholderMat.userData.__pooled = true;
  }
  return emptyPlaceholderMat;
}

function getOrCreateIconMaterial(spec: WorldStatusIconSpec): THREE.SpriteMaterial {
  const key = `${spec.icon}|${spec.badgeBg ?? ''}|${spec.badgeBorder ?? ''}|${spec.textColor ?? ''}`;
  const existing = iconCache.get(key);
  if (existing) return existing.material;

  const size = 128;
  let texture: THREE.CanvasTexture;

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;

      if (spec.badgeBg) {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, 44, 0, Math.PI * 2);
        ctx.fillStyle = spec.badgeBg;
        ctx.fill();
        ctx.restore();

        ctx.lineWidth = 7;
        ctx.strokeStyle = spec.badgeBorder ?? '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, 44, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = '900 52px system-ui, -apple-system, "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = spec.textColor ?? '#ffffff';
        ctx.fillText(spec.icon, cx, cy + 2);
      } else {
        ctx.save();
        ctx.font = '76px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = spec.textColor ?? '#ffffff';
        ctx.fillText(spec.icon, cx, cy + 4);
        ctx.restore();
      }
    }

    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
  } else {
    texture = new THREE.CanvasTexture(
      new Uint8Array([255, 255, 255, 255]) as unknown as HTMLCanvasElement,
    );
  }

  texture.userData = { ...(texture.userData ?? {}), __pooled: true };

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  material.userData.__pooled = true;

  iconCache.set(key, { texture, material });
  return material;
}

/**
 * Creates a non-raycastable world-space status sprite (initially hidden).
 */
export function createWorldStatusSprite(renderOrder = 22): THREE.Sprite {
  const sprite = new THREE.Sprite(getEmptyPlaceholderMat());
  sprite.raycast = NOOP_RAYCAST;
  sprite.renderOrder = renderOrder;
  sprite.visible = false;
  return sprite;
}

/**
 * Updates a world-space status sprite using the shared pooled CanvasTexture/Material cache.
 */
export function applyWorldStatusSprite(
  sprite: THREE.Sprite,
  spec: WorldStatusIconSpec | null,
  basePos?: [number, number, number],
): { active: boolean; scale: number; anim: WorldIconAnimMode } {
  if (!spec || !spec.icon) {
    sprite.visible = false;
    return { active: false, scale: 0.44, anim: 'none' };
  }
  const mat = getOrCreateIconMaterial(spec);
  if (sprite.material !== mat) {
    sprite.material = mat;
  }
  const scale = spec.scale ?? 0.44;
  sprite.scale.set(scale, scale, 1);
  if (basePos) {
    sprite.position.set(basePos[0], basePos[1], basePos[2]);
  }
  sprite.visible = true;
  return { active: true, scale, anim: spec.anim ?? 'none' };
}

/**
 * Animates subtle bounce / pulse motion on an active world-space status sprite at 60 FPS.
 */
export function tickWorldStatusSprite(
  sprite: THREE.Sprite,
  elapsedSec: number,
  baseY: number,
  baseScale: number,
  anim: WorldIconAnimMode,
  phaseOffset = 0,
): void {
  if (!sprite.visible) return;
  if (anim === 'bounce') {
    const hop = Math.abs(Math.sin(elapsedSec * 5.2 + phaseOffset)) * 0.14;
    sprite.position.y = baseY + hop;
    sprite.scale.set(baseScale, baseScale, 1);
  } else if (anim === 'pulse') {
    const mult = 1 + Math.sin(elapsedSec * 4.5 + phaseOffset) * 0.11;
    sprite.position.y = baseY;
    sprite.scale.set(baseScale * mult, baseScale * mult, 1);
  } else {
    sprite.position.y = baseY + Math.sin(elapsedSec * 2.6 + phaseOffset) * 0.03;
    sprite.scale.set(baseScale, baseScale, 1);
  }
}

/**
 * Disposes all pooled status icon textures and materials on engine shutdown.
 */
export function disposeWorldIconSpriteCache(): void {
  for (const entry of iconCache.values()) {
    entry.material.dispose();
    entry.texture.dispose();
  }
  iconCache.clear();
  if (emptyPlaceholderMat) {
    emptyPlaceholderMat.dispose();
    emptyPlaceholderMat = null;
  }
}
