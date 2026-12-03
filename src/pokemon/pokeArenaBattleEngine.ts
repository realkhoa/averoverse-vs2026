/**
 * @file src/pokemon/pokeArenaBattleEngine.ts
 * @brief Zero-JSON Pure TypeScript Simultaneous-Turn Battle Engine for PokeArena.
 * @details Reuses `pokemonEngine.ts` and `pokemonCompetitive.ts` combat formulas (STAB, 18-type matrix, weather,
 *          terrain, entry hazards, screens, Substitute, Focus Sash, Choice Lock, Mega Evolution, Terastallization).
 */

import type {
  PokeArenaBattleAction,
  PokeArenaBattleState,
  PokeArenaFighterState,
  PokeArenaRuleConfig,
  PokeArenaSlotConfig,
} from '../../shared/pokeArenaTypes';
import type { PokemonOwnedInstance } from '../../shared/types';
import { computeEffectiveLevelForSeat, normalizeArenaSlot } from './pokeArenaTiers';
import {
  ABILITY_CATALOG,
  applyAutoHeldBerry,
  applyCompetitiveMoveEffect,
  applyDamageWithSubstitute,
  applyEndOfTurnEffects,
  applyEntryHazards,
  applyMegaEvolution,
  applyPokemonEntryAbility,
  applyStageDeltas,
  applyVolatileEndOfTurn,
  clampStage,
  computeBattleDamage,
  createBattleFieldForMatch,
  createEmptySideEffects,
  createEmptyStages,
  createEmptyVolatileState,
  formatAbilityName,
  getBattleTypeMultiplier,
  getEffectiveSpeed,
  getMatchingMegaStone,
  getMovePriority,
  resolvePreMoveStatus,
  resolveVolatilePreMove,
  tickSideScreens,
} from './pokemonEngine';

const MAX_BATTLE_LOGS = 45;

/**
 * @brief Deep-clones mutable battle state cleanly so pure engine reducers never mutate caller objects.
 * @param state Source {@link PokeArenaBattleState}.
 * @return Isolated deep clone.
 */
function cloneBattleState(state: PokeArenaBattleState): PokeArenaBattleState {
  const cloneFighter = (f: PokeArenaFighterState): PokeArenaFighterState => ({
    ...f,
    party: f.party.map((m) => ({
      ...m,
      types: [...m.types],
      baseStats: { ...m.baseStats },
      moves: m.moves.map((mv) => ({ ...mv })),
      ivs: m.ivs ? { ...m.ivs } : undefined,
      evs: m.evs ? { ...m.evs } : undefined,
      megaBaseBackup: m.megaBaseBackup
        ? { ...m.megaBaseBackup, types: [...m.megaBaseBackup.types], baseStats: { ...m.megaBaseBackup.baseStats } }
        : undefined,
    })),
    stages: { ...f.stages },
    side: { ...f.side },
    volatile: { ...f.volatile },
    pendingAction: f.pendingAction ? { ...f.pendingAction } : null,
  });

  return {
    ...state,
    p1: cloneFighter(state.p1),
    p2: cloneFighter(state.p2),
    logs: [...state.logs],
  };
}

/**
 * @brief Prepends new battle log entries while capping history at `MAX_BATTLE_LOGS`.
 * @param state Mutable battle state.
 * @param lines New log lines in chronological execution order.
 */
function pushLogs(state: PokeArenaBattleState, ...lines: string[]): void {
  const valid = lines.filter(Boolean);
  if (valid.length === 0) return;
  state.logs = [...valid, ...state.logs].slice(0, MAX_BATTLE_LOGS);
}

/**
 * @brief Creates initial Team-Preview battle state from both players' finalized team configs.
 * @param input Seat metadata, finalized slots, and active ruleset.
 * @return Initialized {@link PokeArenaBattleState} in `phase: 'preview'`.
 */
export function createArenaBattleState(input: {
  rules: PokeArenaRuleConfig;
  seat1OwnerId: string;
  seat1DisplayName: string;
  seat1Slots: readonly PokeArenaSlotConfig[];
  seat2OwnerId: string;
  seat2DisplayName: string;
  seat2Slots: readonly PokeArenaSlotConfig[];
}): PokeArenaBattleState {
  const lv1 = computeEffectiveLevelForSeat(input.rules, 1);
  const lv2 = computeEffectiveLevelForSeat(input.rules, 2);
  const p1Party = input.seat1Slots.map((s, idx) =>
    normalizeArenaSlot(s, lv1, `s1-${idx}-${s.dexId}`),
  );
  const p2Party = input.seat2Slots.map((s, idx) =>
    normalizeArenaSlot(s, lv2, `s2-${idx}-${s.dexId}`),
  );

  const makeFighter = (
    seat: 1 | 2,
    ownerId: string,
    displayName: string,
    effectiveLevel: number,
    party: PokemonOwnedInstance[],
  ): PokeArenaFighterState => ({
    seat,
    ownerId,
    displayName,
    effectiveLevel,
    party,
    activeIndex: 0,
    leadChosen: false,
    needsForcedSwitch: false,
    megaUsed: false,
    megaUid: null,
    battleBondUsed: false,
    remainingPlayerTimeMs: input.rules.playerTimerSec > 0 ? input.rules.playerTimerSec * 1000 : undefined,
    teraUsed: false,
    teraUid: null,
    teraType: null,
    stages: createEmptyStages(),
    side: createEmptySideEffects(),
    volatile: createEmptyVolatileState(),
    protectedThisTurn: false,
    pendingAction: null,
  });

  const handicapNote =
    lv1 !== lv2
      ? ` (Level Handicap: ${input.seat1DisplayName} Lv.${lv1} vs ${input.seat2DisplayName} Lv.${lv2})`
      : '';

  const nowMs = Date.now();
  return {
    phase: 'preview',
    turn: 0,
    winnerSeat: null,
    startedAtMs: nowMs,
    turnStartedAtMs: nowMs,
    weather: 'none',
    weatherTurns: 0,
    terrain: 'none',
    terrainTurns: 0,
    p1: makeFighter(1, input.seat1OwnerId, input.seat1DisplayName, lv1, p1Party),
    p2: makeFighter(2, input.seat2OwnerId, input.seat2DisplayName, lv2, p2Party),
    logs: [
      `🔍 TEAM PREVIEW: Hai bên bí mật chọn Pokémon ra sân đầu tiên (Lead)!${handicapNote}`,
    ],
  };
}

