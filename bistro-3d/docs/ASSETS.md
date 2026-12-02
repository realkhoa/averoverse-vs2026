# Hướng dẫn Thay thế & Nâng cấp Asset 3D (`bistro-3d`)

Hệ thống hiện tại dùng các khối **Isometric Cozy Low-Poly Procedural** để chạy nhẹ và playable ngay, nhưng toàn bộ vật thể 3D đều đi qua lớp trung gian `AssetSlot` + `ASSET_MANIFEST` để bạn có thể **thay từng model `.glb` bất kỳ lúc nào mà không sửa logic game hay code scene**.

---

## 1. Cơ chế hoạt động (`AssetSlot` + `assetManifest.ts`)

- File cấu hình trung tâm: [`src/assets/assetManifest.ts`](../src/assets/assetManifest.ts)
- Component bọc: [`src/assets/AssetSlot.tsx`](../src/assets/AssetSlot.tsx)
- Thư mục chứa file `.glb` tĩnh: `bistro-3d/public/models/`

Mỗi vật thể trong cảnh có một `AssetId` cố định trong `ASSET_MANIFEST`:

```ts
stove_tier_1: {
  id: 'stove_tier_1',
  category: 'facility',
  mode: 'procedural', // 👈 Đổi thành 'glb' khi đã có file model
  glbUrl: '/models/facilities/stove_tier_1.glb',
  scale: [1, 1, 1],
  positionOffset: [0, 0, 0],
  rotationOffset: [0, 0, 0],
  boundsMeters: [3.2, 1.8, 1.3],
  notes: 'Bếp gas Tier 1',
}
```

### Quy trình thay 1 asset chỉ với 2 bước:
1. Đặt file `.glb` vào đúng đường dẫn trong `bistro-3d/public/models/...` (ví dụ `public/models/facilities/stove_tier_1.glb`).
2. Mở `bistro-3d/src/assets/assetManifest.ts`, tìm đúng `AssetId` và đổi `mode: 'procedural'` thành `mode: 'glb'` (có thể chỉnh `scale` / `positionOffset` / `rotationOffset` nếu cần khớp kích thước).

> **Fallback an toàn:** Nếu file `.glb` bị thiếu hoặc lỗi mạng, `GlbErrorBoundary` + `Suspense` trong `AssetSlot.tsx` tự động render lại khối `procedural` để game không bao giờ bị crash hay màn hình trắng.

---

## 2. Quy chuẩn Export từ Blender (Bắt buộc cho Web + Mobile)

Để mô hình vừa khớp mặt sàn, không xoay ngược, và giữ 60fps trên mobile:

1. **Hệ tọa độ & Pivot**:
   - Up-axis: **+Y** (chuẩn glTF).
   - Mặt trước (Front) của nhân vật / tủ lạnh / quầy bar hướng về **+Z**.
   - **Pivot / Origin đặt tại đáy-tâm `(0, 0, 0)`** (ví dụ chân nhân vật, chân bàn, đáy tủ chạm đúng mặt phẳng `Y = 0`).
2. **Đơn vị đo**: `1 unit = 1 meter`. Giữ kích thước khớp cột `boundsMeters` trong bảng bên dưới.
3. **Ngân sách Đa giác & Texture (Mobile Budget)**:
   - Nội thất / Trạm lớn: `<= 1,500 – 3,000` triangles.
   - Nhân vật (Staff / Customer): `<= 2,000 – 3,500` triangles.
   - Món ăn / Đĩa / Ly / Bình hoa: `<= 300 – 800` triangles.
   - Texture (nếu không dùng vertex color): PNG/WebP tối đa `512×512` (đồ nhỏ) hoặc `1024×1024` (trạm lớn), gộp chung **1 Material / 1 Atlas** mỗi model để giảm Draw Calls.
4. **Nén Draco trước khi commit**:
   ```bash
   npx @gltf-transform/cli optimize input.glb public/models/facilities/stove_tier_1.glb --compress draco --texture-compress webp
   ```

---

## 3. Danh sách Đầy đủ Toàn bộ `AssetId` Cần Thay

