/**
 * @file shared/types.ts
 * @brief Shared TypeScript contracts between the React frontend and Cloudflare Worker backend.
 */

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
  source: 'fireant' | 'voz';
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
  updatedAt: string;
}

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
