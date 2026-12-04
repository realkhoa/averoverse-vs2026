/**
 * @file worker/pokemonArena.ts
 * @brief Cloudflare Durable Object managing real-time PvP lobby presence, duel challenges, and alternating turn-based battles.
 * @details Supports strict alternating turns (faster Pokémon goes first via effective Speed & abilities),
 *          full Status Conditions, Stat Stages (-6..+6), Weather & Terrain, Protect, Drain/Recoil, Multi-Hit,
 *          Mega Evolution, 30-second AFK turn timeout via Durable Object alarms, and instant forfeit.
 */

import type {
  PokemonArenaClientMessage,
  PokemonArenaServerEvent,
  PokemonOnlineTrainer,
  PokemonOwnedInstance,
  PokemonPvpMatchSnapshot,
  PokemonPvpTurnAction,
  PokemonSideEffects,
  PokemonStatStages,
  PokemonTerrain,
  PokemonVolatileState,
  PokemonWeather,
} from '../shared/types';
import {
  ABILITY_CATALOG,
  applyAutoHeldBerry,
  applyCompetitiveMoveEffect,
  applyDamageWithSubstitute,
  applyEndOfTurnEffects,
  applyEntryHazards,
  applyMegaEvolution,
  applyStageDeltas,
  applyVolatileEndOfTurn,
  capPokemonForCompetitiveBattle,
  clampStage,
  computeBattleDamage,
  createBattleFieldForMatch,
  createEmptySideEffects,
  createEmptyStages,
  createEmptyVolatileState,
  formatAbilityName,
  getBattleTypeMultiplier,
  getEffectiveSpeed,
  resolvePreMoveStatus,
  resolveVolatilePreMove,
  TERA_ORB_ITEM_KEY,
  TERA_ORB_PRICE_YEN,
  tickSideScreens,
} from '../src/pokemon/pokemonEngine';
import { loadOrCreatePokemonTrainer, recordPokemonPvpOutcome, savePokemonTrainer } from './pokemon';
import { PokeArenaRoomHandler } from './pokeArenaRoom';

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
  pvpElo?: number;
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
  weather: PokemonWeather;
  weatherTurns: number;
  terrain: PokemonTerrain;
  terrainTurns: number;
  p1Stages: PokemonStatStages;
  p2Stages: PokemonStatStages;
  p1Protected?: boolean;
  p2Protected?: boolean;
  p1Side: PokemonSideEffects;
  p2Side: PokemonSideEffects;
  p1Volatile: PokemonVolatileState;
  p2Volatile: PokemonVolatileState;
  p1TeraUid?: string | null;
  p1TeraType?: string | null;
  p2TeraUid?: string | null;
  p2TeraType?: string | null;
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
  private readonly pokeArenaRoom: PokeArenaRoomHandler;
  private hydrated = false;

  /**
   * @brief Constructs a PokemonArenaDO instance.
   * @param state DurableObjectState provided by Cloudflare Workers runtime.
   * @param env Worker environment containing D1 binding.
   */
  constructor(state: DurableObjectState, env: ArenaEnv) {
    this.state = state;
    this.env = env;
    this.pokeArenaRoom = new PokeArenaRoomHandler(state);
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
          m.weather = m.weather ?? 'none';
          m.weatherTurns = m.weatherTurns ?? 0;
          m.terrain = m.terrain ?? 'none';
          m.terrainTurns = m.terrainTurns ?? 0;
          m.p1Stages = m.p1Stages ?? createEmptyStages();
          m.p2Stages = m.p2Stages ?? createEmptyStages();
          m.p1Side = m.p1Side ?? createEmptySideEffects();
          m.p2Side = m.p2Side ?? createEmptySideEffects();
          m.p1Volatile = m.p1Volatile ?? createEmptyVolatileState();
          m.p2Volatile = m.p2Volatile ?? createEmptyVolatileState();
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
        pvpElo: att.pvpElo ?? 1000,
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
    const isP1 = match.p1.ownerId === viewerOwnerId;
    const you = isP1 ? match.p1 : match.p2;
    const opp = isP1 ? match.p2 : match.p1;
    const youActive = you.party[you.activeIndex];
    const oppActive = opp.party[opp.activeIndex];
    const youTeraUid = isP1 ? match.p1TeraUid : match.p2TeraUid;
    const oppTeraUid = isP1 ? match.p2TeraUid : match.p1TeraUid;
    return {
      matchId: match.matchId,
      turn: match.turn,
      status: match.status,
      winnerOwnerId: match.winnerOwnerId,
      currentTurnOwnerId: match.currentTurnOwnerId,
      turnDeadlineMs: match.turnDeadlineMs,
      serverNowMs: Date.now(),
      weather: match.weather,
      weatherTurns: match.weatherTurns,
      terrain: match.terrain,
      terrainTurns: match.terrainTurns,
      youStages: isP1 ? match.p1Stages : match.p2Stages,
      oppStages: isP1 ? match.p2Stages : match.p1Stages,
      youSide: isP1 ? match.p1Side : match.p2Side,
      oppSide: isP1 ? match.p2Side : match.p1Side,
      youVolatile: isP1 ? match.p1Volatile : match.p2Volatile,
      oppVolatile: isP1 ? match.p2Volatile : match.p1Volatile,
      youTerastallized: Boolean(youTeraUid && youActive && youTeraUid === youActive.uid),
      oppTerastallized: Boolean(oppTeraUid && oppActive && oppTeraUid === oppActive.uid),
      youTeraType: (isP1 ? match.p1TeraType : match.p2TeraType) ?? youActive?.teraType ?? youActive?.types[0] ?? null,
      oppTeraType: (isP1 ? match.p2TeraType : match.p1TeraType) ?? oppActive?.teraType ?? oppActive?.types[0] ?? null,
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
    this.setOwnerInMatch(match.p1.ownerId, false);
    this.setOwnerInMatch(match.p2.ownerId, false);
    this.matches.delete(match.matchId);
    const eloRes = await recordPokemonPvpOutcome(this.env.DB, winner.ownerId, loser.ownerId);
    for (const ws of this.state.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att) continue;
      if (att.ownerId === winner.ownerId) {
        ws.serializeAttachment({
          ...att,
          pvpWins: att.pvpWins + 1,
          pvpElo: eloRes.winnerElo,
          inMatch: false,
        });
      } else if (att.ownerId === loser.ownerId) {
        ws.serializeAttachment({
          ...att,
          pvpLosses: att.pvpLosses + 1,
          pvpElo: eloRes.loserElo,
          inMatch: false,
        });
      }
    }
    match.logs = [`${reasonLog} (+${eloRes.delta} ELO -> ${eloRes.winnerElo})`, ...match.logs].slice(0, 30);
    await this.persistAndScheduleAlarm();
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
    if (await this.pokeArenaRoom.hasPersistedRoom()) {
      await this.pokeArenaRoom.alarm();
      return;
    }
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
    const actorIsP1 = actor === match.p1;
    const actorStages = actorIsP1 ? match.p1Stages : match.p2Stages;
    const oppStages = actorIsP1 ? match.p2Stages : match.p1Stages;
    const actorSide = actorIsP1 ? match.p1Side : match.p2Side;
    const oppSide = actorIsP1 ? match.p2Side : match.p1Side;
    let actorVolatile = actorIsP1 ? match.p1Volatile : match.p2Volatile;
    let oppVolatile = actorIsP1 ? match.p2Volatile : match.p1Volatile;
    const oppProtected = actorIsP1 ? Boolean(match.p2Protected) : Boolean(match.p1Protected);

    // Clear actor's own Protect when their new turn executes
    if (actorIsP1) match.p1Protected = false;
    else match.p2Protected = false;

    if (action.type === 'switch') {
      const target = actor.party[action.partyIndex];
      if (!target || target.hp <= 0) {
        this.emit({ type: 'pvp_error', error: 'Không thể đổi sang Pokémon này.' }, actor.ownerId);
        return;
      }
      const outgoing = actor.party[actor.activeIndex];
      if (outgoing && outgoing.ability === 'natural-cure') {
        outgoing.status = null;
        outgoing.statusTurns = 0;
      }
      actor.activeIndex = action.partyIndex;
      if (actorIsP1) {
        match.p1Stages = createEmptyStages();
        match.p1Volatile = createEmptyVolatileState();
        actorVolatile = match.p1Volatile;
      } else {
        match.p2Stages = createEmptyStages();
        match.p2Volatile = createEmptyVolatileState();
        actorVolatile = match.p2Volatile;
      }
      const freshStages = actorIsP1 ? match.p1Stages : match.p2Stages;
      const hazardLogs = applyEntryHazards(target, actorSide, freshStages, getBattleTypeMultiplier);

      const oppMon = opponent.party[opponent.activeIndex];
      const notes = [...hazardLogs];
      if (oppMon) {
        const entry = createBattleFieldForMatch(target, oppMon);
        if (entry.field.weather !== 'none') {
          match.weather = entry.field.weather;
          match.weatherTurns = 5;
        }
        if (entry.field.terrain !== 'none') {
          match.terrain = entry.field.terrain;
          match.terrainTurns = 5;
        }
        if (entry.field.enemyStages.atk < 0) {
          oppStages.atk = clampStage(oppStages.atk + entry.field.enemyStages.atk);
        }
        if (entry.entryLogs.length > 0) notes.push(entry.entryLogs[0]!);
      }
      notes.push(...applyAutoHeldBerry(target, actorVolatile));
      const entryNote = notes.length > 0 ? ` | ${notes.join(' | ')}` : '';
      turnLogs.push(`${actor.displayName} đổi ra ${target.name.toUpperCase()}!${entryNote}`);
    } else {
      const atkMon = actor.party[actor.activeIndex];
      const defMon = opponent.party[opponent.activeIndex];
      if (!atkMon || !defMon || atkMon.hp <= 0 || defMon.hp <= 0) return;

      const move = atkMon.moves[action.moveIndex] ?? atkMon.moves[0];
      if (!move) return;

      const pre = resolvePreMoveStatus(atkMon, move);
      atkMon.status = pre.statusAfter;
      atkMon.statusTurns = pre.turnsAfter;
      turnLogs.push(...pre.logs);

      let canExecute = pre.canAct;
      if (canExecute) {
        const preVol = resolveVolatilePreMove(atkMon, actorVolatile, move);
        turnLogs.push(...preVol.logs);
        canExecute = preVol.canAct;
      }

      if (canExecute) {
        const atkTeraUid = actorIsP1 ? match.p1TeraUid : match.p2TeraUid;
        const defTeraUid = actorIsP1 ? match.p2TeraUid : match.p1TeraUid;
        const res = computeBattleDamage(
          {
            ...atkMon,
            stages: actorStages,
            isTerastallized: Boolean(atkTeraUid && atkTeraUid === atkMon.uid),
            teraType: (actorIsP1 ? match.p1TeraType : match.p2TeraType) ?? atkMon.teraType,
          },
          {
            ...defMon,
            stages: oppStages,
            isTerastallized: Boolean(defTeraUid && defTeraUid === defMon.uid),
            teraType: (actorIsP1 ? match.p2TeraType : match.p1TeraType) ?? defMon.teraType,
          },
          move,
          Math.random,
          {
            weather: match.weather,
            terrain: match.terrain,
            defenderProtected: oppProtected,
            defenderSide: oppSide,
            defenderFocusSashUsed: oppVolatile.focusSashUsed,
            defenderSubstituteActive: oppVolatile.substituteHp > 0,
          },
        );
        if (!res.hit) {
          turnLogs.push(`${actor.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name} nhưng trượt!`);
        } else if (res.blockedByProtect) {
          turnLogs.push(`🛡 ${opponent.displayName}'s ${defMon.name.toUpperCase()} đỡ hoàn toàn ${move.name} bằng Protect!`);
        } else if (res.protectedSelf) {
          if (actorIsP1) match.p1Protected = true;
          else match.p2Protected = true;
          turnLogs.push(`🛡 ${actor.displayName}'s ${atkMon.name.toUpperCase()} dựng khiên Protect!`);
        } else if (res.absorbedHeal && res.absorbedHeal > 0) {
          defMon.hp = Math.min(defMon.maxHp, defMon.hp + res.absorbedHeal);
          turnLogs.push(
            `${opponent.displayName}'s ${defMon.name.toUpperCase()} hấp thụ ${move.name} hồi +${res.absorbedHeal} HP [${formatAbilityName(defMon.ability)}]!`,
          );
        } else {
          if (res.selfHeal && res.selfHeal > 0) {
            atkMon.hp = Math.min(atkMon.maxHp, atkMon.hp + res.selfHeal);
            turnLogs.push(`${actor.displayName}'s ${atkMon.name.toUpperCase()} hồi +${res.selfHeal} HP!`);
          }
          if (res.weatherSet) {
            match.weather = res.weatherSet;
            match.weatherTurns = 5;
            turnLogs.push(`🌤 Thời tiết chuyển sang ${res.weatherSet.toUpperCase()}!`);
          }
          if (res.terrainSet) {
            match.terrain = res.terrainSet;
            match.terrainTurns = 5;
            turnLogs.push(`🌍 Địa hình chuyển sang ${res.terrainSet.toUpperCase()} Terrain!`);
          }
          if (res.damage > 0) {
            const hitOut = applyDamageWithSubstitute({
              defender: defMon,
              defenderVolatile: oppVolatile,
              attackerAbility: atkMon.ability,
              damage: res.damage,
              focusSashTriggered: res.focusSashTriggered,
            });
            const eff =
              res.effectiveness >= 2
                ? ' (Siêu hiệu quả!)'
                : res.effectiveness === 0
                  ? ' (Vô hiệu!)'
                  : res.effectiveness < 1
                    ? ' (Giảm dmg)'
                    : '';
            const hitTag = res.hitsCount ? ` [${res.hitsCount} hits]` : '';
            const sturdyNote = res.sturdyTriggered ? ' [Sturdy 1 HP!]' : '';
            turnLogs.push(
              `${actor.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name} gây ${res.damage} dmg${hitTag}${eff}${sturdyNote}.`,
            );
            turnLogs.push(...hitOut.logs);
          }

          const compLogs = applyCompetitiveMoveEffect({
            move,
            attacker: atkMon,
            defender: defMon,
            attackerSide: actorSide,
            defenderSide: oppSide,
            attackerVolatile: actorVolatile,
            defenderVolatile: oppVolatile,
            defenderStages: oppStages,
            weather: match.weather,
            damageDealt: res.damage,
          });
          turnLogs.push(...compLogs);

          if (
            res.damage === 0 &&
            compLogs.length === 0 &&
            move.category === 'status' &&
            !res.selfHeal &&
            !res.weatherSet &&
            !res.terrainSet &&
            !res.selfStageDeltas &&
            !res.targetStageDeltas &&
            !res.appliedStatus
          ) {
            turnLogs.push(`${actor.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name}!`);
          }

          const sLog = applyStageDeltas(atkMon, actorStages, res.selfStageDeltas, false);
          if (sLog) turnLogs.push(`📈 ${sLog}`);
          const tLog = applyStageDeltas(defMon, oppStages, res.targetStageDeltas, true);
          if (tLog) turnLogs.push(`📉 ${tLog}`);

          if (res.appliedStatus && defMon.hp > 0) {
            defMon.status = res.appliedStatus;
            defMon.statusTurns = res.appliedStatus === 'sleep' ? 2 : 0;
            turnLogs.push(`⚡ ${defMon.name.toUpperCase()} dính ${res.appliedStatus.toUpperCase()}!`);
          }
          if (res.drainHeal && res.drainHeal > 0) {
            atkMon.hp = Math.min(atkMon.maxHp, atkMon.hp + res.drainHeal);
            turnLogs.push(`💉 ${atkMon.name.toUpperCase()} hút +${res.drainHeal} HP!`);
          }
          if (res.drainBackfire && res.drainBackfire > 0) {
            atkMon.hp = Math.max(0, atkMon.hp - res.drainBackfire);
            turnLogs.push(`☣ ${atkMon.name.toUpperCase()} mất -${res.drainBackfire} HP (Liquid Ooze)!`);
          }
          if (res.recoilDamage && res.recoilDamage > 0) {
            atkMon.hp = Math.max(0, atkMon.hp - res.recoilDamage);
            turnLogs.push(`💥 ${atkMon.name.toUpperCase()} chịu -${res.recoilDamage} dmg phản lực!`);
          }
          if (res.lifeOrbRecoil && res.lifeOrbRecoil > 0) {
            atkMon.hp = Math.max(0, atkMon.hp - res.lifeOrbRecoil);
            turnLogs.push(`💎 ${atkMon.name.toUpperCase()} mất -${res.lifeOrbRecoil} HP do Life Orb!`);
          }
          if (res.contactRecoil && res.contactRecoil > 0) {
            atkMon.hp = Math.max(0, atkMon.hp - res.contactRecoil);
            turnLogs.push(
              `${actor.displayName}'s ${atkMon.name.toUpperCase()} chịu -${res.contactRecoil} dmg phản đòn từ ${formatAbilityName(defMon.ability) || 'Rocky Helmet'}!`,
            );
          }

          turnLogs.push(...applyAutoHeldBerry(defMon, oppVolatile));
          turnLogs.push(...applyAutoHeldBerry(atkMon, actorVolatile));

          if (defMon.hp <= 0) {
            turnLogs.push(`${opponent.displayName}'s ${defMon.name.toUpperCase()} đã gục!`);
            if (atkMon.hp > 0 && (atkMon.ability === 'moxie' || atkMon.ability === 'chilling-neigh')) {
              actorStages.atk = clampStage(actorStages.atk + 1);
              turnLogs.push(`📈 ${atkMon.name.toUpperCase()} [${formatAbilityName(atkMon.ability)}] +1 ATK!`);
            } else if (atkMon.hp > 0 && atkMon.ability === 'grim-neigh') {
              actorStages.spa = clampStage(actorStages.spa + 1);
              turnLogs.push(`📈 ${atkMon.name.toUpperCase()} [Grim Neigh] +1 SPA!`);
            }
            const nextAlive = opponent.party.findIndex((p) => p.hp > 0);
            if (nextAlive >= 0) {
              opponent.activeIndex = nextAlive;
              if (actorIsP1) {
                match.p2Stages = createEmptyStages();
                match.p2Volatile = createEmptyVolatileState();
                oppVolatile = match.p2Volatile;
              } else {
                match.p1Stages = createEmptyStages();
                match.p1Volatile = createEmptyVolatileState();
                oppVolatile = match.p1Volatile;
              }
              const freshOppStages = actorIsP1 ? match.p2Stages : match.p1Stages;
              const switchHazardLogs = applyEntryHazards(
                opponent.party[nextAlive]!,
                oppSide,
                freshOppStages,
                getBattleTypeMultiplier,
              );
              const berryLogs = applyAutoHeldBerry(opponent.party[nextAlive]!, oppVolatile);
              turnLogs.push(
                `${opponent.displayName} tung ra ${opponent.party[nextAlive]!.name.toUpperCase()}!`,
                ...switchHazardLogs,
                ...berryLogs,
              );
            }
          }
        }
      }

      if (atkMon.hp > 0) {
        turnLogs.push(...applyEndOfTurnEffects(atkMon, actorStages, match.weather, match.terrain));
        turnLogs.push(...applyVolatileEndOfTurn(atkMon, defMon, actorVolatile));
        turnLogs.push(...applyAutoHeldBerry(atkMon, actorVolatile));
      }
      turnLogs.push(...tickSideScreens(actorSide, actor.displayName));
      if (match.weather !== 'none') {
        match.weatherTurns = Math.max(0, match.weatherTurns - 1);
        if (match.weatherTurns === 0) match.weather = 'none';
      }
      if (match.terrain !== 'none') {
        match.terrainTurns = Math.max(0, match.terrainTurns - 1);
        if (match.terrainTurns === 0) match.terrain = 'none';
      }
    }

    // Clear opponent protect flag after turn closes if unused, or keep until opponent acts
    if (actorIsP1) match.p2Protected = false;
    else match.p1Protected = false;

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
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/pokearena/') || url.pathname === '/pokearena-snapshot') {
      return this.pokeArenaRoom.fetch(request);
    }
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
      pvpElo: trainer.pvpElo ?? 1000,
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
    const maybePokeArena = ws.deserializeAttachment() as { kind?: string } | null;
    if (maybePokeArena?.kind === 'pokearena') {
      await this.pokeArenaRoom.webSocketMessage(ws, rawMessage);
      return;
    }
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
        pvpElo: msg.pvpElo ?? att.pvpElo ?? 1000,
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
        party.map((m) => {
          const capped = capPokemonForCompetitiveBattle(m);
          return {
            ...capped,
            hp: capped.maxHp,
            status: null,
            statusTurns: 0,
            moves: capped.moves.map((mv) => ({ ...mv, pp: mv.maxPp })),
          };
        });

      const p1Ready = healCopy(p1Party);
      const p2Ready = healCopy(p2Party);
      const initField = createBattleFieldForMatch(p1Ready[0]!, p2Ready[0]!);
      const p1Spe =
        getEffectiveSpeed(p1Ready[0]!, initField.field.playerStages, initField.field.weather, initField.field.terrain) +
        (p1Ready[0]?.ability ? (ABILITY_CATALOG[p1Ready[0].ability]?.speedPriorityBonus ?? 0) * 1000 : 0);
      const p2Spe =
        getEffectiveSpeed(p2Ready[0]!, initField.field.enemyStages, initField.field.weather, initField.field.terrain) +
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
        weather: initField.field.weather,
        weatherTurns: initField.field.weatherTurns,
        terrain: initField.field.terrain,
        terrainTurns: initField.field.terrainTurns,
        p1Stages: initField.field.playerStages,
        p2Stages: initField.field.enemyStages,
        p1Side: initField.field.playerSide ?? createEmptySideEffects(),
        p2Side: initField.field.enemySide ?? createEmptySideEffects(),
        p1Volatile: initField.field.playerVolatile ?? createEmptyVolatileState(),
        p2Volatile: initField.field.enemyVolatile ?? createEmptyVolatileState(),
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
        logs: [
          `Trận PvP bắt đầu: ${challenger.displayName} vs ${att.displayName}! ${firstDisplay} đi trước!`,
          ...initField.entryLogs,
        ],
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

      if (msg.action.type === 'mega_evolve') {
        const activeMon = actor.party[actor.activeIndex];
        if (!activeMon) return;
        const megaRes = applyMegaEvolution(activeMon);
        if (!megaRes.ok) {
          this.emit({ type: 'pvp_error', error: megaRes.log }, att.ownerId);
          return;
        }
        actor.party[actor.activeIndex] = capPokemonForCompetitiveBattle(megaRes.mon);
        const oppMon = opponent.party[opponent.activeIndex];
        let extraNote = '';
        if (oppMon) {
          const entry = createBattleFieldForMatch(megaRes.mon, oppMon);
          if (entry.field.weather !== 'none') {
            match.weather = entry.field.weather;
            match.weatherTurns = 5;
          }
          if (entry.entryLogs.length > 0) extraNote = ` | ${entry.entryLogs[0]}`;
        }
        match.logs = [`${megaRes.log}${extraNote}`, ...match.logs].slice(0, 30);
        await this.persistAndScheduleAlarm();
        this.broadcastMatch(match);
        return;
      }

      if (msg.action.type === 'terastallize') {
        const activeMon = actor.party[actor.activeIndex];
        if (!activeMon || activeMon.hp <= 0) {
          this.emit({ type: 'pvp_error', error: 'Không có Pokémon hợp lệ để Terastallize.' }, att.ownerId);
          return;
        }
        const actorIsP1 = actor === match.p1;
        const alreadyUsed = actorIsP1 ? Boolean(match.p1TeraUid) : Boolean(match.p2TeraUid);
        if (alreadyUsed) {
          this.emit({ type: 'pvp_error', error: 'Mỗi trận PvP chỉ được kích hoạt Terastal 1 lần!' }, att.ownerId);
          return;
        }
        const trainerState = await loadOrCreatePokemonTrainer(
          this.env.DB,
          att.ownerId,
          att.username,
          att.displayName,
        );
        const orbCount = trainerState.bag.items?.[TERA_ORB_ITEM_KEY] ?? 0;
        if (orbCount <= 0) {
          this.emit(
            {
              type: 'pvp_error',
              error: `Cần 1x Tera Orb trong Bag (mua tại PokéMart ${TERA_ORB_PRICE_YEN.toLocaleString('en-US')} ¥ / BP Shop) để kích hoạt Terastal!`,
            },
            att.ownerId,
          );
          return;
        }
        await savePokemonTrainer(this.env.DB, att.ownerId, att.username, att.displayName, {
          ...trainerState,
          bag: {
            ...trainerState.bag,
            items: { ...(trainerState.bag.items ?? {}), [TERA_ORB_ITEM_KEY]: orbCount - 1 },
          },
        });
        const teraType = activeMon.teraType ?? activeMon.types[0] ?? 'normal';
        if (actorIsP1) {
          match.p1TeraUid = activeMon.uid;
          match.p1TeraType = teraType;
        } else {
          match.p2TeraUid = activeMon.uid;
          match.p2TeraType = teraType;
        }
        match.logs = [
          `💎 TERASTAL (-1x Tera Orb)! ${actor.displayName}'s ${activeMon.name.toUpperCase()} hóa ngọc hệ ${teraType.toUpperCase()}!`,
          ...match.logs,
        ].slice(0, 30);
        await this.persistAndScheduleAlarm();
        this.broadcastMatch(match);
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
    const maybePokeArena = ws.deserializeAttachment() as { kind?: string } | null;
    if (maybePokeArena?.kind === 'pokearena') {
      await this.pokeArenaRoom.webSocketClose(ws);
      return;
    }
    try {
      ws.close();
    } catch {
      // Ignore close errors
    }
    this.emit({ type: 'lobby_sync', onlineTrainers: this.getOnlineTrainers() });
  }
}
