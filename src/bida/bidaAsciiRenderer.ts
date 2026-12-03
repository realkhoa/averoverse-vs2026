/**
 * @file src/bida/bidaAsciiRenderer.ts
 * @brief Pure monospace ASCII table rasterizer for 8-Ball Pool & Carom Libre with sub-cell coordinate mapping.
 * @details Renders regulation 2:1 cloth bounds (`80x25` inside `82x27` cushioned frame), six pocket mouths or carom
 *          diamonds, near-cue P1 anchor zone, and the spawned `P2 -> P1` forward cast alignment line without cheat ghost-balls.
 */

import type {
  BidaBallState,
  BidaGameMode,
  BidaPoint,
} from '../../shared/bidaTypes';
import {
  clampTablePoint,
  computeCastVector,
  MAX_P1_RADIUS,
  POOL_POCKETS,
  TABLE_H,
  TABLE_W,
} from './bidaPhysics';

/** @brief Playable horizontal ASCII column count matching 2:1 table geometry in monospace fonts. */
export const ASCII_PLAY_COLS = 80;

/** @brief Playable vertical ASCII row count inside top/bottom cushions. */
export const ASCII_PLAY_ROWS = 25;

/** @brief Outer rendered grid width including left and right cushion borders. */
export const ASCII_TOTAL_COLS = ASCII_PLAY_COLS + 2;

/** @brief Outer rendered grid height including top and bottom cushion borders. */
export const ASCII_TOTAL_ROWS = ASCII_PLAY_ROWS + 2;

/**
 * @brief Semantic visual category of a single ASCII character cell for theme-aware monochrome/tinted styling.
 */
export type AsciiCellKind =
  | 'rail'
  | 'pocket'
  | 'cloth'
  | 'zone'
  | 'shaft'
  | 'ray'
  | 'marker1'
  | 'marker2'
  | 'cue'
  | 'cue2'
  | 'red'
  | 'eight'
  | 'solids'
  | 'stripes';

/**
 * @brief Styled ASCII character cell rendered inside the monospace table viewport.
 */
export interface AsciiTableCell {
  /** Single ASCII character glyph. */
  readonly ch: string;
  /** Semantic category driving color accenting in Normal and 70%-Saturation Stealth modes. */
  readonly kind: AsciiCellKind;
}

/**
 * @brief Returns true when a continuous physics table coordinate lies within `[0, TABLE_W] x [0, TABLE_H]`.
 * @param pt Table-space point (possibly outside rails).
 * @return True if inside playable cloth bounds.
 */
export function isPointInsideCloth(pt: BidaPoint): boolean {
  return pt.x >= 0 && pt.x <= TABLE_W && pt.y >= 0 && pt.y <= TABLE_H;
}

/**
 * @brief Converts a normalized pointer offset relative to the `<pre>` viewport into continuous table coordinates.
 * @param relX Horizontal normalized offset relative to `<pre>` width (may be `< 0` or `> 1` outside table).
 * @param relY Vertical normalized offset relative to `<pre>` height (may be `< 0` or `> 1` outside table).
 * @param clampToTable When true, clamps result inside `[0, TABLE_W] x [0, TABLE_H]` (default `false`).
 * @return Continuous {@link BidaPoint} in table coordinates.
 */
export function relativePointerToTablePoint(
  relX: number,
  relY: number,
  clampToTable = false,
): BidaPoint {
  const rawNormX = (relX * ASCII_TOTAL_COLS - 1) / ASCII_PLAY_COLS;
  const rawNormY = (relY * ASCII_TOTAL_ROWS - 1) / ASCII_PLAY_ROWS;
  const normX = clampToTable ? Math.max(0, Math.min(1, rawNormX)) : rawNormX;
  const normY = clampToTable ? Math.max(0, Math.min(1, rawNormY)) : rawNormY;
  const pt = {
    x: Number((normX * TABLE_W).toFixed(2)),
    y: Number((normY * TABLE_H).toFixed(2)),
  };
  return clampToTable ? clampTablePoint(pt) : pt;
}

