/**
 * @file src/pokemon/PokemonStatPopover.tsx
 * @brief Floating Party & PC Box Pokémon Menu & Dual-Layer EV/IV Radar Graph Popover.
 * @details Renders an interactive hexagon radar graph (`IV 0..31` vs `EV 0..252`), 6-stat progress breakdown
 *          with Nature `+10% / -10%` indicators, and quick actions (`Set Lead`, `Swap Slot`, `To Party`, `Pokédex`).
 *          Switches seamlessly to a pure monospace ASCII bar layout in Stealth Mode (`zero <svg>` elements).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Crown, RefreshCw, X } from 'lucide-react';
import type { PokemonOwnedInstance, PokemonStatSpread } from '../../shared/types';
import { buildStealthAsciiBar, UiIcon } from '../components/StealthPrimitives';
import { useStealthFormatter } from '../utils/stealthText';
import { useUiMode } from '../utils/uiMode';
import { formatDexId, formatPokemonName } from './pokedexData';
import {
  formatAbilityName,
  formatNatureTag,
  getNatureMultiplier,
  RARITY_BADGE_CLASS,
  classifyPokemonRarity,
} from './pokemonEngine';

export type PokemonStatKey = keyof PokemonStatSpread;

/**
 * @brief Clockwise stat axis ordering matching standard 6-axis competitive Poké-hex radar graphs.
 */
export const STAT_RADAR_AXES: ReadonlyArray<{
  readonly key: PokemonStatKey;
  readonly label: string;
}> = [
  { key: 'hp', label: 'HP' },
  { key: 'atk', label: 'ATK' },
  { key: 'def', label: 'DEF' },
  { key: 'spe', label: 'SPE' },
  { key: 'spd', label: 'SPD' },
  { key: 'spa', label: 'SPA' },
];

/**
 * @brief Normalized breakdown metrics for a single stat row inside {@link PokemonStatPopover}.
 */
export interface StatBreakdownRow {
  key: PokemonStatKey;
  label: string;
  combatStat: number;
  base: number;
  iv: number;
  ev: number;
  natureMult: number;
  ivPct: number;
  evPct: number;
}

/**
 * @brief Complete quantitative IV/EV summary for an owned Pokémon instance.
 */
export interface PokemonStatBreakdown {
  rows: StatBreakdownRow[];
  ivTotal: number;
  ivMax: number;
  ivPct: number;
  perfectIvCount: number;
  evTotal: number;
  evMax: number;
  evRemaining: number;
  bst: number;
}

/**
 * @brief Bounding rectangle from the clicked Party Pokémon card used to position the floating popover safely inside the viewport.
 */
export interface PopoverAnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/**
 * @brief Props for {@link PokemonStatPopover}.
 */
export interface PokemonStatPopoverProps {
  /** Target owned Pokémon inspected from the trainer's Party or PC Box. */
  readonly mon: PokemonOwnedInstance;
  /** Storage container origin (`'party'` default or `'box'` for PC Storage). */
  readonly location?: 'party' | 'box';
  /** Zero-based Party slot index (`0..5`) when `location === 'party'`. */
  readonly partyIndex?: number;
  /** Zero-based PC Box index when `location === 'box'`. */
  readonly boxIndex?: number;
  /** Current Party obedience level cap used to enable/disable `Set Lead` and `To Party`. */
  readonly levelCap: number;
  /** Whether this Pokémon is currently the active Battle Lead (`partyIndex === activePartyIndex`). */
  readonly isLead?: boolean;
  /** Currently selected source slot index for manual Party/PC swapping, or `null`. */
  readonly swapPartySlot: number | null;
  /** Disable interactive mutation buttons while an async Worker request is running. */
  readonly busy?: boolean;
  /** Clicked card DOM rectangle used to anchor the popover near the card. */
  readonly anchorRect?: PopoverAnchorRect | null;
  /** Callback closing the popover (`Esc`, outside click, or `[×]`). */
  readonly onClose: () => void;
  /** Callback setting this Party slot as active Lead. */
  readonly onSetLead?: (partyIndex: number) => void;
  /** Callback selecting this slot for Swap Mode (or immediately swapping with `swapPartySlot`). */
  readonly onToggleSwap?: (partyIndex: number) => void;
  /** Callback withdrawing or swapping a PC Box Pokémon into the active Party. */
  readonly onMoveToParty?: () => void;
  /** Custom label for the PC Box `To Party` / `Swap` action button. */
  readonly moveToPartyLabel?: string;
  /** Callback jumping to this species in the Pokédex drawer/tab. */
  readonly onInspectDex?: (dexId: number) => void;
}

