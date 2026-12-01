# AveroVerse — Visual Studio 2026 Fluent Shell & Full-Stack Cloudflare Platform

## 1. Overview & Purpose
**AveroVerse** (`averoverse-vs2026`) is a full-stack web platform combining a **React 19 + TypeScript + Tailwind CSS v4 + DaisyUI v5** frontend modeled after **Microsoft Visual Studio 2026** with a **Cloudflare Workers + D1 + R2 + Durable Objects** backend (`worker/index.ts`).

Each interactive application module lives inside the Visual Studio Document Well (`EditorWell.tsx`) as a designable file (`Code` / `Design` toggle), alongside classic IDE tool windows (`Solution Explorer`, `Properties`, `Server Explorer`, `Toolbox`, `Error List`, `Output` with global D1 server logs, `Package Manager Console`, and `Ctrl+P` Quick Open).

### Major Subsystems
- **Visual Studio 2026 Fluent Shell (`src/App.tsx`, `src/components/`)**:
  - 3 Fluent themes (`vs2026-dark`, `vs2026-tinted`, `vs2026-light`), dockable left/right/bottom tool windows, URL query-state persistence (`src/utils/urlState.ts`), toast/drawer notifications, and synthesized Web Audio chimes.
- **Independent Auth & Global Activity Logs (`worker/auth.ts`, `worker/logs.ts`)**:
  - Cloudflare D1 user accounts (`users`) using PBKDF2-SHA256 password hashing and HMAC-SHA256 session tokens (HttpOnly cookie, `Authorization: Bearer`, and WebSocket `?token=`), with guest identity fallback (`X-Guest-Id`) and global audit logging (`server_logs`).
- **Real-Time WebSocket Chat (`src/pages/Chat.tsx`, `worker/chatRoom.ts`)**:
  - Persistent D1 chat rooms (`general`, `averoverse-dev`, `garden-ops`, custom rooms) powered by `ChatRoomDO` WebSockets (`/api/chat/ws`) with online presence, 50-message history, `@mention` highlighting, inline replies, emoji reactions, and R2 `[img]...[/img]` attachments.
- **1-Hour Ephemeral R2 Dropbox (`src/pages/Dropbox.tsx`, `worker/dropbox.ts`)**:
  - Authenticated file uploads (up to `95 MiB`) stored in Cloudflare R2 (`DROPBOX_BUCKET`) with D1 metadata, signed expiring download URLs, optional 4–8 digit PIN locks, offline SVG QR codes, and automatic 5-minute Cron purge (`*/5 * * * *`).
- **Pure Client-Side Media Converter (`src/pages/Converter.tsx`, `src/converter/`)**:
  - Zero-server browser conversion pipeline prioritizing Native Canvas (images) and WebCodecs GPU / Stream Copy (`mediabunny`), with `@ffmpeg/ffmpeg` WASM (`core-mt` / `core`) fallback and 1-click export to 1-hour Dropbox.
- **Developer Toolbox (`src/pages/DevTools.tsx`)**:
  - Client-side JSON formatter/minifier/key-sorter, JWT inspector, Base64/SHA-256/Color utilities, and live Regex tester.
- **Bistro Simulation Ecosystem — Garden, Restaurant, Market & Wiki (`src/pages/Garden.tsx`, `Restaurant.tsx`, `Market.tsx`, `Wiki.tsx`)**:
  - **Garden (`src/garden/`)**: Shared 12-minute server world clock (`garden_world`, `rainy`/`dry` seasons), 46 D1 crops (`annual`, `perennial`, `wetland`), plot attachments, Farm Worker automation, Fish Pond, Chicken/Duck Coops, Cow Barn + cheese crafting, and 4 World Exploration zones (`src/garden/worldEngine.ts`).
  - **Bistro Restaurant (`src/restaurant/restaurantEngine.ts`, `worker/restaurant.ts`)**: 3-column restaurant simulator sharing `balanceVnd` and cycle with Garden, featuring fridge inventory, dish unlocking/menus, staff gacha, upgrades, ROI dashboard, and neighbor visits.
  - **Dynamic Market & 10 Bot Farmers (`src/market/marketEngine.ts`, `worker/market.ts`, `worker/bots.ts`)**: Server-wide supply/demand pricing (`0.30x`–`1.45x` multiplier, EMA baseline, 15% bid-ask spread, floor-streak crash mechanics) stabilized once per settled cycle by 10 automated bot farmers.
  - **Authoritative Game WebSocket (`worker/gameSession.ts`)**: Per-player `GameSessionDO` (`/api/game/ws`) pushing real-time `welcome`, `state_sync`, `mutant_sync`, and `action_result` frames.
