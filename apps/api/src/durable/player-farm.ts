import {
  ACCRUAL_CHECKPOINT_MS,
  LIMITS,
  resolveFeatures,
  resolveRuntimeConfig,
} from '@averoverse/config';
import { accrueRates, migrateSave } from '@averoverse/game-core';
import {
  createEmptySave,
  decodeClientMessage,
  encodeServerMessage,
  PROTOCOL_VERSION,
  type SaveEnvelope,
  type ServerErrorCode,
  type ServerMessage,
  TokenBucket,
  WS_CLOSE,
} from '@averoverse/protocol';
import { detectAvailableBindings } from '../lib/bindings';
import { createLogger } from '../lib/logger';

const SAVE_ID = 'save';

const CREATE_TABLES = [
  'CREATE TABLE IF NOT EXISTS save (id TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
] as const;

interface Identity {
  playerId: string;
  handle: string;
}

/**
 * PlayerFarm — one Durable Object per player.
 *
 * Everything that must be serialised for a single player lands here: the
 * authoritative save, the websocket session and the accrual checkpoint. Two
 * tabs clicking the same button are processed one after the other, which is the
 * whole reason this is a DO and not a row in D1.
 *
 * Storage is SQLite-backed DO storage: the same billing unit as a row write but
 * colocated with the worker that owns the data and strongly consistent.
 */
export class PlayerFarm implements DurableObject {
  readonly #sql: SqlStorage;
  readonly #buckets = new Map<WebSocket, TokenBucket>();
  readonly #log = createLogger({ component: 'PlayerFarm' });

