# Mutant Garden Engine & ASCII UI (`src/mutant/`)

## 1. Overview & Purpose
`src/mutant/` implements the real-time Mutant Garden cultivation, mutation-stacking, 3x3 patch synergy, Greenhouse (`9x9`), and Nursery Hybrid Cross-Breeding game system for **AveroVerse.Web**.

Adapted from **DynoFreeChat** (`MIT License, Copyright (c) 2026 Nguyen Ba Khoa`), the engine runs identically on both the authoritative **Cloudflare Worker + D1 + Durable Object (`GameSessionDO`)** backend (`worker/mutantGarden.ts`) and the pure monospace **ASCII UI** workspace (`src/pages/MutantGarden.tsx`).

## 2. Prerequisites & Dependencies
- **Runtime**: Node / Bun (`>= 1.1`), Vite + React 19, TypeScript (`tsc -b`), Cloudflare Workers (`wrangler`), Vitest.
- **Zero external UI libraries required** for the plot renderer: all cells render cleanly via fixed-width 10-character Unicode/ASCII string composition in [`mutantAscii.ts`](file:///E:/sourcecode/AveroVerse/src/mutant/mutantAscii.ts).

## 3. API & CLI / Socket Interface Reference
### HTTP REST Endpoints (`worker/index.ts`)
| Method & Path | Purpose | Auth |
| --- | --- | --- |
| `GET /api/mutant-garden/catalog` | Full static JSON catalog (66 seeds, 15 trees, 31 mutations, 30 weather events, supplies, tools) | Public |
| `GET /api/mutant-garden/state` | Loads/creates player garden synced to real-time 20m day phase, 30s polls, thirst & hazards | Bearer JWT / Cookie / `X-Guest-Id` |
| `POST /api/mutant-garden/action` | Executes one validated `{ guestId?, action: MutantGardenAction }` mutation in D1 and pushes WS updates | Bearer JWT / Cookie / `X-Guest-Id` |

### WebSocket Channel (`/api/game/ws` -> `GameSessionDO`)
- **Inbound command**: `{ type: "mutant_action", requestId?: string, action: MutantGardenActionPayload }`
- **Outbound push**: `{ type: "mutant_sync", serverTimeMs, state, season, reason }` and `{ type: "action_result", requestId, ok, actionType, actionLog, error? }`

## 4. Usage Examples
```ts
import { applyMutantGardenAction, createInitialMutantGarden } from './mutantEngine';

const now = Date.now();
let state = createInitialMutantGarden('player-1', now);
state = applyMutantGardenAction(state, { kind: 'plant', slot: 0, seed: 'carrot' }, now).state;
state = applyMutantGardenAction(state, { kind: 'water', slot: 0, tree: false }, now).state;
```

## 5. Module Layout & Output Schema
- [`mutantCatalog.ts`](file:///E:/sourcecode/AveroVerse/src/mutant/mutantCatalog.ts): Data catalogs (`SEEDS`, `TREES`, `EFFECTS`, `EVENTS`, `FERTILIZERS`, `SPRAYS`, `TOOLS`, `PRESTIGE_SHOP`), Vietnamese label maps, and state/action interfaces.
- [`mutantEngine.ts`](file:///E:/sourcecode/AveroVerse/src/mutant/mutantEngine.ts): Pure deterministic simulation (`dayPhaseAt`, `phaseEvents`, `seasonAt`, `weatherEffects`, `plotSynergyAt`, `cropSellPrice`, `settleMutantGarden`, `applyMutantGardenAction`).
- [`mutantAscii.ts`](file:///E:/sourcecode/AveroVerse/src/mutant/mutantAscii.ts): Fixed 10x6 ASCII cell renderer (`CELL_WIDTH = 10`, `CELL_INNER = 8`) for outdoor patches, trees, and 9x9 greenhouse plots.
- **D1 Persistence (`mutant_gardens`)**: Stores `(owner_id TEXT PRIMARY KEY, username TEXT, display_name TEXT, state_json TEXT, rev INTEGER, updated_at TEXT)` idempotently initialized by `ensureMutantGardenSchema`.

## 6. Troubleshooting & Edge Cases
- **Plants not advancing after planting**: By design (`WATER_CUT_RATIO = 0.15`), planted crops and trees start unwatered (`watered: false`) and only begin countdown progression once watered (which also grants the `wet` (`~` x2) mutation). Leaving an outdoor plant unwatered for `PLANT_THIRST_MS` (24 hours) marks `dead: true`.
- **Greenhouse immunity**: Greenhouse crops start automatically watered (`watered: true`), ignore outdoor 6-minute pest/disease cycles, filter out `BAD_MUTATIONS` (`burnt`, `shriveled`, `pale`), and guarantee `highquality` (`H`, `3x`).
- **Offline fallback / Mock D1 tests**: `ensureMutantGardenSchema` caches initialization and tolerates mock D1 runtimes in Vitest without requiring manual SQL migrations.
