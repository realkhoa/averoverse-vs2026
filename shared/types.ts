/**
 * @file shared/types.ts
 * @brief Shared TypeScript contracts between the React frontend and Cloudflare Worker backend.
 */

import type { BistroLayoutState } from '../src/restaurant/bistroSpatialEngine';
import type { StaffStatKey } from '../src/restaurant/staffSystem';

/**
 * @brief Node kind inside the Visual Studio Solution Explorer tree.
 */
export type SolutionNodeKind = 'solution' | 'project' | 'folder' | 'file';

/**
 * @brief Represents a single node in the Solution Explorer hierarchy.
 */
export interface SolutionNode {
  /** Unique identifier of the node. */
  id: string;
  /** Display name shown in Solution Explorer. */
  name: string;
  /** Structural kind of the node. */
  kind: SolutionNodeKind;
  /** Optional language or file extension hint (e.g. 'cs', 'ts', 'tsx', 'csproj', 'json'). */
  language?: string;
  /** Relative path within the solution. */
  path: string;
  /** Optional file content for leaf nodes. */
  content?: string;
  /** Key-value metadata displayed in the Visual Studio Properties window. */
  properties: Record<string, string>;
  /** Nested child nodes. */
  children?: SolutionNode[];
}

/**
 * @brief Severity level for an Error List diagnostic entry.
 */
export type DiagnosticSeverity = 'error' | 'warning' | 'message';

/**
 * @brief Represents an item in the Visual Studio Error List tool window.
 */
export interface DiagnosticItem {
  /** Unique diagnostic identifier. */
  id: string;
  /** Severity classification. */
  severity: DiagnosticSeverity;
  /** Compiler or analyzer code (e.g. 'CS0168', 'CFW100'). */
  code: string;
  /** Human-readable diagnostic message. */
  description: string;
  /** Owning project name. */
  project: string;
  /** File path relative to the project. */
  file: string;
  /** 1-based line number. */
  line: number;
}

/**
 * @brief Payload returned by GET /api/health.
 */
export interface WorkerHealthResponse {
  /** Whether the worker is healthy. */
  ok: boolean;
  /** Service identifier. */
  service: string;
  /** Configured IDE shell version string. */
  ideVersion: string;
  /** Cloudflare edge datacenter IATA code. */
  colo: string;
  /** ISO-8601 server timestamp. */
  timestamp: string;
  /** Worker runtime environment name. */
  runtime: string;
}

/**
 * @brief Payload returned by GET /api/solution.
 */
export interface SolutionResponse {
  /** Solution display name. */
  solutionName: string;
  /** Root node of the solution tree. */
  root: SolutionNode;
  /** Active build configurations. */
  configurations: string[];
  /** Active target platforms. */
  platforms: string[];
  /** Initial diagnostic entries for Error List. */
  diagnostics: DiagnosticItem[];
}

/**
 * @brief Request body for POST /api/build.
 */
export interface BuildRequest {
  /** Selected configuration (e.g. 'Debug' or 'Release'). */
  configuration: string;
  /** Selected platform (e.g. 'Any CPU' or 'x64'). */
  platform: string;
  /** Build action ('Build' | 'Rebuild' | 'Clean'). */
  action: 'Build' | 'Rebuild' | 'Clean';
}

/**
 * @brief Response body returned by POST /api/build.
 */
export interface BuildResponse {
  /** Whether the build completed without errors. */
  succeeded: boolean;
  /** Elapsed time in milliseconds. */
  elapsedMs: number;
  /** Ordered log lines for the Output tool window. */
  outputLines: string[];
  /** Updated diagnostics list after build. */
  diagnostics: DiagnosticItem[];
}

/**
 * @brief Request body for POST /api/console.
 */
export interface ConsoleCommandRequest {
  /** Raw command text entered in Package Manager Console. */
  command: string;
}

/**
 * @brief Response body returned by POST /api/console.
 */
export interface ConsoleCommandResponse {
  /** Output lines produced by the command. */
  lines: string[];
  /** Whether the client should clear the console buffer. */
  clear?: boolean;
}

/**
 * @brief Public user profile returned by authentication endpoints.
 */
export interface AuthUser {
  /** Unique user identifier (UUID). */
  id: string;
  /** Unique username handle. */
  username: string;
  /** User email address. */
  email: string;
  /** Display name shown in the Visual Studio title bar. */
  displayName: string;
  /** ISO-8601 account creation timestamp. */
  createdAt: string;
}

/**
 * @brief Request payload for POST /api/auth/register.
 */
export interface AuthRegisterRequest {
  /** Desired username (3-24 alphanumeric/underscore/hyphen characters). */
  username: string;
  /** User email address. */
  email: string;
  /** Display name (optional; defaults to username). */
  displayName?: string;
  /** Plaintext password (minimum 6 characters; hashed with PBKDF2 on server). */
  password: string;
}

/**
 * @brief Request payload for POST /api/auth/login.
 */
export interface AuthLoginRequest {
  /** Username or email address. */
  identifier: string;
  /** Plaintext password. */
  password: string;
}

/**
 * @brief Response payload returned by /api/auth/* endpoints.
 */
export interface AuthResponse {
  /** Authenticated user profile, or null when signed out. */
  user: AuthUser | null;
  /** Signed HMAC session token for non-cookie clients (Bearer header or WebSocket query). */
  token?: string;
}

/**
 * @brief Represents a chat room stored in Cloudflare D1.
 */
export interface ChatRoom {
  /** URL-safe room identifier slug. */
  id: string;
  /** Display name of the room. */
  name: string;
  /** Username or label of the room creator. */
  createdBy: string;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** Whether joining this room requires a password. */
  hasPassword?: boolean;
}

/**
 * @brief Represents a currently connected user in a chat room.
 */
export interface ChatOnlineUser {
  /** Unique WebSocket client connection ID. */
  clientId: string;
  /** Username or guest handle. */
  username: string;
  /** Display name shown in the Online list. */
  displayName: string;
  /** Whether the user is signed in with a D1 account. */
  isAuthenticated: boolean;
}

/**
 * @brief Reference to a quoted parent message for inline replies.
 */
export interface ChatReplyRef {
  /** Target message ID being replied to. */
  id: string;
  /** Original sender display name. */
  sender: string;
  /** Original sender username. */
  username: string;
  /** Truncated preview text of the original message. */
  text: string;
}

/**
 * @brief Represents a real-time chat message broadcast over WebSocket.
 */
export interface ChatMessageItem {
  /** Unique message ID. */
  id: string;
  /** Target room ID. */
  roomId: string;
  /** Sender display name. */
  sender: string;
  /** Sender username handle. */
  username: string;
  /** Message body text. */
  text: string;
  /** ISO-8601 timestamp. */
  timestamp: string;
  /** Optional quoted parent message. */
  replyTo?: ChatReplyRef;
  /** Map of emoji string to list of usernames who reacted. */
  reactions?: Record<string, string[]>;
}

