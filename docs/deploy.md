# Deploy lên Cloudflare

Scaffold chạy được **hoàn toàn offline**. Tài liệu này là đường đi từ `git clone` đến một deployment thật, theo đúng thứ tự — mỗi bước đều kiểm tra được.

## 0. Chuẩn bị

```bash
pnpm install
pnpm exec wrangler login      # mở browser, cần quyền tạo Workers/D1/R2/Queues
pnpm exec wrangler whoami     # xác nhận account + plan
```

Nếu `whoami` báo đang ở **Workers Free** mà bạn muốn bật đủ hệ sinh thái: nâng lên **Workers Paid** ($5/tháng) trong dashboard → Workers & Pages → Plans. Sau đó **đặt spend limit trước khi deploy** (xem [cost-model.md](cost-model.md)).

## 1. Tạo tài nguyên

Chạy từ thư mục `apps/api` (wrangler đọc `wrangler.jsonc` ở đó):

```bash
cd apps/api

# D1 — database chính
pnpm exec wrangler d1 create averoverse-db
#   → copy "database_id" vào apps/api/wrangler.jsonc VÀ apps/jobs/wrangler.jsonc

# KV — cấu hình/feature flag runtime
pnpm exec wrangler kv namespace create CONFIG_KV
#   → copy "id" vào kv_namespaces[0].id trong apps/api/wrangler.jsonc

# R2 — asset 3D, audio, replay
pnpm exec wrangler r2 bucket create averoverse-assets

# Queues — cần Workers Paid
pnpm exec wrangler queues create averoverse-economy
pnpm exec wrangler queues create averoverse-economy-dlq
pnpm exec wrangler queues create averoverse-telemetry
pnpm exec wrangler queues create averoverse-telemetry-dlq

# Vectorize — cần Workers Paid
pnpm exec wrangler vectorize create averoverse-lore --dimensions=768 --metric=cosine
```

`GAME_EVENTS` (Analytics Engine) tạo dataset tự động ở lần ghi đầu tiên — không cần lệnh.

Nếu chưa muốn bật `full`: bỏ qua Queues/Vectorize, đặt `GAME_MODE` = `free-safe`, và xoá (hoặc để nguyên — code sẽ tự báo `feature_disabled`) các binding tương ứng.

## 2. Sửa `wrangler.jsonc`

Hai file cần id thật: `apps/api/wrangler.jsonc` và `apps/jobs/wrangler.jsonc`.

- `d1_databases[0].database_id` → id vừa tạo
- `kv_namespaces[0].id` → id vừa tạo
- `vars.GAME_MODE` → `full` nếu đã lên Workers Paid, `free-safe` nếu không
- `vars.ENVIRONMENT` → `production`
- `vars.ALLOWED_ORIGINS` → để rỗng nếu cùng origin (khuyến nghị); chỉ điền khi API ở host khác
- `vars.ASSETS_BASE_URL` → domain public của R2 nếu asset phục vụ từ đó, ngược lại để rỗng

## 3. Secret

```bash
cd apps/api
pnpm exec wrangler secret put SESSION_SECRET   # >= 32 ký tự ngẫu nhiên
pnpm exec wrangler secret put TURNSTILE_SECRET # chỉ khi bật turnstile
pnpm exec wrangler secret put ADMIN_TOKEN      # nếu chưa dùng Cloudflare Access
```

Sinh secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

> **Windows/PowerShell:** đừng pipe secret qua `|` — PowerShell mã hoá lại stdin và secret sẽ hỏng (triệu chứng: `/api/admin/status` trả 401 dù token đúng). Ghi ra file **không có newline** rồi redirect:
>
> ```powershell
> [System.IO.File]::WriteAllText("$PWD\.artifacts\token.txt", $token)
> cmd /c "cd /d apps\api && pnpm exec wrangler secret put ADMIN_TOKEN < ..\..\.artifacts\token.txt"
> ```
>
> Secret đã set bằng `wrangler secret put` có hiệu lực ngay, không cần deploy lại.

> Không có `SESSION_SECRET` ở môi trường `production` ⇒ API trả 500 ngay khi tạo phiên (cố ý fail closed), không âm thầm dùng secret dev.

## 4. Migrate D1

```bash
pnpm db:migrate:remote
# kiểm tra
pnpm exec wrangler d1 execute averoverse-db --remote --command "SELECT name FROM sqlite_master WHERE type='table'"
```

## 5. Deploy

