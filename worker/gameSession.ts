import type {
  GameSocketClientMessage,
  GameSocketServerEvent,
  GardenWorldInfo,
} from '../shared/types';
import type { CropSpec, GardenState } from '../src/garden/gardenEngine';
import type { WorldItemSpec } from '../src/garden/worldEngine';
import {
  getSharedWorldInfo,
  loadOrCreatePlayerGarden,
  savePlayerGarden,
  syncStateToWorldCycle,
} from './garden';
import { executeGardenAction } from './gardenActions';
import {
  executeUnifiedMarketTrade,
  getMarketOverview,
  processKitchenAutoRestockWithMarket,
} from './market';
import { executeRestaurantAction } from './restaurant';
import { executeMutantGardenAction, loadOrCreateMutantGarden } from './mutantGarden';

/**
 * @file worker/gameSession.ts
 * @brief Authoritative per-player Cloudflare Durable Object managing real-time WebSocket game sync
 *        with in-memory hot session state and periodic D1 checkpoint flushing.
 */

const GAME_TICK_INTERVAL_MS = 2500;
const HOT_WORLD_REFRESH_MS = 15_000;
const D1_DIRTY_FLUSH_INTERVAL_MS = 15_000;

const DURABLE_FLUSH_RESTAURANT_ACTIONS = new Set<string>([
  'buy_ingredient',
  'buy_asset',
  'sell_asset',
  'buy_surface',
  'buy_decor',
  'refresh_candidates',
  'hire_staff',
  'dismiss_staff',
  'train_staff',
  'promote_staff',
  'upgrade_facility',
  'expand_floor',
  'claim_quest',
  'transfer_from_garden',
  'save_layout',
  'commit_build',
]);

interface HotGardenSession {
  world: GardenWorldInfo;
  worldFetchedAtMs: number;
  state: GardenState;
  crops: Record<string, CropSpec>;
  worldItems: Record<string, WorldItemSpec>;
  dirty: boolean;
  lastPersistedAtMs: number;
}

interface GameSessionEnv {
  /** Cloudflare D1 database binding. */
  DB: D1Database;
}

interface StoredOwnerMeta {
  ownerId: string;
  username: string;
  displayName: string;
  actor: string;
  isAuthenticated: boolean;
}

/**
 * @brief Per-player Durable Object streaming live authoritative Garden & Bistro state over WebSocket.
 */
export class GameSessionDO {
  private readonly state: DurableObjectState;
  private readonly env: GameSessionEnv;
  private ownerMeta: StoredOwnerMeta | null = null;
  private lastAlarmMarketCycle: number | null = null;
  private alarmTickCount = 0;
  private hotGarden: HotGardenSession | null = null;

  /**
   * @brief Constructs a GameSessionDO instance bound to Durable Object state and Worker env.
   * @param state DurableObjectState provided by the Workers runtime.
   * @param env Environment bindings containing D1 database.
   */
  constructor(state: DurableObjectState, env: GameSessionEnv) {
    this.state = state;
    this.env = env;
  }

  /**
   * @brief Loads persisted player identity metadata for alarm ticks after hibernation.
   * @return StoredOwnerMeta or null if not yet initialized.
   */
  private async getOwnerMeta(): Promise<StoredOwnerMeta | null> {
    if (this.ownerMeta) return this.ownerMeta;
    const stored = await this.state.storage.get<StoredOwnerMeta>('ownerMeta');
    if (stored) {
      this.ownerMeta = stored;
    }
    return this.ownerMeta;
  }

  private async flushHotGarden(meta: StoredOwnerMeta): Promise<void> {
    if (!this.hotGarden || !this.hotGarden.dirty) return;
    const world = await savePlayerGarden(
      this.env.DB,
      meta.ownerId,
      meta.username,
      meta.displayName,
      this.hotGarden.state,
      this.hotGarden.world,
    );
    this.hotGarden.world = world;
    this.hotGarden.worldFetchedAtMs = Date.now();
    this.hotGarden.dirty = false;
    this.hotGarden.lastPersistedAtMs = Date.now();
  }

