import {
  advanceOneCycle,
  createEmptyChickenSlot,
  createEmptyDuckSlot,
  createEmptyFishCage,
  createInitialGardenState,
  COOP_INCUBATE_CYCLES,
  DUCK_INCUBATE_CYCLES,
  INITIAL_COOP_SLOTS,
  INITIAL_DUCK_SLOTS,
  INITIAL_FISH_CAGES,
  SEASON_LENGTH_CYCLES,
  type CropSpec,
  type GardenState,
  type SeasonKind,
} from '../src/garden/gardenEngine';
import {
  performWorldActivity,
  shipWorldBagToBin,
  type WorldActivityId,
  type WorldLocationId,
} from '../src/garden/worldEngine';

const BOT_WORLD_ROTATION: Array<{ locationId: WorldLocationId; activityId: WorldActivityId }> = [
  { locationId: 'irrigation_lake', activityId: 'fish_lake' },
  { locationId: 'irrigation_lake', activityId: 'catch_snail' },
  { locationId: 'community_forest', activityId: 'forage_wild_veg' },
  { locationId: 'primary_forest', activityId: 'forage_herb' },
  { locationId: 'primary_forest', activityId: 'gather_wood' },
  { locationId: 'riverbank', activityId: 'scoop_sand' },
  { locationId: 'riverbank', activityId: 'gather_pebble' },
  { locationId: 'riverbank', activityId: 'fish_river' },
];

/**
 * @file worker/bots.ts
 * @brief Automated 10-bot farmer simulation executed once per server cycle to stabilize Market supply and demand.
 */

export interface GardenBotProfile {
  /** Stable D1 owner_id in garden_states. */
  ownerId: string;
  /** Bot handle shown in Neighbors list. */
  username: string;
  /** Friendly Vietnamese display name. */
  displayName: string;
  /** Whether this bot starts with trellises on early annual plots for climbing crops. */
  hasStarterTrellis: boolean;
}

export const GARDEN_BOT_PROFILES: GardenBotProfile[] = [
  { ownerId: 'bot-minh-tuan', username: 'minhtuan', displayName: 'Minh Tuấn (Bot)', hasStarterTrellis: false },
  { ownerId: 'bot-thao-vy', username: 'thaovy', displayName: 'Thảo Vy (Bot)', hasStarterTrellis: true },
  { ownerId: 'bot-hoang-nam', username: 'hoangnam', displayName: 'Hoàng Nam (Bot)', hasStarterTrellis: true },
  { ownerId: 'bot-ngoc-anh', username: 'ngocanh', displayName: 'Ngọc Anh (Bot)', hasStarterTrellis: false },
  { ownerId: 'bot-duc-anh', username: 'ducanh', displayName: 'Đức Anh (Bot)', hasStarterTrellis: true },
  { ownerId: 'bot-lan-phuong', username: 'lanphuong', displayName: 'Lan Phương (Bot)', hasStarterTrellis: false },
  { ownerId: 'bot-quoc-bao', username: 'quocbao', displayName: 'Quốc Bảo (Bot)', hasStarterTrellis: true },
  { ownerId: 'bot-khanh-linh', username: 'khanhlinh', displayName: 'Khánh Linh (Bot)', hasStarterTrellis: false },
  { ownerId: 'bot-gia-huy', username: 'giahuy', displayName: 'Gia Huy (Bot)', hasStarterTrellis: true },
  { ownerId: 'bot-thanh-truc', username: 'thanhtruc', displayName: 'Thanh Trúc (Bot)', hasStarterTrellis: false },
];

/**
 * @brief Creates a fresh, self-sustaining initial GardenState for an automated bot farmer.
 * @param profile Bot profile metadata.
 * @param cycle Current server world cycle.
 * @param crops Active crop catalog.
 * @return Initialized GardenState with Farm Worker automation enabled.
 */
