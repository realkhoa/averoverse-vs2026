/**
 * @file src/stock/StockChart.tsx
 * @brief Interactive realtime SVG chart supporting minute (`1m`..`30m`) and daily timeframes in Stealth or Candlestick mode.
 */

import { useState } from 'react';
import { CandlestickChart, EyeOff } from 'lucide-react';
import { STOCK_TIMEFRAMES, type StockCandle, type StockTimeframe } from '../../shared/types';
import { UiIcon, UiStatusDot } from '../components/StealthPrimitives';
import { buildAsciiLineOrCandleGrid, buildAsciiVolumeRows, sampleAsciiSeries } from '../utils/stealthChart';
import { useUiMode } from '../utils/uiMode';

export interface StockChartProps {
  /** Ticker symbol shown in the chart header. */
  symbol: string;
  /** Ordered OHLCV candlestick bars. */
  candles: StockCandle[];
  /** Active timeframe (`1m` | `5m` | `15m` | `30m` | `1D` | `1W` | `1M` | `3M`). */
  timeframe: StockTimeframe;
  /** Callback to change chart timeframe. */
  onChangeTimeframe: (tf: StockTimeframe) => void;
  /** Optional realtime live matched price overlaid onto the latest candle bar. */
  livePrice?: number;
  /** True when live intraday updates are actively streaming. */
  isRealtime?: boolean;
  /** Optional HH:MM:SS label of the latest synced tick. */
  lastSyncedAt?: string;
}

/**
 * @brief Synchronizes the rightmost active bar with the latest realtime matched quote price.
 * @param candles Ordered input OHLCV bars.
 * @param livePrice Latest live matched price from VPS / Worker.
 * @return Updated candle array (or original array if unchanged).
 */
export function applyLivePriceToCandles(candles: StockCandle[], livePrice?: number): StockCandle[] {
  if (!candles.length || typeof livePrice !== 'number' || !Number.isFinite(livePrice) || livePrice <= 0) {
    return candles;
  }
  const last = candles[candles.length - 1];
  const updatedLast: StockCandle = {
    ...last,
    close: livePrice,
    high: Math.max(last.high, livePrice),
    low: Math.min(last.low, livePrice),
  };
  return [...candles.slice(0, -1), updatedLast];
}

/**
 * @brief Computes Simple Moving Average (SMA) series across OHLCV closing prices.
 * @param candles Ordered input OHLCV bars.
 * @param period Window length (e.g. 20 for MA20).
 * @return Array aligned with candles containing the SMA value or null while insufficient bars exist.
 */
export function computeSmaSeries(candles: StockCandle[], period = 20): Array<number | null> {
  if (period <= 0 || candles.length === 0) return [];
  const out: Array<number | null> = [];
  let rollingSum = 0;
  for (let i = 0; i < candles.length; i += 1) {
    rollingSum += candles[i].close;
    if (i >= period) {
      rollingSum -= candles[i - period].close;
    }
    if (i < period - 1) {
      out.push(null);
    } else {
      out.push(Math.round((rollingSum / period) * 1000) / 1000);
    }
  }
  return out;
}

/**
 * @brief Computes Bollinger Bands (mid SMA, upper +k*stddev, lower -k*stddev).
 * @param candles Ordered input OHLCV bars.
 * @param period Rolling window period (default 20).
 * @param k Standard deviation multiplier (default 2).
 * @return Array aligned with candles holding band objects or null for warm-up indices.
 */
export function computeBollingerSeries(
  candles: StockCandle[],
  period = 20,
  k = 2,
): Array<{ mid: number; upper: number; lower: number } | null> {
  const sma = computeSmaSeries(candles, period);
  return candles.map((_, idx) => {
    const mid = sma[idx];
    if (mid === null) return null;
    const window = candles.slice(idx - period + 1, idx + 1);
    const variance =
      window.reduce((acc, item) => acc + (item.close - mid) ** 2, 0) / window.length;
    const std = Math.sqrt(variance);
    return {
      mid,
      upper: Math.round((mid + k * std) * 1000) / 1000,
      lower: Math.round((mid - k * std) * 1000) / 1000,
    };
  });
}