/**
 * @brief Projects a continuous table coordinate (inside or outside rails) to percentage offsets of the `<pre>` viewport.
 * @param pt Continuous {@link BidaPoint} in table coordinate space.
 * @return Percentage offsets `{ leftPct, topPct }` suitable for positioned outer ASCII overlays.
 */
export function tablePointToRelativePercent(pt: BidaPoint): { leftPct: number; topPct: number } {
  const leftPct = ((1 + (pt.x / TABLE_W) * ASCII_PLAY_COLS) / ASCII_TOTAL_COLS) * 100;
  const topPct = ((1 + (pt.y / TABLE_H) * ASCII_PLAY_ROWS) / ASCII_TOTAL_ROWS) * 100;
  return { leftPct, topPct };
}

/**
 * @brief Converts a continuous physics table point onto integer ASCII grid indices including the 1-cell border frame.
 * @param pt Physics point in `[0, TABLE_W] x [0, TABLE_H]`.
 * @return `{ col, row }` within `[1..ASCII_PLAY_COLS] x [1..ASCII_PLAY_ROWS]`.
 */
export function tablePointToGridCell(pt: BidaPoint): { col: number; row: number } {
  const col = 1 + Math.max(0, Math.min(ASCII_PLAY_COLS - 1, Math.round((pt.x / TABLE_W) * (ASCII_PLAY_COLS - 1))));
  const row = 1 + Math.max(0, Math.min(ASCII_PLAY_ROWS - 1, Math.round((pt.y / TABLE_H) * (ASCII_PLAY_ROWS - 1))));
  return { col, row };
}

/**
 * @brief Picks the crisp ASCII slope character (`-`, `|`, `/`, `\`) corresponding to a cast direction vector on monospace cells.
 * @param dir Normalized 2D table direction vector `{ x, y }`.
 * @return Directional ASCII line glyph.
 */
export function pickDirectionalAsciiGlyph(dir: BidaPoint): string {
  const vx = (dir.x / TABLE_W) * ASCII_PLAY_COLS;
  const vy = (dir.y / TABLE_H) * ASCII_PLAY_ROWS;
  const absX = Math.abs(vx);
  const absY = Math.abs(vy);
  if (absX < 1e-6) return '|';
  const ratio = absY / absX;
  if (ratio < 0.28) return '-';
  if (ratio > 2.35) return '|';
  return vx * vy > 0 ? '\\' : '/';
}

/**
 * @brief Traces a continuous line segment onto the ASCII grid cleanly without crossing outer borders.
 * @param grid Mutable `ASCII_TOTAL_ROWS x ASCII_TOTAL_COLS` matrix.
 * @param from Start coordinate in table space.
 * @param to End coordinate in table space.
 * @param glyph ASCII character to paint.
 * @param kind Semantic cell kind assigned to painted cells.
 */
function rasterSegment(
  grid: AsciiTableCell[][],
  from: BidaPoint,
  to: BidaPoint,
  glyph: string,
  kind: AsciiCellKind,
): void {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist * 1.4));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const sample = {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    };
    if (!isPointInsideCloth(sample)) continue;
    const { col, row } = tablePointToGridCell(sample);
    const cell = grid[row]?.[col];
    if (!cell || cell.kind === 'rail' || cell.kind === 'pocket') continue;
    // Allow ray or shaft to sit over empty cloth/zone cleanly
    if (cell.kind === 'cloth' || cell.kind === 'zone' || (kind === 'shaft' && cell.kind === 'ray')) {
      grid[row]![col] = { ch: glyph, kind };
    }
  }
}

/**
 * @brief Clips a forward ray (`t >= 0`) against `[0, TABLE_W] x [0, TABLE_H]` using slab intersection.
 * @param origin Ray origin inside or outside table bounds.
 * @param dir Normalized cast vector `P2 -> P1`.
 * @return Entry and exit cloth endpoints, or `null` if the forward ray never intersects the cloth.
 */
