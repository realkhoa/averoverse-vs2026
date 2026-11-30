import type { StockCandle, StockFeedItem, StockInspectResponse, StockMarketIndex, StockQuote } from '../shared/types';
import {
  DEFAULT_BOARD_SYMBOLS,
  parseVpsIndexItem,
  parseVpsStockItem,
  type VpsRawIndexItem,
  type VpsRawItem,
} from '../shared/vpsParser';
import {
  fetchCommunityFeedsLiveWithStatus,
  resetStockFeedCaches,
} from './stockFeeds';

/**
 * @file worker/stock.ts
 * @brief Cloudflare Worker stock market data provider for price board, OHLCV charts, and FireAnt/VOZ feeds.
 */

interface SeedTicker {
  symbol: string;
  exchange: 'HOSE' | 'HNX' | 'UPCOM';
  name: string;
  sector: string;
  refPrice: number;
  basePrice: number;
  volume: number;
  pe: number;
  pb: number;
  eps: number;
  roe: number;
  marketCapB: number;
  foreignNet: number;
  rsi14: number;
}

const SEED_TICKERS: SeedTicker[] = [
  { symbol: 'FPT', exchange: 'HOSE', name: 'FPT Corp', sector: 'Công nghệ & Bán lẻ', refPrice: 46.8, basePrice: 47.1, volume: 4_820_500, pe: 22.1, pb: 4.8, eps: 2018, roe: 27.2, marketCapB: 65_800, foreignNet: 412_000, rsi14: 58.4 },
  { symbol: 'MWG', exchange: 'HOSE', name: 'Mobile World', sector: 'Công nghệ & Bán lẻ', refPrice: 61.8, basePrice: 61.2, volume: 5_310_000, pe: 23.1, pb: 3.3, eps: 2649, roe: 15.3, marketCapB: 89_500, foreignNet: -140_000, rsi14: 47.5 },
  { symbol: 'DGW', exchange: 'HOSE', name: 'Digiworld', sector: 'Công nghệ & Bán lẻ', refPrice: 44.2, basePrice: 45.1, volume: 1_850_000, pe: 18.4, pb: 3.1, eps: 2450, roe: 16.8, marketCapB: 9_800, foreignNet: 42_000, rsi14: 58.9 },
  { symbol: 'VCB', exchange: 'HOSE', name: 'Vietcombank', sector: 'Ngân hàng', refPrice: 92.4, basePrice: 93.1, volume: 1_940_200, pe: 15.2, pb: 2.8, eps: 6125, roe: 20.1, marketCapB: 520_300, foreignNet: 125_000, rsi14: 56.8 },
  { symbol: 'TCB', exchange: 'HOSE', name: 'Techcombank', sector: 'Ngân hàng', refPrice: 23.85, basePrice: 24.15, volume: 11_200_000, pe: 8.1, pb: 1.2, eps: 2981, roe: 16.4, marketCapB: 170_200, foreignNet: 210_000, rsi14: 58.0 },
  { symbol: 'MBB', exchange: 'HOSE', name: 'MB Bank', sector: 'Ngân hàng', refPrice: 25.1, basePrice: 25.6, volume: 13_400_000, pe: 6.2, pb: 1.3, eps: 4129, roe: 22.1, marketCapB: 135_800, foreignNet: 540_000, rsi14: 65.5 },
  { symbol: 'STB', exchange: 'HOSE', name: 'Sacombank', sector: 'Ngân hàng', refPrice: 33.2, basePrice: 34.0, volume: 9_850_000, pe: 7.4, pb: 1.3, eps: 4594, roe: 18.7, marketCapB: 64_100, foreignNet: 185_000, rsi14: 67.3 },
  { symbol: 'HPG', exchange: 'HOSE', name: 'Hoa Phat Group', sector: 'Công nghiệp & Vật liệu', refPrice: 27.15, basePrice: 27.6, volume: 22_450_000, pe: 14.8, pb: 1.6, eps: 1865, roe: 11.4, marketCapB: 176_500, foreignNet: -380_000, rsi14: 59.4 },
  { symbol: 'ACV', exchange: 'UPCOM', name: 'Airports Corp VN', sector: 'Công nghiệp & Vật liệu', refPrice: 118.0, basePrice: 120.5, volume: 680_000, pe: 26.8, pb: 4.5, eps: 4496, roe: 18.2, marketCapB: 262_300, foreignNet: 32_000, rsi14: 61.7 },
  { symbol: 'HSG', exchange: 'HOSE', name: 'Hoa Sen Group', sector: 'Công nghiệp & Vật liệu', refPrice: 19.8, basePrice: 19.55, volume: 8_420_000, pe: 13.5, pb: 1.1, eps: 1448, roe: 8.6, marketCapB: 12_100, foreignNet: -54_000, rsi14: 46.2 },
  { symbol: 'SSI', exchange: 'HOSE', name: 'SSI Securities', sector: 'Chứng khoán', refPrice: 26.4, basePrice: 27.1, volume: 16_780_000, pe: 17.9, pb: 2.1, eps: 1514, roe: 12.6, marketCapB: 53_200, foreignNet: 290_000, rsi14: 62.1 },
  { symbol: 'VCI', exchange: 'HOSE', name: 'Vietcap', sector: 'Chứng khoán', refPrice: 35.5, basePrice: 36.2, volume: 5_100_000, pe: 19.2, pb: 2.3, eps: 1885, roe: 12.4, marketCapB: 25_900, foreignNet: 88_000, rsi14: 60.5 },
  { symbol: 'VND', exchange: 'HOSE', name: 'VNDirect', sector: 'Chứng khoán', refPrice: 14.5, basePrice: 14.25, volume: 14_900_000, pe: 12.4, pb: 1.1, eps: 1149, roe: 9.8, marketCapB: 21_700, foreignNet: -220_000, rsi14: 41.9 },
  { symbol: 'VNM', exchange: 'HOSE', name: 'Vinamilk', sector: 'Tiêu dùng & Năng lượng', refPrice: 66.0, basePrice: 65.7, volume: 2_610_000, pe: 15.6, pb: 4.1, eps: 4211, roe: 26.8, marketCapB: 137_300, foreignNet: -95_000, rsi14: 44.3 },
  { symbol: 'PVS', exchange: 'HNX', name: 'PTSC Services', sector: 'Tiêu dùng & Năng lượng', refPrice: 38.4, basePrice: 39.1, volume: 3_120_000, pe: 16.5, pb: 1.4, eps: 2369, roe: 9.1, marketCapB: 18_600, foreignNet: 64_000, rsi14: 60.2 },
];

