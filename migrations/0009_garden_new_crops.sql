-- Migration: Add 15 new crops across annual, trellis, wetland, and perennial zones
INSERT OR REPLACE INTO garden_crops (
  id, name, zone, harvest_cycles, seed_cycles, spacing_cm,
  packet_size, packet_price, large_packet_price, base_price_per_kg,
  kg_per_plant, needs_trellis, max_harvests, is_perennial, sort_order
) VALUES
  ('coriander', 'Ngò rí', 'annual', 12, 32, 10, 1200, 38000, 165000, 35000, 0.09, 0, 1, 0, 20),
  ('basil', 'Húng quế', 'annual', 14, 36, 15, 800, 42000, 180000, 40000, 0.14, 0, 6, 0, 21),
  ('garlic', 'Tỏi ta', 'annual', 34, NULL, 12, 150, 110000, 480000, 65000, 0.16, 0, 1, 0, 22),
  ('sweet_corn', 'Bắp nếp', 'annual', 30, 58, 30, 100, 68000, 290000, 22000, 0.85, 0, 2, 0, 23),
  ('sweet_potato', 'Khoai lang mật', 'annual', 38, NULL, 30, 60, 85000, 360000, 24000, 1.2, 0, 1, 0, 24),
  ('strawberry', 'Dâu tây Đà Lạt', 'annual', 26, NULL, 25, 40, 145000, 620000, 140000, 0.35, 0, 6, 0, 25),
  ('luffa', 'Mướp hương', 'annual', 24, 56, 40, 35, 52000, 220000, 24000, 1.2, 1, 6, 0, 26),
  ('pumpkin', 'Bí đỏ', 'annual', 36, 72, 50, 25, 75000, 320000, 21000, 2.8, 1, 2, 0, 27),
  ('passion_fruit', 'Chanh dây', 'annual', 32, 68, 45, 30, 95000, 410000, 38000, 1.5, 1, 7, 0, 28),
  ('water_lily', 'Bông súng', 'wetland', 20, NULL, 35, 30, 65000, 280000, 34000, 0.65, 0, 5, 0, 29),
  ('water_chestnut', 'Củ ấu', 'wetland', 38, NULL, 40, 25, 90000, 390000, 42000, 1.0, 0, 1, 0, 30),
  ('glutinous_rice', 'Lúa nếp thơm', 'wetland', 42, 45, 15, 800, 55000, 235000, 28000, 0.25, 0, 1, 0, 31),
  ('longan', 'Nhãn Xuồng (Lâu năm)', 'perennial', 10, NULL, 400, 1, 420000, 1900000, 52000, 22, 0, 999, 1, 32),
  ('star_apple', 'Vú Sữa Lò Rèn (Lâu năm)', 'perennial', 10, NULL, 400, 1, 620000, 2800000, 60000, 24, 0, 999, 1, 33),
  ('mangosteen', 'Măng Cụt (Lâu năm)', 'perennial', 10, NULL, 400, 1, 980000, 4500000, 88000, 25, 0, 999, 1, 34);
