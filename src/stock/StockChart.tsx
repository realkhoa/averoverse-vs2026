/**
 * @file src/stock/StockChart.tsx
 * @brief Interactive realtime SVG chart supporting minute (`1m`..`30m`) and daily timeframes in Stealth or Candlestick mode.
 */

import { useState } from 'react';
import { CandlestickChart, EyeOff } from 'lucide-react';
import { STOCK_TIMEFRAMES, type StockCandle, type StockTimeframe } from '../../shared/types';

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
 * @brief Renders an interactive SVG chart defaulting to discreet IDE-native Stealth mode with live tick line.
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
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<'stealth' | 'candle'>('stealth');

  const candles = applyLivePriceToCandles(rawCandles, livePrice);

  const width = 680;
  const height = mode === 'stealth' ? 155 : 225;
  const padLeft = 10;
  const padRight = 50;
  const padTop = 12;
  const priceHeight = mode === 'stealth' ? 98 : 148;
  const volTop = mode === 'stealth' ? 120 : 172;
  const volHeight = mode === 'stealth' ? 22 : 36;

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
              <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />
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
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'stealth' ? 'candle' : 'stealth'))}
            className="btn btn-ghost btn-xs h-5 min-h-0 gap-1 px-1.5 text-[10px] rounded-sm opacity-80"
            title={mode === 'stealth' ? 'Switch to Candlestick view' : 'Switch to Stealth Profiler view'}
          >
            {mode === 'stealth' ? (
              <>
                <EyeOff className="h-3 w-3 text-primary" />
                <span>Stealth</span>
              </>
            ) : (
              <>
                <CandlestickChart className="h-3 w-3 text-warning" />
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

      {/* SVG Canvas */}
      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className={`${mode === 'stealth' ? 'h-40' : 'h-56'} w-full select-none`}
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
        </svg>
      </div>
    </div>
  );
}
