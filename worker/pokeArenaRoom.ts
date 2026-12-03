/**
 * @file worker/pokeArenaRoom.ts
 * @brief Durable Object room handler managing fair PokeArena Draft, Blind Preset, Bo1/Bo3, and Simultaneous Turn battles.
 */

import type {
  PokeArenaBattleState,
  PokeArenaClientMessage,
  PokeArenaDraftState,
  PokeArenaRoomParticipant,
  PokeArenaRoomPhase,
  PokeArenaRoomSnapshot,
  PokeArenaRuleConfig,
  PokeArenaSeatSummary,
  PokeArenaServerEvent,
  PokeArenaSlotConfig,
} from '../shared/pokeArenaTypes';
import {
  createArenaBattleState,
  maskBattleForViewer,
  submitArenaBattleAction,
} from '../src/pokemon/pokeArenaBattleEngine';
import {
  buildDraftSequence,
  DEFAULT_POKEARENA_RULES,
  sanitizeEvSpread,
  sanitizeIvSpread,
  sanitizeRuleConfig,
  validateArenaTeam,
  validateSingleDraftPick,
} from '../src/pokemon/pokeArenaTiers';

const STORAGE_KEY = 'pokearena_room';
const MAX_ROOM_CHAT = 40;

interface SocketAttachment {
  readonly kind: 'pokearena';
  readonly clientId: string;
  readonly ownerId: string;
  readonly displayName: string;
  role: 'seat1' | 'seat2' | 'spectator';
}

interface PersistedPokeArenaRoom {
  roomId: string;
  phase: PokeArenaRoomPhase;
  gameNumber: number;
  firstPickSeat: 1 | 2;
  rules: PokeArenaRuleConfig;
  seat1: PokeArenaSeatSummary | null;
  seat2: PokeArenaSeatSummary | null;
  seat1Slots: PokeArenaSlotConfig[];
  seat2Slots: PokeArenaSlotConfig[];
  draft: PokeArenaDraftState | null;
  battle: PokeArenaBattleState | null;
  deadlineMs: number | null;
  chatMessages: Array<{
    id: string;
    sender: string;
    text: string;
    timestamp: string;
  }>;
  lastEvent: string;
}

/**
 * @brief Encapsulates stateful room lifecycle, Draft arbitration, and Simultaneous Battle execution inside `PokemonArenaDO`.
 */
export class PokeArenaRoomHandler {
  private readonly state: DurableObjectState;
  private room: PersistedPokeArenaRoom | null = null;

  /**
   * @brief Constructs a handler bound to the parent Durable Object's storage and sockets.
   * @param state Parent `DurableObjectState`.
   */
  constructor(state: DurableObjectState) {
    this.state = state;
  }

  /**
   * @brief Checks whether this Durable Object instance stores an active PokeArena room.
   * @return True when persisted PokeArena room state exists.
   */
  async hasPersistedRoom(): Promise<boolean> {
    if (this.room) return true;
    const stored = await this.state.storage.get<PersistedPokeArenaRoom>(STORAGE_KEY);
    return Boolean(stored && stored.roomId);
  }

  /**
   * @brief Hydrates existing room state from Durable Object storage or initializes a fresh lobby.
   * @param roomId Normalized room invite code.
   * @return Hydrated {@link PersistedPokeArenaRoom}.
   */
  private async ensureRoomLoaded(roomId: string): Promise<PersistedPokeArenaRoom> {
    if (this.room) return this.room;
    const stored = await this.state.storage.get<PersistedPokeArenaRoom>(STORAGE_KEY);
    if (stored && stored.roomId) {
      this.room = stored;
      return stored;
    }
    const fresh: PersistedPokeArenaRoom = {
      roomId,
      phase: 'lobby',
      gameNumber: 1,
      firstPickSeat: 1,
      rules: { ...DEFAULT_POKEARENA_RULES, tierSlots: { ...DEFAULT_POKEARENA_RULES.tierSlots } },
      seat1: null,
      seat2: null,
      seat1Slots: [],
      seat2Slots: [],
      draft: null,
      battle: null,
      deadlineMs: null,
      chatMessages: [],
      lastEvent: `Phòng PokeArena #${roomId} đã mở. Chọn luật & lập đội 6 Pokémon!`,
    };
    this.room = fresh;
    await this.state.storage.put(STORAGE_KEY, fresh);
    return fresh;
  }

  /**
   * @brief Persists room snapshot and updates DO timer alarm when `turnTimerSec > 0`.
   */
  private async persistAndSchedule(): Promise<void> {
    if (!this.room) return;
    await this.state.storage.put(STORAGE_KEY, this.room);
    if (this.room.deadlineMs && this.room.deadlineMs > Date.now()) {
      await this.state.storage.setAlarm(this.room.deadlineMs);
    } else {
      await this.state.storage.deleteAlarm();
    }
  }

