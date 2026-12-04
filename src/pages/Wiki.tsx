import { useMemo, useState } from 'react';
import {
  Bird,
  BookOpen,
  Compass,
  Droplets,
  Search,
  Sparkles,
  Sprout,
  TrendingUp,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import {
  EFFECT_NAMES_VI,
  EFFECTS as MUTANT_EFFECTS,
  EVENT_NAMES_VI,
  EVENTS as MUTANT_EVENTS,
  PRESTIGE_UPGRADE_COSTS,
  SEED_MAKER_YIELD,
  SEEDS as MUTANT_SEEDS,
  TREES as MUTANT_TREES,
} from '../mutant/mutantCatalog';
import {
  formatIngredientPortion,
  MAX_TABLES,
  RESTAURANT_DISHES,
  STAFF_RANK_META,
  STAFF_ROLE_LABELS,
  STAFF_TRAIT_LIST,
  TARGET_STOCK_PER_ACTIVE_INGREDIENT,
} from '../restaurant/restaurantEngine';
import { CropIcon } from '../garden/CropIcon';
import { UiIcon } from '../components/StealthPrimitives';
import { StealthText } from '../utils/stealthText';
import {
  CHICKEN_MARKET_PRODUCTS,
  CHICKEN_SPECIES,
  computePlotPlantCapacity,
  COOP_BUILD_CYCLES,
  COOP_INCUBATE_COST,
  COOP_INCUBATE_CYCLES,
  COOP_INCUBATE_EGGS,
  COOP_LABOR_AND_EXTRAS_COST,
  COOP_MATERIALS,
  COW_BARN_AREA_M2,
  COW_BARN_MATERIALS,
  COW_BUILD_CYCLES,
  COW_CHEESE_RECIPES,
  COW_CLEAN_COST,
  COW_LABOR_AND_EXTRAS_COST,
  COW_MARKET_PRODUCTS,
  COW_SPECIES,
  CROPS,
  CYCLE_DURATION_MS,
  DUCK_BUILD_CYCLES,
  DUCK_COOP_MATERIALS,
  DUCK_INCUBATE_COST,
  DUCK_INCUBATE_CYCLES,
  DUCK_INCUBATE_EGGS,
  DUCK_LABOR_AND_EXTRAS_COST,
  DUCK_MARKET_PRODUCTS,
  DUCK_SPECIES,
  FISH_POND_BUILD_CYCLES,
  FISH_POND_PUMP_CYCLES,
  FISH_SPECIES,
  formatCropHarvestStages,
  INITIAL_COOP_SLOTS,
  INITIAL_COW_SLOTS,
  INITIAL_DUCK_SLOTS,
  INITIAL_FISH_CAGES,
  MAX_ANNUAL_PLOTS,
  MAX_COOP_SLOTS,
  MAX_COW_SLOTS,
  MAX_DUCK_SLOTS,
  MAX_FISH_CAGES,
  MAX_PERENNIAL_PLOTS,
  MAX_WETLAND_PLOTS,
  PLOT_ATTACHMENTS,
  SEASON_LENGTH_CYCLES,
  SHOP_PRICES,
  type PlotZone,
} from '../garden/gardenEngine';
import {
  DEFAULT_WORLD_ITEMS,
  WORLD_LOCATIONS,
  WORLD_MAX_NETS,
  WORLD_MAX_STAMINA,
  WORLD_MAX_TRAPS,
  WORLD_STAMINA_PER_CYCLE,
  WORLD_TRAP_CYCLES,
} from '../garden/worldEngine';
import {
  DEMAND_OFFSET_WEIGHT,
  MARKET_CEILING,
  MARKET_FLOOR_1,
  MARKET_FLOOR_2,
  MARKET_FLOOR_STREAK_THRESHOLD,
  MARKET_SPREAD_PCT,
  MAX_STEP_DOWN_DEEP,
  MAX_STEP_DOWN_NORMAL,
  MAX_STEP_UP,
} from '../market/marketEngine';

/**
 * @file src/pages/Wiki.tsx
 * @brief Comprehensive AveroVerse Almanac & Wiki documenting all live game mechanics, formulas, and catalogs.
 */

type WikiChapter = 'overview' | 'crops' | 'world' | 'livestock' | 'worker' | 'market' | 'bistro' | 'mutant';
type CropZoneFilter = 'all' | PlotZone | 'trellis';

/**
 * @brief Formats a VND integer amount with thousand separators.
 * @param vnd Amount in VND.
 * @return Formatted currency string.
 */
function formatVnd(vnd: number): string {
  return `${Math.round(vnd).toLocaleString('en-US')} đ`;
}

/**
 * @brief Renders the AveroVerse.Web Almanac & Wiki workspace reading live data from engine catalogs.
 * @return Wiki JSX element.
 */
export function Wiki() {
  const [chapter, setChapter] = useState<WikiChapter>('overview');
  const [search, setSearch] = useState('');
  const [cropFilter, setCropFilter] = useState<CropZoneFilter>('all');

  const allCrops = useMemo(() => Object.values(CROPS), []);
  const allWorldItems = useMemo(() => Object.values(DEFAULT_WORLD_ITEMS), []);
  const allFish = useMemo(() => Object.values(FISH_SPECIES), []);

  const query = search.trim().toLowerCase();

  const filteredCrops = useMemo(() => {
    return allCrops.filter((c) => {
      if (cropFilter === 'trellis' && !c.needsTrellis) return false;
      if (
        cropFilter !== 'all' &&
        cropFilter !== 'trellis' &&
        c.zone !== cropFilter
      ) {
        return false;
      }
      if (query && !c.name.toLowerCase().includes(query) && !c.id.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });
  }, [allCrops, cropFilter, query]);

  const filteredWorldItems = useMemo(() => {
    if (!query) return allWorldItems;
    return allWorldItems.filter(
      (w) => w.name.toLowerCase().includes(query) || w.id.toLowerCase().includes(query),
    );
  }, [allWorldItems, query]);

  const allDishes = useMemo(() => Object.values(RESTAURANT_DISHES), []);

  const ingredientNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of allCrops) map[c.id] = c.name;
    for (const w of allWorldItems) map[w.id] = w.name;
    for (const f of allFish) map[f.id] = f.name;
    for (const p of [...CHICKEN_MARKET_PRODUCTS, ...DUCK_MARKET_PRODUCTS, ...COW_MARKET_PRODUCTS]) {
      map[p.id] = p.name;
    }
    return map;
  }, [allCrops, allWorldItems, allFish]);

  const chapters: Array<{ id: WikiChapter; label: string; icon: typeof BookOpen; ascii: string; badge?: string }> = [
    { id: 'overview', label: 'Tổng quan & Thời tiết', icon: BookOpen, ascii: '[OVR]' },
    { id: 'crops', label: 'Từ điển Cây trồng', icon: Sprout, ascii: '[CRP]', badge: String(allCrops.length) },
    { id: 'world', label: 'Thế giới & Tài nguyên', icon: Compass, ascii: '[WLD]', badge: String(allWorldItems.length) },
    { id: 'livestock', label: 'Hồ cá, Gà, Vịt & Bò', icon: Bird, ascii: '[LVS]' },
    { id: 'worker', label: 'Nhân viên & 10 Bot', icon: Users, ascii: '[WRK]' },
    { id: 'market', label: 'Thị trường (Market)', icon: TrendingUp, ascii: '[MKT]' },
    { id: 'bistro', label: 'Nhà hàng Bistro', icon: UtensilsCrossed, ascii: '[BST]', badge: String(allDishes.length) },
    { id: 'mutant', label: 'Mutant Garden (ASCII)', icon: Sparkles, ascii: '[MUT]', badge: String(MUTANT_EFFECTS.length) },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-base-100 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <UiIcon icon={BookOpen} ascii="[WIK]" className="h-4 w-4 text-primary" />
          <span className="font-semibold">AveroVerse Almanac &amp; Wiki</span>
          <span className="badge badge-xs badge-success font-mono">{allCrops.length} Cây trồng</span>
          <span className="badge badge-xs badge-info font-mono">{allWorldItems.length} Thế giới</span>
          <span className="badge badge-xs badge-warning font-mono"><StealthText text={`${allFish.length} Loài cá · Gà · Vịt · Bò`} /></span>
          <span className="badge badge-xs badge-error font-mono">{allDishes.length} Món Bistro</span>
        </div>
        <label className="input input-xs input-bordered flex items-center gap-1.5 h-6 min-h-0 w-full sm:w-60">
          <UiIcon icon={Search} ascii="[?]" className="h-3 w-3 opacity-60" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm cây, cá, nguyên liệu..."
            className="grow text-[11px]"
          />
        </label>
      </div>

      {/* Body Split */}
      <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
        {/* Chapter Sidebar (horizontal pills on mobile, vertical sidebar on md+) */}
        <aside className="w-full md:w-52 shrink-0 border-b md:border-b-0 md:border-r border-base-300 bg-base-200/40 p-2 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto">
          {chapters.map((ch) => {
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChapter(ch.id)}
                className={`shrink-0 flex md:w-full items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-left text-[11px] whitespace-nowrap transition-colors ${
                  chapter === ch.id
                    ? 'bg-primary text-primary-content font-semibold'
                    : 'hover:bg-base-300/60'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <UiIcon icon={ch.icon} ascii={ch.ascii} className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{ch.label}</span>
                </span>
                {ch.badge && (
                  <span className="badge badge-xs font-mono opacity-85">{ch.badge}</span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 overflow-y-auto p-4 space-y-4">
          {chapter === 'overview' && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-primary">1. Chu kỳ Thời gian, Mùa vụ & Thời tiết</h2>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-1.5">
                  <div className="font-semibold">Đồng hồ Server & Mùa vụ</div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] opacity-85">
                    <li>Mỗi <strong>1 Cycle = {Math.round(CYCLE_DURATION_MS / 60000)} phút</strong> đồng bộ chung toàn server.</li>
                    <li>Mỗi mùa kéo dài <strong>{SEASON_LENGTH_CYCLES} cycle</strong>, luân phiên giữa <strong>Mùa Mưa</strong> và <strong>Mùa Khô</strong>.</li>
                    <li><strong>Mùa Mưa (+25% tốc độ lớn)</strong>: Tự động tưới khi thời tiết là Mưa. Từ cycle 9–10 có <strong>25%</strong> gặp Mưa đá / Lốc xoáy làm giảm ngoại hình & mật độ.</li>
                    <li><strong>Mùa Khô (-10% tốc độ lớn)</strong>: Có <strong>5%</strong> xảy ra <strong>Dịch châu chấu</strong> quét sạch toàn bộ ô đất không căng lưới che.</li>
                  </ul>
                </div>

                <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-1.5">
                  <div className="font-semibold">Nước, Sâu bệnh, Ngoại hình & Mở rộng Đất</div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] opacity-85">
                    <li><strong>Thiếu nước</strong>: Bỏ khô quá 2 cycle cây sẽ chết (giữ nguyên phụ kiện đã gắn).</li>
                    <li><strong>Sâu bệnh</strong>: Giảm 8% ngoại hình/cycle và trừ vĩnh viễn <strong>-10% giá bán</strong> (trừ cây lâu năm). Ngoại hình hồi tối đa 30%/cycle nhưng không bao giờ đạt lại 100%.</li>
                    <li><strong>Phụ kiện Plot (10m² = 2m×5m — 12 loại vĩnh viễn)</strong>: Giữ nguyên sau thu hoạch. Lưới che ({formatVnd(SHOP_PRICES.net)}) chặn sâu & châu chấu; Giàn leo ({formatVnd(SHOP_PRICES.trellis)}) bắt buộc cho cây leo; Máy tưới ({formatVnd(SHOP_PRICES.sprinkler)}) / Nhỏ giọt ({formatVnd(SHOP_PRICES.drip_line)}) tự tưới; kèm 9 phụ kiện nâng cao bên dưới.</li>
                    <li><strong>Mở rộng đất</strong>: Vườn chính ({MAX_ANNUAL_PLOTS} ô max), Bãi lâu năm ({MAX_PERENNIAL_PLOTS} ô max) & Bãi ngập nước ({MAX_WETLAND_PLOTS} ô max) có giá khởi điểm {formatVnd(SHOP_PRICES.expandPlot)} và gấp đôi sau mỗi lần mở.</li>
                    <li><strong>Hệ sinh thái liên thông & Mobile</strong>: Nông sản/cá/thịt/trứng/sữa chuyển thẳng 0 đ sang Nhà hàng Bistro; hỗ trợ đầy đủ giao diện Mobile (Bottom Nav, tab cuộn ngang).</li>
                  </ul>
                </div>
              </div>

              <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="font-semibold text-xs">
                  Bảng chi tiết 12 Phụ kiện gắn Plot (Lưu vĩnh viễn trên ô đất)
                </div>
                <div className="overflow-x-auto">
                  <table className="table table-xs text-[11px]">
                    <thead>
                      <tr>
                        <th>Phụ kiện</th>
                        <th>Nhóm</th>
                        <th>Giá Thị trấn</th>
                        <th>Công dụng thực tế</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.values(PLOT_ATTACHMENTS).map((att) => (
                        <tr key={att.id}>
                          <td className="font-semibold">{att.name}</td>
                          <td className="font-mono text-[10px]">
                            {att.category === 'protection'
                              ? 'Bảo vệ'
                              : att.category === 'irrigation'
                                ? 'Đất & Nước'
                                : 'Tăng trưởng'}
                          </td>
                          <td className="font-mono text-warning">{formatVnd(att.price)}</td>
                          <td className="opacity-85">{att.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {chapter === 'crops' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-success">
                  2. Từ điển Cây trồng ({filteredCrops.length}/{allCrops.length} cây)
                </h2>
                <div className="join">
                  {(
                    [
                      { id: 'all', label: 'Tất cả' },
                      { id: 'annual', label: 'Đất thường' },
                      { id: 'trellis', label: 'Cần giàn' },
                      { id: 'wetland', label: 'Ngập nước' },
                      { id: 'perennial', label: 'Lâu năm' },
                    ] as Array<{ id: CropZoneFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCropFilter(f.id)}
                      className={`btn btn-xs h-6 min-h-0 join-item px-2 text-[10px] ${
                        cropFilter === f.id ? 'btn-primary' : 'btn-ghost border border-base-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-sm border border-base-300">
                <table className="table table-xs w-full">
                  <thead>
                    <tr className="bg-base-200 text-[10px]">
                      <th>Cây trồng</th>
                      <th>Vùng</th>
                      <th>Mốc thu hoạch</th>
                      <th className="text-right">Mật độ/10m²</th>
                      <th className="text-right">Gói giống</th>
                      <th className="text-right">Giá bán gốc</th>
                      <th className="text-right">Năng suất/cây</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCrops.map((c) => {
                      const cap = c.isPerennial ? 1 : computePlotPlantCapacity(c.spacingCm);
                      return (
                        <tr key={c.id} className="hover:bg-base-200/50">
                          <td>
                            <div className="flex items-center gap-1.5">
                              <CropIcon cropId={c.id} zone={c.zone} size="sm" title={c.name} />
                              <span className="font-medium">{c.name}</span>
                              {c.needsTrellis && (
                                <span className="badge badge-xs badge-warning badge-outline text-[9px]">Giàn</span>
                              )}
                            </div>
                          </td>
                          <td className="font-mono text-[10px]">{c.zone}</td>
                          <td className="text-[10px]">{formatCropHarvestStages(c)}</td>
                          <td className="text-right font-mono">{cap.toLocaleString()}</td>
                          <td className="text-right font-mono">
                            {formatVnd(c.packetPrice)} ({c.packetSize})
                          </td>
                          <td className="text-right font-mono text-info font-semibold">
                            {formatVnd(c.basePricePerKg)}/kg
                          </td>
                          <td className="text-right font-mono">{c.kgPerPlant} kg</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {chapter === 'world' && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-info">3. Khám phá Thế giới & Tài nguyên tự nhiên</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
                {WORLD_LOCATIONS.map((loc) => (
                  <div key={loc.id} className="rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-1">
                    <div className="font-semibold text-xs text-primary">{loc.name}</div>
                    <div className="text-[10px] opacity-80">{loc.subtitle}</div>
                  </div>
                ))}
              </div>
              <div className="rounded-sm border border-base-300 bg-base-200/30 p-2.5 text-[11px]">
                <strong>Thể lực & Bẫy:</strong> Thể lực tối đa <strong>{WORLD_MAX_STAMINA}</strong> (hồi{' '}
                <strong>+{WORLD_STAMINA_PER_CYCLE}/cycle</strong>). Tối đa{' '}
                <strong>{WORLD_MAX_TRAPS} bẫy</strong> (cua/cá) và <strong>{WORLD_MAX_NETS} lưới</strong>; bẫy tự thu hoạch sau{' '}
                <strong>{WORLD_TRAP_CYCLES.crab_trap}–{WORLD_TRAP_CYCLES.cast_net} cycle</strong>.
              </div>

              <div className="overflow-x-auto rounded-sm border border-base-300">
                <table className="table table-xs w-full">
                  <thead>
                    <tr className="bg-base-200 text-[10px]">
                      <th>Tài nguyên</th>
                      <th>Nhóm</th>
                      <th className="text-right">Sản lượng/lần</th>
                      <th className="text-right">Giá gốc</th>
                      <th className="text-right">Bonus Mưa / Khô</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWorldItems.map((w) => (
                      <tr key={w.id} className="hover:bg-base-200/50">
                        <td className="font-medium">{w.name}</td>
                        <td className="font-mono text-[10px]">{w.category}</td>
                        <td className="text-right font-mono">
                          {w.minQty}–{w.maxQty} {w.unit}
                        </td>
                        <td className="text-right font-mono text-info font-semibold">
                          {formatVnd(w.basePriceVnd)}/{w.unit}
                        </td>
                        <td className="text-right font-mono text-[10px]">
                          x{w.rainyBonus} / x{w.dryBonus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {chapter === 'livestock' && (
            <div className="space-y-4">
              {/* Fish Pond */}
              <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-info text-xs">
                  <UiIcon icon={Droplets} ascii="[H2O]" className="h-4 w-4" />
                  <span><StealthText text={`Hồ cá (${INITIAL_FISH_CAGES} → ${MAX_FISH_CAGES} lồng)`} /></span>
                </div>
                <p className="text-[11px] opacity-85">
                  Xây hồ {formatVnd(SHOP_PRICES.fishPondUnlock)} ({FISH_POND_BUILD_CYCLES}c) → Xử lí{' '}
                  {formatVnd(SHOP_PRICES.fishPondTreatment)} → Bơm nước {formatVnd(SHOP_PRICES.fishPondPump)} (
                  {FISH_POND_PUMP_CYCLES}c) → Bảo dưỡng {formatVnd(SHOP_PRICES.fishPondSeasonMaintenance)}/mùa. Bỏ đói 3 cycle cá chết sạch.
                </p>
                <table className="table table-xs w-full bg-base-100 rounded-sm">
                  <thead>
                    <tr className="text-[10px]">
                      <th>Loài cá</th>
                      <th className="text-right">Giống / lồng</th>
                      <th className="text-right">Thức ăn / cycle</th>
                      <th className="text-right">Thu hoạch</th>
                      <th className="text-right">Giá bán gốc</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allFish.map((f) => (
                      <tr key={f.id}>
                        <td className="font-medium">{f.name}</td>
                        <td className="text-right font-mono">
                          {formatVnd(f.fryPrice)} ({f.fryCount} con)
                        </td>
                        <td className="text-right font-mono">{formatVnd(f.feedCostPerCycle)}</td>
                        <td className="text-right font-mono">{f.harvestCycles}c ({f.kgPerFish} kg/con)</td>
                        <td className="text-right font-mono text-info font-semibold">
                          {formatVnd(f.basePricePerKg)}/kg
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Chicken & Duck Coops */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
                  <div className="font-bold text-warning text-xs">
                    Chuồng Gà ({INITIAL_COOP_SLOTS} → {MAX_COOP_SLOTS} ô)
                  </div>
                  <div className="text-[11px] opacity-85">
                    Cần <strong>{COOP_MATERIALS.length} loại vật liệu</strong> + phí công & hạ tầng{' '}
                    <strong>{formatVnd(COOP_LABOR_AND_EXTRAS_COST)}</strong> ({COOP_BUILD_CYCLES}c). Lò ấp:{' '}
                    {COOP_INCUBATE_EGGS} trứng + {formatVnd(COOP_INCUBATE_COST)} → nở sau {COOP_INCUBATE_CYCLES}c (~85% gà con).
                  </div>
                  <ul className="list-disc pl-4 text-[10px] space-y-1 font-mono">
                    <li>
                      {CHICKEN_SPECIES.layer_hen.name}: Giống {formatVnd(CHICKEN_SPECIES.layer_hen.stockPrice)} · Ăn{' '}
                      {formatVnd(CHICKEN_SPECIES.layer_hen.feedCostPerCycle)}/c · Đẻ mỗi 3c ({CHICKEN_SPECIES.layer_hen.maxBatches} lứa).
                    </li>
                    <li>
                      {CHICKEN_SPECIES.broiler_chicken.name}: Giống {formatVnd(CHICKEN_SPECIES.broiler_chicken.stockPrice)} · Ăn{' '}
                      {formatVnd(CHICKEN_SPECIES.broiler_chicken.feedCostPerCycle)}/c · Xuất chuồng {CHICKEN_SPECIES.broiler_chicken.harvestCycles}c.
                    </li>
                  </ul>
                </div>

                <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
                  <div className="font-bold text-info text-xs">
                    Chuồng Vịt ({INITIAL_DUCK_SLOTS} → {MAX_DUCK_SLOTS} ô)
                  </div>
                  <div className="text-[11px] opacity-85">
                    Gồm 4 nhóm vật liệu A–B–C–D (<strong>{DUCK_COOP_MATERIALS.length} hạng mục</strong>) + phí công{' '}
                    <strong>{formatVnd(DUCK_LABOR_AND_EXTRAS_COST)}</strong> ({DUCK_BUILD_CYCLES}c). Có Hồ cá được{' '}
                    <strong>+10% sản lượng</strong>. Lò ấp: {DUCK_INCUBATE_EGGS} trứng + {formatVnd(DUCK_INCUBATE_COST)} ({DUCK_INCUBATE_CYCLES}c).
                  </div>
                  <ul className="list-disc pl-4 text-[10px] space-y-1 font-mono">
                    <li>
                      {DUCK_SPECIES.layer_duck.name}: Giống {formatVnd(DUCK_SPECIES.layer_duck.stockPrice)} · Ăn{' '}
                      {formatVnd(DUCK_SPECIES.layer_duck.feedCostPerCycle)}/c · Đẻ mỗi 3c ({DUCK_SPECIES.layer_duck.maxBatches} lứa).
                    </li>
                    <li>
                      {DUCK_SPECIES.meat_duck.name}: Giống {formatVnd(DUCK_SPECIES.meat_duck.stockPrice)} · Ăn{' '}
                      {formatVnd(DUCK_SPECIES.meat_duck.feedCostPerCycle)}/c · Xuất chuồng {DUCK_SPECIES.meat_duck.harvestCycles}c.
                    </li>
                  </ul>
                </div>
              </div>

              {/* Cow Barn 90 m² */}
              <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
                <div className="font-bold text-warning text-xs">
                  Chuồng Bò {COW_BARN_AREA_M2} m² ({INITIAL_COW_SLOTS} → {MAX_COW_SLOTS} ô)
                </div>
                <div className="text-[11px] opacity-85">
                  Mái tôn 2 dốc, khung thép, nền bê tông 10 cm: cần <strong>{COW_BARN_MATERIALS.length} hạng mục vật tư</strong> + nhân công{' '}
                  <strong>{formatVnd(COW_LABOR_AND_EXTRAS_COST)}</strong> ({COW_BUILD_CYCLES}c). Rửa chuồng ({formatVnd(COW_CLEAN_COST)}) tặng{' '}
                  <strong>+1 Phân bón lót</strong>. Bỏ đói 3c mất đàn.
                </div>
                <ul className="list-disc pl-4 text-[10px] space-y-1 font-mono">
                  <li>
                    {COW_SPECIES.dairy_cow.name}: Giống {formatVnd(COW_SPECIES.dairy_cow.stockPrice)} ({COW_SPECIES.dairy_cow.cowCount} con) · Ăn{' '}
                    {formatVnd(COW_SPECIES.dairy_cow.feedCostPerCycle)}/c · Vắt {COW_SPECIES.dairy_cow.yieldPerBatch}kg sữa/3c ({COW_SPECIES.dairy_cow.maxBatches} lứa).
                  </li>
                  <li>
                    {COW_SPECIES.beef_cattle.name}: Giống {formatVnd(COW_SPECIES.beef_cattle.stockPrice)} ({COW_SPECIES.beef_cattle.cowCount} con) · Ăn{' '}
                    {formatVnd(COW_SPECIES.beef_cattle.feedCostPerCycle)}/c · Xuất {COW_SPECIES.beef_cattle.cowCount * COW_SPECIES.beef_cattle.yieldPerBatch}kg Thịt bò sau {COW_SPECIES.beef_cattle.harvestCycles}c.
                  </li>
                  <li>
                    <strong>Bể Ủ Phô Mai & Ép Bơ ({Object.keys(COW_CHEESE_RECIPES).length} công thức)</strong>: Dùng 10kg <code>Sữa bò tươi</code> ép Bơ (1c) hoặc ủ thành Mozzarella (2c) → Cheddar (4c) → Phô mai ủ lâu năm (7c), hỗ trợ Nhân viên tự ủ & xuất sang Market / Bistro.
                  </li>
                </ul>
                <div className="overflow-x-auto rounded-sm border border-base-300">
                  <table className="table table-xs w-full bg-base-100">
                    <thead>
                      <tr className="text-[10px]">
                        <th>Vật tư Chuồng Bò 90 m²</th>
                        <th className="text-right">Định mức</th>
                        <th className="text-right">Đơn giá</th>
                      </tr>
                    </thead>
                    <tbody>
                      {COW_BARN_MATERIALS.map((m) => (
                        <tr key={m.key}>
                          <td>{m.name}</td>
                          <td className="text-right font-mono">{m.requiredQty} {m.unit}</td>
                          <td className="text-right font-mono">{formatVnd(m.unitPriceVnd)}/{m.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {chapter === 'worker' && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-primary">4. Nhân viên làm vườn & 10 Bot Tự động</h2>
              <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2 text-[11px]">
                <div>
                  <strong>Thuê Nhân viên:</strong> <strong>{formatVnd(SHOP_PRICES.hireWorker)}/mùa (10 cycle)</strong>, hỗ trợ{' '}
                  <code>Tự gia hạn mỗi mùa</code> và cấu hình riêng từng ô đất (chỉ định cây hoặc mặc định{' '}
                  <strong>ROI cao nhất</strong>, chế độ <strong>Thu bán</strong> hoặc <strong>Thu hạt</strong>).
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px]">
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Tưới nước / Bắt sâu / Thu hoạch</strong>: Tự chăm sóc vườn và châm nước sạch khi cạn.</li>
                    <li><strong>Trồng cây (ROI cao) & Trồng lại tức thì</strong>: Tự mua hạt/phân nếu kho hết, và ngay sau khi thu hoạch bán cây ngắn ngày sẽ trồng lấp lại ngay trong cùng cycle (không để đất trống).</li>
                    <li><strong>Ưu tiên món Nhà hàng</strong>: Ưu tiên trồng cây, thả cá (Cá Hồi/Tôm Càng) và nhập bò sữa/bò thịt mà Bistro bị thiếu hụt ở cycle trước.</li>
                    <li><strong>Mua thêm ô đất & Gắn full phụ kiện</strong>: Tự mở rộng đất/lồng cá/ô gà/ô vịt/ô bò; tự lắp Lưới, Giàn leo, Máy tưới và tự động gắn thêm các phụ kiện nâng cao đang có sẵn trong kho (Nhà màng, Cọc chống gió, Màng phủ, Nhỏ giọt, Đèn LED, Tổ ong, Ủ phân, Bẫy đèn, IoT).</li>
                  </ul>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Tự bán hàng</strong>: Cuối cycle tự bán toàn bộ <code>Shipping Bin</code>.</li>
                    <li><strong>Chăm sóc Hồ cá / Chuồng gà / Chuồng vịt / Chuồng Bò 90 m²</strong>: Tự vệ sinh/rửa chuồng (thu +1 Phân lót ở Chuồng bò), thả giống, ấp trứng, vắt sữa, xuất chuồng và <strong>cho ăn sẵn cho cycle mới</strong> (<code>fedThisCycle = true</code>).</li>
                    <li><strong>Khai phá Thế giới</strong>: Tự đi tối đa 2 chuyến ở địa điểm có ROI/Thể lực cao nhất và gom túi đồ về <code>Shipping Bin</code>.</li>
                    <li><strong>10 Bot Server</strong>: Chạy 1 lần ở cuối mỗi cycle (tối ưu compute) để điều tiết cung–cầu nông sản, thủy sản, gia cầm và tài nguyên Thế giới.</li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {chapter === 'market' && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-warning">5. Cơ chế Thị trường Động (Market)</h2>
              <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2 text-[11px]">
                <ul className="list-disc pl-4 space-y-1.5">
                  <li>
                    <strong>Baseline động (EMA)</strong>: <code>65% × Baseline cũ + 35% × Trung bình toàn server</code> (không dùng ngưỡng cứng cố định).
                  </li>
                  <li>
                    <strong>Cung – Cầu thống nhất toàn Server</strong>: Mọi giao dịch bán từ Vườn + 10 Bot (<code>sold_current_cycle</code>) và giao dịch mua từ Bistro — bao gồm cả mua tay lẫn <strong>Bếp tự nhập Market</strong> (<code>bought_current_cycle</code>) — đều đi qua một luồng Backend duy nhất (<code>executeUnifiedMarketTrade</code>), tính theo <code>netSupply = soldQty - boughtQty × {DEMAND_OFFSET_WEIGHT}</code> và làm mới realtime mỗi 5 giây trên Market.
                  </li>
                  <li>
                    <strong>Dư cung & Phá sàn</strong>: Vượt baseline giảm tối đa <code>-{Math.round(MAX_STEP_DOWN_NORMAL * 100)}%/c</code> xuống sàn 1{' '}
                    <strong>-{Math.round((1 - MARKET_FLOOR_1) * 100)}%</strong>. Kẹt sàn quá{' '}
                    <strong>{MARKET_FLOOR_STREAK_THRESHOLD} cycle</strong> mở khóa rớt sâu tối đa{' '}
                    <code>-{Math.round(MAX_STEP_DOWN_DEEP * 100)}%/c</code> xuống <strong>-{Math.round((1 - MARKET_FLOOR_2) * 100)}%</strong>.
                  </li>
                  <li>
                    <strong>Khan hiếm</strong>: Thiếu hàng hoặc không ai bán tăng tối đa <code>+{Math.round(MAX_STEP_UP * 100)}%/c</code> tới trần{' '}
                    <strong>+{Math.round((MARKET_CEILING - 1) * 100)}%</strong>.
                  </li>
                  <li>
                    <strong>Biên Mua Restaurant</strong>: Giá mua luôn bằng <code>sellPrice × (1 + {Math.round(MARKET_SPREAD_PCT * 100)}%)</code> để chặn arbitrage.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {chapter === 'bistro' && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-warning">6. Nhà hàng AveroVerse Bistro (3 cột & Backend D1)</h2>
              <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2 text-[11px]">
                <ul className="list-disc pl-4 space-y-1.5">
                  <li>
                    <strong>Backend-Authoritative & Game API / WebSocket (/api/game/ws)</strong>: Toàn bộ Vườn, Chuồng trại, World, Chế biến và Nhà hàng xử lý 100% ở Cloudflare Workers + D1 (<code>POST /api/garden/action</code>, <code>POST /api/restaurant/action</code>, <code>GET /api/game/state</code>, <code>GET /api/game/catalog</code>, <code>GET /api/game/protocol</code>) cùng WebSocket thời gian thực <code>GameSessionDO</code> (<code>/api/game/ws</code>). Hỗ trợ CORS và <code>Authorization: Bearer &lt;token&gt;</code> (hoặc <code>?token=</code>) để game rời (Unity/Godot/Mobile) gọi trực tiếp mọi API &amp; Socket công bằng tốc độ <strong>1x</strong>; ghé thăm quán bạn bè qua <code>/api/restaurant/visit</code>.
                  </li>
                  <li>
                    <strong>Chuỗi cung ứng Vườn → Tủ lạnh (kg) → Market</strong>: Chuyển nông sản/cá/gà/vịt/thịt bò/sữa tươi từ <code>Shipping Bin</code> sang Tủ lạnh với giá <strong>0 đ</strong>, mua từ Market hoặc bật <strong>Tự nhập Market khi sắp hết</strong> (cộng thẳng vào <strong>Dư mua</strong> Market). Mục tiêu tồn kho Tủ lạnh tự tính theo <strong>Baseline (AVG toàn bộ cycle × 1.25 dự phòng Rush Hour, tối thiểu {TARGET_STOCK_PER_ACTIVE_INGREDIENT} suất/món)</strong>, để Vườn và tự nhập Market luôn bám sát sức bán thực tế.
                  </li>
                  <li>
                    <strong>Nhịp đơn, Rush Hour & Nhân sự</strong>: Khởi đầu với <strong>2 Đầu bếp + 2 Phục vụ</strong> làm việc song song (mở tối đa <strong>{MAX_TABLES} bàn</strong>, <strong>Menu không giới hạn số món</strong>). Giờ thường khách vào mỗi 4.5s–7.7s (2–3 bàn có khách liên tục); <strong>3 phút cuối mỗi cycle là Rush Hour</strong> tốc độ khách gấp <strong>2.4x</strong> và vào tối đa <strong>2 bàn/lượt</strong> để cả đội bếp & bàn hoạt động hết công suất.
                  </li>
                  <li>
                    <strong>Đánh giá (Rating <StealthText text="⭐" />) &amp; Tip</strong>: Đạt <strong><StealthText text="4.5⭐+" /></strong> khách tip <strong>+12%</strong>, dưới <StealthText text="4.5⭐" /> tip <strong>+5%</strong>. Khách đợi mất kiên nhẫn rời bàn sẽ bị <strong><StealthText text="-0.1 ⭐" /></strong> và để lại đánh giá <StealthText text="1★" />.
                  </li>
                  <li>
                    <strong>Dashboard ROI & Cảnh báo bán lỗ</strong>: Theo dõi biểu đồ ROI % và Doanh thu/Chi phí theo từng cycle, điểm hòa vốn quỹ lương, và cảnh báo đỏ nếu giá vốn Market vượt giá bán món.
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-bold text-primary">Thực đơn & Định lượng chuẩn ({allDishes.length} món)</h3>
                <div className="overflow-x-auto rounded-sm border border-base-300">
                  <table className="table table-xs w-full">
                    <thead>
                      <tr className="bg-base-200 text-[10px]">
                        <th>Món ăn / Đồ uống</th>
                        <th>Khu vực</th>
                        <th className="text-right">Giá bán</th>
                        <th className="text-right">Nấu</th>
                        <th className="text-right">Phí mở khóa</th>
                        <th>Định lượng / 1 suất</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allDishes
                        .filter((d) => !query || d.name.toLowerCase().includes(query) || d.id.toLowerCase().includes(query))
                        .map((d) => (
                          <tr key={d.id} className="hover:bg-base-200/50">
                            <td className="font-medium">{d.name}</td>
                            <td className="font-mono text-[10px]">
                              {d.itemKind === 'food' ? `Bếp T${d.requiredTier}+` : `Quầy Nước T${d.requiredTier}+`}
                            </td>
                            <td className="text-right font-mono text-success font-semibold">{formatVnd(d.sellPriceVnd)}</td>
                            <td className="text-right font-mono">{d.cookSeconds}s</td>
                            <td className="text-right font-mono">{d.unlockCostVnd === 0 ? 'Miễn phí' : formatVnd(d.unlockCostVnd)}</td>
                            <td className="text-[10px] font-mono">
                              {Object.entries(d.ingredients)
                                .map(([k, qty]) => `${ingredientNameMap[k] ?? k}: ${formatIngredientPortion(k, qty)}`)
                                .join(' · ')}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-bold text-warning">
                  Hệ thống Nhân sự v2 (3 Vai trò: Đầu bếp / Pha chế / Phục vụ · 4 Bậc nghề · Thể lực &amp; Tự xoay ca)
                </h3>
                <div className="overflow-x-auto rounded-sm border border-base-300">
                  <table className="table table-xs w-full">
                    <thead>
                      <tr className="bg-base-200 text-[10px]">
                        <th>Bậc</th>
                        <th>Danh hiệu</th>
                        <th className="text-right">Trần chỉ số</th>
                        <th className="text-right">Lương cơ bản / cycle</th>
                        <th className="text-right">Phí thăng bậc</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.values(STAFF_RANK_META).map((rm) => (
                        <tr key={rm.rank} className="hover:bg-base-200/50">
                          <td className="font-mono font-bold">Bậc {rm.rank}</td>
                          <td className="font-medium">{rm.label}</td>
                          <td className="text-right font-mono">{rm.statCap}</td>
                          <td className="text-right font-mono text-warning">{formatVnd(rm.baseSalaryVnd)}</td>
                          <td className="text-right font-mono">
                            {rm.promoteCostVnd > 0 && rm.promoteAtLevel
                              ? `${formatVnd(rm.promoteCostVnd)} (Lv.${rm.promoteAtLevel})`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="overflow-x-auto rounded-sm border border-base-300">
                  <table className="table table-xs w-full">
                    <thead>
                      <tr className="bg-base-200 text-[10px]">
                        <th>Kỹ năng (Trait)</th>
                        <th>Vai trò</th>
                        <th>Mô tả hiệu ứng</th>
                      </tr>
                    </thead>
                    <tbody>
                      {STAFF_TRAIT_LIST.map((tr) => (
                        <tr key={tr.id} className="hover:bg-base-200/50">
                          <td className="font-medium">
                            <StealthText text={`${tr.icon} ${tr.name}`} />
                          </td>
                          <td className="font-mono text-[10px]">
                            {tr.role === 'any' ? 'Tất cả' : STAFF_ROLE_LABELS[tr.role].label}
                          </td>
                          <td className="text-[10px] opacity-85">{tr.desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {chapter === 'mutant' && (
            <div className="space-y-4">
              <div className="rounded-sm border border-base-300 bg-base-200/50 p-3 space-y-2">
                <h2 className="text-sm font-bold text-primary flex items-center gap-1.5">
                  <UiIcon icon={Sparkles} ascii="[MUT]" className="h-4 w-4" /> Mutant Garden (ASCII Edition <StealthText text="—" /> cơ chế DynoFreeChat)
                </h2>
                <ul className="list-disc pl-5 space-y-1 text-base-content/90">
                  <li>
                    <strong>Giao diện thuần ASCII 100%</strong>: Hiển thị trong khung monospace cố định 10 ký tự mỗi ô (<code className="bg-base-300 px-1">MutantGarden.tsx</code>), mở được từ Solution Explorer, thanh điều hướng hoặc tham số <code className="bg-base-300 px-1">?tab=file-page-mutant</code>.
                  </li>
                  <li>
                    <strong>Quy luật Khát, Đất &amp; Sâu bệnh 6 phút</strong>: Cây gieo xong chưa tự mọc — phải bấm <strong>Tưới nước</strong> (-15% thời gian &amp; +<strong>Ướt ~ x2</strong>), để khô quá 24h ngoài trời sẽ chết. Chu kỳ sâu bệnh 6 phút (4% dính sâu làm giảm -50% giá &amp; chậm 1.5x; xịt thuốc 100c bảo vệ 24h; 2 quả sâu ủ thành +1 Phân hữu cơ). Độ phì đất 100% giảm -5% mỗi vụ (cải tạo 10c/5%).
                  </li>
                  <li>
                    <strong>30s Đột biến &amp; Quy luật Tỉ lệ Nghịch</strong>: Cứ mỗi <strong>30 giây</strong> phát triển, thời tiết quay thêm tối đa <strong>5 bản sao</strong> mỗi gen (31 gen đột biến, tối đa Kim Cương x9^5 = x59,049). Xác suất dính thêm gen <strong>tỉ lệ nghịch</strong> theo <code className="bg-base-300 px-1">1 / (gen.mult × cây.mult)</code> — gen càng đắt và cây đã tích nhiều multiplier càng khó dính thêm.
                  </li>
                  <li>
                    <strong>Máy Tạo Hạt (Seed Maker)</strong>: Đưa 1 nông sản (ngắn ngày hoặc giống lai) vào Máy ở Tab 3 hoặc Tab 5 để ủ trong <strong>24h IRL</strong> (tối đa 12 khay chạy song song), sau đó nhận <strong>+{SEED_MAKER_YIELD} hạt</strong> <em>giữ nguyên toàn bộ đột biến</em> (kể cả qua lứa tái thu hoạch) và loại bỏ sâu bệnh.
                  </li>
                  <li>
                    <strong>Chu kỳ Ngày 20 phút &amp; 30 Thời tiết</strong>: 7p Ngày · 3p Chạng vạng (0.9x TG) · 7p Đêm (1.15x TG) · 3p Bình minh (0.85x TG) với <strong>{MUTANT_EVENTS.length} sự kiện thời tiết</strong> và sóng chợ đổi mỗi 5 phút.
                  </li>
                  <li>
                    <strong>Cộng hưởng Mảnh 3×3 &amp; Công thức Giá Bán</strong>: Bộ 3 thẳng hàng (-15% TG, +15% giá), Kề hoa (+25% giá &amp; +Thượng Hạng x3), Đa hệ 3+ (+50% giá &amp; +Vàng x5). Giá bán nhân thêm Sao (<code className="bg-base-300 px-1">1★=1x .. 5★=16x</code>), Tin chợ/Thời tiết và Prestige (+5%/cấp), trừ 10% thuế chợ.
                  </li>
                  <li>
                    <strong>Nhà Kính 81 ô, Vườn Ươm &amp; Prestige (P1–P5)</strong>: Nhà kính 3 cấp (2M/4M/8M → 27/54/81 ô) tự tưới, miễn nhiễm sâu &amp; gen xấu, gắn +Thượng Hạng (x3). Vườn Ươm lai 2–6 bố mẹ (<code className="bg-base-300 px-1">50K × 3^(k-2)</code>) + Ghép Gen (+1%..+20%). Thang Prestige (bậc sau x10 bậc trước):{' '}
                    <code className="bg-base-300 px-1">
                      {PRESTIGE_UPGRADE_COSTS.map((c) => `${(c >= 1e12 ? `${c / 1e12}T` : c >= 1e9 ? `${c / 1e9}B` : `${c / 1e6}M`)}`).join(' → ')}
                    </code>.
                  </li>
                  <li>
                    <strong>Backend-Authoritative &amp; Hệ sinh thái Liên Server</strong>: Đồng bộ real-time qua <code className="bg-base-300 px-1">/api/mutant-garden/*</code> và WebSocket <code className="bg-base-300 px-1">/api/game/ws</code> ({MUTANT_SEEDS.length} hạt giống · {MUTANT_TREES.length} cây ăn quả · {MUTANT_EFFECTS.length} gen). Hỗ trợ Bảng Xếp Hạng, Nhiệm vụ ngày &amp; Chợ Hạt Giống P2P tại <code className="bg-base-300 px-1">Leaderboard.tsx</code>.
                  </li>
                </ul>
              </div>

              <div className="overflow-x-auto rounded-sm border border-base-300">
                <table className="table table-xs font-mono w-full">
                  <thead>
                    <tr className="bg-base-200 text-[10px]">
                      <th>Ký tự</th>
                      <th>Gen đột biến ({MUTANT_EFFECTS.length})</th>
                      <th className="text-right">Hệ số nhân</th>
                      <th>Nguồn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MUTANT_EFFECTS.map((eff) => (
                      <tr key={eff.id} className="hover:bg-base-200/40">
                        <td className="font-bold text-primary">({eff.mark})</td>
                        <td>{EFFECT_NAMES_VI[eff.id]}</td>
                        <td className="text-right font-semibold">x{eff.multiplier}</td>
                        <td className="text-[10px] opacity-75">
                          {eff.natural
                            ? 'Thời tiết / Nền 30s'
                            : eff.id === 'wet'
                              ? 'Tưới nước'
                              : eff.id === 'highquality'
                                ? 'Nhà kính / Cộng hưởng Hoa'
                                : 'Đất đặc biệt'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="overflow-x-auto rounded-sm border border-base-300">
                <table className="table table-xs font-mono w-full">
                  <thead>
                    <tr className="bg-base-200 text-[10px]">
                      <th>Thời tiết ({MUTANT_EVENTS.length})</th>
                      <th className="text-right">Tốc độ</th>
                      <th className="text-right">Thưởng bán</th>
                      <th>Gen kích hoạt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MUTANT_EVENTS.map((ev) => (
                      <tr key={ev.id} className="hover:bg-base-200/40">
                        <td className="font-medium">{EVENT_NAMES_VI[ev.id]}</td>
                        <td className="text-right">{ev.growScale}x</td>
                        <td className="text-right">{ev.sellBonus}x</td>
                        <td className="text-[10px]">
                          {Object.entries(ev.effectChances)
                            .map(([k, v]) => `${EFFECT_NAMES_VI[k as keyof typeof EFFECT_NAMES_VI]} (${(Number(v) * 100).toFixed(1)}%)`)
                            .join(', ') || 'Không'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
