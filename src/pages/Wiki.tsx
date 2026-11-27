import { useMemo, useState } from 'react';
import {
  Bird,
  BookOpen,
  Compass,
  Droplets,
  Search,
  Sprout,
  TrendingUp,
  Users,
} from 'lucide-react';
import { CropIcon } from '../garden/CropIcon';
import {
  CHICKEN_SPECIES,
  computePlotPlantCapacity,
  COOP_BUILD_CYCLES,
  COOP_INCUBATE_COST,
  COOP_INCUBATE_CYCLES,
  COOP_INCUBATE_EGGS,
  COOP_LABOR_AND_EXTRAS_COST,
  COOP_MATERIALS,
  CROPS,
  CYCLE_DURATION_MS,
  DUCK_BUILD_CYCLES,
  DUCK_COOP_MATERIALS,
  DUCK_INCUBATE_COST,
  DUCK_INCUBATE_CYCLES,
  DUCK_INCUBATE_EGGS,
  DUCK_LABOR_AND_EXTRAS_COST,
  DUCK_SPECIES,
  FISH_POND_BUILD_CYCLES,
  FISH_POND_PUMP_CYCLES,
  FISH_SPECIES,
  formatCropHarvestStages,
  INITIAL_COOP_SLOTS,
  INITIAL_DUCK_SLOTS,
  INITIAL_FISH_CAGES,
  MAX_ANNUAL_PLOTS,
  MAX_COOP_SLOTS,
  MAX_DUCK_SLOTS,
  MAX_FISH_CAGES,
  MAX_PERENNIAL_PLOTS,
  MAX_WETLAND_PLOTS,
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

type WikiChapter = 'overview' | 'crops' | 'world' | 'livestock' | 'worker' | 'market';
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

  const chapters: Array<{ id: WikiChapter; label: string; icon: typeof BookOpen; badge?: string }> = [
    { id: 'overview', label: 'Tổng quan & Thời tiết', icon: BookOpen },
    { id: 'crops', label: 'Từ điển Cây trồng', icon: Sprout, badge: String(allCrops.length) },
    { id: 'world', label: 'Thế giới & Tài nguyên', icon: Compass, badge: String(allWorldItems.length) },
    { id: 'livestock', label: 'Hồ cá, Chuồng gà & Vịt', icon: Bird },
    { id: 'worker', label: 'Nhân viên & 10 Bot', icon: Users },
    { id: 'market', label: 'Thị trường (Market)', icon: TrendingUp },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col bg-base-100 text-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <BookOpen className="h-4 w-4 text-primary" />
          <span className="font-semibold">AveroVerse Almanac & Wiki</span>
          <span className="badge badge-xs badge-success font-mono">{allCrops.length} Cây trồng</span>
          <span className="badge badge-xs badge-info font-mono">{allWorldItems.length} Thế giới</span>
          <span className="badge badge-xs badge-warning font-mono">{allFish.length} Loài cá · Gà · Vịt</span>
        </div>
        <label className="input input-xs input-bordered flex items-center gap-1.5 h-6 min-h-0 w-60">
          <Search className="h-3 w-3 opacity-60" />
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
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Chapter Sidebar */}
        <aside className="w-52 shrink-0 border-r border-base-300 bg-base-200/40 p-2 space-y-1 overflow-y-auto">
          {chapters.map((ch) => {
            const Icon = ch.icon;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChapter(ch.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                  chapter === ch.id
                    ? 'bg-primary text-primary-content font-semibold'
                    : 'hover:bg-base-300/60'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <Icon className="h-3.5 w-3.5 shrink-0" />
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
                    <li><strong>Phụ kiện Plot (10m² = 2m×5m)</strong>: Lưới che ({formatVnd(SHOP_PRICES.net)}) chặn sâu & châu chấu; Giàn leo ({formatVnd(SHOP_PRICES.trellis)}) bắt buộc cho cây leo; Máy tưới ({formatVnd(SHOP_PRICES.sprinkler)}) tự tưới mỗi cycle.</li>
                    <li><strong>Mở rộng đất</strong>: Vườn chính ({MAX_ANNUAL_PLOTS} ô max), Bãi lâu năm ({MAX_PERENNIAL_PLOTS} ô max) & Bãi ngập nước ({MAX_WETLAND_PLOTS} ô max) có giá khởi điểm {formatVnd(SHOP_PRICES.expandPlot)} và gấp đôi sau mỗi lần mở.</li>
                  </ul>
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
                  <Droplets className="h-4 w-4" />
                  <span>Hồ cá ({INITIAL_FISH_CAGES} → {MAX_FISH_CAGES} lồng)</span>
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
                    <li><strong>Trồng cây (ROI cao) & Bón lót/thúc</strong>: Tự mua hạt/phân nếu kho hết.</li>
                    <li><strong>Mua thêm ô đất & Gắn full phụ kiện</strong>: Tự mở rộng đất/lồng/chuồng và lắp lưới, giàn, máy tưới.</li>
                  </ul>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><strong>Tự bán hàng</strong>: Cuối cycle tự bán toàn bộ <code>Shipping Bin</code>.</li>
                    <li><strong>Chăm sóc Hồ cá / Chuồng gà / Chuồng vịt / Khai phá Thế giới</strong>: Tự vệ sinh đầu mùa, thả giống, cho ăn, ấp trứng, xuất chuồng và đi khai phá địa điểm ROI cao nhất.</li>
                    <li><strong>10 Bot Server</strong>: Chạy 1 lần ở cuối mỗi cycle (tối ưu compute) để điều tiết cung–cầu cả nông sản, thủy sản, gia cầm và tài nguyên Thế giới.</li>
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
                    <strong>Cung ròng</strong>: <code>netSupply = soldQty - boughtQty × {DEMAND_OFFSET_WEIGHT}</code>. Khi Restaurant mua vào, áp lực dư cung giảm giúp giá hồi phục.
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
        </main>
      </div>
    </div>
  );
}
