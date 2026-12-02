import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Search, TrendingUp, Star, X, LayoutGrid, Table2, Plus } from 'lucide-react';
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
import { PriceBoard, getVnPriceColor } from './PriceBoard';
import { StockChart } from './StockChart';
import { CommunityFeed } from './CommunityFeed';
import { SectorTreemap } from './SectorTreemap';
import { PaperTradePanel, StockAlertsBar, StockIndicesBar } from './StockExtras';
import { useStockCollections } from './useStockCollections';
import { WatchlistCollectionsBar } from './WatchlistCollectionsBar';
import { getQueryParam, setQueryParams } from '../utils/urlState';

/**
 * @file src/stock/StockWorkspace.tsx
 * @brief Visual Studio 2026-native Vietnamese Stock Market workspace (Board, Chart, Live News, Community, Paper Trade, Alerts, Treemap).
 */

export interface StockWorkspaceProps {
  /** Initial sub-view ('overview' | 'treemap' | 'chart' | 'feed'). */
  initialView?: 'overview' | 'treemap' | 'chart' | 'feed';
  /** Signed-in user record if logged in (used for Paper Trading, Watchlist Collections, & Community Discussion). */
  currentUser?: AuthUser | null;
  /** Callback to open Auth modal when guest interacts with authenticated panels. */
  onOpenAuthModal?: () => void;
  /** Optional notification dispatcher emitting IDE notifications for price alerts or trades. */
  onNotify?: (notif: Omit<IdeNotification, 'id' | 'read'>) => void;
}

/**
 * @brief Renders the full Stock Market workspace inside AveroVerse.Web.
 * @param props Component properties.
 * @return StockWorkspace JSX element.
 */