- **Mutant Garden — ASCII Edition (`src/pages/MutantGarden.tsx`, `src/mutant/`, `worker/mutantGarden.ts`)**:
  - Real-time mutation-stacking cultivation with 20-minute day/dusk/night/dawn cycles, 3x3 patch synergies, 9x9 Greenhouse (81 slots), Nursery hybrid cross-breeding, Seed Maker, Prestige upgrades, and 10x6 monospace ASCII cell rendering.
- **Leaderboard & P2P Mutant Seed Exchange (`src/pages/Leaderboard.tsx`, `worker/leaderboard.ts`)**:
  - Server rankings across Mutant Garden, Bistro, and Stock Paper Trading, plus Daily Quests and a D1 P2P Mutant Seed Marketplace.
- **Vietnamese Stock Market Workspace (`src/stock/`, `shared/vpsParser.ts`, `worker/stock*.ts`)**:
  - Live HOSE/HNX/UPCOM quotes & VN-Index/VN30/HNX-Index via VPS (`bgapidatafeed.vps.com.vn` direct or Worker relay with deterministic fallback), interactive SVG OHLCV charts (`1m`–`3M`) via DNSE Chart API, ticker-filtered news feeds (Simplize, Vietstock, CafeF, VnEconomy), D1 ticker comments, Paper Trading (`100,000,000 VND` starting cash), Sector Treemap, QuickAccess 3-level order book, and local price alerts.

---

## 2. Prerequisites & Dependencies
- **Bun** `>= 1.3.x` (or **Node.js** `>= 20.x`)
- **Wrangler** `>= 4.x` (authenticated via `wrangler login` or `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`)
- **Cloudflare Bindings** (configured in `wrangler.jsonc`):
  - `ASSETS`: `./dist` static SPA bundle (`run_worker_first: ["/api/*"]`)
  - `DB`: Cloudflare D1 database (`averoverse-db`) with SQL migrations in `migrations/`
  - `DROPBOX_BUCKET`: Cloudflare R2 bucket (`averoverse-dropbox`)
  - `CHAT_ROOMS`: Durable Object (`ChatRoomDO`)
  - `GAME_SESSIONS`: Durable Object (`GameSessionDO`)
  - `triggers.crons`: `["*/5 * * * *"]`
- **Key Packages (`package.json`)**:
  - Frontend & Media: `react`, `react-dom`, `lucide-react`, `tailwindcss`, `@tailwindcss/vite`, `daisyui`, `@ffmpeg/ffmpeg`, `@ffmpeg/util`, `mediabunny`, `qrcode-generator`
  - Backend & Tooling: `wrangler`, `@cloudflare/workers-types`, `typescript`, `vite`, `vitest`

---

## 3. Repository Structure
```text
├── .gitea/workflows/deploy.yml  # CI/CD: test -> build -> wrangler deploy on main
├── migrations/                  # D1 SQL migrations (0001_auth .. 0010_garden_western_crops)
├── music/                       # Ambient MP3 themes for Garden (Wet/Dry) & Restaurant
├── public/_headers              # COOP/COEP headers for static asset hosting
├── scripts/scratch/             # Local diagnostic scripts (e.g. probe-stock-feeds.ts)
├── shared/
│   ├── types.ts                 # Shared TypeScript contracts (API, WS, Game, Stock, Auth)
│   └── vpsParser.ts             # Shared VPS stock & market index payload parser
├── src/
│   ├── App.tsx                  # Visual Studio 2026 Fluent Shell root
│   ├── components/              # IDE docks, toolbars, modals, EditorWell, StatusBar
│   ├── converter/               # Fast Canvas/WebCodecs + ffmpeg.wasm argument builder
│   ├── garden/                  # Garden simulation, CropIcon, and World Exploration engine
│   ├── hooks/                   # useBackgroundMusic hook
│   ├── market/                  # Dynamic supply/demand & floor-streak pricing engine
│   ├── mutant/                  # Mutant Garden catalog, deterministic engine, ASCII UI
│   ├── pages/                   # Interactive module pages rendered inside EditorWell
│   ├── restaurant/              # Bistro simulation, recipes, staff gacha, ROI dashboard
│   ├── services/workerApi.ts    # Typed frontend HTTP/WS client
│   └── stock/                   # PriceBoard, StockChart, CommunityFeed, Treemap, QuickAccess
├── tests/worker.test.ts         # Vitest unit & integration test suite
└── worker/                      # Cloudflare Worker, D1 services, R2 Dropbox & Durable Objects
```

