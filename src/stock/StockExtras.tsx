/**
 * @file src/stock/StockExtras.tsx
 * @brief Shared Vietnam market index bar, price alert evaluator/manager, and D1 paper trading panel.
 */

import { useCallback, useEffect, useState } from 'react';
import { Bell, BellRing, Briefcase, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import type {
  AuthUser,
  StockMarketIndex,
  StockPortfolioState,
  StockQuote,
} from '../../shared/types';
import type { IdeNotification } from '../components/NotificationCenter';
import { UiIcon } from '../components/StealthPrimitives';
import { fetchStockPortfolio, submitPaperOrder } from '../services/workerApi';
import { StealthText, useStealthFormatter } from '../utils/stealthText';
import { getVnPriceColor } from './PriceBoard';

export const STOCK_ALERTS_STORAGE_KEY = 'averoverse_stock_alerts_v1';

export interface StockPriceAlertRule {
  /** Unique rule identifier. */
  id: string;
  /** Target ticker symbol (uppercase). */
  symbol: string;
  /** Comparison direction against matched quote price. */
  condition: 'above' | 'below';
  /** Trigger threshold price (x1,000 VND, e.g. 136.5). */
  targetPrice: number;
  /** True once fired to prevent repeated notification spam until reset or deleted. */
  triggered: boolean;
  /** ISO creation timestamp. */
  createdAt: string;
}

/**
 * @brief Loads persisted price alert rules safely from localStorage.
 * @return Validated array of StockPriceAlertRule entries.
 */
export function loadStockAlerts(): StockPriceAlertRule[] {
  try {
    const raw = localStorage.getItem(STOCK_ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StockPriceAlertRule =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as StockPriceAlertRule).id === 'string' &&
        typeof (item as StockPriceAlertRule).symbol === 'string' &&
        ((item as StockPriceAlertRule).condition === 'above' ||
          (item as StockPriceAlertRule).condition === 'below') &&
        typeof (item as StockPriceAlertRule).targetPrice === 'number',
    );
  } catch {
    return [];
  }
}

/**
 * @brief Evaluates active price alert rules against latest quotes and returns updated rules plus fired events.
 * @param rules Existing alert rules.
 * @param quotes Fresh live stock quotes.
 * @return Next rule state list and list of newly triggered alert rules.
 */
export function evaluateStockAlerts(
  rules: StockPriceAlertRule[],
  quotes: StockQuote[],
): { nextRules: StockPriceAlertRule[]; fired: Array<{ rule: StockPriceAlertRule; price: number }> } {
  const quoteMap = new Map(quotes.map((q) => [q.symbol.toUpperCase(), q]));
  const fired: Array<{ rule: StockPriceAlertRule; price: number }> = [];

  const nextRules = rules.map((rule) => {
    if (rule.triggered) return rule;
    const quote = quoteMap.get(rule.symbol.toUpperCase());
    if (!quote || !Number.isFinite(quote.price) || quote.price <= 0) return rule;

    const matched =
      rule.condition === 'above'
        ? quote.price >= rule.targetPrice
        : quote.price <= rule.targetPrice;
    if (!matched) return rule;

    const triggeredRule: StockPriceAlertRule = { ...rule, triggered: true };
    fired.push({ rule: triggeredRule, price: quote.price });
    return triggeredRule;
  });

  return { nextRules, fired };
}

/**
 * @brief Displays compact live VN-Index, VN30, and HNX-Index strip inside stock views.
 * @param props Component props with market index snapshots.
 * @return StockIndicesBar JSX element or null when empty.
 */
