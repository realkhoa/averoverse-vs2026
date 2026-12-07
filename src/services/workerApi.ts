import type {
  AuthLoginRequest,
  AuthRegisterRequest,
  AuthResponse,
  BuildRequest,
  BuildResponse,
  ChatRoom,
  ConsoleCommandRequest,
  ConsoleCommandResponse,
  DropboxFileItem,
  GardenNeighborSummary,
  GardenWorldInfo,
  LeaderboardSnapshot,
  LinguaArticleDetail,
  LinguaArticleSummary,
  LinguaCefrLevel,
  MutantMarketListing,
  ServerLogItem,
  SolutionResponse,
  StockCommentItem,
  StockInspectResponse,
  StockMarketIndex,
  StockPortfolioState,
  StockQuote,
  StockTimeframe,
  StockWatchlistCollection,
  StockWatchlistState,
  WorkerHealthResponse,
} from '../../shared/types';
import type { CropSpec, GardenState } from '../garden/gardenEngine';
import type { WorldItemSpec } from '../garden/worldEngine';
import type { MarketHistoryPoint, MarketItemSnapshot } from '../market/marketEngine';
import type { AnySeedId, EffectId } from '../mutant/mutantCatalog';
import {
  DEFAULT_BOARD_SYMBOLS,
  parseVpsIndexItem,
  parseVpsStockItem,
  type VpsRawIndexItem,
  type VpsRawItem,
} from '../../shared/vpsParser';

const AUTH_TOKEN_STORAGE_KEY = 'averoverse_auth_token';
export const AUTH_CHANGED_EVENT = 'averoverse-auth-changed';

/**
 * @brief Retrieves any stored Bearer session token from localStorage for external/cross-origin API & WS auth.
 * @return Stored token string or null.
 */
export function getStoredAuthToken(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

/**
 * @brief Persists or clears the Bearer session token in localStorage and notifies live game sockets.
 * @param token Session token or null to clear.
 */
export function setStoredAuthToken(token: string | null | undefined): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (token) {
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      } else {
        localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * @brief Builds HTTP request headers including Authorization: Bearer when a stored token exists.
 * @param extra Optional additional headers.
 * @return Merged HeadersInit record.
 */
function buildApiHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getStoredAuthToken();
  return token ? { Authorization: `Bearer ${token}`, ...extra } : extra;
}

/**
 * @file src/services/workerApi.ts
 * @brief Typed HTTP client for communicating with the Cloudflare Worker backend API.
 */

/**
 * @brief Fetches live health and edge datacenter metadata from GET /api/health.
 * @return Promise resolving to WorkerHealthResponse.
 * @throws Error when the HTTP response is not OK.
 */
export async function fetchWorkerHealth(): Promise<WorkerHealthResponse> {
  const response = await fetch('/api/health');
  if (!response.ok) {
    throw new Error(`Health check failed with HTTP ${response.status}`);
  }
  return (await response.json()) as WorkerHealthResponse;
}

/**
 * @brief Fetches the Visual Studio solution tree and initial diagnostics from GET /api/solution.
 * @return Promise resolving to SolutionResponse.
 * @throws Error when the HTTP response is not OK.
 */
export async function fetchSolution(): Promise<SolutionResponse> {
  const response = await fetch('/api/solution');
  if (!response.ok) {
    throw new Error(`Solution fetch failed with HTTP ${response.status}`);
  }
  return (await response.json()) as SolutionResponse;
}

/**
 * @brief Triggers a Build, Rebuild, or Clean operation on POST /api/build.
 * @param payload Build configuration, platform, and action.
 * @return Promise resolving to BuildResponse with output logs and diagnostics.
 * @throws Error when the HTTP response is not OK.
 */
export async function triggerBuild(payload: BuildRequest): Promise<BuildResponse> {
  const response = await fetch('/api/build', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Build request failed with HTTP ${response.status}`);
  }
  return (await response.json()) as BuildResponse;
}

/**
 * @brief Executes a Package Manager Console command via POST /api/console.
 * @param command Raw command string entered by the user.
 * @return Promise resolving to ConsoleCommandResponse.
 * @throws Error when the HTTP response is not OK.
 */
export async function runConsoleCommand(command: string): Promise<ConsoleCommandResponse> {
  const payload: ConsoleCommandRequest = { command };
  const response = await fetch('/api/console', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`Console command failed with HTTP ${response.status}`);
  }
  return (await response.json()) as ConsoleCommandResponse;
}

/**
 * @brief Fetches the currently authenticated user session from GET /api/auth/me.
 * @return Promise resolving to AuthResponse.
 */
export async function fetchAuthMe(): Promise<AuthResponse> {
  const response = await fetch('/api/auth/me', { headers: buildApiHeaders() });
  if (!response.ok) {
    return { user: null };
  }
  return (await response.json()) as AuthResponse;
}

/**
 * @brief Registers a new independent account via POST /api/auth/register.
 * @param payload Username, email, optional displayName, and password.
 * @return Promise resolving to AuthResponse with the created user and token.
 * @throws Error with server validation message when registration fails.
 */
export async function registerAccount(payload: AuthRegisterRequest): Promise<AuthResponse> {
  const response = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as AuthResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Registration failed (${response.status})`);
  }
  if (data.token) setStoredAuthToken(data.token);
  return data;
}

/**
 * @brief Signs in an existing account via POST /api/auth/login.
 * @param payload Identifier (username or email) and password.
 * @return Promise resolving to AuthResponse with the authenticated user and token.
 * @throws Error with server error message when login fails.
 */
