/**
 * @file worker/pokemonArena.ts
 * @brief Cloudflare Durable Object managing real-time PvP lobby presence, duel challenges, and alternating turn-based battles.
 * @details Supports strict alternating turns (faster Pokémon goes first), 30-second AFK turn timeout via Durable Object alarms,
 *          and instant forfeit at any moment regardless of turn ownership.
 */

import type {
  PokemonArenaClientMessage,
  PokemonArenaServerEvent,
  PokemonOnlineTrainer,
  PokemonOwnedInstance,
  PokemonPvpMatchSnapshot,
  PokemonPvpTurnAction,
} from '../shared/types';
import { ABILITY_CATALOG, BAG_ITEM_CATALOG, computeBattleDamage, formatAbilityName } from '../src/pokemon/pokemonEngine';
import { loadOrCreatePokemonTrainer, recordPokemonPvpOutcome } from './pokemon';

const PVP_TURN_TIMEOUT_MS = 30_000;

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
}

interface ActivePvpMatch {
  matchId: string;
  turn: number;
  status: 'active' | 'finished';
  winnerOwnerId: string | null;
  currentTurnOwnerId: string;
  turnDeadlineMs: number;
  p1: ActiveFighterState;
  p2: ActiveFighterState;
  logs: string[];
}

interface ArenaEnv {
  DB: D1Database;
}

/**
 * @brief Durable Object hub for real-time Pokémon PvP Lobby & Alternating Turn-Based Duels.
 */
export class PokemonArenaDO {
  private readonly state: DurableObjectState;
  private readonly env: ArenaEnv;
  private readonly challenges = new Map<string, PendingChallenge>();
  private readonly matches = new Map<string, ActivePvpMatch>();
  private hydrated = false;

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
   * @brief Restores persisted active PvP matches from Durable Object storage after hibernation/restart.
   */
  private async ensureHydrated(): Promise<void> {
    if (this.hydrated) return;
    this.hydrated = true;
    const stored = await this.state.storage.get<ActivePvpMatch[]>('active_matches');
    if (Array.isArray(stored)) {
      for (const m of stored) {
        if (m && m.matchId && m.status === 'active') {
          this.matches.set(m.matchId, m);
        }
      }
    }
  }

