/**
 * @file worker/stockFeeds.ts
 * @brief Live Vietnamese stock news & community feed aggregator (Simplize JSON + Vietstock, CafeF, VnEconomy RSS).
 * @details Fetches zero-auth open market feeds concurrently in Cloudflare Workers with isolate caching and singleflight deduplication.
 */

import type { StockFeedItem } from '../shared/types';

const FEED_TIMEOUT_MS = 1800;
const FEED_CACHE_TTL_MS = 15_000;

interface FeedCacheEntry {
  readonly items: StockFeedItem[];
  readonly fetchedAtMs: number;
}

const simplizeCache = new Map<string, FeedCacheEntry>();
const rssFeedCache = new Map<string, FeedCacheEntry>();
const inFlightRequests = new Map<string, Promise<StockFeedItem[]>>();

interface RssSourceConfig {
  readonly source: 'vietstock' | 'cafef' | 'vneconomy';
  readonly url: string;
  readonly defaultAuthor: string;
}

const RSS_SOURCES: readonly RssSourceConfig[] = [
  {
    source: 'vietstock',
    url: 'https://vietstock.vn/830/chung-khoan/co-phieu.rss',
    defaultAuthor: 'Vietstock Cổ phiếu',
  },
  {
    source: 'vietstock',
    url: 'https://vietstock.vn/739/chung-khoan/co-phieu.rss',
    defaultAuthor: 'Vietstock Nội bộ',
  },
  {
    source: 'cafef',
    url: 'https://cafef.vn/thi-truong-chung-khoan.rss',
    defaultAuthor: 'CafeF Chứng khoán',
  },
  {
    source: 'vneconomy',
    url: 'https://vneconomy.vn/chung-khoan.rss',
    defaultAuthor: 'VnEconomy',
  },
];

interface SimplizeRawArticle {
  readonly id?: string;
  readonly slug?: string;
  readonly tickers?: string[];
  readonly title?: string;
  readonly description?: string;
  readonly aiContent?: string;
  readonly sourceNameDisplay?: string;
  readonly sourceName?: string;
  readonly author?: string;
  readonly createdDateTimeAgo?: string;
  readonly ts?: number;
}

/**
 * @brief Clears in-memory feed caches for deterministic unit tests.
 * @return void
 */
export function resetStockFeedCaches(): void {
  simplizeCache.clear();
  rssFeedCache.clear();
  inFlightRequests.clear();
}

/**
 * @brief Strips CDATA markers, HTML tags, and decodes common XML/HTML entities into readable plain text.
 * @param raw Raw XML tag text.
 * @return Cleaned single-spaced text string.
 */
export function cleanRssText(raw: string): string {
  const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const decodedFirst = withoutCdata
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
  const stripped = decodedFirst.replace(/<[^>]*>/g, ' ');
  return stripped.replace(/\s+/g, ' ').trim();
}

/**
 * @brief Parses RSS `<pubDate>` strings (including 2-digit years such as `30 Nov 26`) into ISO-8601 UTC strings.
 * @param pubDateRaw Raw RFC-822 / RFC-2822 pubDate string.
 * @return Valid ISO-8601 timestamp string.
 */
export function parseRssPubDate(pubDateRaw: string): string {
  const normalized = pubDateRaw
    .trim()
    .replace(/\b(\d{1,2}\s+[A-Za-z]{3})\s+(\d{2})\s+(\d{2}:\d{2})/, '$1 20$2 $3');
  const parsedMs = Date.parse(normalized);
  if (Number.isFinite(parsedMs) && parsedMs > 1_500_000_000_000) {
    return new Date(parsedMs).toISOString();
  }
  return new Date().toISOString();
}

/**
 * @brief Classifies Vietnamese financial headline/summary text into bullish, bearish, or neutral sentiment.
 * @param text Headline and summary text.
 * @return Classified sentiment tag.
 */
export function classifyFeedSentiment(text: string): 'bullish' | 'bearish' | 'neutral' {
  const lower = text.toLowerCase();
  const bullHits = [
    'tăng',
    'bứt phá',
    'hút tiền',
    'mua ròng',
    'khởi sắc',
    'lợi nhuận',
    'vượt đỉnh',
    'kỷ lục',
    'tích cực',
    'sắc xanh',
    'bổ sung',
    'breakout',
    'lãi lớn',
  ].filter((kw) => lower.includes(kw)).length;

  const bearHits = [
    'giảm',
    'đỏ',
    'bán ròng',
    'áp lực',
    'rủi ro',
    'sụt',
    'lỗ',
    'thủng',
    'kém',
    'bán tháo',
    'cảnh báo',
    'lao dốc',
    'đánh mất sắc xanh',
  ].filter((kw) => lower.includes(kw)).length;

  if (bullHits > bearHits) return 'bullish';
  if (bearHits > bullHits) return 'bearish';
  return 'neutral';
}

