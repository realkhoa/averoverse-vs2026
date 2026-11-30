/**
 * @file worker/stockFeeds.ts
 * @brief Live Vietnamese stock news aggregator (Simplize JSON + Vietstock, CafeF, VnEconomy RSS) with strict ticker keyword filtering.
 * @details Rejects off-topic headlines and untargeted clickbait; only items explicitly referencing the inspected ticker (or its exact company name) are kept.
 */

import type { StockFeedItem } from '../shared/types';

const FEED_TIMEOUT_MS = 2200;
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

/** @brief Unambiguous Vietnamese company name aliases paired with ticker codes for accurate RSS filtering. */
const TICKER_COMPANY_ALIASES: Record<string, readonly string[]> = {
  VCB: ['vietcombank'],
  TCB: ['techcombank'],
  MBB: ['mb bank', 'mbbank', 'ngân hàng quân đội'],
  STB: ['sacombank'],
  CTG: ['vietinbank'],
  BID: ['bidv'],
  ACB: ['ngân hàng á châu'],
  VPB: ['vpbank'],
  HPG: ['hòa phát', 'hoa phat'],
  HSG: ['hoa sen'],
  MWG: ['thế giới di động', 'the gioi di dong', 'bách hóa xanh'],
  VNM: ['vinamilk', 'sữa việt nam'],
  VIC: ['vingroup'],
  VHM: ['vinhomes'],
  VRE: ['vincom retail'],
  MSN: ['masan'],
  SSI: ['chứng khoán ssi'],
  VND: ['vndirect'],
  VCI: ['vietcap'],
  DGW: ['digiworld'],
  GAS: ['pv gas'],
  PVS: ['ptsc'],
  ACV: ['cảng hàng không việt nam'],
  PNJ: ['vàng bạc đá quý phú nhuận'],
  NLG: ['nam long'],
  FRT: ['fpt retail'],
};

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

