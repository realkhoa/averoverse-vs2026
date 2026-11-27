-- Migration: Store World Exploration items, categories, drop weights, and pricing in D1
CREATE TABLE IF NOT EXISTS garden_world_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('wild_veg', 'herb', 'aquatic', 'material')),
  unit TEXT NOT NULL DEFAULT 'kg',
  base_price_vnd INTEGER NOT NULL,
  min_qty REAL NOT NULL,
  max_qty REAL NOT NULL,
  locations_json TEXT NOT NULL,
  activities_json TEXT NOT NULL,
  drop_weight INTEGER NOT NULL DEFAULT 10,
  rainy_bonus REAL NOT NULL DEFAULT 1.0,
  dry_bonus REAL NOT NULL DEFAULT 1.0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO garden_world_items (
  id, name, category, unit, base_price_vnd, min_qty, max_qty,
  locations_json, activities_json, drop_weight, rainy_bonus, dry_bonus, sort_order
) VALUES
  ('wild_pennywort', 'Rau má', 'wild_veg', 'kg', 38000, 0.6, 1.6, '["community_forest","primary_forest"]', '["forage_wild_veg"]', 26, 1.0, 1.3, 1),
  ('wild_gynura', 'Rau bầu đất', 'wild_veg', 'kg', 42000, 0.6, 1.5, '["community_forest","primary_forest"]', '["forage_wild_veg"]', 24, 1.0, 1.0, 2),
  ('wild_physalis', 'Rau tầm bóp', 'wild_veg', 'kg', 48000, 0.5, 1.4, '["community_forest","primary_forest"]', '["forage_wild_veg"]', 20, 1.0, 1.25, 3),
  ('wild_peperomia', 'Rau càng cua', 'wild_veg', 'kg', 55000, 0.5, 1.3, '["community_forest","primary_forest"]', '["forage_wild_veg"]', 18, 1.35, 1.0, 4),
  ('wild_fern', 'Rau dớn', 'wild_veg', 'kg', 65000, 0.4, 1.2, '["community_forest","primary_forest"]', '["forage_wild_veg"]', 12, 1.35, 1.0, 5),

  ('herb_plantago', 'Mã Đề', 'herb', 'kg', 85000, 0.4, 0.9, '["primary_forest"]', '["forage_herb"]', 26, 1.0, 1.0, 6),
  ('herb_eclipta', 'Cỏ mực', 'herb', 'kg', 95000, 0.4, 0.9, '["primary_forest"]', '["forage_herb"]', 24, 1.0, 1.0, 7),
  ('herb_phyllanthus', 'Diệp hạ châu', 'herb', 'kg', 115000, 0.3, 0.8, '["primary_forest"]', '["forage_herb"]', 20, 1.0, 1.0, 8),
  ('herb_passiflora', 'Lạc Tiên', 'herb', 'kg', 130000, 0.3, 0.8, '["primary_forest"]', '["forage_herb"]', 18, 1.0, 1.0, 9),
  ('herb_dandelion', 'Bồ Công Anh', 'herb', 'kg', 155000, 0.3, 0.7, '["primary_forest"]', '["forage_herb"]', 12, 1.0, 1.0, 10),

  ('river_snail_small', 'Ốc đắng', 'aquatic', 'kg', 32000, 0.8, 2.0, '["irrigation_lake"]', '["catch_snail","crab_trap"]', 30, 1.3, 1.0, 11),
  ('apple_snail', 'Ốc bươu đồng', 'aquatic', 'kg', 52000, 0.7, 1.8, '["irrigation_lake"]', '["catch_snail"]', 25, 1.3, 1.0, 12),
  ('climbing_perch', 'Cá rô đồng', 'aquatic', 'kg', 75000, 0.5, 1.5, '["irrigation_lake"]', '["fish_lake","fish_trap","cast_net"]', 30, 1.0, 1.0, 13),
  ('catfish', 'Cá trê đồng', 'aquatic', 'kg', 85000, 0.6, 1.8, '["irrigation_lake"]', '["fish_lake","fish_trap","cast_net"]', 26, 1.0, 1.0, 14),
  ('field_crab', 'Cua đồng', 'aquatic', 'kg', 110000, 0.5, 1.5, '["irrigation_lake"]', '["crab_trap"]', 35, 1.3, 1.0, 15),
  ('snakehead_fish', 'Cá lóc đồng', 'aquatic', 'kg', 135000, 0.6, 1.6, '["irrigation_lake"]', '["fish_lake","fish_trap","cast_net"]', 16, 1.0, 1.0, 16),
  ('river_carp', 'Cá chép sông', 'aquatic', 'kg', 95000, 0.8, 2.2, '["riverbank"]', '["fish_river"]', 50, 1.0, 1.0, 17),
  ('hemibagrus_fish', 'Cá lăng sông', 'aquatic', 'kg', 210000, 0.6, 1.6, '["riverbank"]', '["fish_river"]', 32, 1.0, 1.0, 18),
  ('giant_river_prawn', 'Tôm càng sông', 'aquatic', 'kg', 290000, 0.4, 1.0, '["riverbank"]', '["fish_river"]', 18, 1.0, 1.0, 19),

  ('firewood', 'Củi khô', 'material', 'bó', 18000, 2, 5, '["primary_forest"]', '["gather_wood"]', 85, 1.0, 1.25, 20),
  ('hardwood_log', 'Gỗ tốt', 'material', 'khúc', 120000, 1, 1, '["primary_forest"]', '["gather_wood"]', 15, 1.0, 1.0, 21),
  ('river_sand', 'Cát xây dựng', 'material', 'bao', 25000, 2, 4, '["riverbank"]', '["scoop_sand"]', 100, 1.0, 1.0, 22),
  ('river_pebble', 'Đá cuội', 'material', 'bao', 35000, 1, 3, '["riverbank"]', '["gather_pebble"]', 90, 1.0, 1.0, 23),
  ('ornamental_pebble', 'Đá cuội cảnh', 'material', 'viên', 180000, 1, 1, '["riverbank"]', '["gather_pebble"]', 10, 1.0, 1.0, 24);
