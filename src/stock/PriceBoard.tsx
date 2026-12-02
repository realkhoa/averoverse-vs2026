import { Star } from 'lucide-react';
import type { StockQuote } from '../../shared/types';
import { UiIcon } from '../components/StealthPrimitives';

/**
 * @file src/stock/PriceBoard.tsx
 * @brief Vietnamese stock market price board (HOSE / HNX / UPCOM) with classic color coding.
 */

export interface PriceBoardProps {
  /** Array of stock quotes to render. */
  quotes: StockQuote[];
  /** Currently inspected ticker symbol. */
  selectedSymbol: string;
  /** List of tracked/pinned ticker symbols. */
  watchlist: string[];
  /** Callback when user clicks a row to inspect that ticker. */
  onSelectSymbol: (symbol: string) => void;
  /** Callback to toggle a ticker in the fixed watchlist. */
  onToggleWatchlist: (symbol: string) => void;
}

/**
 * @brief Returns the standard Vietnamese stock board color class for a price relative to ref/ceil/floor.
 * @param price Current price.
 * @param q Quote reference bounds.
 * @return Tailwind text color class.
 */
export function getVnPriceColor(price: number, q: StockQuote): string {
  if (price >= q.ceilPrice) return 'text-fuchsia-400 font-semibold';
  if (price <= q.floorPrice) return 'text-cyan-400 font-semibold';
  if (price > q.refPrice) return 'text-success';
  if (price < q.refPrice) return 'text-error';
  return 'text-warning';
}

/**
 * @brief Renders the Vietnamese stock price board table.
 * @param props Component properties.
 * @return PriceBoard JSX element.
 */
export function PriceBoard({
  quotes,
  selectedSymbol,
  watchlist,
  onSelectSymbol,
  onToggleWatchlist,
}: PriceBoardProps) {
  return (
    <div className="flex min-h-[62vh] flex-col border border-base-300 bg-base-100 rounded-sm overflow-hidden shrink-0">
      <div className="flex h-6 items-center justify-between border-b border-base-300 bg-base-200/70 px-2.5 text-[10px] font-semibold uppercase tracking-wider">
        <span>Bảng giá HOSE / HNX / UPCOM</span>
        <span className="font-normal opacity-65">Đơn vị giá: 1,000 VND</span>
      </div>

      <div className="flex-1 overflow-x-auto">
        <table className="table table-xs w-full font-mono text-[11px]">
          <thead className="sticky top-0 z-10 bg-base-200 text-[10px]">
            <tr>
              <th className="w-6"></th>
              <th>Mã</th>
              <th className="text-right text-warning">TC</th>
              <th className="text-right text-fuchsia-400">Trần</th>
              <th className="text-right text-cyan-400">Sàn</th>
              <th className="text-right">Mua 1</th>
              <th className="text-right">Khớp</th>
              <th className="text-right">+/- (%)</th>
              <th className="text-right">Bán 1</th>
              <th className="text-right">KL</th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((q) => {
              const isSelected = q.symbol === selectedSymbol;
              const isTracked = watchlist.includes(q.symbol);
              const priceColor = getVnPriceColor(q.price, q);
              return (
                <tr
                  key={q.symbol}
                  onClick={() => onSelectSymbol(q.symbol)}
                  className={`cursor-pointer border-b border-base-300/40 transition-colors ${
                    isSelected ? 'bg-primary/15' : 'hover:bg-base-200/70'
                  }`}
                >
                  <td>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(q.symbol);
                      }}
                      title={isTracked ? 'Remove from Tracking' : 'Pin to Tracking'}
                      className="inline-flex items-center justify-center"
                    >
                      <UiIcon
                        icon={Star}
                        ascii={isTracked ? '[*]' : '[ ]'}
                        className={`h-3 w-3 ${
                          isTracked ? 'fill-warning text-warning' : 'opacity-35 hover:opacity-80'
                        }`}
                      />
                    </button>
                  </td>
                  <td className={`font-bold ${priceColor}`}>
                    {q.symbol}
                    <span className="ml-1 text-[9px] font-normal opacity-50">{q.exchange}</span>
                  </td>
                  <td className="text-right text-warning">{q.refPrice.toFixed(2)}</td>
                  <td className="text-right text-fuchsia-400">{q.ceilPrice.toFixed(2)}</td>
                  <td className="text-right text-cyan-400">{q.floorPrice.toFixed(2)}</td>
                  <td className="text-right opacity-85">{q.bid1.toFixed(2)}</td>
                  <td className={`text-right font-semibold ${priceColor}`}>{q.price.toFixed(2)}</td>
                  <td className={`text-right ${priceColor}`}>
                    {q.change >= 0 ? '+' : ''}
                    {q.change.toFixed(2)} ({q.changePct >= 0 ? '+' : ''}
                    {q.changePct.toFixed(1)}%)
                  </td>
                  <td className="text-right opacity-85">{q.ask1.toFixed(2)}</td>
                  <td className="text-right opacity-80">{(q.volume / 1000).toFixed(0)}k</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