/**
 * @brief Discriminated union of WebSocket messages sent between ChatRoomDO and Chat.tsx.
 */
export type ChatSocketEvent =
  | { type: 'history'; messages: ChatMessageItem[] }
  | { type: 'presence'; users: ChatOnlineUser[] }
  | { type: 'message'; message: ChatMessageItem }
  | { type: 'reaction'; messageId: string; reactions: Record<string, string[]> }
  | { type: 'send'; text: string; replyTo?: ChatReplyRef }
  | { type: 'react'; messageId: string; emoji: string };

/**
 * @brief Represents a Vietnamese stock quote on the price board.
 */
export interface StockQuote {
  /** Ticker symbol (e.g. 'FPT', 'VCB', 'HPG'). */
  symbol: string;
  /** Exchange code ('HOSE' | 'HNX' | 'UPCOM'). */
  exchange: 'HOSE' | 'HNX' | 'UPCOM';
  /** Company short name. */
  name: string;
  /** Industry sector name. */
  sector: string;
  /** Reference price (thousand VND). */
  refPrice: number;
  /** Ceiling price (thousand VND). */
  ceilPrice: number;
  /** Floor price (thousand VND). */
  floorPrice: number;
  /** Latest matched price (thousand VND). */
  price: number;
  /** Absolute price change from reference. */
  change: number;
  /** Percentage change from reference. */
  changePct: number;
  /** Matched volume in shares. */
  volume: number;
  /** Best bid price. */
  bid1: number;
  /** Best ask price. */
  ask1: number;
  /** Optional real 3-level bid order book. */
  bids?: Array<{ price: number; vol: number }>;
  /** Optional real 3-level ask order book. */
  asks?: Array<{ price: number; vol: number }>;
  /** Price-to-Earnings ratio. */
  pe: number;
  /** Price-to-Book ratio. */
  pb: number;
  /** Earnings per share (VND). */
  eps: number;
  /** Return on equity (%). */
  roe: number;
  /** Market capitalization (billion VND). */
  marketCapB: number;
  /** Foreign buy volume (shares). */
  foreignBuy: number;
  /** Foreign sell volume (shares). */
  foreignSell: number;
  /** Foreign net buy/sell volume (shares). */
  foreignNet: number;
  /** 14-period Relative Strength Index. */
  rsi14: number;
}

/** @brief Supported chart intervals covering live minute bars (`1m`..`30m`) and daily/swing windows. */
export const STOCK_TIMEFRAMES = ['1m', '5m', '15m', '30m', '1D', '1W', '1M', '3M'] as const;

/** @brief Union of valid stock candlestick timeframes. */
export type StockTimeframe = (typeof STOCK_TIMEFRAMES)[number];

/**
 * @brief Type guard checking whether a string is a supported {@link StockTimeframe}.
 * @param val Raw timeframe string (e.g. from URL query parameters).
 * @return True if valid timeframe.
 */
export function isValidStockTimeframe(val: string | null | undefined): val is StockTimeframe {
  return Boolean(val && (STOCK_TIMEFRAMES as readonly string[]).includes(val));
}

/**
 * @brief OHLCV candlestick bar for stock charting.
 */
export interface StockCandle {
  /** Bar label or date (e.g. '11/15' or '14:15'). */
  time: string;
  /** Opening price. */
  open: number;
  /** Highest price. */
  high: number;
  /** Lowest price. */
  low: number;
  /** Closing price. */
  close: number;
  /** Bar volume. */
  volume: number;
}

/**
 * @brief Community post or news item from FireAnt or VOZ.
 */
export interface StockFeedItem {
  /** Unique feed item ID. */
  id: string;
  /** Source platform. */
  source: 'simplize' | 'vietstock' | 'cafef' | 'vneconomy' | 'fireant' | 'voz';
  /** Related ticker symbol. */
  symbol: string;
  /** Author or thread starter. */
  author: string;
  /** Headline or thread title. */
  title: string;
  /** Short excerpt. */
  summary: string;
  /** Market sentiment classification. */
  sentiment: 'bullish' | 'bearish' | 'neutral';
  /** Reply count. */
  replies: number;
  /** Like or upvote count. */
  likes: number;
  /** ISO-8601 timestamp. */
  publishedAt: string;
  /** Optional external link to original article or thread. */
  url?: string;
  /** Optional localized relative age label (e.g. '2 giờ trước'). */
  timeAgo?: string;
}

/**
 * @brief Payload returned by GET /api/stock/inspect.
 */
export interface StockInspectResponse {
  /** Detailed quote for the inspected symbol. */
  quote: StockQuote;
  /** Candlestick series for the requested timeframe. */
  candles: StockCandle[];
  /** Combined FireAnt & VOZ feed items. */
  feeds: StockFeedItem[];
  /** True when the quote originated from live VPS upstream rather than offline seed fallback. */
  isRealtime?: boolean;
  /** ISO-8601 timestamp when upstream data was fetched. */
  updatedAt?: string;
  /** Human-readable upstream source label. */
  source?: string;
}

/**
 * @brief Shared server world clock state for AveroVerse Garden.
 */
export interface GardenWorldInfo {
  /** Current shared server cycle (1-based). */
  cycle: number;
  /** Current shared server season. */
  season: 'rainy' | 'dry';
  /** Milliseconds remaining until the next 12-minute cycle. */
  remainingMs: number;
}

/**
 * @brief Summary of another player's garden shown in the Neighbors directory.
 */
export interface GardenNeighborSummary {
  ownerId: string;
  username: string;
  displayName: string;
  balanceVnd: number;
  unlockedPlots: number;
  plantedCount: number;
  restaurantLevel?: number;
  restaurantRating?: number;
  restaurantTotalServed?: number;
  restaurantMenuCount?: number;
  updatedAt: string;
}

