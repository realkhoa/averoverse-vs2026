import type { GardenNeighborSummary, GardenWorldInfo } from '../shared/types';
import {
  advanceOneCycle,
  createInitialGardenState,
  CROPS,
  CYCLE_DURATION_MS,
  SEASON_LENGTH_CYCLES,
  type CropSpec,
  type GardenState,
  type PlotZone,
  type SeasonKind,
} from '../src/garden/gardenEngine';
import {
  DEFAULT_WORLD_ITEMS,
  type WorldActivityId,
  type WorldItemCategory,
  type WorldItemSpec,
  type WorldLocationId,
} from '../src/garden/worldEngine';
import {
  ensureStaffRecruitmentPool,
  getRestaurantState,
  RUSH_HOUR_WINDOW_MS,
  simulateRestaurantDuration,
} from '../src/restaurant/restaurantEngine';
import { ensureBotsSeeded } from './bots';

/**
 * @file worker/garden.ts
 * @brief Shared server-time Garden clock, dynamic D1 crop catalog, state persistence, and neighbor-visiting handlers.
 */

interface WorldRow {
  anchor_ms: number;
  cycle_offset: number;
}

interface GardenStateRow {
  owner_id: string;
  username: string;
  display_name: string;
  state_json: string;
  last_world_cycle: number;
  updated_at: string;
}

interface GardenCropRow {
  id: string;
  name: string;
  zone: PlotZone;
  harvest_cycles: number;
  seed_cycles: number | null;
  spacing_cm: number;
  packet_size: number;
  packet_price: number;
  large_packet_price: number;
  base_price_per_kg: number;
  kg_per_plant: number;
  needs_trellis: number;
  max_harvests: number;
  is_perennial: number;
  icon_svg?: string | null;
  icon_url?: string | null;
}

/**
 * @brief Loads enabled Garden crop definitions from Cloudflare D1, falling back to built-in CROPS if unavailable.
 * @param db Cloudflare D1 database binding.
 * @return Promise resolving to a Record keyed by crop ID.
 */
export async function loadGardenCrops(db: D1Database): Promise<Record<string, CropSpec>> {
  try {
    const res = await db
      .prepare(
        `SELECT id, name, zone, harvest_cycles, seed_cycles, spacing_cm,
                packet_size, packet_price, large_packet_price, base_price_per_kg,
                kg_per_plant, needs_trellis, max_harvests, is_perennial, icon_svg, icon_url
         FROM garden_crops
         WHERE enabled = 1
         ORDER BY sort_order ASC, id ASC`,
      )
      .all<GardenCropRow>();

    const rows = res.results ?? [];
    if (rows.length === 0) {
      return { ...CROPS };
    }

    const catalog: Record<string, CropSpec> = {};
    for (const row of rows) {
      catalog[row.id] = {
        id: row.id,
        name: row.name,
        zone: row.zone,
        harvestCycles: row.harvest_cycles,
        seedCycles: row.seed_cycles ?? null,
        spacingCm: row.spacing_cm,
        packetSize: row.packet_size,
        packetPrice: row.packet_price,
        largePacketPrice: row.large_packet_price,
        basePricePerKg: row.base_price_per_kg,
        kgPerPlant: row.kg_per_plant,
        needsTrellis: row.needs_trellis === 1,
        maxHarvests: row.max_harvests,
        isPerennial: row.is_perennial === 1,
        iconSvg: row.icon_svg ?? undefined,
        iconUrl: row.icon_url ?? undefined,
      };
    }
    return catalog;
  } catch {
    return { ...CROPS };
  }
}

interface GardenWorldItemRow {
  id: string;
  name: string;
  category: WorldItemCategory;
  unit: string;
  base_price_vnd: number;
  min_qty: number;
  max_qty: number;
  locations_json: string;
  activities_json: string;
  drop_weight: number;
  rainy_bonus: number;
  dry_bonus: number;
}

/**
 * @brief Loads enabled World Exploration resource definitions from Cloudflare D1 with built-in fallback.
 * @param db Cloudflare D1 database binding.
 * @return Promise resolving to a Record keyed by world item ID.
 */