export async function loginAccount(payload: AuthLoginRequest): Promise<AuthResponse> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as AuthResponse & { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Sign in failed (${response.status})`);
  }
  if (data.token) setStoredAuthToken(data.token);
  return data;
}

/**
 * @brief Signs out the current user via POST /api/auth/logout.
 * @return Promise resolving to AuthResponse with user: null.
 */
export async function logoutAccount(): Promise<AuthResponse> {
  const response = await fetch('/api/auth/logout', { method: 'POST', headers: buildApiHeaders() });
  setStoredAuthToken(null);
  if (!response.ok) {
    throw new Error(`Sign out failed (${response.status})`);
  }
  return (await response.json()) as AuthResponse;
}

/**
 * @brief Fetches the list of persistent chat rooms from GET /api/chat/rooms.
 * @return Promise resolving to an array of ChatRoom objects.
 * @throws Error when the HTTP response is not OK.
 */
export async function fetchChatRooms(): Promise<ChatRoom[]> {
  const response = await fetch('/api/chat/rooms');
  if (!response.ok) {
    throw new Error(`Failed to fetch chat rooms (${response.status})`);
  }
  const data = (await response.json()) as { rooms: ChatRoom[] };
  return data.rooms;
}

/**
 * @brief Creates a new persistent chat room via POST /api/chat/rooms with an optional password.
 * @param name Desired room name.
 * @param password Optional room password (leave blank for a public room).
 * @return Promise resolving to the created ChatRoom and optional room access token.
 * @throws Error with server validation message when creation fails.
 */
export async function createChatRoom(
  name: string,
  password?: string,
): Promise<{ room: ChatRoom; accessToken: string | null }> {
  const cleanPassword = password?.trim() ?? '';
  const response = await fetch('/api/chat/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      ...(cleanPassword ? { password: cleanPassword } : {}),
    }),
  });
  const data = (await response.json()) as {
    room?: ChatRoom;
    accessToken?: string | null;
    error?: string;
  };
  if (!response.ok || !data.room) {
    throw new Error(data.error ?? `Failed to create room (${response.status})`);
  }
  return { room: data.room, accessToken: data.accessToken ?? null };
}

/**
 * @brief Verifies a password for a locked chat room via POST /api/chat/rooms/unlock.
 * @param roomId Target room slug identifier.
 * @param password Candidate plaintext password.
 * @return Promise resolving to a signed room access token (or null when room has no password).
 * @throws Error when verification fails or password is incorrect.
 */
export async function unlockChatRoom(
  roomId: string,
  password: string,
): Promise<{ accessToken: string | null }> {
  const response = await fetch('/api/chat/rooms/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomId, password }),
  });
  const data = (await response.json()) as {
    unlocked?: boolean;
    accessToken?: string | null;
    error?: string;
  };
  if (!response.ok || !data.unlocked) {
    throw new Error(data.error ?? `Failed to unlock room (${response.status})`);
  }
  return { accessToken: data.accessToken ?? null };
}

/**
 * @brief Fetches registered users from GET /api/chat/users so offline users can also be @tagged.
 * @return Promise resolving to an array of directory user summaries.
 */
export async function fetchChatUsers(): Promise<
  Array<{ username: string; displayName: string; isAuthenticated: boolean }>
> {
  const response = await fetch('/api/chat/users');
  if (!response.ok) {
    return [];
  }
  const data = (await response.json()) as {
    users?: Array<{ username: string; displayName: string; isAuthenticated: boolean }>;
  };
  return data.users ?? [];
}

const STOCK_DIRECT_TIMEOUT_MS = 1800;
const STOCK_VPS_COOLDOWN_MS = 8000;
let browserVpsCooldownUntil = 0;

/**
 * @brief Fetches fresh live Vietnamese stock quotes & indices directly from VPS (`no-store`) or falls back to Worker `/api/stock/board?fresh=1`.
 * @param extraSymbols Optional additional ticker symbols to include in the fetch.
 * @param forceFresh Bypasses short cooldowns when forcing an immediate realtime refresh.
 * @return Promise resolving to quotes, indices, update timestamp, and source indicator.
 */
export async function fetchStockBoard(
  extraSymbols: string[] = [],
  forceFresh = true,
): Promise<{
  quotes: StockQuote[];
  indices: StockMarketIndex[];
  updatedAt: string;
  source: string;
  isRealtime: boolean;
}> {
  const symbols = Array.from(new Set([...DEFAULT_BOARD_SYMBOLS, ...extraSymbols.map((s) => s.toUpperCase())]));
  if (forceFresh || Date.now() >= browserVpsCooldownUntil) {
    try {
      const [stockRes, indexRes] = await Promise.all([
        fetch(`https://bgapidatafeed.vps.com.vn/getliststockdata/${symbols.join(',')}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(STOCK_DIRECT_TIMEOUT_MS),
        }),
        fetch('https://bgapidatafeed.vps.com.vn/getlistindexdetail/10,11,02', {
          cache: 'no-store',
          signal: AbortSignal.timeout(STOCK_DIRECT_TIMEOUT_MS),
        }).catch(() => null),
      ]);
      if (stockRes.ok) {
        const raw = (await stockRes.json()) as VpsRawItem[];
        const rawIndices = indexRes && indexRes.ok ? ((await indexRes.json()) as VpsRawIndexItem[]) : [];
        const indices = Array.isArray(rawIndices)
          ? rawIndices.map(parseVpsIndexItem).filter((i): i is StockMarketIndex => i !== null)
          : [];
        if (Array.isArray(raw) && raw.length > 0) {
          return {
            quotes: raw.map(parseVpsStockItem),
            indices,
            updatedAt: new Date().toISOString(),
            source: 'VPS Direct Realtime',
            isRealtime: true,
          };
        }
      }
      browserVpsCooldownUntil = Date.now() + STOCK_VPS_COOLDOWN_MS;
    } catch {
      browserVpsCooldownUntil = Date.now() + STOCK_VPS_COOLDOWN_MS;
    }
  }

  const params = new URLSearchParams();
  if (extraSymbols.length > 0) {
    params.set('symbols', Array.from(new Set(extraSymbols.map((s) => s.toUpperCase()))).join(','));
  }
  if (forceFresh) {
    params.set('fresh', '1');
  }
  const queryStr = params.toString();
  const response = await fetch(`/api/stock/board${queryStr ? `?${queryStr}` : ''}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Stock board fetch failed (${response.status})`);
  }
  const payload = (await response.json()) as {
    quotes: StockQuote[];
    indices?: StockMarketIndex[];
    updatedAt: string;
  };
  return {
    quotes: payload.quotes ?? [],
    indices: payload.indices ?? [],
    updatedAt: payload.updatedAt,
    source: 'Worker VPS Relay',
    isRealtime: true,
  };
}

/**
 * @brief Fetches inspected ticker candles & feeds cleanly with `no-store` caching and optional live direct VPS quote merge.
 * @param symbol Target ticker symbol.
 * @param timeframe Chart timeframe ('1D' | '1W' | '1M' | '3M').
 * @param skipDirectVps Skips redundant browser VPS call when caller already fetches board including this symbol.
 * @param forceFresh Bypasses Worker short isolate cache when fresh ticks are requested.
 * @return Promise resolving to StockInspectResponse.
 */