/**
 * @brief Rounds a Vietnamese stock price to 2 decimal places.
 * @param val Raw floating point price.
 * @return Rounded price.
 */
function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * @brief Computes a deterministic pseudo-random jitter in [-1, 1] from a seed integer.
 * @param seed Integer seed.
 * @return Normalized float in [-1, 1].
 */
function pseudoJitter(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * @brief Builds a StockQuote with HOSE/HNX/UPCOM ceiling/floor bounds and time-seeded micro-ticks.
 * @param item Seed ticker definition.
 * @param tickBucket Time bucket integer for deterministic live movement.
 * @return Computed StockQuote.
 */
function buildQuote(item: SeedTicker, tickBucket: number): StockQuote {
  const band = item.exchange === 'HOSE' ? 0.07 : item.exchange === 'HNX' ? 0.1 : 0.15;
  const ceilPrice = round2(item.refPrice * (1 + band));
  const floorPrice = round2(item.refPrice * (1 - band));
  const jitter = pseudoJitter(tickBucket + item.symbol.charCodeAt(0) * 17) * (item.refPrice * 0.008);
  const rawPrice = Math.min(ceilPrice, Math.max(floorPrice, item.basePrice + jitter));
  const price = round2(rawPrice);
  const change = round2(price - item.refPrice);
  const changePct = round2((change / item.refPrice) * 100);

  return {
    symbol: item.symbol,
    exchange: item.exchange,
    name: item.name,
    sector: item.sector,
    refPrice: item.refPrice,
    ceilPrice,
    floorPrice,
    price,
    change,
    changePct,
    volume: item.volume + Math.abs(Math.round(jitter * 50_000)),
    bid1: round2(Math.max(floorPrice, price - 0.05)),
    ask1: round2(Math.min(ceilPrice, price + 0.05)),
    pe: item.pe,
    pb: item.pb,
    eps: item.eps,
    roe: item.roe,
    marketCapB: item.marketCapB,
    foreignBuy: Math.max(0, Math.round(item.volume * 0.14 + Math.max(0, item.foreignNet))),
    foreignSell: Math.max(0, Math.round(item.volume * 0.14 + Math.max(0, -item.foreignNet))),
    foreignNet: item.foreignNet,
    rsi14: item.rsi14,
  };
}

const UPSTREAM_TIMEOUT_MS = 2600;
const BOARD_CACHE_TTL_MS = 1200;
const CANDLES_SWING_CACHE_TTL_MS = 30_000;
const NEGATIVE_COOLDOWN_MS = 8000;

interface CacheEntry<T> {
  value: T;
  fetchedAtMs: number;
  isLive?: boolean;
}

let boardCache: CacheEntry<StockQuote[]> | null = null;
let inFlightBoard: Promise<StockQuote[]> | null = null;
let vpsCooldownUntilMs = 0;

const extraQuoteCache = new Map<string, CacheEntry<StockQuote>>();
const inFlightExtras = new Map<string, Promise<StockQuote[]>>();

const candlesCache = new Map<string, CacheEntry<StockCandle[]>>();
const inFlightCandles = new Map<string, Promise<StockCandle[]>>();
let entradeCooldownUntilMs = 0;

/**
 * @brief Clears Worker in-memory stock caches cleanly (primarily for deterministic unit testing).
 * @return void
 */
export function resetStockLiveCaches(): void {
  boardCache = null;
  inFlightBoard = null;
  vpsCooldownUntilMs = 0;
  extraQuoteCache.clear();
  inFlightExtras.clear();
  candlesCache.clear();
  inFlightCandles.clear();
  entradeCooldownUntilMs = 0;
  resetStockFeedCaches();
}

/**
 * @brief Fetches live quotes for custom ticker symbols outside DEFAULT_BOARD_SYMBOLS with short TTL cache and fresh bypass.
 * @param customSymbols Deduplicated uppercase custom ticker symbols.
 * @param forceFresh When true, bypasses isolate cache and cooldown to fetch live upstream immediately.
 * @return Promise resolving to StockQuote entries matching all requested custom symbols.
 */
async function fetchExtraQuotesLive(
  customSymbols: string[],
  forceFresh = false,
): Promise<StockQuote[]> {
  if (customSymbols.length === 0) return [];
  const now = Date.now();
  const cached: StockQuote[] = [];
  const missing: string[] = [];

  for (const sym of customSymbols) {
    const hit = extraQuoteCache.get(sym);
    if (!forceFresh && hit && now - hit.fetchedAtMs < BOARD_CACHE_TTL_MS) {
      cached.push(hit.value);
    } else {
      missing.push(sym);
    }
  }

  if (missing.length === 0) return cached;

  const flightKey = `${forceFresh ? 'f:' : ''}${missing.slice().sort().join(',')}`;
  let flight = inFlightExtras.get(flightKey);
  if (!flight) {
    flight = (async () => {
      if (!forceFresh && Date.now() < vpsCooldownUntilMs) {
        return missing.map((sym) => extraQuoteCache.get(sym)?.value ?? inspectStockSymbol(sym).quote);
      }
      const fetchedBySym = new Map<string, StockQuote>();
      try {
        const res = await fetch(
          `https://bgapidatafeed.vps.com.vn/getliststockdata/${missing.join(',')}`,
          {
            cf: { cacheTtl: 0 },
            headers: {
              'User-Agent': 'Mozilla/5.0',
              'Cache-Control': 'no-cache, no-store',
            },
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          },
        );
        if (res.ok) {
          const json = (await res.json()) as VpsRawItem[];
          if (Array.isArray(json)) {
            const ts = Date.now();
            for (const raw of json) {
              if (!raw.sym) continue;
              const quote = parseVpsStockItem(raw);
              extraQuoteCache.set(quote.symbol, { value: quote, fetchedAtMs: ts, isLive: true });
              fetchedBySym.set(quote.symbol, quote);
            }
            vpsCooldownUntilMs = 0;
          }
        }
      } catch {
        vpsCooldownUntilMs = Date.now() + NEGATIVE_COOLDOWN_MS;
      }

      return missing.map(
        (sym) => fetchedBySym.get(sym) ?? extraQuoteCache.get(sym)?.value ?? inspectStockSymbol(sym).quote,
      );
    })();
    inFlightExtras.set(flightKey, flight);
  }

  try {
    const resolved = await flight;
    return [...cached, ...resolved];
  } finally {
    inFlightExtras.delete(flightKey);
  }
}

/**
 * @brief Returns the full Vietnamese stock price board plus any requested extra watchlist symbols.
 * @param extraSymbols Optional list of custom watchlist symbols outside DEFAULT_BOARD_SYMBOLS.
 * @param forceFresh When true, bypasses short 1.2s coalescing cache & cooldown to hit live VPS directly.
 * @return Promise resolving to an array of StockQuote entries.
 */
export async function getStockBoardLive(
  extraSymbols: string[] = [],
  forceFresh = false,
): Promise<StockQuote[]> {
  const defaultSet = new Set(DEFAULT_BOARD_SYMBOLS);
  const customExtras = Array.from(
    new Set(
      extraSymbols
        .map((s) => s.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
        .filter((s) => s.length > 0 && !defaultSet.has(s)),
    ),
  );

  const now = Date.now();
  const baseBoardPromise: Promise<StockQuote[]> = (() => {
    if (!forceFresh && boardCache && now - boardCache.fetchedAtMs < BOARD_CACHE_TTL_MS) {
      return Promise.resolve(boardCache.value);
    }
    if (!forceFresh && now < vpsCooldownUntilMs) {
      return Promise.resolve(boardCache?.value ?? getStockBoard());
    }
    if (!forceFresh && inFlightBoard) {
      return inFlightBoard;
    }

    const request = (async () => {
      try {
        const res = await fetch(
          `https://bgapidatafeed.vps.com.vn/getliststockdata/${DEFAULT_BOARD_SYMBOLS.join(',')}`,
          {
            cf: { cacheTtl: 0 },
            headers: {
              'User-Agent': 'Mozilla/5.0',
              'Cache-Control': 'no-cache, no-store',
            },
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          },
        );
        if (res.ok) {
          const json = (await res.json()) as VpsRawItem[];
          if (Array.isArray(json) && json.length > 0) {
            const parsed = json.filter((item) => Boolean(item.sym)).map(parseVpsStockItem);
            boardCache = { value: parsed, fetchedAtMs: Date.now(), isLive: true };
            vpsCooldownUntilMs = 0;
            return parsed;
          }
        }
        vpsCooldownUntilMs = Date.now() + NEGATIVE_COOLDOWN_MS;
      } catch {
        vpsCooldownUntilMs = Date.now() + NEGATIVE_COOLDOWN_MS;
      }
      return boardCache?.value ?? getStockBoard();
    })();

    if (!forceFresh) {
      inFlightBoard = request.finally(() => {
        inFlightBoard = null;
      });
      return inFlightBoard;
    }
    return request;
  })();

  if (customExtras.length === 0) {
    return baseBoardPromise;
  }

  const [baseBoard, extraQuotes] = await Promise.all([
    baseBoardPromise,
    fetchExtraQuotesLive(customExtras, forceFresh),
  ]);

  const seen = new Set(baseBoard.map((q) => q.symbol));
  const merged = [...baseBoard];
  for (const q of extraQuotes) {
    if (!seen.has(q.symbol)) {
      seen.add(q.symbol);
      merged.push(q);
    }
  }
  return merged;
}

/** @brief Maps UI chart timeframe strings onto DNSE resolution, lookback window, bar count cap, and intraday flag. */
function resolveCandleTimeframe(timeframe: string): {
  resolution: string;
  days: number;
  maxBars: number;
  isIntraday: boolean;
  stepMinutes: number;
} {
  switch (timeframe) {
    case '1m':
      return { resolution: '1', days: 2, maxBars: 48, isIntraday: true, stepMinutes: 1 };
    case '5m':
      return { resolution: '5', days: 4, maxBars: 48, isIntraday: true, stepMinutes: 5 };
    case '15m':
      return { resolution: '15', days: 6, maxBars: 44, isIntraday: true, stepMinutes: 15 };
    case '30m':
      return { resolution: '30', days: 10, maxBars: 40, isIntraday: true, stepMinutes: 30 };
    case '1D':
      return { resolution: '15', days: 3, maxBars: 32, isIntraday: true, stepMinutes: 15 };
    case '1W':
      return { resolution: '1D', days: 14, maxBars: 20, isIntraday: false, stepMinutes: 1440 };
    case '3M':
      return { resolution: '1D', days: 90, maxBars: 45, isIntraday: false, stepMinutes: 1440 };
    default:
      return { resolution: '1D', days: 35, maxBars: 32, isIntraday: false, stepMinutes: 1440 };
  }
}

/**
 * @brief Fetches live OHLCV candles from DNSE Chart API supporting minute intervals (`1m`..`30m`) & Asia/Ho_Chi_Minh formatting.
 * @param quote Target StockQuote.
 * @param timeframe Requested chart timeframe (`1m` | `5m` | `15m` | `30m` | `1D` | `1W` | `1M` | `3M`).
 * @param forceFresh When true, bypasses isolate cache and cooldown.
 * @return Promise resolving to ordered StockCandle array.
 */
export async function fetchStockCandlesLive(
  quote: StockQuote,
  timeframe: string,
  forceFresh = false,
): Promise<StockCandle[]> {
  const cfg = resolveCandleTimeframe(timeframe);
  const cacheKey = `${quote.symbol}:${timeframe}`;
  const now = Date.now();
  const ttlMs = cfg.isIntraday ? 2000 : CANDLES_SWING_CACHE_TTL_MS;
  const cached = candlesCache.get(cacheKey);
  if (!forceFresh && cached && now - cached.fetchedAtMs < ttlMs) {
    return cached.value;
  }
  if (!forceFresh && now < entradeCooldownUntilMs) {
    return cached?.value ?? buildStockCandles(quote, timeframe);
  }
  const existingFlight = !forceFresh ? inFlightCandles.get(cacheKey) : undefined;
  if (existingFlight) {
    return existingFlight;
  }

  const nowSec = Math.floor(now / 1000);
  const fromSec = nowSec - cfg.days * 86400;

  const requestPromise = (async () => {
    try {
      const res = await fetch(
        `https://services.entrade.com.vn/chart-api/v2/ohlcs/stock?from=${fromSec}&to=${nowSec}&symbol=${encodeURIComponent(quote.symbol)}&resolution=${cfg.resolution}`,
        {
          cf: { cacheTtl: 0 },
          headers: {
            'User-Agent': 'Mozilla/5.0',
            'Cache-Control': 'no-cache, no-store',
          },
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          t?: number[];
          o?: number[];
          h?: number[];
          l?: number[];
          c?: number[];
          v?: number[];
        };
        if (Array.isArray(data.t) && data.t.length > 0) {
          const len = data.t.length;
          const start = Math.max(0, len - cfg.maxBars);
          const candles: StockCandle[] = [];
          for (let i = start; i < len; i += 1) {
            const dt = new Date((data.t[i] ?? nowSec) * 1000);
            const label = cfg.isIntraday
              ? dt.toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                  timeZone: 'Asia/Ho_Chi_Minh',
                })
              : dt.toLocaleDateString('en-US', {
                  month: 'numeric',
                  day: 'numeric',
                  timeZone: 'Asia/Ho_Chi_Minh',
                });
            candles.push({
              time: label,
              open: round2(data.o?.[i] ?? quote.price),
              high: round2(data.h?.[i] ?? quote.price),
              low: round2(data.l?.[i] ?? quote.price),
              close: round2(data.c?.[i] ?? quote.price),
              volume: Math.round(data.v?.[i] ?? 0),
            });
          }
          candlesCache.set(cacheKey, { value: candles, fetchedAtMs: Date.now(), isLive: true });
          entradeCooldownUntilMs = 0;
          return candles;
        }
      }
      entradeCooldownUntilMs = Date.now() + NEGATIVE_COOLDOWN_MS;
    } catch {
      entradeCooldownUntilMs = Date.now() + NEGATIVE_COOLDOWN_MS;
    }
    return cached?.value ?? buildStockCandles(quote, timeframe);
  })();

  if (!forceFresh) {
    inFlightCandles.set(cacheKey, requestPromise);
  }
  try {
    return await requestPromise;
  } finally {
    inFlightCandles.delete(cacheKey);
  }
}