export type RestaurantActionPayload =
  | { type: 'unlock_dish'; dishId: string }
  | { type: 'toggle_menu'; dishId: string }
  | { type: 'buy_ingredient'; itemId: string; qty: number }
  | { type: 'transfer_from_garden'; targetCropId?: string }
  | { type: 'refresh_candidates' }
  | { type: 'hire_staff'; candidateId: string }
  | { type: 'dismiss_staff'; staffId: string }
  | { type: 'train_staff'; staffId: string; stat: StaffStatKey }
  | { type: 'promote_staff'; staffId: string }
  | { type: 'toggle_auto_rotate_staff' }
  | { type: 'toggle_shift'; staffId: string }
  | { type: 'assign_staff_slot'; itemUid: string; slotIndex: number; staffId: string | null }
  | { type: 'upgrade_facility'; kind: 'table' | 'stove' | 'drinkBar' | 'fridge' }
  | { type: 'expand_floor' }
  | { type: 'claim_quest'; questId: string }
  | { type: 'toggle_auto_restock' }
  | { type: 'buy_decor'; decorId: string }
  | { type: 'buy_asset'; assetId: string }
  | { type: 'sell_asset'; assetId: string }
  | { type: 'set_operating_status'; status: 'OPEN' | 'CLOSED' }
  | { type: 'buy_surface'; surfaceId: string }
  | { type: 'apply_surface'; surfaceId: string }
  | { type: 'save_layout'; layout: BistroLayoutState }
  | {
      type: 'commit_build';
      layout: BistroLayoutState;
      pendingSales?: Record<string, number>;
      targetExpansionLevel?: number;
      desiredOperatingStatus?: 'OPEN' | 'CLOSED';
    }
  | { type: 'set_daily_special'; dishId: string | null }
  | { type: 'prioritize_order'; tableIndex: number }
  | { type: 'assist_table'; tableIndex: number }
  | { type: 'tick'; dt: number; isRushHour?: boolean };

export type GardenActionPayload =
  | { type: 'refill_water' }
  | { type: 'dig_well' }
  | { type: 'till_plot'; plotId: string }
  | { type: 'base_fertilize'; plotId: string }
  | { type: 'top_fertilize'; plotId: string }
  | { type: 'clear_pest'; plotId: string }
  | { type: 'thin_perennial_fruit'; plotId: string }
  | { type: 'water_plot'; plotId: string }
  | { type: 'plant_plot'; plotId: string; cropId: string; useNurseryTray?: boolean }
  | { type: 'harvest_plot'; plotId: string; forSeeds?: boolean }
  | { type: 'attach_plot'; plotId: string; kind: string }
  | {
      type: 'set_plot_worker_config';
      plotId: string;
      workerCropId?: string | null;
      workerHarvestMode?: 'sell' | 'seed';
    }
  | { type: 'buy_shop_item'; itemKey: string; qty?: number }
  | { type: 'buy_seed_packet'; cropId: string; large?: boolean }
  | { type: 'craft_mulch' }
  | { type: 'expand_plot'; zone: 'annual' | 'perennial' | 'wetland' }
  | { type: 'sell_shipping_bin' }
  | { type: 'transfer_to_fridge'; targetCropId?: string }
  | { type: 'hire_worker' }
  | { type: 'toggle_worker_task'; task: string }
  | { type: 'toggle_worker_auto_renew' }
  | { type: 'fish_pond_build' }
  | { type: 'fish_pond_treat' }
  | { type: 'fish_pond_pump' }
  | { type: 'fish_pond_season_water' }
  | { type: 'fish_pond_expand' }
  | { type: 'fish_pond_stock'; cageId: string; speciesId: string }
  | { type: 'fish_pond_feed'; cageId: string }
  | { type: 'fish_pond_harvest'; cageId: string }
  | { type: 'chicken_buy_materials' }
  | { type: 'chicken_build' }
  | { type: 'chicken_clean' }
  | { type: 'chicken_expand' }
  | { type: 'chicken_incubate' }
  | { type: 'chicken_stock'; slotId: string; flockType: 'layer_hen' | 'broiler_chicken'; useChicks?: boolean }
  | { type: 'chicken_feed'; slotId: string }
  | { type: 'chicken_harvest'; slotId: string }
  | { type: 'duck_buy_materials' }
  | { type: 'duck_build' }
  | { type: 'duck_clean' }
  | { type: 'duck_expand' }
  | { type: 'duck_incubate' }
  | { type: 'duck_stock'; slotId: string; flockType: 'layer_duck' | 'meat_duck'; useDucklings?: boolean }
  | { type: 'duck_feed'; slotId: string }
  | { type: 'duck_harvest'; slotId: string }
  | { type: 'cow_buy_materials' }
  | { type: 'cow_build' }
  | { type: 'cow_clean' }
  | { type: 'cow_expand' }
  | { type: 'cow_stock'; slotId: string; flockType: 'dairy_cow' | 'beef_cattle' }
  | { type: 'cow_feed'; slotId: string }
  | { type: 'cow_harvest'; slotId: string }
  | { type: 'cow_cheese_start'; targetKind: 'cow_butter' | 'mozzarella_cheese' | 'cheddar_cheese' | 'aged_cheese' }
  | { type: 'cow_cheese_harvest' }
  | { type: 'cow_cheese_auto'; targetKind: 'cow_butter' | 'mozzarella_cheese' | 'cheddar_cheese' | 'aged_cheese' | null }
  | { type: 'world_activity'; locationId: string; activityId: string }
  | { type: 'world_deploy_trap'; trapKind: 'crab_trap' | 'fish_trap' | 'cast_net' }
  | { type: 'world_collect_trap'; trapId: string }
  | { type: 'world_ship_bag'; itemId?: string }
  | { type: 'flower_buy_seed'; flowerId: string; qty?: number }
  | { type: 'flower_plant'; plotId: string; flowerId: string }
  | { type: 'flower_water'; plotId: string }
  | { type: 'flower_water_all' }
  | { type: 'flower_harvest'; plotId: string }
  | { type: 'flower_harvest_all' }
  | { type: 'flower_expand_plot' }
  | { type: 'flower_build_hive' }
  | { type: 'flower_stock_bees'; hiveId: string }
  | { type: 'flower_upgrade_hive'; hiveId: string }
  | { type: 'flower_collect_hive'; hiveId: string }
  | { type: 'flower_collect_all_hives' }
  | { type: 'flower_sell_all' }
  | { type: 'flower_send_decor_bistro'; flowerId: string }
  | { type: 'flower_transfer_to_bistro' }
  | { type: 'reset_garden' };

import type { MutantGardenAction } from '../src/mutant/mutantCatalog';

export type MutantGardenActionPayload = MutantGardenAction;

/**
 * @brief Outbound WebSocket frames pushed by GameSessionDO (/api/game/ws) to web and native game clients.
 */
export type GameSocketServerEvent =
  | {
      type: 'welcome';
      ownerId: string;
      actor: string;
      isAuthenticated: boolean;
      serverTimeMs: number;
      world: GardenWorldInfo;
      state: unknown;
      market: unknown;
      mutantState?: unknown;
      mutantSeason?: unknown;
      crops?: Record<string, unknown>;
      worldItems?: Record<string, unknown>;
    }
  | {
      type: 'state_sync';
      serverTimeMs: number;
      world: GardenWorldInfo;
      state: unknown;
      market?: unknown;
      reason?: string;
    }
  | {
      type: 'mutant_sync';
      serverTimeMs: number;
      state: unknown;
      season: unknown;
      reason?: string;
    }
  | {
      type: 'action_result';
      requestId?: string;
      ok: boolean;
      actionType: string;
      actionLog: string;
      actionMeta?: Record<string, unknown>;
      world?: GardenWorldInfo;
      state?: unknown;
      market?: unknown;
      error?: string;
    }
  | {
      type: 'pong';
      clientTimeMs?: number;
      serverTimeMs: number;
    }
  | {
      type: 'error';
      requestId?: string;
      error: string;
    };

