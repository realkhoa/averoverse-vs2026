# AveroVerse ASCII Billiards (`src/bida/`)

## 1. Overview & Purpose
The `Bida` module delivers dual-mode **ASCII 8-Ball Pool** (`BidaPool.tsx`) and **Carom Libre / Bida Phang** (`BidaLibre.tsx`) inside the Visual Studio 2026 Solution Explorer (`src/bida/`) and runs seamlessly across Solo Offline play and real-time Cloudflare Durable Object collaboration (`worker/bidaRoom.ts`).

Instead of standard pull-back cue sliders, aiming uses a distinctive tactile 3-step workflow:
1. Click near the active cue ball to lock **Marker 1 (`P1`)** within `MAX_P1_RADIUS` (`16` units, including outside cushions when the cue ball sits next to a rail).
2. Click **anywhere inside or outside the table apron** to place **Marker 2 (`P2`)**, spawning an ASCII sight line cast **from `P2` through `P1`** (with pure-ASCII outer `[1]` / `[2]` and `:` cue-shaft extension outside rails when needed) without automated cheat ghost-balls.
3. Hold **`[ GIU LUC 1-100 ]`** (or `Space`) to sweep power from `1` to `100`, releasing to launch the cue ball along `normalize(P1 - P2)`.

## 2. Prerequisites & Dependencies
- **Runtime:** Bun >= 1.x (or Node 20+) with React 19, TypeScript 5.x, Vitest 3.x.
- **Backend / Collab:** Cloudflare Workers Durable Object binding `BIDA_ROOMS` (`BidaRoomDO`, migration `v4` in `wrangler.jsonc`).
- **Workspace:** Uses shared `StealthPrimitives` (`UiIcon`, `UiProgressBar`, `UiStatusDot`, `UiDivider`) and `StealthText` so it honors both Normal Mode and 70%-saturation ASCII Stealth Mode.

## 3. CLI Options & API / WebSocket Reference
- **IDE Tabs & URLs:**
  - `/?tab=file-page-bida-pool` -> Opens `BidaPool.tsx` (8-Ball Pool)
  - `/?tab=file-page-bida-libre` -> Opens `BidaLibre.tsx` (Carom Libre)
  - Optional `&bidaRoom=<ROOM_CODE>` query parameter auto-connects to the shared `BidaRoomDO` room.
- **Worker Endpoints:**
  - `GET /api/bida/ws?room=<CODE>&mode=pool|libre&collab=coop|pvp` — WebSocket upgrade for live Co-op, PvP 1v1, or Spectator sessions.
  - `GET /api/bida/room?room=<CODE>` — HTTP JSON snapshot returning current room state (`BidaRoomSnapshot`).
- **WebSocket Client Frames (`BidaClientMessage`):**
  - `bida_aim_preview` — Broadcasts transient `{ p1, p2, power, charging }` to room peers.
  - `bida_place_cue` — Repositions cue ball after a Pool scratch/foul (Ball-in-Hand).
  - `bida_shoot` — Submits `{ p1, p2, power, cueBallId }` for authoritative physics resolution.
  - `bida_join_seat` — Claims `1`, `2`, `'coop'`, or `'spectator'`.
  - `bida_reset` — Resets the rack and switches `'pool' | 'libre'` or `'coop' | 'pvp'`.
  - `bida_chat` — Sends a short chat message inside the room.

## 4. Usage Examples
```bash
# Run Bida physics, rules, and ASCII renderer unit tests
bun run test -- src/bida/ --fileParallelism=false

# Run full workspace tests + TypeScript typecheck + Vite build
bun run test -- --fileParallelism=false && bun run build
```

## 5. Output Structure & Schema
- `shared/bidaTypes.ts`: Shared contracts (`BidaMatchState`, `BidaShotInput`, `BidaRoomSnapshot`, WS unions).
- `src/bida/bidaPhysics.ts`: Deterministic 120Hz fixed-timestep sub-stepped 2D physics engine (`200x100` cloth, `BALL_RADIUS = 3.2`, elastic `e = 0.95` ball-ball, `e_rail = 0.85`, `CLOTH_DECEL = 42`, `CLOTH_LINEAR_DRAG = 0.08`).
- `src/bida/bidaRules.ts`: Initial rack builders (`16`-ball Pool / `3`-ball Libre) and turn/foul/scoring evaluators.
- `src/bida/bidaAsciiRenderer.ts`: Regulation `82x27` monospace character grid (`ASCII_PLAY_COLS = 80`, `ASCII_PLAY_ROWS = 25`).
- `worker/bidaRoom.ts`: Durable Object host validating seat turns and executing authoritative shots.

## 6. Troubleshooting & Edge Cases
- **P2 placed outside table borders or on top of P1 (`dist < 0.5`):** Clicking outside the cushions places `P2` in continuous coordinates (clipped cleanly onto the cloth sight line via ray-AABB intersection); if `dist(P1, P2) < 0.5`, `computeCastVector` returns `null` cleanly and prompts the player to separate `P1` and `P2` before shooting.
- **High-velocity break tunneling (Power 100):** `simulateShotDeterministic` subdivides steps dynamically (up to `6x` substeps per `1/120s` step) keeping maximum displacement `<= 0.35 * BALL_RADIUS`.
- **Pool Cue Scratch:** Ball `0` is respawned safely via `findNearestValidCuePlacement` without overlapping active balls and enables `needsCuePlacement` (Ball-in-Hand) unless the 8-ball was illegally pocketed simultaneously.