function clipForwardRayToCloth(
  origin: BidaPoint,
  dir: BidaPoint,
): { start: BidaPoint; end: BidaPoint } | null {
  let tMin = 0;
  let tMax = 400;

  if (Math.abs(dir.x) < 1e-6) {
    if (origin.x < 0 || origin.x > TABLE_W) return null;
  } else {
    const invX = 1 / dir.x;
    const t1 = (0 - origin.x) * invX;
    const t2 = (TABLE_W - origin.x) * invX;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }

  if (Math.abs(dir.y) < 1e-6) {
    if (origin.y < 0 || origin.y > TABLE_H) return null;
  } else {
    const invY = 1 / dir.y;
    const t1 = (0 - origin.y) * invY;
    const t2 = (TABLE_H - origin.y) * invY;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }

  if (tMax < tMin) return null;
  return {
    start: clampTablePoint({ x: origin.x + dir.x * tMin, y: origin.y + dir.y * tMin }),
    end: clampTablePoint({ x: origin.x + dir.x * tMax, y: origin.y + dir.y * tMax }),
  };
}

/**
 * @brief Computes intersection endpoint where a ray originating at `origin` along unit vector `dir` exits the cloth.
 * @param origin Ray starting coordinate (inside or outside `[0, TABLE_W] x [0, TABLE_H]`).
 * @param dir Normalized direction vector `P2 -> P1`.
 * @return Furthest boundary point `[0..TABLE_W, 0..TABLE_H]`, or `origin` when the ray misses the cloth.
 */
export function rayToTableBoundary(origin: BidaPoint, dir: BidaPoint): BidaPoint {
  const clipped = clipForwardRayToCloth(origin, dir);
  return clipped ? clipped.end : origin;
}

/**
 * @brief Renders the entire table, balls, pockets/diamonds, P1 anchor halo, and `P2 -> P1` cast alignment line into ASCII cells.
 * @param opts Snapshot containing `mode`, `balls`, `cueBallId`, `p1`, `p2`, and `showP1Zone`.
 * @return 2D row-major array of {@link AsciiTableCell} objects (`27 x 82`).
 */
