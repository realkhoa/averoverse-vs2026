/**
 * @file worker/leaderboard.ts
 * @brief Cross-module Cloudflare D1 Leaderboard and Mutant Garden P2P Seed Market service.
 */

import {
  SEEDS,
  type AnySeedId,
  type MutantGardenState,
} from '../src/mutant/mutantCatalog';
import type {
  AuthUser,
  LeaderboardEntry,
  LeaderboardSnapshot,
  MutantMarketListing,
  PokemonTrainerState,
} from '../shared/types';
import { loadOrCreateMutantGarden, saveMutantGardenRow } from './mutantGarden';
import { getPvpRankTier } from '../src/pokemon/pokemonEngine';

interface ListingRow {
  id: string;
  seller_id: string;
  seller_name: string;
  seed_id: string;
  qty: number;
  price_coins: number;
  created_at: string;
}

let marketSchemaInitialized = false;

/**
 * @brief Ensures the `mutant_market_listings` D1 table exists idempotently.
 * @param db Cloudflare D1 database binding.
 */
async function ensureMutantMarketSchema(db: D1Database): Promise<void> {
  if (marketSchemaInitialized) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS mutant_market_listings (
          id TEXT PRIMARY KEY,
          seller_id TEXT NOT NULL,
          seller_name TEXT NOT NULL,
          seed_id TEXT NOT NULL,
          qty INTEGER NOT NULL,
          price_coins INTEGER NOT NULL,
          created_at TEXT NOT NULL
        )`,
      )
      .run();
    marketSchemaInitialized = true;
  } catch {
    // Allow retry on transient D1 issues
  }
}

/**
 * @brief Aggregates top rankings across Mutant Garden, Bistro Garden/Restaurant, and Stock Paper Trading.
 * @param db Cloudflare D1 database binding.
 * @return Snapshot containing ranked lists for each leaderboard tab.
 */
export async function getLeaderboardSnapshot(db: D1Database): Promise<LeaderboardSnapshot> {
  const mutantEntries: LeaderboardEntry[] = [];
  try {
    const res = await db
      .prepare('SELECT username, display_name, state_json FROM mutant_gardens LIMIT 50')
      .all<{ username: string; display_name: string; state_json: string }>();
    const parsed = (res.results ?? []).map((row) => {
      try {
        const st = JSON.parse(row.state_json) as Partial<MutantGardenState>;
        const prestige = typeof st.prestige === 'number' ? st.prestige : 0;
        const coins = typeof st.coins === 'number' ? st.coins : 0;
        const effectsCount = Array.isArray(st.discoveredEffects) ? st.discoveredEffects.length : 0;
        const score = prestige * 10_000_000 + Math.round(coins);
        return {
          username: row.username,
          displayName: row.display_name || row.username,
          score,
          detail: `P${prestige} · ${coins.toLocaleString('en-US')} xu · ${effectsCount} đột biến`,
        };
      } catch {
        return { username: row.username, displayName: row.display_name || row.username, score: 0, detail: 'P0' };
      }
    });
    parsed
      .sort((a, b) => b.score - a.score)
      .slice(0, 15)
      .forEach((item, idx) => {
        mutantEntries.push({ rank: idx + 1, ...item });
      });
  } catch {
    // Ignore missing mutant_gardens table on fresh DB
  }

  const bistroEntries: LeaderboardEntry[] = [];
  try {
    const res = await db
      .prepare('SELECT username, display_name, state_json FROM garden_states LIMIT 50')
      .all<{ username: string; display_name: string; state_json: string }>();
    const parsed = (res.results ?? []).map((row) => {
      try {
        const st = JSON.parse(row.state_json) as { coins?: number; kitchen?: { coins?: number; reputation?: number } };
        const coins = (st.coins ?? 0) + (st.kitchen?.coins ?? 0);
        const rep = st.kitchen?.reputation ?? 0;
        return {
          username: row.username,
          displayName: row.display_name || row.username,
          score: Math.round(coins),
          detail: `${Math.round(coins).toLocaleString('en-US')} đ · Uy tín ${rep}`,
        };
      } catch {
        return { username: row.username, displayName: row.display_name || row.username, score: 0, detail: '0 đ' };
      }
    });
    parsed
      .sort((a, b) => b.score - a.score)
      .slice(0, 15)
      .forEach((item, idx) => {
        bistroEntries.push({ rank: idx + 1, ...item });
      });
  } catch {
    // Ignore missing garden_states table
  }

  const stockEntries: LeaderboardEntry[] = [];
  try {
    const [portfolios, users] = await Promise.all([
      db.prepare('SELECT owner_id, cash_vnd, positions_json FROM stock_portfolios LIMIT 50').all<{
        owner_id: string;
        cash_vnd: number;
        positions_json: string;
      }>(),
      db.prepare('SELECT id, username, display_name FROM users LIMIT 100').all<{
        id: string;
        username: string;
        display_name: string;
      }>(),
    ]);
    const userMap = new Map(
      (users.results ?? []).map((u) => [u.id, { username: u.username, displayName: u.display_name || u.username }]),
    );
    const parsed = (portfolios.results ?? []).map((row) => {
      let stockCostVnd = 0;
      let totalShares = 0;
      try {
        const positions = JSON.parse(row.positions_json) as Array<{ qty: number; avgCost: number }>;
        for (const p of positions) {
          stockCostVnd += Math.round((p.qty || 0) * (p.avgCost || 0) * 1000);
          totalShares += p.qty || 0;
        }
      } catch {
        // Ignore malformed positions
      }
      const nav = Math.round((row.cash_vnd ?? 0) + stockCostVnd);
      const u = userMap.get(row.owner_id);
      return {
        username: u?.username ?? row.owner_id.slice(0, 8),
        displayName: u?.displayName ?? row.owner_id.slice(0, 8),
        score: nav,
        detail: `NAV ${nav.toLocaleString('vi-VN')} đ (${totalShares.toLocaleString()} cp)`,
      };
    });
    parsed
      .sort((a, b) => b.score - a.score)
      .slice(0, 15)
      .forEach((item, idx) => {
        stockEntries.push({ rank: idx + 1, ...item });
      });
  } catch {
    // Ignore missing stock_portfolios table
  }

  const pokemonTowerEntries: LeaderboardEntry[] = [];
  const pokemonPvpEntries: LeaderboardEntry[] = [];
  try {
    const res = await db
      .prepare('SELECT username, display_name, state_json FROM pokemon_trainers LIMIT 150')
      .all<{ username: string; display_name: string; state_json: string }>();
    const parsedTower: Array<{ username: string; displayName: string; score: number; bp: number; detail: string }> = [];
    const parsedPvp: Array<{ username: string; displayName: string; score: number; wins: number; detail: string }> = [];

    for (const row of res.results ?? []) {
      try {
        const st = JSON.parse(row.state_json) as Partial<PokemonTrainerState>;
        const best = typeof st.battleTowerBest === 'number' ? st.battleTowerBest : 0;
        const streak = typeof st.battleTowerStreak === 'number' ? st.battleTowerStreak : 0;
        const bp = typeof st.battlePoints === 'number' ? st.battlePoints : 0;
        if (best > 0) {
          parsedTower.push({
            username: row.username,
            displayName: row.display_name || row.username,
            score: best,
            bp,
            detail: `Kỷ lục F${best} · Chuỗi ${streak} · ${bp} BP`,
          });
        }

        const elo = typeof st.pvpElo === 'number' ? st.pvpElo : 1000;
        const pvpWins = typeof st.pvpWins === 'number' ? st.pvpWins : 0;
        const pvpLosses = typeof st.pvpLosses === 'number' ? st.pvpLosses : 0;
        if (pvpWins + pvpLosses > 0 || elo !== 1000) {
          const tier = getPvpRankTier(elo).tier;
          parsedPvp.push({
            username: row.username,
            displayName: row.display_name || row.username,
            score: elo,
            wins: pvpWins,
            detail: `${tier} · ${pvpWins}W/${pvpLosses}L · Tower F${best}`,
          });
        }
      } catch {
        // Ignore malformed trainer JSON cleanly
      }
    }

    parsedTower
      .sort((a, b) => b.score - a.score || b.bp - a.bp)
      .slice(0, 15)
      .forEach((item, idx) => {
        pokemonTowerEntries.push({
          rank: idx + 1,
          username: item.username,
          displayName: item.displayName,
          score: item.score,
          detail: item.detail,
        });
      });

    parsedPvp
      .sort((a, b) => b.score - a.score || b.wins - a.wins)
      .slice(0, 15)
      .forEach((item, idx) => {
        pokemonPvpEntries.push({
          rank: idx + 1,
          username: item.username,
          displayName: item.displayName,
          score: item.score,
          detail: item.detail,
        });
      });
  } catch {
    // Ignore missing pokemon_trainers table on fresh DB
  }

  return {
    mutant: mutantEntries,
    bistro: bistroEntries,
    stock: stockEntries,
    pokemonTower: pokemonTowerEntries,
    pokemonPvp: pokemonPvpEntries,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * @brief Lists active P2P Mutant Garden seed offers available for player purchase.
 * @param db Cloudflare D1 database binding.
 * @return Array of {@link MutantMarketListing}.
 */
export async function listMutantMarketListings(db: D1Database): Promise<MutantMarketListing[]> {
  await ensureMutantMarketSchema(db);
  const { results } = await db
    .prepare(
      'SELECT id, seller_id, seller_name, seed_id, qty, price_coins, created_at FROM mutant_market_listings ORDER BY created_at DESC LIMIT 40',
    )
    .all<ListingRow>();
  return results.map((r) => ({
    id: r.id,
    sellerId: r.seller_id,
    sellerName: r.seller_name,
    seedId: r.seed_id,
    qty: r.qty,
    priceCoins: r.price_coins,
    createdAt: r.created_at,
  }));
}

/**
 * @brief Places an authenticated player's surplus standard seeds onto the D1 P2P exchange.
 * @param db Cloudflare D1 database binding.
 * @param user Signed-in seller account.
 * @param seedId Catalog seed identifier.
 * @param qtyRaw Number of seed packets to list.
 * @param priceCoinsRaw Total asking price in Mutant Garden coins.
 * @return Created listing or structured validation error.
 */
export async function createMutantMarketListing(
  db: D1Database,
  user: AuthUser,
  seedId: string,
  qtyRaw: number,
  priceCoinsRaw: number,
): Promise<{ ok: true; listing: MutantMarketListing; state: MutantGardenState } | { ok: false; error: string }> {
  await ensureMutantMarketSchema(db);
  const foundSeed = SEEDS.find((s) => s.id === seedId);
  if (!foundSeed) {
    return { ok: false, error: 'Chỉ hỗ trợ rao bán hạt giống gốc trong danh mục Mutant Garden.' };
  }
  const qty = Math.floor(qtyRaw);
  const priceCoins = Math.floor(priceCoinsRaw);
  if (!Number.isFinite(qty) || qty < 1 || qty > 99) {
    return { ok: false, error: 'Số lượng hạt giống rao bán phải từ 1 đến 99.' };
  }
  if (!Number.isFinite(priceCoins) || priceCoins < 10) {
    return { ok: false, error: 'Giá bán tối thiểu là 10 xu.' };
  }

  const { state } = await loadOrCreateMutantGarden(db, user.id, user.username, user.displayName);
  const key = seedId as AnySeedId;
  const held = state.bag.seeds[key] ?? 0;
  if (held < qty) {
    return { ok: false, error: `Túi hiện chỉ có ${held} hạt ${foundSeed.id}.` };
  }

  const nextSeeds = { ...state.bag.seeds };
  nextSeeds[key] = held - qty;
  const nextState: MutantGardenState = {
    ...state,
    bag: { ...state.bag, seeds: nextSeeds },
    rev: state.rev + 1,
    updatedAt: Date.now(),
  };
  await saveMutantGardenRow(db, user.id, user.username, user.displayName, nextState);

  const listing: MutantMarketListing = {
    id: crypto.randomUUID(),
    sellerId: user.id,
    sellerName: user.displayName || user.username,
    seedId,
    qty,
    priceCoins,
    createdAt: new Date().toISOString(),
  };

  await db
    .prepare(
      `INSERT INTO mutant_market_listings (id, seller_id, seller_name, seed_id, qty, price_coins, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(listing.id, listing.sellerId, listing.sellerName, listing.seedId, listing.qty, listing.priceCoins, listing.createdAt)
    .run();

  return { ok: true, listing, state: nextState };
}

/**
 * @brief Completes a P2P Mutant Seed purchase (or cancels own listing cleanly) in D1.
 * @param db Cloudflare D1 database binding.
 * @param user Signed-in buyer account.
 * @param listingId Target P2P listing UUID.
 * @return Updated buyer MutantGardenState or validation error.
 */
export async function buyMutantMarketListing(
  db: D1Database,
  user: AuthUser,
  listingId: string,
): Promise<{ ok: true; state: MutantGardenState; message: string } | { ok: false; error: string }> {
  await ensureMutantMarketSchema(db);
  const row = await db
    .prepare(
      'SELECT id, seller_id, seller_name, seed_id, qty, price_coins, created_at FROM mutant_market_listings WHERE id = ?1 LIMIT 1',
    )
    .bind(listingId)
    .first<ListingRow>();

  if (!row) {
    return { ok: false, error: 'Đơn rao bán không tồn tại hoặc đã được giao dịch.' };
  }

  const isCancel = row.seller_id === user.id;
  const buyerLoaded = await loadOrCreateMutantGarden(db, user.id, user.username, user.displayName);
  const buyerState = buyerLoaded.state;
  const seedKey = row.seed_id as AnySeedId;

  if (!isCancel && buyerState.coins < row.price_coins) {
    return {
      ok: false,
      error: `Không đủ xu (cần ${row.price_coins.toLocaleString()} xu, hiện có ${buyerState.coins.toLocaleString()} xu).`,
    };
  }

  await db.prepare('DELETE FROM mutant_market_listings WHERE id = ?1').bind(row.id).run();

  const updatedBuyer: MutantGardenState = {
    ...buyerState,
    coins: isCancel ? buyerState.coins : buyerState.coins - row.price_coins,
    bag: {
      ...buyerState.bag,
      seeds: {
        ...buyerState.bag.seeds,
        [seedKey]: (buyerState.bag.seeds[seedKey] ?? 0) + row.qty,
      },
    },
    rev: buyerState.rev + 1,
    updatedAt: Date.now(),
  };
  await saveMutantGardenRow(db, user.id, user.username, user.displayName, updatedBuyer);

  if (!isCancel) {
    const sellerLoaded = await loadOrCreateMutantGarden(db, row.seller_id, row.seller_name, row.seller_name);
    const updatedSeller: MutantGardenState = {
      ...sellerLoaded.state,
      coins: sellerLoaded.state.coins + row.price_coins,
      rev: sellerLoaded.state.rev + 1,
      updatedAt: Date.now(),
    };
    await saveMutantGardenRow(db, row.seller_id, row.seller_name, row.seller_name, updatedSeller);
  }

  return {
    ok: true,
    state: updatedBuyer,
    message: isCancel
      ? `Đã thu hồi ${row.qty} hạt ${row.seed_id} về túi.`
      : `Đã mua ${row.qty} hạt ${row.seed_id} giá ${row.price_coins.toLocaleString()} xu từ ${row.seller_name}.`,
  };
}