export function createInitialBotGardenState(
  profile: GardenBotProfile,
  cycle: number,
  crops: Record<string, CropSpec>,
): GardenState {
  const base = createInitialGardenState(crops);
  const seasonIndex = Math.floor((cycle - 1) / SEASON_LENGTH_CYCLES);
  const season: SeasonKind = seasonIndex % 2 === 0 ? 'rainy' : 'dry';

  const hasStarterPond = profile.ownerId === 'bot-duc-anh' || profile.ownerId === 'bot-quoc-bao';
  const hasStarterCoop = profile.ownerId === 'bot-lan-phuong' || profile.ownerId === 'bot-ngoc-anh';
  const hasStarterDuck = profile.ownerId === 'bot-hoang-nam' || profile.ownerId === 'bot-thanh-truc';

  return {
    ...base,
    balanceVnd: 15_000_000,
    cycle,
    season,
    waterSource: 'well',
    waterLevel: 10,
    fishPondUnlocked: hasStarterPond,
    fishPond: hasStarterPond
      ? {
          status: 'ready',
          cyclesRemaining: 0,
          totalCycles: 0,
          waterQualityPct: 100,
          needsSeasonTreatment: false,
          lastTreatedSeasonIndex: seasonIndex,
          cages: Array.from({ length: INITIAL_FISH_CAGES }, (_, i) => createEmptyFishCage(i + 1)),
        }
      : base.fishPond,
    chickenCoop: hasStarterCoop
      ? {
          status: 'ready',
          cyclesRemaining: 0,
          totalCycles: 0,
          cleanlinessPct: 100,
          needsBedding: false,
          lastBeddingSeasonIndex: seasonIndex,
          slots: Array.from({ length: INITIAL_COOP_SLOTS }, (_, i) => createEmptyChickenSlot(i + 1)),
          incubator: {
            active: false,
            cyclesRemaining: 0,
            totalCycles: COOP_INCUBATE_CYCLES,
            eggsUsed: 0,
          },
        }
      : base.chickenCoop,
    duckCoop: hasStarterDuck
      ? {
          status: 'ready',
          cyclesRemaining: 0,
          totalCycles: 0,
          cleanlinessPct: 100,
          needsBedding: false,
          lastBeddingSeasonIndex: seasonIndex,
          slots: Array.from({ length: INITIAL_DUCK_SLOTS }, (_, i) => createEmptyDuckSlot(i + 1)),
          incubator: {
            active: false,
            cyclesRemaining: 0,
            totalCycles: DUCK_INCUBATE_CYCLES,
            eggsUsed: 0,
          },
        }
      : base.duckCoop,
    inventory: {
      ...base.inventory,
      fishing_rod: 1,
    },
    farmWorker: {
      hired: true,
      cyclesRemaining: SEASON_LENGTH_CYCLES,
      autoRenew: true,
      tasks: {
        water: true,
        pest: true,
        harvest: true,
        plant: true,
        fertilize: true,
        sell: false,
        expandPlot: true,
        equipAttachments: true,
        fishPond: true,
        chickenCoop: true,
        duckCoop: true,
        cowBarn: false,
        worldExplore: false,
        prioritizeRestaurant: false,
      },
    },
    plots: base.plots.map((plot, idx) => {
      if (profile.hasStarterTrellis && plot.zone === 'annual' && idx < 3) {
        return { ...plot, attachments: ['trellis'] };
      }
      return plot;
    }),
    logs: [`${profile.displayName} đã sẵn sàng canh tác tự động.`],
  };
}

/**
 * @brief Executes prepared statements using D1 batch when available, falling back to sequential execution in mock tests.
 * @param db Cloudflare D1 database binding.
 * @param stmts Prepared statements to execute.
 */
async function executeBatch(db: D1Database, stmts: D1PreparedStatement[]): Promise<void> {
  if (stmts.length === 0) return;
  if (typeof db.batch === 'function') {
    await db.batch(stmts);
    return;
  }
  for (const stmt of stmts) {
    await stmt.run();
  }
}

/**
 * @brief Executes one automated turn for all 10 bots using live Market multipliers and persists results in D1.
 * @details Called only when a server cycle settles so compute runs once per cycle rather than per request.
 * @param db Cloudflare D1 database binding.
 * @param settledCycle Cycle number being settled.
 * @param crops Active Garden crop catalog.
 * @param marketMultipliers Current Market multipliers guiding bots toward high-ROI / scarce crops.
 * @return Map of itemId -> total kg sold by all 10 bots during this turn.
 */
