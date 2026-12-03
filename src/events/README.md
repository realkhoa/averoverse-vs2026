# AveroVerse Community Events (`src/events/Events.tsx` & `worker/events.ts`)

## 1. Overview & Purpose
The `Events` module adds a live, Cloudflare D1-backed **Events & Quests** tab (`file-page-events`, exposed under `Pokemon/Events.tsx` in Solution Explorer and mobile quick nav). Administrators can store, schedule, toggle, and update gift packs and trackable Quest chains directly in Cloudflare D1 without code deploys, while players claim gifts and quest milestones straight into their `pokemon_trainers` and `garden_states` wallets.

## 2. Prerequisites & Dependencies
- **Runtime:** React 19, DaisyUI 5, TypeScript 5.x, Cloudflare Worker + D1 SQLite binding (`env.DB`), Vitest 3.x.
- **Zero Migrations Policy:** `worker/events.ts` automatically creates idempotent tables (`community_events`, `community_event_claims`) via `CREATE TABLE IF NOT EXISTS` on first access without modifying `migrations/`.
- **Admin Authorization:** Controlled by `isEventAdmin()` in `worker/events.ts`, strictly restricted to the authenticated `realkhoa` account.

## 3. API Routes & D1 Schema Reference
- **HTTP Endpoints (`worker/index.ts`):**
  - `GET /api/events` — Returns all active/editable events, live player quest progression, claim status, and wallet summary (`pokemonYen`, `towerTickets`, `pokemonBp`, `gardenVnd`).
  - `POST /api/events/claim` — Atomically claims `{ eventId, claimKey }` (`'direct'`, `'quest:<id>'`, or `'bonus'`) guarded by primary key `${eventId}:${ownerId}:${claimKey}`.
  - `POST /api/events/admin/save` — Admin upsert into `community_events`.
  - `POST /api/events/admin/toggle` — Admin enable/disable toggle.
  - `DELETE /api/events/admin/:id` — Admin deletion of an event and its claims.
- **Supported Repeat Cycles (`repeat_cycle` column, UTC+7):**
  - `once`: Claimable once per account/guest (`claimKey`).
  - `daily`: Automatically resets daily at `00:00` Vietnam time (`UTC+7`, scoped via `claimKey@daily:YYYY-MM-DD`).
  - `weekly`: Automatically resets every Monday at `00:00` Vietnam time (`UTC+7`, scoped via `claimKey@weekly:YYYY-WXX`).
  - `monthly`: Automatically resets on the 1st of each month (`UTC+7`, scoped via `claimKey@monthly:YYYY-MM`).
- **Supported Quest Metrics (`CommunityEventQuestMetric`):**
  - Lifetime: `always_ready`, `pokemon_starter_chosen`, `pokemon_pve_wins`, `pokemon_caught_total`, `pokemon_dex_unique`, `pokemon_tower_best`, `pokemon_tower_clears`, `pokemon_pvp_wins`, `pokemon_boss_defeats`, `pokemon_eggs_hatched`, `pokemon_raids_joined`, `garden_balance_vnd`, `garden_restaurant_served`.
  - Recurring Daily / Weekly: `pokemon_daily_pve_wins`, `pokemon_daily_catches`, `pokemon_daily_tower_clears`, `pokemon_daily_dispatches`, `pokemon_daily_egg_hatches`, `pokemon_weekly_pve_wins`, `pokemon_weekly_tower_pvp`, `pokemon_weekly_boss_raid`.

## 4. Usage Examples
```bash
# Run Event helpers unit tests
bun run test -- src/events/__tests__/events.test.ts --fileParallelism=false

# Run full workspace tests, typecheck, Vite build, and Wrangler dry-run
bun run test -- --fileParallelism=false && bun run build && bunx wrangler deploy --dry-run
```

## 5. Output Structure & Schema
- **Pre-seeded Beginner Event (`newbie-welcome-pack`):**
  - **Direct Gift:** `+100,000 ¥` (`pokemonYen`) + `+1` `tower-ticket` (Battle Tower entry ticket).
  - **Quests:** Starter chosen (`+10,000 ¥`, `+5 Ultra Ball`), 3 Pokémon caught (`+25,000 ¥`, `+5 BP`), Battle Tower F5 (`+50,000 ¥`, `+1 Tower Ticket`).
  - **Completion Bonus:** `+50,000 ¥`, `+1 Master Ball`.
- **Pre-seeded Battle Tower Conquest Event (`tower-conquest`):**
  - Idempotently tracked in `community_event_seeds` so existing D1 databases receive it without overwriting deleted/edited events.
  - **Floors 1–100 (`buildTowerConquestFirst100Quests`):** 21 curated milestones (F1, F5, F10, ..., F100) granting balanced progression rewards: Evolution Stones, Rare Candy, Berries, Nuggets, Bottle Caps, 1 Ability Patch (F80), 1 Gold Bottle Cap (F100), Bistro VNĐ, Ultra/Master Balls, BP, and PokéYen.
  - **Floors 100+ (`expandTowerConquestQuests`):** Unlimited dynamic milestones generated every 10 floors scaling PokéYen + BP cleanly (`+40,000 ¥ + 5,000 * step` up to `200,000 ¥`, `+10 BP + 1 * step` up to `40 BP`).
  - **Guaranteed Tower Rules:** Every 10 floors awards `+1 Vé Leo Tháp` (`towerTickets: 1`), and every 50 floors awards `+1 Master Ball` (`masterBalls: 1`).
- **Files:**
  - `shared/eventTypes.ts` — Shared request/response, reward, quest, and D1 view interfaces.
  - `src/events/eventHelpers.ts` — Zero-JSON reward sanitizer, formatter, metric evaluator, and schedule status resolver.
  - `worker/events.ts` — D1 table creation, Beginner Event seeding, atomic claiming, and admin CRUD.
  - `src/events/Events.tsx` — Player Events UI + built-in Admin DB Studio.

## 6. Troubleshooting & Edge Cases
- **Guest Wallet Consistency:** `Events.tsx` shares the `averoverse_garden_guest_id` localStorage key used by `PokemonGame.tsx` and `Garden.tsx`, so rewards claimed before signing in credit the exact same guest trainer row.
- **Double-Claim Prevention:** `claimCommunityEventReward` inserts `${eventId}:${ownerId}:${claimKey}` with `INSERT OR IGNORE` and requires `meta.changes > 0` before adding currency or tickets.
- **Worker Bundle Discipline:** `worker/events.ts` imports zero static `.json` catalogs, keeping the production Cloudflare Worker upload size compact.
