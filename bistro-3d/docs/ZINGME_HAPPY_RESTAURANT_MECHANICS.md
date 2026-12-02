# Nghiên Cứu Gameplay & Cơ Chế *Nhà Hàng Vui Vẻ* (Zing Me / Restaurant City) — Bài Học Áp Dụng Cho `AveroVerse Bistro 3D`

Tài liệu này phân tích các cơ chế cốt lõi đã tạo nên sức hút của dòng webgame mạng xã hội **Nhà Hàng Vui Vẻ** trên **Zing Me** (và phiên bản *Restaurant City* quen thuộc với cộng đồng Việt Nam giai đoạn 2010–2013), đồng thời đối chiếu trực tiếp với hệ thống hiện tại của **`averoverse` (`bistro-3d` + `src/restaurant/`)** để chọn lọc các mechanic nên học hỏi, nâng cấp và những bẫy thiết kế cần tránh.

---

## 1. Tổng quan Core Loop của *Nhà Hàng Vui Vẻ*

Vòng lặp kinh doanh cốt lõi của *Nhà Hàng Vui Vẻ* giữ chân người chơi nhờ sự kết hợp giữa **quản lý thời gian (Time-Management)**, **xây dựng sáng tạo (Sandbox Builder)** và **tương tác xã hội (Social Hangout)**:

```text
Khách bước vào cửa (theo Popularity & Sao)
   │
   ▼
Chọn bàn & Ngồi xuống ──► Gọi món (từ Thực đơn đang bật + Kho nguyên liệu)
   │
   ▼
Đầu bếp chế biến ──► Phục vụ bưng ra bàn (tính đường đi & tốc độ thực tế)
   │
   ▼
Khách ăn xong & Trả tiền + XP / Điểm Sao / Điểm Thông thạo món
   │
   ▼
Để lại Bát đĩa bẩn / Vết bẩn ──► Chủ quán / Nhân viên / Bạn bè dọn rửa ──► Bàn sạch đón khách mới
```

---

## 2. Phân Tích 8 Mechanic Đặc Trưng & Đối Chiếu Với `averoverse`

### 2.1. Dọn Bàn, Rửa Bát & Vệ Sinh Quán (Cleanliness Loop)
- **Cách *Nhà Hàng Vui Vẻ* làm**:
  - Sau khi khách ăn xong, bàn không tự sạch ngay mà còn **bát đĩa bẩn** (thỉnh thoảng phát sinh rác trên sàn).
  - Bàn bẩn không thể đón khách mới; rác tích tụ làm tụt chỉ số **Vệ sinh / Độ hài lòng**.
  - Tạo ra một nhịp bấm tay rất "sướng": khi quán đông, người chơi có thể tự click thu dọn đĩa bẩn nhanh, hoặc nâng cấp Bồn rửa / phân công nhân viên dọn bàn.
- **Hiện trạng ở `averoverse`**:
  - Hiện tại khi `eatRemainingSec <= 0` (`src/restaurant/restaurantEngine.ts`), bàn tự động reset về `empty` ngay.
  - Vật phẩm `decor_dish_sink` (*Bồn Rửa Công Nghiệp*) mới chỉ là decor tăng `+5 Ambience`, chưa có chức năng gameplay riêng.
- **Gợi ý học hỏi**:
  - Thêm trạng thái bàn `dirty` (tồn tại ngắn hoặc cần dọn 1 click của chủ quán / waiter tự chạy qua `dish_sink` rửa trong ~1.5s).
  - Nếu có `dish_sink` đặt trong bếp: Waiter/Chef dọn bàn nhanh hơn + cộng điểm vệ sinh/XP nhẹ khi chủ quán click phụ dọn.

---

### 2.2. Thể Lực Nhân Viên (Stamina) & Cho Ăn Hồi Sức
- **Cách *Nhà Hàng Vui Vẻ* làm**:
  - Mỗi nhân viên có thanh **Thể lực (Energy/Stamina)** tụt dần khi nấu và chạy bàn. Khi về `0%`, nhân viên dừng làm việc để nghỉ.
  - Hai cách hồi phục tạo ra chiến thuật quản lý:
    1. **Nghỉ miễn phí**: nhân viên tạm ngừng phục vụ vài giây/phút để tự hồi.
    2. **Cho ăn đồ ăn nhẹ / nước uống**: hồi ngay 25%–100% thể lực để chạy kịp giờ cao điểm.
