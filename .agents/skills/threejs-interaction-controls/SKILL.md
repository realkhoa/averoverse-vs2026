---
name: threejs-interaction-controls
description: >-
  Three.js pointer raycasting, mobile touch vs OrbitControls disambiguation, ghost previews, and 3D-to-2D projected HTML labels. Activate when building or debugging grid placement, table selection, wall painting, or floating tooltips in `bistro-3d`.
---

# Three.js Interaction, Raycasting & World Overlays

## 1. Raycasting Targets (Floor, Walls, Stations)
- Never raycast against the entire scene graph (`raycaster.intersectObjects(scene.children, true)`) on `pointermove`. Keep explicit target arrays (`floorPlane`, `backWallPlane`, `leftWallPlane`, interactive station `Group`s).
- Disable raycasting on non-interactive visuals (particles, grid lines, ghost previews, floating badges) by setting `mesh.raycast = NOOP_RAYCAST` (`() => {}`).
- Reuse module-level `_raycaster` and `_pointerNdc = new THREE.Vector2()`. Convert client coordinates using `canvas.getBoundingClientRect()`.
- Only mark floor/wall cell hover dirty when the resolved integer `(gx, gz)` or `wallKey` actually changes, avoiding redundant preview updates.

## 2. `OrbitControls` vs Tap/Click Disambiguation (PC & Mobile Touch)
- Always guard placement/selection clicks with pointer movement distance (`hypot(upX - downX, upY - downY) <= 6` px and single pointer contact): panning/orbiting or pinch-zooming the camera must **never** accidentally place furniture or spend currency on floor tiles.
- Configure `OrbitControls` boundaries cleanly for isometric bistro framing:
  - `enableDamping = true`, `dampingFactor = 0.08`
  - Clamp `minPolarAngle`, `maxPolarAngle` (avoid flipping under the floor) and `minDistance`/`maxDistance`.

## 3. Ghost Previews & Rotation Cue
- When previewing placement in Vanilla Three.js, reuse/clone a pooled model group once per selected `assetId` rather than rebuilding geometries on every cell move.
- Apply `transparent: true`, `depthWrite: false`, and valid/invalid emissive tints (`#22c55e` vs `#ef4444`) directly to preview material clones, and dispose preview clones cleanly when deselecting.

## 4. React 19-Safe World-Projected HTML Badges
- Never call `ReactDOMRoot.unmount()` synchronously inside a React `useLayoutEffect` cleanup (React 19 forbids nested synchronous root unmount during commit).
- In Vanilla Three.js, prefer projecting world coordinates (`_v.setFromMatrixPosition(obj.matrixWorld).project(camera)`) directly into pooled DOM nodes inside a dedicated overlay container (`transform: translate3d(x, y, 0) scale(s)`) with `pointer-events: none` on wrappers — giving 60 FPS smooth tracking with zero React reconciliation overhead.