/**
 * @brief Extracts all 6 stat rows, IV/EV totals, perfect-31 counts, and Nature modifiers for a Pokémon.
 * @param mon Owned Pokémon instance.
 * @return Structured {@link PokemonStatBreakdown} object.
 */
export function buildPokemonStatBreakdown(mon: PokemonOwnedInstance): PokemonStatBreakdown {
  const ivSource = mon.ivs ?? { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 };
  const evSource = mon.evs ?? { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

  const combatByKey: Record<PokemonStatKey, number> = {
    hp: mon.maxHp,
    atk: mon.atk,
    def: mon.def,
    spa: mon.spa,
    spd: mon.spd,
    spe: mon.spe,
  };

  let ivTotal = 0;
  let evTotal = 0;
  let perfectIvCount = 0;
  let bst = 0;

  const rows: StatBreakdownRow[] = STAT_RADAR_AXES.map(({ key, label }) => {
    const iv = Math.max(0, Math.min(31, Math.round(ivSource[key] ?? 15)));
    const ev = Math.max(0, Math.min(252, Math.round(evSource[key] ?? 0)));
    const base = mon.baseStats[key] ?? 50;
    const natureMult = key === 'hp' ? 1 : getNatureMultiplier(mon.nature, key);
    ivTotal += iv;
    evTotal += ev;
    bst += base;
    if (iv >= 31) perfectIvCount += 1;

    return {
      key,
      label,
      combatStat: combatByKey[key],
      base,
      iv,
      ev,
      natureMult,
      ivPct: Math.round((iv / 31) * 100),
      evPct: Math.round((ev / 252) * 100),
    };
  });

  return {
    rows,
    ivTotal,
    ivMax: 186,
    ivPct: Math.round((ivTotal / 186) * 100),
    perfectIvCount,
    evTotal,
    evMax: 510,
    evRemaining: Math.max(0, 510 - evTotal),
    bst,
  };
}

/**
 * @brief Projects 6 normalized radar axis values (`0..maxVal`) into SVG `(x, y)` coordinates and polygon points string.
 * @param values Ordered values matching {@link STAT_RADAR_AXES} (`HP, ATK, DEF, SPE, SPD, SPA`).
 * @param maxVal Upper axis bound (`31` for IVs, `252` for EVs).
 * @param cx SVG center X.
 * @param cy SVG center Y.
 * @param radius Maximum outer ring radius in SVG pixels.
 * @param minFraction Optional inner minimum visual fraction (`0..1`) so zero EVs stay anchored cleanly.
 * @return `{ vertices, pointsAttr }` ready for `<polygon>` and vertex `<circle>` elements.
 */
export function computeRadarPolygonPoints(
  values: readonly number[],
  maxVal: number,
  cx: number,
  cy: number,
  radius: number,
  minFraction: number = 0.04,
): { vertices: Array<{ x: number; y: number }>; pointsAttr: string } {
  const safeMax = Math.max(1, maxVal);
  const vertices: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < STAT_RADAR_AXES.length; i += 1) {
    const raw = values[i] ?? 0;
    const norm = Math.max(0, Math.min(1, raw / safeMax));
    const frac = raw > 0 ? Math.max(minFraction + 0.04, norm) : minFraction;
    const angleRad = (-Math.PI / 2) + (i * Math.PI * 2) / STAT_RADAR_AXES.length;
    const x = Number((cx + Math.cos(angleRad) * radius * frac).toFixed(2));
    const y = Number((cy + Math.sin(angleRad) * radius * frac).toFixed(2));
    vertices.push({ x, y });
  }
  return {
    vertices,
    pointsAttr: vertices.map((v) => `${v.x},${v.y}`).join(' '),
  };
}