/**
 * @brief Triggers switch-in abilities (`Drought`, `Drizzle`, `Intimidate`, etc.) onto mutable battle state.
 * @param state Mutable battle state.
 * @param incoming Incoming Pokémon.
 * @param oppMon Opposing active Pokémon.
 * @param oppFighter Opposing fighter state (receives Intimidate stage drop).
 * @return Array of entry trigger logs.
 */
function triggerSwitchInAbility(
  state: PokeArenaBattleState,
  incoming: PokemonOwnedInstance,
  oppMon: PokemonOwnedInstance | undefined,
  oppFighter: PokeArenaFighterState,
): string[] {
  if (!oppMon) return [];
  const tempField = {
    battleTurn: state.turn,
    weather: state.weather,
    weatherTurns: state.weatherTurns,
    terrain: state.terrain,
    terrainTurns: state.terrainTurns,
    playerStages: createEmptyStages(),
    enemyStages: oppFighter.stages,
  };
  const notes = applyPokemonEntryAbility(incoming, oppMon, tempField, oppFighter.stages);
  state.weather = tempField.weather;
  state.weatherTurns = tempField.weatherTurns;
  state.terrain = tempField.terrain;
  state.terrainTurns = tempField.terrainTurns;
  return notes;
}

/**
 * @brief Performs an active Pokémon switch-in, applying hazards, Natural Cure, switch-in ability, and berries.
 * @param state Mutable battle state.
 * @param actor Switching fighter.
 * @param opponent Opposing fighter.
 * @param targetIndex Destination party index (`0..party.length - 1`).
 * @param logs Output log collector.
 */
function executeSwitchIn(
  state: PokeArenaBattleState,
  actor: PokeArenaFighterState,
  opponent: PokeArenaFighterState,
  targetIndex: number,
  logs: string[],
): void {
  const incoming = actor.party[targetIndex];
  if (!incoming || incoming.hp <= 0) return;

  const outgoing = actor.party[actor.activeIndex];
  if (outgoing && outgoing.ability === 'natural-cure' && outgoing.status) {
    outgoing.status = null;
    outgoing.statusTurns = 0;
  }

  actor.activeIndex = targetIndex;
  actor.stages = createEmptyStages();
  actor.volatile = createEmptyVolatileState();
  actor.protectedThisTurn = false;

  const hazardLogs = applyEntryHazards(incoming, actor.side, actor.stages, getBattleTypeMultiplier);
  logs.push(`🔄 ${actor.displayName} tung ra ${incoming.name.toUpperCase()}!`);
  logs.push(...hazardLogs);

  if (incoming.hp > 0) {
    const oppMon = opponent.party[opponent.activeIndex];
    logs.push(...triggerSwitchInAbility(state, incoming, oppMon, opponent));
    logs.push(...applyAutoHeldBerry(incoming, actor.volatile));
  } else {
    logs.push(`💀 ${incoming.name.toUpperCase()} gục ngã ngay khi bước vào bẫy sân!`);
  }
}

/**
 * @brief Computes effective turn priority and speed ordering key for a committed move action.
 * @param fighter Acting fighter state.
 * @param action Move action.
 * @param state Current battle state.
 * @return Tuple `{ movePriority, effectiveSpeed }` for sorting execution order.
 */
function computeActionOrderMetrics(
  fighter: PokeArenaFighterState,
  action: Extract<PokeArenaBattleAction, { type: 'move' }>,
  state: PokeArenaBattleState,
): { movePriority: number; effectiveSpeed: number } {
  const mon = fighter.party[fighter.activeIndex];
  if (!mon) return { movePriority: -99, effectiveSpeed: 0 };
  const move = mon.moves[action.moveIndex] ?? mon.moves[0];
  if (!move) return { movePriority: -99, effectiveSpeed: 0 };
  const movePriority = getMovePriority(move, mon.ability);
  const rawSpe = getEffectiveSpeed(mon, fighter.stages, state.weather, state.terrain);
  const baseSpe = mon.heldItem === 'iron-ball' ? Math.max(1, Math.floor(rawSpe * 0.5)) : rawSpe;
  const abilityBoost = mon.ability ? (ABILITY_CATALOG[mon.ability]?.speedPriorityBonus ?? 0) * 1000 : 0;
  return {
    movePriority,
    effectiveSpeed: baseSpe + abilityBoost,
  };
}

/**
 * @brief Executes one combatant's committed move step inside a resolved simultaneous turn.
 * @param state Mutable battle state.
 * @param actor Acting fighter.
 * @param opponent Opposing fighter.
 * @param moveIndex Selected move index `0..3`.
 * @param rules Active fairness ruleset (e.g., `sleepClause`).
 * @param rng Random generator `[0, 1)`.
 * @param logs Output log collector.
 */