/**
 * @brief Inbound WebSocket commands accepted by GameSessionDO (/api/game/ws) from external or web clients.
 */
export type GameSocketClientMessage =
  | { type: 'ping'; clientTimeMs?: number }
  | { type: 'request_sync' }
  | { type: 'garden_action'; requestId?: string; action: GardenActionPayload }
  | { type: 'restaurant_action'; requestId?: string; action: RestaurantActionPayload }
  | { type: 'mutant_action'; requestId?: string; action: MutantGardenActionPayload }
  | { type: 'market_trade'; requestId?: string; side: 'buy' | 'sell'; items: Array<{ itemId: string; qty: number }> };

/**
 * @brief Represents a global server activity log entry stored in Cloudflare D1.
 */
export interface ServerLogItem {
  id: number;
  actor: string;
  category: string;
  action: string;
  detail: string;
  colo: string;
  createdAt: string;
}

/**
 * @brief Metadata record for a temporary 1-hour Dropbox file stored in Cloudflare R2 + D1.
 */
export interface DropboxFileItem {
  readonly id: string;
  readonly ownerId: string;
  readonly ownerUsername: string;
  readonly fileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly expiresAtMs: number;
  readonly remainingSeconds: number;
  readonly downloadUrl: string;
  /** True when the file requires a 4-6 digit PIN query parameter or prompt before download. */
  readonly hasPin?: boolean;
}

/**
 * @brief Vietnamese equity market index snapshot (VN-Index, VN30, HNX-Index).
 */
export interface StockMarketIndex {
  readonly code: string;
  readonly name: string;
  readonly value: number;
  readonly refValue: number;
  readonly change: number;
  readonly changePct: number;
  readonly volumeM: number;
  readonly valueB: number;
  readonly advances: number;
  readonly declines: number;
  readonly unchanged: number;
  readonly time: string;
}

/**
 * @brief Community stock discussion post persisted in Cloudflare D1.
 */
export interface StockCommentItem {
  readonly id: string;
  readonly symbol: string;
  readonly authorId: string;
  readonly authorName: string;
  readonly sentiment: 'bullish' | 'bearish' | 'neutral';
  readonly body: string;
  readonly createdAt: string;
}

/**
 * @brief Single open equity position held inside a user's Paper Trading portfolio.
 */
export interface StockPortfolioPosition {
  readonly symbol: string;
  readonly qty: number;
  readonly avgCost: number;
}

/**
 * @brief Executed Paper Trading order log entry stored in D1.
 */
export interface StockPortfolioOrder {
  readonly id: string;
  readonly symbol: string;
  readonly side: 'buy' | 'sell';
  readonly qty: number;
  readonly price: number;
  readonly totalVnd: number;
  readonly createdAt: string;
}

/**
 * @brief User Paper Trading portfolio state backed by Cloudflare D1.
 */
export interface StockPortfolioState {
  readonly ownerId: string;
  readonly cashVnd: number;
  readonly positions: StockPortfolioPosition[];
  readonly orders: StockPortfolioOrder[];
  readonly updatedAt: string;
}

/**
 * @brief Single ranked row inside a server-wide Leaderboard category.
 */
export interface LeaderboardEntry {
  readonly rank: number;
  readonly username: string;
  readonly displayName: string;
  readonly score: number;
  readonly detail: string;
}

/**
 * @brief Server-wide recent Battle Tower drop entry across all climbers.
 */
export interface PokemonTowerGlobalDropEntry {
  readonly ownerId: string;
  readonly username: string;
  readonly displayName: string;
  readonly floor: number;
  readonly bp: number;
  readonly items: PokemonTowerLootItem[];
  readonly atMs: number;
}

/**
 * @brief Ranked climber entry returned by `GET /api/pokemon/tower-leaderboard`.
 */
export interface PokemonTowerLeaderboardEntry {
  readonly rank: number;
  readonly ownerId: string;
  readonly username: string;
  readonly displayName: string;
  readonly bestFloor: number;
  readonly currentStreak: number;
  readonly battlePoints: number;
  readonly pvpElo: number;
  readonly leadName: string;
  readonly leadLevel: number;
  readonly leadDexId: number;
  readonly updatedAt: string;
  readonly recentLootLogs?: PokemonTowerLootLogEntry[];
  readonly topLootSummary?: PokemonTowerLootItem[];
}

/**
 * @brief Full snapshot payload returned by `GET /api/pokemon/tower-leaderboard`.
 */
export interface PokemonTowerLeaderboardSnapshot {
  readonly entries: PokemonTowerLeaderboardEntry[];
  readonly totalClimbers: number;
  readonly yourRank: number | null;
  readonly yourBestFloor: number;
  readonly globalRecentDrops?: PokemonTowerGlobalDropEntry[];
  readonly generatedAt: string;
}

/**
 * @brief Offline Async PvP Mirror opponent summary returned by `GET /api/pokemon/mirror-opponents`.
 */
export interface PokemonMirrorOpponent {
  readonly ownerId: string;
  readonly username: string;
  readonly displayName: string;
  readonly pvpElo: number;
  readonly battleTowerBest: number;
  readonly partyCount: number;
  readonly avgLevel: number;
  readonly leadName: string;
  readonly leadLevel: number;
  readonly leadDexId: number;
  readonly party: PokemonOwnedInstance[];
}

/**
 * @brief Ranked PvP ELO entry returned by `GET /api/pokemon/pvp-leaderboard`.
 */
export interface PokemonPvpLeaderboardEntry {
  readonly rank: number;
  readonly ownerId: string;
  readonly username: string;
  readonly displayName: string;
  readonly pvpElo: number;
  readonly tier: string;
  readonly pvpWins: number;
  readonly pvpLosses: number;
  readonly battleTowerBest: number;
  readonly leadName: string;
  readonly leadLevel: number;
  readonly updatedAt: string;
}

/**
 * @brief Full Online PvP Season leaderboard snapshot returned by `GET /api/pokemon/pvp-leaderboard`.
 */
export interface PokemonPvpLeaderboardSnapshot {
  readonly seasonKey: string;
  readonly entries: PokemonPvpLeaderboardEntry[];
  readonly totalPlayers: number;
  readonly yourRank: number | null;
  readonly yourElo: number;
  readonly seasonEndsInMs: number;
  readonly generatedAt: string;
}

