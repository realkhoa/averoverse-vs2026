import type { ApiError, Leaderboard, PublicConfig, Session } from '@averoverse/protocol';

/**
 * HTTP client.
 *
 * Same origin by default (the Worker serves both the assets and the API), so
 * `VITE_API_BASE` only matters when the API lives on another host. Every
 * failure is normalised into `ApiClientError` carrying the server's error code,
 * because the UI needs to distinguish "no session" from "feature disabled".
 */
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '');

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      accept: 'application/json',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
  });

  if (response.status === 204) return undefined as T;

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = body as ApiError | null;
    throw new ApiClientError(
      response.status,
      error?.error.code ?? 'internal',
      error?.error.message ?? `request failed with ${response.status}`,
    );
  }

  return body as T;
}

export function fetchConfig(): Promise<PublicConfig> {
  return request<PublicConfig>('/api/config');
}

/** Returns null for a missing, expired or invalid session instead of throwing. */
export async function fetchMe(): Promise<Session | null> {
  try {
    return await request<Session>('/api/me');
  } catch (error) {
    if (error instanceof ApiClientError && (error.status === 401 || error.status === 404)) {
      return null;
    }
    throw error;
  }
}

export function createGuestSession(handle?: string): Promise<Session> {
  return request<Session>('/api/session/guest', {
    method: 'POST',
    body: JSON.stringify(handle ? { handle } : {}),
  });
}

export function fetchLeaderboard(): Promise<Leaderboard> {
  return request<Leaderboard>('/api/leaderboard');
}