/**
 * @brief Computes viewport-clamped `left` / `top` coordinates for the popover near an anchor card.
 * @param anchorRect Bounding rect of the clicked card (or null for fallback centering).
 * @param viewportW Current window innerWidth.
 * @param viewportH Current window innerHeight.
 * @param popW Desired popover width in pixels.
 * @param popH Estimated popover height in pixels.
 * @return Safe `{ left, top }` coordinates inside the visible viewport.
 */
export function computeClampedPopoverPosition(
  anchorRect: PopoverAnchorRect | null | undefined,
  viewportW: number,
  viewportH: number,
  popW: number = 356,
  popH: number = 468,
): { left: number; top: number } {
  const margin = 12;
  const maxLeft = Math.max(margin, viewportW - popW - margin);
  const maxTop = Math.max(margin, viewportH - popH - margin);
  if (!anchorRect) {
    return {
      left: Math.max(margin, Math.round((viewportW - popW) / 2)),
      top: Math.max(margin, Math.round((viewportH - popH) / 2)),
    };
  }
  // Prefer spawning right next to the card; fall back to left side, then align horizontally inside viewport.
  const canFitRight = anchorRect.right + 10 + popW <= viewportW - margin;
  const canFitLeft = anchorRect.left - 10 - popW >= margin;
  const preferredLeft = canFitRight
    ? anchorRect.right + 10
    : canFitLeft
      ? anchorRect.left - 10 - popW
      : anchorRect.left + Math.round((anchorRect.width - popW) / 2);
  const preferredTop = anchorRect.top;

  return {
    left: Math.max(margin, Math.min(maxLeft, Math.round(preferredLeft))),
    top: Math.max(margin, Math.min(maxTop, Math.round(preferredTop))),
  };
}

/**
 * @brief Interactive Party Pokémon Menu & Dual-Layer EV/IV Radar Graph Popover component.
 * @param props Popover configuration, target Pokémon, anchor rect, and action callbacks.
 * @return Fixed floating menu popover JSX element.
 */
