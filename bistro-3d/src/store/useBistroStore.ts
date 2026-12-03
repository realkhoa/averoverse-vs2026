import { create } from 'zustand';
import type { MarketHistoryPoint, MarketItemSnapshot } from '@averoverse-market';
import {
  applyRestaurantSurface,
  assistRestaurantTable,
  assignStaffToSlot,
  createInitialRestaurantState,
  getRestaurantState,
  prioritizeRestaurantOrder,
  RUSH_HOUR_WINDOW_MS,
  setRestaurantDailySpecial,
  setRestaurantOperatingStatus,
  stepRestaurantSimulation,
  toggleMenuDish,
  toggleStaffShiftWithResult,
  type RestaurantState,
  type StaffGachaPullEntry,
} from '@averoverse-restaurant';
import {
  BUILD_ASSET_BY_ID,
  countPlacedSurfaceUnits,
  countPlacedWallUnits,
  DEFAULT_OWNED_SURFACES,
  evaluateRestaurantReadiness,
  getLayoutGridSize,
  getRotatedFootprint,
  isValidInteriorWallEdge,
  MAX_TABLES_LIMIT,
  normalizeBistroLayout,
  parseWallPanelKey,
  SURFACE_BY_ID,
  validateBistroLayout,
  WALL_EDGE_BY_ID,
  type BistroLayoutState,
  type GridRotation,
} from '@averoverse-spatial';
import type {
  AuthLoginRequest,
  AuthRegisterRequest,
  AuthUser,
  GardenNeighborSummary,
  GardenWorldInfo,
  RestaurantActionPayload,
} from '@averoverse-shared/types';
import { audioController, storageAdapter, subscribeAppResume } from '../platform/platformAdapter';
import {
  applyGraphicsPreset,
  loadGraphicsSettings,
  normalizeGraphicsSettings,
  saveGraphicsSettings,
  type BistroGraphicsSettings,
  type GraphicsPreset,
} from '../platform/graphicsConfig';
import {
  fetchAuthMe,
  fetchGameCatalog,
  fetchGameState,
  loginAccount,
  logoutAccount,
  postRestaurantActionHttp,
  registerAccount,
  visitNeighborRestaurant,
} from '../sdk/bistroApi';
import { BistroSocketClient, type SocketConnectionStatus } from '../sdk/bistroSocket';
import {
  getApiBaseUrl,
  getOrCreateGuestId,
  getStoredAuthToken,
  setApiBaseUrlOverride,
  setStoredAuthToken,
} from '../sdk/config';
import type {
  BistroGardenSnapshot,
  GameCatalogResponse,
  MarketOverviewPayload,
} from '../sdk/types';
import {
  runBistroPreloadPipeline,
  type PreloadSummary,
} from '../assets/preloadPipeline';
import { diffRestaurantFloatingFx, type FloatingFxEvent } from './visualDirector';

/**
 * @file bistro-3d/src/store/useBistroStore.ts
 * @brief Central Zustand store connecting averoverse Worker Source of Truth, WS sync, and 3D HUD/Scene state.
 */

export type BistroDrawerTab =
  | null
  | 'fridge'
  | 'menu'
  | 'gacha'
  | 'upgrades'
  | 'roi'
  | 'social';

export type UiTheme = 'brass' | 'izakaya';

export type BootPhase =
  | 'idle'
  | 'syncing_server'
  | 'preloading_assets'
  | 'warming_scene'
  | 'ready'
  | 'error';

export type WallViewMode = 'cutaway' | 'full' | 'low';

export type SelectedBuildTarget =
  | { kind: 'placed_item'; uid: string }
  | { kind: 'new_asset'; assetId: string; mode?: 'buy' | 'warehouse' }
  | { kind: 'surface_unit'; surfaceId: string; mode: 'buy' | 'warehouse' }
  | { kind: 'wall_edge'; wallAssetId: string; mode?: 'buy' | 'warehouse' }
  | null;

const UI_THEME_KEY = 'averoverse_bistro3d_theme';

function loadInitialUiTheme(): UiTheme {
  return storageAdapter.getItem(UI_THEME_KEY) === 'izakaya' ? 'izakaya' : 'brass';
}

export interface FeedbackToast {
  id: number;
  ok: boolean;
  text: string;
}

interface BistroStoreState {
  authChecked: boolean;
  hydrated: boolean;
  running: boolean;
  cozyMode: boolean;
  uiTheme: UiTheme;
  authModalOpen: boolean;
  connectionStatus: SocketConnectionStatus;
  apiBaseUrl: string;
  user: AuthUser | null;
  guestId: string;
  clockOffsetMs: number;
  world: GardenWorldInfo;
  nextCycleAtMs: number;
  gardenState: BistroGardenSnapshot;
  marketByItem: Record<string, MarketItemSnapshot>;
  marketHistoryByItem: Record<string, MarketHistoryPoint[]>;
  marketBaselineQty: number;
  catalog: GameCatalogResponse | null;
  neighbors: GardenNeighborSummary[];
  visitingOwner: { ownerId: string; username: string; displayName: string } | null;
  visitingState: BistroGardenSnapshot | null;
  activeDrawer: BistroDrawerTab;
  selectedTableIndex: number | null;
  selectedStationUid: string | null;
  cameraPresetVersion: number;
  cameraTarget: [number, number, number] | null;
  actionBusy: boolean;
  feedback: FeedbackToast | null;
  lastGachaPulls: StaffGachaPullEntry[] | null;
  floatingFx: FloatingFxEvent[];
  musicMuted: boolean;
  musicVolume: number;
  sfxMuted: boolean;
  // 3D Build & Decor Mode state
  buildMode: boolean;
  wasOpenBeforeBuild: boolean;
  draftLayout: BistroLayoutState | null;
  selectedBuildTarget: SelectedBuildTarget;
  buildRotation: GridRotation;
  hoverGridCell: { gx: number; gz: number } | null;
  hoverWallKey: string | null;
  hoverEdgeKey: string | null;
  wallViewMode: WallViewMode;
  showDebugPaths: boolean;
  // Boot & Preload Gate
  bootPhase: BootPhase;
  bootProgress: number;
  bootStepLabel: string;
  bootError: string | null;
  bootSummary: PreloadSummary | null;
  canvasReady: boolean;
  // Graphics & FPS Config
  graphicsSettings: BistroGraphicsSettings;
  measuredFps: number | null;

