# ADR 0003 — Save trong Durable Object, offline accrual lazy, D1 làm read model

- **Trạng thái:** accepted
- **Ngày:** 2026-11-22

## Bối cảnh

Game idle/trồng vườn có hai đặc điểm trái ngược:

1. **Ghi rất nhiều**: mỗi cú click, mỗi lần thu hoạch, mỗi lần nâng cấp đều đổi save.
2. **Chơi rất ít**: người chơi AFK 8 tiếng rồi quay lại, và lúc đó toàn bộ tiến trình phải được cộng đúng.

D1 tính tiền theo row write; Durable Object tính theo request + GB-second + row write SQLite. Chọn sai chỗ đặt save là chọn sai hoá đơn.

## Quyết định

1. **Save thuộc về `PlayerFarm` Durable Object**, một instance / người chơi, storage SQLite. Mọi mutation được serialize bởi DO — hai tab không thể ghi đè nhau.
2. **Offline accrual là lazy**: chỉ tính khi có người hỏi (mở WS, gọi `/snapshot`, hoặc alarm 5 phút khi đang có socket). Không có cron per-player, không có alarm vô hạn cho người đang ngủ.
3. **Cap 8 giờ** (`LIMITS.offlineCapMs`): thời gian vượt cap bị **bỏ**, không cộng dồn — vừa là thiết kế (không thưởng cho việc bỏ chơi), vừa là biên trên cho phép tính.
4. **Checkpoint tuyệt đối**: `lastAccruedAt` chỉ tiến, không bao giờ lùi; clock chạy ngược (NTP, đổi giờ máy) ⇒ 0 giây được cộng, không bao giờ âm.
5. **D1 là read model**: identity, season, leaderboard, audit, receipt idempotency. Không có bảng save.
6. **WebSocket dùng Hibernation API** (`ctx.acceptWebSocket`). Bỏ nó đi thì một socket mở 24/7 tốn ~11.000 GB-s/ngày — đốt sạch free tier trong hơn một ngày.

## Lý do

- DO cho **strong consistency** trên đúng một key (playerId) — chính xác là mô hình mà save cần.
- Lazy accrual biến chi phí từ "số người chơi × số phút" thành "số lần thật sự có người xem".
- Cap làm cho `accrueRates()` là O(số resource), không phụ thuộc thời gian vắng — cùng một hàm chạy ở client (dự đoán) và server (trọng tài).

## Hệ quả

- Save có version riêng (`SAVE_SCHEMA_VERSION`), migrate bằng chuỗi `SaveMigration` trong `game-core`; save của build mới hơn bị từ chối thay vì bị cắt cụt field.
- Mất DO storage là mất save — chấp nhận ở giai đoạn này; backup định kỳ sang R2 là việc của giai đoạn hardening.
- Bảng `leaderboard_entries` chỉ cập nhật theo lô từ queue (`match.settled`), không cập nhật từ hot path.
