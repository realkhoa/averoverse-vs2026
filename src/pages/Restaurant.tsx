import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  ChefHat,
  Clock,
  Pause,
  Play,
  ShoppingBag,
  Sparkles,
  Sprout,
  Star,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import restaurantThemeUrl from '../../music/Amber_Hour_Restaurant.mp3';
import {
  createInitialGardenState,
  CYCLE_DURATION_MS,
  transferShippingBinToFridge,
  type GardenState,
} from '../garden/gardenEngine';
import { useBackgroundMusic } from '../hooks/useBackgroundMusic';
import type { MarketItemSnapshot } from '../market/marketEngine';
import {
  ALL_RESTAURANT_INGREDIENT_IDS,
  buyIngredientIntoFridge,
  claimRestaurantQuest,
  computeStaffWorkSpeed,
  GACHA_PITY_LIMIT,
  GACHA_SINGLE_COST_VND,
  GACHA_TEN_COST_VND,
  getFridgeUsedCount,
  getRestaurantIngredientCatalog,
  getRestaurantState,
  MAX_ACTIVE_MENU,
  MAX_TABLES,
  pullStaffGacha,
  RESTAURANT_DISHES,
  STAFF_POOL,
  stepRestaurantSimulation,
  toggleMenuDish,
  toggleStaffShift,
  unlockRestaurantDish,
  upgradeRestaurantFacility,
} from '../restaurant/restaurantEngine';
import {
  fetchMarketOverview,
  fetchMyGarden,
  recordMarketTrade,
  saveMyGarden,
} from '../services/workerApi';

/**
 * @file src/pages/Restaurant.tsx
 * @brief 3-column Bistro simulation workspace sharing wallet, server cycle, and produce with Garden & Market.
 */

const STORAGE_KEY = 'averoverse_garden_state_v1';
const GUEST_ID_KEY = 'averoverse_garden_guest_id';

type RestaurantTab = 'ops' | 'menu' | 'fridge' | 'gacha' | 'upgrades';

/**
 * @brief Returns or creates the shared guest ID matching Garden.tsx.
 * @return Stable guest ID string.
 */
