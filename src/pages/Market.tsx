import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  CandlestickChart,
  RefreshCw,
  Search,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { UiIcon } from '../components/StealthPrimitives';
import { CYCLE_DURATION_MS } from '../garden/gardenEngine';
import {
  buildAsciiLineOrCandleGrid,
  buildAsciiSignedBarRows,
  sampleAsciiSeries,
} from '../utils/stealthChart';
import { StealthText } from '../utils/stealthText';
import { useUiMode } from '../utils/uiMode';
import {
  DEMAND_OFFSET_WEIGHT,
  MARKET_CEILING,
  MARKET_FLOOR_1,
  MARKET_FLOOR_2,
  MARKET_FLOOR_STREAK_THRESHOLD,
  MARKET_SPREAD_PCT,
  MAX_STEP_DOWN_DEEP,
  MAX_STEP_DOWN_NORMAL,
  MAX_STEP_UP,
  type MarketHistoryPoint,
  type MarketItemSnapshot,
  type MarketPriceStatus,
} from '../market/marketEngine';
import {
  fetchMarketOverview,
  recordMarketTrade,
  type MarketOverviewPayload,
} from '../services/workerApi';

/**
 * @file src/pages/Market.tsx
 * @brief Dynamic server-wide Market board with bid-ask spread balancing and SVG price/volume charts.
 */

type MarketFilter = 'all' | 'garden' | 'world' | 'floor' | 'scarcity';

/**
 * @brief Formats a VND integer amount with thousand separators.
 * @param vnd Amount in VND.
 * @return Formatted currency string.
 */
function formatVnd(vnd: number): string {
  return `${Math.round(vnd).toLocaleString('en-US')} đ`;
}

/**
 * @brief Returns badge styling and Vietnamese label for a MarketPriceStatus.
 * @param status MarketPriceStatus value.
 * @param floorStreak Consecutive cycles at the -30% floor.
 * @return Label and DaisyUI badge class.
 */
function getStatusBadge(
  status: MarketPriceStatus,
  floorStreak: number,
): { label: string; badgeClass: string } {
  switch (status) {
    case 'deep_crash':
      return { label: `Rớt sâu (${floorStreak}c)`, badgeClass: 'badge-error' };
    case 'floor_warning':
      return {
        label: `Kẹt sàn (${floorStreak}/${MARKET_FLOOR_STREAK_THRESHOLD}c)`,
        badgeClass: 'badge-warning',
      };
    case 'oversupply':
      return { label: 'Dư cung', badgeClass: 'badge-warning badge-outline' };
    case 'scarcity':
      return { label: 'Khan hiếm', badgeClass: 'badge-success' };
    default:
      return { label: 'Ổn định', badgeClass: 'badge-ghost' };
  }
}

interface MarketCycleCandle {
  /** World cycle number. */
  cycle: number;
  /** Opening sell price in VND (prior cycle close). */
  open: number;
  /** Cycle high price in VND. */
  high: number;
  /** Cycle low price in VND. */
  low: number;
  /** Closing sell price in VND. */
  close: number;
  /** Quantity sold in this cycle. */
  soldQty: number;
  /** Quantity bought in this cycle. */
  boughtQty: number;
  /** Net buy/sell imbalance volume (boughtQty - soldQty: >0 dư mua, <0 dư bán). */
  imbalance: number;
  /** Dynamic server average baseline during this cycle. */
  baseline: number;
}

/**
 * @brief Renders a Stock-style OHLCV Candlestick + Net Buy/Sell Imbalance Volume SVG chart by cycle.
 * @param item Selected MarketItemSnapshot.
 * @param history Historical cycle points for this item.
 * @param currentCycle Active server cycle number.
 * @param currentBaseline Current dynamic server average baseline.
 * @return Interactive Candlestick SVG chart element.
 */
