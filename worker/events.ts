/**
 * @file worker/events.ts
 * @brief Cloudflare D1 persistence, reward disbursement, quest evaluation, and admin CRUD for Community Events.
 */

import type {
  AdminDirectGrantResponse,
  AdminPlayerInspectResponse,
  CommunityEventAdminSaveRequest,
  CommunityEventBannerTone,
  CommunityEventCategory,
  CommunityEventClaimResponse,
  CommunityEventPokemonGrant,
  CommunityEventQuestMetric,
  CommunityEventQuestSpec,
  CommunityEventQuestView,
  CommunityEventRepeatCycle,
  CommunityEventReward,
  CommunityEventsOverviewResponse,
  CommunityEventView,
  EventCatalogItemOption,
  EventCatalogResponse,
} from '../shared/eventTypes';
import type {
  PokemonOwnedInstance,
  PokemonTrainerState,
  StockPortfolioState,
} from '../shared/types';
import {
  EVENT_QUEST_METRIC_OPTIONS,
  TOWER_CONQUEST_EVENT_ID,
  buildScopedClaimKey,
  buildTowerConquestFirst100Quests,
  computeEventCycleKey,
  computeNextEventResetIso,
  evaluateQuestMetricValue,
  expandTowerConquestQuests,
  formatRewardParts,
  hasAnyReward,
  resolveEventStatus,
  sanitizeEventReward,
} from '../src/events/eventHelpers';
import {
  BAG_ITEM_CATALOG,
  STARTER_PRESETS,
  classifyPokemonRarity,
  computeScaledStats,
  createEmptyEvs,
  createInitialTrainerState,
  expForNextLevel,
  normalizeTrainerState,
  rollAbilityForDex,
  rollRandomNature,
  TOWER_TICKET_ITEM_KEY,
} from '../src/pokemon/pokemonEngine';
import { BP_SHOP_CATALOG } from '../src/pokemon/pokemonCompetitive';
import { rollInitialTeraType } from '../src/pokemon/pokemonCombatMechanics';
import {
  COOP_MATERIALS,
  CROPS,
  PLOT_ATTACHMENTS,
  type GardenState,
} from '../src/garden/gardenEngine';
import { FLOWERS, createInitialFlowerBackyardState } from '../src/garden/flowerBackyardEngine';
import { DEFAULT_WORLD_ITEMS } from '../src/garden/worldEngine';
import { createInitialRestaurantState } from '../src/restaurant/restaurantEngine';
import {
  FERTILIZERS,
  SEED_NAMES_VI,
  SEEDS,
  SPRAYS,
  SUPPLY_NAMES_VI,
  TOOLS,
  TOOL_NAMES_VI,
  TREE_NAMES_VI,
  TREES,
  type AnySeedId,
  type MutantGardenState,
  type SupplyId,
  type ToolId,
} from '../src/mutant/mutantCatalog';
import { loadOrCreatePlayerGarden, savePlayerGarden } from './garden';
import { loadOrCreateMutantGarden, saveMutantGardenRow } from './mutantGarden';
import { loadOrCreatePokemonTrainer, savePokemonTrainer } from './pokemon';
import { loadOrCreatePortfolio } from './stockCommunity';

interface CommunityEventRow {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: CommunityEventCategory;
  badge_text: string;
  banner_tone: CommunityEventBannerTone;
  enabled: number;
  sort_order: number;
  starts_at: string | null;
  ends_at: string | null;
  require_auth: number;
  direct_reward_json: string | null;
  quests_json: string;
  completion_bonus_json: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  repeat_cycle?: CommunityEventRepeatCycle;
}

interface CommunityEventClaimRow {
  event_id: string;
  claim_key: string;
}

interface EventPlayerIdentity {
  ownerId: string;
  username: string;
  displayName: string;
  isAuthenticated: boolean;
}

const EVENT_ADMIN_USERNAME = 'realkhoa';

const VALID_REPEAT_CYCLES = new Set<CommunityEventRepeatCycle>([
  'once',
  'daily',
  'weekly',
  'monthly',
]);

const VALID_METRICS = new Set<CommunityEventQuestMetric>(
  EVENT_QUEST_METRIC_OPTIONS.map((opt) => opt.key),
);

/**
 * @brief Determines whether the authenticated user holds admin rights to create, edit, or delete D1 Events.
 * @param username Account handle without leading `@`.
 * @param isAuthenticated Whether session cookie/Bearer token verified cleanly.
 * @return True only if the authenticated user is `realkhoa`.
 */
export function isEventAdmin(
  username: string,
  isAuthenticated: boolean,
): boolean {
  if (!isAuthenticated) return false;
  return username.trim().toLowerCase() === EVENT_ADMIN_USERNAME;
}

/**
 * @brief Ensures `community_events` and `community_event_claims` tables exist and seeds the Beginner Event pack on first launch.
 * @param db Cloudflare D1 database binding.
 */
