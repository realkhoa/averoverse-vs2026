import * as THREE from 'three';

/**
 * @file bistro-3d/src/engine/WorldOverlayManager.ts
 * @brief Zero-React-reconcile 3D-to-2D projected DOM overlay manager.
 *
 * Replaces `@react-three/drei`'s <Html> cleanly without nested `ReactDOM.createRoot()`
 * mounts/unmounts, preventing React 19 commit-phase crashes and running 60 FPS projection updates
 * directly on pooled DOM nodes.
 */

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

export interface OverlayConfig {
  key: string;
  anchorObj?: THREE.Object3D;
  localOffset?: [number, number, number];
  worldPos?: [number, number, number];
  distanceFactor?: number;
  zIndexRange?: [number, number];
  center?: boolean;
  interactive?: boolean;
  contentSig: string;
  renderContent: (innerEl: HTMLDivElement) => void;
}

interface OverlayEntry {
  key: string;
  outer: HTMLDivElement;
  inner: HTMLDivElement;
  anchorObj?: THREE.Object3D;
  localOffset: [number, number, number];
  worldPos?: [number, number, number];
  distanceFactor?: number;
  zIndexRange: [number, number];
  center: boolean;
  contentSig: string;
  lastTransform: string;
  lastDisplay: string;
  lastZ: string;
}

export class WorldOverlayManager {
  private readonly container: HTMLElement;
  private readonly entries = new Map<string, OverlayEntry>();

  constructor(container: HTMLElement) {
    this.container = container;
  }

  /**
   * Synchronizes active overlays for a logical namespace/prefix or full keyed map.
   * Any existing entry whose key starts with `namespacePrefix` and is missing from `configs`
   * is removed cleanly.
   */
  syncNamespace(namespacePrefix: string, configs: OverlayConfig[]): void {
    const seen = new Set<string>();
    for (const cfg of configs) {
      seen.add(cfg.key);
      this.upsert(cfg);
    }
    for (const [key, entry] of this.entries.entries()) {
      if (key.startsWith(namespacePrefix) && !seen.has(key)) {
        entry.outer.remove();
        this.entries.delete(key);
      }
    }
  }

  removeByPrefix(prefix: string): void {
    for (const [key, entry] of this.entries.entries()) {
      if (key.startsWith(prefix)) {
        entry.outer.remove();
        this.entries.delete(key);
      }
    }
  }

  upsert(cfg: OverlayConfig): void {
    let entry = this.entries.get(cfg.key);
    if (!entry) {
      const outer = document.createElement('div');
      outer.style.cssText =
        'position:absolute;top:0;left:0;transform-origin:0 0;pointer-events:none;will-change:transform;';
      const inner = document.createElement('div');
      inner.style.position = 'absolute';
      inner.style.transform = cfg.center !== false ? 'translate3d(-50%,-50%,0)' : 'none';
      inner.style.pointerEvents = cfg.interactive ? 'auto' : 'none';
      outer.appendChild(inner);
      this.container.appendChild(outer);

      entry = {
        key: cfg.key,
        outer,
        inner,
        anchorObj: cfg.anchorObj,
        localOffset: cfg.localOffset ?? [0, 0, 0],
        worldPos: cfg.worldPos,
        distanceFactor: cfg.distanceFactor,
        zIndexRange: cfg.zIndexRange ?? [10, 1],
        center: cfg.center !== false,
        contentSig: '',
        lastTransform: '',
        lastDisplay: '',
        lastZ: '',
      };
      this.entries.set(cfg.key, entry);
    }

    entry.anchorObj = cfg.anchorObj;
    entry.localOffset = cfg.localOffset ?? [0, 0, 0];
    entry.worldPos = cfg.worldPos;
    entry.distanceFactor = cfg.distanceFactor;
    entry.zIndexRange = cfg.zIndexRange ?? [10, 1];
    entry.center = cfg.center !== false;
    entry.inner.style.transform = entry.center ? 'translate3d(-50%,-50%,0)' : 'none';
    entry.inner.style.pointerEvents = cfg.interactive ? 'auto' : 'none';

    if (entry.contentSig !== cfg.contentSig) {
      entry.contentSig = cfg.contentSig;
      cfg.renderContent(entry.inner);
    }
  }

