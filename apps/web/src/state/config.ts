import type { PublicConfig } from '@averoverse/protocol';
import { create } from 'zustand';
import { ApiClientError, fetchConfig } from '../net/api';

export interface ConfigState {
  config: PublicConfig | null;
  error: string | null;
  loading: boolean;
  load: () => Promise<void>;
}

/**
 * Server-published configuration.
 *
 * The client never decides which products are live: it renders what
 * `/api/config` reports. That keeps a free-safe deployment from advertising an
 * AI button it cannot serve.
 */
export const useConfigStore = create<ConfigState>((set, get) => ({
  config: null,
  error: null,
  loading: false,

  async load() {
    if (get().loading || get().config) return;
    set({ loading: true, error: null });
    try {
      const config = await fetchConfig();
      set({ config, loading: false });
    } catch (cause) {
      const message =
        cause instanceof ApiClientError
          ? `${cause.code}: ${cause.message}`
          : cause instanceof Error
            ? cause.message
            : 'unknown error';
      set({ error: message, loading: false });
    }
  },
}));