/**
 * @brief Live variant of inspectStockSymbol fetching custom ticker quote, realtime minute/daily candles, and live feeds concurrently.
 * @param symbolRaw Requested ticker symbol.
 * @param timeframe Requested chart timeframe.
 * @param forceFresh When true, bypasses short caches for real-time refresh.
 * @return Promise resolving to StockInspectResponse with freshness metadata.
 */
export async function inspectStockSymbolLive(
  symbolRaw: string,
  timeframe = '1M',
  forceFresh = false,
): Promise<StockInspectResponse> {
  const symbol = (symbolRaw || 'FPT').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'FPT';
  const baseInspect = inspectStockSymbol(symbol, timeframe);
  const [board, rawCandles, liveFeedResult] = await Promise.all([
    getStockBoardLive([symbol], forceFresh),
    fetchStockCandlesLive(baseInspect.quote, timeframe, forceFresh),
    fetchCommunityFeedsLiveWithStatus(symbol, false),
  ]);
  const matched = board.find((q) => q.symbol === symbol);
  const isLiveQuote =
    (boardCache?.isLive && DEFAULT_BOARD_SYMBOLS.includes(symbol)) ||
    extraQuoteCache.get(symbol)?.isLive === true;
  const hasLiveCandles = candlesCache.get(`${symbol}:${timeframe}`)?.isLive === true;
  const rawQuote = matched ?? baseInspect.quote;
  const quote =
    !isLiveQuote && hasLiveCandles && rawCandles.length > 0
      ? {
          ...rawQuote,
          price: rawCandles[rawCandles.length - 1].close,
        }
      : rawQuote;
  const candles =
    rawCandles.length > 0 && isLiveQuote
      ? [
          ...rawCandles.slice(0, -1),
          {
            ...rawCandles[rawCandles.length - 1],
            close: quote.price,
            high: Math.max(rawCandles[rawCandles.length - 1].high, quote.price),
            low: Math.min(rawCandles[rawCandles.length - 1].low, quote.price),
          },
        ]
      : rawCandles;
  const feeds = liveFeedResult.upstreamReachable
    ? liveFeedResult.items
    : buildCommunityFeeds(quote);
  return {
    quote,
    candles,
    feeds,
    isRealtime: Boolean(matched && isLiveQuote),
    updatedAt: new Date().toISOString(),
    source: isLiveQuote ? 'VPS Worker Live' : hasLiveCandles ? 'DNSE Candles Live' : 'Seed Fallback',
  };
}

