import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialRestaurantState } from '@averoverse-restaurant';
import {
  applyGraphicsPreset,
  getDefaultGraphicsSettings,
  GRAPHICS_SETTINGS_KEY,
  loadGraphicsSettings,
  normalizeGraphicsSettings,
  saveGraphicsSettings,
} from '../platform/graphicsConfig';
import { storageAdapter } from '../platform/platformAdapter';
import { fetchGameCatalog, fetchGameState } from '../sdk/bistroApi';
import { BistroSocketClient } from '../sdk/bistroSocket';
import {
  applyOptimisticRestaurantAction,
  selectBuildCommitPlan,
  useBistroStore,
} from '../store/useBistroStore';
import {
  AUTH_TOKEN_KEY,
  buildApiUrl,
  buildGameWsUrl,
  DEFAULT_API_BASE_URL,
  getApiBaseUrl,
  getOrCreateGuestId,
  getRememberedAccount,
  getStoredAuthToken,
  REMEMBER_ACCOUNT_KEY,
  REMEMBERED_IDENTIFIER_KEY,
  saveRememberedAccount,
  setApiBaseUrlOverride,
  setStoredAuthToken,
} from '../sdk/config';

describe('bistro-3d SDK URL, auth storage & remember account config', () => {
  beforeEach(() => {
    setApiBaseUrlOverride(null);
    setStoredAuthToken(null);
    storageAdapter.removeItem(REMEMBER_ACCOUNT_KEY);
    storageAdapter.removeItem(REMEMBERED_IDENTIFIER_KEY);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults to https://avero.khoav4.com and supports overriding and resetting', () => {
    expect(DEFAULT_API_BASE_URL).toBe('https://avero.khoav4.com');
    expect(getApiBaseUrl()).toBe('https://avero.khoav4.com');
    expect(buildApiUrl('/api/game/state')).toBe('https://avero.khoav4.com/api/game/state');
    expect(buildGameWsUrl('guest-1234', 'tok-abc')).toBe(
      'wss://avero.khoav4.com/api/game/ws?token=tok-abc',
    );
    expect(buildGameWsUrl('guest-1234', null)).toBe(
      'wss://avero.khoav4.com/api/game/ws?guestId=guest-1234',
    );

    setApiBaseUrlOverride('http://127.0.0.1:8787/');
    expect(getApiBaseUrl()).toBe('http://127.0.0.1:8787');
    expect(buildApiUrl('/api/game/catalog')).toBe('http://127.0.0.1:8787/api/game/catalog');
    expect(buildGameWsUrl('guest-1234', 'tok-abc')).toBe(
      'ws://127.0.0.1:8787/api/game/ws?token=tok-abc',
    );

    setApiBaseUrlOverride(null);
    expect(getApiBaseUrl()).toBe('https://avero.khoav4.com');
  });

  it('persists token & identifier when remember=true and uses ephemeral storage when remember=false', () => {
    // Remember ON -> persistent token & remembered identifier
    setStoredAuthToken('tok-persist', true);
    saveRememberedAccount(true, 'chef_khoa');
    expect(getStoredAuthToken()).toBe('tok-persist');
    expect(storageAdapter.getItem(AUTH_TOKEN_KEY)).toBe('tok-persist');
    expect(getRememberedAccount()).toEqual({ remember: true, identifier: 'chef_khoa' });

    // Logout clears token while keeping remembered identifier
    setStoredAuthToken(null);
    expect(getStoredAuthToken()).toBeNull();
    expect(getRememberedAccount()).toEqual({ remember: true, identifier: 'chef_khoa' });

    // Remember OFF -> ephemeral token only, clears persistent token & remembered identifier
    setStoredAuthToken('tok-ephemeral', false);
    saveRememberedAccount(false, 'chef_khoa');
    expect(getStoredAuthToken()).toBe('tok-ephemeral');
    expect(storageAdapter.getItem(AUTH_TOKEN_KEY)).toBeNull();
    expect(getRememberedAccount()).toEqual({ remember: false, identifier: '' });
  });

  it('creates a stable guestId fallback when storage is unavailable', () => {
    const id = getOrCreateGuestId();
    expect(id.startsWith('guest-')).toBe(true);
  });

  it('aborts hung fetchGameState requests with a clear timeout error instead of freezing at 34%', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const abortErr = new Error('The operation was aborted.');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          }),
      ),
    );

    await expect(fetchGameState('guest-hang', 40)).rejects.toThrow(/Hết thời gian kết nối/);
  });

  it('omits guestId query param and X-Guest-Id header when authenticated with Bearer token', async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          url: String(input),
          headers: (init?.headers as Record<string, string>) ?? {},
        });
        return new Response(
          JSON.stringify({
            ownerId: 'u-1',
            actor: '@duy',
            isAuthenticated: true,
            world: { cycle: 1, season: 'rainy', remainingMs: 1000 },
            state: { cycle: 1, season: 'rainy', balanceVnd: 0, shippingBin: [] },
            neighbors: [],
            market: { cycle: 1, baselineQty: 10, spreadPct: 5, items: [], historyByItem: {} },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    setStoredAuthToken('tok-user-1', true);
    await fetchGameState('guest-ignored');
    expect(calls[0]?.url).toBe('https://avero.khoav4.com/api/game/state');
    expect(calls[0]?.headers.Authorization).toBe('Bearer tok-user-1');
    expect(calls[0]?.headers['X-Guest-Id']).toBeUndefined();

    setStoredAuthToken(null);
    await fetchGameState('guest-anon');
    expect(calls[1]?.url).toBe('https://avero.khoav4.com/api/game/state?guestId=guest-anon');
    expect(calls[1]?.headers.Authorization).toBeUndefined();
    expect(calls[1]?.headers['X-Guest-Id']).toBe('guest-anon');
  });

  it('deduplicates concurrent fetchGameCatalog requests via singleflight', async () => {
    let fetchCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        fetchCount += 1;
        await new Promise((r) => setTimeout(r, 10));
        return new Response(
          JSON.stringify({
            cycleDurationMs: 720000,
            seasonLengthCycles: 20,
            rushHourWindowMs: 180000,
            restaurantDishes: {},
            staffTraits: [],
            staffRanks: {},
            restaurantConfig: {},
            buildCatalog: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    const [a, b] = await Promise.all([fetchGameCatalog(true), fetchGameCatalog(true)]);
    expect(fetchCount).toBe(1);
    expect(a.cycleDurationMs).toBe(720000);
    expect(b.cycleDurationMs).toBe(720000);
  });

  it('persists and sanitizes Graphics Quality presets and FPS limits', () => {
    storageAdapter.removeItem(GRAPHICS_SETTINGS_KEY);
    expect(getDefaultGraphicsSettings(false).preset).toBe('medium');
    expect(getDefaultGraphicsSettings(false).fpsLimit).toBe(60);
    expect(getDefaultGraphicsSettings(true).preset).toBe('low');
    expect(getDefaultGraphicsSettings(true).fpsLimit).toBe(30);

    const withCounter = { ...getDefaultGraphicsSettings(false), showFpsCounter: true };
    const high = applyGraphicsPreset(withCounter, 'high');
    expect(high.shadowsEnabled).toBe(true);
    expect(high.shadowMapSize).toBe(2048);
    expect(high.dprMax).toBe(2);
    expect(high.showFpsCounter).toBe(true);

    saveGraphicsSettings({ ...high, fpsLimit: 0, shadowsEnabled: false });
    const reloaded = loadGraphicsSettings();
    expect(reloaded.preset).toBe('high');
    expect(reloaded.fpsLimit).toBe(0);
    expect(reloaded.shadowsEnabled).toBe(false);
    expect(reloaded.showFpsCounter).toBe(true);

    const sanitized = normalizeGraphicsSettings(
      { preset: 'invalid' as 'low', fpsLimit: 144 as 60, dprMax: 9 as 2 },
      false,
    );
    expect(sanitized.preset).toBe('medium');
    expect(sanitized.fpsLimit).toBe(60);
    expect(sanitized.dprMax).toBe(1.5);
  });

  it('predicts instant optimistic UI updates for lightweight actions and keeps build surfaces local', () => {
    const rest = createInitialRestaurantState();

    const toggled = applyOptimisticRestaurantAction(rest, { type: 'toggle_auto_restock' });
    expect(toggled?.ok).toBe(true);
    expect(toggled?.nextRest.autoRestockFromMarket).toBe(true);

    const status = applyOptimisticRestaurantAction(rest, {
      type: 'set_operating_status',
      status: 'CLOSED',
    });
    expect(status?.ok).toBe(true);
    expect(status?.nextRest.operatingStatus).toBe('CLOSED');

    expect(
      applyOptimisticRestaurantAction(rest, { type: 'buy_asset', assetId: 'stove_gas_t1' }),
    ).toBeNull();

    // Entering Build Mode pauses & resets restaurant state locally and applyDraftSurface mutates draftLayout with 0 network calls
    const fetchSpy = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const store = useBistroStore.getState();
    const statusBeforeBuild = useBistroStore.getState().gardenState.restaurant?.operatingStatus;
    store.enterBuildMode();
    expect(useBistroStore.getState().gardenState.restaurant?.operatingStatus).toBe('CLOSED');
    expect(useBistroStore.getState().wasOpenBeforeBuild).toBe(statusBeforeBuild === 'OPEN');
    expect(useBistroStore.getState().gardenState.restaurant?.orders).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    const applied = useBistroStore.getState().applyDraftSurface('quarry_slate');
    expect(applied).toBe(true);
    expect(useBistroStore.getState().draftLayout?.surfaces.kitchenTile).toBe('quarry_slate');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Selecting a 1x1 floor tile or 1m wallpaper from Shop stages changes locally (0 premature charge / 0 network call)
    useBistroStore.getState().setSelectedBuildTarget({
      kind: 'surface_unit',
      surfaceId: 'terracotta_checker',
      mode: 'buy',
    });
    const balanceBeforeTile = useBistroStore.getState().gardenState.balanceVnd;
    useBistroStore.getState().placeOrMoveAtCell(6, 5);
    expect(useBistroStore.getState().draftLayout?.floorTiles?.['6,5']).toBe('terracotta_checker');
    expect(useBistroStore.getState().gardenState.balanceVnd).toBe(balanceBeforeTile);
    expect(selectBuildCommitPlan(useBistroStore.getState())?.buyCostVnd).toBe(12_000);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Selecting a 1m wallpaper panel stages on back wall & updates live bill projection without mutating wallet
    useBistroStore.getState().setSelectedBuildTarget({
      kind: 'surface_unit',
      surfaceId: 'cedar_wainscot',
      mode: 'buy',
    });
    useBistroStore.getState().placeWallPanel('back:4');
    expect(useBistroStore.getState().draftLayout?.wallPanels?.['back:4']).toBe('cedar_wainscot');
    expect(useBistroStore.getState().gardenState.balanceVnd).toBe(balanceBeforeTile);
    expect(selectBuildCommitPlan(useBistroStore.getState())?.projectedBalanceVnd).toBe(
      balanceBeforeTile - 12_000 - 15_000,
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    store.exitBuildMode();
  });

  it('rejects pending WebSocket action requests immediately when socket closes', async () => {
    let createdSocket: {
      readyState: number;
      onopen: (() => void) | null;
      onclose: (() => void) | null;
      onmessage: ((e: { data: string }) => void) | null;
      onerror: (() => void) | null;
      send: (data: string) => void;
      close: () => void;
    } | null = null;

    class MockWebSocket {
      static readonly OPEN = 1;
      readyState = 1;
      onopen: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      send = vi.fn();
      close = vi.fn();
      constructor() {
        createdSocket = this;
      }
    }

    vi.stubGlobal('WebSocket', MockWebSocket);
    const client = new BistroSocketClient('guest-ws', {
      onStatusChange: () => {},
      onWelcome: () => {},
      onStateSync: () => {},
      onActionResult: () => {},
    });
    client.connect();
    createdSocket!.onopen?.();

    const pendingPromise = client.sendRestaurantAction({ type: 'toggle_auto_restock' }, 30_000);
    createdSocket!.onclose?.();

    await expect(pendingPromise).rejects.toThrow(/Kết nối WebSocket bị ngắt/);
    client.disconnect(true);
  });
});