### A. Cơ sở vật chất (`facilities/`)
| `AssetId` | Đường dẫn `.glb` dự kiến | `boundsMeters` `[W, H, D]` | Mô tả |
| :--- | :--- | :--- | :--- |
| `stove_tier_1` | `/models/facilities/stove_tier_1.glb` | `[3.2, 1.8, 1.3]` | Bếp gas Tier 1 (2 lò nấu) |
| `stove_tier_2` | `/models/facilities/stove_tier_2.glb` | `[3.4, 2.2, 1.3]` | Bếp inox + máy hút mùi Tier 2 |
| `stove_tier_3` | `/models/facilities/stove_tier_3.glb` | `[3.6, 2.4, 1.4]` | Bếp Fine-Dining đồng/đá Tier 3 |
| `drink_bar_tier_1` | `/models/facilities/drink_bar_tier_1.glb` | `[2.8, 1.3, 1.2]` | Quầy trà chanh Tier 1 |
| `drink_bar_tier_2` | `/models/facilities/drink_bar_tier_2.glb` | `[2.9, 1.5, 1.2]` | Quầy sinh tố & máy xay Tier 2 |
| `drink_bar_tier_3` | `/models/facilities/drink_bar_tier_3.glb` | `[3.0, 1.9, 1.25]` | Quầy Bar rượu vang Tier 3 |
| `fridge_tier_1` | `/models/facilities/fridge_tier_1.glb` | `[1.3, 2.0, 1.1]` | Tủ lạnh 60–100 kg |
| `fridge_tier_2` | `/models/facilities/fridge_tier_2.glb` | `[1.6, 2.2, 1.15]` | Tủ lạnh đôi 140–180 kg |
| `fridge_tier_3` | `/models/facilities/fridge_tier_3.glb` | `[1.9, 2.4, 1.2]` | Kho lạnh công nghiệp 220–260 kg |
| `shipping_bin` | `/models/facilities/shipping_bin.glb` | `[1.0, 0.85, 0.85]` | Thùng gỗ nhận nông sản từ Vườn |
| `pass_counter` | `/models/facilities/pass_counter.glb` | `[1.9, 0.96, 0.78]` | Quầy ra món Pass Counter nối Bếp & Sảnh ăn |
| `pass_counter_brass` | `/models/facilities/pass_counter_brass.glb` | `[1.9, 1.4, 0.8]` | Quầy ra món đèn hâm đồng cao cấp |
| `register_desk` | `/models/facilities/register_desk.glb` | `[1.5, 1.25, 0.9]` | Quầy thu ngân + máy POS |
| `register_pos_brass` | `/models/facilities/register_pos_brass.glb` | `[1.5, 1.3, 0.9]` | Quầy thu ngân POS đồng cao cấp |

### B2. Vật phẩm Kiến trúc & Decor Bếp / Phòng ăn (`decor/`)
*(Đăng ký trong `BUILD_CATALOG` tại `src/restaurant/bistroSpatialEngine.ts` và `ASSET_MANIFEST`)*

| `AssetId` | Đường dẫn `.glb` dự kiến | Khu vực | Mô tả |
| :--- | :--- | :--- | :--- |
| `decor_kitchen_wall` | `/models/decor/decor_kitchen_wall.glb` | Mọi nơi | Vách lửng gạch/gỗ ngăn mùi bếp |
| `decor_prep_island` | `/models/decor/decor_prep_island.glb` | Bếp | Đảo sơ chế thép inox 1×1m |
| `decor_copper_pot_rack` | `/models/decor/decor_copper_pot_rack.glb` | Bếp (đi xuyên) | Giá treo nồi đồng trên cao |
| `decor_spice_shelf` | `/models/decor/decor_spice_shelf.glb` | Bếp | Kệ gia vị thảo mộc |
| `decor_dish_sink` | `/models/decor/decor_dish_sink.glb` | Bếp | Bồn rửa công nghiệp 2 ngăn |
| `decor_range_hood` | `/models/decor/decor_range_hood.glb` | Bếp (đi xuyên) | Máy hút mùi đồng treo trần |
| `decor_wine_barrel` | `/models/decor/decor_wine_barrel.glb` | Bếp | Thùng rượu gỗ sồi |
| `decor_knife_board` | `/models/decor/decor_knife_board.glb` | Bếp (đi xuyên) | Bảng nam châm dao bếp Nhật |
| `decor_espresso_cart` | `/models/decor/decor_espresso_cart.glb` | Bếp | Xe đẩy pha Espresso thủ công |
| `decor_herb_box` | `/models/decor/decor_herb_box.glb` | Bếp | Khay trồng rau thơm tươi |
| `decor_chalkboard` | `/models/decor/decor_chalkboard.glb` | Mọi nơi (đi xuyên) | Bảng đen ghi thực đơn phấn |
| `decor_olive_tree` | `/models/decor/decor_olive_tree.glb` | Phòng ăn | Cây Ô-Liu chậu gốm |
| `decor_bamboo_screen` | `/models/decor/decor_bamboo_screen.glb` | Mọi nơi | Vách ngăn tre nứa |
| `decor_lantern_cluster` | `/models/decor/decor_lantern_cluster.glb` | Mọi nơi (đi xuyên) | Chùm đèn lồng ấm áp |
| `decor_brass_lamp` | `/models/decor/decor_brass_lamp.glb` | Phòng ăn | Đèn sàn đồng cổ |
| `decor_runner_rug` | `/models/decor/decor_runner_rug.glb` | Phòng ăn (đi xuyên) | Thảm dệt lối đi 2×1m |
| `decor_gramophone` | `/models/decor/decor_gramophone.glb` | Phòng ăn | Máy hát đĩa cổ phát Jazz |
| `decor_koi_fountain` | `/models/decor/decor_koi_fountain.glb` | Phòng ăn | Tiểu cảnh nước mini |
| `decor_dessert_case` | `/models/decor/decor_dessert_case.glb` | Phòng ăn | Tủ kính bánh ngọt tráng miệng |
| `decor_flower_stand` | `/models/decor/decor_flower_stand.glb` | Phòng ăn | Kệ hoa chào khách |