/**
 * @brief Returns the full Vietnamese stock price board with live micro-ticks.
 * @return Array of StockQuote entries.
 */
export function getStockBoard(): StockQuote[] {
  const bucket = Math.floor(Date.now() / 5000);
  return SEED_TICKERS.map((item) => buildQuote(item, bucket));
}

/**
 * @brief Generates deterministic OHLCV candlestick bars ending at the ticker's current price.
 * @param quote Current StockQuote.
 * @param timeframe Requested chart timeframe (`1m`..`3M`).
 * @return Ordered array of StockCandle bars.
 */
export function buildStockCandles(quote: StockQuote, timeframe: string): StockCandle[] {
  const cfg = resolveCandleTimeframe(timeframe);
  const count = cfg.maxBars;
  const candles: StockCandle[] = [];
  let cursor = quote.refPrice * (cfg.isIntraday ? 0.985 : 0.94);
  const stepTarget = (quote.price - cursor) / count;
  const nowMs = Date.now();

  for (let i = 0; i < count; i += 1) {
    const seed = quote.symbol.charCodeAt(0) * 31 + i * 7 + timeframe.length * 13;
    const wave = pseudoJitter(seed) * (quote.refPrice * (cfg.isIntraday ? 0.004 : 0.015));
    const open = round2(cursor);
    const close = i === count - 1 ? quote.price : round2(Math.max(quote.floorPrice, cursor + stepTarget + wave));
    const high = round2(Math.max(open, close) + Math.abs(pseudoJitter(seed + 1)) * (quote.refPrice * (cfg.isIntraday ? 0.003 : 0.01)));
    const low = round2(Math.min(open, close) - Math.abs(pseudoJitter(seed + 2)) * (quote.refPrice * (cfg.isIntraday ? 0.003 : 0.01)));
    const volume = Math.round((quote.volume / count) * (0.7 + Math.abs(pseudoJitter(seed + 3)) * 0.8));

    const label = cfg.isIntraday
      ? new Date(nowMs - (count - 1 - i) * cfg.stepMinutes * 60_000).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
          timeZone: 'Asia/Ho_Chi_Minh',
        })
      : `D${i + 1}`;

    candles.push({ time: label, open, high, low, close, volume });
    cursor = close;
  }
  return candles;
}

