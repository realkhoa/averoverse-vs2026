import { describe, it, expect } from 'vitest';
import {
  handleBuildRequest,
  handleConsoleCommand,
  handleRequest,
  ChatRoomDO,
  type Env,
} from '../worker/index';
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
  SolutionResponse,
  WorkerHealthResponse,
} from '../shared/types';
import { computeCursorLineCol } from '../src/components/EditorWell';
import { findNode } from '../src/App';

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
}

/**
 * @brief Creates an in-memory mock D1Database supporting the users and chat_rooms table queries.
 * @return Mocked D1Database instance.
 */
function createMockD1(): D1Database {
  const rows: StoredUserRow[] = [];
  const rooms: StoredRoomRow[] = [
    { id: 'general', name: 'general', created_by: 'system', created_at: '2026-11-27T00:00:00Z' },
  ];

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
                username: r.username,
                display_name: r.display_name,
              })) as unknown as T[],
            };
          }
          return { results: [] as T[] };
        },
        async first<T>() {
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
          if (query.includes('SELECT id FROM chat_rooms')) {
            const [id, name] = bound as [string, string];
            const found = rooms.find(
              (r) => r.id === id || r.name.toLowerCase() === name.toLowerCase(),
            );
            return (found ? { id: found.id } : null) as T | null;
          }
          return null;
        },
        async run() {
          if (query.startsWith('INSERT INTO users')) {
            const [id, username, email, display_name, password_hash, salt, created_at] =
              bound as [string, string, string, string, string, string, string];
            rows.push({ id, username, email, display_name, password_hash, salt, created_at });
          } else if (query.startsWith('INSERT INTO chat_rooms')) {
            const [id, name, created_by, created_at] = bound as [string, string, string, string];
            rooms.push({ id, name, created_by, created_at });
          }
          return { success: true };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
}

/**
 * @brief Creates a mock Cloudflare Worker Env with a stubbed ASSETS fetcher and in-memory D1.
 * @return Mocked Env instance.
 */
function createMockEnv(): Env {
  return {
    ENVIRONMENT: 'test',
    IDE_VERSION: 'Visual Studio 2026 (18.0)',
    SESSION_SECRET: 'test-secret-key-for-vitest',
    DB: createMockD1(),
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
    expect(findNode(data.root, (n) => n.id === 'file-page-garden')?.name).toBe('Garden.tsx');
    expect(findNode(data.root, (n) => n.id === 'file-page-restaurant')?.name).toBe('Restaurant.tsx');
    expect(findNode(data.root, (n) => n.id === 'file-stock-workspace')?.name).toBe('StockWorkspace.tsx');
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
    expect(inspectData.feeds.some((f) => f.source === 'fireant')).toBe(true);
    expect(inspectData.feeds.some((f) => f.source === 'voz')).toBe(true);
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
  it('lists default rooms and creates new rooms without duplicates', async () => {
    const env = createMockEnv();

    const listRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms'),
      env,
    );
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as { rooms: Array<{ id: string }> };
    expect(listData.rooms.some((r) => r.id === 'general')).toBe(true);

    const createRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Team Sync' }),
      }),
      env,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { room: { id: string; name: string } };
    expect(created.room.id).toBe('team-sync');

    const dupRes = await handleRequest(
      new Request('https://averoverse.workers.dev/api/chat/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Team Sync' }),
      }),
      env,
    );
    expect(dupRes.status).toBe(409);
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
