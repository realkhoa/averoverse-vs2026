# AveroVerse Workspace Agent Rules

## 1. Repository Boundaries (Strict)
- Never edit `migrations/`, `src/market/`, `worker/market.ts`, root `package.json`, or `bun.lock` unless the user explicitly asks to modify them.
- Source-of-truth spatial & tycoon logic lives in `src/restaurant/bistroSpatialEngine.ts` and `src/restaurant/restaurantEngine.ts`; reuse them directly via `@averoverse-spatial` and `@averoverse-restaurant` aliases in `bistro-3d/` instead of duplicating rules or formulas.

## 2. Three.js & `bistro-3d` Guidelines
When creating, refactoring, or optimizing anything inside `bistro-3d/src/scene/`, `bistro-3d/src/assets/`, or `bistro-3d/src/hud/BuildThumbnailStudio.tsx`:
- Always consult the workspace skills under `.agents/skills/`:
  - `.agents/skills/threejs-vanilla-core/SKILL.md` — Vanilla `three` + `three/addons/...` architecture (`https://threejs.org/manual/#installation`), renderer lifecycle, camera/controls, GLTF loading, and mandatory GPU resource `.dispose()`.
  - `.agents/skills/threejs-performance-mobile/SKILL.md` — Geometry/material pooling, `InstancedMesh` for `14×11` tiles & wall panels, single-WebGL-context discipline, tight shadow frustums, and mobile DPR/FPS budgeting.
  - `.agents/skills/threejs-interaction-controls/SKILL.md` — Raycasting, drag-threshold guards for `OrbitControls` vs click/tap placement, and React 19-safe 2D world overlays.
- Keep `bistro-3d` HUD overlays (React + Tailwind) decoupled from the 3D scene loop: high-frequency 60 FPS transforms (agents, particles, rain, hover cursors) must mutate Three.js objects directly rather than triggering React state reconciles.