function resolveSingleAttack(
  state: PokeArenaBattleState,
  actor: PokeArenaFighterState,
  opponent: PokeArenaFighterState,
  moveIndex: number,
  rules: PokeArenaRuleConfig,
  rng: () => number,
  logs: string[],
): void {
  const atkMon = actor.party[actor.activeIndex];
  const defMon = opponent.party[opponent.activeIndex];
  if (!atkMon || !defMon || atkMon.hp <= 0 || defMon.hp <= 0) return;

  const move = atkMon.moves[moveIndex] ?? atkMon.moves[0];
  if (!move) return;

  // Enforce Choice Band/Specs/Scarf lock or Assault Vest cleanly
  if (actor.volatile.choiceLockedMove && atkMon.moves.some((m) => m.name === actor.volatile.choiceLockedMove)) {
    const lockedIdx = atkMon.moves.findIndex((m) => m.name === actor.volatile.choiceLockedMove);
    const chosenMove = lockedIdx >= 0 ? atkMon.moves[lockedIdx]! : move;
    return resolveSingleAttackBody(state, actor, opponent, atkMon, defMon, chosenMove, rules, rng, logs);
  }
  resolveSingleAttackBody(state, actor, opponent, atkMon, defMon, move, rules, rng, logs);
}

/**
 * @brief Core attack resolution helper after Choice Lock checks.
 */
