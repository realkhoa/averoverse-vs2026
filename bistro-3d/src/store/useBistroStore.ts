import { create } from 'zustand';
import type { MarketHistoryPoint, MarketItemSnapshot } from '@averoverse-market';
import {
  createInitialRestaurantState,
  getRestaurantState,
  RUSH_HOUR_WINDOW_MS,
  stepRestaurantSimulation,
  type StaffGachaPullEntry,
} from '@averoverse-restaurant';
import {
  BISTRO_GRID_HEIGHT,
  BISTRO_GRID_WIDTH,
  BUILD_ASSET_BY_ID,
  createDefaultBistroLayout,
  getRotatedFootprint,
  normalizeBistroLayout,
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

export type SelectedBuildTarget =
  | { kind: 'placed_item'; uid: string }
  | { kind: 'new_asset'; assetId: string }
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
  draftLayout: BistroLayoutState | null;
  selectedBuildTarget: SelectedBuildTarget;
  buildRotation: GridRotation;
  hoverGridCell: { gx: number; gz: number } | null;
  showDebugPaths: boolean;
  // Boot & Preload Gate
  bootPhase: BootPhase;
  bootProgress: number;
  bootStepLabel: string;
  bootError: string | null;
  bootSummary: PreloadSummary | null;
  canvasReady: boolean;

  initAuthSession: () => Promise<void>;
  runBootSequence: () => Promise<void>;
  setCanvasReady: (ready: boolean) => void;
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
  rotateBuildTarget: () => void;
  placeOrMoveAtCell: (gx: number, gz: number) => void;
  storeSelectedItem: () => void;
  resetDraftToDefault: () => void;
  saveDraftLayoutToServer: (andOpen?: boolean) => Promise<boolean>;
  toggleDebugPaths: () => void;
}

const INITIAL_SNAPSHOT: BistroGardenSnapshot = {
  cycle: 1,
  season: 'rainy',
  balanceVnd: 1_500_000,
  shippingBin: [],
  restaurant: createInitialRestaurantState(),
};

