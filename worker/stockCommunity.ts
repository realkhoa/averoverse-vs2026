/**
 * @file worker/stockCommunity.ts
 * @brief Cloudflare D1 persistence for per-ticker stock discussions (`stock_comments`) and Paper Trading (`stock_portfolios`).
 */

import type {
  AuthUser,
  StockCommentItem,
  StockPortfolioOrder,
  StockPortfolioPosition,
  StockPortfolioState,
  StockWatchlistCollection,
  StockWatchlistState,
} from '../shared/types';

export const PAPER_STARTING_CASH_VND = 100_000_000;
export const DEFAULT_STOCK_WATCHLIST_SYMBOLS = ['FPT', 'VCB', 'HPG', 'SSI', 'MWG'] as const;
const MAX_WATCHLIST_COLLECTIONS = 15;
const MAX_SYMBOLS_PER_COLLECTION = 30;

interface CommentRow {
  id: string;
  symbol: string;
  author_id: string;
  author_name: string;
  sentiment: string;
  body: string;
  created_at: string;
}

interface PortfolioRow {
  owner_id: string;
  cash_vnd: number;
  positions_json: string;
  orders_json: string;
  updated_at: string;
}

/**
 * @brief Lazily ensures D1 tables `stock_comments` and `stock_portfolios` exist.
 * @param db Cloudflare D1 database binding.
 * @return Promise resolving once schema statements complete.
 */
async function ensureStockCommunitySchema(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS stock_comments (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        sentiment TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS stock_portfolios (
        owner_id TEXT PRIMARY KEY,
        cash_vnd REAL NOT NULL,
        positions_json TEXT NOT NULL,
        orders_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS stock_watchlists (
        owner_id TEXT PRIMARY KEY,
        active_collection_id TEXT NOT NULL,
        collections_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    )
    .run();
}

/**
 * @brief Normalizes a Vietnamese stock symbol token cleanly.
 * @param symbolRaw Raw symbol string.
 * @return Sanitized uppercase ticker (`<= 6` chars).
 */
export function normalizeTickerSymbol(symbolRaw: string): string {
  return (symbolRaw || 'FPT').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'FPT';
}

/**
 * @brief Lists the most recent D1 community comments for a specific stock ticker.
 * @param db Cloudflare D1 database binding.
 * @param symbolRaw Requested ticker symbol.
 * @return Array of {@link StockCommentItem} ordered newest-first.
 */
export async function listStockComments(
  db: D1Database,
  symbolRaw: string,
): Promise<StockCommentItem[]> {
  await ensureStockCommunitySchema(db);
  const symbol = normalizeTickerSymbol(symbolRaw);
  const { results } = await db
    .prepare(
      `SELECT id, symbol, author_id, author_name, sentiment, body, created_at
       FROM stock_comments WHERE symbol = ?1 ORDER BY created_at DESC LIMIT 40`,
    )
    .bind(symbol)
    .all<CommentRow>();

  return results.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    authorId: row.author_id,
    authorName: row.author_name,
    sentiment:
      row.sentiment === 'bullish' || row.sentiment === 'bearish' ? row.sentiment : 'neutral',
    body: row.body,
    createdAt: row.created_at,
  }));
}

/**
 * @brief Appends an authenticated user's comment onto a ticker's D1 discussion thread.
 * @param db Cloudflare D1 database binding.
 * @param user Signed-in user authoring the comment.
 * @param symbolRaw Target ticker symbol.
 * @param sentiment Author stance tag.
 * @param bodyRaw Comment body text (trimmed, `1..400` characters).
 * @return Created {@link StockCommentItem}.
 * @throws Error when message body is empty.
 */
