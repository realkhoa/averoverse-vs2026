/**
 * @file worker/pokemonTrade.ts
 * @brief Authenticated P2P Pokémon Marketplace and Wonder Trade pool backed by atomic Cloudflare D1 tables.
 */

import type {
  PokemonOwnedInstance,
  PokemonRarity,
  PokemonStatSpread,
  PokemonTradeListing,
  PokemonTrainerState,
} from '../shared/types';
import {
  computeScaledStats,
  createEmptyEvs,
  expForNextLevel,
  getDispatchedUidSet,
  normalizeTrainerState,
  resolvePokemonRarity,
  rollAbilityForDex,
  rollInitialTeraType,
  rollIvsForRarity,
  rollRandomNature,
} from '../src/pokemon/pokemonEngine';
import { loadOrCreatePokemonTrainer, savePokemonTrainer } from './pokemon';

/** @brief 5% PokéYen market fee deducted from P2P seller proceeds to curb currency inflation. */
export const POKEMON_TRADE_TAX_RATE = 0.05;

/** @brief Minimum asking price allowed on the P2P Pokémon Market. */
export const MIN_POKEMON_TRADE_PRICE = 1_000;

/** @brief Maximum asking price allowed on the P2P Pokémon Market. */
export const MAX_POKEMON_TRADE_PRICE = 100_000_000;

interface TradeListingRow {
  id: string;
  seller_id: string;
  seller_username: string;
  seller_display_name: string;
  pokemon_json: string;
  dex_id: number;
  pokemon_name: string;
  rarity: string;
  level: number;
  is_shiny: number;
  price_yen: number;
  created_at_ms: number;
  status: 'open' | 'sold' | 'cancelled';
}

interface WonderPoolRow {
  id: string;
  owner_id: string;
  owner_name: string;
  pokemon_json: string;
  rarity: string;
  created_at_ms: number;
  status: 'queued' | 'matched';
}

const WONDER_NPC_GIFT_TEMPLATES: ReadonlyArray<{
  dexId: number;
  name: string;
  types: string[];
  rarity: PokemonRarity;
  baseStats: PokemonStatSpread;
  move: { name: string; type: string; category: 'physical' | 'special'; power: number };
}> = [
  {
    dexId: 133,
    name: 'eevee',
    types: ['normal'],
    rarity: 'uncommon',
    baseStats: { hp: 55, atk: 55, def: 50, spa: 45, spd: 65, spe: 55 },
    move: { name: 'quick-attack', type: 'normal', category: 'physical', power: 40 },
  },
  {
    dexId: 280,
    name: 'ralts',
    types: ['psychic', 'fairy'],
    rarity: 'rare',
    baseStats: { hp: 28, atk: 25, def: 25, spa: 45, spd: 35, spe: 40 },
    move: { name: 'psybeam', type: 'psychic', category: 'special', power: 65 },
  },
  {
    dexId: 147,
    name: 'dratini',
    types: ['dragon'],
    rarity: 'epic',
    baseStats: { hp: 41, atk: 64, def: 45, spa: 50, spd: 50, spe: 50 },
    move: { name: 'dragon-pulse', type: 'dragon', category: 'special', power: 85 },
  },
  {
    dexId: 443,
    name: 'gible',
    types: ['dragon', 'ground'],
    rarity: 'epic',
    baseStats: { hp: 58, atk: 70, def: 45, spa: 40, spd: 45, spe: 42 },
    move: { name: 'earthquake', type: 'ground', category: 'physical', power: 100 },
  },
  {
    dexId: 58,
    name: 'growlithe',
    types: ['fire'],
    rarity: 'uncommon',
    baseStats: { hp: 55, atk: 70, def: 45, spa: 70, spd: 50, spe: 60 },
    move: { name: 'flamethrower', type: 'fire', category: 'special', power: 90 },
  },
  {
    dexId: 131,
    name: 'lapras',
    types: ['water', 'ice'],
    rarity: 'rare',
    baseStats: { hp: 130, atk: 85, def: 80, spa: 85, spd: 95, spe: 60 },
    move: { name: 'ice-beam', type: 'ice', category: 'special', power: 90 },
  },
];

let tradeSchemaReady = false;

/**
 * @brief Ensures D1 tables `pokemon_trade_listings` and `pokemon_wonder_pool` exist idempotently.
 * @param db Cloudflare D1 database binding.
 */