/**
 * @brief Aggregated server-wide rankings across Mutant Garden, Bistro, Stock Paper Trading, Pokémon Tower, and PvP ELO.
 */
export interface LeaderboardSnapshot {
  readonly mutant: LeaderboardEntry[];
  readonly bistro: LeaderboardEntry[];
  readonly stock: LeaderboardEntry[];
  readonly pokemonTower?: LeaderboardEntry[];
  readonly pokemonPvp?: LeaderboardEntry[];
  readonly generatedAt: string;
}

/**
 * @brief Shared D1 World Raid Boss encounter state rendered to all server trainers.
 */
export interface PokemonWorldRaidBossSnapshot {
  readonly raidId: string;
  readonly bossDexId: number;
  readonly bossName: string;
  readonly bossTitle: string;
  readonly bossLevel: number;
  readonly types: string[];
  readonly teraType: string;
  readonly maxHp: number;
  readonly currentHp: number;
  readonly startedAtMs: number;
  readonly endsAtMs: number;
  readonly status: 'active' | 'defeated' | 'expired';
}

/**
 * @brief Single player's damage contribution entry inside a World Raid Boss leaderboard.
 */
export interface PokemonRaidContributionEntry {
  readonly rank: number;
  readonly ownerId: string;
  readonly username: string;
  readonly displayName: string;
  readonly totalDamage: number;
  readonly hitsCount: number;
  readonly claimed: boolean;
}

/**
 * @brief Comprehensive server World Raid state + claimable rewards returned by `GET /api/pokemon/raid`.
 */
export interface PokemonWorldRaidOverview {
  readonly activeRaid: PokemonWorldRaidBossSnapshot;
  readonly leaderboard: PokemonRaidContributionEntry[];
  readonly yourContribution: PokemonRaidContributionEntry | null;
  readonly claimableRaids: Array<{
    raid: PokemonWorldRaidBossSnapshot;
    contribution: PokemonRaidContributionEntry;
  }>;
  readonly recentFinishedRaids: PokemonWorldRaidBossSnapshot[];
  readonly dailyTicketsUsed: number;
  readonly dailyTicketsMax: number;
  readonly serverNowMs: number;
}

/**
 * @brief Player-listed Pokémon escrow entry inside the authenticated P2P Pokémon Market (`pokemon_trade_listings`).
 */
export interface PokemonTradeListing {
  readonly id: string;
  readonly sellerId: string;
  readonly sellerUsername: string;
  readonly sellerDisplayName: string;
  readonly pokemon: PokemonOwnedInstance;
  readonly dexId: number;
  readonly pokemonName: string;
  readonly rarity: PokemonRarity;
  readonly level: number;
  readonly isShiny: boolean;
  readonly priceYen: number;
  readonly createdAtMs: number;
  readonly status: 'open' | 'sold' | 'cancelled';
}

/**
 * @brief Player-listed seed offer inside the P2P Mutant Seed Exchange (D1).
 */
export interface MutantMarketListing {
  readonly id: string;
  readonly sellerId: string;
  readonly sellerName: string;
  readonly seedId: string;
  readonly qty: number;
  readonly priceCoins: number;
  readonly createdAt: string;
}

/**
 * @brief Supported CEFR reading levels at or above B1 on Lingua.com.
 */
export type LinguaCefrLevel = 'B1' | 'B2' | 'C1' | 'C2';

/**
 * @brief Summary metadata for a single B1+ reading article scraped from Lingua.com.
 */
export interface LinguaArticleSummary {
  /** URL slug identifier (e.g. 'supermarket'). */
  readonly slug: string;
  /** Full canonical article URL on lingua.com. */
  readonly url: string;
  /** Article headline. */
  readonly title: string;
  /** Short subtitle/description shown on the index card. */
  readonly subtitle: string;
  /** CEFR proficiency badge ('B1' | 'B2' | 'C1' | 'C2'). */
  readonly level: LinguaCefrLevel;
  /** Lingua reading track (e.g. 'english', 'german', 'french', 'spanish'). */
  readonly language: string;
  /** Whether the card carries Lingua's Popular badge. */
  readonly isPopular?: boolean;
}

/**
 * @brief Comprehension question parsed from a Lingua reading exercise page.
 */
export interface LinguaQuizQuestion {
  /** 1-based question number. */
  readonly number: number;
  /** Question text prompt. */
  readonly prompt: string;
  /** Multiple-choice options (`a`, `b`, `c`, `d`). */
  readonly options: ReadonlyArray<{ readonly key: string; readonly text: string }>;
}

/**
 * @brief Full reading article content extracted by the Cloudflare Worker for in-page display.
 */
export interface LinguaArticleDetail {
  /** Article slug. */
  readonly slug: string;
  /** Canonical Lingua.com URL. */
  readonly url: string;
  /** Lingua reading track (e.g. 'english'). */
  readonly language: string;
  /** Article title. */
  readonly title: string;
  /** CEFR level (`B1`..`C2`). */
  readonly level: LinguaCefrLevel;
  /** Intro summary paragraph from `.lg-read__summary`. */
  readonly summary: string;
  /** Word count string (e.g. '287 words'). */
  readonly wordCountText: string;
  /** Ordered body paragraphs with preserved line breaks. */
  readonly paragraphs: readonly string[];
  /** Extracted comprehension questions for self-practice. */
  readonly questions: readonly LinguaQuizQuestion[];
  /** ISO-8601 timestamp when fetched/parsed. */
  readonly fetchedAt: string;
}

/**
 * @brief Named stock watchlist collection ("Bộ sưu tập") persisted per account in Cloudflare D1.
 */
export interface StockWatchlistCollection {
  /** Stable collection identifier slug or UUID. */
  readonly id: string;
  /** User-defined collection title (e.g. 'Mặc định', 'Ngân hàng', 'Đánh T+'). */
  readonly name: string;
  /** Ordered uppercase ticker symbols tracked inside this collection. */
  readonly symbols: readonly string[];
  /** ISO-8601 last modified timestamp. */
  readonly updatedAt: string;
}

/**
 * @brief Full per-user stock watchlist collections state stored in Cloudflare D1 (`stock_watchlists`).
 */
export interface StockWatchlistState {
  /** Owning user ID. */
  readonly ownerId: string;
  /** Currently selected collection ID. */
  readonly activeCollectionId: string;
  /** Ordered list of user watchlist collections. */
  readonly collections: readonly StockWatchlistCollection[];
  /** ISO-8601 last synced timestamp. */
  readonly updatedAt: string;
}

/**
 * @brief Selectable starter Pokémon identifiers for new trainers.
 */
export type PokemonStarterId = 'bulbasaur' | 'charmander' | 'squirtle' | 'pikachu' | 'eevee';

