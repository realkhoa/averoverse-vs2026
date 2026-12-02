/**
 * @file src/utils/stealthChart.ts
 * @brief Deterministic pure-ASCII chart layout helpers replacing `<svg>` charts in Stealth Mode.
 * @details Normalizes OHLCV candles, line plots, and dual-sign/grouped bar series into monospace grids.
 */

/**
 * @brief Single numeric observation plotted on an ASCII chart grid.
 */
export interface AsciiPlotPoint {
  /** Primary close or point value. */
  readonly value: number;
  /** Optional bar open value for OHLC candlestick glyphs. */
  readonly open?: number;
  /** Optional bar high bound for OHLC wicks. */
  readonly high?: number;
  /** Optional bar low bound for OHLC wicks. */
  readonly low?: number;
  /** Optional signed marker forcing positive/negative glyph selection. */
  readonly isPositive?: boolean;
  /** True when the column is currently hovered or selected by the user. */
  readonly isHighlighted?: boolean;
}

/**
 * @brief Downsamples a data array evenly into at most `maxCols` points while preserving the latest point.
 * @param items Input series ordered chronologically from oldest to newest.
 * @param maxCols Maximum horizontal columns supported by the ASCII viewport.
 * @return Downsampled slice of length `<= maxCols`.
 */
export function sampleAsciiSeries<T>(items: readonly T[], maxCols: number): T[] {
  if (maxCols <= 0 || items.length === 0) return [];
  if (items.length <= maxCols) return [...items];
  if (maxCols === 1) return [items[items.length - 1]!];
  const out: T[] = [];
  const span = items.length - 1;
  for (let i = 0; i < maxCols; i += 1) {
    const idx = Math.min(span, Math.round((i * span) / (maxCols - 1)));
    out.push(items[idx]!);
  }
  return out;
}

/**
 * @brief Maps a numeric value onto an integer row index `[0 .. rows - 1]` where row 0 is the top edge.
 * @param value Value to map.
 * @param minVal Minimum Y-axis bound.
 * @param maxVal Maximum Y-axis bound.
 * @param rows Total grid height in character rows.
 * @return Clamped integer row index.
 */
export function mapValueToAsciiRow(
  value: number,
  minVal: number,
  maxVal: number,
  rows: number,
): number {
  if (rows <= 1) return 0;
  const range = maxVal - minVal;
  if (!Number.isFinite(range) || range <= 0) return Math.floor((rows - 1) / 2);
  const ratio = (maxVal - value) / range;
  return Math.max(0, Math.min(rows - 1, Math.round(ratio * (rows - 1))));
}

/**
 * @brief Options controlling ASCII line or candlestick chart grid rendering.
 */
export interface AsciiLineGridOptions {
  /** Number of vertical text rows for the plot body. */
  readonly rows?: number;
  /** Ordered plotted observations after any downsampling. */
  readonly points: readonly AsciiPlotPoint[];
  /** Optional aligned overlay values (e.g. moving average line). */
  readonly overlay?: ReadonlyArray<number | null>;
  /** Optional horizontal reference value (e.g. `0%` zero line or reference price). */
  readonly referenceValue?: number;
  /** Explicit minimum Y bound override. */
  readonly minBound?: number;
  /** Explicit maximum Y bound override. */
  readonly maxBound?: number;
  /** Formatter rendering Y-axis right/left labels cleanly. */
  readonly formatTick?: (val: number) => string;
  /** Column width for each observation (`1` or `2`, default `1`). */
  readonly colStride?: 1 | 2;
}

/**
 * @brief Renders a normalized multi-row pure-ASCII line or OHLC candlestick chart grid.
 * @param opts Grid configuration and series observations.
 * @return Formatted array of monospace rows (no ANSI escapes or non-ASCII glyphs).
 */
