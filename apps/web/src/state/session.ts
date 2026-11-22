import { create } from 'zustand';
import { ApiClientError, createGuestSession, fetchMe } from '../net/api';

export type SessionStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface SessionState {
  status: SessionStatus;
  playerId: string | null;
  handle: string | null;
  error: string | null;
  ensureGuest: () => Promise<void>;
  retry: () => Promise<void>;
}

/**
 * Guest session store.
 *
 * The client never mints an identity: it asks the server for a session, and the
 * server answers with an httpOnly cookie. `ensureGuest` is idempotent so React's
 * StrictMode double-effects in development cannot create two players.
 */
export const useSessionStore = create<SessionState>((set, get) => ({
  status: 'idle',
  playerId: null,
  handle: null,
  error: null,

  async ensureGuest() {
    const current = get().status;
    if (current === 'loading' || current === 'ready') return;

    set({ status: 'loading', error: null });
    try {
      const existing = await fetchMe();
      if (existing) {
        set({ status: 'ready', playerId: existing.playerId, handle: existing.handle });
        return;
      }

      const created = await createGuestSession();
      set({ status: 'ready', playerId: created.playerId, handle: created.handle });
    } catch (cause) {
      const message =
        cause instanceof ApiClientError
          ? `${cause.code}: ${cause.message}`
          : cause instanceof Error
            ? cause.message
            : 'unknown error';
      set({ status: 'error', error: message });
    }
  },

  async retry() {
    set({ status: 'idle', error: null });
    await get().ensureGuest();
  },
}));
