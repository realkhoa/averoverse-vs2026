import { Crown, Minimize2, LayoutGrid } from 'lucide-react';
import type { StockQuote } from '../../shared/types';
import { UiIcon } from '../components/StealthPrimitives';
import { useStealthFormatter } from '../utils/stealthText';

/**
 * @file src/stock/SectorTreemap.tsx
 * @brief Sector Treemap (square/proportional tiles) highlighting largest and smallest market-cap stocks per sector.
 */

export interface SectorTreemapProps {
  /** Array of stock quotes across sectors. */
  quotes: StockQuote[];
  /** Currently selected ticker symbol. */
  selectedSymbol: string;
  /** Callback when user clicks a tile to inspect that ticker. */
  onSelectSymbol: (symbol: string) => void;
}

/**
 * @brief Returns background and border colors for a treemap tile based on daily percentage change.
 * @param q StockQuote item.
 * @return Tailwind background/text classes.
 */
function getTileTone(q: StockQuote): string {
  if (q.price >= q.ceilPrice) return 'bg-fuchsia-600/80 border-fuchsia-400 text-white';
  if (q.price <= q.floorPrice) return 'bg-cyan-600/80 border-cyan-400 text-white';
  if (q.changePct >= 2) return 'bg-emerald-600/85 border-emerald-400 text-white';
  if (q.changePct > 0) return 'bg-emerald-700/65 border-emerald-500/70 text-emerald-50';
  if (q.changePct <= -2) return 'bg-rose-600/85 border-rose-400 text-white';
  if (q.changePct < 0) return 'bg-rose-700/65 border-rose-500/70 text-rose-50';
  return 'bg-amber-600/65 border-amber-400/70 text-amber-50';
}

/**
 * @brief Renders proportional square/rectangular sector tiles sorted from largest to smallest market cap.
 * @param props Component properties.
 * @return SectorTreemap JSX element.
 */
export function SectorTreemap({ quotes, selectedSymbol, onSelectSymbol }: SectorTreemapProps) {
  const fmtUi = useStealthFormatter();
  const grouped = new Map<string, StockQuote[]>();
  for (const q of quotes) {
    const list = grouped.get(q.sector) ?? [];
    list.push(q);
    grouped.set(q.sector, list);
  }

  const sectors = Array.from(grouped.entries()).map(([sector, items]) => {
    const sorted = [...items].sort((a, b) => b.marketCapB - a.marketCapB);
    const totalCap = sorted.reduce((sum, item) => sum + item.marketCapB, 0);
    return { sector, sorted, totalCap };
  });

  sectors.sort((a, b) => b.totalCap - a.totalCap);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-200/60 px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-2 font-semibold">
          <UiIcon icon={LayoutGrid} ascii="[SEC]" className="h-3.5 w-3.5 text-primary" />
          <span>{fmtUi('Bản đồ Ô vuông theo Lĩnh vực (Vốn hóa To nhất → Nhỏ nhất)')}</span>
        </div>
        <div className="flex items-center gap-3 text-[10px] opacity-80">
          <span className="flex items-center gap-1">
            <UiIcon icon={Crown} ascii="[MAX]" className="h-3 w-3 text-warning" /> To nhất ngành
          </span>
          <span className="flex items-center gap-1">
            <UiIcon icon={Minimize2} ascii="[MIN]" className="h-3 w-3 text-info" /> Nhỏ nhất ngành
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {sectors.map(({ sector, sorted, totalCap }) => {
          const biggest = sorted[0];
          const smallest = sorted[sorted.length - 1];

          return (
            <section
              key={sector}
              className="flex flex-col rounded-sm border border-base-300 bg-base-200/40 p-2.5 gap-2"
            >
              {/* Sector Header */}
              <div className="flex flex-wrap items-center justify-between gap-1 border-b border-base-300/70 pb-1.5 text-[11px]">
                <span className="font-semibold text-base-content">{sector}</span>
                <div className="flex items-center gap-2 font-mono text-[10px]">
                  <span className="text-warning">To nhất: {biggest.symbol}</span>
                  {sorted.length > 1 && (
                    <span className="text-info">Nhỏ nhất: {smallest.symbol}</span>
                  )}
                  <span className="opacity-65">({(totalCap / 1000).toFixed(1)}k tỷ)</span>
                </div>
              </div>

              {/* Proportional Square / Flex Tiles */}
              <div className="flex flex-wrap gap-1.5 min-h-36">
                {sorted.map((q, idx) => {
                  const weight = Math.max(18, Math.round((q.marketCapB / totalCap) * 100));
                  const isBiggest = idx === 0;
                  const isSmallest = sorted.length > 1 && idx === sorted.length - 1;
                  const isSelected = q.symbol === selectedSymbol;

                  return (
                    <button
                      key={q.symbol}
                      type="button"
                      onClick={() => onSelectSymbol(q.symbol)}
                      style={{ flexGrow: weight, flexBasis: `${Math.max(22, weight)}%` }}
                      className={`relative flex min-h-24 flex-col justify-between rounded-sm border p-2 text-left transition-transform duration-150 hover:scale-[1.01] ${getTileTone(
                        q,
                      )} ${isSelected ? 'ring-2 ring-primary ring-offset-1 ring-offset-base-100' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-xs font-bold">{q.symbol}</span>
                        {isBiggest && (
                          <span
                            title="To nhất lĩnh vực"
                            className="inline-flex items-center gap-0.5 rounded-sm bg-black/30 px-1 py-0.5 text-[9px] font-semibold"
                          >
                            <UiIcon icon={Crown} ascii="+" className="h-2.5 w-2.5 text-warning" />
                            <span>Max</span>
                          </span>
                        )}
                        {isSmallest && (
                          <span
                            title="Nhỏ nhất lĩnh vực"
                            className="inline-flex items-center gap-0.5 rounded-sm bg-black/30 px-1 py-0.5 text-[9px] font-semibold"
                          >
                            <UiIcon icon={Minimize2} ascii="-" className="h-2.5 w-2.5 text-info" />
                            <span>Min</span>
                          </span>
                        )}
                      </div>

                      <div className="font-mono">
                        <div className="text-sm font-bold leading-tight">{q.price.toFixed(2)}</div>
                        <div className="text-[10px] opacity-90">
                          {q.changePct >= 0 ? '+' : ''}
                          {fmtUi(`${q.changePct.toFixed(1)}% · ${(q.marketCapB / 1000).toFixed(1)}k tỷ`)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