function resolveSingleAttackBody(
  state: PokeArenaBattleState,
  actor: PokeArenaFighterState,
  opponent: PokeArenaFighterState,
  atkMon: PokemonOwnedInstance,
  defMon: PokemonOwnedInstance,
  move: PokemonOwnedInstance['moves'][number],
  rules: PokeArenaRuleConfig,
  rng: () => number,
  logs: string[],
): void {
  // Assault Vest blocks status moves cleanly if somehow submitted
  if (atkMon.heldItem === 'assault-vest' && move.category === 'status') {
    logs.push(`🦺 ${atkMon.name.toUpperCase()} đang đeo Assault Vest nên không thể dùng chiêu Status ${move.name}!`);
    return;
  }

  // Record Choice lock
  if (
    (atkMon.heldItem === 'choice-band' || atkMon.heldItem === 'choice-specs' || atkMon.heldItem === 'choice-scarf') &&
    !actor.volatile.choiceLockedMove
  ) {
    actor.volatile.choiceLockedMove = move.name;
  }

  const pre = resolvePreMoveStatus(atkMon, move, rng);
  atkMon.status = pre.statusAfter;
  atkMon.statusTurns = pre.turnsAfter;
  logs.push(...pre.logs);
  if (!pre.canAct) return;

  const preVol = resolveVolatilePreMove(atkMon, actor.volatile, move, rng);
  logs.push(...preVol.logs);
  if (!preVol.canAct) return;

  move.pp = Math.max(0, move.pp - 1);

  const res = computeBattleDamage(
    {
      ...atkMon,
      stages: actor.stages,
      isTerastallized: Boolean(actor.teraUid && actor.teraUid === atkMon.uid),
      teraType: actor.teraType ?? atkMon.teraType,
    },
    {
      ...defMon,
      stages: opponent.stages,
      isTerastallized: Boolean(opponent.teraUid && opponent.teraUid === defMon.uid),
      teraType: opponent.teraType ?? defMon.teraType,
    },
    move,
    rng,
    {
      weather: state.weather,
      terrain: state.terrain,
      defenderProtected: opponent.protectedThisTurn,
      defenderSide: opponent.side,
      defenderFocusSashUsed: opponent.volatile.focusSashUsed,
      defenderSubstituteActive: opponent.volatile.substituteHp > 0,
    },
  );

  if (!res.hit) {
    logs.push(`${actor.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name} nhưng trượt!`);
    return;
  }
  if (res.blockedByProtect) {
    logs.push(`🛡 ${opponent.displayName}'s ${defMon.name.toUpperCase()} đỡ hoàn toàn ${move.name} bằng Protect!`);
    return;
  }
  if (res.protectedSelf) {
    actor.protectedThisTurn = true;
    logs.push(`🛡 ${actor.displayName}'s ${atkMon.name.toUpperCase()} dựng khiên Protect!`);
    return;
  }
  if (res.absorbedHeal && res.absorbedHeal > 0) {
    defMon.hp = Math.min(defMon.maxHp, defMon.hp + res.absorbedHeal);
    logs.push(
      `${opponent.displayName}'s ${defMon.name.toUpperCase()} hấp thụ ${move.name} hồi +${res.absorbedHeal} HP [${formatAbilityName(defMon.ability)}]!`,
    );
    return;
  }

  if (res.selfHeal && res.selfHeal > 0) {
    atkMon.hp = Math.min(atkMon.maxHp, atkMon.hp + res.selfHeal);
    logs.push(`💚 ${actor.displayName}'s ${atkMon.name.toUpperCase()} hồi +${res.selfHeal} HP!`);
  }
  if (res.weatherSet) {
    state.weather = res.weatherSet;
    state.weatherTurns = 5;
    logs.push(`🌤 Thời tiết chuyển sang ${res.weatherSet.toUpperCase()}!`);
  }
  if (res.terrainSet) {
    state.terrain = res.terrainSet;
    state.terrainTurns = 5;
    logs.push(`🌍 Địa hình chuyển sang ${res.terrainSet.toUpperCase()} Terrain!`);
  }

  if (res.damage > 0) {
    const hitOut = applyDamageWithSubstitute({
      defender: defMon,
      defenderVolatile: opponent.volatile,
      attackerAbility: atkMon.ability,
      damage: res.damage,
      focusSashTriggered: res.focusSashTriggered,
    });
    const effTag =
      res.effectiveness >= 2
        ? ' (Siêu hiệu quả!)'
        : res.effectiveness === 0
          ? ' (Vô hiệu!)'
          : res.effectiveness < 1
            ? ' (Giảm dmg)'
            : '';
    const critTag = res.critical ? ' [Crit!]' : '';
    const hitTag = res.hitsCount ? ` [${res.hitsCount} hits]` : '';
    const sturdyNote = res.sturdyTriggered ? ' [Sturdy 1 HP!]' : '';
    logs.push(
      `⚔ ${actor.displayName}'s ${atkMon.name.toUpperCase()} dùng ${move.name} gây ${res.damage} dmg${critTag}${hitTag}${effTag}${sturdyNote}.`,
    );
    logs.push(...hitOut.logs);
  }

  const compLogs = applyCompetitiveMoveEffect({
    move,
    attacker: atkMon,
    defender: defMon,
    attackerSide: actor.side,
    defenderSide: opponent.side,
    attackerVolatile: actor.volatile,
    defenderVolatile: opponent.volatile,
    defenderStages: opponent.stages,
    weather: state.weather,
    damageDealt: res.damage,
  });
  logs.push(...compLogs);

  const sLog = applyStageDeltas(atkMon, actor.stages, res.selfStageDeltas, false);
  if (sLog) logs.push(`📈 ${sLog}`);
  const tLog = applyStageDeltas(defMon, opponent.stages, res.targetStageDeltas, true);
  if (tLog) logs.push(`📉 ${tLog}`);

  if (res.appliedStatus && defMon.hp > 0) {
    if (
      rules.sleepClause &&
      res.appliedStatus === 'sleep' &&
      opponent.party.some((m) => m.hp > 0 && m.status === 'sleep')
    ) {
      logs.push('💤 Sleep Clause: đã có Pokémon đối thủ đang ngủ, không thể gây ngủ thêm!');
    } else {
      defMon.status = res.appliedStatus;
      defMon.statusTurns = res.appliedStatus === 'sleep' ? 2 : 0;
      logs.push(`⚡ ${defMon.name.toUpperCase()} dính ${res.appliedStatus.toUpperCase()}!`);
    }
  }

  if (res.drainHeal && res.drainHeal > 0) {
    atkMon.hp = Math.min(atkMon.maxHp, atkMon.hp + res.drainHeal);
    logs.push(`💉 ${atkMon.name.toUpperCase()} hút +${res.drainHeal} HP!`);
  }
  if (res.drainBackfire && res.drainBackfire > 0) {
    atkMon.hp = Math.max(0, atkMon.hp - res.drainBackfire);
    logs.push(`☣ ${atkMon.name.toUpperCase()} mất -${res.drainBackfire} HP (Liquid Ooze)!`);
  }
  if (res.recoilDamage && res.recoilDamage > 0) {
    atkMon.hp = Math.max(0, atkMon.hp - res.recoilDamage);
    logs.push(`💥 ${atkMon.name.toUpperCase()} chịu -${res.recoilDamage} dmg phản lực!`);
  }
  if (res.lifeOrbRecoil && res.lifeOrbRecoil > 0) {
    atkMon.hp = Math.max(0, atkMon.hp - res.lifeOrbRecoil);
    logs.push(`💎 ${atkMon.name.toUpperCase()} mất -${res.lifeOrbRecoil} HP do Life Orb!`);
  }
  if (res.contactRecoil && res.contactRecoil > 0) {
    atkMon.hp = Math.max(0, atkMon.hp - res.contactRecoil);
    logs.push(
      `🛡 ${atkMon.name.toUpperCase()} chịu -${res.contactRecoil} dmg phản đòn từ ${formatAbilityName(defMon.ability) || 'Rocky Helmet'}!`,
    );
  }

  if (defMon.hp > 0) logs.push(...applyAutoHeldBerry(defMon, opponent.volatile));
  if (atkMon.hp > 0) logs.push(...applyAutoHeldBerry(atkMon, actor.volatile));

  if (defMon.hp <= 0) {
    logs.push(`💀 ${opponent.displayName}'s ${defMon.name.toUpperCase()} đã gục!`);
    if (atkMon.hp > 0 && atkMon.ability === 'battle-bond' && !actor.battleBondUsed) {
      actor.battleBondUsed = true;
      actor.stages.atk = clampStage(actor.stages.atk + 1);
      actor.stages.spa = clampStage(actor.stages.spa + 1);
      actor.stages.spe = clampStage(actor.stages.spe + 1);
      logs.push(
        `💧 BATTLE BOND! ${actor.displayName}'s ${atkMon.name.toUpperCase()} kích hoạt cộng hưởng (+1 ATK / +1 SPA / +1 SPE)!`,
      );
    } else if (atkMon.hp > 0 && (atkMon.ability === 'moxie' || atkMon.ability === 'chilling-neigh')) {
      actor.stages.atk = clampStage(actor.stages.atk + 1);
      logs.push(`📈 ${atkMon.name.toUpperCase()} [${formatAbilityName(atkMon.ability)}] +1 ATK!`);
    } else if (atkMon.hp > 0 && atkMon.ability === 'grim-neigh') {
      actor.stages.spa = clampStage(actor.stages.spa + 1);
      logs.push(`📈 ${atkMon.name.toUpperCase()} [Grim Neigh] +1 SPA!`);
    }
  }
}

