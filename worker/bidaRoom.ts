/**
 * @file worker/bidaRoom.ts
 * @brief Cloudflare Durable Object managing collaborative & PvP 1v1 ASCII Billiards rooms (8-Ball Pool & Carom Libre).
 * @details Synchronizes live `P1` (near-ball anchor), `P2`, cast alignment line `P2 -> P1`, hold power (`1..100`),
 *          and executes deterministic shot physics server-side to prevent desync or tampering across clients.
 */

import type {
  BidaAimDraft,
  BidaClientMessage,
  BidaCollabMode,
  BidaGameMode,
  BidaMatchState,
  BidaRoomParticipant,
  BidaRoomSnapshot,
  BidaSeatPlayer,
  BidaServerEvent,
  BidaShotInput,
} from '../shared/bidaTypes';
import { clampPointNearCueBall } from '../src/bida/bidaPhysics';
import {
  applyPlaceCueBall,
  applyShotToMatch,
  createInitialBidaMatch,
} from '../src/bida/bidaRules';

const MAX_ROOM_CHAT = 40;

interface SocketAttachment {
  readonly clientId: string;
  readonly ownerId: string;
  readonly username: string;
  readonly displayName: string;
  readonly isAuthenticated: boolean;
  role: BidaRoomParticipant['role'];
}

interface PersistedBidaRoomState {
  roomId: string;
  match: BidaMatchState;
  seat1: BidaSeatPlayer | null;
  seat2: BidaSeatPlayer | null;
  chatMessages: Array<{
    id: string;
    sender: string;
    text: string;
    timestamp: string;
  }>;
}

const EMPTY_AIM_DRAFT: BidaAimDraft = {
  p1: null,
  p2: null,
  power: 0,
  charging: false,
};

/**
 * @brief Durable Object host for real-time Co-op and PvP ASCII Billiards rooms.
 */
export class BidaRoomDO {
  private readonly state: DurableObjectState;
  private roomState: PersistedBidaRoomState | null = null;
  private aimDraft: BidaAimDraft = { ...EMPTY_AIM_DRAFT };

  /**
   * @brief Constructs a BidaRoomDO bound to Cloudflare Durable Object storage.
   * @param state DurableObjectState instance.
   */
  constructor(state: DurableObjectState) {
    this.state = state;
  }

  /**
   * @brief Hydrates or initializes the persisted room state cleanly once per DO activation.
   * @param roomId Room code slug.
   * @param defaultMode Initial rule variant if creating a fresh room.
   * @param defaultCollab Initial collab mode (`coop` or `pvp`) if creating a fresh room.
   * @return Hydrated {@link PersistedBidaRoomState}.
   */
  private async ensureRoomLoaded(
    roomId: string,
    defaultMode: BidaGameMode = 'pool',
    defaultCollab: BidaCollabMode = 'coop',
  ): Promise<PersistedBidaRoomState> {
    if (this.roomState) return this.roomState;
    const stored = await this.state.storage.get<PersistedBidaRoomState>('room_state');
    if (stored && stored.match) {
      this.roomState = stored;
      return stored;
    }
    const fresh: PersistedBidaRoomState = {
      roomId,
      match: createInitialBidaMatch(defaultMode, defaultCollab),
      seat1: null,
      seat2: null,
      chatMessages: [],
    };
    this.roomState = fresh;
    await this.state.storage.put('room_state', fresh);
    return fresh;
  }

  /**
   * @brief Persists room state to Durable Object storage.
   */
  private async persist(): Promise<void> {
    if (this.roomState) {
      await this.state.storage.put('room_state', this.roomState);
    }
  }

