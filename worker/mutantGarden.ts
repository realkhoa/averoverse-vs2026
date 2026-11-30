import {
  DAY_PHASES,
  EFFECTS,
  EVENTS,
  FERTILIZERS,
  GREENHOUSE_PRICES,
  PRESTIGE_SHOP,
  PRESTIGE_UPGRADE_COSTS,
  SEEDS,
  SPRAYS,
  TOOLS,
  TREES,
  type AnySeedId,
  type EffectId,
  type MutatedSeedStack,
  type MutantGardenAction,
  type MutantGardenState,
  type SeasonSnapshot,
} from '../src/mutant/mutantCatalog';
import {
  applyMutantGardenAction,
  canonicalEffects,
  createInitialMutantGarden,
  resolveSeed,
  seasonAt,
  settleMutantGarden,
} from '../src/mutant/mutantEngine';

/**
 * @file worker/mutantGarden.ts
 * @brief Authoritative D1 persistence and action execution service for Mutant Garden.
 * @details Adapted from DynoFreeChat (MIT License, Copyright (c) 2026 Nguyen Ba Khoa).
 * Auto-initializes its isolated `mutant_gardens` D1 table idempotently and exposes
 * both REST and Durable Object WebSocket handlers cleanly.
 */

interface MutantGardenRow {
  owner_id: string;
  username: string;
  display_name: string;
  state_json: string;
  rev: number;
  updated_at: string;
}

let mutantSchemaInitialized = false;

/**
 * @brief Ensures the `mutant_gardens` D1 table exists idempotently before reads or writes.
 * @param db Cloudflare D1 database binding.
 */
async function ensureMutantGardenSchema(db: D1Database): Promise<void> {
  if (mutantSchemaInitialized) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS mutant_gardens (
          owner_id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          display_name TEXT NOT NULL,
          state_json TEXT NOT NULL,
          rev INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        )`,
      )
      .run();
    mutantSchemaInitialized = true;
  } catch {
    // Allow fallback retry if DB is transient
  }
}

/**
 * @brief Persists an updated MutantGardenState snapshot into Cloudflare D1 using upsert semantics.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Player owner ID.
 * @param username Player handle.
 * @param displayName Display name.
 * @param state Authoritative MutantGardenState.
 */
export async function saveMutantGardenRow(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  state: MutantGardenState,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO mutant_gardens (owner_id, username, display_name, state_json, rev, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(owner_id) DO UPDATE SET
         username = excluded.username,
         display_name = excluded.display_name,
         state_json = excluded.state_json,
         rev = excluded.rev,
         updated_at = excluded.updated_at`,
    )
    .bind(ownerId, username, displayName, JSON.stringify(state), state.rev, new Date().toISOString())
    .run();
}

/**
 * @brief Loads or creates a player's Mutant Garden synced cleanly with current weather & thirst/pest settlements.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player owner ID (user UUID or guest ID).
 * @param username Player username or guest handle.
 * @param displayName Player display name.
 * @param now Optional wall-clock timestamp override (defaults to `Date.now()`).
 * @return Synchronized {@link MutantGardenState} and active {@link SeasonSnapshot}.
 */
export async function loadOrCreateMutantGarden(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  now = Date.now(),
): Promise<{ readonly state: MutantGardenState; readonly season: SeasonSnapshot }> {
  await ensureMutantGardenSchema(db);
  const row = await db
    .prepare('SELECT owner_id, username, display_name, state_json, rev, updated_at FROM mutant_gardens WHERE owner_id = ?1 LIMIT 1')
    .bind(ownerId)
    .first<MutantGardenRow>();

  let state: MutantGardenState;
  let dirty = false;

  if (!row) {
    state = createInitialMutantGarden(ownerId, now);
    dirty = true;
  } else {
    try {
      const parsed = JSON.parse(row.state_json) as MutantGardenState;
      const settled = settleMutantGarden(parsed, now);
      state = settled.state;
      dirty = settled.changed;
    } catch {
      state = createInitialMutantGarden(ownerId, now);
      dirty = true;
    }
  }

  if (dirty) {
    await saveMutantGardenRow(db, ownerId, username, displayName, state);
  }

  return {
    state,
    season: seasonAt(now),
  };
}