async function ensureEventTablesAndSeed(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS community_events (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'gift',
        badge_text TEXT NOT NULL DEFAULT 'EVENT',
        banner_tone TEXT NOT NULL DEFAULT 'primary',
        enabled INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 100,
        starts_at TEXT,
        ends_at TEXT,
        require_auth INTEGER NOT NULL DEFAULT 0,
        direct_reward_json TEXT,
        quests_json TEXT NOT NULL DEFAULT '[]',
        completion_bonus_json TEXT,
        created_by TEXT NOT NULL DEFAULT 'system',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        repeat_cycle TEXT NOT NULL DEFAULT 'once'
      )`,
    )
    .run();

  try {
    await db
      .prepare("ALTER TABLE community_events ADD COLUMN repeat_cycle TEXT NOT NULL DEFAULT 'once'")
      .run();
  } catch {
    // Column already exists on upgraded D1 tables
  }

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS community_event_claims (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        username TEXT NOT NULL,
        display_name TEXT NOT NULL,
        claim_key TEXT NOT NULL,
        reward_json TEXT NOT NULL,
        claimed_at TEXT NOT NULL
      )`,
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS community_event_seeds (
        seed_id TEXT PRIMARY KEY,
        seeded_at TEXT NOT NULL
      )`,
    )
    .run();

  await db
    .prepare(
      'CREATE INDEX IF NOT EXISTS idx_event_claims_owner ON community_event_claims(owner_id, event_id)',
    )
    .run();

  const existing = await db
    .prepare('SELECT id FROM community_events LIMIT 1')
    .first<{ id: string }>();

  const nowIso = new Date().toISOString();

  if (!existing) {
    const directReward: CommunityEventReward = {
      pokemonYen: 100_000,
      towerTickets: 1,
    };
    const starterQuests: CommunityEventQuestSpec[] = [
      {
        id: 'q-starter',
        title: 'Chọn Pokémon Khởi Đầu',
        description: 'Mở Pokemon.tsx và nhận 1 trong 5 Pokémon Starter để bắt đầu hành trình.',
        metric: 'pokemon_starter_chosen',
        target: 1,
        reward: { pokemonYen: 10_000, ultraBalls: 5 },
      },
      {
        id: 'q-catch-3',
        title: 'Bắt 3 Pokémon Hoang Dã',
        description: 'Săn bắt và thu phục tổng cộng 3 Pokémon ở bản đồ PvE.',
        metric: 'pokemon_caught_total',
        target: 3,
        reward: { pokemonYen: 25_000, pokemonBp: 5 },
      },
      {
        id: 'q-tower-f5',
        title: 'Chinh Phục Tầng 5 Battle Tower',
        description: 'Sử dụng Vé Leo Tháp vừa nhận để đạt kỷ lục ít nhất Tầng 5.',
        metric: 'pokemon_tower_best',
        target: 5,
        reward: { pokemonYen: 50_000, towerTickets: 1 },
      },
    ];
    const completionBonus: CommunityEventReward = {
      pokemonYen: 50_000,
      masterBalls: 1,
    };

    await db
      .prepare(
        `INSERT OR IGNORE INTO community_events (
          id, slug, title, subtitle, description, category, badge_text, banner_tone,
          enabled, sort_order, starts_at, ends_at, require_auth,
          direct_reward_json, quests_json, completion_bonus_json,
          created_by, created_at, updated_at, repeat_cycle
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)`,
      )
      .bind(
        'newbie-welcome-pack',
        'newbie-welcome-pack',
        'Sự Kiện Tân Thủ — Quà Khởi Nghiệp',
        'Tặng ngay 100,000 ¥ + 1 Vé Leo Tháp cho mọi huấn luyện viên & Quest nhận Master Ball!',
        'Chào mừng bạn đến AveroVerse! Nhận gói quà Tân Thủ miễn phí ngay bên dưới để có sẵn vốn 100,000 ¥ mua sắm và 1 Vé Leo Tháp (Tower Ticket) thử sức Battle Tower, kèm chuỗi 3 nhiệm vụ tân thủ nhận thưởng cực lớn.',
        'hybrid',
        'TÂN THỦ',
        'warning',
        1,
        1,
        null,
        null,
        0,
        JSON.stringify(directReward),
        JSON.stringify(starterQuests),
        JSON.stringify(completionBonus),
        'system',
        nowIso,
        nowIso,
        'once',
      )
      .run();

    await db
      .prepare('INSERT OR IGNORE INTO community_event_seeds (seed_id, seeded_at) VALUES (?1, ?2)')
      .bind('newbie-welcome-pack', nowIso)
      .run();
  }

  const TOWER_CONQUEST_V2_SEED_ID = 'tower-conquest-v2';
  const [legacyTowerSeeded, v2TowerSeeded] = await Promise.all([
    db
      .prepare('SELECT seed_id FROM community_event_seeds WHERE seed_id = ?1 LIMIT 1')
      .bind(TOWER_CONQUEST_EVENT_ID)
      .first<{ seed_id: string }>(),
    db
      .prepare('SELECT seed_id FROM community_event_seeds WHERE seed_id = ?1 LIMIT 1')
      .bind(TOWER_CONQUEST_V2_SEED_ID)
      .first<{ seed_id: string }>(),
  ]);

  if (!legacyTowerSeeded && !v2TowerSeeded) {
    const towerQuests = buildTowerConquestFirst100Quests();
    await db
      .prepare(
        `INSERT OR IGNORE INTO community_events (
          id, slug, title, subtitle, description, category, badge_text, banner_tone,
          enabled, sort_order, starts_at, ends_at, require_auth,
          direct_reward_json, quests_json, completion_bonus_json,
          created_by, created_at, updated_at, repeat_cycle
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)`,
      )
      .bind(
        TOWER_CONQUEST_EVENT_ID,
        TOWER_CONQUEST_EVENT_ID,
        'Chinh Phục Tháp — Leo Tháp Vô Hạn',
        '100 tầng đầu quà đa dạng · Từ tầng 100+ thưởng ¥ + BP vô hạn · Mỗi 10 tầng +1 Vé Leo Tháp · Mỗi 50 tầng +1 Master Ball!',
        'Sự kiện thử thách Battle Tower dài hạn: 100 tầng đầu tặng đa dạng Berry, Đá Tiến Hóa, Rare Candy, Bottle Cap, Ability Patch & VNĐ Bistro; từ tầng 100 trở đi mở rộng mốc vô hạn thưởng PokéYen + BP cân bằng. Đặc biệt mỗi 10 tầng luôn tặng +1 Vé Leo Tháp và mỗi 50 tầng tặng thêm +1 Master Ball!',
        'quest',
        'LEO THÁP',
        'info',
        1,
        2,
        null,
        null,
        0,
        null,
        JSON.stringify(towerQuests),
        null,
        'system',
        nowIso,
        nowIso,
        'once',
      )
      .run();

    await db
      .prepare('INSERT OR IGNORE INTO community_event_seeds (seed_id, seeded_at) VALUES (?1, ?2)')
      .bind(TOWER_CONQUEST_EVENT_ID, nowIso)
      .run();
    await db
      .prepare('INSERT OR IGNORE INTO community_event_seeds (seed_id, seeded_at) VALUES (?1, ?2)')
      .bind(TOWER_CONQUEST_V2_SEED_ID, nowIso)
      .run();
  } else if (legacyTowerSeeded && !v2TowerSeeded) {
    const towerQuests = buildTowerConquestFirst100Quests();
    await db
      .prepare(
        "UPDATE community_events SET quests_json = ?1, description = ?2, updated_at = ?3 WHERE id = ?4 AND created_by = 'system'",
      )
      .bind(
        JSON.stringify(towerQuests),
        'Sự kiện thử thách Battle Tower dài hạn: 100 tầng đầu tặng đa dạng Berry, Đá Tiến Hóa, Rare Candy, Bottle Cap, Ability Patch & VNĐ Bistro; từ tầng 100 trở đi mở rộng mốc vô hạn thưởng PokéYen + BP cân bằng. Đặc biệt mỗi 10 tầng luôn tặng +1 Vé Leo Tháp và mỗi 50 tầng tặng thêm +1 Master Ball!',
        nowIso,
        TOWER_CONQUEST_EVENT_ID,
      )
      .run();
    await db
      .prepare('INSERT OR IGNORE INTO community_event_seeds (seed_id, seeded_at) VALUES (?1, ?2)')
      .bind(TOWER_CONQUEST_V2_SEED_ID, nowIso)
      .run();
  }
}

/**
 * @brief Parses JSON string safely into a typed structure, returning null on invalid syntax.
 */
function parseJsonSafe<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * @brief Sanitizes quest specs from D1 JSON or admin request payloads.
 */
function sanitizeQuestList(raw: unknown): CommunityEventQuestSpec[] {
  if (!Array.isArray(raw)) return [];
  const out: CommunityEventQuestSpec[] = [];
  const seenIds = new Set<string>();

  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Partial<CommunityEventQuestSpec>;
    const rawId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `quest-${idx + 1}`;
    const cleanId = rawId.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 40) || `quest-${idx + 1}`;
    if (seenIds.has(cleanId)) return;
    seenIds.add(cleanId);

    const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 120) : '';
    if (!title) return;

    const metric: CommunityEventQuestMetric = VALID_METRICS.has(rec.metric as CommunityEventQuestMetric)
      ? (rec.metric as CommunityEventQuestMetric)
      : 'always_ready';
    const target = Math.max(1, Math.min(1_000_000_000, Math.floor(Number(rec.target ?? 1))));
    const reward = sanitizeEventReward(rec.reward);
    if (!hasAnyReward(reward)) return;

    out.push({
      id: cleanId,
      title,
      description: typeof rec.description === 'string' ? rec.description.trim().slice(0, 260) : undefined,
      metric,
      target,
      reward,
    });
  });

  return out;
}

/**
 * @brief Reads a player's live Trainer, Garden/Bistro, Mutant Garden, and Stock Portfolio states cleanly without creating empty DB rows.
 */
async function readPlayerStatesSafe(
  db: D1Database,
  ownerId: string,
): Promise<{
  trainer: PokemonTrainerState;
  garden: GardenState | null;
  mutant: MutantGardenState | null;
  stock: StockPortfolioState | null;
}> {
  let trainer = createInitialTrainerState();
  try {
    const tRow = await db
      .prepare('SELECT state_json FROM pokemon_trainers WHERE owner_id = ?1 LIMIT 1')
      .bind(ownerId)
      .first<{ state_json: string }>();
    if (tRow?.state_json) {
      trainer = normalizeTrainerState(JSON.parse(tRow.state_json) as PokemonTrainerState);
    }
  } catch {
    // Table may not exist yet before first Pokemon session
  }

  let garden: GardenState | null = null;
  try {
    const gRow = await db
      .prepare('SELECT state_json FROM garden_states WHERE owner_id = ?1 LIMIT 1')
      .bind(ownerId)
      .first<{ state_json: string }>();
    if (gRow?.state_json) {
      garden = JSON.parse(gRow.state_json) as GardenState;
    }
  } catch {
    // Ignore if Garden row does not exist yet
  }

  let mutant: MutantGardenState | null = null;
  try {
    const mRow = await db
      .prepare('SELECT state_json FROM mutant_gardens WHERE owner_id = ?1 LIMIT 1')
      .bind(ownerId)
      .first<{ state_json: string }>();
    if (mRow?.state_json) {
      mutant = JSON.parse(mRow.state_json) as MutantGardenState;
    }
  } catch {
    // Ignore if Mutant Garden row does not exist yet
  }

  let stock: StockPortfolioState | null = null;
  try {
    const sRow = await db
      .prepare(
        'SELECT owner_id, cash_vnd, positions_json, orders_json, updated_at FROM stock_portfolios WHERE owner_id = ?1 LIMIT 1',
      )
      .bind(ownerId)
      .first<{
        owner_id: string;
        cash_vnd: number;
        positions_json: string;
        orders_json: string;
        updated_at: string;
      }>();
    if (sRow) {
      stock = {
        ownerId: sRow.owner_id,
        cashVnd: Number(sRow.cash_vnd ?? 0),
        positions: parseJsonSafe(sRow.positions_json) ?? [],
        orders: parseJsonSafe(sRow.orders_json) ?? [],
        updatedAt: sRow.updated_at,
      };
    }
  } catch {
    // Ignore if Stock Portfolio table or row does not exist yet
  }

  return { trainer, garden, mutant, stock };
}

/**
 * @brief Converts raw D1 rows + player progress + player claims into a hydrated UI {@link CommunityEventView}.
 */
function hydrateEventView(
  row: CommunityEventRow,
  claimedKeys: ReadonlySet<string>,
  totalClaims: number,
  trainer: PokemonTrainerState,
  garden: GardenState | null,
  player: EventPlayerIdentity,
  nowMs: number,
  mutant?: MutantGardenState | null,
  stock?: StockPortfolioState | null,
): CommunityEventView {
  const directRaw = parseJsonSafe<CommunityEventReward>(row.direct_reward_json);
  const directReward = directRaw && hasAnyReward(sanitizeEventReward(directRaw))
    ? sanitizeEventReward(directRaw)
    : null;

  const bonusRaw = parseJsonSafe<CommunityEventReward>(row.completion_bonus_json);
  const completionBonus = bonusRaw && hasAnyReward(sanitizeEventReward(bonusRaw))
    ? sanitizeEventReward(bonusRaw)
    : null;

  const baseQuestSpecs = sanitizeQuestList(parseJsonSafe<unknown[]>(row.quests_json));
  const questSpecs =
    row.id === TOWER_CONQUEST_EVENT_ID
      ? expandTowerConquestQuests(baseQuestSpecs, trainer.battleTowerBest ?? 0, claimedKeys)
      : baseQuestSpecs;
  const repeatCycle: CommunityEventRepeatCycle =
    row.repeat_cycle && VALID_REPEAT_CYCLES.has(row.repeat_cycle) ? row.repeat_cycle : 'once';
  const cycleKey = computeEventCycleKey(repeatCycle, nowMs);
  const nextResetAt = computeNextEventResetIso(repeatCycle, nowMs);

  const status = resolveEventStatus(
    { enabled: row.enabled === 1, startsAt: row.starts_at, endsAt: row.ends_at },
    nowMs,
  );
  const authEligible = row.require_auth === 0 || player.isAuthenticated;

  const directClaimed = claimedKeys.has(buildScopedClaimKey('direct', cycleKey));
  const canClaimDirect = Boolean(
    status === 'active' && authEligible && directReward && !directClaimed,
  );

  const quests: CommunityEventQuestView[] = questSpecs.map((q) => {
    const progress = evaluateQuestMetricValue(q.metric, trainer, garden, nowMs, mutant, stock);
    const completed = progress >= q.target;
    const claimed = claimedKeys.has(buildScopedClaimKey(`quest:${q.id}`, cycleKey));
    return {
      ...q,
      progress,
      completed,
      claimed,
      canClaim: Boolean(status === 'active' && authEligible && completed && !claimed),
    };
  });

  const allQuestsReady = quests.length > 0 && quests.every((q) => q.completed || q.claimed);
  const bonusClaimed = claimedKeys.has(buildScopedClaimKey('bonus', cycleKey));
  const canClaimBonus = Boolean(
    status === 'active' && authEligible && completionBonus && allQuestsReady && !bonusClaimed,
  );

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    category: row.category,
    badgeText: row.badge_text,
    bannerTone: row.banner_tone,
    repeatCycle,
    cycleKey,
    nextResetAt,
    enabled: row.enabled === 1,
    sortOrder: row.sort_order,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    requireAuth: row.require_auth === 1,
    status,
    directReward,
    directClaimed,
    canClaimDirect,
    quests,
    completionBonus,
    bonusClaimed,
    canClaimBonus,
    totalClaims,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * @brief Lists all Community Events from D1 along with live cross-game quest progression, claim status, and wallet summary.
 * @param db Cloudflare D1 database binding.
 * @param player Resolved authenticated/guest player identity.
 * @param isAdmin Whether to include disabled events and expose admin controls.
 * @return Hydrated {@link CommunityEventsOverviewResponse}.
 */
export async function getCommunityEventsOverview(
  db: D1Database,
  player: EventPlayerIdentity,
  isAdmin: boolean,
  nowMs: number = Date.now(),
): Promise<CommunityEventsOverviewResponse> {
  await ensureEventTablesAndSeed(db);

  const eventsSql = isAdmin
    ? 'SELECT * FROM community_events ORDER BY sort_order ASC, created_at DESC'
    : 'SELECT * FROM community_events WHERE enabled = 1 ORDER BY sort_order ASC, created_at DESC';

  const [eventRes, myClaimsRes, countsRes, states] = await Promise.all([
    db.prepare(eventsSql).all<CommunityEventRow>(),
    db
      .prepare('SELECT event_id, claim_key FROM community_event_claims WHERE owner_id = ?1')
      .bind(player.ownerId)
      .all<CommunityEventClaimRow>(),
    db
      .prepare('SELECT event_id, COUNT(*) AS total FROM community_event_claims GROUP BY event_id')
      .all<{ event_id: string; total: number }>(),
    readPlayerStatesSafe(db, player.ownerId),
  ]);

  const claimsByEvent = new Map<string, Set<string>>();
  for (const row of myClaimsRes.results ?? []) {
    let set = claimsByEvent.get(row.event_id);
    if (!set) {
      set = new Set<string>();
      claimsByEvent.set(row.event_id, set);
    }
    set.add(row.claim_key);
  }

  const totalClaimsByEvent = new Map<string, number>();
  for (const row of countsRes.results ?? []) {
    totalClaimsByEvent.set(row.event_id, Number(row.total ?? 0));
  }

  const events = (eventRes.results ?? []).map((row) =>
    hydrateEventView(
      row,
      claimsByEvent.get(row.id) ?? new Set<string>(),
      totalClaimsByEvent.get(row.id) ?? 0,
      states.trainer,
      states.garden,
      player,
      nowMs,
      states.mutant,
      states.stock,
    ),
  );

  return {
    events,
    isAdmin,
    playerSummary: {
      ownerId: player.ownerId,
      username: player.username,
      displayName: player.displayName,
      isAuthenticated: player.isAuthenticated,
      pokemonYen: states.trainer.yen ?? 0,
      towerTickets: states.trainer.bag.items?.[TOWER_TICKET_ITEM_KEY] ?? 0,
      pokemonBp: states.trainer.battlePoints ?? 0,
      gardenVnd: states.garden?.balanceVnd ?? 0,
      mutantCoins: states.mutant?.coins ?? 0,
      stockCashVnd: states.stock?.cashVnd ?? 0,
    },
    serverNowMs: nowMs,
  };
}

/**
 * @brief Atomically validates and claims an Event Gift, Event Quest reward, or All-Quest Completion Bonus into D1 state.
 * @param db Cloudflare D1 database binding.
 * @param player Resolved player identity.
 * @param eventId Target event ID in `community_events`.
 * @param claimKey `'direct'`, `'bonus'`, or `'quest:<questId>'`.
 * @param isAdmin Caller admin flag for refreshing overview response.
 * @return Result including disbursed reward, message, updated overview, and optional `nextGardenState` when VND changed.
 */
export async function claimCommunityEventReward(
  db: D1Database,
  player: EventPlayerIdentity,
  eventId: string,
  claimKey: string,
  isAdmin: boolean,
  nowMs: number = Date.now(),
): Promise<CommunityEventClaimResponse & { nextGardenState?: GardenState }> {
  await ensureEventTablesAndSeed(db);
  const failOverview = async (error: string): Promise<CommunityEventClaimResponse> => ({
    ok: false,
    message: error,
    reward: null,
    overview: await getCommunityEventsOverview(db, player, isAdmin, nowMs),
    error,
  });

  const cleanEventId = eventId.trim();
  const cleanClaimKey = claimKey.trim();
  if (!cleanEventId || !cleanClaimKey) {
    return failOverview('Thiếu eventId hoặc claimKey.');
  }

  const row = await db
    .prepare('SELECT * FROM community_events WHERE id = ?1 LIMIT 1')
    .bind(cleanEventId)
    .first<CommunityEventRow>();

  if (!row) {
    return failOverview('Event không tồn tại hoặc đã bị xóa.');
  }

  const status = resolveEventStatus(
    { enabled: row.enabled === 1, startsAt: row.starts_at, endsAt: row.ends_at },
    nowMs,
  );
  if (status !== 'active') {
    return failOverview(
      status === 'upcoming'
        ? 'Event chưa tới giờ mở nhận thưởng.'
        : status === 'ended'
          ? 'Event đã hết hạn nhận thưởng.'
          : 'Event hiện đang tạm khóa.',
    );
  }
  if (row.require_auth === 1 && !player.isAuthenticated) {
    return failOverview('Event này yêu cầu đăng nhập tài khoản để nhận thưởng.');
  }

  const myClaimsRes = await db
    .prepare('SELECT event_id, claim_key FROM community_event_claims WHERE owner_id = ?1 AND event_id = ?2')
    .bind(player.ownerId, row.id)
    .all<CommunityEventClaimRow>();
  const claimedSet = new Set((myClaimsRes.results ?? []).map((c) => c.claim_key));

  const states = await readPlayerStatesSafe(db, player.ownerId);
  const hydrated = hydrateEventView(
    row,
    claimedSet,
    0,
    states.trainer,
    states.garden,
    player,
    nowMs,
    states.mutant,
    states.stock,
  );
  const scopedClaimKey = buildScopedClaimKey(cleanClaimKey, hydrated.cycleKey);

  if (claimedSet.has(scopedClaimKey)) {
    return failOverview('Bạn đã nhận phần thưởng này trong chu kỳ hiện tại rồi.');
  }

  let targetReward: CommunityEventReward | null = null;
  let claimLabel = row.title;

  if (cleanClaimKey === 'direct') {
    if (!hydrated.directReward) {
      return failOverview('Event này không có phần quà nhận trực tiếp.');
    }
    targetReward = hydrated.directReward;
  } else if (cleanClaimKey.startsWith('quest:')) {
    const qId = cleanClaimKey.slice('quest:'.length);
    const quest = hydrated.quests.find((q) => q.id === qId);
    if (!quest) {
      return failOverview('Không tìm thấy Quest tương ứng trong Event.');
    }
    if (!quest.completed) {
      return failOverview(
        `Chưa đủ điều kiện Quest "${quest.title}" (${quest.progress}/${quest.target}).`,
      );
    }
    targetReward = quest.reward;
    claimLabel = `${row.title} — ${quest.title}`;
  } else if (cleanClaimKey === 'bonus') {
    if (!hydrated.completionBonus) {
      return failOverview('Event này không có quà Completion Bonus.');
    }
    if (!hydrated.canClaimBonus) {
      return failOverview('Cần hoàn thành toàn bộ Quest của Event mới được nhận Completion Bonus!');
    }
    targetReward = hydrated.completionBonus;
    claimLabel = `${row.title} (Bonus)`;
  } else {
    return failOverview('Loại claim không hợp lệ.');
  }

  if (!targetReward || !hasAnyReward(targetReward)) {
    return failOverview('Gói phần thưởng trống.');
  }

  // Record claim row FIRST with cycle-scoped unique primary key to prevent double-claim races
  const claimId = `${row.id}:${player.ownerId}:${scopedClaimKey}`;
  const insertRes = await db
    .prepare(
      `INSERT OR IGNORE INTO community_event_claims (
        id, event_id, owner_id, username, display_name, claim_key, reward_json, claimed_at
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    )
    .bind(
      claimId,
      row.id,
      player.ownerId,
      player.username,
      player.displayName,
      scopedClaimKey,
      JSON.stringify(targetReward),
      new Date(nowMs).toISOString(),
    )
    .run();

  if (!insertRes.meta || insertRes.meta.changes === 0) {
    return failOverview('Phần thưởng đã được ghi nhận trước đó.');
  }

  const { nextGardenState } = await disburseRewardToPlayer(db, player, targetReward, nowMs);

  const overview = await getCommunityEventsOverview(db, player, isAdmin, nowMs);
  return {
    ok: true,
    message: `Đã nhận thưởng "${claimLabel}": ${formatRewardParts(targetReward).join(' · ')}!`,
    reward: targetReward,
    overview,
    nextGardenState,
  };
}