/**
 * @brief Extracts structured {@link StockFeedItem} records from a Vietnamese stock RSS 2.0 XML payload.
 * @param xml Raw RSS XML document string.
 * @param source Feed platform identifier.
 * @param defaultAuthor Fallback author label when `<author>` is omitted.
 * @param fallbackSymbol Ticker symbol currently being inspected.
 * @param limit Maximum items parsed from the feed.
 * @return Parsed array of StockFeedItem records.
 */
export function parseRssFeedItems(
  xml: string,
  source: 'vietstock' | 'cafef' | 'vneconomy',
  defaultAuthor: string,
  fallbackSymbol: string,
  limit = 10,
): StockFeedItem[] {
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  const items: StockFeedItem[] = [];

  for (let idx = 0; idx < itemMatches.length && items.length < limit; idx += 1) {
    const block = itemMatches[idx] ?? '';
    const title = cleanRssText(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    if (!title) continue;

    const rawLink = cleanRssText(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const rawDesc = cleanRssText(block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '');
    const rawAuthor = cleanRssText(block.match(/<author>([\s\S]*?)<\/author>/i)?.[1] ?? '');
    const rawPubDate = cleanRssText(block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] ?? '');
    const publishedAt = rawPubDate ? parseRssPubDate(rawPubDate) : new Date().toISOString();

    const tickerHit = title.match(/\b([A-Z]{3})\b/);
    const detectedSym = tickerHit ? tickerHit[1] : fallbackSymbol;
    const summary =
      rawDesc.length > 220 ? `${rawDesc.slice(0, 217).trim()}...` : rawDesc || title;

    items.push({
      id: `${source}-${idx}-${publishedAt}`,
      source,
      symbol: detectedSym,
      author: rawAuthor || defaultAuthor,
      title,
      summary,
      sentiment: classifyFeedSentiment(`${title} ${summary}`),
      replies: 0,
      likes: 0,
      publishedAt,
      url: rawLink || undefined,
    });
  }

  return items;
}

/**
 * @brief Parses Simplize company/ticker JSON news items into {@link StockFeedItem} entries.
 * @param jsonPayload Parsed Simplize API JSON body.
 * @param symbol Target ticker symbol.
 * @return Normalized array of Simplize feed items.
 */
export function parseSimplizeNewsItems(
  jsonPayload: { data?: SimplizeRawArticle[] },
  symbol: string,
): StockFeedItem[] {
  const rows = Array.isArray(jsonPayload?.data) ? jsonPayload.data : [];
  return rows
    .filter((item) => Boolean(item.title))
    .map((item, idx) => {
      const title = cleanRssText(item.title ?? '');
      const rawSummary = cleanRssText(item.aiContent || item.description || title);
      const summary =
        rawSummary.length > 240 ? `${rawSummary.slice(0, 237).trim()}...` : rawSummary;
      const ts = typeof item.ts === 'number' && item.ts > 0 ? item.ts : Date.now() - idx * 60_000;
      const authorParts = [item.sourceNameDisplay || item.sourceName, item.author].filter(Boolean);
      const url = item.slug ? `https://simplize.vn/tin-tuc/${item.slug}` : undefined;

      return {
        id: `simplize-${item.id ?? `${symbol}-${idx}`}`,
        source: 'simplize' as const,
        symbol,
        author: authorParts.join(' · ') || 'Simplize News',
        title,
        summary,
        sentiment: classifyFeedSentiment(`${title} ${summary}`),
        replies: 0,
        likes: 0,
        publishedAt: new Date(ts).toISOString(),
        url,
        timeAgo: item.createdDateTimeAgo || undefined,
      };
    });
}

/**
 * @brief Fetches symbol-specific real news from Simplize with 15s cache and singleflight deduplication.
 * @param symbol Normalized uppercase ticker symbol.
 * @param forceFresh When true, bypasses cache TTL.
 * @return Promise resolving to Simplize StockFeedItem entries (empty on failure).
 */
async function fetchSimplizeLive(symbol: string, forceFresh: boolean): Promise<StockFeedItem[]> {
  const now = Date.now();
  const hit = simplizeCache.get(symbol);
  if (!forceFresh && hit && now - hit.fetchedAtMs < FEED_CACHE_TTL_MS) {
    return hit.items;
  }

  const key = `simplize:${symbol}`;
  const inFlight = !forceFresh ? inFlightRequests.get(key) : undefined;
  if (inFlight) return inFlight;

  const task = (async () => {
    try {
      const res = await fetch(
        `https://api.simplize.vn/api/company/news-event/list-news?ticker=${encodeURIComponent(symbol)}&page=0&size=8`,
        {
          cf: { cacheTtl: 0 },
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Accept: 'application/json',
            'Cache-Control': 'no-cache, no-store',
          },
          signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as { data?: SimplizeRawArticle[] };
        const items = parseSimplizeNewsItems(json, symbol);
        if (items.length > 0) {
          simplizeCache.set(symbol, { items, fetchedAtMs: Date.now() });
          return items;
        }
      }
    } catch {
      // Return stale cache if available, else empty so other feeds fill in
    }
    return hit?.items ?? [];
  })();

  if (!forceFresh) {
    inFlightRequests.set(key, task);
  }
  try {
    return await task;
  } finally {
    inFlightRequests.delete(key);
  }
}

/**
 * @brief Fetches and parses an open Vietnamese stock RSS endpoint with isolate caching and singleflight.
 * @param cfg RSS source configuration.
 * @param fallbackSymbol Symbol hint assigned when headline lacks an explicit ticker.
 * @param forceFresh Bypasses 15s cache when true.
 * @return Promise resolving to parsed RSS feed items.
 */
async function fetchRssSourceLive(
  cfg: RssSourceConfig,
  fallbackSymbol: string,
  forceFresh: boolean,
): Promise<StockFeedItem[]> {
  const now = Date.now();
  const hit = rssFeedCache.get(cfg.url);
  if (!forceFresh && hit && now - hit.fetchedAtMs < FEED_CACHE_TTL_MS) {
    return hit.items;
  }

  const key = `rss:${cfg.url}`;
  const inFlight = !forceFresh ? inFlightRequests.get(key) : undefined;
  if (inFlight) return inFlight;

  const task = (async () => {
    try {
      const res = await fetch(cfg.url, {
        cf: { cacheTtl: 0 },
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Accept: 'application/rss+xml, application/xml, text/xml, */*',
          'Cache-Control': 'no-cache, no-store',
        },
        signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
      });
      if (res.ok) {
        const xml = await res.text();
        const items = parseRssFeedItems(xml, cfg.source, cfg.defaultAuthor, fallbackSymbol, 8);
        if (items.length > 0) {
          rssFeedCache.set(cfg.url, { items, fetchedAtMs: Date.now() });
          return items;
        }
      }
    } catch {
      // Fall through to cached or empty list
    }
    return hit?.items ?? [];
  })();

  if (!forceFresh) {
    inFlightRequests.set(key, task);
  }
  try {
    return await task;
  } finally {
    inFlightRequests.delete(key);
  }
}