function MarketCandleChart({
  item,
  history,
  currentCycle,
  currentBaseline,
}: {
  item: MarketItemSnapshot;
  history: MarketHistoryPoint[];
  currentCycle: number;
  currentBaseline: number;
}) {
  const { isStealth } = useUiMode();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const candles = useMemo<MarketCycleCandle[]>(() => {
    const raw = history.map((h) => ({
      cycle: h.cycle,
      sell: h.sellPriceVnd,
      soldQty: h.soldQty,
      boughtQty: h.boughtQty,
      baseline: h.baselineAvg,
    }));
    raw.push({
      cycle: currentCycle,
      sell: item.sellPriceVnd,
      soldQty: item.soldCurrentCycle,
      boughtQty: item.boughtCurrentCycle,
      baseline: currentBaseline,
    });
    const sliced = raw.slice(-24);
    let prevClose = item.basePriceVnd;
    return sliced.map((pt) => {
      const open = prevClose;
      const close = pt.sell;
      const wickPad = Math.max(1, Math.round(Math.abs(close - open) * 0.25));
      const high = Math.max(open, close) + wickPad;
      const low = Math.max(1, Math.min(open, close) - wickPad);
      prevClose = close;
      return {
        cycle: pt.cycle,
        open,
        high,
        low,
        close,
        soldQty: pt.soldQty,
        boughtQty: pt.boughtQty,
        imbalance: pt.boughtQty - pt.soldQty,
        baseline: pt.baseline,
      };
    });
  }, [history, item, currentCycle, currentBaseline]);

  const width = 480;
  const height = 250;
  const padLeft = 10;
  const padRight = 58;
  const padTop = 14;
  const priceHeight = 144;
  const volTop = 172;
  const volHeight = 48;
  const volMid = volTop + volHeight / 2;

  const minLow = Math.min(...candles.map((c) => c.low));
  const maxHigh = Math.max(...candles.map((c) => c.high));
  const priceSpan = Math.max(10, maxHigh - minLow);
  const maxAbsImbalance = Math.max(1, ...candles.map((c) => Math.abs(c.imbalance)));

  const plotW = width - padLeft - padRight;
  const stepX = plotW / Math.max(1, candles.length);
  const candleW = Math.max(4, Math.min(14, stepX * 0.62));
  const yForPrice = (p: number) => padTop + ((maxHigh - p) / priceSpan) * priceHeight;

  const maPoints = candles
    .map((_, i) => {
      const slice = candles.slice(Math.max(0, i - 4), i + 1);
      const avg = slice.reduce((acc, c) => acc + c.close, 0) / slice.length;
      const cx = padLeft + i * stepX + stepX / 2;
      return `${cx.toFixed(1)},${yForPrice(avg).toFixed(1)}`;
    })
    .join(' ');

  const hovered = hoverIdx !== null ? candles[hoverIdx] : candles[candles.length - 1];

  return (
    <div className="flex flex-col rounded-sm border border-base-300 bg-base-100">
      {/* Header OHLCV HUD matching StockChart */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200/60 px-2.5 py-1 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5 font-mono">
          <UiIcon icon={CandlestickChart} ascii="[MKT]" className="h-3.5 w-3.5 text-warning" />
          <span className="font-bold text-info">{item.itemName}</span>
          {hovered && (
            <span className="text-[10px] opacity-85">
              <StealthText text={`C#${hovered.cycle} · O:${hovered.open.toLocaleString()} H:${hovered.high.toLocaleString()} L:${hovered.low.toLocaleString()} C:${hovered.close.toLocaleString()} · `} />
              <span
                className={
                  hovered.imbalance > 0
                    ? 'text-success font-semibold'
                    : hovered.imbalance < 0
                      ? 'text-error font-semibold'
                      : 'opacity-70'
                }
              >
                {hovered.imbalance > 0
                  ? `Dư mua +${hovered.imbalance.toFixed(1)}`
                  : hovered.imbalance < 0
                    ? `Dư bán ${hovered.imbalance.toFixed(1)}`
                    : 'Cân bằng 0'}{' '}
                {item.unit}
              </span>
            </span>
          )}
        </div>
        <span className="font-mono text-[10px] opacity-65">
          {isStealth ? (
            '^ BUY IMB / v SELL IMB'
          ) : (
            <>
              <span className="text-success">▲ Dư mua</span> / <span className="text-error">▼ Dư bán</span>
            </>
          )}
        </span>
      </div>

      {/* Candlestick + Net Imbalance SVG / Pure ASCII Canvas */}
      <div className="relative w-full overflow-hidden">
        {isStealth ? (
          (() => {
            const indexed = candles.map((c, idx) => {
              const slice = candles.slice(Math.max(0, idx - 4), idx + 1);
              const ma5 = slice.reduce((acc, row) => acc + row.close, 0) / slice.length;
              return { candle: c, ma5, idx };
            });
            const sampled = sampleAsciiSeries(indexed, 36);
            const activeIdx = hoverIdx ?? candles.length - 1;
            const gridLines = buildAsciiLineOrCandleGrid({
              rows: 11,
              colStride: 2,
              referenceValue: item.basePriceVnd,
              overlay: sampled.map((s) => s.ma5),
              formatTick: (val) => `${Math.round(val / 1000)}k`,
              points: sampled.map(({ candle: c, idx }) => ({
                value: c.close,
                open: c.open,
                high: c.high,
                low: c.low,
                isPositive: c.close >= c.open,
                isHighlighted: idx === activeIdx,
              })),
            });
            const imbRows = buildAsciiSignedBarRows(
              sampled.map((s) => s.candle.imbalance),
              2,
              2,
            );
            const tickPrefixW = Math.max(4, (gridLines[0]?.indexOf('|') ?? 5) - 1);
            const padPrefix = ' '.repeat(tickPrefixW);
            const axisLine = `${padPrefix} +-${'-'.repeat(sampled.length * 2)}`;
            const firstC = sampled[0]?.candle.cycle ?? 1;
            const lastC = sampled[sampled.length - 1]?.candle.cycle ?? firstC;
            return (
              <div className="p-2 font-mono text-[10px] leading-[1.15] text-base-content/90 overflow-x-auto space-y-1">
                <pre className="m-0 whitespace-pre">
                  {[
                    ...gridLines,
                    axisLine,
                    ...imbRows.map((row, rIdx) => `${rIdx === 0 ? 'IMB'.padStart(tickPrefixW, ' ') : padPrefix} | ${row}`),
                  ].join('\n')}
                </pre>
                <div
                  className="flex items-center font-mono text-[9px] text-base-content/55 select-none"
                  title="Hover or click cycle columns to inspect OHLC & Order Imbalance"
                >
                  <span style={{ width: `${tickPrefixW + 3}ch` }} className="shrink-0 text-right pr-1">
                    CYC
                  </span>
                  <div className="inline-flex">
                    {sampled.map((s) => {
                      const active = s.idx === activeIdx;
                      return (
                        <button
                          key={s.idx}
                          type="button"
                          onMouseEnter={() => setHoverIdx(s.idx)}
                          onClick={() => setHoverIdx(s.idx)}
                          className={`w-[2ch] text-left leading-none hover:text-primary ${
                            active ? 'bg-primary/25 text-primary font-bold' : ''
                          }`}
                          aria-label={`Inspect cycle ${s.candle.cycle}`}
                        >
                          {active ? '^' : '.'}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="text-[9px] text-base-content/65 border-t border-base-300/60 pt-1">
                  C#{firstC} {'->'} C#{lastC} | # UP | v DN | . MA5 | - BASE ({formatVnd(item.basePriceVnd)}) | @ SEL | ^ BUY / v SELL IMB
                </div>
              </div>
            );
          })()
        ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="h-64 w-full select-none">
          {/* Subtle IDE Profiler Gridlines */}
          {[0, 0.5, 1].map((ratio) => {
            const y = padTop + ratio * priceHeight;
            const p = Math.round(maxHigh - ratio * priceSpan);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.09}
                  strokeDasharray="2 3"
                />
                <text
                  x={width - padRight + 4}
                  y={y + 3}
                  fontSize="9"
                  fill="currentColor"
                  opacity={0.55}
                  className="font-mono"
                >
                  {p.toLocaleString()}
                </text>
              </g>
            );
          })}

          {/* Volume Zero Baseline (Dư mua above / Dư bán below) */}
          <line
            x1={padLeft}
            y1={volMid}
            x2={width - padRight}
            y2={volMid}
            stroke="currentColor"
            strokeOpacity={0.22}
          />
          <text
            x={width - padRight + 4}
            y={volTop + 6}
            fontSize="8"
            fill="#4ec97b"
            opacity={0.8}
            className="font-mono"
          >
            +{Math.round(maxAbsImbalance)}
          </text>
          <text
            x={width - padRight + 4}
            y={volMid + 3}
            fontSize="8"
            fill="currentColor"
            opacity={0.5}
            className="font-mono"
          >
            0
          </text>
          <text
            x={width - padRight + 4}
            y={volTop + volHeight}
            fontSize="8"
            fill="#f16a6a"
            opacity={0.8}
            className="font-mono"
          >
            -{Math.round(maxAbsImbalance)}
          </text>

          {/* MA5 Smooth Polyline */}
          {candles.length > 1 && (
            <polyline
              fill="none"
              stroke="#f5b942"
              strokeWidth={1.3}
              strokeOpacity={0.85}
              points={maPoints}
            />
          )}

          {/* Classic Candlesticks + Net Buy/Sell Volume Bars */}
          {candles.map((c, idx) => {
            const cx = padLeft + idx * stepX + stepX / 2;
            const isUp = c.close >= c.open;
            const candleColor = isUp ? '#4ec97b' : '#f16a6a';
            const yOpen = yForPrice(c.open);
            const yClose = yForPrice(c.close);
            const bodyTop = Math.min(yOpen, yClose);
            const bodyH = Math.max(2, Math.abs(yClose - yOpen));

            const halfVolH = volHeight / 2 - 2;
            const imbH = Math.max(
              c.imbalance === 0 ? 1.5 : 3,
              (Math.abs(c.imbalance) / maxAbsImbalance) * halfVolH,
            );
            const isBuyExcess = c.imbalance >= 0;
            const volColor = c.imbalance === 0 ? '#94a3b8' : isBuyExcess ? '#4ec97b' : '#f16a6a';
            const volY = isBuyExcess ? volMid - imbH : volMid;

            return (
              <g
                key={`candle-${c.cycle}`}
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
                  stroke={candleColor}
                  strokeWidth={1.1}
                />
                <rect
                  x={cx - candleW / 2}
                  y={bodyTop}
                  width={candleW}
                  height={bodyH}
                  fill={candleColor}
                  rx={0.5}
                />
                <rect
                  x={cx - candleW / 2}
                  y={volY}
                  width={candleW}
                  height={imbH}
                  fill={volColor}
                  fillOpacity={0.75}
                  rx={0.5}
                />
                {(idx === 0 || idx === candles.length - 1 || idx % 4 === 0) && (
                  <text
                    x={cx}
                    y={height - 6}
                    textAnchor="middle"
                    fontSize="9"
                    fill="currentColor"
                    opacity={0.5}
                    className="font-mono"
                  >
                    C{c.cycle}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        )}
      </div>
    </div>
  );
}

/**
 * @brief Renders the Market Wiki explaining dynamic server baselines, floor penalties, and buy/sell spread rules.
 * @param baselineQty Current live server-wide EMA baseline.
 * @return MarketWikiView JSX element.
 */
function MarketWikiView({ baselineQty }: { baselineQty: number }) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-base-100">
      <div className="rounded-sm border border-base-300 bg-base-200/50 p-3 space-y-1.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-info">
          <UiIcon icon={BookOpen} ascii="[DOC]" className="h-4 w-4" />
          <span>Wiki Cơ chế Điều chỉnh Giá Thị trường (AveroVerse Market)</span>
        </div>
        <p className="text-[11px] opacity-80 leading-relaxed">
          Giá nông sản (Garden) và nguyên liệu tự nhiên (World) tự động biến động sau mỗi{' '}
          <span className="font-mono font-semibold">Cycle</span> dựa trên tổng cung – cầu thực tế của
          toàn bộ server. Không có ngưỡng cứng cố định.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
          <h3 className="font-semibold text-xs text-primary">1. Baseline Động Toàn Server (EMA)</h3>
          <ul className="list-disc pl-4 space-y-1 text-[11px] opacity-85 leading-relaxed">
            <li>
              Cuối mỗi cycle, server tính trung bình khối lượng cung ròng thực tế của toàn bộ các món có
              giao dịch (<span className="font-mono">cycleAvg</span>), rồi cập nhật theo công thức:{' '}
              <span className="font-mono font-semibold">65% × Baseline cũ + 35% × cycleAvg</span>.
            </li>
            <li>
              Baseline hiện tại của server đang là{' '}
              <span className="font-mono font-semibold text-info">{baselineQty.toFixed(1)}/món</span>.
            </li>
            <li>
              Nếu hôm nay cả server bán ít, <span className="font-mono">100 kg</span> có thể bị coi là xả
              hàng và bị ép giá. Nhưng nếu về sau server đông hơn và mức trung bình tăng lên,{' '}
              <span className="font-mono">100 kg</span> sẽ tự động trở thành mức bình thường.
            </li>
          </ul>
        </div>

        <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
          <h3 className="font-semibold text-xs text-warning">2. Quy tắc Tăng / Giảm & Phá Sàn (-70%)</h3>
          <ul className="list-disc pl-4 space-y-1 text-[11px] opacity-85 leading-relaxed">
            <li>
              <strong className="text-error">Dư cung (Cung ròng &gt; Baseline):</strong> Giá bán giảm tối đa{' '}
              <span className="font-mono">-{Math.round(MAX_STEP_DOWN_NORMAL * 100)}%/cycle</span> cho tới{' '}
              <strong>Sàn cấp 1 là -{Math.round((1 - MARKET_FLOOR_1) * 100)}%</strong> (còn{' '}
              <span className="font-mono">{MARKET_FLOOR_1.toFixed(2)}x</span> giá gốc).
            </li>
            <li>
              <strong className="text-error">
                Kẹt sàn quá {MARKET_FLOOR_STREAK_THRESHOLD} cycle:
              </strong>{' '}
              Nếu một món bị giữ ở vùng sàn <span className="font-mono">-30%</span> liên tiếp trên{' '}
              <span className="font-mono">{MARKET_FLOOR_STREAK_THRESHOLD} cycle</span> mà vẫn bán vượt
              baseline, hệ thống mở khóa <strong>Sàn cấp 2</strong>: giá rớt sâu thêm tối đa{' '}
              <span className="font-mono">-{Math.round(MAX_STEP_DOWN_DEEP * 100)}%/cycle</span> xuống tới{' '}
              <strong>-{Math.round((1 - MARKET_FLOOR_2) * 100)}%</strong> (chỉ còn{' '}
              <span className="font-mono">{MARKET_FLOOR_2.toFixed(2)}x</span> giá gốc).
            </li>
            <li>
              <strong className="text-success">Không ai bán / Khan hiếm:</strong> Khi lượng bán ={' '}
              <span className="font-mono">0</span> hoặc cung ròng dưới{' '}
              <span className="font-mono">75% baseline</span>, giá tự phục hồi và tăng tối đa{' '}
              <span className="font-mono">+{Math.round(MAX_STEP_UP * 100)}%/cycle</span> lên trần{' '}
              <strong>+{Math.round((MARKET_CEILING - 1) * 100)}%</strong> (
              <span className="font-mono">{MARKET_CEILING.toFixed(2)}x</span>), đồng thời xóa bộ đếm kẹt
              sàn.
            </li>
          </ul>
        </div>

        <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
          <h3 className="font-semibold text-xs text-success">3. Cân bằng Biên Mua – Bán & Restaurant</h3>
          <ul className="list-disc pl-4 space-y-1 text-[11px] opacity-85 leading-relaxed">
            <li>
              <strong>Giá bán (Garden / World):</strong>{' '}
              <span className="font-mono">sellPrice = basePrice × multiplier</span>. Khi bán từ{' '}
              <span className="font-mono">Shipping Bin</span>, doanh thu được tính theo giá Market tại
              cycle hiện tại.
            </li>
            <li>
              <strong>Giá mua (Restaurant):</strong>{' '}
              <span className="font-mono">
                buyPrice = sellPrice × (1 + {Math.round(MARKET_SPREAD_PCT * 100)}%)
              </span>
              . Biên chênh lệch +{Math.round(MARKET_SPREAD_PCT * 100)}% đảm bảo{' '}
              <span className="font-mono">buyPrice &gt; sellPrice</span> để không thể mua đi bán lại ăn
              chênh lệch.
            </li>
            <li>
              <strong>Lực mua giải cứu giá sàn:</strong> Cung ròng tính bằng{' '}
              <span className="font-mono">
                netSupply = soldQty - boughtQty × {DEMAND_OFFSET_WEIGHT}
              </span>
              . Khi nguyên liệu rớt giá rẻ, Restaurant mua vào chế biến sẽ làm giảm dư bán và kéo giá hồi
              phục ở các cycle sau.
            </li>
          </ul>
        </div>

        <div className="rounded-sm border border-base-300 bg-base-200/30 p-3 space-y-2">
          <h3 className="font-semibold text-xs text-info">4. Cách đọc Biểu đồ Nến & Volume</h3>
          <ul className="list-disc pl-4 space-y-1 text-[11px] opacity-85 leading-relaxed">
            <li>
              <strong>Nến theo Cycle:</strong> Nến <span className="text-success font-semibold">Xanh</span>{' '}
              khi giá đóng cửa ≥ giá mở cửa (giá tăng/hồi phục), nến{' '}
              <span className="text-error font-semibold">Đỏ</span> khi giá giảm. Đường vàng là trung bình{' '}
              <span className="font-mono">MA5</span>.
            </li>
            <li>
              <strong>Volume Dư mua / Dư bán:</strong> Trục <span className="font-mono">0</span> nằm giữa
              khung volume. Cột <span className="text-success font-semibold"><StealthText text="Xanh hướng lên (▲)" /></span> là{' '}
              <strong>Dư mua</strong> (<span className="font-mono">bought &gt; sold</span>), cột{' '}
              <span className="text-error font-semibold"><StealthText text="Đỏ hướng xuống (▼)" /></span> là{' '}
              <strong>Dư bán</strong> (<span className="font-mono">sold &gt; bought</span>).
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/**
 * @brief Renders the AveroVerse.Web dynamic Market workspace with live pricing, filters, and charts.
 * @return Market JSX element.
 */
export function Market() {
  const [data, setData] = useState<MarketOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<'board' | 'wiki'>('board');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<MarketFilter>('all');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [tradeQty, setTradeQty] = useState<number>(10);
  const [submittingTrade, setSubmittingTrade] = useState(false);
  const [countdownText, setCountdownText] = useState('12:00');
  const [nextTickAt, setNextTickAt] = useState<number>(() => Date.now() + CYCLE_DURATION_MS);

  const loadMarket = useCallback(async () => {
    try {
      setError(null);
      const res = await fetchMarketOverview();
      setData(res);
      setNextTickAt(Date.now() + res.world.remainingMs);
      setSelectedItemId((prev) => prev || res.items[0]?.itemId || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu Market.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMarket();
    const poll = window.setInterval(() => {
      void loadMarket();
    }, 5_000);
    const handleFocus = () => void loadMarket();
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadMarket]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const rem = Math.max(0, nextTickAt - Date.now());
      const mins = Math.floor(rem / 60000);
      const secs = Math.floor((rem % 60000) / 1000);
      setCountdownText(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
      if (rem <= 0) {
        void loadMarket();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [nextTickAt, loadMarket]);

  const filteredItems = useMemo(() => {
    const list = data?.items ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((item) => {
      if (q && !item.itemName.toLowerCase().includes(q) && !item.itemId.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'garden') return item.source === 'garden';
      if (filter === 'world') return item.source === 'world';
      if (filter === 'floor') {
        return item.status === 'floor_warning' || item.status === 'deep_crash' || item.status === 'oversupply';
      }
      if (filter === 'scarcity') return item.status === 'scarcity';
      return true;
    });
  }, [data, search, filter]);

  const selectedItem = useMemo(() => {
    const list = data?.items ?? [];
    return list.find((it) => it.itemId === selectedItemId) ?? filteredItems[0] ?? list[0] ?? null;
  }, [data, selectedItemId, filteredItems]);

  const handleSimulatedRestaurantBuy = async () => {
    if (!selectedItem || tradeQty <= 0 || submittingTrade) return;
    setSubmittingTrade(true);
    try {
      let guestId = 'guest-default';
      try {
        guestId = localStorage.getItem('averoverse_garden_guest_id') || guestId;
      } catch {
        // Ignore storage error
      }
      const updated = await recordMarketTrade('buy', [{ itemId: selectedItem.itemId, qty: tradeQty }], guestId);
      setData(updated);
      setNextTickAt(Date.now() + updated.world.remainingMs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ghi nhận đơn mua thất bại.');
    } finally {
      setSubmittingTrade(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-base-100 text-xs">
      {/* Top Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 font-semibold text-info">
            <UiIcon icon={TrendingUp} ascii="[MKT]" className="h-4 w-4" />
            <span>AveroVerse Market</span>
          </span>
          <span className="badge badge-sm badge-neutral font-mono">
            <StealthText text={`Cycle #${data?.cycle ?? 1} · ${countdownText}`} />
          </span>
          <span className="badge badge-sm badge-outline font-mono">
            Server Baseline: {(data?.baselineQty ?? 10).toFixed(1)}/món
          </span>
          <span className="badge badge-sm badge-warning badge-outline font-mono">
            Biên mua Restaurant: +{Math.round((data?.spreadPct ?? 0.15) * 100)}%
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="join">
            <button
              type="button"
              onClick={() => setViewTab('board')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2.5 text-[11px] ${
                viewTab === 'board' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={CandlestickChart} ascii="[CND]" className="h-3 w-3" />
              <span>Bảng giá &amp; Nến</span>
            </button>
            <button
              type="button"
              onClick={() => setViewTab('wiki')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2.5 text-[11px] ${
                viewTab === 'wiki' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={BookOpen} ascii="[DOC]" className="h-3 w-3" />
              <span>Wiki cơ chế giá</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadMarket()}
            className="btn btn-xs btn-ghost gap-1 h-6 min-h-0"
            disabled={loading}
          >
            <UiIcon icon={RefreshCw} ascii="[~]" className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {viewTab === 'wiki' ? (
        <MarketWikiView baselineQty={data?.baselineQty ?? 10} />
      ) : (
        <>
          {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-100 px-3 py-1.5">
        <div className="join">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'garden', label: 'Nông sản' },
              { id: 'world', label: 'Thế giới' },
              { id: 'floor', label: 'Dư cung / Kẹt sàn' },
              { id: 'scarcity', label: 'Khan hiếm' },
            ] as Array<{ id: MarketFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`btn btn-xs h-6 min-h-0 join-item px-2.5 text-[11px] ${
                filter === f.id ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <label className="input input-xs input-bordered flex items-center gap-1.5 h-6 min-h-0 w-56">
          <UiIcon icon={Search} ascii="[?]" className="h-3 w-3 opacity-60" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nông sản, cá, rau dại..."
            className="grow text-[11px]"
          />
        </label>
      </div>

      {error && (
        <div className="mx-3 mt-2 rounded-sm border border-error/40 bg-error/10 px-2.5 py-1 text-error">
          {error}
        </div>
      )}

      {/* Split Board + Charts */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* Market Table */}
        <div className="flex-1 min-h-[260px] max-h-[48vh] lg:max-h-none overflow-auto border-b lg:border-b-0 lg:border-r border-base-300">
          <table className="table table-xs table-pin-rows w-full">
            <thead>
              <tr className="bg-base-200 text-[11px]">
                <th>Mặt hàng</th>
                <th className="text-right">Giá gốc</th>
                <th className="text-right">Giá bán (Garden)</th>
                <th className="text-right">Giá mua (Restaurant)</th>
                <th className="text-right">Bán / Mua (Bistro)</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const isSelected = selectedItem?.itemId === item.itemId;
                const pctDelta = Math.round((item.multiplier - 1) * 100);
                const statusInfo = getStatusBadge(item.status, item.floorStreak);
                return (
                  <tr
                    key={item.itemId}
                    onClick={() => setSelectedItemId(item.itemId)}
                    className={`cursor-pointer hover:bg-base-200/70 ${
                      isSelected ? 'bg-primary/10 font-medium' : ''
                    }`}
                  >
                    <td>
                      <div className="flex items-center gap-1.5">
                        <span className="truncate">{item.itemName}</span>
                        <span className="badge badge-ghost badge-xs text-[9px]">
                          {item.source === 'garden' ? 'Vườn' : 'Thế giới'}
                        </span>
                      </div>
                    </td>
                    <td className="text-right font-mono opacity-70">
                      {formatVnd(item.basePriceVnd)}/{item.unit}
                    </td>
                    <td className="text-right font-mono">
                      <span className="font-semibold text-info">{formatVnd(item.sellPriceVnd)}</span>
                      <span
                        className={`ml-1 inline-flex items-center text-[10px] ${
                          pctDelta > 0
                            ? 'text-success'
                            : pctDelta < 0
                              ? 'text-error'
                              : 'opacity-60'
                        }`}
                      >
                        {pctDelta > 0 ? (
                          <UiIcon icon={ArrowUpRight} ascii="+" className="h-3 w-3" />
                        ) : pctDelta < 0 ? (
                          <UiIcon icon={ArrowDownRight} ascii="-" className="h-3 w-3" />
                        ) : null}
                        {pctDelta > 0 ? `+${pctDelta}%` : `${pctDelta}%`}
                      </span>
                    </td>
                    <td className="text-right font-mono text-warning font-semibold">
                      {formatVnd(item.buyPriceVnd)}
                    </td>
                    <td className="text-right font-mono text-[10px]">
                      <div>
                        <span className="text-info">{item.soldCurrentCycle.toFixed(1)}</span>
                        {' / '}
                        <span className="text-warning font-semibold">{item.boughtCurrentCycle.toFixed(1)}</span>
                      </div>
                      {(() => {
                        const net = item.boughtCurrentCycle - item.soldCurrentCycle;
                        if (Math.abs(net) < 0.05) return <div className="opacity-45">Cân bằng</div>;
                        return net > 0 ? (
                          <div className="text-success font-semibold">Dư mua +{net.toFixed(1)}</div>
                        ) : (
                          <div className="text-error">Dư bán {Math.abs(net).toFixed(1)}</div>
                        );
                      })()}
                    </td>
                    <td>
                      <span className={`badge badge-xs ${statusInfo.badgeClass}`}>
                        {statusInfo.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center opacity-60">
                    {loading ? 'Đang tải bảng giá thị trường...' : 'Không có mặt hàng phù hợp bộ lọc.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Right Inspection & Charts Panel */}
        <div className="w-full lg:w-[480px] shrink-0 overflow-y-auto p-3 space-y-3 bg-base-100">
          {selectedItem ? (
            <>
              <div className="rounded-sm border border-base-300 bg-base-200/60 p-2.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">{selectedItem.itemName}</div>
                    <div className="text-[10px] opacity-70 font-mono">
                      ID: {selectedItem.itemId} · Nguồn:{' '}
                      {selectedItem.source === 'garden' ? 'Nông trại' : 'Thế giới'} · Đơn vị:{' '}
                      {selectedItem.unit}
                    </div>
                  </div>
                  <span
                    className={`badge badge-sm ${
                      getStatusBadge(selectedItem.status, selectedItem.floorStreak).badgeClass
                    }`}
                  >
                    {getStatusBadge(selectedItem.status, selectedItem.floorStreak).label}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="rounded-sm border border-base-300 bg-base-100 p-1.5">
                    <div className="text-[10px] opacity-65">Giá gốc</div>
                    <div className="font-semibold">{formatVnd(selectedItem.basePriceVnd)}</div>
                  </div>
                  <div className="rounded-sm border border-base-300 bg-base-100 p-1.5">
                    <div className="text-[10px] opacity-65">Giá bán (x{selectedItem.multiplier.toFixed(2)})</div>
                    <div className="font-semibold text-info">{formatVnd(selectedItem.sellPriceVnd)}</div>
                  </div>
                  <div className="rounded-sm border border-base-300 bg-base-100 p-1.5">
                    <div className="text-[10px] opacity-65">Giá mua (Restaurant)</div>
                    <div className="font-semibold text-warning">{formatVnd(selectedItem.buyPriceVnd)}</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="rounded-sm border border-base-300 bg-base-100 p-1.5">
                    <div className="text-[10px] opacity-65">Vườn đã bán (Cycle)</div>
                    <div className="font-semibold text-info">
                      {selectedItem.soldCurrentCycle.toFixed(1)} {selectedItem.unit}
                    </div>
                  </div>
                  <div className="rounded-sm border border-base-300 bg-base-100 p-1.5">
                    <div className="text-[10px] opacity-65">Bistro đã mua (Cycle)</div>
                    <div className="font-semibold text-warning">
                      {selectedItem.boughtCurrentCycle.toFixed(1)} {selectedItem.unit}
                    </div>
                  </div>
                  <div className="rounded-sm border border-base-300 bg-base-100 p-1.5">
                    <div className="text-[10px] opacity-65">Cân bằng Cung - Cầu</div>
                    {(() => {
                      const net = selectedItem.boughtCurrentCycle - selectedItem.soldCurrentCycle;
                      if (Math.abs(net) < 0.05) {
                        return <div className="font-semibold opacity-70">Cân bằng 0</div>;
                      }
                      return net > 0 ? (
                        <div className="font-semibold text-success">Dư mua +{net.toFixed(1)}</div>
                      ) : (
                        <div className="font-semibold text-error">Dư bán {Math.abs(net).toFixed(1)}</div>
                      );
                    })()}
                  </div>
                </div>

                {selectedItem.floorStreak > 0 && (
                  <div className="flex items-center gap-1.5 rounded-sm border border-warning/40 bg-warning/10 px-2 py-1 text-[10px] text-warning">
                    <UiIcon icon={AlertTriangle} ascii="[!]" className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Đang kẹt sàn -30% liên tiếp {selectedItem.floorStreak}/
                      {MARKET_FLOOR_STREAK_THRESHOLD} cycle. Nếu vượt 5 cycle sẽ rớt sâu tới -70%!
                    </span>
                  </div>
                )}
              </div>

              <MarketCandleChart
                item={selectedItem}
                history={data?.historyByItem[selectedItem.itemId] ?? []}
                currentCycle={data?.cycle ?? 1}
                currentBaseline={data?.baselineQty ?? 10}
              />

              {/* Restaurant Buy Demand Preview */}
              <div className="rounded-sm border border-base-300 bg-base-200/40 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <UiIcon icon={ShoppingCart} ascii="[BUY]" className="h-3.5 w-3.5 text-warning" />
                    <span>Đặt mua nguyên liệu (Cầu Restaurant)</span>
                  </span>
                  <span className="font-mono text-[10px] opacity-75">
                    Giảm áp lực dư cung cycle sau
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={tradeQty}
                    onChange={(e) => setTradeQty(Math.max(1, Number(e.target.value) || 1))}
                    className="input input-xs input-bordered w-24 font-mono"
                  />
                  <span className="text-[11px] font-mono opacity-80">
                    {selectedItem.unit} ≈ {formatVnd(tradeQty * selectedItem.buyPriceVnd)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSimulatedRestaurantBuy()}
                    disabled={submittingTrade}
                    className="btn btn-xs btn-warning ml-auto h-6 min-h-0"
                  >
                    {submittingTrade ? 'Đang ghi...' : 'Ghi nhận cầu mua'}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center opacity-60">Chọn một mặt hàng để xem biểu đồ chi tiết.</div>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
}
