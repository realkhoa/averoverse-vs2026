import {
  type ClientMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
  serverMessageSchema,
} from '@averoverse/protocol';
import { backoffDelay, websocketUrl } from './backoff';

export type SocketStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

/**
 * A frame before the transport stamps `v` and `seq`.
 *
 * `Omit` over a union would collapse the discriminant, so it is distributed
 * explicitly: each member keeps its own shape minus the envelope fields.
 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type OutgoingFrame = DistributiveOmit<ClientMessage, 'v' | 'seq'>;

export interface GameSocketOptions {
  path: string;
  onMessage: (message: ServerMessage) => void;
  onStatus?: (status: SocketStatus) => void;
  /** Injectable for tests; defaults to the global WebSocket constructor. */
  factory?: (url: string) => WebSocket;
}

/**
 * Reconnecting websocket client.
 *
 * The server is authoritative, so frames are only ever decoded and forwarded —
 * never trusted into the store directly. `seq` is monotonic per connection; a
 * reconnect starts a new session and re-sends `hello` so the server can reply
 * with a fresh snapshot instead of a diff against stale state.
 */
export class GameSocket {
  readonly #options: GameSocketOptions;
  #socket: WebSocket | null = null;
  #seq = 0;
  #attempt = 0;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #closedByClient = false;
  #status: SocketStatus = 'idle';

  constructor(options: GameSocketOptions) {
    this.#options = options;
  }

  get status(): SocketStatus {
    return this.#status;
  }

  connect(): void {
    this.#closedByClient = false;
    this.#open();
  }

  send(message: OutgoingFrame): void {
    if (!this.#socket || this.#socket.readyState !== WebSocket.OPEN) return;
    const frame = { ...message, v: PROTOCOL_VERSION, seq: this.#seq++ } as ClientMessage;
    this.#socket.send(JSON.stringify(frame));
  }

  close(): void {
    this.#closedByClient = true;
    this.#clearTimer();
    this.#socket?.close(1000, 'client closed');
    this.#socket = null;
    this.#setStatus('closed');
  }

  #open(): void {
    this.#setStatus(this.#attempt === 0 ? 'connecting' : 'reconnecting');

    const factory = this.#options.factory ?? ((url: string) => new WebSocket(url));
    const socket = factory(websocketUrl(this.#options.path));
    this.#socket = socket;

    socket.addEventListener('open', () => {
      this.#attempt = 0;
      this.#seq = 0;
      this.#setStatus('open');
      this.send({ t: 'hello', clientTime: Date.now() });
    });

    socket.addEventListener('message', (event: MessageEvent) => {
      const raw = typeof event.data === 'string' ? event.data : '';
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return;
      }

      const result = serverMessageSchema.safeParse(parsed);
      if (!result.success) return;
      this.#options.onMessage(result.data);
    });

    socket.addEventListener('close', () => {
      this.#socket = null;
      if (this.#closedByClient) return;
      this.#scheduleReconnect();
    });

    socket.addEventListener('error', () => {
      // 'close' always follows 'error'; reconnection is handled there.
    });
  }

  #scheduleReconnect(): void {
    this.#clearTimer();
    const delay = backoffDelay(this.#attempt);
    this.#attempt += 1;
    this.#setStatus('reconnecting');
    this.#timer = setTimeout(() => this.#open(), delay);
  }

  #clearTimer(): void {
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
  }

  #setStatus(status: SocketStatus): void {
    if (this.#status === status) return;
    this.#status = status;
    this.#options.onStatus?.(status);
  }
}