  updateAll(camera: THREE.Camera, width: number, height: number): void {
    if (this.entries.size === 0 || width <= 0 || height <= 0) return;

    camera.updateMatrixWorld();
    const camPos = _v2.setFromMatrixPosition(camera.matrixWorld);
    const camDir = camera.getWorldDirection(_v3);
    const halfW = width * 0.5;
    const halfH = height * 0.5;

    for (const entry of this.entries.values()) {
      if (entry.anchorObj) {
        entry.anchorObj.updateWorldMatrix(true, false);
        _v1.set(entry.localOffset[0], entry.localOffset[1], entry.localOffset[2]);
        _v1.applyMatrix4(entry.anchorObj.matrixWorld);
      } else if (entry.worldPos) {
        _v1.set(entry.worldPos[0], entry.worldPos[1], entry.worldPos[2]);
      } else {
        continue;
      }

      const dist = _v1.distanceTo(camPos);
      // Check behind camera
      const dx = _v1.x - camPos.x;
      const dy = _v1.y - camPos.y;
      const dz = _v1.z - camPos.z;
      const dot = dx * camDir.x + dy * camDir.y + dz * camDir.z;
      const visible = dot > 0;
      const nextDisplay = visible ? 'block' : 'none';
      if (entry.lastDisplay !== nextDisplay) {
        entry.lastDisplay = nextDisplay;
        entry.outer.style.display = nextDisplay;
      }
      if (!visible) continue;

      _v1.project(camera);
      const sx = _v1.x * halfW + halfW;
      const sy = -_v1.y * halfH + halfH;

      let scale = 1;
      if (entry.distanceFactor !== undefined) {
        if (camera instanceof THREE.OrthographicCamera) {
          scale = camera.zoom * entry.distanceFactor;
        } else if (camera instanceof THREE.PerspectiveCamera) {
          const vFov = (camera.fov * Math.PI) / 180;
          const scaleFov = 2 * Math.tan(vFov * 0.5) * Math.max(dist, 0.001);
          scale = (1 / scaleFov) * entry.distanceFactor;
        }
      }

      const nextTransform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) scale(${scale.toFixed(4)})`;
      if (entry.lastTransform !== nextTransform) {
        entry.lastTransform = nextTransform;
        entry.outer.style.transform = nextTransform;
      }

      if (camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera) {
        const A = (entry.zIndexRange[1] - entry.zIndexRange[0]) / (camera.far - camera.near);
        const B = entry.zIndexRange[1] - A * camera.far;
        const z = `${Math.round(A * dist + B)}`;
        if (entry.lastZ !== z) {
          entry.lastZ = z;
          entry.outer.style.zIndex = z;
        }
      }
    }
  }

  dispose(): void {
    for (const entry of this.entries.values()) {
      entry.outer.remove();
    }
    this.entries.clear();
  }
}

export function elPill(
  text: string,
  opts: {
    borderColor: string;
    bg?: string;
    color?: string;
    extraClass?: string;
  },
): HTMLDivElement {
  const div = document.createElement('div');
  div.className = `rounded-xl px-2 py-0.5 text-[10px] font-bold shadow-lg whitespace-nowrap border-2 ${opts.extraClass ?? ''}`;
  div.style.background = opts.bg ?? 'var(--hud-pill-bg)';
  div.style.color = opts.color ?? 'var(--hud-pill-text)';
  div.style.borderColor = opts.borderColor;
  div.textContent = text;
  return div;
}

export function elFloatingIcon(
  icon: string,
  opts?: {
    sizePx?: number;
    extraClass?: string;
  },
): HTMLDivElement {
  const div = document.createElement('div');
  div.className = `select-none leading-none whitespace-nowrap ${opts?.extraClass ?? ''}`;
  div.style.fontSize = `${opts?.sizePx ?? 18}px`;
  div.style.filter = 'drop-shadow(0 2px 3px rgba(0, 0, 0, 0.85))';
  div.textContent = icon;
  return div;
}