export async function ensurePokemonTradeSchema(db: D1Database): Promise<void> {
  if (tradeSchemaReady) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS pokemon_trade_listings (
          id TEXT PRIMARY KEY,
          seller_id TEXT NOT NULL,
          seller_username TEXT NOT NULL,
          seller_display_name TEXT NOT NULL,
          pokemon_json TEXT NOT NULL,
          dex_id INTEGER NOT NULL,
          pokemon_name TEXT NOT NULL,
          rarity TEXT NOT NULL,
          level INTEGER NOT NULL,
          is_shiny INTEGER NOT NULL,
          price_yen INTEGER NOT NULL,
          created_at_ms INTEGER NOT NULL,
          status TEXT NOT NULL
        )`,
      )
      .run();
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS pokemon_wonder_pool (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          owner_name TEXT NOT NULL,
          pokemon_json TEXT NOT NULL,
          rarity TEXT NOT NULL,
          created_at_ms INTEGER NOT NULL,
          status TEXT NOT NULL
        )`,
      )
      .run();
    tradeSchemaReady = true;
  } catch {
    // Retry on next D1 interaction
  }
}

/**
 * @brief Sanitizes an incoming Pokémon instance for trade/transfer while preserving its 3-day breeding cooldown.
 * @param rawMon Raw owned Pokémon object parsed from D1 JSON or seller PC Box.
 * @return Normalized transferable `PokemonOwnedInstance`.
 */
function prepareTransferredPokemon(rawMon: PokemonOwnedInstance): PokemonOwnedInstance {
  const rarity = resolvePokemonRarity(rawMon.dexId, rawMon.baseStats, rawMon.rarity);
  return {
    ...rawMon,
    hp: rawMon.maxHp,
    status: null,
    statusTurns: 0,
    isFavorite: false,
    isMega: false,
    rarity,
    // Strictly preserve parent breeding cooldown so trading back and forth cannot bypass the 3-day cooldown
    breedCooldownUntilMs: rawMon.breedCooldownUntilMs,
  };
}

/**
 * @brief Validates that the target Box Pokémon can legally be placed into trade/Wonder Trade escrow.
 * @param trainer Authoritative seller/trader state.
 * @param boxIndex Index inside `trainer.box`.
 * @return Error string or null when tradable.
 */
function validateTradableBoxPokemon(trainer: PokemonTrainerState, boxIndex: number): string | null {
  if (!Number.isInteger(boxIndex) || boxIndex < 0 || boxIndex >= trainer.box.length) {
    return 'Vị trí Pokémon trong PC Box không hợp lệ.';
  }
  const mon = trainer.box[boxIndex]!;
  if (mon.isFavorite) {
    return `${mon.name.toUpperCase()} đang khóa Favorite (🔒) — hãy mở khóa trước khi giao dịch.`;
  }
  if (mon.isMega) {
    return `${mon.name.toUpperCase()} đang Mega Evolution, không thể giao dịch.`;
  }
  if (getDispatchedUidSet(trainer).has(mon.uid)) {
    return `${mon.name.toUpperCase()} đang đi Dispatch, hãy nhận về trước khi giao dịch.`;
  }
  return null;
}

/**
 * @brief Lists active open P2P Pokémon Marketplace listings ordered newest first.
 * @param db Cloudflare D1 database binding.
 * @return Array of open `PokemonTradeListing` items.
 */
