# ADR 0001 — Cloudflare-native stack, Workers + Static Assets

- **Trạng thái:** accepted
- **Ngày:** 2026-11-22

## Bối cảnh

Dự án tham chiếu (`DynoFreeChat`) tách frontend tĩnh trên GitHub Pages và backend trên Cloudflare Workers. Cách đó chạy được nhưng tạo hai pipeline deploy, CORS allowlist thủ công, và cookie phiên phải cấu hình `SameSite=None; Secure` vì khác origin.

Yêu cầu của AveroVerse: một web game 3D nhiều người chơi, chạy **toàn bộ** trên hệ sinh thái Cloudflare, deploy một lần, không có thành phần nào ngoài Cloudflare.

## Quyết định

1. **Frontend là Workers Static Assets**, do chính Worker API phục vụ (`assets.directory = ../web/dist`), không dùng Cloudflare Pages cho project mới.
2. `run_worker_first: ["/api/*", "/ws", "/ws/*"]` — request tĩnh không đi qua Worker script nên **miễn phí và không giới hạn**, chỉ API/WS mới tính request.
3. Dev local dùng Vite dev server (5173) proxy `/api` và `/ws` về `wrangler dev` (8787), nên browser luôn thấy **một origin** ở cả dev lẫn production.

## Lý do

- **Cùng origin** ⇒ cookie `httpOnly` + `SameSite=Lax` hoạt động không cần ngoại lệ; không CORS preflight; `wrangler dev` mô phỏng đúng môi trường production.
- **Một lần deploy** ⇒ không còn cảnh frontend deploy trước backend 5 phút và API lệch version. Protocol version được kiểm ở frame đầu tiên của WebSocket.
- **Static assets miễn phí** ([pricing](https://developers.cloudflare.com/workers/platform/pricing/)) ⇒ 3D build lớn không đội chi phí request.
- Cloudflare đã chuyển hướng project mới sang Workers; Pages vẫn tồn tại nhưng không còn là lựa chọn mặc định.

## Hệ quả

- Worker bundle phải chứa cả logic API và DO ⇒ giữ bundle nhỏ (SQL thủ công thay ORM, không import SDK nặng).
- `wrangler dev` cần thư mục `apps/web/dist` tồn tại; đã xử lý bằng `scripts/ensure-web-dist.mjs` trong `predev`/`build`.
- Muốn tách frontend sang CDN khác vẫn được: `assets` có thể bỏ, `VITE_API_BASE` trỏ sang host khác — nhưng khi đó phải bật CORS + `SameSite=None`, tức là quay lại đúng vấn đề mà quyết định này tránh.