export async function loadGardenWorldItems(db: D1Database): Promise<Record<string, WorldItemSpec>> {
  try {
    const res = await db
      .prepare(
        `SELECT id, name, category, unit, base_price_vnd, min_qty, max_qty,
                locations_json, activities_json, drop_weight, rainy_bonus, dry_bonus
         FROM garden_world_items
         WHERE enabled = 1
         ORDER BY sort_order ASC, id ASC`,
      )
      .all<GardenWorldItemRow>();

    const rows = res.results ?? [];
    if (rows.length === 0) {
      return { ...DEFAULT_WORLD_ITEMS };
    }

    const items: Record<string, WorldItemSpec> = {};
    for (const row of rows) {
      let locations: WorldLocationId[] = [];
      let activities: WorldActivityId[] = [];
      try {
        locations = JSON.parse(row.locations_json) as WorldLocationId[];
      } catch {
        locations = [];
      }
      try {
        activities = JSON.parse(row.activities_json) as WorldActivityId[];
      } catch {
        activities = [];
      }
      items[row.id] = {
        id: row.id,
        name: row.name,
        category: row.category,
        unit: row.unit,
        basePriceVnd: row.base_price_vnd,
        minQty: row.min_qty,
        maxQty: row.max_qty,
        locations,
        activities,
        dropWeight: row.drop_weight,
        rainyBonus: row.rainy_bonus,
        dryBonus: row.dry_bonus,
      };
    }
    return items;
  } catch {
    return { ...DEFAULT_WORLD_ITEMS };
  }
}

/**
 * @brief Computes the current shared server cycle, season, and countdown from garden_world.
 * @param db Cloudflare D1 database binding.
 * @return Promise resolving to GardenWorldInfo.
 */
export async function getSharedWorldInfo(db: D1Database): Promise<GardenWorldInfo> {
  const row = await db
    .prepare('SELECT anchor_ms, cycle_offset FROM garden_world WHERE id = 1 LIMIT 1')
    .first<WorldRow>();

  const now = Date.now();
  const anchorMs = row?.anchor_ms ?? now;
  const offset = row?.cycle_offset ?? 0;

  const elapsed = Math.max(0, now - anchorMs);
  const naturalCycles = Math.floor(elapsed / CYCLE_DURATION_MS);
  const cycle = 1 + naturalCycles + offset;
  const remainingMs = CYCLE_DURATION_MS - (elapsed % CYCLE_DURATION_MS);
  const seasonIndex = Math.floor((cycle - 1) / SEASON_LENGTH_CYCLES);
  const season: SeasonKind = seasonIndex % 2 === 0 ? 'rainy' : 'dry';

  return { cycle, season, remainingMs };
}

/**
 * @brief Advances a stored GardenState forward to match the shared server world cycle.
 * @param state Stored GardenState.
 * @param targetCycle Current shared server cycle.
 * @param cropsCatalog Active crop catalog map.
 * @return Synchronized GardenState.
 */