- **Hiện trạng ở `averoverse`**:
  - Đã có hệ thống Gacha nhân viên (`N/R/SR/SSR`), nâng sao/level, đổi ca (`toggle_shift`), và trạng thái `unpaid` (`💤 0.5x`) nếu thiếu tiền trả lương cuối chu kỳ.
- **Gợi ý học hỏi**:
  - Thay vì chỉ có `unpaid`, có thể thêm **thanh Hứng Khởi / Thể lực** tiêu hao nhanh hơn trong cửa sổ **Rush Hour**.
  - Chủ quán có thể bấm **"Mời cà phê / Tiếp sức"** (hoặc tận dụng `espresso_cart` trong bếp) để buff nhân viên tăng tốc độ tạm thời trong giờ cao điểm.

---

### 2.3. Thông Thạo Món Ăn Theo Số Đĩa Đã Bán (Dish Mastery Lv.1 → Lv.10)
- **Cách *Nhà Hàng Vui Vẻ* làm**:
  - Mỗi món trong thực đơn có cấp độ riêng tăng dần dựa trên **tổng số phần đã bán**.
  - Đạt từng mốc Mastery (Lv.1 → Lv.10 / Royal) sẽ tăng **giá bán / điểm kinh nghiệm (GP)** và mở khóa **phần thưởng trang trí độc quyền** (tượng, cúp trưng bày).
- **Hiện trạng ở `averoverse`**:
  - Đã lưu sẵn `totalDishSales` và `cycleDishSales` trong `RestaurantState`, nhưng công thức chế biến & giá bán sau khi mở khóa món vẫn giữ cố định.
- **Gợi ý học hỏi (Rất dễ làm vì đã có sẵn data!)**:
  - Tính trực tiếp `dishMasteryLevel` từ `totalDishSales[dishId]` (ví dụ mốc `10 / 30 / 80 / 150 / 300` đĩa → Lv.1 đến Lv.5).
  - Mỗi cấp Mastery tăng thêm `+4%` giá bán hoặc `+5%` cơ hội Tip, hiển thị ngôi sao mastery ngay trong thẻ món của `MenuPanel`.

---

### 2.4. Hệ Thống Nguyên Liệu Liên Kết Vườn – Chợ – Bạn Bè
- **Cách *Nhà Hàng Vui Vẻ* làm**:
  - Món ăn yêu cầu nguyên liệu; game kết hợp **tự trồng ở vườn sau nhà** + **mua chợ ngẫu nhiên** + **trao đổi/tặng quà hàng ngày với bạn bè**.
  - Chính sự phụ thuộc này khiến người chơi phải cân đối thực đơn xoay quanh nguyên liệu mình tự sản xuất được thay vì chỉ chạy món đắt nhất.
- **Điểm mạnh đã có ở `averoverse`**:
  - `averoverse` đã kế thừa xuất sắc trụ cột này bằng hệ sinh thái **Vườn (Garden Plots / Pond / Coop) → Shipping Bin → Tủ Lạnh → Nhà hàng** và **Chợ Market động theo cung/cầu thực tế**, kèm tính năng `autoRestockFromMarket` và cảnh báo món đang bán lỗ.
- **Gợi ý mở rộng thêm**:
  - Thêm mục **Đơn hàng đặc biệt / Món hot trong ngày từ Chợ**: khi nguồn cung nông sản nào đang rẻ trên Market, gợi ý người chơi chọn làm **Daily Special** để tối ưu biên lợi nhuận.

---

### 2.5. Trang Trí Quán Gắn Với Hiệu Ứng Tương Tác Thực Tế (Functional Decor)
- **Cách *Nhà Hàng Vui Vẻ* làm**:
  - Người chơi say mê mua từng viên gạch lát sàn `1×1`, từng mảng giấy dán tường, bàn ghế, cây xanh, máy hát, hồ cá vì:
    1. Không gian thể hiện cá tính riêng.
    2. Đặt đúng món chức năng (máy hát, tiểu cảnh, quạt/máy lạnh, vách ngăn) giúp khách bớt sốt ruột hoặc tăng sức hút (**Popularity**).