/**
 * @brief Constructs a full battle-ready Pokémon instance from an Event/Admin Pokémon grant specification.
 */
function buildPokemonInstanceFromGrant(
  grant: CommunityEventPokemonGrant,
  nowMs: number,
  idx: number,
): PokemonOwnedInstance {
  const starterMatch = Object.values(STARTER_PRESETS).find((p) => p.dexId === grant.dexId);
  const baseStats = grant.baseStats ?? starterMatch?.baseStats ?? {
    hp: 65,
    atk: 75,
    def: 65,
    spa: 75,
    spd: 65,
    spe: 75,
  };
  const types =
    grant.types.length > 0
      ? [...grant.types]
      : starterMatch
        ? [...starterMatch.types]
        : ['normal'];
  const level = Math.max(1, Math.min(200, Math.floor(grant.level ?? 5)));
  const bst =
    baseStats.hp + baseStats.atk + baseStats.def + baseStats.spa + baseStats.spd + baseStats.spe;
  const rarity = classifyPokemonRarity(grant.dexId, bst);
  const nature = rollRandomNature();
  const ability = rollAbilityForDex(grant.dexId);
  const ivs = { hp: 25, atk: 25, def: 25, spa: 25, spd: 25, spe: 25 };
  const evs = createEmptyEvs();
  const scaled = computeScaledStats(baseStats, level, nature, ivs, evs, rarity);
  const rawMoves =
    grant.moves && grant.moves.length > 0
      ? grant.moves
      : starterMatch?.moves ?? [
          {
            name: 'tackle',
            type: types[0] ?? 'normal',
            category: 'physical' as const,
            power: 40,
            accuracy: 100,
            pp: 35,
            maxPp: 35,
          },
        ];

  return {
    uid: `evt-${grant.dexId}-${nowMs.toString(36)}-${idx}`,
    dexId: grant.dexId,
    name: grant.name,
    types,
    teraType: rollInitialTeraType(types),
    rarity,
    nature,
    ability,
    ivs,
    evs,
    isShiny: Boolean(grant.isShiny),
    status: null,
    statusTurns: 0,
    level,
    exp: 0,
    nextLevelExp: expForNextLevel(level),
    hp: scaled.maxHp,
    maxHp: scaled.maxHp,
    atk: scaled.atk,
    def: scaled.def,
    spa: scaled.spa,
    spd: scaled.spd,
    spe: scaled.spe,
    baseStats: { ...baseStats },
    moves: rawMoves.slice(0, 4).map((m) => ({ ...m })),
  };
}