export function syncStateToWorldCycle(
  state: GardenState,
  targetCycle: number,
  cropsCatalog: Record<string, CropSpec> = CROPS,
  remainingMs = CYCLE_DURATION_MS,
): { state: GardenState; changed: boolean } {
  let current = { ...state };
  let changed = false;
  const now = Date.now();

  if (!current.restaurant) {
    current = {
      ...current,
      restaurant: {
        ...getRestaurantState(undefined),
        lastSimMs: current.lastTickMs ?? now - 15_000,
      },
    };
    changed = true;
  }

  const steps = Math.min(50, Math.max(0, targetCycle - current.cycle));
  for (let i = 0; i < steps; i += 1) {
    // Run full-cycle server-side Restaurant simulation before settling each missed cycle
    const restRes = simulateRestaurantDuration(
      getRestaurantState(current.restaurant),
      CYCLE_DURATION_MS / 1000,
      current.balanceVnd,
      false,
    );
    current = {
      ...current,
      balanceVnd: restRes.nextBalanceVnd,
      restaurant: restRes.state,
    };
    current = advanceOneCycle(current, Math.random, cropsCatalog);
    changed = true;
  }

  // Catch up Restaurant simulation for elapsed wall-clock seconds within the active cycle
  const rawRest = current.restaurant;
  const migratedRest = getRestaurantState(rawRest);
  const restState = ensureStaffRecruitmentPool(migratedRest, targetCycle);
  if (!rawRest || rawRest.staffSystemVersion !== restState.staffSystemVersion || restState !== migratedRest) {
    current = {
      ...current,
      restaurant: restState,
    };
    changed = true;
  }
  const lastSimMs = current.restaurant?.lastSimMs ?? current.lastTickMs ?? now - 15_000;
  const elapsedSec = Math.max(0, Math.min(CYCLE_DURATION_MS / 1000, (now - lastSimMs) / 1000));
  if (elapsedSec >= 2) {
    const isRushHour = remainingMs <= RUSH_HOUR_WINDOW_MS;
    const caughtUp = simulateRestaurantDuration(restState, elapsedSec, current.balanceVnd, isRushHour);
    current = {
      ...current,
      balanceVnd: caughtUp.nextBalanceVnd,
      restaurant: caughtUp.state,
      lastTickMs: now,
    };
    changed = true;
  }

  current.cycle = targetCycle;
  const seasonIndex = Math.floor((targetCycle - 1) / SEASON_LENGTH_CYCLES);
  current.season = seasonIndex % 2 === 0 ? 'rainy' : 'dry';
  return { state: current, changed };
}

/**
 * @brief Loads (or initializes) a player's garden synced to shared server time, plus the list of neighbors and crop catalog.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player ID (user ID or guest ID).
 * @param username Player handle.
 * @param displayName Player display name.
 * @param includeNeighbors When false, skips fetching & parsing 30 neighbor rows for fast action execution.
 * @return World info, synced GardenState, neighbor list, and active crop catalog.
 */
export async function loadOrCreatePlayerGarden(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  includeNeighbors = true,
  persistCycleSync = true,
): Promise<{
  world: GardenWorldInfo;
  state: GardenState;
  neighbors: GardenNeighborSummary[];
  crops: Record<string, CropSpec>;
  worldItems: Record<string, WorldItemSpec>;
}> {
  const [world, crops, worldItems] = await Promise.all([
    getSharedWorldInfo(db),
    loadGardenCrops(db),
    loadGardenWorldItems(db),
  ]);
  await ensureBotsSeeded(db, world.cycle, crops);
  const row = await db
    .prepare(
      'SELECT owner_id, username, display_name, state_json, last_world_cycle, updated_at FROM garden_states WHERE owner_id = ?1 LIMIT 1',
    )
    .bind(ownerId)
    .first<GardenStateRow>();

  let state: GardenState;
  if (!row) {
    state = {
      ...createInitialGardenState(crops),
      cycle: world.cycle,
      season: world.season,
    };
    await db
      .prepare(
        'INSERT INTO garden_states (owner_id, username, display_name, state_json, last_world_cycle, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
      )
      .bind(ownerId, username, displayName, JSON.stringify(state), world.cycle, new Date().toISOString())
      .run();
  } else {
    const parsed = JSON.parse(row.state_json) as GardenState;
    const synced = syncStateToWorldCycle(parsed, world.cycle, crops, world.remainingMs);
    state = synced.state;

    if (persistCycleSync && (row.last_world_cycle !== world.cycle || synced.changed)) {
      await db
        .prepare(
          'UPDATE garden_states SET state_json = ?1, last_world_cycle = ?2, username = ?3, display_name = ?4, updated_at = ?5 WHERE owner_id = ?6',
        )
        .bind(
          JSON.stringify(state),
          world.cycle,
          username,
          displayName,
          new Date().toISOString(),
          ownerId,
        )
        .run();
    }
  }

  if (!includeNeighbors) {
    return { world, state, neighbors: [], crops, worldItems };
  }

  const neighborRows = await db
    .prepare(
      'SELECT owner_id, username, display_name, state_json, updated_at FROM garden_states WHERE owner_id != ?1 ORDER BY updated_at DESC LIMIT 30',
    )
    .bind(ownerId)
    .all<{
      owner_id: string;
      username: string;
      display_name: string;
      state_json: string;
      updated_at: string;
    }>();

  const neighbors: GardenNeighborSummary[] = (neighborRows.results ?? []).map((n) => {
    try {
      const parsed = JSON.parse(n.state_json) as GardenState;
      return {
        ownerId: n.owner_id,
        username: n.username,
        displayName: n.display_name,
        balanceVnd: parsed.balanceVnd ?? 0,
        unlockedPlots: parsed.unlockedAnnualPlots ?? 10,
        plantedCount: (parsed.plots ?? []).filter((p) => p.cropId !== null).length,
        restaurantLevel: parsed.restaurant?.level ?? 1,
        restaurantRating: parsed.restaurant?.rating ?? 4.5,
        restaurantTotalServed: parsed.restaurant?.totalServed ?? 0,
        restaurantMenuCount: parsed.restaurant?.activeMenu?.length ?? 2,
        updatedAt: n.updated_at,
      };
    } catch {
      return {
        ownerId: n.owner_id,
        username: n.username,
        displayName: n.display_name,
        balanceVnd: 0,
        unlockedPlots: 10,
        plantedCount: 0,
        updatedAt: n.updated_at,
      };
    }
  });

  return { world, state, neighbors, crops, worldItems };
}