export function StockWorkspace({
  initialView = 'overview',
  currentUser,
  onOpenAuthModal,
  onNotify,
}: StockWorkspaceProps) {
  const [subView, setSubView] = useState<'overview' | 'treemap' | 'chart' | 'feed'>(() => {
    if (initialView !== 'overview') return initialView;
    const val = getQueryParam('sview');
    return val === 'overview' || val === 'treemap' || val === 'chart' || val === 'feed'
      ? val
      : initialView;
  });
  const [quotes, setQuotes] = useState<StockQuote[]>(() => {
    try {
      const cached = localStorage.getItem('averoverse_stock_board_cache');
      return cached ? (JSON.parse(cached) as StockQuote[]) : [];
    } catch {
      return [];
    }
  });
  const [indices, setIndices] = useState<StockMarketIndex[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState(
    () => (getQueryParam('symbol') || 'FPT').toUpperCase(),
  );
  const [searchInput, setSearchInput] = useState('');
  const [timeframe, setTimeframe] = useState<StockTimeframe>(() => {
    const val = getQueryParam('tf');
    return isValidStockTimeframe(val) ? val : '1M';
  });
  const prevInitialViewRef = useRef(initialView);
  const [inspectData, setInspectData] = useState<StockInspectResponse | null>(null);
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
    toggleSymbol,
  } = useStockCollections(currentUser);
  const [newWatchlistTicker, setNewWatchlistTicker] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [livePolling, setLivePolling] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [liveSource, setLiveSource] = useState<string>('Syncing...');

  /**
   * @brief Loads fresh realtime quotes for all watchlist + searched tickers alongside inspected candles.
   * @param silent Suppresses spinner indicator during background interval refreshes.
   */
  const loadBoardAndInspect = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const extraSymbols = Array.from(new Set([...watchlist, selectedSymbol]));
        const [boardRes, detailRes] = await Promise.all([
          fetchStockBoard(extraSymbols, true),
          inspectStock(selectedSymbol, timeframe, true, true),
        ]);
        const matchedQuote = boardRes.quotes.find((q) => q.symbol === detailRes.quote.symbol);
        const mergedDetail = matchedQuote
          ? { ...detailRes, quote: matchedQuote, isRealtime: boardRes.isRealtime || detailRes.isRealtime }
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
    if (prevInitialViewRef.current !== initialView) {
      prevInitialViewRef.current = initialView;
      setSubView(initialView);
    }
  }, [initialView]);

  /**
   * @brief Syncs Stock sub-view, selected ticker symbol, and chart timeframe to URL query parameters.
   */
  useEffect(() => {
    setQueryParams({
      sview: subView,
      symbol: selectedSymbol,
      tf: timeframe,
    });
  }, [subView, selectedSymbol, timeframe]);

  useEffect(() => {
    void loadBoardAndInspect(false);
  }, [loadBoardAndInspect]);

  /**
   * @brief Polls fresh realtime stock data every 3s when tab is visible and pauses automatically in background tabs.
   */
  useEffect(() => {
    if (!livePolling) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadBoardAndInspect(true);
    }, 3_000);
    const onVisibilityChange = () => {
      if (!document.hidden) {
        void loadBoardAndInspect(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [livePolling, loadBoardAndInspect]);

  /**
   * @brief Toggles a ticker in the active Watchlist collection.
   * @param symbol Ticker symbol to pin or unpin.
   */
  const toggleWatchlist = (symbol: string) => {
    toggleSymbol(symbol);
  };

  /**
   * @brief Adds a new ticker directly to the active Watchlist collection.
   */
  const handleAddWatchlistTicker = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = addSymbol(newWatchlistTicker);
    if (!sym) return;
    setSelectedSymbol(sym);
    setNewWatchlistTicker('');
  };

  /**
   * @brief Switches the active collection and focuses its first ticker if current ticker is absent.
   */
  const handleSelectCollection = (id: string) => {
    selectCollection(id);
    const targetCol = collections.find((c) => c.id === id);
    if (targetCol && targetCol.symbols.length > 0 && !targetCol.symbols.includes(selectedSymbol)) {
      setSelectedSymbol(targetCol.symbols[0]);
    }
  };

  /**
   * @brief Handles inspecting any custom ticker typed into the Soi mã search box.
   * @param e Form submit event.
   */
  const handleInspectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = searchInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!sym) return;
    setSelectedSymbol(sym);
    setSearchInput('');
  };

  const inspectedQuote = inspectData?.quote;

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-base-100 p-3 gap-3 text-xs">
      {/* Top Bar: Soi mã cụ thể + Fixed Watchlist Tracking */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-base-300 bg-base-200/70 px-2.5 py-1.5 rounded-sm">
        <div className="flex items-center gap-2">
          <UiIcon icon={TrendingUp} ascii="[STK]" className="h-4 w-4 text-primary" />
          <span className="font-semibold">AveroVerse Stock</span>
          <form onSubmit={handleInspectSubmit} className="flex items-center gap-1 ml-1">
            <label className="input input-xs h-6 w-36 items-center gap-1 rounded-sm border-base-300 bg-base-100">
              <UiIcon icon={Search} ascii="[?]" className="h-3 w-3 opacity-60" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Soi mã (vd: FPT)..."
                className="grow text-[11px] uppercase"
              />
            </label>
            <button type="submit" className="btn btn-primary btn-xs h-6 min-h-0 px-2 rounded-sm text-[10px]">
              Soi mã
            </button>
          </form>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="join">
            <button
              type="button"
              onClick={() => setSubView('overview')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2 text-[10px] ${
                subView === 'overview' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={Table2} ascii="[TBL]" className="h-3 w-3" />
              <span>Bảng giá</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('chart')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2 text-[10px] ${
                subView === 'chart' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={TrendingUp} ascii="[CHT]" className="h-3 w-3" />
              <span>Chart</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('feed')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2 text-[10px] ${
                subView === 'feed' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <span>Tin tức Live</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('treemap')}
              className={`btn btn-xs h-6 min-h-0 join-item gap-1 px-2 text-[10px] ${
                subView === 'treemap' ? 'btn-primary' : 'btn-ghost'
              }`}
            >
              <UiIcon icon={LayoutGrid} ascii="[SEC]" className="h-3 w-3" />
              <span>Ô vuông Ngành</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setLivePolling((v) => !v)}
            className={`btn btn-xs h-6 min-h-0 gap-1 rounded-sm px-2 text-[10px] ${
              livePolling ? 'btn-success btn-outline' : 'btn-ghost opacity-70'
            }`}
            title="Toggle 3s fresh realtime polling"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${livePolling ? 'bg-success animate-pulse' : 'bg-base-content/40'}`} />
            <span>{livePolling ? 'LIVE 3s' : 'PAUSED'}</span>
          </button>
          <span
            className={`hidden sm:inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] ${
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
            onClick={() => void loadBoardAndInspect(false)}
            className="btn btn-ghost btn-xs h-6 min-h-0 gap-1 rounded-sm px-2 text-[11px]"
            disabled={refreshing}
          >
            <UiIcon icon={RefreshCw} ascii="[~]" className={`h-3 w-3 ${refreshing ? 'animate-spin text-primary' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Live VN-Index / VN30 / HNX-Index Strip */}
      <StockIndicesBar indices={indices} />

      {/* Watchlist Collections ("Bộ sưu tập") + Fixed Watchlist / Tracking Bar */}
      <div className="rounded-sm border border-base-300 bg-base-200/40 overflow-hidden">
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
        <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider opacity-75 mr-1">
            <UiIcon icon={Star} ascii="[*]" className="h-3 w-3 fill-warning text-warning" />
            Tracking:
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
                    : 'border-base-300 bg-base-100 hover:bg-base-200'
                }`}
              >
                <span>{sym}</span>
                {q && (
                  <span className={color}>
                    {q.price.toFixed(2)} ({q.changePct >= 0 ? '+' : ''}
                    {q.changePct.toFixed(1)}%)
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleWatchlist(sym);
                  }}
                  className="opacity-0 group-hover:opacity-70 hover:!opacity-100"
                  title={`Unpin ${sym}`}
                >
                  <UiIcon icon={X} ascii="[x]" className="h-2.5 w-2.5" />
                </button>
              </div>
            );
          })}
          <form onSubmit={handleAddWatchlistTicker} className="flex items-center gap-1 ml-1">
            <input
              type="text"
              value={newWatchlistTicker}
              onChange={(e) => setNewWatchlistTicker(e.target.value)}
              placeholder="+ Mã"
              className="input input-xs h-5 w-16 rounded-sm border-base-300 bg-base-100 text-[10px] uppercase"
            />
            <button type="submit" className="btn btn-ghost btn-xs h-5 w-5 p-0 rounded-sm" title="Thêm mã vào bộ sưu tập">
              <UiIcon icon={Plus} ascii="[+]" className="h-3 w-3" />
            </button>
          </form>
        </div>
      </div>

      {/* Inspected Ticker Technical & Fundamental Strip (Ở trên) */}
      {inspectedQuote && (
        <div className="rounded-sm border border-base-300 bg-base-200/35 p-2 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider opacity-70">
            <span><StealthText text={`Thông số kỹ thuật & Cơ bản · ${inspectedQuote.name}`} /></span>
            <span className="font-mono">
              Biên độ: {inspectedQuote.floorPrice.toFixed(2)} – {inspectedQuote.ceilPrice.toFixed(2)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-1.5 font-mono text-[11px]">
            <div>
              <div className="text-[10px] opacity-60">Mã / Sàn</div>
              <div className="font-bold text-primary">
                {inspectedQuote.symbol} ({inspectedQuote.exchange})
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-60">Giá khớp</div>
              <div className={`font-bold ${getVnPriceColor(inspectedQuote.price, inspectedQuote)}`}>
                {inspectedQuote.price.toFixed(2)} ({inspectedQuote.changePct >= 0 ? '+' : ''}
                {inspectedQuote.changePct}%)
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-60">RSI(14)</div>
              <div
                className={
                  inspectedQuote.rsi14 >= 70
                    ? 'text-error font-semibold'
                    : inspectedQuote.rsi14 <= 30
                      ? 'text-success font-semibold'
                      : 'text-info font-semibold'
                }
              >
                {inspectedQuote.rsi14} ({inspectedQuote.rsi14 >= 70 ? 'Quá mua' : inspectedQuote.rsi14 <= 30 ? 'Quá bán' : 'Trung tính'})
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-60">Tín hiệu MA</div>
              <div className={inspectedQuote.price >= inspectedQuote.refPrice ? 'text-success font-semibold' : 'text-error font-semibold'}>
                {inspectedQuote.price >= inspectedQuote.refPrice ? 'Tăng (Bullish)' : 'Giảm (Bearish)'}
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-60">Khối ngoại</div>
              <div className={inspectedQuote.foreignNet >= 0 ? 'text-success' : 'text-error'}>
                {inspectedQuote.foreignNet >= 0 ? '+' : ''}
                {(inspectedQuote.foreignNet / 1000).toFixed(0)}k
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-60"><StealthText text="P/E · P/B" /></div>
              <div>
                <StealthText text={`${inspectedQuote.pe}x · ${inspectedQuote.pb}x`} />
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-60"><StealthText text="EPS · ROE" /></div>
              <div>
                <StealthText text={`${inspectedQuote.eps.toLocaleString()} · ${inspectedQuote.roe}%`} />
              </div>
            </div>
            <div>
              <div className="text-[10px] opacity-60">Vốn hóa</div>
              <div>{inspectedQuote.marketCapB.toLocaleString()} tỷ</div>
            </div>
          </div>
        </div>
      )}

      <StockAlertsBar
        selectedSymbol={selectedSymbol}
        currentPrice={inspectedQuote?.price}
        quotes={quotes}
        onNotify={onNotify}
      />

      {subView === 'treemap' ? (
        <SectorTreemap
          quotes={quotes}
          selectedSymbol={selectedSymbol}
          onSelectSymbol={(sym) => {
            setSelectedSymbol(sym);
            setSubView('overview');
          }}
        />
      ) : subView === 'chart' ? (
        <StockChart
          symbol={selectedSymbol}
          candles={inspectData?.candles ?? []}
          timeframe={timeframe}
          onChangeTimeframe={setTimeframe}
          livePrice={inspectData?.isRealtime ? inspectedQuote?.price : undefined}
          isRealtime={(inspectData?.isRealtime ?? false) && livePolling}
          lastSyncedAt={lastSyncedAt}
        />
      ) : subView === 'feed' ? (
        <CommunityFeed
          feeds={inspectData?.feeds ?? []}
          symbol={selectedSymbol}
          currentUser={currentUser}
          onOpenAuthModal={onOpenAuthModal}
          className="flex-1 min-h-0"
        />
      ) : (
        <>
          <PaperTradePanel
            currentUser={currentUser}
            onOpenAuthModal={onOpenAuthModal}
            selectedSymbol={selectedSymbol}
            quotes={quotes}
            inspectedQuote={inspectedQuote}
            onNotify={onNotify}
          />

          {/* Bảng giá ở trên */}
          <PriceBoard
            quotes={quotes}
            selectedSymbol={selectedSymbol}
            watchlist={watchlist}
            onSelectSymbol={setSelectedSymbol}
            onToggleWatchlist={toggleWatchlist}
          />

          {/* Live News & Community Discussion */}
          <CommunityFeed
            feeds={inspectData?.feeds ?? []}
            symbol={selectedSymbol}
            currentUser={currentUser}
            onOpenAuthModal={onOpenAuthModal}
          />
        </>
      )}
    </div>
  );
}