/**
 * @brief Checks KO state on both sides, marks forced switches or finalizes the match winner.
 * @param state Mutable battle state.
 * @param logs Output log collector.
 */
function finalizeTurnOutcomes(state: PokeArenaBattleState, logs: string[]): void {
  const p1AliveCount = state.p1.party.filter((m) => m.hp > 0).length;
  const p2AliveCount = state.p2.party.filter((m) => m.hp > 0).length;

  if (p1AliveCount === 0 || p2AliveCount === 0) {
    state.phase = 'finished';
    if (p2AliveCount === 0 && p1AliveCount > 0) {
      state.winnerSeat = 1;
      logs.push(`🏆 ${state.p1.displayName} (Seat 1) giành chiến thắng!`);
    } else if (p1AliveCount === 0 && p2AliveCount > 0) {
      state.winnerSeat = 2;
      logs.push(`🏆 ${state.p2.displayName} (Seat 2) giành chiến thắng!`);
    } else {
      state.winnerSeat = 1;
      logs.push(`🤝 Trận đấu kết thúc kịch tính với hai bên cùng gục ở đòn cuối — ${state.p1.displayName} được xử thắng!`);
    }
    state.p1.pendingAction = null;
    state.p2.pendingAction = null;
    state.p1.needsForcedSwitch = false;
    state.p2.needsForcedSwitch = false;
    return;
  }

  const p1Active = state.p1.party[state.p1.activeIndex];
  const p2Active = state.p2.party[state.p2.activeIndex];
  state.p1.needsForcedSwitch = Boolean(!p1Active || p1Active.hp <= 0);
  state.p2.needsForcedSwitch = Boolean(!p2Active || p2Active.hp <= 0);
  state.p1.pendingAction = null;
  state.p2.pendingAction = null;

  if (!state.p1.needsForcedSwitch && !state.p2.needsForcedSwitch) {
    state.turn += 1;
  }
  state.turnStartedAtMs = Date.now();
}

/**
 * @brief Submits one player's preview lead, switch, attack, or forfeit action and advances simulation when ready.
 * @param prevState Current {@link PokeArenaBattleState}.
 * @param seat Acting player seat (`1` or `2`).
 * @param action Player command.
 * @param rules Active PokeArena ruleset.
 * @param rng Optional deterministic RNG `[0, 1)`.
 * @return `{ state, accepted, error? }`.
 */
