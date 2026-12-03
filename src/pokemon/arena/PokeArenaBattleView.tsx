/**
 * @file src/pokemon/arena/PokeArenaBattleView.tsx
 * @brief Team Preview, Simultaneous-Turn Battle Stage, Forced Switch selector, and Match Summary for PokeArena.
 */

import { useEffect, useMemo, useState } from 'react';
import { Flag, RotateCcw, Shield, Sparkles, Swords } from 'lucide-react';
import type {
  PokeArenaBattleAction,
  PokeArenaBattleState,
  PokeArenaRuleConfig,
} from '../../../shared/pokeArenaTypes';
import { formatPokemonName, getFallbackAsciiPortrait, renderSpriteToAscii } from '../pokedexData';
import {
  formatAbilityName,
  getBattleTypeMultiplier,
  getMatchingMegaStone,
} from '../pokemonEngine';
import {
  buildPokemonEffectBadges,
  buildTeamEffectBadges,
  PokemonEffectBadgeBar,
  TeamEffectBadgeBar,
} from '../PokemonEffectBadges';
import { PokemonAsciiAvatar } from '../PokemonAsciiAvatar';
import { UiDivider, UiIcon, UiProgressBar } from '../../components/StealthPrimitives';
import { StealthText } from '../../utils/stealthText';

export interface PokeArenaBattleViewProps {
  /** Authoritative (or perspective-masked) battle snapshot. */
  readonly battle: PokeArenaBattleState;
  /** Active fairness configuration. */
  readonly rules: PokeArenaRuleConfig;
  /** Current viewer role (`'both'` enables blind side switching for Local 2P). */
  readonly viewerRole: 'seat1' | 'seat2' | 'spectator' | 'both';
  /** Current series wins per seat. */
  readonly seat1Wins: number;
  readonly seat2Wins: number;
  /** 1-based match index inside series. */
  readonly gameNumber: number;
  /** True when the Best-of series is completely over. */
  readonly seriesOver: boolean;
  /** Optional server turn deadline timestamp (ms). */
  readonly deadlineMs?: number | null;
  /** Dispatches a preview/combat/switch/forfeit action for the target seat. */
  readonly onAction: (seat: 1 | 2, action: PokeArenaBattleAction) => void;
  /** Starts the next Best-of-3 round or returns to Lobby for a swapped Rematch. */
  readonly onNextGameOrRematch?: () => void;
}

/**
 * @brief Lightweight React hook converting active Pokémon sprite URLs into crisp monochrome ASCII art.
 */