/**
 * @brief Executes an authoritative Mutant Garden action inside Worker+D1 and persists any resulting state delta.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player owner ID.
 * @param username Player handle.
 * @param displayName Player display name.
 * @param action Discriminated {@link MutantGardenAction}.
 * @param now Optional server clock override.
 * @return Outcome envelope containing updated state, season snapshot, and actionLog.
 */
export async function executeMutantGardenAction(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  action: MutantGardenAction,
  now = Date.now(),
): Promise<{
  readonly ok: boolean;
  readonly state: MutantGardenState;
  readonly season: SeasonSnapshot;
  readonly actionLog: string;
  readonly error?: string;
  readonly errorCode?: string;
}> {
  const loaded = await loadOrCreateMutantGarden(db, ownerId, username, displayName, now);
  const res = applyMutantGardenAction(loaded.state, action, now);
  if (res.ok) {
    await saveMutantGardenRow(db, ownerId, username, displayName, res.state);
  }
  return {
    ok: res.ok,
    state: res.state,
    season: seasonAt(now),
    actionLog: res.actionLog,
    error: res.error,
    errorCode: res.errorCode,
  };
}

/**
 * @brief Builds static read-only catalog definitions exported at GET /api/mutant-garden/catalog.
 * @return Complete catalog object consumable by web and external native clients.
 */
export function getMutantGardenCatalog(): Record<string, unknown> {
  return {
    dayPhases: DAY_PHASES,
    seeds: SEEDS,
    trees: TREES,
    effects: EFFECTS,
    events: EVENTS,
    fertilizers: FERTILIZERS,
    sprays: SPRAYS,
    tools: TOOLS,
    prestigeShop: PRESTIGE_SHOP,
    prestigeUpgradeCosts: PRESTIGE_UPGRADE_COSTS,
    greenhousePrices: GREENHOUSE_PRICES,
  };
}

/** @brief Public P2P listing DTO for a mutated seed packet on the Mutant Garden market. */
export interface MutantMarketListing {
  readonly id: string;
  readonly sellerOwnerId: string;
  readonly sellerUsername: string;
  readonly sellerDisplayName: string;
  readonly seed: AnySeedId;
  readonly effects: readonly EffectId[];
  readonly qty: number;
  readonly unitPrice: number;
  readonly createdAt: string;
}

interface MutantMarketRow {
  id: string;
  seller_owner_id: string;
  seller_username: string;
  seller_display_name: string;
  seed: string;
  effects_json: string;
  qty: number;
  unit_price: number;
  status: string;
  created_at: string;
}

let mutantMarketSchemaInitialized = false;

/**
 * @brief Ensures the `mutant_seed_market` D1 table exists idempotently.
 * @param db Cloudflare D1 database binding.
 */