```bash
# Preflight: kiểm tra id tài nguyên + toolchain, không deploy gì
node scripts/deploy.mjs --dry-run

# Deploy đầy đủ: verify → migrate D1 → build web → deploy api → deploy jobs
pnpm deploy:cf

# Các biến thể
pnpm deploy:free                       # --game-mode=free-safe
node scripts/deploy.mjs --skip-verify  # CI đã chạy verify rồi
node scripts/deploy.mjs --skip-migrations
```

> Dùng `pnpm deploy:cf`, **không** phải `pnpm deploy`: `deploy` là command built-in của pnpm
> (deploy workspace package) nên sẽ báo `ERR_PNPM_NOTHING_TO_DEPLOY`. Script `deploy` vẫn có
> trong `package.json` nhưng phải gọi bằng `pnpm run deploy`.

Một script (`scripts/deploy.mjs`) là **con đường duy nhất** để deploy — dùng cho Gitea Actions, GitHub Actions hay máy cá nhân, nên ba nơi không thể lệch nhau. Xem [gitea.md](gitea.md) để cấu hình CI/CD trên Gitea.

Yêu cầu môi trường khi deploy thật:

```bash
export CLOUDFLARE_API_TOKEN=...    # Workers Scripts:Edit + D1:Edit
export CLOUDFLARE_ACCOUNT_ID=...
```

(hoặc `pnpm exec wrangler login` nếu deploy từ máy có browser.)

`apps/api` phục vụ luôn `apps/web/dist`, nên **một** deployment là đủ cho cả game lẫn API.

Kiểm tra:

```bash
curl -s https://averoverse-api.<subdomain>.workers.dev/api/health
curl -s https://averoverse-api.<subdomain>.workers.dev/api/config
```

Mở URL đó trên browser: phải thấy vườn 3D + HUD, handle khách được tạo tự động.

## 6. (Nên làm) Domain riêng + Access cho admin

1. Workers & Pages → `averoverse-api` → Settings → Domains & Routes → thêm custom domain `game.example.com`.
2. Zero Trust → Access → Applications → Self-hosted: bảo vệ `game.example.com/api/admin/*` bằng policy email/SSO.
   Khi đó `ADMIN_TOKEN` không cần nữa; handler đã chấp nhận header `cf-access-jwt-assertion`.
3. Nếu custom domain: đặt `ALLOWED_ORIGINS` = `https://game.example.com` **chỉ khi** API nằm ở host khác.

## 7. CI/CD (Gitea)

Repo chính chạy trên Gitea: `https://git.khoav4.com/Avero/averoverse`.

- `.gitea/workflows/ci.yml` — push/PR: typecheck → lint → test (gồm workerd) → build.
- `.gitea/workflows/deploy.yml` — `workflow_dispatch`, deploy thật qua `scripts/deploy.mjs`, cần secret repo:
  - `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit, D1:Edit, R2:Edit, Queues:Edit)
  - `CLOUDFLARE_ACCOUNT_ID`

Cần một `act_runner` đang online với label `ubuntu-latest`. Hướng dẫn đầy đủ (cài runner, secret, troubleshooting, deploy tay) ở [gitea.md](gitea.md).

## 8. Deployment hiện tại

| Thành phần              | Giá trị                                                                         |
| ----------------------- | ------------------------------------------------------------------------------- |
| API + web (cùng origin) | `https://averoverse-api.nbk2124-z.workers.dev`                                  |
| Worker jobs             | `averoverse-jobs` (`workers_dev` tắt — chỉ cron, queue, workflow)               |
| D1                      | `averoverse-db` — `2f398a07-a6f4-402b-90dc-d1e24fa3ccb5`                        |
| KV                      | `CONFIG_KV` — `415ec13fb7164a2face7fd22eee09f14`                                |
| R2                      | `averoverse-assets`                                                             |
| Queues                  | `averoverse-economy`, `averoverse-telemetry` + 2 DLQ                            |
| Vectorize               | `averoverse-lore` (768 chiều, cosine)                                           |
| Workflow                | `season-rollover` → `averoverse-jobs`                                           |
| Secret đã set           | `SESSION_SECRET`, `ADMIN_TOKEN` (chưa set `TURNSTILE_SECRET` nên turnstile tắt) |

Kiểm tra nhanh:

```bash
curl -s https://averoverse-api.nbk2124-z.workers.dev/api/health
curl -s https://averoverse-api.nbk2124-z.workers.dev/api/config
```

## Rollback

```bash
cd apps/api && pnpm exec wrangler rollback        # về version trước
cd ../../apps/jobs && pnpm exec wrangler rollback
```

Migration D1 **không** tự rollback. Quy tắc: mỗi migration phải tương thích ngược với code cũ (thêm cột trước, xoá cột ở lần deploy sau).
