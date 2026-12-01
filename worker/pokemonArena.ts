/**
 * @file worker/pokemonArena.ts
 * @brief Cloudflare Durable Object managing real-time PvP lobby presence, duel challenges, and turn-based battles.
 */

import type {
  PokemonArenaClientMessage,
  PokemonArenaServerEvent,
  PokemonOnlineTrainer,
  PokemonOwnedInstance,
  PokemonPvpMatchSnapshot,
  PokemonPvpTurnAction,
} from '../shared/types';
import { computeBattleDamage } from '../src/pokemon/pokemonEngine';
import { loadOrCreatePokemonTrainer, recordPokemonPvpOutcome } from './pokemon';

interface SocketAttachment {
  ownerId: string;
  username: string;
  displayName: string;
  leadName: string;
  leadLevel: number;
  partyCount: number;
  pvpWins: number;
  pvpLosses: number;
  inMatch: boolean;
}

interface PendingChallenge {
  challengeId: string;
  fromOwnerId: string;
  toOwnerId: string;
  createdAtMs: number;
}

interface ActiveFighterState {
  ownerId: string;
  username: string;
  displayName: string;
  party: PokemonOwnedInstance[];
  activeIndex: number;
  pendingAction: PokemonPvpTurnAction | null;
}

interface ActivePvpMatch {
  matchId: string;
  turn: number;
  status: 'active' | 'finished';
  winnerOwnerId: string | null;
  p1: ActiveFighterState;
  p2: ActiveFighterState;
  logs: string[];
}

interface ArenaEnv {
  DB: D1Database;
}

/**
 * @brief Durable Object hub for real-time Pokémon PvP Lobby & Turn-Based Duels.
 */
export class PokemonArenaDO {
  private readonly state: DurableObjectState;
  private readonly env: ArenaEnv;
  private readonly challenges = new Map<string, PendingChallenge>();
  private readonly matches = new Map<string, ActivePvpMatch>();

  /**
   * @brief Constructs a PokemonArenaDO instance.
   * @param state DurableObjectState provided by Cloudflare Workers runtime.
   * @param env Worker environment containing D1 binding.
   */
  constructor(state: DurableObjectState, env: ArenaEnv) {
    this.state = state;
    this.env = env;
  }