function useArenaAsciiSprite(dexId: number | undefined, width: number): string | null {
  const [ascii, setAscii] = useState<string | null>(null);
  useEffect(() => {
    if (!dexId) {
      setAscii(null);
      return;
    }
    let active = true;
    const url = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dexId}.png`;
    void renderSpriteToAscii(url, width).then((art) => {
      if (active) setAscii(art);
    });
    return () => {
      active = false;
    };
  }, [dexId, width]);
  return ascii;
}

/**
 * @brief Renders the interactive Team Preview, Dual ASCII Stage, Move/Switch Command Deck, and Battle Log.
 * @param props Battle snapshot, rules, viewer role, scores, and action callbacks.
 * @return PokeArenaBattleView JSX element.
 */
export function PokeArenaBattleView({
  battle,
  rules,
  viewerRole,
  seat1Wins,
  seat2Wins,
  gameNumber,
  seriesOver,
  deadlineMs,
  onAction,
  onNextGameOrRematch,
}: PokeArenaBattleViewProps) {
  const [localControlSeat, setLocalControlSeat] = useState<1 | 2>(1);
  const [wantMega, setWantMega] = useState(false);
  const [wantTera, setWantTera] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!deadlineMs) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [deadlineMs]);

  // In Local 2P, auto-focus whichever seat still needs to act (e.g. forced switch or uncommitted action)
  const effectiveControlSeat: 1 | 2 = useMemo(() => {
    if (viewerRole === 'seat1') return 1;
    if (viewerRole === 'seat2') return 2;
    if (viewerRole === 'spectator') return 1;
    if (battle.phase === 'preview') {
      if (!battle.p1.leadChosen) return 1;
      if (!battle.p2.leadChosen) return 2;
    }
    if (battle.p1.needsForcedSwitch && !battle.p1.pendingAction) return 1;
    if (battle.p2.needsForcedSwitch && !battle.p2.pendingAction) return 2;
    if (!battle.p1.pendingAction && battle.p2.pendingAction) return 1;
    if (!battle.p2.pendingAction && battle.p1.pendingAction) return 2;
    return localControlSeat;
  }, [viewerRole, battle, localControlSeat]);

  const you = effectiveControlSeat === 1 ? battle.p1 : battle.p2;
  const opp = effectiveControlSeat === 1 ? battle.p2 : battle.p1;
  const youMon = you.party[you.activeIndex];
  const oppMon = opp.party[opp.activeIndex];

  const youAscii = useArenaAsciiSprite(youMon?.dexId, 24);
  const oppAscii = useArenaAsciiSprite(oppMon?.dexId, 26);

  const remainSec = deadlineMs ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000)) : null;
  const totalRemainSec =
    rules.totalTimerSec > 0 && battle.startedAtMs
      ? Math.max(0, Math.ceil((battle.startedAtMs + rules.totalTimerSec * 1000 - nowMs) / 1000))
      : null;
  const playerRemainSec =
    you.remainingPlayerTimeMs !== undefined
      ? Math.max(0, Math.ceil(you.remainingPlayerTimeMs / 1000))
      : null;
  const formatClock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  const canControl = viewerRole !== 'spectator' && battle.phase !== 'finished';
  const youHasPending = Boolean(you.pendingAction);
  const oppHasPending = Boolean(opp.pendingAction);
  const megaEligible = Boolean(rules.allowMega && !you.megaUsed && youMon && !youMon.isMega && getMatchingMegaStone(youMon));
  const teraEligible = Boolean(rules.allowTera && youMon && !you.teraUsed && youMon.hp > 0);

  const youBadges = useMemo(
    () =>
      youMon
        ? buildPokemonEffectBadges({
            dexId: youMon.dexId,
            name: youMon.name,
            status: youMon.status,
            statusTurns: youMon.statusTurns,
            stages: you.stages,
            volatile: you.volatile,
            isProtected: you.protectedThisTurn,
            isMega: youMon.isMega,
            ability: youMon.ability,
            heldItem: youMon.heldItem,
            weather: battle.weather,
            terrain: battle.terrain,
            isFainted: youMon.hp <= 0,
          })
        : [],
    [youMon, you.stages, you.volatile, you.protectedThisTurn, battle.weather, battle.terrain],
  );

  const oppBadges = useMemo(
    () =>
      oppMon
        ? buildPokemonEffectBadges({
            dexId: oppMon.dexId,
            name: oppMon.name,
            status: oppMon.status,
            statusTurns: oppMon.statusTurns,
            stages: opp.stages,
            volatile: opp.volatile,
            isProtected: opp.protectedThisTurn,
            isMega: oppMon.isMega,
            ability: oppMon.ability,
            heldItem: oppMon.heldItem,
            weather: battle.weather,
            terrain: battle.terrain,
            isFainted: oppMon.hp <= 0,
          })
        : [],
    [oppMon, opp.stages, opp.volatile, opp.protectedThisTurn, battle.weather, battle.terrain],
  );

  const fieldTeamBadges = useMemo(
    () =>
      buildTeamEffectBadges({
        party: you.party,
        weather: battle.weather,
        weatherTurns: battle.weatherTurns,
        terrain: battle.terrain,
        terrainTurns: battle.terrainTurns,
        side: you.side,
      }),
    [you.party, battle.weather, battle.weatherTurns, battle.terrain, battle.terrainTurns, you.side],
  );

  return (
    <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-3 text-xs">
      {/* Arena Header: Series Score, Turn, Weather/Terrain & Timer */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-100 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-primary flex items-center gap-1">
            <UiIcon icon={Swords} ascii="[VS]" className="h-3.5 w-3.5" />
            <span>
              VÁN #{gameNumber} {rules.bestOf === 3 ? `(Bo3: ${seat1Wins}-${seat2Wins})` : ''}
            </span>
          </span>
          <span className="badge badge-xs badge-outline font-mono">
            {battle.phase === 'preview'
              ? 'TEAM PREVIEW'
              : battle.phase === 'finished'
                ? `WINNER: SEAT ${battle.winnerSeat}`
                : `TURN ${battle.turn}`}
          </span>
          {rules.regulation === 'reg_m_d' && (
            <span className="badge badge-xs badge-primary font-mono">REG M-D</span>
          )}
          {rules.allowMega && (
            <span className={`badge badge-xs font-mono ${you.megaUsed ? 'badge-ghost opacity-65' : 'badge-secondary'}`}>
              MEGA {you.megaUsed ? '0/1' : '1/1'}
            </span>
          )}
          {battle.weather !== 'none' && (
            <span className="badge badge-xs badge-warning font-mono">
              WEATHER: {battle.weather.toUpperCase()} ({battle.weatherTurns})
            </span>
          )}
          {battle.terrain !== 'none' && (
            <span className="badge badge-xs badge-info font-mono">
              TERRAIN: {battle.terrain.toUpperCase()} ({battle.terrainTurns})
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {viewerRole === 'both' && battle.phase !== 'finished' && (
            <div className="join">
              <button
                type="button"
                onClick={() => setLocalControlSeat(1)}
                className={`btn btn-xs join-item h-6 min-h-0 ${effectiveControlSeat === 1 ? 'btn-primary' : 'btn-ghost border border-base-300'}`}
              >
                Lệnh Seat 1 {battle.p1.pendingAction ? '✓' : ''}
              </button>
              <button
                type="button"
                onClick={() => setLocalControlSeat(2)}
                className={`btn btn-xs join-item h-6 min-h-0 ${effectiveControlSeat === 2 ? 'btn-warning' : 'btn-ghost border border-base-300'}`}
              >
                Lệnh Seat 2 {battle.p2.pendingAction ? '✓' : ''}
              </button>
            </div>
          )}

          {playerRemainSec !== null && battle.phase !== 'finished' && (
            <span className="badge badge-xs badge-outline font-mono" title="Player Time còn lại">
              YOU {formatClock(playerRemainSec)}
            </span>
          )}
          {totalRemainSec !== null && battle.phase !== 'finished' && (
            <span className="badge badge-xs badge-ghost font-mono" title="Total Match Time còn lại">
              ALL {formatClock(totalRemainSec)}
            </span>
          )}
          {remainSec !== null && battle.phase !== 'finished' && (
            <span className={`badge badge-sm font-mono font-bold ${remainSec <= 8 ? 'badge-error' : 'badge-ghost'}`}>
              {remainSec}s
            </span>
          )}
        </div>
      </div>

      {/* Team Preview UI */}
      {battle.phase === 'preview' && (
        <div className="rounded-sm border border-info/50 bg-info/10 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-info">
              TEAM PREVIEW — CHỌN LEAD RA SÂN ĐẦU TIÊN ({you.displayName})
            </span>
            <span className="text-[10px]">
              {opp.leadChosen ? `✅ ${opp.displayName} đã chọn xong Lead!` : `⏳ ${opp.displayName} đang chọn Lead...`}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Your Team Lead Picker */}
            <div className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1.5">
              <div className="font-bold text-[11px] text-primary">
                ĐỘI HÌNH CỦA BẠN (Lv.{you.effectiveLevel}) — Click để chọn Lead
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {you.party.map((mon, idx) => (
                  <button
                    key={mon.uid}
                    type="button"
                    disabled={!canControl || you.leadChosen}
                    onClick={() => onAction(you.seat, { type: 'lead', partyIndex: idx })}
                    className={`rounded-sm border p-2 text-left transition ${
                      you.leadChosen && you.activeIndex === idx
                        ? 'border-success bg-success/15'
                        : 'border-base-300 hover:border-primary/70'
                    }`}
                  >
                    <div className="font-bold text-[11px] truncate">{formatPokemonName(mon.name)}</div>
                    <div className="text-[9px] opacity-75">
                      {mon.types.map((t) => t.toUpperCase()).join('/')} · SPE {mon.spe}
                    </div>
                    <div className="text-[9px] text-warning truncate">@ {mon.heldItem || 'none'}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Opponent Preview */}
            <div className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1.5">
              <div className="font-bold text-[11px] text-warning">
                ĐỘI HÌNH ĐỐI THỦ ({opp.displayName} · Lv.{opp.effectiveLevel})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {opp.party.map((mon) => (
                  <div
                    key={mon.uid}
                    className="rounded-sm border border-base-300 bg-base-200/40 p-2 text-[10px]"
                  >
                    <div className="font-bold truncate">{formatPokemonName(mon.name)}</div>
                    <div className="text-[9px] opacity-75">{mon.types.map((t) => t.toUpperCase()).join('/')}</div>
                    <div className="text-[9px] opacity-75 truncate">
                      {rules.openTeamSheet ? `@ ${mon.heldItem || 'none'}` : '[Closed Sheet]'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Active Combat Stage (shown in battle & finished) */}
      {battle.phase !== 'preview' && youMon && oppMon && (
        <>
          <TeamEffectBadgeBar label="FIELD & SIDE" badges={fieldTeamBadges} />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Your Active Card */}
            <div className="rounded-sm border border-primary/50 bg-base-100 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-primary">
                  {you.displayName} · {formatPokemonName(youMon.name)} Lv.{youMon.level}
                  {you.teraUid === youMon.uid && (
                    <span className="ml-1 badge badge-xs badge-info">TERA {you.teraType?.toUpperCase()}</span>
                  )}
                </span>
                <span className="font-mono text-[10px] font-bold">
                  {youMon.hp}/{youMon.maxHp} HP
                </span>
              </div>

              <UiProgressBar
                value={youMon.hp}
                max={youMon.maxHp}
                width={22}
                tone={youMon.hp / Math.max(1, youMon.maxHp) > 0.5 ? 'success' : youMon.hp / Math.max(1, youMon.maxHp) > 0.25 ? 'warning' : 'error'}
              />

              <PokemonEffectBadgeBar badges={youBadges} />

              <div className="flex items-center justify-between gap-2">
                <PokemonAsciiAvatar
                  dexId={youMon.dexId}
                  name={youMon.name}
                  isShiny={youMon.isShiny}
                  ascii={youAscii ?? getFallbackAsciiPortrait(youMon.dexId, youMon.name)}
                  preClassName="overflow-x-auto border border-base-300/60 bg-base-200/20 p-1.5 text-[7px] leading-[1.0]"
                />
                <div className="flex-1 text-[10px] space-y-0.5">
                  <div>
                    Types: <strong>{youMon.types.map((t) => t.toUpperCase()).join('/')}</strong>
                  </div>
                  <div>Ability: {formatAbilityName(youMon.ability)}</div>
                  <div>Item: {youMon.heldItem || '(None)'}</div>
                  <div>
                    Alive: {you.party.filter((m) => m.hp > 0).length}/{you.party.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Opponent Active Card */}
            <div className="rounded-sm border border-warning/50 bg-base-100 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-warning">
                  {opp.displayName} · {formatPokemonName(oppMon.name)} Lv.{oppMon.level}
                  {opp.teraUid === oppMon.uid && (
                    <span className="ml-1 badge badge-xs badge-info">TERA {opp.teraType?.toUpperCase()}</span>
                  )}
                </span>
                <span className="font-mono text-[10px] font-bold">
                  {oppMon.hp}/{oppMon.maxHp} HP
                </span>
              </div>

              <UiProgressBar
                value={oppMon.hp}
                max={oppMon.maxHp}
                width={22}
                tone={oppMon.hp / Math.max(1, oppMon.maxHp) > 0.5 ? 'warning' : 'error'}
              />

              <PokemonEffectBadgeBar badges={oppBadges} />

              <div className="flex items-center justify-between gap-2">
                <PokemonAsciiAvatar
                  dexId={oppMon.dexId}
                  name={oppMon.name}
                  isShiny={oppMon.isShiny}
                  ascii={oppAscii ?? getFallbackAsciiPortrait(oppMon.dexId, oppMon.name)}
                  preClassName="overflow-x-auto border border-base-300/60 bg-base-200/20 p-1.5 text-[7px] leading-[1.0]"
                />
                <div className="flex-1 text-[10px] space-y-0.5">
                  <div>
                    Types: <strong>{oppMon.types.map((t) => t.toUpperCase()).join('/')}</strong>
                  </div>
                  <div>Ability: {formatAbilityName(oppMon.ability)}</div>
                  <div>Item: {rules.openTeamSheet ? oppMon.heldItem || '(None)' : '[Hidden]'}</div>
                  <div>
                    Alive: {opp.party.filter((m) => m.hp > 0).length}/{opp.party.length} ·{' '}
                    {oppHasPending ? (
                      <span className="text-success font-bold">[LOCKED]</span>
                    ) : (
                      <span className="opacity-70">[Thinking...]</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Command Panel OR Series Action */}
          {battle.phase === 'finished' ? (
            <div className="rounded-sm border border-success/60 bg-success/10 p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-success">
                🏆 CHIẾN THẮNG THUỘC VỀ SEAT {battle.winnerSeat} (
                {battle.winnerSeat === 1 ? battle.p1.displayName : battle.p2.displayName})!
              </div>
              {onNextGameOrRematch && viewerRole !== 'spectator' && (
                <button
                  type="button"
                  onClick={onNextGameOrRematch}
                  className="btn btn-sm btn-primary gap-1.5"
                >
                  <UiIcon icon={RotateCcw} ascii="[NXT]" className="h-3.5 w-3.5" />
                  <span>
                    {seriesOver ? 'Rematch (Đổi First Pick -> Lobby)' : 'Ván tiếp theo (Bo3 · Đổi First Pick)'}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-2.5">
              {/* Waiting / Forced Switch Banner */}
              {you.needsForcedSwitch ? (
                <div className="rounded-sm border border-error/60 bg-error/10 px-2.5 py-1.5 text-[11px] font-bold text-error">
                  ⚠ {formatPokemonName(youMon.name)} đã gục — Bắt buộc chọn Pokémon thay thế ở hàng Switch bên dưới!
                </div>
              ) : (battle.p1.needsForcedSwitch || battle.p2.needsForcedSwitch) ? (
                <div className="rounded-sm border border-warning/50 bg-warning/10 px-2.5 py-1.5 text-[11px]">
                  ⏳ Đang chờ đối thủ chọn Pokémon thay thế sau khi gục...
                </div>
              ) : youHasPending ? (
                <div className="rounded-sm border border-info/50 bg-info/10 px-2.5 py-1.5 text-[11px] text-info font-semibold">
                  🔒 Bạn đã khóa lệnh lượt {battle.turn} — đang chờ đối thủ chọn xong...
                </div>
              ) : null}

              {/* Move Buttons */}
              {!you.needsForcedSwitch && !(battle.p1.needsForcedSwitch || battle.p2.needsForcedSwitch) && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[11px]">CHỌN CHIÊU THỨC ({you.displayName})</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {megaEligible && (
                        <label className="flex items-center gap-1 cursor-pointer badge badge-xs badge-secondary py-2">
                          <input
                            type="checkbox"
                            className="checkbox checkbox-xs"
                            disabled={!canControl || youHasPending}
                            checked={wantMega}
                            onChange={(e) => setWantMega(e.target.checked)}
                          />
                          <span>Mega Evolve</span>
                        </label>
                      )}
                      {teraEligible && (
                        <label className="flex items-center gap-1 cursor-pointer badge badge-xs badge-info py-2">
                          <input
                            type="checkbox"
                            className="checkbox checkbox-xs"
                            disabled={!canControl || youHasPending}
                            checked={wantTera}
                            onChange={(e) => setWantTera(e.target.checked)}
                          />
                          <UiIcon icon={Sparkles} ascii="*" className="h-3 w-3" />
                          <span>Tera ({(youMon.teraType ?? youMon.types[0] ?? 'normal').toUpperCase()})</span>
                        </label>
                      )}
                      {canControl && (
                        <button
                          type="button"
                          onClick={() => onAction(you.seat, { type: 'forfeit' })}
                          className="btn btn-xs btn-ghost text-error h-6 min-h-0 gap-1 border border-error/40"
                        >
                          <UiIcon icon={Flag} ascii="[GG]" className="h-3 w-3" />
                          <span>Đầu hàng</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
                    {youMon.moves.map((mv, idx) => {
                      const effMult =
                        mv.category === 'status'
                          ? 1
                          : getBattleTypeMultiplier(mv.type, oppMon.types);
                      const vestBlocked = youMon.heldItem === 'assault-vest' && mv.category === 'status';
                      const choiceBlocked =
                        Boolean(you.volatile.choiceLockedMove) &&
                        mv.name !== you.volatile.choiceLockedMove &&
                        youMon.moves.some((m) => m.name === you.volatile.choiceLockedMove);
                      return (
                        <button
                          key={`${mv.name}-${idx}`}
                          type="button"
                          disabled={!canControl || youHasPending || vestBlocked || choiceBlocked || mv.pp <= 0}
                          onClick={() => {
                            onAction(you.seat, {
                              type: 'move',
                              moveIndex: idx,
                              useMega: wantMega && megaEligible,
                              useTera: wantTera && teraEligible,
                            });
                            setWantMega(false);
                            setWantTera(false);
                          }}
                          className="rounded-sm border border-base-300 bg-base-200/40 px-2.5 py-2 text-left hover:border-primary hover:bg-primary/10 disabled:opacity-45"
                        >
                          <div className="flex items-center justify-between font-bold text-[11px]">
                            <span className="truncate">{formatPokemonName(mv.name)}</span>
                            <span className="text-[9px] opacity-75">
                              {mv.pp}/{mv.maxPp}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[9px] pt-0.5">
                            <span>
                              {mv.type.toUpperCase()} · {mv.category.slice(0, 3).toUpperCase()} ·{' '}
                              {mv.power ?? '-'}
                            </span>
                            {mv.category !== 'status' && effMult !== 1 && (
                              <span
                                className={
                                  effMult >= 2
                                    ? 'text-success font-bold'
                                    : effMult === 0
                                      ? 'text-error font-bold'
                                      : 'text-warning'
                                }
                              >
                                {effMult}x
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <UiDivider />

              {/* Bench Party Switch Panel */}
              <div className="space-y-1">
                <div className="text-[10px] font-bold opacity-80 flex items-center gap-1">
                  <UiIcon icon={Shield} ascii="[SW]" className="h-3 w-3" />
                  <span>ĐỔI POKÉMON TRONG ĐỘI ({you.party.filter((m) => m.hp > 0).length} còn sống)</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1">
                  {you.party.map((mon, idx) => {
                    const isSelf = idx === you.activeIndex;
                    const dead = mon.hp <= 0;
                    const canSwitchThis =
                      canControl &&
                      !youHasPending &&
                      !isSelf &&
                      !dead &&
                      (you.needsForcedSwitch || !(battle.p1.needsForcedSwitch || battle.p2.needsForcedSwitch));
                    return (
                      <button
                        key={mon.uid}
                        type="button"
                        disabled={!canSwitchThis}
                        onClick={() => onAction(you.seat, { type: 'switch', partyIndex: idx })}
                        className={`rounded-sm border px-2 py-1 text-left text-[10px] ${
                          isSelf
                            ? 'border-primary bg-primary/15 font-bold'
                            : dead
                              ? 'border-error/40 bg-error/5 opacity-45'
                              : 'border-base-300 hover:border-info'
                        }`}
                      >
                        <div className="truncate">{formatPokemonName(mon.name)}</div>
                        <div className="text-[9px] opacity-80">
                          {dead ? 'KO' : `${mon.hp}/${mon.maxHp}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Turn-by-Turn Battle Log */}
          <div className="rounded-sm border border-base-300 bg-base-100 p-2.5 space-y-1">
            <div className="font-bold text-[10px] opacity-80">BATTLE LOG ({battle.logs.length})</div>
            <div className="h-36 overflow-y-auto space-y-0.5 text-[10px] font-mono">
              {battle.logs.map((line, idx) => (
                <div key={idx} className="border-b border-base-300/35 pb-0.5 last:border-b-0">
                  <StealthText text={line} />
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
