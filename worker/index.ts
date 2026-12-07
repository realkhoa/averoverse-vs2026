import type {
  BuildRequest,
  BuildResponse,
  ChatRoom,
  ConsoleCommandRequest,
  ConsoleCommandResponse,
  DiagnosticItem,
  SolutionNode,
  SolutionResponse,
  WorkerHealthResponse,
} from '../shared/types';
import {
  buildCorsHeaders,
  extractAuthToken,
  handleAuthMe,
  handleLogin,
  handleLogout,
  handleRegister,
  verifySessionToken,
} from './auth';
import {
  ensureChatRoomsSchema,
  hashChatRoomPassword,
  MAX_CHAT_ROOM_PASSWORD_LENGTH,
  signChatRoomAccessToken,
  verifyChatRoomAccessToken,
  verifyChatRoomPassword,
} from './chatRooms';
import { getStockBoardLive, getStockIndicesLive, inspectStockSymbolLive } from './stock';
import {
  addStockComment,
  executePaperOrder,
  listStockComments,
  loadOrCreatePortfolio,
  loadOrCreateWatchlistState,
  saveWatchlistState,
} from './stockCommunity';
import {
  buyMutantMarketListing,
  createMutantMarketListing,
  getLeaderboardSnapshot,
  listMutantMarketListings,
} from './leaderboard';
import {
  getSharedWorldInfo,
  loadGardenCrops,
  loadGardenWorldItems,
  loadOrCreatePlayerGarden,
  visitNeighborGarden,
} from './garden';
import { executeGardenAction } from './gardenActions';
import {
  executeUnifiedMarketTrade,
  getMarketOverview,
  processKitchenAutoRestockWithMarket,
} from './market';
import { executeRestaurantAction } from './restaurant';
import { getRecentServerLogs, recordServerLog } from './logs';
import {
  deleteUserDropboxFile,
  listUserDropboxFiles,
  MAX_DROPBOX_FILE_BYTES,
  purgeExpiredDropboxFiles,
  resolveDropboxDownload,
  saveDropboxFile,
} from './dropbox';
import {
  buyMutantMarketListing as buyMutantSeedMarketListing,
  cancelMutantMarketListing as cancelMutantSeedMarketListing,
  createMutantMarketListing as createMutantSeedMarketListing,
  executeMutantGardenAction,
  getMutantGardenCatalog,
  listMutantMarketListings as listMutantSeedMarketListings,
  loadOrCreateMutantGarden,
} from './mutantGarden';
import { fetchLinguaArticleDetail, fetchLinguaArticles } from './lingua';
import type {
  GardenActionPayload,
  MutantGardenActionPayload,
  RestaurantActionPayload,
} from '../shared/types';
import {
  CHICKEN_MARKET_PRODUCTS,
  CHICKEN_SPECIES,
  COW_BARN_MATERIALS,
  COW_CHEESE_RECIPES,
  COW_MARKET_PRODUCTS,
  COW_SPECIES,
  CYCLE_DURATION_MS,
  DUCK_COOP_MATERIALS,
  DUCK_MARKET_PRODUCTS,
  DUCK_SPECIES,
  FISH_SPECIES,
  COOP_MATERIALS,
  PLOT_ATTACHMENTS,
  SEASON_LENGTH_CYCLES,
  SHOP_PRICES,
} from '../src/garden/gardenEngine';
import { WORLD_LOCATIONS, WORLD_TOOL_PRICES } from '../src/garden/worldEngine';
import {
  RESTAURANT_CONFIG,
  RESTAURANT_DISHES,
  RUSH_HOUR_WINDOW_MS,
  STAFF_RANK_META,
  STAFF_TRAIT_LIST,
} from '../src/restaurant/restaurantEngine';
import { BUILD_CATALOG, DECOR_CATALOG, SURFACE_CATALOG } from '../src/restaurant/bistroSpatialEngine';
import {
  executePokemonAction,
  getPokemonPvpLeaderboard,
  getPokemonTowerLeaderboard,
  getPublicTrainerProfile,
  listMirrorOpponents,
  loadOrCreatePokemonTrainer,
} from './pokemon';
import {
  attackWorldRaidBoss,
  claimWorldRaidReward,
  getWorldRaidOverview,
} from './pokemonRaid';
import {
  buyPokemonTradeListing,
  cancelPokemonTradeListing,
  createPokemonTradeListing,
  listOpenPokemonTrades,
  wonderTradePokemon,
} from './pokemonTrade';
import {
  claimCommunityEventReward,
  deleteCommunityEvent,
  getCommunityEventsOverview,
  getEventCatalog,
  grantEventRewardToPlayer,
  inspectPlayerForEventAdmin,
  isEventAdmin,
  saveCommunityEvent,
  toggleCommunityEvent,
} from './events';
export { ChatRoomDO } from './chatRoom';
export { GameSessionDO } from './gameSession';
export { PokemonArenaDO } from './pokemonArena';
export { BidaRoomDO } from './bidaRoom';

/**
 * @file worker/index.ts
 * @brief Cloudflare Worker entry point serving the Visual Studio 2026 API and static React+DaisyUI assets.
 */

/**
 * @brief Cloudflare Worker environment bindings.
 */
export interface Env {
  /** Static asset fetcher bound to ./dist via wrangler.jsonc. */
  ASSETS: Fetcher;
  /** Cloudflare D1 database binding for independent user accounts and chat rooms. */
  DB: D1Database;
  /** Cloudflare R2 bucket binding for ephemeral 1-hour Dropbox file uploads. */
  DROPBOX_BUCKET?: R2Bucket;
  /** Durable Object namespace for real-time WebSocket chat rooms. */
  CHAT_ROOMS: DurableObjectNamespace;
  /** Durable Object namespace for real-time authoritative Garden & Bistro WebSocket sessions. */
  GAME_SESSIONS?: DurableObjectNamespace;
  /** Durable Object namespace for real-time Pokémon PvP Lobby & Duel Arena. */
  POKEMON_ARENA?: DurableObjectNamespace;
  /** Durable Object namespace for collaborative ASCII Billiards rooms (8-Ball Pool & Carom Libre). */
  BIDA_ROOMS?: DurableObjectNamespace;
  /** HMAC signing secret for session cookies. */
  SESSION_SECRET?: string;
  /** Deployment environment label. */
  ENVIRONMENT?: string;
  /** IDE version metadata. */
  IDE_VERSION?: string;
}

const INITIAL_DIAGNOSTICS: DiagnosticItem[] = [
  {
    id: 'diag-1',
    severity: 'warning',
    code: 'CS8618',
    description: "Non-nullable property 'EdgeRegion' must contain a non-null value when exiting constructor.",
    project: 'AveroVerse.Worker',
    file: 'Services/EdgeContext.cs',
    line: 24,
  },
  {
    id: 'diag-2',
    severity: 'message',
    code: 'IDE0058',
    description: 'Expression value is never used in Fluent token hydration.',
    project: 'AveroVerse.Web',
    file: 'Shell/FluentThemeProvider.tsx',
    line: 42,
  },
];

/**
 * @brief Builds the default Visual Studio 2026 solution tree returned by /api/solution.
 * @return Root SolutionNode representing AveroVerse.slnx and its child projects.
 */