export function StockIndicesBar({ indices }: { indices: StockMarketIndex[] }) {
  if (!indices || indices.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-base-300 bg-base-200/40 px-3 py-1 text-[11px] font-mono">
      {indices.map((idx) => {
        const up = idx.change >= 0;
        const colorCls = idx.change > 0 ? 'text-success' : idx.change < 0 ? 'text-error' : 'text-warning';
        return (
          <div
            key={idx.code}
            className="flex items-center gap-1.5 rounded-sm border border-base-300 bg-base-100 px-2 py-0.5"
          >
            <span className="font-semibold text-base-content">{idx.name}</span>
            <span className={`font-bold ${colorCls}`}>{idx.value.toFixed(2)}</span>
            <span className={`text-[10px] ${colorCls}`}>
              {up ? '+' : ''}
              {idx.change.toFixed(2)} ({up ? '+' : ''}
              {idx.changePct.toFixed(2)}%)
            </span>
            <span className="hidden md:inline text-[10px] opacity-65">
              <StealthText text={`↑${idx.advances} ↓${idx.declines} · ${(idx.valueB || 0).toFixed(0)}tỷ`} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

export interface StockAlertsBarProps {
  /** Active symbol inspected by the user. */
  selectedSymbol: string;
  /** Latest matched price for selected symbol if known. */
  currentPrice?: number;
  /** Latest board quotes evaluated against configured alert rules. */
  quotes: StockQuote[];
  /** Optional notification dispatcher wired to App IDE Notification Center. */
  onNotify?: (notif: Omit<IdeNotification, 'id' | 'read'>) => void;
}

/**
 * @brief Compact inline Price Alert creator and watchlist trigger bar emitting IDE notifications on hit.
 * @param props Component props.
 * @return StockAlertsBar JSX element.
 */
export function StockAlertsBar({
  selectedSymbol,
  currentPrice,
  quotes,
  onNotify,
}: StockAlertsBarProps) {
  const fmtUi = useStealthFormatter();
  const [rules, setRules] = useState<StockPriceAlertRule[]>(() => loadStockAlerts());
  const [openEditor, setOpenEditor] = useState(false);
  const [condition, setCondition] = useState<'above' | 'below'>('above');
  const [targetInput, setTargetInput] = useState('');

  useEffect(() => {
    if (openEditor && !targetInput && typeof currentPrice === 'number' && currentPrice > 0) {
      setTargetInput(currentPrice.toFixed(2));
    }
  }, [openEditor, currentPrice, targetInput]);

  useEffect(() => {
    try {
      localStorage.setItem(STOCK_ALERTS_STORAGE_KEY, JSON.stringify(rules));
    } catch {
      // Ignore storage quota errors
    }
  }, [rules]);

  useEffect(() => {
    if (quotes.length === 0 || rules.length === 0) return;
    const { nextRules, fired } = evaluateStockAlerts(rules, quotes);
    if (fired.length === 0) return;
    setRules(nextRules);
    for (const item of fired) {
      const dirLabel = item.rule.condition === 'above' ? 'vượt lên ≥' : 'giảm xuống ≤';
      onNotify?.({
        kind: 'mention',
        sender: `Cảnh báo giá ${item.rule.symbol}`,
        message: `${item.rule.symbol} vừa chạm ${item.price.toFixed(2)} (${dirLabel} ${item.rule.targetPrice.toFixed(2)}).`,
        source: 'Stock Alerts',
        timestamp: new Date().toISOString(),
      });
    }
  }, [quotes, rules, onNotify]);

  /**
   * @brief Creates a new price alert rule for the currently selected ticker.
   * @param e Form submit event.
   */
  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(targetInput.replace(',', '.'));
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    const nextRule: StockPriceAlertRule = {
      id: `${selectedSymbol}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: selectedSymbol.toUpperCase(),
      condition,
      targetPrice: Math.round(numeric * 100) / 100,
      triggered: false,
      createdAt: new Date().toISOString(),
    };
    setRules((prev) => [nextRule, ...prev].slice(0, 20));
    setTargetInput('');
    setOpenEditor(false);
  };

  const activeCount = rules.filter((r) => !r.triggered).length;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-200/35 px-2.5 py-1 text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpenEditor((v) => !v)}
          className={`btn btn-xs h-5 min-h-0 gap-1 rounded-sm px-2 text-[10px] ${
            openEditor ? 'btn-warning' : 'btn-ghost border-base-300'
          }`}
        >
          {activeCount > 0 ? (
            <UiIcon icon={BellRing} ascii="[!]" className="h-3 w-3 text-warning" />
          ) : (
            <UiIcon icon={Bell} ascii="[ALR]" className="h-3 w-3 opacity-70" />
          )}
          <span>Cảnh báo giá ({activeCount})</span>
        </button>

        {rules.slice(0, 5).map((r) => (
          <span
            key={r.id}
            className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] ${
              r.triggered
                ? 'border-success/40 bg-success/10 text-success line-through'
                : 'border-base-300 bg-base-100'
            }`}
          >
            {r.condition === 'above' ? (
              <UiIcon icon={TrendingUp} ascii="^" className="h-2.5 w-2.5 text-success" />
            ) : (
              <UiIcon icon={TrendingDown} ascii="v" className="h-2.5 w-2.5 text-error" />
            )}
            <span>
              <StealthText text={`${r.symbol} ${r.condition === 'above' ? '≥' : '≤'} ${r.targetPrice.toFixed(2)}`} />
            </span>
            <button
              type="button"
              onClick={() => setRules((prev) => prev.filter((item) => item.id !== r.id))}
              className="opacity-60 hover:opacity-100"
              title="Delete alert"
            >
              <UiIcon icon={Trash2} ascii="[x]" className="h-2.5 w-2.5" />
            </button>
          </span>
        ))}
      </div>

      {openEditor && (
        <form onSubmit={handleAddRule} className="flex flex-wrap items-center gap-1">
          <span className="font-mono font-semibold text-primary">{selectedSymbol}</span>
          <select
            value={condition}
            onChange={(e) => setCondition(e.target.value === 'below' ? 'below' : 'above')}
            className="select select-xs h-5 min-h-0 rounded-sm border-base-300 bg-base-100 px-1 text-[10px]"
          >
            <option value="above">{fmtUi('≥ Vượt trên')}</option>
            <option value="below">{fmtUi('≤ Giảm dưới')}</option>
          </select>
          <input
            type="number"
            step="0.05"
            min="0.1"
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            placeholder="Giá..."
            className="input input-xs h-5 w-20 rounded-sm border-base-300 bg-base-100 font-mono text-[10px]"
            required
          />
          <button type="submit" className="btn btn-warning btn-xs h-5 min-h-0 gap-1 rounded-sm px-2 text-[10px]">
            <UiIcon icon={Plus} ascii="[+]" className="h-2.5 w-2.5" /> Đặt
          </button>
        </form>
      )}
    </div>
  );
}

export interface PaperTradePanelProps {
  /** Signed-in user record if authenticated. */
  currentUser?: AuthUser | null;
  /** Callback to open Auth modal when guest attempts to trade. */
  onOpenAuthModal?: () => void;
  /** Active symbol in workspace. */
  selectedSymbol: string;
  /** Current board quotes for mark-to-market calculation. */
  quotes: StockQuote[];
  /** Optional inspected quote fallback. */
  inspectedQuote?: StockQuote | null;
  /** Optional notification dispatcher. */
  onNotify?: (notif: Omit<IdeNotification, 'id' | 'read'>) => void;
}

/**
 * @brief Renders Paper Trading simulator connected to Worker D1 `stock_portfolios` (100M VND start).
 * @param props Component props.
 * @return PaperTradePanel JSX element.
 */
export function PaperTradePanel({
  currentUser,
  onOpenAuthModal,
  selectedSymbol,
  quotes,
  inspectedQuote,
  onNotify,
}: PaperTradePanelProps) {
  const [portfolio, setPortfolio] = useState<StockPortfolioState | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [qty, setQty] = useState(100);
  const [error, setError] = useState<string | null>(null);

  const loadPortfolio = useCallback(async () => {
    if (!currentUser) {
      setPortfolio(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchStockPortfolio();
      setPortfolio(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load paper portfolio');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio]);

  const activeQuote =
    quotes.find((q) => q.symbol === selectedSymbol) ??
    (inspectedQuote?.symbol === selectedSymbol ? inspectedQuote : null);

  /**
   * @brief Places a simulated buy or sell order at the latest live market price.
   * @param side Trade direction ('buy' or 'sell').
   */
  const handleOrder = async (side: 'buy' | 'sell') => {
    if (!currentUser) {
      onOpenAuthModal?.();
      return;
    }
    if (!activeQuote || activeQuote.price <= 0) {
      setError(`Chưa có giá khớp realtime cho mã ${selectedSymbol}`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const updated = await submitPaperOrder(side, selectedSymbol, qty, activeQuote.price);
      setPortfolio(updated);
      onNotify?.({
        kind: 'message',
        sender: `Khớp lệnh ${side === 'buy' ? 'MUA' : 'BÁN'} ${selectedSymbol}`,
        message: `${qty.toLocaleString()} cp ${selectedSymbol} @ ${activeQuote.price.toFixed(2)}`,
        source: 'Paper Trade',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order rejected');
    } finally {
      setSubmitting(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-base-300 bg-base-200/35 px-3 py-2 text-xs">
        <div className="flex items-center gap-2">
          <UiIcon icon={Briefcase} ascii="[PT]" className="h-3.5 w-3.5 text-primary" />
          <span>
            <strong>Paper Trading (100,000,000 VNĐ):</strong> Đăng nhập tài khoản để thực hành mua bán cổ phiếu theo giá VPS realtime và đua Top NAV.
          </span>
        </div>
        <button
          type="button"
          onClick={() => onOpenAuthModal?.()}
          className="btn btn-primary btn-xs h-6 min-h-0 rounded-sm px-2.5 text-[10px]"
        >
          Đăng nhập để Trade
        </button>
      </div>
    );
  }

  const quoteMap = new Map(quotes.map((q) => [q.symbol, q]));
  const stockMarketValueVnd = (portfolio?.positions ?? []).reduce((sum, pos) => {
    const q = quoteMap.get(pos.symbol) ?? (inspectedQuote?.symbol === pos.symbol ? inspectedQuote : undefined);
    const px = q?.price ?? pos.avgCost;
    return sum + pos.qty * px * 1000;
  }, 0);
  const navVnd = (portfolio?.cashVnd ?? 0) + stockMarketValueVnd;
  const pnlVnd = navVnd - 100_000_000;

  return (
    <div className="rounded-sm border border-base-300 bg-base-200/35 p-2.5 space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300/70 pb-1.5">
        <div className="flex flex-wrap items-center gap-3 font-mono">
          <span className="inline-flex items-center gap-1 font-sans font-semibold text-primary">
            <UiIcon icon={Briefcase} ascii="[PT]" className="h-3.5 w-3.5" /> Paper Trade
          </span>
          <span>
            Tiền mặt:{' '}
            <strong className="text-base-content">
              {loading && !portfolio ? '...' : `${Math.round(portfolio?.cashVnd ?? 0).toLocaleString()}đ`}
            </strong>
          </span>
          <span>
            NAV:{' '}
            <strong className="text-info">{Math.round(navVnd).toLocaleString()}đ</strong>
          </span>
          <span className={pnlVnd >= 0 ? 'text-success font-semibold' : 'text-error font-semibold'}>
            Lãi/Lỗ: {pnlVnd >= 0 ? '+' : ''}
            {Math.round(pnlVnd).toLocaleString()}đ
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] font-bold text-primary">
            {selectedSymbol} {activeQuote ? `@ ${activeQuote.price.toFixed(2)}` : ''}
          </span>
          <select
            value={qty}
            onChange={(e) => setQty(Number(e.target.value) || 100)}
            className="select select-xs h-6 min-h-0 rounded-sm border-base-300 bg-base-100 font-mono text-[10px]"
          >
            <option value={100}>100 cp</option>
            <option value={500}>500 cp</option>
            <option value={1000}>1,000 cp</option>
            <option value={5000}>5,000 cp</option>
          </select>
          <button
            type="button"
            disabled={submitting || !activeQuote}
            onClick={() => void handleOrder('buy')}
            className="btn btn-success btn-xs h-6 min-h-0 rounded-sm px-2.5 text-[10px] text-success-content"
          >
            MUA {selectedSymbol}
          </button>
          <button
            type="button"
            disabled={submitting || !activeQuote}
            onClick={() => void handleOrder('sell')}
            className="btn btn-error btn-xs h-6 min-h-0 rounded-sm px-2.5 text-[10px] text-error-content"
          >
            BÁN {selectedSymbol}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-sm border border-error/40 bg-error/10 px-2 py-1 text-[11px] text-error">
          {error}
        </div>
      )}

      {portfolio && portfolio.positions.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="table table-xs w-full font-mono text-[11px]">
            <thead>
              <tr className="opacity-70">
                <th>Mã</th>
                <th className="text-right">SL</th>
                <th className="text-right">Giá vốn</th>
                <th className="text-right">Giá TT</th>
                <th className="text-right">Lãi/Lỗ</th>
              </tr>
            </thead>
            <tbody>
              {portfolio.positions.map((pos) => {
                const q = quoteMap.get(pos.symbol);
                const curPx = q?.price ?? pos.avgCost;
                const posPnl = (curPx - pos.avgCost) * pos.qty * 1000;
                const priceCls = q ? getVnPriceColor(curPx, q) : '';
                return (
                  <tr key={pos.symbol}>
                    <td className="font-bold text-primary">{pos.symbol}</td>
                    <td className="text-right">{pos.qty.toLocaleString()}</td>
                    <td className="text-right">{pos.avgCost.toFixed(2)}</td>
                    <td className={`text-right font-semibold ${priceCls}`}>{curPx.toFixed(2)}</td>
                    <td className={`text-right font-semibold ${posPnl >= 0 ? 'text-success' : 'text-error'}`}>
                      {posPnl >= 0 ? '+' : ''}
                      {Math.round(posPnl).toLocaleString()}đ
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="text-[11px] opacity-65">
          Danh mục trống. Chọn số lượng lô 100cp rồi bấm MUA để mở vị thế đầu tiên.
        </div>
      )}
    </div>
  );
}
