import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Session store behaviour, with the HTTP layer mocked.
 *
 * The interesting cases are not "does fetch work" — they are "does StrictMode
 * create two players" and "does a 401 upgrade into a guest session instead of
 * an error screen".
 */
vi.mock('../src/net/api', () => {
  class ApiClientError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.name = 'ApiClientError';
      this.status = status;
      this.code = code;
    }
  }

  return {
    ApiClientError,
    fetchMe: vi.fn(),
    createGuestSession: vi.fn(),
    fetchConfig: vi.fn(),
    fetchLeaderboard: vi.fn(),
  };
});

const api = await import('../src/net/api');
const { useSessionStore } = await import('../src/state/session');

const session = {
  playerId: '00000000-0000-4000-8000-000000000001',
  handle: 'Khoa',
  createdAt: 1,
  expiresAt: 2,
};

beforeEach(() => {
  useSessionStore.setState({ status: 'idle', playerId: null, handle: null, error: null });
  vi.mocked(api.fetchMe).mockReset();
  vi.mocked(api.createGuestSession).mockReset();
});

describe('useSessionStore.ensureGuest', () => {
  it('reuses an existing server session instead of creating a new player', async () => {
    vi.mocked(api.fetchMe).mockResolvedValue(session);

    await useSessionStore.getState().ensureGuest();

    expect(api.createGuestSession).not.toHaveBeenCalled();
    expect(useSessionStore.getState().status).toBe('ready');
    expect(useSessionStore.getState().playerId).toBe(session.playerId);
  });

  it('creates a guest when there is no session yet', async () => {
    vi.mocked(api.fetchMe).mockResolvedValue(null);
    vi.mocked(api.createGuestSession).mockResolvedValue(session);

    await useSessionStore.getState().ensureGuest();

    expect(api.createGuestSession).toHaveBeenCalledOnce();
    expect(useSessionStore.getState().handle).toBe('Khoa');
  });

  it('is idempotent while a session is already loading', async () => {
    vi.mocked(api.fetchMe).mockResolvedValue(session);

    await Promise.all([
      useSessionStore.getState().ensureGuest(),
      useSessionStore.getState().ensureGuest(),
    ]);

    expect(api.fetchMe).toHaveBeenCalledOnce();
  });

  it('surfaces the server error code on failure', async () => {
    vi.mocked(api.fetchMe).mockRejectedValue(
      new api.ApiClientError(503, 'feature_disabled', 'turnstile is off'),
    );

    await useSessionStore.getState().ensureGuest();

    expect(useSessionStore.getState().status).toBe('error');
    expect(useSessionStore.getState().error).toContain('feature_disabled');
  });
});
