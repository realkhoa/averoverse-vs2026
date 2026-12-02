import type {
  AuthLoginRequest,
  AuthRegisterRequest,
  AuthResponse,
  RestaurantActionPayload,
} from '@averoverse-shared/types';
import {
  buildApiUrl,
  getStoredAuthToken,
  saveRememberedAccount,
  setStoredAuthToken,
} from './config';
import type {
  GameCatalogResponse,
  GameStateResponse,
  MarketOverviewPayload,
  RestaurantActionResponse,
  VisitRestaurantResponse,
} from './types';

/**
 * @file bistro-3d/src/sdk/bistroApi.ts
 * @brief Typed HTTP client talking directly to averoverse Worker Source of Truth endpoints.
 */

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`Hết thời gian kết nối (${Math.round(timeoutMs / 1000)}s): ${url}`);
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Hết thời gian kết nối (${Math.round(timeoutMs / 1000)}s): ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function buildHeaders(guestId?: string, extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const token = getStoredAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else if (guestId) {
    headers['X-Guest-Id'] = guestId;
  }
  return headers;
}

export async function fetchAuthMe(): Promise<AuthResponse> {
  const res = await fetchWithTimeout(buildApiUrl('/api/auth/me'), {
    headers: buildHeaders(),
  });
  if (!res.ok) return { user: null };
  return (await res.json()) as AuthResponse;
}

export async function loginAccount(
  payload: AuthLoginRequest,
  remember = true,
): Promise<AuthResponse> {
  const res = await fetchWithTimeout(buildApiUrl('/api/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as AuthResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Đăng nhập thất bại (${res.status})`);
  }
  if (data.token) setStoredAuthToken(data.token, remember);
  saveRememberedAccount(remember, payload.identifier);
  return data;
}

export async function registerAccount(
  payload: AuthRegisterRequest,
  remember = true,
): Promise<AuthResponse> {
  const res = await fetchWithTimeout(buildApiUrl('/api/auth/register'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as AuthResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Đăng ký thất bại (${res.status})`);
  }
  if (data.token) setStoredAuthToken(data.token, remember);
  saveRememberedAccount(remember, payload.username);
  return data;
}

export async function logoutAccount(): Promise<void> {
  try {
    await fetchWithTimeout(
      buildApiUrl('/api/auth/logout'),
      {
        method: 'POST',
        headers: buildHeaders(),
      },
      6_000,
    );
  } finally {
    setStoredAuthToken(null);
  }
}

export async function fetchGameCatalog(): Promise<GameCatalogResponse> {
  const res = await fetchWithTimeout(buildApiUrl('/api/game/catalog'));
  if (!res.ok) {
    throw new Error(`Không tải được catalog (${res.status})`);
  }
  return (await res.json()) as GameCatalogResponse;
}

export async function fetchGameState(guestId: string, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS): Promise<GameStateResponse> {
  const token = getStoredAuthToken();
  const path = token ? '/api/game/state' : `/api/game/state?guestId=${encodeURIComponent(guestId)}`;
  const res = await fetchWithTimeout(
    buildApiUrl(path),
    {
      headers: buildHeaders(guestId),
    },
    timeoutMs,
  );
  if (!res.ok) {
    throw new Error(`Không tải được trạng thái game (${res.status})`);
  }
  return (await res.json()) as GameStateResponse;
}

export async function postRestaurantActionHttp(
  guestId: string,
  action: RestaurantActionPayload,
): Promise<RestaurantActionResponse> {
  const token = getStoredAuthToken();
  const res = await fetchWithTimeout(buildApiUrl('/api/restaurant/action'), {
    method: 'POST',
    headers: buildHeaders(guestId, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(token ? { action } : { guestId, action }),
  });
  const data = (await res.json()) as RestaurantActionResponse & { error?: string };
  if (!res.ok && !data.state) {
    throw new Error(data.error ?? `Thao tác thất bại (${res.status})`);
  }
  return data;
}

export async function fetchMarketOverview(): Promise<MarketOverviewPayload> {
  const res = await fetchWithTimeout(buildApiUrl('/api/market'));
  if (!res.ok) {
    throw new Error(`Không tải được bảng Market (${res.status})`);
  }
  return (await res.json()) as MarketOverviewPayload;
}

export async function visitNeighborRestaurant(ownerId: string): Promise<VisitRestaurantResponse> {
  const res = await fetchWithTimeout(buildApiUrl(`/api/restaurant/visit?ownerId=${encodeURIComponent(ownerId)}`), {
    headers: buildHeaders(),
  });
  if (!res.ok) {
    throw new Error(`Không thể ghé thăm nhà hàng (${res.status})`);
  }
  return (await res.json()) as VisitRestaurantResponse;
}