export async function inspectStock(
  symbol: string,
  timeframe: StockTimeframe = '1M',
  skipDirectVps = false,
  forceFresh = true,
): Promise<StockInspectResponse> {
  const clean = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'FPT';
  const useDirectVps = !skipDirectVps && (forceFresh || Date.now() >= browserVpsCooldownUntil);

  const workerUrl = `/api/stock/inspect?symbol=${encodeURIComponent(clean)}&tf=${encodeURIComponent(timeframe)}${forceFresh ? '&fresh=1' : ''}`;
  const workerPromise = fetch(workerUrl, { cache: 'no-store' });

  const vpsPromise = useDirectVps
    ? fetch(`https://bgapidatafeed.vps.com.vn/getliststockdata/${encodeURIComponent(clean)}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(STOCK_DIRECT_TIMEOUT_MS),
      })
        .then(async (r) => {
          if (!r.ok) {
            browserVpsCooldownUntil = Date.now() + STOCK_VPS_COOLDOWN_MS;
            return [] as VpsRawItem[];
          }
          return (await r.json()) as VpsRawItem[];
        })
        .catch(() => {
          browserVpsCooldownUntil = Date.now() + STOCK_VPS_COOLDOWN_MS;
          return [] as VpsRawItem[];
        })
    : Promise.resolve([] as VpsRawItem[]);

  const [vpsRes, workerRes] = await Promise.all([vpsPromise, workerPromise]);

  if (!workerRes.ok) {
    throw new Error(`Stock inspect failed (${workerRes.status})`);
  }
  const data = (await workerRes.json()) as StockInspectResponse;
  if (Array.isArray(vpsRes) && vpsRes.length > 0 && vpsRes[0].sym) {
    data.quote = parseVpsStockItem(vpsRes[0]);
    data.isRealtime = true;
    data.source = 'VPS Direct Realtime';
    data.updatedAt = new Date().toISOString();
  }
  return data;
}

/**
 * @brief Fetches the active Garden crop catalog and pricing directly from Cloudflare D1.
 * @return Promise resolving to Record keyed by crop ID.
 */
export async function fetchGardenCrops(): Promise<Record<string, CropSpec>> {
  const response = await fetch('/api/garden/crops');
  if (!response.ok) {
    throw new Error(`Garden crops load failed (${response.status})`);
  }
  const data = (await response.json()) as { crops?: Record<string, CropSpec> };
  return data.crops ?? {};
}

/**
 * @brief Fetches the player's garden synced to shared server time plus neighbor list, D1 crop catalog, and world exploration items.
 * @param guestId Persistent local guest ID used when not signed in.
 * @return World info, synced GardenState, neighbors, active crop catalog, and world items catalog.
 */
export async function fetchMyGarden(guestId: string): Promise<{
  world: GardenWorldInfo;
  state: GardenState;
  neighbors: GardenNeighborSummary[];
  crops?: Record<string, CropSpec>;
  worldItems?: Record<string, WorldItemSpec>;
}> {
  const response = await fetch(`/api/garden/me?guestId=${encodeURIComponent(guestId)}`, {
    headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
  });
  if (!response.ok) {
    throw new Error(`Garden load failed (${response.status})`);
  }
  return (await response.json()) as {
    world: GardenWorldInfo;
    state: GardenState;
    neighbors: GardenNeighborSummary[];
    crops?: Record<string, CropSpec>;
    worldItems?: Record<string, WorldItemSpec>;
  };
}

/**
 * @brief Fetches the latest global server-wide activity logs from GET /api/logs.
 * @return Promise resolving to an array of ServerLogItem entries.
 */
export async function fetchServerLogs(): Promise<ServerLogItem[]> {
  const response = await fetch('/api/logs');
  if (!response.ok) {
    return [];
  }
  const data = (await response.json()) as { logs?: ServerLogItem[] };
  return data.logs ?? [];
}

/**
 * @brief Loads a neighbor's garden in read-only mode.
 * @param ownerId Neighbor owner ID.
 * @return Neighbor profile, world info, synced GardenState, and active crop catalog.
 */
export async function visitNeighborGarden(ownerId: string): Promise<{
  world: GardenWorldInfo;
  owner: { ownerId: string; username: string; displayName: string };
  state: GardenState;
  crops?: Record<string, CropSpec>;
}> {
  const response = await fetch(`/api/garden/visit?ownerId=${encodeURIComponent(ownerId)}`);
  if (!response.ok) {
    throw new Error(`Visit neighbor failed (${response.status})`);
  }
  return (await response.json()) as {
    world: GardenWorldInfo;
    owner: { ownerId: string; username: string; displayName: string };
    state: GardenState;
    crops?: Record<string, CropSpec>;
  };
}

export interface MarketOverviewPayload {
  /** Shared server cycle number. */
  cycle: number;
  /** Shared world clock state. */
  world: GardenWorldInfo;
  /** Dynamic server-wide average volume baseline. */
  baselineQty: number;
  /** Bid-ask spread percentage for buyers/Restaurant. */
  spreadPct: number;
  /** Current market item snapshots. */
  items: MarketItemSnapshot[];
  /** Per-item cycle history points for charts. */
  historyByItem: Record<string, MarketHistoryPoint[]>;
}

/**
 * @brief Fetches live dynamic market prices, server baseline, and cycle history from GET /api/market.
 * @return Promise resolving to MarketOverviewPayload.
 */
export async function fetchMarketOverview(): Promise<MarketOverviewPayload> {
  const response = await fetch('/api/market');
  if (!response.ok) {
    throw new Error(`Market fetch failed (${response.status})`);
  }
  return (await response.json()) as MarketOverviewPayload;
}

/**
 * @brief Records sell or buy volume into the active cycle via POST /api/market/trade.
 * @param side Trade side ('sell' or 'buy').
 * @param items Line items with itemId and positive quantity.
 * @return Updated MarketOverviewPayload.
 */
import type {
  GardenActionPayload,
  MutantGardenActionPayload,
  RestaurantActionPayload,
} from '../../shared/types';
import type { MutantGardenState, SeasonSnapshot } from '../mutant/mutantCatalog';

export async function recordMarketTrade(
  side: 'sell' | 'buy',
  items: Array<{ itemId: string; qty: number }>,
  guestId?: string,
): Promise<MarketOverviewPayload & { state?: GardenState }> {
  const response = await fetch('/api/market/trade', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ guestId, side, items }),
  });
  if (!response.ok) {
    throw new Error(`Market trade failed (${response.status})`);
  }
  return (await response.json()) as MarketOverviewPayload & { state?: GardenState };
}

/**
 * @brief Executes an authoritative Garden/Livestock/World/Town action on POST /api/garden/action.
 * @param guestId Persistent guest ID when not signed in.
 * @param action Discriminated GardenActionPayload.
 * @return Server-authoritative ok flag, world clock, updated GardenState, Market overview, and actionLog.
 */
export async function postGardenAction(
  guestId: string,
  action: GardenActionPayload,
): Promise<{
  ok: boolean;
  world: GardenWorldInfo;
  state: GardenState;
  market: MarketOverviewPayload;
  actionLog: string;
}> {
  const response = await fetch('/api/garden/action', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, action }),
  });
  const data = (await response.json()) as {
    ok?: boolean;
    world: GardenWorldInfo;
    state: GardenState;
    market: MarketOverviewPayload;
    actionLog: string;
    error?: string;
  };
  if (!response.ok && !data.state) {
    throw new Error(data.error ?? `Garden action failed (${response.status})`);
  }
  return {
    ok: Boolean(data.ok),
    world: data.world,
    state: data.state,
    market: data.market,
    actionLog: data.actionLog ?? '',
  };
}

/**
 * @brief Fetches the unified authoritative Game State (Garden, Bistro, World Clock, and Market) from GET /api/game/state.
 * @param guestId Persistent guest ID when not signed in.
 * @return Unified game snapshot from D1.
 */
export async function fetchGameState(guestId: string): Promise<{
  world: GardenWorldInfo;
  state: GardenState;
  neighbors: GardenNeighborSummary[];
  crops: Record<string, CropSpec>;
  worldItems: Record<string, WorldItemSpec>;
  market: MarketOverviewPayload;
}> {
  const response = await fetch(`/api/game/state?guestId=${encodeURIComponent(guestId)}`, {
    headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
  });
  if (!response.ok) {
    throw new Error(`Game state fetch failed (${response.status})`);
  }
  return (await response.json()) as {
    world: GardenWorldInfo;
    state: GardenState;
    neighbors: GardenNeighborSummary[];
    crops: Record<string, CropSpec>;
    worldItems: Record<string, WorldItemSpec>;
    market: MarketOverviewPayload;
  };
}

/**
 * @brief Builds the WebSocket URL for connecting to /api/game/ws with Bearer token (if signed in) and guestId.
 * @param guestId Fallback guest identifier.
 * @return Absolute ws:// or wss:// WebSocket URL.
 */
export function buildGameWebSocketUrl(guestId: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({ guestId });
  const token = getStoredAuthToken();
  if (token) {
    params.set('token', token);
  }
  return `${proto}//${window.location.host}/api/game/ws?${params.toString()}`;
}

/**
 * @brief Executes an authoritative Restaurant action on the Cloudflare Worker D1 backend.
 * @param guestId Persistent guest ID when not signed in.
 * @param action Restaurant action payload.
 * @return Authoritative world info, updated GardenState, and optional MarketOverviewPayload.
 */
export async function postRestaurantAction(
  guestId: string,
  action: RestaurantActionPayload,
): Promise<{
  ok: boolean;
  world: GardenWorldInfo;
  state: GardenState;
  market?: MarketOverviewPayload;
  actionLog?: string;
}> {
  const response = await fetch('/api/restaurant/action', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, action }),
  });
  const data = (await response.json()) as {
    ok?: boolean;
    world: GardenWorldInfo;
    state: GardenState;
    market?: MarketOverviewPayload;
    actionLog?: string;
    error?: string;
  };
  if (!response.ok && !data.state) {
    throw new Error(data.error ?? `Restaurant action failed (${response.status})`);
  }
  return {
    ok: data.ok ?? response.ok,
    world: data.world,
    state: data.state,
    market: data.market,
    actionLog: data.actionLog,
  };
}