  /**
   * @brief Lists all currently connected WebSocket participants with their live room roles.
   * @return Array of {@link BidaRoomParticipant} records.
   */
  private getParticipants(): BidaRoomParticipant[] {
    const out: BidaRoomParticipant[] = [];
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att) continue;
      out.push({
        clientId: att.clientId,
        role: att.role,
        username: att.username,
        displayName: att.displayName,
      });
    }
    return out;
  }

  /**
   * @brief Builds an immutable {@link BidaRoomSnapshot} ready for client synchronization.
   * @return Current room snapshot.
   */
  private buildSnapshot(): BidaRoomSnapshot {
    const rs = this.roomState!;
    return {
      roomId: rs.roomId,
      match: rs.match,
      aimDraft: this.aimDraft,
      seat1: rs.seat1,
      seat2: rs.seat2,
      participants: this.getParticipants(),
      chatMessages: rs.chatMessages,
    };
  }

  /**
   * @brief Broadcasts a {@link BidaServerEvent} to all connected clients (or excluding one sender).
   * @param event Serialized server event payload.
   * @param excludeClientId Optional clientId to omit (used for aim echo reduction).
   */
  private broadcast(event: BidaServerEvent, excludeClientId?: string): void {
    const raw = JSON.stringify(event);
    for (const ws of this.state.getWebSockets()) {
      try {
        if (excludeClientId) {
          const att = ws.deserializeAttachment() as SocketAttachment | null;
          if (att?.clientId === excludeClientId) continue;
        }
        ws.send(raw);
      } catch {
        // Ignore sockets closing concurrently
      }
    }
  }

  /**
   * @brief Pushes per-socket `bida_room_sync` payloads carrying each receiver's active role.
   */
  private broadcastSyncAll(): void {
    const room = this.buildSnapshot();
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      const role = att?.role ?? 'spectator';
      try {
        ws.send(JSON.stringify({ type: 'bida_room_sync', room, clientRole: role } satisfies BidaServerEvent));
      } catch {
        // Ignore disconnected socket
      }
    }
  }

  /**
   * @brief Evaluates whether a connected participant is permitted to aim or take the current shot.
   * @param att Socket attachment metadata.
   * @return True when permitted.
   */
  private canControlTable(att: SocketAttachment): boolean {
    const match = this.roomState?.match;
    if (!match || att.role === 'spectator') return false;
    if (match.collabMode === 'coop' || match.collabMode === 'solo') {
      return true;
    }
    if (match.activeSeat === 1 && att.role === 'seat1') return true;
    if (match.activeSeat === 2 && att.role === 'seat2') return true;
    return false;
  }

  /**
   * @brief Handles WebSocket upgrades (`GET /api/bida/ws`) and HTTP snapshot reads (`GET /snapshot`).
   * @param request Incoming Fetch request forwarded by `worker/index.ts`.
   * @return HTTP 101 WebSocket response or 200 JSON room snapshot.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const roomId = (url.searchParams.get('room') ?? 'LOBBY').trim().toUpperCase() || 'LOBBY';
    const rawMode = url.searchParams.get('mode');
    const mode: BidaGameMode = rawMode === 'libre' ? 'libre' : 'pool';
    const rawCollab = url.searchParams.get('collab');
    const collab: BidaCollabMode = rawCollab === 'pvp' ? 'pvp' : 'coop';

    const rs = await this.ensureRoomLoaded(roomId, mode, collab);

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json({ room: this.buildSnapshot() });
    }

    const clientId = crypto.randomUUID();
    const ownerId = request.headers.get('X-Bida-OwnerId') || clientId;
    const username = request.headers.get('X-Bida-Username') || `guest_${clientId.slice(0, 4)}`;
    const displayName = request.headers.get('X-Bida-DisplayName') || username;
    const isAuthenticated = request.headers.get('X-Bida-Auth') === '1';

    let assignedRole: BidaRoomParticipant['role'] = 'spectator';
    if (rs.match.collabMode === 'coop') {
      assignedRole = 'coop';
      if (!rs.seat1) {
        rs.seat1 = { seat: 1, ownerId, username, displayName, isAuthenticated };
      } else if (!rs.seat2 && rs.seat1.ownerId !== ownerId) {
        rs.seat2 = { seat: 2, ownerId, username, displayName, isAuthenticated };
      }
    } else {
      if (!rs.seat1 || rs.seat1.ownerId === ownerId) {
        rs.seat1 = { seat: 1, ownerId, username, displayName, isAuthenticated };
        assignedRole = 'seat1';
      } else if (!rs.seat2 || rs.seat2.ownerId === ownerId) {
        rs.seat2 = { seat: 2, ownerId, username, displayName, isAuthenticated };
        assignedRole = 'seat2';
      }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const att: SocketAttachment = {
      clientId,
      ownerId,
      username,
      displayName,
      isAuthenticated,
      role: assignedRole,
    };

    this.state.acceptWebSocket(server, [roomId]);
    server.serializeAttachment(att);

    await this.persist();
    this.broadcastSyncAll();

    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * @brief Processes incoming client actions (`bida_aim_preview`, `bida_place_cue`, `bida_shoot`, `bida_join_seat`, `bida_reset`, `bida_chat`).
   * @param ws Source WebSocket connection.
   * @param message Raw WebSocket frame data.
   */
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    await this.ensureRoomLoaded('LOBBY');
    const rs = this.roomState!;

    let parsed: BidaClientMessage;
    try {
      parsed = JSON.parse(message) as BidaClientMessage;
    } catch {
      ws.send(JSON.stringify({ type: 'bida_error', error: 'Invalid JSON frame.' } satisfies BidaServerEvent));
      return;
    }

    if (parsed.type === 'bida_aim_preview') {
      if (!this.canControlTable(att)) return;
      this.aimDraft = {
        p1: parsed.aim.p1,
        p2: parsed.aim.p2,
        power: Math.max(0, Math.min(100, Math.round(parsed.aim.power || 0))),
        charging: Boolean(parsed.aim.charging),
        actorLabel: att.displayName,
      };
      this.broadcast({ type: 'bida_aim_broadcast', aim: this.aimDraft }, att.clientId);
      return;
    }

    if (parsed.type === 'bida_place_cue') {
      if (!this.canControlTable(att)) {
        ws.send(JSON.stringify({ type: 'bida_error', error: 'Not your turn to place cue ball.' } satisfies BidaServerEvent));
        return;
      }
      rs.match = applyPlaceCueBall(rs.match, parsed.x, parsed.y);
      this.aimDraft = { ...EMPTY_AIM_DRAFT };
      await this.persist();
      this.broadcastSyncAll();
      return;
    }

    if (parsed.type === 'bida_shoot') {
      if (!this.canControlTable(att)) {
        ws.send(JSON.stringify({ type: 'bida_error', error: 'Not your turn to strike.' } satisfies BidaServerEvent));
        return;
      }
      try {
        const activeCue = rs.match.balls.find(
          (b) => b.id === rs.match.activeCueBallId && !b.potted,
        );
        if (!activeCue) {
          throw new Error('Active cue ball is missing.');
        }
        const rawP2X = Number(parsed.shot.p2?.x);
        const rawP2Y = Number(parsed.shot.p2?.y);
        if (!Number.isFinite(rawP2X) || !Number.isFinite(rawP2Y)) {
          throw new Error('Invalid P2 aim coordinates.');
        }
        const safeShot: BidaShotInput = {
          cueBallId: rs.match.activeCueBallId,
          p1: clampPointNearCueBall(parsed.shot.p1, activeCue),
          p2: {
            x: Math.max(-1000, Math.min(1000, rawP2X)),
            y: Math.max(-1000, Math.min(1000, rawP2Y)),
          },
          power: Math.max(1, Math.min(100, Math.round(parsed.shot.power))),
        };
        const { outcome, nextMatch } = applyShotToMatch(rs.match, safeShot);
        rs.match = nextMatch;
        this.aimDraft = { ...EMPTY_AIM_DRAFT };
        await this.persist();
        this.broadcast({
          type: 'bida_shot_result',
          shot: safeShot,
          frames: outcome.frames,
          room: this.buildSnapshot(),
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Shot execution failed.';
        ws.send(JSON.stringify({ type: 'bida_error', error: errMsg } satisfies BidaServerEvent));
      }
      return;
    }

    if (parsed.type === 'bida_join_seat') {
      const seatInfo: BidaSeatPlayer = {
        seat: parsed.seat === 2 ? 2 : 1,
        ownerId: att.ownerId,
        username: att.username,
        displayName: att.displayName,
        isAuthenticated: att.isAuthenticated,
      };
      if (parsed.seat === 'spectator') {
        if (rs.seat1?.ownerId === att.ownerId) rs.seat1 = null;
        if (rs.seat2?.ownerId === att.ownerId) rs.seat2 = null;
        att.role = 'spectator';
      } else if (parsed.seat === 'coop') {
        if (rs.match.collabMode !== 'pvp') {
          att.role = 'coop';
        }
      } else if (parsed.seat === 1) {
        if (!rs.seat1 || rs.seat1.ownerId === att.ownerId) {
          if (rs.seat2?.ownerId === att.ownerId) rs.seat2 = null;
          rs.seat1 = { ...seatInfo, seat: 1 };
          att.role = rs.match.collabMode === 'pvp' ? 'seat1' : 'coop';
        }
      } else if (parsed.seat === 2) {
        if (!rs.seat2 || rs.seat2.ownerId === att.ownerId) {
          if (rs.seat1?.ownerId === att.ownerId) rs.seat1 = null;
          rs.seat2 = { ...seatInfo, seat: 2 };
          att.role = rs.match.collabMode === 'pvp' ? 'seat2' : 'coop';
        }
      }
      ws.serializeAttachment(att);
      await this.persist();
      this.broadcastSyncAll();
      return;
    }

    if (parsed.type === 'bida_reset') {
      if (att.role === 'spectator' && (rs.seat1 || rs.seat2)) {
        ws.send(JSON.stringify({ type: 'bida_error', error: 'Spectators cannot reset an occupied table.' } satisfies BidaServerEvent));
        return;
      }
      const nextCollab: BidaCollabMode = parsed.collabMode === 'pvp' ? 'pvp' : 'coop';
      rs.match = createInitialBidaMatch(parsed.mode, nextCollab, parsed.libreTargetScore ?? rs.match.libreTargetScore);
      this.aimDraft = { ...EMPTY_AIM_DRAFT };

      // Reconcile participant roles after switching between Co-op and PvP
      for (const sock of this.state.getWebSockets()) {
        const sAtt = sock.deserializeAttachment() as SocketAttachment | null;
        if (!sAtt) continue;
        if (sAtt.role === 'spectator') continue;
        if (nextCollab === 'coop') {
          sAtt.role = 'coop';
        } else if (rs.seat1?.ownerId === sAtt.ownerId) {
          sAtt.role = 'seat1';
        } else if (rs.seat2?.ownerId === sAtt.ownerId) {
          sAtt.role = 'seat2';
        } else {
          sAtt.role = 'spectator';
        }
        sock.serializeAttachment(sAtt);
      }

      await this.persist();
      this.broadcastSyncAll();
      return;
    }

    if (parsed.type === 'bida_chat') {
      const clean = parsed.text.trim().slice(0, 240);
      if (!clean) return;
      const msg = {
        id: crypto.randomUUID(),
        sender: att.displayName,
        text: clean,
        timestamp: new Date().toISOString(),
      };
      rs.chatMessages = [...rs.chatMessages.slice(-(MAX_ROOM_CHAT - 1)), msg];
      await this.persist();
      this.broadcast({ type: 'bida_chat_msg', message: msg });
    }
  }

  /**
   * @brief Cleans up vacated seats if a player disconnects cleanly.
   * @param ws Closing WebSocket instance.
   */
  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (att && this.roomState) {
      let remainingWithSameOwner = false;
      for (const sock of this.state.getWebSockets()) {
        if (sock === ws) continue;
        const other = sock.deserializeAttachment() as SocketAttachment | null;
        if (other?.ownerId === att.ownerId) {
          remainingWithSameOwner = true;
          break;
        }
      }
      if (!remainingWithSameOwner) {
        if (this.roomState.seat1?.ownerId === att.ownerId) this.roomState.seat1 = null;
        if (this.roomState.seat2?.ownerId === att.ownerId) this.roomState.seat2 = null;
        await this.persist();
      }
    }
    this.broadcastSyncAll();
  }

  /**
   * @brief Handles WebSocket error transitions identically to close events.
   * @param ws Errored WebSocket connection.
   */
  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
