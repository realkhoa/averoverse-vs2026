import { create } from 'zustand';
import type { SocketStatus } from '../net/socket';

export type RenderQuality = 'balanced' | 'high';

export interface UiState {
  connection: SocketStatus;
  /** Protocol version the server reported in its welcome frame. */
  serverProtocol: number | null;
  /** Last server-pushed notice, if any. */
  lastNotice: string | null;
  debugOpen: boolean;
  quality: RenderQuality;
  setConnection: (status: SocketStatus) => void;
  setServerProtocol: (version: number) => void;
  setNotice: (message: string | null) => void;
  toggleDebug: () => void;
  setQuality: (quality: RenderQuality) => void;
}

/** Purely local interface state; nothing here is ever sent to the server. */
export const useUiStore = create<UiState>((set) => ({
  connection: 'idle',
  serverProtocol: null,
  lastNotice: null,
  debugOpen: false,
  quality: 'balanced',
  setConnection: (connection) => set({ connection }),
  setServerProtocol: (serverProtocol) => set({ serverProtocol }),
  setNotice: (lastNotice) => set({ lastNotice }),
  toggleDebug: () => set((state) => ({ debugOpen: !state.debugOpen })),
  setQuality: (quality) => set({ quality }),
}));