async function ensureMutantMarketSchema(db: D1Database): Promise<void> {
  if (mutantMarketSchemaInitialized) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS mutant_seed_market (
          id TEXT PRIMARY KEY,
          seller_owner_id TEXT NOT NULL,
          seller_username TEXT NOT NULL,
          seller_display_name TEXT NOT NULL,
          seed TEXT NOT NULL,
          effects_json TEXT NOT NULL,
          qty INTEGER NOT NULL,
          unit_price INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'OPEN',
          created_at TEXT NOT NULL
        )`,
      )
      .run();
    mutantMarketSchemaInitialized = true;
  } catch {
    // Retry on next call if D1 was transient
  }
}

/**
 * @brief Merges `qty` mutated seed packets into an immutable MutatedSeedStack array.
 * @param existing Current `bag.mutatedSeeds` list.
 * @param seed Seed identifier.
 * @param effects Canonical effect list.
 * @param qty Packet count to add (positive).
 * @return Updated MutatedSeedStack array.
 */
function mergeMutatedSeeds(
  existing: readonly MutatedSeedStack[] | undefined,
  seed: AnySeedId,
  effects: readonly EffectId[],
  qty: number,
): MutatedSeedStack[] {
  const canonical = canonicalEffects(effects);
  const out = [...(existing ?? [])];
  const idx = out.findIndex(
    (entry) =>
      entry.seed === seed &&
      entry.effects.length === canonical.length &&
      entry.effects.every((e, i) => e === canonical[i]),
  );
  if (idx < 0) {
    out.push({ seed, effects: canonical, qty });
  } else {
    const prev = out[idx]!;
    out[idx] = { ...prev, qty: prev.qty + qty };
  }
  return out;
}

/**
 * @brief Lists active P2P mutated seed market listings ordered newest-first.
 * @param db Cloudflare D1 database binding.
 * @return Array of active {@link MutantMarketListing} items.
 */
export async function listMutantMarketListings(db: D1Database): Promise<MutantMarketListing[]> {
  await ensureMutantMarketSchema(db);
  const res = await db
    .prepare(
      `SELECT id, seller_owner_id, seller_username, seller_display_name, seed, effects_json, qty, unit_price, status, created_at
       FROM mutant_seed_market
       WHERE status = 'OPEN' AND qty > 0
       ORDER BY created_at DESC
       LIMIT 80`,
    )
    .all<MutantMarketRow>();
  return (res.results ?? []).map((row) => {
    let effects: EffectId[] = [];
    try {
      effects = canonicalEffects(JSON.parse(row.effects_json) as EffectId[]);
    } catch {
      effects = [];
    }
    return {
      id: row.id,
      sellerOwnerId: row.seller_owner_id,
      sellerUsername: row.seller_username,
      sellerDisplayName: row.seller_display_name,
      seed: row.seed as AnySeedId,
      effects,
      qty: row.qty,
      unitPrice: row.unit_price,
      createdAt: row.created_at,
    };
  });
}

/**
 * @brief Creates a new P2P listing by escrowing mutated seed packets from the seller's Mutant Garden bag.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Seller owner ID.
 * @param username Seller handle.
 * @param displayName Seller display name.
 * @param input Seed ID, inherited effects, quantity, and unit coin price.
 * @return Result object with updated seller state and created listing ID.
 */
export async function createMutantMarketListing(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  input: {
    readonly seed: AnySeedId;
    readonly effects: readonly EffectId[];
    readonly qty: number;
    readonly unitPrice: number;
  },
): Promise<{
  readonly ok: boolean;
  readonly state: MutantGardenState;
  readonly season: SeasonSnapshot;
  readonly listingId?: string;
  readonly error?: string;
}> {
  await ensureMutantMarketSchema(db);
  const now = Date.now();
  const loaded = await loadOrCreateMutantGarden(db, ownerId, username, displayName, now);
  const canonical = canonicalEffects(input.effects);
  const reqQty = Math.floor(input.qty);
  const unitPrice = Math.floor(input.unitPrice);

  if (!resolveSeed(input.seed, loaded.state.hybrids)) {
    return { ok: false, state: loaded.state, season: loaded.season, error: 'Giống hạt không hợp lệ.' };
  }
  if (canonical.length === 0) {
    return { ok: false, state: loaded.state, season: loaded.season, error: 'Chợ P2P chỉ nhận hạt có đột biến từ Máy Tạo Hạt.' };
  }
  if (!Number.isFinite(reqQty) || reqQty < 1) {
    return { ok: false, state: loaded.state, season: loaded.season, error: 'Số lượng rao bán không hợp lệ.' };
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 100 || unitPrice > 100_000_000_000) {
    return { ok: false, state: loaded.state, season: loaded.season, error: 'Giá mỗi hạt phải từ 100c trở lên.' };
  }

  const stacks = loaded.state.bag.mutatedSeeds ?? [];
  const idx = stacks.findIndex(
    (entry) =>
      entry.seed === input.seed &&
      entry.effects.length === canonical.length &&
      entry.effects.every((e, i) => e === canonical[i]),
  );
  if (idx < 0 || stacks[idx]!.qty < reqQty) {
    return { ok: false, state: loaded.state, season: loaded.season, error: 'Không đủ hạt đột biến trong túi để rao bán.' };
  }

  const nextMutated = stacks
    .map((entry, i) => (i === idx ? { ...entry, qty: entry.qty - reqQty } : entry))
    .filter((entry) => entry.qty > 0);
  const nextState: MutantGardenState = {
    ...loaded.state,
    bag: { ...loaded.state.bag, mutatedSeeds: nextMutated },
    rev: loaded.state.rev + 1,
    updatedAt: now,
  };
  await saveMutantGardenRow(db, ownerId, username, displayName, nextState);

  const listingId = `mmp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  await db
    .prepare(
      `INSERT INTO mutant_seed_market
       (id, seller_owner_id, seller_username, seller_display_name, seed, effects_json, qty, unit_price, status, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'OPEN', ?9)`,
    )
    .bind(
      listingId,
      ownerId,
      username,
      displayName,
      input.seed,
      JSON.stringify(canonical),
      reqQty,
      unitPrice,
      new Date(now).toISOString(),
    )
    .run();

  return { ok: true, state: nextState, season: loaded.season, listingId };
}

