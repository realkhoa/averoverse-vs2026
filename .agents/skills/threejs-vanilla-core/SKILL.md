---
name: threejs-vanilla-core
description: >-
  Core architecture and lifecycle rules for Vanilla Three.js (r174+) following the official Three.js manual installation pattern (`three` + `three/addons/...`). Activate when initializing a WebGLRenderer, scene graph, OrbitControls, GLTFLoader, resize handling, animation loops, or migrating away from R3F/Drei wrappers.
---

# Three.js Vanilla Core Architecture (`three@0.174+`)

Use direct `three` ESM imports rather than React-Three wrappers whenever possible, keeping 3D rendering imperative and decoupled from UI state frameworks.

## 1. Standard Imports (`https://threejs.org/manual/#installation`)
- Always import core classes from `'three'` and addons from `'three/addons/...'` (never install third-party `three-orbitcontrols` or deprecated `examples/js/` scripts):
  - `import * as THREE from 'three';`
  - `import { OrbitControls } from 'three/addons/controls/OrbitControls.js';`
  - `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';`
  - `import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';` (only if Draco-compressed `.glb` assets exist).

## 2. Renderer & Resize Lifecycle
- Clamp pixel ratio for battery/thermal safety on Retina & mobile:
  `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprMax));`
- Configure color management and tone mapping once at init:
  - `renderer.outputColorSpace = THREE.SRGBColorSpace;`
  - `renderer.toneMapping = THREE.ACESFilmicToneMapping;`
  - `renderer.toneMappingExposure = 1.05;`
- Observe the container with `ResizeObserver` (updating `camera.aspect`, `camera.updateProjectionMatrix()`, and `renderer.setSize(w, h, false)`).
- Clamp frame delta time in the render loop (`const dt = Math.min(rawDelta, 0.1)`) so tab-switch spikes never explode movement or physics.
- When `fpsLimit > 0` or demand rendering is active, throttle redraws and only call `controls.update()` when needed.

## 3. Mandatory GPU Resource Disposal
JavaScript GC does **not** release WebGL buffers or textures. Every dynamically created scene, sub-assembly, or procedural mesh that is destroyed must explicitly release GPU memory:
1. Traverse the `THREE.Object3D` subtree.
2. Call `geometry.dispose()` on non-shared geometries.
3. Call `material.dispose()` and dispose attached maps (`map`, `normalMap`, `roughnessMap`, `emissiveMap`) on non-shared materials.
4. On teardown, call `controls.dispose()` and `renderer.dispose()`.
5. Never share-dispose cached geometries/materials registered in a shared asset pool.

## 4. GLB Loading & Procedural Fallbacks
- Load `.glb` files once via a cached `GLTFLoader` singleton returning `Promise<THREE.Group>`.
- Clone cached scenes with `.clone(true)` only for scene transforms, while **keeping geometry/material references shared** across instances unless per-instance tinting/opacity is required (in which case clone material only when needed and dispose that clone on unmount).
- Always attach `castShadow` / `receiveShadow` intentionally on static/character meshes and keep fallback procedural factories lightweight.