### B. Nội thất & Bảng tương tác (`furniture/`)
| `AssetId` | Đường dẫn `.glb` dự kiến | `boundsMeters` `[W, H, D]` | Mô tả |
| :--- | :--- | :--- | :--- |
| `dining_table` | `/models/furniture/dining_table.glb` | `[1.3, 0.85, 1.6]` | Bộ bàn ăn + 2 ghế gỗ mộc |
| `dining_table_marble` | `/models/furniture/dining_table_marble.glb` | `[1.3, 0.85, 1.6]` | Bộ bàn mặt đá cẩm thạch + ghế bọc nỉ |
| `dining_table_booth` | `/models/furniture/dining_table_booth.glb` | `[1.35, 0.95, 1.65]` | Bộ bàn Booth gỗ VIP cao cấp |
| `flower_vase` | `/models/furniture/flower_vase.glb` | `[0.24, 0.36, 0.24]` | Lọ hoa trang trí bàn (Flower Backyard buff) |
| `menu_board` | `/models/furniture/menu_board.glb` | `[0.2, 1.4, 2.0]` | Bảng Menu treo tường trái |
| `review_board` | `/models/furniture/review_board.glb` | `[0.2, 1.2, 1.6]` | Bảng Sao đánh giá treo tường trái |
| `staff_board` | `/models/furniture/staff_board.glb` | `[1.8, 1.2, 0.2]` | Bảng tuyển dụng & ca trực treo tường sau |

### C. Nhân sự 8 mẫu (`staff/`)
| `AssetId` | Đường dẫn `.glb` dự kiến | `boundsMeters` `[W, H, D]` | Mô tả |
| :--- | :--- | :--- | :--- |
| `chef_n_minh` | `/models/staff/chef_n_minh.glb` | `[0.65, 1.45, 0.65]` | Bếp Phụ Minh (N) |
| `chef_r_hung` | `/models/staff/chef_r_hung.glb` | `[0.65, 1.5, 0.65]` | Đầu Bếp Hùng (R) |
| `chef_sr_kai` | `/models/staff/chef_sr_kai.glb` | `[0.65, 1.55, 0.65]` | Bếp Trưởng Kai (SR) |
| `chef_ssr_lumiere` | `/models/staff/chef_ssr_lumiere.glb` | `[0.7, 1.65, 0.7]` | Michelin Chef Lumière (SSR) |
| `waiter_n_an` | `/models/staff/waiter_n_an.glb` | `[0.6, 1.42, 0.6]` | Phục Vụ An (N) |
| `waiter_r_linh` | `/models/staff/waiter_r_linh.glb` | `[0.6, 1.42, 0.6]` | Phục Vụ Linh (R) |
| `waiter_sr_elodie` | `/models/staff/waiter_sr_elodie.glb` | `[0.62, 1.5, 0.62]` | Quản Lý Sảnh Élodie (SR) |
| `waiter_ssr_charles` | `/models/staff/waiter_ssr_charles.glb` | `[0.65, 1.58, 0.65]` | Maître D’ Charles (SSR) |

