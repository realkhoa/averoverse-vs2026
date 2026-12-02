import type {
  GameSocketClientMessage,
  GameSocketServerEvent,
} from '../shared/types';
import { loadOrCreatePlayerGarden } from './garden';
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
 *        for Garden, Bistro Restaurant, World Clock, and Market across web and native game clients.
 */

const GAME_TICK_INTERVAL_MS = 2500;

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
      const [loaded, mutantLoaded] = await Promise.all([
        loadOrCreatePlayerGarden(this.env.DB, meta.ownerId, meta.username, meta.displayName),
        loadOrCreateMutantGarden(this.env.DB, meta.ownerId, meta.username, meta.displayName),
      ]);
      let syncedState = loaded.state;
      let market = await getMarketOverview(
        this.env.DB,
        loaded.world.cycle,
        loaded.crops,
        loaded.worldItems,
      );
      if (syncedState.restaurant?.autoRestockFromMarket) {
        const restockRes = await processKitchenAutoRestockWithMarket(
          this.env.DB,
          { ownerId: meta.ownerId, username: meta.username, displayName: meta.displayName },
          syncedState,
          loaded.world,
          loaded.crops,
          loaded.worldItems,
        );
        syncedState = restockRes.state;
        market = restockRes.overview;
      }

      const welcome: GameSocketServerEvent = {
        type: 'welcome',
        ownerId: meta.ownerId,
        actor: meta.actor,
        isAuthenticated: meta.isAuthenticated,
        serverTimeMs: Date.now(),
        world: loaded.world,
        state: syncedState,
        market,
        mutantState: mutantLoaded.state,
        mutantSeason: mutantLoaded.season,
        crops: loaded.crops,
        worldItems: loaded.worldItems,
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
      const loaded = await loadOrCreatePlayerGarden(
        this.env.DB,
        meta.ownerId,
        meta.username,
        meta.displayName,
      );
      let nextState = loaded.state;
      let market = await getMarketOverview(
        this.env.DB,
        loaded.world.cycle,
        loaded.crops,
        loaded.worldItems,
      );
      if (nextState.restaurant?.autoRestockFromMarket) {
        const restockRes = await processKitchenAutoRestockWithMarket(
          this.env.DB,
          { ownerId: meta.ownerId, username: meta.username, displayName: meta.displayName },
          nextState,
          loaded.world,
          loaded.crops,
          loaded.worldItems,
        );
        nextState = restockRes.state;
        market = restockRes.overview;
      }
      this.broadcast({
        type: 'state_sync',
        serverTimeMs: Date.now(),
        world: loaded.world,
        state: nextState,
        market,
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
        const [loaded, mutantLoaded] = await Promise.all([
          loadOrCreatePlayerGarden(this.env.DB, meta.ownerId, meta.username, meta.displayName),
          loadOrCreateMutantGarden(this.env.DB, meta.ownerId, meta.username, meta.displayName),
        ]);
        const market = await getMarketOverview(
          this.env.DB,
          loaded.world.cycle,
          loaded.crops,
          loaded.worldItems,
        );
        ws.send(
          JSON.stringify({
            type: 'state_sync',
            serverTimeMs: Date.now(),
            world: loaded.world,
            state: loaded.state,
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
        const res = await executeGardenAction(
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
        const res = await executeRestaurantAction(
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
            actionType: parsed.action.type,
            actionLog: res.actionLog,
            ...(res.actionMeta ? { actionMeta: res.actionMeta } : {}),
          } satisfies GameSocketServerEvent),
        );
        this.broadcast({
          type: 'state_sync',
          serverTimeMs: Date.now(),
          world: res.world,
          state: res.state,
          market: res.market,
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
    try {
      ws.close();
    } catch {
      // Already closed
    }
  }
}
