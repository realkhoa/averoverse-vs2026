import { describe, it, expect, vi } from 'vitest';
import { getStockBoardLive, inspectStockSymbolLive, resetStockLiveCaches } from '../worker/stock';
import {
  classifyFeedSentiment,
  fetchCommunityFeedsLive,
  matchesTickerKeyword,
  parseRssFeedItems,
  parseSimplizeNewsItems,
  resetStockFeedCaches,
} from '../worker/stockFeeds';
import {
  applyLivePriceToCandles,
  computeBollingerSeries,
  computeRsiSeries,
  computeSmaSeries,
} from '../src/stock/StockChart';
import { evaluateStockAlerts } from '../src/stock/StockExtras';
import { hasCustomizedLocalCollections } from '../src/stock/useStockCollections';
import { normalizeWatchlistCollections } from '../worker/stockCommunity';
import { collectFileNodes } from '../src/components/QuickOpenModal';
import { parseVpsIndexItem } from '../shared/vpsParser';
import {
  handleBuildRequest,
  handleConsoleCommand,
  handleRequest,
  handleScheduled,
  BidaRoomDO,
  ChatRoomDO,
  GameSessionDO,
  PokemonArenaDO,
  type Env,
} from '../worker/index';
import type { BidaRoomSnapshot, BidaServerEvent } from '../shared/bidaTypes';
import type {
  PokeArenaClientMessage,
  PokeArenaRoomSnapshot,
  PokeArenaServerEvent,
  PokeArenaSlotConfig,
} from '../shared/pokeArenaTypes';
import type {
  AdminDirectGrantResponse,
  AdminPlayerInspectResponse,
  CommunityEventClaimResponse,
  CommunityEventsOverviewResponse,
  EventCatalogResponse,
} from '../shared/eventTypes';
import {
  claimCommunityEventReward,
  getCommunityEventsOverview,
  saveCommunityEvent,
} from '../worker/events';
import { DEFAULT_POKEARENA_RULES } from '../src/pokemon/pokeArenaTiers';
import {
  DROPBOX_TTL_MS,
  purgeExpiredDropboxFiles,
  resolveDropboxDownload,
  saveDropboxFile,
} from '../worker/dropbox';
import {
  buildFfmpegArgs,
  buildOutputFileName,
  defaultTargetForInput,
  detectMediaKind,
  getOutputFormatSpec,
  OUTPUT_FORMATS,
} from '../src/converter/mediaFormats';
import {
  generateSalt,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../worker/auth';
import type {
  AuthResponse,
  BuildResponse,
  ConsoleCommandResponse,
  DropboxFileItem,
  SolutionResponse,
  WorkerHealthResponse,
} from '../shared/types';
import { computeCursorLineCol } from '../src/components/EditorWell';
import { LINGUA_HOME_URL, normalizeLinguaUrl } from '../src/pages/Lingua';
import {
  parseLinguaArticleHtml,
  parseLinguaIndexHtml,
  resetLinguaCaches,
  sanitizeLinguaSlug,
} from '../worker/lingua';
import { findNode } from '../src/App';
import { buildQueryString } from '../src/utils/urlState';
import {
  computeBuyPrice,
  computeDynamicServerBaseline,
  MARKET_CEILING,
  MARKET_FLOOR_1,
  MARKET_FLOOR_2,
  settleItemCyclePrice,
} from '../src/market/marketEngine';
import { createInitialBotGardenState, GARDEN_BOT_PROFILES } from '../worker/bots';
import {
  advanceOneCycle,
  applyGardenActionPure,
  buyMissingCoopMaterials,
  buyMissingCowMaterials,
  buyMissingDuckMaterials,
  CHICKEN_SPECIES,
  cleanCowBarn,
  clearCropFromPlot,
  computeCropPlotRoi,
  computeExpandPlotPrice,
  computeHarvestUnitPrice,
  computeMissingCoopMaterialsCost,
  computeMissingCowMaterialsCost,
  computeMissingDuckMaterialsCost,
  computePlotPlantCapacity,
  computeSoilSensorTelemetry,
  COOP_BUILD_CYCLES,
  COOP_INCUBATE_CYCLES,
  COOP_INCUBATE_EGGS,
  COW_BARN_MATERIALS,
  COW_BUILD_CYCLES,
  COW_CHEESE_RECIPES,
  COW_LABOR_AND_EXTRAS_COST,
  COW_MARKET_PRODUCTS,
  craftMulchFromRiceHusk,
  createInitialGardenState,
  CROPS,
  DUCK_BUILD_CYCLES,
  DUCK_INCUBATE_CYCLES,
  DUCK_INCUBATE_EGGS,
  DUCK_SPECIES,
  estimateHarvestWeightKg,
  estimateSeedHarvestCount,
  expandChickenCoopSlot,
  expandCowBarnSlot,
  expandDuckCoopSlot,
  expandFishPondCage,
  feedChickenSlot,
  feedCowSlot,
  feedDuckSlot,
  feedFishCage,
  FISH_SPECIES,
  formatCropHarvestStages,
  getAvailableFreshMilkKg,
  getChickenCoopState,
  getCoopSlots,
  getCowBarnState,
  getCropStageMilestones,
  getDuckCoopState,
  getDuckSlots,
  getFarmWorkerState,
  getFishPondCages,
  getFishPondState,
  getPlotPlantCount,
  getSeedsPerPlant,
  harvestChickenSlot,
  harvestCowCheeseBatch,
  harvestDuckSlot,
  harvestFishCage,
  hireFarmWorker,
  PLOT_ATTACHMENTS,
  resolveMatureCheeseKind,
  selectBestRoiCropForPlot,
  setCowAutoCheeseTarget,
  setPlotWorkerConfig,
  startChickenCoopConstruction,
  startChickenIncubation,
  startCowBarnConstruction,
  startCowCheeseBatch,
  startDuckCoopConstruction,
  startDuckIncubation,
  startFishPondConstruction,
  startFishPondPumping,
  stockChickenSlot,
  stockCowSlot,
  stockDuckSlot,
  stockFishCage,
  toggleFarmWorkerAutoRenew,
  toggleFarmWorkerTask,
  transferShippingBinToFridge,
  treatFishPondSeasonWater,
  treatNewFishPond,
} from '../src/garden/gardenEngine';
import { hasDedicatedCropIcon, toSafeIconUrl, toSafeSvgDataUri } from '../src/garden/CropIcon';
import {
  collectWorldTrap,
  DEFAULT_WORLD_ITEMS,
  deployWorldTrap,
  getWorldState,
  performWorldActivity,
  shipWorldBagToBin,
} from '../src/garden/worldEngine';
import {
  applyRestaurantSurface,
  assistRestaurantTable,
  assignStaffToSlot,
  autoRestockRestaurantFromMarket,
  buyIngredientIntoFridge,
  buyRestaurantAsset,
  buyRestaurantDecor,
  buyRestaurantSurface,
  computeRestaurantRoiDashboard,
  createInitialRestaurantState,
  ensureStaffRecruitmentPool,
  expandRestaurantFloor,
  getBaristaSlotCapacity,
  getChefSlotCapacity,
  getDishMasteryInfo,
  getFridgeUsedCount,
  getRestaurantAmbienceOverview,
  getRestaurantBaselineSummary,
  getRestaurantIngredientCatalog,
  getRestaurantState,
  getStationSlotBoard,
  hireStaffCandidate,
  MAX_ACTIVE_MENU,
  MAX_TIP_RATE,
  prioritizeRestaurantOrder,
  RESTAURANT_DISHES,
  saveRestaurantLayout,
  sellRestaurantAsset,
  setRestaurantDailySpecial,
  setRestaurantOperatingStatus,
  settleRestaurantCycle,
  simulateRestaurantDuration,
  stepRestaurantSimulation,
  toggleMenuDish,
  toggleStaffShiftWithResult,
} from '../src/restaurant/restaurantEngine';
import {
  BISTRO_EXPANSION_TIERS,
  BUILD_ASSET_BY_ID,
  BistroAgentSimulator,
  buildColliderGrid,
  computeBistroAmbience,
  computeFloorConnectedMask,
  computeFurnitureConnectMask,
  computeTableDecorAuras,
  createDefaultBistroLayout,
  findPathAStar,
  getDiningTableAnchors,
  getExpectedInteractSlotsForItem,
  getLayoutGridSize,
  hitPointToSubCell,
  normalizeBistroLayout,
  resolveDiningTableChairPairs,
  validateBistroLayout,
  worldToGrid,
} from '../src/restaurant/bistroSpatialEngine';
import { executeRestaurantAction } from '../worker/restaurant';
import {
  DAY_CYCLE_MS,
  EFFECTS,
  EVENTS,
  GREENHOUSE_MUTATION,
  GREENHOUSE_PRICES,
  MAX_EFFECT_STACK,
  NURSERY_BASE_COST,
  PLANT_THIRST_MS,
  SEED_CATALYST_PRICE,
  SEED_MAKER_DURATION_MS,
  SEED_MAKER_MAX_JOBS,
  SEED_MAKER_YIELD,
  SEEDS,
  STARTING_COINS,
  STARTING_SEEDS,
  TREES,
} from '../src/mutant/mutantCatalog';
import {
  applyMutantGardenAction,
  canonicalEffects,
  computeNaturalMutationWeight,
  createInitialMutantGarden,
  cropSellPrice,
  dayPhaseAt,
  effectById,
  effectsMultiplier,
  inverseMutationScale,
  plotSynergyAt,
  rollPlantingEffects,
  seasonAt,
  settleMutantGarden,
  weatherEffects,
} from '../src/mutant/mutantEngine';
import {
  CELL_WIDTH,
  renderEmptyCellAscii,
  renderPlotCellAscii,
  renderTreeCellAscii,
} from '../src/mutant/mutantAscii';

/**
 * @file tests/worker.test.ts
 * @brief Unit tests for the Cloudflare Worker API, D1 authentication, and Visual Studio 2026 shell helpers.
 */

interface StoredUserRow {
  id: string;
  username: string;
  email: string;
  display_name: string;
  password_hash: string;
  salt: string;
  created_at: string;
}

interface StoredRoomRow {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
  password_hash?: string | null;
  password_salt?: string | null;
}

/**
 * @brief Creates an in-memory mock D1Database supporting the users and chat_rooms table queries.
 * @return Mocked D1Database instance.
 */
function createMockD1(): D1Database {
  const rows: StoredUserRow[] = [];
  const rooms: StoredRoomRow[] = [
    {
      id: 'general',
      name: 'general',
      created_by: 'system',
      created_at: '2026-11-27T00:00:00Z',
      password_hash: null,
      password_salt: null,
    },
  ];
  const chatRoomMigrations = new Set<string>();
  const world = { anchor_ms: Date.now(), cycle_offset: 0 };
  const gardens = new Map<
    string,
    { owner_id: string; username: string; display_name: string; state_json: string; last_world_cycle: number; updated_at: string }
  >();
  const mutantGardens = new Map<
    string,
    { owner_id: string; username: string; display_name: string; state_json: string; rev: number; updated_at: string }
  >();
  const dropboxFiles = new Map<
    string,
    {
      id: string;
      owner_id: string;
      owner_username: string;
      file_name: string;
      content_type: string;
      size_bytes: number;
      r2_key: string;
      created_at_ms: number;
      expires_at_ms: number;
      pin_code: string | null;
    }
  >();
  const stockComments: Array<{
    id: string;
    symbol: string;
    author_id: string;
    author_name: string;
    sentiment: string;
    body: string;
    created_at: string;
  }> = [];
  const stockPortfolios = new Map<
    string,
    {
      owner_id: string;
      cash_vnd: number;
      positions_json: string;
      orders_json: string;
      updated_at: string;
    }
  >();
  const stockWatchlists = new Map<
    string,
    {
      owner_id: string;
      active_collection_id: string;
      collections_json: string;
      updated_at: string;
    }
  >();
  const pokemonTrainers = new Map<
    string,
    {
      owner_id: string;
      username: string;
      display_name: string;
      state_json: string;
      updated_at: string;
    }
  >();
  const mutantMarketListings = new Map<
    string,
    {
      id: string;
      seller_id: string;
      seller_name: string;
      seed_id: string;
      qty: number;
      price_coins: number;
      created_at: string;
    }
  >();
  const worldRaids = new Map<
    string,
    {
      raid_id: string;
      boss_dex_id: number;
      boss_name: string;
      boss_title: string;
      boss_level: number;
      types_json: string;
      tera_type: string;
      max_hp: number;
      current_hp: number;
      started_at_ms: number;
      ends_at_ms: number;
      status: 'active' | 'defeated' | 'expired';
    }
  >();
  const raidContributions = new Map<
    string,
    {
      raid_id: string;
      owner_id: string;
      username: string;
      display_name: string;
      total_damage: number;
      hits_count: number;
      claimed: number;
      updated_at: string;
    }
  >();
  const pokemonTradeListings = new Map<
    string,
    {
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
  >();
  const pokemonWonderPool = new Map<
    string,
    {
      id: string;
      owner_id: string;
      owner_name: string;
      pokemon_json: string;
      rarity: string;
      created_at_ms: number;
      status: 'queued' | 'matched';
    }
  >();
  const communityEvents = new Map<
    string,
    {
      id: string;
      slug: string;
      title: string;
      subtitle: string;
      description: string;
      category: string;
      badge_text: string;
      banner_tone: string;
      enabled: number;
      sort_order: number;
      starts_at: string | null;
      ends_at: string | null;
      require_auth: number;
      direct_reward_json: string | null;
      quests_json: string;
      completion_bonus_json: string | null;
      created_by: string;
      created_at: string;
      updated_at: string;
      repeat_cycle: string;
    }
  >();
  const communityEventSeeds = new Set<string>();
  const communityEventClaims = new Map<
    string,
    {
      id: string;
      event_id: string;
      owner_id: string;
      username: string;
      display_name: string;
      claim_key: string;
      reward_json: string;
      claimed_at: string;
    }
  >();
  const serverLogs: Array<{
    id: number;
    actor: string;
    category: string;
    action: string;
    detail: string;
    colo: string;
    created_at: string;
  }> = [];
  const gardenCrops = Object.values(CROPS).map((crop, idx) => ({
    id: crop.id,
    name: crop.name,
    zone: crop.zone,
    harvest_cycles: crop.harvestCycles,
    seed_cycles: crop.seedCycles,
    spacing_cm: crop.spacingCm,
    packet_size: crop.packetSize,
    packet_price: crop.packetPrice,
    large_packet_price: crop.largePacketPrice,
    base_price_per_kg: crop.basePricePerKg,
    kg_per_plant: crop.kgPerPlant,
    needs_trellis: crop.needsTrellis ? 1 : 0,
    max_harvests: crop.maxHarvests,
    is_perennial: crop.isPerennial ? 1 : 0,
    icon_svg: null as string | null,
    icon_url: null as string | null,
    sort_order: idx + 1,
    enabled: 1,
  }));
  const gardenWorldItems = Object.values(DEFAULT_WORLD_ITEMS).map((item, idx) => ({
    id: item.id,
    name: item.name,
    category: item.category,
    unit: item.unit,
    base_price_vnd: item.basePriceVnd,
    min_qty: item.minQty,
    max_qty: item.maxQty,
    locations_json: JSON.stringify(item.locations),
    activities_json: JSON.stringify(item.activities),
    drop_weight: item.dropWeight,
    rainy_bonus: item.rainyBonus,
    dry_bonus: item.dryBonus,
    sort_order: idx + 1,
    enabled: 1,
  }));

  return {
    prepare(query: string) {
      let bound: unknown[] = [];
      const stmt = {
        bind(...args: unknown[]) {
          bound = args;
          return stmt;
        },
        async all<T>() {
          if (query.includes('FROM chat_rooms')) {
            return { results: rooms as unknown as T[] };
          }
          if (query.includes('FROM users')) {
            return {
              results: rows.map((r) => ({
                id: r.id,
                username: r.username,
                display_name: r.display_name,
                is_authenticated: 1,
              })) as unknown as T[],
            };
          }
          if (query.includes('FROM garden_states WHERE owner_id != ?1')) {
            const [selfId] = bound as [string];
            const list = Array.from(gardens.values()).filter((g) => g.owner_id !== selfId);
            return { results: list as unknown as T[] };
          }
          if (query.includes('FROM garden_states')) {
            return { results: Array.from(gardens.values()) as unknown as T[] };
          }
          if (query.includes('FROM mutant_gardens')) {
            return { results: Array.from(mutantGardens.values()) as unknown as T[] };
          }
          if (query.includes('FROM stock_portfolios')) {
            return { results: Array.from(stockPortfolios.values()) as unknown as T[] };
          }
          if (query.includes('FROM pokemon_trainers')) {
            return { results: Array.from(pokemonTrainers.values()) as unknown as T[] };
          }
          if (query.includes('FROM garden_crops')) {
            const active = gardenCrops
              .filter((c) => c.enabled === 1)
              .sort((a, b) => a.sort_order - b.sort_order);
            return { results: active as unknown as T[] };
          }
          if (query.includes('FROM garden_world_items')) {
            const active = gardenWorldItems
              .filter((w) => w.enabled === 1)
              .sort((a, b) => a.sort_order - b.sort_order);
            return { results: active as unknown as T[] };
          }
          if (query.includes('FROM server_logs')) {
            return { results: [...serverLogs].reverse() as unknown as T[] };
          }
          const q = query.replace(/\s+/g, ' ');
          if (q.includes('FROM dropbox_files WHERE expires_at_ms <= ?1')) {
            const [cutoff] = bound as [number];
            const expired = Array.from(dropboxFiles.values()).filter((r) => r.expires_at_ms <= cutoff);
            return { results: expired as unknown as T[] };
          }
          if (q.includes('FROM dropbox_files WHERE owner_id = ?1 AND expires_at_ms > ?2')) {
            const [ownerId, cutoff] = bound as [string, number];
            const owned = Array.from(dropboxFiles.values())
              .filter((r) => r.owner_id === ownerId && r.expires_at_ms > cutoff)
              .sort((a, b) => b.created_at_ms - a.created_at_ms);
            return { results: owned as unknown as T[] };
          }
          if (q.includes('FROM stock_comments WHERE symbol = ?1')) {
            const [symbol] = bound as [string];
            const matched = stockComments
              .filter((c) => c.symbol === symbol)
              .sort((a, b) => b.created_at.localeCompare(a.created_at));
            return { results: matched as unknown as T[] };
          }
          if (q.includes('FROM mutant_market_listings')) {
            const sorted = Array.from(mutantMarketListings.values()).sort((a, b) =>
              b.created_at.localeCompare(a.created_at),
            );
            return { results: sorted as unknown as T[] };
          }
          if (q.includes('FROM pokemon_world_raids')) {
            const sorted = Array.from(worldRaids.values()).sort((a, b) => b.started_at_ms - a.started_at_ms);
            return { results: sorted as unknown as T[] };
          }
          if (q.includes('FROM pokemon_raid_contributions WHERE raid_id = ?1')) {
            const [raidId] = bound as [string];
            const filtered = Array.from(raidContributions.values())
              .filter((r) => r.raid_id === raidId)
              .sort((a, b) => b.total_damage - a.total_damage);
            return { results: filtered as unknown as T[] };
          }
          if (q.includes('FROM pokemon_trade_listings WHERE status = ?1')) {
            const [status] = bound as [string];
            const filtered = Array.from(pokemonTradeListings.values())
              .filter((r) => r.status === status)
              .sort((a, b) => b.created_at_ms - a.created_at_ms);
            return { results: filtered as unknown as T[] };
          }
          if (q.includes('FROM pokemon_wonder_pool WHERE status = ?1 AND owner_id != ?2')) {
            const [status, excludedOwnerId] = bound as [string, string];
            const filtered = Array.from(pokemonWonderPool.values()).filter(
              (r) => r.status === status && r.owner_id !== excludedOwnerId,
            );
            return { results: filtered as unknown as T[] };
          }
          if (q.includes('FROM community_events WHERE enabled = 1')) {
            const list = Array.from(communityEvents.values())
              .filter((e) => e.enabled === 1)
              .sort((a, b) => a.sort_order - b.sort_order || b.created_at.localeCompare(a.created_at));
            return { results: list as unknown as T[] };
          }
          if (q.includes('FROM community_events')) {
            const list = Array.from(communityEvents.values()).sort(
              (a, b) => a.sort_order - b.sort_order || b.created_at.localeCompare(a.created_at),
            );
            return { results: list as unknown as T[] };
          }
          if (q.includes('FROM community_event_claims WHERE owner_id = ?1 AND event_id = ?2')) {
            const [ownerId, eventId] = bound as [string, string];
            const list = Array.from(communityEventClaims.values()).filter(
              (c) => c.owner_id === ownerId && c.event_id === eventId,
            );
            return { results: list as unknown as T[] };
          }
          if (q.includes('FROM community_event_claims WHERE owner_id = ?1')) {
            const [ownerId] = bound as [string];
            const list = Array.from(communityEventClaims.values()).filter((c) => c.owner_id === ownerId);
            return { results: list as unknown as T[] };
          }
          if (q.includes('FROM community_event_claims GROUP BY event_id')) {
            const counts = new Map<string, number>();
            for (const c of communityEventClaims.values()) {
              counts.set(c.event_id, (counts.get(c.event_id) ?? 0) + 1);
            }
            const list = Array.from(counts.entries()).map(([event_id, total]) => ({ event_id, total }));
            return { results: list as unknown as T[] };
          }
          return { results: [] as T[] };
        },
        async first<T>() {
          const q = query.replace(/\s+/g, ' ');
          if (query.includes('FROM garden_world')) {
            return world as unknown as T;
          }
          if (query.includes('FROM garden_states WHERE owner_id = ?1')) {
            const [ownerId] = bound as [string];
            return (gardens.get(ownerId) ?? null) as unknown as T | null;
          }
          if (query.includes('FROM mutant_gardens WHERE owner_id = ?1')) {
            const [ownerId] = bound as [string];
            return (mutantGardens.get(ownerId) ?? null) as unknown as T | null;
          }
          if (q.includes('FROM stock_portfolios WHERE owner_id = ?1')) {
            const [ownerId] = bound as [string];
            return (stockPortfolios.get(ownerId) ?? null) as unknown as T | null;
          }
          if (q.includes('FROM stock_watchlists WHERE owner_id = ?1')) {
            const [ownerId] = bound as [string];
            return (stockWatchlists.get(ownerId) ?? null) as unknown as T | null;
          }
          if (q.includes('FROM pokemon_trainers WHERE owner_id = ?1')) {
            const [ownerId] = bound as [string];
            return (pokemonTrainers.get(ownerId) ?? null) as unknown as T | null;
          }
          if (q.includes('FROM pokemon_world_raids WHERE raid_id = ?1')) {
            const [raidId] = bound as [string];
            return (worldRaids.get(raidId) ?? null) as unknown as T | null;
          }
          if (q.includes('FROM pokemon_trade_listings WHERE id = ?1')) {
            const [listingId] = bound as [string];
            return (pokemonTradeListings.get(listingId) ?? null) as unknown as T | null;
          }
          if (q.includes('FROM community_events WHERE id = ?1')) {
            const [eventId] = bound as [string];
            return (communityEvents.get(eventId) ?? null) as unknown as T | null;
          }
          if (q.includes('SELECT id FROM community_events LIMIT 1')) {
            const firstEv = communityEvents.values().next().value;
            return (firstEv ? { id: firstEv.id } : null) as unknown as T | null;
          }
          if (q.includes('SELECT seed_id FROM community_event_seeds WHERE seed_id = ?1')) {
            const [seedId] = bound as [string];
            return (communityEventSeeds.has(seedId) ? { seed_id: seedId } : null) as unknown as T | null;
          }
          if (q.includes('FROM mutant_market_listings WHERE id = ?1')) {
            const [id] = bound as [string];
            return (mutantMarketListings.get(id) ?? null) as unknown as T | null;
          }
          if (q.includes('FROM dropbox_files WHERE id = ?1')) {
            const [id] = bound as [string];
            return (dropboxFiles.get(id) ?? null) as unknown as T | null;
          }
          if (query.includes('SELECT id FROM users')) {
            const [username, email] = bound as [string, string];
            const found = rows.find(
              (r) =>
                r.username.toLowerCase() === username.toLowerCase() ||
                r.email.toLowerCase() === email.toLowerCase(),
            );
            return (found ? { id: found.id } : null) as T | null;
          }
          if (query.includes('SELECT id, username, email')) {
            const [idOrUser, email] = bound as [string, string];
            const found = rows.find(
              (r) =>
                r.username.toLowerCase() === idOrUser.toLowerCase() ||
                r.email.toLowerCase() === email.toLowerCase(),
            );
            return (found ?? null) as T | null;
          }
          if (q.includes('SELECT migration_id FROM chat_room_migrations')) {
            const [migrationId] = bound as [string];
            return (chatRoomMigrations.has(migrationId) ? { migration_id: migrationId } : null) as T | null;
          }
          if (query.includes('SELECT id FROM chat_rooms')) {
            const [id, name] = bound as [string, string];
            const found = rooms.find(
              (r) => r.id === id || r.name.toLowerCase() === name.toLowerCase(),
            );
            return (found ? { id: found.id } : null) as T | null;
          }
          if (q.includes('FROM chat_rooms WHERE id = ?1')) {
            const [id] = bound as [string];
            const found = rooms.find((r) => r.id === id);
            return (found ?? null) as T | null;
          }
          return null;
        },
        async run() {
          const q = query.replace(/\s+/g, ' ').trim();
          if (query.startsWith('INSERT INTO users')) {
            const [id, username, email, display_name, password_hash, salt, created_at] =
              bound as [string, string, string, string, string, string, string];
            rows.push({ id, username, email, display_name, password_hash, salt, created_at });
          } else if (q.startsWith('INSERT OR IGNORE INTO chat_room_migrations')) {
            const [migrationId] = bound as [string, string];
            chatRoomMigrations.add(migrationId);
          } else if (q.startsWith('UPDATE chat_rooms SET password_hash = ?1, password_salt = ?2')) {
            const [hash, salt] = bound as [string, string];
            for (const room of rooms) {
              if (!room.password_hash) {
                room.password_hash = hash;
                room.password_salt = salt;
              }
            }
          } else if (query.startsWith('INSERT INTO chat_rooms')) {
            const [id, name, created_by, created_at, password_hash = null, password_salt = null] =
              bound as [string, string, string, string, string | null?, string | null?];
            rooms.push({ id, name, created_by, created_at, password_hash, password_salt });
          } else if (query.includes('UPDATE garden_world SET cycle_offset')) {
            world.cycle_offset += 1;
          } else if (query.includes('INSERT INTO garden_states')) {
            const [owner_id, username, display_name, state_json, last_world_cycle, updated_at] =
              bound as [string, string, string, string, number, string];
            gardens.set(owner_id, { owner_id, username, display_name, state_json, last_world_cycle, updated_at });
          } else if (query.includes('INSERT INTO mutant_gardens')) {
            const [owner_id, username, display_name, state_json, rev, updated_at] =
              bound as [string, string, string, string, number, string];
            mutantGardens.set(owner_id, { owner_id, username, display_name, state_json, rev, updated_at });
          } else if (query.includes('INSERT INTO pokemon_trainers')) {
            const [owner_id, username, display_name, state_json, updated_at] =
              bound as [string, string, string, string, string];
            pokemonTrainers.set(owner_id, { owner_id, username, display_name, state_json, updated_at });
          } else if (query.startsWith('INSERT INTO garden_crops')) {
            const [
              id,
              name,
              zone,
              harvest_cycles,
              seed_cycles,
              spacing_cm,
              packet_size,
              packet_price,
              large_packet_price,
              base_price_per_kg,
              kg_per_plant,
              needs_trellis,
              max_harvests,
              is_perennial,
              sort_order,
            ] = bound as [
              string,
              string,
              'annual' | 'perennial' | 'wetland',
              number,
              number | null,
              number,
              number,
              number,
              number,
              number,
              number,
              number,
              number,
              number,
              number,
            ];
            gardenCrops.push({
              id,
              name,
              zone,
              harvest_cycles,
              seed_cycles,
              spacing_cm,
              packet_size,
              packet_price,
              large_packet_price,
              base_price_per_kg,
              kg_per_plant,
              needs_trellis,
              max_harvests,
              is_perennial,
              icon_svg: null,
              icon_url: null,
              sort_order,
              enabled: 1,
            });
          } else if (query.startsWith('UPDATE garden_crops SET icon_svg = ?1, icon_url = ?2')) {
            const [iconSvg, iconUrl, id] = bound as [string | null, string | null, string];
            const found = gardenCrops.find((c) => c.id === id);
            if (found) {
              found.icon_svg = iconSvg;
              found.icon_url = iconUrl;
            }
          } else if (query.startsWith('UPDATE garden_crops SET base_price_per_kg')) {
            const [price, id] = bound as [number, string];
            const found = gardenCrops.find((c) => c.id === id);
            if (found) found.base_price_per_kg = price;
          } else if (query.startsWith('UPDATE garden_world_items SET base_price_vnd')) {
            const [price, id] = bound as [number, string];
            const found = gardenWorldItems.find((w) => w.id === id);
            if (found) found.base_price_vnd = price;
          } else if (query.startsWith('INSERT INTO server_logs')) {
            const [actor, category, action, detail, colo, created_at] =
              bound as [string, string, string, string, string, string];
            serverLogs.push({
              id: serverLogs.length + 1,
              actor,
              category,
              action,
              detail,
              colo,
              created_at,
            });
          } else if (query.startsWith('INSERT INTO dropbox_files')) {
            const [id, owner_id, owner_username, file_name, content_type, size_bytes, r2_key, created_at_ms, expires_at_ms, pin_code] =
              bound as [string, string, string, string, string, number, string, number, number, string | null];
            dropboxFiles.set(id, {
              id,
              owner_id,
              owner_username,
              file_name,
              content_type,
              size_bytes,
              r2_key,
              created_at_ms,
              expires_at_ms,
              pin_code: pin_code ?? null,
            });
          } else if (query.startsWith('DELETE FROM dropbox_files WHERE id = ?1')) {
            const [id] = bound as [string];
            dropboxFiles.delete(id);
          } else if (query.startsWith('INSERT INTO stock_comments')) {
            const [id, symbol, author_id, author_name, sentiment, body, created_at] =
              bound as [string, string, string, string, string, string, string];
            stockComments.push({ id, symbol, author_id, author_name, sentiment, body, created_at });
          } else if (query.includes('INSERT INTO stock_portfolios')) {
            const [owner_id, cash_vnd, positions_json, orders_json, updated_at] =
              bound as [string, number, string, string, string];
            stockPortfolios.set(owner_id, { owner_id, cash_vnd, positions_json, orders_json, updated_at });
          } else if (query.includes('INSERT INTO stock_watchlists')) {
            const [owner_id, active_collection_id, collections_json, updated_at] =
              bound as [string, string, string, string];
            stockWatchlists.set(owner_id, {
              owner_id,
              active_collection_id,
              collections_json,
              updated_at,
            });
          } else if (query.startsWith('INSERT INTO mutant_market_listings')) {
            const [id, seller_id, seller_name, seed_id, qty, price_coins, created_at] =
              bound as [string, string, string, string, number, number, string];
            mutantMarketListings.set(id, { id, seller_id, seller_name, seed_id, qty, price_coins, created_at });
          } else if (query.startsWith('DELETE FROM mutant_market_listings WHERE id = ?1')) {
            const [id] = bound as [string];
            mutantMarketListings.delete(id);
          } else if (query.startsWith('INSERT INTO pokemon_world_raids')) {
            const [
              raid_id,
              boss_dex_id,
              boss_name,
              boss_title,
              boss_level,
              types_json,
              tera_type,
              max_hp,
              current_hp,
              started_at_ms,
              ends_at_ms,
              status,
            ] = bound as [
              string,
              number,
              string,
              string,
              number,
              string,
              string,
              number,
              number,
              number,
              number,
              'active' | 'defeated' | 'expired',
            ];
            worldRaids.set(raid_id, {
              raid_id,
              boss_dex_id,
              boss_name,
              boss_title,
              boss_level,
              types_json,
              tera_type,
              max_hp,
              current_hp,
              started_at_ms,
              ends_at_ms,
              status,
            });
          } else if (query.startsWith('UPDATE pokemon_world_raids SET status = ?1 WHERE raid_id = ?2')) {
            const [nextStatus, raidId, reqStatus] = bound as ['active' | 'defeated' | 'expired', string, string];
            const found = worldRaids.get(raidId);
            if (!found || found.status !== reqStatus) return { success: true, meta: { changes: 0 } };
            found.status = nextStatus;
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('UPDATE pokemon_world_raids SET current_hp = MAX(0, current_hp - ?1)')) {
            const [dmg, nextStatus, raidId, reqStatus] = bound as [number, 'active' | 'defeated', string, string];
            const found = worldRaids.get(raidId);
            if (!found || found.status !== reqStatus) return { success: true, meta: { changes: 0 } };
            found.current_hp = Math.max(0, found.current_hp - dmg);
            found.status = found.current_hp <= 0 ? 'defeated' : nextStatus;
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('INSERT INTO pokemon_raid_contributions')) {
            const [raid_id, owner_id, username, display_name, dmg, updated_at] =
              bound as [string, string, string, string, number, string];
            const key = `${raid_id}:${owner_id}`;
            const existing = raidContributions.get(key);
            if (existing) {
              existing.username = username;
              existing.display_name = display_name;
              existing.total_damage += dmg;
              existing.hits_count += 1;
              existing.updated_at = updated_at;
            } else {
              raidContributions.set(key, {
                raid_id,
                owner_id,
                username,
                display_name,
                total_damage: dmg,
                hits_count: 1,
                claimed: 0,
                updated_at,
              });
            }
          } else if (query.startsWith('UPDATE pokemon_raid_contributions SET claimed = 1')) {
            const [raidId, ownerId] = bound as [string, string];
            const existing = raidContributions.get(`${raidId}:${ownerId}`);
            if (!existing || existing.claimed !== 0) return { success: true, meta: { changes: 0 } };
            existing.claimed = 1;
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('INSERT INTO pokemon_trade_listings')) {
            const [
              id,
              seller_id,
              seller_username,
              seller_display_name,
              pokemon_json,
              dex_id,
              pokemon_name,
              rarity,
              level,
              is_shiny,
              price_yen,
              created_at_ms,
              status,
            ] = bound as [
              string,
              string,
              string,
              string,
              string,
              number,
              string,
              string,
              number,
              number,
              number,
              number,
              'open' | 'sold' | 'cancelled',
            ];
            pokemonTradeListings.set(id, {
              id,
              seller_id,
              seller_username,
              seller_display_name,
              pokemon_json,
              dex_id,
              pokemon_name,
              rarity,
              level,
              is_shiny,
              price_yen,
              created_at_ms,
              status,
            });
          } else if (
            query.startsWith(
              'UPDATE pokemon_trade_listings SET status = ?1 WHERE id = ?2 AND status = ?3 AND seller_id = ?4',
            )
          ) {
            const [nextStatus, id, reqStatus, sellerId] = bound as [
              'open' | 'sold' | 'cancelled',
              string,
              string,
              string,
            ];
            const existing = pokemonTradeListings.get(id);
            if (!existing || existing.status !== reqStatus || existing.seller_id !== sellerId) {
              return { success: true, meta: { changes: 0 } };
            }
            existing.status = nextStatus;
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('UPDATE pokemon_trade_listings SET status = ?1 WHERE id = ?2 AND status = ?3')) {
            const [nextStatus, id, reqStatus] = bound as ['open' | 'sold' | 'cancelled', string, string];
            const existing = pokemonTradeListings.get(id);
            if (!existing || existing.status !== reqStatus) {
              return { success: true, meta: { changes: 0 } };
            }
            existing.status = nextStatus;
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('INSERT INTO pokemon_wonder_pool')) {
            const [id, owner_id, owner_name, pokemon_json, rarity, created_at_ms, status] = bound as [
              string,
              string,
              string,
              string,
              string,
              number,
              'queued' | 'matched',
            ];
            pokemonWonderPool.set(id, {
              id,
              owner_id,
              owner_name,
              pokemon_json,
              rarity,
              created_at_ms,
              status,
            });
          } else if (query.startsWith('UPDATE pokemon_wonder_pool SET status = ?1 WHERE id = ?2 AND status = ?3')) {
            const [nextStatus, id, reqStatus] = bound as ['queued' | 'matched', string, string];
            const existing = pokemonWonderPool.get(id);
            if (!existing || existing.status !== reqStatus) {
              return { success: true, meta: { changes: 0 } };
            }
            existing.status = nextStatus;
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('INSERT OR IGNORE INTO community_events')) {
            const [
              id,
              slug,
              title,
              subtitle,
              description,
              category,
              badge_text,
              banner_tone,
              enabled,
              sort_order,
              starts_at,
              ends_at,
              require_auth,
              direct_reward_json,
              quests_json,
              completion_bonus_json,
              created_by,
              created_at,
              updated_at,
              repeat_cycle,
            ] = bound as [
              string,
              string,
              string,
              string,
              string,
              string,
              string,
              string,
              number,
              number,
              string | null,
              string | null,
              number,
              string | null,
              string,
              string | null,
              string,
              string,
              string,
              string | undefined,
            ];
            if (communityEvents.has(id)) {
              return { success: true, meta: { changes: 0 } };
            }
            communityEvents.set(id, {
              id,
              slug,
              title,
              subtitle,
              description,
              category,
              badge_text,
              banner_tone,
              enabled,
              sort_order,
              starts_at,
              ends_at,
              require_auth,
              direct_reward_json,
              quests_json,
              completion_bonus_json,
              created_by,
              created_at,
              updated_at,
              repeat_cycle: repeat_cycle ?? 'once',
            });
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('INSERT INTO community_events')) {
            const [
              id,
              slug,
              title,
              subtitle,
              description,
              category,
              badge_text,
              banner_tone,
              enabled,
              sort_order,
              starts_at,
              ends_at,
              require_auth,
              direct_reward_json,
              quests_json,
              completion_bonus_json,
              created_by,
              created_at,
              updated_at,
              repeat_cycle,
            ] = bound as [
              string,
              string,
              string,
              string,
              string,
              string,
              string,
              string,
              number,
              number,
              string | null,
              string | null,
              number,
              string | null,
              string,
              string | null,
              string,
              string,
              string,
              string | undefined,
            ];
            const prev = communityEvents.get(id);
            communityEvents.set(id, {
              id,
              slug,
              title,
              subtitle,
              description,
              category,
              badge_text,
              banner_tone,
              enabled,
              sort_order,
              starts_at,
              ends_at,
              require_auth,
              direct_reward_json,
              quests_json,
              completion_bonus_json,
              created_by: prev?.created_by ?? created_by,
              created_at: prev?.created_at ?? created_at,
              updated_at,
              repeat_cycle: repeat_cycle ?? 'once',
            });
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('INSERT OR IGNORE INTO community_event_seeds')) {
            const [seed_id] = bound as [string, string];
            communityEventSeeds.add(seed_id);
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('INSERT OR IGNORE INTO community_event_claims')) {
            const [id, event_id, owner_id, username, display_name, claim_key, reward_json, claimed_at] =
              bound as [string, string, string, string, string, string, string, string];
            if (communityEventClaims.has(id)) {
              return { success: true, meta: { changes: 0 } };
            }
            communityEventClaims.set(id, {
              id,
              event_id,
              owner_id,
              username,
              display_name,
              claim_key,
              reward_json,
              claimed_at,
            });
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('UPDATE community_events SET enabled = ?1')) {
            const [enabled, updated_at, id] = bound as [number, string, string];
            const existing = communityEvents.get(id);
            if (!existing) return { success: true, meta: { changes: 0 } };
            existing.enabled = enabled;
            existing.updated_at = updated_at;
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('UPDATE community_events SET quests_json = ?1')) {
            const [quests_json, description, updated_at, id] = bound as [string, string, string, string];
            const existing = communityEvents.get(id);
            if (!existing || existing.created_by !== 'system') {
              return { success: true, meta: { changes: 0 } };
            }
            existing.quests_json = quests_json;
            existing.description = description;
            existing.updated_at = updated_at;
            return { success: true, meta: { changes: 1 } };
          } else if (query.startsWith('DELETE FROM community_event_claims WHERE event_id = ?1')) {
            const [eventId] = bound as [string];
            for (const [key, row] of communityEventClaims.entries()) {
              if (row.event_id === eventId) communityEventClaims.delete(key);
            }
          } else if (query.startsWith('DELETE FROM community_events WHERE id = ?1')) {
            const [id] = bound as [string];
            const existed = communityEvents.delete(id);
            return { success: true, meta: { changes: existed ? 1 : 0 } };
          }
          return { success: true, meta: { changes: 1 } };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
}

/**
 * @brief Creates an in-memory mock R2Bucket for testing authenticated 1-hour Dropbox storage.
 * @return Mocked R2Bucket supporting put, get, and single/batch delete.
 */
function createMockR2Bucket(): R2Bucket {
  const objects = new Map<string, { data: Uint8Array; contentType?: string }>();
  return {
    async put(key: string, value: ArrayBuffer | Uint8Array | ReadableStream, opts?: R2PutOptions) {
      let bytes: Uint8Array;
      if (value instanceof Uint8Array) {
        bytes = value;
      } else if (value instanceof ArrayBuffer) {
        bytes = new Uint8Array(value);
      } else {
        const buf = await new Response(value).arrayBuffer();
        bytes = new Uint8Array(buf);
      }
      const ct = typeof opts?.httpMetadata === 'object' && opts?.httpMetadata ? (opts.httpMetadata as R2HTTPMetadata).contentType : undefined;
      objects.set(key, { data: bytes, contentType: ct });
      return { key, size: bytes.byteLength } as unknown as R2Object;
    },
    async get(key: string) {
      const entry = objects.get(key);
      if (!entry) return null;
      return {
        key,
        size: entry.data.byteLength,
        body: new Response(entry.data).body,
        async arrayBuffer() {
          return entry.data.buffer.slice(entry.data.byteOffset, entry.data.byteOffset + entry.data.byteLength);
        },
      } as unknown as R2ObjectBody;
    },
    async delete(keys: string | string[]) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) objects.delete(k);
    },
  } as unknown as R2Bucket;
}

/**
 * @brief Creates a mock Cloudflare Worker Env with a stubbed ASSETS fetcher and in-memory D1 + R2.
 * @return Mocked Env instance.
 */
function createMockEnv(): Env {
  return {
    ENVIRONMENT: 'test',
    IDE_VERSION: 'Visual Studio 2026 (18.0)',
    SESSION_SECRET: 'test-secret-key-for-vitest',
    DB: createMockD1(),
    DROPBOX_BUCKET: createMockR2Bucket(),
    CHAT_ROOMS: {
      idFromName: (name: string) => name as unknown as DurableObjectId,
      get: () => ({ fetch: async () => new Response('ok', { status: 200 }) }),
    } as unknown as DurableObjectNamespace,
    ASSETS: {
      fetch: async () => new Response('<html>SPA</html>', { status: 200 }),
    } as unknown as Fetcher,
  };
}

describe('Cloudflare Worker API', () => {
  it('returns healthy metadata on GET /api/health', async () => {
    const env = createMockEnv();
    const res = await handleRequest(new Request('https://example.workers.dev/api/health'), env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkerHealthResponse;
    expect(data.ok).toBe(true);
    expect(data.service).toBe('averoverse-vs2026-worker');
    expect(data.ideVersion).toBe('Visual Studio 2026 (18.0)');
  });

  it('returns solution tree and diagnostics on GET /api/solution', async () => {
    const env = createMockEnv();
    const res = await handleRequest(new Request('https://example.workers.dev/api/solution'), env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as SolutionResponse;
    expect(data.solutionName).toBe('AveroVerse');
    expect(data.root.children?.length).toBe(3);
    expect(data.diagnostics.length).toBeGreaterThan(0);
  });

  it('handles Build and Clean actions on POST /api/build', async () => {
    const buildRes = handleBuildRequest({
      configuration: 'Release',
      platform: 'x64',
      action: 'Build',
    });
    expect(buildRes.succeeded).toBe(true);
    expect(buildRes.outputLines.some((l) => l.includes('Release x64'))).toBe(true);

    const env = createMockEnv();
    const httpRes = await handleRequest(
      new Request('https://example.workers.dev/api/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ configuration: 'Debug', platform: 'Any CPU', action: 'Clean' }),
      }),
      env,
    );
    expect(httpRes.status).toBe(200);
    const cleanData = (await httpRes.json()) as BuildResponse;
    expect(cleanData.diagnostics).toEqual([]);
  });

  it('executes Package Manager Console commands and supports Clear-Host', async () => {
    const env = createMockEnv();
    const healthCmd = handleConsoleCommand({ command: 'Get-WorkerHealth' }, env, 'SGN');
    expect(healthCmd.lines.some((l) => l.includes('SGN'))).toBe(true);

    const clearCmd = handleConsoleCommand({ command: 'cls' }, env, 'SGN');
    expect(clearCmd.clear).toBe(true);

    const httpRes = await handleRequest(
      new Request('https://example.workers.dev/api/console', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: 'Get-Projects' }),
      }),
      env,
    );
    const cmdData = (await httpRes.json()) as ConsoleCommandResponse;
    expect(cmdData.lines.some((l) => l.includes('AveroVerse.Worker'))).toBe(true);
  });

  it('returns 404 for unknown /api/* routes and delegates non-API routes to ASSETS', async () => {
    const env = createMockEnv();
    const api404 = await handleRequest(new Request('https://example.workers.dev/api/unknown'), env);
    expect(api404.status).toBe(404);

    const spaRes = await handleRequest(new Request('https://example.workers.dev/'), env);
    expect(spaRes.status).toBe(200);
    expect(await spaRes.text()).toBe('<html>SPA</html>');
  });
});

describe('Visual Studio 2026 Shell Helpers', () => {
  it('computes 1-based line and column offsets accurately', () => {
    expect(computeCursorLineCol('hello\nworld', 8)).toEqual([2, 3]);
    expect(computeCursorLineCol('abc', 0)).toEqual([1, 1]);
  });

  it('finds nested nodes in the solution tree', async () => {
    const env = createMockEnv();
    const res = await handleRequest(new Request('https://example.workers.dev/api/solution'), env);
    const data = (await res.json()) as SolutionResponse;
    const found = findNode(data.root, (n) => n.id === 'file-worker-index');
    expect(found?.name).toBe('index.ts');

    expect(findNode(data.root, (n) => n.id === 'file-page-chat')?.name).toBe('Chat.tsx');
    expect(findNode(data.root, (n) => n.id === 'file-page-lingua')?.name).toBe('Lingua.tsx');
    expect(findNode(data.root, (n) => n.id === 'file-page-garden')?.name).toBe('Garden.tsx');
    expect(findNode(data.root, (n) => n.id === 'file-page-restaurant')?.name).toBe('Restaurant.tsx');
    expect(findNode(data.root, (n) => n.id === 'file-stock-workspace')?.name).toBe('StockWorkspace.tsx');
  });

  it('normalizes and restricts Lingua URLs to https://lingua.com', () => {
    expect(normalizeLinguaUrl('')).toBe(LINGUA_HOME_URL);
    expect(normalizeLinguaUrl('lingua.com/home/')).toBe('https://lingua.com/home/');
    expect(normalizeLinguaUrl('https://sub.lingua.com/practice')).toBe('https://sub.lingua.com/practice');
    expect(normalizeLinguaUrl('https://evil.example.com/phish')).toBe(LINGUA_HOME_URL);
    expect(normalizeLinguaUrl('javascript:alert(1)')).toBe(LINGUA_HOME_URL);
  });
});

describe('Stock Market API', () => {
  it('returns Vietnamese stock board and inspects specific ticker with candles and FireAnt/VOZ feeds', async () => {
    const env = createMockEnv();
    const boardRes = await handleRequest(new Request('https://averoverse.workers.dev/api/stock/board'), env);
    expect(boardRes.status).toBe(200);
    const boardData = (await boardRes.json()) as { quotes: Array<{ symbol: string }> };
    expect(boardData.quotes.some((q) => q.symbol === 'FPT')).toBe(true);

    const inspectRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/stock/inspect?symbol=HPG&tf=1W'),
      env,
    );
    expect(inspectRes.status).toBe(200);
    const inspectData = (await inspectRes.json()) as {
      quote: { symbol: string };
      candles: unknown[];
      feeds: Array<{ source: string }>;
    };
    expect(inspectData.quote.symbol).toBe('HPG');
    expect(inspectData.candles.length).toBeGreaterThan(0);
    expect(Array.isArray(inspectData.feeds)).toBe(true);
    expect(
      inspectData.feeds.every((f) =>
        ['simplize', 'vietstock', 'cafef', 'vneconomy', 'fireant', 'voz'].includes(f.source),
      ),
    ).toBe(true);
  });

  it('parses real Simplize JSON and Vietstock/CafeF/VnEconomy RSS feeds with HTML cleaning, date normalization, sentiment, and strict ticker filtering', async () => {
    expect(classifyFeedSentiment('FPT bứt phá vượt đỉnh nhờ khối ngoại mua ròng kỷ lục')).toBe('bullish');
    expect(classifyFeedSentiment('Áp lực bán ròng mạnh khiến VN-Index giảm đỏ')).toBe('bearish');
    expect(classifyFeedSentiment('Thông báo ngày đăng ký cuối cùng họp ĐHCĐ')).toBe('neutral');

    // Strict ticker keyword filter: accepts exact ticker or company alias, drops unrelated clickbait & substring false positives
    expect(matchesTickerKeyword('FPT', 'FPT đã tái sinh thật chưa?', 'Triển vọng tăng trưởng')).toBe(true);
    expect(matchesTickerKeyword('FPT', 'Ông Đặng Lê Nguyên Vũ kể chuyện', 'Chọn đúng nghề')).toBe(false);
    expect(matchesTickerKeyword('VIC', 'DỊCH VỤ ngân hàng tăng mạnh', 'Thị trường chung')).toBe(false);
    expect(matchesTickerKeyword('HPG', 'Tập đoàn Hòa Phát mở rộng sản xuất thép', 'Kế hoạch Q4')).toBe(true);

    const rssXml = `<rss version="2.0"><channel><item>
      <title><![CDATA[FPT &amp; HPG tăng mạnh cuối phiên]]></title>
      <link>https://cafef.vn/fpt-tang-manh.chn</link>
      <description><![CDATA[<a href="https://cafef.vn/fpt.chn"><img src="x.jpg"/></a>Khối ngoại mua ròng tích cực cổ phiếu đầu ngành.]]></description>
      <pubDate>Mon, 30 Nov 26 12:45:00 +0700</pubDate>
    </item></channel></rss>`;
    const rssParsed = parseRssFeedItems(rssXml, 'cafef', 'CafeF', 'FPT', 5);
    expect(rssParsed).toHaveLength(1);
    expect(rssParsed[0]?.title).toBe('FPT & HPG tăng mạnh cuối phiên');
    expect(rssParsed[0]?.summary).toBe('Khối ngoại mua ròng tích cực cổ phiếu đầu ngành.');
    expect(rssParsed[0]?.url).toBe('https://cafef.vn/fpt-tang-manh.chn');
    expect(rssParsed[0]?.sentiment).toBe('bullish');
    expect(rssParsed[0]?.publishedAt.startsWith('2026-11-30')).toBe(true);

    const simplizeParsed = parseSimplizeNewsItems(
      {
        data: [
          {
            id: 'art-1',
            slug: 'fpt-bao-lai-ky-luc',
            title: 'FPT báo lãi kỷ lục',
            aiContent: 'Lợi nhuận tăng trưởng ổn định trên 20%.',
            sourceNameDisplay: 'Nguoiquansat',
            author: 'Minh Anh',
            createdDateTimeAgo: '1 giờ',
            ts: 1_796_012_763_581,
          },
          {
            id: 'art-irrelevant',
            slug: 'msci-co-cau',
            title: 'MSCI bổ sung NLG và PNJ',
            aiContent: 'Không nhắc gì mã mục tiêu.',
            ts: 1_796_012_760_000,
          },
        ],
      },
      'FPT',
    );
    expect(simplizeParsed).toHaveLength(1);
    expect(simplizeParsed[0]?.source).toBe('simplize');
    expect(simplizeParsed[0]?.url).toBe('https://simplize.vn/tin-tuc/fpt-bao-lai-ky-luc');
    expect(simplizeParsed[0]?.timeAgo).toBe('1 giờ');

    resetStockFeedCaches();
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('api.simplize.vn')) {
        return new Response(
          JSON.stringify({
            data: [
              { id: 's1', slug: 'fpt-live', title: 'FPT hút tiền ngoại', description: 'Tăng mạnh', ts: Date.now() },
              { id: 's2', slug: 'off-topic', title: 'Câu chuyện bên lề không liên quan', description: 'Chuyện nghề', ts: Date.now() },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('vneconomy.vn')) {
        return new Response(
          `<rss><channel>
            <item><title>VN-Index đỏ vì trụ</title><link>https://vneconomy.vn/1.htm</link><description>Áp lực giảm nhẹ</description><pubDate>Mon, 30 Nov 2026 05:06:20 GMT</pubDate></item>
            <item><title>Cổ phiếu FPT bứt phá mạnh phiên chiều</title><link>https://vneconomy.vn/fpt.htm</link><description>Dòng tiền vào FPT tích cực</description><pubDate>Mon, 30 Nov 2026 05:10:20 GMT</pubDate></item>
          </channel></rss>`,
          { status: 200 },
        );
      }
      return new Response('', { status: 500 });
    });

    try {
      const liveItems = await fetchCommunityFeedsLive('FPT', true);
      expect(liveItems.some((i) => i.source === 'simplize' && i.title === 'FPT hút tiền ngoại')).toBe(true);
      expect(liveItems.some((i) => i.source === 'vneconomy' && i.title === 'Cổ phiếu FPT bứt phá mạnh phiên chiều')).toBe(true);
      // Unrelated items without keyword FPT MUST be filtered out completely
      expect(liveItems.some((i) => i.title.includes('VN-Index đỏ') || i.title.includes('không liên quan'))).toBe(false);
      expect(spy).toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      resetStockFeedCaches();
    }
  });

  it('supports minute timeframes (1m, 5m, 15m, 30m) and updates active candle bar with live price ticks', async () => {
    const synced = applyLivePriceToCandles(
      [
        { time: '13:00', open: 47.0, high: 47.1, low: 46.9, close: 47.05, volume: 1000 },
        { time: '13:05', open: 47.05, high: 47.1, low: 47.0, close: 47.05, volume: 500 },
      ],
      47.35,
    );
    expect(synced[1]?.close).toBe(47.35);
    expect(synced[1]?.high).toBe(47.35);
    expect(synced[1]?.low).toBe(47.0);

    resetStockLiveCaches();
    const seenResolutions: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('bgapidatafeed.vps.com.vn')) {
        return new Response(
          JSON.stringify([{ sym: 'FPT', r: 46.5, c: 49.7, f: 43.3, lastPrice: 47.25 }]),
          { status: 200 },
        );
      }
      if (url.includes('services.entrade.com.vn')) {
        const resParam = new URL(url).searchParams.get('resolution') ?? '';
        seenResolutions.push(resParam);
        return new Response(
          JSON.stringify({
            t: [1_796_018_400, 1_796_018_460],
            o: [47.0, 47.1],
            h: [47.15, 47.2],
            l: [46.95, 47.05],
            c: [47.1, 47.15],
            v: [1200, 1500],
          }),
          { status: 200 },
        );
      }
      return new Response('', { status: 500 });
    });

    try {
      const res1m = await inspectStockSymbolLive('FPT', '1m', true);
      const res5m = await inspectStockSymbolLive('FPT', '5m', true);
      const res30m = await inspectStockSymbolLive('FPT', '30m', true);
      expect(seenResolutions).toEqual(['1', '5', '30']);
      expect(res1m.candles[res1m.candles.length - 1]?.close).toBe(47.25);
      expect(res5m.candles[res5m.candles.length - 1]?.high).toBe(47.25);
      expect(res30m.candles.length).toBe(2);

      // When VPS times out while DNSE returns live candles, never corrupt candle close/low with seed price
      resetStockLiveCaches();
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('services.entrade.com.vn')) {
          return new Response(
            JSON.stringify({ t: [1_796_018_400], o: [230], h: [232], l: [229], c: [231], v: [500] }),
            { status: 200 },
          );
        }
        return new Response('', { status: 500 });
      });
      const vicNoSpike = await inspectStockSymbolLive('VIC', '1m', true);
      expect(vicNoSpike.candles[0]?.low).toBe(229);
      expect(vicNoSpike.candles[0]?.close).toBe(231);
      expect(vicNoSpike.quote.price).toBe(231);
    } finally {
      vi.restoreAllMocks();
      resetStockLiveCaches();
    }
  });

  it('deduplicates concurrent upstream stock requests via singleflight, caches warm responses, and short-circuits failures', async () => {
    resetStockLiveCaches();
    let vpsCalls = 0;
    let entradeCalls = 0;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('bgapidatafeed.vps.com.vn')) {
        vpsCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify([
            {
              sym: 'FPT',
              r: 130,
              c: 139,
              f: 121,
              lastPrice: 135.5,
              lot: 400_000,
              g1: '135.4|100',
              g4: '135.6|100',
              fBVol: 50000,
              fSVolume: 20000,
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes('services.entrade.com.vn')) {
        entradeCalls += 1;
        return new Response(
          JSON.stringify({
            t: [1_767_225_600],
            o: [134],
            h: [136],
            l: [133],
            c: [135.5],
            v: [4_000_000],
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    });

    try {
      // Concurrent board + inspect share ONE singleflight VPS fetch, plus parallel Entrade fetch
      const [board, inspect] = await Promise.all([
        getStockBoardLive(),
        inspectStockSymbolLive('FPT', '1M'),
      ]);
      expect(board[0]?.symbol).toBe('FPT');
      expect(inspect.quote.price).toBe(135.5);
      expect(vpsCalls).toBe(1);
      expect(entradeCalls).toBe(1);

      // Warm cache hit within 1.2s coalescing window triggers zero extra upstream requests, while forceFresh=true always hits live upstream
      await Promise.all([getStockBoardLive(), inspectStockSymbolLive('FPT', '1M')]);
      expect(vpsCalls).toBe(1);
      expect(entradeCalls).toBe(1);
      await getStockBoardLive([], true);
      expect(vpsCalls).toBe(2);

      // Custom ticker inspect fetches live VPS price cleanly
      fetchSpy.mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes('getliststockdata/VIC')) {
          return new Response(JSON.stringify([{ sym: 'VIC', r: 225, c: 240.75, f: 209.25, lastPrice: 231.5 }]), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ t: [1_767_225_600], o: [230], h: [232], l: [229], c: [231.5], v: [100] }), {
          status: 200,
        });
      });
      const vicLive = await inspectStockSymbolLive('VIC', '1D', true);
      expect(vicLive.quote.symbol).toBe('VIC');
      expect(vicLive.quote.price).toBe(231.5);
      expect(vicLive.isRealtime).toBe(true);

      // Error triggers cooldown short-circuit so repeated calls do not keep stalling
      resetStockLiveCaches();
      fetchSpy.mockRejectedValue(new Error('network timeout'));
      const fallback1 = await getStockBoardLive();
      const callsAfterFirstFail = fetchSpy.mock.calls.length;
      const fallback2 = await getStockBoardLive();
      expect(fallback1.length).toBeGreaterThan(0);
      expect(fallback2.length).toBeGreaterThan(0);
      expect(fetchSpy.mock.calls.length).toBe(callsAfterFirstFail);

      // Custom watchlist symbols outside DEFAULT_BOARD_SYMBOLS are included for QuickAccess badges with no-store headers
      const env = createMockEnv();
      const customBoardRes = await handleRequest(
        new Request('https://averoverse.workers.dev/api/stock/board?symbols=VIC,VHM&fresh=1'),
        env,
      );
      expect(customBoardRes.status).toBe(200);
      expect(customBoardRes.headers.get('Cache-Control')).toContain('no-store');
      const customBoardData = (await customBoardRes.json()) as {
        quotes: Array<{ symbol: string; price: number }>;
      };
      expect(customBoardData.quotes.find((q) => q.symbol === 'VIC')?.price).toBeGreaterThan(0);
      expect(customBoardData.quotes.find((q) => q.symbol === 'VHM')?.price).toBeGreaterThan(0);
    } finally {
      vi.restoreAllMocks();
      resetStockLiveCaches();
    }
  });
});

describe('Cloudflare D1 Independent Authentication', () => {
  it('hashes and verifies passwords with PBKDF2 and signs/verifies HMAC tokens', async () => {
    const salt = generateSalt();
    const hash = await hashPassword('supersecret123', salt);
    expect(await verifyPassword('supersecret123', salt, hash)).toBe(true);
    expect(await verifyPassword('wrongpass', salt, hash)).toBe(false);

    const token = await signSessionToken(
      {
        id: 'u-1',
        username: 'tester',
        email: 'tester@example.com',
        displayName: 'Tester',
        createdAt: '2026-11-27T00:00:00Z',
      },
      'secret-123',
    );
    const verified = await verifySessionToken(token, 'secret-123');
    expect(verified?.username).toBe('tester');
    expect(await verifySessionToken(token, 'wrong-secret')).toBeNull();
  });

  it('registers, prevents duplicates, signs in, checks /me, and signs out', async () => {
    const env = createMockEnv();

    const regRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'khoan_dev',
          email: 'khoan@example.com',
          displayName: 'Khoan Dev',
          password: 'password123',
        }),
      }),
      env,
    );
    expect(regRes.status).toBe(201);
    const regData = (await regRes.json()) as AuthResponse;
    expect(regData.user?.username).toBe('khoan_dev');
    const cookieHeader = regRes.headers.get('Set-Cookie') ?? '';
    expect(cookieHeader).toContain('averoverse_session=');

    // Duplicate registration should return 409
    const dupRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'khoan_dev',
          email: 'khoan@example.com',
          password: 'password123',
        }),
      }),
      env,
    );
    expect(dupRes.status).toBe(409);

    // Invalid password should return 401
    const badLogin = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'khoan_dev', password: 'wrong' }),
      }),
      env,
    );
    expect(badLogin.status).toBe(401);

    // Valid login + /api/auth/me
    const okLogin = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'khoan@example.com', password: 'password123' }),
      }),
      env,
    );
    expect(okLogin.status).toBe(200);
    const sessionCookie = (okLogin.headers.get('Set-Cookie') ?? '').split(';')[0];

    const meRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/me', {
        headers: { Cookie: sessionCookie },
      }),
      env,
    );
    const meData = (await meRes.json()) as AuthResponse;
    expect(meData.user?.email).toBe('khoan@example.com');

    // Registered user should appear in /api/chat/users even when offline
    const dirRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/users'),
      env,
    );
    expect(dirRes.status).toBe(200);
    const dirData = (await dirRes.json()) as { users: Array<{ username: string }> };
    expect(dirData.users.some((u) => u.username === 'khoan_dev')).toBe(true);
  });
});

describe('Chat Rooms API', () => {
  it('backfills existing rooms to 123456, supports password-protected room creation/unlock, and gates WebSocket access', async () => {
    const env = createMockEnv();

    // Seeded existing room `general` gets automatically backfilled to password `123456`
    const listRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms'),
      env,
    );
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as {
      rooms: Array<{ id: string; hasPassword?: boolean; password_hash?: string; password_salt?: string }>;
    };
    const generalRoom = listData.rooms.find((r) => r.id === 'general');
    expect(generalRoom?.hasPassword).toBe(true);
    expect(generalRoom?.password_hash).toBeUndefined();
    expect(generalRoom?.password_salt).toBeUndefined();

    // WebSocket connection to locked `general` fails without a valid unlock token or password header
    const blockedWsRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/ws?room=general'),
      env,
    );
    expect(blockedWsRes.status).toBe(403);

    // Wrong password rejected; default `123456` unlocks and issues a WebSocket access token
    const wrongUnlockRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: 'general', password: 'wrong-password' }),
      }),
      env,
    );
    expect(wrongUnlockRes.status).toBe(403);

    const okUnlockRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: 'general', password: '123456' }),
      }),
      env,
    );
    expect(okUnlockRes.status).toBe(200);
    const unlockData = (await okUnlockRes.json()) as { unlocked: boolean; accessToken: string | null };
    expect(unlockData.unlocked).toBe(true);
    expect(typeof unlockData.accessToken).toBe('string');

    const authedWsRes = await handleRequest(
      new Request(
        `https://averoverse.workers.dev/api/chat/ws?room=general&access=${encodeURIComponent(unlockData.accessToken!)}`,
      ),
      env,
    );
    expect(authedWsRes.status).toBe(200);

    // Creating a room without password stays public (`hasPassword: false`)
    const createRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Team Sync' }),
      }),
      env,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      room: { id: string; name: string; hasPassword?: boolean };
      accessToken?: string;
    };
    expect(created.room.id).toBe('team-sync');
    expect(created.room.hasPassword).toBe(false);
    expect(created.accessToken).toBeUndefined();

    const dupRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Team Sync' }),
      }),
      env,
    );
    expect(dupRes.status).toBe(409);

    // Creating a room with custom password sets `hasPassword: true`, returns creator token, and enforces unlock
    const secretCreateRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Secret Ops', password: 'alpha-99' }),
      }),
      env,
    );
    expect(secretCreateRes.status).toBe(201);
    const secretCreated = (await secretCreateRes.json()) as {
      room: { id: string; hasPassword?: boolean };
      accessToken?: string;
    };
    expect(secretCreated.room.id).toBe('secret-ops');
    expect(secretCreated.room.hasPassword).toBe(true);
    expect(typeof secretCreated.accessToken).toBe('string');

    // Creator token works immediately, while general's token cannot cross-unlock secret-ops
    const crossRoomWsRes = await handleRequest(
      new Request(
        `https://averoverse.workers.dev/api/chat/ws?room=secret-ops&access=${encodeURIComponent(unlockData.accessToken!)}`,
      ),
      env,
    );
    expect(crossRoomWsRes.status).toBe(403);

    const secretWsRes = await handleRequest(
      new Request(
        `https://averoverse.workers.dev/api/chat/ws?room=secret-ops&access=${encodeURIComponent(secretCreated.accessToken!)}`,
      ),
      env,
    );
    expect(secretWsRes.status).toBe(200);
  });

  it('supports replyTo and reaction toggling in ChatRoomDO', async () => {
    const store = new Map<string, unknown>();
    const sentFrames: string[] = [];
    const mockWs = {
      send: (data: string) => sentFrames.push(data),
      deserializeAttachment: () => ({
        clientId: 'c1',
        username: 'khoan',
        displayName: 'Khoan',
        isAuthenticated: true,
      }),
    } as unknown as WebSocket;

    const mockState = {
      storage: {
        get: async (k: string) => store.get(k),
        put: async (k: string, v: unknown) => {
          store.set(k, v);
        },
      },
      getWebSockets: () => [mockWs],
      getTags: () => ['general'],
    } as unknown as DurableObjectState;

    const roomDo = new ChatRoomDO(mockState);
    await roomDo.webSocketMessage(
      mockWs,
      JSON.stringify({
        type: 'send',
        text: 'Hello @everyone',
        replyTo: { id: 'm0', sender: 'AveroBot', username: 'averobot', text: 'hi' },
      }),
    );

    const msgFrame = JSON.parse(sentFrames[0]) as {
      type: string;
      message: { id: string; replyTo?: { username: string } };
    };
    expect(msgFrame.type).toBe('message');
    expect(msgFrame.message.replyTo?.username).toBe('averobot');

    // Add reaction
    await roomDo.webSocketMessage(
      mockWs,
      JSON.stringify({ type: 'react', messageId: msgFrame.message.id, emoji: '🚀' }),
    );
    const reactAdd = JSON.parse(sentFrames[1]) as {
      type: string;
      reactions: Record<string, string[]>;
    };
    expect(reactAdd.type).toBe('reaction');
    expect(reactAdd.reactions['🚀']).toEqual(['khoan']);

    // Toggle off reaction
    await roomDo.webSocketMessage(
      mockWs,
      JSON.stringify({ type: 'react', messageId: msgFrame.message.id, emoji: '🚀' }),
    );
    const reactRemove = JSON.parse(sentFrames[2]) as {
      type: string;
      reactions: Record<string, string[]>;
    };
    expect(reactRemove.reactions['🚀']).toBeUndefined();
  });
});

describe('Garden Simulation Engine', () => {
  it('computes 2x5m plot plant capacity and advances cycles with 2-day dry death rule', () => {
    expect(Object.keys(CROPS).length).toBe(46);
    const cropList = Object.values(CROPS);
    expect(cropList.some((c) => c.zone === 'annual')).toBe(true);
    expect(cropList.some((c) => c.zone === 'wetland')).toBe(true);
    expect(cropList.some((c) => c.zone === 'perennial')).toBe(true);
    expect(computePlotPlantCapacity(10)).toBe(1000);
    const state = createInitialGardenState();
    expect(state.balanceVnd).toBe(10_000_000);
    expect(state.unlockedAnnualPlots).toBe(10);

    const planted = {
      ...state,
      cycle: 10,
      season: 'dry' as const,
      plots: state.plots.map((p, idx) =>
        idx === 0 ? { ...p, tilled: true, cropId: 'cabbage', wateredThisCycle: false } : p,
      ),
    };

    // Advance 1 dry cycle without water (dryCycles -> 1)
    const after1 = advanceOneCycle(planted, () => 0.9);
    expect(after1.plots[0].dryCycles).toBe(1);
    expect(after1.plots[0].cropId).toBe('cabbage');

    // Advance 2nd dry cycle without water (dryCycles -> 2 -> dies)
    const after2 = advanceOneCycle(after1, () => 0.9);
    expect(after2.plots[0].cropId).toBeNull();
  });

  it('auto-waters plots equipped with a sprinkler across cycles', () => {
    const state = createInitialGardenState();
    const withSprinkler = {
      ...state,
      cycle: 10,
      season: 'dry' as const,
      waterLevel: 5,
      plots: state.plots.map((p, idx) =>
        idx === 0
          ? { ...p, tilled: true, cropId: 'cabbage', attachments: ['sprinkler' as const], wateredThisCycle: false }
          : p,
      ),
    };
    const next = advanceOneCycle(withSprinkler, () => 0.9);
    expect(next.plots[0].wateredThisCycle).toBe(true);
    expect(next.plots[0].dryCycles).toBe(0);
    expect(next.waterLevel).toBe(4);
  });

  it('prevents pests and locusts on plots protected by a shade net', () => {
    const state = createInitialGardenState();
    const netted = {
      ...state,
      cycle: 10,
      season: 'dry' as const,
      plots: state.plots.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              tilled: true,
              cropId: 'cabbage',
              attachments: ['net' as const],
              wateredThisCycle: true,
              hasPest: false,
              appearancePct: 100,
            }
          : p,
      ),
    };
    const next = advanceOneCycle(netted, () => 0.01);
    expect(next.plots[0].cropId).toBe('cabbage');
    expect(next.plots[0].hasPest).toBe(false);
    expect(next.plots[0].appearancePct).toBe(100);
  });

  it('triggers locust outbreak at 5% per dry-season cycle and wipes unprotected plots', () => {
    const state = createInitialGardenState();
    const setup = {
      ...state,
      cycle: 10,
      season: 'dry' as const,
      plots: state.plots.map((p, idx) => {
        if (idx === 0) {
          return { ...p, tilled: true, cropId: 'cabbage', wateredThisCycle: true };
        }
        if (idx === 1) {
          return { ...p, tilled: true, cropId: 'cabbage', attachments: ['net' as const], wateredThisCycle: true };
        }
        return p;
      }),
    };

    const sunnyNext = advanceOneCycle(setup, () => 0.06);
    expect(sunnyNext.weather).toBe('sunny');
    expect(sunnyNext.plots[0].cropId).toBe('cabbage');

    const locustNext = advanceOneCycle(setup, () => 0.04);
    expect(locustNext.weather).toBe('locust');
    expect(locustNext.plots[0].cropId).toBeNull();
    expect(locustNext.plots[1].cropId).toBe('cabbage');
  });

  it('recovers 30% of damaged appearance per healthy cycle and never reaches 100%', () => {
    const base = createInitialGardenState();
    const setup = {
      ...base,
      cycle: 10,
      season: 'dry' as const,
      plots: base.plots.map((plot, idx) => {
        if (idx === 0) {
          return { ...plot, cropId: 'cabbage', stage: 1, appearancePct: 50, wateredThisCycle: true };
        }
        if (idx === 1) {
          return { ...plot, cropId: 'cabbage', stage: 1, appearancePct: 97, wateredThisCycle: true };
        }
        if (idx === 2) {
          return { ...plot, cropId: 'cabbage', stage: 1, appearancePct: 50, wateredThisCycle: true, hasPest: true };
        }
        return plot;
      }),
    };

    const cycle1 = advanceOneCycle(setup, () => 0.9);
    expect(cycle1.plots[0].appearancePct).toBe(65);
    expect(cycle1.plots[1].appearancePct).toBe(97);
    expect(cycle1.plots[2].appearancePct).toBe(42);

    let rolling = {
      ...cycle1,
      cycle: 10,
      season: 'dry' as const,
      plots: cycle1.plots.map((plot) => ({ ...plot, wateredThisCycle: true })),
    };
    const cycle2 = advanceOneCycle(rolling, () => 0.9);
    expect(cycle2.plots[0].appearancePct).toBe(75);

    rolling = cycle2;
    for (let i = 0; i < 20; i += 1) {
      rolling = advanceOneCycle(
        {
          ...rolling,
          cycle: 10,
          season: 'dry' as const,
          plots: rolling.plots.map((plot) => ({ ...plot, wateredThisCycle: true })),
        },
        () => 0.9,
      );
    }
    expect(rolling.plots[0].appearancePct).toBeLessThan(100);
    expect(rolling.plots[1].appearancePct).toBeLessThan(100);
  });

  it('applies permanent -10% sell price discount once bitten by pests except for perennial fruit trees', () => {
    const base = createInitialGardenState();
    const setup = {
      ...base,
      cycle: 10,
      season: 'dry' as const,
      plots: base.plots.map((plot, idx) => {
        if (idx === 0) {
          return { ...plot, cropId: 'cabbage', stage: 1, appearancePct: 100, wateredThisCycle: true, hasPest: true };
        }
        return plot;
      }),
    };

    const bitten = advanceOneCycle(setup, () => 0.9);
    expect(bitten.plots[0].wasPestBitten).toBe(true);
    expect(bitten.plots[0].appearancePct).toBe(92);

    let recovered = {
      ...bitten,
      cycle: 10,
      season: 'dry' as const,
      plots: bitten.plots.map((plot, idx) =>
        idx === 0 ? { ...plot, hasPest: false, wateredThisCycle: true } : plot,
      ),
    };
    for (let i = 0; i < 15; i += 1) {
      recovered = advanceOneCycle(
        {
          ...recovered,
          cycle: 10,
          season: 'dry' as const,
          plots: recovered.plots.map((plot) => ({ ...plot, wateredThisCycle: true })),
        },
        () => 0.9,
      );
    }

    expect(recovered.plots[0].hasPest).toBe(false);
    expect(recovered.plots[0].wasPestBitten).toBe(true);
    expect(recovered.plots[0].appearancePct).toBe(97);

    expect(computeHarvestUnitPrice(CROPS.cabbage, { appearancePct: 100, wasPestBitten: false })).toBe(18_000);
    expect(computeHarvestUnitPrice(CROPS.cabbage, { appearancePct: 100, wasPestBitten: true })).toBe(16_200);
    expect(computeHarvestUnitPrice(CROPS.cabbage, { appearancePct: 97, wasPestBitten: true })).toBe(15_714);
    expect(computeHarvestUnitPrice(CROPS.cabbage, recovered.plots[0])).toBeLessThanOrEqual(
      Math.round(CROPS.cabbage.basePricePerKg * 0.9),
    );
    expect(computeHarvestUnitPrice(CROPS.mango, { appearancePct: 100, wasPestBitten: true })).toBe(55_000);
    expect(computeHarvestUnitPrice(CROPS.mango, { appearancePct: 97, wasPestBitten: true })).toBe(53_350);
    expect(computeHarvestUnitPrice(CROPS.cabbage, { appearancePct: 90, wasPestBitten: true }, true)).toBe(1_800);
  });

  it('shares world cycle across players and supports visiting neighbor gardens', async () => {
    const env = createMockEnv();

    const p1 = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/me?guestId=player-a'),
      env,
    );
    expect(p1.status).toBe(200);
    const p1Data = (await p1.json()) as { world: { cycle: number } };

    const p2 = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/me?guestId=player-b'),
      env,
    );
    const p2Data = (await p2.json()) as { world: { cycle: number }; neighbors: Array<{ ownerId: string }> };
    expect(p2Data.world.cycle).toBe(p1Data.world.cycle);
    expect(p2Data.neighbors.some((n) => n.ownerId === 'player-a')).toBe(true);

    const visit = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/visit?ownerId=player-a'),
      env,
    );
    expect(visit.status).toBe(200);
    const visitData = (await visit.json()) as { owner: { ownerId: string }; state: { cycle: number } };
    expect(visitData.owner.ownerId).toBe('player-a');
    expect(visitData.state.cycle).toBe(p1Data.world.cycle);
  });

  it('serves dynamic crop catalog from D1 and supports DB-only crop additions and price updates', async () => {
    const env = createMockEnv();

    const initialRes = await handleRequest(new Request('https://averoverse.workers.dev/api/garden/crops'), env);
    expect(initialRes.status).toBe(200);
    const initialData = (await initialRes.json()) as { crops: Record<string, { id: string; basePricePerKg: number }> };
    expect(Object.keys(initialData.crops)).toHaveLength(46);
    expect(initialData.crops.cabbage.basePricePerKg).toBe(18_000);

    await env.DB.prepare(
      `INSERT INTO garden_crops (
         id, name, zone, harvest_cycles, seed_cycles, spacing_cm,
         packet_size, packet_price, large_packet_price, base_price_per_kg,
         kg_per_plant, needs_trellis, max_harvests, is_perennial, sort_order
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`,
    )
      .bind('dragon_fruit', 'Thanh Long (Lâu năm)', 'perennial', 10, null, 400, 1, 420_000, 1_900_000, 36_000, 20, 0, 999, 1, 20)
      .run();

    await env.DB.prepare('UPDATE garden_crops SET base_price_per_kg = ?1 WHERE id = ?2')
      .bind(25_000, 'cabbage')
      .run();

    await env.DB.prepare('UPDATE garden_crops SET icon_svg = ?1, icon_url = ?2 WHERE id = ?3')
      .bind(
        '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#f43f5e"/></svg>',
        'https://pub.r2.dev/crops/dragon_fruit.svg',
        'dragon_fruit',
      )
      .run();

    const updatedRes = await handleRequest(new Request('https://averoverse.workers.dev/api/garden/crops'), env);
    expect(updatedRes.status).toBe(200);
    const updatedData = (await updatedRes.json()) as { crops: typeof CROPS };
    expect(Object.keys(updatedData.crops)).toHaveLength(47);
    expect(updatedData.crops.dragon_fruit.name).toBe('Thanh Long (Lâu năm)');
    expect(updatedData.crops.dragon_fruit.isPerennial).toBe(true);
    expect(updatedData.crops.dragon_fruit.iconSvg).toContain('<circle');
    expect(updatedData.crops.dragon_fruit.iconUrl).toBe('https://pub.r2.dev/crops/dragon_fruit.svg');
    expect(updatedData.crops.cabbage.basePricePerKg).toBe(25_000);

    const meRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/me?guestId=db-crops-player'),
      env,
    );
    expect(meRes.status).toBe(200);
    const meData = (await meRes.json()) as { crops: typeof CROPS };
    expect(meData.crops.dragon_fruit.basePricePerKg).toBe(36_000);
    expect(meData.crops.cabbage.basePricePerKg).toBe(25_000);

    const base = createInitialGardenState(updatedData.crops);
    const planted = {
      ...base,
      cycle: 4,
      plots: base.plots.map((plot, idx) =>
        idx === 10
          ? { ...plot, cropId: 'dragon_fruit', stage: 1, wateredThisCycle: true, fruitTimer: 0 }
          : plot,
      ),
    };
    const next = advanceOneCycle(planted, () => 0.9, updatedData.crops);
    expect(next.plots[10].stage).toBe(2);
    expect(next.plots[10].fruitTimer).toBe(1);
  });

  it('formats per-stage harvest milestones clearly for annual, wetland, and perennial crops', () => {
    const cabbageMilestones = getCropStageMilestones(CROPS.cabbage);
    expect(cabbageMilestones).toHaveLength(2);
    expect(cabbageMilestones[0]).toEqual({
      stageLabel: '25 cycle',
      yieldLabel: 'Thu rau',
      requiredStage: 25,
    });
    expect(cabbageMilestones[1]).toEqual({
      stageLabel: '60 cycle',
      yieldLabel: 'Thu hạt (~1,200 hạt/cây, bán thân 1/10 giá)',
      requiredStage: 60,
    });
    expect(formatCropHarvestStages(CROPS.cabbage)).toBe('25 cycle: Thu rau · 60 cycle: Thu hạt');

    const taroMilestones = getCropStageMilestones(CROPS.taro);
    expect(taroMilestones).toEqual([
      {
        stageLabel: '35 cycle',
        yieldLabel: 'Thu củ',
        requiredStage: 35,
      },
    ]);

    const mangoSummary = formatCropHarvestStages(CROPS.mango);
    expect(mangoSummary).toContain('Mỗi 10 cycle: Thu quả');
    expect(mangoSummary).toContain('Mỗi 5 cycle: +1 Stage (max 100)');
  });

  it('preserves installed plot attachments after crop harvest, drought death, or locust clear', () => {
    const base = createInitialGardenState();
    const plantedPlot = {
      ...base.plots[0],
      tilled: true,
      baseFertilized: true,
      topFertilized: true,
      cropId: 'cabbage',
      stage: 25,
      fertility: 1.18,
      hasPest: true,
      wasPestBitten: true,
      appearancePct: 72,
      attachments: ['net', 'sprinkler', 'trellis'] as const,
    };
    const cleared = clearCropFromPlot({
      ...plantedPlot,
      attachments: [...plantedPlot.attachments],
    });
    expect(cleared.cropId).toBeNull();
    expect(cleared.stage).toBe(0);
    expect(cleared.tilled).toBe(false);
    expect(cleared.hasPest).toBe(false);
    expect(cleared.wasPestBitten).toBe(false);
    expect(cleared.appearancePct).toBe(100);
    expect(cleared.fertility).toBe(1.18);
    expect(cleared.attachments).toEqual(['net', 'sprinkler', 'trellis']);

    const hazardSetup = {
      ...base,
      cycle: 10,
      season: 'dry' as const,
      plots: base.plots.map((plot, idx) => {
        if (idx === 0) {
          return {
            ...plot,
            cropId: 'cabbage',
            stage: 5,
            dryCycles: 1,
            wateredThisCycle: false,
            attachments: ['net', 'trellis'] as ('net' | 'trellis' | 'sprinkler')[],
          };
        }
        if (idx === 1) {
          return {
            ...plot,
            cropId: 'cabbage',
            stage: 5,
            dryCycles: 0,
            wateredThisCycle: true,
            attachments: ['sprinkler', 'trellis'] as ('net' | 'trellis' | 'sprinkler')[],
          };
        }
        return plot;
      }),
    };

    const droughtNext = advanceOneCycle(hazardSetup, () => 0.9);
    expect(droughtNext.plots[0].cropId).toBeNull();
    expect(droughtNext.plots[0].attachments).toEqual(['net', 'trellis']);

    const locustNext = advanceOneCycle(hazardSetup, () => 0.04);
    expect(locustNext.weather).toBe('locust');
    expect(locustNext.plots[1].cropId).toBeNull();
    expect(locustNext.plots[1].attachments).toEqual(['sprinkler', 'trellis']);
  });

  it('calculates per-plot plant count, realistic seed yield (>=1000 per cabbage), and harvest weight in kg', () => {
    expect(getSeedsPerPlant(CROPS.cabbage)).toBe(1_200);

    const singleCabbage = { plantCount: 1, densityPct: 100, fertility: 1, stage: 60, harvestCount: 0 };
    expect(getPlotPlantCount(CROPS.cabbage, singleCabbage)).toBe(1);
    expect(estimateSeedHarvestCount(CROPS.cabbage, singleCabbage)).toBe(1_200);
    expect(estimateSeedHarvestCount(CROPS.cabbage, singleCabbage)).toBeGreaterThanOrEqual(1_000);

    const fullCabbage = { plantCount: 1_000, densityPct: 100, fertility: 1, stage: 25, harvestCount: 0 };
    expect(estimateHarvestWeightKg(CROPS.cabbage, fullCabbage)).toBe(250);
    expect(estimateSeedHarvestCount(CROPS.cabbage, fullCabbage)).toBe(1_200_000);

    const tomatoPlot = { plantCount: 60, densityPct: 100, fertility: 1, stage: 30, harvestCount: 0 };
    expect(estimateHarvestWeightKg(CROPS.tomato, tomatoPlot)).toBe(51);
    expect(estimateSeedHarvestCount(CROPS.tomato, tomatoPlot)).toBe(15_000);

    expect(estimateSeedHarvestCount(CROPS.taro, { plantCount: 20, densityPct: 100, fertility: 1 })).toBe(0);
    const mangoTree = { plantCount: 1, densityPct: 100, fertility: 1, stage: 10, harvestCount: 0 };
    expect(getPlotPlantCount(CROPS.mango, mangoTree)).toBe(1);
    expect(estimateHarvestWeightKg(CROPS.mango, mangoTree)).toBe(14.4);
    expect(estimateSeedHarvestCount(CROPS.mango, mangoTree)).toBe(0);
  });

  it('doubles annual plot expansion price after each unlock starting at 450,000 VND', () => {
    expect(computeExpandPlotPrice(9)).toBe(450_000);
    expect(computeExpandPlotPrice(10)).toBe(450_000);
    expect(computeExpandPlotPrice(11)).toBe(900_000);
    expect(computeExpandPlotPrice(12)).toBe(1_800_000);
    expect(computeExpandPlotPrice(13)).toBe(3_600_000);

    expect(computeExpandPlotPrice(3, 'perennial')).toBe(450_000);
    expect(computeExpandPlotPrice(4, 'perennial')).toBe(450_000);
    expect(computeExpandPlotPrice(5, 'perennial')).toBe(900_000);
    expect(computeExpandPlotPrice(6, 'perennial')).toBe(1_800_000);
  });

  it('provides a dedicated custom icon for every built-in crop and falls back safely for unknown IDs', () => {
    for (const cropId of Object.keys(CROPS)) {
      expect(hasDedicatedCropIcon(cropId)).toBe(true);
    }
    expect(hasDedicatedCropIcon('dragon_fruit')).toBe(false);

    const validUri = toSafeSvgDataUri('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>');
    expect(validUri).toContain('data:image/svg+xml;charset=utf-8,');
    expect(validUri).toContain('http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg');

    const strippedUri = toSafeSvgDataUri(
      '<svg viewBox="0 0 24 24"><script>alert(1)</script><circle cx="12" cy="12" r="8"/></svg>',
    );
    expect(strippedUri).not.toBeNull();
    expect(strippedUri).not.toContain('script');
    expect(toSafeSvgDataUri('not svg')).toBeNull();

    expect(toSafeIconUrl('https://pub.r2.dev/crops/dragon_fruit.svg')).toBe(
      'https://pub.r2.dev/crops/dragon_fruit.svg',
    );
    expect(toSafeIconUrl('/icons/a.svg')).toBe('/icons/a.svg');
    expect(toSafeIconUrl('javascript:alert(1)')).toBeNull();
  });

  it('runs the full Fish Pond construction, treatment, pumping, and seasonal water maintenance lifecycle', () => {
    let state = {
      ...createInitialGardenState(),
      cycle: 1,
      balanceVnd: 100_000_000,
    };

    expect(getFishPondState(state).status).toBe('locked');

    state = startFishPondConstruction(state);
    expect(state.balanceVnd).toBe(50_000_000);
    expect(state.fishPondUnlocked).toBe(true);
    expect(getFishPondState(state).status).toBe('building');
    expect(getFishPondState(state).cyclesRemaining).toBe(20);

    for (let i = 0; i < 19; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(getFishPondState(state).status).toBe('building');
    expect(getFishPondState(state).cyclesRemaining).toBe(1);

    state = advanceOneCycle(state, () => 0.9);
    expect(getFishPondState(state).status).toBe('needs_treatment');
    expect(getFishPondState(state).cyclesRemaining).toBe(0);

    state = treatNewFishPond(state);
    expect(state.balanceVnd).toBe(40_000_000);
    expect(getFishPondState(state).status).toBe('needs_water');

    state = startFishPondPumping(state);
    expect(state.balanceVnd).toBe(20_000_000);
    expect(getFishPondState(state).status).toBe('pumping');
    expect(getFishPondState(state).cyclesRemaining).toBe(5);

    for (let i = 0; i < 4; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(getFishPondState(state).status).toBe('pumping');
    expect(getFishPondState(state).cyclesRemaining).toBe(1);

    state = advanceOneCycle(state, () => 0.9);
    expect(state.cycle).toBe(26);
    expect(getFishPondState(state)).toMatchObject({
      status: 'ready',
      cyclesRemaining: 0,
      waterQualityPct: 100,
      needsSeasonTreatment: false,
      lastTreatedSeasonIndex: 2,
    });

    for (let i = 0; i < 5; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(state.cycle).toBe(31);
    expect(getFishPondState(state).needsSeasonTreatment).toBe(true);
    expect(getFishPondState(state).waterQualityPct).toBeLessThan(100);

    state = treatFishPondSeasonWater(state);
    expect(state.balanceVnd).toBe(19_000_000);
    expect(getFishPondState(state).needsSeasonTreatment).toBe(false);
    expect(getFishPondState(state).waterQualityPct).toBe(100);
    expect(getFishPondState(state).lastTreatedSeasonIndex).toBe(3);
  });

  it('serves all 24 World Exploration items from D1 and reflects DB price updates', async () => {
    const env = createMockEnv();

    const initialRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/world-items'),
      env,
    );
    expect(initialRes.status).toBe(200);
    const initialData = (await initialRes.json()) as { items: typeof DEFAULT_WORLD_ITEMS };
    expect(Object.keys(initialData.items)).toHaveLength(24);
    expect(initialData.items.wild_pennywort.basePriceVnd).toBe(38_000);

    await env.DB.prepare('UPDATE garden_world_items SET base_price_vnd = ?1 WHERE id = ?2')
      .bind(49_000, 'wild_pennywort')
      .run();

    const updatedRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/world-items'),
      env,
    );
    const updatedData = (await updatedRes.json()) as { items: typeof DEFAULT_WORLD_ITEMS };
    expect(updatedData.items.wild_pennywort.basePriceVnd).toBe(49_000);

    const meRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/me?guestId=world-items-player'),
      env,
    );
    expect(meRes.status).toBe(200);
    const meData = (await meRes.json()) as { worldItems: typeof DEFAULT_WORLD_ITEMS };
    expect(meData.worldItems.wild_pennywort.basePriceVnd).toBe(49_000);
  });

  it('supports World Exploration activities, stamina regeneration, traps/nets, and shipping bin transfers', () => {
    let state = createInitialGardenState();
    expect(getWorldState(state).stamina).toBe(10);

    const blockedFish = performWorldActivity(state, 'irrigation_lake', 'fish_lake', DEFAULT_WORLD_ITEMS, () => 0.2);
    expect(getWorldState(blockedFish).stamina).toBe(10);
    expect(getWorldState(blockedFish).bag).toHaveLength(0);

    state = {
      ...state,
      inventory: {
        ...state.inventory,
        fishing_rod: 1,
        crab_trap: 1,
        fish_trap: 1,
        fishing_net: 1,
      },
    };

    state = performWorldActivity(state, 'community_forest', 'forage_wild_veg', DEFAULT_WORLD_ITEMS, () => 0.1);
    expect(getWorldState(state).stamina).toBe(9);
    state = performWorldActivity(state, 'primary_forest', 'forage_herb', DEFAULT_WORLD_ITEMS, () => 0.5);
    expect(getWorldState(state).stamina).toBe(7);
    state = performWorldActivity(state, 'primary_forest', 'gather_wood', DEFAULT_WORLD_ITEMS, () => 0.5);
    expect(getWorldState(state).stamina).toBe(5);
    state = performWorldActivity(state, 'riverbank', 'scoop_sand', DEFAULT_WORLD_ITEMS, () => 0.5);
    expect(getWorldState(state).stamina).toBe(3);
    state = performWorldActivity(state, 'riverbank', 'gather_pebble', DEFAULT_WORLD_ITEMS, () => 0.5);
    expect(getWorldState(state).stamina).toBe(1);
    state = performWorldActivity(state, 'irrigation_lake', 'catch_snail', DEFAULT_WORLD_ITEMS, () => 0.5);
    expect(getWorldState(state).stamina).toBe(0);

    state = advanceOneCycle(state, () => 0.9);
    expect(getWorldState(state).stamina).toBe(2);
    state = performWorldActivity(state, 'irrigation_lake', 'fish_lake', DEFAULT_WORLD_ITEMS, () => 0.2);
    expect(getWorldState(state).stamina).toBe(0);

    state = advanceOneCycle(state, () => 0.9);
    expect(getWorldState(state).stamina).toBe(2);
    state = performWorldActivity(state, 'riverbank', 'fish_river', DEFAULT_WORLD_ITEMS, () => 0.2);
    expect(getWorldState(state).stamina).toBe(0);

    state = deployWorldTrap(state, 'crab_trap');
    state = deployWorldTrap(state, 'fish_trap');
    state = deployWorldTrap(state, 'cast_net');
    expect(state.inventory.crab_trap).toBe(0);
    expect(state.inventory.fish_trap).toBe(0);
    expect(state.inventory.fishing_net).toBe(0);
    expect(getWorldState(state).activeTraps).toHaveLength(3);

    for (let i = 0; i < 2; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    const crabTrap = getWorldState(state).activeTraps.find((t) => t.kind === 'crab_trap')!;
    expect(crabTrap.cyclesRemaining).toBe(0);
    expect(getWorldState(state).activeTraps.find((t) => t.kind === 'fish_trap')!.cyclesRemaining).toBe(1);
    expect(getWorldState(state).activeTraps.find((t) => t.kind === 'cast_net')!.cyclesRemaining).toBe(2);

    state = collectWorldTrap(state, crabTrap.id, DEFAULT_WORLD_ITEMS, () => 0.5);
    expect(state.inventory.crab_trap).toBe(1);

    state = advanceOneCycle(state, () => 0.9);
    const fishTrap = getWorldState(state).activeTraps.find((t) => t.kind === 'fish_trap')!;
    expect(fishTrap.cyclesRemaining).toBe(0);
    state = collectWorldTrap(state, fishTrap.id, DEFAULT_WORLD_ITEMS, () => 0.5);
    expect(state.inventory.fish_trap).toBe(1);

    state = advanceOneCycle(state, () => 0.9);
    const netTrap = getWorldState(state).activeTraps.find((t) => t.kind === 'cast_net')!;
    expect(netTrap.cyclesRemaining).toBe(0);
    state = collectWorldTrap(state, netTrap.id, DEFAULT_WORLD_ITEMS, () => 0.5);
    expect(state.inventory.fishing_net).toBe(1);

    const bagCountBeforeShip = getWorldState(state).bag.length;
    expect(bagCountBeforeShip).toBeGreaterThanOrEqual(7);
    state = shipWorldBagToBin(state);
    expect(getWorldState(state).bag).toHaveLength(0);
    expect(state.shippingBin.length).toBeGreaterThanOrEqual(bagCountBeforeShip);
  });

  it('hires Farm Worker for 500,000 VND per season (10 cycles) to auto-water, clear pests, harvest, and optionally auto-renew', () => {
    const base = createInitialGardenState();
    let state = {
      ...base,
      cycle: 10,
      season: 'dry' as const,
      balanceVnd: 2_000_000,
      waterSource: 'well' as const,
      waterLevel: 5,
      plots: base.plots.map((plot, idx) => {
        if (idx === 0) {
          return {
            ...plot,
            cropId: 'cabbage',
            stage: 5,
            dryCycles: 1,
            wateredThisCycle: false,
            hasPest: true,
            appearancePct: 100,
            attachments: ['trellis'] as ('net' | 'trellis' | 'sprinkler')[],
          };
        }
        if (idx === 1) {
          return {
            ...plot,
            cropId: 'cabbage',
            stage: 24,
            fertility: 1,
            plantCount: 1000,
            wateredThisCycle: true,
            attachments: ['net', 'sprinkler'] as ('net' | 'trellis' | 'sprinkler')[],
          };
        }
        return plot;
      }),
    };

    state = hireFarmWorker(state);
    expect(state.balanceVnd).toBe(1_500_000);
    expect(getFarmWorkerState(state).hired).toBe(true);
    expect(getFarmWorkerState(state).cyclesRemaining).toBe(10);

    state = advanceOneCycle(state, () => 0.9);
    expect(state.plots[0].cropId).toBe('cabbage');
    expect(state.plots[0].dryCycles).toBe(0);
    expect(state.plots[0].hasPest).toBe(false);
    expect(state.plots[0].appearancePct).toBe(100);
    expect(state.plots[0].wasPestBitten).toBe(false);

    expect(state.plots[1].cropId).toBeNull();
    expect(state.plots[1].attachments).toEqual(['net', 'sprinkler']);
    expect(state.shippingBin).toHaveLength(1);
    expect(state.shippingBin[0].weightKg).toBe(250);
    expect(getFarmWorkerState(state).cyclesRemaining).toBe(9);

    for (let i = 0; i < 9; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(getFarmWorkerState(state).hired).toBe(false);
    expect(getFarmWorkerState(state).cyclesRemaining).toBe(0);

    state = hireFarmWorker(state);
    state = toggleFarmWorkerAutoRenew(state);
    expect(state.balanceVnd).toBe(1_000_000);
    expect(getFarmWorkerState(state).autoRenew).toBe(true);
    expect(getFarmWorkerState(state).cyclesRemaining).toBe(10);

    for (let i = 0; i < 10; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(state.balanceVnd).toBe(500_000);
    expect(getFarmWorkerState(state).hired).toBe(true);
    expect(getFarmWorkerState(state).cyclesRemaining).toBe(10);

    const refillCase = {
      ...state,
      cycle: 10,
      season: 'dry' as const,
      waterSource: 'clean' as const,
      waterLevel: 0,
      balanceVnd: 100_000,
      plots: state.plots.map((plot, idx) =>
        idx === 0
          ? { ...plot, cropId: 'cabbage', stage: 1, wateredThisCycle: false, dryCycles: 1 }
          : plot,
      ),
    };
    const afterRefill = advanceOneCycle(refillCase, () => 0.9);
    expect(afterRefill.balanceVnd).toBe(85_000);
    expect(afterRefill.plots[0].dryCycles).toBe(0);
  });
});

describe('Global Server Logs API', () => {
  it('records explicit POST /api/logs entries, automatic route actions, and returns them from GET /api/logs', async () => {
    const env = createMockEnv();

    const postRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'garden',
          action: 'PLANT',
          detail: 'Planted cabbage on Plot #1',
          guestId: 'guest-test',
        }),
      }),
      env,
    );
    expect(postRes.status).toBe(201);

    const buildRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ configuration: 'Debug', platform: 'Any CPU', action: 'Build' }),
      }),
      env,
    );
    expect(buildRes.status).toBe(200);

    const getRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/logs'),
      env,
    );
    expect(getRes.status).toBe(200);
    const data = (await getRes.json()) as {
      logs: Array<{ actor: string; category: string; action: string; detail: string }>;
    };
    expect(data.logs.length).toBe(2);
    expect(data.logs[0].category).toBe('build');
    expect(data.logs[1].detail).toBe('Planted cabbage on Plot #1');
  });
});

describe('URL Query State Helpers', () => {
  it('adds, updates, and deletes query parameters while preserving unrelated parameters', () => {
    const step1 = buildQueryString('?tab=file-page-chat&room=general', {
      room: 'garden-ops',
      theme: 'vs2026-tinted',
    });
    expect(step1).toBe('tab=file-page-chat&room=garden-ops&theme=vs2026-tinted');

    const step2 = buildQueryString(`?${step1}&visit=player-a`, {
      visit: null,
      gtab: 'town',
    });
    expect(step2).toBe('tab=file-page-chat&room=garden-ops&theme=vs2026-tinted&gtab=town');
  });
});

describe('Dynamic Market Pricing Engine', () => {
  it('adapts server baseline dynamically, enforces -30% floor then -70% deep crash after >5 cycles, and balances buy/sell spread', () => {
    // 1. Dynamic baseline adapts as server-wide average rises
    const lowBaseline = computeDynamicServerBaseline(20, [15, 25, 20]);
    expect(lowBaseline).toBe(20);
    const higherBaseline = computeDynamicServerBaseline(lowBaseline, [120, 140, 160]);
    expect(higherBaseline).toBeGreaterThan(60);

    // 2. Oversupply drops price toward -30% floor (0.70x) without crashing past -30% during first 5 floor cycles
    let multiplier = 1.0;
    let floorStreak = 0;
    for (let i = 0; i < 6; i += 1) {
      const settled = settleItemCyclePrice({
        basePriceVnd: 10_000,
        currentMultiplier: multiplier,
        floorStreak,
        soldQty: 200,
        boughtQty: 0,
        baselineQty: 20,
      });
      multiplier = settled.nextMultiplier;
      floorStreak = settled.nextFloorStreak;
      expect(settled.buyPriceVnd).toBeGreaterThan(settled.sellPriceVnd);
      if (floorStreak <= 5) {
        expect(multiplier).toBeGreaterThanOrEqual(MARKET_FLOOR_1);
      }
    }
    expect(multiplier).toBe(MARKET_FLOOR_1);
    expect(floorStreak).toBe(4);

    // 3. Staying stuck at -30% floor for > 5 consecutive cycles unlocks deep crash down to -70% (0.30x)
    for (let i = 0; i < 10; i += 1) {
      const settled = settleItemCyclePrice({
        basePriceVnd: 10_000,
        currentMultiplier: multiplier,
        floorStreak,
        soldQty: 200,
        boughtQty: 0,
        baselineQty: 20,
      });
      multiplier = settled.nextMultiplier;
      floorStreak = settled.nextFloorStreak;
    }
    expect(floorStreak).toBeGreaterThan(5);
    expect(multiplier).toBeLessThan(MARKET_FLOOR_1);
    expect(multiplier).toBeGreaterThanOrEqual(MARKET_FLOOR_2);

    // 4. Undersupply / zero sales recovers price and rises up to +45% scarcity ceiling
    for (let i = 0; i < 20; i += 1) {
      const settled = settleItemCyclePrice({
        basePriceVnd: 10_000,
        currentMultiplier: multiplier,
        floorStreak,
        soldQty: 0,
        boughtQty: 0,
        baselineQty: 20,
      });
      multiplier = settled.nextMultiplier;
      floorStreak = settled.nextFloorStreak;
    }
    expect(multiplier).toBe(MARKET_CEILING);
    expect(floorStreak).toBe(0);

    // 5. Restaurant buying offsets oversupply (no arbitrage: buyPrice > sellPrice)
    const relieved = settleItemCyclePrice({
      basePriceVnd: 10_000,
      currentMultiplier: 1.0,
      floorStreak: 0,
      soldQty: 100,
      boughtQty: 110,
      baselineQty: 20,
    });
    expect(relieved.nextMultiplier).toBeGreaterThanOrEqual(1.0);
    expect(computeBuyPrice(10_000)).toBe(11_500);
  });

  it('allows Farm Worker to auto-plant highest-ROI crops and auto-apply base & top fertilizers', () => {
    const base = createInitialGardenState();
    let state = {
      ...base,
      balanceVnd: 5_000_000,
      waterSource: 'well' as const,
      inventory: {
        baseFertilizer: 1,
        topFertilizer: 1,
      },
      // Keep only 1 empty annual plot and 1 empty wetland plot to isolate behavior
      plots: [base.plots[0], base.plots.find((p) => p.zone === 'wetland')!],
    };

    const bestAnnual = selectBestRoiCropForPlot(state.plots[0]);
    expect(bestAnnual).not.toBeNull();
    expect(computeCropPlotRoi(bestAnnual!, state.plots[0])).toBeGreaterThan(0);

    state = hireFarmWorker(state);
    state = toggleFarmWorkerTask(state, 'plant');
    state = toggleFarmWorkerTask(state, 'fertilize');
    expect(getFarmWorkerState(state).tasks.plant).toBe(true);
    expect(getFarmWorkerState(state).tasks.fertilize).toBe(true);

    const after = advanceOneCycle(state, () => 0.9);
    // Both plots should be auto-planted with highest-ROI crops for their respective zones
    expect(after.plots[0].cropId).toBe(bestAnnual!.id);
    expect(after.plots[0].tilled).toBe(true);
    expect(after.plots[0].baseFertilized).toBe(true);
    expect(after.plots[0].topFertilized).toBe(true);
    expect(after.plots[0].wateredThisCycle).toBe(true);

    const bestWetland = selectBestRoiCropForPlot(state.plots[1]);
    expect(bestWetland).not.toBeNull();
    expect(after.plots[1].cropId).toBe(bestWetland!.id);
    expect(after.plots[1].baseFertilized).toBe(true);
    expect(after.plots[1].topFertilized).toBe(true);

    // 1 base & 1 top from inventory used for plot 0, 1 base (45k) + 1 top (55k) bought for plot 1
    expect(after.inventory.baseFertilizer).toBe(0);
    expect(after.inventory.topFertilizer).toBe(0);
    expect(after.balanceVnd).toBeLessThan(4_500_000);

    // Enable auto-sell and verify worker sells items in shippingBin
    const withBin = toggleFarmWorkerTask(
      {
        ...after,
        shippingBin: [
          {
            id: 'bin-test-1',
            cropId: 'cabbage',
            name: 'Bắp cải',
            weightKg: 100,
            appearancePct: 100,
            isOverripe: false,
            unitPriceVnd: 12_000,
          },
        ],
      },
      'sell',
    );
    const balanceBeforeSell = withBin.balanceVnd;
    const afterSell = advanceOneCycle(withBin, () => 0.9);
    expect(afterSell.shippingBin).toHaveLength(0);
    expect(afterSell.balanceVnd).toBeGreaterThanOrEqual(balanceBeforeSell + 1_200_000);
  });

  it('supports per-plot Farm Worker crop override and seed vs sell harvest mode', () => {
    const base = createInitialGardenState();
    let state = {
      ...base,
      balanceVnd: 5_000_000,
      waterSource: 'well' as const,
      inventory: {},
      plots: [base.plots[0]],
    };

    state = hireFarmWorker(state);
    state = toggleFarmWorkerTask(state, 'plant');
    state = setPlotWorkerConfig(state, state.plots[0].id, {
      workerCropId: 'carrot',
      workerHarvestMode: 'seed',
    });

    // 1. Worker plants configured 'carrot' on empty plot 0
    state = advanceOneCycle(state, () => 0.9);
    expect(state.plots[0].cropId).toBe('carrot');
    expect(state.plots[0].workerCropId).toBe('carrot');
    expect(state.plots[0].workerHarvestMode).toBe('seed');

    // 2. At harvestCycles (22), worker in 'seed' mode does NOT harvest early for sale
    const atHarvestStage = {
      ...state,
      plots: [{ ...state.plots[0], stage: CROPS.carrot.harvestCycles, wateredThisCycle: true }],
    };
    const waitingForSeeds = advanceOneCycle(atHarvestStage, () => 0.9);
    expect(waitingForSeeds.plots[0].cropId).toBe('carrot');

    // 3. At seedCycles (35), worker harvests seeds into inventory and preserves plot worker config
    const atSeedStage = {
      ...waitingForSeeds,
      plots: [
        {
          ...waitingForSeeds.plots[0],
          stage: CROPS.carrot.seedCycles!,
          wateredThisCycle: true,
        },
      ],
    };
    const afterSeedHarvest = advanceOneCycle(atSeedStage, () => 0.9);
    expect(afterSeedHarvest.plots[0].cropId).toBeNull();
    expect(afterSeedHarvest.plots[0].workerCropId).toBe('carrot');
    expect(afterSeedHarvest.plots[0].workerHarvestMode).toBe('seed');
    expect(afterSeedHarvest.inventory.seed_carrot).toBeGreaterThan(0);
  });

  it('initializes 10 named automated bots with full farming automation for market stabilization', () => {
    expect(GARDEN_BOT_PROFILES).toHaveLength(10);
    const uniqueIds = new Set(GARDEN_BOT_PROFILES.map((b) => b.ownerId));
    expect(uniqueIds.size).toBe(10);

    const botState = createInitialBotGardenState(GARDEN_BOT_PROFILES[1], 1, CROPS);
    const worker = getFarmWorkerState(botState);
    expect(worker.hired).toBe(true);
    expect(worker.autoRenew).toBe(true);
    expect(worker.tasks.water).toBe(true);
    expect(worker.tasks.pest).toBe(true);
    expect(worker.tasks.harvest).toBe(true);
    expect(worker.tasks.plant).toBe(true);
    expect(worker.tasks.fertilize).toBe(true);
    expect(worker.tasks.expandPlot).toBe(true);
    expect(worker.tasks.equipAttachments).toBe(true);

    const nextBotState = advanceOneCycle(botState, () => 0.9, CROPS, { cabbage: 1.3 });
    expect(nextBotState.plots.some((p) => p.cropId !== null && p.baseFertilized && p.topFertilized)).toBe(true);
    expect(nextBotState.plots.filter((p) => p.zone === 'annual').length).toBeGreaterThan(10);
    expect(nextBotState.plots[0].attachments).toEqual(
      expect.arrayContaining(['net', 'trellis', 'sprinkler']),
    );
  });

  it('allows Farm Worker to auto-expand plots and equip full attachments (net, trellis, sprinkler)', () => {
    const base = createInitialGardenState();
    let state = {
      ...base,
      balanceVnd: 20_000_000,
      waterSource: 'well' as const,
      inventory: {
        net: 1,
      },
      plots: [base.plots[0], base.plots.find((p) => p.zone === 'perennial')!],
    };

    state = hireFarmWorker(state);
    state = toggleFarmWorkerTask(state, 'expandPlot');
    state = toggleFarmWorkerTask(state, 'equipAttachments');

    const after = advanceOneCycle(state, () => 0.9);
    // Annual expanded from 1 -> 2, perennial expanded from 1 -> 2
    expect(computeExpandPlotPrice(3, 'wetland')).toBe(450_000);
    expect(computeExpandPlotPrice(4, 'wetland')).toBe(900_000);
    expect(after.plots.filter((p) => p.zone === 'annual')).toHaveLength(2);
    expect(after.plots.filter((p) => p.zone === 'perennial')).toHaveLength(2);
    expect(after.plots.filter((p) => p.zone === 'wetland')).toHaveLength(1);
    // Annual plots have net + trellis + sprinkler; perennial plots have net + sprinkler
    expect(after.plots[0].attachments).toEqual(['net', 'trellis', 'sprinkler']);
    expect(after.plots[1].attachments).toEqual(['net', 'sprinkler']);
    expect(after.inventory.net).toBe(0);
    expect(after.balanceVnd).toBeLessThan(20_000_000);
  });

  it('supports Fish Pond cage expansion, stocking, per-cycle feeding, starvation, harvesting, and Farm Worker automation', () => {
    const base = createInitialGardenState();
    let state = {
      ...base,
      balanceVnd: 50_000_000,
      fishPondUnlocked: true,
      fishPond: {
        status: 'ready' as const,
        cyclesRemaining: 0,
        totalCycles: 0,
        waterQualityPct: 100,
        needsSeasonTreatment: false,
        lastTreatedSeasonIndex: 0,
        cages: getFishPondCages({
          status: 'ready',
          cyclesRemaining: 0,
          totalCycles: 0,
          waterQualityPct: 100,
          needsSeasonTreatment: false,
          lastTreatedSeasonIndex: 0,
        }),
      },
    };

    // 1. Expand cages 3 -> 4
    expect(getFishPondCages(getFishPondState(state))).toHaveLength(3);
    state = expandFishPondCage(state);
    expect(getFishPondCages(getFishPondState(state))).toHaveLength(4);

    // 2. Stock cage-1 with tilapia (1,200,000 VND) and feed manually across cycles
    state = stockFishCage(state, 'cage-1', 'tilapia');
    expect(getFishPondCages(getFishPondState(state))[0].speciesId).toBe('tilapia');
    for (let i = 0; i < FISH_SPECIES.tilapia.harvestCycles; i += 1) {
      state = feedFishCage(state, 'cage-1');
      state = advanceOneCycle(state, () => 0.9);
    }
    const readyCage = getFishPondCages(getFishPondState(state))[0];
    expect(readyCage.stage).toBe(FISH_SPECIES.tilapia.harvestCycles);

    state = harvestFishCage(state, 'cage-1');
    expect(state.shippingBin).toHaveLength(1);
    expect(state.shippingBin[0].weightKg * state.shippingBin[0].unitPriceVnd).toBeGreaterThanOrEqual(
      14_000_000,
    );

    // 3. Starving 3 cycles kills stocked fish
    state = stockFishCage(state, 'cage-2', 'carp');
    state = {
      ...state,
      fishPond: {
        ...getFishPondState(state),
        cages: getFishPondCages(getFishPondState(state)).map((c) =>
          c.id === 'cage-2' ? { ...c, fedThisCycle: false } : c,
        ),
      },
    };
    state = advanceOneCycle(state, () => 0.9);
    state = advanceOneCycle(state, () => 0.9);
    state = advanceOneCycle(state, () => 0.9);
    expect(getFishPondCages(getFishPondState(state))[1].speciesId).toBeNull();

    // 4. Farm Worker fishPond automation: auto-stocks highest-ROI fish and feeds automatically
    state = hireFarmWorker(state);
    state = toggleFarmWorkerTask(state, 'fishPond');
    const afterWorker = advanceOneCycle(state, () => 0.9);
    const workerCages = getFishPondCages(getFishPondState(afterWorker));
    expect(workerCages.every((c) => c.speciesId !== null)).toBe(true);
    expect(workerCages.every((c) => c.stage >= 1)).toBe(true);
    expect(workerCages.every((c) => c.fedThisCycle)).toBe(true);
  });

  it('supports Chicken Coop BOM construction, egg laying, chick incubation, broiler meat, and Farm Worker automation', () => {
    const base = createInitialGardenState();
    let state = {
      ...base,
      balanceVnd: 40_000_000,
      inventory: {
        cat_song: 2, // River sand from World Exploration counts toward coop BOM
      },
    };

    // 1. Buy remaining BOM materials & build coop (8 cycles)
    expect(computeMissingCoopMaterialsCost(state)).toBeGreaterThan(0);
    state = buyMissingCoopMaterials(state);
    expect(computeMissingCoopMaterialsCost(state)).toBe(0);

    state = startChickenCoopConstruction(state);
    expect(getChickenCoopState(state).status).toBe('building');
    for (let i = 0; i < COOP_BUILD_CYCLES; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(getChickenCoopState(state).status).toBe('ready');

    // 2. Expand slot 3 -> 4, stock layer_hen, feed 3 cycles to lay eggs
    expect(getCoopSlots(getChickenCoopState(state))).toHaveLength(3);
    state = expandChickenCoopSlot(state);
    expect(getCoopSlots(getChickenCoopState(state))).toHaveLength(4);

    state = stockChickenSlot(state, 'coop-1', 'layer_hen');
    for (let i = 0; i < CHICKEN_SPECIES.layer_hen.harvestCycles; i += 1) {
      state = feedChickenSlot(state, 'coop-1');
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(state.inventory.chicken_egg_stock).toBeGreaterThan(0);
    expect(state.shippingBin.some((it) => it.cropId === 'chicken_egg')).toBe(true);

    // 3. Incubate 35 eggs -> hatch chicks into inventory after 5 cycles, then stock broiler for free
    state = {
      ...state,
      inventory: {
        ...state.inventory,
        chicken_egg_stock: COOP_INCUBATE_EGGS,
      },
    };
    state = startChickenIncubation(state);
    expect(getChickenCoopState(state).incubator?.active).toBe(true);
    for (let i = 0; i < COOP_INCUBATE_CYCLES; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(getChickenCoopState(state).incubator?.active).toBe(false);
    const hatchedChicks = state.inventory.chicken_chicks ?? 0;
    expect(hatchedChicks).toBeGreaterThanOrEqual(25);

    // 4. Stock broiler_chicken, feed 14 cycles, harvest chicken_meat
    state = stockChickenSlot(state, 'coop-2', 'broiler_chicken');
    for (let i = 0; i < CHICKEN_SPECIES.broiler_chicken.harvestCycles; i += 1) {
      state = feedChickenSlot(state, 'coop-2');
      state = advanceOneCycle(state, () => 0.9);
    }
    state = harvestChickenSlot(state, 'coop-2');
    expect(state.shippingBin.some((it) => it.cropId === 'chicken_meat')).toBe(true);

    // 5. Farm Worker chickenCoop automation stocks empty slots and feeds automatically
    state = hireFarmWorker(state);
    state = toggleFarmWorkerTask(state, 'chickenCoop');
    const afterWorker = advanceOneCycle(state, () => 0.9);
    expect(getCoopSlots(getChickenCoopState(afterWorker)).every((s) => s.flockType !== null)).toBe(true);
  });

  it('supports Duck Coop 4-group BOM construction, egg laying, duckling incubation, meat harvest, and Farm Worker automation', () => {
    const base = createInitialGardenState();
    let state = {
      ...base,
      balanceVnd: 50_000_000,
      inventory: {
        cat_song: 1,
      },
    };

    expect(computeMissingDuckMaterialsCost(state)).toBeGreaterThan(0);
    state = buyMissingDuckMaterials(state);
    expect(computeMissingDuckMaterialsCost(state)).toBe(0);

    state = startDuckCoopConstruction(state);
    expect(getDuckCoopState(state).status).toBe('building');
    for (let i = 0; i < DUCK_BUILD_CYCLES; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(getDuckCoopState(state).status).toBe('ready');

    expect(getDuckSlots(getDuckCoopState(state))).toHaveLength(3);
    state = expandDuckCoopSlot(state);
    expect(getDuckSlots(getDuckCoopState(state))).toHaveLength(4);

    state = stockDuckSlot(state, 'duck-1', 'layer_duck');
    for (let i = 0; i < DUCK_SPECIES.layer_duck.harvestCycles; i += 1) {
      state = feedDuckSlot(state, 'duck-1');
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(state.inventory.duck_egg_stock).toBeGreaterThan(0);
    expect(state.shippingBin.some((it) => it.cropId === 'duck_egg')).toBe(true);

    state = {
      ...state,
      inventory: {
        ...state.inventory,
        duck_egg_stock: DUCK_INCUBATE_EGGS,
      },
    };
    state = startDuckIncubation(state);
    expect(getDuckCoopState(state).incubator?.active).toBe(true);
    for (let i = 0; i < DUCK_INCUBATE_CYCLES; i += 1) {
      state = advanceOneCycle(state, () => 0.9);
    }
    expect(getDuckCoopState(state).incubator?.active).toBe(false);
    expect(state.inventory.duck_chicks).toBeGreaterThanOrEqual(25);

    state = stockDuckSlot(state, 'duck-2', 'meat_duck');
    for (let i = 0; i < DUCK_SPECIES.meat_duck.harvestCycles; i += 1) {
      state = feedDuckSlot(state, 'duck-2');
      state = advanceOneCycle(state, () => 0.9);
    }
    state = harvestDuckSlot(state, 'duck-2');
    expect(state.shippingBin.some((it) => it.cropId === 'duck_meat')).toBe(true);

    state = hireFarmWorker(state);
    state = toggleFarmWorkerTask(state, 'duckCoop');
    const afterWorker = advanceOneCycle(state, () => 0.9);
    expect(getDuckSlots(getDuckCoopState(afterWorker)).every((s) => s.flockType !== null)).toBe(true);
  });

  it('allows Farm Worker to automatically explore the World and transfer gathered loot to shippingBin', () => {
    const base = createInitialGardenState();
    let state = {
      ...base,
      balanceVnd: 2_000_000,
      inventory: {
        ...base.inventory,
        fishing_rod: 1,
      },
    };

    state = hireFarmWorker(state);
    state = toggleFarmWorkerTask(state, 'worldExplore');
    expect(getFarmWorkerState(state).tasks.worldExplore).toBe(true);

    const after = advanceOneCycle(state, () => 0.5);
    expect(getWorldState(after).stamina).toBeLessThan(100);
    expect(after.shippingBin.length).toBeGreaterThan(0);
  });

  it('runs unified 3-column Restaurant simulation, transfers Garden shippingBin to Fridge, and prioritizes shortage crops for Farm Worker', () => {
    let g = createInitialGardenState();
    g = {
      ...g,
      balanceVnd: 1_000_000,
      shippingBin: [
        { id: 'bin-coriander', cropId: 'coriander', name: 'Ngò rí', weightKg: 6, appearancePct: 100, isOverripe: false, unitPriceVnd: 2_000 },
        { id: 'bin-grape', cropId: 'wine_grape', name: 'Nho rượu', weightKg: 4, appearancePct: 100, isOverripe: false, unitPriceVnd: 10_000 },
      ],
    };

    const beforeBalance = g.balanceVnd;
    const initialCoriander = g.restaurant?.fridge['coriander'] ?? 0;
    const initialGrape = g.restaurant?.fridge['wine_grape'] ?? 0;
    g = transferShippingBinToFridge(g);
    expect(g.balanceVnd).toBe(beforeBalance);
    expect(g.shippingBin.length).toBe(0);
    expect(g.restaurant?.fridge['coriander']).toBe(initialCoriander + 6);
    expect(g.restaurant?.fridge['wine_grape']).toBe(initialGrape + 4);

    let rest = g.restaurant ?? createInitialRestaurantState();
    rest = {
      ...rest,
      unlockedDishes: ['pho_bo'],
      activeMenu: ['pho_bo'],
      fridge: {
        ...rest.fridge,
        glutinous_rice: 6,
        chicken_meat: 6,
        coriander: 6,
      },
    };
    let sharedBalance = g.balanceVnd;
    for (let step = 0; step < 30; step++) {
      const res = stepRestaurantSimulation(rest, 0.8, sharedBalance, false, () => 0.2);
      rest = res.state;
      sharedBalance = res.nextBalanceVnd;
    }
    expect(rest.tables.filter((t) => t.status !== 'empty').length + rest.totalServed).toBeGreaterThan(0);
    expect(sharedBalance).toBeGreaterThanOrEqual(beforeBalance);

    const shortageCatalog = getRestaurantIngredientCatalog({
      ...rest,
      fridge: { coriander: 0 },
      lastCycleShortages: { coriander: 5 },
    });
    const corianderEntry = shortageCatalog.find((e) => e.itemId === 'coriander');
    expect(corianderEntry).toBeDefined();
    expect(corianderEntry?.shortageLastCycle).toBe(5);
    expect(corianderEntry?.isShortage).toBe(true);

    let workerState = createInitialGardenState();
    workerState = { ...workerState, balanceVnd: 1_500_000 };
    workerState = hireFarmWorker(workerState);
    workerState = toggleFarmWorkerTask(workerState, 'plant');
    workerState = {
      ...workerState,
      restaurant: {
        ...createInitialRestaurantState(),
        lastCycleShortages: { coriander: 4 },
      },
    };
    const afterWorkerCycle = advanceOneCycle(workerState, () => 0.5);
    const plantedCoriander = afterWorkerCycle.plots.some((p) => p.cropId === 'coriander');
    expect(plantedCoriander).toBe(true);
  });

  it('computes Restaurant ROI dashboard, tracks Market spend, and flags dishes selling at a loss', () => {
    let rest = createInitialRestaurantState();
    const bought = buyIngredientIntoFridge(rest, 500_000, 'coriander', 2, 10_000);
    rest = bought.state;
    expect(bought.boughtQty).toBe(2);
    expect(rest.cycleIngredientSpendVnd).toBe(20_000);

    const healthyDash = computeRestaurantRoiDashboard(rest, {
      glutinous_rice: 12_000,
      chicken_meat: 35_000,
      coriander: 8_000,
      mango: 18_000,
      lemon: 12_000,
    });
    expect(healthyDash.lossMenuDishes.length).toBe(0);
    expect(healthyDash.summary.cycleIngredientSpendVnd).toBe(20_000);
    expect(healthyDash.summary.breakEvenDishesPerCycle).toBeGreaterThan(0);

    const lossDash = computeRestaurantRoiDashboard(rest, {
      glutinous_rice: 50_000,
      chicken_meat: 600_000,
      coriander: 20_000,
      mango: 18_000,
      lemon: 12_000,
    });
    expect(lossDash.lossMenuDishes.some((d) => d.dishId === 'pho_bo')).toBe(true);
    const pho = lossDash.dishes.find((d) => d.dishId === 'pho_bo');
    expect(pho?.isSellingAtLoss).toBe(true);
    expect(pho?.grossProfitVnd).toBeLessThan(0);

    const activeCycle = {
      ...rest,
      cycleRevenueVnd: 285_000,
      totalServed: 3,
      cycleDishSales: { pho_bo: 3 },
    };
    const settled = settleRestaurantCycle(activeCycle, 1_000_000, 7);
    expect(settled.state.cycleHistory?.length).toBe(1);
    expect(settled.state.cycleHistory?.[0]?.cycle).toBe(7);
    expect(settled.state.cycleHistory?.[0]?.revenueVnd).toBe(285_000);
    expect(settled.state.cycleHistory?.[0]?.servedCount).toBe(3);

    // Variety-balanced dish selection spreads orders across food & drink
    let spreadRest = createInitialRestaurantState();
    spreadRest = { ...spreadRest, spawnCooldownSec: 0 };
    const pickedDishes = new Set<string>();
    for (let i = 0; i < 2; i++) {
      spreadRest = { ...spreadRest, spawnCooldownSec: 0 };
      const stepRes = stepRestaurantSimulation(spreadRest, 0.5, 1_000_000, false, () => 0);
      spreadRest = stepRes.state;
      for (const ord of spreadRest.orders) {
        pickedDishes.add(ord.dishId);
      }
    }
    expect(pickedDishes.size).toBe(2);

    // Multi-chef concurrency & 3-minute Rush Hour spawns 2 groups simultaneously and cooks food+drink concurrently
    let rushRest = createInitialRestaurantState();
    rushRest = assignStaffToSlot(rushRest, 'init_bar_1', 0, 'staff-init-chef-2').state;
    rushRest = { ...rushRest, spawnCooldownSec: 0 };
    const rushStep = stepRestaurantSimulation(rushRest, 0.5, 1_000_000, true, () => 0.1);
    const cookingCount = rushStep.state.orders.filter((o) => o.status === 'cooking').length;
    const occupiedTables = rushStep.state.tables.filter((t) => t.status !== 'empty').length;
    expect(occupiedTables).toBe(2);
    expect(cookingCount).toBe(2);

    // Server-side offline duration catch-up runs without UI open
    const offlineStart = createInitialRestaurantState();
    const offlineRes = simulateRestaurantDuration(offlineStart, 60, 1_000_000, false, () => 0.25);
    expect(offlineRes.state.totalServed).toBeGreaterThan(0);
    expect(offlineRes.nextBalanceVnd).toBeGreaterThan(1_000_000);

    // Kitchen auto-restock buys low ingredients and outputs boughtLines for Market D1
    const lowStockRest = {
      ...createInitialRestaurantState(),
      autoRestockFromMarket: true,
      fridge: { glutinous_rice: 0.1, chicken_meat: 0.1, coriander: 5, mango: 5, lemon: 5 },
    };
    const autoRestockRes = autoRestockRestaurantFromMarket(lowStockRest, 1_000_000, {
      glutinous_rice: 12_000,
      chicken_meat: 35_000,
    });
    expect(autoRestockRes.boughtLines.length).toBeGreaterThanOrEqual(2);
    expect(autoRestockRes.nextBalanceVnd).toBeLessThan(1_000_000);

    // Dynamic Fridge baseline scales with all-cycle average served count across cycles
    const busyRest = {
      ...createInitialRestaurantState(),
      fridgeCapacity: 120,
      autoRestockFromMarket: true,
      settledCyclesCount: 3,
      totalServed: 120, // 40 dishes/cycle average across 3 cycles
      totalDishSales: { pho_bo: 90, tra_dao_cam_sa: 30 }, // pho_bo avg 30/cycle -> ceil(30*1.25)=38 servings
      fridge: { glutinous_rice: 1, chicken_meat: 1, coriander: 1, mango: 1, lemon: 1 },
    };
    const baseline = getRestaurantBaselineSummary(busyRest);
    expect(baseline.settledCycles).toBe(3);
    expect(baseline.avgServedPerCycle).toBe(40);
    expect(baseline.getDishTargetServings('pho_bo')).toBe(38);
    const dynamicCatalog = getRestaurantIngredientCatalog(busyRest);
    const chickenTarget = dynamicCatalog.find((e) => e.itemId === 'chicken_meat')?.targetQty ?? 0;
    // 38 * 0.18kg = 6.84kg (much higher than fixed 10 * 0.18 = 1.8kg)
    expect(chickenTarget).toBe(6.84);
    const scaledRestock = autoRestockRestaurantFromMarket(busyRest, 5_000_000, {
      glutinous_rice: 12_000,
      chicken_meat: 35_000,
    });
    const boughtChicken = scaledRestock.boughtLines.find((l) => l.itemId === 'chicken_meat')?.qty ?? 0;
    expect(boughtChicken).toBeGreaterThanOrEqual(6);
    const settledBusy = settleRestaurantCycle(
      {
        ...busyRest,
        totalServed: 122,
        totalDishSales: { pho_bo: 92, tra_dao_cam_sa: 30 },
        cycleRevenueVnd: 100_000,
        cycleDishSales: { pho_bo: 2 },
      },
      1_000_000,
      4,
    );
    expect(settledBusy.state.settledCyclesCount).toBe(4);
    expect(settledBusy.state.lastCycleShortages.chicken_meat).toBe(5.84);

    // Farm Worker keeps chicken & duck slots fedThisCycle=true after advancing cycle
    let livestockState = createInitialGardenState();
    livestockState = {
      ...livestockState,
      balanceVnd: 5_000_000,
      chickenCoop: {
        ...livestockState.chickenCoop!,
        status: 'ready',
        slots: [{ id: 'slot-1', index: 1, flockType: 'layer_hen', birdCount: 50, stage: 1, batchesDone: 0, fedThisCycle: false, hungryCycles: 0 }],
      },
      duckCoop: {
        ...livestockState.duckCoop!,
        status: 'ready',
        slots: [{ id: 'duck-1', index: 1, flockType: 'layer_duck', birdCount: 50, stage: 1, batchesDone: 0, fedThisCycle: false, hungryCycles: 0 }],
      },
    };
    livestockState = hireFarmWorker(livestockState);
    livestockState = toggleFarmWorkerTask(livestockState, 'chickenCoop');
    livestockState = toggleFarmWorkerTask(livestockState, 'duckCoop');
    const afterLivestock = advanceOneCycle(livestockState, () => 0.9);
    expect(afterLivestock.chickenCoop?.slots[0]?.fedThisCycle).toBe(true);
    expect(afterLivestock.duckCoop?.slots[0]?.fedThisCycle).toBe(true);
  });

  it('supports 90m2 Cow Barn 12-item BOM, construction, Dairy Milk & Beef harvest, Farm Worker automation, and Bistro transfer', () => {
    expect(COW_BARN_MATERIALS.length).toBe(12);
    let cowState = { ...createInitialGardenState(), balanceVnd: 250_000_000 };
    const missingCost = computeMissingCowMaterialsCost(cowState);
    expect(missingCost).toBeGreaterThan(50_000_000);

    cowState = buyMissingCowMaterials(cowState);
    expect(computeMissingCowMaterialsCost(cowState)).toBe(0);

    cowState = startCowBarnConstruction(cowState);
    expect(getCowBarnState(cowState).status).toBe('building');
    expect(cowState.balanceVnd).toBeLessThan(250_000_000 - COW_LABOR_AND_EXTRAS_COST);

    for (let i = 0; i < COW_BUILD_CYCLES; i++) {
      cowState = advanceOneCycle(cowState, () => 0.9);
    }
    expect(getCowBarnState(cowState).status).toBe('ready');

    cowState = expandCowBarnSlot(cowState);
    expect(getCowBarnState(cowState).slots?.length).toBe(3);

    cowState = cleanCowBarn(cowState);
    expect(getCowBarnState(cowState).cleanlinessPct).toBe(100);

    cowState = stockCowSlot(cowState, 'cow-1', 'dairy_cow');
    cowState = stockCowSlot(cowState, 'cow-2', 'beef_cattle');
    for (let c = 0; c < 3; c++) {
      cowState = feedCowSlot(cowState, 'cow-1');
      cowState = feedCowSlot(cowState, 'cow-2');
      cowState = advanceOneCycle(cowState, () => 0.9);
    }
    expect(cowState.shippingBin.some((item) => item.cropId === 'fresh_milk')).toBe(true);

    // Feed beef cattle through remaining cycles using Farm Worker automation with auto-renew
    cowState = hireFarmWorker(cowState);
    cowState = toggleFarmWorkerAutoRenew(cowState);
    cowState = toggleFarmWorkerTask(cowState, 'cowBarn');
    for (let c = 0; c < 18; c++) {
      cowState = advanceOneCycle(cowState, () => 0.9);
    }
    expect(cowState.shippingBin.some((item) => item.cropId === 'beef_meat')).toBe(true);

    // Transfer fresh_milk and beef_meat straight to Bistro Fridge at 0 VND
    const milkTransferred = transferShippingBinToFridge(cowState, 'fresh_milk');
    const beefTransferred = transferShippingBinToFridge(cowState, 'beef_meat');
    expect(milkTransferred.balanceVnd).toBe(cowState.balanceVnd);
    expect(beefTransferred.balanceVnd).toBe(cowState.balanceVnd);
    expect((milkTransferred.restaurant?.fridge.fresh_milk ?? 0)).toBeGreaterThan(0);
    expect((beefTransferred.restaurant?.fridge.beef_meat ?? 0)).toBeGreaterThan(0);

    // Cow Cheese Vat: multi-tier fermentation (2c Mozzarella -> 4c Cheddar -> 7c Aged Cheese) & auto-butter churn
    expect(COW_MARKET_PRODUCTS.map((p) => p.id)).toEqual(
      expect.arrayContaining(['fresh_milk', 'beef_meat', 'cow_butter', 'mozzarella_cheese', 'cheddar_cheese', 'aged_cheese']),
    );
    expect(getAvailableFreshMilkKg(milkTransferred)).toBeGreaterThanOrEqual(10);
    // Test manual early-milestone checks (2c Mozzarella -> 4c Cheddar) without Farm Worker auto-harvesting
    let manualMilkState = {
      ...milkTransferred,
      restaurant: {
        ...milkTransferred.restaurant!,
        fridgeCapacity: 120,
      },
      farmWorker: {
        ...getFarmWorkerState(milkTransferred),
        hired: false,
      },
    };
    let vatState = startCowCheeseBatch(manualMilkState, 'aged_cheese');
    expect(getCowBarnState(vatState).cheeseVat?.active).toBe(true);
    vatState = advanceOneCycle(vatState, () => 0.9);
    expect(resolveMatureCheeseKind(getCowBarnState(vatState).cheeseVat)).toBeNull();
    vatState = advanceOneCycle(vatState, () => 0.9); // 2 cycles -> Mozzarella milestone unlocked
    expect(resolveMatureCheeseKind(getCowBarnState(vatState).cheeseVat)).toBe('mozzarella_cheese');
    vatState = advanceOneCycle(vatState, () => 0.9);
    vatState = advanceOneCycle(vatState, () => 0.9); // 4 cycles -> Cheddar milestone unlocked
    expect(resolveMatureCheeseKind(getCowBarnState(vatState).cheeseVat)).toBe('cheddar_cheese');
    for (let c = 0; c < 3; c++) {
      vatState = advanceOneCycle(vatState, () => 0.9); // 7 cycles -> Aged Cheese
    }
    expect(resolveMatureCheeseKind(getCowBarnState(vatState).cheeseVat)).toBe('aged_cheese');
    vatState = harvestCowCheeseBatch(vatState);
    expect(vatState.shippingBin.some((i) => i.cropId === 'aged_cheese')).toBe(true);
    const agedTransferred = transferShippingBinToFridge(vatState, 'aged_cheese');
    expect(agedTransferred.restaurant?.fridge.aged_cheese).toBeGreaterThan(2);

    // Farm Worker auto-butter churn from fresh_milk
    let autoButterState = {
      ...milkTransferred,
      shippingBin: [
        {
          id: 'milk-batch-auto',
          cropId: 'fresh_milk',
          name: 'Sữa bò tươi',
          weightKg: 15,
          appearancePct: 100,
          isOverripe: false,
          unitPriceVnd: 28_000,
        },
      ],
    };
    autoButterState = setCowAutoCheeseTarget(autoButterState, 'cow_butter');
    autoButterState = advanceOneCycle(autoButterState, () => 0.9);
    expect(getCowBarnState(autoButterState).cheeseVat?.active).toBe(true);
    autoButterState = advanceOneCycle(autoButterState, () => 0.9);
    expect(autoButterState.shippingBin.some((i) => i.cropId === 'cow_butter')).toBe(true);

    // All 5 new Cow Cheese Bistro dishes exist & stay profitable at fallback Market prices
    const cheeseDishIds = [
      'banh_mi_bo_toi_pho_mai',
      'tra_sua_kem_cheese',
      'mac_and_cheese',
      'pizza_bo_pho_mai',
      'khay_pho_mai_ruou_vang',
    ];
    for (const id of cheeseDishIds) {
      expect(RESTAURANT_DISHES[id]).toBeDefined();
    }
    const cheeseDash = computeRestaurantRoiDashboard(createInitialRestaurantState());
    for (const id of cheeseDishIds) {
      const analysis = cheeseDash.dishes.find((d) => d.dishId === id);
      expect(analysis?.isSellingAtLoss).toBe(false);
    }
  });

  it('supports all 12 plot attachments (greenhouse, wind_stake, mulch, drip_line, grow_light, bee_box, compost_bin, pheromone_trap, soil_sensor)', () => {
    expect(Object.keys(PLOT_ATTACHMENTS)).toHaveLength(12);

    // 1. Craft mulch from mat_rice_husk at 0 VND
    const base = createInitialGardenState();
    const withHusk = {
      ...base,
      inventory: { ...base.inventory, mat_rice_husk: 2 },
    };
    const crafted = craftMulchFromRiceHusk(withHusk);
    expect(crafted.balanceVnd).toBe(withHusk.balanceVnd);
    expect(crafted.inventory.mat_rice_husk).toBe(1);
    expect(crafted.inventory.mulch).toBe(1);

    // 2. Greenhouse blocks hail completely & ignores dry penalty; wind_stake protects tornado (100% on perennials)
    const drySetup = {
      ...base,
      cycle: 18, // -> nextCycle = 19 (rainy season index 0? wait cycle 8->9 is rainy season)
      season: 'rainy' as const,
      waterSource: 'well' as const,
      plots: base.plots.map((p, idx) => {
        if (idx === 0) {
          return {
            ...p,
            tilled: true,
            cropId: 'cabbage',
            stage: 5,
            plantCount: 40,
            densityPct: 100,
            appearancePct: 100,
            wateredThisCycle: true,
            attachments: ['greenhouse' as const],
          };
        }
        if (idx === 1) {
          return {
            ...p,
            tilled: true,
            cropId: 'cabbage',
            stage: 5,
            plantCount: 40,
            densityPct: 100,
            appearancePct: 100,
            wateredThisCycle: true,
            attachments: [],
          };
        }
        if (p.zone === 'perennial' && p.index === 1) {
          return {
            ...p,
            cropId: 'mango',
            stage: 10,
            plantCount: 1,
            densityPct: 100,
            appearancePct: 100,
            wateredThisCycle: true,
            attachments: ['wind_stake' as const],
          };
        }
        return p;
      }),
    };
    // cycle 8 -> cycle 9 (rainy), rng() = 0.05 triggers 'hail' (< 0.15 of 25% severe roll)
    const hailState = { ...drySetup, cycle: 8 };
    const afterHail = advanceOneCycle(hailState, () => 0.05);
    expect(afterHail.weather).toBe('hail');
    expect(afterHail.plots[0].appearancePct).toBe(100);
    expect(afterHail.plots[1].appearancePct).toBe(75);

    // Tornado roll: rng() = 0.20 (in rainy c9, < 0.25 and >= 0.15 -> tornado)
    const afterTornado = advanceOneCycle(hailState, () => 0.2);
    expect(afterTornado.weather).toBe('tornado');
    const perennialMango = afterTornado.plots.find((p) => p.zone === 'perennial' && p.index === 1)!;
    expect(perennialMango.appearancePct).toBe(100);
    expect(afterTornado.plots[0].appearancePct).toBe(94); // greenhouse -6 vs bare -25

    // 3. Drip line saves 50% clean water (even cycle skips water deduction, odd cycle deducts 1) + boosts topFertilized
    const dripStart = {
      ...base,
      cycle: 1, // -> nextCycle = 2 (even)
      waterSource: 'clean' as const,
      waterLevel: 5,
      maxWater: 10,
      plots: base.plots.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              tilled: true,
              cropId: 'cabbage',
              stage: 1,
              plantCount: 40,
              topFertilized: true,
              wateredThisCycle: true,
              attachments: ['drip_line' as const],
            }
          : p,
      ),
    };
    const afterEvenDrip = advanceOneCycle(dripStart, () => 0.9);
    expect(afterEvenDrip.waterLevel).toBe(5); // 0 water consumed on even cycle
    expect(afterEvenDrip.plots[0].wateredThisCycle).toBe(true);
    // Rainy + rain (rng 0.9) step: (1 + 1) * 1.25 (rainy) * 1.25 (topFertilizer + drip_line) = 3.125 -> stage 4.1
    expect(afterEvenDrip.plots[0].stage).toBe(4.1);

    const afterOddDrip = advanceOneCycle(afterEvenDrip, () => 0.9); // cycle 2 -> 3 (odd)
    expect(afterOddDrip.waterLevel).toBe(4); // 1 water consumed on odd cycle

    // 4. Mulch survives 2 dry cycles without dying & recovers fertility toward 1.00x
    const mulchSetup = {
      ...base,
      cycle: 10, // dry season starts at cycle 11
      season: 'dry' as const,
      waterSource: 'clean' as const,
      waterLevel: 0,
      plots: base.plots.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              tilled: true,
              cropId: 'cabbage',
              stage: 2,
              plantCount: 40,
              fertility: 0.92,
              wateredThisCycle: false,
              dryCycles: 1,
              attachments: ['mulch' as const],
            }
          : idx === 1
            ? {
                ...p,
                tilled: true,
                cropId: 'cabbage',
                stage: 2,
                plantCount: 40,
                wateredThisCycle: false,
                dryCycles: 1,
                attachments: [],
              }
            : p,
      ),
    };
    const afterDry = advanceOneCycle(mulchSetup, () => 0.9);
    expect(afterDry.plots[0].cropId).toBe('cabbage'); // mulch kept plot alive at dryCycles=2
    expect(afterDry.plots[0].fertility).toBe(0.94); // +0.02 recovered
    expect(afterDry.plots[1].cropId).toBeNull(); // bare plot died at dryCycles=2

    // 5. Bee box (+20% kg, +30% seeds), Grow light (+20% step), Compost bin (+0.03x fertility), Pheromone trap (3% pest)
    const spec = CROPS.cabbage;
    const bareYield = estimateHarvestWeightKg(spec, {
      stage: 25,
      fertility: 1,
      densityPct: 100,
      plantCount: 40,
      harvestCount: 0,
      attachments: [],
    });
    const beeYield = estimateHarvestWeightKg(spec, {
      stage: 25,
      fertility: 1,
      densityPct: 100,
      plantCount: 40,
      harvestCount: 0,
      attachments: ['bee_box'],
    });
    expect(beeYield).toBeGreaterThan(bareYield);

    const bareSeeds = estimateSeedHarvestCount(spec, {
      fertility: 1,
      densityPct: 100,
      plantCount: 40,
      attachments: [],
    });
    const beeSeeds = estimateSeedHarvestCount(spec, {
      fertility: 1,
      densityPct: 100,
      plantCount: 40,
      attachments: ['bee_box'],
    });
    expect(beeSeeds).toBeGreaterThan(bareSeeds);

    const comboSetup = {
      ...base,
      cycle: 1,
      waterSource: 'well' as const,
      plots: base.plots.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              tilled: true,
              cropId: 'cabbage',
              stage: 1,
              plantCount: 40,
              fertility: 1.0,
              wateredThisCycle: true,
              attachments: ['grow_light' as const, 'compost_bin' as const, 'pheromone_trap' as const, 'soil_sensor' as const],
            }
          : p,
      ),
    };
    // rng() = 0.05 would spawn pest normally (< 0.14), but pheromone_trap reduces chance to 0.03 -> no pest!
    const afterCombo = advanceOneCycle(comboSetup, () => 0.05);
    expect(afterCombo.plots[0].hasPest).toBe(false);
    expect(afterCombo.plots[0].fertility).toBe(1.03); // compost_bin +0.03x
    expect(afterCombo.plots[0].stage).toBe(4); // 1 + (1 + 1 rain) * 1.25 (rainy) * 1.2 (grow_light) = 4

    // 6. Soil sensor telemetry + smart Market-dip harvest hold + Worker equipping owned optional accessories
    const telem = computeSoilSensorTelemetry(afterCombo.plots[0], CROPS.cabbage, 'rainy', 1.2);
    expect(telem.growthPerCycle).toBe(1.5);
    expect(telem.cyclesToHarvest).toBeGreaterThan(0);
    expect(telem.estimatedValueVnd).toBeGreaterThan(0);

    let smartWorkerState = {
      ...base,
      balanceVnd: 20_000_000,
      waterSource: 'well' as const,
      inventory: {
        ...base.inventory,
        bee_box: 1,
      },
      plots: [
        {
          ...base.plots[0],
          tilled: true,
          cropId: 'cabbage',
          stage: CROPS.cabbage.harvestCycles,
          plantCount: 40,
          wateredThisCycle: true,
          attachments: ['soil_sensor' as const],
        },
      ],
    };
    smartWorkerState = hireFarmWorker(smartWorkerState);
    smartWorkerState = toggleFarmWorkerTask(smartWorkerState, 'harvest');
    smartWorkerState = toggleFarmWorkerTask(smartWorkerState, 'equipAttachments');

    // Market price crashed to 0.70x -> soil_sensor holds harvest instead of selling low; bee_box installed from inventory
    const heldState = advanceOneCycle(smartWorkerState, () => 0.9, CROPS, { cabbage: 0.7 });
    expect(heldState.plots[0].cropId).toBe('cabbage');
    expect(heldState.shippingBin).toHaveLength(0);
    expect(heldState.plots[0].attachments).toContain('bee_box');
  });
});

describe('Backend-Authoritative API, Auth Tokens, CORS & GameSessionDO', () => {
  it('supports CORS preflight, Bearer tokens across Auth/Game routes, and catalog/protocol discovery', async () => {
    const env = createMockEnv();

    const preflight = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/action', {
        method: 'OPTIONS',
        headers: { Origin: 'https://unity-webgl.example.com' },
      }),
      env,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('https://unity-webgl.example.com');
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');

    const regRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://godot.local' },
        body: JSON.stringify({
          username: 'native_player',
          email: 'native@example.com',
          password: 'password123',
        }),
      }),
      env,
    );
    expect(regRes.status).toBe(201);
    expect(regRes.headers.get('Access-Control-Allow-Origin')).toBe('https://godot.local');
    const regData = (await regRes.json()) as AuthResponse;
    expect(regData.user?.username).toBe('native_player');
    expect(typeof regData.token).toBe('string');
    expect((regData.token ?? '').length).toBeGreaterThan(20);

    const meRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/me', {
        headers: { Authorization: `Bearer ${regData.token}` },
      }),
      env,
    );
    expect(meRes.status).toBe(200);
    const meData = (await meRes.json()) as AuthResponse;
    expect(meData.user?.username).toBe('native_player');

    const stateRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/game/state', {
        headers: { Authorization: `Bearer ${regData.token}` },
      }),
      env,
    );
    expect(stateRes.status).toBe(200);
    const stateData = (await stateRes.json()) as {
      ownerId: string;
      isAuthenticated: boolean;
      state: { balanceVnd: number; plots: unknown[] };
      market: { items: unknown[] };
    };
    expect(stateData.isAuthenticated).toBe(true);
    expect(stateData.ownerId).toBe(regData.user?.id);
    expect(stateData.state.plots.length).toBeGreaterThan(0);

    const catalogRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/game/catalog'),
      env,
    );
    expect(catalogRes.status).toBe(200);
    const catalog = (await catalogRes.json()) as {
      crops: Record<string, unknown>;
      worldItems: Record<string, unknown>;
      restaurantDishes: Record<string, unknown>;
      cowCheeseRecipes: Record<string, unknown>;
      plotAttachments: Record<string, unknown>;
      restaurantConfig: {
        maxTables: number;
        staffSystemVersion: number;
        recruitmentPoolSize: number;
        facilities: {
          table: { baseCostVnd: number; stepCostVnd: number };
          stove: { maxTier: number; tierCostsVnd: Record<string, number> };
          drinkBar: { maxTier: number; tierCostsVnd: Record<string, number> };
          fridge: { baseCapacityKg: number; maxCapacityKg: number; stepCapacityKg: number };
        };
      };
    };
    expect(Object.keys(catalog.crops).length).toBe(46);
    expect(Object.keys(catalog.worldItems).length).toBeGreaterThan(0);
    expect(Object.keys(catalog.restaurantDishes).length).toBeGreaterThan(0);
    expect(Object.keys(catalog.cowCheeseRecipes).length).toBeGreaterThan(0);
    expect(Object.keys(catalog.plotAttachments).length).toBeGreaterThan(0);
    expect(catalog.restaurantConfig.maxTables).toBe(40);
    expect(catalog.restaurantConfig.staffSystemVersion).toBe(2);
    expect(catalog.restaurantConfig.recruitmentPoolSize).toBe(6);
    expect(catalog.restaurantConfig.facilities.table.baseCostVnd).toBe(900_000);
    expect(catalog.restaurantConfig.facilities.stove.tierCostsVnd['2']).toBe(2_200_000);
    expect(catalog.restaurantConfig.facilities.fridge.maxCapacityKg).toBe(260);

    // Authoritative POST /api/restaurant/action Workforce v2 refresh_candidates + hire_staff
    const refreshRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/restaurant/action?guestId=workforce-v2-guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: { type: 'refresh_candidates' } }),
      }),
      env,
    );
    expect(refreshRes.status).toBe(200);
    const refreshJson = (await refreshRes.json()) as {
      ok: boolean;
      state: {
        restaurant?: {
          recruitmentPool?: {
            candidates: Array<{ candidateId: string; role: string; rank: number; hireCostVnd: number }>;
          };
        };
      };
    };
    expect(refreshJson.ok).toBe(true);
    const candidates = refreshJson.state.restaurant?.recruitmentPool?.candidates ?? [];
    expect(candidates.length).toBe(6);
    const affordableCand = [...candidates].sort((a, b) => a.hireCostVnd - b.hireCostVnd)[0]!;

    const hireRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/restaurant/action?guestId=workforce-v2-guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: { type: 'hire_staff', candidateId: affordableCand.candidateId } }),
      }),
      env,
    );
    expect(hireRes.status).toBe(200);
    const hireJson = (await hireRes.json()) as {
      ok: boolean;
      actionMeta?: {
        hired?: {
          id: string;
          role: string;
          rank: number;
          level: number;
        };
      };
    };
    expect(hireJson.ok).toBe(true);
    expect(hireJson.actionMeta?.hired?.id).toBeTruthy();
    expect(['chef', 'barista', 'waiter']).toContain(hireJson.actionMeta?.hired?.role);
    expect(hireJson.actionMeta?.hired?.rank).toBeGreaterThanOrEqual(1);
    expect(hireJson.actionMeta?.hired?.level).toBeGreaterThanOrEqual(1);

    const protocolRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/game/protocol'),
      env,
    );
    expect(protocolRes.status).toBe(200);
    const protocol = (await protocolRes.json()) as {
      websockets: { gameLiveSocket: { url: string } };
      restEndpoints: { gardenAction: string; unifiedState: string; catalog: string };
    };
    expect(protocol.websockets.gameLiveSocket.url).toContain('/api/game/ws');
    expect(protocol.restEndpoints.gardenAction).toContain('/api/garden/action');
  });

  it('executes authoritative POST /api/garden/action mutations and rejects unaffordable purchases', async () => {
    const env = createMockEnv();
    const guestId = 'auth-garden-client';

    const initRes = await handleRequest(
      new Request(`https://averoverse.workers.dev/api/game/state?guestId=${guestId}`),
      env,
    );
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as {
      state: { plots: Array<{ id: string; zone: string; tilled: boolean; cropId: string | null }> };
    };
    const targetPlot = initJson.state.plots.find((p) => p.zone === 'annual' && !p.tilled && !p.cropId);
    expect(targetPlot).toBeDefined();
    const targetPlotId = targetPlot!.id;

    const tillRes = await handleRequest(
      new Request(`https://averoverse.workers.dev/api/garden/action?guestId=${guestId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: { type: 'till_plot', plotId: targetPlotId } }),
      }),
      env,
    );
    expect(tillRes.status).toBe(200);
    const tillJson = (await tillRes.json()) as {
      ok: boolean;
      state: { balanceVnd: number; plots: Array<{ id: string; tilled: boolean }> };
    };
    expect(tillJson.ok).toBe(true);
    expect(tillJson.state.plots.find((p) => p.id === targetPlotId)?.tilled).toBe(true);
    const startBalance = tillJson.state.balanceVnd;

    const buySeedRes = await handleRequest(
      new Request(`https://averoverse.workers.dev/api/garden/action?guestId=${guestId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: { type: 'buy_seed_packet', cropId: 'cabbage', large: false } }),
      }),
      env,
    );
    expect(buySeedRes.status).toBe(200);
    const buyJson = (await buySeedRes.json()) as {
      ok: boolean;
      state: { balanceVnd: number; inventory: Record<string, number> };
    };
    expect(buyJson.ok).toBe(true);
    expect(buyJson.state.balanceVnd).toBe(startBalance - CROPS.cabbage.packetPrice);
    expect(buyJson.state.inventory.seed_cabbage).toBeGreaterThanOrEqual(CROPS.cabbage.packetSize);

    const plantRes = await handleRequest(
      new Request(`https://averoverse.workers.dev/api/garden/action?guestId=${guestId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: { type: 'plant_plot', plotId: targetPlotId, cropId: 'cabbage', useNurseryTray: false } }),
      }),
      env,
    );
    expect(plantRes.status).toBe(200);
    const plantJson = (await plantRes.json()) as {
      ok: boolean;
      state: { plots: Array<{ id: string; cropId: string | null; stage: number }> };
    };
    expect(plantJson.ok).toBe(true);
    expect(plantJson.state.plots.find((p) => p.id === targetPlotId)?.cropId).toBe('cabbage');

    const failShopRes = await handleRequest(
      new Request(`https://averoverse.workers.dev/api/garden/action?guestId=${guestId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: { type: 'buy_shop_item', itemKey: 'greenhouse', qty: 100 } }),
      }),
      env,
    );
    expect(failShopRes.status).toBe(400);
    const failJson = (await failShopRes.json()) as {
      ok: boolean;
      state: { balanceVnd: number; plots: unknown[] };
    };
    expect(failJson.ok).toBe(false);
    expect(failJson.state.balanceVnd).toBe(buyJson.state.balanceVnd);
    expect(failJson.state.plots.length).toBe(plantJson.state.plots.length);

    const failCowRes = await handleRequest(
      new Request(`https://averoverse.workers.dev/api/garden/action?guestId=${guestId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: { type: 'cow_buy_materials' } }),
      }),
      env,
    );
    expect(failCowRes.status).toBe(400);
    const failCowJson = (await failCowRes.json()) as { ok: boolean; state: { balanceVnd: number } };
    expect(failCowJson.ok).toBe(false);
    expect(failCowJson.state.balanceVnd).toBe(buyJson.state.balanceVnd);
  });

  it('retires /api/garden/save, enforces /api/market/trade restrictions, and preserves CORS rules on auth errors', async () => {
    const env = createMockEnv();

    const saveAttempt = await handleRequest(
      new Request('https://averoverse.workers.dev/api/garden/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://unity-game.local' },
        body: JSON.stringify({ guestId: 'spoof-user', state: { balanceVnd: 999_999_999 } }),
      }),
      env,
    );
    expect(saveAttempt.status).toBe(410);
    expect(saveAttempt.headers.get('Access-Control-Allow-Origin')).toBe('https://unity-game.local');

    const sellAttempt = await handleRequest(
      new Request('https://averoverse.workers.dev/api/market/trade?guestId=tester-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestId: 'tester-1', side: 'sell', items: [{ itemId: 'cabbage', qty: 10 }] }),
      }),
      env,
    );
    expect(sellAttempt.status).toBe(400);

    const anonBuyAttempt = await handleRequest(
      new Request('https://averoverse.workers.dev/api/market/trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ side: 'buy', items: [{ itemId: 'cabbage', qty: 2 }] }),
      }),
      env,
    );
    expect(anonBuyAttempt.status).toBe(400);

    const badLoginRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://godot.local' },
        body: JSON.stringify({ identifier: 'unknown_user', password: 'wrong' }),
      }),
      env,
    );
    expect(badLoginRes.status).toBe(401);
    expect(badLoginRes.headers.get('Access-Control-Allow-Origin')).toBe('https://godot.local');
    expect(badLoginRes.headers.get('Access-Control-Allow-Credentials')).toBe('true');

    const noOriginCatalog = await handleRequest(
      new Request('https://averoverse.workers.dev/api/game/catalog'),
      env,
    );
    expect(noOriginCatalog.status).toBe(200);
    expect(noOriginCatalog.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(noOriginCatalog.headers.get('Access-Control-Allow-Credentials')).toBeNull();
  });

  it('processes ping, garden_action, and restaurant_action commands in GameSessionDO WebSocket', async () => {
    const env = createMockEnv();
    const sentFrames: string[] = [];
    const ownerMeta = {
      ownerId: 'ws-player-1',
      username: 'ws-player-1',
      displayName: 'WS Player',
      actor: 'ws-player-1',
      isAuthenticated: false,
    };

    const mockWs = {
      send: (data: string) => sentFrames.push(data),
      deserializeAttachment: () => ownerMeta,
      serializeAttachment: () => undefined,
      close: () => undefined,
    } as unknown as WebSocket;

    const storageMap = new Map<string, unknown>([['ownerMeta', ownerMeta]]);
    const mockDoState = {
      getWebSockets: () => [mockWs],
      storage: {
        get: async <T,>(k: string) => (storageMap.get(k) as T | undefined) ?? null,
        put: async (k: string, v: unknown) => {
          storageMap.set(k, v);
        },
        getAlarm: async () => null,
        setAlarm: async () => undefined,
      },
    } as unknown as DurableObjectState;

    const doInstance = new GameSessionDO(mockDoState, { DB: env.DB });

    await doInstance.webSocketMessage(
      mockWs,
      JSON.stringify({ type: 'ping', clientTimeMs: 12345 }),
    );
    const pongFrame = JSON.parse(sentFrames[0]) as { type: string; clientTimeMs: number; serverTimeMs: number };
    expect(pongFrame.type).toBe('pong');
    expect(pongFrame.clientTimeMs).toBe(12345);
    expect(typeof pongFrame.serverTimeMs).toBe('number');

    sentFrames.length = 0;
    await doInstance.webSocketMessage(mockWs, JSON.stringify({ type: 'request_sync' }));
    const initialSync = JSON.parse(sentFrames[0]) as {
      type: string;
      state: { plots: Array<{ id: string; zone: string; tilled: boolean }> };
    };
    expect(initialSync.type).toBe('state_sync');
    const wsTargetPlotId = initialSync.state.plots.find((p) => p.zone === 'annual' && !p.tilled)!.id;

    sentFrames.length = 0;
    await doInstance.webSocketMessage(
      mockWs,
      JSON.stringify({
        type: 'garden_action',
        requestId: 'g-1',
        action: { type: 'till_plot', plotId: wsTargetPlotId },
      }),
    );
    expect(sentFrames.length).toBeGreaterThanOrEqual(2);
    const actionResult = JSON.parse(sentFrames[0]) as { type: string; requestId: string; ok: boolean };
    const syncFrame = JSON.parse(sentFrames[1]) as {
      type: string;
      reason: string;
      state: { plots: Array<{ id: string; tilled: boolean }> };
    };
    expect(actionResult.type).toBe('action_result');
    expect(actionResult.requestId).toBe('g-1');
    expect(actionResult.ok).toBe(true);
    expect(syncFrame.type).toBe('state_sync');
    expect(syncFrame.reason).toBe('garden:till_plot');
    expect(syncFrame.state.plots.find((p) => p.id === wsTargetPlotId)?.tilled).toBe(true);

    sentFrames.length = 0;
    await doInstance.webSocketMessage(
      mockWs,
      JSON.stringify({
        type: 'restaurant_action',
        requestId: 'r-1',
        action: { type: 'toggle_auto_restock' },
      }),
    );
    const rResult = JSON.parse(sentFrames[0]) as { type: string; requestId: string; ok: boolean };
    expect(rResult.type).toBe('action_result');
    expect(rResult.requestId).toBe('r-1');
    expect(rResult.ok).toBe(true);

    sentFrames.length = 0;
    await doInstance.webSocketMessage(
      mockWs,
      JSON.stringify({
        type: 'restaurant_action',
        requestId: 'r-invalid',
        action: { type: 'invalid_action' },
      }),
    );
    const rInvalid = JSON.parse(sentFrames[0]) as { type: string; requestId: string; ok: boolean };
    expect(rInvalid.type).toBe('action_result');
    expect(rInvalid.requestId).toBe('r-invalid');
    expect(rInvalid.ok).toBe(false);

    sentFrames.length = 0;
    await doInstance.webSocketMessage(
      mockWs,
      JSON.stringify({
        type: 'market_trade',
        requestId: 'm-sell',
        side: 'sell',
        items: [{ itemId: 'cabbage', qty: 5 }],
      }),
    );
    const mReject = JSON.parse(sentFrames[0]) as { type: string; requestId: string; ok: boolean };
    expect(mReject.type).toBe('action_result');
    expect(mReject.requestId).toBe('m-sell');
    expect(mReject.ok).toBe(false);

    sentFrames.length = 0;
    await doInstance.webSocketMessage(
      mockWs,
      JSON.stringify({
        type: 'mutant_action',
        requestId: 'mg-1',
        action: { kind: 'plant', slot: 0, seed: 'carrot' },
      }),
    );
    const mgRes = JSON.parse(sentFrames[0]) as { type: string; requestId: string; ok: boolean };
    const mgSync = JSON.parse(sentFrames[1]) as {
      type: string;
      reason: string;
      state: { plots: Array<{ seed: string } | null> };
    };
    expect(mgRes.type).toBe('action_result');
    expect(mgRes.requestId).toBe('mg-1');
    expect(mgRes.ok).toBe(true);
    expect(mgSync.type).toBe('mutant_sync');
    expect(mgSync.reason).toBe('mutant:plant');
    expect(mgSync.state.plots[0]?.seed).toBe('carrot');
  });

  it('implements authentic DynoFreeChat Mutant Garden plant mechanics, mutations, synergies, Greenhouse, Nursery hybrids, and ASCII boxes', async () => {
    expect(SEEDS.length).toBeGreaterThanOrEqual(60);
    expect(TREES.length).toBe(15);
    expect(EFFECTS.length).toBe(31);
    expect(EVENTS.length).toBe(30);
    expect(DAY_CYCLE_MS).toBe(20 * 60_000);

    const t0 = 1_767_225_600_000;
    expect(dayPhaseAt(t0).phase.id).toBe('day');

    // Mutation stacking caps cleanly at MAX_EFFECT_STACK (5)
    const stacked = canonicalEffects([
      'diamond',
      'diamond',
      'diamond',
      'diamond',
      'diamond',
      'diamond',
      'golden',
    ]);
    expect(stacked.filter((e) => e === 'diamond').length).toBe(MAX_EFFECT_STACK);
    expect(effectsMultiplier(stacked)).toBe(9 ** 5 * 5);

    // Deterministic weather poll simulation
    const rolled = weatherEffects('carrot', 0, t0, t0 + 30 * 60_000);
    expect(Array.isArray(rolled)).toBe(true);

    // Thirst + 24h death rule & watering cut
    let mg = createInitialMutantGarden('player-mutant', t0);
    expect(mg.coins).toBe(STARTING_COINS);
    expect(mg.bag.seeds.carrot).toBe(STARTING_SEEDS);

    const pRes = applyMutantGardenAction(mg, { kind: 'plant', slot: 0, seed: 'carrot' }, t0);
    expect(pRes.ok).toBe(true);
    mg = pRes.state;
    expect(mg.plots[0]?.watered).toBe(false);

    // Unwatered for 24h kills outdoor plant
    const deadSettled = settleMutantGarden(mg, t0 + PLANT_THIRST_MS + 1000);
    expect(deadSettled.changed).toBe(true);
    expect(deadSettled.state.plots[0]?.dead).toBe(true);

    // Watering active plant grants wet (~) and reduces remaining time
    const wRes = applyMutantGardenAction(mg, { kind: 'water', slot: 0, tree: false }, t0 + 10_000);
    expect(wRes.ok).toBe(true);
    expect(wRes.state.plots[0]?.watered).toBe(true);
    expect(wRes.state.plots[0]?.effects).toContain('wet');

    // 3x3 Patch Synergies (trio, companion, harmony)
    const synState = {
      ...mg,
      bag: { ...mg.bag, seeds: { carrot: 5, lavender: 5, tomato: 5, diamond: 0 } },
    };
    let sSyn = applyMutantGardenAction(synState, { kind: 'plant', slot: 0, seed: 'carrot' }, t0).state;
    sSyn = applyMutantGardenAction(sSyn, { kind: 'plant', slot: 1, seed: 'carrot' }, t0).state;
    sSyn = applyMutantGardenAction(sSyn, { kind: 'plant', slot: 2, seed: 'carrot' }, t0).state;
    sSyn = applyMutantGardenAction(sSyn, { kind: 'plant', slot: 4, seed: 'lavender' }, t0).state;
    sSyn = applyMutantGardenAction(sSyn, { kind: 'plant', slot: 3, seed: 'tomato' }, t0).state;
    const trioCheck = plotSynergyAt(sSyn.plots, 1, 3, sSyn.hybrids);
    expect(trioCheck.ids).toContain('trio');
    expect(trioCheck.ids).toContain('companion');
    const harmonyCheck = plotSynergyAt(sSyn.plots, 4, 3, sSyn.hybrids);
    expect(harmonyCheck.ids).toContain('harmony');

    // Greenhouse (auto-watered, immune to bad mutations, guarantees highquality x3)
    const rich = {
      ...mg,
      coins: 100_000_000,
      bag: {
        ...mg.bag,
        seeds: { carrot: 20, tomato: 10, sunflower: 10 },
      },
    };
    const ghBuy = applyMutantGardenAction(rich, { kind: 'buyGreenhouse' }, t0);
    expect(ghBuy.ok).toBe(true);
    expect(ghBuy.state.greenhouseLevel).toBe(1);
    const ghPlant = applyMutantGardenAction(ghBuy.state, { kind: 'plantGreenhouse', slot: 0, seed: 'carrot' }, t0);
    expect(ghPlant.ok).toBe(true);
    expect(ghPlant.state.greenhousePlots[0]?.watered).toBe(true);
    expect(ghPlant.state.greenhousePlots[0]?.effects).toContain(GREENHOUSE_MUTATION);

    const ghReadyAt = ghPlant.state.greenhousePlots[0]!.readyAt;
    const ghHarv = applyMutantGardenAction(
      ghPlant.state,
      { kind: 'harvestGreenhouse', slot: 0 },
      ghReadyAt + 1000,
    );
    expect(ghHarv.ok).toBe(true);
    expect(ghHarv.state.bag.crops[0]?.effects).toContain('highquality');
    expect(cropSellPrice(ghHarv.state.bag.crops[0]!, seasonAt(ghReadyAt))).toBeGreaterThan(
      GREENHOUSE_PRICES[0] * 0 + 10,
    );

    // Nursery Hybrid Cross-Breeding + Rename
    const breedRes = applyMutantGardenAction(
      ghHarv.state,
      { kind: 'breedHybrid', parents: ['carrot', 'tomato', 'sunflower'] },
      t0 + 5000,
    );
    expect(breedRes.ok).toBe(true);
    expect(breedRes.state.coins).toBe(ghHarv.state.coins - NURSERY_BASE_COST * 3);
    expect(breedRes.state.hybrids.length).toBe(1);
    const createdId = breedRes.state.lastHybridId!;
    const renamed = applyMutantGardenAction(
      breedRes.state,
      { kind: 'renameHybrid', id: createdId, name: 'Siêu Cà Rốt Lai' },
      t0 + 6000,
    );
    expect(renamed.ok).toBe(true);
    expect(renamed.state.hybrids[0]?.name).toBe('Siêu Cà Rốt Lai');

    // Prestige upgrade requires 500,000,000 coins for P1 (10x previous tier scaling), grants +5% sale bonus per tier
    const pLow = applyMutantGardenAction({ ...renamed.state, coins: 5_000_000 }, { kind: 'upgradePrestige' }, t0 + 7000);
    expect(pLow.ok).toBe(false);
    const pUp = applyMutantGardenAction({ ...renamed.state, coins: 500_000_000 }, { kind: 'upgradePrestige' }, t0 + 7000);
    expect(pUp.ok).toBe(true);
    expect(pUp.state.prestige).toBe(1);
    const p0Price = cropSellPrice({ item: 'carrot', effects: [], star: 1 }, seasonAt(t0), [], 0);
    const p1Price = cropSellPrice({ item: 'carrot', effects: [], star: 1 }, seasonAt(t0), [], 1);
    expect(p1Price).toBeGreaterThanOrEqual(p0Price);

    // Pure ASCII 10x6 Cell Rendering Alignment Verification
    const emptyAscii = renderEmptyCellAscii(1, false, false);
    const plotAscii = renderPlotCellAscii(wRes.state.plots, 0, t0 + 15_000, [], false);
    const treeState = applyMutantGardenAction(rich, { kind: 'plantTree', slot: 0, tree: 'apple' }, t0).state;
    const treeAscii = renderTreeCellAscii(treeState.trees[0], 0, t0 + 5000);
    for (const box of [emptyAscii, plotAscii, treeAscii]) {
      expect(box.lines.length).toBe(6);
      for (const line of box.lines) {
        expect(Array.from(line).length).toBe(CELL_WIDTH);
      }
    }

    // Worker HTTP REST endpoints (/api/mutant-garden/catalog, /state, /action) & Solution Tree
    const env = createMockEnv();
    const solRes = await handleRequest(new Request('https://example.com/api/solution'), env);
    expect(solRes.status).toBe(200);
    const solJson = (await solRes.json()) as SolutionResponse;
    expect(findNode(solJson.root, (n) => n.id === 'file-page-mutant')?.name).toBe('MutantGarden.tsx');

    const catRes = await handleRequest(new Request('https://example.com/api/mutant-garden/catalog'), env);
    expect(catRes.status).toBe(200);
    const catJson = (await catRes.json()) as { effects: unknown[]; events: unknown[]; seeds: unknown[] };
    expect(catJson.effects.length).toBe(31);
    expect(catJson.events.length).toBe(30);

    const stateRes = await handleRequest(
      new Request('https://example.com/api/mutant-garden/state?guestId=guest-mutant-test'),
      env,
    );
    expect(stateRes.status).toBe(200);
    const actRes = await handleRequest(
      new Request('https://example.com/api/mutant-garden/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'guest-mutant-test',
          action: { kind: 'plant', slot: 0, seed: 'carrot' },
        }),
      }),
      env,
    );
    expect(actRes.status).toBe(200);
    const actJson = (await actRes.json()) as {
      ok: boolean;
      state: { plots: Array<{ seed: string } | null> };
    };
    expect(actJson.ok).toBe(true);
    expect(actJson.state.plots[0]?.seed).toBe('carrot');
  });

  it('enforces authenticated R2 Dropbox uploads, ownership checks, signed 1-hour downloads, and automatic 1-hour expiry cleanup', async () => {
    const env = createMockEnv();
    const secret = env.SESSION_SECRET!;

    // Solution tree exposes Dropbox.tsx in Pages, Bistro folder (Garden + Restaurant + Wiki), and Garden folder (MutantGarden)
    const solRes = await handleRequest(new Request('https://example.com/api/solution'), env);
    const solJson = (await solRes.json()) as SolutionResponse;
    expect(findNode(solJson.root, (n) => n.id === 'file-page-dropbox')?.name).toBe('Dropbox.tsx');
    const bistroFolder = findNode(solJson.root, (n) => n.id === 'folder-bistro');
    expect(bistroFolder?.name).toBe('Bistro');
    expect(bistroFolder?.children?.map((c) => c.id)).toEqual([
      'file-page-garden',
      'file-page-flower-backyard',
      'file-page-restaurant',
      'file-page-market',
      'file-page-wiki',
    ]);
    const gardenFolder = findNode(solJson.root, (n) => n.id === 'folder-garden');
    expect(gardenFolder?.name).toBe('Garden');
    expect(gardenFolder?.children?.map((c) => c.id)).toEqual(['file-page-mutant', 'file-page-leaderboard']);

    // Unauthenticated requests MUST fail with 401
    const unauthList = await handleRequest(new Request('https://example.com/api/dropbox/files'), env);
    expect(unauthList.status).toBe(401);

    const unauthUpload = await handleRequest(
      new Request('https://example.com/api/dropbox/upload', {
        method: 'POST',
        headers: { 'X-File-Name': 'secret.txt' },
        body: new TextEncoder().encode('blocked guest payload'),
      }),
      env,
    );
    expect(unauthUpload.status).toBe(401);

    const unauthDelete = await handleRequest(
      new Request('https://example.com/api/dropbox/files/fake-id', { method: 'DELETE' }),
      env,
    );
    expect(unauthDelete.status).toBe(401);

    // Sign tokens for two independent authenticated users
    const alice = {
      id: 'user-alice',
      username: 'alice',
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: '2026-11-30T00:00:00Z',
    };
    const bob = {
      id: 'user-bob',
      username: 'bob',
      email: 'bob@example.com',
      displayName: 'Bob',
      createdAt: '2026-11-30T00:00:00Z',
    };
    const aliceToken = await signSessionToken(alice, secret);
    const bobToken = await signSessionToken(bob, secret);

    // Alice uploads a file via POST /api/dropbox/upload
    const payloadText = 'Hello AveroVerse R2 Dropbox 1h TTL!';
    const upRes = await handleRequest(
      new Request('https://example.com/api/dropbox/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${aliceToken}`,
          'X-File-Name': encodeURIComponent('hello test.txt'),
          'Content-Type': 'text/plain',
        },
        body: new TextEncoder().encode(payloadText),
      }),
      env,
    );
    expect(upRes.status).toBe(201);
    const upJson = (await upRes.json()) as { ok: boolean; file: DropboxFileItem };
    expect(upJson.ok).toBe(true);
    expect(upJson.file.fileName).toBe('hello test.txt');
    expect(upJson.file.sizeBytes).toBe(payloadText.length);
    expect(upJson.file.expiresAtMs - Date.parse(upJson.file.createdAt)).toBe(DROPBOX_TTL_MS);

    // Alice lists her files
    const listRes = await handleRequest(
      new Request('https://example.com/api/dropbox/files', {
        headers: { Authorization: `Bearer ${aliceToken}` },
      }),
      env,
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { files: DropboxFileItem[] };
    expect(listJson.files.length).toBe(1);

    // Signed download URL works within 1h TTL
    const dlRes = await handleRequest(
      new Request(`https://example.com${upJson.file.downloadUrl}`),
      env,
    );
    expect(dlRes.status).toBe(200);
    expect(await dlRes.text()).toBe(payloadText);

    // Bob cannot delete Alice's file
    const bobDel = await handleRequest(
      new Request(`https://example.com/api/dropbox/files/${upJson.file.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${bobToken}` },
      }),
      env,
    );
    expect(bobDel.status).toBe(403);

    // Test deterministic 1-hour expiry & purge via direct clock advance
    const t0 = 1_767_225_600_000;
    const saved = await saveDropboxFile(
      env.DB,
      env.DROPBOX_BUCKET!,
      alice,
      'ephemeral.bin',
      'application/octet-stream',
      new TextEncoder().encode('temp-data'),
      9,
      secret,
      t0,
    );
    const beforeExpiry = await resolveDropboxDownload(
      env.DB,
      env.DROPBOX_BUCKET!,
      saved.id,
      null,
      null,
      alice,
      secret,
      t0 + DROPBOX_TTL_MS - 1000,
    );
    expect(beforeExpiry.ok).toBe(true);

    const afterExpiry = await resolveDropboxDownload(
      env.DB,
      env.DROPBOX_BUCKET!,
      saved.id,
      null,
      null,
      alice,
      secret,
      t0 + DROPBOX_TTL_MS + 1000,
    );
    expect(afterExpiry.ok).toBe(false);
    if (!afterExpiry.ok) expect(afterExpiry.status).toBe(410);

    // Test cron cleanup on another expired entry
    const savedForCron = await saveDropboxFile(
      env.DB,
      env.DROPBOX_BUCKET!,
      alice,
      'cron-target.log',
      'text/plain',
      new TextEncoder().encode('log'),
      3,
      secret,
      Date.now() - DROPBOX_TTL_MS - 10_000,
    );
    const cronRes = await handleScheduled(env);
    expect(cronRes.purgedCount).toBeGreaterThanOrEqual(1);
    const afterCron = await purgeExpiredDropboxFiles(env.DB, env.DROPBOX_BUCKET!, Date.now());
    expect(afterCron.purgedCount).toBe(0);
    expect(await env.DROPBOX_BUCKET!.get(`dropbox/${alice.id}/${savedForCron.id}-cron-target.log`)).toBeNull();
  });

  it('registers Converter.tsx inside Pages folder and builds valid client-side ffmpeg.wasm CLI arguments across video, image, GIF, and audio formats', async () => {
    const env = createMockEnv();
    const solRes = await handleRequest(new Request('https://example.com/api/solution'), env);
    const solJson = (await solRes.json()) as SolutionResponse;
    const pagesFolder = findNode(solJson.root, (n) => n.id === 'folder-pages');
    expect(pagesFolder?.name).toBe('Pages');
    expect(pagesFolder?.children?.map((c) => c.id)).toEqual([
      'file-page-chat',
      'file-page-dropbox',
      'file-page-converter',
      'file-page-devtools',
      'file-page-lingua',
    ]);
    expect(findNode(solJson.root, (n) => n.id === 'file-page-converter')?.name).toBe('Converter.tsx');

    // Detection, defaults & sanitization helpers
    expect(detectMediaKind('clip.MOV', 'video/quicktime')).toBe('video');
    expect(detectMediaKind('sprite.tga')).toBe('image');
    expect(detectMediaKind('bgm.flac')).toBe('audio');
    expect(defaultTargetForInput('raw.mov')).toBe('mp4');
    expect(defaultTargetForInput('demo.mp4')).toBe('webm');
    expect(defaultTargetForInput('hero.png')).toBe('webp');
    expect(defaultTargetForInput('avatar.webp')).toBe('png');
    expect(defaultTargetForInput('track.wav')).toBe('mp3');
    expect(buildOutputFileName('my:cool<clip>.mov', 'mp4')).toBe('my_cool_clip_.mp4');
    expect(OUTPUT_FORMATS.length).toBeGreaterThanOrEqual(19);
    expect(getOutputFormatSpec('gif')?.kind).toBe('image');

    // Video -> MP4 with trim, rotate, scale, mute & faststart
    const mp4Args = buildFfmpegArgs({
      inputName: 'in_1.mov',
      outputName: 'out_1.mp4',
      inputKind: 'video',
      targetExt: 'mp4',
      quality: 80,
      scaleWidth: 1280,
      fps: 30,
      rotateDeg: 90,
      muteAudio: true,
      trimStartSec: '1.5',
      trimDurationSec: '8',
    });
    expect(mp4Args.slice(0, 6)).toEqual(['-ss', '1.5', '-i', 'in_1.mov', '-t', '8']);
    expect(mp4Args).toContain('transpose=1,scale=1280:-2,fps=30');
    expect(mp4Args).toContain('libx264');
    expect(mp4Args).toContain('ultrafast');
    expect(mp4Args).toContain('yuv420p');
    expect(mp4Args).toContain('-an');
    expect(mp4Args).toContain('+faststart');

    // Remux / stream copy avoids re-encoding completely
    const copyVideoArgs = buildFfmpegArgs({
      inputName: 'in_copy.mkv',
      outputName: 'out_copy.mp4',
      inputKind: 'video',
      targetExt: 'mp4',
      quality: 80,
      scaleWidth: 0,
      fps: 0,
      rotateDeg: 0,
      muteAudio: false,
      streamCopy: true,
    });
    expect(copyVideoArgs).toEqual(['-i', 'in_copy.mkv', '-c', 'copy', '-movflags', '+faststart', 'out_copy.mp4']);

    const copyAudioArgs = buildFfmpegArgs({
      inputName: 'in_copy_a.mp4',
      outputName: 'out_copy_a.aac',
      inputKind: 'video',
      targetExt: 'aac',
      quality: 80,
      scaleWidth: 0,
      fps: 0,
      rotateDeg: 0,
      muteAudio: false,
      streamCopy: true,
    });
    expect(copyAudioArgs).toEqual(['-i', 'in_copy_a.mp4', '-vn', '-c:a', 'copy', 'out_copy_a.aac']);

    // Video -> animated GIF uses two-pass palette filters
    const gifArgs = buildFfmpegArgs({
      inputName: 'in_2.mp4',
      outputName: 'out_2.gif',
      inputKind: 'video',
      targetExt: 'gif',
      quality: 82,
      scaleWidth: 512,
      fps: 15,
      rotateDeg: 0,
      muteAudio: false,
    });
    const vfIdx = gifArgs.indexOf('-vf');
    expect(vfIdx).toBeGreaterThan(-1);
    expect(gifArgs[vfIdx + 1]).toContain('fps=15,scale=512:-1:flags=lanczos');
    expect(gifArgs[vfIdx + 1]).toContain('palettegen');
    expect(gifArgs[vfIdx + 1]).toContain('paletteuse');
    expect(gifArgs).toContain('-loop');

    // Image -> ICO clamps width <= 256px
    const icoArgs = buildFfmpegArgs({
      inputName: 'in_3.png',
      outputName: 'out_3.ico',
      inputKind: 'image',
      targetExt: 'ico',
      quality: 90,
      scaleWidth: 1920,
      fps: 0,
      rotateDeg: 0,
      muteAudio: false,
    });
    expect(icoArgs).toContain("scale='min(256,iw)':'min(256,ih)':force_original_aspect_ratio=decrease");

    // Video -> still PNG extracts single frame; Video -> MP3 strips video stream
    const pngArgs = buildFfmpegArgs({
      inputName: 'in_4.mp4',
      outputName: 'out_4.png',
      inputKind: 'video',
      targetExt: 'png',
      quality: 90,
      scaleWidth: 0,
      fps: 0,
      rotateDeg: 0,
      muteAudio: false,
    });
    expect(pngArgs).toContain('-frames:v');

    const mp3Args = buildFfmpegArgs({
      inputName: 'in_5.mp4',
      outputName: 'out_5.mp3',
      inputKind: 'video',
      targetExt: 'mp3',
      quality: 90,
      scaleWidth: 0,
      fps: 0,
      rotateDeg: 0,
      muteAudio: false,
    });
    expect(mp3Args).toEqual(['-i', 'in_5.mp4', '-vn', '-c:a', 'libmp3lame', '-b:a', '320k', 'out_5.mp3']);

    // Video -> WebM
    const webmArgs = buildFfmpegArgs({
      inputName: 'in_6.mp4',
      outputName: 'out_6.webm',
      inputKind: 'video',
      targetExt: 'webm',
      quality: 80,
      scaleWidth: 0,
      fps: 0,
      rotateDeg: 0,
      muteAudio: false,
    });
    expect(webmArgs).toContain('libvpx');
    expect(webmArgs).toContain('libvorbis');
  });

  it('computes StockChart MA20/Bollinger/RSI indicators, VPS indices, Price Alerts, and QuickOpen file flattening cleanly', () => {
    const idx = parseVpsIndexItem({
      mc: '10',
      cIndex: 1280.45,
      oIndex: 1272.1,
      vol: 540_000_000,
      value: 14_250_000,
      time: '14:45:00',
      ot: 'a|b|c|215|140|52',
    });
    expect(idx).not.toBeNull();
    expect(idx?.code).toBe('VNINDEX');
    expect(idx?.change).toBeCloseTo(8.35, 2);
    expect(idx?.advances).toBe(215);
    expect(idx?.declines).toBe(140);
    expect(idx?.valueB).toBe(14_250);

    const candles = Array.from({ length: 30 }, (_, i) => ({
      time: `10:${String(i).padStart(2, '0')}`,
      open: 100 + i,
      high: 101 + i,
      low: 99 + i,
      close: 100 + i,
      volume: 10_000,
    }));
    const sma20 = computeSmaSeries(candles, 20);
    expect(sma20[18]).toBeNull();
    expect(sma20[19]).toBeCloseTo(109.5, 2);

    const bb = computeBollingerSeries(candles, 20, 2);
    expect(bb[18]).toBeNull();
    expect(bb[19]!.upper).toBeGreaterThan(bb[19]!.mid);
    expect(bb[19]!.lower).toBeLessThan(bb[19]!.mid);

    const rsi = computeRsiSeries(candles, 14);
    expect(rsi[13]).toBeNull();
    expect(rsi[14]).toBe(100);

    const alertEval1 = evaluateStockAlerts(
      [
        { id: 'a1', symbol: 'FPT', condition: 'above', targetPrice: 135, triggered: false, createdAt: '2026-11-30T00:00:00Z' },
        { id: 'a2', symbol: 'VCB', condition: 'below', targetPrice: 90, triggered: false, createdAt: '2026-11-30T00:00:00Z' },
      ],
      [
        {
          symbol: 'FPT',
          name: 'FPT Corp',
          exchange: 'HOSE',
          sector: 'Tech',
          price: 136.5,
          refPrice: 134,
          ceilPrice: 143.3,
          floorPrice: 124.7,
          change: 2.5,
          changePct: 1.87,
          volume: 100_000,
          bid1: 136.4,
          ask1: 136.5,
          pe: 22,
          pb: 4.8,
          eps: 2000,
          roe: 27,
          marketCapB: 65_000,
          foreignBuy: 1000,
          foreignSell: 500,
          foreignNet: 500,
          rsi14: 60,
        },
      ],
    );
    expect(alertEval1.fired).toHaveLength(1);
    expect(alertEval1.fired[0].rule.id).toBe('a1');
    const alertEval2 = evaluateStockAlerts(alertEval1.nextRules, [
      { ...alertEval1.nextRules[0], symbol: 'FPT', name: 'FPT', exchange: 'HOSE', sector: 'Tech', price: 137, refPrice: 134, ceilPrice: 143, floorPrice: 124, change: 3, changePct: 2, volume: 1000, bid1: 137, ask1: 137.1, pe: 22, pb: 4, eps: 2000, roe: 27, marketCapB: 65000, foreignBuy: 0, foreignSell: 0, foreignNet: 0, rsi14: 60 },
    ]);
    expect(alertEval2.fired).toHaveLength(0);

    const flattened = collectFileNodes({
      id: 'root',
      name: 'Root',
      kind: 'solution',
      path: '',
      properties: {},
      children: [
        {
          id: 'dir1',
          name: 'Pages',
          kind: 'folder',
          path: 'Pages',
          properties: {},
          children: [
            { id: 'f1', name: 'DevTools.tsx', kind: 'file', path: 'Pages/DevTools.tsx', properties: {} },
            { id: 'f2', name: 'Dropbox.tsx', kind: 'file', path: 'Pages/Dropbox.tsx', properties: {} },
          ],
        },
      ],
    });
    expect(flattened.map((n) => n.id)).toEqual(['f1', 'f2']);
  });

  it('persists stock comments, 100M VND paper trading, Dropbox PIN protection + inline preview, leaderboard, and P2P Mutant Seed Market', async () => {
    const env = createMockEnv();
    const secret = env.SESSION_SECRET!;
    const alice = {
      id: 'user-alice-4track',
      username: 'alice4',
      email: 'alice4@example.com',
      displayName: 'Alice4',
      createdAt: '2026-11-30T00:00:00Z',
    };
    const bob = {
      id: 'user-bob-4track',
      username: 'bob4',
      email: 'bob4@example.com',
      displayName: 'Bob4',
      createdAt: '2026-11-30T00:00:00Z',
    };
    await env.DB.prepare(
      'INSERT INTO users (id, username, email, display_name, password_hash, salt, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
    ).bind(alice.id, alice.username, alice.email, alice.displayName, 'h', 's', alice.createdAt).run();
    await env.DB.prepare(
      'INSERT INTO users (id, username, email, display_name, password_hash, salt, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
    ).bind(bob.id, bob.username, bob.email, bob.displayName, 'h', 's', bob.createdAt).run();

    const aliceToken = await signSessionToken(alice, secret);
    const bobToken = await signSessionToken(bob, secret);

    // 1. Stock comments: unauthenticated POST blocked, authenticated POST persisted
    const guestPost = await handleRequest(
      new Request('https://example.com/api/stock/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: 'FPT', sentiment: 'bullish', body: 'test' }),
      }),
      env,
    );
    expect(guestPost.status).toBe(401);

    const postCommentRes = await handleRequest(
      new Request('https://example.com/api/stock/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ symbol: 'FPT', sentiment: 'bullish', body: 'Breakout dep @136!' }),
      }),
      env,
    );
    expect(postCommentRes.status).toBe(201);

    const listCommentsRes = await handleRequest(
      new Request('https://example.com/api/stock/comments?symbol=FPT'),
      env,
    );
    const commentsJson = (await listCommentsRes.json()) as { comments: Array<{ authorName: string; body: string }> };
    expect(commentsJson.comments).toHaveLength(1);
    expect(commentsJson.comments[0].authorName).toBe('Alice4');
    expect(commentsJson.comments[0].body).toContain('Breakout dep');

    // 2. Paper trading portfolio (starts at 100M VND, buy + sell updates cash & positions)
    const buyOrderRes = await handleRequest(
      new Request('https://example.com/api/stock/portfolio/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ side: 'buy', symbol: 'FPT', qty: 100, price: 130 }),
      }),
      env,
    );
    expect(buyOrderRes.status).toBe(200);
    const buyJson = (await buyOrderRes.json()) as {
      portfolio: { cashVnd: number; positions: Array<{ symbol: string; qty: number; avgCost: number }> };
    };
    expect(buyJson.portfolio.cashVnd).toBe(100_000_000 - 13_000_000);
    expect(buyJson.portfolio.positions[0]).toEqual({ symbol: 'FPT', qty: 100, avgCost: 130 });

    const sellOrderRes = await handleRequest(
      new Request('https://example.com/api/stock/portfolio/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ side: 'sell', symbol: 'FPT', qty: 100, price: 135 }),
      }),
      env,
    );
    expect(sellOrderRes.status).toBe(200);
    const sellJson = (await sellOrderRes.json()) as { portfolio: { cashVnd: number; positions: unknown[] } };
    expect(sellJson.portfolio.cashVnd).toBe(100_500_000);
    expect(sellJson.portfolio.positions).toHaveLength(0);

    // 3. Dropbox optional PIN guard + inline preview disposition
    const pinUpRes = await handleRequest(
      new Request('https://example.com/api/dropbox/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${aliceToken}`,
          'X-File-Name': 'secret-shot.png',
          'Content-Type': 'image/png',
          'X-Dropbox-Pin': '2468',
        },
        body: new Uint8Array([137, 80, 78, 71]),
      }),
      env,
    );
    expect(pinUpRes.status).toBe(201);
    const pinUpJson = (await pinUpRes.json()) as { file: DropboxFileItem };
    expect(pinUpJson.file.hasPin).toBe(true);

    const noPinDl = await handleRequest(new Request(`https://example.com${pinUpJson.file.downloadUrl}`), env);
    expect(noPinDl.status).toBe(403);

    const badPinDl = await handleRequest(new Request(`https://example.com${pinUpJson.file.downloadUrl}&pin=9999`), env);
    expect(badPinDl.status).toBe(403);

    const goodPinInlineDl = await handleRequest(
      new Request(`https://example.com${pinUpJson.file.downloadUrl}&pin=2468&inline=1`),
      env,
    );
    expect(goodPinInlineDl.status).toBe(200);
    expect(goodPinInlineDl.headers.get('Content-Disposition')).toContain('inline;');

    // 4. Mutant Garden P2P Seed Market & Leaderboard
    await handleRequest(
      new Request('https://example.com/api/mutant/state', {
        headers: { Authorization: `Bearer ${aliceToken}` },
      }),
      env,
    );
    await handleRequest(
      new Request('https://example.com/api/mutant/state', {
        headers: { Authorization: `Bearer ${bobToken}` },
      }),
      env,
    );

    const listOfferRes = await handleRequest(
      new Request('https://example.com/api/mutant/market/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ seedId: 'carrot', qty: 1, priceCoins: 20 }),
      }),
      env,
    );
    expect(listOfferRes.status).toBe(201);
    const offerJson = (await listOfferRes.json()) as { listing: { id: string; seedId: string; priceCoins: number } };
    expect(offerJson.listing.seedId).toBe('carrot');

    const buyOfferRes = await handleRequest(
      new Request('https://example.com/api/mutant/market/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bobToken}` },
        body: JSON.stringify({ listingId: offerJson.listing.id }),
      }),
      env,
    );
    expect(buyOfferRes.status).toBe(200);
    const buyOfferJson = (await buyOfferRes.json()) as {
      ok: boolean;
      state: { coins: number; bag: { seeds: Record<string, number> } };
    };
    expect(buyOfferJson.ok).toBe(true);
    expect(buyOfferJson.state.coins).toBe(10);
    expect(buyOfferJson.state.bag.seeds.carrot).toBe(4);

    const lbRes = await handleRequest(new Request('https://example.com/api/leaderboard'), env);
    expect(lbRes.status).toBe(200);
    const lbJson = (await lbRes.json()) as { mutant: unknown[]; stock: unknown[] };
    expect(lbJson.mutant.length).toBeGreaterThanOrEqual(2);
    expect(lbJson.stock.length).toBeGreaterThanOrEqual(1);
  });

  it('extracts mutated seeds via Mutant Garden Seed Maker preserving input crop mutations across outdoor, regrow, and greenhouse planting', () => {
    const t0 = 1_767_225_600_000;
    const base = createInitialMutantGarden('seedmaker-tester', t0);
    const seededState = {
      ...base,
      coins: 1_000_000,
      greenhouseLevel: 1,
      bag: {
        ...base.bag,
        crops: [
          {
            item: 'strawberry' as const,
            effects: canonicalEffects(['golden', 'rainbow']),
            qty: 2,
            star: 4,
            pest: true,
          },
          {
            item: 'carrot' as const,
            effects: [],
            qty: 1,
            star: 2,
          },
          {
            item: 'apple' as const,
            effects: ['golden' as const],
            qty: 1,
            star: 3,
          },
        ],
      },
    };

    // Fruit tree crops cannot be pressed by Seed Maker
    const rejectTree = applyMutantGardenAction(
      seededState,
      {
        kind: 'makeSeeds',
        item: 'apple' as never,
        star: 3,
        effects: ['golden'],
        qty: 1,
      },
      t0,
    );
    expect(rejectTree.ok).toBe(false);

    // Enqueuing 1 mutated strawberry starts a 24h IRL Seed Maker job retaining [golden, rainbow]
    expect(SEED_MAKER_DURATION_MS).toBe(24 * 60 * 60_000);
    expect(SEED_MAKER_MAX_JOBS).toBeGreaterThanOrEqual(1);
    const makeMut = applyMutantGardenAction(
      seededState,
      {
        kind: 'makeSeeds',
        item: 'strawberry',
        star: 4,
        effects: ['rainbow', 'golden'],
        pest: true,
        qty: 1,
      },
      t0 + 1000,
    );
    expect(makeMut.ok).toBe(true);
    const leftoverStraw = makeMut.state.bag.crops.find((c) => c.item === 'strawberry');
    expect(leftoverStraw?.qty).toBe(1);
    expect(makeMut.state.bag.mutatedSeeds ?? []).toHaveLength(0);
    expect(makeMut.state.seedMakerJobs).toHaveLength(1);
    const firstJob = makeMut.state.seedMakerJobs![0]!;
    expect(firstJob.readyAt - firstJob.startedAt).toBe(SEED_MAKER_DURATION_MS);
    expect(firstJob.effects).toEqual(canonicalEffects(['golden', 'rainbow']));
    expect(firstJob.seedQty).toBe(SEED_MAKER_YIELD);

    // Enqueuing 1 plain carrot starts a second 24h IRL Seed Maker job without instant bag credit
    const makePlain = applyMutantGardenAction(
      makeMut.state,
      { kind: 'makeSeeds', item: 'carrot', star: 2, effects: [], qty: 1 },
      t0 + 2000,
    );
    expect(makePlain.ok).toBe(true);
    expect(makePlain.state.seedMakerJobs).toHaveLength(2);
    expect(makePlain.state.bag.seeds.carrot).toBe(STARTING_SEEDS);

    // Collecting before 24h IRL elapses is rejected
    const collectTooSoon = applyMutantGardenAction(
      makePlain.state,
      { kind: 'collectSeedMaker' },
      t0 + 12 * 60 * 60_000,
    );
    expect(collectTooSoon.ok).toBe(false);

    // Collecting after 24h IRL delivers +SEED_MAKER_YIELD clean mutated seeds + plain seeds
    const readyTime = t0 + 2000 + SEED_MAKER_DURATION_MS;
    const collected = applyMutantGardenAction(
      makePlain.state,
      { kind: 'collectSeedMaker' },
      readyTime,
    );
    expect(collected.ok).toBe(true);
    expect(collected.state.seedMakerJobs ?? []).toHaveLength(0);
    const mutBatches = collected.state.bag.mutatedSeeds ?? [];
    expect(mutBatches).toHaveLength(1);
    expect(mutBatches[0]!.seed).toBe('strawberry');
    expect(mutBatches[0]!.effects).toEqual(canonicalEffects(['golden', 'rainbow']));
    expect(mutBatches[0]!.qty).toBe(SEED_MAKER_YIELD);
    expect(collected.state.bag.seeds.carrot).toBe(STARTING_SEEDS + SEED_MAKER_YIELD);

    // Planting the mutated seed batch outside preserves all inherited mutations + retains them after regrow harvest
    const plantMut = applyMutantGardenAction(
      collected.state,
      { kind: 'plant', slot: 0, seed: 'strawberry', seedEffects: ['golden', 'rainbow'] },
      readyTime + 1000,
    );
    expect(plantMut.ok).toBe(true);
    expect(plantMut.state.plots[0]?.effects).toEqual(expect.arrayContaining(['golden', 'rainbow']));
    expect(plantMut.state.bag.mutatedSeeds?.[0]?.qty).toBe(SEED_MAKER_YIELD - 1);

    // Water and harvest regrowing crop: regrow cycle must still retain inherited effects
    const watered = applyMutantGardenAction(
      plantMut.state,
      { kind: 'water', slot: 0, tree: false },
      readyTime + 2000,
    );
    expect(watered.ok).toBe(true);
    const harvMut = applyMutantGardenAction(
      watered.state,
      { kind: 'harvest', slot: 0, tree: false },
      watered.state.plots[0]!.readyAt + 1000,
    );
    expect(harvMut.ok).toBe(true);
    expect(harvMut.state.plots[0]?.effects).toEqual(expect.arrayContaining(['golden', 'rainbow']));

    // Remaining mutated seed can also be planted in Greenhouse (inherits golden + rainbow + highquality)
    const plantGh = applyMutantGardenAction(
      harvMut.state,
      { kind: 'plantGreenhouse', slot: 0, seed: 'strawberry', seedEffects: ['golden', 'rainbow'] },
      harvMut.state.plots[0]!.readyAt + 2000,
    );
    expect(plantGh.ok).toBe(true);
    expect(plantGh.state.greenhousePlots[0]?.effects).toEqual(
      expect.arrayContaining(['golden', 'rainbow', GREENHOUSE_MUTATION]),
    );
    expect(plantGh.state.bag.mutatedSeeds ?? []).toHaveLength(0);
  });

  it('scales mutation acquisition inversely with effect multiplier and current plant value multiplier', () => {
    const frozen = effectById('frozen')!;
    const golden = effectById('golden')!;
    const diamond = effectById('diamond')!;
    const shriveled = effectById('shriveled')!;

    // Higher-multiplier mutations roll proportionally less frequently
    expect(inverseMutationScale(frozen.multiplier, 1)).toBeCloseTo(1 / 3, 6);
    expect(inverseMutationScale(diamond.multiplier, 1)).toBeCloseTo(1 / 9, 6);
    expect(computeNaturalMutationWeight(0.15, frozen, 1)).toBeCloseTo(
      computeNaturalMutationWeight(0.15, diamond, 1) * 3,
      6,
    );

    // Richer plants with existing mutations receive proportionally lower chance for additional mutations
    const weightPlain = computeNaturalMutationWeight(0.15, golden, 1);
    const weightGoldPlant = computeNaturalMutationWeight(0.15, golden, 5);
    expect(weightGoldPlant).toBeCloseTo(weightPlain / 5, 6);

    // Negative mutations (< 1x) clamp divisor at 1 instead of inflating odds above base
    expect(inverseMutationScale(shriveled.multiplier, 1)).toBe(1);

    // Deterministic trial across 400 planting rolls: rich (x72) plants gain far fewer extra mutations than plain (x1) plants
    const goldenHour = EVENTS.find((e) => e.id === 'goldenHour')!;
    const storm = EVENTS.find((e) => e.id === 'thunderstorm')!;
    let plainAdded = 0;
    let richAdded = 0;
    for (let i = 0; i < 400; i += 1) {
      let s = (i + 1) * 2654435761;
      const rngPlain = () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
      let s2 = (i + 1) * 2654435761;
      const rngRich = () => {
        s2 = (s2 * 1664525 + 1013904223) >>> 0;
        return s2 / 4294967296;
      };
      plainAdded += rollPlantingEffects([goldenHour, storm], rngPlain).length;
      const richTotal = rollPlantingEffects([goldenHour, storm], rngRich, {}, ['diamond', 'cosmic']).length;
      richAdded += Math.max(0, richTotal - 2);
    }
    expect(plainAdded).toBeGreaterThan(0);
    expect(richAdded).toBeLessThan(plainAdded);

    // Weather polling over 60 minutes yields fewer extra mutations for a high-multiplier plant than a plain plant
    const tBase = 1_767_225_600_000;
    let weatherPlainCount = 0;
    let weatherRichCount = 0;
    for (let slot = 0; slot < 40; slot += 1) {
      weatherPlainCount += weatherEffects('carrot', slot, tBase, tBase + 60 * 60_000, null, false, 0, []).length;
      weatherRichCount += weatherEffects('carrot', slot, tBase, tBase + 60 * 60_000, null, false, 0, [
        'diamond',
        'cosmic',
      ]).length;
    }
    expect(weatherRichCount).toBeLessThanOrEqual(weatherPlainCount);
  });

  it('supports Seed Maker Catalyst (-50% remaining time) and UTC-daily Mutant Garden quests', () => {
    const t0 = 1_767_225_600_000;
    const base = createInitialMutantGarden('quest-tester', t0);
    const rich = {
      ...base,
      coins: 5_000_000,
      bag: {
        ...base.bag,
        crops: [
          { item: 'strawberry' as const, effects: ['golden' as const], qty: 3, pest: false, star: 2 },
        ],
      },
    };

    // Buy 2 Seed Catalysts
    const bought = applyMutantGardenAction(rich, { kind: 'buySupply', supply: 'seedCatalyst', qty: 2 }, t0 + 1000);
    expect(bought.ok).toBe(true);
    expect(bought.state.coins).toBe(5_000_000 - SEED_CATALYST_PRICE * 2);
    expect(bought.state.bag.supplies.seedCatalyst).toBe(2);

    // Enqueue 2 Seed Maker batches to satisfy seed_maker_2 daily quest
    const q1 = applyMutantGardenAction(
      bought.state,
      { kind: 'makeSeeds', item: 'strawberry', star: 2, effects: ['golden'], qty: 1 },
      t0 + 2000,
    );
    expect(q1.ok).toBe(true);
    const q2 = applyMutantGardenAction(
      q1.state,
      { kind: 'makeSeeds', item: 'strawberry', star: 2, effects: ['golden'], qty: 1 },
      t0 + 3000,
    );
    expect(q2.ok).toBe(true);
    expect(q2.state.dailyQuests?.seedMakerQueued).toBe(2);

    // Accelerate first job by 50% (24h -> ~12h)
    const job1 = q2.state.seedMakerJobs![0]!;
    const job2 = q2.state.seedMakerJobs![1]!;
    const accel = applyMutantGardenAction(
      q2.state,
      { kind: 'accelerateSeedMaker', jobId: job1.id },
      t0 + 4000,
    );
    expect(accel.ok).toBe(true);
    expect(accel.state.bag.supplies.seedCatalyst).toBe(1);
    const updatedJob1 = accel.state.seedMakerJobs!.find((j) => j.id === job1.id)!;
    expect(updatedJob1.readyAt - (t0 + 4000)).toBe(Math.floor((job1.readyAt - (t0 + 4000)) * 0.5));

    // Second catalyst use on the same UTC day is rejected
    const sameDaySecond = applyMutantGardenAction(
      accel.state,
      { kind: 'accelerateSeedMaker', jobId: job2.id },
      t0 + 4500,
    );
    expect(sameDaySecond.ok).toBe(false);
    expect(sameDaySecond.errorCode).toBe('DAILY_LIMIT');
    expect(sameDaySecond.state.bag.supplies.seedCatalyst).toBe(1);

    // Claim seed_maker_2 daily quest (+250,000c and +1 seedCatalyst)
    const claimed = applyMutantGardenAction(
      accel.state,
      { kind: 'claimMutantQuest', questId: 'seed_maker_2' },
      t0 + 5000,
    );
    expect(claimed.ok).toBe(true);
    expect(claimed.state.coins).toBe(accel.state.coins + 250_000);
    expect(claimed.state.bag.supplies.seedCatalyst).toBe(2);

    // Next UTC day allows using catalyst again
    const nextDay = applyMutantGardenAction(
      claimed.state,
      { kind: 'accelerateSeedMaker', jobId: job2.id },
      t0 + 24 * 60 * 60_000 + 1000,
    );
    expect(nextDay.ok).toBe(true);
    expect(nextDay.state.bag.supplies.seedCatalyst).toBe(1);

    // Duplicate claim same UTC day is rejected
    const dup = applyMutantGardenAction(
      claimed.state,
      { kind: 'claimMutantQuest', questId: 'seed_maker_2' },
      t0 + 6000,
    );
    expect(dup.ok).toBe(false);
  });
});

describe('Flower Backyard & Apiary Integration', () => {
  it('grows flowers, produces honey with perennial orchard synergy, boosts perennial fruit yield, and supplies Bistro decor/fridge', () => {
    let state = {
      ...createInitialGardenState(),
      balanceVnd: 20_000_000,
    };

    // Plant a perennial fruit tree (mango) so Apiary gains +40 nectar & produces fruit_honey
    const perennialPlot = state.plots.find((p) => p.zone === 'perennial')!;
    state = {
      ...state,
      plots: state.plots.map((p) =>
        p.id === perennialPlot.id
          ? {
              ...p,
              tilled: true,
              cropId: 'mango',
              stage: 100,
              hasFruit: true,
              fruitCount: 15,
              wateredThisCycle: true,
            }
          : p,
      ),
    };

    // Buy jasmine seeds, plant on fl-1, build beehive & stock bees
    const buyRes = applyGardenActionPure(state, { type: 'flower_buy_seed', flowerId: 'jasmine', qty: 1 });
    expect(buyRes.ok).toBe(true);
    const plantRes = applyGardenActionPure(buyRes.state, { type: 'flower_plant', plotId: 'fl-1', flowerId: 'jasmine' });
    expect(plantRes.ok).toBe(true);
    const buildHive = applyGardenActionPure(plantRes.state, { type: 'flower_build_hive' });
    expect(buildHive.ok).toBe(true);
    const stockBees = applyGardenActionPure(buildHive.state, { type: 'flower_stock_bees', hiveId: 'hive-1' });
    expect(stockBees.ok).toBe(true);

    // Advance 6 watered cycles -> jasmine blooms & beehive accumulates honey
    let cur = stockBees.state;
    for (let i = 0; i < 6; i += 1) {
      const watered = applyGardenActionPure(cur, { type: 'flower_water', plotId: 'fl-1' });
      expect(watered.ok).toBe(true);
      cur = advanceOneCycle(watered.state, () => 0.1);
    }

    // Harvest jasmine (+6 bundles) and collect beehive honey
    const harvFlower = applyGardenActionPure(cur, { type: 'flower_harvest', plotId: 'fl-1' });
    expect(harvFlower.ok).toBe(true);
    expect(harvFlower.state.flowerBackyard?.flowerBundles.jasmine).toBe(6);

    const collectHive = applyGardenActionPure(harvFlower.state, { type: 'flower_collect_all_hives' });
    expect(collectHive.ok).toBe(true);
    const products = collectHive.state.flowerBackyard?.apiaryProducts ?? {};
    expect((products.fruit_honey ?? 0) + (products.raw_honey ?? 0)).toBeGreaterThan(0);

    // Send 1 jasmine bundle as Bistro table vase decor (+15 cycles) + transfer ingredients to Bistro fridge
    const decorRes = applyGardenActionPure(collectHive.state, { type: 'flower_send_decor_bistro', flowerId: 'jasmine' });
    expect(decorRes.ok).toBe(true);
    expect(decorRes.state.restaurant?.flowerDecorCyclesLeft).toBe(15);
    expect(decorRes.state.restaurant?.flowerDecorName).toBe('Hoa Nhài');

    const fridgeRes = applyGardenActionPure(decorRes.state, { type: 'flower_transfer_to_bistro' });
    expect(fridgeRes.ok).toBe(true);
    expect(fridgeRes.state.restaurant?.fridge.jasmine_flower).toBe(5);
    expect(
      (fridgeRes.state.restaurant?.fridge.fruit_honey ?? 0) +
        (fridgeRes.state.restaurant?.fridge.raw_honey ?? 0),
    ).toBeGreaterThan(0);

    // Harvest perennial mango tree: active beehive colony boosts harvested weightKg above base
    const harvMango = applyGardenActionPure(fridgeRes.state, { type: 'harvest_plot', plotId: perennialPlot.id });
    expect(harvMango.ok).toBe(true);
    const binnedMango = harvMango.state.shippingBin[harvMango.state.shippingBin.length - 1]!;
    expect(binnedMango.weightKg).toBeGreaterThan(0);
  });

  it('allows hired Farm Worker to auto-plant, water, harvest flowers and care for beehives', () => {
    let state = {
      ...createInitialGardenState(),
      balanceVnd: 50_000_000,
    };
    const buildHive = applyGardenActionPure(state, { type: 'flower_build_hive' });
    expect(buildHive.ok).toBe(true);
    const hired = applyGardenActionPure(buildHive.state, { type: 'hire_worker' });
    expect(hired.ok).toBe(true);
    const enablePlant = applyGardenActionPure(hired.state, { type: 'toggle_worker_task', task: 'plant' });
    expect(enablePlant.ok).toBe(true);

    // Advance 4 cycles -> worker stocks beehive, plants & waters flowers, and collects honey
    let cur = enablePlant.state;
    for (let i = 0; i < 4; i += 1) {
      cur = advanceOneCycle(cur, () => 0.1);
    }

    expect(cur.flowerBackyard?.hives[0]?.hasColony).toBe(true);
    expect(cur.flowerBackyard?.plots.some((p) => p.flowerId !== null)).toBe(true);
    expect(cur.flowerBackyard?.totalHoneyCollected ?? 0).toBeGreaterThan(0);
  });

  it('transfers all Flower Backyard supply into Bistro fridge without capacity cap (manual and worker)', () => {
    const base = createInitialGardenState();
    const nearFullRest = {
      ...createInitialRestaurantState(),
      fridgeCapacity: 60,
      fridge: {
        beef_meat: 55,
      },
    };
    const state = {
      ...base,
      restaurant: nearFullRest,
      flowerBackyard: {
        ...(base.flowerBackyard ?? {}),
        plots: base.flowerBackyard?.plots ?? [],
        hives: base.flowerBackyard?.hives ?? [],
        flowerBundles: { jasmine: 10, orchid: 10 },
        apiaryProducts: { raw_honey: 12 },
        totalHoneyCollected: 0,
        logs: [],
      },
    };

    // Bistro fridge is unlimited -> transfers all jasmine (10), orchid (10), and raw_honey (12) beyond 60 kg
    const manualRes = applyGardenActionPure(state, { type: 'flower_transfer_to_bistro' });
    expect(manualRes.ok).toBe(true);
    expect(manualRes.state.restaurant?.fridge.jasmine_flower).toBe(10);
    expect(manualRes.state.restaurant?.fridge.orchid_flower).toBe(10);
    expect(manualRes.state.restaurant?.fridge.raw_honey).toBe(12);
    expect(manualRes.state.flowerBackyard?.flowerBundles.jasmine).toBe(0);
    expect(manualRes.state.flowerBackyard?.flowerBundles.orchid).toBe(0);
    expect(manualRes.state.flowerBackyard?.apiaryProducts.raw_honey).toBe(0);
    expect(getFridgeUsedCount(manualRes.state.restaurant?.fridge ?? {})).toBe(87);

    // No eligible flower/honey stock remaining -> second transfer reports empty supply cleanly
    const emptyRes = applyGardenActionPure(manualRes.state, { type: 'flower_transfer_to_bistro' });
    expect(emptyRes.ok).toBe(false);
    expect(emptyRes.actionLog).toContain('Chưa có Hoa Nhài');

    // Worker automation with prioritizeRestaurant also transfers harvests beyond legacy 60 kg cap
    const hired = applyGardenActionPure(manualRes.state, { type: 'hire_worker' });
    expect(hired.ok).toBe(true);
    const withPrio = applyGardenActionPure(hired.state, {
      type: 'toggle_worker_task',
      task: 'prioritizeRestaurant',
    });
    expect(withPrio.ok).toBe(true);
    const afterCycle = advanceOneCycle(withPrio.state, () => 0.1);
    const totalFridgeAfter = getFridgeUsedCount(afterCycle.restaurant?.fridge ?? {});
    expect(totalFridgeAfter).toBeGreaterThanOrEqual(87);
  });

  it('weights eggs at 0.1 kg and allows unlimited Bistro fridge purchases and bin transfers', () => {
    const rest = {
      ...createInitialRestaurantState(),
      fridgeCapacity: 60,
      fridge: {
        chicken_egg: 50,
        duck_egg: 40,
        beef_meat: 20,
      },
    };
    // 50*0.1 + 40*0.1 + 20 = 29 kg
    expect(getFridgeUsedCount(rest.fridge)).toBe(29);

    const buyRes = buyIngredientIntoFridge(rest, 2_000_000, 'tomato', 10, 40_000);
    expect(buyRes.boughtQty).toBe(10);
    expect(buyRes.state.fridge.tomato).toBe(10);
    expect(buyRes.nextBalanceVnd).toBe(1_600_000);

    // Buying eggs respects fractional kg weight (10 eggs = 1 kg)
    const eggRes = buyIngredientIntoFridge(buyRes.state, buyRes.nextBalanceVnd, 'chicken_egg', 20, 4_000);
    expect(eggRes.boughtQty).toBe(20);
    expect(eggRes.state.fridge.chicken_egg).toBe(70);
    expect(getFridgeUsedCount(eggRes.state.fridge)).toBe(41);

    // Reaching 60 kg (legacy fridgeCapacity) no longer blocks Market purchases
    const atLegacyCapRest = {
      ...eggRes.state,
      fridge: { ...eggRes.state.fridge, rice: 19 },
    };
    expect(getFridgeUsedCount(atLegacyCapRest.fridge)).toBe(60);
    const overCap = buyIngredientIntoFridge(atLegacyCapRest, 5_000_000, 'tomato', 50, 40_000);
    expect(overCap.boughtQty).toBe(50);
    expect(overCap.state.fridge.tomato).toBe(60);
    expect(getFridgeUsedCount(overCap.state.fridge)).toBe(110);

    // Garden Shipping Bin transfers 100 kg straight into Bistro fridge with zero remainder
    const baseGarden = createInitialGardenState();
    const gardenWithHeavyBin = {
      ...baseGarden,
      restaurant: overCap.state,
      shippingBin: [
        {
          id: 'bin-beef-100',
          cropId: 'beef_meat',
          name: 'Thịt Bò',
          weightKg: 100,
          appearancePct: 100,
          isOverripe: false,
          unitPriceVnd: 100_000,
        },
      ],
    };
    const afterBin = transferShippingBinToFridge(gardenWithHeavyBin, 'beef_meat');
    expect(afterBin.shippingBin).toHaveLength(0);
    expect(afterBin.restaurant?.fridge.beef_meat).toBe(120);
    expect(getFridgeUsedCount(afterBin.restaurant?.fridge ?? {})).toBe(210);

    // Affordability guard still prevents purchases exceeding balanceVnd
    const cantAfford = buyIngredientIntoFridge(overCap.state, 10_000, 'tomato', 5, 40_000);
    expect(cantAfford.boughtQty).toBe(0);
  });
});

describe('Lingua B1+ Reader API', () => {
  it('filters CEFR B1+ cards, deduplicates slugs, and skips locked premium items', () => {
    const sampleHtml = `
      <a class="lg-card" href="intro/"><span class="lg-card__title-text">Basic Intro</span><span class="lg-card__sub">Easy text</span><span class="lg-card__level">A1</span></a>
      <a class="lg-card" href="daily-routine/"><span class="lg-card__title-text">Routine</span><span class="lg-card__sub">Daily</span><span class="lg-card__level">A2</span></a>
      <a class="lg-card" href="supermarket/"><span class="lg-card__title-text">Going to the Supermarket</span><span class="lg-card__sub">Keith&#039;s trip</span><span class="lg-card__level">B1</span><span class="lg-badge--popular">Popular</span></a>
      <a class="lg-card" href="supermarket/"><span class="lg-card__title-text">Going to the Supermarket</span><span class="lg-card__sub">Duplicate</span><span class="lg-card__level">B1</span></a>
      <a class="lg-card" href="chicago/"><span class="lg-card__title-text">Chicago</span><span class="lg-card__sub">City tour</span><span class="lg-card__level">B2</span></a>
      <a class="lg-card" href="quantum/"><span class="lg-card__title-text">Quantum Physics</span><span class="lg-card__sub">Deep read</span><span class="lg-card__level">C1</span></a>
      <a class="lg-card" href="../../premium/?origin=card"><span class="lg-card__title-text">Locked</span><span class="lg-card__sub">Paywall</span><span class="lg-card__level">B2</span></a>
    `;

    const allB1Plus = parseLinguaIndexHtml(sampleHtml, 'english', 'B1');
    expect(allB1Plus.map((a) => `${a.level}:${a.slug}`)).toEqual([
      'B1:supermarket',
      'B2:chicago',
      'C1:quantum',
    ]);
    expect(allB1Plus[0].subtitle).toBe("Keith's trip");
    expect(allB1Plus[0].isPopular).toBe(true);

    const onlyB2Plus = parseLinguaIndexHtml(sampleHtml, 'english', 'B2');
    expect(onlyB2Plus.map((a) => a.slug)).toEqual(['chicago', 'quantum']);
  });

  it('extracts clean reading paragraphs, word count, and quiz questions from article HTML', () => {
    const sampleArticleHtml = `
      <div class="content lg-read__summary"><p>Short summary of Keith&#039;s trip.</p></div>
      <div class="exercise-reading" id="exercise"><div class="lg-read__text">
        <h1>Going to the Supermarket</h1>
        <div class="lg-read__meta"><span class="lg-read__meta-item">READING_MINUTES</span><span class="lg-read__meta-item">287 words</span></div>
        <p>First paragraph here.</p>
        <p>- 6 apples<br>- 1 bag of cherries</p>
      </div>
      <div class="player-box lg-player--locked"><span class="lg-player__lock-text">Don’t just read – listen too!</span></div>
      <div class="question-box"><div class="question-number">1</div><div class="question">What did Martha buy?</div><div class="answers"><div class="answer"><span class="mc_number">a</span> Three bananas </div><div class="answer"><span class="mc_number">b</span> Six apples </div></div></div>
      </div>
    `;

    const parsed = parseLinguaArticleHtml(sampleArticleHtml, 'supermarket', 'english', 'B1');
    expect(parsed.title).toBe('Going to the Supermarket');
    expect(parsed.level).toBe('B1');
    expect(parsed.wordCountText).toBe('287 words');
    expect(parsed.summary).toBe("Short summary of Keith's trip.");
    expect(parsed.paragraphs).toEqual(['First paragraph here.', '- 6 apples\n- 1 bag of cherries']);
    expect(parsed.questions.length).toBe(1);
    expect(parsed.questions[0].prompt).toBe('What did Martha buy?');
    expect(parsed.questions[0].options).toEqual([
      { key: 'a', text: 'Three bananas' },
      { key: 'b', text: 'Six apples' },
    ]);
  });

  it('validates slugs and serves /api/lingua/articles and /api/lingua/article cleanly', async () => {
    expect(sanitizeLinguaSlug('supermarket/')).toBe('supermarket');
    expect(sanitizeLinguaSlug('../etc/passwd')).toBeNull();
    expect(sanitizeLinguaSlug('https://evil.com')).toBeNull();

    resetLinguaCaches();
    const env = createMockEnv();

    const badSlugRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/lingua/article?slug=../secret'),
      env,
    );
    expect(badSlugRes.status).toBe(400);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const target = typeof input === 'string' ? input : input.url;
      if (target === 'https://lingua.com/english/reading/') {
        return new Response(
          `<a class="lg-card" href="chicago/"><span class="lg-card__title-text">Chicago</span><span class="lg-card__sub">Trip</span><span class="lg-card__level">B2</span></a>
           <a class="lg-card" href="easy/"><span class="lg-card__title-text">Easy</span><span class="lg-card__sub">A1</span><span class="lg-card__level">A1</span></a>`,
          { status: 200 },
        );
      }
      if (target === 'https://lingua.com/english/reading/chicago/') {
        return new Response(
          `<div class="content lg-read__summary"><p>Chicago summary.</p></div><div class="lg-read__text"><h1>Chicago</h1><div class="lg-read__meta"><span class="lg-read__meta-item">190 words</span></div><p>Chicago is a great city.</p></div>`,
          { status: 200 },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    try {
      const listRes = await handleRequest(
        new Request('https://averoverse.workers.dev/api/lingua/articles?lang=english&minLevel=B1'),
        env,
      );
      expect(listRes.status).toBe(200);
      const listData = (await listRes.json()) as { articles: Array<{ slug: string; level: string }> };
      expect(listData.articles.map((a) => a.slug)).toEqual(['chicago']);

      const detailRes = await handleRequest(
        new Request('https://averoverse.workers.dev/api/lingua/article?lang=english&slug=chicago'),
        env,
      );
      expect(detailRes.status).toBe(200);
      const detailData = (await detailRes.json()) as {
        article: { title: string; level: string; paragraphs: string[] };
      };
      expect(detailData.article.title).toBe('Chicago');
      expect(detailData.article.level).toBe('B2');
      expect(detailData.article.paragraphs).toEqual(['Chicago is a great city.']);
    } finally {
      fetchSpy.mockRestore();
      resetLinguaCaches();
    }
  });
});

describe('Stock Watchlist Collections API', () => {
  it('requires auth, persists collections across logins in D1, and detects guest customizations', async () => {
    const env = createMockEnv();

    const unauthGet = await handleRequest(
      new Request('https://averoverse.workers.dev/api/stock/watchlists'),
      env,
    );
    expect(unauthGet.status).toBe(401);

    const unauthPut = await handleRequest(
      new Request('https://averoverse.workers.dev/api/stock/watchlists', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeCollectionId: 'default', collections: [] }),
      }),
      env,
    );
    expect(unauthPut.status).toBe(401);

    // Register & obtain signed token
    const regRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'stocktrader',
          email: 'trader@example.com',
          password: 'password123',
        }),
      }),
      env,
    );
    expect(regRes.status).toBe(201);
    const { token } = (await regRes.json()) as { token: string };

    // First fetch reports isNew: true
    const firstGet = await handleRequest(
      new Request('https://averoverse.workers.dev/api/stock/watchlists', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );
    expect(firstGet.status).toBe(200);
    const firstJson = (await firstGet.json()) as {
      isNew: boolean;
      watchlists: { activeCollectionId: string; collections: Array<{ id: string; symbols: string[] }> };
    };
    expect(firstJson.isNew).toBe(true);
    expect(firstJson.watchlists.activeCollectionId).toBe('default');

    // Empty collections rejected with 400
    const badPut = await handleRequest(
      new Request('https://averoverse.workers.dev/api/stock/watchlists', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ activeCollectionId: 'default', collections: [] }),
      }),
      env,
    );
    expect(badPut.status).toBe(400);

    // Save custom collections (sanitizing symbols & deduplicating)
    const putRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/stock/watchlists', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          activeCollectionId: 'banks',
          collections: [
            { id: 'default', name: 'Mặc định', symbols: ['fpt', 'FPT', 'vcb!'] },
            { id: 'banks', name: 'Ngân hàng', symbols: ['tcb', 'mbb', 'acb'] },
          ],
        }),
      }),
      env,
    );
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as {
      watchlists: {
        activeCollectionId: string;
        collections: Array<{ id: string; name: string; symbols: string[] }>;
      };
    };
    expect(putJson.watchlists.activeCollectionId).toBe('banks');
    expect(putJson.watchlists.collections[0].symbols).toEqual(['FPT', 'VCB']);
    expect(putJson.watchlists.collections[1].symbols).toEqual(['TCB', 'MBB', 'ACB']);

    // Next login GET restores saved D1 state with isNew: false
    const secondGet = await handleRequest(
      new Request('https://averoverse.workers.dev/api/stock/watchlists', {
        headers: { Authorization: `Bearer ${token}` },
      }),
      env,
    );
    expect(secondGet.status).toBe(200);
    const secondJson = (await secondGet.json()) as {
      isNew: boolean;
      watchlists: {
        activeCollectionId: string;
        collections: Array<{ id: string; name: string; symbols: string[] }>;
      };
    };
    expect(secondJson.isNew).toBe(false);
    expect(secondJson.watchlists.activeCollectionId).toBe('banks');
    expect(secondJson.watchlists.collections).toHaveLength(2);

    // Local customization detection & normalization helpers
    expect(
      hasCustomizedLocalCollections({
        activeCollectionId: 'default',
        collections: [
          { id: 'default', name: 'Mặc định', symbols: ['FPT', 'VCB', 'HPG', 'SSI', 'MWG'], updatedAt: '' },
        ],
      }),
    ).toBe(false);
    expect(
      hasCustomizedLocalCollections({
        activeCollectionId: 'default',
        collections: [
          { id: 'default', name: 'Mặc định', symbols: ['FPT', 'TCB'], updatedAt: '' },
        ],
      }),
    ).toBe(true);

    const normalized = normalizeWatchlistCollections([{ id: 'c1', name: '  T+  ', symbols: ['ssi', 'SSI'] }], 'missing');
    expect(normalized.activeCollectionId).toBe('c1');
    expect(normalized.collections[0].symbols).toEqual(['SSI']);
  });

  it('enforces A* collider no-corner-cutting, BFS reachability, anti-inflation Ambience economy, and Cach B travel duration', async () => {
    // 1. A* pathfinding + no corner-cutting around solid wall tiles
    const baseLayout = createDefaultBistroLayout(4);
    const blockedWallLayout = {
      ...baseLayout,
      items: [
        ...baseLayout.items,
        { uid: 'd1', assetId: 'prep_island', gx: 5, gz: 5, rotation: 0 as const },
        { uid: 'd2', assetId: 'spice_shelf', gx: 6, gz: 6, rotation: 0 as const },
      ],
    };
    const grid = buildColliderGrid(blockedWallLayout);
    // Diagonal step from (5,6) to (6,5) crosses corner flanked by SOLID (5,5) and (6,6), must detour
    const cornerPath = findPathAStar(grid, { gx: 5, gz: 6 }, { gx: 6, gz: 5 });
    expect(cornerPath.length).toBeGreaterThan(2);
    for (const pt of cornerPath) {
      expect(grid.cells[pt.gz][pt.gx]).not.toBe('SOLID');
    }

    // 2. BFS blocks completely walled-off tables (surrounding init_table_1 at 7,2 + init_chair_1 at 8,2)
    const walledLayout = {
      ...baseLayout,
      items: [
        ...baseLayout.items,
        { uid: 'w1', assetId: 'bamboo_screen', gx: 7, gz: 1, rotation: 0 as const },
        { uid: 'w2', assetId: 'bamboo_screen', gx: 8, gz: 1, rotation: 0 as const },
        { uid: 'w3', assetId: 'bamboo_screen', gx: 6, gz: 2, rotation: 0 as const },
        { uid: 'w4', assetId: 'bamboo_screen', gx: 9, gz: 2, rotation: 0 as const },
        { uid: 'w5', assetId: 'bamboo_screen', gx: 7, gz: 3, rotation: 0 as const },
        { uid: 'w6', assetId: 'bamboo_screen', gx: 8, gz: 3, rotation: 0 as const },
      ],
    };
    const walledValidation = validateBistroLayout(walledLayout, 4);
    expect(walledValidation.valid).toBe(false);
    expect(walledValidation.errors.some((e) => e.includes('Bàn #1'))).toBe(true);

    // 3. Anti-inflation Ambience: duplicate decay + hard caps + upkeep deduction on cycle settle
    const spamDecor = Array.from({ length: 12 }, (_, idx) => ({
      uid: `spam_${idx}`,
      assetId: 'olive_potted_tree',
      gx: idx < 6 ? 1 : 2,
      gz: 7 + (idx % 4),
      rotation: 0 as const,
    }));
    const spamAmbience = computeBistroAmbience({
      ...baseLayout,
      items: [...baseLayout.items, ...spamDecor],
    });
    expect(spamAmbience.score).toBeLessThanOrEqual(100);
    expect(spamAmbience.tipBonusPct).toBeLessThanOrEqual(10);
    expect(spamAmbience.patienceDecayScale).toBeGreaterThanOrEqual(0.85);
    expect(spamAmbience.diminishingItemsCount).toBeGreaterThan(0);
    expect(spamAmbience.upkeepPerCycleVnd).toBeGreaterThan(0);

    // Cycle settle deducts Ambience upkeep cost sink when restaurant was active
    const richLayoutBase = createDefaultBistroLayout({ tableCount: 6, stoveTier: 3, drinkBarTier: 3 });
    const richLayout = {
      ...richLayoutBase,
      items: [
        ...richLayoutBase.items,
        { uid: 'd_gram', assetId: 'vintage_gramophone', gx: 12, gz: 1, rotation: 0 as const },
        { uid: 'd_koi', assetId: 'koi_fountain', gx: 12, gz: 9, rotation: 0 as const },
      ],
    };
    let richRest = createInitialRestaurantState();
    richRest = {
      ...richRest,
      tableCount: 6,
      stoveTier: 3,
      drinkBarTier: 3,
      ownedAssets: { ...(richRest.ownedAssets ?? {}), vintage_gramophone: 1, koi_fountain: 1 },
      layout: richLayout,
      cycleRevenueVnd: 500_000,
      totalServed: 4,
    };
    const beforeSettleBal = 2_000_000;
    const settled = settleRestaurantCycle(richRest, beforeSettleBal, 10);
    expect(settled.state.totalAmbienceUpkeepVnd).toBeGreaterThan(0);
    expect(settled.state.cycleHistory?.[0]?.upkeepVnd).toBeGreaterThan(0);

    // 4. Cach B: Far kitchen/dining layout increases real cookDurationSec vs compact layout
    const compactRest = { ...createInitialRestaurantState(), spawnCooldownSec: 0 };
    const farLayout = createDefaultBistroLayout(4);
    farLayout.items = farLayout.items.map((it) => {
      if (it.assetId.startsWith('fridge_')) return { ...it, gx: 0, gz: 10 };
      if (it.assetId.startsWith('pass_counter')) return { ...it, gx: 12, gz: 0 };
      return it;
    });
    const farRest = { ...createInitialRestaurantState(), layout: farLayout, spawnCooldownSec: 0 };

    const compactStep = stepRestaurantSimulation(compactRest, 0.5, 1_000_000, false, () => 0);
    const farStep = stepRestaurantSimulation(farRest, 0.5, 1_000_000, false, () => 0);
    expect(farStep.state.orders[0].cookDurationSec).toBeGreaterThan(compactStep.state.orders[0].cookDurationSec);

    // 5. Ownership checks & Multi-Agent Simulator stepping
    let restAcc = createInitialRestaurantState();
    // Unowned asset placement rejected by saveRestaurantLayout
    const cheatSave = saveRestaurantLayout(restAcc, {
      ...createDefaultBistroLayout(4),
      items: [
        ...createDefaultBistroLayout(4).items,
        { uid: 'cheat', assetId: 'koi_fountain', gx: 12, gz: 9, rotation: 0 },
      ],
    });
    expect(cheatSave.valid).toBe(false);

    // Buy decor & surface legitimately, then save
    const boughtDecor = buyRestaurantDecor(restAcc, 2_000_000, 'olive_potted_tree');
    expect(boughtDecor.error).toBeUndefined();
    const boughtSurface = buyRestaurantSurface(boughtDecor.state, boughtDecor.nextBalanceVnd, 'bamboo_tatami');
    expect(boughtSurface.error).toBeUndefined();
    const legitSave = saveRestaurantLayout(boughtSurface.state, {
      ...boughtSurface.state.layout!,
      items: [
        ...boughtSurface.state.layout!.items,
        { uid: 'tree_1', assetId: 'olive_potted_tree', gx: 12, gz: 9, rotation: 0 },
      ],
    });
    expect(legitSave.valid).toBe(true);
    expect(legitSave.state.ambienceScore).toBeGreaterThan(restAcc.ambienceScore ?? 0);

    const applied = applyRestaurantSurface(legitSave.state, 'oak_plank');
    expect(applied.error).toBeUndefined();
    expect(applied.state.layout?.surfaces.diningFloor).toBe('oak_plank');

    // Multi-agent simulator steps chefs inside kitchen without NaN or obstacle overlap
    const sim = new BistroAgentSimulator(legitSave.state.layout!);
    sim.step(
      0.2,
      [{ id: 'c1', name: 'Hung', role: 'CHEF', workSpeed: 1.1 }],
      [
        {
          id: 'ord-sim',
          customerName: 'Lan',
          dishId: 'pho_bo',
          dishName: 'Phở Bò',
          station: 'stove',
          tableNumber: 1,
          status: 'COOKING',
          assignedStaffId: 'c1',
          cookProgressSec: 0.5,
          cookDurationSec: 8,
        },
      ],
    );
    expect(sim.getAgents().length).toBeGreaterThanOrEqual(2);

    // Worker D1 integration check via executeRestaurantAction
    const env = createMockEnv();
    const buyAction = await executeRestaurantAction(
      env.DB,
      'owner-spatial',
      'spatial_chef',
      'Spatial Chef',
      { type: 'buy_decor', decorId: 'copper_pot_rack' },
    );
    expect(buyAction.ok).toBe(true);
    expect(buyAction.state.restaurant?.ownedDecor?.copper_pot_rack).toBe(1);
    const saveAction = await executeRestaurantAction(
      env.DB,
      'owner-spatial',
      'spatial_chef',
      'Spatial Chef',
      {
        type: 'save_layout',
        layout: {
          ...createDefaultBistroLayout(4),
          items: [
            ...createDefaultBistroLayout(4).items,
            { uid: 'rack_1', assetId: 'copper_pot_rack', gx: 2, gz: 0, rotation: 0 },
          ],
        },
      },
    );
    expect(saveAction.ok).toBe(true);
    expect(saveAction.state.restaurant?.layout?.items.some((i) => i.assetId === 'copper_pot_rack')).toBe(true);
  });

  it('enforces Unified Build System: legacy migration, Open/Close Readiness Gate, flexible Drink Bar, multi-unit scaling, 65% resale, and Kitchen Smoke rule', async () => {
    // 1. Legacy save auto-migration into unifiedBuildV2
    const legacyRest = {
      ...createInitialRestaurantState(),
      unifiedBuildV2: false,
      layout: undefined,
      ownedAssets: undefined,
      tableCount: 6,
      stoveTier: 2,
      drinkBarTier: 2,
      fridgeCapacity: 140,
      ownedDecor: { olive_potted_tree: 2 },
    };
    const migrated = getRestaurantState(legacyRest);
    expect(migrated.unifiedBuildV2).toBe(true);
    expect(migrated.tableCount).toBe(6);
    expect(migrated.stoveTier).toBe(2);
    expect(migrated.fridgeCapacity).toBe(180); // fridge_t3 migrated from 140kg legacy capacity
    expect(migrated.ownedAssets?.olive_potted_tree).toBe(2);
    expect(migrated.ownedAssets?.stove_t2).toBe(1);
    expect(migrated.operatingStatus).toBe('OPEN');

    // 2. Hard Readiness Gate: removing Stove or Register forces CLOSED and blocks OPEN
    const base = createInitialRestaurantState();
    const noStoveLayout = {
      ...base.layout!,
      items: base.layout!.items.filter((i) => !i.assetId.startsWith('stove_')),
    };
    const savedNoStove = saveRestaurantLayout(base, noStoveLayout);
    expect(savedNoStove.valid).toBe(true); // valid partial layout can still be saved!
    expect(savedNoStove.state.operatingStatus).toBe('CLOSED');
    const tryOpen = setRestaurantOperatingStatus(savedNoStove.state, 'OPEN');
    expect(tryOpen.ok).toBe(false);
    expect(tryOpen.error).toContain('Bếp');

    // While CLOSED, stepRestaurantSimulation does not spawn new customers
    const closedTick = stepRestaurantSimulation(savedNoStove.state, 1, 1_000_000, false, () => 0);
    expect(closedTick.state.orders.length).toBe(0);
    expect(closedTick.state.operatingStatus).toBe('CLOSED');

    // 3. Flexible Drink Bar (A2): removing Drink Bar when Menu has food+drink STILL allows OPEN
    const noBarLayout = {
      ...base.layout!,
      items: base.layout!.items.filter((i) => !i.assetId.startsWith('drink_bar_')),
    };
    const savedNoBar = saveRestaurantLayout(base, noBarLayout);
    expect(savedNoBar.valid).toBe(true);
    expect(savedNoBar.state.operatingStatus).toBe('OPEN');
    expect(savedNoBar.readiness?.canOpen).toBe(true);
    expect((savedNoBar.readiness?.warningCount ?? 0)).toBeGreaterThanOrEqual(1);

    // If activeMenu only has drinks and NO drinkBar -> OPEN is blocked!
    const drinkOnlyMenu = { ...savedNoBar.state, activeMenu: ['tra_dao_cam_sa'] };
    const drinkBlocked = setRestaurantOperatingStatus(drinkOnlyMenu, 'OPEN');
    expect(drinkBlocked.ok).toBe(false);

    // 4. Multi-unit scaling & 65% Resale
    const b1 = buyRestaurantAsset(base, 2_000_000, 'fridge_t1');
    expect(b1.error).toBeUndefined();
    expect(b1.nextBalanceVnd).toBe(2_000_000 - 450_000);
    // Place second fridge on grid -> fridgeCapacity doubles from 60 to 120kg
    const twoFridgesLayout = {
      ...b1.state.layout!,
      items: [
        ...b1.state.layout!.items,
        { uid: 'fridge_2', assetId: 'fridge_t1', gx: 1, gz: 3, rotation: 0 as const },
      ],
    };
    const savedTwoFridges = saveRestaurantLayout(b1.state, twoFridgesLayout);
    expect(savedTwoFridges.valid).toBe(true);
    expect(savedTwoFridges.state.fridgeCapacity).toBe(120);

    // Refuses to sell fridge while both are placed; allows after storing one back
    const failSell = sellRestaurantAsset(savedTwoFridges.state, b1.nextBalanceVnd, 'fridge_t1');
    expect(failSell.error).toBeDefined();
    const storedBack = saveRestaurantLayout(savedTwoFridges.state, base.layout!);
    expect(storedBack.state.fridgeCapacity).toBe(60);
    const okSell = sellRestaurantAsset(storedBack.state, b1.nextBalanceVnd, 'fridge_t1');
    expect(okSell.error).toBeUndefined();
    expect(okSell.nextBalanceVnd).toBe(b1.nextBalanceVnd + Math.round(450_000 * 0.65));

    // 5. Kitchen Smoke Rule: stove right next to dining table causes penalty unless range_hood/half-wall present
    const smokyLayout = {
      ...base.layout!,
      items: base.layout!.items.map((it) =>
        it.assetId.startsWith('stove_') ? { ...it, gx: 6, gz: 1 } : it,
      ),
    };
    const smokyAmb = computeBistroAmbience(smokyLayout);
    expect(smokyAmb.smokePenaltyPoints).toBeGreaterThanOrEqual(3);

    const ventedLayout = {
      ...smokyLayout,
      items: [
        ...smokyLayout.items,
        { uid: 'hood_1', assetId: 'range_hood', gx: 6, gz: 1, rotation: 0 as const },
      ],
    };
    const ventedAmb = computeBistroAmbience(ventedLayout);
    expect(ventedAmb.smokePenaltyPoints).toBe(0);

    // 6. Worker D1 actions: buy_asset, sell_asset, set_operating_status
    const env = createMockEnv();
    const buyStove = await executeRestaurantAction(
      env.DB,
      'owner-unified',
      'builder',
      'Master Builder',
      { type: 'buy_asset', assetId: 'fridge_t1' },
    );
    expect(buyStove.ok).toBe(true);
    const sellStove = await executeRestaurantAction(
      env.DB,
      'owner-unified',
      'builder',
      'Master Builder',
      { type: 'sell_asset', assetId: 'fridge_t1' },
    );
    expect(sellStove.ok).toBe(true);
    const closeAct = await executeRestaurantAction(
      env.DB,
      'owner-unified',
      'builder',
      'Master Builder',
      { type: 'set_operating_status', status: 'CLOSED' },
    );
    expect(closeAct.ok).toBe(true);
    expect(closeAct.state.restaurant?.operatingStatus).toBe('CLOSED');

    const overview = getRestaurantAmbienceOverview(base);
    expect(overview.readiness.canOpen).toBe(true);
  });

  it('keeps BistroAgentSimulator customers seated during EATING and walks them out LEAVING when finished', () => {
    const sim = new BistroAgentSimulator(createDefaultBistroLayout(4));
    const order = {
      id: 'ord-exit-test',
      customerName: 'Anh Khoa',
      dishId: 'pho_bo',
      dishName: 'Phở Bò',
      station: 'stove' as const,
      tableNumber: 2,
      status: 'COOKING' as const,
      assignedStaffId: null,
      cookProgressSec: 1,
      cookDurationSec: 5,
    };

    for (let i = 0; i < 65; i++) {
      sim.step(0.15, [], [order]);
      if (sim.getAgents().find((a) => a.id === 'cust:ord-exit-test')?.state === 'SEATED') break;
    }
    const seatedCust = sim.getAgents().find((a) => a.id === 'cust:ord-exit-test');
    expect(seatedCust?.state).toBe('SEATED');
    expect(seatedCust?.seatWorldPos).toBeTruthy();

    sim.step(0.15, [], [{ ...order, status: 'EATING' }]);
    expect(sim.getAgents().find((a) => a.id === 'cust:ord-exit-test')?.state).toBe('SEATED');

    sim.step(0.15, [], []);
    expect(sim.getAgents().find((a) => a.id === 'cust:ord-exit-test')?.state).toBe('LEAVING');

    for (let i = 0; i < 80; i++) {
      sim.step(0.15, [], []);
      if (!sim.getAgents().find((a) => a.id === 'cust:ord-exit-test')) break;
    }
    expect(sim.getAgents().find((a) => a.id === 'cust:ord-exit-test')).toBeUndefined();
  });

  it('activates Staff traits, Customer archetypes, Daily Special, Priority/Assist controls, Service Streak, 10-dish menu cap, MAX_TIP_RATE cap, and CLOSED cycle billing fix', async () => {
    const base = createInitialRestaurantState();

    // 1. MAX_ACTIVE_MENU = 10 cap enforcement + dailySpecial cleanup when removed
    const allDishIds = Object.keys(RESTAURANT_DISHES);
    let menuTest = { ...base, unlockedDishes: allDishIds, activeMenu: allDishIds.slice(0, MAX_ACTIVE_MENU) };
    const overCap = toggleMenuDish(menuTest, allDishIds[MAX_ACTIVE_MENU]);
    expect(overCap).toBe(menuTest);
    expect(overCap.activeMenu.length).toBe(MAX_ACTIVE_MENU);
    const withSpecial = setRestaurantDailySpecial(menuTest, allDishIds[0]);
    expect(withSpecial.ok).toBe(true);
    const clearedOnRemove = toggleMenuDish(withSpecial.state, allDishIds[0]);
    expect(clearedOnRemove.dailySpecialDishId).toBeNull();

    // 2. CLOSED restaurant with 0 cycle activity pays 0 payroll & 0 upkeep
    const closedIdle = {
      ...base,
      operatingStatus: 'CLOSED' as const,
      totalServed: 25,
      cycleRevenueVnd: 0,
      cycleDishSales: {},
      orders: [],
    };
    const closedSettle = settleRestaurantCycle(closedIdle, 2_000_000, 12);
    expect(closedSettle.nextBalanceVnd).toBe(2_000_000);
    expect(closedSettle.state.totalPayrollPaidVnd).toBe(0);
    expect(closedSettle.state.totalAmbienceUpkeepVnd).toBe(0);

    // 3. Staff traits: Elodie slows patience decay, Critic drains faster than Regular
    const waitSeed = {
      ...base,
      spawnCooldownSec: 50,
      tables: base.tables.map((t) =>
        t.index === 1
          ? {
              ...t,
              status: 'waiting_order' as const,
              customerName: 'Food Critic',
              customerType: 'critic' as const,
              patiencePct: 80,
              activeOrderId: 'ord-c1',
            }
          : t.index === 2
            ? {
                ...t,
                status: 'waiting_order' as const,
                customerName: 'Anh Khoa',
                customerType: 'regular' as const,
                patiencePct: 80,
                activeOrderId: 'ord-r1',
              }
            : t,
      ),
      orders: [],
    };
    const withoutElodie = stepRestaurantSimulation(waitSeed, 2, 1_000_000);
    const withElodie = stepRestaurantSimulation(
      {
        ...waitSeed,
        staffRoster: [
          ...waitSeed.staffRoster,
          {
            id: 's-warm-host',
            name: 'Quản Lý Sảnh Élodie',
            role: 'waiter' as const,
            rank: 3 as const,
            avatar: '🤵',
            appearanceSeed: 701,
            level: 5,
            xp: 0,
            energy: 100,
            stats: { speed: 60, technique: 50, hospitality: 80, stamina: 65 },
            trainCount: 0,
            traits: ['warm_smile' as const],
            hireCostVnd: 1_500_000,
            cycleSalaryVnd: 320_000,
            assigned: true,
            station: { itemUid: 'init_reg_1', slotIndex: 2 },
            unpaid: false,
            busyOrderId: null,
          },
        ],
      },
      2,
      1_000_000,
    );
    const criticNoElodie = withoutElodie.state.tables[0].patiencePct;
    const regularNoElodie = withoutElodie.state.tables[1].patiencePct;
    const regularWithElodie = withElodie.state.tables[1].patiencePct;
    expect(criticNoElodie).toBeLessThan(regularNoElodie);
    expect(regularWithElodie).toBeGreaterThan(regularNoElodie);

    // 4. Tip Cap (MAX_TIP_RATE = 0.45) + Service Streak + VIP Charmer + Flower + Special + Master quality floor
    const cappedEatState = {
      ...base,
      spawnCooldownSec: 50,
      flowerDecorCyclesLeft: 2,
      dailySpecialDishId: 'pho_bo',
      serviceStreak: 20,
      bestServiceStreak: 20,
      staffRoster: [
        ...base.staffRoster,
        {
          id: 's-charles',
          name: 'Maître D’ Charles',
          role: 'waiter' as const,
          rank: 4 as const,
          avatar: '👑',
          appearanceSeed: 702,
          level: 10,
          xp: 0,
          energy: 100,
          stats: { speed: 80, technique: 70, hospitality: 92, stamina: 80 },
          trainCount: 0,
          traits: ['vip_charmer' as const, 'floor_captain_aura' as const],
          hireCostVnd: 4_500_000,
          cycleSalaryVnd: 580_000,
          assigned: true,
          station: { itemUid: 'init_reg_1', slotIndex: 2 },
          unpaid: false,
          busyOrderId: null,
        },
        {
          id: 's-lumiere',
          name: 'Michelin Chef Lumière',
          role: 'chef' as const,
          rank: 4 as const,
          avatar: '🌟',
          appearanceSeed: 703,
          level: 10,
          xp: 0,
          energy: 100,
          stats: { speed: 85, technique: 95, hospitality: 60, stamina: 80 },
          trainCount: 0,
          traits: ['fine_dining_touch' as const, 'head_chef_aura' as const],
          hireCostVnd: 4_500_000,
          cycleSalaryVnd: 580_000,
          assigned: true,
          station: { itemUid: 'init_stove_1', slotIndex: 1 },
          unpaid: false,
          busyOrderId: null,
        },
      ],
      tables: base.tables.map((t) =>
        t.index === 1
          ? {
              ...t,
              status: 'eating' as const,
              customerName: 'Food Critic',
              customerType: 'critic' as const,
              patiencePct: 40, // Would be 3★ normally, high technique/Rank 4 chef guarantees 4★+!
              eatRemainingSec: 0.5,
              activeOrderId: 'ord-eat-1',
            }
          : t,
      ),
      orders: [
        {
          id: 'ord-eat-1',
          tableId: 'table-1',
          tableIndex: 1,
          dishId: 'pho_bo',
          dishName: 'Phở Bò',
          priceVnd: 100_000,
          status: 'eating' as const,
          cookProgressSec: 5,
          cookDurationSec: 5,
          serveProgressSec: 2,
          chefId: 's-lumiere',
          waiterId: null,
        },
      ],
    };
    const eatDone = stepRestaurantSimulation(cappedEatState, 1, 0);
    expect(eatDone.nextBalanceVnd).toBeLessThanOrEqual(Math.round(100_000 * (1 + MAX_TIP_RATE)));
    expect(eatDone.state.reviews?.[0]?.stars).toBeGreaterThanOrEqual(4);
    expect(eatDone.state.serviceStreak).toBe(21);
    expect(eatDone.state.bestServiceStreak).toBe(21);

    // 5. Critic walkout resets streak to 0 and applies -0.2 rating penalty
    const walkoutSeed = {
      ...base,
      spawnCooldownSec: 50,
      serviceStreak: 6,
      bestServiceStreak: 6,
      rating: 4.5,
      tables: base.tables.map((t) =>
        t.index === 1
          ? {
              ...t,
              status: 'waiting_order' as const,
              customerName: 'Food Critic',
              customerType: 'critic' as const,
              patiencePct: 0.2,
              activeOrderId: 'ord-walk-crit',
            }
          : t,
      ),
      orders: [
        {
          id: 'ord-walk-crit',
          tableId: 'table-1',
          tableIndex: 1,
          dishId: 'pho_bo',
          dishName: 'Phở Bò',
          priceVnd: 95_000,
          status: 'queued' as const,
          cookProgressSec: 0,
          cookDurationSec: 5,
          serveProgressSec: 0,
          chefId: null,
          waiterId: null,
        },
      ],
    };
    const walked = stepRestaurantSimulation(walkoutSeed, 1, 0);
    expect(walked.state.serviceStreak).toBe(0);
    expect(walked.state.bestServiceStreak).toBe(6);
    expect(walked.state.rating).toBe(4.3);

    // 6. Pure + Worker D1 actions: set_daily_special, prioritize_order, assist_table (1x cap)
    const priSeed = {
      ...base,
      tables: base.tables.map((t) =>
        t.index === 1
          ? { ...t, status: 'waiting_order' as const, customerName: 'Anh Khoa', patiencePct: 50, activeOrderId: 'ord-p1' }
          : t,
      ),
      orders: [
        {
          id: 'ord-p1',
          tableId: 'table-1',
          tableIndex: 1,
          dishId: 'pho_bo',
          dishName: 'Phở Bò',
          priceVnd: 95_000,
          status: 'queued' as const,
          cookProgressSec: 0,
          cookDurationSec: 5,
          serveProgressSec: 0,
          chefId: null,
          waiterId: null,
        },
      ],
    };
    const pri1 = prioritizeRestaurantOrder(priSeed, 1);
    expect(pri1.ok).toBe(true);
    expect(pri1.state.orders[0].priority).toBe(true);
    const ast1 = assistRestaurantTable(pri1.state, 1);
    expect(ast1.ok).toBe(true);
    expect(ast1.mode).toBe('greet');
    expect(ast1.state.tables[0].patiencePct).toBe(68);
    const astTwice = assistRestaurantTable(ast1.state, 1);
    expect(astTwice.ok).toBe(false);

    const env = createMockEnv();
    const specialAct = await executeRestaurantAction(
      env.DB,
      'owner-gameplay',
      'chef_gp',
      'Chef GP',
      { type: 'set_daily_special', dishId: 'pho_bo' },
    );
    expect(specialAct.ok).toBe(true);
    expect(specialAct.state.restaurant?.dailySpecialDishId).toBe('pho_bo');
  });

  it('ranks Infinite Battle Tower climbers in /api/pokemon/tower-leaderboard and /api/leaderboard', async () => {
    const env = createMockEnv();

    // Seed three trainers via D1 pokemon_trainers table with distinct Battle Tower records
    const insertSql =
      'INSERT INTO pokemon_trainers (owner_id, username, display_name, state_json, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)';
    await env.DB.prepare(insertSql)
      .bind(
        'climber-low',
        'ash_k',
        'Ash Ketchum',
        JSON.stringify({
          starterChosen: true,
          battleTowerBest: 12,
          battleTowerStreak: 3,
          battlePoints: 80,
          pvpElo: 1120,
          activePartyIndex: 0,
          party: [{ dexId: 25, name: 'pikachu', level: 55 }],
          towerLootLogs: [
            {
              floor: 10,
              bp: 50,
              yen: 25_000,
              exp: 15_000,
              items: [
                { key: 'bottle-cap', name: 'Bottle Cap', qty: 1 },
                { key: 'rare-candy', name: 'Rare Candy', qty: 2 },
              ],
              atMs: 1_700_000_200_000,
            },
          ],
        }),
        '2026-12-02T01:00:00Z',
      )
      .run();
    await env.DB.prepare(insertSql)
      .bind(
        'climber-top',
        'red_champ',
        'Champion Red',
        JSON.stringify({
          starterChosen: true,
          battleTowerBest: 48,
          battleTowerStreak: 48,
          battlePoints: 950,
          pvpElo: 1840,
          activePartyIndex: 0,
          party: [{ dexId: 6, name: 'charizard', level: 180 }],
          towerLootLogs: [
            {
              floor: 25,
              bp: 80,
              yen: 62_500,
              exp: 37_500,
              items: [
                { key: 'rare-candy', name: 'Rare Candy', qty: 3 },
                { key: 'gold-bottle-cap', name: 'Gold Bottle Cap', qty: 1 },
                { key: 'master-ball', name: 'Master Ball', qty: 1 },
              ],
              atMs: 1_700_000_100_000,
            },
          ],
        }),
        '2026-12-02T01:05:00Z',
      )
      .run();
    await env.DB.prepare(insertSql)
      .bind(
        'climber-zero',
        'rookie',
        'Rookie Trainer',
        JSON.stringify({
          starterChosen: true,
          battleTowerBest: 0,
          battleTowerStreak: 0,
          battlePoints: 0,
          party: [{ dexId: 1, name: 'bulbasaur', level: 5 }],
        }),
        '2026-12-02T01:10:00Z',
      )
      .run();

    const towerLbRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/tower-leaderboard?guestId=climber-low'),
      env,
    );
    expect(towerLbRes.status).toBe(200);
    const towerLb = (await towerLbRes.json()) as {
      entries: Array<{
        rank: number;
        ownerId: string;
        bestFloor: number;
        leadName: string;
        recentLootLogs?: Array<{ floor: number; items: Array<{ key: string; qty: number }> }>;
        topLootSummary?: Array<{ key: string; qty: number }>;
      }>;
      totalClimbers: number;
      yourRank: number | null;
      yourBestFloor: number;
      globalRecentDrops?: Array<{ ownerId: string; floor: number }>;
    };
    expect(towerLb.totalClimbers).toBe(2);
    expect(towerLb.entries.map((e) => [e.rank, e.ownerId, e.bestFloor])).toEqual([
      [1, 'climber-top', 48],
      [2, 'climber-low', 12],
    ]);
    expect(towerLb.entries[0].leadName).toBe('charizard');
    expect(towerLb.entries[0].recentLootLogs?.[0]?.floor).toBe(25);
    expect(towerLb.entries[0].topLootSummary?.[0]?.key).toBe('gold-bottle-cap');
    expect(towerLb.entries[1].recentLootLogs?.[0]?.floor).toBe(10);
    expect(towerLb.globalRecentDrops?.map((d) => [d.ownerId, d.floor])).toEqual([
      ['climber-low', 10],
      ['climber-top', 25],
    ]);
    expect(towerLb.yourRank).toBe(2);
    expect(towerLb.yourBestFloor).toBe(12);

    const globalLbRes = await handleRequest(new Request('https://averoverse.workers.dev/api/leaderboard'), env);
    expect(globalLbRes.status).toBe(200);
    const globalLb = (await globalLbRes.json()) as {
      pokemonTower?: Array<{ rank: number; username: string; score: number }>;
    };
    expect(globalLb.pokemonTower?.map((e) => [e.rank, e.username, e.score])).toEqual([
      [1, 'red_champ', 48],
      [2, 'ash_k', 12],
    ]);

    // Public Trainer Profile endpoint safely returns career stats, party preview & MVP Ace
    const profileRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/profile/red_champ'),
      env,
    );
    expect(profileRes.status).toBe(200);
    const profileJson = (await profileRes.json()) as {
      profile: {
        username: string;
        pvpElo: number;
        battleTowerBest: number;
        partyPreview: Array<{ name: string }>;
        mvpPokemon: { name: string } | null;
      };
    };
    expect(profileJson.profile.username).toBe('red_champ');
    expect(profileJson.profile.pvpElo).toBe(1840);
    expect(profileJson.profile.battleTowerBest).toBe(48);
    expect(profileJson.profile.partyPreview[0]?.name).toBe('charizard');
    expect(profileJson.profile.mvpPokemon?.name).toBe('charizard');

    const missingProfileRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/profile/nobody_xyz'),
      env,
    );
    expect(missingProfileRes.status).toBe(404);

    // Online PvP Ranked Leaderboard & Global Leaderboard pokemonPvp tab
    const pvpLbRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/pvp-leaderboard?guestId=climber-top'),
      env,
    );
    expect(pvpLbRes.status).toBe(200);
    const pvpLb = (await pvpLbRes.json()) as {
      seasonKey: string;
      entries: Array<{ username: string; pvpElo: number; tier: string }>;
      yourRank: number | null;
      yourElo: number;
    };
    expect(pvpLb.seasonKey).toMatch(/^\d{4}-\d{2}$/);
    expect(pvpLb.entries[0]?.username).toBe('red_champ');
    expect(pvpLb.entries[0]?.pvpElo).toBe(1840);
    expect(pvpLb.yourRank).toBe(1);

    const globalLb2 = (await (await handleRequest(new Request('https://averoverse.workers.dev/api/leaderboard'), env)).json()) as {
      pokemonPvp?: Array<{ username: string; score: number }>;
    };
    expect(globalLb2.pokemonPvp?.[0]?.username).toBe('red_champ');
    expect(globalLb2.pokemonPvp?.[0]?.score).toBe(1840);

    // Offline Mirror opponents listing excludes caller and exposes valid squads
    const mirrorListRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/mirror-opponents?guestId=climber-zero'),
      env,
    );
    expect(mirrorListRes.status).toBe(200);
    const mirrorJson = (await mirrorListRes.json()) as {
      opponents: Array<{ ownerId: string; leadName: string }>;
    };
    expect(mirrorJson.opponents.some((o) => o.ownerId === 'climber-zero')).toBe(false);
    expect(mirrorJson.opponents.some((o) => o.ownerId === 'climber-top')).toBe(true);

    // Self-challenge blocked
    const selfMirrorRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'climber-zero',
          action: { type: 'start_mirror_pvp', targetOwnerId: 'climber-zero' },
        }),
      }),
      env,
    );
    expect(selfMirrorRes.status).toBe(400);

    // Server-authoritative Mirror battle creation loads target party from D1 & keeps ELO unchanged
    const startMirrorRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'climber-zero',
          action: { type: 'start_mirror_pvp', targetOwnerId: 'climber-top' },
        }),
      }),
      env,
    );
    expect(startMirrorRes.status).toBe(200);
    const mirrorStarted = (await startMirrorRes.json()) as {
      ok: boolean;
      state: { pvpElo?: number; activeEncounter: { isMirrorPvp?: boolean; name: string } | null };
    };
    expect(mirrorStarted.ok).toBe(true);
    expect(mirrorStarted.state.activeEncounter?.isMirrorPvp).toBe(true);
    expect(mirrorStarted.state.activeEncounter?.name).toBe('charizard');
    expect(mirrorStarted.state.pvpElo).toBe(1000);

    // Cooperative World Raid Boss: GET overview, attack with tickets, kill boss, & claim Clone Lv.70 reward
    const raidGetRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/raid?guestId=climber-top'),
      env,
    );
    expect(raidGetRes.status).toBe(200);
    const raidInit = (await raidGetRes.json()) as {
      activeRaid: { raidId: string; currentHp: number; maxHp: number; status: string };
      dailyTicketsUsed: number;
      dailyTicketsMax: number;
    };
    expect(raidInit.activeRaid.status).toBe('active');
    expect(raidInit.activeRaid.currentHp).toBe(raidInit.activeRaid.maxHp);
    expect(raidInit.dailyTicketsMax).toBe(5);

    const strikeRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/raid/attack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestId: 'climber-top' }),
      }),
      env,
    );
    expect(strikeRes.status).toBe(200);
    const strikeJson = (await strikeRes.json()) as {
      ok: boolean;
      damageDealt: number;
      overview: {
        activeRaid: { raidId: string; currentHp: number; maxHp: number };
        leaderboard: Array<{ rank: number; ownerId: string; totalDamage: number }>;
        dailyTicketsUsed: number;
      };
      trainer: { yen: number; careerStats?: { totalRaidDamage?: number; totalRaidsJoined?: number } };
    };
    expect(strikeJson.ok).toBe(true);
    expect(strikeJson.damageDealt).toBeGreaterThan(0);
    expect(strikeJson.overview.activeRaid.currentHp).toBeLessThan(raidInit.activeRaid.maxHp);
    expect(strikeJson.overview.leaderboard[0]?.ownerId).toBe('climber-top');
    expect(strikeJson.overview.dailyTicketsUsed).toBe(1);
    expect(strikeJson.trainer.careerStats?.totalRaidDamage).toBe(strikeJson.damageDealt);

    // Finish active raid cleanly via atomic D1 update & claim Top 1 MVP reward (+Clone Lv.70 & double-claim block)
    const activeRaidId = strikeJson.overview.activeRaid.raidId;
    await env.DB.prepare('UPDATE pokemon_world_raids SET current_hp = MAX(0, current_hp - ?1), status = ?2 WHERE raid_id = ?3 AND status = ?4')
      .bind(999_999_999, 'defeated', activeRaidId, 'active')
      .run();

    const claimRaidRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/raid/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestId: 'climber-top', raidId: activeRaidId }),
      }),
      env,
    );
    expect(claimRaidRes.status).toBe(200);
    const claimJson = (await claimRaidRes.json()) as {
      ok: boolean;
      trainer: {
        bag: { masterBall: number; items?: Record<string, number> };
        party: Array<{ dexId: number; level: number }>;
        box: Array<{ dexId: number; level: number }>;
      };
    };
    expect(claimJson.ok).toBe(true);
    expect(claimJson.trainer.bag.items?.['gold-bottle-cap']).toBeGreaterThanOrEqual(1);
    expect(claimJson.trainer.bag.masterBall).toBeGreaterThanOrEqual(1);
    expect(
      [...claimJson.trainer.party, ...claimJson.trainer.box].some((m) => m.level === 70),
    ).toBe(true);

    const dupRaidClaimRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/raid/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestId: 'climber-top', raidId: activeRaidId }),
      }),
      env,
    );
    expect(dupRaidClaimRes.status).toBe(400);
  });

  it('enforces auth, Favorite lock, 5% fee, cooldown preservation, atomic CAS buy, and Wonder Trade matching', async () => {
    const env = createMockEnv();
    const secret = env.SESSION_SECRET!;

    const alice = {
      id: 'user-alice-trade',
      username: 'alice_trade',
      email: 'alice.trade@example.com',
      displayName: 'Alice Trade',
      createdAt: '2026-12-02T02:00:00Z',
    };
    const bob = {
      id: 'user-bob-trade',
      username: 'bob_trade',
      email: 'bob.trade@example.com',
      displayName: 'Bob Trade',
      createdAt: '2026-12-02T02:00:00Z',
    };
    const carol = {
      id: 'user-carol-trade',
      username: 'carol_trade',
      email: 'carol.trade@example.com',
      displayName: 'Carol Trade',
      createdAt: '2026-12-02T02:00:00Z',
    };
    const aliceToken = await signSessionToken(alice, secret);
    const bobToken = await signSessionToken(bob, secret);
    const carolToken = await signSessionToken(carol, secret);

    // 1. Guests must be rejected with HTTP 401 across all P2P Market & Wonder Trade endpoints
    for (const [path, body] of [
      ['/api/pokemon/trade/list', { guestId: 'guest-trade', boxIndex: 0, priceYen: 5_000 }],
      ['/api/pokemon/trade/buy', { guestId: 'guest-trade', listingId: 'missing-id' }],
      ['/api/pokemon/trade/cancel', { guestId: 'guest-trade', listingId: 'missing-id' }],
      ['/api/pokemon/trade/wonder', { guestId: 'guest-trade', boxIndex: 0 }],
    ] as const) {
      const guestRes = await handleRequest(
        new Request(`https://averoverse.workers.dev${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        env,
      );
      expect(guestRes.status).toBe(401);
    }

    // 2. Seed authenticated Alice (seller) and Bob (buyer) & Carol (concurrent buyer) in D1
    const baseIvs = { hp: 20, atk: 20, def: 20, spa: 20, spd: 20, spe: 20 };
    const zeroEvs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    const insertSql =
      'INSERT INTO pokemon_trainers (owner_id, username, display_name, state_json, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)';

    const lockedCharmander = {
      uid: 'alice-fav-charmander',
      dexId: 4,
      name: 'charmander',
      types: ['fire'],
      rarity: 'common',
      nature: 'Adamant',
      ivs: baseIvs,
      evs: zeroEvs,
      isShiny: false,
      isFavorite: true,
      level: 20,
      exp: 0,
      nextLevelExp: 200,
      hp: 60,
      maxHp: 60,
      atk: 45,
      def: 40,
      spa: 45,
      spd: 40,
      spe: 50,
      baseStats: { hp: 39, atk: 52, def: 43, spa: 60, spd: 50, spe: 65 },
      moves: [{ name: 'ember', type: 'fire', category: 'special', power: 40, accuracy: 100, pp: 25, maxPp: 25 }],
    };
    const cooldownEndMs = 1_900_000_000_000;
    const shinyGengar = {
      uid: 'alice-shiny-gengar',
      dexId: 94,
      name: 'gengar',
      types: ['ghost', 'poison'],
      rarity: 'rare',
      nature: 'Timid',
      ivs: { hp: 31, atk: 12, def: 25, spa: 31, spd: 28, spe: 31 },
      evs: zeroEvs,
      isShiny: true,
      isFavorite: false,
      breedCooldownUntilMs: cooldownEndMs,
      level: 45,
      exp: 0,
      nextLevelExp: 500,
      hp: 130,
      maxHp: 130,
      atk: 75,
      def: 70,
      spa: 145,
      spd: 90,
      spe: 135,
      baseStats: { hp: 60, atk: 65, def: 60, spa: 130, spd: 75, spe: 110 },
      moves: [{ name: 'shadow-ball', type: 'ghost', category: 'special', power: 80, accuracy: 100, pp: 15, maxPp: 15 }],
    };
    const wonderPikachu = {
      uid: 'alice-wonder-pikachu',
      dexId: 25,
      name: 'pikachu',
      types: ['electric'],
      rarity: 'uncommon',
      nature: 'Jolly',
      ivs: baseIvs,
      evs: zeroEvs,
      isShiny: false,
      isFavorite: false,
      level: 22,
      exp: 0,
      nextLevelExp: 220,
      hp: 58,
      maxHp: 58,
      atk: 55,
      def: 42,
      spa: 48,
      spd: 46,
      spe: 80,
      baseStats: { hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90 },
      moves: [{ name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 }],
    };

    const bobEeveeCooldownMs = 1_850_000_000_000;
    const bobBoxEevee = {
      uid: 'bob-box-eevee',
      dexId: 133,
      name: 'eevee',
      types: ['normal'],
      rarity: 'uncommon',
      nature: 'Modest',
      ivs: baseIvs,
      evs: zeroEvs,
      isShiny: false,
      isFavorite: false,
      breedCooldownUntilMs: bobEeveeCooldownMs,
      level: 18,
      exp: 0,
      nextLevelExp: 180,
      hp: 55,
      maxHp: 55,
      atk: 40,
      def: 42,
      spa: 44,
      spd: 52,
      spe: 45,
      baseStats: { hp: 55, atk: 55, def: 50, spa: 45, spd: 65, spe: 55 },
      moves: [{ name: 'quick-attack', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 30, maxPp: 30 }],
    };

    await env.DB.prepare(insertSql)
      .bind(
        alice.id,
        alice.username,
        alice.displayName,
        JSON.stringify({
          starterChosen: true,
          yen: 10_000,
          caughtDexIds: [1, 4, 25, 94],
          party: [{ dexId: 1, name: 'bulbasaur', level: 15 }],
          box: [lockedCharmander, shinyGengar, wonderPikachu],
        }),
        '2026-12-02T02:01:00Z',
      )
      .run();

    await env.DB.prepare(insertSql)
      .bind(
        bob.id,
        bob.username,
        bob.displayName,
        JSON.stringify({
          starterChosen: true,
          yen: 100_000,
          caughtDexIds: [7, 133],
          party: [{ dexId: 7, name: 'squirtle', level: 15 }],
          box: [bobBoxEevee],
        }),
        '2026-12-02T02:01:00Z',
      )
      .run();

    await env.DB.prepare(insertSql)
      .bind(
        carol.id,
        carol.username,
        carol.displayName,
        JSON.stringify({
          starterChosen: true,
          yen: 50_000,
          caughtDexIds: [1],
          party: [{ dexId: 1, name: 'bulbasaur', level: 10 }],
          box: [],
        }),
        '2026-12-02T02:01:00Z',
      )
      .run();

    // 3. Favorite 🔒 Pokémon cannot be listed on P2P Market or sent to Wonder Trade
    const favListRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ boxIndex: 0, priceYen: 20_000 }),
      }),
      env,
    );
    expect(favListRes.status).toBe(400);

    const favWonderRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/wonder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ boxIndex: 0 }),
      }),
      env,
    );
    expect(favWonderRes.status).toBe(400);

    // 4. Alice lists shiny Gengar (boxIndex: 1) -> self-buy blocked -> cancel restores to Box
    const listRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ boxIndex: 1, priceYen: 20_000 }),
      }),
      env,
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      ok: boolean;
      trainer: { box: Array<{ uid: string }> };
      listings: Array<{
        id: string;
        dexId: number;
        isShiny: boolean;
        priceYen: number;
        pokemon: { uid: string; breedCooldownUntilMs?: number };
      }>;
    };
    expect(listJson.ok).toBe(true);
    expect(listJson.trainer.box.map((m) => m.uid)).toEqual(['alice-fav-charmander', 'alice-wonder-pikachu']);
    expect(listJson.listings).toHaveLength(1);
    const firstListingId = listJson.listings[0]!.id;
    expect(listJson.listings[0]!.dexId).toBe(94);
    expect(listJson.listings[0]!.isShiny).toBe(true);
    expect(listJson.listings[0]!.pokemon.breedCooldownUntilMs).toBe(cooldownEndMs);

    const selfBuyRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ listingId: firstListingId }),
      }),
      env,
    );
    expect(selfBuyRes.status).toBe(400);

    const cancelRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ listingId: firstListingId }),
      }),
      env,
    );
    expect(cancelRes.status).toBe(200);
    const cancelJson = (await cancelRes.json()) as {
      ok: boolean;
      trainer: { box: Array<{ uid: string; breedCooldownUntilMs?: number }> };
      listings: unknown[];
    };
    expect(cancelJson.ok).toBe(true);
    expect(cancelJson.listings).toHaveLength(0);
    const restoredGengar = cancelJson.trainer.box.find((m) => m.uid === 'alice-shiny-gengar');
    expect(restoredGengar?.breedCooldownUntilMs).toBe(cooldownEndMs);

    // 5. Alice re-lists Gengar (now at boxIndex: 2), Bob buys -> 5% fee & cooldown preserved; Carol concurrent buy -> 409
    const relistRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ boxIndex: 2, priceYen: 20_000 }),
      }),
      env,
    );
    expect(relistRes.status).toBe(200);
    const relistJson = (await relistRes.json()) as { listings: Array<{ id: string }> };
    const saleListingId = relistJson.listings[0]!.id;

    const getListingsRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/listings'),
      env,
    );
    expect(getListingsRes.status).toBe(200);
    const publicListings = (await getListingsRes.json()) as { listings: Array<{ id: string }> };
    expect(publicListings.listings.map((l) => l.id)).toEqual([saleListingId]);

    const buyRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bobToken}` },
        body: JSON.stringify({ listingId: saleListingId }),
      }),
      env,
    );
    expect(buyRes.status).toBe(200);
    const buyJson = (await buyRes.json()) as {
      ok: boolean;
      trainer: {
        yen: number;
        caughtDexIds: number[];
        box: Array<{ uid: string; dexId: number; isFavorite?: boolean; breedCooldownUntilMs?: number }>;
      };
      listings: unknown[];
    };
    expect(buyJson.ok).toBe(true);
    expect(buyJson.listings).toHaveLength(0);
    expect(buyJson.trainer.yen).toBe(80_000);
    expect(buyJson.trainer.caughtDexIds).toContain(94);
    const deliveredGengar = buyJson.trainer.box.find((m) => m.uid === 'alice-shiny-gengar');
    expect(deliveredGengar?.isFavorite).toBe(false);
    expect(deliveredGengar?.breedCooldownUntilMs).toBe(cooldownEndMs);

    // Check seller credited 95% (20,000 - 1,000 fee = 19,000 => 10,000 + 19,000 = 29,000)
    const aliceStateRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/state', {
        headers: { Authorization: `Bearer ${aliceToken}` },
      }),
      env,
    );
    expect(aliceStateRes.status).toBe(200);
    const aliceAfterSale = (await aliceStateRes.json()) as { state: { yen: number } };
    expect(aliceAfterSale.state.yen).toBe(29_000);

    // Duplicate/concurrent buy attempt by Carol gets HTTP 409 and preserves Carol's Yen
    const raceBuyRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${carolToken}` },
        body: JSON.stringify({ listingId: saleListingId }),
      }),
      env,
    );
    expect(raceBuyRes.status).toBe(409);

    // 6. Wonder Trade: Bob swaps first (NPC Wonder Relay fallback & enqueues bob-box-eevee), Alice matches Bob's queued Eevee!
    const bobWonderRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/wonder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bobToken}` },
        body: JSON.stringify({ boxIndex: 0 }),
      }),
      env,
    );
    expect(bobWonderRes.status).toBe(200);
    const bobWonderJson = (await bobWonderRes.json()) as {
      ok: boolean;
      partnerName: string | null;
      receivedPokemon: { dexId: number; uid: string } | null;
    };
    expect(bobWonderJson.ok).toBe(true);
    expect(bobWonderJson.partnerName).toBe('Professor Oak Wonder Relay');
    expect(bobWonderJson.receivedPokemon?.dexId).toBeGreaterThan(0);

    const aliceWonderRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/pokemon/trade/wonder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ boxIndex: 1 }),
      }),
      env,
    );
    expect(aliceWonderRes.status).toBe(200);
    const aliceWonderJson = (await aliceWonderRes.json()) as {
      ok: boolean;
      partnerName: string | null;
      receivedPokemon: { uid: string; dexId: number; breedCooldownUntilMs?: number } | null;
      trainer: { box: Array<{ uid: string }> };
    };
    expect(aliceWonderJson.ok).toBe(true);
    expect(aliceWonderJson.partnerName).toBe('Bob Trade');
    expect(aliceWonderJson.receivedPokemon?.uid).toBe('bob-box-eevee');
    expect(aliceWonderJson.receivedPokemon?.dexId).toBe(133);
    expect(aliceWonderJson.receivedPokemon?.breedCooldownUntilMs).toBe(bobEeveeCooldownMs);
    expect(aliceWonderJson.trainer.box.some((m) => m.uid === 'bob-box-eevee')).toBe(true);
  });
});

describe('ASCII Bida Module (Solution Explorer & BidaRoomDO Collab)', () => {
  it('exposes the Bida folder with BidaPool.tsx and BidaLibre.tsx in GET /api/solution and routes /api/bida/room', async () => {
    const store = new Map<string, unknown>();
    const doState = {
      storage: {
        async get<T>(key: string) {
          return store.get(key) as T | undefined;
        },
        async put(key: string, value: unknown) {
          store.set(key, value);
        },
      },
      getWebSockets: () => [] as WebSocket[],
      acceptWebSocket: () => {},
    } as unknown as DurableObjectState;
    const roomDo = new BidaRoomDO(doState);

    const baseEnv = createMockEnv();
    const env: Env = {
      ...baseEnv,
      BIDA_ROOMS: {
        idFromName: (name: string) => name as unknown as DurableObjectId,
        get: () => ({ fetch: (req: Request) => roomDo.fetch(req) }) as unknown as DurableObjectStub,
      } as unknown as DurableObjectNamespace,
    };

    const solRes = await handleRequest(new Request('https://example.workers.dev/api/solution'), env);
    expect(solRes.status).toBe(200);
    const solJson = (await solRes.json()) as SolutionResponse;
    const bidaFolder = findNode(solJson.root, (n) => n.id === 'folder-bida' && n.kind === 'folder');
    expect(bidaFolder).not.toBeNull();
    expect(bidaFolder?.name).toBe('Bida');
    expect(bidaFolder?.children?.map((c) => c.id)).toContain('file-page-bida-pool');
    expect(bidaFolder?.children?.map((c) => c.id)).toContain('file-page-bida-libre');

    const roomRes = await handleRequest(
      new Request('https://example.workers.dev/api/bida/room?room=TEAM01&mode=libre&collab=coop'),
      env,
    );
    expect(roomRes.status).toBe(200);
    const roomData = (await roomRes.json()) as { room: BidaRoomSnapshot };
    expect(roomData.room.roomId).toBe('TEAM01');
    expect(roomData.room.match.mode).toBe('libre');
    expect(roomData.room.match.collabMode).toBe('coop');
    expect(roomData.room.match.balls).toHaveLength(3);
  });

  it('synchronizes Co-op aim previews, clamps remote P1 server-side, and enforces PvP seat turns', async () => {
    const createMockSocket = (attachment: unknown) => {
      const sent: BidaServerEvent[] = [];
      let att = attachment;
      return {
        sent,
        send(raw: string) {
          sent.push(JSON.parse(raw) as BidaServerEvent);
        },
        serializeAttachment(next: unknown) {
          att = next;
        },
        deserializeAttachment() {
          return att;
        },
      };
    };

    const aliceWs = createMockSocket({
      clientId: 'c-alice',
      ownerId: 'u-alice',
      username: 'alice',
      displayName: 'Alice',
      isAuthenticated: true,
      role: 'coop',
    });
    const bobWs = createMockSocket({
      clientId: 'c-bob',
      ownerId: 'u-bob',
      username: 'bob',
      displayName: 'Bob',
      isAuthenticated: true,
      role: 'coop',
    });
    const store = new Map<string, unknown>();
    const doState = {
      storage: {
        async get<T>(key: string) {
          return store.get(key) as T | undefined;
        },
        async put(key: string, value: unknown) {
          store.set(key, value);
        },
      },
      getWebSockets: () => [aliceWs, bobWs] as unknown as WebSocket[],
      acceptWebSocket: () => {},
    } as unknown as DurableObjectState;
    const roomDo = new BidaRoomDO(doState);

    await roomDo.fetch(new Request('https://example.workers.dev/snapshot?room=COOP99&mode=pool&collab=coop'));

    await roomDo.webSocketMessage(
      aliceWs as unknown as WebSocket,
      JSON.stringify({
        type: 'bida_aim_preview',
        aim: { p1: { x: 54, y: 50 }, p2: { x: 30, y: 50 }, power: 60, charging: true },
      }),
    );
    expect(aliceWs.sent).toHaveLength(0);
    expect(bobWs.sent.at(-1)?.type).toBe('bida_aim_broadcast');

    await roomDo.webSocketMessage(
      bobWs as unknown as WebSocket,
      JSON.stringify({
        type: 'bida_shoot',
        shot: { cueBallId: 0, p1: { x: 180, y: 50 }, p2: { x: 30, y: 50 }, power: 85 },
      }),
    );
    const bobResult = bobWs.sent.at(-1);
    expect(bobResult?.type).toBe('bida_shot_result');
    if (bobResult?.type === 'bida_shot_result') {
      expect(bobResult.shot.p1.x).toBeLessThanOrEqual(66.5);
      expect(bobResult.frames.length).toBeGreaterThan(2);
      expect(bobResult.room.match.shotCount).toBe(1);
    }

    await roomDo.webSocketMessage(
      aliceWs as unknown as WebSocket,
      JSON.stringify({ type: 'bida_reset', mode: 'libre', collabMode: 'pvp', libreTargetScore: 15 }),
    );
    await roomDo.webSocketMessage(
      aliceWs as unknown as WebSocket,
      JSON.stringify({ type: 'bida_join_seat', seat: 1 }),
    );
    await roomDo.webSocketMessage(
      bobWs as unknown as WebSocket,
      JSON.stringify({ type: 'bida_join_seat', seat: 2 }),
    );

    bobWs.sent.length = 0;
    await roomDo.webSocketMessage(
      bobWs as unknown as WebSocket,
      JSON.stringify({
        type: 'bida_shoot',
        shot: { cueBallId: 0, p1: { x: 54, y: 50 }, p2: { x: 30, y: 50 }, power: 50 },
      }),
    );
    expect(bobWs.sent.at(-1)).toEqual({ type: 'bida_error', error: 'Not your turn to strike.' });
  });

  it('catches up 20 full 720s Bistro cycles safely under Worker CPU budget using cached spatial context', () => {
    let rest = createInitialRestaurantState();
    let bal = 5_000_000;
    const t0 = Date.now();
    for (let c = 1; c <= 20; c += 1) {
      const simRes = simulateRestaurantDuration(rest, 720, bal, false);
      const settled = settleRestaurantCycle(simRes.state, simRes.nextBalanceVnd, c);
      rest = settled.state;
      bal = settled.nextBalanceVnd;
    }
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(1000);
    expect(rest.totalServed).toBeGreaterThan(0);

    const closed = { ...createInitialRestaurantState(), operatingStatus: 'CLOSED' as const };
    const closedCatchup = simulateRestaurantDuration(closed, 720, 1_000_000, false);
    expect(closedCatchup.nextBalanceVnd).toBe(1_000_000);
    expect(closedCatchup.state.totalServed).toBe(0);
  });

  it('slims GameSessionDO alarm ticks by omitting unchanged market payloads between refreshes', async () => {
    const env = createMockEnv();
    const sentFrames: string[] = [];
    const ownerMeta = {
      ownerId: 'alarm-opt-player',
      username: 'alarm-opt-player',
      displayName: 'Alarm Opt',
      actor: 'alarm-opt-player',
      isAuthenticated: false,
    };
    const mockWs = {
      send: (msg: string) => sentFrames.push(msg),
      deserializeAttachment: () => ownerMeta,
      close: () => {},
    } as unknown as WebSocket;
    let storedAlarm: number | null = null;
    const storageMap = new Map<string, unknown>([['ownerMeta', ownerMeta]]);
    const mockDoState = {
      getWebSockets: () => [mockWs],
      acceptWebSocket: () => {},
      storage: {
        get: async <T>(k: string) => storageMap.get(k) as T | undefined,
        put: async (k: string, v: unknown) => {
          storageMap.set(k, v);
        },
        getAlarm: async () => storedAlarm,
        setAlarm: async (ts: number) => {
          storedAlarm = ts;
        },
      },
    } as unknown as DurableObjectState;

    const doInstance = new GameSessionDO(mockDoState, { DB: env.DB });
    await doInstance.alarm();
    await doInstance.alarm();

    const frame0 = JSON.parse(sentFrames[0]) as { type: string; market?: unknown; world: { cycle: number } };
    const frame1 = JSON.parse(sentFrames[1]) as { type: string; market?: unknown; world: { cycle: number } };
    expect(frame0.type).toBe('state_sync');
    expect(frame0.market).toBeDefined();
    expect(frame1.type).toBe('state_sync');
    expect(frame1.market).toBeUndefined();
    expect(storedAlarm).not.toBeNull();
  });

  it('serves lightweight WS restaurant actions from GameSessionDO hot RAM with zero D1 writes until close/flush', async () => {
    const env = createMockEnv();
    const sentFrames: string[] = [];
    const ownerMeta = {
      ownerId: 'hot-do-player',
      username: 'hot-do-player',
      displayName: 'Hot DO Player',
      actor: 'hot-do-player',
      isAuthenticated: false,
    };
    const mockWs = {
      send: (msg: string) => sentFrames.push(msg),
      deserializeAttachment: () => ownerMeta,
      close: () => {},
    } as unknown as WebSocket;
    let storedAlarm: number | null = null;
    const storageMap = new Map<string, unknown>([['ownerMeta', ownerMeta]]);
    const mockDoState = {
      getWebSockets: () => [mockWs],
      acceptWebSocket: () => {},
      storage: {
        get: async <T>(k: string) => storageMap.get(k) as T | undefined,
        put: async (k: string, v: unknown) => {
          storageMap.set(k, v);
        },
        getAlarm: async () => storedAlarm,
        setAlarm: async (ts: number) => {
          storedAlarm = ts;
        },
      },
    } as unknown as DurableObjectState;

    const doInstance = new GameSessionDO(mockDoState, { DB: env.DB });
    // Warm up hot session via first alarm
    await doInstance.alarm();
    sentFrames.length = 0;

    // Spy on DB.prepare queries after warm-up
    const preparedQueries: string[] = [];
    const origPrepare = env.DB.prepare.bind(env.DB);
    env.DB.prepare = ((query: string) => {
      preparedQueries.push(query);
      return origPrepare(query);
    }) as typeof env.DB.prepare;

    await doInstance.webSocketMessage(
      mockWs,
      JSON.stringify({
        type: 'restaurant_action',
        requestId: 'req-hot-1',
        action: { type: 'set_daily_special', dishId: 'pho_bo' },
      }),
    );

    expect(preparedQueries.filter((q) => q.includes('garden_states'))).toHaveLength(0);
    expect(preparedQueries.filter((q) => q.includes('market_'))).toHaveLength(0);

    const actionFrame = JSON.parse(sentFrames[0]) as { type: string; requestId?: string; ok?: boolean };
    const syncFrame = JSON.parse(sentFrames[1]) as {
      type: string;
      state?: { restaurant?: { dailySpecialDishId?: string | null } };
      market?: unknown;
    };
    expect(actionFrame.type).toBe('action_result');
    expect(actionFrame.requestId).toBe('req-hot-1');
    expect(actionFrame.ok).toBe(true);
    expect(syncFrame.type).toBe('state_sync');
    expect(syncFrame.state?.restaurant?.dailySpecialDishId).toBe('pho_bo');
    expect(syncFrame.market).toBeUndefined();

    // Closing socket flushes dirty hot RAM state down to D1
    await doInstance.webSocketClose(mockWs);
    expect(
      preparedQueries.some((q) => q.includes('INSERT INTO garden_states') && q.includes('ON CONFLICT(owner_id)')),
    ).toBe(true);
  });

  it('buys, validates, places, and resells individual 1x1 floor tiles and 1m wallpaper panels', () => {
    const rest = createInitialRestaurantState();
    const boughtTile = buyRestaurantAsset(rest, 500_000, 'terracotta_checker');
    expect(boughtTile.error).toBeUndefined();
    expect(boughtTile.nextBalanceVnd).toBe(488_000);
    expect(boughtTile.state.ownedAssets?.terracotta_checker).toBe(1);

    const boughtWall = buyRestaurantAsset(boughtTile.state, boughtTile.nextBalanceVnd, 'cedar_wainscot');
    expect(boughtWall.error).toBeUndefined();
    expect(boughtWall.nextBalanceVnd).toBe(473_000);
    expect(boughtWall.state.ownedAssets?.cedar_wainscot).toBe(1);

    // Reject saving more tiles than owned
    const cheatTileSave = saveRestaurantLayout(boughtWall.state, {
      ...boughtWall.state.layout!,
      floorTiles: { '5,5': 'terracotta_checker', '5,6': 'terracotta_checker' },
    });
    expect(cheatTileSave.valid).toBe(false);

    // Legitimately place 1 tile + 1 wallpaper panel
    const legitTileSave = saveRestaurantLayout(boughtWall.state, {
      ...boughtWall.state.layout!,
      floorTiles: { '5,5': 'terracotta_checker' },
      wallPanels: { 'back:2': 'cedar_wainscot' },
    });
    expect(legitTileSave.valid).toBe(true);
    expect(legitTileSave.state.layout?.floorTiles?.['5,5']).toBe('terracotta_checker');
    expect(legitTileSave.state.layout?.wallPanels?.['back:2']).toBe('cedar_wainscot');

    // Cannot sell while tile is placed on floor
    const blockedSell = sellRestaurantAsset(legitTileSave.state, boughtWall.nextBalanceVnd, 'terracotta_checker');
    expect(blockedSell.error).toBeTruthy();

    // Unplace tile (stored back to Kho), then resell for 65%
    const unplacedSave = saveRestaurantLayout(legitTileSave.state, {
      ...legitTileSave.state.layout!,
      floorTiles: {},
    });
    expect(unplacedSave.valid).toBe(true);
    const sold = sellRestaurantAsset(unplacedSave.state, boughtWall.nextBalanceVnd, 'terracotta_checker');
    expect(sold.error).toBeUndefined();
    expect(sold.nextBalanceVnd).toBe(boughtWall.nextBalanceVnd + Math.round(12_000 * 0.65));
  });

  it('computes Dish Mastery Lv.1-Lv.5 bonuses (+price and +tip) and reflects them in ROI dashboard', () => {
    const basePrice = RESTAURANT_DISHES.pho_bo.sellPriceVnd;
    const lv0 = getDishMasteryInfo('pho_bo', 0);
    expect(lv0.level).toBe(0);
    expect(lv0.priceBonusPct).toBe(0);
    expect(lv0.tipBonusPct).toBe(0);
    expect(lv0.effectiveSellPriceVnd).toBe(basePrice);
    expect(lv0.nextThreshold).toBe(10);
    expect(lv0.progressPct).toBe(0);

    const lv1 = getDishMasteryInfo('pho_bo', 10);
    expect(lv1.level).toBe(1);
    expect(lv1.priceBonusPct).toBe(4);
    expect(lv1.tipBonusPct).toBe(2);
    expect(lv1.effectiveSellPriceVnd).toBe(Math.round(basePrice * 1.04));
    expect(lv1.nextThreshold).toBe(30);

    const lv3 = getDishMasteryInfo('pho_bo', 80);
    expect(lv3.level).toBe(3);
    expect(lv3.priceBonusPct).toBe(12);
    expect(lv3.tipBonusPct).toBe(6);
    expect(lv3.nextThreshold).toBe(150);

    const lv5 = getDishMasteryInfo('pho_bo', 300);
    expect(lv5.level).toBe(5);
    expect(lv5.priceBonusPct).toBe(20);
    expect(lv5.tipBonusPct).toBe(10);
    expect(lv5.effectiveSellPriceVnd).toBe(Math.round(basePrice * 1.2));
    expect(lv5.nextThreshold).toBeNull();
    expect(lv5.progressPct).toBe(100);

    const rest = createInitialRestaurantState();
    rest.totalDishSales = { pho_bo: 300 };
    const roi = computeRestaurantRoiDashboard(rest);
    const phoRow = roi.dishes.find((d) => d.dishId === 'pho_bo');
    expect(phoRow?.masteryLevel).toBe(5);
    expect(phoRow?.masteryPriceBonusPct).toBe(20);
    expect(phoRow?.masteryTipBonusPct).toBe(10);
    expect(phoRow?.sellPriceVnd).toBe(Math.round(basePrice * 1.2));
  });

  it('computes per-table Functional Decor Aura bonuses with deduping, caps, and distance cutoff', () => {
    const baseLayout = createDefaultBistroLayout();
    const layoutWithAuras = {
      ...baseLayout,
      items: [
        ...baseLayout.items.filter((i) => !i.assetId.startsWith('table_')),
        { uid: 'tbl_near', assetId: 'table_bistro_wood', gx: 5, gz: 5, rotation: 0 as const },
        { uid: 'tbl_far', assetId: 'table_bistro_wood', gx: 12, gz: 9, rotation: 0 as const },
        // Two duplicate gramophones + one koi fountain near tbl_near -> calm should dedupe to 0.80 floor
        { uid: 'aura_g1', assetId: 'vintage_gramophone', gx: 6, gz: 5, rotation: 0 as const },
        { uid: 'aura_g2', assetId: 'vintage_gramophone', gx: 4, gz: 5, rotation: 0 as const },
        { uid: 'aura_koi', assetId: 'koi_fountain', gx: 5, gz: 6, rotation: 0 as const },
        // Two distinct lighting auras near tbl_near -> +10% tip cap
        { uid: 'aura_lamp', assetId: 'brass_floor_lamp', gx: 5, gz: 4, rotation: 0 as const },
        { uid: 'aura_lantern', assetId: 'izakaya_lantern_cluster', gx: 6, gz: 4, rotation: 0 as const },
      ],
    };

    const auras = computeTableDecorAuras(layoutWithAuras);
    // tbl_near is table #1, tbl_far is table #2
    expect(auras[1]).toBeDefined();
    expect(auras[1].patienceDecayMult).toBeCloseTo(0.8, 5);
    expect(auras[1].tipBonusPct).toBe(10);
    expect(auras[1].sourceIds).toEqual(
      expect.arrayContaining(['vintage_gramophone', 'koi_fountain', 'brass_floor_lamp', 'izakaya_lantern_cluster']),
    );
    expect(auras[1].sourceIds).toHaveLength(4);
    expect(auras[2]).toBeUndefined();
  });

  it('applies Decor Aura patience decay reduction and Dish Mastery + Aura tip boost in simulation', () => {
    const baseLayout = createDefaultBistroLayout();
    const cleanItems = baseLayout.items.filter(
      (i) => !i.assetId.startsWith('table_') && !i.assetId.startsWith('chair_'),
    );
    const nearTable = {
      uid: 'tbl_aura',
      assetId: 'table_bistro_wood',
      gx: 5,
      gz: 5,
      rotation: 0 as const,
      tableNumber: 1,
    };
    const nearChair = {
      uid: 'chr_aura',
      assetId: 'chair_bistro_wood',
      gx: 5,
      gz: 6,
      rotation: 180 as const, // facing -Z straight into tbl_aura (5,5)
    };

    const plainRest = createInitialRestaurantState();
    plainRest.operatingStatus = 'OPEN';
    plainRest.layout = { ...baseLayout, items: [...cleanItems, nearTable, nearChair] };
    plainRest.tables = [
      {
        id: 'table-1',
        index: 1,
        status: 'waiting_order',
        customerName: 'Khách A',
        customerType: 'regular',
        patiencePct: 100,
        eatRemainingSec: 0,
        activeOrderId: 'ord-1',
      },
    ];
    plainRest.orders = [
      {
        id: 'ord-1',
        tableId: 'table-1',
        tableIndex: 1,
        dishId: 'pho_bo',
        dishName: RESTAURANT_DISHES.pho_bo.name,
        priceVnd: RESTAURANT_DISHES.pho_bo.sellPriceVnd,
        status: 'queued',
        cookProgressSec: 0,
        cookDurationSec: 999,
        serveProgressSec: 0,
        chefId: null,
        waiterId: null,
      },
    ];

    const calmRest = {
      ...plainRest,
      layout: {
        ...baseLayout,
        items: [
          ...cleanItems,
          nearTable,
          nearChair,
          { uid: 'aura_g1', assetId: 'vintage_gramophone', gx: 6, gz: 5, rotation: 0 as const },
        ],
      },
    };

    const plainStep = stepRestaurantSimulation(plainRest, 2, 0, false, () => 0.5);
    const calmStep = stepRestaurantSimulation(calmRest, 2, 0, false, () => 0.5);
    expect(plainStep.state.tables[0].patiencePct).toBeLessThan(100);
    expect(calmStep.state.tables[0].patiencePct).toBeGreaterThan(plainStep.state.tables[0].patiencePct);

    // Eating completion: Mastery Lv.5 (+20% price, +10% tip) + Lighting Aura (+10% tip) earns more than baseline
    const eatingPlain = createInitialRestaurantState();
    eatingPlain.operatingStatus = 'OPEN';
    eatingPlain.layout = { ...baseLayout, items: [...cleanItems, nearTable, nearChair] };
    eatingPlain.tables = [
      {
        id: 'table-1',
        index: 1,
        status: 'eating',
        customerName: 'Khách B',
        customerType: 'regular',
        patiencePct: 90,
        eatRemainingSec: 0.5,
        activeOrderId: 'ord-eat',
      },
    ];
    eatingPlain.orders = [
      {
        id: 'ord-eat',
        tableId: 'table-1',
        tableIndex: 1,
        dishId: 'pho_bo',
        dishName: RESTAURANT_DISHES.pho_bo.name,
        priceVnd: RESTAURANT_DISHES.pho_bo.sellPriceVnd,
        status: 'eating',
        cookProgressSec: 4.5,
        cookDurationSec: 4.5,
        serveProgressSec: 2,
        chefId: null,
        waiterId: null,
      },
    ];

    const lv5Price = getDishMasteryInfo('pho_bo', 300).effectiveSellPriceVnd;
    const eatingBoosted = {
      ...eatingPlain,
      totalDishSales: { pho_bo: 300 },
      layout: {
        ...baseLayout,
        items: [
          ...cleanItems,
          nearTable,
          nearChair,
          { uid: 'aura_lamp', assetId: 'brass_floor_lamp', gx: 5, gz: 4, rotation: 0 as const },
          { uid: 'aura_lantern', assetId: 'izakaya_lantern_cluster', gx: 6, gz: 4, rotation: 0 as const },
        ],
      },
      orders: [{ ...eatingPlain.orders[0], priceVnd: lv5Price }],
    };

    const plainDone = stepRestaurantSimulation(eatingPlain, 1, 0, false, () => 0.5);
    const boostedDone = stepRestaurantSimulation(eatingBoosted, 1, 0, false, () => 0.5);
    expect(boostedDone.nextBalanceVnd).toBeGreaterThan(plainDone.nextBalanceVnd);
    expect(boostedDone.state.reviews[0].tipVnd).toBeGreaterThan(plainDone.state.reviews[0].tipVnd);
  });

  it('keeps seated customers anchored across order ID changes and walks waiters out to clean dirty tables', () => {
    const sim = new BistroAgentSimulator(createDefaultBistroLayout(4));
    const order = {
      id: 'ord-local-1',
      customerName: 'Chị Lan',
      dishId: 'pho_bo',
      dishName: 'Phở Gà',
      station: 'stove' as const,
      tableNumber: 1,
      status: 'COOKING' as const,
      assignedStaffId: null,
      cookProgressSec: 1,
      cookDurationSec: 5,
    };

    for (let i = 0; i < 65; i++) {
      sim.step(0.15, [], [order]);
      if (sim.getAgents().find((a) => a.id === 'cust:ord-local-1')?.state === 'SEATED') break;
    }
    const seatedBefore = sim.getAgents().find((a) => a.id === 'cust:ord-local-1');
    expect(seatedBefore?.state).toBe('SEATED');
    expect(seatedBefore?.seatWorldPos).toBeTruthy();

    // Server state_sync replaces order ID on the same table -> customer must stay SEATED cleanly
    sim.step(0.15, [], [{ ...order, id: 'ord-server-999' }]);
    const seatedAfterSync = sim.getAgents().find((a) => a.id === 'cust:ord-server-999');
    expect(seatedAfterSync?.state).toBe('SEATED');
    expect(seatedAfterSync?.seatWorldPos).toEqual(seatedBefore?.seatWorldPos);
    expect(sim.getAgents().find((a) => a.id === 'cust:ord-local-1')).toBeUndefined();

    // Once order clears and table becomes dirty, idle waiter walks out TO_CLEAN -> CLEANING
    sim.step(
      0.15,
      [{ id: 'waiter-1', name: 'An', role: 'WAITER', workSpeed: 1.2 }],
      [],
      [{ tableNumber: 1, cleaningWaiterId: 'waiter-1' }],
    );
    const waiterMoving = sim.getAgents().find((a) => a.id === 'staff:waiter-1');
    expect(['TO_CLEAN', 'CLEANING']).toContain(waiterMoving?.state);

    for (let i = 0; i < 60; i++) {
      sim.step(
        0.15,
        [{ id: 'waiter-1', name: 'An', role: 'WAITER', workSpeed: 1.2 }],
        [],
        [{ tableNumber: 1, cleaningWaiterId: 'waiter-1' }],
      );
      if (sim.getAgents().find((a) => a.id === 'staff:waiter-1')?.state === 'CLEANING') break;
    }
    expect(sim.getAgents().find((a) => a.id === 'staff:waiter-1')?.state).toBe('CLEANING');
  });

  it('transitions finished tables to dirty and auto-assigns waiters to clean them faster with dish_sink', () => {
    const baseLayout = createDefaultBistroLayout(4);
    const makeEatingState = (withSink: boolean) => {
      const rest = createInitialRestaurantState();
      rest.operatingStatus = 'OPEN';
      rest.spawnCooldownSec = 99;
      rest.layout = withSink
        ? {
            ...baseLayout,
            items: [
              ...baseLayout.items,
              { uid: 'sink_1', assetId: 'dish_sink', gx: 6, gz: 0, rotation: 0 as const },
            ],
          }
        : baseLayout;
      rest.tables = rest.tables.map((t, idx) =>
        idx === 0
          ? {
              ...t,
              status: 'eating',
              customerName: 'Khách A',
              patiencePct: 90,
              eatRemainingSec: 0.2,
              activeOrderId: 'ord-clean-1',
            }
          : t,
      );
      rest.orders = [
        {
          id: 'ord-clean-1',
          tableId: 'table-1',
          tableIndex: 1,
          dishId: 'pho_bo',
          dishName: RESTAURANT_DISHES.pho_bo.name,
          priceVnd: RESTAURANT_DISHES.pho_bo.sellPriceVnd,
          status: 'eating',
          cookProgressSec: 4.5,
          cookDurationSec: 4.5,
          serveProgressSec: 2.5,
          chefId: null,
          waiterId: null,
        },
      ];
      return rest;
    };

    const noSinkEat = makeEatingState(false);
    const noSinkDirty = stepRestaurantSimulation(noSinkEat, 0.5, 0, false, () => 0.5);
    const sinkDirty = stepRestaurantSimulation(makeEatingState(true), 0.5, 0, false, () => 0.5);

    expect(noSinkDirty.state.tables[0].status).toBe('dirty');
    expect(sinkDirty.state.tables[0].status).toBe('dirty');
    expect(sinkDirty.state.tables[0].dirtyRemainingSec!).toBeLessThan(noSinkDirty.state.tables[0].dirtyRemainingSec!);

    // On the next tick idle waiter automatically assigns themselves to clean the dirty table
    const cleaningAssigned = stepRestaurantSimulation(sinkDirty.state, 0.25, 0, false, () => 0.5);
    expect(cleaningAssigned.state.tables[0].cleaningWaiterId).toBeTruthy();
    expect(cleaningAssigned.state.staffRoster.some((s) => s.busyOrderId === 'clean:table-1')).toBe(true);

    // Waiter finishes cleaning across subsequent ticks and releases clean:table-1 lock
    let cur = cleaningAssigned.state;
    for (let i = 0; i < 6; i++) {
      cur = stepRestaurantSimulation(cur, 1.0, 0, false, () => 0.5).state;
      if (cur.tables[0].status === 'empty') break;
    }
    expect(cur.tables[0].status).toBe('empty');
    expect(cur.tables[0].cleaningWaiterId).toBeNull();
    expect(cur.staffRoster.some((s) => s.busyOrderId === 'clean:table-1')).toBe(false);
  });

  it('heals stale busyOrderId locks and prevents duplicate chef/waiter task assignments in simulation', () => {
    const rest = createInitialRestaurantState();
    rest.operatingStatus = 'OPEN';
    rest.spawnCooldownSec = 99;

    // 1. Both waiters deadlocked with stale busyOrderId pointing at non-existent orders, plus 1 ready order
    rest.staffRoster = rest.staffRoster.map((s) =>
      s.role === 'waiter' ? { ...s, busyOrderId: 'ord-ghost-999' } : s,
    );
    rest.tables[0] = {
      ...rest.tables[0],
      status: 'waiting_order',
      customerName: 'Khách Chờ',
      patiencePct: 90,
      activeOrderId: 'ord-ready-1',
    };
    rest.orders = [
      {
        id: 'ord-ready-1',
        tableId: 'table-1',
        tableIndex: 1,
        dishId: 'pho_bo',
        dishName: RESTAURANT_DISHES.pho_bo.name,
        priceVnd: RESTAURANT_DISHES.pho_bo.sellPriceVnd,
        status: 'ready',
        cookProgressSec: 4.5,
        cookDurationSec: 4.5,
        serveProgressSec: 0,
        chefId: null,
        waiterId: null,
      },
    ];

    const healed = stepRestaurantSimulation(rest, 0.25, 0, false, () => 0.5);
    const assignedOrd = healed.state.orders.find((o) => o.id === 'ord-ready-1');
    expect(assignedOrd?.status).toBe('serving');
    expect(assignedOrd?.waiterId).toBeTruthy();
    const servingWaiters = healed.state.staffRoster.filter(
      (s) => s.role === 'waiter' && s.busyOrderId === 'ord-ready-1',
    );
    expect(servingWaiters).toHaveLength(1);
    const otherWaiter = healed.state.staffRoster.find(
      (s) => s.role === 'waiter' && s.id !== servingWaiters[0].id,
    );
    expect(otherWaiter?.busyOrderId).toBeNull();

    // 2. Duplicate chefId on two cooking orders + angry leave on a third order must not steal Chef 1's lock
    const dupState = createInitialRestaurantState();
    dupState.operatingStatus = 'OPEN';
    dupState.spawnCooldownSec = 99;
    const chef1 = dupState.staffRoster.find((s) => s.role === 'chef')!;
    dupState.tables = dupState.tables.map((t, i) => ({
      ...t,
      status: i < 3 ? 'waiting_order' : 'empty',
      customerName: i < 3 ? `Khách ${i + 1}` : null,
      patiencePct: i === 2 ? 0.1 : 85,
      activeOrderId: i < 3 ? `ord-d-${i + 1}` : null,
    }));
    dupState.orders = [
      {
        id: 'ord-d-1',
        tableId: 'table-1',
        tableIndex: 1,
        dishId: 'pho_bo',
        dishName: 'Phở',
        priceVnd: 95_000,
        status: 'cooking',
        cookProgressSec: 1,
        cookDurationSec: 5,
        serveProgressSec: 0,
        chefId: chef1.id,
        waiterId: null,
      },
      {
        id: 'ord-d-2',
        tableId: 'table-2',
        tableIndex: 2,
        dishId: 'pho_bo',
        dishName: 'Phở',
        priceVnd: 95_000,
        status: 'cooking',
        cookProgressSec: 1,
        cookDurationSec: 5,
        serveProgressSec: 0,
        chefId: chef1.id,
        waiterId: null,
      },
      {
        id: 'ord-d-3',
        tableId: 'table-3',
        tableIndex: 3,
        dishId: 'pho_bo',
        dishName: 'Phở',
        priceVnd: 95_000,
        status: 'ready',
        cookProgressSec: 5,
        cookDurationSec: 5,
        serveProgressSec: 0,
        chefId: chef1.id,
        waiterId: null,
      },
    ];

    const deduped = stepRestaurantSimulation(dupState, 0.25, 0, false, () => 0.5);
    const chefAfter = deduped.state.staffRoster.find((s) => s.id === chef1.id)!;
    // Angry leave of ord-d-3 must NOT wipe chef1's active lock on ord-d-1
    expect(chefAfter.busyOrderId).toBe('ord-d-1');
    const ord1 = deduped.state.orders.find((o) => o.id === 'ord-d-1')!;
    const ord2 = deduped.state.orders.find((o) => o.id === 'ord-d-2')!;
    expect(ord1.chefId).toBe(chef1.id);
    expect(ord2.chefId).not.toBe(chef1.id);
  });

  it('prevents visual task duplication across chefs/waiters and starts waiter delivery walk immediately', () => {
    const sim = new BistroAgentSimulator(createDefaultBistroLayout(4));
    const twoChefsAndTwoWaiters = [
      { id: 'chef-1', name: 'Minh', role: 'CHEF' as const, workSpeed: 1 },
      { id: 'chef-2', name: 'Hùng', role: 'CHEF' as const, workSpeed: 1 },
      { id: 'waiter-1', name: 'An', role: 'WAITER' as const, workSpeed: 1.4 },
      { id: 'waiter-2', name: 'Linh', role: 'WAITER' as const, workSpeed: 1 },
    ];

    // 1. Only Chef 1 is assigned -> Chef 2 must stay IDLE (no stealing)
    sim.step(0.1, twoChefsAndTwoWaiters, [
      {
        id: 'ord-c1',
        customerName: 'Khách 1',
        dishId: 'pho_bo',
        dishName: 'Phở Gà',
        station: 'stove',
        tableNumber: 1,
        status: 'COOKING',
        assignedStaffId: 'chef-1',
        cookProgressSec: 2,
        cookDurationSec: 5,
      },
    ]);
    const c1 = sim.getAgents().find((a) => a.id === 'staff:chef-1');
    const c2 = sim.getAgents().find((a) => a.id === 'staff:chef-2');
    expect(c1?.assignedOrderId).toBe('ord-c1');
    expect(c2?.state).toBe('IDLE');
    expect(c2?.assignedOrderId).toBeNull();

    // 2. Waiter 1 (spawning at passCounter) receives READY_TO_SERVE at serveProgressSec 0 ->
    //    must immediately carry dish TO_TABLE, while Waiter 2 stays IDLE
    sim.step(0.15, twoChefsAndTwoWaiters, [
      {
        id: 'ord-s1',
        customerName: 'Khách 2',
        dishId: 'pho_bo',
        dishName: 'Phở Gà',
        station: 'stove',
        tableNumber: 2,
        status: 'READY_TO_SERVE',
        assignedStaffId: 'waiter-1',
        cookProgressSec: 5,
        cookDurationSec: 5,
        serveProgressSec: 0,
        serveDurationSec: 3.0,
      },
    ]);
    const w1 = sim.getAgents().find((a) => a.id === 'staff:waiter-1');
    const w2 = sim.getAgents().find((a) => a.id === 'staff:waiter-2');
    expect(w1?.assignedOrderId).toBe('ord-s1');
    expect(w1?.carryingDishName).toBe('Phở Gà');
    expect(['TO_TABLE', 'SERVING']).toContain(w1?.state);
    expect(w2?.state).toBe('IDLE');
    expect(w2?.assignedOrderId).toBeNull();

    // 3. With 1 unassigned dirty table and 2 idle waiters, only 1 waiter claims cleaning
    sim.step(0.15, twoChefsAndTwoWaiters, [], [{ tableNumber: 3, cleaningWaiterId: null }]);
    const cleaningWaiters = sim
      .getAgents()
      .filter((a) => a.kind === 'WAITER' && (a.state === 'TO_CLEAN' || a.state === 'CLEANING'));
    expect(cleaningWaiters).toHaveLength(1);
  });

  it('spreads two cooking chefs across distinct stove interact tiles and recovers if pushed off-path', () => {
    const sim = new BistroAgentSimulator(createDefaultBistroLayout(4));
    const chefs = [
      { id: 'chef-1', name: 'Minh', role: 'CHEF' as const, workSpeed: 1 },
      { id: 'chef-2', name: 'Hùng', role: 'CHEF' as const, workSpeed: 1 },
    ];
    const twoCooks = [
      {
        id: 'ord-a',
        customerName: 'A',
        dishId: 'pho_bo',
        dishName: 'Phở',
        station: 'stove' as const,
        tableNumber: 1,
        status: 'COOKING' as const,
        assignedStaffId: 'chef-1',
        cookProgressSec: 2.5,
        cookDurationSec: 5,
      },
      {
        id: 'ord-b',
        customerName: 'B',
        dishId: 'com_tam_suon',
        dishName: 'Cơm Tấm',
        station: 'stove' as const,
        tableNumber: 2,
        status: 'COOKING' as const,
        assignedStaffId: 'chef-2',
        cookProgressSec: 2.5,
        cookDurationSec: 5,
      },
    ];

    for (let i = 0; i < 40; i++) {
      sim.step(0.15, chefs, twoCooks);
    }
    const c1 = sim.getAgents().find((a) => a.id === 'staff:chef-1')!;
    const c2 = sim.getAgents().find((a) => a.id === 'staff:chef-2')!;
    expect(Math.hypot(c1.x - c2.x, c1.z - c2.z)).toBeGreaterThan(0.5);

    // Push chef-1 away after path completion and verify setTarget recovers a fresh active path
    c1.x += 2;
    sim.step(0.15, chefs, twoCooks);
    expect(c1.path.length).toBeGreaterThan(0);
    expect(c1.pathCursor).toBeLessThan(c1.path.length);
  });

  it('enforces directional front interact slots on stations and splits passCounter into chef drop vs waiter pickup sides', () => {
    // 1. Rotated 1x2 stove at (8, 5) facing +X (rotation 270) only creates 2 front interact tiles at gx=9
    const base = createDefaultBistroLayout(4);
    const rotatedLayout = {
      ...base,
      items: [
        ...base.items.filter((i) => !i.assetId.startsWith('stove_')),
        { uid: 'stove_rot', assetId: 'stove_t1', gx: 8, gz: 5, rotation: 270 as const },
      ],
    };
    const grid = buildColliderGrid(rotatedLayout);
    expect(grid.itemInteractTiles.stove_rot).toEqual([
      { gx: 9, gz: 5 },
      { gx: 9, gz: 6 },
    ]);

    const slots90 = getExpectedInteractSlotsForItem('stove', 8, 5, 1, 2, 90);
    expect(slots90.map((s) => `${s.gx},${s.gz}:${s.kind}`)).toEqual(['7,5:front', '7,6:front']);

    // 2. Default passCounter at (4..5, 3, rot 0) has back (4..5, 2) for chefs and front (4..5, 4) for waiters
    expect(grid.passDropTiles).toEqual([
      { gx: 4, gz: 2 },
      { gx: 5, gz: 2 },
    ]);
    expect(grid.passPickupTiles).toEqual([
      { gx: 4, gz: 4 },
      { gx: 5, gz: 4 },
    ]);

    // 3. Simulator sends chef TO_PASS to passDropTiles (gz=2) while idle waiter waits at passPickupTiles (gz=4)
    const sim = new BistroAgentSimulator(base);
    for (let i = 0; i < 40; i++) {
      sim.step(
        0.15,
        [
          { id: 'chef-1', name: 'Minh', role: 'CHEF', workSpeed: 1 },
          { id: 'waiter-1', name: 'An', role: 'WAITER', workSpeed: 1 },
        ],
        [
          {
            id: 'ord-pass-split',
            customerName: 'Khách',
            dishId: 'pho_bo',
            dishName: 'Phở',
            station: 'stove',
            tableNumber: 1,
            status: 'COOKING',
            assignedStaffId: 'chef-1',
            cookProgressSec: 4.5,
            cookDurationSec: 5,
          },
        ],
      );
    }
    const chef = sim.getAgents().find((a) => a.id === 'staff:chef-1')!;
    const waiter = sim.getAgents().find((a) => a.id === 'staff:waiter-1')!;
    expect(chef.state).toBe('TO_PASS');
    expect(worldToGrid(chef.x, chef.z).gz).toBe(2);
    expect(waiter.state).toBe('IDLE');
    expect(worldToGrid(waiter.x, waiter.z).gz).toBe(4);
  });

  it('supports 5-zone sub-cell snapping, 4-bit connected floor masks, edge wall A* blocking/doors/pass window, smoke isolation, and ownership', () => {
    // 1. hitPointToSubCell classifies center vs 4 mitered outer edge strips cleanly
    // Tile (4,3) covers x in [-3..-2], z in [-2.5..-1.5]; center at (-2.5, -2.0)
    expect(hitPointToSubCell(-2.5, -2.0)).toEqual({
      gx: 4,
      gz: 3,
      zone: 'center',
      edgeKey: null,
    });
    expect(hitPointToSubCell(-2.5, -2.42)).toEqual({
      gx: 4,
      gz: 3,
      zone: 'north',
      edgeKey: 'h:4,3',
    });
    expect(hitPointToSubCell(-2.05, -2.0)).toEqual({
      gx: 4,
      gz: 3,
      zone: 'east',
      edgeKey: 'v:5,3',
    });
    // Outer north border of (4, 0) (z = -5.45) is not an interior partition edge -> edgeKey: null
    expect(hitPointToSubCell(-2.5, -5.45)).toEqual({
      gx: 4,
      gz: 0,
      zone: 'north',
      edgeKey: null,
    });

    // 2. computeFloorConnectedMask returns 4-bit N(1)/E(2)/S(4)/W(8) mask & cuts when edge wall divides
    const floorMap: Record<string, string> = {
      '4,3': 'marble_slate',
      '4,2': 'marble_slate', // N
      '5,3': 'marble_slate', // E
      '4,4': 'marble_slate', // S
      '3,3': 'marble_slate', // W
    };
    const lookup = (x: number, z: number) => floorMap[`${x},${z}`] ?? null;
    expect(computeFloorConnectedMask(4, 3, 'marble_slate', lookup)).toBe(15);
    expect(computeFloorConnectedMask(4, 3, 'marble_slate', lookup, new Set(['v:5,3', 'h:4,4']))).toBe(1 + 8);

    // 3. Edge walls block pathing & diagonal corner cutting, while doors allow traversal
    const base = createDefaultBistroLayout(4);
    const walledKitchen = {
      ...base,
      walls: {
        // Vertical wall down x=6 from gz=0..4 enclosing kitchen strip with 1 door at v:6,4
        'v:6,0': 'edge_wall_solid',
        'v:6,1': 'edge_wall_solid',
        'v:6,2': 'edge_wall_solid',
        'v:6,3': 'edge_wall_solid',
        'h:0,4': 'edge_wall_solid',
        'h:1,4': 'edge_wall_solid',
        'h:2,4': 'edge_wall_solid',
        'h:3,4': 'edge_wall_solid',
        'h:4,4': 'edge_wall_solid',
        'h:5,4': 'edge_wall_solid',
      },
    };
    const blockedGrid = buildColliderGrid(walledKitchen);
    // Cannot cross directly through solid wall between (5,1) and (6,1) or cut corner past v:6,3
    const walledPath = findPathAStar(blockedGrid, { gx: 5, gz: 1 }, { gx: 6, gz: 1 });
    for (let i = 1; i < walledPath.length; i++) {
      // Must route down below gz=4 rather than crossing x=6 above gz=4
      if (walledPath[i - 1].gx === 5 && walledPath[i].gx === 6) {
        expect(walledPath[i].gz).toBeGreaterThanOrEqual(4);
      }
    }

    // Complete sealed box without any door -> isolated stove fails BFS reachability
    const sealedBox = {
      ...base,
      walls: {
        'v:6,0': 'edge_wall_solid',
        'v:6,1': 'edge_wall_solid',
        'v:6,2': 'edge_wall_solid',
        'v:6,3': 'edge_wall_solid',
        'v:6,4': 'edge_wall_solid',
        'v:6,5': 'edge_wall_solid',
        'h:0,6': 'edge_wall_solid',
        'h:1,6': 'edge_wall_solid',
        'h:2,6': 'edge_wall_solid',
        'h:3,6': 'edge_wall_solid',
        'h:4,6': 'edge_wall_solid',
        'h:5,6': 'edge_wall_solid',
      },
    };
    expect(validateBistroLayout(sealedBox).valid).toBe(false);

    // Replacing 1 segment with edge_wall_door restores BFS reachability
    const doorBox = {
      ...sealedBox,
      walls: {
        ...sealedBox.walls,
        'v:6,4': 'edge_wall_door',
      },
    };
    expect(validateBistroLayout(doorBox).valid).toBe(true);

    // 4. pass_window blocks walking through h:4,3 while keeping passDropTiles (4..5, 2) functional
    const withPassWindow = {
      ...base,
      walls: {
        'h:4,3': 'edge_wall_pass',
        'h:5,3': 'edge_wall_pass',
      },
    };
    const passGrid = buildColliderGrid(withPassWindow);
    expect(passGrid.passDropTiles).toEqual([
      { gx: 4, gz: 2 },
      { gx: 5, gz: 2 },
    ]);
    expect(passGrid.passPickupTiles).toEqual([
      { gx: 4, gz: 4 },
      { gx: 5, gz: 4 },
    ]);
    expect(passGrid.blockedEdges.has('h:4,3')).toBe(true);

    // 5. Kitchen smoke penalty drops from +3 to 0 when edge wall divides stove from adjacent table
    const smokyLayout = {
      ...base,
      items: [
        ...base.items.filter((i) => !i.uid.startsWith('init_table_')),
        { uid: 'tbl_close', assetId: 'table_bistro_wood', gx: 2, gz: 0, rotation: 0 as const, tableNumber: 1 },
      ],
    };
    expect(computeBistroAmbience(smokyLayout).smokePenaltyPoints).toBe(3);
    const shieldedLayout = {
      ...smokyLayout,
      walls: {
        'v:2,0': 'edge_wall_solid',
        'v:2,1': 'edge_wall_solid',
        'h:0,2': 'edge_wall_solid',
        'h:1,2': 'edge_wall_solid',
      },
    };
    expect(computeBistroAmbience(shieldedLayout).smokePenaltyPoints).toBe(0);

    // 6. Buy -> Save ownership check -> Remove -> Sell 65% refund works for edge walls + interior wallPanels
    let rest = createInitialRestaurantState();
    let balance = 500_000;
    const buy1 = buyRestaurantAsset(rest, balance, 'edge_wall_solid');
    expect(buy1.error).toBeUndefined();
    rest = buy1.state;
    balance = buy1.nextBalanceVnd;

    const failOverSave = saveRestaurantLayout(rest, {
      ...rest.layout,
      walls: { 'v:6,0': 'edge_wall_solid', 'v:6,1': 'edge_wall_solid' },
    });
    expect(failOverSave.valid).toBe(false);

    const buyPanel = buyRestaurantAsset(rest, balance, 'warm_cream');
    rest = buyPanel.state;
    balance = buyPanel.nextBalanceVnd;

    const okSave = saveRestaurantLayout(rest, {
      ...rest.layout,
      walls: { 'v:6,0': 'edge_wall_solid' },
      wallPanels: { 'edge:v:6,0:e': 'warm_cream' },
    });
    expect(okSave.valid).toBe(true);
    expect(okSave.state.layout.walls).toEqual({ 'v:6,0': 'edge_wall_solid' });
    expect(okSave.state.layout.wallPanels).toEqual({ 'edge:v:6,0:e': 'warm_cream' });

    // Store wall back to kho & resell at 65%
    const cleared = saveRestaurantLayout(okSave.state, {
      ...okSave.state.layout,
      walls: {},
    });
    expect(cleared.valid).toBe(true);
    const sold = sellRestaurantAsset(cleared.state, balance, 'edge_wall_solid');
    expect(sold.error).toBeUndefined();
    expect(sold.nextBalanceVnd).toBe(balance + Math.round(12_000 * 0.65));
  });

  it('matches stove & drinkBar physical tile widths to workSlots, enforces chef shift slot caps, and spreads idle chefs 1-per-slot', () => {
    // 1. Physical footprint width === workSlots across every stove & drinkBar tier
    expect(BUILD_ASSET_BY_ID.stove_t1.width).toBe(2);
    expect(BUILD_ASSET_BY_ID.stove_t1.workSlots).toBe(2);
    expect(BUILD_ASSET_BY_ID.stove_t2.width).toBe(3);
    expect(BUILD_ASSET_BY_ID.stove_t2.workSlots).toBe(3);
    expect(BUILD_ASSET_BY_ID.stove_t3.width).toBe(4);
    expect(BUILD_ASSET_BY_ID.stove_t3.workSlots).toBe(4);
    expect(BUILD_ASSET_BY_ID.drink_bar_t1.width).toBe(1);
    expect(BUILD_ASSET_BY_ID.drink_bar_t1.workSlots).toBe(1);
    expect(BUILD_ASSET_BY_ID.drink_bar_t2.width).toBe(2);
    expect(BUILD_ASSET_BY_ID.drink_bar_t2.workSlots).toBe(2);
    expect(BUILD_ASSET_BY_ID.drink_bar_t3.width).toBe(3);
    expect(BUILD_ASSET_BY_ID.drink_bar_t3.workSlots).toBe(3);

    // 2. Chef assignment cap strictly follows accessible stove slots (2 on stove_t1; drinkBar belongs to barista!)
    const rest = createInitialRestaurantState();
    expect(getChefSlotCapacity(rest)).toBe(2);
    expect(getBaristaSlotCapacity(rest)).toBe(1);
    const withExtraChefs = {
      ...rest,
      staffRoster: [
        ...rest.staffRoster,
        {
          id: 'chef-2',
          name: 'Đầu Bếp Kai',
          role: 'chef' as const,
          rank: 3 as const,
          avatar: '👩‍🍳',
          appearanceSeed: 704,
          level: 4,
          xp: 0,
          energy: 100,
          stats: { speed: 60, technique: 65, hospitality: 40, stamina: 60 },
          trainCount: 0,
          traits: ['wok_master' as const],
          hireCostVnd: 1_500_000,
          cycleSalaryVnd: 320_000,
          assigned: false,
          station: null,
          unpaid: false,
          busyOrderId: null,
        },
        {
          id: 'chef-3',
          name: 'Siêu Đầu Bếp Lumière',
          role: 'chef' as const,
          rank: 4 as const,
          avatar: '👑',
          appearanceSeed: 705,
          level: 8,
          xp: 0,
          energy: 100,
          stats: { speed: 80, technique: 90, hospitality: 50, stamina: 75 },
          trainCount: 0,
          traits: ['fine_dining_touch' as const],
          hireCostVnd: 4_500_000,
          cycleSalaryVnd: 580_000,
          assigned: false,
          station: null,
          unpaid: false,
          busyOrderId: null,
        },
      ],
    };

    // Assign 2nd chef to stove slot #1, then 3rd chef is blocked (2/2 stove slots)
    const okSecond = toggleStaffShiftWithResult(withExtraChefs, 'chef-2');
    expect(okSecond.ok).toBe(true);
    expect(okSecond.state.staffRoster.find((s) => s.id === 'chef-2')?.station).toEqual({
      itemUid: 'init_stove_1',
      slotIndex: 1,
    });

    const blockedAssign = toggleStaffShiftWithResult(okSecond.state, 'chef-3');
    expect(blockedAssign.ok).toBe(false);
    expect(blockedAssign.error).toContain('Hết slot');
    expect(blockedAssign.state.staffRoster.find((s) => s.id === 'chef-3')?.assigned).toBe(false);

    // Upgrading to stove_t2 (3x1 = 3 stove slots) unlocks the 3rd chef slot!
    const boughtT2 = buyRestaurantAsset(okSecond.state, 5_000_000, 'stove_t2');
    const savedT2 = saveRestaurantLayout(boughtT2.state, {
      ...boughtT2.state.layout!,
      items: boughtT2.state.layout!.items.map((it) =>
        it.assetId === 'stove_t1' ? { ...it, assetId: 'stove_t2' } : it,
      ),
    });
    expect(savedT2.valid).toBe(true);
    expect(getChefSlotCapacity(savedT2.state)).toBe(3);

    const okThird = toggleStaffShiftWithResult(savedT2.state, 'chef-3');
    expect(okThird.ok).toBe(true);
    expect(okThird.state.staffRoster.find((s) => s.id === 'chef-3')?.station).toEqual({
      itemUid: 'init_stove_1',
      slotIndex: 2,
    });

    // 3. Downgrading back to stove_t1 (2 slots) removes ONLY slot #2 on stove, keeping earlier chefs intact
    const backToT1 = saveRestaurantLayout(okThird.state, {
      ...okThird.state.layout!,
      items: okThird.state.layout!.items.map((it) =>
        it.assetId === 'stove_t2' ? { ...it, assetId: 'stove_t1' } : it,
      ),
    });
    expect(backToT1.valid).toBe(true);
    expect(getChefSlotCapacity(backToT1.state)).toBe(2);
    expect(backToT1.state.staffRoster.filter((s) => s.role === 'chef' && s.assigned).length).toBe(2);
    expect(backToT1.state.staffRoster.find((s) => s.id === 'chef-3')?.assigned).toBe(false);
    expect(backToT1.state.staffRoster.find((s) => s.id === 'chef-2')?.assigned).toBe(true);

    // 4. Simulator stations 3 assigned chefs 1-to-1 across the 3x1 stove's 3 front tiles (gx = 0, 1, 2)
    const sim = new BistroAgentSimulator(savedT2.state.layout!);
    const threeChefs = [
      { id: 'c1', name: 'A', role: 'CHEF' as const, workSpeed: 1 },
      { id: 'c2', name: 'B', role: 'CHEF' as const, workSpeed: 1 },
      { id: 'c3', name: 'C', role: 'CHEF' as const, workSpeed: 1 },
    ];
    for (let i = 0; i < 15; i++) {
      sim.step(0.15, threeChefs, []);
    }
    const chefXs = threeChefs
      .map((c) => worldToGrid(sim.getAgents().find((a) => a.id === `staff:${c.id}`)!.x, 0).gx)
      .sort((a, b) => a - b);
    expect(chefXs).toEqual([0, 1, 2]);
  });

  it('upgrades Staff AI: fastest waiter selection, wall-safe separation steering, sticky chef slots, waiter pass pickup, and O(1) agent lookup', () => {
    // 1. Fastest idle waiter (SSR) is chosen over slower starter N waiter for serving & cleaning
    const base = createInitialRestaurantState();
    const fastRoster = [
      ...base.staffRoster,
      {
        id: 'waiter-ssr-fast',
        name: 'Quản Gia Charles',
        role: 'waiter' as const,
        rank: 4 as const,
        avatar: '🤵',
        appearanceSeed: 706,
        level: 8,
        xp: 0,
        energy: 100,
        stats: { speed: 92, technique: 75, hospitality: 90, stamina: 85 },
        trainCount: 0,
        traits: ['swift_runner' as const, 'flash_busser' as const],
        hireCostVnd: 4_500_000,
        cycleSalaryVnd: 580_000,
        assigned: true,
        station: { itemUid: 'init_reg_1', slotIndex: 2 },
        unpaid: false,
        busyOrderId: null,
      },
    ];
    const readyState = {
      ...base,
      staffRoster: fastRoster,
      tables: base.tables.map((t, idx) =>
        idx === 0
          ? { ...t, status: 'waiting_order' as const, customerName: 'Khách A', activeOrderId: 'ord-fast-1', patiencePct: 80 }
          : idx === 1
            ? { ...t, status: 'dirty' as const, dirtyRemainingSec: 3.2, cleaningWaiterId: null }
            : t,
      ),
      orders: [
        {
          id: 'ord-fast-1',
          tableId: base.tables[0].id,
          tableIndex: 1,
          dishId: 'pho_bo',
          dishName: 'Phở Bò',
          priceVnd: 120_000,
          status: 'ready' as const,
          cookProgressSec: 5,
          cookDurationSec: 5,
          serveProgressSec: 0,
          chefId: null,
          waiterId: null,
        },
      ],
    };
    const tick1 = stepRestaurantSimulation(readyState, 0.25, 1_000_000, false, () => 0.5);
    const assignedOrder = tick1.state.orders.find((o) => o.id === 'ord-fast-1');
    expect(assignedOrder?.status).toBe('serving');
    expect(assignedOrder?.waiterId).toBe('waiter-ssr-fast');
    // Second fastest waiter (Hoài An with swift_runner over Thùy Linh) picks up the dirty table!
    expect(tick1.state.tables[1].cleaningWaiterId).toBe('staff-start-waiter-1');

    // 2. Separation steering does NOT push agents across a blocking interior edge wall
    const walledLayout = {
      ...createDefaultBistroLayout(4),
      walls: {
        'v:5,5': 'edge_wall_solid',
      },
    };
    const simWall = new BistroAgentSimulator(walledLayout);
    const twoStaff = [
      { id: 'w1', name: 'A', role: 'WAITER' as const, workSpeed: 1 },
      { id: 'w2', name: 'B', role: 'WAITER' as const, workSpeed: 1 },
    ];
    simWall.step(0.05, twoStaff, []);
    const ag1 = simWall.getAgent('staff:w1')!;
    const ag2 = simWall.getAgent('staff:w2')!;
    expect(ag1).toBeDefined();
    // Place them on opposite sides of vertical wall v:5,5 (x = -2.0) very close together
    ag1.x = -2.18;
    ag1.z = 0.0;
    ag2.x = -1.82;
    ag2.z = 0.0;
    ag1.path = [];
    ag2.path = [];
    for (let i = 0; i < 20; i++) {
      // Directly exercise separation by stepping with idle agents near the wall
      (simWall as unknown as { applySeparationSteering: (dt: number) => void }).applySeparationSteering(0.1);
    }
    expect(ag1.x).toBeLessThan(-2.0);
    expect(ag2.x).toBeGreaterThan(-2.0);

    // 3. Waiter far from Pass visits Pass Counter first (TO_PASS) before carrying dish to table (TO_TABLE)
    const simServe = new BistroAgentSimulator(createDefaultBistroLayout(4));
    const waiterOnly = [{ id: 'w-pick', name: 'An', role: 'WAITER' as const, workSpeed: 1.2 }];
    simServe.step(0.05, waiterOnly, []);
    const wAgent = simServe.getAgent('staff:w-pick')!;
    // Move waiter far away at table (11, 8)
    wAgent.x = 4.5;
    wAgent.z = 3.0;
    const serveOrder = [
      {
        id: 'ord-pickup-check',
        customerName: 'Khách',
        dishId: 'pho_bo',
        dishName: 'Phở Bò',
        station: 'stove' as const,
        tableNumber: 1,
        status: 'READY_TO_SERVE' as const,
        assignedStaffId: 'w-pick',
        cookProgressSec: 5,
        cookDurationSec: 5,
        serveProgressSec: 0.8, // > 0.12 ratio so old logic would skip Pass!
        serveDurationSec: 3.5,
      },
    ];
    simServe.step(0.1, waiterOnly, serveOrder);
    expect(wAgent.state).toBe('TO_PASS');
    expect(wAgent.carryingDishName).toBeNull();
    // Advance until waiter reaches Pass Counter and picks up dish
    for (let i = 0; i < 60; i++) {
      simServe.step(0.12, waiterOnly, serveOrder);
      if (wAgent.pickedUpOrderId === 'ord-pickup-check') break;
    }
    expect(wAgent.pickedUpOrderId).toBe('ord-pickup-check');
    expect(['TO_TABLE', 'SERVING']).toContain(wAgent.state);
    expect(wAgent.carryingDishName).toBe('Phở Bò');
  });

  it('assigns staff directly to station slots without auto-reordering, enforces stove/drinkBar/register 3-role separation, and hires from recruitment board', () => {
    const base = createInitialRestaurantState();
    const withMasterChef = {
      ...base,
      staffRoster: [
        ...base.staffRoster,
        {
          id: 'chef-master-test',
          name: 'Siêu Đầu Bếp Lumière',
          role: 'chef' as const,
          rank: 4 as const,
          avatar: '👑',
          appearanceSeed: 707,
          level: 8,
          xp: 0,
          energy: 100,
          stats: { speed: 85, technique: 90, hospitality: 60, stamina: 80 },
          trainCount: 0,
          traits: ['fine_dining_touch' as const],
          hireCostVnd: 4_500_000,
          cycleSalaryVnd: 580_000,
          assigned: false,
          station: null,
          unpaid: false,
          busyOrderId: null,
        },
      ],
    };

    // 1. Swapping Master chef into init_stove_1 slot 0 benches starter chef and stays pinned across getRestaurantState
    const swapped = assignStaffToSlot(withMasterChef, 'init_stove_1', 0, 'chef-master-test');
    expect(swapped.ok).toBe(true);
    expect(swapped.state.staffRoster.find((s) => s.id === 'staff-start-chef-1')?.assigned).toBe(false);
    expect(swapped.state.staffRoster.find((s) => s.id === 'chef-master-test')?.station).toEqual({
      itemUid: 'init_stove_1',
      slotIndex: 0,
    });

    const reloaded = getRestaurantState(swapped.state);
    expect(reloaded.staffRoster.find((s) => s.id === 'chef-master-test')?.station).toEqual({
      itemUid: 'init_stove_1',
      slotIndex: 0,
    });

    // 2. 3-Role validation rejects waiter on stove, chef on drinkBar, and chef on register
    const wrongRole = assignStaffToSlot(reloaded, 'init_stove_1', 1, 'staff-start-waiter-1');
    expect(wrongRole.ok).toBe(false);
    const wrongRoleBar = assignStaffToSlot(reloaded, 'init_bar_1', 0, 'chef-master-test');
    expect(wrongRoleBar.ok).toBe(false);
    const wrongRoleReg = assignStaffToSlot(reloaded, 'init_reg_1', 2, 'chef-master-test');
    expect(wrongRoleReg.ok).toBe(false);

    // 3. Drink orders strictly require a barista stationed at drinkBar (stove chefs do not steal drinkBar orders)
    const noBarista = assignStaffToSlot(reloaded, 'init_bar_1', 0, null).state;
    const drinkQueued = {
      ...noBarista,
      spawnCooldownSec: 99,
      orders: [
        {
          id: 'ord-drink-only',
          tableId: noBarista.tables[0].id,
          tableIndex: 1,
          dishId: 'tra_dao_cam_sa',
          dishName: 'Trà Đào Cam Sả',
          priceVnd: 55_000,
          status: 'queued' as const,
          cookProgressSec: 0,
          cookDurationSec: 3,
          serveProgressSec: 0,
          chefId: null,
          waiterId: null,
        },
      ],
    };
    const withoutBarista = stepRestaurantSimulation(drinkQueued, 0.5, 1_000_000, false, () => 0.5);
    expect(withoutBarista.state.orders[0].status).toBe('queued');

    const withBarista = assignStaffToSlot(drinkQueued, 'init_bar_1', 0, 'staff-start-barista-1').state;
    const cookingBar = stepRestaurantSimulation(withBarista, 0.5, 1_000_000, false, () => 0.5);
    expect(cookingBar.state.orders[0].status).toBe('cooking');
    expect(cookingBar.state.orders[0].chefId).toBe('staff-start-barista-1');

    // 4. Station board lists stove, drinkBar, and register accurately; hiring from recruitment pool works cleanly
    const board = getStationSlotBoard(withBarista);
    expect(board.stations.map((s) => s.role)).toEqual(['stove', 'drinkBar', 'register']);
    const hydrated = ensureStaffRecruitmentPool(withBarista, 1, 'slot-test');
    const firstCand = hydrated.recruitmentPool!.candidates[0]!;
    const hired = hireStaffCandidate(hydrated, 5_000_000, firstCand.candidateId);
    expect(hired.ok).toBe(true);
    expect(hired.state.staffRoster.length).toBe(hydrated.staffRoster.length + 1);
  });

  it('expands restaurant floor tiers, removes 12-table limit, enforces chair-to-table pairing & connect masks, and migrates v2 saves to v3', () => {
    // 1. Floor expansion enforces level gate, deducts VND, progresses 14x11 -> 16x13 -> 18x15 -> 20x16, and caps cleanly
    const base = { ...createInitialRestaurantState(), level: 1 };
    const lowLvl = expandRestaurantFloor(base, 50_000_000);
    expect(lowLvl.ok).toBe(false);

    let rest = { ...base, level: 20 };
    let bal = 200_000_000;
    for (let tierIdx = 1; tierIdx < BISTRO_EXPANSION_TIERS.length; tierIdx++) {
      const expected = BISTRO_EXPANSION_TIERS[tierIdx];
      const res = expandRestaurantFloor(rest, bal);
      expect(res.ok).toBe(true);
      expect(res.nextBalanceVnd).toBe(bal - expected.costVnd);
      rest = res.state;
      bal = res.nextBalanceVnd;
      const dims = getLayoutGridSize(rest.layout);
      expect(dims.expansionLevel).toBe(tierIdx);
      expect(dims.width).toBe(expected.width);
      expect(dims.height).toBe(expected.height);
    }
    const maxRes = expandRestaurantFloor(rest, bal);
    expect(maxRes.ok).toBe(false);

    // 2. Supports > 12 paired 1x1 tables + 1x1 facing chairs (e.g. 15 tables) on expanded floor
    const cleanBaseItems = rest.layout.items.filter((i) => {
      const role = BUILD_ASSET_BY_ID[i.assetId]?.role;
      return role !== 'diningTable' && role !== 'diningChair';
    });
    const manySeating = Array.from({ length: 15 }, (_, idx) => {
      const row = Math.floor(idx / 4);
      const col = idx % 4;
      const gx = 2 + col * 4;
      const gz = 7 + row * 2;
      return [
        {
          uid: `tbl_exp_${idx + 1}`,
          assetId: 'table_bistro_wood',
          gx,
          gz,
          rotation: 0 as const,
          tableNumber: idx + 1,
        },
        {
          uid: `chr_exp_${idx + 1}`,
          assetId: 'chair_bistro_wood',
          gx: gx + 1,
          gz,
          rotation: 90 as const, // facing -X straight into tbl_exp
        },
      ];
    }).flat();
    const ownedWith15 = { ...rest.ownedAssets, table_bistro_wood: 15, chair_bistro_wood: 15 };
    const savedMany = saveRestaurantLayout(
      { ...rest, ownedAssets: ownedWith15 },
      { ...rest.layout, items: [...cleanBaseItems, ...manySeating] },
    );
    expect(savedMany.error).toBeUndefined();
    expect(savedMany.state.tableCount).toBe(15);

    // 3. Directional chair-to-table pairing & wall blocking
    const tbl = { uid: 't_pair', assetId: 'table_bistro_wood', gx: 7, gz: 7, rotation: 0 as const };
    const chrFacing = { uid: 'c_pair', assetId: 'chair_bistro_wood', gx: 8, gz: 7, rotation: 90 as const };
    const chrAway = { uid: 'c_away', assetId: 'chair_bistro_wood', gx: 8, gz: 7, rotation: 0 as const };
    expect(resolveDiningTableChairPairs({ items: [tbl, chrFacing] }).validTableUids.has('t_pair')).toBe(true);
    expect(resolveDiningTableChairPairs({ items: [tbl, chrAway] }).validTableUids.has('t_pair')).toBe(false);
    expect(
      resolveDiningTableChairPairs({ items: [tbl, chrFacing], walls: { 'v:8,7': 'edge_wall_solid' } }).validTableUids.has('t_pair'),
    ).toBe(false);

    // 4. Connect masks: square/fine tables 4-way, sofa lateral same-facing, round table & single chairs always 0
    const sqCenter = { uid: 'sq0', assetId: 'table_bistro_wood', gx: 6, gz: 7, rotation: 0 as const };
    const sqRight = { uid: 'sqR', assetId: 'table_bistro_wood', gx: 7, gz: 7, rotation: 0 as const };
    const sqFront = { uid: 'sqF', assetId: 'table_bistro_wood', gx: 6, gz: 8, rotation: 0 as const };
    expect(computeFurnitureConnectMask(sqCenter, { items: [sqCenter, sqRight, sqFront] })).toBe(2 | 4);

    const rndCenter = { uid: 'rd0', assetId: 'table_marble_cafe', gx: 9, gz: 7, rotation: 0 as const };
    const rndRight = { uid: 'rdR', assetId: 'table_marble_cafe', gx: 10, gz: 7, rotation: 0 as const };
    expect(computeFurnitureConnectMask(rndCenter, { items: [rndCenter, rndRight] })).toBe(0);

    const sf0 = { uid: 'sf0', assetId: 'chair_sofa_booth', gx: 6, gz: 6, rotation: 0 as const };
    const sfRight = { uid: 'sfR', assetId: 'chair_sofa_booth', gx: 7, gz: 6, rotation: 0 as const };
    const sfLeftTurned = { uid: 'sfL', assetId: 'chair_sofa_booth', gx: 5, gz: 6, rotation: 180 as const };
    expect(computeFurnitureConnectMask(sf0, { items: [sf0, sfRight, sfLeftTurned] })).toBe(2); // Right only (Left rotated away)

    const woodChair = { uid: 'wc0', assetId: 'chair_bistro_wood', gx: 6, gz: 9, rotation: 180 as const };
    const woodChairR = { uid: 'wcR', assetId: 'chair_bistro_wood', gx: 7, gz: 9, rotation: 180 as const };
    expect(computeFurnitureConnectMask(woodChair, { items: [woodChair, woodChairR] })).toBe(0);

    // Connected 3-tile banquet row: middle table remains reachable via paired sofa approach tiles
    const banquetItems = [
      ...cleanBaseItems,
      ...[6, 7, 8].map((gx) => ({ uid: `b_sfN_${gx}`, assetId: 'chair_sofa_booth', gx, gz: 6, rotation: 0 as const })),
      ...[6, 7, 8].map((gx, i) => ({
        uid: `b_tb_${gx}`,
        assetId: 'table_izakaya_booth',
        gx,
        gz: 7,
        rotation: 0 as const,
        tableNumber: i + 1,
      })),
      ...[6, 7, 8].map((gx) => ({ uid: `b_sfS_${gx}`, assetId: 'chair_sofa_booth', gx, gz: 8, rotation: 180 as const })),
    ];
    const banquetValidation = validateBistroLayout({ ...rest.layout, items: banquetItems });
    expect(banquetValidation.valid).toBe(true);

    // 5. Seated anchor snaps squarely to paired chair facing tabletop center
    const anchor = getDiningTableAnchors('table_bistro_wood', 6, 8, 0, 14, 11, {
      gx: 7,
      gz: 8,
      rotation: 90,
    });
    expect(anchor.dishLocalOffset).toEqual([0, 0.77, 0]);
    const chairGrid = worldToGrid(anchor.seatWorldPos.x, anchor.seatWorldPos.z, 14, 11);
    expect(chairGrid).toEqual({ gx: 7, gz: 8 });

    // 6. Legacy v2 layout without diningChairs auto-migrates to v3 with paired chairs and preserves ownedAssets
    const legacyV2 = {
      ...rest.layout,
      version: 2,
      expansionLevel: 0,
      gridWidth: 14,
      gridHeight: 11,
      items: [
        ...cleanBaseItems,
        { uid: 'tbl_mig_1', assetId: 'table_izakaya_booth', gx: 7, gz: 8, rotation: 0 as const, tableNumber: 1 },
        { uid: 'tbl_mig_2', assetId: 'table_marble_cafe', gx: 10, gz: 8, rotation: 0 as const, tableNumber: 2 },
      ],
    };
    const normalizedV3 = normalizeBistroLayout(legacyV2);
    expect(normalizedV3.version).toBe(3);
    const migratedChairs = normalizedV3.items.filter((i) => BUILD_ASSET_BY_ID[i.assetId]?.role === 'diningChair');
    expect(migratedChairs.map((c) => c.assetId)).toEqual(['chair_sofa_booth', 'chair_cafe_velvet']);
    const hydratedV3 = getRestaurantState({
      ...createInitialRestaurantState(),
      ownedAssets: { ...createInitialRestaurantState().ownedAssets, table_izakaya_booth: 1, table_marble_cafe: 1 },
      layout: legacyV2,
    });
    expect(hydratedV3.tableCount).toBe(2);
    expect(hydratedV3.ownedAssets.chair_sofa_booth).toBeGreaterThanOrEqual(1);
    expect(hydratedV3.ownedAssets.chair_cafe_velvet).toBeGreaterThanOrEqual(1);
  });
});

describe('PokeArena Module (Solution Explorer & PokemonArenaDO)', () => {
  const buildTestSlot = (
    uid: string,
    dexId: number,
    name: string,
    tier: PokeArenaSlotConfig['tier'],
    bst: number,
    heldItem: string,
  ): PokeArenaSlotConfig => ({
    uid,
    dexId,
    name,
    types: ['electric'],
    baseStats: { hp: 70, atk: 90, def: 70, spa: 90, spd: 70, spe: 100 },
    bst,
    tier,
    ability: 'static',
    nature: 'jolly',
    heldItem,
    teraType: 'electric',
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
    moves: [
      {
        name: 'thunderbolt',
        type: 'electric',
        category: 'special',
        power: 90,
        accuracy: 100,
        pp: 15,
        maxPp: 15,
      },
      {
        name: 'quick-attack',
        type: 'normal',
        category: 'physical',
        power: 40,
        accuracy: 100,
        pp: 30,
        maxPp: 30,
      },
    ],
  });

  const createArenaHarness = () => {
    const store = new Map<string, unknown>();
    const sockets: Array<{ ws: WebSocket; sent: PokeArenaServerEvent[] }> = [];
    const doState = {
      storage: {
        async get<T>(key: string) {
          return store.get(key) as T | undefined;
        },
        async put(key: string, value: unknown) {
          store.set(key, value);
        },
        async setAlarm(_ms: number) {},
        async deleteAlarm() {},
      },
      getWebSockets: () => sockets.map((s) => s.ws),
      acceptWebSocket: () => {},
    } as unknown as DurableObjectState;
    const roomDo = new PokemonArenaDO(doState, createMockEnv());

    const attachSocket = (
      ownerId: string,
      displayName: string,
      role: 'seat1' | 'seat2' | 'spectator',
    ) => {
      const sent: PokeArenaServerEvent[] = [];
      let attachment = {
        kind: 'pokearena' as const,
        clientId: `${ownerId}-sock`,
        ownerId,
        displayName,
        role,
      };
      const ws = {
        serializeAttachment(next: typeof attachment) {
          attachment = next;
        },
        deserializeAttachment() {
          return attachment;
        },
        send(raw: string) {
          sent.push(JSON.parse(raw) as PokeArenaServerEvent);
        },
      } as unknown as WebSocket;
      sockets.push({ ws, sent });
      return {
        ws,
        sent,
        sendCmd: (msg: PokeArenaClientMessage) => roomDo.webSocketMessage(ws, JSON.stringify(msg)),
      };
    };

    return { store, roomDo, attachSocket };
  };

  it('exposes PokeArena.tsx in GET /api/solution and routes GET /api/pokearena/room', async () => {
    const { roomDo } = createArenaHarness();
    const env: Env = {
      ...createMockEnv(),
      POKEMON_ARENA: {
        idFromName: (name: string) => name as unknown as DurableObjectId,
        get: () => ({ fetch: (req: Request) => roomDo.fetch(req) }) as unknown as DurableObjectStub,
      } as unknown as DurableObjectNamespace,
    };

    const solRes = await handleRequest(new Request('https://example.workers.dev/api/solution'), env);
    expect(solRes.status).toBe(200);
    const solJson = (await solRes.json()) as SolutionResponse;
    const pokeFolder = findNode(solJson.root, (n) => n.id === 'folder-pokemon' && n.kind === 'folder');
    expect(pokeFolder).not.toBeNull();
    expect(pokeFolder?.children?.map((c) => c.id)).toContain('file-page-pokearena');

    const roomRes = await handleRequest(
      new Request('https://example.workers.dev/api/pokearena/room?room=ARENA01'),
      env,
    );
    expect(roomRes.status).toBe(200);
    const roomData = (await roomRes.json()) as { room: PokeArenaRoomSnapshot };
    expect(roomData.room.roomId).toBe('ARENA01');
    expect(roomData.room.phase).toBe('lobby');
    expect(roomData.room.rules.regulation).toBe('reg_m_d');
    expect(roomData.room.rules.turnTimerSec).toBe(45);
    expect(roomData.room.rules.previewTimerSec).toBe(90);
    expect(roomData.room.rules.playerTimerSec).toBe(420);
    expect(roomData.room.rules.totalTimerSec).toBe(1200);
    expect(roomData.room.rules.allowMega).toBe(true);
    expect(roomData.room.rules.allowTera).toBe(false);
    expect(roomData.room.rules.itemClause).toBe(true);
  });

  it('enforces Regulation Set M-D species/item validation and official match clocks server-side', async () => {
    const { roomDo, attachSocket } = createArenaHarness();
    await roomDo.fetch(new Request('https://example.workers.dev/api/pokearena/room?room=REGMD1'));

    const p1 = attachSocket('md-1', 'ChampRed', 'spectator');
    const p2 = attachSocket('md-2', 'ChampBlue', 'spectator');
    await p1.sendCmd({ type: 'arena_join_seat', seat: 1 });
    await p2.sendCmd({ type: 'arena_join_seat', seat: 2 });

    await p1.sendCmd({
      type: 'arena_update_rules',
      rules: { ...DEFAULT_POKEARENA_RULES, teamSize: 3 },
    });

    // Reject Mewtwo (ineligible under Reg M-D) when readying up
    await p1.sendCmd({
      type: 'arena_submit_team',
      slots: [
        buildTestSlot('bad-1', 150, 'mewtwo', 'UBER', 680, 'leftovers'),
        buildTestSlot('bad-2', 485, 'heatran', 'UBER', 600, 'heatranite'),
        buildTestSlot('bad-3', 978, 'tatsugiri', 'UU', 475, 'tatsugirinite'),
      ],
    });
    await p1.sendCmd({ type: 'arena_set_ready', ready: true });
    expect(p1.sent.some((ev) => ev.type === 'arena_error')).toBe(true);

    // Legal Regulation Set M-D squads pass server validation
    await p1.sendCmd({
      type: 'arena_submit_team',
      slots: [
        buildTestSlot('md1-a', 485, 'heatran', 'UBER', 600, 'heatranite'),
        buildTestSlot('md1-b', 978, 'tatsugiri', 'UU', 475, 'tatsugirinite'),
        buildTestSlot('md1-c', 658, 'greninja', 'OU', 530, 'focus-sash'),
      ],
    });
    await p2.sendCmd({
      type: 'arena_submit_team',
      slots: [
        buildTestSlot('md2-a', 380, 'latias', 'UBER', 600, 'latiasite'),
        buildTestSlot('md2-b', 381, 'latios', 'UBER', 600, 'latiosite'),
        buildTestSlot('md2-c', 977, 'dondozo', 'OU', 530, 'leftovers'),
      ],
    });

    await p1.sendCmd({ type: 'arena_set_ready', ready: true });
    await p2.sendCmd({ type: 'arena_set_ready', ready: true });
    await p1.sendCmd({ type: 'arena_start' });

    const lastSyncP1 = [...p1.sent].reverse().find((ev) => ev.type === 'arena_room_sync') as Extract<
      PokeArenaServerEvent,
      { type: 'arena_room_sync' }
    >;
    expect(lastSyncP1.room.phase).toBe('battle');
    expect(lastSyncP1.room.battle?.phase).toBe('preview');
    expect(lastSyncP1.room.battle?.p1.remainingPlayerTimeMs).toBe(420_000);
    expect(lastSyncP1.room.deadlineMs).not.toBeNull();
  });

  it('masks Blind Preset teams, hides uncommitted battle actions, and arbitrates Snake Draft turns', async () => {
    const { roomDo, attachSocket } = createArenaHarness();
    await roomDo.fetch(new Request('https://example.workers.dev/api/pokearena/room?room=ARENA02'));

    const p1 = attachSocket('owner-1', 'Ash', 'spectator');
    const p2 = attachSocket('owner-2', 'Gary', 'spectator');
    await p1.sendCmd({ type: 'arena_join_seat', seat: 1 });
    await p2.sendCmd({ type: 'arena_join_seat', seat: 2 });

    await p1.sendCmd({
      type: 'arena_update_rules',
      rules: {
        ...DEFAULT_POKEARENA_RULES,
        regulation: 'custom',
        teamSize: 3,
        tierMode: 'same_tier',
        sameTier: 'STANDARD',
        draftMode: 'blind_preset',
        openTeamSheet: false,
      },
    });

    const team1: PokeArenaSlotConfig[] = [
      buildTestSlot('p1-1', 25, 'pikachu', 'OU', 520, 'light-ball'),
      buildTestSlot('p1-2', 94, 'gengar', 'UU', 500, 'focus-sash'),
      buildTestSlot('p1-3', 59, 'arcanine', 'OU', 555, 'leftovers'),
    ];
    const team2: PokeArenaSlotConfig[] = [
      buildTestSlot('p2-1', 135, 'jolteon', 'OU', 525, 'choice-specs'),
      buildTestSlot('p2-2', 65, 'alakazam', 'UU', 500, 'life-orb'),
      buildTestSlot('p2-3', 130, 'gyarados', 'OU', 540, 'rocky-helmet'),
    ];

    await p1.sendCmd({ type: 'arena_submit_team', slots: team1 });
    await p2.sendCmd({ type: 'arena_submit_team', slots: team2 });

    const lastSyncP2 = () =>
      [...p2.sent].reverse().find((ev) => ev.type === 'arena_room_sync') as Extract<
        PokeArenaServerEvent,
        { type: 'arena_room_sync' }
      >;

    expect(lastSyncP2().room.seat1?.teamValid).toBe(true);
    expect(lastSyncP2().room.seat1Slots).toEqual([]);
    expect(lastSyncP2().room.seat2Slots).toHaveLength(3);

    await p1.sendCmd({ type: 'arena_set_ready', ready: true });
    await p2.sendCmd({ type: 'arena_set_ready', ready: true });
    await p1.sendCmd({ type: 'arena_start' });
    expect(lastSyncP2().room.phase).toBe('battle');
    expect(lastSyncP2().room.battle?.phase).toBe('preview');

    await p1.sendCmd({ type: 'arena_battle_action', action: { type: 'lead', partyIndex: 1 } });
    expect(lastSyncP2().room.battle?.p1.pendingAction).toEqual({ type: 'lead', partyIndex: -1 });
    expect(lastSyncP2().room.battle?.p1.party[0]?.moves).toEqual([]);

    await p2.sendCmd({ type: 'arena_battle_action', action: { type: 'lead', partyIndex: 0 } });
    expect(lastSyncP2().room.battle?.phase).toBe('battle');
    expect(lastSyncP2().room.battle?.turn).toBe(1);

    await p1.sendCmd({ type: 'arena_battle_action', action: { type: 'move', moveIndex: 0 } });
    expect(lastSyncP2().room.battle?.p1.pendingAction).toEqual({ type: 'lead', partyIndex: -1 });

    await p2.sendCmd({ type: 'arena_battle_action', action: { type: 'forfeit' } });
    expect(lastSyncP2().room.phase).toBe('match_over');
    expect(lastSyncP2().room.seat1?.wins).toBe(1);

    // Draft-mode room enforces turn order and rejects non-PokeArena DO leakage
    const draftHarness = createArenaHarness();
    await draftHarness.roomDo.fetch(new Request('https://example.workers.dev/api/pokearena/room?room=DRAFT1'));
    const d1 = draftHarness.attachSocket('d1', 'Red', 'spectator');
    const d2 = draftHarness.attachSocket('d2', 'Blue', 'spectator');
    await d1.sendCmd({ type: 'arena_join_seat', seat: 1 });
    await d2.sendCmd({ type: 'arena_join_seat', seat: 2 });
    await d1.sendCmd({
      type: 'arena_update_rules',
      rules: {
        ...DEFAULT_POKEARENA_RULES,
        regulation: 'custom',
        teamSize: 3,
        tierMode: 'free_open',
        draftMode: 'snake_draft',
        firstPickPolicy: 'seat1_first',
        bansPerSide: 1,
      },
    });
    await d1.sendCmd({ type: 'arena_set_ready', ready: true });
    await d2.sendCmd({ type: 'arena_set_ready', ready: true });
    await d1.sendCmd({ type: 'arena_start' });

    // Out-of-turn ban by Seat 2 emits arena_error
    await d2.sendCmd({ type: 'arena_draft_ban', dexId: 150, name: 'mewtwo' });
    expect(d2.sent.some((ev) => ev.type === 'arena_error')).toBe(true);

    await d1.sendCmd({ type: 'arena_draft_ban', dexId: 150, name: 'mewtwo' });
    await d2.sendCmd({ type: 'arena_draft_ban', dexId: 384, name: 'rayquaza' });
    // Picking banned Mewtwo emits arena_error
    await d1.sendCmd({
      type: 'arena_draft_pick',
      slot: buildTestSlot('d1-ban-try', 150, 'mewtwo', 'UBER', 680, 'leftovers'),
    });
    expect(d1.sent.some((ev) => ev.type === 'arena_error')).toBe(true);

    // Ranked PvP isolation check on a fresh DO storage without pokearena_room
    const pvpHarness = createArenaHarness();
    const unknownWs = {
      deserializeAttachment: () => ({ clientId: 'r1', trainerName: 'RankedPlayer' }),
      send: () => {},
    } as unknown as WebSocket;
    await pvpHarness.roomDo.webSocketMessage(unknownWs, JSON.stringify({ type: 'ping' }));
    expect(pvpHarness.store.has('pokearena_room')).toBe(false);
  });
});

describe('Community Events Module (D1 Events & Quests)', () => {
  it('exposes Events.tsx in GET /api/solution and auto-seeds Beginner Event (+100k yen + 1 Tower Ticket) with single-claim protection', async () => {
    const env = createMockEnv();

    const solRes = await handleRequest(new Request('https://example.workers.dev/api/solution'), env);
    expect(solRes.status).toBe(200);
    const solJson = (await solRes.json()) as SolutionResponse;
    expect(findNode(solJson.root, (n) => n.id === 'folder-events')).toBeNull();
    const pokeFolder = findNode(solJson.root, (n) => n.id === 'folder-pokemon' && n.kind === 'folder');
    expect(pokeFolder?.children?.map((c) => c.id)).toContain('file-page-events');
    const eventsNode = findNode(solJson.root, (n) => n.id === 'file-page-events');
    expect(eventsNode?.name).toBe('Events.tsx');

    // Guest loads initial events -> auto-seeds newbie-welcome-pack
    const listRes = await handleRequest(
      new Request('https://example.workers.dev/api/events?guestId=newbie-guest-1'),
      env,
    );
    expect(listRes.status).toBe(200);
    const overview = (await listRes.json()) as CommunityEventsOverviewResponse;
    expect(overview.isAdmin).toBe(false);
    const starterEvent = overview.events.find((e) => e.id === 'newbie-welcome-pack');
    expect(starterEvent).toBeDefined();
    expect(starterEvent!.directReward).toEqual({ pokemonYen: 100_000, towerTickets: 1 });
    expect(starterEvent!.canClaimDirect).toBe(true);
    expect(starterEvent!.quests).toHaveLength(3);

    // Direct gift claim adds +100,000 ¥ and +1 tower-ticket directly into D1 trainer
    const claimRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'newbie-guest-1',
          eventId: 'newbie-welcome-pack',
          claimKey: 'direct',
        }),
      }),
      env,
    );
    expect(claimRes.status).toBe(200);
    const claimJson = (await claimRes.json()) as CommunityEventClaimResponse;
    expect(claimJson.ok).toBe(true);
    expect(claimJson.overview.playerSummary.towerTickets).toBe(1);
    expect(claimJson.overview.playerSummary.pokemonYen).toBeGreaterThanOrEqual(100_000);
    expect(claimJson.overview.events[0]?.directClaimed).toBe(true);

    // Verify trainer state in D1 reflects the exact ticket + yen bonus
    const trainerRes = await handleRequest(
      new Request('https://example.workers.dev/api/pokemon/state?guestId=newbie-guest-1'),
      env,
    );
    const trainerJson = (await trainerRes.json()) as {
      state: { yen: number; bag: { items?: Record<string, number> } };
    };
    expect(trainerJson.state.bag.items?.['tower-ticket']).toBe(1);
    expect(trainerJson.state.yen).toBeGreaterThanOrEqual(100_000);

    // Double claim rejected cleanly
    const dupRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'newbie-guest-1',
          eventId: 'newbie-welcome-pack',
          claimKey: 'direct',
        }),
      }),
      env,
    );
    expect(dupRes.status).toBe(400);

    // Incomplete quest claim rejected
    const incompleteQuest = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'newbie-guest-1',
          eventId: 'newbie-welcome-pack',
          claimKey: 'quest:q-starter',
        }),
      }),
      env,
    );
    expect(incompleteQuest.status).toBe(400);

    // Choose starter -> quest:q-starter becomes claimable!
    await handleRequest(
      new Request('https://example.workers.dev/api/pokemon/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'newbie-guest-1',
          action: { type: 'choose_starter', starterId: 'charmander' },
        }),
      }),
      env,
    );
    const claimStarterQuest = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'newbie-guest-1',
          eventId: 'newbie-welcome-pack',
          claimKey: 'quest:q-starter',
        }),
      }),
      env,
    );
    expect(claimStarterQuest.status).toBe(200);
    const questJson = (await claimStarterQuest.json()) as CommunityEventClaimResponse;
    expect(questJson.ok).toBe(true);
    expect(questJson.overview.events[0]?.quests.find((q) => q.id === 'q-starter')?.claimed).toBe(true);
  });

  it('restricts Admin D1 Event creation/toggle/deletion to admin accounts and disburses Garden VND & custom Quests', async () => {
    const env = createMockEnv();

    // Non-admin blocked from creating events
    const unauthAdmin = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Unauthorized Event',
          description: 'Nope',
          category: 'gift',
          directReward: { pokemonYen: 1000 },
        }),
      }),
      env,
    );
    expect(unauthAdmin.status).toBe(403);

    // Authenticated non-realkhoa account (including 'admin') is also blocked
    const regOther = await handleRequest(
      new Request('https://example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'admin',
          email: 'other@averoverse.test',
          password: 'Password123!',
          displayName: 'Other User',
        }),
      }),
      env,
    );
    expect(regOther.status).toBe(201);
    const otherData = (await regOther.json()) as { token: string };
    const otherHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${otherData.token}`,
    };

    const otherOverviewRes = await handleRequest(
      new Request('https://example.workers.dev/api/events', { headers: otherHeaders }),
      env,
    );
    expect(otherOverviewRes.status).toBe(200);
    const otherOverview = (await otherOverviewRes.json()) as CommunityEventsOverviewResponse;
    expect(otherOverview.isAdmin).toBe(false);

    const otherSaveRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/save', {
        method: 'POST',
        headers: otherHeaders,
        body: JSON.stringify({
          title: 'Other Admin Event',
          description: 'Blocked',
          category: 'gift',
          directReward: { pokemonYen: 1000 },
        }),
      }),
      env,
    );
    expect(otherSaveRes.status).toBe(403);

    const otherToggleRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/toggle', {
        method: 'POST',
        headers: otherHeaders,
        body: JSON.stringify({ eventId: 'newbie-welcome-pack', enabled: false }),
      }),
      env,
    );
    expect(otherToggleRes.status).toBe(403);

    const otherDelRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/newbie-welcome-pack', {
        method: 'DELETE',
        headers: otherHeaders,
      }),
      env,
    );
    expect(otherDelRes.status).toBe(403);

    // Register realkhoa (strict Event Admin)
    const regAdmin = await handleRequest(
      new Request('https://example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'realkhoa',
          email: 'khoa@averoverse.test',
          password: 'Password123!',
          displayName: 'Khoa Admin',
        }),
      }),
      env,
    );
    expect(regAdmin.status).toBe(201);
    const regData = (await regAdmin.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regData.token}`,
    };

    const createRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/save', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          slug: 'bistro-festival',
          title: 'Bistro Festival Gift',
          subtitle: 'Nhận 88,000đ VNĐ + Quest Bistro',
          description: 'Sự kiện đồng hành Bistro và Nông trại.',
          category: 'hybrid',
          badgeText: 'FESTIVAL',
          bannerTone: 'success',
          directReward: { gardenVnd: 88_000, pokemonYen: 20_000 },
          quests: [
            {
              id: 'q-visit',
              title: 'Điểm danh Bistro',
              metric: 'always_ready',
              target: 1,
              reward: { towerTickets: 2 },
            },
          ],
          completionBonus: { pokemonBp: 15 },
        }),
      }),
      env,
    );
    expect(createRes.status).toBe(200);
    const createData = (await createRes.json()) as {
      ok: boolean;
      eventId: string;
      overview: CommunityEventsOverviewResponse;
    };
    expect(createData.ok).toBe(true);
    expect(createData.overview.isAdmin).toBe(true);
    expect(createData.overview.events.some((e) => e.id === 'bistro-festival')).toBe(true);

    // Player claims the newly saved DB event's direct gift -> receives 88,000 VND & 20,000 ¥
    const playerClaim = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'fest-player-1',
          eventId: 'bistro-festival',
          claimKey: 'direct',
        }),
      }),
      env,
    );
    expect(playerClaim.status).toBe(200);
    const playerClaimJson = (await playerClaim.json()) as CommunityEventClaimResponse;
    expect(playerClaimJson.overview.playerSummary.gardenVnd).toBeGreaterThanOrEqual(88_000);
    expect(playerClaimJson.overview.playerSummary.pokemonYen).toBeGreaterThanOrEqual(20_000);

    // Complete always_ready quest -> unlock completion bonus!
    const qClaim = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'fest-player-1',
          eventId: 'bistro-festival',
          claimKey: 'quest:q-visit',
        }),
      }),
      env,
    );
    expect(qClaim.status).toBe(200);
    const bonusClaim = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'fest-player-1',
          eventId: 'bistro-festival',
          claimKey: 'bonus',
        }),
      }),
      env,
    );
    expect(bonusClaim.status).toBe(200);
    const bonusJson = (await bonusClaim.json()) as CommunityEventClaimResponse;
    expect(bonusJson.overview.playerSummary.pokemonBp).toBe(15);
    expect(bonusJson.overview.playerSummary.towerTickets).toBe(2);

    // Admin disables & deletes event
    const toggleRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/toggle', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ eventId: 'bistro-festival', enabled: false }),
      }),
      env,
    );
    expect(toggleRes.status).toBe(200);

    const delRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/bistro-festival', {
        method: 'DELETE',
        headers: authHeaders,
      }),
      env,
    );
    expect(delRes.status).toBe(200);
    const delJson = (await delRes.json()) as { ok: boolean; overview: CommunityEventsOverviewResponse };
    expect(delJson.overview.events.some((e) => e.id === 'bistro-festival')).toBe(false);
  });

  it('supports repeatable daily events that reset at 00:00 UTC+7 while preventing same-day duplicate claims', async () => {
    const env = createMockEnv();
    const player = {
      ownerId: 'guest:daily-tester-1',
      username: 'guest:daily-tester-1',
      displayName: 'Daily Tester',
      isAuthenticated: false,
    };

    const saved = await saveCommunityEvent(env.DB, 'realkhoa', {
      slug: 'daily-checkin',
      title: 'Daily Check-in Gift',
      subtitle: 'Claim 15,000 Yen each day',
      description: 'Repeatable daily check-in reward reset at midnight Vietnam time.',
      category: 'gift',
      repeatCycle: 'daily',
      badgeText: 'DAILY',
      bannerTone: 'info',
      directReward: { pokemonYen: 15_000 },
      quests: [],
    });
    expect(saved.ok).toBe(true);
    expect(saved.eventId).toBe('daily-checkin');

    const day1Ms = Date.parse('2026-12-03T10:00:00+07:00');
    const day1Claim = await claimCommunityEventReward(
      env.DB,
      player,
      'daily-checkin',
      'direct',
      false,
      day1Ms,
    );
    expect(day1Claim.ok).toBe(true);
    const evDay1 = day1Claim.overview.events.find((e) => e.id === 'daily-checkin');
    expect(evDay1?.repeatCycle).toBe('daily');
    expect(evDay1?.cycleKey).toBe('daily:2026-12-03');
    expect(evDay1?.directClaimed).toBe(true);
    expect(evDay1?.canClaimDirect).toBe(false);
    const yenAfterDay1 = day1Claim.overview.playerSummary.pokemonYen;
    expect(yenAfterDay1).toBeGreaterThanOrEqual(15_000);

    // Same UTC+7 calendar day cannot claim twice
    const day1LaterMs = Date.parse('2026-12-03T23:50:00+07:00');
    const dupDay1 = await claimCommunityEventReward(
      env.DB,
      player,
      'daily-checkin',
      'direct',
      false,
      day1LaterMs,
    );
    expect(dupDay1.ok).toBe(false);

    // Crossing 00:00 UTC+7 resets the daily cycle cleanly
    const day2Ms = Date.parse('2026-12-04T00:05:00+07:00');
    const day2Overview = await getCommunityEventsOverview(env.DB, player, false, day2Ms);
    const evDay2Before = day2Overview.events.find((e) => e.id === 'daily-checkin');
    expect(evDay2Before?.cycleKey).toBe('daily:2026-12-04');
    expect(evDay2Before?.directClaimed).toBe(false);
    expect(evDay2Before?.canClaimDirect).toBe(true);

    const day2Claim = await claimCommunityEventReward(
      env.DB,
      player,
      'daily-checkin',
      'direct',
      false,
      day2Ms,
    );
    expect(day2Claim.ok).toBe(true);
    expect(day2Claim.overview.events.find((e) => e.id === 'daily-checkin')?.directClaimed).toBe(true);
    expect(day2Claim.overview.playerSummary.pokemonYen).toBe(yenAfterDay1 + 15_000);
  });

  it('auto-seeds Battle Tower Conquest with diverse F1-F100 gifts, endless 100+ Yen/BP scaling, +1 Ticket per 10F, +1 Master Ball per 50F, and respects admin deletion', async () => {
    const env = createMockEnv();

    // Seed trainer at Tower F155
    await env.DB.prepare(
      'INSERT INTO pokemon_trainers (owner_id, username, display_name, state_json, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)',
    )
      .bind(
        'tower-climber-1',
        'tower-climber-1',
        'Tower Climber',
        JSON.stringify({
          starterChosen: true,
          battleTowerBest: 155,
          yen: 0,
          battlePoints: 0,
          bag: { redBall: 0, masterBall: 0, items: {} },
          party: [{ dexId: 25, name: 'pikachu', level: 100 }],
        }),
        '2026-12-03T01:00:00Z',
      )
      .run();

    // Initial GET seeds newbie-welcome-pack (sort_order=1) and tower-conquest (sort_order=2)
    const listRes = await handleRequest(
      new Request('https://example.workers.dev/api/events?guestId=tower-climber-1'),
      env,
    );
    expect(listRes.status).toBe(200);
    const overview = (await listRes.json()) as CommunityEventsOverviewResponse;
    expect(overview.events[0]?.id).toBe('newbie-welcome-pack');
    const towerEvent = overview.events.find((e) => e.id === 'tower-conquest');
    expect(towerEvent).toBeDefined();
    expect(towerEvent!.quests.some((q) => q.id === 'q-tower-f1')).toBe(true);
    expect(towerEvent!.quests.some((q) => q.id === 'q-tower-f50' && q.reward.masterBalls === 1)).toBe(true);
    expect(towerEvent!.quests.some((q) => q.id === 'q-tower-f100' && q.reward.masterBalls === 1)).toBe(true);
    // battleTowerBest=155 -> lookahead horizon ceil((155+50)/50)*50 = 250
    expect(towerEvent!.quests.some((q) => q.id === 'q-tower-f110' && q.canClaim)).toBe(true);
    expect(towerEvent!.quests.some((q) => q.id === 'q-tower-f150' && q.canClaim)).toBe(true);
    expect(towerEvent!.quests.some((q) => q.id === 'q-tower-f250' && !q.completed)).toBe(true);

    // Claim F50 diverse milestone -> +60k Yen, +25 BP, +1 Tower Ticket, +1 Master Ball, 3x Nugget
    const claimF50 = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'tower-climber-1',
          eventId: 'tower-conquest',
          claimKey: 'quest:q-tower-f50',
        }),
      }),
      env,
    );
    expect(claimF50.status).toBe(200);

    // Claim endless F110 milestone -> +45k Yen, +11 BP, +1 Tower Ticket (no Master Ball, no extra items)
    const claimF110 = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'tower-climber-1',
          eventId: 'tower-conquest',
          claimKey: 'quest:q-tower-f110',
        }),
      }),
      env,
    );
    expect(claimF110.status).toBe(200);
    const f110Json = (await claimF110.json()) as CommunityEventClaimResponse;
    expect(f110Json.reward).toEqual({
      pokemonYen: 45_000,
      pokemonBp: 11,
      towerTickets: 1,
    });

    // Claim endless F150 milestone -> +65k Yen, +15 BP, +1 Tower Ticket, +1 Master Ball
    const claimF150 = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'tower-climber-1',
          eventId: 'tower-conquest',
          claimKey: 'quest:q-tower-f150',
        }),
      }),
      env,
    );
    expect(claimF150.status).toBe(200);

    // Verify trainer wallet totals: 60k + 45k + 65k = 170k Yen, 25+11+15 = 51 BP, 3 tickets, 2 Master Balls
    const stateRes = await handleRequest(
      new Request('https://example.workers.dev/api/pokemon/state?guestId=tower-climber-1'),
      env,
    );
    const stateJson = (await stateRes.json()) as {
      state: {
        yen: number;
        battlePoints: number;
        bag: { masterBall?: number; items?: Record<string, number> };
      };
    };
    expect(stateJson.state.yen).toBe(170_000);
    expect(stateJson.state.battlePoints).toBe(51);
    expect(stateJson.state.bag.masterBall).toBe(2);
    expect(stateJson.state.bag.items?.['tower-ticket']).toBe(3);
    expect(stateJson.state.bag.items?.nugget).toBe(3);

    // F160 is locked when battleTowerBest === 155 -> 400
    const claimF160 = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestId: 'tower-climber-1',
          eventId: 'tower-conquest',
          claimKey: 'quest:q-tower-f160',
        }),
      }),
      env,
    );
    expect(claimF160.status).toBe(400);

    // Admin realkhoa deletes tower-conquest -> remains absent on next GET /api/events (seed table prevents resurrection)
    const regAdmin = await handleRequest(
      new Request('https://example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'realkhoa',
          email: 'khoa-tower@averoverse.test',
          password: 'Password123!',
          displayName: 'Khoa Admin',
        }),
      }),
      env,
    );
    const regJson = (await regAdmin.json()) as { token: string };
    const delRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/tower-conquest', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${regJson.token}` },
      }),
      env,
    );
    expect(delRes.status).toBe(200);

    const afterDeleteRes = await handleRequest(
      new Request('https://example.workers.dev/api/events?guestId=tower-climber-1'),
      env,
    );
    const afterDeleteJson = (await afterDeleteRes.json()) as CommunityEventsOverviewResponse;
    expect(afterDeleteJson.events.some((e) => e.id === 'tower-conquest')).toBe(false);
  });

  it('exposes full cross-game Event Catalog, disburses Pokémon/Garden/Bistro/Mutant/Stock rewards, and restricts admin inspect & direct grant strictly to realkhoa', async () => {
    const env = createMockEnv();

    // 1. Public catalog endpoint exposes metrics & cross-game items/seeds/charms
    const catRes = await handleRequest(new Request('https://example.workers.dev/api/events/catalog'), env);
    expect(catRes.status).toBe(200);
    const catalog = (await catRes.json()) as EventCatalogResponse;
    expect(catalog.questMetrics.length).toBeGreaterThanOrEqual(45);
    expect(catalog.pokemonItems.some((i) => i.key === 'rare-candy')).toBe(true);
    expect(catalog.pokemonBerries.some((b) => b.key === 'sitrus-berry')).toBe(true);
    expect(catalog.pokemonCharms).toHaveLength(3);
    expect(catalog.gardenItems.some((g) => g.key === 'baseFertilizer')).toBe(true);
    expect(catalog.flowerSeeds.some((f) => f.key === 'rose')).toBe(true);
    expect(catalog.mutantSeeds.some((m) => m.key === 'carrot')).toBe(true);
    expect(catalog.mutantSupplies.some((m) => m.key === 'compost')).toBe(true);
    expect(catalog.mutantTools.some((m) => m.key === 'autoWater')).toBe(true);

    // Register admin realkhoa & regular player alice
    const regAdmin = await handleRequest(
      new Request('https://example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'realkhoa',
          email: 'khoa-all@averoverse.test',
          password: 'Password123!',
          displayName: 'Khoa',
        }),
      }),
      env,
    );
    const adminToken = ((await regAdmin.json()) as { token: string }).token;
    const adminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` };

    const regAlice = await handleRequest(
      new Request('https://example.workers.dev/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'alice',
          email: 'alice@averoverse.test',
          password: 'Password123!',
          displayName: 'Alice',
        }),
      }),
      env,
    );
    const aliceToken = ((await regAlice.json()) as { token: string }).token;
    const aliceHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` };

    // Non-realkhoa cannot inspect or directly grant
    const aliceInspect = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/player?target=alice', {
        headers: { Authorization: `Bearer ${aliceToken}` },
      }),
      env,
    );
    expect(aliceInspect.status).toBe(403);

    const aliceGrant = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/grant', {
        method: 'POST',
        headers: aliceHeaders,
        body: JSON.stringify({ target: 'alice', reward: { pokemonYen: 9999 } }),
      }),
      env,
    );
    expect(aliceGrant.status).toBe(403);

    // 2. realkhoa creates a Cross-Game Event touching ALL games
    const saveCrossRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/save', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          slug: 'omni-game-festival',
          title: 'Omni Festival',
          description: 'Cross-game mega test event.',
          category: 'hybrid',
          directReward: {
            greatBalls: 4,
            pokemonPotions: 2,
            pokemonBerries: { 'sitrus-berry': 3 },
            pokemonUnlockCharms: ['exp-charm'],
            pokemonGrants: [{ dexId: 25, name: 'pikachu', types: ['electric'], level: 12, isShiny: true }],
            gardenVnd: 25_000,
            gardenInventory: { baseFertilizer: 5 },
            bistroGachaTickets: 2,
            bistroXp: 120,
            flowerSeeds: { rose: 3 },
            mutantCoins: 7_500,
            mutantSeeds: { carrot: 4 },
            mutantSupplies: { compost: 2 },
            mutantTools: { autoWater: 1 },
            stockCashVnd: 1_500_000,
          },
          quests: [
            {
              id: 'q-mutant-coins',
              title: 'Reach 7,500 Mutant Coins',
              metric: 'mutant_coins',
              target: 7500,
              reward: { amulet: 0, pokemonBp: 15 } as unknown,
            },
          ],
        }),
      }),
      env,
    );
    expect(saveCrossRes.status).toBe(200);

    // Alice claims direct cross-game bundle -> credits all 4 game stores
    const claimCrossRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/claim', {
        method: 'POST',
        headers: aliceHeaders,
        body: JSON.stringify({ eventId: 'omni-game-festival', claimKey: 'direct' }),
      }),
      env,
    );
    expect(claimCrossRes.status).toBe(200);
    const claimCross = (await claimCrossRes.json()) as CommunityEventClaimResponse;
    expect(claimCross.ok).toBe(true);
    expect(claimCross.overview.playerSummary.mutantCoins).toBe(7530);
    expect(claimCross.overview.playerSummary.gardenVnd).toBeGreaterThanOrEqual(25_000);
    expect(claimCross.overview.playerSummary.stockCashVnd).toBeGreaterThanOrEqual(1_500_000);
    // Mutant quest should immediately evaluate >= 7500 and become claimable!
    const omniEv = claimCross.overview.events.find((e) => e.id === 'omni-game-festival');
    expect(omniEv?.quests[0]?.completed).toBe(true);
    expect(omniEv?.quests[0]?.canClaim).toBe(true);

    // 3. realkhoa inspects Alice across all games & directly grants extra Pokémon BP + Bistro tickets
    const inspectAliceRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/player?target=alice', {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      env,
    );
    expect(inspectAliceRes.status).toBe(200);
    const aliceSnap = (await inspectAliceRes.json()) as AdminPlayerInspectResponse;
    expect(aliceSnap.ok).toBe(true);
    expect(aliceSnap.player?.pokemon.hasExpCharm).toBe(true);
    expect(aliceSnap.player?.pokemon.partyCount).toBe(1);
    expect(aliceSnap.player?.garden.balanceVnd).toBeGreaterThanOrEqual(725_000);
    expect(aliceSnap.player?.garden.staffCount).toBeGreaterThanOrEqual(4);
    expect(aliceSnap.player?.garden.restaurantLevel).toBeGreaterThanOrEqual(2);
    expect(aliceSnap.player?.mutant.coins).toBe(7530);
    expect(aliceSnap.player?.stock?.cashVnd).toBeGreaterThanOrEqual(1_500_000);

    const directGrantRes = await handleRequest(
      new Request('https://example.workers.dev/api/events/admin/grant', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          target: 'alice',
          reward: { pokemonBp: 35, mutantCoins: 2500 },
          note: 'Admin bonus gift',
        }),
      }),
      env,
    );
    expect(directGrantRes.status).toBe(200);
    const grantJson = (await directGrantRes.json()) as AdminDirectGrantResponse;
    expect(grantJson.ok).toBe(true);
    expect(grantJson.player?.pokemon.battlePoints).toBe(35);
    expect(grantJson.player?.mutant.coins).toBe(10_030);
  });
});
