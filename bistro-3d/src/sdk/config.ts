import { storageAdapter } from '../platform/platformAdapter';

/**
 * @file bistro-3d/src/sdk/config.ts
 * @brief Environment-aware API & WebSocket endpoint resolution + token/remember-account storage helpers.
 */

export const DEFAULT_API_BASE_URL = 'https://avero.khoav4.com';
export const AUTH_TOKEN_KEY = 'averoverse_auth_token';
export const GUEST_ID_KEY = 'averoverse_garden_guest_id';
export const API_BASE_OVERRIDE_KEY = 'averoverse_bistro3d_api_base';
export const REMEMBERED_IDENTIFIER_KEY = 'averoverse_remembered_identifier';
export const REMEMBER_ACCOUNT_KEY = 'averoverse_remember_account';

const ephemeralSessionFallback = new Map<string, string>();

function getSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined') {
      return window.sessionStorage;
    }
  } catch {
    // Ignore restricted sessionStorage access
  }
  return null;
}

function getEphemeralItem(key: string): string | null {
  try {
    const ss = getSessionStorage();
    if (ss) return ss.getItem(key);
  } catch {
    // Fallback to in-memory
  }
  return ephemeralSessionFallback.get(key) ?? null;
}

function setEphemeralItem(key: string, value: string): void {
  ephemeralSessionFallback.set(key, value);
  try {
    const ss = getSessionStorage();
    if (ss) ss.setItem(key, value);
  } catch {
    // Ignore
  }
}

function removeEphemeralItem(key: string): void {
  ephemeralSessionFallback.delete(key);
  try {
    const ss = getSessionStorage();
    if (ss) ss.removeItem(key);
  } catch {
    // Ignore
  }
}

export function getEnvApiBaseUrl(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
  return raw.trim().replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  const override = storageAdapter.getItem(API_BASE_OVERRIDE_KEY)?.trim().replace(/\/+$/, '');
  if (override) return override;
  const envUrl = getEnvApiBaseUrl();
  if (envUrl) return envUrl;
  return DEFAULT_API_BASE_URL;
}

export function setApiBaseUrlOverride(url: string | null): void {
  const clean = url?.trim().replace(/\/+$/, '') ?? '';
  if (clean && clean !== DEFAULT_API_BASE_URL) {
    storageAdapter.setItem(API_BASE_OVERRIDE_KEY, clean);
  } else {
    storageAdapter.removeItem(API_BASE_OVERRIDE_KEY);
  }
}

export function buildApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}

export function buildGameWsUrl(guestId: string, token: string | null): string {
  const base = getApiBaseUrl();
  const params = new URLSearchParams({ guestId });
  if (token) {
    params.set('token', token);
  }
  if (base) {
    const wsBase = base.replace(/^http/i, 'ws');
    return `${wsBase}/api/game/ws?${params.toString()}`;
  }
  const proto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = typeof window !== 'undefined' ? window.location.host : '127.0.0.1:8787';
  return `${proto}//${host}/api/game/ws?${params.toString()}`;
}

export function getStoredAuthToken(): string | null {
  return getEphemeralItem(AUTH_TOKEN_KEY) ?? storageAdapter.getItem(AUTH_TOKEN_KEY);
}

export function setStoredAuthToken(token: string | null | undefined, remember = true): void {
  if (!token) {
    removeEphemeralItem(AUTH_TOKEN_KEY);
    storageAdapter.removeItem(AUTH_TOKEN_KEY);
    return;
  }
  if (remember) {
    removeEphemeralItem(AUTH_TOKEN_KEY);
    storageAdapter.setItem(AUTH_TOKEN_KEY, token);
  } else {
    storageAdapter.removeItem(AUTH_TOKEN_KEY);
    setEphemeralItem(AUTH_TOKEN_KEY, token);
  }
}

export function getRememberedAccount(): { remember: boolean; identifier: string } {
  const flag = storageAdapter.getItem(REMEMBER_ACCOUNT_KEY);
  const remember = flag === null ? true : flag === '1';
  const identifier = remember ? (storageAdapter.getItem(REMEMBERED_IDENTIFIER_KEY) ?? '') : '';
  return { remember, identifier };
}

export function saveRememberedAccount(remember: boolean, identifier?: string): void {
  storageAdapter.setItem(REMEMBER_ACCOUNT_KEY, remember ? '1' : '0');
  const clean = identifier?.trim() ?? '';
  if (remember && clean) {
    storageAdapter.setItem(REMEMBERED_IDENTIFIER_KEY, clean);
  } else if (!remember) {
    storageAdapter.removeItem(REMEMBERED_IDENTIFIER_KEY);
  }
}

export function getOrCreateGuestId(): string {
  const existing = storageAdapter.getItem(GUEST_ID_KEY);
  if (existing && existing.trim()) return existing.trim();
  const created = `guest-${Math.random().toString(36).slice(2, 10)}`;
  storageAdapter.setItem(GUEST_ID_KEY, created);
  return created;
}