/**
 * @brief Builds curated FireAnt and VOZ community feed items for a specific ticker symbol.
 * @param quote Inspected StockQuote.
 * @return Array of StockFeedItem entries from both FireAnt and VOZ.
 */
export function buildCommunityFeeds(quote: StockQuote): StockFeedItem[] {
  const sym = quote.symbol;
  const now = Date.now();
  const trendWord = quote.change >= 0 ? 'breakout' : 'retest';

  return [
    {
      id: `fa-${sym}-1`,
      source: 'fireant',
      symbol: sym,
      author: 'FireAnt Research',
      title: `[${sym}] Khối ngoại ${quote.foreignNet >= 0 ? 'mua ròng' : 'bán ròng'} ${Math.abs(Math.round(quote.foreignNet / 1000))}k cp phiên hôm nay`,
      summary: `${quote.name} đang giao dịch quanh ${quote.price.toFixed(2)} (${quote.changePct >= 0 ? '+' : ''}${quote.changePct}%), P/E ${quote.pe}x, RSI(14) ở mức ${quote.rsi14}.`,
      sentiment: quote.change >= 0 ? 'bullish' : 'bearish',
      replies: 24,
      likes: 86,
      publishedAt: new Date(now - 12 * 60_000).toISOString(),
    },
    {
      id: `fa-${sym}-2`,
      source: 'fireant',
      symbol: sym,
      author: 'SmartMoney_VN',
      title: `Phân tích kỹ thuật ${sym}: Dòng tiền lớn nhập cuộc vùng ${quote.refPrice.toFixed(2)}`,
      summary: `Thanh khoản đạt ${(quote.volume / 1_000_000).toFixed(2)}M cổ phiếu, chú ý vùng kháng cự trần ${quote.ceilPrice.toFixed(2)}.`,
      sentiment: 'bullish',
      replies: 15,
      likes: 53,
      publishedAt: new Date(now - 45 * 60_000).toISOString(),
    },
    {
      id: `voz-${sym}-1`,
      source: 'voz',
      symbol: sym,
      author: 'vozer_f33_pro',
      title: `[f33] Có ai đang ôm ${sym} giá ${quote.refPrice.toFixed(2)} không, nay ${trendWord} đẹp quá`,
      summary: `Thấy lệnh chủ động vào ${sym} khá đều, anh em cầm trung hạn hay lướt T+ vậy?`,
      sentiment: quote.change >= 0 ? 'bullish' : 'neutral',
      replies: 68,
      likes: 112,
      publishedAt: new Date(now - 18 * 60_000).toISOString(),
    },
    {
      id: `voz-${sym}-2`,
      source: 'voz',
      symbol: sym,
      author: 'chim_lon_chua',
      title: `[f33] ${sym} RSI ${quote.rsi14} rồi cẩn thận bulltrap cuối phiên nhé các fen`,
      summary: `P/B hiện tại ${quote.pb}x, ai có lãi nhớ chốt bớt từng phần bảo toàn NAV.`,
      sentiment: 'bearish',
      replies: 41,
      likes: 39,
      publishedAt: new Date(now - 64 * 60_000).toISOString(),
    },
  ];
}