export async function addStockComment(
  db: D1Database,
  user: AuthUser,
  symbolRaw: string,
  sentiment: 'bullish' | 'bearish' | 'neutral',
  bodyRaw: string,
): Promise<StockCommentItem> {
  await ensureStockCommunitySchema(db);
  const symbol = normalizeTickerSymbol(symbolRaw);
  const body = bodyRaw.trim().slice(0, 400);
  if (!body) {
    throw new Error('Nội dung bình luận không được để trống.');
  }
  const cleanSentiment =
    sentiment === 'bullish' || sentiment === 'bearish' ? sentiment : 'neutral';
  const item: StockCommentItem = {
    id: crypto.randomUUID(),
    symbol,
    authorId: user.id,
    authorName: user.displayName || user.username,
    sentiment: cleanSentiment,
    body,
    createdAt: new Date().toISOString(),
  };

  await db
    .prepare(
      `INSERT INTO stock_comments (id, symbol, author_id, author_name, sentiment, body, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(item.id, item.symbol, item.authorId, item.authorName, item.sentiment, item.body, item.createdAt)
    .run();

  return item;
}

/**
 * @brief Loads or initializes an authenticated user's Paper Trading portfolio in Cloudflare D1.
 * @param db Cloudflare D1 database binding.
 * @param user Authenticated user.
 * @return User's {@link StockPortfolioState}.
 */
export async function loadOrCreatePortfolio(
  db: D1Database,
  user: AuthUser,
): Promise<StockPortfolioState> {
  await ensureStockCommunitySchema(db);
  const row = await db
    .prepare(
      `SELECT owner_id, cash_vnd, positions_json, orders_json, updated_at
       FROM stock_portfolios WHERE owner_id = ?1`,
    )
    .bind(user.id)
    .first<PortfolioRow>();

  if (row) {
    return {
      ownerId: row.owner_id,
      cashVnd: row.cash_vnd,
      positions: JSON.parse(row.positions_json) as StockPortfolioPosition[],
      orders: JSON.parse(row.orders_json) as StockPortfolioOrder[],
      updatedAt: row.updated_at,
    };
  }

  const fresh: StockPortfolioState = {
    ownerId: user.id,
    cashVnd: PAPER_STARTING_CASH_VND,
    positions: [],
    orders: [],
    updatedAt: new Date().toISOString(),
  };

  await db
    .prepare(
      `INSERT INTO stock_portfolios (owner_id, cash_vnd, positions_json, orders_json, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    )
    .bind(fresh.ownerId, fresh.cashVnd, '[]', '[]', fresh.updatedAt)
    .run();

  return fresh;
}

/**
 * @brief Executes a simulated buy or sell equity order at current market price (unit price in thousand VND).
 * @param db Cloudflare D1 database binding.
 * @param user Authenticated user placing the order.
 * @param side Order direction (`'buy'` | `'sell'`).
 * @param symbolRaw Target ticker symbol.
 * @param qtyRaw Share quantity (rounded to positive integer multiples of 100 or >= 100).
 * @param priceThousandVnd Current matched price in thousand VND (e.g. `47.1` = `47,100 VND`).
 * @return Updated portfolio state or structured validation error.
 */
export async function executePaperOrder(
  db: D1Database,
  user: AuthUser,
  side: 'buy' | 'sell',
  symbolRaw: string,
  qtyRaw: number,
  priceThousandVnd: number,
): Promise<{ ok: true; portfolio: StockPortfolioState; order: StockPortfolioOrder } | { ok: false; error: string }> {
  const symbol = normalizeTickerSymbol(symbolRaw);
  const qty = Math.floor(qtyRaw);
  if (!Number.isFinite(qty) || qty <= 0) {
    return { ok: false, error: 'Khối lượng đặt lệnh phải là số dương.' };
  }
  if (!Number.isFinite(priceThousandVnd) || priceThousandVnd <= 0) {
    return { ok: false, error: 'Giá khớp không hợp lệ.' };
  }

  const portfolio = await loadOrCreatePortfolio(db, user);
  const totalVnd = Math.round(qty * priceThousandVnd * 1000);
  const positions = [...portfolio.positions];
  const existingIdx = positions.findIndex((p) => p.symbol === symbol);
  let nextCash = portfolio.cashVnd;

  if (side === 'buy') {
    if (nextCash < totalVnd) {
      return {
        ok: false,
        error: `Sức mua không đủ (cần ${totalVnd.toLocaleString('vi-VN')} đ, hiện có ${nextCash.toLocaleString('vi-VN')} đ).`,
      };
    }
    nextCash -= totalVnd;
    if (existingIdx >= 0) {
      const cur = positions[existingIdx];
      const newQty = cur.qty + qty;
      const weightedCost =
        Math.round(((cur.qty * cur.avgCost + qty * priceThousandVnd) / newQty) * 100) / 100;
      positions[existingIdx] = { symbol, qty: newQty, avgCost: weightedCost };
    } else {
      positions.push({ symbol, qty, avgCost: Math.round(priceThousandVnd * 100) / 100 });
    }
  } else {
    if (existingIdx < 0 || positions[existingIdx].qty < qty) {
      return { ok: false, error: `Không đủ cổ phiếu ${symbol} để bán ${qty} cp.` };
    }
    nextCash += totalVnd;
    const rem = positions[existingIdx].qty - qty;
    if (rem <= 0) positions.splice(existingIdx, 1);
    else positions[existingIdx] = { ...positions[existingIdx], qty: rem };
  }

  const order: StockPortfolioOrder = {
    id: crypto.randomUUID(),
    symbol,
    side,
    qty,
    price: Math.round(priceThousandVnd * 100) / 100,
    totalVnd,
    createdAt: new Date().toISOString(),
  };

  const orders = [order, ...portfolio.orders].slice(0, 30);
  const updatedAt = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO stock_portfolios (owner_id, cash_vnd, positions_json, orders_json, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(owner_id) DO UPDATE SET
         cash_vnd = excluded.cash_vnd,
         positions_json = excluded.positions_json,
         orders_json = excluded.orders_json,
         updated_at = excluded.updated_at`,
    )
    .bind(user.id, nextCash, JSON.stringify(positions), JSON.stringify(orders), updatedAt)
    .run();

  return {
    ok: true,
    order,
    portfolio: {
      ownerId: user.id,
      cashVnd: nextCash,
      positions,
      orders,
      updatedAt,
    },
  };
}

interface WatchlistRow {
  owner_id: string;
  active_collection_id: string;
  collections_json: string;
  updated_at: string;
}

/**
 * @brief Sanitizes and deduplicates an array of ticker symbols for storage inside a collection.
 * @param rawSymbols Candidate symbol strings.
 * @return Normalized uppercase ticker array capped at {@link MAX_SYMBOLS_PER_COLLECTION}.
 */
export function sanitizeWatchlistSymbols(rawSymbols: unknown): string[] {
  if (!Array.isArray(rawSymbols)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of rawSymbols) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_SYMBOLS_PER_COLLECTION) break;
  }
  return out;
}

/**
 * @brief Normalizes user-supplied watchlist collections and ensures at least one valid collection exists.
 * @param rawCollections Candidate collection list.
 * @param requestedActiveId Preferred active collection ID.
 * @return Validated activeCollectionId and normalized collections array.
 */
export function normalizeWatchlistCollections(
  rawCollections: unknown,
  requestedActiveId?: string,
): { activeCollectionId: string; collections: StockWatchlistCollection[] } {
  const nowIso = new Date().toISOString();
  const normalized: StockWatchlistCollection[] = [];
  const seenIds = new Set<string>();

  if (Array.isArray(rawCollections)) {
    for (const entry of rawCollections) {
      if (!entry || typeof entry !== 'object') continue;
      const candidate = entry as Partial<StockWatchlistCollection>;
      const rawId = typeof candidate.id === 'string' ? candidate.id.trim() : '';
      const cleanId =
        rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `col-${normalized.length + 1}`;
      if (seenIds.has(cleanId)) continue;
      const name = (typeof candidate.name === 'string' ? candidate.name : '').trim().slice(0, 32);
      if (!name) continue;
      seenIds.add(cleanId);
      normalized.push({
        id: cleanId,
        name,
        symbols: sanitizeWatchlistSymbols(candidate.symbols),
        updatedAt: typeof candidate.updatedAt === 'string' && candidate.updatedAt ? candidate.updatedAt : nowIso,
      });
      if (normalized.length >= MAX_WATCHLIST_COLLECTIONS) break;
    }
  }

  if (normalized.length === 0) {
    normalized.push({
      id: 'default',
      name: 'Mặc định',
      symbols: [...DEFAULT_STOCK_WATCHLIST_SYMBOLS],
      updatedAt: nowIso,
    });
  }

  const activeExists =
    typeof requestedActiveId === 'string' &&
    normalized.some((c) => c.id === requestedActiveId.trim());

  return {
    activeCollectionId: activeExists ? requestedActiveId!.trim() : normalized[0].id,
    collections: normalized,
  };
}

/**
 * @brief Loads or initializes an authenticated user's stock watchlist collections from Cloudflare D1.
 * @param db Cloudflare D1 database binding.
 * @param user Authenticated user.
 * @return Watchlist state and `isNew` flag indicating whether the user had no prior D1 watchlist row.
 */
export async function loadOrCreateWatchlistState(
  db: D1Database,
  user: AuthUser,
): Promise<{ readonly state: StockWatchlistState; readonly isNew: boolean }> {
  await ensureStockCommunitySchema(db);
  const row = await db
    .prepare(
      `SELECT owner_id, active_collection_id, collections_json, updated_at
       FROM stock_watchlists WHERE owner_id = ?1 LIMIT 1`,
    )
    .bind(user.id)
    .first<WatchlistRow>();

  if (row) {
    let parsedCollections: unknown = [];
    try {
      parsedCollections = JSON.parse(row.collections_json);
    } catch {
      parsedCollections = [];
    }
    const norm = normalizeWatchlistCollections(parsedCollections, row.active_collection_id);
    return {
      isNew: false,
      state: {
        ownerId: row.owner_id,
        activeCollectionId: norm.activeCollectionId,
        collections: norm.collections,
        updatedAt: row.updated_at,
      },
    };
  }

  const nowIso = new Date().toISOString();
  const initial = normalizeWatchlistCollections(undefined, 'default');
  await db
    .prepare(
      `INSERT INTO stock_watchlists (owner_id, active_collection_id, collections_json, updated_at)
       VALUES (?1, ?2, ?3, ?4)`,
    )
    .bind(user.id, initial.activeCollectionId, JSON.stringify(initial.collections), nowIso)
    .run();

  return {
    isNew: true,
    state: {
      ownerId: user.id,
      activeCollectionId: initial.activeCollectionId,
      collections: initial.collections,
      updatedAt: nowIso,
    },
  };
}

/**
 * @brief Persists an authenticated user's watchlist collections ("Bộ sưu tập") into Cloudflare D1.
 * @param db Cloudflare D1 database binding.
 * @param user Authenticated user.
 * @param activeCollectionId Active collection ID.
 * @param collections Raw collection array from client.
 * @return Normalized persisted {@link StockWatchlistState} or validation error.
 */
export async function saveWatchlistState(
  db: D1Database,
  user: AuthUser,
  activeCollectionId: string | undefined,
  collections: unknown,
): Promise<{ ok: true; state: StockWatchlistState } | { ok: false; error: string }> {
  await ensureStockCommunitySchema(db);
  if (!Array.isArray(collections) || collections.length === 0) {
    return { ok: false, error: 'Cần tối thiểu 1 bộ sưu tập mã chứng khoán.' };
  }

  const norm = normalizeWatchlistCollections(collections, activeCollectionId);
  if (norm.collections.length === 0) {
    return { ok: false, error: 'Tên bộ sưu tập không hợp lệ.' };
  }

  const updatedAt = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO stock_watchlists (owner_id, active_collection_id, collections_json, updated_at)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(owner_id) DO UPDATE SET
         active_collection_id = excluded.active_collection_id,
         collections_json = excluded.collections_json,
         updated_at = excluded.updated_at`,
    )
    .bind(user.id, norm.activeCollectionId, JSON.stringify(norm.collections), updatedAt)
    .run();

  return {
    ok: true,
    state: {
      ownerId: user.id,
      activeCollectionId: norm.activeCollectionId,
      collections: norm.collections,
      updatedAt,
    },
  };
}
