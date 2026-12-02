import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storageAdapter } from '../platform/platformAdapter';
import { fetchGameState } from '../sdk/bistroApi';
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
});