  private async getHotGarden(
    meta: StoredOwnerMeta,
    forceReloadFromDb = false,
  ): Promise<HotGardenSession> {
    const now = Date.now();
    if (!this.hotGarden || forceReloadFromDb) {
      if (this.hotGarden?.dirty) {
        await this.flushHotGarden(meta);
      }
      const loaded = await loadOrCreatePlayerGarden(
        this.env.DB,
        meta.ownerId,
        meta.username,
        meta.displayName,
        false,
        false,
      );
      this.hotGarden = {
        world: loaded.world,
        worldFetchedAtMs: now,
        state: loaded.state,
        crops: loaded.crops,
        worldItems: loaded.worldItems,
        dirty: false,
        lastPersistedAtMs: now,
      };
      return this.hotGarden;
    }

    const elapsedSinceWorldMs = Math.max(0, now - this.hotGarden.worldFetchedAtMs);
    const estRemainingMs = this.hotGarden.world.remainingMs - elapsedSinceWorldMs;
    if (estRemainingMs <= 0 || elapsedSinceWorldMs >= HOT_WORLD_REFRESH_MS) {
      this.hotGarden.world = await getSharedWorldInfo(this.env.DB);
      this.hotGarden.worldFetchedAtMs = now;
    } else {
      this.hotGarden.world = {
        ...this.hotGarden.world,
        remainingMs: estRemainingMs,
      };
      this.hotGarden.worldFetchedAtMs = now;
    }

    const synced = syncStateToWorldCycle(
      this.hotGarden.state,
      this.hotGarden.world.cycle,
      this.hotGarden.crops,
      this.hotGarden.world.remainingMs,
    );
    if (synced.changed) {
      this.hotGarden.state = synced.state;
      this.hotGarden.dirty = true;
    }

    return this.hotGarden;
  }

