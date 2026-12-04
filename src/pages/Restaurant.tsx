import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  ChefHat,
  Clock,
  Pause,
  Play,
  ShoppingBag,
  Sparkles,
  Sprout,
  Star,
  TrendingDown,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { buildStealthAsciiBar, UiIcon, UiProgressBar } from '../components/StealthPrimitives';
import { buildAsciiLineOrCandleGrid, sampleAsciiSeries } from '../utils/stealthChart';
import { useStealthFormatter } from '../utils/stealthText';
import { useUiMode } from '../utils/uiMode';
import type {
  GameSocketServerEvent,
  GardenNeighborSummary,
  RestaurantActionPayload,
} from '../../shared/types';
import restaurantThemeUrl from '../../music/Amber_Hour_Restaurant.mp3';
import {
  createInitialGardenState,
  CYCLE_DURATION_MS,
  type GardenState,
} from '../garden/gardenEngine';
import { useBackgroundMusic } from '../hooks/useBackgroundMusic';
import type { MarketItemSnapshot } from '../market/marketEngine';
import {
  ALL_RESTAURANT_INGREDIENT_IDS,
  canPromoteStaff,
  computeRecruitmentPrestige,
  computeRestaurantRoiDashboard,
  computeRosterCap,
  computeStaffWorkSpeed,
  computeTrainingCostVnd,
  ensureStaffRecruitmentPool,
  formatIngredientPortion,
  getBaristaSlotCapacity,
  getCandidateRefreshCost,
  getChefSlotCapacity,
  getFridgeUsedCount,
  getRestaurantAmbienceOverview,
  getRestaurantBaselineSummary,
  getRestaurantIngredientCatalog,
  getRestaurantState,
  getStationSlotBoard,
  getWaiterSlotCapacity,
  MAX_ACTIVE_MENU,
  resolveCustomerType,
  RESTAURANT_DISHES,
  RUSH_HOUR_WINDOW_MS,
  STAFF_RANK_META,
  STAFF_ROLE_LABELS,
  STAFF_STAT_LABELS,
  STAFF_TRAITS,
  stepRestaurantSimulation,
  type StaffStatKey,
} from '../restaurant/restaurantEngine';
import { BISTRO_EXPANSION_TIERS, getLayoutGridSize } from '../restaurant/bistroSpatialEngine';
import { BistroFloorplan2D } from '../restaurant/BistroFloorplan2D';
import {
  AUTH_CHANGED_EVENT,
  buildGameWebSocketUrl,
  fetchMarketOverview,
  fetchMyGarden,
  postRestaurantAction,
  visitNeighborRestaurant,
} from '../services/workerApi';

/**
 * @file src/pages/Restaurant.tsx
 * @brief 3-column Bistro simulation workspace sharing wallet, server cycle, and produce with Garden & Market.
 */

const STORAGE_KEY = 'averoverse_garden_state_v1';
const GUEST_ID_KEY = 'averoverse_garden_guest_id';

