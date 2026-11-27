# AveroVerse — Visual Studio 2026 Fluent Shell + Cloudflare Worker

## 1. Overview & Purpose
AveroVerse is a full-stack web application skeleton combining a **React + TypeScript + Tailwind CSS v4 + DaisyUI v5** frontend styled after **Microsoft Visual Studio 2026** (Fluent Design System) with a **Cloudflare Worker** backend serving both `/api/*` endpoints and the compiled static SPA via Wrangler Static Assets.

Unlike VS Code-style layouts, the UI faithfully models Visual Studio 2026's desktop shell:
- Unified Top Title Bar & Classic Menu Bar (`File`, `Edit`, `View`, `Git`, `Project`, `Build`, `Debug`, `Test`, `Tools`, `Help`) with Global Search (`Ctrl+Q`) and Fluent theme switching (`vs2026-dark`, `vs2026-tinted`, `vs2026-light`).
- Standard & Debug Toolbar with Solution Configuration (`Debug` / `Release`), Solution Platform (`Any CPU` / `x64` / `ARM64`), Start/Stop Debugging, Hot Reload, and Build/Rebuild/Clean controls.
- Left Dockable Tool Window (`Toolbox`, `Server Explorer`, `Git Changes`).
- Center Multi-Tab Document Well with breadcrumb navigation and line-numbered code editor.
- Right Dockable Tool Windows (`Solution Explorer` + `Properties` grid).
- Bottom Dockable Tool Windows (`Error List`, `Output`, `Package Manager Console` connected to `POST /api/console`).
- Classic Status Bar that transitions between ready purple and debugging orange.

## 2. Prerequisites & Dependencies
- **Bun** `>= 1.3.x` or **Node.js** `>= 20.x`
- **Wrangler** `>= 4.x` (authenticated via `wrangler login` or `CLOUDFLARE_API_TOKEN`)
- Key packages:
  - Frontend: `react`, `react-dom`, `lucide-react`, `tailwindcss`, `@tailwindcss/vite`, `daisyui`
  - Backend & Tooling: `wrangler`, `@cloudflare/workers-types`, `typescript`, `vite`, `vitest`

## 3. CLI Options & Arguments Reference
| Command | Purpose | Default / Behavior |
| :--- | :--- | :--- |
| `bun install` | Install all frontend, worker, and test dependencies | Reads `package.json` and `bun.lock` |
| `bun run dev` | Start Vite frontend dev server with `/api` proxy | Proxies `/api` to `http://127.0.0.1:8787` |
| `bun run dev:worker` | Run Cloudflare Worker locally via Wrangler | Serves Worker + `./dist` assets |
| `bun run build` | Type-check (`tsc -b`) and build production bundle | Outputs static bundle to `./dist` |
| `bun run test` | Execute Vitest unit test suite | Runs `vitest run` once |
| `bun run deploy` | Build production assets and deploy to Cloudflare Workers | Runs `bun run build && wrangler deploy` |

## 4. Usage Examples
Run unit tests and build locally:
```bash
bun run test
bun run build
```

Run local full-stack preview with Wrangler:
```bash
bun run build
npx wrangler dev
```

Deploy to Cloudflare Workers:
```bash
bun run deploy
```

## 5. Output Structure & Schema
- `worker/index.ts` — Cloudflare Worker `fetch` handler routing:
  - `GET /api/health` -> `WorkerHealthResponse` (`ok`, `service`, `ideVersion`, `colo`, `timestamp`, `runtime`)
  - `GET /api/solution` -> `SolutionResponse` (`solutionName`, `root`, `configurations`, `platforms`, `diagnostics`)
  - `POST /api/build` -> `BuildResponse` (`succeeded`, `elapsedMs`, `outputLines`, `diagnostics`)
  - `POST /api/console` -> `ConsoleCommandResponse` (`lines`, `clear`)
  - `*` (non-API) -> Served from `env.ASSETS` (`./dist`) with SPA fallback
- `shared/types.ts` — Shared TypeScript contracts between frontend and worker.
- `src/` — React + DaisyUI Visual Studio 2026 Fluent UI components.
- `wrangler.jsonc` — Wrangler configuration with `assets.directory = "./dist"` and `assets.binding = "ASSETS"`.

## 6. Troubleshooting & Edge Cases
- **Worker API offline in Vite dev mode**: Ensure `npx wrangler dev` is running on port `8787` when using `bun run dev`, or build first (`bun run build`) and browse directly via `npx wrangler dev`.
- **Wrangler authentication errors**: Run `npx wrangler whoami` to verify active OAuth/token scopes; refresh with `npx wrangler login` if needed.
- **Invalid JSON payloads**: `POST /api/build` and `POST /api/console` return HTTP `400` with a JSON error object when malformed JSON is submitted.