/**
 * @brief Inspects any ticker symbol (known or custom) and returns quote, candles, and FireAnt/VOZ feeds.
 * @param symbolRaw Requested ticker symbol.
 * @param timeframe Requested chart timeframe.
 * @return StockInspectResponse payload.
 */
export function inspectStockSymbol(symbolRaw: string, timeframe = '1M'): StockInspectResponse {
  const symbol = (symbolRaw || 'FPT').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'FPT';
  const bucket = Math.floor(Date.now() / 5000);
  const known = SEED_TICKERS.find((t) => t.symbol === symbol);

  const seed: SeedTicker = known ?? {
    symbol,
    exchange: 'HOSE',
    name: `${symbol} Corp`,
    sector: 'Khác',
    refPrice: 25.0,
    basePrice: 25.45,
    volume: 1_500_000,
    pe: 14.2,
    pb: 1.8,
    eps: 1790,
    roe: 14.5,
    marketCapB: 15_400,
    foreignNet: 45_000,
    rsi14: 54.0,
  };

  const quote = buildQuote(seed, bucket);
  const candles = buildStockCandles(quote, timeframe);
  const feeds = buildCommunityFeeds(quote);

  return { quote, candles, feeds };
}

let indicesCache: CacheEntry<StockMarketIndex[]> | null = null;
let inFlightIndices: Promise<StockMarketIndex[]> | null = null;

