# ADR 0002 — Monorepo pnpm, ba Worker, ranh giới theo sản phẩm

- **Trạng thái:** accepted
- **Ngày:** 2026-11-22

## Bối cảnh

Một game idle cần: phục vụ asset, một API có trạng thái realtime, và rất nhiều việc nền (queue, cron, workflow). Nhét tất cả vào một Worker là cách nhanh nhất để một đợt retry của queue ăn hết CPU budget của request người chơi.

## Quyết định

```
apps/web    bundle tĩnh, không có quyền truy cập binding
apps/api    Worker duy nhất phục vụ: assets + HTTP API + WS + Durable Objects
apps/jobs   Worker riêng: Queue consumers + Cron Triggers + Workflows
packages/*  code thuần, không biết gì về Worker runtime (trừ observability)
```

Ba ranh giới, không hơn:

| Ranh giới                | Vì sao tách                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------- |
| `web` vs `api`           | bundle browser không bao giờ chứa code server; type dùng chung nằm ở `packages/protocol`              |
| `api` vs `jobs`          | retry/backlog nền không được tranh CPU với request; `jobs` không cần serving nên `workers_dev: false` |
| `packages/*` vs `apps/*` | logic thuần (sim, protocol, config) test được bằng Node, không cần workerd                            |

## Lý do

- **CPU isolation**: Workers Free 10 ms/invocation, Paid 30 s mặc định — nhưng queue consumer chạy 100 message/lần. Tách Worker là cách duy nhất để hai loại tải không ảnh hưởng nhau.
- **Blast radius**: một bug trong consumer chỉ làm hỏng `jobs`; người chơi vẫn vào vườn được.
- **Deploy độc lập**: đổi cron không phải deploy lại DO class (và ngược lại).
- **Không tách thêm**: mỗi Worker là thêm một config, một pipeline, một chỗ để version lệch. Ba là đủ cho phạm vi hiện tại; `admin` được gộp vào `api` dưới `/api/admin/*` + Cloudflare Access.

## Hệ quả

- `apps/jobs` phải khai báo lại D1 binding (Workers không chia sẻ binding giữa script) — chấp nhận, vì migration vẫn một nguồn duy nhất ở `packages/db/migrations`.
- Không dùng service binding giữa `api` và `jobs` ở giai đoạn này: Queue đã là kênh giao tiếp có retry và idempotency; thêm service binding chỉ tăng coupling.
- Khi nào cần: nếu admin cần đọc trạng thái DO realtime, thêm `apps/admin` + service binding, và chỉ khi đó mới tách.