  /**
   * @brief Persists active PvP matches and updates the Durable Object alarm for the earliest 30s turn deadline.
   */
  private async persistAndScheduleAlarm(): Promise<void> {
    const active = Array.from(this.matches.values()).filter((m) => m.status === 'active');
    await this.state.storage.put('active_matches', active);
    if (active.length === 0) {
      await this.state.storage.deleteAlarm();
      return;
    }
    const earliest = Math.min(...active.map((m) => m.turnDeadlineMs));
    await this.state.storage.setAlarm(earliest);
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
      currentTurnOwnerId: match.currentTurnOwnerId,
      turnDeadlineMs: match.turnDeadlineMs,
      serverNowMs: Date.now(),
      you: {
        ownerId: you.ownerId,
        username: you.username,
        displayName: you.displayName,
        party: you.party,
        activeIndex: you.activeIndex,
        submittedTurn: match.status === 'active' && match.currentTurnOwnerId !== you.ownerId,
      },
      opponent: {
        ownerId: opp.ownerId,
        username: opp.username,
        displayName: opp.displayName,
        party: opp.party,
        activeIndex: opp.activeIndex,
        submittedTurn: match.status === 'active' && match.currentTurnOwnerId !== opp.ownerId,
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
   * @brief Finalizes an active match due to forfeit, KO, or 30-second AFK timeout.
   * @param match ActivePvpMatch to finish.
   * @param winner Winning fighter.
   * @param loser Losing fighter.
   * @param reasonLog Descriptive finish log line.
   */
  private async finishMatch(
    match: ActivePvpMatch,
    winner: ActiveFighterState,
    loser: ActiveFighterState,
    reasonLog: string,
  ): Promise<void> {
    if (match.status === 'finished') return;
    match.status = 'finished';
    match.winnerOwnerId = winner.ownerId;
    match.logs = [reasonLog, ...match.logs].slice(0, 30);
    this.setOwnerInMatch(match.p1.ownerId, false);
    this.setOwnerInMatch(match.p2.ownerId, false);
    this.matches.delete(match.matchId);
    await this.persistAndScheduleAlarm();
    await recordPokemonPvpOutcome(this.env.DB, winner.ownerId, loser.ownerId);
    this.broadcastMatch(match);
    this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
  }

  /**
   * @brief Checks and resolves any active match whose 30-second turn deadline has expired.
   * @param targetMatchId Optional specific match ID to check immediately.
   */
  private async checkAndResolveTimeouts(targetMatchId?: string): Promise<void> {
    const now = Date.now();
    for (const match of Array.from(this.matches.values())) {
      if (match.status !== 'active') continue;
      if (targetMatchId && match.matchId !== targetMatchId) continue;
      if (now < match.turnDeadlineMs) continue;

      const afkPlayer = match.currentTurnOwnerId === match.p1.ownerId ? match.p1 : match.p2;
      const winner = afkPlayer === match.p1 ? match.p2 : match.p1;
      await this.finishMatch(
        match,
        winner,
        afkPlayer,
        `⏰ ${afkPlayer.displayName} quá 30s không hành động (AFK)! ${winner.displayName} chiến thắng!`,
      );
    }
  }

  /**
   * @brief Durable Object alarm handler enforcing 30-second AFK turn timeouts.
   */
  async alarm(): Promise<void> {
    await this.ensureHydrated();
    await this.checkAndResolveTimeouts();
    await this.persistAndScheduleAlarm();
  }

  /**
   * @brief Executes one alternating turn action (attack or switch) for the active turn owner.
   * @param match ActivePvpMatch.
   * @param actor Fighter taking their turn.
   * @param opponent Opposing fighter.
   * @param action Move or switch command.
   */
  private async executeAlternatingTurn(
    match: ActivePvpMatch,
    actor: ActiveFighterState,
    opponent: ActiveFighterState,
    action: Extract<PokemonPvpTurnAction, { type: 'move' | 'switch' }>,
  ): Promise<void> {
    const turnLogs: string[] = [];

    if (action.type === 'switch') {
      const target = actor.party[action.partyIndex];
      if (!target || target.hp <= 0) {
        this.emit({ type: 'pvp_error', error: 'Không thể đổi sang Pokémon này.' }, actor.ownerId);
        return;
      }
      actor.activeIndex = action.partyIndex;
      turnLogs.push(`${actor.displayName} đổi ra ${target.name.toUpperCase()}!`);
    } else {
      const atkMon = actor.party[actor.activeIndex];
      const defMon = opponent.party[opponent.activeIndex];
      if (!atkMon || !defMon || atkMon.hp <= 0 || defMon.hp <= 0) return;

      const move = atkMon.moves[action.moveIndex] ?? atkMon.moves[0];
      if (!move) return;

      const res = computeBattleDamage(atkMon, defMon, move);
      if (!res.hit) {
        turnLogs.push(`${actor.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name} nhưng trượt!`);
      } else if (res.absorbedHeal && res.absorbedHeal > 0) {
        defMon.hp = Math.min(defMon.maxHp, defMon.hp + res.absorbedHeal);
        turnLogs.push(
          `${opponent.displayName}'s ${defMon.name.toUpperCase()} hấp thụ ${move.name} hồi +${res.absorbedHeal} HP [${formatAbilityName(defMon.ability)}]!`,
        );
      } else {
        defMon.hp = Math.max(0, defMon.hp - res.damage);
        const eff =
          res.effectiveness >= 2
            ? ' (Siêu hiệu quả!)'
            : res.effectiveness === 0
              ? ' (Vô hiệu!)'
              : res.effectiveness < 1
                ? ' (Giảm dmg)'
                : '';
        const sturdyNote = res.sturdyTriggered ? ' [Sturdy 1 HP!]' : '';
        turnLogs.push(
          `${actor.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name} gây ${res.damage} dmg${eff}${sturdyNote}.`,
        );

        if (res.contactRecoil && res.contactRecoil > 0) {
          atkMon.hp = Math.max(0, atkMon.hp - res.contactRecoil);
          turnLogs.push(
            `${actor.displayName}'s ${atkMon.name.toUpperCase()} chịu -${res.contactRecoil} dmg phản đòn từ ${formatAbilityName(defMon.ability)}!`,
          );
        }

        if (defMon.hp <= 0) {
          turnLogs.push(`${opponent.displayName}'s ${defMon.name.toUpperCase()} đã gục!`);
          const nextAlive = opponent.party.findIndex((p) => p.hp > 0);
          if (nextAlive >= 0) {
            opponent.activeIndex = nextAlive;
            turnLogs.push(`${opponent.displayName} tung ra ${opponent.party[nextAlive]!.name.toUpperCase()}!`);
          }
        }
      }

      if (atkMon.hp > 0) {
        const heldSpec = atkMon.heldItem ? BAG_ITEM_CATALOG[atkMon.heldItem] : undefined;
        if (heldSpec?.heldCategory === 'leftovers' && atkMon.hp < atkMon.maxHp) {
          const heal = Math.max(1, Math.round(atkMon.maxHp * 0.08));
          atkMon.hp = Math.min(atkMon.maxHp, atkMon.hp + heal);
          turnLogs.push(`${atkMon.name.toUpperCase()} hồi +${heal} HP nhờ ${heldSpec.name}.`);
        }
        const abSpec = atkMon.ability ? ABILITY_CATALOG[atkMon.ability] : undefined;
        if (abSpec?.endTurnHealFraction && atkMon.hp < atkMon.maxHp) {
          const heal = Math.max(1, Math.round(atkMon.maxHp * abSpec.endTurnHealFraction));
          atkMon.hp = Math.min(atkMon.maxHp, atkMon.hp + heal);
          turnLogs.push(`${atkMon.name.toUpperCase()} hồi +${heal} HP nhờ ${abSpec.name}.`);
        }
      }
    }

    const actorAlive = actor.party.some((p) => p.hp > 0);
    const oppAlive = opponent.party.some((p) => p.hp > 0);
    if (!actorAlive || !oppAlive) {
      const winner = oppAlive ? opponent : actor;
      const loser = oppAlive ? actor : opponent;
      match.logs = [...turnLogs, ...match.logs].slice(0, 30);
      await this.finishMatch(match, winner, loser, `Trận PvP kết thúc! ${winner.displayName} chiến thắng!`);
      return;
    }

    match.turn += 1;
    match.currentTurnOwnerId = opponent.ownerId;
    match.turnDeadlineMs = Date.now() + PVP_TURN_TIMEOUT_MS;
    match.logs = [...turnLogs, ...match.logs].slice(0, 30);
    await this.persistAndScheduleAlarm();
    this.broadcastMatch(match);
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
    await this.ensureHydrated();
    await this.checkAndResolveTimeouts();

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

    const activeMatch = Array.from(this.matches.values()).find(
      (m) => m.status === 'active' && (m.p1.ownerId === ownerId || m.p2.ownerId === ownerId),
    );

    const att: SocketAttachment = {
      ownerId,
      username,
      displayName,
      leadName: lead?.name ?? 'no-starter',
      leadLevel: lead?.level ?? 0,
      partyCount: availableParty.length,
      pvpWins: trainer.pvpWins,
      pvpLosses: trainer.pvpLosses,
      inMatch: Boolean(activeMatch),
    };
    server.serializeAttachment(att);

    if (activeMatch) {
      server.send(
        JSON.stringify({
          type: 'pvp_match_state',
          match: this.toMatchSnapshot(activeMatch, ownerId),
        } satisfies PokemonArenaServerEvent),
      );
    }

    this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * @brief Processes inbound WebSocket messages from connected Pokémon trainers.
   * @param ws Source WebSocket.
   * @param rawMessage Serialized JSON payload.
   */
  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    await this.ensureHydrated();
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    let msg: PokemonArenaClientMessage;
    try {
      msg = JSON.parse(
        typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage),
      ) as PokemonArenaClientMessage;
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      await this.checkAndResolveTimeouts();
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

      const p1Ready = healCopy(p1Party);
      const p2Ready = healCopy(p2Party);
      const p1Spe =
        (p1Ready[0]?.spe ?? 0) +
        (p1Ready[0]?.ability ? (ABILITY_CATALOG[p1Ready[0].ability]?.speedPriorityBonus ?? 0) * 1000 : 0);
      const p2Spe =
        (p2Ready[0]?.spe ?? 0) +
        (p2Ready[0]?.ability ? (ABILITY_CATALOG[p2Ready[0].ability]?.speedPriorityBonus ?? 0) * 1000 : 0);
      const firstOwnerId = p1Spe >= p2Spe ? challenger.ownerId : att.ownerId;
      const firstDisplay = firstOwnerId === challenger.ownerId ? challenger.displayName : att.displayName;

      const matchId = `match-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const match: ActivePvpMatch = {
        matchId,
        turn: 1,
        status: 'active',
        winnerOwnerId: null,
        currentTurnOwnerId: firstOwnerId,
        turnDeadlineMs: Date.now() + PVP_TURN_TIMEOUT_MS,
        p1: {
          ownerId: challenger.ownerId,
          username: challenger.username,
          displayName: challenger.displayName,
          party: p1Ready,
          activeIndex: 0,
        },
        p2: {
          ownerId: att.ownerId,
          username: att.username,
          displayName: att.displayName,
          party: p2Ready,
          activeIndex: 0,
        },
        logs: [`Trận PvP bắt đầu: ${challenger.displayName} vs ${att.displayName}! ${firstDisplay} đi trước!`],
      };
      this.matches.set(matchId, match);
      this.setOwnerInMatch(ch.fromOwnerId, true);
      this.setOwnerInMatch(att.ownerId, true);
      await this.persistAndScheduleAlarm();
      this.broadcastMatch(match);
      this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
      return;
    }

    if (msg.type === 'claim_afk_timeout') {
      await this.checkAndResolveTimeouts(msg.matchId);
      return;
    }

    if (msg.type === 'submit_turn') {
      const match = this.matches.get(msg.matchId);
      if (!match) {
        if (msg.action.type === 'forfeit') {
          this.setOwnerInMatch(att.ownerId, false);
          this.emit({ type: 'pvp_error', error: 'Trận đấu đã kết thúc hoặc hết hạn. Đã đưa bạn về Lobby.' }, att.ownerId);
          this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
        }
        return;
      }
      if (match.status !== 'active') return;

      const actor = match.p1.ownerId === att.ownerId ? match.p1 : match.p2.ownerId === att.ownerId ? match.p2 : null;
      if (!actor) return;
      const opponent = actor === match.p1 ? match.p2 : match.p1;

      if (msg.action.type === 'forfeit') {
        await this.finishMatch(
          match,
          opponent,
          actor,
          `${actor.displayName} đã đầu hàng! ${opponent.displayName} chiến thắng!`,
        );
        return;
      }

      await this.checkAndResolveTimeouts(match.matchId);
      if (match.status !== 'active') return;

      if (match.currentTurnOwnerId !== att.ownerId) {
        this.emit({ type: 'pvp_error', error: 'Chưa tới lượt của bạn! Hãy chờ đối thủ hành động.' }, att.ownerId);
        return;
      }

      await this.executeAlternatingTurn(match, actor, opponent, msg.action);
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
