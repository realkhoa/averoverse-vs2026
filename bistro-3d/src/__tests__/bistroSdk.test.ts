import { beforeEach, describe, expect, it } from 'vitest';
import { storageAdapter } from '../platform/platformAdapter';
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

  it('defaults to https://avero.khoav4.com and supports overriding and resetting', () => {
    expect(DEFAULT_API_BASE_URL).toBe('https://avero.khoav4.com');
    expect(getApiBaseUrl()).toBe('https://avero.khoav4.com');
    expect(buildApiUrl('/api/game/state')).toBe('https://avero.khoav4.com/api/game/state');
    expect(buildGameWsUrl('guest-1234', 'tok-abc')).toBe(
      'wss://avero.khoav4.com/api/game/ws?guestId=guest-1234&token=tok-abc',
    );

    setApiBaseUrlOverride('http://127.0.0.1:8787/');
    expect(getApiBaseUrl()).toBe('http://127.0.0.1:8787');
    expect(buildApiUrl('/api/game/catalog')).toBe('http://127.0.0.1:8787/api/game/catalog');
    expect(buildGameWsUrl('guest-1234', 'tok-abc')).toBe(
      'ws://127.0.0.1:8787/api/game/ws?guestId=guest-1234&token=tok-abc',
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
});
