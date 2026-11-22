import { useEffect } from 'react';
import { useSessionStore } from '../state/session';
import { useUiStore } from '../state/ui';
import { GameSocket } from './socket';

/**
 * Lobby websocket lifecycle.
 *
 * Opened only once a session exists, then left alone: the socket owns its own
 * reconnection policy, and React must not reconnect it on every render. The
 * status it reports is what the HUD dot shows, so "trực tuyến" in the UI always
 * means a real open socket, never an optimistic guess.
 */
export function useLobbySocket(): void {
  const sessionStatus = useSessionStore((state) => state.status);
  const playerId = useSessionStore((state) => state.playerId);
  const setConnection = useUiStore((state) => state.setConnection);
  const setServerProtocol = useUiStore((state) => state.setServerProtocol);
  const setNotice = useUiStore((state) => state.setNotice);

  useEffect(() => {
    if (sessionStatus !== 'ready' || !playerId) return;

    const socket = new GameSocket({
      path: '/ws',
      onStatus: setConnection,
      onMessage: (message) => {
        if (message.t === 'welcome') {
          setServerProtocol(message.v);
          return;
        }
        if (message.t === 'notice') {
          setNotice(message.message);
        }
      },
    });

    socket.connect();
    return () => {
      socket.close();
      setConnection('closed');
    };
  }, [sessionStatus, playerId, setConnection, setServerProtocol, setNotice]);
}
