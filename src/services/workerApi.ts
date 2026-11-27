import type {
  AuthLoginRequest,
  AuthRegisterRequest,
  AuthResponse,
  BuildRequest,
  BuildResponse,
  ChatRoom,
  ConsoleCommandRequest,
  ConsoleCommandResponse,
  SolutionResponse,
  GardenNeighborSummary,
  GardenWorldInfo,
  ServerLogItem,
  StockInspectResponse,
  StockQuote,
  WorkerHealthResponse,
} from '../../shared/types';
import type { CropSpec, GardenState } from '../garden/gardenEngine';
import type { WorldItemSpec } from '../garden/worldEngine';
import type { MarketHistoryPoint, MarketItemSnapshot } from '../market/marketEngine';
import { DEFAULT_BOARD_SYMBOLS, parseVpsStockItem, type VpsRawItem } from '../../shared/vpsParser';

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
  const response = await fetch('/api/auth/me');
  if (!response.ok) {
    return { user: null };
  }
  return (await response.json()) as AuthResponse;
}

/**
 * @brief Registers a new independent account via POST /api/auth/register.
 * @param payload Username, email, optional displayName, and password.
 * @return Promise resolving to AuthResponse with the created user.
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
  return data;
}

/**
 * @brief Signs in an existing account via POST /api/auth/login.
 * @param payload Identifier (username or email) and password.
 * @return Promise resolving to AuthResponse with the authenticated user.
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
  return data;
}

/**
 * @brief Signs out the current user via POST /api/auth/logout.
 * @return Promise resolving to AuthResponse with user: null.
 */
export async function logoutAccount(): Promise<AuthResponse> {
  const response = await fetch('/api/auth/logout', { method: 'POST' });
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
 * @brief Creates a new persistent chat room via POST /api/chat/rooms.
 * @param name Desired room name.
 * @return Promise resolving to the created ChatRoom.
 * @throws Error with server validation message when creation fails.
 */
export async function createChatRoom(name: string): Promise<ChatRoom> {
  const response = await fetch('/api/chat/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const data = (await response.json()) as { room?: ChatRoom; error?: string };
  if (!response.ok || !data.room) {
    throw new Error(data.error ?? `Failed to create room (${response.status})`);
  }
  return data.room;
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

/**
 * @brief Fetches live Vietnamese stock quotes directly from VPS bgapidatafeed (CORS *) in the browser, with Worker fallback.
 * @param extraSymbols Optional additional ticker symbols to include in the fetch.
 * @return Promise resolving to quotes and update timestamp.
 */
export async function fetchStockBoard(
  extraSymbols: string[] = [],
): Promise<{ quotes: StockQuote[]; updatedAt: string }> {
  const symbols = Array.from(new Set([...DEFAULT_BOARD_SYMBOLS, ...extraSymbols.map((s) => s.toUpperCase())]));
  try {
    const res = await fetch(`https://bgapidatafeed.vps.com.vn/getliststockdata/${symbols.join(',')}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const raw = (await res.json()) as VpsRawItem[];
      if (Array.isArray(raw) && raw.length > 0) {
        return {
          quotes: raw.map(parseVpsStockItem),
          updatedAt: new Date().toISOString(),
        };
      }
    }
  } catch {
    // Fallback to Worker edge endpoint if browser network blocks direct call
  }

  const response = await fetch('/api/stock/board');
  if (!response.ok) {
    throw new Error(`Stock board fetch failed (${response.status})`);
  }
  return (await response.json()) as { quotes: StockQuote[]; updatedAt: string };
}

/**
 * @brief Fetches live quote directly from VPS in the browser and merges with chart candles & FireAnt/VOZ feeds.
 * @param symbol Target ticker symbol.
 * @param timeframe Chart timeframe ('1D' | '1W' | '1M' | '3M').
 * @return Promise resolving to StockInspectResponse.
 */
export async function inspectStock(
  symbol: string,
  timeframe: '1D' | '1W' | '1M' | '3M' = '1M',
): Promise<StockInspectResponse> {
  const clean = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'FPT';
  const [vpsRes, workerRes] = await Promise.all([
    fetch(`https://bgapidatafeed.vps.com.vn/getliststockdata/${encodeURIComponent(clean)}`, {
      cache: 'no-store',
    })
      .then(async (r) => (r.ok ? ((await r.json()) as VpsRawItem[]) : []))
      .catch(() => [] as VpsRawItem[]),
    fetch(`/api/stock/inspect?symbol=${encodeURIComponent(clean)}&tf=${encodeURIComponent(timeframe)}`),
  ]);

  if (!workerRes.ok) {
    throw new Error(`Stock inspect failed (${workerRes.status})`);
  }
  const data = (await workerRes.json()) as StockInspectResponse;
  if (Array.isArray(vpsRes) && vpsRes.length > 0 && vpsRes[0].sym) {
    data.quote = parseVpsStockItem(vpsRes[0]);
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
  const response = await fetch(`/api/garden/me?guestId=${encodeURIComponent(guestId)}`);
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
 * @brief Saves the player's updated GardenState to Cloudflare D1.
 * @param guestId Persistent local guest ID.
 * @param state Updated GardenState.
 * @param actionLog Optional latest action description recorded in global server logs.
 * @return Promise resolving to current GardenWorldInfo.
 */
export async function saveMyGarden(
  guestId: string,
  state: GardenState,
  actionLog?: string,
): Promise<{ ok: boolean; world: GardenWorldInfo }> {
  const response = await fetch('/api/garden/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ guestId, state, actionLog }),
  });
  if (!response.ok) {
    throw new Error(`Garden save failed (${response.status})`);
  }
  return (await response.json()) as { ok: boolean; world: GardenWorldInfo };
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
export async function recordMarketTrade(
  side: 'sell' | 'buy',
  items: Array<{ itemId: string; qty: number }>,
): Promise<MarketOverviewPayload> {
  const response = await fetch('/api/market/trade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ side, items }),
  });
  if (!response.ok) {
    throw new Error(`Market trade failed (${response.status})`);
  }
  return (await response.json()) as MarketOverviewPayload;
}