let socketClient: BistroSocketClient | null = null;
let mutatingLock = false;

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
      ...(state.buildMode && state.draftLayout && nextRest.layout
        ? {
            draftLayout: {
              ...state.draftLayout,
              surfaces: nextRest.layout.surfaces,
            },
          }
        : {}),
    }));
  };

  const ensureSocketConnected = () => {
    const guestId = get().guestId;
    if (!socketClient) {
      socketClient = new BistroSocketClient(guestId, {
        onStatusChange: (status) => set({ connectionStatus: status }),
        onClockOffsetMs: (offsetMs) => set({ clockOffsetMs: offsetMs }),
        onWelcome: (evt) => {
          if (mutatingLock) return;
          const nextState = evt.state as BistroGardenSnapshot | undefined;
          const market = evt.market as MarketOverviewPayload | undefined;
          if (nextState) {
            applyAuthoritativeState(evt.world, nextState, market);
          }
          set({ hydrated: true });
        },
        onStateSync: (evt) => {
          if (mutatingLock) return;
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
    draftLayout: null,
    selectedBuildTarget: null,
    buildRotation: 0,
    hoverGridCell: null,
    showDebugPaths: false,
    bootPhase: 'idle',
    bootProgress: 0,
    bootStepLabel: 'Đang chuẩn bị kết nối...',
    bootError: null,
    bootSummary: null,
    canvasReady: false,

    setCanvasReady: (ready) => set({ canvasReady: ready }),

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
        bootStepLabel: 'Xác thực tài khoản & tải Danh mục Bistro...',
        bootError: null,
        canvasReady: false,
      });

      try {
        const [meRes, catalogRes] = await Promise.all([
          fetchAuthMe().catch(() => ({ user: get().user })),
          get().catalog ? Promise.resolve(get().catalog!) : fetchGameCatalog(),
        ]);

        if (!meRes.user) {
          setStoredAuthToken(null);
          set({
            user: null,
            hydrated: false,
            connectionStatus: 'offline',
            bootPhase: 'idle',
            bootProgress: 0,
          });
          return;
        }

        set({
          user: meRes.user,
          catalog: catalogRes,
          bootProgress: 34,
          bootStepLabel: 'Đồng bộ dữ liệu Nhà hàng, Kho & Chợ Market...',
        });

        const gameRes = await fetchGameState(guestId);
        set({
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
        const st = get();
        if (!st.user || !st.running || st.visitingOwner || mutatingLock || !st.hydrated) return;
        const rem = Math.max(0, st.nextCycleAtMs - Date.now());
        const rushWindow = st.catalog?.rushHourWindowMs ?? RUSH_HOUR_WINDOW_MS;
        const isRush = rem > 0 && rem <= rushWindow;
        const prevRest = getRestaurantState(st.gardenState.restaurant);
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

      const unsubResume = subscribeAppResume(() => {
        if (!get().user) return;
        socketClient?.requestSync();
        void get().refreshFromServer();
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
      const guestId = get().guestId;
      try {
        const [meRes, catalogRes, gameRes] = await Promise.all([
          fetchAuthMe().catch(() => ({ user: get().user })),
          get().catalog ? Promise.resolve(get().catalog!) : fetchGameCatalog(),
          fetchGameState(guestId),
        ]);
        if (!meRes.user) {
          setStoredAuthToken(null);
          set({ user: null, hydrated: false, connectionStatus: 'offline' });
          return;
        }
        set({
          user: meRes.user,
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
      }
    },

    dispatchRestaurantAction: async (action) => {
      if (get().visitingOwner) return false;
      audioController.unlockAndStart();
      mutatingLock = true;
      set({ actionBusy: true });

      try {
        const guestId = get().guestId;
        let ok = false;
        let logMsg = '';

        // Use HTTP directly when we want synchronous full Market+State payload or when WS isn't open;
        // WS path also works cleanly and pushes state_sync immediately.
        if (socketClient?.isOpen() && action.type !== 'buy_ingredient') {
          const wsRes = await socketClient.sendRestaurantAction(action);
          ok = wsRes.ok;
          logMsg = wsRes.actionLog;
          const pulled = wsRes.actionMeta?.pulledResults as StaffGachaPullEntry[] | undefined;
          if (ok && Array.isArray(pulled) && pulled.length > 0) {
            set({ lastGachaPulls: pulled });
          }
        } else {
          const httpRes = await postRestaurantActionHttp(guestId, action);
          ok = httpRes.ok;
          logMsg = httpRes.actionLog;
          applyAuthoritativeState(httpRes.world, httpRes.state, httpRes.market);
          const pulled = httpRes.actionMeta?.pulledResults;
          if (ok && Array.isArray(pulled) && pulled.length > 0) {
            audioController.playSfx('gacha');
            set({ lastGachaPulls: pulled });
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
        mutatingLock = false;
        set({ actionBusy: false });
      }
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
    setSelectedTableIndex: (idx) => set({ selectedTableIndex: idx }),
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
      const layout = normalizeBistroLayout(rest.layout, {
        tableCount: rest.tableCount,
        stoveTier: rest.stoveTier,
        drinkBarTier: rest.drinkBarTier,
        fridgeCapacity: rest.fridgeCapacity,
      });
      set({
        buildMode: true,
        activeDrawer: null,
        selectedTableIndex: null,
        draftLayout: layout,
        selectedBuildTarget: null,
        buildRotation: 0,
        hoverGridCell: null,
      });
      // A1 Prep Phase: automatically pause restaurant service (CLOSED) while renovating
      if (rest.operatingStatus !== 'CLOSED') {
        void s.dispatchRestaurantAction({ type: 'set_operating_status', status: 'CLOSED' });
      }
    },

    exitBuildMode: () =>
      set({
        buildMode: false,
        draftLayout: null,
        selectedBuildTarget: null,
        hoverGridCell: null,
      }),

    setSelectedBuildTarget: (target) => {
      const s = get();
      let nextRot: GridRotation = 0;
      if (target?.kind === 'placed_item' && s.draftLayout) {
        nextRot = s.draftLayout.items.find((it) => it.uid === target.uid)?.rotation ?? 0;
      } else if (target?.kind === 'new_asset') {
        nextRot = s.buildRotation;
      }
      set({ selectedBuildTarget: target, buildRotation: nextRot });
    },

    setHoverGridCell: (cell) => set({ hoverGridCell: cell }),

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
      const clampedGx = Math.max(0, Math.min(BISTRO_GRID_WIDTH - 1, gx));
      const clampedGz = Math.max(0, Math.min(BISTRO_GRID_HEIGHT - 1, gz));
      const target = s.selectedBuildTarget;
      const rot = s.buildRotation;
      const rest = getRestaurantState(s.gardenState.restaurant);
      const ownedMap = rest.ownedAssets ?? {};

      if (target.kind === 'new_asset') {
        const spec = BUILD_ASSET_BY_ID[target.assetId];
        if (!spec) return;
        const owned = ownedMap[target.assetId] ?? 0;
        const alreadyPlaced = s.draftLayout.items.filter((x) => x.assetId === target.assetId).length;
        if (alreadyPlaced >= owned) {
          set({ selectedBuildTarget: null });
          return;
        }
        const { w, d } = getRotatedFootprint(spec.width, spec.depth, rot);
        const px = Math.min(BISTRO_GRID_WIDTH - w, clampedGx);
        const pz = Math.min(BISTRO_GRID_HEIGHT - d, clampedGz);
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
          selectedBuildTarget: placedCountNow >= owned ? null : target,
        });
        audioController.playSfx('ding');
        return;
      }

      if (target.kind === 'placed_item') {
        const existing = s.draftLayout.items.find((it) => it.uid === target.uid);
        const spec = existing ? BUILD_ASSET_BY_ID[existing.assetId] : null;
        if (!spec) return;
        const { w, d } = getRotatedFootprint(spec.width, spec.depth, rot);
        const px = Math.min(BISTRO_GRID_WIDTH - w, clampedGx);
        const pz = Math.min(BISTRO_GRID_HEIGHT - d, clampedGz);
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

    resetDraftToDefault: () => {
      const s = get();
      const rest = getRestaurantState(s.gardenState.restaurant);
      const owned = { ...(rest.ownedAssets ?? {}) };
      const template = createDefaultBistroLayout(rest.tableCount);
      // Only place items the player actually owns (substituting same role if upgraded/sold)
      const remaining = { ...owned };
      const rebuiltItems = [];
      for (const tplItem of template.items) {
        const spec = BUILD_ASSET_BY_ID[tplItem.assetId];
        if (!spec) continue;
        let pickId: string | null = null;
        if ((remaining[tplItem.assetId] ?? 0) > 0) {
          pickId = tplItem.assetId;
        } else {
          const alt = Object.keys(remaining).find(
            (id) => (remaining[id] ?? 0) > 0 && BUILD_ASSET_BY_ID[id]?.role === spec.role,
          );
          if (alt) pickId = alt;
        }
        if (pickId) {
          remaining[pickId] = (remaining[pickId] ?? 0) - 1;
          rebuiltItems.push({ ...tplItem, assetId: pickId });
        }
      }
      const nextLayout = normalizeBistroLayout({
        version: 2,
        items: rebuiltItems,
        surfaces:
          s.draftLayout?.surfaces ??
          normalizeBistroLayout(rest.layout, rest.tableCount).surfaces,
      });
      set({ draftLayout: nextLayout, selectedBuildTarget: null });
    },

    saveDraftLayoutToServer: async (andOpen = false) => {
      const s = get();
      if (!s.draftLayout) return false;
      const ok = await s.dispatchRestaurantAction({
        type: 'save_layout',
        layout: s.draftLayout,
      });
      if (!ok) return false;
      if (andOpen) {
        await s.dispatchRestaurantAction({ type: 'set_operating_status', status: 'OPEN' });
      }
      set({ buildMode: false, draftLayout: null, selectedBuildTarget: null, hoverGridCell: null });
      return true;
    },

    toggleDebugPaths: () => set((s) => ({ showDebugPaths: !s.showDebugPaths })),
  };
});