  constructor(
    readonly ctx: DurableObjectState,
    readonly env: Env,
  ) {
    this.#sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      for (const statement of CREATE_TABLES) {
        this.#sql.exec(statement);
      }
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    switch (url.pathname) {
      case '/ws':
        return this.#upgrade(request);
      case '/snapshot':
        return this.#snapshot(request);
      default:
        return new Response('not found', { status: 404 });
    }
  }

  // -------------------------------------------------------------------------
  // websocket (Hibernation API)
  // -------------------------------------------------------------------------

  async #upgrade(request: Request): Promise<Response> {
    const identity = this.#identityFrom(request);
    if (!identity) return new Response('missing identity headers', { status: 401 });

    if (this.ctx.getWebSockets().length >= LIMITS.maxConnectionsPerRoom) {
      return new Response('room is full', { status: 429 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    server.serializeAttachment(identity);
    // `acceptWebSocket` is what opts the socket into hibernation. Without it an
    // idle socket bills duration 24/7 and burns the account's free allocation.
    this.ctx.acceptWebSocket(server);
    this.#buckets.set(
      server,
      new TokenBucket({ capacity: LIMITS.wsBurst, refillPerSecond: LIMITS.wsRefillPerSecond }),
    );

    const settled = this.#settle(this.#loadOrCreate(identity));
    this.#persist(settled.save);
    this.#rememberIdentity(identity);

    this.#send(server, this.#welcome(identity, settled.save));

    // A checkpoint only exists while somebody is connected; an empty DO must
    // not schedule alarms forever.
    await this.ctx.storage.setAlarm(Date.now() + ACCRUAL_CHECKPOINT_MS);

    this.#log.info('farm.connected', { playerId: identity.playerId });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const decoded = decodeClientMessage(message);
    if (!decoded.ok) {
      this.#sendError(
        ws,
        decoded.error.code === 'frame_too_large' ? 'frame_too_large' : 'bad_message',
        decoded.error.message,
      );
      return;
    }

    const bucket = this.#bucketFor(ws);
    if (!bucket.tryRemove()) {
      this.#sendError(ws, 'rate_limited', `retry in ${bucket.retryAfterMs()}ms`);
      return;
    }

    const frame = decoded.value;

    switch (frame.t) {
      case 'hello': {
        const identity = this.#attachment(ws);
        if (!identity) {
          ws.close(WS_CLOSE.unauthenticated, 'no identity attached');
          return;
        }
        const save = this.#settle(this.#loadOrCreate(identity)).save;
        this.#persist(save);
        this.#send(ws, this.#welcome(identity, save));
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
      case 'action': {
        // No gameplay yet: the transport, the rate limiter and the authoritative
        // state machine are wired, the garden rules are not. Rejecting with the
        // current save is deliberately observable behaviour, not a silent no-op.
        this.#send(ws, {
          t: 'reject',
          v: PROTOCOL_VERSION,
          seq: frame.seq,
          action: frame.action,
          ...(frame.nonce ? { nonce: frame.nonce } : {}),
          code: 'unknown_action',
          message: 'no gameplay rules are registered in this build',
        });
        return;
      }
      default: {
        // Exhaustiveness guard: adding a client message must be a compile error.
        const exhaustive: never = frame;
        this.#log.warn('farm.unhandled_frame', { frame: String(exhaustive) });
      }
    }
  }

  async webSocketClose(_ws: WebSocket, code: number, reason: string): Promise<void> {
    this.#buckets.delete(_ws);
    this.#log.info('farm.closed', { code, reason });
  }

  async webSocketError(_ws: WebSocket, error: unknown): Promise<void> {
    this.#buckets.delete(_ws);
    this.#log.error('farm.socket_error', { message: String(error) });
  }

  // -------------------------------------------------------------------------
  // alarms
  // -------------------------------------------------------------------------

  /**
   * Accrual checkpoint.
   *
   * Runs only while sockets are attached: settling offline progress lazily on
   * connect is enough, and an alarm per player per five minutes for every
   * player who is asleep would be pure cost.
   */
  async alarm(): Promise<void> {
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;

    this.#buckets.clear();

    const identity = this.#readIdentity();
    if (!identity) return;

    const settled = this.#settle(this.#loadOrCreate(identity));
    this.#persist(settled.save);

    this.#log.info('farm.checkpoint', {
      playerId: identity.playerId,
      capped: settled.capped,
      elapsedMs: settled.elapsedMs,
    });

    await this.ctx.storage.setAlarm(Date.now() + ACCRUAL_CHECKPOINT_MS);
  }

  // -------------------------------------------------------------------------
  // internals
  // -------------------------------------------------------------------------

  #snapshot(request: Request): Response {
    const fromHeaders = this.#identityFrom(request);
    if (fromHeaders) this.#rememberIdentity(fromHeaders);

    const identity = fromHeaders ?? this.#readIdentity();
    if (!identity) return new Response('unknown player', { status: 401 });
    return Response.json(this.#loadOrCreate(identity));
  }

  #identityFrom(request: Request): Identity | null {
    const playerId = request.headers.get('x-av-player-id');
    const handle = request.headers.get('x-av-handle');
    if (!playerId || !handle) return null;
    return { playerId, handle };
  }

  #attachment(ws: WebSocket): Identity | null {
    const attachment = ws.deserializeAttachment() as Partial<Identity> | null;
    if (!attachment?.playerId || !attachment.handle) return null;
    return { playerId: attachment.playerId, handle: attachment.handle };
  }

  #bucketFor(ws: WebSocket): TokenBucket {
    const existing = this.#buckets.get(ws);
    if (existing) return existing;
    // Hibernation drops in-memory state; a cold socket starts with a full burst.
    const bucket = new TokenBucket({
      capacity: LIMITS.wsBurst,
      refillPerSecond: LIMITS.wsRefillPerSecond,
    });
    this.#buckets.set(ws, bucket);
    return bucket;
  }

  #welcome(identity: Identity, save: SaveEnvelope): ServerMessage {
    const runtime = resolveRuntimeConfig(this.env as unknown as Record<string, unknown>);
    const features = resolveFeatures({
      gameMode: runtime.gameMode,
      available: detectAvailableBindings(this.env),
    });

    return {
      t: 'welcome',
      v: PROTOCOL_VERSION,
      seq: 0,
      playerId: identity.playerId,
      handle: identity.handle,
      serverTime: Date.now(),
      save: save as unknown as Record<string, unknown>,
      features: { ...features },
    };
  }

  #send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(encodeServerMessage(message));
    } catch {
      // The socket can close between reading and writing; a dropped frame is
      // recoverable by the client's reconnect, not a server-side failure.
    }
  }

  #sendError(ws: WebSocket, code: ServerErrorCode, message: string): void {
    this.#send(ws, {
      t: 'notice',
      v: PROTOCOL_VERSION,
      seq: 0,
      level: 'error',
      message,
      serverTime: Date.now(),
    });
    this.#log.warn('farm.frame_rejected', { code, message });
  }

  #loadOrCreate(identity: Identity): SaveEnvelope {
    const rows = this.#sql
      .exec<{ payload: string }>('SELECT payload FROM save WHERE id = ?', SAVE_ID)
      .toArray();
    const row = rows[0];

    if (row) {
      try {
        const migrated = migrateSave(JSON.parse(row.payload));
        if (migrated.ok) return migrated.value;
        this.#log.error('farm.save_unreadable', { reason: migrated.error.message });
      } catch {
        this.#log.error('farm.save_corrupt', { playerId: identity.playerId });
      }
    }

    const fresh = createEmptySave(identity.playerId, Date.now());
    this.#persist(fresh);
    return fresh;
  }

  /**
   * Settle time-based progress.
   *
   * The rate table is empty until the garden content lands — the engine, the
   * cap and the checkpoint semantics are already the ones gameplay will use,
   * and they are unit tested in `@averoverse/game-core`.
   */
  #settle(save: SaveEnvelope): { save: SaveEnvelope; capped: boolean; elapsedMs: number } {
    const now = Date.now();
    const accrual = accrueRates({
      lastAt: save.lastAccruedAt,
      now,
      capMs: LIMITS.offlineCapMs,
      rates: {},
    });

    return {
      save: { ...save, lastAccruedAt: accrual.settledAt, updatedAt: now },
      capped: accrual.capped,
      elapsedMs: accrual.elapsedMs,
    };
  }

  #persist(save: SaveEnvelope): void {
    this.#sql.exec(
      `INSERT INTO save (id, payload, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
      SAVE_ID,
      JSON.stringify(save),
      save.updatedAt,
    );
  }

  #rememberIdentity(identity: Identity): void {
    this.#sql.exec(
      `INSERT INTO meta (key, value) VALUES ('identity', ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      JSON.stringify(identity),
    );
  }

  #readIdentity(): Identity | null {
    const rows = this.#sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE key = 'identity'")
      .toArray();
    const row = rows[0];
    if (!row) return null;

    try {
      const parsed = JSON.parse(row.value) as Partial<Identity>;
      if (!parsed.playerId || !parsed.handle) return null;
      return { playerId: parsed.playerId, handle: parsed.handle };
    } catch {
      return null;
    }
  }
}