/**
 * @brief Computes Wilder Relative Strength Index RSI(period) across closing prices.
 * @param candles Ordered input OHLCV bars.
 * @param period Lookback period (default 14).
 * @return Array aligned with candles containing RSI values in [0, 100] or null for warm-up bars.
 */
export function computeRsiSeries(candles: StockCandle[], period = 14): Array<number | null> {
  if (candles.length <= period || period <= 0) {
    return candles.map(() => null);
  }
  const out: Array<number | null> = new Array(candles.length).fill(null);
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : Math.round((100 - 100 / (1 + avgGain / avgLoss)) * 100) / 100;

  for (let i = period + 1; i < candles.length; i += 1) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : Math.round((100 - 100 / (1 + avgGain / avgLoss)) * 100) / 100;
  }
  return out;
}

/**
 * @brief Renders an interactive SVG chart defaulting to discreet IDE-native Stealth mode with live tick line and optional MA20/BB/RSI overlays.
 * @param props Component properties.
 * @return StockChart JSX element.
 */
export function StockChart({
  symbol,
  candles: rawCandles,
  timeframe,
  onChangeTimeframe,
  livePrice,
  isRealtime = false,
  lastSyncedAt,
}: StockChartProps) {
  const { isStealth } = useUiMode();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<'stealth' | 'candle'>('stealth');
  const [showMa20, setShowMa20] = useState(false);
  const [showBb, setShowBb] = useState(false);
  const [showRsi, setShowRsi] = useState(false);

  const candles = applyLivePriceToCandles(rawCandles, livePrice);

  const width = 680;
  const baseHeight = mode === 'stealth' ? 155 : 225;
  const rsiBlockH = showRsi ? 56 : 0;
  const height = baseHeight + rsiBlockH;
  const padLeft = 10;
  const padRight = 50;
  const padTop = 12;
  const priceHeight = mode === 'stealth' ? 98 : 148;
  const volTop = mode === 'stealth' ? 120 : 172;
  const volHeight = mode === 'stealth' ? 22 : 36;
  const rsiTop = baseHeight + 6;
  const rsiHeight = 42;

  if (candles.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center border border-base-300 bg-base-100 text-xs opacity-60">
        Loading trace for {symbol}...
      </div>
    );
  }

  const minLow = Math.min(...candles.map((c) => c.low));
  const maxHigh = Math.max(...candles.map((c) => c.high));
  const priceSpan = Math.max(0.1, maxHigh - minLow);
  const maxVol = Math.max(1, ...candles.map((c) => c.volume));

  const plotW = width - padLeft - padRight;
  const stepX = plotW / candles.length;
  const candleW = Math.max(3, Math.min(12, stepX * 0.62));

  const yForPrice = (p: number) => padTop + ((maxHigh - p) / priceSpan) * priceHeight;
  const yForRsi = (val: number) => rsiTop + ((100 - Math.max(0, Math.min(100, val))) / 100) * rsiHeight;

  const ma20Series = showMa20 ? computeSmaSeries(candles, 20) : [];
  const bbSeries = showBb ? computeBollingerSeries(candles, 20, 2) : [];
  const rsiSeries = showRsi ? computeRsiSeries(candles, 14) : [];

  const ma20Points = ma20Series
    .map((val, i) => {
      if (val === null) return null;
      const cx = padLeft + i * stepX + stepX / 2;
      return `${cx.toFixed(1)},${yForPrice(val).toFixed(1)}`;
    })
    .filter((v): v is string => v !== null)
    .join(' ');

  const bbUpperPoints = bbSeries
    .map((b, i) => {
      if (!b) return null;
      const cx = padLeft + i * stepX + stepX / 2;
      return `${cx.toFixed(1)},${yForPrice(b.upper).toFixed(1)}`;
    })
    .filter((v): v is string => v !== null)
    .join(' ');

  const bbLowerPoints = bbSeries
    .map((b, i) => {
      if (!b) return null;
      const cx = padLeft + i * stepX + stepX / 2;
      return `${cx.toFixed(1)},${yForPrice(b.lower).toFixed(1)}`;
    })
    .filter((v): v is string => v !== null)
    .join(' ');

  const rsiPoints = rsiSeries
    .map((val, i) => {
      if (val === null) return null;
      const cx = padLeft + i * stepX + stepX / 2;
      return `${cx.toFixed(1)},${yForRsi(val).toFixed(1)}`;
    })
    .filter((v): v is string => v !== null)
    .join(' ');

  const latestRsi = rsiSeries.length > 0 ? rsiSeries[rsiSeries.length - 1] : null;

  const closePoints = candles
    .map((c, i) => {
      const cx = padLeft + i * stepX + stepX / 2;
      return `${cx.toFixed(1)},${yForPrice(c.close).toFixed(1)}`;
    })
    .join(' ');

  const maPoints = candles
    .map((_, i) => {
      const slice = candles.slice(Math.max(0, i - 4), i + 1);
      const avg = slice.reduce((acc, c) => acc + c.close, 0) / slice.length;
      const cx = padLeft + i * stepX + stepX / 2;
      return `${cx.toFixed(1)},${yForPrice(avg).toFixed(1)}`;
    })
    .join(' ');

  const latest = candles[candles.length - 1];
  const hovered = hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : latest;
  const latestY = yForPrice(latest.close);
  const latestUp = latest.close >= latest.open;

  return (
    <div className="flex flex-col border border-base-300 bg-base-100 rounded-sm">
      {/* Chart Header & Timeframes */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200/60 px-2.5 py-1 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 font-mono">
          <span className="font-bold text-primary">{symbol}</span>
          {isRealtime && (
            <span className="inline-flex items-center gap-1 rounded-sm bg-success/15 px-1.5 py-0.5 text-[9px] font-semibold text-success">
              <UiStatusDot tone="success" pulse />
              <span>LIVE{lastSyncedAt ? ` ${lastSyncedAt}` : ''}</span>
            </span>
          )}
          {hovered && (
            <span className="text-[10px] opacity-80">
              [{hovered.time}] O:{hovered.open.toFixed(2)} H:{hovered.high.toFixed(2)} L:
              {hovered.low.toFixed(2)} C:{hovered.close.toFixed(2)} Vol:{(hovered.volume / 1000).toFixed(0)}k
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-0.5 border-r border-base-300 pr-1.5">
            <button
              type="button"
              onClick={() => setShowMa20((v) => !v)}
              className={`btn btn-xs h-5 min-h-0 px-1.5 text-[10px] rounded-sm ${
                showMa20 ? 'btn-secondary' : 'btn-ghost opacity-70'
              }`}
              title="Toggle MA20 overlay"
            >
              MA20
            </button>
            <button
              type="button"
              onClick={() => setShowBb((v) => !v)}
              className={`btn btn-xs h-5 min-h-0 px-1.5 text-[10px] rounded-sm ${
                showBb ? 'btn-info' : 'btn-ghost opacity-70'
              }`}
              title="Toggle Bollinger Bands (20,2)"
            >
              BB
            </button>
            <button
              type="button"
              onClick={() => setShowRsi((v) => !v)}
              className={`btn btn-xs h-5 min-h-0 px-1.5 text-[10px] rounded-sm ${
                showRsi ? 'btn-accent' : 'btn-ghost opacity-70'
              }`}
              title="Toggle RSI(14) subplot"
            >
              RSI
            </button>
          </div>
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'stealth' ? 'candle' : 'stealth'))}
            className="btn btn-ghost btn-xs h-5 min-h-0 gap-1 px-1.5 text-[10px] rounded-sm opacity-80"
            title={mode === 'stealth' ? 'Switch to Candlestick view' : 'Switch to Stealth Profiler view'}
          >
            {mode === 'stealth' ? (
              <>
                <UiIcon icon={EyeOff} ascii="[ASC]" className="h-3 w-3 text-primary" />
                <span>Stealth</span>
              </>
            ) : (
              <>
                <UiIcon icon={CandlestickChart} ascii="[CND]" className="h-3 w-3 text-warning" />
                <span>Candle</span>
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-0.5">
            {STOCK_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeTimeframe(tf)}
                className={`btn btn-xs h-5 min-h-0 px-1.5 text-[10px] rounded-sm ${
                  timeframe === tf ? 'btn-primary' : 'btn-ghost'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Canvas: Pure ASCII grid in Stealth Mode, SVG chart in Normal Mode */}
      <div className="relative w-full overflow-hidden">
        {isStealth ? (
          (() => {
            const indexedCandles = candles.map((c, idx) => ({
              candle: c,
              ma20: ma20Series[idx] ?? null,
              bb: bbSeries[idx] ?? null,
              rsi: rsiSeries[idx] ?? null,
              idx,
            }));
            const sampled = sampleAsciiSeries(indexedCandles, 64);
            const activeHoverIdx = hoverIdx ?? candles.length - 1;
            const gridLines = buildAsciiLineOrCandleGrid({
              rows: 13,
              colStride: 1,
              connectLine: mode === 'stealth',
              referenceValue: latest.close,
              formatTick: (val) => val.toFixed(1),
              overlay: showMa20 ? sampled.map((s) => s.ma20) : undefined,
              upperBand: showBb ? sampled.map((s) => s.bb?.upper ?? null) : undefined,
              lowerBand: showBb ? sampled.map((s) => s.bb?.lower ?? null) : undefined,
              points: sampled.map(({ candle: c, idx }) => ({
                value: c.close,
                open: mode === 'candle' ? c.open : undefined,
                high: mode === 'candle' ? c.high : undefined,
                low: mode === 'candle' ? c.low : undefined,
                isPositive: c.close >= c.open,
                isHighlighted: idx === activeHoverIdx,
              })),
            });
            const volLines = buildAsciiVolumeRows(
              sampled.map((s) => s.candle.volume),
              3,
              1,
              sampled.map((s) => s.candle.close >= s.candle.open),
            );
            const rsiLines = showRsi
              ? buildAsciiLineOrCandleGrid({
                  rows: 5,
                  colStride: 1,
                  connectLine: true,
                  minBound: 0,
                  maxBound: 100,
                  referenceValues: [70, 30],
                  formatTick: (val) => `${Math.round(val)}`,
                  points: sampled.map((s) => ({
                    value: s.rsi ?? 50,
                    isPositive: (s.rsi ?? 50) >= 50,
                    isHighlighted: s.idx === activeHoverIdx,
                  })),
                })
              : [];
            const tickPrefixW = Math.max(4, (gridLines[0]?.indexOf('|') ?? 5) - 1);
            const padPrefix = ' '.repeat(tickPrefixW);
            const firstT = sampled[0]?.candle.time ?? '';
            const lastT = sampled[sampled.length - 1]?.candle.time ?? '';
            const axisLine = `${padPrefix} +-${'-'.repeat(sampled.length)}`;
            return (
              <div className="p-2 font-mono text-[10px] leading-[1.15] text-base-content/90 overflow-x-auto space-y-1">
                <pre className="m-0 whitespace-pre">
                  {[
                    ...gridLines,
                    axisLine,
                    ...volLines.map((row, rIdx) => `${rIdx === 0 ? 'VOL'.padStart(padPrefix.length, ' ') : padPrefix} | ${row}`),
                    ...(showRsi
                      ? [
                          axisLine,
                          ...rsiLines.map((row) => {
                            const sepIdx = row.indexOf('|');
                            const lbl = sepIdx > 0 ? row.slice(0, sepIdx).trim() : '';
                            const body = sepIdx >= 0 ? row.slice(sepIdx + 2) : row;
                            return `${(lbl ? `R${lbl}` : '').padStart(tickPrefixW, ' ')} | ${body}`;
                          }),
                        ]
                      : []),
                  ].join('\n')}
                </pre>
                <div
                  className="flex items-center font-mono text-[9px] text-base-content/55 select-none"
                  title="Hover or click bars to inspect exact OHLCV candle"
                >
                  <span style={{ width: `${tickPrefixW + 3}ch` }} className="shrink-0 text-right pr-1">
                    BAR
                  </span>
                  <div className="inline-flex">
                    {sampled.map((s) => {
                      const active = s.idx === activeHoverIdx;
                      return (
                        <button
                          key={s.idx}
                          type="button"
                          onMouseEnter={() => setHoverIdx(s.idx)}
                          onClick={() => setHoverIdx(s.idx)}
                          className={`w-[1ch] text-center leading-none hover:text-primary ${
                            active ? 'bg-primary/25 text-primary font-bold' : ''
                          }`}
                          aria-label={`Inspect bar ${s.candle.time}`}
                        >
                          {active ? '^' : '.'}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] text-base-content/65 border-t border-base-300/60 pt-1">
                  <span>
                    {firstT} {'->'} {lastT} |{' '}
                    {mode === 'candle' ? '# UP | v DN | | WICK | @ SEL' : '* / \\ CLOSE | @ SEL'}{' '}
                    | - LAST ({latest.close.toFixed(2)})
                    {showMa20 ? ' | . MA20' : ''}
                    {showBb && bbSeries.length > 0 ? " | ' BB+ / , BB-" : ''}
                    {' | VOL (+ UP / : DN)'}
                  </span>
                  {showRsi && (
                    <span>
                      RSI(14): {latestRsi !== null ? latestRsi.toFixed(1) : '--'} [ref 30 / 70]
                    </span>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className={`${showRsi ? (mode === 'stealth' ? 'h-52' : 'h-72') : mode === 'stealth' ? 'h-40' : 'h-56'} w-full select-none`}
        >
          {/* Subtle IDE Profiler Gridlines */}
          {[0, 0.5, 1].map((ratio) => {
            const y = padTop + ratio * priceHeight;
            const p = maxHigh - ratio * priceSpan;
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.07}
                  strokeDasharray="2 3"
                />
                <text
                  x={width - padRight + 4}
                  y={y + 3}
                  fontSize="9"
                  fill="currentColor"
                  opacity={0.45}
                  className="font-mono"
                >
                  {p.toFixed(2)}
                </text>
              </g>
            );
          })}

          {/* Live Price Horizontal Guide & Right-Axis Pill */}
          <line
            x1={padLeft}
            y1={latestY}
            x2={width - padRight}
            y2={latestY}
            stroke={latestUp ? '#4ec97b' : '#f16a6a'}
            strokeOpacity={0.45}
            strokeDasharray="3 3"
          />
          <rect
            x={width - padRight + 2}
            y={latestY - 7}
            width={46}
            height={14}
            rx={2}
            fill={latestUp ? '#2e7d4f' : '#a83838'}
          />
          <text
            x={width - padRight + 25}
            y={latestY + 3}
            textAnchor="middle"
            fontSize="9"
            fill="#ffffff"
            className="font-mono font-bold"
          >
            {latest.close.toFixed(2)}
          </text>

          {mode === 'stealth' ? (
            <>
              {/* Muted Diagnostic Baseline Trendline */}
              <polyline
                fill="none"
                stroke="currentColor"
                strokeOpacity={0.38}
                strokeWidth={1.2}
                points={closePoints}
              />

              {candles.map((c, idx) => {
                const cx = padLeft + idx * stepX + stepX / 2;
                const isUp = c.close >= c.open;
                const mutedColor = isUp ? '#4ec97b' : '#f16a6a';
                const cy = yForPrice(c.close);
                const vH = (c.volume / maxVol) * volHeight;
                const isLast = idx === candles.length - 1;

                return (
                  <g
                    key={c.time + idx}
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    className="cursor-crosshair"
                  >
                    <rect
                      x={padLeft + idx * stepX}
                      y={padTop}
                      width={stepX}
                      height={height - padTop}
                      fill="transparent"
                    />
                    {hoverIdx === idx && (
                      <line
                        x1={cx}
                        y1={padTop}
                        x2={cx}
                        y2={volTop + volHeight}
                        stroke="currentColor"
                        strokeOpacity={0.22}
                        strokeDasharray="2 2"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isLast ? 3 : 2}
                      fill={mutedColor}
                      fillOpacity={isLast ? 1 : 0.78}
                    />
                    <rect
                      x={cx - 1}
                      y={volTop + volHeight - vH}
                      width={2}
                      height={Math.max(2, vH)}
                      fill={mutedColor}
                      fillOpacity={0.55}
                      rx={0.5}
                    />
                  </g>
                );
              })}
            </>
          ) : (
            <>
              {/* MA5 Smooth Polyline */}
              <polyline
                fill="none"
                stroke="#f5b942"
                strokeWidth={1.3}
                strokeOpacity={0.85}
                points={maPoints}
              />

              {candles.map((c, idx) => {
                const cx = padLeft + idx * stepX + stepX / 2;
                const isUp = c.close >= c.open;
                const color = isUp ? '#4ec97b' : '#f16a6a';
                const yOpen = yForPrice(c.open);
                const yClose = yForPrice(c.close);
                const bodyTop = Math.min(yOpen, yClose);
                const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
                const vH = (c.volume / maxVol) * volHeight;

                return (
                  <g
                    key={c.time + idx}
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    className="cursor-crosshair"
                  >
                    <rect
                      x={padLeft + idx * stepX}
                      y={padTop}
                      width={stepX}
                      height={height - padTop}
                      fill="transparent"
                    />
                    {hoverIdx === idx && (
                      <line
                        x1={cx}
                        y1={padTop}
                        x2={cx}
                        y2={volTop + volHeight}
                        stroke="currentColor"
                        strokeOpacity={0.25}
                        strokeDasharray="2 2"
                      />
                    )}
                    <line
                      x1={cx}
                      y1={yForPrice(c.high)}
                      x2={cx}
                      y2={yForPrice(c.low)}
                      stroke={color}
                      strokeWidth={1.1}
                    />
                    <rect
                      x={cx - candleW / 2}
                      y={bodyTop}
                      width={candleW}
                      height={bodyH}
                      fill={color}
                      rx={0.5}
                    />
                    <rect
                      x={cx - candleW / 2}
                      y={volTop + volHeight - vH}
                      width={candleW}
                      height={Math.max(1, vH)}
                      fill={color}
                      fillOpacity={0.35}
                    />
                  </g>
                );
              })}
            </>
          )}

          {/* Bollinger Bands Overlay */}
          {showBb && bbUpperPoints && (
            <>
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth={1}
                strokeOpacity={0.65}
                strokeDasharray="3 2"
                points={bbUpperPoints}
              />
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth={1}
                strokeOpacity={0.65}
                strokeDasharray="3 2"
                points={bbLowerPoints}
              />
            </>
          )}

          {/* MA20 Overlay */}
          {showMa20 && ma20Points && (
            <polyline
              fill="none"
              stroke="#c084fc"
              strokeWidth={1.35}
              strokeOpacity={0.9}
              points={ma20Points}
            />
          )}

          {/* Optional RSI(14) Subplot */}
          {showRsi && (
            <g>
              <line
                x1={padLeft}
                y1={rsiTop - 2}
                x2={width - padRight}
                y2={rsiTop - 2}
                stroke="currentColor"
                strokeOpacity={0.18}
              />
              <line
                x1={padLeft}
                y1={yForRsi(70)}
                x2={width - padRight}
                y2={yForRsi(70)}
                stroke="#f16a6a"
                strokeOpacity={0.4}
                strokeDasharray="2 2"
              />
              <line
                x1={padLeft}
                y1={yForRsi(30)}
                x2={width - padRight}
                y2={yForRsi(30)}
                stroke="#4ec97b"
                strokeOpacity={0.4}
                strokeDasharray="2 2"
              />
              {rsiPoints && (
                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={1.3}
                  points={rsiPoints}
                />
              )}
              <text
                x={width - padRight + 4}
                y={rsiTop + 10}
                fontSize="8.5"
                fill="#38bdf8"
                className="font-mono font-semibold"
              >
                RSI {latestRsi !== null ? latestRsi.toFixed(1) : '--'}
              </text>
              <text
                x={width - padRight + 4}
                y={yForRsi(70) + 3}
                fontSize="7.5"
                fill="currentColor"
                opacity={0.45}
                className="font-mono"
              >
                70
              </text>
              <text
                x={width - padRight + 4}
                y={yForRsi(30) + 3}
                fontSize="7.5"
                fill="currentColor"
                opacity={0.45}
                className="font-mono"
              >
                30
              </text>
            </g>
          )}
        </svg>
        )}
      </div>
    </div>
  );
}
