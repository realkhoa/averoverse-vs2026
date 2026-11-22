# Hệ sinh thái Cloudflare trong AveroVerse

Mỗi sản phẩm dưới đây đều đã được **khai báo binding** và **có code chạm tới**, trừ khi ghi rõ. Cột "trạng thái" nói thật: `wired` = có đường code chạy được, `config` = binding đã khai báo nhưng chưa có đường code (chưa cần cho scaffold), `n/a` = cố tình không dùng.

| Sản phẩm                              | Binding                            | Dùng ở đâu                                                                                   | Gói                  | Trạng thái                |
| ------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------- | -------------------- | ------------------------- |
| **Workers**                           | `main`                             | `apps/api`, `apps/jobs`                                                                      | Free/Paid            | wired                     |
| **Static Assets**                     | `ASSETS`                           | phục vụ `apps/web/dist`, SPA fallback                                                        | Free, không giới hạn | wired                     |
| **Durable Objects** (SQLite)          | `PLAYER_FARM`, `LOBBY`             | save người chơi, presence/broadcast                                                          | Free (SQLite) / Paid | wired                     |
| **WebSocket Hibernation**             | —                                  | `ctx.acceptWebSocket`, `webSocketMessage`                                                    | tính theo DO request | wired                     |
| **Alarms**                            | —                                  | checkpoint accrual 5 phút khi có socket                                                      | DO duration          | wired                     |
| **D1**                                | `DB`                               | `players`, `seasons`, `leaderboard_entries`, `job_receipts`, `audit_log`, `content_versions` | Free                 | wired                     |
| **D1 migrations**                     | `migrations_dir`                   | `packages/db/migrations`                                                                     | Free                 | wired                     |
| **KV**                                | `CONFIG_KV`                        | `public-config` override, feature/balance hot-reload                                         | Free                 | wired                     |
| **R2**                                | `ASSETS_BUCKET`                    | sprite/GLTF/audio, replay archive (zero egress)                                              | Free tier            | wired                     |
| **Queues**                            | `ECONOMY_QUEUE`, `TELEMETRY_QUEUE` | hậu xử lý trận, telemetry batch                                                              | **Paid**             | wired                     |
| **Queue consumers + DLQ**             | `queues.consumers`                 | `apps/jobs`, `max_retries` + dead letter                                                     | **Paid**             | wired                     |
| **Workflows**                         | `SEASON_WORKFLOW`                  | `SeasonWorkflow`: lock → freeze → close                                                      | **Paid**             | wired                     |
| **Cron Triggers**                     | `triggers.crons`                   | housekeeping 00:00 và 03:00                                                                  | Free/Paid            | wired                     |
| **Rate Limiting**                     | `GUEST_RATE_LIMIT`                 | 10 phiên khách/IP/phút                                                                       | Free                 | wired                     |
| **Workers AI**                        | `AI`                               | `runText()` cho NPC/quest/moderation                                                         | Free neurons         | wired                     |
| **AI Gateway**                        | tham số `gateway` trong `runText`  | log/cache/rate-limit cho inference                                                           | Free                 | config                    |
| **Vectorize**                         | `LORE_INDEX`                       | `upsertLore` / `queryLore` cho codex                                                         | Paid                 | wired                     |
| **Analytics Engine**                  | `GAME_EVENTS`                      | telemetry gameplay, `writeGameplayEvent`                                                     | Paid                 | wired                     |
| **Workers Logs**                      | `observability`                    | log JSON có cấu trúc từ mọi Worker                                                           | Free/Paid            | wired                     |
| **Tail / Logpush**                    | —                                  | `wrangler tail`, log drain sang nơi khác                                                     | Paid (Logpush)       | config                    |
| **Turnstile**                         | `TURNSTILE_SECRET`                 | chống bot khi tạo phiên khách                                                                | Free                 | wired                     |
| **Cloudflare Access**                 | header `cf-access-jwt-assertion`   | bảo vệ `/api/admin/*`                                                                        | Free ≤ 50 user       | wired (fail-closed)       |
| **Cache API / edge cache**            | `cache-control`                    | `/api/config` 60s, leaderboard 10–30s                                                        | Free                 | wired                     |
| **Secrets Store / `wrangler secret`** | `.dev.vars`, `wrangler secret put` | `SESSION_SECRET`, `TURNSTILE_SECRET`, `ADMIN_TOKEN`                                          | Free                 | wired                     |
| **Workers Builds / GitHub Actions**   | `.github/workflows`                | CI + deploy                                                                                  | Free                 | wired                     |
| **Images**                            | —                                  | avatar/variant ảnh                                                                           | **Paid**             | n/a (giai đoạn art)       |
| **Stream**                            | —                                  | trailer, killcam                                                                             | **Paid**             | n/a                       |
| **Realtime (SFU)**                    | —                                  | voice chat                                                                                   | **Paid**             | n/a                       |
| **Containers**                        | —                                  | headless bot / sim nặng                                                                      | **Paid**             | n/a (khi CPU vượt 10ms)   |
| **Smart Placement**                   | —                                  | đặt Worker gần D1 khi traffic lệch vùng                                                      | Free                 | n/a (khi có traffic thật) |
| **Hyperdrive**                        | —                                  | chỉ khi cần Postgres ngoài                                                                   | Free/Paid            | n/a (YAGNI)               |
| **Workers for Platforms**             | —                                  | nếu cho người chơi viết màn chơi                                                             | **Paid**             | n/a                       |
| **Email Routing / Email Workers**     | —                                  | magic-link, email thông báo                                                                  | Free                 | n/a (khi có auth thật)    |

## Cách feature flag được suy ra

`packages/config/src/flags.ts`:

```ts
flag = gameMode === 'full' && bindingTồnTạiThật;
```

Nghĩa là: deployment `free-safe` **luôn** tắt Queues/Workflows/AI/Vectorize/Analytics, kể cả khi binding được khai báo; và deployment `full` vẫn tắt nếu binding không tồn tại. `/api/config` và `/api/admin/status` công bố đúng kết quả đó — client không bao giờ đoán.