export function createDefaultSolutionTree(): SolutionNode {
  return {
    id: 'sln-averoverse',
    name: "Solution 'AveroVerse' (3 of 3 projects)",
    kind: 'solution',
    path: 'AveroVerse.slnx',
    properties: {
      Name: 'AveroVerse',
      Path: 'E:\\sourcecode\\AveroVerse\\AveroVerse.slnx',
      'Active Config': 'Debug|Any CPU',
      Format: 'Visual Studio 2026 (.slnx)',
    },
    children: [
      {
        id: 'proj-web',
        name: 'AveroVerse.Web',
        kind: 'project',
        language: 'csproj',
        path: 'src/AveroVerse.Web.csproj',
        properties: {
          'Target Framework': 'React 19 + DaisyUI 5',
          'Output Type': 'Static SPA Bundle',
          'Fluent Tokens': 'ShellColors v18.0',
        },
        children: [
          {
            id: 'folder-pages',
            name: 'Pages',
            kind: 'folder',
            path: 'src/pages',
            properties: {
              'Folder Name': 'Pages',
            },
            children: [
              {
                id: 'file-page-chat',
                name: 'Chat.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Chat.tsx',
                properties: {
                  'File Name': 'Chat.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pages',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Chat Module\nimport { useState } from 'react';\n\nexport function Chat() {\n  const [messages, setMessages] = useState([\n    { id: 'm1', sender: 'AveroBot', text: 'Welcome to AveroVerse Chat.' }\n  ]);\n  return <div className="p-4">Chat Module ({messages.length} messages)</div>;\n}`,
              },
              {
                id: 'file-page-dropbox',
                name: 'Dropbox.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Dropbox.tsx',
                properties: {
                  'File Name': 'Dropbox.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pages',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Authenticated 1-Hour R2 Dropbox Module\nexport function Dropbox() {\n  return <div className="p-4">Authenticated 1-Hour Ephemeral R2 Dropbox</div>;\n}`,
              },
              {
                id: 'file-page-converter',
                name: 'Converter.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Converter.tsx',
                properties: {
                  'File Name': 'Converter.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pages',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Pure Frontend ffmpeg.wasm Media Converter\nexport function Converter() {\n  return <div className="p-4">Client-Side Media Converter (ffmpeg.wasm)</div>;\n}`,
              },
              {
                id: 'file-page-devtools',
                name: 'DevTools.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/DevTools.tsx',
                properties: {
                  'File Name': 'DevTools.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pages',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Pure Client Visual Studio DevTools (JSON, JWT, Base64, Regex)\nexport function DevTools() {\n  return <div className="p-4">Pure Frontend Developer Toolbox</div>;\n}`,
              },
              {
                id: 'file-page-lingua',
                name: 'Lingua.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Lingua.tsx',
                properties: {
                  'File Name': 'Lingua.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pages',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Lingua Companion & Vocabulary Notes Module\nexport const LINGUA_HOME_URL = 'https://lingua.com/home/';\n\nexport function Lingua() {\n  return <div className="p-4">Lingua Companion ({LINGUA_HOME_URL})</div>;\n}`,
              },
            ],
          },
          {
            id: 'folder-pokemon',
            name: 'Pokemon',
            kind: 'folder',
            path: 'src/pokemon',
            properties: {
              'Folder Name': 'Pokemon',
            },
            children: [
              {
                id: 'file-page-pokemon',
                name: 'pokemon.ts',
                kind: 'file',
                language: 'typescript',
                path: 'src/pokemon/pokemon.ts',
                properties: {
                  'File Name': 'pokemon.ts',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pokemon',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - ASCII Pokémon PvE & PvP Arena (2/3 Play + 1/3 Pokédex)\nexport function PokemonArena() {\n  return '[ POKEMON // PVE & PVP TERMINAL ]';\n}`,
              },
              {
                id: 'file-page-pokedex',
                name: 'Pokedex.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pokemon/Pokedex.tsx',
                properties: {
                  'File Name': 'Pokedex.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pokemon',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - ASCII Terminal Pokédex\nexport function Pokedex() {\n  return <pre className="p-4 font-mono">[ POKEDEX // ASCII TERMINAL ]</pre>;\n}`,
              },
              {
                id: 'file-page-pokearena',
                name: 'PokeArena.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pokemon/PokeArena.tsx',
                properties: {
                  'File Name': 'PokeArena.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pokemon',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Fair 1,025 Pokémon Free-Pick & Draft PvP Arena\nexport function PokeArena() {\n  return <pre className="p-4 font-mono">[ POKEARENA // FAIR 6V6 BATTLE & DRAFT TERMINAL ]</pre>;\n}`,
              },
              {
                id: 'file-page-events',
                name: 'Events.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/events/Events.tsx',
                properties: {
                  'File Name': 'Events.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Events',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Community Events, Beginner Pack & D1 Quests Module\nexport function Events() {\n  return <div className="p-4">Community Events & Quests Terminal</div>;\n}`,
              },
            ],
          },
          {
            id: 'folder-bistro',
            name: 'Bistro',
            kind: 'folder',
            path: 'src/bistro',
            properties: {
              'Folder Name': 'Bistro',
            },
            children: [
              {
                id: 'file-page-garden',
                name: 'Garden.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Garden.tsx',
                properties: {
                  'File Name': 'Garden.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Bistro',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Bistro Farm Garden Module\nimport { useState } from 'react';\n\nexport function Garden() {\n  const [plots, setPlots] = useState([\n    { id: 'p1', plant: 'Pennywort (Centella)', moisture: 78 }\n  ]);\n  return <div className="p-4">Garden Module ({plots.length} plots)</div>;\n}`,
              },
              {
                id: 'file-page-flower-backyard',
                name: 'FlowerBackyard.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/FlowerBackyard.tsx',
                properties: {
                  'File Name': 'FlowerBackyard.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Bistro',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Flower Backyard & Apiary Module\nexport function FlowerBackyard() {\n  return <div className="p-4">Flower Backyard & Apiary</div>;\n}`,
              },
              {
                id: 'file-page-restaurant',
                name: 'Restaurant.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Restaurant.tsx',
                properties: {
                  'File Name': 'Restaurant.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Bistro',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Bistro Restaurant Module\nimport { useState } from 'react';\n\nexport function Restaurant() {\n  const [orderCount, setOrderCount] = useState({ r1: 1 });\n  return <div className="p-4">Restaurant Module (Table 04)</div>;\n}`,
              },
              {
                id: 'file-page-market',
                name: 'Market.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Market.tsx',
                properties: {
                  'File Name': 'Market.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Bistro',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Dynamic Market Module\nexport function Market() {\n  return <div className="p-4">AveroVerse Market</div>;\n}`,
              },
              {
                id: 'file-page-wiki',
                name: 'Wiki.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Wiki.tsx',
                properties: {
                  'File Name': 'Wiki.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Bistro',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Bistro & Mutant Garden Almanac Wiki\nexport function Wiki() {\n  return <div className="p-4">AveroVerse Almanac & Wiki</div>;\n}`,
              },
            ],
          },
          {
            id: 'folder-garden',
            name: 'Garden',
            kind: 'folder',
            path: 'src/garden',
            properties: {
              'Folder Name': 'Garden',
            },
            children: [
              {
                id: 'file-page-mutant',
                name: 'MutantGarden.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/MutantGarden.tsx',
                properties: {
                  'File Name': 'MutantGarden.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Garden',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Mutant Garden (ASCII Edition)\nexport function MutantGarden() {\n  return <pre className="p-4 font-mono">[ Mutant Garden ASCII Runtime ]</pre>;\n}`,
              },
              {
                id: 'file-page-leaderboard',
                name: 'Leaderboard.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Leaderboard.tsx',
                properties: {
                  'File Name': 'Leaderboard.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Garden',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Server Leaderboard, Daily Quests & P2P Mutant Seed Market\nexport function Leaderboard() {\n  return <div className="p-4">Server Leaderboard & Mutant Seed Exchange</div>;\n}`,
              },
            ],
          },
          {
            id: 'folder-bida',
            name: 'Bida',
            kind: 'folder',
            path: 'src/bida',
            properties: {
              'Folder Name': 'Bida',
            },
            children: [
              {
                id: 'file-page-bida-pool',
                name: 'BidaPool.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/bida/BidaPool.tsx',
                properties: {
                  'File Name': 'BidaPool.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Bida',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web.Bida - ASCII 8-Ball Pool (P1 near ball -> P2 -> cast P2->P1 -> hold power 1-100)\nexport function BidaPool() {\n  return <pre className="p-4 font-mono">[ BIDA POOL // 8-BALL ASCII ]</pre>;\n}`,
              },
              {
                id: 'file-page-bida-libre',
                name: 'BidaLibre.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/bida/BidaLibre.tsx',
                properties: {
                  'File Name': 'BidaLibre.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Bida',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web.Bida - ASCII Carom Libre / Phang (3 balls W/Y/R + Collab)\nexport function BidaLibre() {\n  return <pre className="p-4 font-mono">[ BIDA LIBRE // CAROM ASCII ]</pre>;\n}`,
              },
              {
                id: 'file-bida-physics',
                name: 'bidaPhysics.ts',
                kind: 'file',
                language: 'typescript',
                path: 'src/bida/bidaPhysics.ts',
                properties: {
                  'File Name': 'bidaPhysics.ts',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Bida',
                  Encoding: 'UTF-8',
                },
                content: `// Deterministic fixed-timestep 2D billiards physics kernel\nexport const BIDA_RATIO = '2:1 (200x100)';\nexport const BIDA_CAST_RULE = 'normalize(P1 - P2) with P1 anchored near active cue ball';`,
              },
            ],
          },
          {
            id: 'folder-stock',
            name: 'Stock',
            kind: 'folder',
            path: 'src/stock',
            properties: {
              'Folder Name': 'Stock',
            },
            children: [
              {
                id: 'file-stock-workspace',
                name: 'StockWorkspace.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/stock/StockWorkspace.tsx',
                properties: {
                  'File Name': 'StockWorkspace.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Stock',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web.Stock - Market Board, Chart, FireAnt & VOZ Feeds\nexport { StockWorkspace } from './StockWorkspace';`,
              },
              {
                id: 'file-stock-board',
                name: 'PriceBoard.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/stock/PriceBoard.tsx',
                properties: {
                  'File Name': 'PriceBoard.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Stock',
                },
                content: `// HOSE / HNX / UPCOM Price Board Component\nexport { PriceBoard } from './PriceBoard';`,
              },
              {
                id: 'file-stock-chart',
                name: 'StockChart.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/stock/StockChart.tsx',
                properties: {
                  'File Name': 'StockChart.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Stock',
                },
                content: `// Candlestick & Volume SVG Chart Component\nexport { StockChart } from './StockChart';`,
              },
              {
                id: 'file-stock-feed',
                name: 'CommunityFeed.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/stock/CommunityFeed.tsx',
                properties: {
                  'File Name': 'CommunityFeed.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Stock',
                },
                content: `// FireAnt & VOZ Sentiment Feed Component\nexport { CommunityFeed } from './CommunityFeed';`,
              },
              {
                id: 'file-stock-treemap',
                name: 'SectorTreemap.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/stock/SectorTreemap.tsx',
                properties: {
                  'File Name': 'SectorTreemap.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Stock',
                },
                content: `// Sector Market Cap Treemap (Largest & Smallest per Sector)\nexport { SectorTreemap } from './SectorTreemap';`,
              },
              {
                id: 'file-stock-quickaccess',
                name: 'QuickAccess.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/stock/QuickAccess.tsx',
                properties: {
                  'File Name': 'QuickAccess.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Stock',
                },
                content: `// QuickAccess: Favorite Tracking, Order Book (Ke Mua/Ke Ban), Vol, Foreign Flow\nexport { QuickAccess } from './QuickAccess';`,
              },
            ],
          },
          {
            id: 'folder-shell',
            name: 'Shell',
            kind: 'folder',
            path: 'src/Shell',
            properties: {
              'Folder Name': 'Shell',
            },
            children: [
              {
                id: 'file-app',
                name: 'VisualStudioShell.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/components/VisualStudioShell.tsx',
                properties: {
                  'File Name': 'VisualStudioShell.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Encoding: 'UTF-8',
                },
                content: `// Visual Studio 2026 Fluent Shell Entry\nimport React from 'react';\n\nexport interface ShellLayoutProps {\n  solutionName: string;\n  configuration: 'Debug' | 'Release';\n}\n\nexport function VisualStudioShell({ solutionName, configuration }: ShellLayoutProps) {\n  return (\n    <div data-shell="vs2026-fluent">\n      <span>{solutionName} ({configuration})</span>\n    </div>\n  );\n}`,
              },
              {
                id: 'file-theme',
                name: 'FluentTokens.css',
                kind: 'file',
                language: 'css',
                path: 'src/index.css',
                properties: {
                  'File Name': 'FluentTokens.css',
                  'Build Action': 'Content',
                  Encoding: 'UTF-8',
                },
                content: `/* Visual Studio 2026 Fluent Semantic Tokens */\n:root[data-theme="vs2026-dark"] {\n  --vs-shell-base: #1b1b1f;\n  --vs-shell-surface: #232329;\n  --vs-shell-accent: #8a5cf5;\n  --vs-shell-border: #32323a;\n}`,
              },
            ],
          },
        ],
      },
      {
        id: 'proj-worker',
        name: 'AveroVerse.Worker',
        kind: 'project',
        language: 'csproj',
        path: 'worker/AveroVerse.Worker.csproj',
        properties: {
          'Target Framework': 'Cloudflare Workers (V8)',
          'Compatibility Date': '2026-01-01',
          'Assets Binding': 'ASSETS (./dist)',
        },
        children: [
          {
            id: 'file-worker-index',
            name: 'index.ts',
            kind: 'file',
            language: 'ts',
            path: 'worker/index.ts',
            properties: {
              'File Name': 'index.ts',
              'Build Action': 'TypeScriptCompile',
              'Entry Point': 'fetch(request, env)',
            },
            content: `export default {\n  async fetch(request: Request, env: Env): Promise<Response> {\n    const url = new URL(request.url);\n    if (url.pathname === '/api/health') {\n      return Response.json({ ok: true, runtime: 'Cloudflare Workers' });\n    }\n    return env.ASSETS.fetch(request);\n  }\n};`,
          },
          {
            id: 'file-wrangler',
            name: 'wrangler.jsonc',
            kind: 'file',
            language: 'json',
            path: 'wrangler.jsonc',
            properties: {
              'File Name': 'wrangler.jsonc',
              'Copy to Output': 'PreserveNewest',
            },
            content: `{\n  "name": "averoverse-vs2026",\n  "main": "worker/index.ts",\n  "compatibility_date": "2026-01-01",\n  "assets": {\n    "directory": "./dist",\n    "binding": "ASSETS",\n    "not_found_handling": "single-page-application"\n  }\n}`,
          },
        ],
      },
      {
        id: 'proj-tests',
        name: 'AveroVerse.Tests',
        kind: 'project',
        language: 'csproj',
        path: 'tests/AveroVerse.Tests.csproj',
        properties: {
          'Test Runner': 'Vitest 3.x',
          'Target Framework': 'ES2022',
        },
        children: [
          {
            id: 'file-worker-test',
            name: 'worker.test.ts',
            kind: 'file',
            language: 'ts',
            path: 'tests/worker.test.ts',
            properties: {
              'File Name': 'worker.test.ts',
              'Build Action': 'TestCompile',
            },
            content: `import { describe, it, expect } from 'vitest';\n\ndescribe('AveroVerse Worker API', () => {\n  it('returns healthy status', () => {\n    expect(true).toBe(true);\n  });\n});`,
          },
        ],
      },
    ],
  };
}

/**
 * @brief Creates a JSON response with consistent Content-Type, no-store cache, and CORS headers.
 * @param data Serializable payload to encode as JSON.
 * @param status HTTP status code (defaults to 200).
 * @param request Optional incoming HTTP Request to compute CORS Origin header.
 * @return Constructed Response object.
 */
export function jsonResponse(data: unknown, status = 200, request?: Request): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(request),
    },
  });
}

/**
 * @brief Resolves player identity uniformly from Bearer/query/cookie token or guest ID headers/params.
 * @param request Incoming HTTP or WebSocket request.
 * @param sessionSecret HMAC signing secret.
 * @param bodyGuestId Optional guestId supplied in JSON request body.
 * @return Normalized player identity metadata.
 */
async function resolvePlayerIdentity(
  request: Request,
  sessionSecret: string,
  bodyGuestId?: string,
): Promise<{
  ownerId: string;
  username: string;
  displayName: string;
  actor: string;
  isAuthenticated: boolean;
}> {
  const token = extractAuthToken(request);
  const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
  if (authUser) {
    return {
      ownerId: authUser.id,
      username: authUser.username,
      displayName: authUser.displayName,
      actor: `@${authUser.username}`,
      isAuthenticated: true,
    };
  }
  const url = new URL(request.url);
  const rawGuest =
    bodyGuestId ||
    request.headers.get('X-Guest-Id') ||
    url.searchParams.get('guestId') ||
    'guest-default';
  const guestId = rawGuest.trim().slice(0, 48) || 'guest-default';
  return {
    ownerId: guestId,
    username: guestId,
    displayName: `Guest (${guestId.slice(-4)})`,
    actor: guestId,
    isAuthenticated: false,
  };
}

/**
 * @brief Pushes an authoritative state snapshot to connected GameSessionDO WebSockets after an HTTP mutation.
 * @param env Worker environment bindings.
 * @param ownerId Player ownerId matching the DO instance name.
 * @param payload State, world, market, and reason metadata to broadcast.
 */
async function pushGameSessionUpdate(
  env: Env,
  ownerId: string,
  payload: {
    type?: 'state_sync' | 'mutant_sync';
    world?: unknown;
    state?: unknown;
    market?: unknown;
    mutantState?: unknown;
    mutantSeason?: unknown;
    reason?: string;
  },
): Promise<void> {
  if (!env.GAME_SESSIONS) return;
  try {
    const stub = env.GAME_SESSIONS.get(env.GAME_SESSIONS.idFromName(ownerId));
    await stub.fetch('https://game-session.internal/internal/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Ignore broadcast failures when no active DO listeners exist
  }
}

/**
 * @brief Handles POST /api/build requests and produces MSBuild-style output logs.
 * @param body Parsed BuildRequest specifying configuration, platform, and action.
 * @return BuildResponse with succeeded flag, elapsed time, and output lines.
 */
export function handleBuildRequest(body: BuildRequest): BuildResponse {
  const startedAt = Date.now();
  const config = body.configuration || 'Debug';
  const platform = body.platform || 'Any CPU';
  const action = body.action || 'Build';

  if (action === 'Clean') {
    return {
      succeeded: true,
      elapsedMs: Math.max(12, Date.now() - startedAt),
      outputLines: [
        `Clean started at ${new Date().toLocaleTimeString('en-US', { hour12: false })}...`,
        `1>------ Clean started: Project: AveroVerse.Web, Configuration: ${config} ${platform} ------`,
        `2>------ Clean started: Project: AveroVerse.Worker, Configuration: ${config} ${platform} ------`,
        `3>------ Clean started: Project: AveroVerse.Tests, Configuration: ${config} ${platform} ------`,
        `========== Clean: 3 succeeded, 0 failed, 0 skipped ==========`,
      ],
      diagnostics: [],
    };
  }

  return {
    succeeded: true,
    elapsedMs: Math.max(48, Date.now() - startedAt),
    outputLines: [
      `${action} started at ${new Date().toLocaleTimeString('en-US', { hour12: false })}...`,
      `1>------ ${action} started: Project: AveroVerse.Web, Configuration: ${config} ${platform} ------`,
      `1>Compiling React + DaisyUI Fluent Shell...`,
      `1>AveroVerse.Web -> dist/index.html`,
      `2>------ ${action} started: Project: AveroVerse.Worker, Configuration: ${config} ${platform} ------`,
      `2>Bundling Cloudflare Worker entry (worker/index.ts)...`,
      `2>AveroVerse.Worker -> .wrangler/tmp/bundle.js`,
      `3>------ ${action} started: Project: AveroVerse.Tests, Configuration: ${config} ${platform} ------`,
      `3>Verified 100% unit test contracts.`,
      `========== ${action}: 3 succeeded, 0 failed, 0 up-to-date, 0 skipped ==========`,
    ],
    diagnostics: INITIAL_DIAGNOSTICS,
  };
}

/**
 * @brief Executes a Package Manager Console command against the Worker backend.
 * @param body Parsed ConsoleCommandRequest containing the raw command string.
 * @param env Worker environment bindings.
 * @param colo Cloudflare edge datacenter code.
 * @return ConsoleCommandResponse with formatted output lines.
 */
export function handleConsoleCommand(
  body: ConsoleCommandRequest,
  env: Env,
  colo: string,
): ConsoleCommandResponse {
  const raw = (body.command ?? '').trim();
  const cmd = raw.toLowerCase();

  if (!raw) {
    return { lines: [] };
  }

  if (cmd === 'cls' || cmd === 'clear' || cmd === 'clear-host') {
    return { lines: [], clear: true };
  }

  if (cmd === 'help' || cmd === 'get-help') {
    return {
      lines: [
        'Available Package Manager Console commands:',
        '  Get-WorkerHealth   Query live Cloudflare Worker runtime & edge colo',
        '  Get-Projects       List projects in AveroVerse.slnx',
        '  Get-Routes         List registered Worker API endpoints',
        '  Clear-Host (cls)   Clear the console output buffer',
      ],
    };
  }

  if (cmd === 'get-workerhealth') {
    return {
      lines: [
        `Runtime     : Cloudflare Workers (V8 Isolate)`,
        `IDE Version : ${env.IDE_VERSION ?? 'Visual Studio 2026 (18.0)'}`,
        `Environment : ${env.ENVIRONMENT ?? 'production'}`,
        `Edge Colo   : ${colo}`,
        `Timestamp   : ${new Date().toISOString()}`,
      ],
    };
  }

  if (cmd === 'get-projects') {
    return {
      lines: [
        'ProjectName        Framework                  Status',
        '-----------        ---------                  ------',
        'AveroVerse.Web     React 19 + DaisyUI 5       Loaded',
        'AveroVerse.Worker  Cloudflare Workers (V8)    Loaded',
        'AveroVerse.Tests   Vitest 3.x                 Loaded',
      ],
    };
  }

  if (cmd === 'get-routes') {
    return {
      lines: [
        'GET  /api/health    Worker health & edge metadata',
        'GET  /api/solution  Solution Explorer tree & diagnostics',
        'POST /api/build     Run Build / Rebuild / Clean pipeline',
        'POST /api/console   Execute Package Manager Console command',
      ],
    };
  }

  return {
    lines: [
      `The term '${raw}' is not recognized as a cmdlet or API command. Type 'Help' for available commands.`,
    ],
  };
}

/**
 * @brief Routes incoming HTTP requests to Worker API endpoints or falls back to static assets.
 * @param request Incoming Fetch API Request.
 * @param env Cloudflare Worker environment bindings.
 * @return Response from API handler or static asset server.
 */
export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const cf = (request as Request & { cf?: { colo?: string } }).cf;
  const colo = cf?.colo ?? 'LOCAL';

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(request),
    });
  }

  if (url.pathname === '/api/health' && request.method === 'GET') {
    const payload: WorkerHealthResponse = {
      ok: true,
      service: 'averoverse-vs2026-worker',
      ideVersion: env.IDE_VERSION ?? 'Visual Studio 2026 (18.0)',
      colo,
      timestamp: new Date().toISOString(),
      runtime: 'Cloudflare Workers',
    };
    return jsonResponse(payload, 200, request);
  }

  if (url.pathname === '/api/system/status' && request.method === 'GET') {
    const safeCount = async (sql: string): Promise<number> => {
      try {
        const row = await env.DB.prepare(sql).first<{ total: number }>();
        return row?.total ?? 0;
      } catch {
        return 0;
      }
    };
    const [users, mutantGardens, openMutantListings, serverLogs] = await Promise.all([
      safeCount('SELECT COUNT(*) AS total FROM users'),
      safeCount('SELECT COUNT(*) AS total FROM mutant_gardens'),
      safeCount("SELECT COUNT(*) AS total FROM mutant_seed_market WHERE status = 'OPEN' AND qty > 0"),
      safeCount('SELECT COUNT(*) AS total FROM server_logs'),
    ]);
    return jsonResponse(
      {
        ok: true,
        service: 'averoverse-vs2026-worker',
        environment: env.ENVIRONMENT ?? 'production',
        ideVersion: env.IDE_VERSION ?? 'Visual Studio 2026 (18.0)',
        colo,
        host: url.host,
        cronSchedule: '*/5 * * * *',
        serverTimeMs: Date.now(),
        dbCounts: { users, mutantGardens, openMutantListings, serverLogs },
      },
      200,
      request,
    );
  }

  const sessionSecret = env.SESSION_SECRET ?? 'averoverse-dev-session-secret-change-in-prod';

  /**
   * @brief Resolves the current actor label from Bearer/query/cookie session token or fallback guest ID.
   * @return Actor handle string.
   */
  const resolveActor = async (fallback = 'anonymous'): Promise<string> => {
    const tok = extractAuthToken(request);
    const user = tok ? await verifySessionToken(tok, sessionSecret) : null;
    return user ? `@${user.username}` : fallback;
  };

  if (url.pathname === '/api/logs' && request.method === 'GET') {
    const logs = await getRecentServerLogs(env.DB, 80);
    return jsonResponse({ logs }, 200, request);
  }

  if (url.pathname === '/api/logs' && request.method === 'POST') {
    try {
      const body = (await request.json()) as {
        category?: string;
        action?: string;
        detail?: string;
        guestId?: string;
      };
      const actor = await resolveActor(body.guestId ?? 'guest');
      await recordServerLog(env.DB, {
        actor,
        category: body.category ?? 'ide',
        action: body.action ?? 'EVENT',
        detail: body.detail ?? '',
        colo,
      });
      return jsonResponse({ ok: true }, 201, request);
    } catch {
      return jsonResponse({ error: 'Invalid log JSON body.' }, 400, request);
    }
  }

  if (url.pathname === '/api/auth/me' && request.method === 'GET') {
    return handleAuthMe(request, sessionSecret);
  }

  if (url.pathname === '/api/auth/register' && request.method === 'POST') {
    const res = await handleRegister(request, env.DB, sessionSecret);
    if (res.status === 201) {
      const cloned = (await res.clone().json()) as { user?: { username?: string } };
      await recordServerLog(env.DB, {
        actor: `@${cloned.user?.username ?? 'user'}`,
        category: 'auth',
        action: 'REGISTER',
        detail: 'Created independent Cloudflare D1 account',
        colo,
      });
    }
    return res;
  }

  if (url.pathname === '/api/auth/login' && request.method === 'POST') {
    const res = await handleLogin(request, env.DB, sessionSecret);
    if (res.status === 200) {
      const cloned = (await res.clone().json()) as { user?: { username?: string } };
      await recordServerLog(env.DB, {
        actor: `@${cloned.user?.username ?? 'user'}`,
        category: 'auth',
        action: 'LOGIN',
        detail: 'Signed in to AveroVerse',
        colo,
      });
    }
    return res;
  }

  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    const actor = await resolveActor('guest');
    await recordServerLog(env.DB, {
      actor,
      category: 'auth',
      action: 'LOGOUT',
      detail: 'Signed out',
      colo,
    });
    return handleLogout(request);
  }

  if (url.pathname === '/api/chat/rooms' && request.method === 'GET') {
    await ensureChatRoomsSchema(env.DB);
    const result = await env.DB.prepare(
      'SELECT id, name, created_by, created_at, password_hash FROM chat_rooms ORDER BY created_at ASC',
    ).all<{
      id: string;
      name: string;
      created_by: string;
      created_at: string;
      password_hash: string | null;
    }>();
    const rooms: ChatRoom[] = (result.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      createdBy: r.created_by,
      createdAt: r.created_at,
      hasPassword: Boolean(r.password_hash),
    }));
    return jsonResponse({ rooms }, 200, request);
  }

  if (url.pathname === '/api/chat/users' && request.method === 'GET') {
    const result = await env.DB.prepare(
      'SELECT username, display_name FROM users ORDER BY username ASC LIMIT 100',
    ).all<{ username: string; display_name: string }>();
    const users = (result.results ?? []).map((u) => ({
      username: u.username,
      displayName: u.display_name,
      isAuthenticated: true,
    }));
    return jsonResponse({ users }, 200, request);
  }

  if (url.pathname === '/api/chat/rooms' && request.method === 'POST') {
    await ensureChatRoomsSchema(env.DB);
    let body: { name?: string; password?: string };
    try {
      body = (await request.json()) as { name?: string; password?: string };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, request);
    }
    const rawName = (body.name ?? '').trim();
    const slug = rawName
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);

    if (!slug || slug.length < 2) {
      return jsonResponse({ error: 'Room name must be at least 2 characters.' }, 400, request);
    }
    const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
    if (rawPassword.length > MAX_CHAT_ROOM_PASSWORD_LENGTH) {
      return jsonResponse(
        { error: `Room password must be at most ${MAX_CHAT_ROOM_PASSWORD_LENGTH} characters.` },
        400,
        request,
      );
    }

    const existing = await env.DB.prepare('SELECT id FROM chat_rooms WHERE id = ?1 OR name = ?2 LIMIT 1')
      .bind(slug, rawName)
      .first<{ id: string }>();
    if (existing) {
      return jsonResponse({ error: 'A room with this name already exists.' }, 409, request);
    }

    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    const createdBy = authUser?.username ?? 'guest';
    const createdAt = new Date().toISOString();
    const creds = rawPassword.length > 0 ? await hashChatRoomPassword(rawPassword) : null;

    await env.DB.prepare(
      'INSERT INTO chat_rooms (id, name, created_by, created_at, password_hash, password_salt) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
    )
      .bind(slug, rawName, createdBy, createdAt, creds?.hash ?? null, creds?.salt ?? null)
      .run();

    const hasPassword = Boolean(creds);
    const accessToken = hasPassword ? await signChatRoomAccessToken(slug, sessionSecret) : null;
    const room: ChatRoom = { id: slug, name: rawName, createdBy, createdAt, hasPassword };
    await recordServerLog(env.DB, {
      actor: authUser ? `@${authUser.username}` : 'guest',
      category: 'chat',
      action: 'CREATE_ROOM',
      detail: `Created ${hasPassword ? 'password-protected' : 'public'} chat room #${room.name}`,
      colo,
    });
    return jsonResponse(accessToken ? { room, accessToken } : { room }, 201, request);
  }

  if (url.pathname === '/api/chat/rooms/unlock' && request.method === 'POST') {
    await ensureChatRoomsSchema(env.DB);
    let body: { roomId?: string; password?: string };
    try {
      body = (await request.json()) as { roomId?: string; password?: string };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400, request);
    }
    const roomId = typeof body.roomId === 'string' ? body.roomId.trim() : '';
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (!roomId) {
      return jsonResponse({ error: 'Room ID is required.' }, 400, request);
    }

    const row = await env.DB.prepare(
      'SELECT id, name, password_hash, password_salt FROM chat_rooms WHERE id = ?1 LIMIT 1',
    )
      .bind(roomId)
      .first<{ id: string; name: string; password_hash: string | null; password_salt: string | null }>();
    if (!row) {
      return jsonResponse({ error: 'Chat room not found.' }, 404, request);
    }
    if (!row.password_hash || !row.password_salt) {
      return jsonResponse({ unlocked: true, roomId: row.id, accessToken: null }, 200, request);
    }
    if (!password || !(await verifyChatRoomPassword(password, row.password_salt, row.password_hash))) {
      return jsonResponse({ error: 'Incorrect room password.' }, 403, request);
    }
    const accessToken = await signChatRoomAccessToken(row.id, sessionSecret);
    return jsonResponse({ unlocked: true, roomId: row.id, accessToken }, 200, request);
  }

  if (url.pathname === '/api/chat/ws') {
    await ensureChatRoomsSchema(env.DB);
    const roomId = (url.searchParams.get('room') ?? 'general').trim() || 'general';
    const roomRow = await env.DB.prepare(
      'SELECT id, password_hash, password_salt FROM chat_rooms WHERE id = ?1 LIMIT 1',
    )
      .bind(roomId)
      .first<{ id: string; password_hash: string | null; password_salt: string | null }>();

    if (roomRow?.password_hash && roomRow.password_salt) {
      const accessParam = (url.searchParams.get('access') ?? '').trim();
      const headerPass = (request.headers.get('X-Room-Password') ?? '').trim();
      const tokenOk = accessParam
        ? await verifyChatRoomAccessToken(accessParam, roomId, sessionSecret)
        : false;
      const passOk =
        !tokenOk && headerPass
          ? await verifyChatRoomPassword(headerPass, roomRow.password_salt, roomRow.password_hash)
          : false;
      if (!tokenOk && !passOk) {
        return jsonResponse(
          { error: 'Room password required or invalid.', requiresPassword: true },
          403,
          request,
        );
      }
    }

    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    const guestParam = (url.searchParams.get('guest') ?? '').trim().slice(0, 24);

    const forwardHeaders = new Headers(request.headers);
    forwardHeaders.delete('X-Room-Password');
    const actorLabel = authUser
      ? `@${authUser.username}`
      : guestParam || `Guest-${Math.floor(1000 + Math.random() * 9000)}`;
    if (authUser) {
      forwardHeaders.set('X-Chat-Username', authUser.username);
      forwardHeaders.set('X-Chat-DisplayName', authUser.displayName);
      forwardHeaders.set('X-Chat-Auth', '1');
    } else {
      forwardHeaders.set('X-Chat-Username', actorLabel);
      forwardHeaders.set('X-Chat-DisplayName', actorLabel);
      forwardHeaders.set('X-Chat-Auth', '0');
    }

    await recordServerLog(env.DB, {
      actor: actorLabel,
      category: 'chat',
      action: 'JOIN_ROOM',
      detail: `Connected to WebSocket room #${roomId}`,
      colo,
    });

    const stub = env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(roomId));
    return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
  }

  if (url.pathname === '/api/game/ws') {
    if (!env.GAME_SESSIONS) {
      return jsonResponse({ error: 'GameSessionDO binding is unavailable.' }, 503, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const forwardHeaders = new Headers(request.headers);
    forwardHeaders.set('X-Game-OwnerId', player.ownerId);
    forwardHeaders.set('X-Game-Username', player.username);
    forwardHeaders.set('X-Game-DisplayName', player.displayName);
    forwardHeaders.set('X-Game-Auth', player.isAuthenticated ? '1' : '0');

    await recordServerLog(env.DB, {
      actor: player.actor,
      category: 'game',
      action: 'WS_CONNECT',
      detail: 'Connected external/web client to /api/game/ws',
      colo,
    });

    const stub = env.GAME_SESSIONS.get(env.GAME_SESSIONS.idFromName(player.ownerId));
    return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
  }

  if (url.pathname === '/api/game/catalog' && request.method === 'GET') {
    const [crops, worldItems] = await Promise.all([
      loadGardenCrops(env.DB),
      loadGardenWorldItems(env.DB),
    ]);
    return jsonResponse(
      {
        cycleDurationMs: CYCLE_DURATION_MS,
        seasonLengthCycles: SEASON_LENGTH_CYCLES,
        rushHourWindowMs: RUSH_HOUR_WINDOW_MS,
        crops,
        worldItems,
        worldLocations: WORLD_LOCATIONS,
        worldToolPrices: WORLD_TOOL_PRICES,
        shopPrices: SHOP_PRICES,
        plotAttachments: PLOT_ATTACHMENTS,
        fishSpecies: FISH_SPECIES,
        chickenSpecies: CHICKEN_SPECIES,
        chickenMarketProducts: CHICKEN_MARKET_PRODUCTS,
        coopMaterials: COOP_MATERIALS,
        duckSpecies: DUCK_SPECIES,
        duckMarketProducts: DUCK_MARKET_PRODUCTS,
        duckCoopMaterials: DUCK_COOP_MATERIALS,
        cowSpecies: COW_SPECIES,
        cowCheeseRecipes: COW_CHEESE_RECIPES,
        cowMarketProducts: COW_MARKET_PRODUCTS,
        cowBarnMaterials: COW_BARN_MATERIALS,
        restaurantDishes: RESTAURANT_DISHES,
        staffTraits: STAFF_TRAIT_LIST,
        staffRanks: STAFF_RANK_META,
        restaurantConfig: RESTAURANT_CONFIG,
        buildCatalog: BUILD_CATALOG,
        decorCatalog: DECOR_CATALOG,
        surfaceCatalog: SURFACE_CATALOG,
      },
      200,
      request,
    );
  }

  if (url.pathname === '/api/game/protocol' && request.method === 'GET') {
    const origin = url.origin;
    const wsBase = origin.replace(/^http/, 'ws');
    return jsonResponse(
      {
        service: 'AveroVerse Authoritative Game Backend',
        auth: {
          loginEndpoint: `POST ${origin}/api/auth/login`,
          registerEndpoint: `POST ${origin}/api/auth/register`,
          tokenUsage: 'Pass returned token via header `Authorization: Bearer <token>` or WS query `?token=<token>`, or use `X-Guest-Id: <guestId>` / `?guestId=<guestId>` for guest play.',
        },
        restEndpoints: {
          catalog: `GET ${origin}/api/game/catalog`,
          unifiedState: `GET ${origin}/api/game/state`,
          gardenState: `GET ${origin}/api/garden/me`,
          gardenAction: `POST ${origin}/api/garden/action`,
          gardenVisit: `GET ${origin}/api/garden/visit?ownerId=<id>`,
          mutantGardenCatalog: `GET ${origin}/api/mutant-garden/catalog`,
          mutantGardenState: `GET ${origin}/api/mutant-garden/state`,
          mutantGardenAction: `POST ${origin}/api/mutant-garden/action`,
          dropboxFiles: `GET ${origin}/api/dropbox/files`,
          dropboxUpload: `POST ${origin}/api/dropbox/upload`,
          dropboxDelete: `DELETE ${origin}/api/dropbox/files/<id>`,
          dropboxDownload: `GET ${origin}/api/dropbox/download/<id>?exp=<ms>&sig=<hmac>`,
          restaurantAction: `POST ${origin}/api/restaurant/action`,
          restaurantVisit: `GET ${origin}/api/restaurant/visit?ownerId=<id>`,
          marketOverview: `GET ${origin}/api/market`,
          marketTrade: `POST ${origin}/api/market/trade`,
          chatRooms: `GET/POST ${origin}/api/chat/rooms`,
          serverLogs: `GET ${origin}/api/logs`,
        },
        websockets: {
          gameLiveSocket: {
            url: `${wsBase}/api/game/ws?token=<token>&guestId=<guestId>`,
            inboundCommands: [
              { type: 'ping', clientTimeMs: 'number?' },
              { type: 'request_sync' },
              { type: 'garden_action', requestId: 'string?', action: 'GardenActionPayload' },
              { type: 'mutant_action', requestId: 'string?', action: 'MutantGardenActionPayload' },
              { type: 'restaurant_action', requestId: 'string?', action: 'RestaurantActionPayload' },
              { type: 'market_trade', requestId: 'string?', side: "'buy'", items: '[{ itemId, qty }]' },
            ],
            outboundEvents: ['welcome', 'state_sync', 'mutant_sync', 'action_result', 'pong', 'error'],
          },
          chatSocket: {
            url: `${wsBase}/api/chat/ws?room=general&token=<token>&guest=<name>`,
            inboundCommands: ['send', 'react'],
            outboundEvents: ['history', 'presence', 'message', 'reaction'],
          },
        },
      },
      200,
      request,
    );
  }

  if (url.pathname === '/api/game/state' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const data = await loadOrCreatePlayerGarden(env.DB, player.ownerId, player.username, player.displayName);
    let market = await getMarketOverview(env.DB, data.world.cycle, data.crops, data.worldItems);
    if (data.state.restaurant?.autoRestockFromMarket) {
      const restockRes = await processKitchenAutoRestockWithMarket(
        env.DB,
        player,
        data.state,
        data.world,
        data.crops,
        data.worldItems,
      );
      data.state = restockRes.state;
      market = restockRes.overview;
    }
    return jsonResponse(
      {
        ownerId: player.ownerId,
        actor: player.actor,
        isAuthenticated: player.isAuthenticated,
        ...data,
        market,
      },
      200,
      request,
    );
  }

  if (url.pathname === '/api/lingua/articles' && request.method === 'GET') {
    const lang = url.searchParams.get('lang') ?? 'english';
    const minLevel = url.searchParams.get('minLevel') ?? 'B1';
    const fresh = url.searchParams.get('fresh') === '1';
    try {
      const data = await fetchLinguaArticles(lang, minLevel, fresh);
      return jsonResponse(data, 200, request);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Failed to fetch Lingua articles.' },
        502,
        request,
      );
    }
  }

  if (url.pathname === '/api/lingua/article' && request.method === 'GET') {
    const lang = url.searchParams.get('lang') ?? 'english';
    const slug = url.searchParams.get('slug') ?? '';
    const fresh = url.searchParams.get('fresh') === '1';
    try {
      const article = await fetchLinguaArticleDetail(lang, slug, fresh);
      return jsonResponse({ article }, 200, request);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load Lingua article.';
      const status = message === 'Invalid article slug.' ? 400 : 502;
      return jsonResponse({ error: message }, status, request);
    }
  }

  if (url.pathname === '/api/stock/board' && request.method === 'GET') {
    const rawSymbols = url.searchParams.get('symbols') ?? '';
    const extraSymbols = rawSymbols ? rawSymbols.split(',').filter(Boolean).slice(0, 40) : [];
    const forceFresh = url.searchParams.get('fresh') === '1';
    const [quotes, indices] = await Promise.all([
      getStockBoardLive(extraSymbols, forceFresh),
      getStockIndicesLive(forceFresh),
    ]);
    const res = jsonResponse({ quotes, indices, updatedAt: new Date().toISOString() }, 200, request);
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res;
  }

  if (url.pathname === '/api/stock/inspect' && request.method === 'GET') {
    const symbol = url.searchParams.get('symbol') ?? 'FPT';
    const tf = url.searchParams.get('tf') ?? '1M';
    const forceFresh = url.searchParams.get('fresh') === '1';
    const data = await inspectStockSymbolLive(symbol, tf, forceFresh);
    const res = jsonResponse(data, 200, request);
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res;
  }

  if (url.pathname === '/api/stock/comments' && request.method === 'GET') {
    const symbol = url.searchParams.get('symbol') ?? 'FPT';
    const comments = await listStockComments(env.DB, symbol);
    return jsonResponse({ comments }, 200, request);
  }

  if (url.pathname === '/api/stock/comments' && request.method === 'POST') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Vui lòng đăng nhập để gửi bình luận chứng khoán.' }, 401, request);
    }
    let body: { symbol?: string; sentiment?: 'bullish' | 'bearish' | 'neutral'; body?: string };
    try {
      body = (await request.json()) as {
        symbol?: string;
        sentiment?: 'bullish' | 'bearish' | 'neutral';
        body?: string;
      };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    try {
      const comment = await addStockComment(
        env.DB,
        authUser,
        body.symbol ?? 'FPT',
        body.sentiment ?? 'neutral',
        body.body ?? '',
      );
      return jsonResponse({ ok: true, comment }, 201, request);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Comment failed.' },
        400,
        request,
      );
    }
  }

  if (url.pathname === '/api/stock/portfolio' && request.method === 'GET') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Authentication required for Paper Trading.' }, 401, request);
    }
    const portfolio = await loadOrCreatePortfolio(env.DB, authUser);
    return jsonResponse({ portfolio }, 200, request);
  }

  if (url.pathname === '/api/stock/portfolio/order' && request.method === 'POST') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Vui lòng đăng nhập để giao dịch Paper Trading.' }, 401, request);
    }
    let body: { side?: 'buy' | 'sell'; symbol?: string; qty?: number; price?: number };
    try {
      body = (await request.json()) as {
        side?: 'buy' | 'sell';
        symbol?: string;
        qty?: number;
        price?: number;
      };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (body.side !== 'buy' && body.side !== 'sell') {
      return jsonResponse({ error: 'Order side must be buy or sell.' }, 400, request);
    }
    const result = await executePaperOrder(
      env.DB,
      authUser,
      body.side,
      body.symbol ?? 'FPT',
      Number(body.qty ?? 0),
      Number(body.price ?? 0),
    );
    if (!result.ok) {
      return jsonResponse({ error: result.error }, 400, request);
    }
    return jsonResponse(result, 200, request);
  }

  if (url.pathname === '/api/stock/watchlists' && request.method === 'GET') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Authentication required to load saved stock watchlists.' }, 401, request);
    }
    const { state, isNew } = await loadOrCreateWatchlistState(env.DB, authUser);
    return jsonResponse({ watchlists: state, isNew }, 200, request);
  }

  if (url.pathname === '/api/stock/watchlists' && request.method === 'PUT') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Vui lòng đăng nhập để lưu bộ sưu tập mã.' }, 401, request);
    }
    let body: { activeCollectionId?: string; collections?: unknown };
    try {
      body = (await request.json()) as { activeCollectionId?: string; collections?: unknown };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    const result = await saveWatchlistState(
      env.DB,
      authUser,
      body.activeCollectionId,
      body.collections,
    );
    if (!result.ok) {
      return jsonResponse({ error: result.error }, 400, request);
    }
    return jsonResponse({ watchlists: result.state }, 200, request);
  }

  if (url.pathname === '/api/leaderboard' && request.method === 'GET') {
    const snapshot = await getLeaderboardSnapshot(env.DB);
    return jsonResponse(snapshot, 200, request);
  }

  if (url.pathname === '/api/mutant/market' && request.method === 'GET') {
    const listings = await listMutantMarketListings(env.DB);
    return jsonResponse({ listings }, 200, request);
  }

  if (url.pathname === '/api/mutant/market/list' && request.method === 'POST') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Authentication required to list mutant seeds.' }, 401, request);
    }
    let body: { seedId?: string; qty?: number; priceCoins?: number };
    try {
      body = (await request.json()) as { seedId?: string; qty?: number; priceCoins?: number };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    const result = await createMutantMarketListing(
      env.DB,
      authUser,
      body.seedId ?? '',
      Number(body.qty ?? 0),
      Number(body.priceCoins ?? 0),
    );
    return jsonResponse(result, result.ok ? 201 : 400, request);
  }

  if (url.pathname === '/api/mutant/market/buy' && request.method === 'POST') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Authentication required to buy mutant seeds.' }, 401, request);
    }
    let body: { listingId?: string };
    try {
      body = (await request.json()) as { listingId?: string };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    const result = await buyMutantMarketListing(env.DB, authUser, body.listingId ?? '');
    return jsonResponse(result, result.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/garden/crops' && request.method === 'GET') {
    const crops = await loadGardenCrops(env.DB);
    return jsonResponse({ crops }, 200, request);
  }

  if (url.pathname === '/api/garden/world-items' && request.method === 'GET') {
    const items = await loadGardenWorldItems(env.DB);
    return jsonResponse({ items }, 200, request);
  }

  if (url.pathname === '/api/market' && request.method === 'GET') {
    const [world, crops, worldItems] = await Promise.all([
      getSharedWorldInfo(env.DB),
      loadGardenCrops(env.DB),
      loadGardenWorldItems(env.DB),
    ]);
    const overview = await getMarketOverview(env.DB, world.cycle, crops, worldItems);
    return jsonResponse({ ...overview, world }, 200, request);
  }

  if (url.pathname === '/api/market/trade' && request.method === 'POST') {
    let body: { guestId?: string; side?: 'sell' | 'buy'; items?: Array<{ itemId: string; qty: number }> };
    try {
      body = (await request.json()) as {
        guestId?: string;
        side?: 'sell' | 'buy';
        items?: Array<{ itemId: string; qty: number }>;
      };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (body.side !== 'buy') {
      return jsonResponse(
        {
          error:
            'Direct Market sell is disabled; sell produce via authoritative POST /api/garden/action { type: "sell_shipping_bin" }.',
        },
        400,
        request,
      );
    }
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return jsonResponse({ error: 'Invalid trade items payload.' }, 400, request);
    }
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    const rawGuest =
      body.guestId || request.headers.get('X-Guest-Id') || url.searchParams.get('guestId') || '';
    const guestId = rawGuest.trim().slice(0, 48);
    if (!authUser && !guestId) {
      return jsonResponse(
        { error: 'Player authentication token or guestId is required to buy from Market.' },
        400,
        request,
      );
    }
    const player = {
      ownerId: authUser ? authUser.id : guestId,
      username: authUser ? authUser.username : guestId,
      displayName: authUser ? authUser.displayName : `Guest (${guestId.slice(-4)})`,
    };

    const unified = await executeUnifiedMarketTrade(env.DB, 'buy', body.items, player);
    const ok = (unified.boughtCount ?? 0) > 0;
    const actor = authUser ? `@${authUser.username}` : guestId;
    if (ok) {
      await recordServerLog(env.DB, {
        actor,
        category: 'market',
        action: 'BUY',
        detail: `Market buy (${unified.boughtCount} line(s), Cycle #${unified.world.cycle})`,
        colo,
      });
      if (unified.state) {
        await pushGameSessionUpdate(env, player.ownerId, {
          world: unified.world,
          state: unified.state,
          market: unified.overview,
          reason: 'market:buy',
        });
      }
    }
    return jsonResponse(
      { ok, ...unified.overview, world: unified.world, state: unified.state },
      ok ? 200 : 400,
      request,
    );
  }

  if (url.pathname === '/api/dropbox/files' && request.method === 'GET') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Authentication required. Please sign in to access Dropbox.' }, 401, request);
    }
    const files = await listUserDropboxFiles(env.DB, env.DROPBOX_BUCKET, authUser.id, sessionSecret);
    return jsonResponse(
      {
        user: authUser,
        ttlSeconds: 3600,
        maxFileBytes: MAX_DROPBOX_FILE_BYTES,
        files,
      },
      200,
      request,
    );
  }

  if (url.pathname === '/api/dropbox/upload' && request.method === 'POST') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse(
        { error: 'Authentication required. Only signed-in users can upload files.' },
        401,
        request,
      );
    }
    if (!env.DROPBOX_BUCKET) {
      return jsonResponse({ error: 'R2 Dropbox storage binding (DROPBOX_BUCKET) is not configured.' }, 503, request);
    }

    try {
      const reqContentType = request.headers.get('Content-Type') ?? '';
      let rawFileName = 'upload.bin';
      let mimeType = 'application/octet-stream';
      let bodyPayload: ArrayBuffer | Uint8Array | ReadableStream;
      let sizeBytes = 0;

      if (reqContentType.toLowerCase().includes('multipart/form-data')) {
        const formData = await request.formData();
        const uploaded = formData.get('file') as unknown as
          | { name?: string; type?: string; size?: number; arrayBuffer?: () => Promise<ArrayBuffer> }
          | string
          | null;
        if (!uploaded || typeof uploaded === 'string' || typeof uploaded.arrayBuffer !== 'function') {
          return jsonResponse({ error: 'Missing "file" field in multipart/form-data upload.' }, 400, request);
        }
        rawFileName = uploaded.name || 'upload.bin';
        mimeType = uploaded.type || 'application/octet-stream';
        const buf = await uploaded.arrayBuffer();
        sizeBytes = uploaded.size ?? buf.byteLength;
        if (sizeBytes > MAX_DROPBOX_FILE_BYTES) {
          return jsonResponse({ error: 'File exceeds maximum 95 MiB limit.' }, 413, request);
        }
        bodyPayload = buf;
      } else {
        const headerName = request.headers.get('X-File-Name') ?? url.searchParams.get('filename') ?? 'upload.bin';
        try {
          rawFileName = decodeURIComponent(headerName);
        } catch {
          rawFileName = headerName;
        }
        mimeType =
          request.headers.get('X-Content-Type') ||
          reqContentType ||
          'application/octet-stream';

        const declaredLength = Number(
          request.headers.get('X-File-Size') ?? request.headers.get('Content-Length') ?? '',
        );
        if (
          Number.isFinite(declaredLength) &&
          declaredLength > 0 &&
          declaredLength <= MAX_DROPBOX_FILE_BYTES &&
          request.body &&
          typeof FixedLengthStream === 'function'
        ) {
          const fixed = new FixedLengthStream(declaredLength);
          void request.body.pipeTo(fixed.writable).catch(() => undefined);
          bodyPayload = fixed.readable;
          sizeBytes = declaredLength;
        } else {
          const buf = await request.arrayBuffer();
          sizeBytes = buf.byteLength;
          bodyPayload = buf;
        }
      }

      if (sizeBytes <= 0) {
        return jsonResponse({ error: 'Empty file cannot be uploaded.' }, 400, request);
      }
      if (sizeBytes > MAX_DROPBOX_FILE_BYTES) {
        return jsonResponse({ error: 'File exceeds maximum 95 MiB limit.' }, 413, request);
      }

      const pinCode = request.headers.get('X-Dropbox-Pin') ?? url.searchParams.get('pin');
      const file = await saveDropboxFile(
        env.DB,
        env.DROPBOX_BUCKET,
        authUser,
        rawFileName,
        mimeType,
        bodyPayload,
        sizeBytes,
        sessionSecret,
        Date.now(),
        pinCode,
      );
      await recordServerLog(env.DB, {
        actor: `@${authUser.username}`,
        category: 'dropbox',
        action: 'UPLOAD',
        detail: `Uploaded ${file.fileName} (${file.sizeBytes} bytes, TTL 1h${file.hasPin ? ', PIN locked' : ''})`,
        colo,
      });
      return jsonResponse({ ok: true, file }, 201, request);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Upload failed.' },
        400,
        request,
      );
    }
  }

  if (url.pathname.startsWith('/api/dropbox/files/') && request.method === 'DELETE') {
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    if (!authUser) {
      return jsonResponse({ error: 'Authentication required.' }, 401, request);
    }
    const fileId = decodeURIComponent(url.pathname.slice('/api/dropbox/files/'.length)).trim();
    if (!fileId) {
      return jsonResponse({ error: 'Missing file ID.' }, 400, request);
    }
    const outcome = await deleteUserDropboxFile(env.DB, env.DROPBOX_BUCKET, authUser.id, fileId);
    if (outcome.status === 'not_found') {
      return jsonResponse({ error: 'File not found or expired.' }, 404, request);
    }
    if (outcome.status === 'forbidden') {
      return jsonResponse({ error: 'Forbidden: you do not own this file.' }, 403, request);
    }
    await recordServerLog(env.DB, {
      actor: `@${authUser.username}`,
      category: 'dropbox',
      action: 'DELETE',
      detail: `Deleted ${outcome.fileName ?? fileId}`,
      colo,
    });
    return jsonResponse({ ok: true, deletedId: fileId }, 200, request);
  }

  if (url.pathname.startsWith('/api/dropbox/download/') && request.method === 'GET') {
    const fileId = decodeURIComponent(url.pathname.slice('/api/dropbox/download/'.length)).trim();
    if (!fileId) {
      return jsonResponse({ error: 'Missing file ID.' }, 400, request);
    }
    const token = extractAuthToken(request);
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    const exp = url.searchParams.get('exp');
    const sig = url.searchParams.get('sig');
    const pin = url.searchParams.get('pin') ?? request.headers.get('X-Dropbox-Pin');
    const isInline = url.searchParams.get('inline') === '1';
    const resolved = await resolveDropboxDownload(
      env.DB,
      env.DROPBOX_BUCKET,
      fileId,
      exp,
      sig,
      authUser,
      sessionSecret,
      Date.now(),
      pin,
    );
    if (!resolved.ok) {
      return jsonResponse({ error: resolved.error }, resolved.status, request);
    }
    const safeAsciiName = resolved.row.file_name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '_');
    const dispKind = isInline ? 'inline' : 'attachment';
    return new Response(resolved.object.body, {
      status: 200,
      headers: {
        'Content-Type': resolved.row.content_type || 'application/octet-stream',
        'Content-Disposition': `${dispKind}; filename="${safeAsciiName}"; filename*=UTF-8''${encodeURIComponent(resolved.row.file_name)}`,
        'Content-Length': String(resolved.row.size_bytes),
        'X-Dropbox-Expires-At': new Date(resolved.row.expires_at_ms).toISOString(),
        'Cache-Control': 'private, no-store',
        ...buildCorsHeaders(request),
      },
    });
  }

  if (url.pathname === '/api/garden/me' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const data = await loadOrCreatePlayerGarden(env.DB, player.ownerId, player.username, player.displayName);
    if (data.state.restaurant?.autoRestockFromMarket) {
      const restockRes = await processKitchenAutoRestockWithMarket(
        env.DB,
        player,
        data.state,
        data.world,
        data.crops,
        data.worldItems,
      );
      data.state = restockRes.state;
    }
    return jsonResponse(data, 200, request);
  }

  if (url.pathname === '/api/garden/action' && request.method === 'POST') {
    let body: { guestId?: string; action?: GardenActionPayload };
    try {
      body = (await request.json()) as { guestId?: string; action?: GardenActionPayload };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.action?.type) {
      return jsonResponse({ error: 'Missing garden action.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const result = await executeGardenAction(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.action,
    );
    if (body.action.type !== 'set_plot_worker_config') {
      void recordServerLog(env.DB, {
        actor: player.actor,
        category: 'garden',
        action: body.action.type.toUpperCase(),
        detail: result.actionLog,
        colo,
      }).catch(() => {});
    }
    await pushGameSessionUpdate(env, player.ownerId, {
      world: result.world,
      state: result.state,
      market: result.market,
      reason: `garden:${body.action.type}`,
    });
    return jsonResponse(result, result.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/garden/save' && request.method === 'POST') {
    return jsonResponse(
      {
        error:
          'Direct client state overwrite is disabled. Use authoritative POST /api/garden/action or /api/game/ws.',
      },
      410,
      request,
    );
  }

  if (url.pathname === '/api/garden/visit' && request.method === 'GET') {
    const ownerId = (url.searchParams.get('ownerId') ?? '').trim();
    if (!ownerId) {
      return jsonResponse({ error: 'ownerId is required.' }, 400, request);
    }
    const visited = await visitNeighborGarden(env.DB, ownerId);
    if (!visited) {
      return jsonResponse({ error: 'Neighbor garden not found.' }, 404, request);
    }
    const actor = await resolveActor('guest');
    await recordServerLog(env.DB, {
      actor,
      category: 'garden',
      action: 'VISIT',
      detail: `Visited @${visited.owner.username}'s garden`,
      colo,
    });
    return jsonResponse(visited, 200, request);
  }

  if (url.pathname === '/api/mutant-garden/catalog' && request.method === 'GET') {
    return jsonResponse(getMutantGardenCatalog(), 200, request);
  }

  if (url.pathname === '/api/mutant-garden/state' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const loaded = await loadOrCreateMutantGarden(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
    );
    return jsonResponse(
      {
        ownerId: player.ownerId,
        actor: player.actor,
        isAuthenticated: player.isAuthenticated,
        serverTimeMs: Date.now(),
        state: loaded.state,
        season: loaded.season,
      },
      200,
      request,
    );
  }

  if (url.pathname === '/api/mutant-garden/action' && request.method === 'POST') {
    let body: { guestId?: string; action?: MutantGardenActionPayload };
    try {
      body = (await request.json()) as { guestId?: string; action?: MutantGardenActionPayload };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.action?.kind) {
      return jsonResponse({ error: 'Missing mutant garden action kind.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const result = await executeMutantGardenAction(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.action,
    );
    if (result.ok) {
      void recordServerLog(env.DB, {
        actor: player.actor,
        category: 'mutant-garden',
        action: body.action.kind.toUpperCase(),
        detail: result.actionLog,
        colo,
      }).catch(() => {});
      await pushGameSessionUpdate(env, player.ownerId, {
        type: 'mutant_sync',
        mutantState: result.state,
        mutantSeason: result.season,
        reason: `mutant:${body.action.kind}`,
      });
    }
    return jsonResponse(
      {
        ok: result.ok,
        serverTimeMs: Date.now(),
        state: result.state,
        season: result.season,
        actionLog: result.actionLog,
        error: result.error,
        errorCode: result.errorCode,
      },
      result.ok ? 200 : 400,
      request,
    );
  }

  if (url.pathname === '/api/mutant-garden/market' && request.method === 'GET') {
    const listings = await listMutantSeedMarketListings(env.DB);
    return jsonResponse({ listings, serverTimeMs: Date.now() }, 200, request);
  }

  if (url.pathname === '/api/mutant-garden/market/list' && request.method === 'POST') {
    let body: {
      guestId?: string;
      seed?: string;
      effects?: readonly string[];
      qty?: number;
      unitPrice?: number;
    };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const res = await createMutantSeedMarketListing(env.DB, player.ownerId, player.username, player.displayName, {
      seed: (body.seed ?? '') as never,
      effects: (body.effects ?? []) as never,
      qty: Number(body.qty ?? 1),
      unitPrice: Number(body.unitPrice ?? 0),
    });
    if (res.ok) {
      await pushGameSessionUpdate(env, player.ownerId, {
        type: 'mutant_sync',
        mutantState: res.state,
        mutantSeason: res.season,
        reason: 'mutant:market_list',
      });
    }
    const listings = await listMutantSeedMarketListings(env.DB);
    return jsonResponse(
      {
        ok: res.ok,
        state: res.state,
        season: res.season,
        listingId: res.listingId,
        listings,
        error: res.error,
      },
      res.ok ? 200 : 400,
      request,
    );
  }

  if (url.pathname === '/api/mutant-garden/market/buy' && request.method === 'POST') {
    let body: { guestId?: string; listingId?: string; qty?: number };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.listingId) {
      return jsonResponse({ error: 'Missing listingId.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const res = await buyMutantSeedMarketListing(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.listingId,
      Number(body.qty ?? 1),
    );
    if (res.ok) {
      await pushGameSessionUpdate(env, player.ownerId, {
        type: 'mutant_sync',
        mutantState: res.state,
        mutantSeason: res.season,
        reason: 'mutant:market_buy',
      });
    }
    const listings = await listMutantSeedMarketListings(env.DB);
    return jsonResponse(
      {
        ok: res.ok,
        state: res.state,
        season: res.season,
        listings,
        error: res.error,
      },
      res.ok ? 200 : 400,
      request,
    );
  }

  if (url.pathname === '/api/mutant-garden/market/cancel' && request.method === 'POST') {
    let body: { guestId?: string; listingId?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.listingId) {
      return jsonResponse({ error: 'Missing listingId.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const res = await cancelMutantSeedMarketListing(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.listingId,
    );
    if (res.ok) {
      await pushGameSessionUpdate(env, player.ownerId, {
        type: 'mutant_sync',
        mutantState: res.state,
        mutantSeason: res.season,
        reason: 'mutant:market_cancel',
      });
    }
    const listings = await listMutantSeedMarketListings(env.DB);
    return jsonResponse(
      {
        ok: res.ok,
        state: res.state,
        season: res.season,
        listings,
        error: res.error,
      },
      res.ok ? 200 : 400,
      request,
    );
  }

  if (url.pathname === '/api/restaurant/action' && request.method === 'POST') {
    let body: { guestId?: string; action?: RestaurantActionPayload };
    try {
      body = (await request.json()) as { guestId?: string; action?: RestaurantActionPayload };
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.action?.type) {
      return jsonResponse({ error: 'Missing restaurant action.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const result = await executeRestaurantAction(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.action,
    );
    if (body.action.type !== 'tick' && result.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'restaurant',
        action: body.action.type.toUpperCase(),
        detail: result.actionLog,
        colo,
      });
      await pushGameSessionUpdate(env, player.ownerId, {
        world: result.world,
        state: result.state,
        market: result.market,
        reason: `restaurant:${body.action.type}`,
      });
    }
    return jsonResponse(
      {
        ok: result.ok,
        world: result.world,
        state: result.state,
        market: result.market,
        actionLog: result.actionLog,
        ...(result.actionMeta ? { actionMeta: result.actionMeta } : {}),
      },
      result.ok ? 200 : 400,
      request,
    );
  }

  if (url.pathname === '/api/restaurant/visit' && request.method === 'GET') {
    const ownerId = (url.searchParams.get('ownerId') ?? '').trim();
    if (!ownerId) {
      return jsonResponse({ error: 'ownerId is required.' }, 400, request);
    }
    const visited = await visitNeighborGarden(env.DB, ownerId);
    if (!visited) {
      return jsonResponse({ error: 'Neighbor restaurant not found.' }, 404, request);
    }
    const actor = await resolveActor('guest');
    await recordServerLog(env.DB, {
      actor,
      category: 'restaurant',
      action: 'VISIT',
      detail: `Visited @${visited.owner.username}'s bistro`,
      colo,
    });
    return jsonResponse(visited, 200, request);
  }

  if (url.pathname === '/api/solution' && request.method === 'GET') {
    const payload: SolutionResponse = {
      solutionName: 'AveroVerse',
      root: createDefaultSolutionTree(),
      configurations: ['Debug', 'Release'],
      platforms: ['Any CPU', 'x64', 'ARM64'],
      diagnostics: INITIAL_DIAGNOSTICS,
    };
    return jsonResponse(payload, 200, request);
  }

  if (url.pathname === '/api/build' && request.method === 'POST') {
    try {
      const body = (await request.json()) as BuildRequest;
      const actor = await resolveActor('ide-user');
      await recordServerLog(env.DB, {
        actor,
        category: 'build',
        action: body.action.toUpperCase(),
        detail: `${body.action} Solution (${body.configuration}|${body.platform})`,
        colo,
      });
      return jsonResponse(handleBuildRequest(body), 200, request);
    } catch {
      return jsonResponse({ error: 'Invalid build request JSON payload.' }, 400, request);
    }
  }

  if (url.pathname === '/api/console' && request.method === 'POST') {
    try {
      const body = (await request.json()) as ConsoleCommandRequest;
      const actor = await resolveActor('ide-user');
      await recordServerLog(env.DB, {
        actor,
        category: 'console',
        action: 'PM_CMD',
        detail: `PM> ${(body.command ?? '').slice(0, 100)}`,
        colo,
      });
      return jsonResponse(handleConsoleCommand(body, env, colo), 200, request);
    } catch {
      return jsonResponse({ error: 'Invalid console command JSON payload.' }, 400, request);
    }
  }

  if (url.pathname === '/api/pokemon/ws') {
    if (!env.POKEMON_ARENA) {
      return jsonResponse({ error: 'PokemonArenaDO binding is unavailable.' }, 503, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const forwardHeaders = new Headers(request.headers);
    forwardHeaders.set('X-Pokemon-OwnerId', player.ownerId);
    forwardHeaders.set('X-Pokemon-Username', player.username);
    forwardHeaders.set('X-Pokemon-DisplayName', player.displayName);
    const stub = env.POKEMON_ARENA.get(env.POKEMON_ARENA.idFromName('global-arena'));
    return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
  }

  if (url.pathname === '/api/pokearena/ws') {
    if (!env.POKEMON_ARENA) {
      return jsonResponse({ error: 'PokemonArenaDO binding is unavailable.' }, 503, request);
    }
    const roomId = (url.searchParams.get('room') ?? 'ARENA1').trim().toUpperCase().slice(0, 24) || 'ARENA1';
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const forwardHeaders = new Headers(request.headers);
    forwardHeaders.set('X-Pokemon-OwnerId', player.ownerId);
    forwardHeaders.set('X-Pokemon-Username', player.username);
    forwardHeaders.set('X-Pokemon-DisplayName', player.displayName);
    const stub = env.POKEMON_ARENA.get(env.POKEMON_ARENA.idFromName(`pokearena-${roomId}`));
    return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
  }

  if (url.pathname === '/api/pokearena/room' && request.method === 'GET') {
    if (!env.POKEMON_ARENA) {
      return jsonResponse({ error: 'PokemonArenaDO binding is unavailable.' }, 503, request);
    }
    const roomId = (url.searchParams.get('room') ?? 'ARENA1').trim().toUpperCase().slice(0, 24) || 'ARENA1';
    const stub = env.POKEMON_ARENA.get(env.POKEMON_ARENA.idFromName(`pokearena-${roomId}`));
    return stub.fetch(new Request(`${url.origin}/pokearena-snapshot?${url.searchParams.toString()}`));
  }

  if (url.pathname === '/api/pokemon/state' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const state = await loadOrCreatePokemonTrainer(env.DB, player.ownerId, player.username, player.displayName);
    return jsonResponse({ state }, 200, request);
  }

  if (url.pathname === '/api/events' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const admin = isEventAdmin(player.username, player.isAuthenticated);
    const overview = await getCommunityEventsOverview(env.DB, player, admin);
    return jsonResponse(overview, 200, request);
  }

  if (url.pathname === '/api/events/claim' && request.method === 'POST') {
    let body: { guestId?: string; eventId?: string; claimKey?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.eventId || !body.claimKey) {
      return jsonResponse({ error: 'Missing eventId or claimKey.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const admin = isEventAdmin(player.username, player.isAuthenticated);
    const res = await claimCommunityEventReward(env.DB, player, body.eventId, body.claimKey, admin);
    if (res.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'events',
        action: 'EVENT_CLAIM',
        detail: res.message,
        colo,
      });
      if (res.nextGardenState) {
        await pushGameSessionUpdate(env, player.ownerId, {
          type: 'state_sync',
          state: res.nextGardenState,
          reason: `event_claim:${body.eventId}`,
        });
      }
    }
    const { nextGardenState: _omit, ...publicRes } = res;
    return jsonResponse(publicRes, res.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/events/admin/save' && request.method === 'POST') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    if (!isEventAdmin(player.username, player.isAuthenticated)) {
      return jsonResponse({ error: 'Chỉ tài khoản realkhoa mới có quyền tạo/chỉnh sửa Event.' }, 403, request);
    }
    let body: import('../shared/eventTypes').CommunityEventAdminSaveRequest;
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    const saved = await saveCommunityEvent(env.DB, player.username, body);
    if (!saved.ok) {
      return jsonResponse({ error: saved.error ?? 'Failed to save event.' }, 400, request);
    }
    await recordServerLog(env.DB, {
      actor: player.actor,
      category: 'events',
      action: 'EVENT_SAVE',
      detail: `Saved event "${saved.eventId}" (${body.title})`,
      colo,
    });
    const overview = await getCommunityEventsOverview(env.DB, player, true);
    return jsonResponse({ ok: true, eventId: saved.eventId, overview }, 200, request);
  }

  if (url.pathname === '/api/events/admin/toggle' && request.method === 'POST') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    if (!isEventAdmin(player.username, player.isAuthenticated)) {
      return jsonResponse({ error: 'Forbidden: Only realkhoa can manage events.' }, 403, request);
    }
    let body: { eventId?: string; enabled?: boolean };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.eventId) {
      return jsonResponse({ error: 'Missing eventId.' }, 400, request);
    }
    const updated = await toggleCommunityEvent(env.DB, body.eventId, Boolean(body.enabled));
    if (!updated) {
      return jsonResponse({ error: 'Event not found.' }, 404, request);
    }
    const overview = await getCommunityEventsOverview(env.DB, player, true);
    return jsonResponse({ ok: true, overview }, 200, request);
  }

  if (url.pathname === '/api/events/catalog' && request.method === 'GET') {
    return jsonResponse(getEventCatalog(), 200, request);
  }

  if (url.pathname === '/api/events/admin/player' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    if (!isEventAdmin(player.username, player.isAuthenticated)) {
      return jsonResponse({ ok: false, error: 'Forbidden: Only realkhoa can inspect players.' }, 403, request);
    }
    const target = url.searchParams.get('target') ?? '';
    const inspected = await inspectPlayerForEventAdmin(env.DB, target);
    return jsonResponse(inspected, inspected.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/events/admin/grant' && request.method === 'POST') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    if (!isEventAdmin(player.username, player.isAuthenticated)) {
      return jsonResponse({ ok: false, error: 'Forbidden: Only realkhoa can grant rewards.' }, 403, request);
    }
    let body: import('../shared/eventTypes').AdminDirectGrantRequest;
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body?.target || !body?.reward) {
      return jsonResponse({ ok: false, error: 'Missing target or reward payload.' }, 400, request);
    }
    const grantRes = await grantEventRewardToPlayer(env.DB, body.target, body.reward, body.note);
    if (grantRes.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'events',
        action: 'EVENT_ADMIN_GRANT',
        detail: grantRes.message,
        colo,
      });
      if (grantRes.nextGardenState && grantRes.ownerId) {
        await pushGameSessionUpdate(env, grantRes.ownerId, {
          type: 'state_sync',
          state: grantRes.nextGardenState,
          reason: 'event_admin_grant',
        });
      }
    }
    const { nextGardenState: _omitGarden, ownerId: _omitOwner, ...publicGrant } = grantRes;
    return jsonResponse(publicGrant, grantRes.ok ? 200 : 400, request);
  }

  if (url.pathname.startsWith('/api/events/admin/') && request.method === 'DELETE') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    if (!isEventAdmin(player.username, player.isAuthenticated)) {
      return jsonResponse({ error: 'Forbidden: Only realkhoa can manage events.' }, 403, request);
    }
    const eventId = decodeURIComponent(url.pathname.slice('/api/events/admin/'.length)).trim();
    if (!eventId) {
      return jsonResponse({ error: 'Missing eventId.' }, 400, request);
    }
    const deleted = await deleteCommunityEvent(env.DB, eventId);
    if (!deleted) {
      return jsonResponse({ error: 'Event not found.' }, 404, request);
    }
    await recordServerLog(env.DB, {
      actor: player.actor,
      category: 'events',
      action: 'EVENT_DELETE',
      detail: `Deleted event "${eventId}"`,
      colo,
    });
    const overview = await getCommunityEventsOverview(env.DB, player, true);
    return jsonResponse({ ok: true, overview }, 200, request);
  }

  if (url.pathname === '/api/pokemon/tower-leaderboard' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const snapshot = await getPokemonTowerLeaderboard(env.DB, player.ownerId);
    return jsonResponse(snapshot, 200, request);
  }

  if (url.pathname === '/api/pokemon/pvp-leaderboard' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const snapshot = await getPokemonPvpLeaderboard(env.DB, player.ownerId);
    return jsonResponse(snapshot, 200, request);
  }

  if (url.pathname === '/api/pokemon/mirror-opponents' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const opponents = await listMirrorOpponents(env.DB, player.ownerId);
    return jsonResponse({ opponents }, 200, request);
  }

  if (url.pathname === '/api/pokemon/raid' && request.method === 'GET') {
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const overview = await getWorldRaidOverview(env.DB, player.ownerId, player.username, player.displayName);
    return jsonResponse(overview, 200, request);
  }

  if (url.pathname === '/api/pokemon/raid/attack' && request.method === 'POST') {
    let body: { guestId?: string; partyIndices?: number[] } = {};
    try {
      body = (await request.json()) as typeof body;
    } catch {
      body = {};
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const res = await attackWorldRaidBoss(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.partyIndices,
    );
    if (res.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'pokemon',
        action: 'RAID_ATTACK',
        detail: res.actionLog,
        colo,
      });
    }
    return jsonResponse(res, res.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/pokemon/raid/claim' && request.method === 'POST') {
    let body: { guestId?: string; raidId?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.raidId) {
      return jsonResponse({ error: 'Missing raidId.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const res = await claimWorldRaidReward(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.raidId,
    );
    if (res.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'pokemon',
        action: 'RAID_CLAIM',
        detail: res.actionLog,
        colo,
      });
    }
    return jsonResponse(res, res.ok ? 200 : 400, request);
  }

  if (url.pathname.startsWith('/api/pokemon/profile/') && request.method === 'GET') {
    const rawUser = url.pathname.slice('/api/pokemon/profile/'.length);
    const username = decodeURIComponent(rawUser).trim();
    if (!username) {
      return jsonResponse({ error: 'Missing trainer username.' }, 400, request);
    }
    const profile = await getPublicTrainerProfile(env.DB, username);
    if (!profile) {
      return jsonResponse({ error: `Trainer profile not found: ${username}` }, 404, request);
    }
    return jsonResponse({ profile }, 200, request);
  }

  if (url.pathname === '/api/pokemon/action' && request.method === 'POST') {
    let body: { guestId?: string; action?: import('../shared/types').PokemonActionPayload };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.action?.type) {
      return jsonResponse({ error: 'Missing pokemon action.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    const res = await executePokemonAction(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.action,
    );
    if (res.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'pokemon',
        action: body.action.type.toUpperCase(),
        detail: res.actionLog,
        colo,
      });
    }
    return jsonResponse(res, res.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/pokemon/trade/listings' && request.method === 'GET') {
    const listings = await listOpenPokemonTrades(env.DB);
    return jsonResponse({ listings }, 200, request);
  }

  if (url.pathname === '/api/pokemon/trade/list' && request.method === 'POST') {
    let body: { guestId?: string; boxIndex?: number; priceYen?: number };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    if (!player.isAuthenticated) {
      return jsonResponse(
        { error: 'Chợ Giao Dịch P2P chỉ dành cho tài khoản đã đăng nhập (chặn Guest).' },
        401,
        request,
      );
    }
    const res = await createPokemonTradeListing(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      Number(body.boxIndex ?? -1),
      Number(body.priceYen ?? 0),
    );
    if (res.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'pokemon',
        action: 'POKEMON_TRADE_LIST',
        detail: res.actionLog,
        colo,
      });
    }
    return jsonResponse(res, res.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/pokemon/trade/buy' && request.method === 'POST') {
    let body: { guestId?: string; listingId?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.listingId) {
      return jsonResponse({ error: 'Missing listingId.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    if (!player.isAuthenticated) {
      return jsonResponse(
        { error: 'Chợ Giao Dịch P2P chỉ dành cho tài khoản đã đăng nhập (chặn Guest).' },
        401,
        request,
      );
    }
    const res = await buyPokemonTradeListing(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.listingId,
    );
    if (res.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'pokemon',
        action: 'POKEMON_TRADE_BUY',
        detail: res.actionLog,
        colo,
      });
    }
    return jsonResponse(res, res.statusCode, request);
  }

  if (url.pathname === '/api/pokemon/trade/cancel' && request.method === 'POST') {
    let body: { guestId?: string; listingId?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    if (!body.listingId) {
      return jsonResponse({ error: 'Missing listingId.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    if (!player.isAuthenticated) {
      return jsonResponse(
        { error: 'Chợ Giao Dịch P2P chỉ dành cho tài khoản đã đăng nhập (chặn Guest).' },
        401,
        request,
      );
    }
    const res = await cancelPokemonTradeListing(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      body.listingId,
    );
    return jsonResponse(res, res.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/pokemon/trade/wonder' && request.method === 'POST') {
    let body: { guestId?: string; boxIndex?: number };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return jsonResponse({ error: 'Invalid JSON body.' }, 400, request);
    }
    const player = await resolvePlayerIdentity(request, sessionSecret, body.guestId);
    if (!player.isAuthenticated) {
      return jsonResponse(
        { error: 'Wonder Trade chỉ dành cho tài khoản đã đăng nhập (chặn Guest).' },
        401,
        request,
      );
    }
    const res = await wonderTradePokemon(
      env.DB,
      player.ownerId,
      player.username,
      player.displayName,
      Number(body.boxIndex ?? -1),
    );
    if (res.ok) {
      await recordServerLog(env.DB, {
        actor: player.actor,
        category: 'pokemon',
        action: 'POKEMON_WONDER_TRADE',
        detail: res.actionLog,
        colo,
      });
    }
    return jsonResponse(res, res.ok ? 200 : 400, request);
  }

  if (url.pathname === '/api/bida/ws') {
    if (!env.BIDA_ROOMS) {
      return jsonResponse({ error: 'BidaRoomDO binding is unavailable.' }, 503, request);
    }
    const roomId = (url.searchParams.get('room') ?? 'LOBBY').trim().toUpperCase().slice(0, 24) || 'LOBBY';
    const player = await resolvePlayerIdentity(request, sessionSecret);
    const forwardHeaders = new Headers(request.headers);
    forwardHeaders.set('X-Bida-OwnerId', player.ownerId);
    forwardHeaders.set('X-Bida-Username', player.username);
    forwardHeaders.set('X-Bida-DisplayName', player.displayName);
    forwardHeaders.set('X-Bida-Auth', player.isAuthenticated ? '1' : '0');

    await recordServerLog(env.DB, {
      actor: player.actor,
      category: 'game',
      action: 'BIDA_JOIN_ROOM',
      detail: `Joined ASCII Bida room #${roomId}`,
      colo,
    });

    const stub = env.BIDA_ROOMS.get(env.BIDA_ROOMS.idFromName(roomId));
    return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
  }

  if (url.pathname === '/api/bida/room' && request.method === 'GET') {
    if (!env.BIDA_ROOMS) {
      return jsonResponse({ error: 'BidaRoomDO binding is unavailable.' }, 503, request);
    }
    const roomId = (url.searchParams.get('room') ?? 'LOBBY').trim().toUpperCase().slice(0, 24) || 'LOBBY';
    const stub = env.BIDA_ROOMS.get(env.BIDA_ROOMS.idFromName(roomId));
    return stub.fetch(new Request(`${url.origin}/snapshot?${url.searchParams.toString()}`));
  }

  if (url.pathname.startsWith('/api/')) {
    return jsonResponse({ error: `Route not found: ${request.method} ${url.pathname}` }, 404, request);
  }

  const assetRes = await env.ASSETS.fetch(request);
  if (url.pathname.startsWith('/assets/') && assetRes.ok) {
    const headers = new Headers(assetRes.headers);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    return new Response(assetRes.body, {
      status: assetRes.status,
      statusText: assetRes.statusText,
      headers,
    });
  }
  return assetRes;
}

export async function handleScheduled(env: Env): Promise<{ readonly purgedCount: number }> {
  const res = await purgeExpiredDropboxFiles(env.DB, env.DROPBOX_BUCKET);
  if (res.purgedCount > 0) {
    await recordServerLog(env.DB, {
      actor: 'system:cron',
      category: 'dropbox',
      action: 'PURGE_EXPIRED',
      detail: `Purged ${res.purgedCount} expired 1h Dropbox object(s) from R2 & D1`,
      colo: 'CRON',
    });
  }
  return { purgedCount: res.purgedCount };
}

export default {
  /**
   * @brief Cloudflare Worker fetch entrypoint.
   * @param request Incoming HTTP request.
   * @param env Worker environment bindings.
   * @return Resolved HTTP Response.
   */
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },

  /**
   * @brief Scheduled Cron handler purging expired 1-hour Dropbox files every 5 minutes.
   * @param _controller Cloudflare ScheduledController event.
   * @param env Worker environment bindings.
   * @param ctx ExecutionContext for background cleanup guarantees.
   */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(handleScheduled(env));
  },
};