/**
 * @brief Purchases `reqQty` packets from an open P2P listing, transferring coins (5% fee) and mutated seeds.
 * @param db Cloudflare D1 database binding.
 * @param buyerOwnerId Buyer owner ID.
 * @param buyerUsername Buyer handle.
 * @param buyerDisplayName Buyer display name.
 * @param listingId Target P2P listing ID.
 * @param reqQty Quantity of packets to buy.
 * @return Result object with updated buyer state and error details if rejected.
 */
export async function buyMutantMarketListing(
  db: D1Database,
  buyerOwnerId: string,
  buyerUsername: string,
  buyerDisplayName: string,
  listingId: string,
  reqQty: number,
): Promise<{
  readonly ok: boolean;
  readonly state: MutantGardenState;
  readonly season: SeasonSnapshot;
  readonly sellerOwnerId?: string;
  readonly error?: string;
}> {
  await ensureMutantMarketSchema(db);
  const now = Date.now();
  const buyerLoaded = await loadOrCreateMutantGarden(db, buyerOwnerId, buyerUsername, buyerDisplayName, now);
  const listing = await db
    .prepare(
      `SELECT id, seller_owner_id, seller_username, seller_display_name, seed, effects_json, qty, unit_price, status, created_at
       FROM mutant_seed_market WHERE id = ?1 LIMIT 1`,
    )
    .bind(listingId)
    .first<MutantMarketRow>();

  if (!listing || listing.status !== 'OPEN' || listing.qty < 1) {
    return { ok: false, state: buyerLoaded.state, season: buyerLoaded.season, error: 'Đơn bán hạt đã hết hoặc bị hủy.' };
  }
  if (listing.seller_owner_id === buyerOwnerId) {
    return { ok: false, state: buyerLoaded.state, season: buyerLoaded.season, error: 'Không thể tự mua hạt do chính mình rao bán.' };
  }
  const qty = Math.floor(reqQty);
  if (!Number.isFinite(qty) || qty < 1 || qty > listing.qty) {
    return { ok: false, state: buyerLoaded.state, season: buyerLoaded.season, error: `Số lượng mua không hợp lệ (còn ${listing.qty}).` };
  }
  const totalCost = qty * listing.unit_price;
  if (buyerLoaded.state.coins < totalCost) {
    return { ok: false, state: buyerLoaded.state, season: buyerLoaded.season, error: `Cần ${totalCost}c để mua ${qty} hạt.` };
  }

  let effects: EffectId[] = [];
  try {
    effects = canonicalEffects(JSON.parse(listing.effects_json) as EffectId[]);
  } catch {
    effects = [];
  }

  const nextBuyerState: MutantGardenState = {
    ...buyerLoaded.state,
    coins: buyerLoaded.state.coins - totalCost,
    bag: {
      ...buyerLoaded.state.bag,
      mutatedSeeds: mergeMutatedSeeds(buyerLoaded.state.bag.mutatedSeeds, listing.seed as AnySeedId, effects, qty),
    },
    stats: { ...buyerLoaded.state.stats, spent: buyerLoaded.state.stats.spent + totalCost },
    rev: buyerLoaded.state.rev + 1,
    updatedAt: now,
  };
  await saveMutantGardenRow(db, buyerOwnerId, buyerUsername, buyerDisplayName, nextBuyerState);

  const sellerLoaded = await loadOrCreateMutantGarden(
    db,
    listing.seller_owner_id,
    listing.seller_username,
    listing.seller_display_name,
    now,
  );
  const sellerNet = Math.floor(totalCost * 0.95);
  const nextSellerState: MutantGardenState = {
    ...sellerLoaded.state,
    coins: sellerLoaded.state.coins + sellerNet,
    stats: { ...sellerLoaded.state.stats, earned: sellerLoaded.state.stats.earned + sellerNet },
    rev: sellerLoaded.state.rev + 1,
    updatedAt: now,
  };
  await saveMutantGardenRow(
    db,
    listing.seller_owner_id,
    listing.seller_username,
    listing.seller_display_name,
    nextSellerState,
  );

  const remaining = listing.qty - qty;
  await db
    .prepare(`UPDATE mutant_seed_market SET qty = ?1, status = ?2 WHERE id = ?3`)
    .bind(remaining, remaining > 0 ? 'OPEN' : 'SOLD', listing.id)
    .run();

  return {
    ok: true,
    state: nextBuyerState,
    season: buyerLoaded.season,
    sellerOwnerId: listing.seller_owner_id,
  };
}