/**
 * @brief Fetches a neighbor's Bistro & Garden state from D1 for read-only visiting.
 * @param ownerId Neighbor owner ID.
 * @return Neighbor profile, world info, and synced GardenState.
 */
export async function visitNeighborRestaurant(ownerId: string): Promise<{
  world: GardenWorldInfo;
  owner: { ownerId: string; username: string; displayName: string };
  state: GardenState;
}> {
  const response = await fetch(`/api/restaurant/visit?ownerId=${encodeURIComponent(ownerId)}`, {
    headers: buildApiHeaders(),
  });
  if (!response.ok) {
    throw new Error(`Visit neighbor restaurant failed (${response.status})`);
  }
  return (await response.json()) as {
    world: GardenWorldInfo;
    owner: { ownerId: string; username: string; displayName: string };
    state: GardenState;
  };
}

/**
 * @brief Loads authoritative Mutant Garden state and seasonal rotation from GET /api/mutant-garden/state.
 * @param guestId Fallback guest identifier when not signed in.
 * @return Server clock, player MutantGardenState, and deterministic SeasonSnapshot.
 */
export async function fetchMutantGardenState(guestId: string): Promise<{
  ownerId: string;
  actor: string;
  serverTimeMs: number;
  state: MutantGardenState;
  season: SeasonSnapshot;
}> {
  const response = await fetch(`/api/mutant-garden/state?guestId=${encodeURIComponent(guestId)}`, {
    headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
  });
  if (!response.ok) {
    throw new Error(`Mutant Garden fetch failed (${response.status})`);
  }
  return (await response.json()) as {
    ownerId: string;
    actor: string;
    serverTimeMs: number;
    state: MutantGardenState;
    season: SeasonSnapshot;
  };
}

/**
 * @brief Dispatches an authoritative Mutant Garden action on POST /api/mutant-garden/action.
 * @param guestId Fallback guest identifier when not signed in.
 * @param action Discriminated MutantGardenActionPayload.
 * @return Authoritative outcome, updated MutantGardenState, SeasonSnapshot, and Vietnamese actionLog.
 */
export async function postMutantGardenAction(
  guestId: string,
  action: MutantGardenActionPayload,
): Promise<{
  ok: boolean;
  serverTimeMs: number;
  state: MutantGardenState;
  season: SeasonSnapshot;
  actionLog: string;
  error?: string;
}> {
  const response = await fetch('/api/mutant-garden/action', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, action }),
  });
  const data = (await response.json()) as {
    ok?: boolean;
    serverTimeMs: number;
    state: MutantGardenState;
    season: SeasonSnapshot;
    actionLog?: string;
    error?: string;
  };
  if (!response.ok && !data.state) {
    throw new Error(data.error ?? `Mutant Garden action failed (${response.status})`);
  }
  return {
    ok: data.ok ?? response.ok,
    serverTimeMs: data.serverTimeMs ?? Date.now(),
    state: data.state,
    season: data.season,
    actionLog: data.actionLog ?? data.error ?? '',
    error: data.error,
  };
}

/** @brief Public P2P mutated seed listing returned by `/api/mutant-garden/market`. */
export interface MutantSeedMarketListing {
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

/**
 * @brief Fetches open P2P mutated seed listings from `GET /api/mutant-garden/market`.
 * @return Active listings and server clock.
 */
export async function fetchMutantSeedMarket(): Promise<{
  listings: MutantSeedMarketListing[];
  serverTimeMs: number;
}> {
  const response = await fetch('/api/mutant-garden/market', { headers: buildApiHeaders() });
  if (!response.ok) {
    throw new Error(`Mutant seed market fetch failed (${response.status})`);
  }
  return (await response.json()) as { listings: MutantSeedMarketListing[]; serverTimeMs: number };
}

/**
 * @brief Lists mutated seed packets from player's bag onto the P2P market.
 * @param guestId Fallback guest identifier.
 * @param input Seed ID, canonical effects, quantity, and unit coin price.
 * @return Updated state, season, and refreshed P2P listings.
 */
export async function listMutantSeedOnMarket(
  guestId: string,
  input: { seed: AnySeedId; effects: readonly EffectId[]; qty: number; unitPrice: number },
): Promise<{
  ok: boolean;
  state: MutantGardenState;
  season: SeasonSnapshot;
  listings: MutantSeedMarketListing[];
  error?: string;
}> {
  const response = await fetch('/api/mutant-garden/market/list', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, ...input }),
  });
  return (await response.json()) as {
    ok: boolean;
    state: MutantGardenState;
    season: SeasonSnapshot;
    listings: MutantSeedMarketListing[];
    error?: string;
  };
}

/**
 * @brief Purchases mutated seed packets from a P2P listing.
 * @param guestId Fallback guest identifier.
 * @param listingId Target P2P listing ID.
 * @param qty Packet quantity to purchase.
 * @return Updated buyer state, season, and refreshed P2P listings.
 */
export async function buyMutantSeedFromMarket(
  guestId: string,
  listingId: string,
  qty: number,
): Promise<{
  ok: boolean;
  state: MutantGardenState;
  season: SeasonSnapshot;
  listings: MutantSeedMarketListing[];
  error?: string;
}> {
  const response = await fetch('/api/mutant-garden/market/buy', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, listingId, qty }),
  });
  return (await response.json()) as {
    ok: boolean;
    state: MutantGardenState;
    season: SeasonSnapshot;
    listings: MutantSeedMarketListing[];
    error?: string;
  };
}

/**
 * @brief Cancels seller's open P2P listing and returns remaining mutated seeds to bag.
 * @param guestId Fallback guest identifier.
 * @param listingId Target P2P listing ID.
 * @return Updated seller state, season, and refreshed P2P listings.
 */
export async function cancelMutantSeedListing(
  guestId: string,
  listingId: string,
): Promise<{
  ok: boolean;
  state: MutantGardenState;
  season: SeasonSnapshot;
  listings: MutantSeedMarketListing[];
  error?: string;
}> {
  const response = await fetch('/api/mutant-garden/market/cancel', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, listingId }),
  });
  return (await response.json()) as {
    ok: boolean;
    state: MutantGardenState;
    season: SeasonSnapshot;
    listings: MutantSeedMarketListing[];
    error?: string;
  };
}

/** @brief Live Cloudflare Worker and D1 telemetry returned by `GET /api/system/status`. */
export interface SystemStatusResponse {
  readonly ok: boolean;
  readonly service: string;
  readonly environment: string;
  readonly ideVersion: string;
  readonly colo: string;
  readonly host: string;
  readonly cronSchedule: string;
  readonly serverTimeMs: number;
  readonly dbCounts: {
    readonly users: number;
    readonly mutantGardens: number;
    readonly openMutantListings: number;
    readonly serverLogs: number;
  };
}

/**
 * @brief Fetches live Cloudflare Worker & D1 telemetry from `GET /api/system/status`.
 * @return Live system status snapshot.
 */
export async function fetchSystemStatus(): Promise<SystemStatusResponse> {
  const response = await fetch('/api/system/status', { headers: buildApiHeaders() });
  if (!response.ok) {
    throw new Error(`System status fetch failed (${response.status})`);
  }
  return (await response.json()) as SystemStatusResponse;
}

/**
 * @brief Lists active (non-expired) R2 Dropbox files belonging to the signed-in user.
 * @return Payload containing active DropboxFileItem list, TTL, and upload byte ceiling.
 */