/**
 * @brief Atomically credits any cross-game {@link CommunityEventReward} bundle across Pokémon, Garden/Bistro/Flowers, Mutant Garden, and Stock D1 stores.
 * @param db Cloudflare D1 database binding.
 * @param player Target player identity.
 * @param targetReward Sanitized reward bundle to credit.
 * @param nowMs Current epoch milliseconds.
 * @return Optional updated {@link GardenState} for live WebSocket sync.
 */
export async function disburseRewardToPlayer(
  db: D1Database,
  player: EventPlayerIdentity,
  targetReward: CommunityEventReward,
  nowMs: number = Date.now(),
): Promise<{ nextGardenState?: GardenState }> {
  // 1. Disburse Pokémon Trainer rewards
  const grantsPokemon = Boolean(
    targetReward.pokemonYen ||
      targetReward.towerTickets ||
      targetReward.pokemonBp ||
      targetReward.redBalls ||
      targetReward.greatBalls ||
      targetReward.ultraBalls ||
      targetReward.masterBalls ||
      targetReward.pokemonPotions ||
      targetReward.pokemonSuperPotions ||
      targetReward.pokemonRevives ||
      (targetReward.pokemonItems && Object.keys(targetReward.pokemonItems).length > 0) ||
      (targetReward.pokemonBerries && Object.keys(targetReward.pokemonBerries).length > 0) ||
      (targetReward.pokemonUnlockCharms && targetReward.pokemonUnlockCharms.length > 0) ||
      (targetReward.pokemonGrants && targetReward.pokemonGrants.length > 0),
  );

  if (grantsPokemon) {
    const trainer = await loadOrCreatePokemonTrainer(
      db,
      player.ownerId,
      player.username,
      player.displayName,
    );
    const nextBagItems: Record<string, number> = { ...(trainer.bag.items ?? {}) };
    const nextBagBerries: Record<string, number> = { ...(trainer.bag.berries ?? {}) };
    if (targetReward.towerTickets) {
      nextBagItems[TOWER_TICKET_ITEM_KEY] =
        (nextBagItems[TOWER_TICKET_ITEM_KEY] ?? 0) + targetReward.towerTickets;
    }
    if (targetReward.ultraBalls) {
      nextBagItems['ultra-ball'] = (nextBagItems['ultra-ball'] ?? 0) + targetReward.ultraBalls;
    }
    if (targetReward.pokemonItems) {
      for (const [slug, qty] of Object.entries(targetReward.pokemonItems)) {
        if (qty > 0) {
          nextBagItems[slug] = (nextBagItems[slug] ?? 0) + qty;
        }
      }
    }
    if (targetReward.pokemonBerries) {
      for (const [slug, qty] of Object.entries(targetReward.pokemonBerries)) {
        if (qty > 0) {
          nextBagBerries[slug] = (nextBagBerries[slug] ?? 0) + qty;
        }
      }
    }

    let hasShinyCharm = Boolean(trainer.hasShinyCharm);
    let hasExpCharm = Boolean(trainer.hasExpCharm);
    let hasAmuletCrown = Boolean(trainer.hasAmuletCrown);
    for (const charm of targetReward.pokemonUnlockCharms ?? []) {
      if (charm === 'shiny-charm') hasShinyCharm = true;
      if (charm === 'exp-charm') hasExpCharm = true;
      if (charm === 'amulet-crown') hasAmuletCrown = true;
    }

    const nextParty = [...(trainer.party ?? [])];
    const nextBox = [...(trainer.box ?? [])];
    const nextDexSet = new Set<number>(trainer.caughtDexIds ?? []);
    (targetReward.pokemonGrants ?? []).forEach((grant, idx) => {
      const instance = buildPokemonInstanceFromGrant(grant, nowMs, idx);
      nextDexSet.add(instance.dexId);
      if (nextParty.length < 6) {
        nextParty.push(instance);
      } else {
        nextBox.push(instance);
      }
    });

    const updatedTrainer: PokemonTrainerState = normalizeTrainerState({
      ...trainer,
      yen: (trainer.yen ?? 0) + (targetReward.pokemonYen ?? 0),
      battlePoints: (trainer.battlePoints ?? 0) + (targetReward.pokemonBp ?? 0),
      hasShinyCharm,
      hasExpCharm,
      hasAmuletCrown,
      party: nextParty,
      box: nextBox,
      caughtDexIds: Array.from(nextDexSet),
      bag: {
        ...trainer.bag,
        redBall: (trainer.bag.redBall ?? 0) + (targetReward.redBalls ?? 0),
        greatBall: (trainer.bag.greatBall ?? 0) + (targetReward.greatBalls ?? 0),
        masterBall: (trainer.bag.masterBall ?? 0) + (targetReward.masterBalls ?? 0),
        potion: (trainer.bag.potion ?? 0) + (targetReward.pokemonPotions ?? 0),
        superPotion: (trainer.bag.superPotion ?? 0) + (targetReward.pokemonSuperPotions ?? 0),
        revive: (trainer.bag.revive ?? 0) + (targetReward.pokemonRevives ?? 0),
        berries: nextBagBerries,
        items: nextBagItems,
      },
    });
    await savePokemonTrainer(db, player.ownerId, player.username, player.displayName, updatedTrainer);
  }

  // 2. Disburse Farm, Bistro, & Flower Backyard rewards
  let nextGardenState: GardenState | undefined;
  const grantsGarden = Boolean(
    (targetReward.gardenVnd && targetReward.gardenVnd > 0) ||
      (targetReward.gardenInventory && Object.keys(targetReward.gardenInventory).length > 0) ||
      (targetReward.bistroGachaTickets && targetReward.bistroGachaTickets > 0) ||
      (targetReward.bistroXp && targetReward.bistroXp > 0) ||
      (targetReward.flowerSeeds && Object.keys(targetReward.flowerSeeds).length > 0) ||
      (targetReward.flowerBundles && Object.keys(targetReward.flowerBundles).length > 0),
  );

  if (grantsGarden) {
    const loadedGarden = await loadOrCreatePlayerGarden(
      db,
      player.ownerId,
      player.username,
      player.displayName,
      false,
      false,
    );
    const nextInv: Record<string, number> = { ...(loadedGarden.state.inventory ?? {}) };
    for (const [k, qty] of Object.entries(targetReward.gardenInventory ?? {})) {
      if (qty > 0) nextInv[k] = (nextInv[k] ?? 0) + qty;
    }

    let nextRestaurant = loadedGarden.state.restaurant;
    if (targetReward.bistroGachaTickets || targetReward.bistroXp) {
      const baseRest = nextRestaurant ?? createInitialRestaurantState();
      let level = baseRest.level ?? 1;
      let xp = (baseRest.xp ?? 0) + (targetReward.bistroXp ?? 0);
      while (xp >= level * 120) {
        xp -= level * 120;
        level += 1;
      }
      nextRestaurant = {
        ...baseRest,
        gachaTickets: (baseRest.gachaTickets ?? 0) + (targetReward.bistroGachaTickets ?? 0),
        level,
        xp,
      };
    }

    let nextFlowers = loadedGarden.state.flowerBackyard;
    if (
      (targetReward.flowerSeeds && Object.keys(targetReward.flowerSeeds).length > 0) ||
      (targetReward.flowerBundles && Object.keys(targetReward.flowerBundles).length > 0)
    ) {
      const baseFlower = nextFlowers ?? createInitialFlowerBackyardState();
      const seedPackets: Record<string, number> = { ...baseFlower.seedPackets };
      const flowerBundles: Record<string, number> = { ...baseFlower.flowerBundles };
      for (const [k, qty] of Object.entries(targetReward.flowerSeeds ?? {})) {
        if (qty > 0) seedPackets[k] = (seedPackets[k] ?? 0) + qty;
      }
      for (const [k, qty] of Object.entries(targetReward.flowerBundles ?? {})) {
        if (qty > 0) flowerBundles[k] = (flowerBundles[k] ?? 0) + qty;
      }
      nextFlowers = { ...baseFlower, seedPackets, flowerBundles };
    }

    const updatedGarden: GardenState = {
      ...loadedGarden.state,
      balanceVnd: (loadedGarden.state.balanceVnd ?? 0) + (targetReward.gardenVnd ?? 0),
      inventory: nextInv,
      ...(nextRestaurant ? { restaurant: nextRestaurant } : {}),
      ...(nextFlowers ? { flowerBackyard: nextFlowers } : {}),
    };
    await savePlayerGarden(
      db,
      player.ownerId,
      player.username,
      player.displayName,
      updatedGarden,
      loadedGarden.world,
    );
    nextGardenState = updatedGarden;
  }

  // 3. Disburse Mutant Garden rewards
  const grantsMutant = Boolean(
    (targetReward.mutantCoins && targetReward.mutantCoins > 0) ||
      (targetReward.mutantSeeds && Object.keys(targetReward.mutantSeeds).length > 0) ||
      (targetReward.mutantSupplies && Object.keys(targetReward.mutantSupplies).length > 0) ||
      (targetReward.mutantTools && Object.keys(targetReward.mutantTools).length > 0),
  );

  if (grantsMutant) {
    const loadedMutant = await loadOrCreateMutantGarden(
      db,
      player.ownerId,
      player.username,
      player.displayName,
      nowMs,
    );
    const cur = loadedMutant.state;
    const nextSeeds: Partial<Record<AnySeedId, number>> = { ...cur.bag.seeds };
    const nextSupplies: Partial<Record<SupplyId, number>> = { ...cur.bag.supplies };
    const nextTools: Partial<Record<ToolId, number>> = { ...cur.bag.tools };

    for (const [k, qty] of Object.entries(targetReward.mutantSeeds ?? {})) {
      if (qty > 0) nextSeeds[k as AnySeedId] = (nextSeeds[k as AnySeedId] ?? 0) + qty;
    }
    for (const [k, qty] of Object.entries(targetReward.mutantSupplies ?? {})) {
      if (qty > 0) nextSupplies[k as SupplyId] = (nextSupplies[k as SupplyId] ?? 0) + qty;
    }
    for (const [k, qty] of Object.entries(targetReward.mutantTools ?? {})) {
      if (qty > 0) nextTools[k as ToolId] = (nextTools[k as ToolId] ?? 0) + qty;
    }

    const nextMutant: MutantGardenState = {
      ...cur,
      coins: (cur.coins ?? 0) + (targetReward.mutantCoins ?? 0),
      bag: {
        ...cur.bag,
        seeds: nextSeeds,
        supplies: nextSupplies,
        tools: nextTools,
      },
      rev: cur.rev + 1,
      updatedAt: nowMs,
    };
    await saveMutantGardenRow(db, player.ownerId, player.username, player.displayName, nextMutant);
  }

  // 4. Disburse Stock Paper Trading cash rewards
  if (targetReward.stockCashVnd && targetReward.stockCashVnd > 0) {
    const portfolio = await loadOrCreatePortfolio(db, {
      id: player.ownerId,
      username: player.username,
      email: '',
      displayName: player.displayName,
      createdAt: new Date(nowMs).toISOString(),
    });
    const updatedCash = (portfolio.cashVnd ?? 0) + targetReward.stockCashVnd;
    await db
      .prepare(
        `INSERT INTO stock_portfolios (owner_id, cash_vnd, positions_json, orders_json, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(owner_id) DO UPDATE SET
           cash_vnd = excluded.cash_vnd,
           updated_at = excluded.updated_at`,
      )
      .bind(
        portfolio.ownerId,
        updatedCash,
        JSON.stringify(portfolio.positions),
        JSON.stringify(portfolio.orders),
        new Date(nowMs).toISOString(),
      )
      .run();
  }

  return { nextGardenState };
}

