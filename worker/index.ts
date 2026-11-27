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
import { handleAuthMe, handleLogin, handleLogout, handleRegister, readCookie, verifySessionToken } from './auth';
import { getStockBoardLive, inspectStockSymbolLive } from './stock';
export { ChatRoomDO } from './chatRoom';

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
  /** Durable Object namespace for real-time WebSocket chat rooms. */
  CHAT_ROOMS: DurableObjectNamespace;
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
                id: 'file-page-garden',
                name: 'Garden.tsx',
                kind: 'file',
                language: 'tsx',
                path: 'src/pages/Garden.tsx',
                properties: {
                  'File Name': 'Garden.tsx',
                  'Build Action': 'TypeScriptCompile',
                  Module: 'AveroVerse.Web.Pages',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Garden Module\nimport { useState } from 'react';\n\nexport function Garden() {\n  const [plots, setPlots] = useState([\n    { id: 'p1', plant: 'Pennywort (Centella)', moisture: 78 }\n  ]);\n  return <div className="p-4">Garden Module ({plots.length} plots)</div>;\n}`,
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
                  Module: 'AveroVerse.Web.Pages',
                  Encoding: 'UTF-8',
                },
                content: `// AveroVerse.Web - Restaurant Module\nimport { useState } from 'react';\n\nexport function Restaurant() {\n  const [orderCount, setOrderCount] = useState({ r1: 1 });\n  return <div className="p-4">Restaurant Module (Table 04)</div>;\n}`,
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
 * @brief Creates a JSON response with consistent Content-Type and CORS headers.
 * @param data Serializable payload to encode as JSON.
 * @param status HTTP status code (defaults to 200).
 * @return Constructed Response object.
 */
export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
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

  if (url.pathname === '/api/health' && request.method === 'GET') {
    const payload: WorkerHealthResponse = {
      ok: true,
      service: 'averoverse-vs2026-worker',
      ideVersion: env.IDE_VERSION ?? 'Visual Studio 2026 (18.0)',
      colo,
      timestamp: new Date().toISOString(),
      runtime: 'Cloudflare Workers',
    };
    return jsonResponse(payload);
  }

  const sessionSecret = env.SESSION_SECRET ?? 'averoverse-dev-session-secret-change-in-prod';

  if (url.pathname === '/api/auth/me' && request.method === 'GET') {
    return handleAuthMe(request, sessionSecret);
  }

  if (url.pathname === '/api/auth/register' && request.method === 'POST') {
    return handleRegister(request, env.DB, sessionSecret);
  }

  if (url.pathname === '/api/auth/login' && request.method === 'POST') {
    return handleLogin(request, env.DB, sessionSecret);
  }

  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    return handleLogout(request);
  }

  if (url.pathname === '/api/chat/rooms' && request.method === 'GET') {
    const result = await env.DB.prepare(
      'SELECT id, name, created_by, created_at FROM chat_rooms ORDER BY created_at ASC',
    ).all<{ id: string; name: string; created_by: string; created_at: string }>();
    const rooms: ChatRoom[] = (result.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      createdBy: r.created_by,
      createdAt: r.created_at,
    }));
    return jsonResponse({ rooms });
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
    return jsonResponse({ users });
  }

  if (url.pathname === '/api/chat/rooms' && request.method === 'POST') {
    let body: { name?: string };
    try {
      body = (await request.json()) as { name?: string };
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }
    const rawName = (body.name ?? '').trim();
    const slug = rawName
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);

    if (!slug || slug.length < 2) {
      return jsonResponse({ error: 'Room name must be at least 2 characters.' }, 400);
    }

    const existing = await env.DB.prepare('SELECT id FROM chat_rooms WHERE id = ?1 OR name = ?2 LIMIT 1')
      .bind(slug, rawName)
      .first<{ id: string }>();
    if (existing) {
      return jsonResponse({ error: 'A room with this name already exists.' }, 409);
    }

    const token = readCookie(request, 'averoverse_session');
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    const createdBy = authUser?.username ?? 'guest';
    const createdAt = new Date().toISOString();

    await env.DB.prepare(
      'INSERT INTO chat_rooms (id, name, created_by, created_at) VALUES (?1, ?2, ?3, ?4)',
    )
      .bind(slug, rawName, createdBy, createdAt)
      .run();

    const room: ChatRoom = { id: slug, name: rawName, createdBy, createdAt };
    return jsonResponse({ room }, 201);
  }

  if (url.pathname === '/api/chat/ws') {
    const roomId = (url.searchParams.get('room') ?? 'general').trim() || 'general';
    const token = readCookie(request, 'averoverse_session');
    const authUser = token ? await verifySessionToken(token, sessionSecret) : null;
    const guestParam = (url.searchParams.get('guest') ?? '').trim().slice(0, 24);

    const forwardHeaders = new Headers(request.headers);
    if (authUser) {
      forwardHeaders.set('X-Chat-Username', authUser.username);
      forwardHeaders.set('X-Chat-DisplayName', authUser.displayName);
      forwardHeaders.set('X-Chat-Auth', '1');
    } else {
      const guestName = guestParam || `Guest-${Math.floor(1000 + Math.random() * 9000)}`;
      forwardHeaders.set('X-Chat-Username', guestName);
      forwardHeaders.set('X-Chat-DisplayName', guestName);
      forwardHeaders.set('X-Chat-Auth', '0');
    }

    const stub = env.CHAT_ROOMS.get(env.CHAT_ROOMS.idFromName(roomId));
    return stub.fetch(new Request(request.url, { headers: forwardHeaders }));
  }

  if (url.pathname === '/api/stock/board' && request.method === 'GET') {
    const quotes = await getStockBoardLive();
    return jsonResponse({ quotes, updatedAt: new Date().toISOString() });
  }

  if (url.pathname === '/api/stock/inspect' && request.method === 'GET') {
    const symbol = url.searchParams.get('symbol') ?? 'FPT';
    const tf = url.searchParams.get('tf') ?? '1M';
    const data = await inspectStockSymbolLive(symbol, tf);
    return jsonResponse(data);
  }

  if (url.pathname === '/api/solution' && request.method === 'GET') {
    const payload: SolutionResponse = {
      solutionName: 'AveroVerse',
      root: createDefaultSolutionTree(),
      configurations: ['Debug', 'Release'],
      platforms: ['Any CPU', 'x64', 'ARM64'],
      diagnostics: INITIAL_DIAGNOSTICS,
    };
    return jsonResponse(payload);
  }

  if (url.pathname === '/api/build' && request.method === 'POST') {
    try {
      const body = (await request.json()) as BuildRequest;
      return jsonResponse(handleBuildRequest(body));
    } catch {
      return jsonResponse({ error: 'Invalid build request JSON payload.' }, 400);
    }
  }

  if (url.pathname === '/api/console' && request.method === 'POST') {
    try {
      const body = (await request.json()) as ConsoleCommandRequest;
      return jsonResponse(handleConsoleCommand(body, env, colo));
    } catch {
      return jsonResponse({ error: 'Invalid console command JSON payload.' }, 400);
    }
  }

  if (url.pathname.startsWith('/api/')) {
    return jsonResponse({ error: `Route not found: ${request.method} ${url.pathname}` }, 404);
  }

  return env.ASSETS.fetch(request);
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
};
