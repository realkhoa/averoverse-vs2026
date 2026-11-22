# Mô hình chi phí & guardrail

> Bảng giá tham chiếu tại **2026-11**, nguồn: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/). Luôn kiểm tra lại bằng dashboard trước khi cam kết ngân sách — Cloudflare đổi hạn mức khá thường xuyên.

## Hai chế độ, cùng một codebase

|                | `free-safe`                                                                       | `full`                                                      |
| -------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Cần gì         | tài khoản free                                                                    | Workers Paid (**$5/tháng** tối thiểu)                       |
| Sản phẩm bật   | Workers, Static Assets, DO (SQLite), D1, KV, R2, Turnstile, Access, Rate Limiting | tất cả + Queues, Workflows, AI, Vectorize, Analytics Engine |
| Rủi ro hoá đơn | **$0** — vượt hạn mức thì request fail, không tính thêm                           | có, theo usage                                              |

Chuyển chế độ bằng đúng một biến: `GAME_MODE` (`free-safe` | `full`) trong `apps/*/wrangler.jsonc`. Không có code path nào khác.

## Chi phí biến đổi — thứ thật sự tạo hoá đơn

| Nguồn               | Đơn vị tính                                  | Vì sao nguy hiểm với game idle                                   |
| ------------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| Worker request      | mỗi request                                  | 100k/ngày free; static asset **không tính**                      |
| Worker CPU          | ms CPU                                       | Free cap **10 ms/invocation**; sim nặng là fail, không phải chậm |
| DO request          | mỗi request; **1 WS message = 1/20 request** | spam chat/click là spam request                                  |
| DO duration         | GB-second                                    | **bỏ hibernation ⇒ ~11.000 GB-s/ngày cho một socket mở**         |
| DO SQLite row write | mỗi lần ghi                                  | ghi save mỗi click = row write mỗi click                         |
| D1 row write / read | mỗi row                                      | đừng ghi D1 trong hot path                                       |
| Queues              | message (+ retry)                            | retry độc hại = nhân đôi chi phí                                 |
| Workflows           | step invocation                              | mỗi `step.do` là một lần chạy                                    |
| Workers AI          | Neuron                                       | prompt dài, gọi mỗi tick                                         |
| Vectorize           | query/upsert                                 | query mỗi frame                                                  |
| R2                  | storage + Class A/B op                       | egress **$0** — lý do dùng R2 cho asset nặng                     |

## Guardrail đã cài trong code

Không phải lời hứa — đây là các hằng số và hành vi có test:

| Guardrail                   | Vị trí                                  | Giá trị                                |
| --------------------------- | --------------------------------------- | -------------------------------------- |
| Frame tối đa                | `LIMITS.maxFrameBytes` + codec          | 16 KiB, chặn **trước** khi parse       |
| Burst + rate WS             | `LIMITS.wsBurst` / `wsRefillPerSecond`  | 5 msg / 1.5 s mỗi connection           |
| Trần connection / phòng     | `LIMITS.maxConnectionsPerRoom`          | 100                                    |
| Offline accrual cap         | `LIMITS.offlineCapMs`                   | 8 giờ, phần dư bị bỏ                   |
| Alarm chỉ khi có socket     | `PlayerFarm.alarm()`                    | không socket ⇒ không reschedule        |
| Không `COUNT(*)` mỗi action | chỉ trong workflow/leaderboard          | —                                      |
| Cache read model            | `/api/config` 60 s, leaderboard 10–30 s | —                                      |
| Idempotency receipt         | `job_receipts` (D1)                     | at-least-once không thành double-spend |
| Feature degradation         | `platform/*` trả `Result`               | thiếu binding không làm 500            |

## Ước lượng tải — 500 người chơi/ngày

Giả định thô: 30 request/người/ngày (mở game + vài lần đồng bộ), 100 WS message/người/ngày, 20 phút online/người.

| Hạng mục                  | Ước tính/ngày        | Free tier   | % dùng |
| ------------------------- | -------------------- | ----------- | ------ |
| Worker request            | 15.000               | 100.000     | 15%    |
| DO request (WS = 1/20)    | ~2.500 + 500 kết nối | 100.000     | ~3%    |
| DO duration (hibernation) | ~2–4 GB-s            | 13.000 GB-s | <0,05% |
| DO SQLite row write       | ~5.000               | 100.000     | 5%     |
| D1 row write              | ~1.000               | 100.000     | 1%     |
| R2                        | vài chục MB          | 10 GB       | <1%    |

Kết luận: với quy mô này, **free-safe là $0 và còn rất nhiều dư địa**. Chế độ `full` chỉ cần thiết vì Queues/Workflows/AI/Vectorize — không phải vì lưu lượng.

## Bắt buộc khi bật `full`

1. **Workers spend limit** ([spend management](https://developers.cloudflare.com/workers/platform/spend-management/)) — chặn invocation khi vượt ngưỡng; đặt thấp hơn ngân sách thật một bậc.
2. **Email alert** cho spend limit: cảnh báo trước khi bị chặn cứng.
3. **Budget alert cấp account** cho D1 / R2 / Queues (Workers spend limit không bao phủ các sản phẩm này).
4. **Load test trước khi tin bảng trên**: `wrangler tail` + client giả lập; đo `durationMs` và CPU thật, không đoán.
5. Review `LIMITS` mỗi khi thêm một tính năng ghi (harvest, cooking, market) — thêm một đường ghi là thêm một dòng trong bảng này.

## Quy tắc vàng

> Nếu một tính năng cần ghi ở mỗi frame hoặc mỗi click, nó phải ghi vào **DO SQLite** (hoặc buffer trong memory rồi flush theo lô), không bao giờ ghi thẳng D1/KV/Analytics.
