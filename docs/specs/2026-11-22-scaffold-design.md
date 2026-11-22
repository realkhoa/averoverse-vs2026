# Scaffold design — AveroVerse

- **Ngày:** 2026-11-22
- **Trạng thái:** đã duyệt và đã dựng (giai đoạn khung)
- **Phạm vi:** hạ tầng + protocol + 3D scene + HUD. **Không** có luật chơi.

## 1. Mục tiêu

Dựng bộ khung cho một web game idle/trồng vườn + nhà hàng, chạy toàn bộ trên Cloudflare, sao cho:

1. `pnpm dev` chạy được trên máy sạch **không cần tài khoản Cloudflare**.
2. Mọi sản phẩm Cloudflare cần thiết đã có binding + đường code + test, không phải "để dành".
3. Luật chơi có thể thêm vào **mà không sửa hạ tầng**: thêm schema trong `game-core`, thêm action trong protocol, thêm bảng D1 nếu cần read model.
4. Chi phí được chặn bằng code, không bằng lời hứa.

## 2. Không thuộc phạm vi

- Luật chơi (cây trồng, món ăn, automation, cân bằng kinh tế).
- Art thật (GLTF trong R2), audio, animation.
- Auth email/OAuth thật, thanh toán, PvP, chat.
- Load test quy mô lớn, đa vùng.

## 3. Quyết định kiến trúc

| Chủ đề      | Quyết định                                                   | ADR                                                |
| ----------- | ------------------------------------------------------------ | -------------------------------------------------- |
| Hosting     | Workers + Static Assets, cùng origin                         | [0001](../adr/0001-cloudflare-native-stack.md)     |
| Tách Worker | `web` / `api` / `jobs` + packages thuần                      | [0002](../adr/0002-monorepo-and-worker-split.md)   |
| Save & idle | DO SQLite per player, lazy accrual, cap 8h, D1 là read model | [0003](../adr/0003-idle-accrual-and-save-model.md) |

## 4. Hợp đồng giữa các module

### `@averoverse/protocol`

- `ClientMessage` / `ServerMessage` là discriminated union zod, có `v` + `seq`; `decodeClientMessage()` là cổng duy nhất vào DO.
- `SaveEnvelope` có version riêng, `state` để mở (thuộc `game-core`).
- REST DTO + `apiErrorSchema` — một shape lỗi duy nhất cho mọi endpoint.
- `jobs.ts`: payload Queue dùng chung producer/consumer.
- `TokenBucket` thuần, inject clock.

### `@averoverse/game-core`

- `createRng(seed)` deterministic, state serialize được.
- `clampElapsed()` / `accrueRates()`: engine offline, không biết resource nào tồn tại.
- `migrateSave()`: chuỗi migration, từ chối save của build mới hơn.
- **Không** import gì từ Worker runtime ⇒ test bằng Node, replay được.

### `@averoverse/config`

- `resolveRuntimeConfig(env)` — validate một lần ở biên request.
- `resolveFeatures({ gameMode, available })` — flag = `full` **và** binding tồn tại.
- `LIMITS` — mọi ngưỡng chi phí ở một chỗ.

### `@averoverse/db`

- Migration SQL + row types. Không có ORM. Không có bảng save.

### `apps/api`

- Hono; middleware resolve config/flag/logger/requestId một lần.
- `requireSession()` đọc cookie HMAC; `requireAdmin()` fail-closed.
- `PlayerFarm` DO: WS hibernation, alarm checkpoint, SQLite save, reject action chưa có luật.
- `Lobby` DO: presence + broadcast.
- `platform/*`: adapter trả `Result`, thiếu binding ⇒ `not_bound`, không throw.

### `apps/jobs`

- Queue consumer thuần (dependency-injected) + claim receipt D1 để idempotent.
- Cron dispatch theo cron expression.
- `SeasonWorkflow`: lock → freeze → close, mỗi bước idempotent.

### `apps/web`

- R3F scene lazy-load (tách chunk Three.js khỏi shell).
- HUD DOM thuần, đọc config server; nút hành động disable có lý do.
- `GameSocket` reconnect backoff có jitter; frame server validate bằng zod.

## 5. Tiêu chí hoàn thành (đã đạt)

- [x] `pnpm install && pnpm dev` chạy được không cần Cloudflare account.
- [x] `pnpm verify` xanh: typecheck + lint + test + build.
- [x] Test workerd thật cho WS upgrade, welcome frame, ping/pong, reject action, protocol mismatch, DO snapshot, Lobby broadcast.
- [x] Test D1 qua migration thật (không schema chép tay).
- [x] Smoke test local: health, config, guest session 201 + cookie, `/api/me` 200, leaderboard 200, admin 401/200, feature_disabled 503.
- [x] `wrangler deploy --dry-run` cho cả hai Worker, tất cả binding resolve.
- [x] Không có TODO/placeholder trong code chạy; phần chưa có gameplay được đánh dấu bằng hành vi rõ ràng (`reject unknown_action`, nút disable).

## 6. Việc tiếp theo (P2/P3)

1. Content model trong `game-core`: plots, crops, recipes, automation rules + test property-based.
2. Action handlers trong `PlayerFarm`: `garden.plant`, `garden.harvest`, `restaurant.cook` + ghi save theo lô.
3. Leaderboard thật: ghi `leaderboard_entries` từ queue `match.settled`.
4. Art pass: GLTF → R2, `useGLTF` + nén Draco, thay placeholder geometry.
5. AI content: NPC thoại qua `runText` + AI Gateway, moderation trước khi lưu.
6. Observability: dashboard từ Analytics Engine, alert theo spend limit.
