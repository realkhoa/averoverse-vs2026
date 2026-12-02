# AveroVerse Bistro 3D — Isometric Cozy Low-Poly Web Client

Phiên bản **3D Web (Isometric Cozy Low-Poly)** của game Nhà hàng **AveroVerse Bistro**, chạy trực tiếp trên nền dữ liệu, ví VNĐ, đồng hồ server 12 phút và Thị trường động (**Source of Truth**) của dự án chính **AveroVerse** (`worker/` + Cloudflare D1 + `GameSessionDO`).

## Kiến trúc & Source of Truth

- **Database & Market Logic giữ nguyên 100%** tại backend của `averoverse`:
  - `GET /api/game/catalog`, `GET /api/game/state`
  - `POST /api/restaurant/action`, `GET /api/restaurant/visit`
  - `GET /api/market`, `POST /api/market/trade`
  - `WS /api/game/ws` (`GameSessionDO` đẩy `state_sync` mỗi 2.5s)
  - `POST /api/auth/login`, `POST /api/auth/register` (dùng chung tài khoản D1; mặc định vào màn hình đăng nhập, hỗ trợ **Ghi nhớ tài khoản** và chỉ khởi động game sau khi xác thực).
- **Module tính toán dùng chung**: import trực tiếp các hàm thuần từ `../src/restaurant/restaurantEngine.ts`, `../src/market/marketEngine.ts`, `../shared/types.ts` (không nhân đôi logic ROI/baseline/catalog).
- **Asset 3D dạng module hóa**: hiện dùng procedural low-poly mesh, xem [`docs/ASSETS.md`](./docs/ASSETS.md) để thay thế từng file `.glb` sau này.

## Chạy Local

1. Cài dependencies cho `bistro-3d`:
   ```bash
   cd bistro-3d
   npm install
   ```
2. **Mặc định kết nối Production (`https://avero.khoav4.com`)**:
   - Chạy `npm run dev` (mở `http://localhost:5174`) → ứng dụng mặc định mở **Màn hình Đăng nhập**, dùng tài khoản AveroVerse tại `https://avero.khoav4.com`.
3. **Nếu muốn trỏ về Worker local (`http://127.0.0.1:8787`)**:
   - Ở thư mục gốc `d:\Project\averoverse`: chạy `npx wrangler dev` (cổng `8787`).
   - Tại màn hình đăng nhập hoặc trong modal Tài khoản, mở **Cài đặt máy chủ** và đổi URL sang `http://127.0.0.1:8787` (hoặc đặt `VITE_API_BASE_URL=http://127.0.0.1:8787` trong `bistro-3d/.env`).

## Lệnh Build & Test

```bash
npm run test   # Chạy Vitest unit tests (visualDirector & SDK)
npm run build  # TypeScript check + Vite production bundle
```

## Lộ trình Mobile (Later)

- Toàn bộ lưu trữ, audio unlock, và app-resume sync được tách qua [`src/platform/platformAdapter.ts`](./src/platform/platformAdapter.ts).
- Camera `OrbitControls`, DPR cap (`[1, 1.5]` trên touch device), single-shadow light và Bottom Sheet HUD đã tối ưu cho màn hình cảm ứng để sau này đóng gói **PWA / Capacitor (iOS & Android)** mà không cần viết lại codebase.