---

## 4. CLI Commands & Workflows
| Command | Purpose | Behavior |
| :--- | :--- | :--- |
| `bun install` | Install dependencies | Reads `package.json` and `bun.lock` |
| `bun run dev` | Start Vite dev server | Serves SPA and proxies `/api` to `http://127.0.0.1:8787` |
| `bun run dev:worker` | Run Worker locally | Runs Wrangler dev server with D1/R2/DO bindings |
| `bun run build` | Type-check & bundle | Runs `tsc -b && vite build` outputting to `./dist` |
| `bun run test` | Run test suite | Executes `vitest run` across `tests/worker.test.ts` |
| `bun run deploy` | Build & deploy | Runs `bun run build && wrangler deploy` |

### Common Local Workflows
Run tests and build:
```bash
bun run test
bun run build
```

Apply D1 migrations locally and preview full-stack with Wrangler:
```bash
npx wrangler d1 migrations apply averoverse-db --local
bun run build
npx wrangler dev
```

---

## 5. Worker API & WebSocket Endpoints (`worker/index.ts`)
| Group | Endpoints | Notes |
| :--- | :--- | :--- |
| **IDE & Health** | `GET /api/health`, `GET /api/solution`, `POST /api/build`, `POST /api/console`, `GET/POST /api/logs` | Worker runtime info, solution tree, MSBuild output, console cmdlets, D1 activity logs |
| **Auth** | `GET /api/auth/me`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout` | PBKDF2 + HMAC session cookie & Bearer token |
| **Chat** | `GET/POST /api/chat/rooms`, `GET /api/chat/users`, `WS /api/chat/ws` | D1 rooms + `ChatRoomDO` real-time messaging |
| **Dropbox (R2)** | `GET /api/dropbox/files`, `POST /api/dropbox/upload`, `DELETE /api/dropbox/files/:id`, `GET /api/dropbox/download/:id` | Auth-gated 1h ephemeral R2 storage, signed links, optional PIN |
| **Game Protocol & WS** | `GET /api/game/protocol`, `GET /api/game/catalog`, `GET /api/game/state`, `WS /api/game/ws` | Unified catalog, state hydration, and `GameSessionDO` WebSocket sync |
| **Garden & Bistro** | `GET /api/garden/crops`, `GET /api/garden/world-items`, `GET /api/garden/me`, `POST /api/garden/action`, `GET /api/garden/visit`, `POST /api/restaurant/action`, `GET /api/restaurant/visit` | Authoritative D1 actions (`POST /api/garden/save` is deprecated `410`) |
| **Dynamic Market** | `GET /api/market`, `POST /api/market/trade` | Live cycle pricing, history, and unified Market buy into Bistro fridge |
| **Mutant Garden** | `GET /api/mutant-garden/catalog`, `GET /api/mutant-garden/state`, `POST /api/mutant-garden/action` | Authoritative Mutant Garden simulation & D1 persistence |
| **Leaderboard & P2P** | `GET /api/leaderboard`, `GET /api/mutant/market`, `POST /api/mutant/market/list`, `POST /api/mutant/market/buy` | Cross-game rankings & P2P Mutant Seed Exchange |
| **Stock Market** | `GET /api/stock/board`, `GET /api/stock/inspect`, `GET/POST /api/stock/comments`, `GET /api/stock/portfolio`, `POST /api/stock/portfolio/order` | Live VPS/DNSE market data, RSS/Simplize news, D1 comments & Paper Trading |

---

## 6. Module Documentation & Troubleshooting
- **Module READMEs**:
  - [Media Converter (`src/converter/README.md`)](src/converter/README.md)
  - [Mutant Garden (`src/mutant/README.md`)](src/mutant/README.md)
  - [Scratch Utilities (`scripts/scratch/README.md`)](scripts/scratch/README.md)
- **Worker API offline in Vite dev mode**: Start `bun run dev:worker` (`npx wrangler dev`) on port `8787` alongside `bun run dev`, or build first (`bun run build`) and serve directly via `npx wrangler dev`.
- **D1 / R2 bindings in local dev**: Ensure `averoverse-db` migrations in `migrations/` are applied locally (`wrangler d1 migrations apply averoverse-db --local`) before testing auth, chat rooms, or game endpoints.
- **Direct client overwrites disabled**: `POST /api/garden/save` intentionally returns HTTP `410` and `POST /api/market/trade` rejects `side: "sell"` — all mutations must go through authoritative action endpoints or `/api/game/ws`.