export async function fetchDropboxFiles(): Promise<{
  ttlSeconds: number;
  maxFileBytes: number;
  files: DropboxFileItem[];
}> {
  const response = await fetch('/api/dropbox/files', {
    headers: buildApiHeaders(),
    credentials: 'include',
  });
  const data = (await response.json()) as {
    ttlSeconds?: number;
    maxFileBytes?: number;
    files?: DropboxFileItem[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error ?? `Dropbox list failed (${response.status})`);
  }
  return {
    ttlSeconds: data.ttlSeconds ?? 3600,
    maxFileBytes: data.maxFileBytes ?? 95 * 1024 * 1024,
    files: data.files ?? [],
  };
}

/**
 * @brief Streams one file directly to Cloudflare R2 via POST /api/dropbox/upload with live progress callback.
 * @param file Browser File object to upload.
 * @param onProgress Optional callback receiving percent completion (`0..100`).
 * @return Stored DropboxFileItem record.
 */
export function uploadDropboxFile(
  file: File,
  onProgress?: (percent: number) => void,
  pinCode?: string,
): Promise<DropboxFileItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/dropbox/upload', true);
    xhr.withCredentials = true;
    const token = getStoredAuthToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    xhr.setRequestHeader('X-Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('X-File-Size', String(file.size));
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    const cleanPin = (pinCode ?? '').trim();
    if (cleanPin) {
      xhr.setRequestHeader('X-Dropbox-Pin', cleanPin);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as { file?: DropboxFileItem; error?: string };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.file) {
          resolve(parsed.file);
        } else {
          reject(new Error(parsed.error ?? `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during file upload.'));
    xhr.send(file);
  });
}

/**
 * @brief Deletes one owned Dropbox file immediately via DELETE /api/dropbox/files/:id.
 * @param fileId Target file UUID.
 */
export async function deleteDropboxFile(fileId: string): Promise<void> {
  const response = await fetch(`/api/dropbox/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: buildApiHeaders(),
    credentials: 'include',
  });
  const data = (await response.json()) as { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Delete failed (${response.status})`);
  }
}

/**
 * @brief Fetches community stock discussion posts stored in Cloudflare D1 for a specific ticker.
 * @param symbol Target stock symbol.
 * @return List of StockCommentItem records.
 */
export async function fetchStockComments(symbol: string): Promise<StockCommentItem[]> {
  const response = await fetch(`/api/stock/comments?symbol=${encodeURIComponent(symbol)}`, {
    cache: 'no-store',
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { comments?: StockCommentItem[] };
  return data.comments ?? [];
}

/**
 * @brief Submits an authenticated community comment on a stock ticker to D1.
 * @param symbol Target stock symbol.
 * @param sentiment Author sentiment stance.
 * @param body Comment text body.
 * @return Created StockCommentItem.
 */
export async function postStockComment(
  symbol: string,
  sentiment: 'bullish' | 'bearish' | 'neutral',
  body: string,
): Promise<StockCommentItem> {
  const response = await fetch('/api/stock/comments', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify({ symbol, sentiment, body }),
  });
  const data = (await response.json()) as { comment?: StockCommentItem; error?: string };
  if (!response.ok || !data.comment) {
    throw new Error(data.error ?? `Comment failed (${response.status})`);
  }
  return data.comment;
}

/**
 * @brief Loads the authenticated user's Paper Trading portfolio state from Cloudflare D1.
 * @return User's StockPortfolioState.
 */
export async function fetchStockPortfolio(): Promise<StockPortfolioState> {
  const response = await fetch('/api/stock/portfolio', {
    headers: buildApiHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await response.json()) as { portfolio?: StockPortfolioState; error?: string };
  if (!response.ok || !data.portfolio) {
    throw new Error(data.error ?? `Portfolio fetch failed (${response.status})`);
  }
  return data.portfolio;
}

/**
 * @brief Executes a Paper Trading buy/sell order persisted to Cloudflare D1.
 * @param side Order direction ('buy' | 'sell').
 * @param symbol Stock symbol.
 * @param qty Share quantity.
 * @param price Execution price in thousand VND.
 * @return Updated StockPortfolioState.
 */
export async function submitPaperOrder(
  side: 'buy' | 'sell',
  symbol: string,
  qty: number,
  price: number,
): Promise<StockPortfolioState> {
  const response = await fetch('/api/stock/portfolio/order', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify({ side, symbol, qty, price }),
  });
  const data = (await response.json()) as { portfolio?: StockPortfolioState; error?: string };
  if (!response.ok || !data.portfolio) {
    throw new Error(data.error ?? `Order failed (${response.status})`);
  }
  return data.portfolio;
}

/**
 * @brief Fetches the cross-server Leaderboard across Mutant Garden, Bistro, and Stock Paper Trading.
 * @return LeaderboardSnapshot object.
 */
export async function fetchLeaderboard(): Promise<LeaderboardSnapshot> {
  const response = await fetch('/api/leaderboard', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Leaderboard fetch failed (${response.status})`);
  }
  return (await response.json()) as LeaderboardSnapshot;
}

/**
 * @brief Lists active P2P Mutant Seed Exchange offers in D1.
 * @return Array of MutantMarketListing items.
 */
export async function fetchMutantMarket(): Promise<MutantMarketListing[]> {
  const response = await fetch('/api/mutant/market', { cache: 'no-store' });
  if (!response.ok) return [];
  const data = (await response.json()) as { listings?: MutantMarketListing[] };
  return data.listings ?? [];
}

/**
 * @brief Creates a P2P Mutant Seed sell listing on D1.
 * @param seedId Seed ID from Mutant Garden catalog.
 * @param qty Packet count.
 * @param priceCoins Total asking coins.
 * @return Created listing.
 */
export async function createMutantMarketOffer(
  seedId: string,
  qty: number,
  priceCoins: number,
): Promise<MutantMarketListing> {
  const response = await fetch('/api/mutant/market/list', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify({ seedId, qty, priceCoins }),
  });
  const data = (await response.json()) as { listing?: MutantMarketListing; error?: string };
  if (!response.ok || !data.listing) {
    throw new Error(data.error ?? `Create listing failed (${response.status})`);
  }
  return data.listing;
}

/**
 * @brief Purchases or cancels a P2P Mutant Seed listing on D1.
 * @param listingId Target listing UUID.
 * @return Result message string.
 */
export async function buyMutantMarketOffer(listingId: string): Promise<string> {
  const response = await fetch('/api/mutant/market/buy', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify({ listingId }),
  });
  const data = (await response.json()) as { message?: string; error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Trade failed (${response.status})`);
  }
  return data.message ?? 'Giao dịch thành công!';
}

/**
 * @brief Fetches public B1+ reading article summaries from Lingua.com via Worker API.
 * @param lang Lingua language track (defaults to `'english'`).
 * @param minLevel Minimum CEFR level (`'B1' | 'B2' | 'C1' | 'C2'`).
 * @param fresh When true, bypasses the Worker isolate cache.
 * @return Article list payload with metadata.
 */
export async function fetchLinguaArticles(
  lang = 'english',
  minLevel: LinguaCefrLevel = 'B1',
  fresh = false,
): Promise<{
  language: string;
  minLevel: LinguaCefrLevel;
  sourceUrl: string;
  articles: LinguaArticleSummary[];
  cachedAt: string;
}> {
  const params = new URLSearchParams({ lang, minLevel });
  if (fresh) params.set('fresh', '1');
  const response = await fetch(`/api/lingua/articles?${params.toString()}`, {
    cache: fresh ? 'no-store' : 'default',
  });
  const data = (await response.json()) as {
    language?: string;
    minLevel?: LinguaCefrLevel;
    sourceUrl?: string;
    articles?: LinguaArticleSummary[];
    cachedAt?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error ?? `Failed to load Lingua articles (${response.status})`);
  }
  return {
    language: data.language ?? lang,
    minLevel: data.minLevel ?? minLevel,
    sourceUrl: data.sourceUrl ?? `https://lingua.com/${lang}/reading/`,
    articles: data.articles ?? [],
    cachedAt: data.cachedAt ?? new Date().toISOString(),
  };
}