export function submitArenaBattleAction(
  prevState: PokeArenaBattleState,
  seat: 1 | 2,
  action: PokeArenaBattleAction,
  rules: PokeArenaRuleConfig,
  rng: () => number = Math.random,
): { state: PokeArenaBattleState; accepted: boolean; error?: string } {
  if (prevState.phase === 'finished') {
    return { state: prevState, accepted: false, error: 'Trận đấu đã kết thúc.' };
  }

  const state = cloneBattleState(prevState);
  const actor = seat === 1 ? state.p1 : state.p2;
  const opp = seat === 1 ? state.p2 : state.p1;

  if (action.type === 'forfeit') {
    state.phase = 'finished';
    state.winnerSeat = opp.seat;
    actor.pendingAction = null;
    opp.pendingAction = null;
    pushLogs(state, `🏳 ${actor.displayName} đầu hàng! ${opp.displayName} giành chiến thắng!`);
    return { state, accepted: true };
  }

  // Phase 1: Team Preview (choose starting Lead)
  if (state.phase === 'preview') {
    if (action.type !== 'lead') {
      return { state: prevState, accepted: false, error: 'Đang ở pha Team Preview: hãy chọn Lead ra sân.' };
    }
    const chosen = actor.party[action.partyIndex];
    if (!chosen || chosen.hp <= 0) {
      return { state: prevState, accepted: false, error: 'Pokémon Lead không hợp lệ.' };
    }
    actor.activeIndex = action.partyIndex;
    actor.leadChosen = true;
    actor.pendingAction = action;

    if (state.p1.leadChosen && state.p2.leadChosen) {
      state.phase = 'battle';
      state.turn = 1;
      state.turnStartedAtMs = Date.now();
      state.p1.pendingAction = null;
      state.p2.pendingAction = null;

      const p1Lead = state.p1.party[state.p1.activeIndex]!;
      const p2Lead = state.p2.party[state.p2.activeIndex]!;
      const entry = createBattleFieldForMatch(p1Lead, p2Lead);
      state.weather = entry.field.weather;
      state.weatherTurns = entry.field.weatherTurns;
      state.terrain = entry.field.terrain;
      state.terrainTurns = entry.field.terrainTurns;
      state.p1.stages = { ...entry.field.playerStages };
      state.p2.stages = { ...entry.field.enemyStages };

      const berryLogs = [
        ...applyAutoHeldBerry(p1Lead, state.p1.volatile),
        ...applyAutoHeldBerry(p2Lead, state.p2.volatile),
      ];
      pushLogs(
        state,
        `⚔ TRẬN ĐẤU BẮT ĐẦU! ${state.p1.displayName} tung ${p1Lead.name.toUpperCase()} vs ${state.p2.displayName} tung ${p2Lead.name.toUpperCase()}!`,
        ...entry.entryLogs,
        ...berryLogs,
      );
    }
    return { state, accepted: true };
  }

  // Phase 2A: Forced Switch resolution after KO
  if (state.p1.needsForcedSwitch || state.p2.needsForcedSwitch) {
    if (!actor.needsForcedSwitch) {
      return { state: prevState, accepted: false, error: 'Đang chờ đối thủ chọn Pokémon thay thế sau khi gục.' };
    }
    if (action.type !== 'switch') {
      return { state: prevState, accepted: false, error: 'Pokémon trên sân đã gục — bắt buộc chọn Pokémon khác thay thế!' };
    }
    const target = actor.party[action.partyIndex];
    if (!target || target.hp <= 0 || action.partyIndex === actor.activeIndex) {
      return { state: prevState, accepted: false, error: 'Pokémon thay thế không hợp lệ.' };
    }
    actor.pendingAction = action;

    const p1Done = !state.p1.needsForcedSwitch || state.p1.pendingAction !== null;
    const p2Done = !state.p2.needsForcedSwitch || state.p2.pendingAction !== null;
    if (p1Done && p2Done) {
      const turnLogs: string[] = [];
      if (state.p1.needsForcedSwitch && state.p1.pendingAction?.type === 'switch') {
        executeSwitchIn(state, state.p1, state.p2, state.p1.pendingAction.partyIndex, turnLogs);
      }
      if (state.p2.needsForcedSwitch && state.p2.pendingAction?.type === 'switch') {
        executeSwitchIn(state, state.p2, state.p1, state.p2.pendingAction.partyIndex, turnLogs);
      }
      finalizeTurnOutcomes(state, turnLogs);
      pushLogs(state, ...turnLogs);
    }
    return { state, accepted: true };
  }

  // Phase 2B: Simultaneous Combat Turn
  if (action.type === 'lead') {
    return { state: prevState, accepted: false, error: 'Trận đấu đã bắt đầu, hãy chọn Chiêu hoặc Đổi người.' };
  }
  if (action.type === 'switch') {
    const target = actor.party[action.partyIndex];
    if (!target || target.hp <= 0 || action.partyIndex === actor.activeIndex) {
      return { state: prevState, accepted: false, error: 'Không thể đổi sang Pokémon này.' };
    }
  } else if (action.type === 'move') {
    const active = actor.party[actor.activeIndex];
    if (!active || active.hp <= 0) {
      return { state: prevState, accepted: false, error: 'Pokémon hiện tại không thể ra chiêu.' };
    }
    const mv = active.moves[action.moveIndex];
    if (!mv) {
      return { state: prevState, accepted: false, error: 'Chiêu thức không hợp lệ.' };
    }
    if (active.heldItem === 'assault-vest' && mv.category === 'status') {
      return { state: prevState, accepted: false, error: 'Assault Vest không cho phép dùng chiêu Status!' };
    }
  }

  actor.pendingAction = action;

  // Wait until BOTH fighters have committed an action
  if (!state.p1.pendingAction || !state.p2.pendingAction) {
    return { state, accepted: true };
  }

  const turnHeader = `━━ LƯỢT ${state.turn} ━━`;
  const turnLogs: string[] = [];
  const a1 = state.p1.pendingAction;
  const a2 = state.p2.pendingAction;
  state.p1.protectedThisTurn = false;
  state.p2.protectedThisTurn = false;

  // 1. Resolve Switches FIRST (faster Pokémon switches first if both switch)
  if (a1.type === 'switch' && a2.type === 'switch') {
    const m1 = state.p1.party[state.p1.activeIndex];
    const m2 = state.p2.party[state.p2.activeIndex];
    const rawS1 = m1 ? getEffectiveSpeed(m1, state.p1.stages, state.weather, state.terrain) : 0;
    const rawS2 = m2 ? getEffectiveSpeed(m2, state.p2.stages, state.weather, state.terrain) : 0;
    const s1 = m1?.heldItem === 'iron-ball' ? Math.floor(rawS1 * 0.5) : rawS1;
    const s2 = m2?.heldItem === 'iron-ball' ? Math.floor(rawS2 * 0.5) : rawS2;
    const p1First = s1 > s2 || (s1 === s2 && rng() < 0.5);
    if (p1First) {
      executeSwitchIn(state, state.p1, state.p2, a1.partyIndex, turnLogs);
      executeSwitchIn(state, state.p2, state.p1, a2.partyIndex, turnLogs);
    } else {
      executeSwitchIn(state, state.p2, state.p1, a2.partyIndex, turnLogs);
      executeSwitchIn(state, state.p1, state.p2, a1.partyIndex, turnLogs);
    }
  } else {
    if (a1.type === 'switch') {
      executeSwitchIn(state, state.p1, state.p2, a1.partyIndex, turnLogs);
    }
    if (a2.type === 'switch') {
      executeSwitchIn(state, state.p2, state.p1, a2.partyIndex, turnLogs);
    }
  }

  // 2. Apply Mega Evolutions & Terastallization prior to Move resolution
  const applyTransformations = (
    fighter: PokeArenaFighterState,
    oppFighter: PokeArenaFighterState,
    act: PokeArenaBattleAction,
  ) => {
    if (act.type !== 'move') return;
    const activeMon = fighter.party[fighter.activeIndex];
    if (!activeMon || activeMon.hp <= 0) return;
    if (act.useMega && rules.allowMega && !fighter.megaUsed && getMatchingMegaStone(activeMon)) {
      const megaRes = applyMegaEvolution(activeMon);
      if (megaRes.ok) {
        fighter.megaUsed = true;
        fighter.megaUid = megaRes.mon.uid;
        fighter.party[fighter.activeIndex] = megaRes.mon;
        turnLogs.push(megaRes.log);
        turnLogs.push(...triggerSwitchInAbility(state, megaRes.mon, oppFighter.party[oppFighter.activeIndex], oppFighter));
      }
    }
    if (act.useTera && rules.allowTera && !fighter.teraUsed) {
      const latest = fighter.party[fighter.activeIndex]!;
      const teraType = latest.teraType ?? latest.types[0] ?? 'normal';
      fighter.teraUsed = true;
      fighter.teraUid = latest.uid;
      fighter.teraType = teraType;
      turnLogs.push(
        `💎 TERASTAL! ${fighter.displayName}'s ${latest.name.toUpperCase()} hóa ngọc hệ ${teraType.toUpperCase()}!`,
      );
    }
  };
  applyTransformations(state.p1, state.p2, a1);
  applyTransformations(state.p2, state.p1, a2);

  // 3. Determine execution order of committed Moves (Move Priority -> Effective Speed -> Coin Flip)
  const moveQueue: Array<{ fighter: PokeArenaFighterState; opp: PokeArenaFighterState; moveIndex: number }> = [];
  if (a1.type === 'move' && a2.type === 'move') {
    const m1 = computeActionOrderMetrics(state.p1, a1, state);
    const m2 = computeActionOrderMetrics(state.p2, a2, state);
    let p1First = true;
    if (m1.movePriority !== m2.movePriority) {
      p1First = m1.movePriority > m2.movePriority;
    } else if (Math.abs(m1.effectiveSpeed - m2.effectiveSpeed) > 0.01) {
      p1First = m1.effectiveSpeed > m2.effectiveSpeed;
    } else {
      p1First = rng() < 0.5;
    }
    if (p1First) {
      moveQueue.push({ fighter: state.p1, opp: state.p2, moveIndex: a1.moveIndex });
      moveQueue.push({ fighter: state.p2, opp: state.p1, moveIndex: a2.moveIndex });
    } else {
      moveQueue.push({ fighter: state.p2, opp: state.p1, moveIndex: a2.moveIndex });
      moveQueue.push({ fighter: state.p1, opp: state.p2, moveIndex: a1.moveIndex });
    }
  } else if (a1.type === 'move') {
    moveQueue.push({ fighter: state.p1, opp: state.p2, moveIndex: a1.moveIndex });
  } else if (a2.type === 'move') {
    moveQueue.push({ fighter: state.p2, opp: state.p1, moveIndex: a2.moveIndex });
  }

  for (const step of moveQueue) {
    resolveSingleAttack(state, step.fighter, step.opp, step.moveIndex, rules, rng, turnLogs);
  }

  // 4. End-of-Turn passive ticks (Burn/Poison/Toxic, Weather chip, Grassy Terrain, Leftovers, Screens)
  for (const [f, oppF] of [
    [state.p1, state.p2],
    [state.p2, state.p1],
  ] as const) {
    const mon = f.party[f.activeIndex];
    const oppMon = oppF.party[oppF.activeIndex];
    if (mon && mon.hp > 0) {
      turnLogs.push(...applyEndOfTurnEffects(mon, f.stages, state.weather, state.terrain));
      if (oppMon) {
        turnLogs.push(...applyVolatileEndOfTurn(mon, oppMon, f.volatile));
      }
      if (mon.hp > 0) {
        turnLogs.push(...applyAutoHeldBerry(mon, f.volatile));
        if (!mon.status) {
          if (mon.heldItem === 'flame-orb' && !mon.types.includes('fire')) {
            mon.status = 'burn';
            mon.statusTurns = 0;
            turnLogs.push(`🔥 ${f.displayName}'s ${mon.name.toUpperCase()} bị bỏng bởi Flame Orb!`);
          } else if (
            mon.heldItem === 'toxic-orb' &&
            !mon.types.includes('poison') &&
            !mon.types.includes('steel')
          ) {
            mon.status = 'toxic';
            mon.statusTurns = 0;
            turnLogs.push(`☣ ${f.displayName}'s ${mon.name.toUpperCase()} nhiễm Kịch Độc bởi Toxic Orb!`);
          }
        }
      }
      if (mon.hp <= 0) {
        turnLogs.push(`💀 ${f.displayName}'s ${mon.name.toUpperCase()} gục vì hiệu ứng cuối lượt!`);
      }
    }
    turnLogs.push(...tickSideScreens(f.side, f.displayName));
  }

  state.p1.protectedThisTurn = false;
  state.p2.protectedThisTurn = false;

  if (state.weather !== 'none') {
    state.weatherTurns = Math.max(0, state.weatherTurns - 1);
    if (state.weatherTurns === 0) {
      state.weather = 'none';
      turnLogs.push('🌤 Thời tiết đã trở lại bình thường.');
    }
  }
  if (state.terrain !== 'none') {
    state.terrainTurns = Math.max(0, state.terrainTurns - 1);
    if (state.terrainTurns === 0) {
      state.terrain = 'none';
      turnLogs.push('🌍 Địa hình Terrain đã tan biến.');
    }
  }

  finalizeTurnOutcomes(state, turnLogs);
  pushLogs(state, ...turnLogs.reverse(), turnHeader);
  return { state, accepted: true };
}

