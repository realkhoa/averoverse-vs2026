import type {
  GameSocketClientMessage,
  GameSocketServerEvent,
  RestaurantActionPayload,
} from '@averoverse-shared/types';
import { buildGameWsUrl, getStoredAuthToken } from './config';

/**
 * @file bistro-3d/src/sdk/bistroSocket.ts
 * @brief Resilient GameSessionDO WebSocket client with auto-reconnect, ping heartbeat, and requestId correlation.
 */

export type SocketConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface BistroSocketHandlers {
  onStatusChange: (status: SocketConnectionStatus) => void;
  onWelcome: (event: Extract<GameSocketServerEvent, { type: 'welcome' }>) => void;
  onStateSync: (event: Extract<GameSocketServerEvent, { type: 'state_sync' }>) => void;
  onActionResult: (event: Extract<GameSocketServerEvent, { type: 'action_result' }>) => void;
  onClockOffsetMs?: (offsetMs: number) => void;
  onError?: (message: string) => void;
}

interface PendingRequest {
  resolve: (evt: Extract<GameSocketServerEvent, { type: 'action_result' }>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class BistroSocketClient {
  private ws: WebSocket | null = null;
  private closedByCaller = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pending = new Map<string, PendingRequest>();

  constructor(
    private guestId: string,
    private readonly handlers: BistroSocketHandlers,
  ) {}

  isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(): void {
    this.closedByCaller = false;
    this.clearTimers();
    this.openSocket();
  }

  reconnectWithGuest(guestId: string): void {
    this.guestId = guestId;
    this.disconnect(false);
    this.connect();
  }

  requestSync(): void {
    if (this.isOpen()) {
      this.sendFrame({ type: 'request_sync' });
    } else if (!this.closedByCaller) {
      this.connect();
    }
  }

  sendRestaurantAction(
    action: RestaurantActionPayload,
    timeoutMs = 30_000,
  ): Promise<Extract<GameSocketServerEvent, { type: 'action_result' }>> {
    if (!this.isOpen()) {
      return Promise.reject(new Error('WebSocket is not connected'));
    }
    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('Hết thời gian chờ phản hồi từ server.'));
      }, timeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      this.sendFrame({
        type: 'restaurant_action',
        requestId,
        action,
      });
    });
  }

  disconnect(permanent = true): void {
    this.closedByCaller = permanent;
    this.clearTimers();
    for (const [id, req] of this.pending.entries()) {
      clearTimeout(req.timer);
      req.reject(new Error('Socket disconnected'));
      this.pending.delete(id);
    }
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    if (permanent) {
      this.handlers.onStatusChange('offline');
    }
  }

  private openSocket(): void {
    if (this.closedByCaller || typeof WebSocket === 'undefined') return;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }

    this.handlers.onStatusChange(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');
    const url = buildGameWsUrl(this.guestId, getStoredAuthToken());

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.reconnectAttempts = 0;
        this.handlers.onStatusChange('live');
        this.sendFrame({ type: 'ping', clientTimeMs: Date.now() });
        this.pingTimer = setInterval(() => {
          if (this.isOpen()) {
            this.sendFrame({ type: 'ping', clientTimeMs: Date.now() });
          }
        }, 20_000);
      };

      socket.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as GameSocketServerEvent;
          if (msg.type === 'welcome') {
            this.handlers.onWelcome(msg);
          } else if (msg.type === 'state_sync') {
            this.handlers.onStateSync(msg);
          } else if (msg.type === 'action_result') {
            if (msg.requestId && this.pending.has(msg.requestId)) {
              const req = this.pending.get(msg.requestId)!;
              clearTimeout(req.timer);
              this.pending.delete(msg.requestId);
              req.resolve(msg);
            }
            this.handlers.onActionResult(msg);
          } else if (msg.type === 'pong') {
            if (typeof msg.clientTimeMs === 'number') {
              const rtt = Math.max(0, Date.now() - msg.clientTimeMs);
              const estimatedServerNow = msg.serverTimeMs + rtt / 2;
              this.handlers.onClockOffsetMs?.(estimatedServerNow - Date.now());
            }
          } else if (msg.type === 'error') {
            if (msg.requestId && this.pending.has(msg.requestId)) {
              const req = this.pending.get(msg.requestId)!;
              clearTimeout(req.timer);
              this.pending.delete(msg.requestId);
              req.reject(new Error(msg.error));
            }
            this.handlers.onError?.(msg.error);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        this.clearTimers();
        for (const [id, req] of this.pending.entries()) {
          clearTimeout(req.timer);
          req.reject(new Error('Kết nối WebSocket bị ngắt trước khi nhận phản hồi.'));
          this.pending.delete(id);
        }
        if (this.closedByCaller) return;
        this.reconnectAttempts += 1;
        const delayMs = Math.min(10_000, 1000 * 2 ** Math.min(3, this.reconnectAttempts - 1));
        this.handlers.onStatusChange('reconnecting');
        this.reconnectTimer = setTimeout(() => this.openSocket(), delayMs);
      };

      socket.onerror = () => {
        // onclose handles reconnect
      };
    } catch {
      this.handlers.onStatusChange('offline');
    }
  }

  private sendFrame(frame: GameSocketClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(frame));
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
