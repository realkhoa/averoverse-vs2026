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
  buyMissingCoopMaterials,
  buyMissingDuckMaterials,
  CHICKEN_SPECIES,
  clearCropFromPlot,
  computeCropPlotRoi,
  computeExpandPlotPrice,
  computeHarvestUnitPrice,
  computeMissingCoopMaterialsCost,
  computeMissingDuckMaterialsCost,
  computePlotPlantCapacity,
  COOP_BUILD_CYCLES,
  COOP_INCUBATE_CYCLES,
  COOP_INCUBATE_EGGS,
  createInitialGardenState,
  CROPS,
  DUCK_BUILD_CYCLES,
  DUCK_INCUBATE_CYCLES,
  DUCK_INCUBATE_EGGS,
  DUCK_SPECIES,
  estimateHarvestWeightKg,
  estimateSeedHarvestCount,
  expandChickenCoopSlot,
  expandDuckCoopSlot,
  expandFishPondCage,
  feedChickenSlot,
  feedDuckSlot,
  feedFishCage,
  FISH_SPECIES,
  formatCropHarvestStages,
  getChickenCoopState,
  getCoopSlots,
  getCropStageMilestones,
  getDuckCoopState,
  getDuckSlots,
  getFarmWorkerState,
  getFishPondCages,
  getFishPondState,
  getPlotPlantCount,
  getSeedsPerPlant,
  harvestChickenSlot,
  harvestDuckSlot,
  harvestFishCage,
  hireFarmWorker,
  selectBestRoiCropForPlot,
  setPlotWorkerConfig,
  startChickenCoopConstruction,
  startChickenIncubation,
  startDuckCoopConstruction,
  startDuckIncubation,
  startFishPondConstruction,
  startFishPondPumping,
  stockChickenSlot,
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
  createInitialRestaurantState,
  getRestaurantIngredientCatalog,
  stepRestaurantSimulation,
} from '../src/restaurant/restaurantEngine';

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
  const world = { anchor_ms: Date.now(), cycle_offset: 0 };
  const gardens = new Map<
    string,
    { owner_id: string; username: string; display_name: string; state_json: string; last_world_cycle: number; updated_at: string }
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
                username: r.username,
                display_name: r.display_name,
              })) as unknown as T[],
            };
          }
          if (query.includes('FROM garden_states WHERE owner_id != ?1')) {
            const [selfId] = bound as [string];
            const list = Array.from(gardens.values()).filter((g) => g.owner_id !== selfId);
            return { results: list as unknown as T[] };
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
          return { results: [] as T[] };
        },
        async first<T>() {
          if (query.includes('FROM garden_world')) {
            return world as unknown as T;
          }
          if (query.includes('FROM garden_states WHERE owner_id = ?1')) {
            const [ownerId] = bound as [string];
            return (gardens.get(ownerId) ?? null) as unknown as T | null;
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
          } else if (query.includes('UPDATE garden_world SET cycle_offset')) {
            world.cycle_offset += 1;
          } else if (query.includes('INSERT INTO garden_states')) {
            const [owner_id, username, display_name, state_json, last_world_cycle, updated_at] =
              bound as [string, string, string, string, number, string];
            gardens.set(owner_id, { owner_id, username, display_name, state_json, last_world_cycle, updated_at });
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
});