export async function listOpenPokemonTrades(db: D1Database): Promise<PokemonTradeListing[]> {
  await ensurePokemonTradeSchema(db);
  const { results } = await db
    .prepare(
      'SELECT id, seller_id, seller_username, seller_display_name, pokemon_json, dex_id, pokemon_name, rarity, level, is_shiny, price_yen, created_at_ms, status FROM pokemon_trade_listings WHERE status = ?1 ORDER BY created_at_ms DESC LIMIT 60',
    )
    .bind('open')
    .all<TradeListingRow>();

  const out: PokemonTradeListing[] = [];
  for (const row of results ?? []) {
    if (row.status !== 'open') continue;
    try {
      const pokemon = JSON.parse(row.pokemon_json) as PokemonOwnedInstance;
      out.push({
        id: row.id,
        sellerId: row.seller_id,
        sellerUsername: row.seller_username,
        sellerDisplayName: row.seller_display_name || row.seller_username,
        pokemon,
        dexId: row.dex_id,
        pokemonName: row.pokemon_name,
        rarity: (row.rarity as PokemonRarity) || 'common',
        level: row.level,
        isShiny: row.is_shiny === 1,
        priceYen: row.price_yen,
        createdAtMs: row.created_at_ms,
        status: row.status,
      });
    } catch {
      // Skip corrupt listing JSON cleanly
    }
  }
  return out.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

/**
 * @brief Places one Pokémon from an authenticated player's PC Box into P2P D1 escrow for PokéYen.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Authenticated seller ID.
 * @param username Seller handle.
 * @param displayName Seller display name.
 * @param boxIndex Target index inside seller's `box`.
 * @param priceYenRaw Asking price in PokéYen (`1,000..100,000,000`).
 * @param nowMs Current epoch milliseconds.
 * @return Updated trainer state, open listings, and status log.
 */
export async function createPokemonTradeListing(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  boxIndex: number,
  priceYenRaw: number,
  nowMs: number = Date.now(),
): Promise<{
  ok: boolean;
  trainer: PokemonTrainerState;
  listings: PokemonTradeListing[];
  actionLog: string;
}> {
  await ensurePokemonTradeSchema(db);
  const trainer = await loadOrCreatePokemonTrainer(db, ownerId, username, displayName);
  const priceYen = Math.floor(priceYenRaw);
  if (!Number.isFinite(priceYen) || priceYen < MIN_POKEMON_TRADE_PRICE || priceYen > MAX_POKEMON_TRADE_PRICE) {
    return {
      ok: false,
      trainer,
      listings: await listOpenPokemonTrades(db),
      actionLog: `Giá niêm yết phải từ ¥${MIN_POKEMON_TRADE_PRICE.toLocaleString('en-US')} đến ¥${MAX_POKEMON_TRADE_PRICE.toLocaleString('en-US')}.`,
    };
  }

  const invalidReason = validateTradableBoxPokemon(trainer, boxIndex);
  if (invalidReason) {
    return {
      ok: false,
      trainer,
      listings: await listOpenPokemonTrades(db),
      actionLog: invalidReason,
    };
  }

  const nextBox = [...trainer.box];
  const [escrowRaw] = nextBox.splice(boxIndex, 1);
  const escrowMon = prepareTransferredPokemon(escrowRaw!);
  const listingId = `pkmn-trade-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  await db
    .prepare(
      `INSERT INTO pokemon_trade_listings
       (id, seller_id, seller_username, seller_display_name, pokemon_json, dex_id, pokemon_name, rarity, level, is_shiny, price_yen, created_at_ms, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
    )
    .bind(
      listingId,
      ownerId,
      username,
      displayName,
      JSON.stringify(escrowMon),
      escrowMon.dexId,
      escrowMon.name,
      escrowMon.rarity ?? 'common',
      escrowMon.level,
      escrowMon.isShiny ? 1 : 0,
      priceYen,
      nowMs,
      'open',
    )
    .run();

  const log = `🏪 Đã treo bán ${escrowMon.name.toUpperCase()} Lv.${escrowMon.level} giá ¥${priceYen.toLocaleString('en-US')} lên Chợ P2P (phí sàn 5% khi bán thành công).`;
  const nextTrainer: PokemonTrainerState = {
    ...trainer,
    box: nextBox,
    logs: [log, ...(trainer.logs ?? [])].slice(0, 30),
  };
  await savePokemonTrainer(db, ownerId, username, displayName, nextTrainer);

  return {
    ok: true,
    trainer: nextTrainer,
    listings: await listOpenPokemonTrades(db),
    actionLog: log,
  };
}

/**
 * @brief Atomically purchases an open P2P Pokémon listing, deducts 5% fee, transfers creature with cooldown preserved, and credits seller.
 * @param db Cloudflare D1 database binding.
 * @param buyerOwnerId Authenticated buyer ID.
 * @param buyerUsername Buyer handle.
 * @param buyerDisplayName Buyer display name.
 * @param listingId Target P2P trade listing ID.
 * @return Result with HTTP status hint (`statusCode`), updated buyer state, listings, and log.
 */
export async function buyPokemonTradeListing(
  db: D1Database,
  buyerOwnerId: string,
  buyerUsername: string,
  buyerDisplayName: string,
  listingId: string,
): Promise<{
  ok: boolean;
  statusCode: number;
  trainer: PokemonTrainerState;
  listings: PokemonTradeListing[];
  actionLog: string;
}> {
  await ensurePokemonTradeSchema(db);
  const buyer = await loadOrCreatePokemonTrainer(db, buyerOwnerId, buyerUsername, buyerDisplayName);

  const row = await db
    .prepare(
      'SELECT id, seller_id, seller_username, seller_display_name, pokemon_json, dex_id, pokemon_name, rarity, level, is_shiny, price_yen, created_at_ms, status FROM pokemon_trade_listings WHERE id = ?1 LIMIT 1',
    )
    .bind(listingId)
    .first<TradeListingRow>();

  if (!row) {
    return {
      ok: false,
      statusCode: 404,
      trainer: buyer,
      listings: await listOpenPokemonTrades(db),
      actionLog: 'Không tìm thấy đơn bán Pokémon này.',
    };
  }
  if (row.status !== 'open') {
    return {
      ok: false,
      statusCode: 409,
      trainer: buyer,
      listings: await listOpenPokemonTrades(db),
      actionLog: 'Pokémon này vừa được mua hoặc đã bị hủy bởi người bán!',
    };
  }
  if (row.seller_id === buyerOwnerId) {
    return {
      ok: false,
      statusCode: 400,
      trainer: buyer,
      listings: await listOpenPokemonTrades(db),
      actionLog: 'Không thể tự mua Pokémon của chính bạn — hãy dùng nút [Hủy bán].',
    };
  }
  if (buyer.yen < row.price_yen) {
    return {
      ok: false,
      statusCode: 400,
      trainer: buyer,
      listings: await listOpenPokemonTrades(db),
      actionLog: `Không đủ PokéYen (cần ¥${row.price_yen.toLocaleString('en-US')}, hiện có ¥${buyer.yen.toLocaleString('en-US')}).`,
    };
  }

  // Atomic CAS claim prevents double-buy race conditions across simultaneous HTTP callers
  const casUpdate = await db
    .prepare('UPDATE pokemon_trade_listings SET status = ?1 WHERE id = ?2 AND status = ?3')
    .bind('sold', row.id, 'open')
    .run();
  if (casUpdate.meta?.changes === 0) {
    return {
      ok: false,
      statusCode: 409,
      trainer: buyer,
      listings: await listOpenPokemonTrades(db),
      actionLog: 'Pokémon này vừa được người chơi khác mua trước tích tắc!',
    };
  }

  const parsedMon = JSON.parse(row.pokemon_json) as PokemonOwnedInstance;
  const deliveredMon = prepareTransferredPokemon(parsedMon);

  const buyerLog = `🤝 Mua thành công ${deliveredMon.isShiny ? '★ ' : ''}${deliveredMon.name.toUpperCase()} Lv.${deliveredMon.level} từ @${row.seller_username} (-¥${row.price_yen.toLocaleString('en-US')}) -> PC Box!`;
  const nextBuyer = normalizeTrainerState({
    ...buyer,
    yen: buyer.yen - row.price_yen,
    box: [...buyer.box, deliveredMon],
    caughtDexIds: Array.from(new Set([...buyer.caughtDexIds, deliveredMon.dexId])),
    logs: [buyerLog, ...(buyer.logs ?? [])].slice(0, 30),
  });
  await savePokemonTrainer(db, buyerOwnerId, buyerUsername, buyerDisplayName, nextBuyer);

  // Credit seller net proceeds (after 5% anti-inflation tax)
  const tax = Math.floor(row.price_yen * POKEMON_TRADE_TAX_RATE);
  const payout = Math.max(1, row.price_yen - tax);
  const sellerState = await loadOrCreatePokemonTrainer(
    db,
    row.seller_id,
    row.seller_username,
    row.seller_display_name,
  );
  const sellerLog = `💰 Đã bán ${deliveredMon.name.toUpperCase()} Lv.${deliveredMon.level} cho @${buyerUsername}: +¥${payout.toLocaleString('en-US')} (đã trừ 5% phí sàn ¥${tax.toLocaleString('en-US')})!`;
  const nextSeller: PokemonTrainerState = {
    ...sellerState,
    yen: sellerState.yen + payout,
    logs: [sellerLog, ...(sellerState.logs ?? [])].slice(0, 30),
  };
  await savePokemonTrainer(db, row.seller_id, row.seller_username, row.seller_display_name, nextSeller);

  return {
    ok: true,
    statusCode: 200,
    trainer: nextBuyer,
    listings: await listOpenPokemonTrades(db),
    actionLog: buyerLog,
  };
}

/**
 * @brief Cancels the caller's open P2P Pokémon listing atomically and returns the Pokémon to their PC Box.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Authenticated seller ID.
 * @param username Seller handle.
 * @param displayName Seller display name.
 * @param listingId Target P2P listing ID.
 * @return Updated trainer state, listings, and status log.
 */
export async function cancelPokemonTradeListing(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  listingId: string,
): Promise<{
  ok: boolean;
  trainer: PokemonTrainerState;
  listings: PokemonTradeListing[];
  actionLog: string;
}> {
  await ensurePokemonTradeSchema(db);
  const trainer = await loadOrCreatePokemonTrainer(db, ownerId, username, displayName);

  const row = await db
    .prepare(
      'SELECT id, seller_id, seller_username, seller_display_name, pokemon_json, dex_id, pokemon_name, rarity, level, is_shiny, price_yen, created_at_ms, status FROM pokemon_trade_listings WHERE id = ?1 LIMIT 1',
    )
    .bind(listingId)
    .first<TradeListingRow>();

  if (!row || row.seller_id !== ownerId) {
    return {
      ok: false,
      trainer,
      listings: await listOpenPokemonTrades(db),
      actionLog: 'Bạn không phải chủ đơn bán hoặc đơn này không tồn tại.',
    };
  }
  if (row.status !== 'open') {
    return {
      ok: false,
      trainer,
      listings: await listOpenPokemonTrades(db),
      actionLog: 'Đơn này đã được bán hoặc hủy trước đó.',
    };
  }

  const casCancel = await db
    .prepare('UPDATE pokemon_trade_listings SET status = ?1 WHERE id = ?2 AND status = ?3 AND seller_id = ?4')
    .bind('cancelled', row.id, 'open', ownerId)
    .run();
  if (casCancel.meta?.changes === 0) {
    return {
      ok: false,
      trainer,
      listings: await listOpenPokemonTrades(db),
      actionLog: 'Không thể hủy đơn vì giao dịch vừa hoàn tất.',
    };
  }

  const restoredMon = prepareTransferredPokemon(JSON.parse(row.pokemon_json) as PokemonOwnedInstance);
  const log = `↩️ Đã hủy bán và nhận lại ${restoredMon.name.toUpperCase()} Lv.${restoredMon.level} vào PC Box.`;
  const nextTrainer: PokemonTrainerState = {
    ...trainer,
    box: [...trainer.box, restoredMon],
    logs: [log, ...(trainer.logs ?? [])].slice(0, 30),
  };
  await savePokemonTrainer(db, ownerId, username, displayName, nextTrainer);

  return {
    ok: true,
    trainer: nextTrainer,
    listings: await listOpenPokemonTrades(db),
    actionLog: log,
  };
}

/**
 * @brief Generates a randomized NPC Wonder Trade gift Pokémon when no queued peer pool offer is available.
 * @param rng Random generator in `[0, 1)`.
 * @param nowMs Epoch timestamp in milliseconds.
 * @return Generated `PokemonOwnedInstance` ready for trainer's PC Box.
 */
function buildNpcWonderGiftPokemon(rng: () => number = Math.random, nowMs: number = Date.now()): PokemonOwnedInstance {
  const tpl = WONDER_NPC_GIFT_TEMPLATES[Math.floor(rng() * WONDER_NPC_GIFT_TEMPLATES.length)] ?? WONDER_NPC_GIFT_TEMPLATES[0]!;
  const level = 10 + Math.floor(rng() * 31);
  const nature = rollRandomNature(rng);
  const ivs = rollIvsForRarity(tpl.rarity, rng);
  const evs = createEmptyEvs();
  const isShiny = rng() < 1 / 128;
  const scaled = computeScaledStats(tpl.baseStats, level, nature, ivs, evs, tpl.rarity);

  return {
    uid: `wonder-npc-${tpl.dexId}-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    dexId: tpl.dexId,
    name: tpl.name,
    types: [...tpl.types],
    teraType: rollInitialTeraType(tpl.types, rng),
    rarity: tpl.rarity,
    nature,
    ability: rollAbilityForDex(tpl.dexId, rng),
    ivs,
    evs,
    isShiny,
    status: null,
    statusTurns: 0,
    level,
    exp: 0,
    nextLevelExp: expForNextLevel(level),
    hp: scaled.maxHp,
    maxHp: scaled.maxHp,
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
    baseStats: { ...tpl.baseStats },
    moves: [
      {
        name: tpl.move.name,
        type: tpl.move.type,
        category: tpl.move.category,
        power: tpl.move.power,
        accuracy: 100,
        pp: 20,
        maxPp: 20,
      },
    ],
  };
}

/**
 * @brief Exchanges a Box Pokémon through the global Wonder Trade pool, matching another player's queued Pokémon or generating a fallback gift.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Authenticated trainer ownerId.
 * @param username Trainer handle.
 * @param displayName Trainer display name.
 * @param boxIndex Target index inside `trainer.box`.
 * @param rng Optional deterministic RNG.
 * @param nowMs Current epoch milliseconds.
 * @return Result containing updated trainer, received Pokémon, partner source label, and log.
 */
export async function wonderTradePokemon(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  boxIndex: number,
  rng: () => number = Math.random,
  nowMs: number = Date.now(),
): Promise<{
  ok: boolean;
  trainer: PokemonTrainerState;
  receivedPokemon: PokemonOwnedInstance | null;
  partnerName: string | null;
  actionLog: string;
}> {
  await ensurePokemonTradeSchema(db);
  const trainer = await loadOrCreatePokemonTrainer(db, ownerId, username, displayName);
  const invalidReason = validateTradableBoxPokemon(trainer, boxIndex);
  if (invalidReason) {
    return {
      ok: false,
      trainer,
      receivedPokemon: null,
      partnerName: null,
      actionLog: invalidReason,
    };
  }

  const nextBox = [...trainer.box];
  const [offeredRaw] = nextBox.splice(boxIndex, 1);
  const offeredMon = prepareTransferredPokemon(offeredRaw!);

  // Search queued peer entries excluding caller's own submissions
  const poolRes = await db
    .prepare(
      'SELECT id, owner_id, owner_name, pokemon_json, rarity, created_at_ms, status FROM pokemon_wonder_pool WHERE status = ?1 AND owner_id != ?2 LIMIT 20',
    )
    .bind('queued', ownerId)
    .all<WonderPoolRow>();

  const candidates = (poolRes.results ?? []).filter((r) => r.status === 'queued' && r.owner_id !== ownerId);
  let receivedMon: PokemonOwnedInstance | null = null;
  let partnerName: string | null = null;

  if (candidates.length > 0) {
    const picked = candidates[Math.floor(rng() * candidates.length)] ?? candidates[0]!;
    const matchUpdate = await db
      .prepare('UPDATE pokemon_wonder_pool SET status = ?1 WHERE id = ?2 AND status = ?3')
      .bind('matched', picked.id, 'queued')
      .run();
    if ((matchUpdate.meta?.changes ?? 0) > 0) {
      try {
        receivedMon = prepareTransferredPokemon(JSON.parse(picked.pokemon_json) as PokemonOwnedInstance);
        partnerName = picked.owner_name || 'Unknown Trainer';
      } catch {
        receivedMon = null;
      }
    }
  }

  if (!receivedMon) {
    receivedMon = buildNpcWonderGiftPokemon(rng, nowMs);
    partnerName = 'Professor Oak Wonder Relay';
  }

  // Enqueue the player's offered Pokémon for the next peer Wonder Trader
  const poolId = `wonder-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  await db
    .prepare(
      `INSERT INTO pokemon_wonder_pool
       (id, owner_id, owner_name, pokemon_json, rarity, created_at_ms, status)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
    )
    .bind(
      poolId,
      ownerId,
      displayName || username,
      JSON.stringify(offeredMon),
      offeredMon.rarity ?? 'common',
      nowMs,
      'queued',
    )
    .run();

  const log = `🎲 WONDER TRADE! Gửi ${offeredMon.name.toUpperCase()} Lv.${offeredMon.level} ⇄ Nhận ${receivedMon.isShiny ? '★ SHINY ' : ''}${receivedMon.name.toUpperCase()} Lv.${receivedMon.level} từ ${partnerName}!`;
  const nextTrainer = normalizeTrainerState({
    ...trainer,
    box: [...nextBox, receivedMon],
    caughtDexIds: Array.from(new Set([...trainer.caughtDexIds, receivedMon.dexId])),
    logs: [log, ...(trainer.logs ?? [])].slice(0, 30),
  });
  await savePokemonTrainer(db, ownerId, username, displayName, nextTrainer);

  return {
    ok: true,
    trainer: nextTrainer,
    receivedPokemon: receivedMon,
    partnerName,
    actionLog: log,
  };
}
