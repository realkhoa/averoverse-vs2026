-- Migration: Store Garden crop catalog and pricing in D1 for dynamic updates
CREATE TABLE IF NOT EXISTS garden_crops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  zone TEXT NOT NULL CHECK (zone IN ('annual', 'perennial', 'wetland')),
  harvest_cycles INTEGER NOT NULL,
  seed_cycles INTEGER,
  spacing_cm INTEGER NOT NULL,
  packet_size INTEGER NOT NULL,
  packet_price INTEGER NOT NULL,
  large_packet_price INTEGER NOT NULL,
  base_price_per_kg INTEGER NOT NULL,
  kg_per_plant REAL NOT NULL,
  needs_trellis INTEGER NOT NULL DEFAULT 0,
  max_harvests INTEGER NOT NULL DEFAULT 1,
  is_perennial INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO garden_crops (
  id, name, zone, harvest_cycles, seed_cycles, spacing_cm,
  packet_size, packet_price, large_packet_price, base_price_per_kg,
  kg_per_plant, needs_trellis, max_harvests, is_perennial, sort_order
) VALUES
  ('cabbage', 'Rau cải', 'annual', 25, 60, 10, 2000, 60000, 250000, 18000, 0.25, 0, 1, 0, 1),
  ('green_bean', 'Đậu que', 'annual', 20, 50, 25, 30, 45000, 190000, 32000, 0.45, 1, 4, 0, 2),
  ('tomato', 'Cà chua', 'annual', 30, 65, 40, 50, 70000, 300000, 26000, 0.85, 1, 5, 0, 3),
  ('water_spinach', 'Rau muống', 'wetland', 14, 40, 15, 500, 35000, 150000, 15000, 0.18, 0, 6, 0, 4),
  ('taro', 'Khoai môn', 'wetland', 35, NULL, 45, 20, 95000, 420000, 38000, 1.1, 0, 1, 0, 5),
  ('mango', 'Xoài Cát (Lâu năm)', 'perennial', 10, NULL, 400, 1, 480000, 2100000, 55000, 18, 0, 999, 1, 6),
  ('pomelo', 'Bưởi Da Xanh (Lâu năm)', 'perennial', 10, NULL, 400, 1, 560000, 2500000, 48000, 24, 0, 999, 1, 7),
  ('lettuce', 'Xà lách', 'annual', 18, 45, 15, 1000, 45000, 190000, 22000, 0.3, 0, 1, 0, 8),
  ('scallion', 'Hành lá', 'annual', 15, 40, 10, 1500, 50000, 210000, 24000, 0.12, 0, 5, 0, 9),
  ('carrot', 'Cà rốt', 'annual', 32, 70, 12, 1000, 65000, 280000, 20000, 0.28, 0, 1, 0, 10),
  ('cucumber', 'Dưa leo', 'annual', 22, 55, 35, 40, 55000, 230000, 21000, 1.1, 1, 5, 0, 11),
  ('bitter_melon', 'Khổ qua', 'annual', 28, 60, 40, 30, 60000, 250000, 29000, 0.95, 1, 6, 0, 12),
  ('chili', 'Ớt hiểm', 'annual', 35, 75, 35, 80, 75000, 320000, 68000, 0.35, 0, 8, 0, 13),
  ('watermelon', 'Dưa hấu', 'annual', 42, 75, 50, 25, 90000, 390000, 16000, 3.5, 0, 1, 0, 14),
  ('water_celery', 'Cần nước', 'wetland', 16, 42, 15, 600, 40000, 170000, 19000, 0.2, 0, 5, 0, 15),
  ('lotus', 'Sen lấy ngó/hạt', 'wetland', 40, 70, 50, 20, 120000, 520000, 46000, 1.3, 0, 1, 0, 16),
  ('guava', 'Ổi Lê (Lâu năm)', 'perennial', 10, NULL, 400, 1, 320000, 1450000, 30000, 16, 0, 999, 1, 17),
  ('rambutan', 'Chôm Chôm (Lâu năm)', 'perennial', 10, NULL, 400, 1, 680000, 3100000, 44000, 28, 0, 999, 1, 18),
  ('durian', 'Sầu Riêng Ri6 (Lâu năm)', 'perennial', 10, NULL, 400, 1, 1450000, 6800000, 115000, 32, 0, 999, 1, 19);