/**
 * @brief Cancels an open P2P listing owned by the caller and returns remaining packets to their bag.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Seller owner ID.
 * @param username Seller handle.
 * @param displayName Seller display name.
 * @param listingId Target P2P listing ID.
 * @return Result object with updated seller state.
 */
export async function cancelMutantMarketListing(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  listingId: string,
): Promise<{
  readonly ok: boolean;
  readonly state: MutantGardenState;
  readonly season: SeasonSnapshot;
  readonly error?: string;
}> {
  await ensureMutantMarketSchema(db);
  const now = Date.now();
  const loaded = await loadOrCreateMutantGarden(db, ownerId, username, displayName, now);
  const listing = await db
    .prepare(
      `SELECT id, seller_owner_id, seller_username, seller_display_name, seed, effects_json, qty, unit_price, status, created_at
       FROM mutant_seed_market WHERE id = ?1 LIMIT 1`,
    )
    .bind(listingId)
    .first<MutantMarketRow>();

  if (!listing || listing.status !== 'OPEN' || listing.seller_owner_id !== ownerId) {
    return { ok: false, state: loaded.state, season: loaded.season, error: 'Không tìm thấy đơn bán hợp lệ để hủy.' };
  }

  let effects: EffectId[] = [];
  try {
    effects = canonicalEffects(JSON.parse(listing.effects_json) as EffectId[]);
  } catch {
    effects = [];
  }

  const nextState: MutantGardenState = {
    ...loaded.state,
    bag: {
      ...loaded.state.bag,
      mutatedSeeds: mergeMutatedSeeds(loaded.state.bag.mutatedSeeds, listing.seed as AnySeedId, effects, listing.qty),
    },
    rev: loaded.state.rev + 1,
    updatedAt: now,
  };
  await saveMutantGardenRow(db, ownerId, username, displayName, nextState);
  await db.prepare(`UPDATE mutant_seed_market SET qty = 0, status = 'CANCELLED' WHERE id = ?1`).bind(listing.id).run();

  return { ok: true, state: nextState, season: loaded.season };
}