function getOrCreateGuestId(): string {
  try {
    const existing = localStorage.getItem(GUEST_ID_KEY);
    if (existing) return existing;
    const created = `guest-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(GUEST_ID_KEY, created);
    return created;
  } catch {
    return 'guest-default';
  }
}

/**
 * @brief Formats a VND integer amount with thousand separators.
 * @param vnd Amount in VND.
 * @return Formatted currency string.
 */
function formatVnd(vnd: number): string {
  return `${Math.round(vnd).toLocaleString('en-US')} đ`;
}

/**
 * @brief Renders the unified 3-column AveroVerse Restaurant workspace.
 * @return Restaurant JSX element.
 */
export function Restaurant() {
  const [gardenState, setGardenState] = useState<GardenState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as GardenState;
    } catch {
      // Ignore corrupt storage
    }
    return createInitialGardenState();
  });

  const [tab, setTab] = useState<RestaurantTab>('ops');
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [hydrated, setHydrated] = useState(false);
  const [countdownText, setCountdownText] = useState('12:00');
  const [nextTickAt, setNextTickAt] = useState<number>(() => Date.now() + CYCLE_DURATION_MS);
  const [marketByItem, setMarketByItem] = useState<Record<string, MarketItemSnapshot>>({});

  const {
    muted: musicMuted,
    setMuted: setMusicMuted,
    toggleMuted: toggleMusicMuted,
    volume: musicVolume,
    setVolume: setMusicVolume,
  } = useBackgroundMusic({
    trackUrl: restaurantThemeUrl,
    storagePrefix: 'averoverse_restaurant_music',
  });

  const syncWithServer = useCallback(async () => {
    try {
      const [gardenRes, marketRes] = await Promise.all([
        fetchMyGarden(guestId),
        fetchMarketOverview().catch(() => null),
      ]);
      setGardenState(gardenRes.state);
      setNextTickAt(Date.now() + gardenRes.world.remainingMs);
      if (marketRes) {
        const map: Record<string, MarketItemSnapshot> = {};
        for (const item of marketRes.items) {
          map[item.itemId] = item;
        }
        setMarketByItem(map);
      }
      setHydrated(true);
    } catch {
      setHydrated(true);
    }
  }, [guestId]);

  useEffect(() => {
    void syncWithServer();
  }, [syncWithServer]);

  // Persist shared Garden + Restaurant state locally & to D1
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(gardenState));
    } catch {
      // Ignore storage error
    }
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void saveMyGarden(guestId, gardenState).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [gardenState, guestId, hydrated]);

  // Shared 12-minute server cycle countdown
  useEffect(() => {
    const timer = window.setInterval(() => {
      const rem = Math.max(0, nextTickAt - Date.now());
      const mins = Math.floor(rem / 60000);
      const secs = Math.floor((rem % 60000) / 1000);
      setCountdownText(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
      if (rem <= 0) {
        void syncWithServer();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [nextTickAt, syncWithServer]);

  // Live 3-column simulation loop (250ms tick)
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      const rem = Math.max(0, nextTickAt - Date.now());
      const isRush = rem <= CYCLE_DURATION_MS * 0.25;
      setGardenState((prev) => {
        const currentRest = getRestaurantState(prev.restaurant);
        const res = stepRestaurantSimulation(currentRest, 0.25 * speed, prev.balanceVnd, isRush);
        return {
          ...prev,
          balanceVnd: res.nextBalanceVnd,
          restaurant: res.state,
        };
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [running, speed, nextTickAt]);

  const restaurant = useMemo(() => getRestaurantState(gardenState.restaurant), [gardenState.restaurant]);
  const ingredientCatalog = useMemo(() => getRestaurantIngredientCatalog(restaurant), [restaurant]);
  const fridgeUsed = useMemo(() => getFridgeUsedCount(restaurant.fridge), [restaurant.fridge]);
  const cookableBinItems = useMemo(
    () => gardenState.shippingBin.filter((it) => ALL_RESTAURANT_INGREDIENT_IDS.has(it.cropId)),
    [gardenState.shippingBin],
  );

  const handleBuyFromMarket = async (itemId: string, qty: number) => {
    const marketItem = marketByItem[itemId];
    const buyPrice = marketItem?.buyPriceVnd ?? 50_000;
    let boughtQty = 0;

    setGardenState((prev) => {
      const currRest = getRestaurantState(prev.restaurant);
      const res = buyIngredientIntoFridge(currRest, prev.balanceVnd, itemId, qty, buyPrice);
      boughtQty = res.boughtQty;
      return {
        ...prev,
        balanceVnd: res.nextBalanceVnd,
        restaurant: res.state,
      };
    });

    if (boughtQty > 0) {
      try {
        const updatedMkt = await recordMarketTrade('buy', [{ itemId, qty: boughtQty }]);
        const map: Record<string, MarketItemSnapshot> = {};
        for (const it of updatedMkt.items) {
          map[it.itemId] = it;
        }
        setMarketByItem(map);
      } catch {
        // Ignore transient market network error
      }
    }
  };

  const chefs = restaurant.staffRoster.filter((s) => s.role === 'chef' && s.assigned);
  const waiters = restaurant.staffRoster.filter((s) => s.role === 'waiter' && s.assigned);

  return (
    <div className="flex h-full min-h-0 flex-col bg-base-100 text-xs">
      {/* Top Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex items-center gap-1.5 font-semibold text-warning">
            <UtensilsCrossed className="h-4 w-4" />
            <span>AveroVerse Bistro</span>
          </span>
          <span className="badge badge-sm badge-neutral font-mono text-warning font-bold">
            {formatVnd(gardenState.balanceVnd)}
          </span>
          <span className="flex items-center gap-1 font-mono text-[11px]">
            <Clock className="h-3 w-3 opacity-70" />
            <span>Cycle #{gardenState.cycle}</span>
            <span className="opacity-60">({countdownText})</span>
          </span>
          <span className="badge badge-sm badge-ghost border border-base-300 font-mono">
            <Star className="mr-1 h-3 w-3 text-warning" />
            {restaurant.rating.toFixed(2)} · Lv.{restaurant.level}
          </span>
          <span className="badge badge-sm badge-ghost border border-base-300 font-mono">
            Doanh thu cycle: {formatVnd(restaurant.cycleRevenueVnd)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className={`btn btn-xs h-6 min-h-0 gap-1 ${running ? 'btn-success' : 'btn-warning'}`}
          >
            {running ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{running ? 'Đang mở' : 'Tạm dừng'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
            className="btn btn-xs btn-outline h-6 min-h-0 font-mono"
          >
            {speed}x
          </button>

          <div className="flex items-center gap-1 rounded-sm border border-base-300 bg-base-100/70 px-1.5 py-0.5">
            <button
              type="button"
              onClick={toggleMusicMuted}
              className="btn btn-ghost btn-xs h-5 w-5 min-h-0 p-0"
              title={musicMuted ? 'Unmute restaurant theme' : 'Mute restaurant theme'}
            >
              {musicMuted || musicVolume <= 0 ? (
                <VolumeX className="h-3 w-3 opacity-60" />
              ) : (
                <Volume2 className="h-3 w-3 text-warning" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={0.5}
              step={0.02}
              value={musicMuted ? 0 : musicVolume}
              onChange={(e) => {
                const next = Number(e.target.value);
                setMusicVolume(next);
                if (next > 0 && musicMuted) setMusicMuted(false);
              }}
              aria-label="Restaurant background music volume"
              className="range range-xs range-warning w-14"
            />
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-100 px-3 py-1.5">
        <div className="join">
          {(
            [
              { id: 'ops', label: 'Vận hành (3 cột)' },
              { id: 'menu', label: `Thực đơn (${restaurant.activeMenu.length}/${MAX_ACTIVE_MENU})` },
              { id: 'fridge', label: `Tủ lạnh & Market (${fridgeUsed}/${restaurant.fridgeCapacity})` },
              { id: 'gacha', label: `Nhân sự & Gacha (${restaurant.gachaTickets} vé)` },
              { id: 'upgrades', label: 'Nhiệm vụ & Nâng cấp' },
            ] as Array<{ id: RestaurantTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`btn btn-xs h-6 min-h-0 join-item px-2.5 text-[11px] ${
                tab === t.id ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        {tab === 'ops' && (
          <div className="flex h-full min-h-0 flex-col gap-3">
            {/* 3-Column Live Operations */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 flex-1 min-h-0">
              {/* Column 1: Customers & Tables */}
              <div className="flex flex-col rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-2 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-base-300 pb-1.5">
                  <span className="flex items-center gap-1.5 font-semibold text-primary">
                    <Users className="h-3.5 w-3.5" />
                    <span>Khách hàng & Bàn ({restaurant.tables.length})</span>
                  </span>
                </div>
                <div className="space-y-1.5">
                  {restaurant.tables.map((tbl) => {
                    const ord = restaurant.orders.find((o) => o.id === tbl.activeOrderId);
                    return (
                      <div
                        key={tbl.id}
                        className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold">Bàn #{tbl.index}</span>
                          <span
                            className={`badge badge-xs font-mono ${
                              tbl.status === 'empty'
                                ? 'badge-ghost'
                                : tbl.status === 'eating'
                                  ? 'badge-success'
                                  : 'badge-warning'
                            }`}
                          >
                            {tbl.status === 'empty' && 'Trống'}
                            {tbl.status === 'waiting_order' && 'Chờ món'}
                            {tbl.status === 'eating' && 'Đang ăn'}
                          </span>
                        </div>
                        {tbl.customerName ? (
                          <>
                            <div className="text-[11px] font-medium">
                              {tbl.customerName} · <span className="text-info">{ord?.dishName}</span>
                            </div>
                            {tbl.status === 'waiting_order' && (
                              <progress
                                className={`progress w-full h-1.5 ${
                                  tbl.patiencePct < 35 ? 'progress-error' : 'progress-warning'
                                }`}
                                value={tbl.patiencePct}
                                max={100}
                              />
                            )}
                            {tbl.status === 'eating' && (
                              <div className="font-mono text-[10px] text-success">
                                Thanh toán sau {tbl.eatRemainingSec.toFixed(1)}s (+{formatVnd(ord?.priceVnd ?? 0)})
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="text-[10px] opacity-55">Đang chờ khách mới...</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Column 2: Active Orders */}
              <div className="flex flex-col rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-2 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-base-300 pb-1.5">
                  <span className="flex items-center gap-1.5 font-semibold text-warning">
                    <UtensilsCrossed className="h-3.5 w-3.5" />
                    <span>Order Trực tiếp ({restaurant.orders.length})</span>
                  </span>
                </div>
                {restaurant.orders.length === 0 ? (
                  <div className="py-10 text-center opacity-60">
                    Chưa có order đang xử lý. Hãy đảm bảo Tủ lạnh có nguyên liệu!
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {restaurant.orders.map((ord) => {
                      const cookPct = Math.min(
                        100,
                        Math.round((ord.cookProgressSec / Math.max(0.1, ord.cookDurationSec)) * 100),
                      );
                      const chef = restaurant.staffRoster.find((s) => s.id === ord.chefId);
                      const waiter = restaurant.staffRoster.find((s) => s.id === ord.waiterId);
                      return (
                        <div
                          key={ord.id}
                          className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold truncate">
                              Bàn #{ord.tableIndex} · {ord.dishName}
                            </span>
                            <span className="badge badge-xs badge-info font-mono">
                              {ord.status === 'queued' && 'Chờ nấu'}
                              {ord.status === 'cooking' && `Nấu ${cookPct}%`}
                              {ord.status === 'ready' && 'Ra quầy'}
                              {ord.status === 'serving' && 'Đang bưng'}
                              {ord.status === 'eating' && 'Đang ăn'}
                            </span>
                          </div>
                          {ord.status === 'cooking' && (
                            <progress className="progress progress-warning w-full h-1.5" value={cookPct} max={100} />
                          )}
                          <div className="flex items-center justify-between font-mono text-[10px] opacity-75">
                            <span>
                              {chef ? `${chef.avatar} ${chef.name}` : waiter ? `${waiter.avatar} ${waiter.name}` : 'Chờ nhân sự...'}
                            </span>
                            <span className="text-success font-semibold">{formatVnd(ord.priceVnd)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Column 3: Chefs & Waiters */}
              <div className="flex flex-col rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-2 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-base-300 pb-1.5">
                  <span className="flex items-center gap-1.5 font-semibold text-success">
                    <ChefHat className="h-3.5 w-3.5" />
                    <span>Đầu bếp ({chefs.length}) & Phục vụ ({waiters.length})</span>
                  </span>
                </div>
                <div className="space-y-1.5">
                  {[...chefs, ...waiters].map((staff) => {
                    const tpl = STAFF_POOL.find((t) => t.templateId === staff.templateId);
                    const speedMult = computeStaffWorkSpeed(staff);
                    return (
                      <div
                        key={staff.id}
                        className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {staff.avatar} {staff.name}
                          </span>
                          <span className="badge badge-xs badge-ghost font-mono">
                            {staff.rarity} · {staff.stars}★ Lv.{staff.level}
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono text-[10px] opacity-80">
                          <span>
                            {staff.busyOrderId ? (
                              <span className="text-warning font-semibold">Đang xử lý đơn</span>
                            ) : (
                              <span className="text-success">Sẵn sàng</span>
                            )}
                          </span>
                          <span>
                            x{speedMult.toFixed(2)} · {formatVnd(tpl?.cycleSalaryVnd ?? 90_000)}/c
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Logs */}
            <div className="h-24 shrink-0 overflow-y-auto rounded-sm border border-base-300 bg-base-200/40 p-2 font-mono text-[10px] space-y-0.5">
              {restaurant.logs.map((line, i) => (
                <div key={i} className="opacity-85">
                  {line}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'menu' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {Object.values(RESTAURANT_DISHES).map((dish) => {
              const unlocked = restaurant.unlockedDishes.includes(dish.id);
              const active = restaurant.activeMenu.includes(dish.id);
              return (
                <div
                  key={dish.id}
                  className={`rounded-sm border p-2.5 space-y-1.5 ${
                    active ? 'border-primary bg-primary/5' : 'border-base-300 bg-base-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{dish.name}</span>
                    <span className="font-mono text-success font-bold">{formatVnd(dish.sellPriceVnd)}</span>
                  </div>
                  <div className="font-mono text-[10px] opacity-75">
                    {dish.itemKind === 'food' ? `Bếp Tier ${dish.requiredTier}+` : `Quầy Nước Tier ${dish.requiredTier}+`} · Nấu {dish.cookSeconds}s
                  </div>
                  <div className="text-[10px] opacity-85">
                    Nguyên liệu:{' '}
                    {Object.entries(dish.ingredients)
                      .map(([k, qty]) => `${marketByItem[k]?.itemName ?? k} ×${qty}`)
                      .join(', ')}
                  </div>
                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() =>
                        setGardenState((prev) => ({
                          ...prev,
                          restaurant: toggleMenuDish(getRestaurantState(prev.restaurant), dish.id),
                        }))
                      }
                      className={`btn btn-xs w-full h-6 min-h-0 ${
                        active ? 'btn-primary' : 'btn-outline'
                      }`}
                    >
                      {active ? 'Đang bán trên Menu' : 'Đưa lên Menu'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={gardenState.balanceVnd < dish.unlockCostVnd}
                      onClick={() =>
                        setGardenState((prev) => {
                          const res = unlockRestaurantDish(
                            getRestaurantState(prev.restaurant),
                            prev.balanceVnd,
                            dish.id,
                          );
                          return { ...prev, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
                        })
                      }
                      className="btn btn-xs btn-warning w-full h-6 min-h-0"
                    >
                      Nghiên cứu mở món · {formatVnd(dish.unlockCostVnd)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'fridge' && (
          <div className="space-y-3">
            {/* Farm-to-Table Transfer Card */}
            <div className="rounded-sm border border-success/40 bg-success/5 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-semibold text-success">
                  <Sprout className="h-4 w-4" />
                  <span>Chuyển thẳng nguyên liệu từ Vườn (Shipping Bin) sang Tủ lạnh</span>
                </div>
                <div className="text-[10px] opacity-80">
                  Hiện có <strong>{cookableBinItems.length}</strong> lô nguyên liệu nấu ăn được trong Shipping Bin (chuyển miễn phí 0 đ).
                </div>
              </div>
              <button
                type="button"
                disabled={cookableBinItems.length === 0}
                onClick={() => setGardenState((prev) => transferShippingBinToFridge(prev))}
                className="btn btn-xs btn-success h-7 min-h-0"
              >
                Chuyển tất cả từ Vườn (0 đ)
              </button>
            </div>

            {/* Restaurant Ingredient Catalog & Market Buying */}
            <div className="overflow-x-auto rounded-sm border border-base-300">
              <table className="table table-xs w-full">
                <thead>
                  <tr className="bg-base-200 text-[10px]">
                    <th>Nguyên liệu (Catalog Nhà hàng)</th>
                    <th>Dùng cho món</th>
                    <th className="text-right">Tồn Tủ lạnh / Mục tiêu</th>
                    <th className="text-right">Thiếu cycle trước</th>
                    <th className="text-right">Giá mua Market</th>
                    <th className="text-right">Mua từ Market</th>
                  </tr>
                </thead>
                <tbody>
                  {ingredientCatalog.map((entry) => {
                    const mkt = marketByItem[entry.itemId];
                    const buyPrice = mkt?.buyPriceVnd ?? 50_000;
                    return (
                      <tr key={entry.itemId} className="hover:bg-base-200/50">
                        <td className="font-medium">
                          <span>{mkt?.itemName ?? entry.itemId}</span>
                          {entry.inActiveMenu && (
                            <span className="ml-1 badge badge-xs badge-primary badge-outline text-[9px]">Menu</span>
                          )}
                        </td>
                        <td className="text-[10px] opacity-80 max-w-xs truncate">
                          {entry.usedByDishes.join(', ')}
                        </td>
                        <td className="text-right font-mono">
                          <span className={entry.isShortage ? 'text-error font-bold' : 'text-success'}>
                            {entry.inFridge}
                          </span>
                          {entry.targetQty > 0 ? ` / ${entry.targetQty}` : ''}
                        </td>
                        <td className="text-right font-mono">
                          {entry.shortageLastCycle > 0 ? (
                            <span className="badge badge-xs badge-warning">
                              Thiếu {entry.shortageLastCycle} (Vườn ưu tiên)
                            </span>
                          ) : (
                            <span className="opacity-50">0</span>
                          )}
                        </td>
                        <td className="text-right font-mono text-warning font-semibold">
                          {formatVnd(buyPrice)}
                        </td>
                        <td className="text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              disabled={gardenState.balanceVnd < buyPrice * 5}
                              onClick={() => void handleBuyFromMarket(entry.itemId, 5)}
                              className="btn btn-xs btn-outline h-5 min-h-0 px-1.5 text-[10px]"
                            >
                              +5
                            </button>
                            <button
                              type="button"
                              disabled={gardenState.balanceVnd < buyPrice * 10}
                              onClick={() => void handleBuyFromMarket(entry.itemId, 10)}
                              className="btn btn-xs btn-warning h-5 min-h-0 px-1.5 text-[10px]"
                            >
                              +10
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'gacha' && (
          <div className="space-y-3">
            <div className="rounded-sm border border-warning/40 bg-warning/5 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-semibold text-warning">
                  <Sparkles className="h-4 w-4" />
                  <span>Gacha Tuyển dụng Nhân sự (Bảo hiểm SSR: {restaurant.pityCounter}/{GACHA_PITY_LIMIT})</span>
                </div>
                <div className="text-[10px] opacity-80">
                  Trùng nhân sự tự động tăng +1★ và +1 Level! Vé Gacha hiện có: <strong>{restaurant.gachaTickets}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={restaurant.gachaTickets <= 0 && gardenState.balanceVnd < GACHA_SINGLE_COST_VND}
                  onClick={() =>
                    setGardenState((prev) => {
                      const res = pullStaffGacha(getRestaurantState(prev.restaurant), prev.balanceVnd, 1);
                      return { ...prev, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
                    })
                  }
                  className="btn btn-xs btn-primary h-7 min-h-0"
                >
                  Quay 1x ({restaurant.gachaTickets > 0 ? '1 Vé' : formatVnd(GACHA_SINGLE_COST_VND)})
                </button>
                <button
                  type="button"
                  disabled={gardenState.balanceVnd < GACHA_TEN_COST_VND}
                  onClick={() =>
                    setGardenState((prev) => {
                      const res = pullStaffGacha(getRestaurantState(prev.restaurant), prev.balanceVnd, 10);
                      return { ...prev, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
                    })
                  }
                  className="btn btn-xs btn-warning h-7 min-h-0"
                >
                  Quay 10x · {formatVnd(GACHA_TEN_COST_VND)}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {restaurant.staffRoster.map((member) => {
                const tpl = STAFF_POOL.find((t) => t.templateId === member.templateId);
                return (
                  <div
                    key={member.id}
                    className={`rounded-sm border p-2.5 space-y-1.5 ${
                      member.assigned ? 'border-success/50 bg-success/5' : 'border-base-300 bg-base-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {member.avatar} {member.name}
                      </span>
                      <span className="badge badge-xs font-mono">
                        {member.rarity} · {member.stars}★ Lv.{member.level}
                      </span>
                    </div>
                    <div className="text-[10px] opacity-75">{tpl?.traitDesc}</div>
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span>Lương: {formatVnd(tpl?.cycleSalaryVnd ?? 90_000)}/cycle</span>
                      <button
                        type="button"
                        onClick={() =>
                          setGardenState((prev) => ({
                            ...prev,
                            restaurant: toggleStaffShift(getRestaurantState(prev.restaurant), member.id),
                          }))
                        }
                        className={`btn btn-xs h-5 min-h-0 ${
                          member.assigned ? 'btn-success' : 'btn-outline'
                        }`}
                      >
                        {member.assigned ? 'Đang trực ca' : 'Cho vào ca'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'upgrades' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Quests */}
            <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-primary">
                <Award className="h-4 w-4" />
                <span>Nhiệm vụ Nhà hàng</span>
              </div>
              <div className="space-y-2">
                {restaurant.quests.map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 p-2"
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold">{q.title}</div>
                      <div className="font-mono text-[10px] opacity-75">
                        Tiến độ: {q.progress}/{q.target} · Thưởng: {formatVnd(q.rewardVnd)} + {q.rewardTickets} Vé
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={q.claimed || q.progress < q.target}
                      onClick={() =>
                        setGardenState((prev) => {
                          const res = claimRestaurantQuest(
                            getRestaurantState(prev.restaurant),
                            prev.balanceVnd,
                            q.id,
                          );
                          return { ...prev, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
                        })
                      }
                      className="btn btn-xs btn-success h-6 min-h-0"
                    >
                      {q.claimed ? 'Đã nhận' : 'Nhận'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Facility Upgrades */}
            <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-warning">
                <ShoppingBag className="h-4 w-4" />
                <span>Nâng cấp Cơ sở vật chất</span>
              </div>
              <div className="space-y-2">
                {(
                  [
                    {
                      kind: 'table',
                      label: `Mở thêm Bàn ăn (${restaurant.tableCount}/${MAX_TABLES})`,
                      cost: 900_000 + (restaurant.tableCount - 4) * 600_000,
                      maxed: restaurant.tableCount >= MAX_TABLES,
                    },
                    {
                      kind: 'stove',
                      label: `Nâng cấp Bếp nấu (Tier ${restaurant.stoveTier}/3)`,
                      cost: restaurant.stoveTier === 1 ? 2_200_000 : 5_500_000,
                      maxed: restaurant.stoveTier >= 3,
                    },
                    {
                      kind: 'drinkBar',
                      label: `Nâng cấp Quầy nước (Tier ${restaurant.drinkBarTier}/3)`,
                      cost: restaurant.drinkBarTier === 1 ? 1_600_000 : 4_200_000,
                      maxed: restaurant.drinkBarTier >= 3,
                    },
                    {
                      kind: 'fridge',
                      label: `Mở rộng Tủ lạnh (${restaurant.fridgeCapacity}/260 món)`,
                      cost: 800_000 + Math.floor((restaurant.fridgeCapacity - 60) / 40) * 500_000,
                      maxed: restaurant.fridgeCapacity >= 260,
                    },
                  ] as const
                ).map((upg) => (
                  <div
                    key={upg.kind}
                    className="flex items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 p-2"
                  >
                    <span className="font-medium">{upg.label}</span>
                    <button
                      type="button"
                      disabled={upg.maxed || gardenState.balanceVnd < upg.cost}
                      onClick={() =>
                        setGardenState((prev) => {
                          const res = upgradeRestaurantFacility(
                            getRestaurantState(prev.restaurant),
                            prev.balanceVnd,
                            upg.kind,
                          );
                          return { ...prev, balanceVnd: res.nextBalanceVnd, restaurant: res.state };
                        })
                      }
                      className="btn btn-xs btn-primary h-6 min-h-0"
                    >
                      {upg.maxed ? 'Tối đa' : formatVnd(upg.cost)}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