- **Hiện trạng ở `averoverse`**:
  - Đã có lưới `14×11`, mua & đặt từng viên gạch `1×1`, từng mảng giấy dán tường `1m`, thuật toán tính **Ambience (5 nhóm có chống lạm phát trùng lặp)**, và quy tắc **Ám mùi bếp** (dùng `range_hood` hoặc `kitchen_half_wall` để chắn mùi).
- **Gợi ý học hỏi**:
  - Mở rộng cơ chế "vùng ảnh hưởng quanh đồ vật" (giống như *Ám mùi bếp* đang làm rất hay):
    - Bàn đặt gần `vintage_gramophone` (Máy Hát Đĩa) hoặc `koi_fountain` (Tiểu Cảnh Nước): khách **giảm 20% tốc độ tụt kiên nhẫn**.
    - Bàn đặt gần `brass_floor_lamp` / `izakaya_lantern_cluster`: tăng **tỷ lệ Tip** vào giờ tối / cao điểm.

---

### 2.6. Tương Tác Xã Hội Với Hàng Xóm / Bạn Bè (Social Visit Mechanics)
- **Cách *Nhà Hàng Vui Vẻ* làm**:
  - Yếu tố giữ người chơi quay lại hàng ngày trên Zing Me chính là sang nhà bạn bè:
    1. **Phụ dọn dẹp / rửa bát giúp bạn** → cả hai cùng nhận thưởng nhỏ (Tiền / XP).
    2. **Thuê avatar bạn bè làm nhân viên** trong quán mình (tạo cảm giác gắn kết cộng đồng).
    3. **Gửi quà nguyên liệu miễn phí hàng ngày** hoặc ghé xem thực đơn / cách bài trí quán của top server.
- **Hiện trạng ở `averoverse`**:
  - Đã có danh sách `neighbors` và chế độ ghé thăm `enterVisit(ownerId)` (hiện đang là read-only xem quán hàng xóm).
- **Gợi ý học hỏi**:
  - Biến chế độ ghé thăm hàng xóm thành **tương tác thật (giới hạn N lượt/ngày để chống farm)**:
    - Nút **"Giúp dọn quán / Chúc đắt khách"** khi đang thăm nhà hàng xóm → chủ quán nhận +1 lượt buff kiên nhẫn/khách VIP, người ghé thăm nhận thưởng nhỏ (Tiền hoặc 1 nguyên liệu ngẫu nhiên / mảnh vé Gacha).
    - Nút **"Sao chép cảm hứng" / Thả tim quán** để tạo bảng xếp hạng Nhà hàng được yêu thích nhất.

---

### 2.7. Mở Rộng Mặt Bằng Quán Theo Mốc Cấp Độ (Floor Expansion)
- **Cách *Nhà Hàng Vui Vẻ* làm**:
  - Ban đầu người chơi chỉ có phòng ăn nhỏ chật chội (~6×6 ô). Khi đạt Lv.3, Lv.6, Lv.10... mới mở rộng tường ra rộng hơn để kê thêm bàn và phân khu bếp – sảnh – VIP. Cảm giác "cơi nới mặt bằng" mang lại động lực cày cấp cực mạnh.
- **Hiện trạng ở `averoverse`**:
  - Toàn bộ sàn `14×11` đã mở sẵn ngay từ đầu, giới hạn tăng trưởng chủ yếu nằm ở số bàn tối đa (`12` bàn) và Tier thiết bị.
- **Gợi ý học hỏi**:
  - Có thể giữ khu trong nhà `14×11` gọn nhẹ lúc đầu (ví dụ mở khóa dần khu sân hiên / Patio ngoài trời 3–4 hàng ô ở Lv.5+ cho bàn ngoài trời + cổng hoa `flower_arch_stand` + tiểu cảnh nước!).

---