/**
 * @brief Creates or updates an Event row inside D1 `community_events` (Admin only).
 * @param db Cloudflare D1 database binding.
 * @param actorUsername Admin username recorded in `created_by`.
 * @param payload Sanitized event payload from Admin Studio.
 * @return `{ ok, eventId?, error? }`.
 */
export async function saveCommunityEvent(
  db: D1Database,
  actorUsername: string,
  payload: CommunityEventAdminSaveRequest,
): Promise<{ ok: boolean; eventId?: string; error?: string }> {
  await ensureEventTablesAndSeed(db);

  const title = (payload.title ?? '').trim().slice(0, 120);
  if (title.length < 3) {
    return { ok: false, error: 'Tên Event phải có ít nhất 3 ký tự.' };
  }

  const rawSlug = (payload.slug || payload.id || title)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const id = (payload.id?.trim() || rawSlug || `evt-${Date.now().toString(36)}`).slice(0, 48);
  const slug = rawSlug || id;

  const direct = payload.directReward ? sanitizeEventReward(payload.directReward) : null;
  const directJson = direct && hasAnyReward(direct) ? JSON.stringify(direct) : null;

  const quests = sanitizeQuestList(payload.quests);
  const bonus = payload.completionBonus ? sanitizeEventReward(payload.completionBonus) : null;
  const bonusJson = bonus && hasAnyReward(bonus) ? JSON.stringify(bonus) : null;

  if (!directJson && quests.length === 0) {
    return { ok: false, error: 'Event cần có ít nhất Quà Nhận Ngay hoặc 1 Quest.' };
  }

  const validCats: CommunityEventCategory[] = ['gift', 'quest', 'hybrid', 'tournament'];
  const category: CommunityEventCategory = validCats.includes(payload.category)
    ? payload.category
    : directJson && quests.length > 0
      ? 'hybrid'
      : quests.length > 0
        ? 'quest'
        : 'gift';

  const validTones: CommunityEventBannerTone[] = ['primary', 'warning', 'success', 'info', 'secondary'];
  const bannerTone: CommunityEventBannerTone =
    payload.bannerTone && validTones.includes(payload.bannerTone) ? payload.bannerTone : 'primary';

  const repeatCycle: CommunityEventRepeatCycle =
    payload.repeatCycle && VALID_REPEAT_CYCLES.has(payload.repeatCycle) ? payload.repeatCycle : 'once';

  const parseIsoOrNull = (val: string | null | undefined): string | null => {
    if (!val || !val.trim()) return null;
    const ms = Date.parse(val.trim());
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  };

  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO community_events (
        id, slug, title, subtitle, description, category, badge_text, banner_tone,
        enabled, sort_order, starts_at, ends_at, require_auth,
        direct_reward_json, quests_json, completion_bonus_json,
        created_by, created_at, updated_at, repeat_cycle
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)
      ON CONFLICT(id) DO UPDATE SET
        slug = excluded.slug,
        title = excluded.title,
        subtitle = excluded.subtitle,
        description = excluded.description,
        category = excluded.category,
        badge_text = excluded.badge_text,
        banner_tone = excluded.banner_tone,
        enabled = excluded.enabled,
        sort_order = excluded.sort_order,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        require_auth = excluded.require_auth,
        direct_reward_json = excluded.direct_reward_json,
        quests_json = excluded.quests_json,
        completion_bonus_json = excluded.completion_bonus_json,
        updated_at = excluded.updated_at,
        repeat_cycle = excluded.repeat_cycle`,
    )
    .bind(
      id,
      slug,
      title,
      (payload.subtitle ?? '').trim().slice(0, 180),
      (payload.description ?? '').trim().slice(0, 800) || title,
      category,
      (payload.badgeText ?? 'EVENT').trim().toUpperCase().slice(0, 20) || 'EVENT',
      bannerTone,
      payload.enabled === false ? 0 : 1,
      Math.max(0, Math.min(9999, Math.floor(Number(payload.sortOrder ?? 100)))),
      parseIsoOrNull(payload.startsAt),
      parseIsoOrNull(payload.endsAt),
      payload.requireAuth ? 1 : 0,
      directJson,
      JSON.stringify(quests),
      bonusJson,
      actorUsername,
      nowIso,
      nowIso,
      repeatCycle,
    )
    .run();

  return { ok: true, eventId: id };
}

/**
 * @brief Toggles the `enabled` flag on a database Event row (Admin only).
 * @param db Cloudflare D1 database binding.
 * @param eventId Target event ID.
 * @param enabled Target visibility state.
 * @return True if an event row was updated.
 */
export async function toggleCommunityEvent(
  db: D1Database,
  eventId: string,
  enabled: boolean,
): Promise<boolean> {
  await ensureEventTablesAndSeed(db);
  const res = await db
    .prepare('UPDATE community_events SET enabled = ?1, updated_at = ?2 WHERE id = ?3')
    .bind(enabled ? 1 : 0, new Date().toISOString(), eventId)
    .run();
  return Boolean(res.meta && res.meta.changes > 0);
}

/**
 * @brief Permanently removes an Event and its associated claim history from D1 (Admin only).
 * @param db Cloudflare D1 database binding.
 * @param eventId Target event ID.
 * @return True if deleted.
 */
export async function deleteCommunityEvent(db: D1Database, eventId: string): Promise<boolean> {
  await ensureEventTablesAndSeed(db);
  await db.prepare('DELETE FROM community_event_claims WHERE event_id = ?1').bind(eventId).run();
  const res = await db.prepare('DELETE FROM community_events WHERE id = ?1').bind(eventId).run();
  return Boolean(res.meta && res.meta.changes > 0);
}

/**
 * @brief Returns the full cross-game Event Creator catalog covering Pokémon items/berries/charms/starters,
 *        Garden crops/equipment, Flower Backyard seeds/bundles, Mutant Garden seeds/supplies/tools, and 45 metrics.
 * @return Structured {@link EventCatalogResponse}.
 */
export function getEventCatalog(): EventCatalogResponse {
  const pokemonItemMap = new Map<string, EventCatalogItemOption>();
  for (const spec of Object.values(BAG_ITEM_CATALOG)) {
    if (spec.kind === 'berry' || spec.key === 'potion' || spec.key === 'superPotion' || spec.key === 'revive') {
      continue;
    }
    pokemonItemMap.set(spec.key, { key: spec.key, label: spec.name, category: spec.kind });
  }
  for (const bp of BP_SHOP_CATALOG) {
    if (bp.isKeyUnlock || bp.key === 'master-ball') continue;
    if (!pokemonItemMap.has(bp.key)) {
      pokemonItemMap.set(bp.key, { key: bp.key, label: bp.name, category: 'bp-shop' });
    }
  }
  const pokemonItems = Array.from(pokemonItemMap.values()).sort((a, b) =>
    a.category.localeCompare(b.category) || a.label.localeCompare(b.label),
  );

  const pokemonBerries: EventCatalogItemOption[] = Object.values(BAG_ITEM_CATALOG)
    .filter((spec) => spec.kind === 'berry')
    .map((spec) => ({ key: spec.key, label: spec.name, category: 'berry' }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const pokemonStarterTemplates: CommunityEventPokemonGrant[] = Object.values(STARTER_PRESETS).map((s) => ({
    dexId: s.dexId,
    name: s.name,
    types: [...s.types],
    baseStats: { ...s.baseStats },
    moves: s.moves.map((m) => ({ ...m })),
    level: 5,
    isShiny: false,
  }));

  const gardenItems: EventCatalogItemOption[] = [
    { key: 'baseFertilizer', label: 'Phân bón lót', category: 'supply' },
    { key: 'topFertilizer', label: 'Phân thúc tăng sản lượng', category: 'supply' },
    { key: 'pesticide', label: 'Thuốc trừ sâu sinh học', category: 'supply' },
    { key: 'nurseryTray', label: 'Khay ươm giống', category: 'supply' },
    ...Object.values(PLOT_ATTACHMENTS).map((att) => ({
      key: att.id,
      label: att.name,
      category: `attachment-${att.category}`,
    })),
    ...COOP_MATERIALS.map((mat) => ({
      key: mat.key,
      label: mat.name,
      category: 'material',
    })),
    ...Object.values(DEFAULT_WORLD_ITEMS).map((wi) => ({
      key: wi.id,
      label: wi.name,
      category: 'world-resource',
    })),
    ...Object.values(CROPS).map((crop) => ({
      key: `seed_${crop.id}`,
      label: `Hạt giống ${crop.name}`,
      category: `seed-${crop.zone}`,
    })),
  ];

  const flowerSeeds: EventCatalogItemOption[] = Object.values(FLOWERS).map((fl) => ({
    key: fl.id,
    label: `Hạt giống ${fl.name}`,
    category: 'flower-seed',
  }));
  const flowerBundles: EventCatalogItemOption[] = Object.values(FLOWERS).map((fl) => ({
    key: fl.id,
    label: `Bó ${fl.name}`,
    category: 'flower-bundle',
  }));

  const mutantSeeds: EventCatalogItemOption[] = [
    ...SEEDS.map((s) => ({
      key: s.id,
      label: `${SEED_NAMES_VI[s.id] ?? s.id} (${s.regrow ? 'Lâu năm' : 'Ngắn ngày'})`,
      category: 'mutant-crop',
    })),
    ...TREES.map((t) => ({
      key: t.id,
      label: `Cây ${TREE_NAMES_VI[t.id] ?? t.id}`,
      category: 'mutant-tree',
    })),
  ];

  const mutantSupplies: EventCatalogItemOption[] = [
    ...FERTILIZERS.map((f) => ({
      key: f.id,
      label: SUPPLY_NAMES_VI[f.id] ?? f.id,
      category: 'mutant-fertilizer',
    })),
    ...SPRAYS.map((sp) => ({
      key: sp.id,
      label: SUPPLY_NAMES_VI[sp.id] ?? sp.id,
      category: 'mutant-spray',
    })),
  ];

  const mutantTools: EventCatalogItemOption[] = TOOLS.map((tl) => ({
    key: tl.id,
    label: TOOL_NAMES_VI[tl.id] ?? tl.id,
    category: 'mutant-tool',
  }));

  return {
    questMetrics: [...EVENT_QUEST_METRIC_OPTIONS],
    pokemonItems,
    pokemonBerries,
    pokemonCharms: [
      { key: 'shiny-charm', label: 'Shiny Charm (3x tỉ lệ Shiny)' },
      { key: 'exp-charm', label: 'Exp. Charm (+50% EXP PvE & Tháp)' },
      { key: 'amulet-crown', label: 'Amulet Crown (+35% PokéYen thắng trận)' },
    ],
    pokemonStarterTemplates,
    gardenItems,
    flowerSeeds,
    flowerBundles,
    mutantSeeds,
    mutantSupplies,
    mutantTools,
  };
}

/**
 * @brief Resolves an admin target string (username, email, user UUID, or guest ID) into a canonical {@link EventPlayerIdentity}.
 */
async function resolveTargetPlayerForAdmin(
  db: D1Database,
  targetRaw: string,
): Promise<EventPlayerIdentity | null> {
  const clean = targetRaw.trim().replace(/^@+/, '');
  if (!clean) return null;

  try {
    const userRow = await db
      .prepare('SELECT id, username, email, display_name FROM users WHERE username = ?1 OR email = ?2 LIMIT 1')
      .bind(clean, clean)
      .first<{ id: string; username: string; email: string; display_name?: string }>();
    if (userRow?.id) {
      return {
        ownerId: userRow.id,
        username: userRow.username,
        displayName: userRow.display_name || userRow.username,
        isAuthenticated: true,
      };
    }
  } catch {
    // Users table may be absent in isolated tests
  }

  // Fallback: check existing D1 game rows directly by owner_id (e.g., guest ID or raw UUID)
  const rawId = clean.slice(0, 64);
  const existingChecks = await Promise.allSettled([
    db.prepare('SELECT owner_id, username, display_name FROM pokemon_trainers WHERE owner_id = ?1 LIMIT 1').bind(rawId).first<{ owner_id: string; username: string; display_name: string }>(),
    db.prepare('SELECT owner_id, username, display_name FROM garden_states WHERE owner_id = ?1 LIMIT 1').bind(rawId).first<{ owner_id: string; username: string; display_name: string }>(),
    db.prepare('SELECT owner_id, username, display_name FROM mutant_gardens WHERE owner_id = ?1 LIMIT 1').bind(rawId).first<{ owner_id: string; username: string; display_name: string }>(),
  ]);
  for (const res of existingChecks) {
    if (res.status === 'fulfilled' && res.value?.owner_id) {
      return {
        ownerId: res.value.owner_id,
        username: res.value.username || res.value.owner_id,
        displayName: res.value.display_name || res.value.owner_id,
        isAuthenticated: !res.value.owner_id.startsWith('guest'),
      };
    }
  }

  return {
    ownerId: rawId,
    username: rawId,
    displayName: rawId,
    isAuthenticated: !rawId.startsWith('guest'),
  };
}

/**
 * @brief Inspects any player's live cross-game telemetry and wallets across Pokémon, Garden/Bistro, Mutant Garden, and Stock (Admin only).
 * @param db Cloudflare D1 database binding.
 * @param targetQuery Username, email, user ID, or guest ID.
 * @return Structured {@link AdminPlayerInspectResponse}.
 */
export async function inspectPlayerForEventAdmin(
  db: D1Database,
  targetQuery: string,
): Promise<AdminPlayerInspectResponse> {
  const player = await resolveTargetPlayerForAdmin(db, targetQuery);
  if (!player) {
    return { ok: false, error: 'Thiếu username, user ID hoặc guest ID cần tra cứu.' };
  }

  const states = await readPlayerStatesSafe(db, player.ownerId);
  return {
    ok: true,
    player: {
      ownerId: player.ownerId,
      username: player.username,
      displayName: player.displayName,
      isAuthenticated: player.isAuthenticated,
      pokemon: {
        yen: states.trainer.yen ?? 0,
        battlePoints: states.trainer.battlePoints ?? 0,
        towerTickets: states.trainer.bag.items?.[TOWER_TICKET_ITEM_KEY] ?? 0,
        battleTowerBest: states.trainer.battleTowerBest ?? 0,
        pveWins: states.trainer.pveWins ?? 0,
        pvpWins: states.trainer.pvpWins ?? 0,
        dexCount: states.trainer.caughtDexIds?.length ?? 0,
        partyCount: states.trainer.party?.length ?? 0,
        boxCount: states.trainer.box?.length ?? 0,
        hasShinyCharm: Boolean(states.trainer.hasShinyCharm),
        hasExpCharm: Boolean(states.trainer.hasExpCharm),
        hasAmuletCrown: Boolean(states.trainer.hasAmuletCrown),
      },
      garden: {
        balanceVnd: states.garden?.balanceVnd ?? 0,
        cycle: states.garden?.cycle ?? 0,
        restaurantLevel: states.garden?.restaurant?.level ?? 1,
        restaurantServed: states.garden?.restaurant?.totalServed ?? 0,
        bistroGachaTickets: states.garden?.restaurant?.gachaTickets ?? 0,
        flowersHarvested: states.garden?.flowerBackyard?.totalFlowersHarvested ?? 0,
      },
      mutant: {
        coins: states.mutant?.coins ?? 0,
        farmingLevel: states.mutant?.farmingLevel ?? 1,
        planted: states.mutant?.stats?.planted ?? 0,
        harvested: states.mutant?.stats?.harvested ?? 0,
        discoveredEffects: states.mutant?.discoveredEffects?.length ?? 0,
      },
      stock: states.stock
        ? {
            cashVnd: states.stock.cashVnd,
            positionsCount: states.stock.positions.length,
            ordersCount: states.stock.orders.length,
          }
        : null,
    },
  };
}

/**
 * @brief Directly grants any cross-game {@link CommunityEventReward} bundle to a target player as Admin (`realkhoa`).
 * @param db Cloudflare D1 database binding.
 * @param targetQuery Target username, user ID, or guest ID.
 * @param rawReward Raw reward payload to sanitize & credit.
 * @param note Optional audit description note.
 * @return {@link AdminDirectGrantResponse} including updated cross-game player summary and optional `nextGardenState`.
 */
export async function grantEventRewardToPlayer(
  db: D1Database,
  targetQuery: string,
  rawReward: Partial<CommunityEventReward>,
  note?: string,
  nowMs: number = Date.now(),
): Promise<AdminDirectGrantResponse & { ownerId?: string; nextGardenState?: GardenState }> {
  const player = await resolveTargetPlayerForAdmin(db, targetQuery);
  if (!player) {
    return { ok: false, message: 'Người chơi mục tiêu không hợp lệ.', reward: null, error: 'Invalid target.' };
  }
  const cleanReward = sanitizeEventReward(rawReward);
  if (!hasAnyReward(cleanReward)) {
    return { ok: false, message: 'Gói phần thưởng trống.', reward: null, error: 'Empty reward.' };
  }

  const { nextGardenState } = await disburseRewardToPlayer(db, player, cleanReward, nowMs);
  const inspected = await inspectPlayerForEventAdmin(db, player.ownerId);
  const summaryParts = formatRewardParts(cleanReward).join(' · ');
  const suffix = note?.trim() ? ` (${note.trim()})` : '';
  return {
    ok: true,
    message: `Đã cấp cho @${player.username}: ${summaryParts}${suffix}`,
    reward: cleanReward,
    player: inspected.player,
    ownerId: player.ownerId,
    nextGardenState,
  };
}