/**
 * @brief Persists a player's updated GardenState to D1.
 * @param db Cloudflare D1 database binding.
 * @param ownerId Unique player ID.
 * @param username Player handle.
 * @param displayName Player display name.
 * @param state Updated GardenState.
 * @return Current GardenWorldInfo.
 */
export async function savePlayerGarden(
  db: D1Database,
  ownerId: string,
  username: string,
  displayName: string,
  state: GardenState,
  precomputedWorld?: GardenWorldInfo,
): Promise<GardenWorldInfo> {
  const world = precomputedWorld ?? (await getSharedWorldInfo(db));
  const normalized: GardenState = {
    ...state,
    cycle: world.cycle,
    season: world.season,
  };
  await db
    .prepare(
      `INSERT INTO garden_states (owner_id, username, display_name, state_json, last_world_cycle, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(owner_id) DO UPDATE SET
         username = excluded.username,
         display_name = excluded.display_name,
         state_json = excluded.state_json,
         last_world_cycle = excluded.last_world_cycle,
         updated_at = excluded.updated_at`,
    )
    .bind(ownerId, username, displayName, JSON.stringify(normalized), world.cycle, new Date().toISOString())
    .run();

  return world;
}

/**
 * @brief Advances the shared server world clock by +1 cycle for all players.
 * @param db Cloudflare D1 database binding.
 * @return Updated GardenWorldInfo.
 */
export async function advanceSharedWorldCycle(db: D1Database): Promise<GardenWorldInfo> {
  await db
    .prepare('UPDATE garden_world SET cycle_offset = cycle_offset + 1 WHERE id = 1')
    .run();
  return getSharedWorldInfo(db);
}

/**
 * @brief Loads another player's garden in read-only mode synced to shared server time.
 * @param db Cloudflare D1 database binding.
 * @param targetOwnerId Neighbor owner ID.
 * @return Neighbor profile and synced GardenState, or null if not found.
 */
export async function visitNeighborGarden(
  db: D1Database,
  targetOwnerId: string,
): Promise<{
  world: GardenWorldInfo;
  owner: { ownerId: string; username: string; displayName: string };
  state: GardenState;
  crops: Record<string, CropSpec>;
} | null> {
  const [world, crops] = await Promise.all([getSharedWorldInfo(db), loadGardenCrops(db)]);
  const row = await db
    .prepare(
      'SELECT owner_id, username, display_name, state_json FROM garden_states WHERE owner_id = ?1 LIMIT 1',
    )
    .bind(targetOwnerId)
    .first<GardenStateRow>();

  if (!row) return null;
  const parsed = JSON.parse(row.state_json) as GardenState;
  const synced = syncStateToWorldCycle(parsed, world.cycle, crops, world.remainingMs);
  const state = synced.state;

  return {
    world,
    owner: {
      ownerId: row.owner_id,
      username: row.username,
      displayName: row.display_name,
    },
    state,
    crops,
  };
}