export function buildAsciiTableGrid(opts: {
  readonly mode: BidaGameMode;
  readonly balls: readonly BidaBallState[];
  readonly cueBallId: number;
  readonly p1: BidaPoint | null;
  readonly p2: BidaPoint | null;
  readonly showP1Zone?: boolean;
}): AsciiTableCell[][] {
  const grid: AsciiTableCell[][] = Array.from({ length: ASCII_TOTAL_ROWS }, () =>
    Array.from({ length: ASCII_TOTAL_COLS }, () => ({ ch: ' ', kind: 'cloth' as AsciiCellKind })),
  );

  // 1. Cushion rails & sight diamonds / 6 Pool pockets
  const midRow = 1 + Math.floor((ASCII_PLAY_ROWS - 1) / 2);
  const diamondCols = new Set([21, 41, 61]);

  for (let r = 0; r < ASCII_TOTAL_ROWS; r += 1) {
    for (let c = 0; c < ASCII_TOTAL_COLS; c += 1) {
      const topOrBot = r === 0 || r === ASCII_TOTAL_ROWS - 1;
      const leftOrRight = c === 0 || c === ASCII_TOTAL_COLS - 1;
      if (!topOrBot && !leftOrRight) continue;

      if (opts.mode === 'pool') {
        const isCornerPocket = topOrBot && leftOrRight;
        const isCornerJaw =
          (topOrBot && (c === 1 || c === ASCII_TOTAL_COLS - 2)) ||
          (leftOrRight && (r === 1 || r === ASCII_TOTAL_ROWS - 2));
        const isSidePocket = topOrBot && Math.abs(c - 41) <= 1;
        if (isCornerPocket || isSidePocket) {
          grid[r]![c] = { ch: 'O', kind: 'pocket' };
          continue;
        }
        if (isCornerJaw) {
          grid[r]![c] = { ch: '+', kind: 'rail' };
          continue;
        }
      }

      if (topOrBot && leftOrRight) {
        grid[r]![c] = { ch: '+', kind: 'rail' };
      } else if (topOrBot) {
        grid[r]![c] = { ch: diamondCols.has(c) ? '*' : '=', kind: 'rail' };
      } else {
        grid[r]![c] = { ch: r === midRow ? '*' : '|', kind: 'rail' };
      }
    }
  }

  // Paint slight corner pocket mouth markers inside cloth for Pool clarity
  if (opts.mode === 'pool') {
    for (const pocket of POOL_POCKETS) {
      const { col, row } = tablePointToGridCell(pocket);
      if (grid[row]?.[col] && grid[row]![col]!.kind === 'cloth') {
        grid[row]![col] = { ch: 'o', kind: 'pocket' };
      }
    }
  }

  // 2. Subtle P1 valid placement perimeter ring around the active cue ball
  const cueBall = opts.balls.find((b) => b.id === opts.cueBallId && !b.potted);
  if (opts.showP1Zone && cueBall) {
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const ringPt = {
        x: cueBall.x + Math.cos(rad) * MAX_P1_RADIUS,
        y: cueBall.y + Math.sin(rad) * MAX_P1_RADIUS,
      };
      if (ringPt.x < 1 || ringPt.x > TABLE_W - 1 || ringPt.y < 1 || ringPt.y > TABLE_H - 1) continue;
      const { col, row } = tablePointToGridCell(ringPt);
      if (grid[row]?.[col]?.kind === 'cloth') {
        grid[row]![col] = { ch: '.', kind: 'zone' };
      }
    }
  }

  // 3. Cast alignment line FROM P2 THROUGH P1 -> forward edge (strictly linear, no ghost bounce)
  if (opts.p1 && opts.p2) {
    const dir = computeCastVector(opts.p1, opts.p2);
    if (dir) {
      const raySpan = clipForwardRayToCloth(opts.p1, dir);
      const rayGlyph = pickDirectionalAsciiGlyph(dir);
      // Forward alignment line cast out ahead of P1 along normalize(P1 - P2)
      if (raySpan) {
        rasterSegment(grid, raySpan.start, raySpan.end, rayGlyph, 'ray');
      }
      // Cue shaft segment from P2 directly into P1
      rasterSegment(grid, opts.p2, opts.p1, ':', 'shaft');
    }
  }

  // 4. Overlay [2] and [1] markers cleanly inside the cloth (outer markers are positioned in overlay)
  if (opts.p2 && isPointInsideCloth(opts.p2)) {
    const { col, row } = tablePointToGridCell(opts.p2);
    if (grid[row]?.[col] && grid[row]![col]!.kind !== 'rail' && grid[row]![col]!.kind !== 'pocket') {
      grid[row]![col] = { ch: '2', kind: 'marker2' };
    }
  }
  if (opts.p1 && isPointInsideCloth(opts.p1)) {
    const { col, row } = tablePointToGridCell(opts.p1);
    if (grid[row]?.[col] && grid[row]![col]!.kind !== 'rail' && grid[row]![col]!.kind !== 'pocket') {
      grid[row]![col] = { ch: '1', kind: 'marker1' };
    }
  }

  // 5. Render active balls on top so no ball position is ever hidden
  for (const ball of opts.balls) {
    if (ball.potted) continue;
    const { col, row } = tablePointToGridCell(ball);
    if (!grid[row]?.[col]) continue;
    grid[row]![col] = {
      ch: ball.asciiLabel.slice(0, 1) || 'o',
      kind: ball.group,
    };
  }

  return grid;
}

/**
 * @brief Flattens a 2D {@link AsciiTableCell} grid into newline-separated pure plain-text ASCII lines.
 * @param opts Same input options passed to {@link buildAsciiTableGrid}.
 * @return Multi-line monospace ASCII string ready for snapshots, testing, or clipboard copy.
 */
export function renderAsciiTableText(opts: {
  readonly mode: BidaGameMode;
  readonly balls: readonly BidaBallState[];
  readonly cueBallId: number;
  readonly p1: BidaPoint | null;
  readonly p2: BidaPoint | null;
  readonly showP1Zone?: boolean;
}): string {
  return buildAsciiTableGrid(opts)
    .map((row) => row.map((cell) => cell.ch).join(''))
    .join('\n');
}