/**
 * @brief Single combat move/skill attached to an active Pokémon instance.
 */
export interface PokemonBattleMove {
  name: string;
  type: string;
  category: 'physical' | 'special' | 'status';
  power: number | null;
  accuracy: number | null;
  pp: number;
  maxPp: number;
}

export interface PokemonEvolutionOption {
  dexId: number;
  name: string;
  types: string[];
  minLevel: number;
  trigger?: string;
  baseStats?: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
}

export type PokemonRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythical';

export type PokemonStatusCondition = 'burn' | 'paralysis' | 'poison' | 'toxic' | 'sleep' | 'freeze';

export interface PokemonStatSpread {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

export interface PokemonStatStages {
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

export type PokemonWeather = 'none' | 'sun' | 'rain' | 'sandstorm' | 'snow';
export type PokemonTerrain = 'none' | 'electric' | 'grassy' | 'psychic' | 'misty';

/**
 * @brief Per-side battlefield entry hazards and damage-reducing screen turn counters.
 */
export interface PokemonSideEffects {
  stealthRock: boolean;
  spikesLayers: number;
  toxicSpikesLayers: number;
  stickyWeb: boolean;
  reflectTurns: number;
  lightScreenTurns: number;
  auroraVeilTurns: number;
}

/**
 * @brief Transient per-Pokémon combat states cleared upon switching out or ending battle.
 */
export interface PokemonVolatileState {
  confusedTurns: number;
  leechSeeded: boolean;
  substituteHp: number;
  tauntTurns: number;
  choiceLockedMove?: string | null;
  focusSashUsed?: boolean;
  berryConsumed?: boolean;
}

export interface PokemonBattleFieldState {
  battleTurn?: number;
  weather: PokemonWeather;
  weatherTurns: number;
  terrain: PokemonTerrain;
  terrainTurns: number;
  playerStages: PokemonStatStages;
  enemyStages: PokemonStatStages;
  playerProtected?: boolean;
  enemyProtected?: boolean;
  playerTerastallized?: boolean;
  playerTeraType?: string | null;
  enemyTerastallized?: boolean;
  enemyTeraType?: string | null;
  playerSide?: PokemonSideEffects;
  enemySide?: PokemonSideEffects;
  playerVolatile?: PokemonVolatileState;
  enemyVolatile?: PokemonVolatileState;
}

export interface PokemonEgg {
  id: string;
  speciesDexId: number;
  speciesName: string;
  types: string[];
  baseStats: PokemonStatSpread;
  eggMoves: PokemonBattleMove[];
  ivs: PokemonStatSpread;
  nature: string;
  ability: string;
  isShiny: boolean;
  hatchAtMs: number;
  createdAtMs: number;
}

/**
 * @brief Owned Pokémon instance in a trainer's party or PC Box.
 */
export interface PokemonOwnedInstance {
  uid: string;
  dexId: number;
  name: string;
  nickname?: string;
  types: string[];
  teraType?: string;
  rarity?: PokemonRarity;
  nature?: string;
  ability?: string;
  level: number;
  exp: number;
  nextLevelExp: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
  baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  moves: PokemonBattleMove[];
  unlockedMoves?: PokemonBattleMove[];
  heldItem?: string;
  status?: PokemonStatusCondition | null;
  statusTurns?: number;
  isShiny?: boolean;
  isFavorite?: boolean;
  /** Epoch timestamp (ms) until which this Pokémon must rest before breeding again (3-day cooldown). */
  breedCooldownUntilMs?: number;
  ivs?: PokemonStatSpread;
  evs?: PokemonStatSpread;
  isMega?: boolean;
  megaBaseBackup?: {
    name: string;
    types: string[];
    baseStats: PokemonStatSpread;
    ability?: string;
  };
  nextEvolution?: {
    dexId: number;
    name: string;
    types: string[];
    minLevel: number;
    baseStats?: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  };
  evolutionBranches?: PokemonEvolutionOption[];
}

/**
 * @brief Active wild Pokémon encounter snapshot for PvE battles.
 */
export interface PokemonWildEncounter {
  uid: string;
  dexId: number;
  name: string;
  types: string[];
  teraType?: string;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
  baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  moves: PokemonBattleMove[];
  catchRate: number;
  zoneId: string;
  rarity?: PokemonRarity;
  /** Whether a wild Epic/Legendary/Mythical rarity aura boost has already been applied (prevents double-scaling). */
  wildBoosted?: boolean;
  nature?: string;
  ability?: string;
  heldItem?: string;
  status?: PokemonStatusCondition | null;
  statusTurns?: number;
  isShiny?: boolean;
  ivs?: PokemonStatSpread;
  isBoss?: boolean;
  bossTitle?: string;
  /** Remaining boss team members queued behind the currently active boss Pokémon (Worlds 5+). */
  bossQueue?: PokemonWildEncounter[];
  /** 1-based index of the currently active boss Pokémon (e.g. 1 of 3). */
  bossPartyIndex?: number;
  /** Total Pokémon count carried by this boss (e.g. 3 for World 5+). */
  bossPartyTotal?: number;
  isTower?: boolean;
  towerFloor?: number;
  /** True when fighting an Offline Async PvP Mirror AI team (strictly 0 ELO change). */
  isMirrorPvp?: boolean;
  mirrorOwnerId?: string;
  mirrorUsername?: string;
  nextEvolution?: {
    dexId: number;
    name: string;
    types: string[];
    minLevel: number;
    baseStats?: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  };
  evolutionBranches?: PokemonEvolutionOption[];
}

/**
 * @brief Trainer inventory bag containing Pokéballs, medicines, berries, and loot items.
 */
export interface PokemonTrainerBag {
  redBall: number;
  masterBall: number;
  greatBall: number;
  potion: number;
  superPotion?: number;
  revive?: number;
  berries?: Record<string, number>;
  items?: Record<string, number>;
}

export interface PokemonDispatchJob {
  id: string;
  pokemonUid: string;
  dexId: number;
  pokemonName: string;
  missionId: string;
  missionName: string;
  startedAtMs: number;
  durationMs: number;
  endsAtMs: number;
  rewardExp: number;
  rewardYen: number;
  successRate?: number;
}

export interface PokemonBerryPlot {
  slot: number;
  berryKey: string | null;
  plantedAtMs: number;
  readyAtMs: number;
  watered: boolean;
}

export interface PokemonTeamPreset {
  id: string;
  name: string;
  pokemonUids: string[];
  leadUid?: string;
  updatedAtMs: number;
}

/**
 * @brief Single item entry dropped upon clearing an Infinite Battle Tower floor.
 */
export interface PokemonTowerLootItem {
  key: string;
  name: string;
  qty: number;
}

/**
 * @brief Persistent Battle Tower victory loot record shown in the Tower Loot Log.
 */
export interface PokemonTowerLootLogEntry {
  floor: number;
  bp: number;
  yen: number;
  exp: number;
  items: PokemonTowerLootItem[];
  isFirstClear?: boolean;
  atMs: number;
}

/**
 * @brief Active Poké Radar / Shiny Lure target tracking for boosted species encounters in a Wild Zone.
 */
export interface PokemonRadarState {
  dexId: number;
  pokemonName: string;
  zoneId: string;
  remainingUses: number;
  bonusMult: number;
  shinyMult?: number;
}

/**
 * @brief Optional player Quality-of-Life combat and Tower automation preferences.
 */
export interface PokemonQolSettings {
  autoHealAfterPve?: boolean;
}

/**
 * @brief Reset cadence period for Pokémon trainer quests (`daily` UTC+7 date, `weekly` ISO week).
 */
export type PokemonQuestPeriod = 'daily' | 'weekly';

/**
 * @brief Activity counter category tracked by daily and weekly trainer quests.
 */
export type PokemonQuestKind =
  | 'pve_win'
  | 'catch_mon'
  | 'tower_clear'
  | 'farm_or_hatch'
  | 'boss_or_raid'
  | 'pvp_or_mirror';

/**
 * @brief Reward bundle granted upon claiming a completed quest or Pokédex milestone.
 */
export interface PokemonQuestReward {
  yen?: number;
  bp?: number;
  itemKey?: string;
  itemQty?: number;
  itemName?: string;
  badgeTitle?: string;
}

/**
 * @brief Single daily or weekly quest objective stored on `PokemonTrainerState.questBoard`.
 */
export interface PokemonQuestProgress {
  id: string;
  title: string;
  period: PokemonQuestPeriod;
  kind: PokemonQuestKind;
  target: number;
  progress: number;
  claimed: boolean;
  reward: PokemonQuestReward;
}

/**
 * @brief Synchronized Daily and Weekly quest board state with UTC+7 reset period keys.
 */
export interface PokemonQuestBoardState {
  dailyKey: string;
  weeklyKey: string;
  items: PokemonQuestProgress[];
}

/**
 * @brief Cumulative lifetime career telemetry tracked for a trainer's profile card.
 */
export interface PokemonCareerStats {
  totalPveWins?: number;
  totalCaught?: number;
  totalShinyCaught?: number;
  totalEggsHatched?: number;
  totalTowerClears?: number;
  totalBossDefeats?: number;
  totalRaidDamage?: number;
  totalRaidsJoined?: number;
  totalMirrorWins?: number;
  pvpOnlineWins?: number;
  pvpOnlineLosses?: number;
  winsByType?: Record<string, number>;
  partnerBattles?: Record<string, number>;
}

/**
 * @brief Safe public trainer profile returned by `GET /api/pokemon/profile/:username`.
 */
export interface PokemonPublicProfile {
  ownerId: string;
  username: string;
  displayName: string;
  pvpElo: number;
  pvpWins: number;
  pvpLosses: number;
  pveWins: number;
  battleTowerBest: number;
  battleTowerStreak: number;
  caughtDexCount: number;
  defeatedBossZones: string[];
  careerStats: PokemonCareerStats;
  mvpPokemon: {
    uid: string;
    dexId: number;
    name: string;
    nickname?: string;
    level: number;
    isShiny?: boolean;
    teraType?: string;
    wins: number;
  } | null;
  partyPreview: Array<{
    uid: string;
    dexId: number;
    name: string;
    nickname?: string;
    level: number;
    types: string[];
    teraType?: string;
    rarity?: PokemonRarity;
    isShiny?: boolean;
  }>;
  achievements: Array<{
    id: string;
    title: string;
    unlocked: boolean;
    progress: string;
  }>;
}

/**
 * @brief Authoritative Pokémon Trainer state persisted in Cloudflare D1 (`pokemon_trainers`).
 */
export interface PokemonTrainerState {
  starterChosen: boolean;
  starterId: PokemonStarterId | null;
  yen: number;
  bag: PokemonTrainerBag;
  party: PokemonOwnedInstance[];
  box: PokemonOwnedInstance[];
  activePartyIndex: number;
  activeEncounter: PokemonWildEncounter | null;
  battleField?: PokemonBattleFieldState | null;
  spottedWild?: PokemonWildEncounter[];
  dispatches?: PokemonDispatchJob[];
  berryPlots?: PokemonBerryPlot[];
  teamPresets?: PokemonTeamPreset[];
  eggs?: PokemonEgg[];
  pveWins: number;
  pvpWins: number;
  pvpLosses: number;
  caughtDexIds: number[];
  defeatedBossZones?: string[];
  dailyDispatchDate?: string;
  dailyDispatchCount?: number;
  dailyLegendaryDispatchDate?: string;
  dailyLegendaryDispatchCount?: number;
  dailyEggHatchDate?: string;
  dailyEggHatchCount?: number;
  dailyEggHatchedDexIds?: number[];
  battlePoints?: number;
  battleTowerStreak?: number;
  battleTowerBest?: number;
  towerLootLogs?: PokemonTowerLootLogEntry[];
  hasShinyCharm?: boolean;
  hasExpCharm?: boolean;
  hasAmuletCrown?: boolean;
  shinyChainDexId?: number | null;
  shinyChainCount?: number;
  activeRadar?: PokemonRadarState | null;
  qolSettings?: PokemonQolSettings;
  questBoard?: PokemonQuestBoardState;
  claimedDexMilestones?: number[];
  careerStats?: PokemonCareerStats;
  dailyMirrorRewardDate?: string;
  dailyMirrorRewardCount?: number;
  dailyRaidDate?: string;
  dailyRaidCount?: number;
  pvpElo?: number;
  pvpSeasonKey?: string;
  pvpSeasonGames?: number;
  pvpSeasonPeakElo?: number;
  lastClaimedPvpSeason?: string;
  logs: string[];
}

/**
 * @brief Discriminated union of PvE and Trainer management actions sent to POST /api/pokemon/action.
 */
export type PokemonActionPayload =
  | { type: 'choose_starter'; starterId: PokemonStarterId }
  | { type: 'explore_zone'; zoneId: string; candidates: PokemonWildEncounter[] }
  | { type: 'engage_spotted'; uid: string }
  | { type: 'start_pve'; encounter: PokemonWildEncounter }
  | { type: 'pve_fight'; moveIndex: number }
  | { type: 'pve_guard' }
  | { type: 'pve_use_item'; itemKey: 'potion' | 'superPotion' | 'oran-berry' | 'sitrus-berry' | (string & {}) }
  | { type: 'pve_throw_ball'; ballType: 'redBall' | 'greatBall' | 'masterBall' | string }
  | { type: 'equip_held_item'; partyIndex: number; itemKey: string | null }
  | { type: 'pve_use_potion' }
  | { type: 'pve_switch'; partyIndex: number }
  | { type: 'pve_run' }
  | { type: 'heal_center' }
  | { type: 'buy_item'; itemId: 'redBall' | 'greatBall' | 'potion' | 'superPotion' | 'revive' | string; qty: number }
  | { type: 'use_bag_item'; itemKey: string; partyIndex: number }
  | { type: 'teach_tm_hm'; tmKey: string; partyIndex: number; moveSlot: number; compatible?: boolean }
  | { type: 'equip_unlocked_move'; partyIndex: number; moveName: string; moveSlot: number }
  | { type: 'sell_bag_item'; itemKey: string; qty: number }
  | { type: 'plant_berry'; slot: number; berryKey: string }
  | { type: 'water_berry'; slot: number }
  | { type: 'harvest_berry'; slot: number }
  | { type: 'swap_party_box'; partyIndex?: number; boxIndex?: number }
  | { type: 'reorder_party'; fromIndex: number; toIndex: number }
  | { type: 'save_team_preset'; name: string; presetId?: string }
  | { type: 'load_team_preset'; presetId: string }
  | { type: 'delete_team_preset'; presetId: string }
  | { type: 'deposit_pc'; partyIndex: number }
  | { type: 'withdraw_pc'; boxIndex: number }
  | { type: 'transfer_pc'; boxIndex: number }
  | { type: 'challenge_boss'; zoneId: string }
  | { type: 'set_lead'; partyIndex: number }
  | { type: 'evolve_pokemon'; partyIndex: number; targetDexId: number }
  | { type: 'start_dispatch'; pokemonUid: string; missionId: string }
  | { type: 'claim_dispatch'; jobId: string }
  | { type: 'pve_mega_evolve' }
  | { type: 'pve_terastallize' }
  | { type: 'change_tera_type'; partyIndex: number; teraType: string }
  | { type: 'rename_pokemon'; partyIndex?: number; boxIndex?: number; nickname: string }
  | { type: 'reset_pokemon_evs'; partyIndex: number }
  | { type: 'activate_radar'; dexId: number; pokemonName: string; zoneId: string; itemKey?: 'poke-radar' | 'shiny-lure' }
  | { type: 'toggle_qol_setting'; key: 'autoHealAfterPve'; value: boolean }
  | { type: 'auto_climb_tower'; maxFloors?: number }
  | { type: 'breed_pokemon'; parentAIndex: number; parentBIndex: number }
  | { type: 'hatch_egg'; eggId: string }
  | { type: 'discard_egg'; eggId: string }
  | { type: 'start_battle_tower' }
  | { type: 'buy_bp_item'; itemKey: string; qty?: number }
  | { type: 'use_shiny_prism'; partyIndex: number }
  | { type: 'hyper_train'; partyIndex: number; stat: keyof PokemonStatSpread | 'all' }
  | { type: 'toggle_favorite'; location: 'party' | 'box'; index: number }
  | { type: 'claim_quest_reward'; questId: string }
  | { type: 'claim_dex_milestone'; threshold: number }
  | {
      type: 'start_mirror_pvp';
      targetOwnerId: string;
      targetDisplayName?: string;
      targetUsername?: string;
      opponentParty?: PokemonOwnedInstance[];
    }
  | { type: 'claim_pvp_season_reward' };

/**
 * @brief Online trainer summary displayed in the PvP Arena lobby.
 */
export interface PokemonOnlineTrainer {
  ownerId: string;
  username: string;
  displayName: string;
  leadName: string;
  leadLevel: number;
  partyCount: number;
  pvpWins: number;
  pvpLosses: number;
  pvpElo?: number;
  inMatch: boolean;
}

/**
 * @brief Turn command submitted by a player during an active PvP Arena match.
 */
export type PokemonPvpTurnAction =
  | { type: 'move'; moveIndex: number }
  | { type: 'switch'; partyIndex: number }
  | { type: 'mega_evolve' }
  | { type: 'terastallize' }
  | { type: 'forfeit' };

/**
 * @brief Active PvP match state synchronized to both participants via WebSocket.
 */
export interface PokemonPvpMatchSnapshot {
  matchId: string;
  turn: number;
  status: 'active' | 'finished';
  winnerOwnerId: string | null;
  currentTurnOwnerId: string;
  turnDeadlineMs: number;
  serverNowMs: number;
  weather?: PokemonWeather;
  weatherTurns?: number;
  terrain?: PokemonTerrain;
  terrainTurns?: number;
  youStages?: PokemonStatStages;
  oppStages?: PokemonStatStages;
  youSide?: PokemonSideEffects;
  oppSide?: PokemonSideEffects;
  youVolatile?: PokemonVolatileState;
  oppVolatile?: PokemonVolatileState;
  youTerastallized?: boolean;
  oppTerastallized?: boolean;
  youTeraType?: string | null;
  oppTeraType?: string | null;
  you: {
    ownerId: string;
    username: string;
    displayName: string;
    party: PokemonOwnedInstance[];
    activeIndex: number;
    submittedTurn: boolean;
  };
  opponent: {
    ownerId: string;
    username: string;
    displayName: string;
    party: PokemonOwnedInstance[];
    activeIndex: number;
    submittedTurn: boolean;
  };
  logs: string[];
}

/**
 * @brief Outbound WebSocket frames pushed by PokemonArenaDO (/api/pokemon/ws).
 */
export type PokemonArenaServerEvent =
  | { type: 'lobby_sync'; onlineTrainers: PokemonOnlineTrainer[] }
  | {
      type: 'pvp_challenge_received';
      challengeId: string;
      fromOwnerId: string;
      fromUsername: string;
      fromDisplayName: string;
      leadName: string;
      leadLevel: number;
    }
  | { type: 'pvp_challenge_declined'; challengeId: string; targetDisplayName: string }
  | { type: 'pvp_match_state'; match: PokemonPvpMatchSnapshot }
  | { type: 'pvp_error'; error: string }
  | { type: 'pong'; serverTimeMs: number };

/**
 * @brief Inbound WebSocket commands accepted by PokemonArenaDO (/api/pokemon/ws).
 */
export type PokemonArenaClientMessage =
  | { type: 'ping' }
  | {
      type: 'presence_update';
      leadName: string;
      leadLevel: number;
      partyCount: number;
      pvpWins: number;
      pvpLosses: number;
      pvpElo?: number;
    }
  | { type: 'challenge_player'; targetOwnerId: string }
  | { type: 'respond_challenge'; challengeId: string; accept: boolean }
  | { type: 'submit_turn'; matchId: string; action: PokemonPvpTurnAction }
  | { type: 'claim_afk_timeout'; matchId: string };