export async function runBotsTurn(
  db: D1Database,
  settledCycle: number,
  crops: Record<string, CropSpec>,
  marketMultipliers: Record<string, number>,
): Promise<Record<string, number>> {
  const botIds = GARDEN_BOT_PROFILES.map((b) => b.ownerId);
  const placeholders = botIds.map((_, i) => `?${i + 1}`).join(', ');
  const existingRes = await db
    .prepare(
      `SELECT owner_id, state_json FROM garden_states WHERE owner_id IN (${placeholders})`,
    )
    .bind(...botIds)
    .all<{ owner_id: string; state_json: string }>();

  const stateById = new Map<string, GardenState>();
  for (const row of existingRes.results ?? []) {
    try {
      stateById.set(row.owner_id, JSON.parse(row.state_json) as GardenState);
    } catch {
      // Corrupt state will be re-initialized cleanly below
    }
  }

  const soldByItem: Record<string, number> = {};
  const nowIso = new Date().toISOString();
  const upsertStmts: D1PreparedStatement[] = [];

  for (let botIdx = 0; botIdx < GARDEN_BOT_PROFILES.length; botIdx += 1) {
    const profile = GARDEN_BOT_PROFILES[botIdx];
    let state =
      stateById.get(profile.ownerId) ??
      createInitialBotGardenState(profile, settledCycle, crops);

    // Ensure bot always keeps Farm Worker automation active for market stability
    state = {
      ...state,
      waterSource: 'well',
      inventory: {
        ...state.inventory,
        fishing_rod: Math.max(1, state.inventory.fishing_rod ?? 0),
      },
      farmWorker: {
        hired: true,
        cyclesRemaining: Math.max(1, state.farmWorker?.cyclesRemaining ?? SEASON_LENGTH_CYCLES),
        autoRenew: true,
        tasks: {
          water: true,
          pest: true,
          harvest: true,
          plant: true,
          fertilize: true,
          sell: false,
          expandPlot: true,
          equipAttachments: true,
          fishPond: true,
          chickenCoop: true,
          duckCoop: true,
          cowBarn: false,
          worldExplore: false,
          prioritizeRestaurant: false,
        },
      },
    };

    // Advance 1 cycle with live market multipliers (auto-water, auto-pest, auto-plant ROI, auto-fertilize, auto-harvest)
    state = advanceOneCycle(state, Math.random, crops, marketMultipliers);

    // Run 1 rotated World Exploration activity & ship bag so non-crop items also fluctuate on Market
    const worldTask = BOT_WORLD_ROTATION[(settledCycle + botIdx) % BOT_WORLD_ROTATION.length];
    state = performWorldActivity(state, worldTask.locationId, worldTask.activityId);
    state = shipWorldBagToBin(state);

    // Liquidate shippingBin at current market prices and aggregate sold kg for Market settlement
    if (state.shippingBin.length > 0) {
      let earned = 0;
      for (const item of state.shippingBin) {
        const mult = marketMultipliers[item.cropId] ?? 1;
        earned += Math.round(item.weightKg * item.unitPriceVnd * mult);
        soldByItem[item.cropId] = (soldByItem[item.cropId] ?? 0) + item.weightKg;
      }
      state = {
        ...state,
        balanceVnd: state.balanceVnd + earned,
        shippingBin: [],
      };
    }

    upsertStmts.push(
      db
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
        .bind(
          profile.ownerId,
          profile.username,
          profile.displayName,
          JSON.stringify(state),
          settledCycle + 1,
          nowIso,
        ),
    );
  }

  await executeBatch(db, upsertStmts);

  return soldByItem;
}

/**
 * @brief Ensures all 10 bot gardens exist in garden_states when the database is freshly initialized.
 * @param db Cloudflare D1 database binding.
 * @param currentCycle Current shared server cycle.
 * @param crops Active Garden crop catalog.
 */
const BOT_SEED_CHECK_TTL_MS = 5 * 60_000;
const botsSeededCache = new WeakMap<D1Database, number>();

export async function ensureBotsSeeded(
  db: D1Database,
  currentCycle: number,
  crops: Record<string, CropSpec>,
): Promise<void> {
  const checkedAt = botsSeededCache.get(db);
  if (checkedAt && Date.now() - checkedAt < BOT_SEED_CHECK_TTL_MS) {
    return;
  }

  const probe = await db
    .prepare('SELECT 1 AS ok FROM garden_states WHERE owner_id = ?1 LIMIT 1')
    .bind(GARDEN_BOT_PROFILES[0].ownerId)
    .first<{ ok: number }>();
  if (probe?.ok === 1) {
    botsSeededCache.set(db, Date.now());
    return;
  }

  const nowIso = new Date().toISOString();
  const stmts = GARDEN_BOT_PROFILES.map((profile) => {
    const initial = createInitialBotGardenState(profile, currentCycle, crops);
    return db
      .prepare(
        `INSERT OR IGNORE INTO garden_states (owner_id, username, display_name, state_json, last_world_cycle, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
      )
      .bind(
        profile.ownerId,
        profile.username,
        profile.displayName,
        JSON.stringify(initial),
        currentCycle,
        nowIso,
      );
  });

  await executeBatch(db, stmts);
  botsSeededCache.set(db, Date.now());
}
