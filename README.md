# AveroVerse

Web game **idle / trồng vườn + nhà hàng** (semi-automation, AFK, clicker), chạy **toàn bộ trên Cloudflare Developer Platform**: một repo, ba Worker, không server nào khác.

Repo: [git.khoav4.com/Avero/averoverse](https://git.khoav4.com/Avero/averoverse) · CI/CD: Gitea Actions ([docs/gitea.md](docs/gitea.md))

Đang chạy (production): **https://averoverse-api.nbk2124-z.workers.dev**

> Trạng thái: **scaffold khung**. Hạ tầng, protocol, Durable Object, D1, queue, workflow, cron, 3D scene và HUD đã chạy thật; **luật chơi chưa có** — đó là giai đoạn tiếp theo.

![AveroVerse scaffold](docs/screenshot.png)

```
┌──────────── apps/web (Vite + React 19 + Three.js) ────────────┐
│  scene/ (R3F, instanced plots)   ui/ (HUD, boot gate)         │
│  net/ (REST + reconnecting WS)   state/ (zustand)             │
└──────────────┬───────────────────────────────┬────────────────┘
       /api/*  │                       /ws     │
               ▼                                ▼
┌──────────── apps/api (Worker + Static Assets) ─────────────────┐
│  Hono · session cookie HMAC · rate limit · Turnstile           │
│  PlayerFarm DO (SQLite, hibernation, alarm)  ·  Lobby DO       │
│  D1 · KV · R2 · Queues · AI · Vectorize · Analytics Engine     │
└──────────────┬─────────────────────────────────────────────────┘
               │ queue
               ▼
┌──────────── apps/jobs (Worker) ────────────────────────────────┐
│  Queue consumers · Cron housekeeping · SeasonWorkflow           │
└────────────────────────────────────────────────────────────────┘
```

## Quickstart

Yêu cầu: Node ≥ 22, pnpm 10. **Không cần tài khoản Cloudflare** để chạy local — D1, KV, R2, Durable Objects và Queues đều được Miniflare mô phỏng trên đĩa.

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # Windows: copy
pnpm types          # sinh worker-configuration.d.ts (tự chạy trước typecheck)

pnpm dev            # web :5173 + api :8787 + jobs :8788
# hoặc chạy riêng:
pnpm dev:api        # lần đầu tự apply D1 migration --local
pnpm dev:web
```

Mở http://localhost:5173 — HUD hiện handle khách, trạng thái socket, và bật panel chẩn đoán (nút `⌥`) để xem feature flag thật do server công bố.

Kiểm tra nhanh API:

```bash
curl -s localhost:8787/api/health
curl -s localhost:8787/api/config
curl -s -X POST -H 'content-type: application/json' -d '{}' localhost:8787/api/session/guest
```

## Lệnh

| Lệnh                                | Việc                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm dev`                          | chạy cả 3 app song song                                                                |
| `pnpm typecheck`                    | `tsc --noEmit` toàn workspace                                                          |
| `pnpm lint` / `lint:fix`            | Biome check / autofix                                                                  |
| `pnpm test`                         | vitest: `protocol`, `game-core`, `config`, `web` (jsdom), `api` (workerd thật), `jobs` |
| `pnpm build`                        | web bundle → api/jobs `wrangler deploy --dry-run`                                      |
| `pnpm types`                        | sinh lại `worker-configuration.d.ts` từ `wrangler.jsonc`                               |
| `pnpm db:migrate:local` / `:remote` | apply D1 migrations                                                                    |
| `pnpm deploy:dry`                   | preflight: kiểm tra id tài nguyên + toolchain, không deploy                            |
| `pnpm deploy:cf`                    | verify → migrate D1 → build → deploy api + jobs (script dùng chung với Gitea Actions)  |
| `pnpm deploy:free`                  | như trên nhưng `--game-mode=free-safe`                                                 |
| `pnpm smoke:web`                    | chụp ảnh + bắt lỗi console/network bằng Chrome headless (cần dev server)               |
| `pnpm verify`                       | typecheck + lint + test + build (dùng trước khi push)                                  |

## Cấu trúc

```
apps/
  web/      Vite + React 19 + Three.js (R3F) — scene, HUD, net layer
  api/      Worker: Static Assets + Hono API + WS gateway + Durable Objects
  jobs/     Worker: Queue consumers + Cron + Workflows
packages/
  protocol/      zod schemas: WS frames, REST DTO, save envelope, queue job, token bucket
  game-core/     deterministic engine: seeded RNG, tick math, offline accrual, save migration
  config/        env resolution, feature flags, cost-guard limits
  db/            D1 migrations + row types (single source of truth)
  observability/ structured JSON logger dùng chung
docs/
  adr/           quyết định kiến trúc
  cloudflare-ecosystem.md   map từng sản phẩm Cloudflare → dùng ở đâu
  cost-model.md             chi phí + guardrail
  deploy.md                 deploy thật, từng bước
  gitea.md                  repo, runner, secret, CI/CD trên Gitea
  specs/         spec của scaffold
scripts/
  cdp-smoke.mjs  Chrome headless: chụp ảnh + bắt lỗi console/network
  deploy.mjs     script deploy duy nhất (Gitea Actions / GitHub Actions / máy cá nhân)
  ensure-web-dist.mjs
```

## CI/CD

Repo chính: **Gitea** — `https://git.khoav4.com/Avero/averoverse` ([hướng dẫn](docs/gitea.md)).

| File                          | Trigger             | Việc                                      |
| ----------------------------- | ------------------- | ----------------------------------------- |
| `.gitea/workflows/ci.yml`     | push `main`, PR     | typecheck → lint → test (workerd) → build |
| `.gitea/workflows/deploy.yml` | `workflow_dispatch` | `node scripts/deploy.mjs`                 |

Deploy **chỉ** qua `scripts/deploy.mjs`: nó kiểm tra id tài nguyên còn placeholder không, thiếu `CLOUDFLARE_*` không, rồi mới verify → migrate → build → deploy. Cùng một script cho CI và máy cá nhân nên hai đường không thể lệch nhau.

## Nguyên tắc

1. **Server authoritative, deterministic core.** `@averoverse/game-core` là hàm thuần (không IO, không `Math.random`, không `Date.now()`), chạy được ở Worker, client và test replay.
2. **Đồng bộ hoá đi qua Durable Object, dữ liệu bền vững đi qua D1.** Ghi D1 trong hot path là cách nhanh nhất để tạo hoá đơn.
3. **Feature flag suy ra từ binding thật.** `resolveFeatures()` chỉ bật một sản phẩm khi deployment thật sự có binding đó.
4. **Chi phí là ràng buộc kiến trúc.** `packages/config/src/limits.ts` là nơi duy nhất định nghĩa các ngưỡng (frame size, offline cap, connection cap).

Chi tiết: [cloudflare-ecosystem.md](docs/cloudflare-ecosystem.md) · [cost-model.md](docs/cost-model.md) · [deploy.md](docs/deploy.md) · [ADR 0001](docs/adr/0001-cloudflare-native-stack.md).

## Bảo mật — nói thẳng

- Phiên khách là **JWT HS256 trong cookie httpOnly**, ký bằng `SESSION_SECRET` ≥ 32 ký tự. Cookie chỉ chứa `playerId`, không chứa game state.
- Không có mật khẩu, không có OAuth ở giai đoạn này; `auth_kind` trong D1 đã dự phòng cho email magic-link.
- `/api/admin/*` **fail closed**: cần Cloudflare Access (header `cf-access-jwt-assertion`) hoặc `ADMIN_TOKEN` bearer; không cấu hình gì thì trả 403.
- Mọi input đi qua zod schema từ `@averoverse/protocol` trước khi chạm DO.
- Turnstile bật/tắt bằng feature flag; khi bật mà thiếu secret thì trả `feature_disabled` chứ không âm thầm cho qua.

## Giấy phép

MIT.