export function PokemonStatPopover({
  mon,
  location = 'party',
  partyIndex = 0,
  boxIndex = 0,
  levelCap,
  isLead = false,
  swapPartySlot,
  busy = false,
  anchorRect,
  onClose,
  onSetLead,
  onToggleSwap,
  onMoveToParty,
  moveToPartyLabel,
  onInspectDex,
}: PokemonStatPopoverProps) {
  const { isStealth } = useUiMode();
  const fmtUi = useStealthFormatter();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [chartLayer, setChartLayer] = useState<'both' | 'ev' | 'iv'>('both');

  const breakdown = useMemo(() => buildPokemonStatBreakdown(mon), [mon]);
  const monRarity = mon.rarity ?? classifyPokemonRarity(mon.dexId, breakdown.bst);

  const pos = useMemo(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    return computeClampedPopoverPosition(anchorRect, vw, vh, 356, 480);
  }, [anchorRect]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('[data-party-card-idx], [data-box-card-uid]')) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const cx = 110;
  const cy = 96;
  const maxR = 68;
  const ringFractions = [0.33, 0.66, 1.0];

  const ivRadar = useMemo(
    () =>
      computeRadarPolygonPoints(
        breakdown.rows.map((r) => r.iv),
        31,
        cx,
        cy,
        maxR,
        0.06,
      ),
    [breakdown.rows],
  );

  const evRadar = useMemo(
    () =>
      computeRadarPolygonPoints(
        breakdown.rows.map((r) => r.ev),
        252,
        cx,
        cy,
        maxR,
        0.04,
      ),
    [breakdown.rows],
  );

  const labelPoints = useMemo(() => {
    return breakdown.rows.map((r, i) => {
      const angleRad = (-Math.PI / 2) + (i * Math.PI * 2) / STAT_RADAR_AXES.length;
      const lx = Number((cx + Math.cos(angleRad) * (maxR + 18)).toFixed(2));
      const ly = Number((cy + Math.sin(angleRad) * (maxR + 15)).toFixed(2));
      return { ...r, lx, ly };
    });
  }, [breakdown.rows]);

  const isSwapSource = swapPartySlot === partyIndex;
  const displayName = mon.nickname
    ? `${mon.nickname} (${formatPokemonName(mon.name)})`
    : formatPokemonName(mon.name);

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`EV IV Graph ${displayName}`}
      data-stat-popover="true"
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      className="vs-animate-pop fixed z-50 w-[356px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] overflow-y-auto rounded-sm border border-info/75 bg-base-100 p-2.5 font-mono text-[10px] text-base-content shadow-2xl space-y-2"
    >
      {/* Popover Title Bar */}
      <div className="flex items-start justify-between gap-2 border-b border-base-300 pb-1.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-base-content/50 font-semibold">
              {location === 'box' ? `PC #${boxIndex + 1}` : `#${partyIndex + 1}`}
            </span>
            <span className="font-bold text-[11px] truncate">
              {formatDexId(mon.dexId)} {displayName}
            </span>
            <span className="text-info font-semibold">Lv.{mon.level}</span>
            <span
              className={`inline-flex items-center rounded-sm border px-1 py-0 text-[8px] font-bold uppercase ${RARITY_BADGE_CLASS[monRarity]}`}
            >
              {monRarity}
            </span>
          </div>
          <div className="text-[9px] text-base-content/70 flex flex-wrap items-center gap-1.5">
            <span className="text-info">{formatNatureTag(mon.nature)}</span>
            {mon.ability && (
              <span className="text-success font-semibold">Trait: {formatAbilityName(mon.ability)}</span>
            )}
            <span>BST {breakdown.bst}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Đóng menu (Esc)"
          className="border border-base-300 bg-base-200 px-1.5 py-0.5 text-[10px] hover:border-error/60 hover:text-error shrink-0"
        >
          <UiIcon icon={X} ascii="[x]" className="h-3 w-3" />
        </button>
      </div>

      {/* Layer Switcher & Summary Pills */}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          {(['both', 'ev', 'iv'] as const).map((layer) => (
            <button
              key={layer}
              type="button"
              onClick={() => setChartLayer(layer)}
              className={`border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                chartLayer === layer
                  ? 'border-info bg-info/20 text-info'
                  : 'border-base-300 bg-base-200/50 text-base-content/70 hover:border-info/50'
              }`}
            >
              {layer === 'both' ? 'EV + IV' : layer.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-[9px]">
          <span className="border border-sky-400/50 bg-sky-500/10 px-1.5 py-0.5 text-sky-300 font-semibold">
            IV {breakdown.ivTotal}/{breakdown.ivMax} ({breakdown.ivPct}%)
          </span>
          <span className="border border-success/60 bg-success/10 px-1.5 py-0.5 text-success font-semibold">
            EV {breakdown.evTotal}/{breakdown.evMax}
          </span>
        </div>
      </div>

      {/* Hexagon Radar Graph (Normal Mode) OR Pure-ASCII Meter Grid (Stealth Mode) */}
      {!isStealth ? (
        <div className="rounded-sm border border-base-300 bg-base-200/35 p-1.5 flex flex-col items-center">
          <svg
            viewBox="0 0 220 192"
            className="w-[220px] h-[192px] select-none"
            role="img"
            aria-label={`Radar graph IV và EV của ${displayName}`}
          >
            {/* Concentric Hex Grid */}
            {ringFractions.map((frac) => {
              const ringPts = computeRadarPolygonPoints(
                [1, 1, 1, 1, 1, 1],
                1 / frac,
                cx,
                cy,
                maxR,
                0,
              );
              return (
                <polygon
                  key={frac}
                  points={ringPts.pointsAttr}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={frac === 1 ? 0.28 : 0.14}
                  strokeDasharray={frac < 1 ? '2 2' : undefined}
                  strokeWidth={frac === 1 ? 1.2 : 0.8}
                />
              );
            })}

            {/* 6 Axis Spokes */}
            {STAT_RADAR_AXES.map((_, idx) => {
              const angleRad = (-Math.PI / 2) + (idx * Math.PI * 2) / STAT_RADAR_AXES.length;
              const x2 = cx + Math.cos(angleRad) * maxR;
              const y2 = cy + Math.sin(angleRad) * maxR;
              return (
                <line
                  key={idx}
                  x1={cx}
                  y1={cy}
                  x2={x2}
                  y2={y2}
                  stroke="currentColor"
                  strokeOpacity={0.18}
                  strokeWidth={0.8}
                />
              );
            })}

            {/* IV Polygon Layer (0..31, Sky Blue) */}
            {(chartLayer === 'both' || chartLayer === 'iv') && (
              <g>
                <polygon
                  points={ivRadar.pointsAttr}
                  fill="rgba(56, 189, 248, 0.22)"
                  stroke="#38bdf8"
                  strokeWidth={1.6}
                />
                {ivRadar.vertices.map((pt, idx) => {
                  const isMaxIv = (breakdown.rows[idx]?.iv ?? 0) >= 31;
                  return (
                    <circle
                      key={`iv-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isMaxIv ? 3.2 : 2.3}
                      fill={isMaxIv ? '#f5b942' : '#38bdf8'}
                      stroke="#0f172a"
                      strokeWidth={0.6}
                    />
                  );
                })}
              </g>
            )}

            {/* EV Polygon Layer (0..252, Emerald Green) */}
            {(chartLayer === 'both' || chartLayer === 'ev') && (
              <g>
                <polygon
                  points={evRadar.pointsAttr}
                  fill="rgba(78, 201, 123, 0.28)"
                  stroke="#4ec97b"
                  strokeWidth={1.8}
                />
                {evRadar.vertices.map((pt, idx) => {
                  const isMaxEv = (breakdown.rows[idx]?.ev ?? 0) >= 252;
                  return (
                    <circle
                      key={`ev-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isMaxEv ? 3.4 : 2.4}
                      fill={isMaxEv ? '#4ade80' : '#4ec97b'}
                      stroke="#0f172a"
                      strokeWidth={0.6}
                    />
                  );
                })}
              </g>
            )}

            {/* Axis Labels with Nature Modifiers */}
            {labelPoints.map((lp) => {
              const suffix = lp.natureMult > 1 ? '+' : lp.natureMult < 1 ? '-' : '';
              const fill =
                lp.natureMult > 1
                  ? '#4ec97b'
                  : lp.natureMult < 1
                    ? '#f16a6a'
                    : 'currentColor';
              return (
                <text
                  key={lp.key}
                  x={lp.lx}
                  y={lp.ly}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={fill}
                  fontSize={9}
                  fontWeight={700}
                >
                  {`${lp.label}${suffix}`}
                </text>
              );
            })}
          </svg>
          <div className="flex flex-wrap items-center justify-center gap-3 text-[9px] text-base-content/75">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-sky-400" />
              IV (0–31){breakdown.perfectIvCount > 0 ? ` · ${breakdown.perfectIvCount}×31` : ''}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-success" />
              EV (0–252) · Dư {breakdown.evRemaining}
            </span>
          </div>
        </div>
      ) : (
        <div className="border border-base-300 bg-base-200/40 px-2 py-1.5 text-[9px] text-base-content/80">
          <div>
            // EV/IV RADAR ({breakdown.perfectIvCount}x MAX-IV | EV DƯ: {breakdown.evRemaining})
          </div>
        </div>
      )}

      {/* 6-Stat Bar Breakdown Table */}
      <div className="border border-base-300 bg-base-200/25 p-1.5 space-y-1">
        {breakdown.rows.map((row) => {
          const natureSign = row.natureMult > 1 ? '↑' : row.natureMult < 1 ? '↓' : '';
          const natureTone =
            row.natureMult > 1
              ? 'text-success font-bold'
              : row.natureMult < 1
                ? 'text-error font-bold'
                : 'text-base-content/85 font-semibold';
          return (
            <div key={row.key} className="grid grid-cols-[54px_38px_1fr_1fr] items-center gap-1.5 text-[9px]">
              <span className={natureTone}>
                {row.label}
                {natureSign ? ` ${fmtUi(natureSign)}` : ''}
              </span>
              <span className="text-right font-mono font-semibold text-base-content/90">
                {row.combatStat}
              </span>

              {/* IV Gauge */}
              {isStealth ? (
                <span className={row.iv >= 31 ? 'text-warning font-bold' : 'text-info'}>
                  {buildStealthAsciiBar(row.iv, 31, 6)} {row.iv}
                </span>
              ) : (
                <div className="space-y-0.5" title={`IV ${row.label}: ${row.iv}/31 (Base ${row.base})`}>
                  <div className="flex items-center justify-between text-[8px]">
                    <span className={row.iv >= 31 ? 'text-warning font-bold' : 'text-sky-300'}>
                      IV {row.iv}
                    </span>
                    {row.iv >= 31 && <span className="text-warning font-bold">MAX</span>}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-xs bg-base-300">
                    <div
                      style={{ width: `${row.ivPct}%` }}
                      className={`h-full ${row.iv >= 31 ? 'bg-warning' : 'bg-sky-400'}`}
                    />
                  </div>
                </div>
              )}

              {/* EV Gauge */}
              {isStealth ? (
                <span className={row.ev >= 252 ? 'text-success font-bold' : 'text-base-content/75'}>
                  {buildStealthAsciiBar(row.ev, 252, 6)} {row.ev}
                </span>
              ) : (
                <div className="space-y-0.5" title={`EV ${row.label}: ${row.ev}/252`}>
                  <div className="flex items-center justify-between text-[8px]">
                    <span className={row.ev >= 252 ? 'text-success font-bold' : 'text-emerald-300'}>
                      EV {row.ev}
                    </span>
                    {row.ev >= 252 && <span className="text-success font-bold">252</span>}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-xs bg-base-300">
                    <div
                      style={{ width: `${row.evPct}%` }}
                      className={`h-full ${row.ev >= 252 ? 'bg-success' : 'bg-emerald-400/85'}`}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Menu Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-base-300">
        <div className="flex flex-wrap items-center gap-1">
          {location === 'party' && !isLead && onSetLead && (
            <button
              type="button"
              disabled={busy || mon.level > levelCap}
              onClick={() => {
                onSetLead(partyIndex);
                onClose();
              }}
              className="border border-info/60 bg-info/15 px-1.5 py-0.5 text-[9px] text-info font-semibold hover:bg-info/25 disabled:opacity-35 inline-flex items-center gap-1"
            >
              <UiIcon icon={Crown} ascii="[LD]" className="h-3 w-3" />
              <span>Đặt Lead</span>
            </button>
          )}
          {location === 'party' && onToggleSwap && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onToggleSwap(partyIndex);
                onClose();
              }}
              className={`border px-1.5 py-0.5 text-[9px] font-semibold inline-flex items-center gap-1 ${
                isSwapSource
                  ? 'border-warning bg-warning/25 text-warning'
                  : swapPartySlot !== null
                    ? 'border-warning/70 bg-warning/15 text-warning'
                    : 'border-base-300 bg-base-200 hover:border-warning/60'
              }`}
            >
              <UiIcon icon={RefreshCw} ascii="[SWP]" className="h-3 w-3" />
              <span>
                {isSwapSource
                  ? 'Hủy chọn Đổi'
                  : swapPartySlot !== null
                    ? `Đổi ↔ #${swapPartySlot + 1}`
                    : 'Chọn đổi Slot'}
              </span>
            </button>
          )}
          {location === 'box' && onMoveToParty && (
            <button
              type="button"
              disabled={busy || mon.level > levelCap}
              onClick={() => {
                onMoveToParty();
                onClose();
              }}
              className="border border-info/60 bg-info/15 px-1.5 py-0.5 text-[9px] text-info font-semibold hover:bg-info/25 disabled:opacity-35 inline-flex items-center gap-1"
            >
              <UiIcon icon={RefreshCw} ascii="[PTY]" className="h-3 w-3" />
              <span>{moveToPartyLabel ?? '+ To Party'}</span>
            </button>
          )}
          {onInspectDex && (
            <button
              type="button"
              onClick={() => {
                onInspectDex(mon.dexId);
                onClose();
              }}
              className="border border-base-300 bg-base-200 px-1.5 py-0.5 text-[9px] hover:border-info/60 inline-flex items-center gap-1"
            >
              <UiIcon icon={BookOpen} ascii="[DEX]" className="h-3 w-3" />
              <span>Pokédex</span>
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="border border-base-300 bg-base-100 px-2 py-0.5 text-[9px] hover:border-info/60"
        >
          Đóng
        </button>
      </div>
    </div>
  );
}