/**
 * @brief Aggregates live Vietnamese stock feeds concurrently from Simplize, Vietstock, CafeF, and VnEconomy.
 * @details Prioritizes symbol-specific items first while keeping global market headlines sorted newest-first.
 * @param symbol Uppercase ticker symbol being inspected.
 * @param forceFresh When true, bypasses the 15s feed cache to fetch fresh articles immediately.
 * @return Promise resolving to deduplicated live StockFeedItem list (empty only if every upstream fails).
 */
export async function fetchCommunityFeedsLive(
  symbol: string,
  forceFresh = false,
): Promise<StockFeedItem[]> {
  const cleanSym = symbol.trim().toUpperCase() || 'FPT';
  const results = await Promise.all([
    fetchSimplizeLive(cleanSym, forceFresh),
    ...RSS_SOURCES.map((cfg) => fetchRssSourceLive(cfg, cleanSym, forceFresh)),
  ]);

  const combined = results.flat();
  if (combined.length === 0) return [];

  const deduped: StockFeedItem[] = [];
  const seenTitles = new Set<string>();
  for (const item of combined) {
    const normTitle = item.title.toLowerCase();
    if (seenTitles.has(normTitle)) continue;
    seenTitles.add(normTitle);
    deduped.push(item);
  }

  deduped.sort((a, b) => {
    const aMatchesSym =
      a.source === 'simplize' ||
      a.title.toUpperCase().includes(cleanSym) ||
      a.summary.toUpperCase().includes(cleanSym);
    const bMatchesSym =
      b.source === 'simplize' ||
      b.title.toUpperCase().includes(cleanSym) ||
      b.summary.toUpperCase().includes(cleanSym);
    if (aMatchesSym !== bMatchesSym) return aMatchesSym ? -1 : 1;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });

  return deduped.slice(0, 24);
}