/**
 * @brief Chooses a tactical battle decision (`lead`, `move`, or `switch`) for Solo vs AI battles.
 * @param state Current {@link PokeArenaBattleState}.
 * @param aiSeat AI seat (`1` or `2`).
 * @param rules Active PokeArena ruleset.
 * @param rng Random tiebreaker in `[0, 1)`.
 * @return Selected {@link PokeArenaBattleAction}.
 */
export function chooseAiBattleAction(
  state: PokeArenaBattleState,
  aiSeat: 1 | 2,
  rules: PokeArenaRuleConfig,
  rng: () => number = Math.random,
): PokeArenaBattleAction {
  const ai = aiSeat === 1 ? state.p1 : state.p2;
  const opp = aiSeat === 1 ? state.p2 : state.p1;

  if (state.phase === 'preview') {
    let bestIdx = 0;
    let bestScore = -Infinity;
    ai.party.forEach((m, idx) => {
      if (m.hp <= 0) return;
      const hazardBonus = m.moves.some((mv) =>
        mv.name === 'stealth-rock' || mv.name === 'sticky-web' || mv.name === 'spikes',
      )
        ? 45
        : 0;
      const score = m.spe * 1.2 + m.maxHp * 0.4 + hazardBonus;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });
    return { type: 'lead', partyIndex: bestIdx };
  }

  const oppActive = opp.party[opp.activeIndex];
  const aliveIndices = ai.party
    .map((m, idx) => ({ m, idx }))
    .filter(({ m, idx }) => m.hp > 0 && idx !== ai.activeIndex);

  if (ai.needsForcedSwitch) {
    let bestSwitch = aliveIndices[0]?.idx ?? 0;
    let bestScore = -Infinity;
    for (const { m, idx } of aliveIndices) {
      let score = m.hp;
      if (oppActive) {
        for (const mv of m.moves) {
          score += getBattleTypeMultiplier(mv.type, oppActive.types) * (mv.power ?? 40);
        }
        const oppThreat = Math.max(
          ...oppActive.moves.map((omv) => getBattleTypeMultiplier(omv.type, m.types)),
          1,
        );
        score -= oppThreat * 35;
      }
      if (score > bestScore) {
        bestScore = score;
        bestSwitch = idx;
      }
    }
    return { type: 'switch', partyIndex: bestSwitch };
  }

  const active = ai.party[ai.activeIndex];
  if (!active || active.hp <= 0) {
    return aliveIndices[0] ? { type: 'switch', partyIndex: aliveIndices[0].idx } : { type: 'forfeit' };
  }

  // Score every usable move (respect Choice Lock / Assault Vest)
  let bestMoveIdx = 0;
  let bestMoveScore = -1;
  active.moves.forEach((mv, idx) => {
    if (active.heldItem === 'assault-vest' && mv.category === 'status') return;
    if (ai.volatile.choiceLockedMove && mv.name !== ai.volatile.choiceLockedMove) return;
    if (mv.category === 'status') {
      const score = rng() < 0.25 ? 42 : 12;
      if (score > bestMoveScore) {
        bestMoveScore = score;
        bestMoveIdx = idx;
      }
      return;
    }
    const stab = active.types.includes(mv.type) ? 1.5 : 1;
    const mult = oppActive ? getBattleTypeMultiplier(mv.type, oppActive.types) : 1;
    const score = (mv.power ?? 50) * stab * mult + rng() * 10;
    if (score > bestMoveScore) {
      bestMoveScore = score;
      bestMoveIdx = idx;
    }
  });

  // Switch if walled (< 25 score) and a healthy super-effective switch-in exists
  if (bestMoveScore < 28 && aliveIndices.length > 0 && oppActive) {
    const goodSwitch = aliveIndices.find(({ m }) =>
      m.moves.some((mv) => mv.category !== 'status' && getBattleTypeMultiplier(mv.type, oppActive.types) >= 2),
    );
    if (goodSwitch) {
      return { type: 'switch', partyIndex: goodSwitch.idx };
    }
  }

  const canMega = Boolean(rules.allowMega && !ai.megaUsed && getMatchingMegaStone(active));
  const shouldTera = Boolean(
    rules.allowTera &&
      !ai.teraUsed &&
      (ai.party.filter((m) => m.hp > 0).length <= 2 || (active.hp / active.maxHp > 0.7 && rng() < 0.35)),
  );

  return {
    type: 'move',
    moveIndex: bestMoveIdx,
    useMega: canMega,
    useTera: shouldTera,
  };
}