/**
 * @brief Returns deterministic offline fallback index snapshots when VPS upstream is unavailable.
 * @return Static VN-Index, VN30, and HNX-Index baseline snapshots.
 */
export function getFallbackMarketIndices(): StockMarketIndex[] {
  return [
    {
      code: 'VNINDEX',
      name: 'VN-Index',
      value: 1643.02,
      refValue: 1653.9,
      change: -10.88,
      changePct: -0.66,
      volumeM: 285.6,
      valueB: 5973,
      advances: 137,
      declines: 169,
      unchanged: 53,
      time: '--:--',
    },
    {
      code: 'VN30',
      name: 'VN30',
      value: 1753.48,
      refValue: 1753.53,
      change: -0.05,
      changePct: 0,
      volumeM: 118.6,
      valueB: 3515,
      advances: 13,
      declines: 16,
      unchanged: 1,
      time: '--:--',
    },
    {
      code: 'HNX',
      name: 'HNX-Index',
      value: 225.65,
      refValue: 228.11,
      change: -2.46,
      changePct: -1.08,
      volumeM: 17.6,
      valueB: 272,
      advances: 41,
      declines: 67,
      unchanged: 46,
      time: '--:--',
    },
  ];
}

/**
 * @brief Fetches live VN-Index, VN30, and HNX-Index snapshots from VPS `/getlistindexdetail/10,11,02`.
 * @param forceFresh Bypasses short 1.2s coalescing cache when true.
 * @return Promise resolving to ordered StockMarketIndex array.
 */
