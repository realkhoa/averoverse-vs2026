import { LIMITS, resolveFeatures, resolveRuntimeConfig } from '@averoverse/config';
import {
  createEmptySave,
  decodeClientMessage,
  encodeServerMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
} from '@averoverse/protocol';
import { detectAvailableBindings } from '../lib/bindings';
import { createLogger } from '../lib/logger';

interface BroadcastBody {
  level: 'info' | 'warn' | 'error';
  message: string;
}

function parseBroadcast(raw: unknown): BroadcastBody | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.message !== 'string' || record.message.length === 0) return null;
  if (record.message.length > 500) return null;
  const level = record.level === 'warn' || record.level === 'error' ? record.level : 'info';
  return { level, message: record.message };
}

/**
 * Lobby — one singleton Durable Object.
 *
 * Presence and server-pushed notices (market events, season starts, maintenance
 * warnings) without a database poll. Sockets hibernate, so a lobby with 500 idle
 * players costs no duration; it only wakes when someone actually speaks.
 */
export class Lobby implements DurableObject {
  readonly #log = createLogger({ component: 'Lobby' });

  constructor(
    readonly ctx: DurableObjectState,
    readonly env: Env,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    switch (url.pathname) {
      case '/ws':
        return this.#upgrade(request);
      case '/broadcast':
        if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });
        return this.#broadcast(request);
      case '/presence':
        return Response.json({ connections: this.ctx.getWebSockets().length });
      default:
        return new Response('not found', { status: 404 });
    }
  }

  async #upgrade(request: Request): Promise<Response> {
    const playerId = request.headers.get('x-av-player-id');
    const handle = request.headers.get('x-av-handle');
    if (!playerId || !handle) return new Response('missing identity headers', { status: 401 });
    if (this.ctx.getWebSockets().length >= LIMITS.maxConnectionsPerRoom) {
      return new Response('lobby is full', { status: 429 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    server.serializeAttachment({ playerId, handle });
    this.ctx.acceptWebSocket(server);
    this.#send(server, this.#welcome(playerId, handle));

    this.#log.info('lobby.connected', { playerId, connections: this.ctx.getWebSockets().length });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const decoded = decodeClientMessage(message);
    if (!decoded.ok) {
      this.#send(ws, {
        t: 'notice',
        v: PROTOCOL_VERSION,
        seq: 0,
        level: 'error',
        message: decoded.error.message,
        serverTime: Date.now(),
      });
      return;
    }

    const frame = decoded.value;
    switch (frame.t) {
      case 'hello': {
        const attachment = ws.deserializeAttachment() as {
          playerId?: string;
          handle?: string;
        } | null;
        if (!attachment?.playerId || !attachment.handle) {
          ws.close(4002, 'no identity attached');
          return;
        }
        this.#send(ws, this.#welcome(attachment.playerId, attachment.handle));
        return;
      }
      case 'ping':
        this.#send(ws, {
          t: 'pong',
          v: PROTOCOL_VERSION,
          seq: frame.seq,
          clientTime: frame.clientTime,
          serverTime: Date.now(),
        });
        return;
      case 'action':
        this.#send(ws, {
          t: 'reject',
          v: PROTOCOL_VERSION,
          seq: frame.seq,
          action: frame.action,
          code: 'unknown_action',
          message: 'the lobby channel does not accept gameplay actions',
        });
        return;
      default: {
        const exhaustive: never = frame;
        this.#log.warn('lobby.unhandled_frame', { frame: String(exhaustive) });
      }
    }
  }

  async webSocketClose(_ws: WebSocket, code: number, reason: string): Promise<void> {
    this.#log.info('lobby.closed', { code, reason });
  }

  async webSocketError(_ws: WebSocket, error: unknown): Promise<void> {
    this.#log.error('lobby.socket_error', { message: String(error) });
  }

  async #broadcast(request: Request): Promise<Response> {
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return Response.json({ error: 'body must be JSON' }, { status: 400 });
    }

    const body = parseBroadcast(raw);
    if (!body) return Response.json({ error: 'invalid broadcast body' }, { status: 400 });

    const sockets = this.ctx.getWebSockets();
    const message = encodeServerMessage({
      t: 'notice',
      v: PROTOCOL_VERSION,
      seq: 0,
      level: body.level,
      message: body.message,
      serverTime: Date.now(),
    } satisfies ServerMessage);

    let delivered = 0;
    for (const socket of sockets) {
      try {
        socket.send(message);
        delivered += 1;
      } catch {
        // A closing socket is not a reason to fail the broadcast.
      }
    }

    return Response.json({ delivered });
  }

  #welcome(playerId: string, handle: string): ServerMessage {
    const runtime = resolveRuntimeConfig(this.env as unknown as Record<string, unknown>);
    const features = resolveFeatures({
      gameMode: runtime.gameMode,
      available: detectAvailableBindings(this.env),
    });

    return {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      seq: 0,
      playerId,
      handle,
      serverTime: Date.now(),
      save: createEmptySave(playerId, Date.now()) as unknown as Record<string, unknown>,
      features: { ...features },
    };
  }

  #send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(encodeServerMessage(message));
    } catch {
      // Socket already closed.
    }
  }
}