/** @brief Result returned by {@link fetchCommunityFeedsLiveWithStatus}. */
export interface LiveFeedsQueryResult {
  readonly items: StockFeedItem[];
  readonly upstreamReachable: boolean;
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
 * @brief Escapes regex metacharacters in dynamic ticker tokens.
 * @param text Raw symbol token.
 * @return Regex-safe literal string.
 */
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * @brief Verifies strictly whether an article explicitly mentions the target ticker code or its official company alias.
 * @details Rejects unrelated clickbait and broad index articles that lack the exact symbol/company keyword.
 * @param symbol Uppercase ticker symbol (e.g. `FPT`, `HPG`, `VIC`).
 * @param title Article headline.
 * @param summary Article excerpt/body.
 * @return True if article is strictly about or mentions the inspected ticker.
 */
export function matchesTickerKeyword(symbol: string, title: string, summary: string): boolean {
  const cleanSym = symbol.trim().toUpperCase();
  if (!cleanSym) return false;
  const combined = `${title} ${summary}`;

  // Exact uppercase ticker token bounded by non-alphanumeric / non-Vietnamese-letter boundaries
  const tickerRegex = new RegExp(
    `(?:^|[^A-Za-zÀ-ỹ0-9])${escapeRegex(cleanSym)}(?:$|[^A-Za-zÀ-ỹ0-9])`,
  );
  if (tickerRegex.test(combined)) {
    return true;
  }

  const aliases = TICKER_COMPANY_ALIASES[cleanSym];
  if (aliases) {
    const lower = combined.toLowerCase();
    for (const alias of aliases) {
      if (lower.includes(alias)) return true;
    }
  }

  return false;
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
  limit = 50,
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

    const summary =
      rawDesc.length > 260 ? `${rawDesc.slice(0, 257).trim()}...` : rawDesc || title;

    items.push({
      id: `${source}-${idx}-${publishedAt}`,
      source,
      symbol: fallbackSymbol,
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
 * @brief Parses Simplize company/ticker JSON news items into strictly ticker-matching {@link StockFeedItem} entries.
 * @param jsonPayload Parsed Simplize API JSON body.
 * @param symbol Target ticker symbol.
 * @return Normalized array of Simplize feed items strictly matching the target ticker.
 */
export function parseSimplizeNewsItems(
  jsonPayload: { data?: SimplizeRawArticle[] },
  symbol: string,
): StockFeedItem[] {
  const cleanSym = symbol.trim().toUpperCase();
  const rows = Array.isArray(jsonPayload?.data) ? jsonPayload.data : [];
  return rows
    .filter((item) => Boolean(item.title))
    .map((item, idx) => {
      const title = cleanRssText(item.title ?? '');
      const rawSummary = cleanRssText(item.aiContent || item.description || title);
      const summary =
        rawSummary.length > 260 ? `${rawSummary.slice(0, 257).trim()}...` : rawSummary;
      const ts = typeof item.ts === 'number' && item.ts > 0 ? item.ts : Date.now() - idx * 60_000;
      const authorParts = [item.sourceNameDisplay || item.sourceName, item.author].filter(Boolean);
      const url = item.slug ? `https://simplize.vn/tin-tuc/${item.slug}` : undefined;

      return {
        id: `simplize-${item.id ?? `${cleanSym}-${idx}`}`,
        source: 'simplize' as const,
        symbol: cleanSym,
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
    })
    .filter((item) => matchesTickerKeyword(cleanSym, item.title, item.summary));
}

/**
 * @brief Fetches symbol-specific real news from Simplize with 15s cache and singleflight deduplication.
 * @param symbol Normalized uppercase ticker symbol.
 * @param forceFresh When true, bypasses cache TTL.
 * @return Reachability flag and strictly filtered Simplize feed items.
 */
async function fetchSimplizeLive(
  symbol: string,
  forceFresh: boolean,
): Promise<{ items: StockFeedItem[]; ok: boolean }> {
  const now = Date.now();
  const hit = simplizeCache.get(symbol);
  if (!forceFresh && hit && now - hit.fetchedAtMs < FEED_CACHE_TTL_MS) {
    return { items: hit.items, ok: true };
  }

  const key = `simplize:${symbol}`;
  let task = !forceFresh ? inFlightRequests.get(key) : undefined;
  let reachable = Boolean(hit);

  if (!task) {
    task = (async () => {
      try {
        const res = await fetch(
          `https://api.simplize.vn/api/company/news-event/list-news?ticker=${encodeURIComponent(symbol)}&page=0&size=15`,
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
          reachable = true;
          const json = (await res.json()) as { data?: SimplizeRawArticle[] };
          const items = parseSimplizeNewsItems(json, symbol);
          simplizeCache.set(symbol, { items, fetchedAtMs: Date.now() });
          return items;
        }
      } catch {
        // Fallback below
      }
      return hit?.items ?? [];
    })();

    if (!forceFresh) {
      inFlightRequests.set(key, task);
    }
  } else {
    reachable = true;
  }

  try {
    const items = await task;
    return { items, ok: reachable || items.length > 0 };
  } finally {
    inFlightRequests.delete(key);
  }
}

/**
 * @brief Fetches and parses an open Vietnamese stock RSS endpoint with isolate caching and singleflight.
 * @param cfg RSS source configuration.
 * @param fallbackSymbol Symbol label assigned to parsed items before filtering.
 * @param forceFresh Bypasses 15s cache when true.
 * @return Reachability flag and full parsed RSS entries (prior to ticker filtering).
 */
async function fetchRssSourceLive(
  cfg: RssSourceConfig,
  fallbackSymbol: string,
  forceFresh: boolean,
): Promise<{ items: StockFeedItem[]; ok: boolean }> {
  const now = Date.now();
  const hit = rssFeedCache.get(cfg.url);
  if (!forceFresh && hit && now - hit.fetchedAtMs < FEED_CACHE_TTL_MS) {
    return { items: hit.items, ok: true };
  }

  const key = `rss:${cfg.url}`;
  let task = !forceFresh ? inFlightRequests.get(key) : undefined;
  let reachable = Boolean(hit);

  if (!task) {
    task = (async () => {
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
          reachable = true;
          const xml = await res.text();
          const items = parseRssFeedItems(xml, cfg.source, cfg.defaultAuthor, fallbackSymbol, 50);
          rssFeedCache.set(cfg.url, { items, fetchedAtMs: Date.now() });
          return items;
        }
      } catch {
        // Fallback below
      }
      return hit?.items ?? [];
    })();

    if (!forceFresh) {
      inFlightRequests.set(key, task);
    }
  } else {
    reachable = true;
  }

  try {
    const items = await task;
    return { items, ok: reachable || items.length > 0 };
  } finally {
    inFlightRequests.delete(key);
  }
}

/**
 * @brief Aggregates ticker-strict Vietnamese stock news concurrently from Simplize, Vietstock, CafeF, and VnEconomy.
 * @param symbol Uppercase ticker symbol being inspected.
 * @param forceFresh When true, bypasses the 15s feed cache to fetch fresh articles immediately.
 * @return Combined filtered articles plus upstream reachability flag.
 */
export async function fetchCommunityFeedsLiveWithStatus(
  symbol: string,
  forceFresh = false,
): Promise<LiveFeedsQueryResult> {
  const cleanSym = symbol.trim().toUpperCase() || 'FPT';
  const results = await Promise.all([
    fetchSimplizeLive(cleanSym, forceFresh),
    ...RSS_SOURCES.map((cfg) => fetchRssSourceLive(cfg, cleanSym, forceFresh)),
  ]);

  const upstreamReachable = results.some((r) => r.ok);
  const rawCombined = results.flatMap((r) => r.items);

  const strictFiltered: StockFeedItem[] = [];
  const seenTitles = new Set<string>();
  for (const item of rawCombined) {
    if (!matchesTickerKeyword(cleanSym, item.title, item.summary)) {
      continue;
    }
    const normTitle = item.title.toLowerCase();
    if (seenTitles.has(normTitle)) continue;
    seenTitles.add(normTitle);
    strictFiltered.push({ ...item, symbol: cleanSym });
  }

  strictFiltered.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return {
    items: strictFiltered.slice(0, 24),
    upstreamReachable,
  };
}

/**
 * @brief Convenience wrapper returning only strictly ticker-filtered live feed items.
 * @param symbol Uppercase ticker symbol being inspected.
 * @param forceFresh When true, bypasses the 15s feed cache.
 * @return Strictly filtered StockFeedItem list sorted newest-first.
 */
export async function fetchCommunityFeedsLive(
  symbol: string,
  forceFresh = false,
): Promise<StockFeedItem[]> {
  const result = await fetchCommunityFeedsLiveWithStatus(symbol, forceFresh);
  return result.items;
}