export async function getStockIndicesLive(forceFresh = false): Promise<StockMarketIndex[]> {
  const now = Date.now();
  if (!forceFresh && indicesCache && now - indicesCache.fetchedAtMs < BOARD_CACHE_TTL_MS) {
    return indicesCache.value;
  }
  if (!forceFresh && now < vpsCooldownUntilMs) {
    return indicesCache?.value ?? getFallbackMarketIndices();
  }
  if (!forceFresh && inFlightIndices) {
    return inFlightIndices;
  }

  const req = (async () => {
    try {
      const res = await fetch('https://bgapidatafeed.vps.com.vn/getlistindexdetail/10,11,02', {
        cf: { cacheTtl: 0 },
        headers: {
          'User-Agent': 'Mozilla/5.0',
          'Cache-Control': 'no-cache, no-store',
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (res.ok) {
        const json = (await res.json()) as VpsRawIndexItem[];
        if (Array.isArray(json)) {
          const parsed = json
            .map(parseVpsIndexItem)
            .filter((idx): idx is StockMarketIndex => idx !== null);
          if (parsed.length > 0) {
            indicesCache = { value: parsed, fetchedAtMs: Date.now(), isLive: true };
            return parsed;
          }
        }
      }
    } catch {
      // Fallback safely below
    }
    return indicesCache?.value ?? getFallbackMarketIndices();
  })();

  if (!forceFresh) {
    inFlightIndices = req.finally(() => {
      inFlightIndices = null;
    });
    return inFlightIndices;
  }
  return req;
}
