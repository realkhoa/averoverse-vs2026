-- Migration: Add 12 Western-cuisine crops for Restaurant & Market diversity
INSERT OR REPLACE INTO garden_crops (
  id, name, zone, harvest_cycles, seed_cycles, spacing_cm,
  packet_size, packet_price, large_packet_price, base_price_per_kg,
  kg_per_plant, needs_trellis, max_harvests, is_perennial, sort_order
) VALUES
  ('rosemary', 'Hương thảo (Rosemary)', 'annual', 20, NULL, 20, 120, 68000, 290000, 120000, 0.15, 0, 8, 0, 35),
  ('thyme', 'Cỏ xạ hương (Thyme)', 'annual', 18, NULL, 15, 300, 62000, 265000, 135000, 0.1, 0, 8, 0, 36),
  ('parsley', 'Mùi tây (Parsley)', 'annual', 14, 36, 12, 1000, 45000, 195000, 55000, 0.14, 0, 4, 0, 37),
  ('spinach', 'Cải bó xôi (Spinach)', 'annual', 16, 42, 15, 800, 48000, 210000, 48000, 0.24, 0, 3, 0, 38),
  ('broccoli', 'Bông cải xanh (Broccoli)', 'annual', 28, 60, 35, 150, 72000, 310000, 44000, 0.65, 0, 1, 0, 39),
  ('beetroot', 'Củ dền đỏ (Beetroot)', 'annual', 30, 64, 15, 400, 58000, 250000, 36000, 0.38, 0, 1, 0, 40),
  ('baby_potato', 'Khoai tây bi (Baby Potato)', 'annual', 32, NULL, 25, 80, 88000, 380000, 32000, 1.1, 0, 1, 0, 41),
  ('asparagus', 'Măng tây xanh (Asparagus)', 'annual', 36, NULL, 25, 50, 150000, 650000, 145000, 0.42, 0, 6, 0, 42),
  ('zucchini', 'Bí ngòi xanh (Zucchini)', 'annual', 22, 54, 45, 30, 76000, 325000, 42000, 1.4, 1, 6, 0, 43),
  ('wine_grape', 'Nho làm vang (Wine Grape)', 'annual', 38, NULL, 50, 20, 180000, 780000, 110000, 1.6, 1, 8, 0, 44),
  ('watercress', 'Cải xoong (Watercress)', 'wetland', 14, NULL, 12, 900, 46000, 195000, 52000, 0.18, 0, 6, 0, 45),
  ('lemon', 'Chanh vàng Tây (Lâu năm)', 'perennial', 10, NULL, 400, 1, 540000, 2450000, 68000, 20, 0, 999, 1, 46);