  initAuthSession: () => Promise<void>;
  runBootSequence: () => Promise<void>;
  setCanvasReady: (ready: boolean) => void;
  setGraphicsPreset: (preset: GraphicsPreset) => void;
  updateGraphicsSettings: (patch: Partial<BistroGraphicsSettings>) => void;
  setMeasuredFps: (fps: number | null) => void;
  startGameSession: () => () => void;
  refreshFromServer: () => Promise<void>;
  dispatchRestaurantAction: (action: RestaurantActionPayload) => Promise<boolean>;
  signIn: (payload: AuthLoginRequest, remember: boolean) => Promise<void>;
  register: (payload: AuthRegisterRequest, remember: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  updateApiBaseUrl: (url: string) => Promise<void>;
  enterVisit: (ownerId: string) => Promise<void>;
  exitVisit: () => void;
  setActiveDrawer: (tab: BistroDrawerTab) => void;
  setSelectedTableIndex: (idx: number | null) => void;
  setSelectedStationUid: (uid: string | null) => void;
  focusCameraAt: (target: [number, number, number] | null) => void;
  resetCameraView: () => void;
  setRunning: (running: boolean) => void;
  setCozyMode: (cozy: boolean) => void;
  setUiTheme: (theme: UiTheme) => void;
  setAuthModalOpen: (open: boolean) => void;
  clearFeedback: () => void;
  clearLastGachaPulls: () => void;
  toggleMusicMuted: () => void;
  setMusicVolume: (v: number) => void;
  toggleSfxMuted: () => void;
  pruneFloatingFx: (nowMs?: number) => void;
  enterBuildMode: () => void;
  exitBuildMode: () => void;
  setSelectedBuildTarget: (target: SelectedBuildTarget) => void;
  setHoverGridCell: (cell: { gx: number; gz: number } | null) => void;
  setHoverWallKey: (wallKey: string | null) => void;
  setHoverEdgeKey: (edgeKey: string | null) => void;
  cycleWallViewMode: () => void;
  rotateBuildTarget: () => void;
  placeOrMoveAtCell: (gx: number, gz: number) => void;
  placeWallPanel: (wallKey: string) => void;
  placeOrRemoveWallEdge: (edgeKey: string) => void;
  storeSelectedItem: () => void;
  applyDraftSurface: (surfaceId: string) => boolean;
  expandFloor: () => Promise<boolean>;
  saveDraftLayoutToServer: () => Promise<boolean>;
}

const INITIAL_SNAPSHOT: BistroGardenSnapshot = {
  cycle: 1,
  season: 'rainy',
  balanceVnd: 1_500_000,
  shippingBin: [],
  restaurant: createInitialRestaurantState(),
};

let socketClient: BistroSocketClient | null = null;
let pendingMutationCount = 0;
let pendingTransactionalCount = 0;
let actionSendChain: Promise<unknown> = Promise.resolve();
let refreshInFlight: Promise<void> | null = null;
let lastRefreshCompletedAtMs = 0;
const REFRESH_COOLDOWN_MS = 4_000;

const IDEMPOTENT_HTTP_FALLBACK_ACTIONS = new Set<RestaurantActionPayload['type']>([
  'save_layout',
  'set_operating_status',
  'toggle_menu',
  'toggle_shift',
  'assign_staff_slot',
  'set_daily_special',
  'prioritize_order',
  'toggle_auto_restock',
  'apply_surface',
  'tick',
]);

/**
 * Predicts instant client state for lightweight UI actions so buttons never block on network/D1 round-trips.
 * Returns null for transactional actions (economy, inventory, build save) that require server authority first.
 */
export function applyOptimisticRestaurantAction(
  rest: RestaurantState,
  action: RestaurantActionPayload,
): { nextRest: RestaurantState; ok: boolean; error?: string } | null {
  switch (action.type) {
    case 'toggle_menu': {
      const nextRest = toggleMenuDish(rest, action.dishId);
      return { nextRest, ok: nextRest !== rest };
    }
    case 'toggle_shift': {
      const res = toggleStaffShiftWithResult(rest, action.staffId);
      return { nextRest: res.state, ok: res.ok, error: res.error };
    }
    case 'assign_staff_slot': {
      const res = assignStaffToSlot(rest, action.itemUid, action.slotIndex, action.staffId);
      return { nextRest: res.state, ok: res.ok, error: res.error };
    }
    case 'set_daily_special': {
      const res = setRestaurantDailySpecial(rest, action.dishId);
      return { nextRest: res.state, ok: res.ok, error: res.error };
    }
    case 'prioritize_order': {
      const idx = Math.max(1, Math.round(Number(action.tableIndex) || 0));
      const res = prioritizeRestaurantOrder(rest, idx);
      return { nextRest: res.state, ok: res.ok, error: res.error };
    }
    case 'assist_table': {
      const idx = Math.max(1, Math.round(Number(action.tableIndex) || 0));
      const res = assistRestaurantTable(rest, idx);
      return { nextRest: res.state, ok: res.ok, error: res.error };
    }
    case 'set_operating_status': {
      const res = setRestaurantOperatingStatus(rest, action.status);
      return { nextRest: res.state, ok: res.ok, error: res.error };
    }
    case 'toggle_auto_restock': {
      const nextFlag = !(rest.autoRestockFromMarket ?? false);
      return {
        nextRest: { ...rest, autoRestockFromMarket: nextFlag },
        ok: true,
      };
    }
    case 'apply_surface': {
      const res = applyRestaurantSurface(rest, action.surfaceId);
      return { nextRest: res.state, ok: !res.error, error: res.error };
    }
    default:
      return null;
  }
}

function mapMarketItems(market?: MarketOverviewPayload): {
  byItem: Record<string, MarketItemSnapshot>;
  history: Record<string, MarketHistoryPoint[]>;
  baseline: number;
} {
  const byItem: Record<string, MarketItemSnapshot> = {};
  if (market?.items) {
    for (const item of market.items) {
      byItem[item.itemId] = item;
    }
  }
  return {
    byItem,
    history: market?.historyByItem ?? {},
    baseline: market?.baselineQty ?? 10,
  };
}

export const useBistroStore = create<BistroStoreState>((set, get) => {
  const applyAuthoritativeState = (
    nextWorld: GardenWorldInfo,
    nextGarden: BistroGardenSnapshot,
    market?: MarketOverviewPayload,
  ) => {
    const prevRest = get().gardenState.restaurant
      ? getRestaurantState(get().gardenState.restaurant)
      : null;
    const nextRest = getRestaurantState(nextGarden.restaurant);
    const fx = get().visitingOwner ? [] : diffRestaurantFloatingFx(prevRest, nextRest);
    if (fx.some((e) => e.kind === 'money')) {
      audioController.playSfx('coin');
    } else if (fx.some((e) => e.kind === 'angry_leave')) {
      audioController.playSfx('error');
    }

    const mapped = market ? mapMarketItems(market) : null;
    const now = Date.now();
    set((state) => ({
      world: nextWorld,
      nextCycleAtMs: now + Math.max(0, nextWorld.remainingMs),
      gardenState: { ...nextGarden, restaurant: nextRest },
      ...(mapped
        ? {
            marketByItem: mapped.byItem,
            marketHistoryByItem: mapped.history,
            marketBaselineQty: mapped.baseline,
          }
        : {}),
      floatingFx: [...state.floatingFx.filter((f) => now - f.createdAtMs < f.durationMs), ...fx].slice(-24),
    }));
  };

  const ensureSocketConnected = () => {
    const guestId = get().guestId;
    if (!socketClient) {
      socketClient = new BistroSocketClient(guestId, {
        onStatusChange: (status) => set({ connectionStatus: status }),
        onClockOffsetMs: (offsetMs) => set({ clockOffsetMs: offsetMs }),
        onWelcome: (evt) => {
          if (pendingMutationCount > 0) return;
          const nextState = evt.state as BistroGardenSnapshot | undefined;
          const market = evt.market as MarketOverviewPayload | undefined;
          if (nextState) {
            applyAuthoritativeState(evt.world, nextState, market);
          }
          set({ hydrated: true });
        },
        onStateSync: (evt) => {
          if (pendingMutationCount > 0) return;
          const nextState = evt.state as BistroGardenSnapshot | undefined;
          const market = evt.market as MarketOverviewPayload | undefined;
          if (nextState) {
            applyAuthoritativeState(evt.world, nextState, market);
          }
        },
        onActionResult: (evt) => {
          const pulled = evt.actionMeta?.pulledResults as StaffGachaPullEntry[] | undefined;
          if (evt.ok && Array.isArray(pulled) && pulled.length > 0) {
            audioController.playSfx('gacha');
            set({ lastGachaPulls: pulled });
          }
        },
        onError: (message) => {
          set({ feedback: { id: Date.now(), ok: false, text: message } });
        },
      });
    }
    socketClient.connect();
  };

  const sendActionWithFallback = async (
    guestId: string,
    action: RestaurantActionPayload,
  ): Promise<{
    ok: boolean;
    logMsg: string;
    pulled?: StaffGachaPullEntry[];
    httpRes: Awaited<ReturnType<typeof postRestaurantActionHttp>> | null;
  }> => {
    if (socketClient?.isOpen() && action.type !== 'buy_ingredient') {
      try {
        const wsRes = await socketClient.sendRestaurantAction(action, 30_000);
        const pulled = wsRes.actionMeta?.pulledResults as StaffGachaPullEntry[] | undefined;
        return { ok: wsRes.ok, logMsg: wsRes.actionLog, pulled, httpRes: null };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '';
        const notSent = errMsg === 'WebSocket is not connected';
        if (!notSent && !IDEMPOTENT_HTTP_FALLBACK_ACTIONS.has(action.type)) {
          throw err;
        }
      }
    }
    const httpRes = await postRestaurantActionHttp(guestId, action);
    const pulled = httpRes.actionMeta?.pulledResults as StaffGachaPullEntry[] | undefined;
    return { ok: httpRes.ok, logMsg: httpRes.actionLog, pulled, httpRes };
  };

  const queueBackgroundBuyAsset = (
    assetId: string,
    priceVnd: number,
    nextLayout: BistroLayoutState,
    rollbackDraft: (draft: BistroLayoutState) => BistroLayoutState,
    clearSelectionIfOutOfMoney = false,
  ) => {
    set((curr) => {
      const r = getRestaurantState(curr.gardenState.restaurant);
      const nextOwned = {
        ...(r.ownedAssets ?? {}),
        [assetId]: ((r.ownedAssets ?? {})[assetId] ?? 0) + 1,
      };
      const nextBalance = Math.max(0, curr.gardenState.balanceVnd - priceVnd);
      return {
        draftLayout: nextLayout,
        selectedBuildTarget:
          clearSelectionIfOutOfMoney && nextBalance < priceVnd ? null : curr.selectedBuildTarget,
        gardenState: {
          ...curr.gardenState,
          balanceVnd: nextBalance,
          restaurant: { ...r, ownedAssets: nextOwned },
        },
      };
    });

    pendingMutationCount += 1;
    const syncBuy = async () => {
      try {
        const guestId = get().guestId;
        const { ok, logMsg, httpRes } = await sendActionWithFallback(guestId, {
          type: 'buy_asset',
          assetId,
        });

        if (!ok) {
          audioController.playSfx('error');
          set((curr) => {
            const r = getRestaurantState(curr.gardenState.restaurant);
            const curOwned = (r.ownedAssets ?? {})[assetId] ?? 0;
            const nextOwned = {
              ...(r.ownedAssets ?? {}),
              [assetId]: Math.max(0, curOwned - 1),
            };
            return {
              draftLayout: curr.draftLayout ? rollbackDraft(curr.draftLayout) : curr.draftLayout,
              selectedBuildTarget: logMsg.includes('không tồn tại')
                ? null
                : curr.selectedBuildTarget,
              feedback: {
                id: Date.now(),
                ok: false,
                text: logMsg || 'Không thể mua vật phẩm này.',
              },
              gardenState: {
                ...curr.gardenState,
                balanceVnd: curr.gardenState.balanceVnd + priceVnd,
                restaurant: { ...r, ownedAssets: nextOwned },
              },
            };
          });
          if (httpRes) {
            applyAuthoritativeState(httpRes.world, httpRes.state, httpRes.market);
          } else if (socketClient?.isOpen()) {
            socketClient.requestSync();
          }
        } else if (httpRes && pendingMutationCount === 1) {
          applyAuthoritativeState(httpRes.world, httpRes.state, httpRes.market);
        }
        return ok;
      } catch (err) {
        audioController.playSfx('error');
        set((curr) => {
          const r = getRestaurantState(curr.gardenState.restaurant);
          const curOwned = (r.ownedAssets ?? {})[assetId] ?? 0;
          return {
            draftLayout: curr.draftLayout ? rollbackDraft(curr.draftLayout) : curr.draftLayout,
            feedback: {
              id: Date.now(),
              ok: false,
              text: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.',
            },
            gardenState: {
              ...curr.gardenState,
              balanceVnd: curr.gardenState.balanceVnd + priceVnd,
              restaurant: {
                ...r,
                ownedAssets: { ...(r.ownedAssets ?? {}), [assetId]: Math.max(0, curOwned - 1) },
              },
            },
          };
        });
        if (socketClient?.isOpen()) {
          socketClient.requestSync();
        }
        return false;
      } finally {
        pendingMutationCount = Math.max(0, pendingMutationCount - 1);
      }
    };
    const queued = actionSendChain.then(syncBuy, syncBuy);
    actionSendChain = queued;
  };

  return {
    authChecked: false,
    hydrated: false,
    running: true,
    cozyMode: false,
    uiTheme: loadInitialUiTheme(),
    authModalOpen: false,
    connectionStatus: 'offline',
    apiBaseUrl: getApiBaseUrl(),
    user: null,
    guestId: getOrCreateGuestId(),
    clockOffsetMs: 0,
    world: { cycle: 1, season: 'rainy', remainingMs: 720_000 },
    nextCycleAtMs: Date.now() + 720_000,
    gardenState: INITIAL_SNAPSHOT,
    marketByItem: {},
    marketHistoryByItem: {},
    marketBaselineQty: 10,
    catalog: null,
    neighbors: [],
    visitingOwner: null,
    visitingState: null,
    activeDrawer: null,
    selectedTableIndex: null,
    selectedStationUid: null,
    cameraPresetVersion: 0,
    cameraTarget: null,
    actionBusy: false,
    feedback: null,
    lastGachaPulls: null,
    floatingFx: [],
    musicMuted: audioController.isMusicMuted(),
    musicVolume: audioController.getMusicVolume(),
    sfxMuted: audioController.isSfxMuted(),
    buildMode: false,
    wasOpenBeforeBuild: false,
    draftLayout: null,
    selectedBuildTarget: null,
    buildRotation: 0,
    hoverGridCell: null,
    hoverWallKey: null,
    hoverEdgeKey: null,
    wallViewMode: 'cutaway',
    showDebugPaths: false,
    bootPhase: 'idle',
    bootProgress: 0,
    bootStepLabel: 'Đang chuẩn bị kết nối...',
    bootError: null,
    bootSummary: null,
    canvasReady: false,
    graphicsSettings: loadGraphicsSettings(),
    measuredFps: null,

    setCanvasReady: (ready) => set({ canvasReady: ready }),
    setGraphicsPreset: (preset) =>
      set((s) => {
        const next = saveGraphicsSettings(applyGraphicsPreset(s.graphicsSettings, preset));
        return { graphicsSettings: next };
      }),
    updateGraphicsSettings: (patch) =>
      set((s) => {
        const next = saveGraphicsSettings(
          normalizeGraphicsSettings({ ...s.graphicsSettings, ...patch }),
        );
        return {
          graphicsSettings: next,
          ...(next.showFpsCounter ? {} : { measuredFps: null }),
        };
      }),
    setMeasuredFps: (fps) => set({ measuredFps: fps }),

    runBootSequence: async () => {
      const curr = get();
      if (!curr.user) return;
      if (
        curr.bootPhase === 'syncing_server' ||
        curr.bootPhase === 'preloading_assets' ||
        curr.bootPhase === 'warming_scene'
      ) {
        return;
      }

      const guestId = curr.guestId;
      set({
        bootPhase: 'syncing_server',
        bootProgress: 10,
        bootStepLabel: 'Đồng bộ Danh mục & dữ liệu Nhà hàng...',
        bootError: null,
        canvasReady: false,
      });

      try {
        const [catalogRes, gameRes] = await Promise.all([
          get().catalog ? Promise.resolve(get().catalog!) : fetchGameCatalog(),
          fetchGameState(guestId, 35_000),
        ]);
        const activeUser = get().user;
        if (!activeUser) {
          set({
            user: null,
            hydrated: false,
            connectionStatus: 'offline',
            bootPhase: 'idle',
            bootProgress: 0,
          });
          return;
        }

        lastRefreshCompletedAtMs = Date.now();
        set({
          catalog: catalogRes,
          neighbors: gameRes.neighbors ?? [],
          bootProgress: 56,
          bootStepLabel: 'Khởi tạo kênh đồng bộ trực tuyến (WebSocket)...',
        });
        applyAuthoritativeState(gameRes.world, gameRes.state, gameRes.market);
        ensureSocketConnected();

        await new Promise((resolve) => setTimeout(resolve, 250));

        const nextRest = getRestaurantState(get().gardenState.restaurant);
        set({
          bootPhase: 'preloading_assets',
          bootProgress: 60,
          bootStepLabel: 'Đang tải tài nguyên 3D & âm thanh...',
        });

        const summary = await runBistroPreloadPipeline(nextRest, (u) => {
          set({
            bootProgress: Math.min(99, Math.round(60 + u.ratio * 38)),
            bootStepLabel: u.label,
            bootPhase: u.ratio >= 0.8 ? 'warming_scene' : 'preloading_assets',
          });
        });

        set({
          hydrated: true,
          bootPhase: 'ready',
          bootProgress: 100,
          bootStepLabel: 'Sẵn sàng mở cửa Bistro!',
          bootSummary: summary,
          bootError: null,
        });
      } catch (err) {
        set({
          bootPhase: 'error',
          bootError:
            err instanceof Error ? err.message : 'Không thể đồng bộ dữ liệu từ server.',
        });
      }
    },

    initAuthSession: async () => {
      const token = getStoredAuthToken();
      if (!token) {
        set({ user: null, authChecked: true });
        return;
      }
      try {
        const res = await fetchAuthMe();
        if (res.user) {
          set({ user: res.user, authChecked: true });
        } else {
          setStoredAuthToken(null);
          set({ user: null, authChecked: true });
        }
      } catch {
        set({ user: null, authChecked: true });
      }
    },

    startGameSession: () => {
      const st = get();
      if (!st.user) {
        return () => {};
      }
      if (!st.hydrated || st.bootPhase !== 'ready') {
        void get().refreshFromServer();
      }
      ensureSocketConnected();

      const simTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        const st = get();
        if (
          !st.user ||
          !st.running ||
          st.buildMode ||
          st.visitingOwner ||
          pendingMutationCount > 0 ||
          !st.hydrated
        ) {
          return;
        }
        const prevRest = st.gardenState.restaurant;
        if (!prevRest || prevRest.operatingStatus === 'CLOSED') return;

        const rem = Math.max(0, st.nextCycleAtMs - Date.now());
        const rushWindow = st.catalog?.rushHourWindowMs ?? RUSH_HOUR_WINDOW_MS;
        const isRush = rem > 0 && rem <= rushWindow;
        const sim = stepRestaurantSimulation(prevRest, 0.25, st.gardenState.balanceVnd, isRush);
        const fx = diffRestaurantFloatingFx(prevRest, sim.state);
        if (fx.some((e) => e.kind === 'money')) {
          audioController.playSfx('coin');
        }
        const now = Date.now();
        set((curr) => ({
          gardenState: {
            ...curr.gardenState,
            balanceVnd: sim.nextBalanceVnd,
            restaurant: sim.state,
          },
          floatingFx:
            fx.length > 0
              ? [...curr.floatingFx.filter((f) => now - f.createdAtMs < f.durationMs), ...fx].slice(-24)
              : curr.floatingFx,
        }));
      }, 250);

      let lastResumeSyncMs = 0;
      const unsubResume = subscribeAppResume(() => {
        if (!get().user) return;
        const now = Date.now();
        if (now - lastResumeSyncMs < 5_000) return;
        lastResumeSyncMs = now;
        if (socketClient?.isOpen()) {
          socketClient.requestSync();
        } else {
          void get().refreshFromServer();
        }
      });

      return () => {
        clearInterval(simTimer);
        unsubResume();
        socketClient?.disconnect(true);
        socketClient = null;
      };
    },

    refreshFromServer: async () => {
      if (!get().user) return;
      if (refreshInFlight) return refreshInFlight;
      if (Date.now() - lastRefreshCompletedAtMs < REFRESH_COOLDOWN_MS) return;

      const guestId = get().guestId;
      refreshInFlight = (async () => {
        try {
          const [catalogRes, gameRes] = await Promise.all([
            get().catalog ? Promise.resolve(get().catalog!) : fetchGameCatalog(),
            fetchGameState(guestId),
          ]);
          set({
            catalog: catalogRes,
            neighbors: gameRes.neighbors ?? [],
            hydrated: true,
          });
          applyAuthoritativeState(gameRes.world, gameRes.state, gameRes.market);
        } catch (err) {
          set({
            hydrated: true,
            feedback: {
              id: Date.now(),
              ok: false,
              text: err instanceof Error ? err.message : 'Không thể đồng bộ dữ liệu từ server.',
            },
          });
        } finally {
          lastRefreshCompletedAtMs = Date.now();
          refreshInFlight = null;
        }
      })();
      return refreshInFlight;
    },

    dispatchRestaurantAction: async (action) => {
      if (get().visitingOwner) return false;
      audioController.unlockAndStart();

      const currentRest = getRestaurantState(get().gardenState.restaurant);
      const optimistic = applyOptimisticRestaurantAction(currentRest, action);

      // Instant Optimistic UI path: apply locally in <1ms without blocking UI buttons, then queue server sync in FIFO order.
      if (optimistic) {
        if (!optimistic.ok) {
          audioController.playSfx('error');
          set({
            feedback: {
              id: Date.now(),
              ok: false,
              text: optimistic.error || 'Không thể thực hiện thao tác.',
            },
          });
          return false;
        }

        if (action.type !== 'tick') {
          audioController.playSfx('ding');
        }
        set((curr) => ({
          gardenState: {
            ...curr.gardenState,
            restaurant: optimistic.nextRest,
          },
        }));

        pendingMutationCount += 1;
        const runOptimisticSync = async (): Promise<boolean> => {
          try {
            const guestId = get().guestId;
            const { ok, logMsg, httpRes } = await sendActionWithFallback(guestId, action);
            if (!ok) {
              audioController.playSfx('error');
              set({
                feedback: {
                  id: Date.now(),
                  ok: false,
                  text: logMsg || 'Thao tác không được server chấp nhận.',
                },
              });
              if (httpRes) {
                applyAuthoritativeState(httpRes.world, httpRes.state, httpRes.market);
              } else if (socketClient?.isOpen()) {
                socketClient.requestSync();
              }
            } else if (httpRes && pendingMutationCount === 1) {
              applyAuthoritativeState(httpRes.world, httpRes.state, httpRes.market);
            }
            return ok;
          } catch (err) {
            audioController.playSfx('error');
            set({
              feedback: {
                id: Date.now(),
                ok: false,
                text: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.',
              },
            });
            if (socketClient?.isOpen()) {
              socketClient.requestSync();
            }
            return false;
          } finally {
            pendingMutationCount = Math.max(0, pendingMutationCount - 1);
          }
        };

        const queued = actionSendChain.then(runOptimisticSync, runOptimisticSync);
        actionSendChain = queued;
        return queued;
      }

      // Transactional path (economy, inventory, build save): serialize on FIFO queue with busy feedback.
      pendingMutationCount += 1;
      pendingTransactionalCount += 1;
      set({ actionBusy: true });

      const runTransactional = async (): Promise<boolean> => {
        try {
          const guestId = get().guestId;
          const { ok, logMsg, pulled, httpRes } = await sendActionWithFallback(guestId, action);
          if (httpRes) {
            applyAuthoritativeState(httpRes.world, httpRes.state, httpRes.market);
          }
          if (ok && Array.isArray(pulled) && pulled.length > 0) {
            if (httpRes) audioController.playSfx('gacha');
            set({ lastGachaPulls: pulled });
          }
          if (ok && action.type === 'buy_surface') {
            const surf = SURFACE_BY_ID[action.surfaceId];
            if (surf && get().buildMode && get().draftLayout) {
              set((curr) =>
                curr.draftLayout
                  ? {
                      draftLayout: {
                        ...curr.draftLayout,
                        surfaces: { ...curr.draftLayout.surfaces, [surf.slot]: surf.id },
                      },
                    }
                  : {},
              );
            }
          }
          if (action.type !== 'tick') {
            audioController.playSfx(ok ? 'ding' : 'error');
            set({
              feedback: {
                id: Date.now(),
                ok,
                text: logMsg || (ok ? 'Thao tác thành công!' : 'Không thể thực hiện thao tác.'),
              },
            });
          }
          return ok;
        } catch (err) {
          audioController.playSfx('error');
          set({
            feedback: {
              id: Date.now(),
              ok: false,
              text: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.',
            },
          });
          return false;
        } finally {
          pendingMutationCount = Math.max(0, pendingMutationCount - 1);
          pendingTransactionalCount = Math.max(0, pendingTransactionalCount - 1);
          set({ actionBusy: pendingTransactionalCount > 0 });
        }
      };

      const queued = actionSendChain.then(runTransactional, runTransactional);
      actionSendChain = queued;
      return queued;
    },

    signIn: async (payload, remember) => {
      const res = await loginAccount(payload, remember);
      if (!res.user) {
        throw new Error('Không nhận được thông tin tài khoản từ server.');
      }
      set({
        user: res.user,
        authChecked: true,
        hydrated: false,
        authModalOpen: false,
        feedback: null,
        bootPhase: 'idle',
        bootProgress: 0,
        bootError: null,
        bootSummary: null,
        canvasReady: false,
      });
    },

    register: async (payload, remember) => {
      const res = await registerAccount(payload, remember);
      if (!res.user) {
        throw new Error('Không nhận được thông tin tài khoản sau khi đăng ký.');
      }
      set({
        user: res.user,
        authChecked: true,
        hydrated: false,
        authModalOpen: false,
        feedback: null,
        bootPhase: 'idle',
        bootProgress: 0,
        bootError: null,
        bootSummary: null,
        canvasReady: false,
      });
    },

    signOut: async () => {
      socketClient?.disconnect(true);
      socketClient = null;
      await logoutAccount();
      set({
        user: null,
        authChecked: true,
        hydrated: false,
        connectionStatus: 'offline',
        activeDrawer: null,
        selectedTableIndex: null,
        selectedStationUid: null,
        visitingOwner: null,
        visitingState: null,
        authModalOpen: false,
        floatingFx: [],
        lastGachaPulls: null,
        feedback: null,
        bootPhase: 'idle',
        bootProgress: 0,
        bootError: null,
        bootSummary: null,
        canvasReady: false,
      });
    },

    updateApiBaseUrl: async (url) => {
      setApiBaseUrlOverride(url);
      set({
        apiBaseUrl: getApiBaseUrl(),
        catalog: null,
        hydrated: false,
        bootPhase: 'idle',
        bootProgress: 0,
        bootError: null,
        bootSummary: null,
        canvasReady: false,
      });
      if (get().user) {
        socketClient?.reconnectWithGuest(get().guestId);
        await get().runBootSequence();
      }
    },

    enterVisit: async (ownerId) => {
      const res = await visitNeighborRestaurant(ownerId);
      set({
        visitingOwner: res.owner,
        visitingState: {
          ...res.state,
          restaurant: getRestaurantState(res.state.restaurant),
        },
        activeDrawer: null,
      });
    },

    exitVisit: () => {
      set({ visitingOwner: null, visitingState: null });
      socketClient?.requestSync();
    },

    setActiveDrawer: (tab) => set((s) => ({ activeDrawer: s.activeDrawer === tab ? null : tab })),
    setSelectedTableIndex: (idx) =>
      set({ selectedTableIndex: idx, ...(idx !== null ? { selectedStationUid: null } : {}) }),
    setSelectedStationUid: (uid) =>
      set({ selectedStationUid: uid, ...(uid !== null ? { selectedTableIndex: null } : {}) }),
    focusCameraAt: (target) => set({ cameraTarget: target }),
    resetCameraView: () =>
      set((s) => ({
        cameraTarget: [0, 0, 0],
        cameraPresetVersion: s.cameraPresetVersion + 1,
      })),
    setRunning: (running) => set({ running }),
    setCozyMode: (cozy) => set({ cozyMode: cozy }),
    setUiTheme: (theme) => {
      storageAdapter.setItem(UI_THEME_KEY, theme);
      set({ uiTheme: theme });
    },
    setAuthModalOpen: (open) => set({ authModalOpen: open }),
    clearFeedback: () => set({ feedback: null }),
    clearLastGachaPulls: () => set({ lastGachaPulls: null }),
    toggleMusicMuted: () => {
      audioController.unlockAndStart();
      const next = !audioController.isMusicMuted();
      audioController.setMusicMuted(next);
      set({ musicMuted: next });
    },
    setMusicVolume: (v) => {
      audioController.unlockAndStart();
      audioController.setMusicVolume(v);
      if (v > 0 && audioController.isMusicMuted()) {
        audioController.setMusicMuted(false);
      }
      set({ musicVolume: audioController.getMusicVolume(), musicMuted: audioController.isMusicMuted() });
    },
    toggleSfxMuted: () => {
      audioController.unlockAndStart();
      const next = !audioController.isSfxMuted();
      audioController.setSfxMuted(next);
      set({ sfxMuted: next });
    },
    pruneFloatingFx: (nowMs = Date.now()) =>
      set((s) => ({
        floatingFx: s.floatingFx.filter((f) => nowMs - f.createdAtMs < f.durationMs),
      })),

    enterBuildMode: () => {
      const s = get();
      if (s.visitingOwner) return;
      const rest = getRestaurantState(s.gardenState.restaurant);
      const wasOpen = rest.operatingStatus === 'OPEN';
      const layout = normalizeBistroLayout(rest.layout, {
        tableCount: rest.tableCount,
        stoveTier: rest.stoveTier,
        drinkBarTier: rest.drinkBarTier,
        fridgeCapacity: rest.fridgeCapacity,
      });
      const resetRest: RestaurantState = {
        ...rest,
        operatingStatus: 'CLOSED',
        tables: rest.tables.map((t) => ({
          ...t,
          status: 'empty',
          customerName: null,
          patiencePct: 100,
          eatRemainingSec: 0,
          dirtyRemainingSec: 0,
          cleaningWaiterId: null,
          activeOrderId: null,
        })),
        orders: [],
        staffRoster: rest.staffRoster.map((m) => ({ ...m, busyOrderId: null })),
        spawnCooldownSec: 1.5,
      };
      set({
        buildMode: true,
        wasOpenBeforeBuild: wasOpen,
        activeDrawer: null,
        selectedTableIndex: null,
        selectedStationUid: null,
        draftLayout: layout,
        selectedBuildTarget: null,
        buildRotation: 0,
        hoverGridCell: null,
        hoverWallKey: null,
        hoverEdgeKey: null,
        floatingFx: [],
        gardenState: {
          ...s.gardenState,
          restaurant: resetRest,
        },
      });
      if (wasOpen && s.user) {
        void s.dispatchRestaurantAction({ type: 'set_operating_status', status: 'CLOSED' });
      }
    },

    exitBuildMode: () => {
      const s = get();
      const shouldReopen = s.wasOpenBeforeBuild && !s.visitingOwner && Boolean(s.user);
      set({
        buildMode: false,
        wasOpenBeforeBuild: false,
        draftLayout: null,
        selectedBuildTarget: null,
        hoverGridCell: null,
        hoverWallKey: null,
        hoverEdgeKey: null,
      });
      if (shouldReopen) {
        const rest = getRestaurantState(get().gardenState.restaurant);
        if (evaluateRestaurantReadiness(rest.layout ?? createInitialRestaurantState().layout!).canOpen) {
          void get().dispatchRestaurantAction({ type: 'set_operating_status', status: 'OPEN' });
        }
      }
    },

    setSelectedBuildTarget: (target) => {
      const s = get();
      let nextRot: GridRotation = 0;
      if (target?.kind === 'placed_item' && s.draftLayout) {
        nextRot = s.draftLayout.items.find((it) => it.uid === target.uid)?.rotation ?? 0;
      } else if (target?.kind === 'new_asset') {
        nextRot = s.buildRotation;
      }
      set({
        selectedBuildTarget: target,
        buildRotation: nextRot,
        hoverWallKey: null,
        hoverEdgeKey: null,
      });
    },

    setHoverGridCell: (cell) => set({ hoverGridCell: cell }),

    setHoverWallKey: (wallKey) => set({ hoverWallKey: wallKey }),

    setHoverEdgeKey: (edgeKey) => set({ hoverEdgeKey: edgeKey }),

    cycleWallViewMode: () =>
      set((s) => ({
        wallViewMode:
          s.wallViewMode === 'cutaway'
            ? 'full'
            : s.wallViewMode === 'full'
              ? 'low'
              : 'cutaway',
      })),

    rotateBuildTarget: () => {
      const s = get();
      const nextRot = ((s.buildRotation + 90) % 360) as GridRotation;
      if (!s.draftLayout || s.selectedBuildTarget?.kind !== 'placed_item') {
        set({ buildRotation: nextRot });
        return;
      }
      const uid = s.selectedBuildTarget.uid;
      const updated = normalizeBistroLayout({
        ...s.draftLayout,
        items: s.draftLayout.items.map((it) =>
          it.uid === uid ? { ...it, rotation: nextRot } : it,
        ),
      });
      set({ buildRotation: nextRot, draftLayout: updated });
    },

    placeOrMoveAtCell: (gx, gz) => {
      const s = get();
      if (!s.buildMode || !s.draftLayout || !s.selectedBuildTarget) return;
      const dims = getLayoutGridSize(s.draftLayout);
      const clampedGx = Math.max(0, Math.min(dims.width - 1, gx));
      const clampedGz = Math.max(0, Math.min(dims.height - 1, gz));
      const target = s.selectedBuildTarget;
      const rot = s.buildRotation;
      const rest = getRestaurantState(s.gardenState.restaurant);
      const ownedMap = rest.ownedAssets ?? {};

      if (target.kind === 'surface_unit') {
        const surf = SURFACE_BY_ID[target.surfaceId];
        if (!surf || surf.slot === 'wallStyle') return;
        const coordKey = `${clampedGx},${clampedGz}`;
        const prevTile = s.draftLayout.floorTiles?.[coordKey];
        if (prevTile === surf.id) return;

        const owned = ownedMap[surf.id] ?? 0;
        const placedBefore = countPlacedSurfaceUnits(s.draftLayout)[surf.id] ?? 0;
        const hasStock = owned - placedBefore > 0;

        if (hasStock) {
          const nextFloorTiles = { ...(s.draftLayout.floorTiles ?? {}), [coordKey]: surf.id };
          const nextLayout = normalizeBistroLayout({
            ...s.draftLayout,
            floorTiles: nextFloorTiles,
          });
          const placedAfter = countPlacedSurfaceUnits(nextLayout)[surf.id] ?? 0;
          set({
            draftLayout: nextLayout,
            selectedBuildTarget:
              target.mode === 'warehouse' && placedAfter >= owned ? null : target,
          });
          audioController.playSfx('ding');
          return;
        }

        if (target.mode === 'warehouse') {
          set({ selectedBuildTarget: null });
          return;
        }

        if (s.gardenState.balanceVnd < surf.priceVnd) {
          audioController.playSfx('error');
          set({
            feedback: { id: Date.now(), ok: false, text: 'Số dư VNĐ không đủ.' },
          });
          return;
        }
        const nextFloorTiles = { ...(s.draftLayout.floorTiles ?? {}), [coordKey]: surf.id };
        const nextLayout = normalizeBistroLayout({
          ...s.draftLayout,
          floorTiles: nextFloorTiles,
        });
        audioController.playSfx('ding');
        queueBackgroundBuyAsset(
          surf.id,
          surf.priceVnd,
          nextLayout,
          (draft) => {
            if (draft.floorTiles?.[coordKey] !== surf.id) return draft;
            const restored = { ...(draft.floorTiles ?? {}) };
            if (prevTile) restored[coordKey] = prevTile;
            else delete restored[coordKey];
            return normalizeBistroLayout({ ...draft, floorTiles: restored });
          },
          true,
        );
        return;
      }

      if (target.kind === 'new_asset') {
        const spec = BUILD_ASSET_BY_ID[target.assetId];
        if (!spec) return;
        if (spec.role === 'diningTable') {
          const placedTables = s.draftLayout.items.filter(
            (x) => BUILD_ASSET_BY_ID[x.assetId]?.role === 'diningTable',
          ).length;
          if (placedTables >= MAX_TABLES_LIMIT) {
            audioController.playSfx('error');
            set({
              feedback: {
                id: Date.now(),
                ok: false,
                text: `Tối đa ${MAX_TABLES_LIMIT} bàn ăn phục vụ trên sàn!`,
              },
            });
            return;
          }
        }
        const { w, d } = getRotatedFootprint(spec.width, spec.depth, rot);
        const px = Math.min(dims.width - w, clampedGx);
        const pz = Math.min(dims.height - d, clampedGz);

        if (!spec.walkable) {
          const v = validateBistroLayout(s.draftLayout);
          for (let dz = 0; dz < d; dz++) {
            for (let dx = 0; dx < w; dx++) {
              if (v.grid.cells[pz + dz]?.[px + dx] === 'SOLID') {
                audioController.playSfx('error');
                return;
              }
            }
          }
        }

        const mode = target.mode ?? 'warehouse';
        const owned = ownedMap[target.assetId] ?? 0;
        const alreadyPlaced = s.draftLayout.items.filter((x) => x.assetId === target.assetId).length;
        const hasStock = owned - alreadyPlaced > 0;

        if (hasStock) {
          const uid = `${target.assetId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
          const nextLayout = normalizeBistroLayout({
            ...s.draftLayout,
            items: [
              ...s.draftLayout.items,
              { uid, assetId: target.assetId, gx: px, gz: pz, rotation: rot },
            ],
          });
          const placedCountNow = nextLayout.items.filter((x) => x.assetId === target.assetId).length;
          set({
            draftLayout: nextLayout,
            selectedBuildTarget:
              mode === 'warehouse' && placedCountNow >= owned ? null : target,
          });
          audioController.playSfx('ding');
          return;
        }

        if (mode === 'warehouse') {
          set({ selectedBuildTarget: null });
          return;
        }

        if (s.gardenState.balanceVnd < spec.priceVnd) {
          audioController.playSfx('error');
          set({
            feedback: { id: Date.now(), ok: false, text: 'Số dư VNĐ không đủ.' },
          });
          return;
        }
        const uid = `${target.assetId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        const nextLayout = normalizeBistroLayout({
          ...s.draftLayout,
          items: [
            ...s.draftLayout.items,
            { uid, assetId: target.assetId, gx: px, gz: pz, rotation: rot },
          ],
        });
        audioController.playSfx('ding');
        queueBackgroundBuyAsset(
          spec.id,
          spec.priceVnd,
          nextLayout,
          (draft) =>
            normalizeBistroLayout({
              ...draft,
              items: draft.items.filter((it) => it.uid !== uid),
            }),
          true,
        );
        return;
      }

      if (target.kind === 'placed_item') {
        const existing = s.draftLayout.items.find((it) => it.uid === target.uid);
        const spec = existing ? BUILD_ASSET_BY_ID[existing.assetId] : null;
        if (!spec) return;
        const { w, d } = getRotatedFootprint(spec.width, spec.depth, rot);
        const px = Math.min(dims.width - w, clampedGx);
        const pz = Math.min(dims.height - d, clampedGz);
        const nextLayout = normalizeBistroLayout({
          ...s.draftLayout,
          items: s.draftLayout.items.map((it) =>
            it.uid === target.uid ? { ...it, gx: px, gz: pz, rotation: rot } : it,
          ),
        });
        set({ draftLayout: nextLayout, selectedBuildTarget: null });
        audioController.playSfx('ding');
      }
    },

    placeWallPanel: (wallKey) => {
      const s = get();
      if (!s.buildMode || !s.draftLayout || s.selectedBuildTarget?.kind !== 'surface_unit') return;
      const dims = getLayoutGridSize(s.draftLayout);
      const target = s.selectedBuildTarget;
      const surf = SURFACE_BY_ID[target.surfaceId];
      if (!surf || surf.slot !== 'wallStyle') return;
      if (!parseWallPanelKey(wallKey, dims.width, dims.height)) return;
      const prevPanel = s.draftLayout.wallPanels?.[wallKey];
      if (prevPanel === surf.id) return;

      const rest = getRestaurantState(s.gardenState.restaurant);
      const ownedMap = rest.ownedAssets ?? {};
      const owned = ownedMap[surf.id] ?? 0;
      const placedBefore = countPlacedSurfaceUnits(s.draftLayout)[surf.id] ?? 0;
      const hasStock = owned - placedBefore > 0;

      if (hasStock) {
        const nextWallPanels = { ...(s.draftLayout.wallPanels ?? {}), [wallKey]: surf.id };
        const nextLayout = normalizeBistroLayout({
          ...s.draftLayout,
          wallPanels: nextWallPanels,
        });
        const placedAfter = countPlacedSurfaceUnits(nextLayout)[surf.id] ?? 0;
        set({
          draftLayout: nextLayout,
          selectedBuildTarget:
            target.mode === 'warehouse' && placedAfter >= owned ? null : target,
        });
        audioController.playSfx('ding');
        return;
      }

      if (target.mode === 'warehouse') {
        set({ selectedBuildTarget: null });
        return;
      }

      if (s.gardenState.balanceVnd < surf.priceVnd) {
        audioController.playSfx('error');
        set({
          feedback: { id: Date.now(), ok: false, text: 'Số dư VNĐ không đủ.' },
        });
        return;
      }
      const nextWallPanels = { ...(s.draftLayout.wallPanels ?? {}), [wallKey]: surf.id };
      const nextLayout = normalizeBistroLayout({
        ...s.draftLayout,
        wallPanels: nextWallPanels,
      });
      audioController.playSfx('ding');
      queueBackgroundBuyAsset(
        surf.id,
        surf.priceVnd,
        nextLayout,
        (draft) => {
          if (draft.wallPanels?.[wallKey] !== surf.id) return draft;
          const restored = { ...(draft.wallPanels ?? {}) };
          if (prevPanel) restored[wallKey] = prevPanel;
          else delete restored[wallKey];
          return normalizeBistroLayout({ ...draft, wallPanels: restored });
        },
        true,
      );
    },

    placeOrRemoveWallEdge: (edgeKey) => {
      const s = get();
      if (!s.buildMode || !s.draftLayout || s.selectedBuildTarget?.kind !== 'wall_edge') return;
      const dims = getLayoutGridSize(s.draftLayout);
      if (!isValidInteriorWallEdge(edgeKey, dims.width, dims.height)) return;
      const target = s.selectedBuildTarget;
      const spec = WALL_EDGE_BY_ID[target.wallAssetId];
      if (!spec) return;

      const prevWallId = s.draftLayout.walls?.[edgeKey];
      // Toggle remove: clicking an edge that already has this exact wall type stores it back in Kho
      if (prevWallId === spec.id) {
        const nextWalls = { ...(s.draftLayout.walls ?? {}) };
        delete nextWalls[edgeKey];
        const nextLayout = normalizeBistroLayout({
          ...s.draftLayout,
          walls: nextWalls,
        });
        set({ draftLayout: nextLayout });
        audioController.playSfx('ding');
        return;
      }

      const rest = getRestaurantState(s.gardenState.restaurant);
      const owned = (rest.ownedAssets ?? {})[spec.id] ?? 0;
      const placedBefore = countPlacedWallUnits(s.draftLayout)[spec.id] ?? 0;
      const hasStock = owned - placedBefore > 0;

      if (hasStock) {
        const nextWalls = { ...(s.draftLayout.walls ?? {}), [edgeKey]: spec.id };
        const nextLayout = normalizeBistroLayout({
          ...s.draftLayout,
          walls: nextWalls,
        });
        const placedAfter = countPlacedWallUnits(nextLayout)[spec.id] ?? 0;
        set({
          draftLayout: nextLayout,
          selectedBuildTarget:
            target.mode === 'warehouse' && placedAfter >= owned ? null : target,
        });
        audioController.playSfx('ding');
        return;
      }

      if (target.mode === 'warehouse') {
        set({ selectedBuildTarget: null });
        return;
      }

      if (s.gardenState.balanceVnd < spec.priceVnd) {
        audioController.playSfx('error');
        set({
          feedback: { id: Date.now(), ok: false, text: 'Số dư VNĐ không đủ.' },
        });
        return;
      }

      const nextWalls = { ...(s.draftLayout.walls ?? {}), [edgeKey]: spec.id };
      const nextLayout = normalizeBistroLayout({
        ...s.draftLayout,
        walls: nextWalls,
      });
      audioController.playSfx('ding');
      queueBackgroundBuyAsset(
        spec.id,
        spec.priceVnd,
        nextLayout,
        (draft) => {
          if (draft.walls?.[edgeKey] !== spec.id) return draft;
          const restored = { ...(draft.walls ?? {}) };
          if (prevWallId) restored[edgeKey] = prevWallId;
          else delete restored[edgeKey];
          return normalizeBistroLayout({ ...draft, walls: restored });
        },
        false,
      );
    },

    storeSelectedItem: () => {
      const s = get();
      if (!s.draftLayout || s.selectedBuildTarget?.kind !== 'placed_item') return;
      const uid = s.selectedBuildTarget.uid;
      const nextLayout = normalizeBistroLayout({
        ...s.draftLayout,
        items: s.draftLayout.items.filter((it) => it.uid !== uid),
      });
      set({ draftLayout: nextLayout, selectedBuildTarget: null });
      audioController.playSfx('ding');
    },

    applyDraftSurface: (surfaceId) => {
      const s = get();
      if (!s.buildMode || !s.draftLayout) return false;
      const surf = SURFACE_BY_ID[surfaceId];
      if (!surf) return false;
      const rest = getRestaurantState(s.gardenState.restaurant);
      const owned = new Set([...DEFAULT_OWNED_SURFACES, ...(rest.ownedSurfaces ?? [])]);
      if (!owned.has(surf.id)) {
        audioController.playSfx('error');
        return false;
      }
      set({
        draftLayout: {
          ...s.draftLayout,
          surfaces: {
            ...s.draftLayout.surfaces,
            [surf.slot]: surf.id,
          },
        },
      });
      audioController.playSfx('ding');
      return true;
    },

    expandFloor: async () => {
      const ok = await get().dispatchRestaurantAction({ type: 'expand_floor' });
      if (!ok) return false;
      const st = get();
      if (st.buildMode && st.draftLayout) {
        const syncedLayout = getRestaurantState(st.gardenState.restaurant).layout;
        const newDims = getLayoutGridSize(syncedLayout);
        set({
          draftLayout: normalizeBistroLayout({
            ...st.draftLayout,
            expansionLevel: newDims.expansionLevel,
            gridWidth: newDims.width,
            gridHeight: newDims.height,
          }),
        });
      }
      return true;
    },

    saveDraftLayoutToServer: async () => {
      if (!get().draftLayout) return false;
      pendingTransactionalCount += 1;
      set({ actionBusy: true });
      try {
        try {
          await actionSendChain;
        } catch {
          // Ignore prior queued failure; inspect latest post-rollback draft below
        }
        const latestDraft = get().draftLayout;
        if (!latestDraft) return false;
        const wasOpen = get().wasOpenBeforeBuild;
        const ok = await get().dispatchRestaurantAction({
          type: 'save_layout',
          layout: latestDraft,
        });
        if (!ok) return false;
        set({
          buildMode: false,
          wasOpenBeforeBuild: false,
          draftLayout: null,
          selectedBuildTarget: null,
          hoverGridCell: null,
          hoverWallKey: null,
          hoverEdgeKey: null,
        });
        if (wasOpen && evaluateRestaurantReadiness(latestDraft).canOpen) {
          void get().dispatchRestaurantAction({ type: 'set_operating_status', status: 'OPEN' });
        }
        return true;
      } finally {
        pendingTransactionalCount = Math.max(0, pendingTransactionalCount - 1);
        set({ actionBusy: pendingTransactionalCount > 0 });
      }
    },
  };
});

/** Selects the active RestaurantState without repeating full layout normalization on every 250ms tick. */
export function selectActiveRestaurant(s: BistroStoreState): RestaurantState {
  const rest = (s.visitingState ?? s.gardenState).restaurant;
  if (rest && rest.unifiedBuildV2 && rest.layout?.version === 3) {
    return rest;
  }
  return getRestaurantState(rest);
}