/**
 * @brief Redacts secret simultaneous-turn commands and unrevealed Closed-Team-Sheet details before broadcasting.
 * @param state Authoritative {@link PokeArenaBattleState}.
 * @param viewerSeat Viewer perspective (`1`, `2`, or `'spectator'`).
 * @param openTeamSheet Whether movesets and held items are publicly visible (`Open Team Sheet`).
 * @return Safe sanitized snapshot for the target viewer.
 */
export function maskBattleForViewer(
  state: PokeArenaBattleState,
  viewerSeat: 1 | 2 | 'spectator',
  openTeamSheet: boolean,
): PokeArenaBattleState {
  const masked = cloneBattleState(state);

  const redactHiddenPending = (f: PokeArenaFighterState) => {
    if (f.pendingAction) {
      f.pendingAction = { type: 'lead', partyIndex: -1 };
    }
  };

  if (viewerSeat === 1) {
    redactHiddenPending(masked.p2);
    if (!openTeamSheet && state.phase === 'preview') {
      masked.p2.party = masked.p2.party.map((m) => ({
        ...m,
        moves: [],
        heldItem: undefined,
      }));
    }
  } else if (viewerSeat === 2) {
    redactHiddenPending(masked.p1);
    if (!openTeamSheet && state.phase === 'preview') {
      masked.p1.party = masked.p1.party.map((m) => ({
        ...m,
        moves: [],
        heldItem: undefined,
      }));
    }
  } else {
    redactHiddenPending(masked.p1);
    redactHiddenPending(masked.p2);
  }

  return masked;
}
