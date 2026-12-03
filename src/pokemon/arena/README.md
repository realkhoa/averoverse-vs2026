# AveroVerse PokeArena (`src/pokemon/PokeArena.tsx` & `src/pokemon/arena/`)

## 1. Overview & Purpose
`PokeArena` is a standalone, 100%-fair competitive Pokémon Teambuilder, Draft Board, and Simultaneous-Turn Battle Arena inside the Visual Studio 2026 `Pokemon` folder (`src/pokemon/`). Unlike progression PvE in `PokemonGame.tsx`, players can freely assemble teams of 3 or 6 from **all 1,025 Pokémon**, save/share custom Team Presets, and configure symmetric or asymmetric Fairness Rules across Solo vs AI, Local 2P, and Online PvP WebSocket rooms (`POKEMON_ARENA` Durable Object).

## 2. Prerequisites & Dependencies
- **Runtime:** Bun >= 1.x (or Node 20+), React 19, TypeScript 5.x, Vitest 3.x.
- **Data Isolation Rule:** Heavy static JSON files (`pokedexStatic.json`, `movesStatic.json`, `levelUpMovesStatic.json`) are dynamically loaded exclusively in frontend `src/pokemon/pokeArenaBuilder.ts`. Pure engine modules (`pokeArenaTiers.ts`, `pokeArenaBattleEngine.ts`) remain zero-JSON so Cloudflare Worker bundles stay compact.
- **Backend / Online PvP:** Uses existing `env.POKEMON_ARENA` Durable Object (`worker/pokemonArena.ts` delegating `/api/pokearena/*` rooms to `PokeArenaRoomHandler` in `worker/pokeArenaRoom.ts`).

## 3. Fairness Rules & URL / WebSocket Reference
- **IDE Navigation & Invite URLs:**
  - `/?tab=file-page-pokearena` -> Opens `PokeArena.tsx` directly.
  - `/?tab=file-page-pokearena&arenaRoom=<ROOM_CODE>` -> Auto-joins collaborative PvP/Spectator room `#<ROOM_CODE>`.
- **Tier Fairness Modes:**
  - `same_tier`: Enforces equal bracket (`UBER`, `OU`, `UU`, `NU`, `LC`, or `STANDARD` non-Legend/Mythical).
  - `slot_parity`: Enforces identical tier counts on both teams (e.g., `1 UBER + 2 OU + 2 UU + 1 NU`).
  - `bst_budget`: Enforces a shared cumulative Base Stat Total ceiling (e.g., `3000 BST` across 6 slots).
  - `asymmetric_tier`: Assigns distinct brackets to Seat 1 vs Seat 2 with optional `autoLevelHandicap` (`+8 Lv` per bracket step).
  - `free_open`: Uncapped free-for-all across all 1,025 species.
- **Draft & First-Pick Fairness Options:**
  - `blind_preset`, `snake_draft` (`1-2-2-2-2-2-1`), `alternating_draft` (`1-1-1-1`), and `shared_random_pool`, paired with `coin_flip` / `seat1_first` / `seat2_first`, `0..3` Ban turns per side, Unique vs Mirror picks, and automatic First-Pick swap in Bo3 / Rematch.
- **Worker Endpoints:**
  - `GET /api/pokearena/ws?room=<CODE>` — Real-time room WebSocket (`arena_update_rules`, `arena_submit_team`, `arena_set_ready`, `arena_start`, `arena_draft_ban`, `arena_draft_pick`, `arena_battle_action`, `arena_next_game`, `arena_chat`).
  - `GET /api/pokearena/room?room=<CODE>` — HTTP JSON room snapshot.

## 4. Usage Examples
```bash
# Run PokeArena tier, draft, preset, and simultaneous battle unit tests
bun run test -- src/pokemon/__tests__/pokeArena.test.ts --fileParallelism=false

# Run full workspace regression tests, typechecks, Vite build, and Worker dry-run
bun run test -- --fileParallelism=false && bun run build && bunx wrangler deploy --dry-run
```

## 5. Output Structure & Schema
- `shared/pokeArenaTypes.ts`: Shared rules, presets, draft steps, battle snapshots, and WebSocket message contracts.
- `src/pokemon/pokeArenaTiers.ts`: Automated 5-tier classifier (`UBER`, `OU`, `UU`, `NU`, `LC`), `validateArenaTeam`, `validateSingleDraftPick`, `buildDraftSequence`, and `normalizeArenaSlot`.
- `src/pokemon/pokeArenaBuilder.ts`: Client-side 1,025-Pokémon loader, `Auto Best Moves`, `localStorage` Preset CRUD (`averoverse_pokearena_presets_v1`), JSON Import/Export, Fair Team generator, and AI drafter.
- `src/pokemon/pokeArenaBattleEngine.ts`: Team Preview + Simultaneous-Turn combat engine reusing `pokemonEngine.ts` mechanics.
- `worker/pokeArenaRoom.ts`: Durable Object handler enforcing server-side team validation, Coin Flip, Draft arbitration, blind move masking, and deadline timers.

## 6. Troubleshooting & Edge Cases
- **Slot Parity Sum Mismatch:** `sanitizeRuleConfig` automatically resets invalid slot sums back to a valid `teamSize` distribution (`3` or `6`) so Draft sequences never stall.
- **BST Budget Draft Deadlock:** `validateSingleDraftPick` reserves `175` BST (minimum Pokédex BST) per remaining empty slot to prevent picking a high-BST early team that becomes impossible to complete.
- **Blind Preset Spying & Closed Team Sheet:** `PokeArenaRoomHandler` redacts opposing `seat1Slots`/`seat2Slots` during blind lobby setup and `maskBattleForViewer` hides uncommitted moves and Closed-Team-Sheet movesets during Team Preview.