  /**
   * @brief Broadcasts a GameSocketServerEvent frame to every connected socket for this player.
   * @param event Outbound WebSocket event payload.
   */
  private broadcast(event: GameSocketServerEvent): void {
    const payload = JSON.stringify(event);
    for (const ws of this.state.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        // Ignore already closed sockets
      }
    }
  }

  /**
   * @brief Schedules the next periodic server tick alarm when at least one client socket is active.
   */
  private async scheduleTickIfConnected(): Promise<void> {
    if (this.state.getWebSockets().length === 0) return;
    const existing = await this.state.storage.getAlarm();
    if (!existing || existing <= Date.now()) {
      await this.state.storage.setAlarm(Date.now() + GAME_TICK_INTERVAL_MS);
    }
  }

  /**
   * @brief Handles WebSocket upgrades (/api/game/ws) and internal HTTP broadcast pushes.
   * @param request Incoming Fetch API request forwarded from worker/index.ts.
   * @return HTTP 101 Switching Protocols response or 200 JSON ack.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/internal/broadcast' && request.method === 'POST') {
      if (this.state.getWebSockets().length === 0) {
        return Response.json({ ok: true, listeners: 0 });
      }
      try {
        const body = (await request.json()) as {
          type?: 'state_sync' | 'mutant_sync';
          world?: Extract<GameSocketServerEvent, { type: 'state_sync' }>['world'];
          state?: unknown;
          market?: unknown;
          mutantState?: unknown;
          mutantSeason?: unknown;
          reason?: string;
        };
        if (body.type === 'mutant_sync' && body.mutantState !== undefined) {
          this.broadcast({
            type: 'mutant_sync',
            serverTimeMs: Date.now(),
            state: body.mutantState,
            season: body.mutantSeason,
            reason: body.reason ?? 'http_mutation',
          });
        } else if (body.world && body.state !== undefined) {
          if (this.hotGarden) {
            this.hotGarden.world = body.world as GardenWorldInfo;
            this.hotGarden.worldFetchedAtMs = Date.now();
            this.hotGarden.state = body.state as GardenState;
            this.hotGarden.dirty = false;
            this.hotGarden.lastPersistedAtMs = Date.now();
          }
          this.broadcast({
            type: 'state_sync',
            serverTimeMs: Date.now(),
            world: body.world as Extract<GameSocketServerEvent, { type: 'state_sync' }>['world'],
            state: body.state,
            market: body.market,
            reason: body.reason ?? 'http_mutation',
          });
        }
      } catch {
        // Ignore malformed internal notify payloads
      }
      return Response.json({ ok: true, listeners: this.state.getWebSockets().length });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const ownerId = request.headers.get('X-Game-OwnerId') || 'guest-default';
    const username = request.headers.get('X-Game-Username') || ownerId;
    const displayName = request.headers.get('X-Game-DisplayName') || username;
    const isAuthenticated = request.headers.get('X-Game-Auth') === '1';
    const actor = isAuthenticated ? `@${username}` : username;

    const meta: StoredOwnerMeta = {
      ownerId,
      username,
      displayName,
      actor,
      isAuthenticated,
    };
    this.ownerMeta = meta;
    await this.state.storage.put('ownerMeta', meta);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.state.acceptWebSocket(server, [ownerId]);
    server.serializeAttachment(meta);

    try {
      const [hot, mutantLoaded] = await Promise.all([
        this.getHotGarden(meta, true),
        loadOrCreateMutantGarden(this.env.DB, meta.ownerId, meta.username, meta.displayName),
      ]);
      let syncedState = hot.state;
      let market = await getMarketOverview(
        this.env.DB,
        hot.world.cycle,
        hot.crops,
        hot.worldItems,
      );
      if (syncedState.restaurant?.autoRestockFromMarket) {
        const restockRes = await processKitchenAutoRestockWithMarket(
          this.env.DB,
          { ownerId: meta.ownerId, username: meta.username, displayName: meta.displayName },
          syncedState,
          hot.world,
          hot.crops,
          hot.worldItems,
        );
        syncedState = restockRes.state;
        hot.state = syncedState;
        market = restockRes.overview;
      }

      const welcome: GameSocketServerEvent = {
        type: 'welcome',
        ownerId: meta.ownerId,
        actor: meta.actor,
        isAuthenticated: meta.isAuthenticated,
        serverTimeMs: Date.now(),
        world: hot.world,
        state: syncedState,
        market,
        mutantState: mutantLoaded.state,
        mutantSeason: mutantLoaded.season,
        crops: hot.crops,
        worldItems: hot.worldItems,
      };
      server.send(JSON.stringify(welcome));
    } catch (err) {
      server.send(
        JSON.stringify({
          type: 'error',
          error: err instanceof Error ? err.message : 'Failed to hydrate game session.',
        } satisfies GameSocketServerEvent),
      );
    }

    await this.scheduleTickIfConnected();
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * @brief Periodic Durable Object alarm driving authoritative server Restaurant ticks and pushing live state_sync frames.
   */
  async alarm(): Promise<void> {
    if (this.state.getWebSockets().length === 0) return;

    const meta = await this.getOwnerMeta();
    if (!meta) return;

    try {
      const hot = await this.getHotGarden(meta);
      let nextState = hot.state;
      const cycleChanged = this.lastAlarmMarketCycle !== hot.world.cycle;
      const needMarketRefresh =
        cycleChanged ||
        this.alarmTickCount % 6 === 0 ||
        Boolean(nextState.restaurant?.autoRestockFromMarket);
      this.alarmTickCount += 1;

      let market: unknown;
      if (needMarketRefresh) {
        market = await getMarketOverview(
          this.env.DB,
          hot.world.cycle,
          hot.crops,
          hot.worldItems,
        );
        this.lastAlarmMarketCycle = hot.world.cycle;
      }
      if (nextState.restaurant?.autoRestockFromMarket) {
        const restockRes = await processKitchenAutoRestockWithMarket(
          this.env.DB,
          { ownerId: meta.ownerId, username: meta.username, displayName: meta.displayName },
          nextState,
          hot.world,
          hot.crops,
          hot.worldItems,
        );
        nextState = restockRes.state;
        hot.state = nextState;
        if (restockRes.boughtCount > 0) {
          hot.dirty = false;
          hot.lastPersistedAtMs = Date.now();
        }
        market = restockRes.overview;
      }
      if (
        hot.dirty &&
        (cycleChanged || Date.now() - hot.lastPersistedAtMs >= D1_DIRTY_FLUSH_INTERVAL_MS)
      ) {
        await this.flushHotGarden(meta);
      }
      this.broadcast({
        type: 'state_sync',
        serverTimeMs: Date.now(),
        world: hot.world,
        state: nextState,
        ...(market !== undefined ? { market } : {}),
        reason: 'server_tick',
      });
    } catch {
      // Ignore transient D1 tick errors; next alarm retries cleanly
    }

    if (this.state.getWebSockets().length > 0) {
      await this.state.storage.setAlarm(Date.now() + GAME_TICK_INTERVAL_MS);
    }
  }

  /**
   * @brief Processes inbound WebSocket commands (garden_action, restaurant_action, market_trade, ping, request_sync).
   * @param ws Source client WebSocket.
   * @param raw Raw JSON text frame.
   */
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string') return;
    let parsed: GameSocketClientMessage;
    try {
      parsed = JSON.parse(raw) as GameSocketClientMessage;
    } catch {
      ws.send(JSON.stringify({ type: 'error', error: 'Invalid JSON frame.' } satisfies GameSocketServerEvent));
      return;
    }

    const meta =
      (ws.deserializeAttachment() as StoredOwnerMeta | null) ?? (await this.getOwnerMeta());
    if (!meta) {
      ws.send(JSON.stringify({ type: 'error', error: 'Unbound game session.' } satisfies GameSocketServerEvent));
      return;
    }

    if (parsed.type === 'ping') {
      ws.send(
        JSON.stringify({
          type: 'pong',
          clientTimeMs: parsed.clientTimeMs,
          serverTimeMs: Date.now(),
        } satisfies GameSocketServerEvent),
      );
      return;
    }

    const requestId = (parsed as { requestId?: string }).requestId;
    try {
      if (parsed.type === 'request_sync') {
        const [hot, mutantLoaded] = await Promise.all([
          this.getHotGarden(meta, true),
          loadOrCreateMutantGarden(this.env.DB, meta.ownerId, meta.username, meta.displayName),
        ]);
        const market = await getMarketOverview(
          this.env.DB,
          hot.world.cycle,
          hot.crops,
          hot.worldItems,
        );
        ws.send(
          JSON.stringify({
            type: 'state_sync',
            serverTimeMs: Date.now(),
            world: hot.world,
            state: hot.state,
            market,
            reason: 'manual_sync',
          } satisfies GameSocketServerEvent),
        );
        ws.send(
          JSON.stringify({
            type: 'mutant_sync',
            serverTimeMs: Date.now(),
            state: mutantLoaded.state,
            season: mutantLoaded.season,
            reason: 'manual_sync',
          } satisfies GameSocketServerEvent),
        );
        return;
      }

      if (parsed.type === 'garden_action') {
        if (!parsed.action?.type) {
          ws.send(
            JSON.stringify({
              type: 'error',
              requestId,
              error: 'Missing garden action type.',
            } satisfies GameSocketServerEvent),
          );
          return;
        }
        if (this.hotGarden?.dirty) {
          await this.flushHotGarden(meta);
        }
        const res = await executeGardenAction(
          this.env.DB,
          meta.ownerId,
          meta.username,
          meta.displayName,
          parsed.action,
        );
        if (this.hotGarden) {
          this.hotGarden.world = res.world;
          this.hotGarden.worldFetchedAtMs = Date.now();
          this.hotGarden.state = res.state;
          this.hotGarden.dirty = false;
          this.hotGarden.lastPersistedAtMs = Date.now();
        }
        ws.send(
          JSON.stringify({
            type: 'action_result',
            requestId,
            ok: res.ok,
            actionType: parsed.action.type,
            actionLog: res.actionLog,
          } satisfies GameSocketServerEvent),
        );
        this.broadcast({
          type: 'state_sync',
          serverTimeMs: Date.now(),
          world: res.world,
          state: res.state,
          market: res.market,
          reason: `garden:${parsed.action.type}`,
        });
        return;
      }

      if (parsed.type === 'restaurant_action') {
        if (!parsed.action?.type) {
          ws.send(
            JSON.stringify({
              type: 'error',
              requestId,
              error: 'Missing restaurant action type.',
            } satisfies GameSocketServerEvent),
          );
          return;
        }
        const isDurable = DURABLE_FLUSH_RESTAURANT_ACTIONS.has(parsed.action.type);
        const hot = await this.getHotGarden(meta);
        if (parsed.action.type === 'buy_ingredient' && hot.dirty) {
          await this.flushHotGarden(meta);
        }
        const res = await executeRestaurantAction(
          this.env.DB,
          meta.ownerId,
          meta.username,
          meta.displayName,
          parsed.action,
          {
            preloaded: {
              world: hot.world,
              state: hot.state,
              crops: hot.crops,
              worldItems: hot.worldItems,
            },
            skipPersist: !isDurable,
          },
        );
        const didPersist = isDurable && !(parsed.action.type === 'commit_build' && !res.ok);
        hot.world = res.world;
        hot.worldFetchedAtMs = Date.now();
        hot.state = res.state;
        if (didPersist || res.market !== undefined) {
          hot.dirty = false;
          hot.lastPersistedAtMs = Date.now();
        } else if (res.ok) {
          hot.dirty = true;
        }
        ws.send(
          JSON.stringify({
            type: 'action_result',
            requestId,
            ok: res.ok,
            actionType: parsed.action.type,
            actionLog: res.actionLog,
            ...(res.actionMeta ? { actionMeta: res.actionMeta } : {}),
            ...(isDurable
              ? {
                  world: res.world,
                  state: res.state,
                  ...(res.market !== undefined ? { market: res.market } : {}),
                }
              : {}),
          } satisfies GameSocketServerEvent),
        );
        this.broadcast({
          type: 'state_sync',
          serverTimeMs: Date.now(),
          world: res.world,
          state: res.state,
          ...(res.market !== undefined ? { market: res.market } : {}),
          reason: `restaurant:${parsed.action.type}`,
        });
        return;
      }

      if (parsed.type === 'market_trade') {
        if (parsed.side !== 'buy' || !Array.isArray(parsed.items) || parsed.items.length === 0) {
          ws.send(
            JSON.stringify({
              type: 'action_result',
              requestId,
              ok: false,
              actionType: `market_${String(parsed.side ?? 'unknown')}`,
              actionLog: 'Direct Market sell is disabled; sell produce via garden_action sell_shipping_bin.',
              error: 'Direct Market sell is disabled or items are empty.',
            } satisfies GameSocketServerEvent),
          );
          return;
        }
        if (this.hotGarden?.dirty) {
          await this.flushHotGarden(meta);
        }
        const res = await executeUnifiedMarketTrade(
          this.env.DB,
          'buy',
          parsed.items,
          {
            ownerId: meta.ownerId,
            username: meta.username,
            displayName: meta.displayName,
          },
        );
        const ok = (res.boughtCount ?? 0) > 0;
        if (this.hotGarden && res.state) {
          this.hotGarden.world = res.world;
          this.hotGarden.worldFetchedAtMs = Date.now();
          this.hotGarden.state = res.state;
          this.hotGarden.dirty = false;
          this.hotGarden.lastPersistedAtMs = Date.now();
        }
        ws.send(
          JSON.stringify({
            type: 'action_result',
            requestId,
            ok,
            actionType: 'market_buy',
            actionLog: ok
              ? `Market buy (${parsed.items.length} line(s))`
              : 'Market buy rejected (insufficient balance, capacity, or invalid item).',
          } satisfies GameSocketServerEvent),
        );
        if (res.state) {
          this.broadcast({
            type: 'state_sync',
            serverTimeMs: Date.now(),
            world: res.world,
            state: res.state,
            market: res.overview,
            reason: 'market:buy',
          });
        }
        return;
      }

      if (parsed.type === 'mutant_action') {
        if (!parsed.action?.kind) {
          ws.send(
            JSON.stringify({
              type: 'error',
              requestId,
              error: 'Missing mutant garden action kind.',
            } satisfies GameSocketServerEvent),
          );
          return;
        }
        const res = await executeMutantGardenAction(
          this.env.DB,
          meta.ownerId,
          meta.username,
          meta.displayName,
          parsed.action,
        );
        ws.send(
          JSON.stringify({
            type: 'action_result',
            requestId,
            ok: res.ok,
            actionType: parsed.action.kind,
            actionLog: res.actionLog,
            error: res.error,
          } satisfies GameSocketServerEvent),
        );
        if (res.ok) {
          this.broadcast({
            type: 'mutant_sync',
            serverTimeMs: Date.now(),
            state: res.state,
            season: res.season,
            reason: `mutant:${parsed.action.kind}`,
          });
        }
        return;
      }

      ws.send(JSON.stringify({ type: 'error', requestId, error: 'Unknown command type.' } satisfies GameSocketServerEvent));
    } catch (err) {
      ws.send(
        JSON.stringify({
          type: 'error',
          requestId,
          error: err instanceof Error ? err.message : 'WebSocket command failed.',
        } satisfies GameSocketServerEvent),
      );
    }
  }

  /**
   * @brief Cleans up closed client sockets cleanly.
   * @param ws Closing client WebSocket.
   */
  async webSocketClose(ws: WebSocket): Promise<void> {
    if (this.hotGarden?.dirty) {
      try {
        const meta =
          (ws.deserializeAttachment() as StoredOwnerMeta | null) ?? (await this.getOwnerMeta());
        if (meta) {
          await this.flushHotGarden(meta);
        }
      } catch {
        // Best-effort flush on socket close
      }
    }
    try {
      ws.close();
    } catch {
      // Already closed
    }
  }
}