type RestaurantTab = 'ops' | 'dashboard' | 'menu' | 'fridge' | 'staff' | 'upgrades' | 'reviews' | 'friends';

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
  const { isStealth } = useUiMode();
  const fmtUi = useStealthFormatter();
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
  const [opsViewMode, setOpsViewMode] = useState<'columns' | 'floorplan' | 'split'>('split');
  const [running, setRunning] = useState(true);
  const [guestId] = useState<string>(() => getOrCreateGuestId());
  const [hydrated, setHydrated] = useState(false);
  const [countdownText, setCountdownText] = useState('12:00');
  const [isRushHourNow, setIsRushHourNow] = useState(false);
  const [nextTickAt, setNextTickAt] = useState<number>(() => Date.now() + CYCLE_DURATION_MS);
  const [marketByItem, setMarketByItem] = useState<Record<string, MarketItemSnapshot>>({});
  const [selectedChartIdx, setSelectedChartIdx] = useState<number | null>(null);
  const [mobileOpsCol, setMobileOpsCol] = useState<'all' | 'tables' | 'orders' | 'staff'>('all');
  const [neighbors, setNeighbors] = useState<GardenNeighborSummary[]>([]);
  const [visitingOwner, setVisitingOwner] = useState<{
    ownerId: string;
    username: string;
    displayName: string;
  } | null>(null);
  const [visitingState, setVisitingState] = useState<GardenState | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [authRevision, setAuthRevision] = useState(0);

  const latestGardenStateRef = useRef<GardenState>(gardenState);
  latestGardenStateRef.current = gardenState;
  const mutatingRef = useRef(false);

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
    if (mutatingRef.current) return;
    try {
      const [gardenRes, marketRes] = await Promise.all([
        fetchMyGarden(guestId),
        fetchMarketOverview().catch(() => null),
      ]);
      if (!mutatingRef.current) {
        setGardenState(gardenRes.state);
        latestGardenStateRef.current = gardenRes.state;
      }
      setNeighbors(gardenRes.neighbors ?? []);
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
    const onAuthChanged = () => setAuthRevision((n) => n + 1);
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
  }, []);

  useEffect(() => {
    void syncWithServer();
  }, [syncWithServer, authRevision]);

  // Persist local cache immediately on state updates
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(gardenState));
    } catch {
      // Ignore storage error
    }
  }, [gardenState]);

  // Real-time backend WebSocket sync (/api/game/ws powered by GameSessionDO 2.5s ticks & mutations)
  useEffect(() => {
    if (!hydrated || !running || visitingOwner) return;
    let ws: WebSocket | null = null;
    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(buildGameWebSocketUrl(guestId));
        ws.onmessage = (evt) => {
          if (mutatingRef.current) return;
          try {
            const msg = JSON.parse(String(evt.data)) as GameSocketServerEvent;
            if (msg.type === 'welcome' || msg.type === 'state_sync') {
              const nextState = msg.state as GardenState;
              if (nextState) {
                setGardenState(nextState);
                latestGardenStateRef.current = nextState;
              }
              setNextTickAt(Date.now() + msg.world.remainingMs);
              const mkt = msg.market as { items?: MarketItemSnapshot[] } | undefined;
              if (mkt?.items) {
                const map: Record<string, MarketItemSnapshot> = {};
                for (const it of mkt.items) {
                  map[it.itemId] = it;
                }
                setMarketByItem(map);
              }
            }
          } catch {
            // Ignore malformed socket frames
          }
        };
        ws.onclose = () => {
          if (!closed) {
            reconnectTimer = window.setTimeout(connect, 5000);
          }
        };
      } catch {
        // Ignore transient WS setup error
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // Ignore close errors
      }
    };
  }, [guestId, hydrated, running, visitingOwner, authRevision]);

  // Shared 12-minute server cycle countdown
  useEffect(() => {
    const timer = window.setInterval(() => {
      const rem = Math.max(0, nextTickAt - Date.now());
      const mins = Math.floor(rem / 60000);
      const secs = Math.floor((rem % 60000) / 1000);
      setCountdownText(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
      setIsRushHourNow(rem > 0 && rem <= RUSH_HOUR_WINDOW_MS);
      if (rem <= 0) {
        void syncWithServer();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [nextTickAt, syncWithServer]);

  // Fair 1x live simulation loop (250ms tick)
  useEffect(() => {
    if (!running || visitingOwner) return;
    const timer = window.setInterval(() => {
      if (mutatingRef.current) return;
      const rem = Math.max(0, nextTickAt - Date.now());
      const isRush = rem <= RUSH_HOUR_WINDOW_MS;
      setGardenState((prev) => {
        const currentRest = getRestaurantState(prev.restaurant);
        const res = stepRestaurantSimulation(currentRest, 0.25, prev.balanceVnd, isRush);
        const next = {
          ...prev,
          balanceVnd: res.nextBalanceVnd,
          restaurant: res.state,
        };
        latestGardenStateRef.current = next;
        return next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [running, nextTickAt, visitingOwner]);

  const runBackendAction = useCallback(
    async (action: RestaurantActionPayload) => {
      if (visitingOwner) return;
      mutatingRef.current = true;
      setActionBusy(true);
      try {
        const res = await postRestaurantAction(guestId, action);
        setGardenState(res.state);
        latestGardenStateRef.current = res.state;
        setNextTickAt(Date.now() + res.world.remainingMs);
        if (res.market) {
          const map: Record<string, MarketItemSnapshot> = {};
          for (const it of res.market.items) {
            map[it.itemId] = it;
          }
          setMarketByItem(map);
        }
        if (action.type !== 'tick') {
          const fallbackLog = res.state.restaurant?.logs?.[0];
          const text = res.ok
            ? res.actionLog || fallbackLog || 'Thao tác thành công.'
            : res.actionLog || fallbackLog || 'Không thể thực hiện thao tác.';
          setActionFeedback({ ok: res.ok, text });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.';
        setActionFeedback({ ok: false, text: message });
      } finally {
        mutatingRef.current = false;
        setActionBusy(false);
      }
    },
    [guestId, visitingOwner],
  );

  const handleVisitNeighbor = async (ownerId: string) => {
    try {
      const res = await visitNeighborRestaurant(ownerId);
      setVisitingOwner(res.owner);
      setVisitingState(res.state);
      setTab('ops');
    } catch {
      // Ignore transient visit error
    }
  };

  const activeState = visitingState ?? gardenState;
  const isReadOnly = Boolean(visitingOwner);

  const restaurant = useMemo(() => getRestaurantState(activeState.restaurant), [activeState.restaurant]);
  const baselineSummary = useMemo(() => getRestaurantBaselineSummary(restaurant), [restaurant]);
  const ingredientCatalog = useMemo(() => getRestaurantIngredientCatalog(restaurant), [restaurant]);
  const totalBaselineTargetQty = useMemo(
    () => ingredientCatalog.reduce((sum, e) => sum + (e.inActiveMenu ? e.targetQty : 0), 0),
    [ingredientCatalog],
  );
  const marketBuyPrices = useMemo(() => {
    const prices: Record<string, number> = {};
    for (const [id, snap] of Object.entries(marketByItem)) {
      prices[id] = snap.buyPriceVnd;
    }
    return prices;
  }, [marketByItem]);
  const roiDashboard = useMemo(
    () => computeRestaurantRoiDashboard(restaurant, marketBuyPrices),
    [restaurant, marketBuyPrices],
  );
  const cycleChartPoints = useMemo(() => {
    const settled = (restaurant.cycleHistory ?? []).map((pt) => ({ ...pt, isLive: false }));
    const liveServed = Object.values(restaurant.cycleDishSales ?? {}).reduce((s, n) => s + n, 0);
    const livePoint = {
      cycle: activeState.cycle,
      revenueVnd: roiDashboard.summary.cycleRevenueVnd,
      ingredientSpendVnd: roiDashboard.summary.cycleIngredientSpendVnd,
      payrollVnd: roiDashboard.summary.cycleEstimatedPayrollVnd,
      netProfitVnd: roiDashboard.summary.cycleNetProfitVnd,
      roiPct: roiDashboard.summary.cycleRoiPct,
      servedCount: liveServed,
      isLive: true,
    };
    return [...settled.filter((p) => p.cycle !== activeState.cycle), livePoint].slice(-14);
  }, [restaurant.cycleHistory, restaurant.cycleDishSales, activeState.cycle, roiDashboard]);
  const fridgeUsed = useMemo(() => getFridgeUsedCount(restaurant.fridge), [restaurant.fridge]);
  const ambienceOverview = useMemo(() => getRestaurantAmbienceOverview(restaurant), [restaurant]);
  const isOpen = restaurant.operatingStatus !== 'CLOSED' && ambienceOverview.readiness.canOpen;
  const cookableBinItems = useMemo(
    () => activeState.shippingBin.filter((it) => ALL_RESTAURANT_INGREDIENT_IDS.has(it.cropId)),
    [activeState.shippingBin],
  );

  const handleBuyFromMarket = async (itemId: string, qty: number) => {
    await runBackendAction({ type: 'buy_ingredient', itemId, qty });
  };

  const chefs = restaurant.staffRoster.filter((s) => s.role === 'chef' && s.assigned);
  const baristas = restaurant.staffRoster.filter((s) => s.role === 'barista' && s.assigned);
  const waiters = restaurant.staffRoster.filter((s) => s.role === 'waiter' && s.assigned);
  const floorDims = getLayoutGridSize(restaurant.layout);
  const rosterCap = computeRosterCap(restaurant.level, floorDims.expansionLevel);
  const hydratedStaffRest = useMemo(
    () => ensureStaffRecruitmentPool(restaurant, activeState.cycle || 1),
    [restaurant, activeState.cycle],
  );
  const cookableMenuCount = useMemo(
    () =>
      restaurant.activeMenu.filter((dishId) => {
        const spec = RESTAURANT_DISHES[dishId];
        if (!spec) return false;
        return Object.entries(spec.ingredients).every(
          ([k, req]) => (restaurant.fridge[k] ?? 0) >= req,
        );
      }).length,
    [restaurant.activeMenu, restaurant.fridge],
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-base-100 text-xs">
      {/* Top Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="flex items-center gap-1.5 font-semibold text-warning">
            <UiIcon icon={UtensilsCrossed} ascii="[BST]" className="h-4 w-4" />
            <span>AveroVerse Bistro</span>
          </span>
          <span className="badge badge-sm badge-neutral font-mono text-warning font-bold">
            {formatVnd(activeState.balanceVnd)}
          </span>
          <span className="flex items-center gap-1 font-mono text-[11px]">
            <UiIcon icon={Clock} ascii="[T]" className="h-3 w-3 opacity-70" />
            <span>Cycle #{activeState.cycle}</span>
            <span className="opacity-60">({countdownText})</span>
          </span>
          {isRushHourNow && (
            <span className="badge badge-sm badge-error animate-pulse font-mono font-bold">
              {fmtUi('🔥 RUSH HOUR (3p cuối)')}
            </span>
          )}
          <button
            type="button"
            onClick={() => setTab('reviews')}
            className="badge badge-sm badge-ghost border border-base-300 font-mono cursor-pointer hover:border-warning"
            title="Xem đánh giá & nhận xét từ khách hàng"
          >
            <UiIcon icon={Star} ascii="*" className="mr-1 h-3 w-3 text-warning" />
            {fmtUi(`${restaurant.rating.toFixed(2)} · Lv.${restaurant.level}`)}
          </button>
          <span className="badge badge-sm badge-ghost border border-base-300 font-mono">
            Doanh thu cycle: {formatVnd(restaurant.cycleRevenueVnd)}
          </span>
          {roiDashboard.lossMenuDishes.length > 0 && (
            <button
              type="button"
              onClick={() => setTab('dashboard')}
              className="badge badge-sm badge-error gap-1 font-mono cursor-pointer"
              title="Có món trong thực đơn đang bán lỗ nếu nhập nguyên liệu từ Market"
            >
              <UiIcon icon={AlertTriangle} ascii="[!]" className="h-3 w-3" />
              <span>Bán lỗ ({roiDashboard.lossMenuDishes.length})</span>
            </button>
          )}
          {(restaurant.flowerDecorCyclesLeft ?? 0) > 0 && (
            <span
              className="badge badge-sm badge-secondary gap-1 font-mono"
              title="Bình Hoa Tươi từ Flower Backyard: -25% tụt kiên nhẫn khách & +15% Tip"
            >
              {fmtUi(`🌸 ${restaurant.flowerDecorName ?? 'Hoa tươi'} (${restaurant.flowerDecorCyclesLeft}c)`)}
            </span>
          )}
          {(restaurant.serviceStreak ?? 0) >= 2 && (
            <span
              className="badge badge-sm badge-warning gap-1 font-mono font-bold"
              title={`Chuỗi phục vụ 4-5★ liên tiếp (Kỷ lục: ${restaurant.bestServiceStreak ?? restaurant.serviceStreak})`}
            >
              🔥 Streak {restaurant.serviceStreak}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isReadOnly && (
            <button
              type="button"
              disabled={actionBusy || (!isOpen && !ambienceOverview.readiness.canOpen)}
              onClick={() =>
                void runBackendAction({
                  type: 'set_operating_status',
                  status: isOpen ? 'CLOSED' : 'OPEN',
                })
              }
              title={
                isOpen
                  ? 'Tạm Đóng cửa (Prep Phase)'
                  : ambienceOverview.readiness.canOpen
                    ? 'Mở cửa đón khách'
                    : 'Cần đủ thiết bị bắt buộc ở Bistro 3D trước khi mở'
              }
              className={`btn btn-xs h-6 min-h-0 font-mono ${isOpen ? 'btn-success' : 'btn-error'}`}
            >
              {isOpen ? '🟢 OPEN' : '🔴 CLOSED'}
            </button>
          )}
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className={`btn btn-xs h-6 min-h-0 gap-1 ${running ? 'btn-success' : 'btn-warning'}`}
            >
              {running ? (
                <UiIcon icon={Pause} ascii="[||]" className="h-3 w-3" />
              ) : (
                <UiIcon icon={Play} ascii="[>]" className="h-3 w-3" />
              )}
              <span>{running ? 'Đang chạy (1x)' : 'Tạm dừng'}</span>
            </button>
          )}

          <div className="flex items-center gap-1 rounded-sm border border-base-300 bg-base-100/70 px-1.5 py-0.5">
            <button
              type="button"
              onClick={toggleMusicMuted}
              className="btn btn-ghost btn-xs h-5 w-5 min-h-0 p-0"
              title={musicMuted ? 'Unmute restaurant theme' : 'Mute restaurant theme'}
            >
              {musicMuted || musicVolume <= 0 ? (
                <UiIcon icon={VolumeX} ascii="[M]" className="h-3 w-3 opacity-60" />
              ) : (
                <UiIcon icon={Volume2} ascii="[S]" className="h-3 w-3 text-warning" />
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

      {/* Visiting Banner */}
      {visitingOwner && (
        <div className="flex items-center justify-between gap-2 border-b border-info/40 bg-info/15 px-3 py-1.5 text-info">
          <span className="font-semibold">
            Đang ghé thăm Bistro của {visitingOwner.displayName} (@{visitingOwner.username}) — Chế độ chỉ xem
          </span>
          <button
            type="button"
            onClick={() => {
              setVisitingOwner(null);
              setVisitingState(null);
            }}
            className="btn btn-xs btn-info h-6 min-h-0"
          >
            Về quán của tôi
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex items-center border-b border-base-300 bg-base-100 px-2 md:px-3 py-1.5 overflow-x-auto">
        <div className="join flex-nowrap shrink-0">
          {(
            [
              { id: 'ops', label: 'Vận hành & Mô phỏng' },
              {
                id: 'dashboard',
                label:
                  roiDashboard.lossMenuDishes.length > 0
                    ? `ROI & Tài chính (⚠️ ${roiDashboard.lossMenuDishes.length} lỗ)`
                    : 'ROI & Tài chính',
              },
              { id: 'menu', label: `Thực đơn (${restaurant.activeMenu.length}/${MAX_ACTIVE_MENU})` },
              { id: 'fridge', label: `Tủ lạnh & Market (${fridgeUsed} kg · ∞)` },
              { id: 'staff', label: `Nhân sự (${restaurant.staffRoster.length}/${rosterCap})` },
              { id: 'upgrades', label: 'Nhiệm vụ & Nâng cấp' },
              { id: 'reviews', label: `Đánh giá ⭐ (${(restaurant.reviews ?? []).length})` },
              { id: 'friends', label: `Bạn bè (${neighbors.length})` },
            ] as Array<{ id: RestaurantTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`btn btn-xs h-7 md:h-6 min-h-0 join-item px-2.5 text-[11px] shrink-0 whitespace-nowrap ${
                tab === t.id ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              {fmtUi(t.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 md:p-3">
        {tab === 'ops' && (
          <div className="flex lg:h-full min-h-0 flex-col gap-2.5 md:gap-3">
            {cookableMenuCount === 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-error bg-error/10 px-3 py-2 text-error">
                <div className="flex items-center gap-2">
                  <UiIcon icon={AlertTriangle} ascii="[!]" className="h-4 w-4 shrink-0" />
                  <span className="text-[11px] font-medium">
                    Tủ lạnh đang hết nguyên liệu cho toàn bộ món trên Menu nên khách không thể gọi món!
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {!restaurant.autoRestockFromMarket && !isReadOnly && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void runBackendAction({ type: 'toggle_auto_restock' })}
                      className="btn btn-xs btn-warning h-6 min-h-0"
                    >
                      Bật Tự nhập Market
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTab('fridge')}
                    className="btn btn-xs btn-error h-6 min-h-0"
                  >
                    Vào Tủ lạnh & Market
                  </button>
                </div>
              </div>
            )}
            {/* Readiness Warning Banner if CLOSED */}
            {!isOpen && (
              <div className="rounded-sm border border-error/60 bg-error/10 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-error">🔴 Nhà hàng đang ĐÓNG CỬA:</strong>{' '}
                  {ambienceOverview.readiness.canOpen
                    ? 'Quán đang trong trạng thái Prep/Tạm đóng.'
                    : `Thiếu ${ambienceOverview.readiness.hardMissingCount} mục bắt buộc (${ambienceOverview.readiness.checks
                        .filter((c) => c.required && !c.passed)
                        .map((c) => c.label)
                        .join(', ')}). Hãy hoàn thiện bố cục trong Bistro 3D!`}
                </div>
                {!isReadOnly && ambienceOverview.readiness.canOpen && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void runBackendAction({ type: 'set_operating_status', status: 'OPEN' })}
                    className="btn btn-xs btn-success h-6 min-h-0"
                  >
                    Mở Cửa Quán
                  </button>
                )}
              </div>
            )}

            {/* Ops View Mode Toggle (3 Cột | Sơ đồ 2D Live | Song song) */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="join">
                {(
                  [
                    { id: 'split', label: 'Song song (2D + 3 Cột)' },
                    { id: 'floorplan', label: 'Mini-Map 2D Live (A*)' },
                    { id: 'columns', label: 'Chỉ 3 Cột (Text UI)' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setOpsViewMode(m.id)}
                    className={`btn btn-xs h-6 min-h-0 join-item ${
                      opsViewMode === m.id ? 'btn-primary' : 'btn-outline'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[10px] opacity-75">
                Xây dựng, mua thiết bị & sắp xếp bàn ghế thực hiện trực tiếp tại Bistro 3D
              </span>
            </div>

            {(opsViewMode === 'floorplan' || opsViewMode === 'split') && (
              <BistroFloorplan2D restaurant={restaurant} />
            )}

            {/* Mobile Column Filter */}
            {opsViewMode !== 'floorplan' && (
              <>
            <div className="flex lg:hidden items-center gap-1 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: 'Tất cả (3 cột)' },
                  { id: 'tables', label: `Bàn (${restaurant.tables.length})` },
                  { id: 'orders', label: `Order (${restaurant.orders.length})` },
                  { id: 'staff', label: `Nhân sự (${chefs.length + waiters.length})` },
                ] as const
              ).map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => setMobileOpsCol(col.id)}
                  className={`btn btn-xs h-6 min-h-0 shrink-0 ${
                    mobileOpsCol === col.id ? 'btn-primary' : 'btn-outline'
                  }`}
                >
                  {col.label}
                </button>
              ))}
            </div>

            {/* 3-Column Live Operations */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 flex-1 min-h-0">
              {/* Column 1: Customers & Tables */}
              <div
                className={`${
                  mobileOpsCol === 'all' || mobileOpsCol === 'tables' ? 'flex' : 'hidden'
                } lg:flex flex-col rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-2 lg:overflow-y-auto`}
              >
                <div className="flex items-center justify-between border-b border-base-300 pb-1.5">
                  <span className="flex items-center gap-1.5 font-semibold text-primary">
                    <UiIcon icon={Users} ascii="[USR]" className="h-3.5 w-3.5" />
                    <span>Khách hàng &amp; Bàn ({restaurant.tables.length})</span>
                  </span>
                  <span className="font-mono text-[10px] opacity-65">
                    {cookableMenuCount > 0
                      ? `Khách kế: ~${Math.max(1, Math.ceil(restaurant.spawnCooldownSec))}s`
                      : 'Hết nguyên liệu'}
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
                                : tbl.status === 'dirty'
                                  ? 'badge-neutral'
                                  : tbl.status === 'eating'
                                    ? 'badge-success'
                                    : 'badge-warning'
                            }`}
                          >
                            {tbl.status === 'empty' && 'Trống'}
                            {tbl.status === 'dirty' && 'Bàn bẩn'}
                            {tbl.status === 'waiting_order' && 'Chờ món'}
                            {tbl.status === 'eating' && 'Đang ăn'}
                          </span>
                        </div>
                        {tbl.status === 'dirty' ? (
                          <div className="text-[10px] text-warning font-medium">
                            🧽 Nhân viên đang ra dọn bàn...
                          </div>
                        ) : tbl.customerName ? (
                          <>
                            <div className="text-[11px] font-medium flex items-center justify-between gap-1">
                              <span>
                                {fmtUi(
                                  `${
                                    (tbl.customerType ?? resolveCustomerType(tbl.customerName)) === 'critic'
                                      ? '🎩 '
                                      : (tbl.customerType ?? resolveCustomerType(tbl.customerName)) === 'tourist'
                                        ? '🧳 '
                                        : ''
                                  }${tbl.customerName} · `,
                                )}
                                <span className="text-info">{ord?.dishName}</span>
                              </span>
                              {ord?.priority && (
                                <span className="badge badge-xs badge-warning font-mono">{fmtUi('⚡ Ưu tiên')}</span>
                              )}
                            </div>
                            {tbl.status === 'waiting_order' && (
                              <>
                                <UiProgressBar
                                  tone={tbl.patiencePct < 35 ? 'error' : 'warning'}
                                  className="w-full h-1.5"
                                  value={tbl.patiencePct}
                                  max={100}
                                  width={12}
                                />
                                {!isReadOnly && ord && (
                                  <div className="flex items-center gap-1 pt-0.5">
                                    <button
                                      type="button"
                                      disabled={actionBusy}
                                      onClick={() =>
                                        void runBackendAction({ type: 'prioritize_order', tableIndex: tbl.index })
                                      }
                                      className={`btn btn-xs h-5 min-h-0 px-1.5 text-[10px] ${
                                        ord.priority ? 'btn-warning' : 'btn-ghost border border-base-300'
                                      }`}
                                    >
                                      {fmtUi(`⚡ ${ord.priority ? 'Bỏ ưu tiên' : 'Ưu tiên'}`)}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={actionBusy || Boolean(ord.assistedByOwner)}
                                      onClick={() =>
                                        void runBackendAction({ type: 'assist_table', tableIndex: tbl.index })
                                      }
                                      className="btn btn-xs btn-success h-5 min-h-0 px-1.5 text-[10px]"
                                    >
                                      {fmtUi(
                                        ord.assistedByOwner
                                          ? '✓ Đã hỗ trợ'
                                          : ord.status === 'ready' || ord.status === 'serving'
                                            ? '🏃 Phụ bưng'
                                            : '🍵 Chăm sóc +18%',
                                      )}
                                    </button>
                                  </div>
                                )}
                              </>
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
              <div
                className={`${
                  mobileOpsCol === 'all' || mobileOpsCol === 'orders' ? 'flex' : 'hidden'
                } lg:flex flex-col rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-2 lg:overflow-y-auto`}
              >
                <div className="flex items-center justify-between border-b border-base-300 pb-1.5">
                  <span className="flex items-center gap-1.5 font-semibold text-warning">
                    <UiIcon icon={UtensilsCrossed} ascii="[ORD]" className="h-3.5 w-3.5" />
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
                            <UiProgressBar tone="warning" className="w-full h-1.5" value={cookPct} max={100} width={14} />
                          )}
                          <div className="flex items-center justify-between font-mono text-[10px] opacity-75">
                            <span>
                              {fmtUi(
                                chef ? `${chef.avatar} ${chef.name}` : waiter ? `${waiter.avatar} ${waiter.name}` : 'Chờ nhân sự...',
                              )}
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
              <div
                className={`${
                  mobileOpsCol === 'all' || mobileOpsCol === 'staff' ? 'flex' : 'hidden'
                } lg:flex flex-col rounded-sm border border-base-300 bg-base-200/30 p-2.5 space-y-2 lg:overflow-y-auto`}
              >
                <div className="flex items-center justify-between border-b border-base-300 pb-1.5">
                  <span className="flex items-center gap-1.5 font-semibold text-success">
                    <UiIcon icon={ChefHat} ascii="[STF]" className="h-3.5 w-3.5" />
                    <span>Bếp ({chefs.length}) · Bar ({baristas.length}) · PV ({waiters.length})</span>
                  </span>
                </div>
                <div className="space-y-1.5">
                  {[...chefs, ...baristas, ...waiters].map((staff) => {
                    const speedMult = computeStaffWorkSpeed(staff);
                    const rankMeta = STAFF_RANK_META[staff.rank];
                    return (
                      <div
                        key={staff.id}
                        className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {fmtUi(`${staff.avatar} ${staff.name}`)}
                          </span>
                          <span className="badge badge-xs badge-ghost font-mono">
                            {fmtUi(`B${staff.rank} ${rankMeta.label} · Lv.${staff.level}`)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono text-[10px] opacity-80">
                          <span>
                            {staff.unpaid ? (
                              <span className="text-error font-semibold">⚠️ Nợ lương</span>
                            ) : staff.busyOrderId ? (
                              <span className="text-warning font-semibold">Đang xử lý đơn</span>
                            ) : (
                              <span className="text-success">⚡ {Math.round(staff.energy)}% · Rảnh</span>
                            )}
                          </span>
                          <span>
                            {fmtUi(`x${speedMult.toFixed(2)} · ${formatVnd(staff.cycleSalaryVnd)}/c`)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Logs & Live Customer Reviews */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 shrink-0">
              <div className="h-24 overflow-y-auto rounded-sm border border-base-300 bg-base-200/40 p-2 font-mono text-[10px] space-y-0.5">
                {restaurant.logs.map((line, i) => (
                  <div key={i} className="opacity-85">
                    {fmtUi(line)}
                  </div>
                ))}
              </div>
              <div className="h-24 overflow-y-auto rounded-sm border border-base-300 bg-base-200/40 p-2 text-[10px] space-y-1">
                <div className="flex items-center justify-between font-semibold text-warning">
                  <span>Đánh giá khách mới nhất</span>
                  <button
                    type="button"
                    onClick={() => setTab('reviews')}
                    className="link link-hover text-[10px]"
                  >
                    {fmtUi('Xem tất cả →')}
                  </button>
                </div>
                {(restaurant.reviews ?? []).length === 0 ? (
                  <div className="opacity-60">Chưa có đánh giá nào. Đón khách để nhận feedback!</div>
                ) : (
                  (restaurant.reviews ?? []).slice(0, 4).map((rev) => (
                    <div key={rev.id} className="flex items-center justify-between gap-2 border-b border-base-300/40 pb-0.5">
                      <span className="truncate">
                        <strong className="text-warning">{fmtUi('★'.repeat(rev.stars))}</strong>{' '}
                        <span className="font-medium">{rev.customerName}:</span> {rev.comment}
                      </span>
                      {rev.tipVnd > 0 && (
                        <span className="font-mono text-success shrink-0">+{formatVnd(rev.tipVnd)}</span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
              </>
            )}
          </div>
        )}

        {tab === 'dashboard' && (
          <div className="space-y-3">
            {/* Live Loss Alert Banner */}
            {roiDashboard.lossMenuDishes.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-error bg-error/10 p-2.5 text-error">
                <div className="flex items-start gap-2">
                  <UiIcon icon={AlertTriangle} ascii="[!]" className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">
                      Cảnh báo bán lỗ: {roiDashboard.lossMenuDishes.map((d) => d.name).join(', ')}
                    </div>
                    <div className="text-[11px] opacity-90">
                      Giá vốn nhập 100% từ Market đang cao hơn giá bán món. Hãy chuyển nguyên liệu 0 đ từ Vườn sang Tủ lạnh hoặc tắt bớt món lỗ khỏi Thực đơn!
                    </div>
                  </div>
                </div>
                {restaurant.activeMenu.length > 1 && !isReadOnly && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => {
                      void (async () => {
                        for (const lossDish of roiDashboard.lossMenuDishes) {
                          await runBackendAction({ type: 'toggle_menu', dishId: lossDish.dishId });
                        }
                      })();
                    }}
                    className="btn btn-xs btn-error h-6 min-h-0"
                  >
                    Tắt món lỗ khỏi Menu
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-sm border border-success/40 bg-success/10 p-2 text-success">
                <span className="flex items-center gap-1.5 font-semibold">
                  <UiIcon icon={TrendingUp} ascii="[OK]" className="h-4 w-4" />
                  <span>Tất cả món đang bán đều có biên lợi nhuận dương theo giá Market hiện tại.</span>
                </span>
                {roiDashboard.bestRoiDish && (
                  <span className="font-mono text-[11px]">
                    ROI cao nhất: {roiDashboard.bestRoiDish.name} (+{roiDashboard.bestRoiDish.roiPct}%)
                  </span>
                )}
              </div>
            )}

            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="rounded-sm border border-base-300 bg-base-200/40 p-2.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] opacity-75">
                  <span>Lãi ròng Cycle #{gardenState.cycle}</span>
                  <UiIcon icon={BarChart3} ascii="[ROI]" className="h-3.5 w-3.5 text-primary" />
                </div>
                <div
                  className={`font-mono text-base font-bold ${
                    roiDashboard.summary.cycleNetProfitVnd >= 0 ? 'text-success' : 'text-error'
                  }`}
                >
                  {roiDashboard.summary.cycleNetProfitVnd >= 0 ? '+' : ''}
                  {formatVnd(roiDashboard.summary.cycleNetProfitVnd)}
                </div>
                <div className="font-mono text-[10px] opacity-75">
                  ROI Cycle: {roiDashboard.summary.cycleRoiPct >= 0 ? '+' : ''}
                  {roiDashboard.summary.cycleRoiPct}%
                </div>
              </div>

              <div className="rounded-sm border border-base-300 bg-base-200/40 p-2.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] opacity-75">
                  <span>Tổng Lãi ròng &amp; ROI Tích lũy</span>
                  {roiDashboard.summary.totalNetProfitVnd >= 0 ? (
                    <UiIcon icon={TrendingUp} ascii="[+]" className="h-3.5 w-3.5 text-success" />
                  ) : (
                    <UiIcon icon={TrendingDown} ascii="[-]" className="h-3.5 w-3.5 text-error" />
                  )}
                </div>
                <div
                  className={`font-mono text-base font-bold ${
                    roiDashboard.summary.totalNetProfitVnd >= 0 ? 'text-success' : 'text-error'
                  }`}
                >
                  {roiDashboard.summary.totalNetProfitVnd >= 0 ? '+' : ''}
                  {formatVnd(roiDashboard.summary.totalNetProfitVnd)}
                </div>
                <div className="font-mono text-[10px] opacity-75">
                  ROI Tổng: {roiDashboard.summary.totalRoiPct >= 0 ? '+' : ''}
                  {roiDashboard.summary.totalRoiPct}% (Đã phục vụ {restaurant.totalServed} lượt)
                </div>
              </div>

              <div className="rounded-sm border border-base-300 bg-base-200/40 p-2.5 space-y-1">
                <div className="text-[11px] opacity-75">Điểm hòa vốn Quỹ lương / Cycle</div>
                <div className="font-mono text-base font-bold text-warning">
                  {roiDashboard.summary.breakEvenDishesPerCycle} món / cycle
                </div>
                <div className="font-mono text-[10px] opacity-75">
                  Quỹ lương dự kiến: {formatVnd(roiDashboard.summary.cycleEstimatedPayrollVnd)}
                </div>
              </div>

              <div className="rounded-sm border border-base-300 bg-base-200/40 p-2.5 space-y-1">
                <div className="text-[11px] opacity-75">Cơ cấu Chi phí Tích lũy</div>
                <div className="font-mono text-base font-bold">
                  {formatVnd(roiDashboard.summary.totalCostVnd)}
                </div>
                <div className="font-mono text-[10px] opacity-75">
                  Market: {formatVnd(roiDashboard.summary.totalIngredientSpendVnd)} · Lương: {formatVnd(roiDashboard.summary.totalPayrollPaidVnd)} · Nâng cấp: {formatVnd(roiDashboard.summary.totalUpgradeSpendVnd)}
                </div>
              </div>
            </div>

            {/* Per-Cycle ROI & P&L Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Chart 1: ROI % per Cycle */}
              <div className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <UiIcon icon={TrendingUp} ascii="[ROI]" className="h-3.5 w-3.5 text-primary" />
                    <span>Biểu đồ ROI % theo Cycle</span>
                  </span>
                  <span className="font-mono text-[10px] opacity-70">
                    {cycleChartPoints.length} cycle gần nhất (gồm Cycle #{gardenState.cycle} live)
                  </span>
                </div>
                {(() => {
                  const W = 520;
                  const H = 170;
                  const padL = 44;
                  const padR = 16;
                  const padT = 16;
                  const padB = 26;
                  const plotW = W - padL - padR;
                  const plotH = H - padT - padB;
                  const rois = cycleChartPoints.map((p) => p.roiPct);
                  const minRoi = Math.min(-20, ...rois);
                  const maxRoi = Math.max(40, ...rois);
                  const span = Math.max(10, maxRoi - minRoi);
                  const yFor = (v: number) => padT + ((maxRoi - v) / span) * plotH;
                  const xFor = (i: number) =>
                    cycleChartPoints.length <= 1
                      ? padL + plotW / 2
                      : padL + (i / (cycleChartPoints.length - 1)) * plotW;
                  const zeroY = yFor(0);
                  const linePts = cycleChartPoints.map((p, i) => `${xFor(i)},${yFor(p.roiPct)}`).join(' ');
                  const activeIdx =
                    selectedChartIdx !== null && selectedChartIdx < cycleChartPoints.length
                      ? selectedChartIdx
                      : cycleChartPoints.length - 1;
                  const activePt = cycleChartPoints[activeIdx];
                  const indexedRoi = cycleChartPoints.map((pt, idx) => ({ pt, idx }));
                  const sampledRoi = sampleAsciiSeries(indexedRoi, 26);
                  return (
                    <>
                      {isStealth ? (
                        <div className="font-mono text-[10px] leading-[1.2] text-base-content/90 overflow-x-auto space-y-1">
                          <pre className="m-0 whitespace-pre">
                            {buildAsciiLineOrCandleGrid({
                              rows: 9,
                              colStride: 2,
                              connectLine: true,
                              referenceValue: 0,
                              minBound: -20,
                              maxBound: 40,
                              formatTick: (val) => `${Math.round(val)}%`,
                              points: sampledRoi.map(({ pt }) => ({
                                value: pt.roiPct,
                                isPositive: pt.roiPct >= 0,
                                isHighlighted: activePt ? pt.cycle === activePt.cycle : false,
                              })),
                            }).join('\n')}
                          </pre>
                          <div className="flex flex-wrap items-center gap-1 font-mono text-[9px] text-base-content/70">
                            {sampledRoi.map(({ pt, idx }) => {
                              const isSel = activePt ? pt.cycle === activePt.cycle : false;
                              return (
                                <button
                                  key={`sel-${pt.cycle}`}
                                  type="button"
                                  onMouseEnter={() => setSelectedChartIdx(idx)}
                                  onClick={() => setSelectedChartIdx(idx)}
                                  className={`px-1 rounded-sm ${isSel ? 'bg-primary/25 text-primary font-bold' : 'hover:bg-base-200'}`}
                                >
                                  {`C${pt.cycle}${pt.isLive ? '*' : ''}`}
                                </button>
                              );
                            })}
                            <span className="opacity-70 ml-1">| * &gt;=0% | x &lt;0% | /\\ slope | @ SEL</span>
                          </div>
                        </div>
                      ) : (
                      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44 select-none">
                        <line x1={padL} y1={zeroY} x2={W - padR} y2={zeroY} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="3 3" />
                        <text x={4} y={zeroY + 3} fontSize="10" fill="currentColor" opacity="0.65" className="font-mono">
                          0%
                        </text>
                        <text x={4} y={padT + 8} fontSize="9" fill="currentColor" opacity="0.55" className="font-mono">
                          +{Math.round(maxRoi)}%
                        </text>
                        <text x={4} y={H - padB} fontSize="9" fill="currentColor" opacity="0.55" className="font-mono">
                          {Math.round(minRoi)}%
                        </text>
                        {cycleChartPoints.length > 1 && (
                          <polyline
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth="2.2"
                            strokeLinejoin="round"
                            points={linePts}
                          />
                        )}
                        {cycleChartPoints.map((pt, idx) => {
                          const cx = xFor(idx);
                          const cy = yFor(pt.roiPct);
                          const isSelected = idx === activeIdx;
                          const color = pt.roiPct >= 0 ? '#22c55e' : '#ef4444';
                          return (
                            <g
                              key={`roi-${pt.cycle}`}
                              onMouseEnter={() => setSelectedChartIdx(idx)}
                              onClick={() => setSelectedChartIdx(idx)}
                              className="cursor-pointer"
                            >
                              <circle
                                cx={cx}
                                cy={cy}
                                r={isSelected ? 5.5 : 4}
                                fill={color}
                                stroke={pt.isLive ? '#facc15' : '#0f172a'}
                                strokeWidth={pt.isLive ? 2 : 1.2}
                              />
                              <text
                                x={cx}
                                y={H - 8}
                                textAnchor="middle"
                                fontSize="9"
                                fill="currentColor"
                                opacity={isSelected ? 1 : 0.6}
                                className="font-mono"
                              >
                                C{pt.cycle}{pt.isLive ? '*' : ''}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                      )}
                      {activePt && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm bg-base-200/60 px-2 py-1 font-mono text-[10px]">
                          <span>
                            {fmtUi(`Cycle #${activePt.cycle} ${activePt.isLive ? '(Đang chạy)' : '(Đã chốt)'} · ${activePt.servedCount} suất`)}
                          </span>
                          <span className={activePt.roiPct >= 0 ? 'text-success font-bold' : 'text-error font-bold'}>
                            {fmtUi(`ROI ${activePt.roiPct >= 0 ? '+' : ''}${activePt.roiPct}% · Lãi ròng ${activePt.netProfitVnd >= 0 ? '+' : ''}${formatVnd(activePt.netProfitVnd)}`)}
                          </span>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Chart 2: Revenue vs Total Cost per Cycle */}
              <div className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <UiIcon icon={BarChart3} ascii="[PNL]" className="h-3.5 w-3.5 text-warning" />
                    <span>Doanh thu vs Chi phí theo Cycle</span>
                  </span>
                  <span className="flex items-center gap-2 font-mono text-[10px]">
                    <span className="flex items-center gap-1">
                      {isStealth ? (
                        <span className="text-success font-bold">[+]</span>
                      ) : (
                        <span className="inline-block h-2 w-2 rounded-xs bg-success" />
                      )}
                      Doanh thu
                    </span>
                    <span className="flex items-center gap-1">
                      {isStealth ? (
                        <span className="text-error font-bold">[-]</span>
                      ) : (
                        <span className="inline-block h-2 w-2 rounded-xs bg-error" />
                      )}
                      Chi phí (Market+Lương)
                    </span>
                  </span>
                </div>
                {(() => {
                  const W = 520;
                  const H = 170;
                  const padL = 56;
                  const padR = 12;
                  const padT = 14;
                  const padB = 26;
                  const plotW = W - padL - padR;
                  const plotH = H - padT - padB;
                  const maxVal = Math.max(
                    100_000,
                    ...cycleChartPoints.map((p) => Math.max(p.revenueVnd, p.ingredientSpendVnd + p.payrollVnd)),
                  );
                  const slotW = plotW / Math.max(1, cycleChartPoints.length);
                  const barW = Math.min(18, Math.max(6, slotW * 0.32));
                  const activeIdx =
                    selectedChartIdx !== null && selectedChartIdx < cycleChartPoints.length
                      ? selectedChartIdx
                      : cycleChartPoints.length - 1;
                  const activePt = cycleChartPoints[activeIdx];
                  return (
                    <>
                      {isStealth ? (
                        <div className="font-mono text-[10px] leading-[1.25] text-base-content/90 overflow-x-auto space-y-0.5 max-h-44 overflow-y-auto">
                          {cycleChartPoints.map((pt, idx) => {
                            const costVal = pt.ingredientSpendVnd + pt.payrollVnd;
                            const isSelected = idx === activeIdx;
                            return (
                              <div
                                key={`ascii-pnl-${pt.cycle}`}
                                onClick={() => setSelectedChartIdx(idx)}
                                className={`cursor-pointer whitespace-pre px-1 ${isSelected ? 'bg-base-200 font-semibold' : ''}`}
                              >
                                {`C${String(pt.cycle).padEnd(3, ' ')}${pt.isLive ? '*' : ' '} REV[${buildStealthAsciiBar(pt.revenueVnd, maxVal, 10)}] ${String(Math.round(pt.revenueVnd / 1000)).padStart(4, ' ')}k | CST[${buildStealthAsciiBar(costVal, maxVal, 10)}] ${String(Math.round(costVal / 1000)).padStart(4, ' ')}k`}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44 select-none">
                        <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="currentColor" strokeOpacity="0.25" />
                        <text x={4} y={padT + 8} fontSize="9" fill="currentColor" opacity="0.6" className="font-mono">
                          {Math.round(maxVal / 1000)}k
                        </text>
                        <text x={4} y={H - padB} fontSize="9" fill="currentColor" opacity="0.6" className="font-mono">
                          0đ
                        </text>
                        {cycleChartPoints.map((pt, idx) => {
                          const cx = padL + idx * slotW + slotW / 2;
                          const revH = (pt.revenueVnd / maxVal) * plotH;
                          const costVal = pt.ingredientSpendVnd + pt.payrollVnd;
                          const costH = (costVal / maxVal) * plotH;
                          const isSelected = idx === activeIdx;
                          return (
                            <g
                              key={`pnl-${pt.cycle}`}
                              onMouseEnter={() => setSelectedChartIdx(idx)}
                              onClick={() => setSelectedChartIdx(idx)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={cx - barW - 1}
                                y={H - padB - revH}
                                width={barW}
                                height={Math.max(1, revH)}
                                fill="#22c55e"
                                opacity={isSelected ? 1 : 0.78}
                                rx="1.5"
                              />
                              <rect
                                x={cx + 1}
                                y={H - padB - costH}
                                width={barW}
                                height={Math.max(1, costH)}
                                fill="#ef4444"
                                opacity={isSelected ? 1 : 0.78}
                                rx="1.5"
                              />
                              <text
                                x={cx}
                                y={H - 8}
                                textAnchor="middle"
                                fontSize="9"
                                fill="currentColor"
                                opacity={isSelected ? 1 : 0.6}
                                className="font-mono"
                              >
                                C{pt.cycle}{pt.isLive ? '*' : ''}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                      )}
                      {activePt && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm bg-base-200/60 px-2 py-1 font-mono text-[10px]">
                          <span>Thu: <strong className="text-success">{formatVnd(activePt.revenueVnd)}</strong></span>
                          <span>{fmtUi(`Market: ${formatVnd(activePt.ingredientSpendVnd)} · Lương: ${formatVnd(activePt.payrollVnd)}`)}</span>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Per-Dish Margin & ROI Table */}
            <div className="rounded-sm border border-base-300 bg-base-100 overflow-x-auto">
              <div className="border-b border-base-300 bg-base-200/50 px-2.5 py-1.5 font-semibold flex items-center justify-between">
                <span>Phân tích Biên Lợi Nhuận & ROI từng món (so với giá mua Market hiện tại)</span>
                <span className="font-mono text-[10px] opacity-70">
                  Mẹo: Hàng lấy từ Vườn / Ao / Chuồng vào Tủ lạnh tính giá vốn 0 đ
                </span>
              </div>
              <table className="table table-xs w-full">
                <thead>
                  <tr className="bg-base-200/30">
                    <th>Món ăn / Đồ uống</th>
                    <th>Menu</th>
                    <th className="text-right">Giá bán</th>
                    <th className="text-right">Giá vốn Market</th>
                    <th className="text-right">Lãi/món</th>
                    <th className="text-right">ROI %</th>
                    <th className="text-right">Lãi/giây</th>
                    <th className="text-right">Đã bán</th>
                    <th className="text-right">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {roiDashboard.dishes.map((d) => (
                    <tr
                      key={d.dishId}
                      className={
                        d.isSellingAtLoss && d.inActiveMenu
                          ? 'bg-error/10'
                          : d.inActiveMenu
                            ? 'bg-primary/5'
                            : ''
                      }
                    >
                      <td className="font-medium">{d.name}</td>
                      <td>
                        {d.inActiveMenu ? (
                          <span className="badge badge-xs badge-primary">Đang bán</span>
                        ) : d.unlocked ? (
                          <span className="badge badge-xs badge-ghost">Đã mở</span>
                        ) : (
                          <span className="badge badge-xs badge-outline opacity-60">Chưa mở</span>
                        )}
                      </td>
                      <td className="text-right font-mono">{formatVnd(d.sellPriceVnd)}</td>
                      <td className="text-right font-mono opacity-80">{formatVnd(d.marketIngredientCostVnd)}</td>
                      <td
                        className={`text-right font-mono font-semibold ${
                          d.grossProfitVnd < 0 ? 'text-error' : 'text-success'
                        }`}
                      >
                        {d.grossProfitVnd >= 0 ? '+' : ''}
                        {formatVnd(d.grossProfitVnd)}
                      </td>
                      <td
                        className={`text-right font-mono font-bold ${
                          d.isSellingAtLoss
                            ? 'text-error'
                            : d.isLowMargin
                              ? 'text-warning'
                              : 'text-success'
                        }`}
                      >
                        {d.roiPct >= 0 ? '+' : ''}
                        {d.roiPct}%
                      </td>
                      <td className="text-right font-mono opacity-80">{formatVnd(d.profitPerSecondVnd)}/s</td>
                      <td className="text-right font-mono">
                        {d.servedTotal} <span className="opacity-60">({d.servedCycle})</span>
                      </td>
                      <td className="text-right">
                        {d.isSellingAtLoss ? (
                          <span className="badge badge-xs badge-error">BÁN LỖ</span>
                        ) : d.isLowMargin ? (
                          <span className="badge badge-xs badge-warning">Lãi mỏng</span>
                        ) : (
                          <span className="badge badge-xs badge-success">Lãi tốt</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'menu' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {Object.values(RESTAURANT_DISHES).map((dish) => {
              const unlocked = restaurant.unlockedDishes.includes(dish.id);
              const active = restaurant.activeMenu.includes(dish.id);
              const dishRoi = roiDashboard.dishes.find((d) => d.dishId === dish.id);
              return (
                <div
                  key={dish.id}
                  className={`rounded-sm border p-2.5 space-y-1.5 ${
                    dishRoi?.isSellingAtLoss && active
                      ? 'border-error bg-error/10'
                      : active
                        ? 'border-primary bg-primary/5'
                        : 'border-base-300 bg-base-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold flex items-center gap-1.5">
                      <span>{dish.name}</span>
                      {dishRoi?.isSellingAtLoss && (
                        <span className="badge badge-xs badge-error">BÁN LỖ</span>
                      )}
                    </span>
                    <span className="font-mono text-success font-bold">{formatVnd(dish.sellPriceVnd)}</span>
                  </div>
                  <div className="font-mono text-[10px] opacity-75 flex flex-wrap items-center justify-between gap-1">
                    <span>
                      {fmtUi(`${dish.itemKind === 'food' ? `Bếp Tier ${dish.requiredTier}+` : `Quầy Nước Tier ${dish.requiredTier}+`} · Nấu ${dish.cookSeconds}s`)}
                    </span>
                    {dishRoi && (
                      <span className={dishRoi.isSellingAtLoss ? 'text-error font-bold' : 'text-success'}>
                        {fmtUi(`Vốn Mkt ${formatVnd(dishRoi.marketIngredientCostVnd)} · ROI ${dishRoi.roiPct >= 0 ? '+' : ''}${dishRoi.roiPct}%`)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 text-[10px]">
                    <span className="opacity-75">Định lượng/suất:</span>
                    {Object.entries(dish.ingredients).map(([k, qty]) => (
                      <span
                        key={k}
                        className="badge badge-xs badge-ghost border border-base-300 font-mono text-[9px]"
                      >
                        {marketByItem[k]?.itemName ?? k}: {formatIngredientPortion(k, qty)}
                      </span>
                    ))}
                  </div>
                  {unlocked ? (
                    <div className="flex items-center gap-1.5">
                      {active && (
                        <button
                          type="button"
                          disabled={isReadOnly || actionBusy}
                          onClick={() =>
                            void runBackendAction({
                              type: 'set_daily_special',
                              dishId: restaurant.dailySpecialDishId === dish.id ? null : dish.id,
                            })
                          }
                          className={`btn btn-xs h-6 min-h-0 ${
                            restaurant.dailySpecialDishId === dish.id ? 'btn-success' : 'btn-outline'
                          }`}
                          title="Đặt Món Đặc Biệt (+nhu cầu, +8% tip, +20% XP)"
                        >
                          {restaurant.dailySpecialDishId === dish.id ? '⭐ Đặc biệt' : '☆ Đặc biệt'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={
                          isReadOnly ||
                          actionBusy ||
                          (active ? restaurant.activeMenu.length <= 1 : restaurant.activeMenu.length >= MAX_ACTIVE_MENU)
                        }
                        onClick={() => void runBackendAction({ type: 'toggle_menu', dishId: dish.id })}
                        className={`btn btn-xs flex-1 h-6 min-h-0 ${
                          active ? 'btn-primary' : 'btn-outline'
                        }`}
                      >
                        {active
                          ? 'Đang bán trên Menu'
                          : restaurant.activeMenu.length >= MAX_ACTIVE_MENU
                            ? `Đầy ${MAX_ACTIVE_MENU}/${MAX_ACTIVE_MENU}`
                            : 'Đưa lên Menu'}
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const currentTier = dish.itemKind === 'food' ? restaurant.stoveTier : restaurant.drinkBarTier;
                      const tierOk = currentTier >= dish.requiredTier;
                      const canAfford = activeState.balanceVnd >= dish.unlockCostVnd;
                      return (
                        <button
                          type="button"
                          disabled={isReadOnly || actionBusy || !tierOk || !canAfford}
                          onClick={() => void runBackendAction({ type: 'unlock_dish', dishId: dish.id })}
                          className="btn btn-xs btn-warning w-full h-6 min-h-0"
                        >
                          {fmtUi(
                            !tierOk
                              ? `Cần ${dish.itemKind === 'food' ? 'Bếp' : 'Quầy Nước'} Tier ${dish.requiredTier}`
                              : `Nghiên cứu mở món · ${formatVnd(dish.unlockCostVnd)}`,
                          )}
                        </button>
                      );
                    })()
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'fridge' && (
          <div className="space-y-3">
            {actionFeedback && (
              <div
                role="status"
                className={`rounded-sm border px-3 py-1.5 text-[11px] flex items-center justify-between gap-2 ${
                  actionFeedback.ok
                    ? 'border-success/40 bg-success/10 text-success'
                    : 'border-error/40 bg-error/10 text-error'
                }`}
              >
                <span>{actionFeedback.text}</span>
                <button
                  type="button"
                  onClick={() => setActionFeedback(null)}
                  className="opacity-70 hover:opacity-100 text-[10px]"
                >
                  Đóng
                </button>
              </div>
            )}

            {/* Farm-to-Table Transfer Card */}
            <div className="rounded-sm border border-success/40 bg-success/5 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 font-semibold text-success">
                  <UiIcon icon={Sprout} ascii="[FRM]" className="h-4 w-4" />
                  <span>Chuyển thẳng nguyên liệu từ Vườn (Shipping Bin) sang Tủ lạnh</span>
                </div>
                <div className="text-[10px] opacity-80">
                  Hiện có <strong>{cookableBinItems.length}</strong> lô nguyên liệu nấu ăn được trong Shipping Bin (chuyển miễn phí 0 đ).
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 cursor-pointer rounded-sm border border-warning/40 bg-warning/10 px-2 py-1 text-[11px]">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-xs checkbox-warning"
                    disabled={isReadOnly || actionBusy}
                    checked={Boolean(restaurant.autoRestockFromMarket)}
                    onChange={() => void runBackendAction({ type: 'toggle_auto_restock' })}
                  />
                  <span>Tự nhập Market khi sắp hết (tính Dư mua)</span>
                </label>
                <button
                  type="button"
                  disabled={isReadOnly || actionBusy || cookableBinItems.length === 0}
                  onClick={() => void runBackendAction({ type: 'transfer_from_garden' })}
                  className="btn btn-xs btn-success h-7 min-h-0"
                >
                  Chuyển tất cả từ Vườn (0 đ)
                </button>
              </div>
            </div>

            {/* Dynamic All-Cycle Baseline Summary */}
            <div className="rounded-sm border border-info/40 bg-info/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div>
                <span className="font-semibold text-info">{fmtUi('📊 Baseline Tủ lạnh (AVG toàn bộ cycle):')}</span>{' '}
                <span>
                  {fmtUi(
                    baselineSummary.settledCycles > 0 || baselineSummary.avgServedPerCycle > 0
                      ? `Trung bình ${baselineSummary.avgServedPerCycle} món/cycle (qua ${Math.max(1, baselineSummary.settledCycles)} cycle) · Mục tiêu tự co giãn ×1.25 dự phòng Rush Hour`
                      : 'Chưa có lịch sử cycle — dùng mức khởi điểm 10 suất/món, tự tăng theo AVG khi bán',
                  )}
                </span>
              </div>
              <div className="font-mono text-[10px]">
                Tổng mục tiêu Menu: <strong>{Math.round(totalBaselineTargetQty * 10) / 10} kg</strong> · Sức chứa:{' '}
                <strong className="text-success">Không giới hạn (∞)</strong>
              </div>
            </div>

            {/* Restaurant Ingredient Catalog & Market Buying */}
            <div className="overflow-x-auto rounded-sm border border-base-300">
              <table className="table table-xs w-full">
                <thead>
                  <tr className="bg-base-200 text-[10px]">
                    <th>Nguyên liệu (Catalog Nhà hàng)</th>
                    <th>Dùng cho món</th>
                    <th className="text-right">Tồn Tủ lạnh / Baseline (kg)</th>
                    <th className="text-right">Thiếu cycle trước</th>
                    <th className="text-right">Dư mua / Dư bán</th>
                    <th className="text-right">Giá mua Market (/kg)</th>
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
                            {entry.inFridge} {entry.itemId === 'chicken_egg' || entry.itemId === 'duck_egg' ? 'quả' : 'kg'}
                          </span>
                          {entry.targetQty > 0
                            ? ` / ${entry.targetQty} ${entry.itemId === 'chicken_egg' || entry.itemId === 'duck_egg' ? 'quả' : 'kg'}`
                            : ''}
                        </td>
                        <td className="text-right font-mono">
                          {entry.shortageLastCycle > 0 ? (
                            <span className="badge badge-xs badge-warning">
                              Thiếu {entry.shortageLastCycle} {entry.itemId === 'chicken_egg' || entry.itemId === 'duck_egg' ? 'quả' : 'kg'} (Vườn ưu tiên)
                            </span>
                          ) : (
                            <span className="opacity-50">0</span>
                          )}
                        </td>
                        <td className="text-right font-mono text-[10px]">
                          <span className="text-info">{Math.round(mkt?.boughtCurrentCycle ?? 0)}</span>
                          <span className="opacity-40"> / </span>
                          <span className="text-success">{Math.round(mkt?.soldCurrentCycle ?? 0)}</span>
                        </td>
                        <td className="text-right font-mono text-warning font-semibold">
                          {formatVnd(buyPrice)}
                        </td>
                        <td className="text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              disabled={isReadOnly || actionBusy || activeState.balanceVnd < buyPrice}
                              title={`Nhập 1 ${entry.itemId === 'chicken_egg' || entry.itemId === 'duck_egg' ? 'quả (0.1 kg)' : 'kg'}`}
                              onClick={() => void handleBuyFromMarket(entry.itemId, 1)}
                              className="btn btn-xs btn-outline h-5 min-h-0 px-1.5 text-[10px]"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              disabled={isReadOnly || actionBusy || activeState.balanceVnd < buyPrice * 5}
                              title={`Nhập 5 ${entry.itemId === 'chicken_egg' || entry.itemId === 'duck_egg' ? 'quả (0.5 kg)' : 'kg'}`}
                              onClick={() => void handleBuyFromMarket(entry.itemId, 5)}
                              className="btn btn-xs btn-outline h-5 min-h-0 px-1.5 text-[10px]"
                            >
                              +5
                            </button>
                            <button
                              type="button"
                              disabled={isReadOnly || actionBusy || activeState.balanceVnd < buyPrice * 10}
                              title={`Nhập 10 ${entry.itemId === 'chicken_egg' || entry.itemId === 'duck_egg' ? 'quả (1 kg)' : 'kg'}`}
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

        {tab === 'staff' && (
          <div className="space-y-3">
            {(() => {
              const pool = hydratedStaffRest.recruitmentPool;
              const candidates = pool?.candidates ?? [];
              const refreshCost = getCandidateRefreshCost(pool?.refreshCount ?? 0);
              const prestige = computeRecruitmentPrestige(
                restaurant.level,
                restaurant.rating,
                restaurant.ambienceScore ?? 26,
              );
              const board = getStationSlotBoard(restaurant);
              const chefCap = getChefSlotCapacity(restaurant);
              const barCap = getBaristaSlotCapacity(restaurant);
              const waiterCap = getWaiterSlotCapacity(restaurant);
              const statKeys: StaffStatKey[] = ['speed', 'technique', 'hospitality', 'stamina'];
              const roleTotals = {
                chef: restaurant.staffRoster.filter((m) => m.role === 'chef').length,
                barista: restaurant.staffRoster.filter((m) => m.role === 'barista').length,
                waiter: restaurant.staffRoster.filter((m) => m.role === 'waiter').length,
              };

              return (
                <>
                  {/* Recruitment Board Header */}
                  <div className="rounded-sm border border-warning/40 bg-warning/5 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 font-semibold text-warning">
                        <UiIcon icon={Sparkles} ascii="[HR]" className="h-4 w-4" />
                        <span>
                          Sàn Tuyển Dụng Minh Bạch · Đội ngũ {restaurant.staffRoster.length}/{rosterCap} · Danh tiếng{' '}
                          {prestige.score}/100 ({prestige.tierLabel})
                        </span>
                      </div>
                      <div className="text-[10px] opacity-80">
                        {fmtUi(
                          `Trực ca: 🍳 Bếp ${chefs.length}/${chefCap} · 🍹 Pha chế ${baristas.length}/${barCap} · 💳 Phục vụ ${waiters.length}/${waiterCap}`,
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isReadOnly || actionBusy}
                        onClick={() => void runBackendAction({ type: 'toggle_auto_rotate_staff' })}
                        className={`btn btn-xs h-7 min-h-0 ${
                          restaurant.autoRotateStaff !== false ? 'btn-success' : 'btn-ghost border border-base-300'
                        }`}
                      >
                        🔄 Xoay ca tự động: {restaurant.autoRotateStaff !== false ? 'BẬT' : 'TẮT'}
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly || actionBusy || activeState.balanceVnd < refreshCost}
                        onClick={() => void runBackendAction({ type: 'refresh_candidates' })}
                        className="btn btn-xs btn-warning h-7 min-h-0"
                      >
                        Đổi hồ sơ mới · {formatVnd(refreshCost)}
                      </button>
                    </div>
                  </div>

                  {/* Transparent Recruitment Candidates */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                    {candidates.map((cand) => (
                      <div
                        key={cand.candidateId}
                        className="rounded-sm border border-base-300 bg-base-100 p-2.5 flex flex-col justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">
                              {fmtUi(`${cand.avatar} ${cand.name}`)}
                            </span>
                            <span className="badge badge-xs badge-outline font-mono">
                              B{cand.rank} · {STAFF_ROLE_LABELS[cand.role].label}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] opacity-80">
                            Tốc {cand.stats.speed} · Kỹ {cand.stats.technique} · Khách {cand.stats.hospitality} · Bền{' '}
                            {cand.stats.stamina}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {cand.traits.map((tid) => {
                              const tr = STAFF_TRAITS[tid];
                              return tr ? (
                                <span key={tid} className="badge badge-xs badge-ghost text-[9.5px]" title={tr.desc}>
                                  {fmtUi(`${tr.icon} ${tr.name}`)}
                                </span>
                              ) : null;
                            })}
                          </div>
                          <div className="font-mono text-[10px] text-warning">
                            Phí ký HĐ: {formatVnd(cand.hireCostVnd)} · Lương: {formatVnd(cand.cycleSalaryVnd)}/c
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={
                            isReadOnly ||
                            actionBusy ||
                            restaurant.staffRoster.length >= rosterCap ||
                            activeState.balanceVnd < cand.hireCostVnd
                          }
                          onClick={() =>
                            void runBackendAction({ type: 'hire_staff', candidateId: cand.candidateId })
                          }
                          className="btn btn-xs btn-primary h-6 min-h-0 w-full"
                        >
                          Tuyển ngay
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Roster Management (Energy, Training, Promotion, Shift, Dismiss) */}
                  <div className="space-y-2">
                    <div className="font-semibold text-xs">
                      Đội ngũ hiện có ({restaurant.staffRoster.length}/{rosterCap})
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                      {restaurant.staffRoster.map((m) => {
                        const promo = canPromoteStaff(m);
                        const rankMeta = STAFF_RANK_META[m.rank];
                        return (
                          <div
                            key={m.id}
                            className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold">
                                {fmtUi(`${m.avatar} ${m.name}`)} ({STAFF_ROLE_LABELS[m.role].label})
                              </span>
                              <span className="font-mono text-[10px]">
                                B{m.rank} {rankMeta.label} · Lv.{m.level} · ⚡{Math.round(m.energy)}% · x
                                {computeStaffWorkSpeed(m).toFixed(2)}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {statKeys.map((sk) => {
                                const cost = computeTrainingCostVnd(m);
                                const atCap = m.stats[sk] >= rankMeta.statCap || m.trainCount >= rankMeta.maxTrain;
                                return (
                                  <button
                                    key={sk}
                                    type="button"
                                    disabled={isReadOnly || actionBusy || atCap || activeState.balanceVnd < cost}
                                    onClick={() =>
                                      void runBackendAction({ type: 'train_staff', staffId: m.id, stat: sk })
                                    }
                                    className="btn btn-xs btn-ghost border border-base-300 h-5 min-h-0 text-[10px] font-mono"
                                  >
                                    {STAFF_STAT_LABELS[sk].label} {m.stats[sk]}
                                    {atCap ? ' (MAX)' : ` +4 (${formatVnd(cost)})`}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isReadOnly || actionBusy}
                                  onClick={() => void runBackendAction({ type: 'toggle_shift', staffId: m.id })}
                                  className={`btn btn-xs h-6 min-h-0 ${m.assigned ? 'btn-neutral' : 'btn-success'}`}
                                >
                                  {m.assigned ? 'Cho nghỉ ca' : 'Vào trực ca'}
                                </button>
                                {m.rank < 4 && (
                                  <button
                                    type="button"
                                    disabled={
                                      isReadOnly || actionBusy || !promo.eligible || activeState.balanceVnd < promo.costVnd
                                    }
                                    onClick={() =>
                                      void runBackendAction({ type: 'promote_staff', staffId: m.id })
                                    }
                                    title={promo.reason}
                                    className="btn btn-xs btn-warning h-6 min-h-0"
                                  >
                                    Thăng B{promo.nextRank} · {formatVnd(promo.costVnd)}
                                  </button>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={
                                  isReadOnly || actionBusy || Boolean(m.busyOrderId) || roleTotals[m.role] <= 1
                                }
                                onClick={() => void runBackendAction({ type: 'dismiss_staff', staffId: m.id })}
                                className="btn btn-xs btn-ghost text-error h-6 min-h-0"
                              >
                                Sa thải
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Station Slot Board (shared with 3D Live Mode) */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono opacity-80">
                      <span>
                        {fmtUi(
                          `Rảnh: ${board.availableChefs.length} Bếp · ${board.availableBaristas.length} Pha chế · ${board.availableWaiters.length} Phục vụ`,
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                      {board.stations.map((st) => {
                        const rolePool = restaurant.staffRoster.filter((m) => m.role === st.staffRole);
                        const roleTag = st.role === 'stove' ? '🍳' : st.role === 'drinkBar' ? '🍹' : '💳';
                        return (
                          <div
                            key={st.itemUid}
                            className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span>{fmtUi(`${roleTag} ${st.name}`)}</span>
                              <span className="font-mono text-[10px] opacity-75">
                                {st.slots.filter((sl) => Boolean(sl.occupant)).length}/{st.slots.length} slot
                              </span>
                            </div>
                            {st.slots.length === 0 ? (
                              <div className="text-[10px] text-warning">
                                Bị chặn ô phía trước — hãy dọn lối đi trong Xưởng 3D.
                              </div>
                            ) : (
                              <div className="space-y-1">
                                {st.slots.map((sl) => (
                                  <div key={sl.slotIndex} className="flex items-center gap-2 text-[11px]">
                                    <span className="font-mono text-[10px] opacity-70 w-11 shrink-0">
                                      Slot #{sl.slotIndex + 1}
                                    </span>
                                    <select
                                      className="select select-xs select-bordered flex-1 font-mono text-[11px]"
                                      disabled={isReadOnly || actionBusy}
                                      value={sl.occupant?.id ?? ''}
                                      onChange={(e) => {
                                        const nextId = e.target.value ? e.target.value : null;
                                        void runBackendAction({
                                          type: 'assign_staff_slot',
                                          itemUid: st.itemUid,
                                          slotIndex: sl.slotIndex,
                                          staffId: nextId,
                                        });
                                      }}
                                    >
                                      <option value="">-- Trống --</option>
                                      {rolePool.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {fmtUi(
                                            `${m.avatar} ${m.name} (B${m.rank} · ⚡${Math.round(m.energy)}% · x${computeStaffWorkSpeed(m).toFixed(2)})${
                                              m.station &&
                                              !(m.station.itemUid === st.itemUid && m.station.slotIndex === sl.slotIndex)
                                                ? ' [đang trực chỗ khác]'
                                                : ''
                                            }`,
                                          )}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {tab === 'upgrades' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Quests */}
            <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-primary">
                <UiIcon icon={Award} ascii="[QST]" className="h-4 w-4" />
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
                        {fmtUi(`Tiến độ: ${q.progress}/${q.target} · Thưởng: ${formatVnd(q.rewardVnd)}`)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isReadOnly || actionBusy || q.claimed || q.progress < q.target}
                      onClick={() => void runBackendAction({ type: 'claim_quest', questId: q.id })}
                      className="btn btn-xs btn-success h-6 min-h-0"
                    >
                      {q.claimed ? 'Đã nhận' : 'Nhận'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Physical Facility Summary + Readiness Checklist (Synced with 3D Build System) */}
            <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-warning">
                  <UiIcon icon={ShoppingBag} ascii="[UPG]" className="h-4 w-4" />
                  <span>Tài sản & Cơ sở đang đặt (Từ Xưởng 3D)</span>
                </span>
                <span className="badge badge-xs badge-ghost font-mono">
                  Ambience {ambienceOverview.ambience.score}/100
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <div className="rounded-sm border border-base-300 bg-base-100 p-2">
                  <div className="opacity-70 text-[10px]">Bếp Nấu</div>
                  <div className="font-mono font-semibold">
                    {ambienceOverview.capacities.stoveCount} bếp · T{ambienceOverview.capacities.stoveTier} ({ambienceOverview.capacities.stoveSlots} slot)
                  </div>
                </div>
                <div className="rounded-sm border border-base-300 bg-base-100 p-2">
                  <div className="opacity-70 text-[10px]">Quầy Nước</div>
                  <div className="font-mono font-semibold">
                    {ambienceOverview.capacities.drinkBarCount} quầy · T{ambienceOverview.capacities.drinkBarTier} ({ambienceOverview.capacities.drinkBarSlots} slot)
                  </div>
                </div>
                <div className="rounded-sm border border-base-300 bg-base-100 p-2">
                  <div className="opacity-70 text-[10px]">Kho Lạnh</div>
                  <div className="font-mono font-semibold">
                    {ambienceOverview.capacities.fridgeCount} tủ · Không giới hạn (∞)
                  </div>
                </div>
                <div className="rounded-sm border border-base-300 bg-base-100 p-2">
                  <div className="opacity-70 text-[10px]">Bàn Ăn</div>
                  <div className="font-mono font-semibold">
                    {ambienceOverview.capacities.tableCount} bàn
                  </div>
                </div>
              </div>
              {(() => {
                const dims = getLayoutGridSize(restaurant.layout);
                const nextTier = BISTRO_EXPANSION_TIERS[dims.expansionLevel + 1];
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 p-2 text-[11px]">
                    <div>
                      <div className="opacity-70 text-[10px]">Mặt bằng Nhà hàng</div>
                      <div className="font-mono font-semibold">
                        {dims.width}×{dims.height}m (Cấp {dims.expansionLevel + 1}/{BISTRO_EXPANSION_TIERS.length})
                      </div>
                    </div>
                    {nextTier ? (
                      <button
                        type="button"
                        disabled={
                          isReadOnly ||
                          actionBusy ||
                          activeState.balanceVnd < nextTier.costVnd ||
                          restaurant.level < nextTier.requiredLevel
                        }
                        onClick={() => void runBackendAction({ type: 'expand_floor' })}
                        className="btn btn-xs btn-warning h-7 min-h-0"
                      >
                        Mở rộng {nextTier.width}×{nextTier.height} ({formatVnd(nextTier.costVnd)} · Lv.
                        {nextTier.requiredLevel})
                      </button>
                    ) : (
                      <span className="badge badge-xs badge-success font-mono">Tối đa</span>
                    )}
                  </div>
                );
              })()}
              <div className="space-y-1 border-t border-base-300 pt-2">
                <div className="text-[10px] font-semibold opacity-75">Checklist điều kiện Mở Cửa:</div>
                {ambienceOverview.readiness.checks.map((chk) => (
                  <div key={chk.id} className="flex items-center justify-between text-[10px]">
                    <span>
                      {chk.passed ? '✅' : chk.required ? '❌' : '⚠️'} {chk.label}
                    </span>
                    <span className="font-mono opacity-75">{chk.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'reviews' && (
          <div className="space-y-3">
            {(() => {
              const allReviews = restaurant.reviews ?? [];
              const counts = [5, 4, 3, 2, 1].map((s) => ({
                stars: s,
                count: allReviews.filter((r) => r.stars === s).length,
              }));
              return (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="rounded-sm border border-warning/40 bg-warning/5 p-3 space-y-1">
                      <div className="text-[11px] opacity-75">Điểm Đánh giá Bistro</div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-2xl font-bold text-warning">
                          {restaurant.rating.toFixed(2)}
                        </span>
                        <span className="text-xs opacity-75">/ 5.00 ⭐</span>
                      </div>
                      <div className="text-[10px] opacity-80">
                        {fmtUi(
                          restaurant.rating >= 4.5
                            ? 'Đạt chuẩn 4.5⭐+: Khách thưởng +12% tiền Tip mỗi món!'
                            : 'Dưới 4.5⭐: Tip hiện tại +5%. Phục vụ nhanh để tăng lên 4.5⭐+ (+12% Tip).',
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-2 rounded-sm border border-base-300 bg-base-100 p-3 space-y-1">
                      <div className="font-semibold text-[11px] mb-1">
                        Phân bổ đánh giá gần nhất ({allReviews.length} lượt)
                      </div>
                      {counts.map((c) => {
                        const pct = allReviews.length > 0 ? Math.round((c.count / allReviews.length) * 100) : 0;
                        return (
                          <div key={c.stars} className="flex items-center gap-2 font-mono text-[10px]">
                            <span className="w-10 text-warning">{fmtUi(`${c.stars} ★`)}</span>
                            <div className="flex-1">
                              <UiProgressBar
                                tone={c.stars >= 4 ? 'success' : c.stars === 3 ? 'warning' : 'error'}
                                className="h-2 w-full"
                                value={pct}
                                max={100}
                                width={16}
                                showPercent={false}
                              />
                            </div>
                            <span className="w-14 text-right opacity-75">
                              {c.count} ({pct}%)
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-sm border border-base-300 bg-base-100 divide-y divide-base-300">
                    {allReviews.length === 0 ? (
                      <div className="p-4 text-center opacity-65">
                        Chưa có đánh giá nào từ khách hàng. Hãy mở quán và phục vụ khách!
                      </div>
                    ) : (
                      allReviews.map((rev) => (
                        <div key={rev.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className={`font-mono font-bold ${rev.stars >= 4 ? 'text-warning' : rev.stars === 3 ? 'text-info' : 'text-error'}`}>
                                {fmtUi(`${'★'.repeat(rev.stars)}${'☆'.repeat(5 - rev.stars)}`)}
                              </span>
                              <span className="font-semibold">{rev.customerName}</span>
                              <span className="badge badge-xs badge-ghost">{rev.dishName}</span>
                            </div>
                            <div className="text-[11px] opacity-85">{rev.comment}</div>
                          </div>
                          <div className="text-right font-mono text-[10px]">
                            {rev.tipVnd > 0 ? (
                              <span className="badge badge-xs badge-success">Tip +{formatVnd(rev.tipVnd)}</span>
                            ) : (
                              <span className="badge badge-xs badge-error">Không tip</span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {tab === 'friends' && (
          <div className="space-y-3">
            <div className="rounded-sm border border-base-300 bg-base-200/40 p-2.5 flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <UiIcon icon={Users} ascii="[FRN]" className="h-4 w-4 text-primary" />
                <span>Danh sách Nhà hàng Bạn bè ({neighbors.length})</span>
              </span>
              <span className="font-mono text-[10px] opacity-70">
                Đồng bộ qua Cloudflare D1 (dùng chung cho cả 2D &amp; 3D UI)
              </span>
            </div>
            {neighbors.length === 0 ? (
              <div className="rounded-sm border border-base-300 bg-base-100 p-4 text-center opacity-70">
                Chưa có người chơi khác. Hãy mời bạn bè mở Vườn/Bistro để ghé thăm!
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {neighbors.map((n) => (
                  <div
                    key={n.ownerId}
                    className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{n.displayName}</span>
                      <span className="badge badge-xs badge-ghost font-mono">
                        {fmtUi(`Lv.${n.restaurantLevel ?? 1} · ⭐ ${(n.restaurantRating ?? 4.5).toFixed(1)}`)}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] opacity-75">
                      {fmtUi(`@${n.username} · Đã phục vụ ${n.restaurantTotalServed ?? 0} lượt · ${n.restaurantMenuCount ?? 2} món`)}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleVisitNeighbor(n.ownerId)}
                      className="btn btn-xs btn-info w-full h-6 min-h-0"
                    >
                      Ghé thăm Bistro
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