/**
 * @brief Fetches full parsed reading passage and comprehension questions for a single Lingua article.
 * @param lang Lingua language track (defaults to `'english'`).
 * @param slug Article URL slug (e.g. `'supermarket'`).
 * @param fresh When true, bypasses the Worker isolate cache.
 * @return Parsed LinguaArticleDetail.
 */
export async function fetchLinguaArticle(
  lang = 'english',
  slug: string,
  fresh = false,
): Promise<LinguaArticleDetail> {
  const params = new URLSearchParams({ lang, slug });
  if (fresh) params.set('fresh', '1');
  const response = await fetch(`/api/lingua/article?${params.toString()}`, {
    cache: fresh ? 'no-store' : 'default',
  });
  const data = (await response.json()) as { article?: LinguaArticleDetail; error?: string };
  if (!response.ok || !data.article) {
    throw new Error(data.error ?? `Failed to load article (${response.status})`);
  }
  return data.article;
}

/**
 * @brief Fetches the authenticated user's saved stock watchlist collections ("Bộ sưu tập") from Cloudflare D1.
 * @return Watchlist state and `isNew` flag when the account had no prior D1 row.
 */
export async function fetchStockWatchlists(): Promise<{
  watchlists: StockWatchlistState;
  isNew: boolean;
}> {
  const response = await fetch('/api/stock/watchlists', {
    headers: buildApiHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  const data = (await response.json()) as {
    watchlists?: StockWatchlistState;
    isNew?: boolean;
    error?: string;
  };
  if (!response.ok || !data.watchlists) {
    throw new Error(data.error ?? `Watchlists fetch failed (${response.status})`);
  }
  return {
    watchlists: data.watchlists,
    isNew: Boolean(data.isNew),
  };
}

/**
 * @brief Persists the authenticated user's stock watchlist collections to Cloudflare D1.
 * @param activeCollectionId Active collection ID.
 * @param collections Ordered collection list.
 * @return Saved normalized StockWatchlistState.
 */
export async function saveStockWatchlists(
  activeCollectionId: string,
  collections: readonly StockWatchlistCollection[],
): Promise<StockWatchlistState> {
  const response = await fetch('/api/stock/watchlists', {
    method: 'PUT',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify({ activeCollectionId, collections }),
  });
  const data = (await response.json()) as { watchlists?: StockWatchlistState; error?: string };
  if (!response.ok || !data.watchlists) {
    throw new Error(data.error ?? `Watchlists save failed (${response.status})`);
  }
  return data.watchlists;
}

/**
 * @brief Loads the authoritative Pokémon Trainer state from Cloudflare D1.
 * @param guestId Persistent guest ID when not signed in.
 * @return Hydrated PokemonTrainerState.
 */
export async function fetchPokemonTrainerState(
  guestId: string,
): Promise<import('../../shared/types').PokemonTrainerState> {
  const response = await fetch(`/api/pokemon/state?guestId=${encodeURIComponent(guestId)}`, {
    headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch Pokémon trainer state (${response.status})`);
  }
  const data = (await response.json()) as {
    state: import('../../shared/types').PokemonTrainerState;
  };
  return data.state;
}

/**
 * @brief Fetches the server-wide Infinite Battle Tower rankings and the caller's standing.
 * @param guestId Persistent guest ID when not signed in.
 * @return Hydrated `PokemonTowerLeaderboardSnapshot`.
 */
export async function fetchPokemonTowerLeaderboard(
  guestId: string,
): Promise<import('../../shared/types').PokemonTowerLeaderboardSnapshot> {
  const response = await fetch(
    `/api/pokemon/tower-leaderboard?guestId=${encodeURIComponent(guestId)}`,
    {
      headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
      cache: 'no-store',
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch Battle Tower leaderboard (${response.status})`);
  }
  return (await response.json()) as import('../../shared/types').PokemonTowerLeaderboardSnapshot;
}

/**
 * @brief Fetches a public Pokémon Trainer Profile Card by username or owner ID from `GET /api/pokemon/profile/:username`.
 * @param username Target trainer handle or owner ID.
 * @return Hydrated `PokemonPublicProfile`.
 */
export async function fetchPokemonPublicProfile(
  username: string,
): Promise<import('../../shared/types').PokemonPublicProfile> {
  const response = await fetch(`/api/pokemon/profile/${encodeURIComponent(username.trim())}`, {
    headers: buildApiHeaders(),
    cache: 'no-store',
  });
  const data = (await response.json()) as {
    profile?: import('../../shared/types').PokemonPublicProfile;
    error?: string;
  };
  if (!response.ok || !data.profile) {
    throw new Error(data.error ?? `Failed to load trainer profile (${response.status})`);
  }
  return data.profile;
}

/**
 * @brief Lists opponent teams from D1 for Offline Async PvP Mirror battles (`GET /api/pokemon/mirror-opponents`).
 * @param guestId Persistent guest ID when not signed in.
 * @return List of `PokemonMirrorOpponent` squads (excluding caller).
 */
export async function fetchPokemonMirrorOpponents(
  guestId: string,
): Promise<import('../../shared/types').PokemonMirrorOpponent[]> {
  const response = await fetch(
    `/api/pokemon/mirror-opponents?guestId=${encodeURIComponent(guestId)}`,
    {
      headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
      cache: 'no-store',
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch mirror opponents (${response.status})`);
  }
  const data = (await response.json()) as {
    opponents?: import('../../shared/types').PokemonMirrorOpponent[];
  };
  return data.opponents ?? [];
}

/**
 * @brief Fetches Ranked Online PvP ELO Season rankings from `GET /api/pokemon/pvp-leaderboard`.
 * @param guestId Persistent guest ID when not signed in.
 * @return Hydrated `PokemonPvpLeaderboardSnapshot`.
 */
export async function fetchPokemonPvpLeaderboard(
  guestId: string,
): Promise<import('../../shared/types').PokemonPvpLeaderboardSnapshot> {
  const response = await fetch(
    `/api/pokemon/pvp-leaderboard?guestId=${encodeURIComponent(guestId)}`,
    {
      headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
      cache: 'no-store',
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch PvP leaderboard (${response.status})`);
  }
  return (await response.json()) as import('../../shared/types').PokemonPvpLeaderboardSnapshot;
}

/**
 * @brief Fetches the shared server World Raid Boss overview from `GET /api/pokemon/raid`.
 * @param guestId Persistent guest ID when not signed in.
 * @return Hydrated `PokemonWorldRaidOverview`.
 */
export async function fetchPokemonWorldRaid(
  guestId: string,
): Promise<import('../../shared/types').PokemonWorldRaidOverview> {
  const response = await fetch(`/api/pokemon/raid?guestId=${encodeURIComponent(guestId)}`, {
    headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch World Raid overview (${response.status})`);
  }
  return (await response.json()) as import('../../shared/types').PokemonWorldRaidOverview;
}

/**
 * @brief Submits a 5-turn World Raid Boss strike via `POST /api/pokemon/raid/attack`.
 * @param guestId Persistent guest ID when not signed in.
 * @param partyIndices Optional array of party indices participating in the strike.
 * @return Strike result with updated trainer, raid overview, and turn logs.
 */
export async function postPokemonRaidAttack(
  guestId: string,
  partyIndices?: number[],
): Promise<{
  ok: boolean;
  trainer: import('../../shared/types').PokemonTrainerState;
  overview: import('../../shared/types').PokemonWorldRaidOverview;
  damageDealt: number;
  raidDefeated: boolean;
  turnLogs: string[];
  actionLog: string;
}> {
  const response = await fetch('/api/pokemon/raid/attack', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, partyIndices }),
  });
  return (await response.json()) as {
    ok: boolean;
    trainer: import('../../shared/types').PokemonTrainerState;
    overview: import('../../shared/types').PokemonWorldRaidOverview;
    damageDealt: number;
    raidDefeated: boolean;
    turnLogs: string[];
    actionLog: string;
  };
}

/**
 * @brief Claims completion rewards for a defeated/expired World Raid via `POST /api/pokemon/raid/claim`.
 * @param guestId Persistent guest ID when not signed in.
 * @param raidId Target finished World Raid ID.
 * @return Updated trainer state and World Raid overview.
 */
export async function postPokemonRaidClaim(
  guestId: string,
  raidId: string,
): Promise<{
  ok: boolean;
  trainer: import('../../shared/types').PokemonTrainerState;
  overview: import('../../shared/types').PokemonWorldRaidOverview;
  actionLog: string;
}> {
  const response = await fetch('/api/pokemon/raid/claim', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, raidId }),
  });
  return (await response.json()) as {
    ok: boolean;
    trainer: import('../../shared/types').PokemonTrainerState;
    overview: import('../../shared/types').PokemonWorldRaidOverview;
    actionLog: string;
  };
}

/**
 * @brief Lists active P2P Pokémon Marketplace offers from `GET /api/pokemon/trade/listings`.
 * @return Array of open `PokemonTradeListing` items.
 */
export async function fetchPokemonTradeListings(): Promise<
  import('../../shared/types').PokemonTradeListing[]
> {
  const response = await fetch('/api/pokemon/trade/listings', {
    headers: buildApiHeaders(),
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch Pokémon P2P listings (${response.status})`);
  }
  const data = (await response.json()) as {
    listings?: import('../../shared/types').PokemonTradeListing[];
  };
  return data.listings ?? [];
}

/**
 * @brief Lists an authenticated player's Box Pokémon onto the P2P Exchange (`POST /api/pokemon/trade/list`).
 * @param guestId Persistent fallback guest ID.
 * @param boxIndex Target index inside trainer's PC Box.
 * @param priceYen Asking PokéYen price.
 * @return Result containing `ok`, updated trainer, open listings, and log message.
 */
export async function postPokemonTradeList(
  guestId: string,
  boxIndex: number,
  priceYen: number,
): Promise<{
  ok: boolean;
  trainer?: import('../../shared/types').PokemonTrainerState;
  listings?: import('../../shared/types').PokemonTradeListing[];
  actionLog?: string;
  error?: string;
}> {
  const response = await fetch('/api/pokemon/trade/list', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, boxIndex, priceYen }),
  });
  return (await response.json()) as {
    ok: boolean;
    trainer?: import('../../shared/types').PokemonTrainerState;
    listings?: import('../../shared/types').PokemonTradeListing[];
    actionLog?: string;
    error?: string;
  };
}