### 2.8. Cẩm Nang & Nhiệm Vụ Dẫn Dắt Tân Thủ (Quest Progression)
- **Cách *Nhà Hàng Vui Vẻ* làm**:
  - Có nhân vật hướng dẫn dẫn từng bước: mua 1 bàn → kê bếp → chọn món → phục vụ vị khách đầu tiên → ghé nhà 1 người bạn.
  - Chuỗi nhiệm vụ chia thành: **Nhiệm vụ khởi nghiệp (Onboarding)** + **Nhiệm vụ lặp lại / Thử thách phục vụ**.
- **Hiện trạng ở `averoverse`**:
  - Đã có checklist **Điều kiện Mở cửa** cực trực quan bên góc phải trong Build Mode và 3 quest cơ bản (`q_serve_10`, `q_market_5`, `q_gacha_3`).
- **Gợi ý học hỏi**:
  - Bổ sung hệ thống **Mốc Thử Thách Theo Sao / Cấp Nhà Hàng** (ví dụ: Đạt 40 Ambience, Bán 50 tô Phở Bò, Mở 3 món trong Menu, Xây vách ngăn bếp) để luôn có mục tiêu ngắn hạn rõ ràng.

---

## 3. Những Điểm Của Zing Me Cần Tránh Khi Làm Bản Hiện Đại (`averoverse`)

1. **Tránh rào cản "Bắt buộc ép bạn bè mới nâng cấp được" (Social Gate)**:
   - Game Zing Me ngày xưa hay khóa mở rộng quán bắt buộc phải mời 5–10 người bạn, gây ức chế nếu người chơi muốn chơi một mình hoặc trên mobile app.
   - *Cách làm đúng cho `averoverse`*: Dùng hệ thống **AI Bot Neighbors** và tiền game làm đường tiến triển chính; bạn bè thật là phần thưởng cộng thêm (buff/tặng quà).
2. **Tránh giật lag & chờ server ở thao tác Build / Quản lý nhỏ**:
   - Đã khắc phục bằng Optimistic UI, Build nháp local (lưu 1 lần), Cache A\* theo chữ ký layout và Hot State trên `GameSessionDO`.
3. **Tránh trừng phạt quá nặng khi offline (Idle Punishment)**:
   - Tránh việc người chơi đi ngủ dậy thấy 100% khách bỏ về làm tụt sao về `1.0★`. Cần giữ nút **Đóng/Mở quán** chủ động và giới hạn mức tụt sao/sự cố khi offline.

---

## 4. Ma Trận Ưu Tiên Học Hỏi Cho Roadmap Tiếp Theo

| Ưu tiên | Tính năng đề xuất | Công sức triển khai | Tác động trải nghiệm |
|---|---|---|---|
| **P1 (Làm ngay, cực hợp data sẵn có)** | **Dish Mastery Lv.1–Lv.5** dựa trên `totalDishSales` sẵn có (+% giá bán / Tip + huy hiệu trong `MenuPanel`) | Thấp | Cao — tạo lý do nấu lặp và nâng cấp thực đơn |
| **P1** | **Buff vùng ảnh hưởng cho Decor** (máy hát đĩa / hồ cá giảm tụt kiên nhẫn bàn kề cạnh; đèn lồng / đèn đồng tăng Tip) | Thấp | Cao — mua decor có chiều sâu chiến thuật |
| **P2** | **Tương tác Ghé Thăm Hàng Xóm** (Giúp dọn quán / Thả tim / Tặng quà hàng ngày cho `neighbors` trong `enterVisit`) | Trung bình | Rất cao — kích hoạt chất "Zing Me social" |
| **P2** | **Trạng thái Bàn Bẩn (`dirty`) & Công dụng thật cho `dish_sink`** (click dọn nhanh hoặc nhân viên ra bồn rửa) | Trung bình | Cao — tăng nhịp tương tác tay & chiều sâu bếp |
| **P3** | **Nhịp Tiếp Sức Nhân Viên (Stamina / Mời cà phê Rush Hour)** + **Khu Sân Hiên Patio mở rộng theo Level** | Cao | Cao — mở rộng mục tiêu Mid/Late-game |
