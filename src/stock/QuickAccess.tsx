import { useCallback, useEffect, useState } from 'react';
import { Star, RefreshCw, Plus, X, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import {
  isValidStockTimeframe,
  type AuthUser,
  type StockInspectResponse,
  type StockMarketIndex,
  type StockQuote,
  type StockTimeframe,
} from '../../shared/types';
import type { IdeNotification } from '../components/NotificationCenter';
import { UiIcon } from '../components/StealthPrimitives';
import { fetchStockBoard, inspectStock } from '../services/workerApi';
import { StealthText } from '../utils/stealthText';
import { getVnPriceColor } from './PriceBoard';
import { StockChart } from './StockChart';
import { CommunityFeed } from './CommunityFeed';
import { StockAlertsBar, StockIndicesBar } from './StockExtras';
import { useStockCollections } from './useStockCollections';
import { WatchlistCollectionsBar } from './WatchlistCollectionsBar';
import { getQueryParam, setQueryParams } from '../utils/urlState';

/**
 * @file src/stock/QuickAccess.tsx
 * @brief QuickAccess cockpit for favorited tickers, Watchlist Collections ("Bộ sưu tập"), order book, volume, foreign flow, live indices, and price alerts.
 */

export interface QuickAccessProps {
  /** Signed-in user if authenticated (used for D1 watchlist persistence & community discussions). */
  currentUser?: AuthUser | null;
  /** Callback to open Auth modal when guest tries to comment or sync collections. */
  onOpenAuthModal?: () => void;
  /** Optional notification dispatcher emitting IDE notifications on price alert triggers. */
  onNotify?: (notif: Omit<IdeNotification, 'id' | 'read'>) => void;
}

/**
 * @brief Derives 3-level bid/ask order book rows from a StockQuote.
 * @param q Target StockQuote.
 * @return Arrays of 3 bid levels and 3 ask levels.
 */
function buildOrderBook(q: StockQuote) {
  if (q.bids && q.bids.length >= 3 && q.asks && q.asks.length >= 3) {
    return { bids: q.bids, asks: q.asks };
  }
  const step = q.price >= 50 ? 0.1 : 0.05;
  const baseVol = Math.max(1200, Math.round(q.volume / 180));
  const bids = [0, 1, 2].map((lvl) => ({
    price: Math.max(q.floorPrice, Math.round((q.bid1 - lvl * step) * 100) / 100),
    vol: Math.round(baseVol * (1.2 - lvl * 0.25)),
  }));
  const asks = [0, 1, 2].map((lvl) => ({
    price: Math.min(q.ceilPrice, Math.round((q.ask1 + lvl * step) * 100) / 100),
    vol: Math.round(baseVol * (1.1 - lvl * 0.2)),
  }));
  return { bids, asks };
}

/**
 * @brief Renders the QuickAccess favorite-tracking and left-pane order book workspace.
 * @param props Component properties.
 * @return QuickAccess JSX element.
 */
export function QuickAccess({ currentUser, onOpenAuthModal, onNotify }: QuickAccessProps = {}) {
  const {
    collections,
    activeCollectionId,
    watchlist,
    syncStatus,
    selectCollection,
    createCollection,
    renameCollection,
    deleteCollection,
    addSymbol,
    removeSymbol,
  } = useStockCollections(currentUser);
  const [quotes, setQuotes] = useState<StockQuote[]>(() => {
    try {
      const cached = localStorage.getItem('averoverse_stock_board_cache');
      return cached ? (JSON.parse(cached) as StockQuote[]) : [];
    } catch {
      return [];
    }
  });
  const [indices, setIndices] = useState<StockMarketIndex[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string>(
    () => (getQueryParam('symbol') || watchlist[0] || 'FPT').toUpperCase(),
  );
  const [inspectData, setInspectData] = useState<StockInspectResponse | null>(null);
  const [timeframe, setTimeframe] = useState<StockTimeframe>(() => {
    const val = getQueryParam('tf');
    return isValidStockTimeframe(val) ? val : '5m';
  });
  const [newTicker, setNewTicker] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [showChart, setShowChart] = useState(false);
  const [livePolling, setLivePolling] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [liveSource, setLiveSource] = useState<string>('Syncing...');

  /**
   * @brief Loads fresh realtime price board quotes (all watchlist favorites) and inspected ticker telemetry.
   * @param silent Suppresses spinner indicator during background interval refreshes.
   */
  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const extraSymbols = Array.from(new Set([...watchlist, selectedSymbol]));
        const [boardRes, detailRes] = await Promise.all([
          fetchStockBoard(extraSymbols, true),
          inspectStock(selectedSymbol, timeframe, true, true),
        ]);
        const matched = boardRes.quotes.find((q) => q.symbol === detailRes.quote.symbol);
        const mergedDetail = matched
          ? { ...detailRes, quote: matched, isRealtime: boardRes.isRealtime || detailRes.isRealtime }
          : detailRes;

        setQuotes(boardRes.quotes);
        setIndices(boardRes.indices ?? []);
        setInspectData(mergedDetail);
        setLastSyncedAt(
          new Date(boardRes.updatedAt || Date.now()).toLocaleTimeString('vi-VN', { hour12: false }),
        );
        setLiveSource(
          mergedDetail.isRealtime === false ? 'Fallback' : boardRes.source || 'VPS Live',
        );
        try {
          localStorage.setItem('averoverse_stock_board_cache', JSON.stringify(boardRes.quotes));
        } catch {
          // Ignore storage quota issues
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [selectedSymbol, timeframe, watchlist],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  /**
   * @brief Syncs QuickAccess selected ticker symbol and chart timeframe to URL query parameters.
   */
  useEffect(() => {
    setQueryParams({
      symbol: selectedSymbol,
      tf: timeframe,
    });
  }, [selectedSymbol, timeframe]);

  /**
   * @brief Polls fresh realtime stock data every 3s when tab is visible and pauses automatically in background tabs.
   */
  useEffect(() => {
    if (!livePolling) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadData(true);
    }, 3_000);
    const onVisibilityChange = () => {
      if (!document.hidden) {
        void loadData(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [livePolling, loadData]);

  /**
   * @brief Adds a ticker to the active collection and selects it.
   * @param e Form submit event.
   */
  const handleAddFavorite = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = addSymbol(newTicker);
    if (!sym) return;
    setSelectedSymbol(sym);
    setNewTicker('');
  };

  /**
   * @brief Removes a ticker from the active collection.
   * @param sym Ticker symbol to remove.
   */
  const removeFavorite = (sym: string) => {
    const next = watchlist.filter((s) => s !== sym);
    removeSymbol(sym);
    if (selectedSymbol === sym && next.length > 0) {
      setSelectedSymbol(next[0]);
    }
  };

  /**
   * @brief Switches the active collection and updates inspected ticker if needed.
   */
  const handleSelectCollection = (id: string) => {
    selectCollection(id);
    const targetCol = collections.find((c) => c.id === id);
    if (targetCol && targetCol.symbols.length > 0 && !targetCol.symbols.includes(selectedSymbol)) {
      setSelectedSymbol(targetCol.symbols[0]);
    }
  };

  const activeQuote = inspectData?.quote ?? quotes.find((q) => q.symbol === selectedSymbol) ?? null;
  const orderBook = activeQuote ? buildOrderBook(activeQuote) : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-base-100 text-xs">
      {/* Collections ("Bộ sưu tập") Bar synced with D1 */}
      <WatchlistCollectionsBar
        collections={collections}
        activeCollectionId={activeCollectionId}
        syncStatus={syncStatus}
        onSelectCollection={handleSelectCollection}
        onCreateCollection={(name) => void createCollection(name)}
        onRenameCollection={renameCollection}
        onDeleteCollection={deleteCollection}
        onOpenAuthModal={onOpenAuthModal}
      />

      {/* Top Tracking Favorites Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 bg-base-200/70 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-warning mr-1">
            <UiIcon icon={Star} ascii="[*]" className="h-3 w-3 fill-warning" />
            <span>Tracking</span>
          </span>

          {watchlist.map((sym) => {
            const q =
              quotes.find((item) => item.symbol === sym) ??
              (inspectData?.quote.symbol === sym ? inspectData.quote : undefined);
            const isSelected = sym === selectedSymbol;
            const color = q ? getVnPriceColor(q.price, q) : '';
            return (
              <div
                key={sym}
                onClick={() => setSelectedSymbol(sym)}
                className={`group flex cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                  isSelected
                    ? 'border-primary bg-primary/15 font-semibold'
                    : 'border-base-300 bg-base-100 hover:bg-base-300/60'
                }`}
              >
                <div className="flex flex-col leading-tight">
                  <div className="flex items-center gap-1.5">
                    <span>{sym}</span>
                    {q && <span className={color}>{q.price.toFixed(2)}</span>}
                  </div>
                  {q && (
                    <span className={`text-[9px] tabular-nums ${color}`}>
                      {q.changePct > 0 ? '+' : ''}
                      {q.changePct.toFixed(2)}%
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFavorite(sym);
                  }}
                  className="opacity-0 group-hover:opacity-75 hover:!opacity-100"
                  title={`Remove ${sym}`}
                >
                  <UiIcon icon={X} ascii="[x]" className="h-2.5 w-2.5" />
                </button>
              </div>
            );
          })}

          <form onSubmit={handleAddFavorite} className="flex items-center gap-1 ml-1">
            <input
              type="text"
              value={newTicker}
              onChange={(e) => setNewTicker(e.target.value)}
              placeholder="+ Mã"
              className="input input-xs h-5 w-16 rounded-sm border-base-300 bg-base-100 text-[10px] uppercase"
            />
            <button type="submit" className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm" title="Add Favorite">
              <UiIcon icon={Plus} ascii="[+]" className="h-3 w-3" />
            </button>
          </form>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setLivePolling((v) => !v)}
            className={`btn btn-xs h-5 min-h-0 gap-1 px-1.5 text-[10px] rounded-sm ${
              livePolling ? 'btn-success btn-outline' : 'btn-ghost opacity-70'
            }`}
            title="Toggle 3s fresh realtime polling"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${livePolling ? 'bg-success animate-pulse' : 'bg-base-content/40'}`} />
            <span>{livePolling ? 'LIVE 3s' : 'PAUSED'}</span>
          </button>
          <span
            className={`hidden sm:inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[10px] ${
              liveSource === 'Fallback'
                ? 'border-warning/40 text-warning'
                : 'border-success/30 text-success'
            }`}
            title={`Nguồn: ${liveSource}`}
          >
            <StealthText text={lastSyncedAt ? `${liveSource} · ${lastSyncedAt}` : liveSource} />
          </span>
          <button
            type="button"
            onClick={() =>
              setShowChart((v) => {
                const next = !v;
                if (next) void loadData(true);
                return next;
              })
            }
            className={`btn btn-xs h-5 min-h-0 px-1.5 text-[10px] rounded-sm ${
              showChart ? 'btn-primary' : 'btn-ghost opacity-70'
            }`}
          >
            {showChart ? 'Hide Chart' : 'Show Chart'}
          </button>
          <button
            type="button"
            onClick={() => void loadData(false)}
            disabled={refreshing}
            className="btn btn-ghost btn-xs h-5 min-h-0 gap-1 px-1.5 text-[10px] rounded-sm"
          >
            <UiIcon icon={RefreshCw} ascii="[~]" className={`h-3 w-3 ${refreshing ? 'animate-spin text-primary' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* Main Split: Left Pane (Trần/Sàn, Kê Mua/Kê Bán, Vol, Nước ngoài Mua/Bán) + Right Pane (Stealth Chart & Feeds) */}
      <StockIndicesBar indices={indices} />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Pane */}
        <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-r border-base-300 bg-base-200/40 p-2.5 gap-2.5">
          {activeQuote && orderBook ? (
            <>
              {/* Ticker Header */}
              <div className="flex items-center justify-between border-b border-base-300 pb-2">
                <div>
                  <div className="font-mono text-sm font-bold text-primary">
                    {activeQuote.symbol}{' '}
                    <span className="text-[10px] font-normal opacity-60">({activeQuote.exchange})</span>
                  </div>
                  <div className="text-[11px] opacity-75">{activeQuote.name}</div>
                </div>
                <div className={`text-right font-mono ${getVnPriceColor(activeQuote.price, activeQuote)}`}>
                  <div className="text-sm font-bold">{activeQuote.price.toFixed(2)}</div>
                  <div className="text-[10px]">
                    {activeQuote.change >= 0 ? '+' : ''}
                    {activeQuote.change.toFixed(2)} ({activeQuote.changePct >= 0 ? '+' : ''}
                    {activeQuote.changePct.toFixed(2)}%)
                  </div>
                </div>
              </div>

              {/* Trần / Tham chiếu / Sàn */}
              <div className="grid grid-cols-3 gap-1.5 rounded-sm border border-base-300 bg-base-100 p-2 text-center font-mono">
                <div>
                  <div className="text-[10px] opacity-60">Trần</div>
                  <div className="font-bold text-fuchsia-400">{activeQuote.ceilPrice.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[10px] opacity-60">TC</div>
                  <div className="font-bold text-warning">{activeQuote.refPrice.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[10px] opacity-60">Sàn</div>
                  <div className="font-bold text-cyan-400">{activeQuote.floorPrice.toFixed(2)}</div>
                </div>
              </div>

              {/* Kê Mua / Kê Bán (3-Level Order Book) */}
              <div className="rounded-sm border border-base-300 bg-base-100 overflow-hidden">
                <div className="grid grid-cols-2 border-b border-base-300 bg-base-200/70 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider">
                  <span className="text-success">Kê Mua</span>
                  <span className="text-right text-error">Kê Bán</span>
                </div>
                <div className="divide-y divide-base-300/40 font-mono text-[11px]">
                  {[0, 1, 2].map((idx) => {
                    const bid = orderBook.bids[idx];
                    const ask = orderBook.asks[idx];
                    return (
                      <div key={idx} className="grid grid-cols-4 px-2 py-1">
                        <span className="opacity-70">{(bid.vol / 1000).toFixed(1)}k</span>
                        <span className={`font-semibold ${getVnPriceColor(bid.price, activeQuote)}`}>
                          {bid.price.toFixed(2)}
                        </span>
                        <span className={`text-right font-semibold ${getVnPriceColor(ask.price, activeQuote)}`}>
                          {ask.price.toFixed(2)}
                        </span>
                        <span className="text-right opacity-70">{(ask.vol / 1000).toFixed(1)}k</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tổng Vol */}
              <div className="flex items-center justify-between rounded-sm border border-base-300 bg-base-100 px-2.5 py-1.5 font-mono">
                <span className="text-[11px] opacity-75">Tổng Vol (KL khớp)</span>
                <span className="font-bold">{activeQuote.volume.toLocaleString()}</span>
              </div>

              {/* Nước ngoài Mua / Nước ngoài Bán */}
              <div className="rounded-sm border border-base-300 bg-base-100 p-2 space-y-1.5 font-mono">
                <div className="text-[10px] font-sans font-semibold uppercase tracking-wider opacity-70">
                  Giao dịch Nước ngoài
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-sm bg-success/10 px-2 py-1">
                    <div className="flex items-center gap-1 text-[10px] text-success">
                      <UiIcon icon={ArrowUpRight} ascii="+" className="h-3 w-3" /> NN Mua
                    </div>
                    <div className="font-bold text-success">{activeQuote.foreignBuy.toLocaleString()}</div>
                  </div>
                  <div className="rounded-sm bg-error/10 px-2 py-1">
                    <div className="flex items-center gap-1 text-[10px] text-error">
                      <UiIcon icon={ArrowDownRight} ascii="-" className="h-3 w-3" /> NN Bán
                    </div>
                    <div className="font-bold text-error">{activeQuote.foreignSell.toLocaleString()}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-base-300/60 pt-1 text-[11px]">
                  <span className="font-sans opacity-70">Mua/Bán ròng</span>
                  <span className={`font-bold ${activeQuote.foreignNet >= 0 ? 'text-success' : 'text-error'}`}>
                    {activeQuote.foreignNet >= 0 ? '+' : ''}
                    {activeQuote.foreignNet.toLocaleString()}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="p-3 text-xs opacity-60">Chọn một mã trong Tracking để xem chi tiết.</div>
          )}
        </aside>

        {/* Right Pane: Price Alerts, Stealth Chart & Feeds */}
        <div
          className={`flex-1 min-h-0 flex flex-col p-3 gap-3 ${
            showChart ? 'overflow-y-auto' : 'overflow-hidden'
          }`}
        >
          <StockAlertsBar
            selectedSymbol={selectedSymbol}
            currentPrice={activeQuote?.price}
            quotes={quotes}
            onNotify={onNotify}
          />
          {showChart && (
            <div className="shrink-0">
              <StockChart
                symbol={selectedSymbol}
                candles={inspectData?.candles ?? []}
                timeframe={timeframe}
                onChangeTimeframe={setTimeframe}
                livePrice={inspectData?.isRealtime ? activeQuote?.price : undefined}
                isRealtime={(inspectData?.isRealtime ?? false) && livePolling}
                lastSyncedAt={lastSyncedAt}
              />
            </div>
          )}
          <CommunityFeed
            feeds={inspectData?.feeds ?? []}
            symbol={selectedSymbol}
            currentUser={currentUser}
            onOpenAuthModal={onOpenAuthModal}
            className={showChart ? 'shrink-0' : 'flex-1 min-h-0'}
          />
        </div>
      </div>
    </div>
  );
}