/**
 * @brief Purchases an open P2P Pokémon listing (`POST /api/pokemon/trade/buy`).
 * @param guestId Persistent fallback guest ID.
 * @param listingId Target P2P trade listing ID.
 * @return Result containing updated buyer state and listings.
 */
export async function postPokemonTradeBuy(
  guestId: string,
  listingId: string,
): Promise<{
  ok: boolean;
  trainer?: import('../../shared/types').PokemonTrainerState;
  listings?: import('../../shared/types').PokemonTradeListing[];
  actionLog?: string;
  error?: string;
}> {
  const response = await fetch('/api/pokemon/trade/buy', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, listingId }),
  });
  return (await response.json()) as {
    ok: boolean;
    trainer?: import('../../shared/types').PokemonTrainerState;
    listings?: import('../../shared/types').PokemonTradeListing[];
    actionLog?: string;
    error?: string;
  };
}

/**
 * @brief Cancels the signed-in seller's open P2P listing (`POST /api/pokemon/trade/cancel`).
 * @param guestId Persistent fallback guest ID.
 * @param listingId Target P2P listing ID.
 * @return Updated trainer state and listings.
 */
export async function postPokemonTradeCancel(
  guestId: string,
  listingId: string,
): Promise<{
  ok: boolean;
  trainer?: import('../../shared/types').PokemonTrainerState;
  listings?: import('../../shared/types').PokemonTradeListing[];
  actionLog?: string;
  error?: string;
}> {
  const response = await fetch('/api/pokemon/trade/cancel', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, listingId }),
  });
  return (await response.json()) as {
    ok: boolean;
    trainer?: import('../../shared/types').PokemonTrainerState;
    listings?: import('../../shared/types').PokemonTradeListing[];
    actionLog?: string;
    error?: string;
  };
}

/**
 * @brief Trades a PC Box Pokémon through the global Wonder Trade pool (`POST /api/pokemon/trade/wonder`).
 * @param guestId Persistent fallback guest ID.
 * @param boxIndex Target index inside trainer's PC Box.
 * @return Result containing updated trainer, received Pokémon, and partner name.
 */
export async function postPokemonWonderTrade(
  guestId: string,
  boxIndex: number,
): Promise<{
  ok: boolean;
  trainer?: import('../../shared/types').PokemonTrainerState;
  receivedPokemon?: import('../../shared/types').PokemonOwnedInstance | null;
  partnerName?: string | null;
  actionLog?: string;
  error?: string;
}> {
  const response = await fetch('/api/pokemon/trade/wonder', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, boxIndex }),
  });
  return (await response.json()) as {
    ok: boolean;
    trainer?: import('../../shared/types').PokemonTrainerState;
    receivedPokemon?: import('../../shared/types').PokemonOwnedInstance | null;
    partnerName?: string | null;
    actionLog?: string;
    error?: string;
  };
}

/**
 * @brief Executes an authoritative Pokémon Trainer / PvE action on POST /api/pokemon/action.
 * @param guestId Persistent guest ID when not signed in.
 * @param action Discriminated PokemonActionPayload.
 * @return Result with ok flag, updated state, and actionLog.
 */
export async function postPokemonAction(
  guestId: string,
  action: import('../../shared/types').PokemonActionPayload,
): Promise<{
  ok: boolean;
  state: import('../../shared/types').PokemonTrainerState;
  actionLog: string;
}> {
  const response = await fetch('/api/pokemon/action', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, action }),
  });
  const data = (await response.json()) as {
    ok?: boolean;
    state: import('../../shared/types').PokemonTrainerState;
    actionLog?: string;
    error?: string;
  };
  if (!response.ok && !data.state) {
    throw new Error(data.error ?? `Pokémon action failed (${response.status})`);
  }
  return {
    ok: data.ok ?? response.ok,
    state: data.state,
    actionLog: data.actionLog ?? '',
  };
}

/**
 * @brief Builds the WebSocket URL for connecting to an authoritative BidaRoomDO session (/api/bida/ws).
 * @param roomId Shared room identifier slug (e.g. `A1B2C3`).
 * @param guestId Persistent guest ID fallback when unauthenticated.
 * @param mode Initial rule variant (`pool` | `libre`) used when instantiating a fresh room.
 * @param collab Initial collab mode (`coop` | `pvp`) used when instantiating a fresh room.
 * @return `ws://` or `wss://` WebSocket URL.
 */