### D. Khách hàng (`customers/`)
| `AssetId` | Đường dẫn `.glb` dự kiến | `boundsMeters` `[W, H, D]` | Mô tả |
| :--- | :--- | :--- | :--- |
| `customer_regular` | `/models/customers/customer_regular.glb` | `[0.6, 1.35, 0.6]` | Khách thường (Anh Khoa, Chị Mai, ...) |
| `customer_critic` | `/models/customers/customer_critic.glb` | `[0.6, 1.4, 0.6]` | Food Critic |
| `customer_tourist` | `/models/customers/customer_tourist.glb` | `[0.6, 1.4, 0.6]` | Khách Tây / Du khách |

### E. 10 Nhóm Món ăn (`dishes/`) — Phủ toàn bộ 31 món
31 món trong `RESTAURANT_DISHES` được gom thành 10 archetype trong [`src/assets/dishGroups.ts`](../src/assets/dishGroups.ts):

| `AssetId` | Đường dẫn `.glb` dự kiến | Các món dùng chung |
| :--- | :--- | :--- |
| `dish_soup_bowl` | `/models/dishes/dish_soup_bowl.glb` | `pho_bo`, `pho_bo_dac_biet`, `bun_rieu_cua`, `canh_chua_ca_loc`, `chao_ga_hat_sen`, `sup_bi_do` |
| `dish_rice_grill` | `/models/dishes/dish_rice_grill.glb` | `com_tam_suon`, `vit_quay_tieu`, `steak_rosemary` |
| `dish_seafood` | `/models/dishes/dish_seafood.glb` | `lobster_thermidor`, `ca_dieu_hong_hap`, `oc_hap_sa` |
| `dish_pasta` | `/models/dishes/dish_pasta.glb` | `pasta_truffle`, `mac_and_cheese` |
| `dish_platter` | `/models/dishes/dish_platter.glb` | `sushi_salmon`, `khay_pho_mai_ruou_vang` |
| `dish_bakery_pizza` | `/models/dishes/dish_bakery_pizza.glb` | `pizza_bo_pho_mai`, `banh_mi_bo_toi_pho_mai`, `banh_mat_ong_bo` |
| `dish_salad` | `/models/dishes/dish_salad.glb` | `salad_cai_xoong` |
| `dish_tea_juice` | `/models/dishes/dish_tea_juice.glb` | `tra_dao_cam_sa`, `nuoc_rau_ma`, `nuoc_ep_dua_hau`, `tra_hoa_nhai_mat_ong`, `tra_hoa_qua_mat_ong` |
| `dish_smoothie_boba` | `/models/dishes/dish_smoothie_boba.glb` | `sinh_to_dau`, `sua_tuoi_kem_trung`, `tra_sua_kem_cheese` |
| `dish_wine_dessert` | `/models/dishes/dish_wine_dessert.glb` | `ruou_vang_bordeaux`, `kem_sau_rieng`, `kem_phong_lan` |

*(Muốn tách riêng từng món lẻ thành `.glb` riêng sau này: chỉ cần thêm key mới vào `AssetId` & `ASSET_MANIFEST`, rồi trỏ `DISH_VISUAL_MAP[dishId].archetype` sang key đó.)*

---

## 4. Tên Animation Clip chuẩn cho Skinned `.glb`

Khi export nhân vật có xương (Rigged) trong `.glb`, hãy đặt tên Action/Clip đúng theo bảng `animationMap` đã khai báo sẵn trong `assetManifest.ts`:

- **Staff (`STAFF_ANIMS`)**: `Idle`, `Walk`, `Cook`, `Mix`, `Carry`, `Tired`
- **Customer (`CUSTOMER_ANIMS`)**: `SitIdle`, `Eat`

Sau khi đổi `mode: 'glb'` cho nhân vật có animation, bạn có thể nâng cấp `GlbModelInstance` trong `AssetSlot.tsx` dùng `useAnimations(gltf.animations, groupRef)` để kích hoạt `actions[clipName]?.reset().fadeIn(0.2).play()` dựa trên `pose.anim`.

---

## 5. Checklist kiểm tra sau khi thay Asset mới

1. Mở dev server (`npm run dev`), kiểm tra không có lỗi 404 hay WebGL warning trong Console.
2. Kiểm tra nhân vật đứng đúng trên mặt sàn (`Y = 0`), không bị lơ lửng hay chìm chân.
3. Kiểm tra hướng mặt: khi đầu bếp nấu (`facingAngle = Math.PI`), đầu bếp phải quay mặt về phía bếp (`-Z`); khi phục vụ bưng đồ, khay hướng về phía trước hướng đi.
4. Bật Chrome DevTools / SpectorJS kiểm tra tổng số **Draw Calls <= 60** và kích thước file `.glb` sau Draco.
