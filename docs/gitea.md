# Gitea: repo, runner, CI/CD

Repo chính: `https://git.khoav4.com/Avero/averoverse` (self-hosted Gitea).
Toàn bộ CI/CD chạy bằng **Gitea Actions**; deploy thật gọi `scripts/deploy.mjs` — cùng một script với deploy tay trên máy.

## 1. Remote

```bash
git remote -v
# origin  https://git.khoav4.com/Avero/averoverse.git (fetch)
# origin  https://git.khoav4.com/Avero/averoverse.git (push)

git push -u origin main
```

Nếu chưa đăng nhập: dùng **personal access token** làm mật khẩu (Settings → Applications → Generate New Token, scope `write:repository`). Windows Git Credential Manager sẽ lưu lại sau lần đầu.

## 2. Secret cho deploy

Settings → **Actions** → **Secrets** → Add Secret:

| Tên                     | Giá trị                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | token Cloudflare, quyền **Workers Scripts:Edit**, **D1:Edit**, **R2:Edit**, **Queues:Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID trong Cloudflare dashboard (Workers & Pages → Overview)                          |

Không cần secret nào khác: `SESSION_SECRET`, `TURNSTILE_SECRET`, `ADMIN_TOKEN` được set một lần bằng `wrangler secret put` (xem [deploy.md](deploy.md) §3).

> Workflow chạy trong PR từ fork không nhận được secret — đúng như mong muốn; deploy chỉ chạy `workflow_dispatch` trên repo chính.

## 3. Runner

CI cần một **act_runner** online với label `ubuntu-latest` (đúng label trong 2 workflow).

```bash
# Trên máy chủ chạy Docker (cùng host Gitea cũng được)
docker run -d --name averoverse-runner --restart always \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$PWD/runner-data:/data" \
  -e GITEA_INSTANCE_URL=https://git.khoav4.com \
  -e GITEA_RUNNER_REGISTRATION_TOKEN=<token từ Settings → Actions → Runners> \
  -e GITEA_RUNNER_NAME=averoverse-runner-1 \
  -e GITEA_RUNNER_LABELS=ubuntu-latest:docker://gitea/runner-images:ubuntu-latest \
  gitea/act_runner:latest
```

Kiểm tra: Settings → Actions → Runners phải thấy runner **Idle**.

Yêu cầu phía server Gitea (`app.ini`):

```ini
[actions]
ENABLED = true
# Runner có cần tự cài action từ github.com hay không:
DEFAULT_ACTIONS_URL = https://github.com
```

Runner cần Internet ra `github.com` (để tải `actions/checkout`, `actions/setup-node`, `pnpm/action-setup`) và ra `api.cloudflare.com` (khi deploy).

> Không có Node 24 sẵn trong image cũng không sao: `actions/setup-node` tải Node 24 về và `pnpm/action-setup` đọc `packageManager` trong `package.json` để cài đúng pnpm 10.33.

## 4. Workflow trong repo

| File                          | Trigger                   | Việc                                                                        |
| ----------------------------- | ------------------------- | --------------------------------------------------------------------------- |
| `.gitea/workflows/ci.yml`     | push `main`, PR, dispatch | typecheck → lint → test (gồm workerd) → build                               |
| `.gitea/workflows/deploy.yml` | `workflow_dispatch`       | `node scripts/deploy.mjs` (verify → migrate D1 → build → deploy api + jobs) |

Deploy có 2 input:

- `game_mode`: `full` (Workers Paid) hoặc `free-safe` (không bao giờ phát sinh hoá đơn)
- `skip_migrations`: `true` khi migrations đã apply ở nơi khác

Repo chỉ giữ **một** bộ workflow (`.gitea/`) để CI không chạy hai lần: Gitea đọc được cả `.gitea/workflows` và `.github/workflows` tuỳ phiên bản. Nếu sau này mirror sang GitHub, copy nguyên thư mục:

```bash
mkdir -p .github && cp -r .gitea/workflows .github/workflows
```

## 5. Deploy tay (không qua runner)

```bash
pnpm deploy:dry         # preflight: kiểm tra id tài nguyên, không deploy
pnpm deploy:cf          # full: verify → migrate → build → deploy
pnpm deploy:free        # gameMode=free-safe
```

> `pnpm deploy` (không có `:cf`) là command built-in của pnpm nên sẽ báo `ERR_PNPM_NOTHING_TO_DEPLOY` — dùng `deploy:cf` hoặc `pnpm run deploy`.

Trên máy cá nhân, thay vì đặt `CLOUDFLARE_API_TOKEN` có thể dùng `pnpm exec wrangler login` (mở browser, token được lưu cục bộ).

## 6. Bảo vệ nhánh

Settings → Branches → Add rule cho `main`:

- ✅ Enable Status Check → chọn job `verify` (từ `ci.yml`)
- ✅ Block merge nếu check chưa pass
- (tuỳ chọn) Require signed commits nếu bạn dùng GPG

## 7. Troubleshooting

| Triệu chứng                                | Nguyên nhân / cách xử lý                                                                                                                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow không xuất hiện trong tab Actions | Actions chưa bật (`[actions] ENABLED = true`), hoặc file không nằm trong `.gitea/workflows/`                                                   |
| Job treo ở "Waiting for a runner"          | Không có runner online, hoặc label không khớp `ubuntu-latest`                                                                                  |
| `pnpm: command not found`                  | `pnpm/action-setup@v4` chạy trước `actions/setup-node`; kiểm tra Node có trong runner image (image `gitea/runner-images:ubuntu-latest` có sẵn) |
| Tải action lỗi 403/404                     | Runner bị chặn `github.com`; đổi `DEFAULT_ACTIONS_URL` sang mirror nội bộ hoặc cho runner ra Internet                                          |
| Deploy báo "cấu hình chưa sẵn sàng"        | `scripts/deploy.mjs` phát hiện id placeholder hoặc thiếu `CLOUDFLARE_*` — đúng thiết kế, sửa `wrangler.jsonc`/secret rồi chạy lại              |
| Deploy lỗi giữa chừng                      | Worker version cũ vẫn phục vụ; rollback: `(cd apps/api && pnpm exec wrangler rollback)`                                                        |
| `workflow_dispatch` không có nút Run       | Gitea cũ hơn 1.22 — dùng deploy tay bằng script (mục 5) hoặc nâng cấp Gitea                                                                    |