export function buildBidaWebSocketUrl(
  roomId: string,
  guestId: string,
  mode: import('../../shared/bidaTypes').BidaGameMode = 'pool',
  collab: import('../../shared/bidaTypes').BidaCollabMode = 'coop',
): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({
    room: roomId.trim().toUpperCase() || 'LOBBY',
    mode,
    collab,
  });
  const token = getStoredAuthToken();
  if (token) params.set('token', token);
  if (guestId) params.set('guestId', guestId);
  return `${protocol}//${window.location.host}/api/bida/ws?${params.toString()}`;
}

/**
 * @brief Builds the WebSocket URL for the real-time Pokémon PvP Arena (/api/pokemon/ws).
 * @param guestId Persistent guest ID when not signed in.
 * @return `ws://` or `wss://` WebSocket URL.
 */
export function buildPokemonArenaWebSocketUrl(guestId: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams();
  const token = getStoredAuthToken();
  if (token) params.set('token', token);
  if (guestId) params.set('guestId', guestId);
  return `${protocol}//${window.location.host}/api/pokemon/ws?${params.toString()}`;
}

/**
 * @brief Builds the WebSocket URL for real-time PokeArena fair-play draft & battle rooms (/api/pokearena/ws).
 * @param roomId Alphanumeric room code slug.
 * @param guestId Persistent guest ID when signed out.
 * @return `ws://` or `wss://` WebSocket URL.
 */
export function buildPokeArenaWebSocketUrl(roomId: string, guestId: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({
    room: roomId.trim().toUpperCase() || 'ARENA1',
  });
  const token = getStoredAuthToken();
  if (token) params.set('token', token);
  if (guestId) params.set('guestId', guestId);
  return `${protocol}//${window.location.host}/api/pokearena/ws?${params.toString()}`;
}

/**
 * @brief Fetches active Community Events, live quest progression, claim history, and wallet summary (`GET /api/events`).
 * @param guestId Persistent fallback guest ID when unauthenticated.
 * @return Hydrated {@link import('../../shared/eventTypes').CommunityEventsOverviewResponse}.
 */
export async function fetchCommunityEvents(
  guestId: string,
): Promise<import('../../shared/eventTypes').CommunityEventsOverviewResponse> {
  const response = await fetch(`/api/events?guestId=${encodeURIComponent(guestId)}`, {
    headers: buildApiHeaders({ 'X-Guest-Id': guestId }),
  });
  if (!response.ok) {
    throw new Error(`Không tải được danh sách Event (${response.status})`);
  }
  return (await response.json()) as import('../../shared/eventTypes').CommunityEventsOverviewResponse;
}

/**
 * @brief Claims an Event Gift, completed Event Quest reward, or All-Quest Completion Bonus (`POST /api/events/claim`).
 * @param guestId Persistent fallback guest ID.
 * @param eventId Target D1 event ID.
 * @param claimKey `'direct'`, `'bonus'`, or `'quest:<questId>'`.
 * @return Updated overview and reward summary.
 */
export async function claimCommunityEvent(
  guestId: string,
  eventId: string,
  claimKey: 'direct' | 'bonus' | `quest:${string}`,
): Promise<import('../../shared/eventTypes').CommunityEventClaimResponse> {
  const response = await fetch('/api/events/claim', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json', 'X-Guest-Id': guestId }),
    body: JSON.stringify({ guestId, eventId, claimKey }),
  });
  return (await response.json()) as import('../../shared/eventTypes').CommunityEventClaimResponse;
}

/**
 * @brief Creates or updates a database Event entry (`POST /api/events/admin/save`, Admin only).
 * @param payload Event metadata, direct gift, quests list, and optional completion bonus.
 * @return Updated event ID and overview snapshot.
 */
export async function saveCommunityEventAdmin(
  payload: import('../../shared/eventTypes').CommunityEventAdminSaveRequest,
): Promise<{
  ok: boolean;
  eventId?: string;
  overview?: import('../../shared/eventTypes').CommunityEventsOverviewResponse;
  error?: string;
}> {
  const response = await fetch('/api/events/admin/save', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return (await response.json()) as {
    ok: boolean;
    eventId?: string;
    overview?: import('../../shared/eventTypes').CommunityEventsOverviewResponse;
    error?: string;
  };
}

/**
 * @brief Toggles whether a D1 Event is enabled (`POST /api/events/admin/toggle`, Admin only).
 * @param eventId Target event ID.
 * @param enabled Target state.
 * @return Updated overview snapshot.
 */
export async function toggleCommunityEventAdmin(
  eventId: string,
  enabled: boolean,
): Promise<{
  ok: boolean;
  overview?: import('../../shared/eventTypes').CommunityEventsOverviewResponse;
  error?: string;
}> {
  const response = await fetch('/api/events/admin/toggle', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ eventId, enabled }),
  });
  return (await response.json()) as {
    ok: boolean;
    overview?: import('../../shared/eventTypes').CommunityEventsOverviewResponse;
    error?: string;
  };
}

/**
 * @brief Permanently deletes a D1 Event and its claims (`DELETE /api/events/admin/:id`, Admin only).
 * @param eventId Target event ID.
 * @return Updated overview snapshot.
 */
export async function deleteCommunityEventAdmin(eventId: string): Promise<{
  ok: boolean;
  overview?: import('../../shared/eventTypes').CommunityEventsOverviewResponse;
  error?: string;
}> {
  const response = await fetch(`/api/events/admin/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: buildApiHeaders(),
  });
  return (await response.json()) as {
    ok: boolean;
    overview?: import('../../shared/eventTypes').CommunityEventsOverviewResponse;
    error?: string;
  };
}

/**
 * @brief Fetches the full cross-game Event Creator catalog (`GET /api/events/catalog`).
 * @return Structured catalog covering Pokémon items/berries/charms/starters, Garden items, Flower items, Mutant seeds/supplies/tools, and 45 metrics.
 */
export async function fetchEventCatalog(): Promise<import('../../shared/eventTypes').EventCatalogResponse> {
  const response = await fetch('/api/events/catalog', {
    headers: buildApiHeaders(),
  });
  if (!response.ok) {
    throw new Error(`Không tải được danh mục Event (${response.status})`);
  }
  return (await response.json()) as import('../../shared/eventTypes').EventCatalogResponse;
}

/**
 * @brief Inspects any player's live cross-game telemetry and wallets (`GET /api/events/admin/player`, strictly `realkhoa`).
 * @param target Username, user ID, or guest ID to inspect.
 * @return Player telemetry across Pokémon, Garden/Bistro, Mutant Garden, and Stock.
 */
export async function inspectEventPlayerAdmin(
  target: string,
): Promise<import('../../shared/eventTypes').AdminPlayerInspectResponse> {
  const response = await fetch(`/api/events/admin/player?target=${encodeURIComponent(target)}`, {
    headers: buildApiHeaders(),
  });
  return (await response.json()) as import('../../shared/eventTypes').AdminPlayerInspectResponse;
}

/**
 * @brief Grants any cross-game reward bundle directly to a target player (`POST /api/events/admin/grant`, strictly `realkhoa`).
 * @param target Target username, user ID, or guest ID.
 * @param reward Multi-game reward payload to credit.
 * @param note Optional audit note.
 * @return Grant execution outcome and refreshed player summary.
 */
export async function grantEventRewardAdmin(
  target: string,
  reward: import('../../shared/eventTypes').CommunityEventReward,
  note?: string,
): Promise<import('../../shared/eventTypes').AdminDirectGrantResponse> {
  const response = await fetch('/api/events/admin/grant', {
    method: 'POST',
    headers: buildApiHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ target, reward, note }),
  });
  return (await response.json()) as import('../../shared/eventTypes').AdminDirectGrantResponse;
}