  /**
   * @brief Schedules or clears the active Preview, Turn, and Total Match deadlines.
   */
  private refreshDeadline(): void {
    const r = this.room;
    if (!r) return;
    const now = Date.now();
    if (r.phase === 'draft') {
      r.deadlineMs = r.rules.turnTimerSec > 0 ? now + r.rules.turnTimerSec * 1000 : null;
      return;
    }
    if (r.phase === 'battle' && r.battle && r.battle.phase !== 'finished') {
      const stepSec =
        r.battle.phase === 'preview'
          ? (r.rules.previewTimerSec > 0 ? r.rules.previewTimerSec : r.rules.turnTimerSec)
          : r.rules.turnTimerSec;
      let nextDeadline: number | null = stepSec > 0 ? now + stepSec * 1000 : null;
      if (r.rules.totalTimerSec > 0) {
        const totalEnd = (r.battle.startedAtMs ?? now) + r.rules.totalTimerSec * 1000;
        nextDeadline = nextDeadline !== null ? Math.min(nextDeadline, totalEnd) : totalEnd;
      }
      r.deadlineMs = nextDeadline;
      return;
    }
    r.deadlineMs = null;
  }

  /**
   * @brief Collects connected socket metadata cleanly for the room participant strip.
   * @return List of {@link PokeArenaRoomParticipant}.
   */
  private getParticipants(): PokeArenaRoomParticipant[] {
    const out: PokeArenaRoomParticipant[] = [];
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att || att.kind !== 'pokearena') continue;
      out.push({
        clientId: att.clientId,
        ownerId: att.ownerId,
        displayName: att.displayName,
        role: att.role,
      });
    }
    return out;
  }

  /**
   * @brief Revalidates both seated teams against the active rule config and updates seat summary flags.
   */
  private revalidateSeatedTeams(): void {
    const r = this.room;
    if (!r) return;
    if (r.seat1) {
      const check1 = validateArenaTeam(r.seat1Slots, r.rules, 1);
      r.seat1 = {
        ...r.seat1,
        teamCount: r.seat1Slots.length,
        teamValid: check1.valid,
        teamErrors: check1.errors,
      };
    }
    if (r.seat2) {
      const check2 = validateArenaTeam(r.seat2Slots, r.rules, 2);
      r.seat2 = {
        ...r.seat2,
        teamCount: r.seat2Slots.length,
        teamValid: check2.valid,
        teamErrors: check2.errors,
      };
    }
  }

  /**
   * @brief Builds a perspective-masked {@link PokeArenaRoomSnapshot} preventing blind preset or hidden turn spying.
   * @param viewerRole Seat perspective (`'seat1'`, `'seat2'`, or `'spectator'`).
   * @return Sanitized {@link PokeArenaRoomSnapshot}.
   */
  private buildSnapshot(viewerRole: 'seat1' | 'seat2' | 'spectator'): PokeArenaRoomSnapshot {
    const r = this.room!;
    const seatNum: 1 | 2 | 'spectator' =
      viewerRole === 'seat1' ? 1 : viewerRole === 'seat2' ? 2 : 'spectator';

    const maskedBattle = r.battle
      ? maskBattleForViewer(r.battle, seatNum, r.rules.openTeamSheet)
      : null;

    const shouldHideLobbyTeam1 = r.phase === 'lobby' && r.rules.draftMode === 'blind_preset' && viewerRole !== 'seat1';
    const shouldHideLobbyTeam2 = r.phase === 'lobby' && r.rules.draftMode === 'blind_preset' && viewerRole !== 'seat2';

    return {
      roomId: r.roomId,
      phase: r.phase,
      gameNumber: r.gameNumber,
      firstPickSeat: r.firstPickSeat,
      rules: r.rules,
      seat1: r.seat1,
      seat2: r.seat2,
      seat1Slots: shouldHideLobbyTeam1 ? [] : r.seat1Slots,
      seat2Slots: shouldHideLobbyTeam2 ? [] : r.seat2Slots,
      draft: r.draft,
      battle: maskedBattle,
      deadlineMs: r.deadlineMs,
      serverNowMs: Date.now(),
      participants: this.getParticipants(),
      chatMessages: r.chatMessages,
      lastEvent: r.lastEvent,
    };
  }

  /**
   * @brief Sends an individual server error message to one client WebSocket.
   * @param ws Target WebSocket.
   * @param error Human-readable error explanation.
   */
  private sendError(ws: WebSocket, error: string): void {
    try {
      ws.send(JSON.stringify({ type: 'arena_error', error } satisfies PokeArenaServerEvent));
    } catch {
      // Ignore disconnected socket
    }
  }

  /**
   * @brief Pushes perspective-safe `arena_room_sync` frames to every connected socket.
   */
  private broadcastSyncAll(): void {
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att || att.kind !== 'pokearena') continue;
      try {
        ws.send(
          JSON.stringify({
            type: 'arena_room_sync',
            room: this.buildSnapshot(att.role),
            clientRole: att.role,
            selfOwnerId: att.ownerId,
          } satisfies PokeArenaServerEvent),
        );
      } catch {
        // Ignore closed socket
      }
    }
  }

  /**
   * @brief Broadcasts an unbound event (such as live chat) to all connected PokeArena clients.
   * @param event Server event payload.
   */
  private broadcastEvent(event: PokeArenaServerEvent): void {
    const encoded = JSON.stringify(event);
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att || att.kind !== 'pokearena') continue;
      try {
        ws.send(encoded);
      } catch {
        // Ignore disconnected socket
      }
    }
  }

  /**
   * @brief Starts a fresh Draft phase or Battle preview depending on `rules.draftMode`.
   * @param isNextGame True when continuing from Bo3 / Rematch (automatically swaps first-pick seat if desired).
   * @param sharedPoolSlots Pre-built pool templates when `draftMode === 'shared_random_pool'`.
   * @return Optional validation error string if preconditions are not met.
   */
  private startMatchFlow(isNextGame: boolean, sharedPoolSlots?: PokeArenaSlotConfig[]): string | null {
    const r = this.room!;
    if (!r.seat1 || !r.seat2) {
      return 'Cần đủ 2 người chơi ở Seat 1 và Seat 2 để bắt đầu.';
    }

    if (isNextGame) {
      r.firstPickSeat = r.firstPickSeat === 1 ? 2 : 1;
    } else if (r.rules.firstPickPolicy === 'coin_flip') {
      r.firstPickSeat = Math.random() < 0.5 ? 1 : 2;
    } else {
      r.firstPickSeat = r.rules.firstPickPolicy === 'seat1_first' ? 1 : 2;
    }

    if (r.rules.draftMode === 'blind_preset') {
      this.revalidateSeatedTeams();
      if (!r.seat1.teamValid) return `Seat 1 chưa hợp lệ: ${r.seat1.teamErrors[0] ?? 'Sai luật'}`;
      if (!r.seat2.teamValid) return `Seat 2 chưa hợp lệ: ${r.seat2.teamErrors[0] ?? 'Sai luật'}`;

      r.draft = null;
      r.battle = createArenaBattleState({
        rules: r.rules,
        seat1OwnerId: r.seat1.ownerId,
        seat1DisplayName: r.seat1.displayName,
        seat1Slots: r.seat1Slots,
        seat2OwnerId: r.seat2.ownerId,
        seat2DisplayName: r.seat2.displayName,
        seat2Slots: r.seat2Slots,
      });
      r.phase = 'battle';
      r.lastEvent = `Ván #${r.gameNumber} bắt đầu (${r.rules.sameTier} / ${r.rules.tierMode}) — Team Preview!`;
      this.refreshDeadline();
      return null;
    }

    // Draft modes (Snake Draft, Alternating Draft, Shared Random Pool)
    if (r.rules.draftMode === 'shared_random_pool' && (!sharedPoolSlots || sharedPoolSlots.length < r.rules.teamSize * 2)) {
      return 'Shared Pool chưa sẵn sàng — hãy bấm Start lại từ trình duyệt.';
    }

    const sequence = buildDraftSequence(r.rules, r.firstPickSeat);
    r.battle = null;
    r.draft = {
      firstPickSeat: r.firstPickSeat,
      coinFlipWinner: r.rules.firstPickPolicy === 'coin_flip' ? r.firstPickSeat : null,
      sequence,
      stepCursor: 0,
      bans: [],
      banDetails: [],
      seat1Picks: [],
      seat2Picks: [],
      seat1Ready: false,
      seat2Ready: false,
      sharedPoolSlots: sharedPoolSlots ? sharedPoolSlots.slice(0, 36) : undefined,
    };
    r.phase = 'draft';
    const fpLabel = r.firstPickSeat === 1 ? r.seat1.displayName : r.seat2.displayName;
    r.lastEvent =
      r.rules.firstPickPolicy === 'coin_flip'
        ? `🪙 Tung xu: ${fpLabel} (Seat ${r.firstPickSeat}) thắng quyền chọn trước trong ${r.rules.draftMode}!`
        : `Draft bắt đầu: Seat ${r.firstPickSeat} (${fpLabel}) chọn trước!`;
    this.refreshDeadline();
    return null;
  }

  /**
   * @brief Automatically resolves stale deadlines (skipping timed-out bans or auto-locking default moves).
   */
  private async checkAndResolveDeadlines(): Promise<void> {
    const r = this.room;
    if (!r || !r.deadlineMs || Date.now() < r.deadlineMs) return;

    if (r.phase === 'draft' && r.draft) {
      const step = r.draft.sequence[r.draft.stepCursor];
      if (!step) {
        r.deadlineMs = null;
        return;
      }
      if (step.phase === 'ban') {
        r.draft.stepCursor += 1;
        r.lastEvent = `⏰ Hết giờ Ban của Seat ${step.seat} — tự động bỏ qua lượt cấm.`;
        this.refreshDeadline();
      } else if (step.phase === 'pick' && r.draft.sharedPoolSlots?.length) {
        const current = step.seat === 1 ? r.draft.seat1Picks : r.draft.seat2Picks;
        const opp = step.seat === 1 ? r.draft.seat2Picks : r.draft.seat1Picks;
        const sharedIds = new Set(r.draft.sharedPoolSlots.map((s) => s.dexId));
        const fallback = r.draft.sharedPoolSlots.find(
          (tpl) => validateSingleDraftPick(tpl, current, r.rules, step.seat, opp, r.draft!.bans, sharedIds).ok,
        );
        if (fallback) {
          current.push({ ...fallback, uid: `auto-${step.seat}-${current.length}-${fallback.dexId}` });
          r.draft.stepCursor += 1;
          r.lastEvent = `⏰ Hết giờ Pick — tự chọn ${fallback.name} cho Seat ${step.seat}.`;
          this.refreshDeadline();
        } else {
          r.deadlineMs = null;
        }
      } else {
        r.deadlineMs = null;
      }
      return;
    }

    if (r.phase === 'battle' && r.battle && r.battle.phase !== 'finished') {
      const now = Date.now();
      if (
        r.rules.totalTimerSec > 0 &&
        now >= (r.battle.startedAtMs ?? now) + r.rules.totalTimerSec * 1000
      ) {
        const p1Alive = r.battle.p1.party.filter((m) => m.hp > 0).length;
        const p2Alive = r.battle.p2.party.filter((m) => m.hp > 0).length;
        const p1HpRatio = r.battle.p1.party.reduce((s, m) => s + (m.maxHp > 0 ? m.hp / m.maxHp : 0), 0);
        const p2HpRatio = r.battle.p2.party.reduce((s, m) => s + (m.maxHp > 0 ? m.hp / m.maxHp : 0), 0);
        const winnerSeat: 1 | 2 =
          p1Alive !== p2Alive ? (p1Alive > p2Alive ? 1 : 2) : p1HpRatio >= p2HpRatio ? 1 : 2;
        r.battle = {
          ...r.battle,
          phase: 'finished',
          winnerSeat,
          logs: [
            `⏱ Hết Total Time (${Math.floor(r.rules.totalTimerSec / 60)} phút)! Phân định theo số Pokémon sống (${p1Alive} vs ${p2Alive}) — Seat ${winnerSeat} thắng!`,
            ...r.battle.logs,
          ],
        };
        this.handleBattleFinished(r.battle);
        return;
      }

      const resolveAutoForSeat = (seat: 1 | 2) => {
        const fighter = seat === 1 ? r.battle!.p1 : r.battle!.p2;
        if (r.battle!.phase === 'preview' && !fighter.leadChosen) {
          const idx = fighter.party.findIndex((m) => m.hp > 0);
          if (idx >= 0) {
            const res = submitArenaBattleAction(r.battle!, seat, { type: 'lead', partyIndex: idx }, r.rules);
            r.battle = res.state;
          }
          return;
        }
        if (fighter.needsForcedSwitch && !fighter.pendingAction) {
          const idx = fighter.party.findIndex((m, i) => i !== fighter.activeIndex && m.hp > 0);
          if (idx >= 0) {
            const res = submitArenaBattleAction(r.battle!, seat, { type: 'switch', partyIndex: idx }, r.rules);
            r.battle = res.state;
          }
          return;
        }
        if (!r.battle!.p1.needsForcedSwitch && !r.battle!.p2.needsForcedSwitch && !fighter.pendingAction) {
          const res = submitArenaBattleAction(r.battle!, seat, { type: 'move', moveIndex: 0 }, r.rules);
          r.battle = res.state;
        }
      };

      resolveAutoForSeat(1);
      resolveAutoForSeat(2);
      const updatedBattle: PokeArenaBattleState | null = this.room?.battle ?? null;
      if (updatedBattle && updatedBattle.phase === 'finished') {
        this.handleBattleFinished(updatedBattle);
      } else {
        this.refreshDeadline();
      }
    }
  }

  /**
   * @brief Records round wins and advances match phase when a Battle reaches `finished`.
   * @param battle Completed {@link PokeArenaBattleState}.
   */
  private handleBattleFinished(battle: PokeArenaBattleState): void {
    const r = this.room;
    if (!r || battle.winnerSeat === null) return;
    if (battle.winnerSeat === 1 && r.seat1) {
      r.seat1 = { ...r.seat1, wins: r.seat1.wins + 1 };
    } else if (battle.winnerSeat === 2 && r.seat2) {
      r.seat2 = { ...r.seat2, wins: r.seat2.wins + 1 };
    }

    const wWins = battle.winnerSeat === 1 ? (r.seat1?.wins ?? 1) : (r.seat2?.wins ?? 1);
    const seriesTarget = r.rules.bestOf === 3 ? 2 : 1;
    if (wWins >= seriesTarget) {
      r.phase = 'match_over';
      r.lastEvent = `🏆 Series kết thúc! Seat ${battle.winnerSeat} thắng chung cuộc (${r.seat1?.wins ?? 0} - ${r.seat2?.wins ?? 0}).`;
    } else {
      r.lastEvent = `⚔ Ván #${r.gameNumber} kết thúc! Tỷ số Bo3: ${r.seat1?.wins ?? 0} - ${r.seat2?.wins ?? 0}. Bấm "Ván tiếp theo" để đổi quyền chọn trước!`;
    }
    r.deadlineMs = null;
  }

  /**
   * @brief Handles Durable Object alarm wakeup for Draft & Battle turn deadlines.
   */
  async alarm(): Promise<void> {
    const anyWs = this.state.getWebSockets().find((ws) => {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      return att?.kind === 'pokearena';
    });
    const stored = await this.state.storage.get<PersistedPokeArenaRoom>(STORAGE_KEY);
    if (!stored) return;
    this.room = stored;
    await this.checkAndResolveDeadlines();
    await this.persistAndSchedule();
    if (anyWs) {
      this.broadcastSyncAll();
    }
  }

  /**
   * @brief Handles HTTP room snapshot requests and WebSocket upgrades on `/api/pokearena/*`.
   * @param request Incoming Fetch request.
   * @return HTTP 101 WebSocket response or 200 JSON room snapshot.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const roomId = (url.searchParams.get('room') ?? 'ARENA1').trim().toUpperCase().slice(0, 24) || 'ARENA1';
    const rs = await this.ensureRoomLoaded(roomId);

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json({ room: this.buildSnapshot('spectator') });
    }

    const clientId = crypto.randomUUID();
    const ownerId = request.headers.get('X-Pokemon-OwnerId') || clientId;
    const displayName = request.headers.get('X-Pokemon-DisplayName') || 'Trainer';

    let assignedRole: 'seat1' | 'seat2' | 'spectator' = 'spectator';
    if (!rs.seat1 || rs.seat1.ownerId === ownerId) {
      assignedRole = 'seat1';
      rs.seat1 = rs.seat1
        ? { ...rs.seat1, displayName }
        : {
            ownerId,
            displayName,
            teamCount: rs.seat1Slots.length,
            teamValid: false,
            teamErrors: ['Chưa chọn đủ đội hình'],
            ready: false,
            wins: 0,
          };
    } else if (!rs.seat2 || rs.seat2.ownerId === ownerId) {
      assignedRole = 'seat2';
      rs.seat2 = rs.seat2
        ? { ...rs.seat2, displayName }
        : {
            ownerId,
            displayName,
            teamCount: rs.seat2Slots.length,
            teamValid: false,
            teamErrors: ['Chưa chọn đủ đội hình'],
            ready: false,
            wins: 0,
          };
    }

    this.revalidateSeatedTeams();

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const att: SocketAttachment = {
      kind: 'pokearena',
      clientId,
      ownerId,
      displayName,
      role: assignedRole,
    };
    this.state.acceptWebSocket(server, [`pokearena:${roomId}`]);
    server.serializeAttachment(att);

    await this.persistAndSchedule();
    this.broadcastSyncAll();
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * @brief Processes inbound WebSocket frames from connected PokeArena participants.
   * @param ws Source client WebSocket.
   * @param rawMessage Serialized JSON command frame.
   */
  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att || att.kind !== 'pokearena') return;
    await this.ensureRoomLoaded('ARENA1');
    const r = this.room!;

    let msg: PokeArenaClientMessage;
    try {
      msg = JSON.parse(typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage)) as PokeArenaClientMessage;
    } catch {
      this.sendError(ws, 'JSON payload không hợp lệ.');
      return;
    }

    if (msg.type === 'ping') {
      await this.checkAndResolveDeadlines();
      ws.send(JSON.stringify({ type: 'arena_pong', serverNowMs: Date.now() } satisfies PokeArenaServerEvent));
      return;
    }

    if (msg.type === 'arena_chat') {
      const text = msg.text.trim().slice(0, 220);
      if (!text) return;
      const entry = {
        id: crypto.randomUUID(),
        sender: att.displayName,
        text,
        timestamp: new Date().toISOString(),
      };
      r.chatMessages = [...r.chatMessages.slice(-(MAX_ROOM_CHAT - 1)), entry];
      await this.persistAndSchedule();
      this.broadcastEvent({ type: 'arena_chat_msg', message: entry });
      return;
    }

    if (msg.type === 'arena_join_seat') {
      if (r.phase !== 'lobby') {
        this.sendError(ws, 'Chỉ đổi ghế được khi đang ở Lobby.');
        return;
      }
      if (msg.seat === 'spectator') {
        if (r.seat1?.ownerId === att.ownerId) r.seat1 = null;
        if (r.seat2?.ownerId === att.ownerId) r.seat2 = null;
        att.role = 'spectator';
      } else if (msg.seat === 1) {
        if (r.seat1 && r.seat1.ownerId !== att.ownerId) {
          this.sendError(ws, 'Seat 1 đã có người ngồi.');
          return;
        }
        if (r.seat2?.ownerId === att.ownerId) r.seat2 = null;
        r.seat1 = {
          ownerId: att.ownerId,
          displayName: att.displayName,
          teamCount: r.seat1Slots.length,
          teamValid: false,
          teamErrors: [],
          ready: false,
          wins: 0,
        };
        att.role = 'seat1';
      } else if (msg.seat === 2) {
        if (r.seat2 && r.seat2.ownerId !== att.ownerId) {
          this.sendError(ws, 'Seat 2 đã có người ngồi.');
          return;
        }
        if (r.seat1?.ownerId === att.ownerId) r.seat1 = null;
        r.seat2 = {
          ownerId: att.ownerId,
          displayName: att.displayName,
          teamCount: r.seat2Slots.length,
          teamValid: false,
          teamErrors: [],
          ready: false,
          wins: 0,
        };
        att.role = 'seat2';
      }
      ws.serializeAttachment(att);
      this.revalidateSeatedTeams();
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_update_rules') {
      if (r.phase !== 'lobby' || att.role === 'spectator') {
        this.sendError(ws, 'Chỉ người chơi trong Lobby mới chỉnh được luật.');
        return;
      }
      r.rules = sanitizeRuleConfig(msg.rules);
      if (r.seat1) r.seat1 = { ...r.seat1, ready: false };
      if (r.seat2) r.seat2 = { ...r.seat2, ready: false };
      this.revalidateSeatedTeams();
      r.lastEvent = `${att.displayName} đã cập nhật Fairness Ruleset (${r.rules.tierMode} · ${r.rules.draftMode}).`;
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_submit_team') {
      if (r.phase !== 'lobby' || att.role === 'spectator') return;
      const seatNum: 1 | 2 = att.role === 'seat1' ? 1 : 2;
      const cleanSlots = Array.isArray(msg.slots) ? msg.slots.slice(0, r.rules.teamSize) : [];
      if (seatNum === 1) {
        r.seat1Slots = cleanSlots;
        if (r.seat1) r.seat1 = { ...r.seat1, ready: false };
      } else {
        r.seat2Slots = cleanSlots;
        if (r.seat2) r.seat2 = { ...r.seat2, ready: false };
      }
      this.revalidateSeatedTeams();
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_set_ready') {
      if (r.phase !== 'lobby' || att.role === 'spectator') return;
      this.revalidateSeatedTeams();
      const seatSummary = att.role === 'seat1' ? r.seat1 : r.seat2;
      if (!seatSummary) return;
      if (msg.ready && r.rules.draftMode === 'blind_preset' && !seatSummary.teamValid) {
        this.sendError(ws, `Đội hình chưa hợp lệ theo luật phòng: ${seatSummary.teamErrors[0] ?? 'Sai luật'}`);
        return;
      }
      if (att.role === 'seat1' && r.seat1) {
        r.seat1 = { ...r.seat1, ready: Boolean(msg.ready) };
      } else if (att.role === 'seat2' && r.seat2) {
        r.seat2 = { ...r.seat2, ready: Boolean(msg.ready) };
      }
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_start') {
      if (r.phase !== 'lobby' || att.role === 'spectator') return;
      if (!r.seat1?.ready || !r.seat2?.ready) {
        this.sendError(ws, 'Cả 2 bên cần bấm Sẵn sàng trước khi bắt đầu!');
        return;
      }
      const err = this.startMatchFlow(false, msg.sharedPoolSlots);
      if (err) {
        this.sendError(ws, err);
        return;
      }
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_draft_ban' && r.phase === 'draft' && r.draft) {
      if (att.role === 'spectator') return;
      const seatNum: 1 | 2 = att.role === 'seat1' ? 1 : 2;
      const step = r.draft.sequence[r.draft.stepCursor];
      if (!step || step.phase !== 'ban' || step.seat !== seatNum) {
        this.sendError(ws, 'Chưa tới lượt Cấm (Ban) của bạn.');
        return;
      }
      if (r.draft.bans.includes(msg.dexId)) {
        this.sendError(ws, 'Pokémon này đã bị cấm rồi.');
        return;
      }
      r.draft.bans.push(msg.dexId);
      r.draft.banDetails.push({ seat: seatNum, dexId: msg.dexId, name: msg.name });
      r.draft.stepCursor += 1;
      r.lastEvent = `🚫 Seat ${seatNum} đã Cấm ${msg.name.toUpperCase()}!`;
      this.refreshDeadline();
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_draft_pick' && r.phase === 'draft' && r.draft) {
      if (att.role === 'spectator') return;
      const seatNum: 1 | 2 = att.role === 'seat1' ? 1 : 2;
      const step = r.draft.sequence[r.draft.stepCursor];
      if (!step || step.phase !== 'pick' || step.seat !== seatNum) {
        this.sendError(ws, 'Chưa tới lượt Chọn (Pick) của bạn.');
        return;
      }
      const current = seatNum === 1 ? r.draft.seat1Picks : r.draft.seat2Picks;
      const opp = seatNum === 1 ? r.draft.seat2Picks : r.draft.seat1Picks;
      const sharedIds = r.draft.sharedPoolSlots?.length
        ? new Set(r.draft.sharedPoolSlots.map((s) => s.dexId))
        : undefined;
      const check = validateSingleDraftPick(msg.slot, current, r.rules, seatNum, opp, r.draft.bans, sharedIds);
      if (!check.ok) {
        this.sendError(ws, check.reason ?? 'Pick không hợp lệ.');
        return;
      }
      current.push(msg.slot);
      r.draft.stepCursor += 1;
      r.lastEvent = `✅ Seat ${seatNum} đã chọn ${msg.slot.name.toUpperCase()} (${msg.slot.tier}).`;
      this.refreshDeadline();
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_draft_update_slot' && r.phase === 'draft' && r.draft) {
      if (att.role === 'spectator') return;
      const seatNum: 1 | 2 = att.role === 'seat1' ? 1 : 2;
      const picks = seatNum === 1 ? r.draft.seat1Picks : r.draft.seat2Picks;
      const existing = picks[msg.index];
      if (!existing || existing.dexId !== msg.slot.dexId) {
        this.sendError(ws, 'Không thể đổi loài Pokémon đã draft — chỉ chỉnh chiêu, item, ability, EV/IV.');
        return;
      }
      picks[msg.index] = {
        ...existing,
        ability: msg.slot.ability,
        nature: msg.slot.nature,
        heldItem: msg.slot.heldItem,
        teraType: msg.slot.teraType,
        evs: sanitizeEvSpread(msg.slot.evs),
        ivs: sanitizeIvSpread(msg.slot.ivs),
        moves: msg.slot.moves.slice(0, 4),
      };
      if (seatNum === 1) r.draft.seat1Ready = false;
      else r.draft.seat2Ready = false;
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_draft_ready' && r.phase === 'draft' && r.draft) {
      if (att.role === 'spectator') return;
      const seatNum: 1 | 2 = att.role === 'seat1' ? 1 : 2;
      if (r.draft.stepCursor < r.draft.sequence.length) {
        this.sendError(ws, 'Chưa hoàn tất toàn bộ lượt Ban/Pick.');
        return;
      }
      const picks = seatNum === 1 ? r.draft.seat1Picks : r.draft.seat2Picks;
      const oppIds = (seatNum === 1 ? r.draft.seat2Picks : r.draft.seat1Picks).map((p) => p.dexId);
      const val = validateArenaTeam(picks, r.rules, seatNum, oppIds, r.draft.bans);
      if (msg.ready && !val.valid) {
        this.sendError(ws, `Đội hình Draft chưa hợp lệ: ${val.errors[0]}`);
        return;
      }
      if (seatNum === 1) r.draft.seat1Ready = Boolean(msg.ready);
      else r.draft.seat2Ready = Boolean(msg.ready);

      if (r.draft.seat1Ready && r.draft.seat2Ready && r.seat1 && r.seat2) {
        r.seat1Slots = [...r.draft.seat1Picks];
        r.seat2Slots = [...r.draft.seat2Picks];
        r.battle = createArenaBattleState({
          rules: r.rules,
          seat1OwnerId: r.seat1.ownerId,
          seat1DisplayName: r.seat1.displayName,
          seat1Slots: r.seat1Slots,
          seat2OwnerId: r.seat2.ownerId,
          seat2DisplayName: r.seat2.displayName,
          seat2Slots: r.seat2Slots,
        });
        r.phase = 'battle';
        r.lastEvent = `⚔ Draft hoàn tất — Hai bên bước vào Team Preview!`;
        this.refreshDeadline();
      }
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_battle_action' && r.phase === 'battle' && r.battle) {
      if (att.role === 'spectator') return;
      const seatNum: 1 | 2 = att.role === 'seat1' ? 1 : 2;
      let battleInput = r.battle;
      if (r.rules.playerTimerSec > 0 && msg.action.type !== 'forfeit' && battleInput.phase === 'battle') {
        const currentFighter = seatNum === 1 ? battleInput.p1 : battleInput.p2;
        if (!currentFighter.pendingAction) {
          const prevRemain =
            currentFighter.remainingPlayerTimeMs ?? r.rules.playerTimerSec * 1000;
          const elapsedMs = Math.max(0, Date.now() - (battleInput.turnStartedAtMs ?? Date.now()));
          const nextRemain = Math.max(0, prevRemain - elapsedMs);
          if (nextRemain <= 0) {
            const oppSeat: 1 | 2 = seatNum === 1 ? 2 : 1;
            r.battle = {
              ...battleInput,
              phase: 'finished',
              winnerSeat: oppSeat,
              logs: [
                `⏱ ${currentFighter.displayName} (Seat ${seatNum}) đã hết Player Time! Seat ${oppSeat} thắng!`,
                ...battleInput.logs,
              ],
            };
            this.handleBattleFinished(r.battle);
            await this.persistAndSchedule();
            this.broadcastSyncAll();
            return;
          }
          battleInput =
            seatNum === 1
              ? { ...battleInput, p1: { ...battleInput.p1, remainingPlayerTimeMs: nextRemain } }
              : { ...battleInput, p2: { ...battleInput.p2, remainingPlayerTimeMs: nextRemain } };
        }
      }
      const res = submitArenaBattleAction(battleInput, seatNum, msg.action, r.rules);
      if (!res.accepted) {
        this.sendError(ws, res.error ?? 'Lệnh không hợp lệ.');
        return;
      }
      r.battle = res.state;
      if (r.battle.phase === 'finished') {
        this.handleBattleFinished(r.battle);
      } else {
        this.refreshDeadline();
      }
      await this.persistAndSchedule();
      this.broadcastSyncAll();
      return;
    }

    if (msg.type === 'arena_next_game') {
      if (att.role === 'spectator' || !r.seat1 || !r.seat2) return;
      if (r.phase === 'match_over') {
        // Full rematch back to lobby preserving presets while swapping first pick
        r.phase = 'lobby';
        r.gameNumber += 1;
        r.firstPickSeat = r.firstPickSeat === 1 ? 2 : 1;
        r.seat1 = { ...r.seat1, ready: false, wins: 0 };
        r.seat2 = { ...r.seat2, ready: false, wins: 0 };
        r.draft = null;
        r.battle = null;
        r.deadlineMs = null;
        r.lastEvent = `🔁 Rematch! Đã đảo quyền chọn trước sang Seat ${r.firstPickSeat}.`;
        await this.persistAndSchedule();
        this.broadcastSyncAll();
        return;
      }
      if (r.phase === 'battle' && r.battle?.phase === 'finished') {
        r.gameNumber += 1;
        const err = this.startMatchFlow(true, msg.sharedPoolSlots);
        if (err) {
          this.sendError(ws, err);
          return;
        }
        await this.persistAndSchedule();
        this.broadcastSyncAll();
      }
    }
  }

  /**
   * @brief Cleans up closed PokeArena client sockets cleanly without clearing seat team configs.
   * @param ws Closed WebSocket.
   */
  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // Ignore already closed socket
    }
    this.broadcastSyncAll();
  }
}