export function buildAsciiLineOrCandleGrid(opts: AsciiLineGridOptions): string[] {
  const rows = Math.max(4, opts.rows ?? 10);
  const stride = opts.colStride ?? 1;
  const points = opts.points;
  if (points.length === 0) return ['(no data)'];

  const allValues: number[] = [];
  for (const p of points) {
    allValues.push(p.value);
    if (typeof p.open === 'number') allValues.push(p.open);
    if (typeof p.high === 'number') allValues.push(p.high);
    if (typeof p.low === 'number') allValues.push(p.low);
  }
  if (opts.overlay) {
    for (const ov of opts.overlay) {
      if (typeof ov === 'number' && Number.isFinite(ov)) allValues.push(ov);
    }
  }
  if (typeof opts.referenceValue === 'number' && Number.isFinite(opts.referenceValue)) {
    allValues.push(opts.referenceValue);
  }

  let minVal = opts.minBound !== undefined ? Math.min(opts.minBound, ...allValues) : Math.min(...allValues);
  let maxVal = opts.maxBound !== undefined ? Math.max(opts.maxBound, ...allValues) : Math.max(...allValues);
  if (maxVal === minVal) {
    minVal -= 1;
    maxVal += 1;
  }

  const width = points.length * stride;
  const canvas: string[][] = Array.from({ length: rows }, () => Array<string>(width).fill(' '));

  if (typeof opts.referenceValue === 'number' && Number.isFinite(opts.referenceValue)) {
    const refRow = mapValueToAsciiRow(opts.referenceValue, minVal, maxVal, rows);
    for (let x = 0; x < width; x += 1) {
      canvas[refRow]![x] = '-';
    }
  }

  if (opts.overlay) {
    for (let i = 0; i < points.length; i += 1) {
      const ov = opts.overlay[i];
      if (typeof ov !== 'number' || !Number.isFinite(ov)) continue;
      const r = mapValueToAsciiRow(ov, minVal, maxVal, rows);
      canvas[r]![i * stride] = '.';
    }
  }

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i]!;
    const x = i * stride;
    if (typeof pt.high === 'number' && typeof pt.low === 'number') {
      const rHigh = mapValueToAsciiRow(pt.high, minVal, maxVal, rows);
      const rLow = mapValueToAsciiRow(pt.low, minVal, maxVal, rows);
      for (let r = rHigh; r <= rLow; r += 1) {
        if (canvas[r]![x] === ' ' || canvas[r]![x] === '-') {
          canvas[r]![x] = '|';
        }
      }
    }
    if (typeof pt.open === 'number') {
      const rOpen = mapValueToAsciiRow(pt.open, minVal, maxVal, rows);
      const rClose = mapValueToAsciiRow(pt.value, minVal, maxVal, rows);
      const topR = Math.min(rOpen, rClose);
      const botR = Math.max(rOpen, rClose);
      const up = pt.value >= pt.open;
      const glyph = pt.isHighlighted ? '@' : up ? '#' : 'v';
      for (let r = topR; r <= botR; r += 1) {
        canvas[r]![x] = glyph;
      }
    } else {
      const rVal = mapValueToAsciiRow(pt.value, minVal, maxVal, rows);
      const pos = pt.isPositive ?? pt.value >= 0;
      canvas[rVal]![x] = pt.isHighlighted ? '@' : pos ? '*' : 'x';
    }
  }

  const fmt = opts.formatTick ?? ((v: number) => v.toFixed(1));
  const midVal = (maxVal + minVal) / 2;
  const maxLbl = fmt(maxVal);
  const midLbl = fmt(midVal);
  const minLbl = fmt(minVal);
  const tickW = Math.max(maxLbl.length, midLbl.length, minLbl.length);
  const midRow = Math.floor((rows - 1) / 2);

  return canvas.map((line, r) => {
    const tick =
      r === 0 ? maxLbl : r === midRow ? midLbl : r === rows - 1 ? minLbl : '';
    return `${tick.padStart(tickW, ' ')} | ${line.join('')}`;
  });
}

/**
 * @brief Renders an unsigned vertical ASCII histogram strip aligned to the bottom edge.
 * @param values Non-negative series values.
 * @param rows Number of vertical character rows (default 3).
 * @param colStride Horizontal stride per column (`1` or `2`).
 * @param positiveFlags Optional per-column boolean selecting `+` vs `:` fill glyphs.
 * @return Array of ASCII histogram rows from top to bottom.
 */
export function buildAsciiVolumeRows(
  values: readonly number[],
  rows = 3,
  colStride: 1 | 2 = 1,
  positiveFlags?: readonly boolean[],
): string[] {
  if (values.length === 0) return [];
  const maxVal = Math.max(1, ...values.map((v) => Math.abs(v)));
  const h = Math.max(1, rows);
  const out: string[] = [];
  for (let r = 0; r < h; r += 1) {
    const threshold = (h - r - 0.5) / h;
    let row = '';
    for (let i = 0; i < values.length; i += 1) {
      const norm = Math.abs(values[i]!) / maxVal;
      const ch = norm >= threshold ? (positiveFlags ? (positiveFlags[i] ? '+' : ':') : '|') : ' ';
      row += colStride === 2 ? `${ch} ` : ch;
    }
    out.push(row);
  }
  return out;
}

/**
 * @brief Renders a bidirectional signed bar strip (`^` above center for positive, `v` below for negative).
 * @param values Signed numeric series (e.g. buy minus sell imbalance).
 * @param halfRows Number of rows above and below the zero axis (total height `halfRows * 2 + 1`).
 * @param colStride Horizontal column stride (`1` or `2`).
 * @return Array of ASCII rows from top to bottom.
 */
export function buildAsciiSignedBarRows(
  values: readonly number[],
  halfRows = 2,
  colStride: 1 | 2 = 1,
): string[] {
  if (values.length === 0) return [];
  const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));
  const hr = Math.max(1, halfRows);
  const out: string[] = [];
  for (let r = hr; r >= 1; r -= 1) {
    const thresh = (r - 0.35) / hr;
    let line = '';
    for (const val of values) {
      const ch = val > 0 && val / maxAbs >= thresh ? '^' : ' ';
      line += colStride === 2 ? `${ch} ` : ch;
    }
    out.push(line);
  }
  out.push(values.map(() => (colStride === 2 ? '- ' : '-')).join(''));
  for (let r = 1; r <= hr; r += 1) {
    const thresh = (r - 0.35) / hr;
    let line = '';
    for (const val of values) {
      const ch = val < 0 && Math.abs(val) / maxAbs >= thresh ? 'v' : ' ';
      line += colStride === 2 ? `${ch} ` : ch;
    }
    out.push(line);
  }
  return out;
}
