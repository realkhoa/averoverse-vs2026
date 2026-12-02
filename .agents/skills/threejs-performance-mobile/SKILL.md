---
name: threejs-performance-mobile
description: >-
  GPU, draw-call, and memory optimization guidelines for Three.js isometric games targeting both desktop browsers and mobile WebView/Capacitor apps. Activate when adding 3D items, floor/wall grids, particle effects, shadows, or thumbnail generators in `bistro-3d`.
---

# Three.js Performance & Mobile Optimization

## 1. Single WebGL Context Discipline
- Browsers (especially iOS WKWebView & Android WebView) strictly cap active WebGL contexts (often 4–8 max, crashing or losing context beyond limit).
- Never spawn a separate `<canvas>` WebGL context just to render item previews or mini-views when an existing renderer or reusable offscreen `WebGLRenderTarget` can capture thumbnails sequentially and clear cleanly.
- If a dedicated offscreen canvas is used temporarily during preload, generate cached `ImageBitmap`/data URLs once, then **immediately** `renderer.dispose()` and remove the temporary canvas from DOM.

## 2. Draw-Call Reduction & Resource Pooling
- Maintain a **shared `GeometryPool` & `MaterialPool`** keyed by quantized parameters (e.g. `box:1.0x0.05x1.0`, `mat:#3f2d22:r0.85`). Never instantiate `new THREE.BoxGeometry(...)` or `new THREE.MeshStandardMaterial(...)` inside per-item render loops or tile maps.
- For repeating grid elements (e.g., `14×11` `floorTiles`, `wallPanels`, grid cells, collider markers, rain drops):
  - Use `THREE.InstancedMesh` (`setMatrixAt` + `setColorAt`) so all 154 floor tiles or 25 wall panels render in **1–2 draw calls** instead of 300+ individual meshes.
- Set `matrixAutoUpdate = false` and call `updateMatrix()` once on static walls, floor perimeter, lamps, and anchored decor that never move at runtime.

## 3. Shadow Map Hygiene
- Allow **at most 1 shadow-casting `DirectionalLight`** in the scene. Point/hemisphere/ambient lights must keep `castShadow = false`.
- Keep the directional shadow camera frustum tightly fitted around the playable `14×11` restaurant footprint (`left/right/top/bottom` within `[-12, 12]`, `near = 2`, `far = 45`) and cap `shadow.mapSize` by graphics tier (`512` low, `1024` medium, `2048` high).
- Disable `castShadow` on small transparent particles, ghost previews, floor decals, and grid overlays.

## 4. Zero Per-Frame Allocations in Render Loop
- Pre-allocate scratch objects (`_vec3`, `_vec2`, `_mat4`, `_quat`, `_color`, `_raycaster`) at module scope. Never allocate `new THREE.Vector3()`, arrays, or closures inside `tick()` / `requestAnimationFrame`.
- Never run React `setState` from the 60 FPS animation loop; sync throttled HUD counters (like FPS or table countdowns) on a slow interval (`>= 250ms–500ms`) or via direct DOM refs.