  /**
   * @brief Collects all online trainers currently connected to the PvP lobby.
   * @return Deduplicated list of PokemonOnlineTrainer.
   */
  private getOnlineTrainers(): PokemonOnlineTrainer[] {
    const byOwner = new Map<string, PokemonOnlineTrainer>();
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att) continue;
      byOwner.set(att.ownerId, {
        ownerId: att.ownerId,
        username: att.username,
        displayName: att.displayName,
        leadName: att.leadName,
        leadLevel: att.leadLevel,
        partyCount: att.partyCount,
        pvpWins: att.pvpWins,
        pvpLosses: att.pvpLosses,
        inMatch: att.inMatch,
      });
    }
    return Array.from(byOwner.values());
  }

  /**
   * @brief Broadcasts a server event to all connected WebSockets (optionally filtering by ownerId).
   * @param event Event payload.
   * @param targetOwnerId Optional ownerId filter.
   */
  private emit(event: PokemonArenaServerEvent, targetOwnerId?: string): void {
    const encoded = JSON.stringify(event);
    for (const ws of this.state.getWebSockets()) {
      if (targetOwnerId) {
        const att = ws.deserializeAttachment() as SocketAttachment | null;
        if (!att || att.ownerId !== targetOwnerId) continue;
      }
      try {
        ws.send(encoded);
      } catch {
        // Ignore broken sockets
      }
    }
  }

  /**
   * @brief Updates the `inMatch` attachment flag for all sockets belonging to an ownerId.
   * @param ownerId Player ownerId.
   * @param inMatch Match status flag.
   */
  private setOwnerInMatch(ownerId: string, inMatch: boolean): void {
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (att && att.ownerId === ownerId) {
        ws.serializeAttachment({ ...att, inMatch });
      }
    }
  }

  /**
   * @brief Builds a perspective-specific PokemonPvpMatchSnapshot for one participant.
   * @param match ActivePvpMatch.
   * @param viewerOwnerId OwnerId of the receiving player.
   * @return PokemonPvpMatchSnapshot.
   */
  private toMatchSnapshot(match: ActivePvpMatch, viewerOwnerId: string): PokemonPvpMatchSnapshot {
    const you = match.p1.ownerId === viewerOwnerId ? match.p1 : match.p2;
    const opp = match.p1.ownerId === viewerOwnerId ? match.p2 : match.p1;
    return {
      matchId: match.matchId,
      turn: match.turn,
      status: match.status,
      winnerOwnerId: match.winnerOwnerId,
      you: {
        ownerId: you.ownerId,
        username: you.username,
        displayName: you.displayName,
        party: you.party,
        activeIndex: you.activeIndex,
        submittedTurn: you.pendingAction !== null,
      },
      opponent: {
        ownerId: opp.ownerId,
        username: opp.username,
        displayName: opp.displayName,
        party: opp.party,
        activeIndex: opp.activeIndex,
        submittedTurn: opp.pendingAction !== null,
      },
      logs: match.logs,
    };
  }

  /**
   * @brief Emits current match state to both participants.
   * @param match ActivePvpMatch.
   */
  private broadcastMatch(match: ActivePvpMatch): void {
    this.emit({ type: 'pvp_match_state', match: this.toMatchSnapshot(match, match.p1.ownerId) }, match.p1.ownerId);
    this.emit({ type: 'pvp_match_state', match: this.toMatchSnapshot(match, match.p2.ownerId) }, match.p2.ownerId);
  }

  /**
   * @brief Resolves one simultaneous PvP turn once both players have submitted their commands.
   * @param match ActivePvpMatch.
   */
  private async resolveTurn(match: ActivePvpMatch): Promise<void> {
    const a1 = match.p1.pendingAction;
    const a2 = match.p2.pendingAction;
    if (!a1 || !a2 || match.status !== 'active') return;

    match.p1.pendingAction = null;
    match.p2.pendingAction = null;
    const turnLogs: string[] = [];

    if (a1.type === 'forfeit' || a2.type === 'forfeit') {
      const winner = a1.type === 'forfeit' ? match.p2 : match.p1;
      const loser = a1.type === 'forfeit' ? match.p1 : match.p2;
      match.status = 'finished';
      match.winnerOwnerId = winner.ownerId;
      turnLogs.push(`${loser.displayName} đã đầu hàng! ${winner.displayName} chiến thắng!`);
      match.logs = [...turnLogs, ...match.logs].slice(0, 30);
      this.setOwnerInMatch(match.p1.ownerId, false);
      this.setOwnerInMatch(match.p2.ownerId, false);
      await recordPokemonPvpOutcome(this.env.DB, winner.ownerId, loser.ownerId);
      this.broadcastMatch(match);
      this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
      return;
    }

    // Switches resolve before attacks
    const handleSwitch = (fighter: ActiveFighterState, action: PokemonPvpTurnAction) => {
      if (action.type !== 'switch') return;
      const target = fighter.party[action.partyIndex];
      if (target && target.hp > 0) {
        fighter.activeIndex = action.partyIndex;
        turnLogs.push(`${fighter.displayName} đổi ra ${target.name.toUpperCase()}!`);
      }
    };
    handleSwitch(match.p1, a1);
    handleSwitch(match.p2, a2);

    const m1 = match.p1.party[match.p1.activeIndex];
    const m2 = match.p2.party[match.p2.activeIndex];

    const execMove = (
      atkOwner: ActiveFighterState,
      defOwner: ActiveFighterState,
      action: PokemonPvpTurnAction,
    ) => {
      if (action.type !== 'move') return;
      const atkMon = atkOwner.party[atkOwner.activeIndex];
      const defMon = defOwner.party[defOwner.activeIndex];
      if (!atkMon || !defMon || atkMon.hp <= 0 || defMon.hp <= 0) return;
      const move = atkMon.moves[action.moveIndex] ?? atkMon.moves[0];
      if (!move) return;
      const res = computeBattleDamage(atkMon, defMon, move);
      if (!res.hit) {
        turnLogs.push(`${atkOwner.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name} nhưng trượt!`);
        return;
      }
      defMon.hp = Math.max(0, defMon.hp - res.damage);
      const eff = res.effectiveness >= 2 ? ' (Siêu hiệu quả!)' : res.effectiveness === 0 ? ' (Vô hiệu!)' : res.effectiveness < 1 ? ' (Giảm dmg)' : '';
      turnLogs.push(`${atkOwner.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name} gây ${res.damage} dmg${eff}.`);
      if (defMon.hp <= 0) {
        turnLogs.push(`${defOwner.displayName}'s ${defMon.name.toUpperCase()} đã gục!`);
        const nextAlive = defOwner.party.findIndex((p) => p.hp > 0);
        if (nextAlive >= 0) {
          defOwner.activeIndex = nextAlive;
          turnLogs.push(`${defOwner.displayName} tung ra ${defOwner.party[nextAlive].name.toUpperCase()}!`);
        }
      }
    };

    const p1First = (m1?.spe ?? 0) >= (m2?.spe ?? 0);
    if (p1First) {
      execMove(match.p1, match.p2, a1);
      execMove(match.p2, match.p1, a2);
    } else {
      execMove(match.p2, match.p1, a2);
      execMove(match.p1, match.p2, a1);
    }

    const p1Alive = match.p1.party.some((p) => p.hp > 0);
    const p2Alive = match.p2.party.some((p) => p.hp > 0);
    if (!p1Alive || !p2Alive) {
      const winner = p1Alive ? match.p1 : match.p2;
      const loser = p1Alive ? match.p2 : match.p1;
      match.status = 'finished';
      match.winnerOwnerId = winner.ownerId;
      turnLogs.push(`Trận PvP kết thúc! ${winner.displayName} chiến thắng!`);
      this.setOwnerInMatch(match.p1.ownerId, false);
      this.setOwnerInMatch(match.p2.ownerId, false);
      await recordPokemonPvpOutcome(this.env.DB, winner.ownerId, loser.ownerId);
    } else {
      match.turn += 1;
    }

    match.logs = [...turnLogs, ...match.logs].slice(0, 30);
    this.broadcastMatch(match);
    if (match.status === 'finished') {
      this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
    }
  }

  /**
   * @brief Handles WebSocket upgrade requests for `/api/pokemon/ws`.
   * @param request Incoming HTTP Upgrade request.
   * @return HTTP 101 WebSocket response.
   */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }
    const ownerId = request.headers.get('X-Pokemon-OwnerId') || 'guest';
    const username = request.headers.get('X-Pokemon-Username') || 'guest';
    const displayName = request.headers.get('X-Pokemon-DisplayName') || 'Trainer';

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.state.acceptWebSocket(server);

    const trainer = await loadOrCreatePokemonTrainer(this.env.DB, ownerId, username, displayName);
    const dispatchedUids = new Set((trainer.dispatches ?? []).map((d) => d.pokemonUid));
    const availableParty = trainer.party.filter((m) => !dispatchedUids.has(m.uid));
    const lead =
      (trainer.party[trainer.activePartyIndex] && !dispatchedUids.has(trainer.party[trainer.activePartyIndex]!.uid)
        ? trainer.party[trainer.activePartyIndex]
        : availableParty[0]) ?? availableParty[0];
    const att: SocketAttachment = {
      ownerId,
      username,
      displayName,
      leadName: lead?.name ?? 'no-starter',
      leadLevel: lead?.level ?? 0,
      partyCount: availableParty.length,
      pvpWins: trainer.pvpWins,
      pvpLosses: trainer.pvpLosses,
      inMatch: false,
    };
    server.serializeAttachment(att);

    this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * @brief Processes inbound WebSocket messages from connected Pokémon trainers.
   * @param ws Source WebSocket.
   * @param rawMessage Serialized JSON payload.
   */
  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    let msg: PokemonArenaClientMessage;
    try {
      msg = JSON.parse(typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage)) as PokemonArenaClientMessage;
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', serverTimeMs: Date.now() } satisfies PokemonArenaServerEvent));
      return;
    }

    if (msg.type === 'presence_update') {
      ws.serializeAttachment({
        ...att,
        leadName: msg.leadName,
        leadLevel: msg.leadLevel,
        partyCount: msg.partyCount,
        pvpWins: msg.pvpWins,
        pvpLosses: msg.pvpLosses,
      });
      this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
      return;
    }

    if (msg.type === 'challenge_player') {
      if (msg.targetOwnerId === att.ownerId) {
        this.emit({ type: 'pvp_error', error: 'Không thể tự gạ đấu chính mình.' }, att.ownerId);
        return;
      }
      if (att.partyCount <= 0) {
        this.emit({ type: 'pvp_error', error: 'Hãy chọn Starter Pokémon trước khi gạ PvP.' }, att.ownerId);
        return;
      }
      const targetOnline = this.getOnlineTrainers().find((t) => t.ownerId === msg.targetOwnerId);
      if (!targetOnline || targetOnline.inMatch) {
        this.emit({ type: 'pvp_error', error: 'Đối thủ không online hoặc đang trong trận khác.' }, att.ownerId);
        return;
      }
      const challengeId = `pvp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      this.challenges.set(challengeId, {
        challengeId,
        fromOwnerId: att.ownerId,
        toOwnerId: msg.targetOwnerId,
        createdAtMs: Date.now(),
      });
      this.emit(
        {
          type: 'pvp_challenge_received',
          challengeId,
          fromOwnerId: att.ownerId,
          fromUsername: att.username,
          fromDisplayName: att.displayName,
          leadName: att.leadName,
          leadLevel: att.leadLevel,
        },
        msg.targetOwnerId,
      );
      return;
    }

    if (msg.type === 'respond_challenge') {
      const ch = this.challenges.get(msg.challengeId);
      if (!ch || ch.toOwnerId !== att.ownerId) return;
      this.challenges.delete(msg.challengeId);

      if (!msg.accept) {
        this.emit(
          { type: 'pvp_challenge_declined', challengeId: ch.challengeId, targetDisplayName: att.displayName },
          ch.fromOwnerId,
        );
        return;
      }

      const challenger = this.getOnlineTrainers().find((t) => t.ownerId === ch.fromOwnerId);
      if (!challenger) {
        this.emit({ type: 'pvp_error', error: 'Người gạ đấu đã thoát.' }, att.ownerId);
        return;
      }

      const [t1, t2] = await Promise.all([
        loadOrCreatePokemonTrainer(this.env.DB, challenger.ownerId, challenger.username, challenger.displayName),
        loadOrCreatePokemonTrainer(this.env.DB, att.ownerId, att.username, att.displayName),
      ]);

      const d1 = new Set((t1.dispatches ?? []).map((d) => d.pokemonUid));
      const d2 = new Set((t2.dispatches ?? []).map((d) => d.pokemonUid));
      const p1Party = t1.party.filter((m) => !d1.has(m.uid));
      const p2Party = t2.party.filter((m) => !d2.has(m.uid));

      if (p1Party.length === 0 || p2Party.length === 0) {
        this.emit(
          { type: 'pvp_error', error: 'Một trong hai người chơi không có Pokémon rảnh (đang đi Dispatch hết).' },
          att.ownerId,
        );
        return;
      }

      const healCopy = (party: PokemonOwnedInstance[]) =>
        party.map((m) => ({
          ...m,
          hp: m.maxHp,
          moves: m.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
        }));

      const matchId = `match-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const match: ActivePvpMatch = {
        matchId,
        turn: 1,
        status: 'active',
        winnerOwnerId: null,
        p1: {
          ownerId: challenger.ownerId,
          username: challenger.username,
          displayName: challenger.displayName,
          party: healCopy(p1Party),
          activeIndex: 0,
          pendingAction: null,
        },
        p2: {
          ownerId: att.ownerId,
          username: att.username,
          displayName: att.displayName,
          party: healCopy(p2Party),
          activeIndex: 0,
          pendingAction: null,
        },
        logs: [`Trận PvP bắt đầu: ${challenger.displayName} vs ${att.displayName}!`],
      };
      this.matches.set(matchId, match);
      this.setOwnerInMatch(ch.fromOwnerId, true);
      this.setOwnerInMatch(att.ownerId, true);
      this.broadcastMatch(match);
      this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
      return;
    }

    if (msg.type === 'submit_turn') {
      const match = this.matches.get(msg.matchId);
      if (!match || match.status !== 'active') return;
      const fighter = match.p1.ownerId === att.ownerId ? match.p1 : match.p2.ownerId === att.ownerId ? match.p2 : null;
      if (!fighter) return;
      fighter.pendingAction = msg.action;
      if (msg.action.type === 'forfeit') {
        const opp = match.p1.ownerId === att.ownerId ? match.p2 : match.p1;
        opp.pendingAction = opp.pendingAction ?? { type: 'move', moveIndex: 0 };
      }
      this.broadcastMatch(match);
      if (match.p1.pendingAction && match.p2.pendingAction) {
        await this.resolveTurn(match);
      }
    }
  }

  /**
   * @brief Cleans up closed sockets and broadcasts updated lobby presence.
   * @param ws Closed WebSocket.
   */
  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // Ignore close errors
    }
    this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
  }
}
