/**
 * @file worker/events.ts
 * @brief Cloudflare D1 persistence, reward disbursement, quest evaluation, and admin CRUD for Community Events.
 */

import type {
  CommunityEventAdminSaveRequest,
  CommunityEventBannerTone,
  CommunityEventCategory,
  CommunityEventClaimResponse,
  CommunityEventQuestMetric,
  CommunityEventQuestSpec,
  CommunityEventQuestView,
  CommunityEventRepeatCycle,
  CommunityEventReward,
  CommunityEventsOverviewResponse,
  CommunityEventView,
} from '../shared/eventTypes';
import type { PokemonTrainerState } from '../shared/types';
import type { GardenState } from '../src/garden/gardenEngine';
import {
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
  createInitialTrainerState,
  normalizeTrainerState,
  TOWER_TICKET_ITEM_KEY,
} from '../src/pokemon/pokemonEngine';
import { loadOrCreatePlayerGarden, savePlayerGarden } from './garden';
import { loadOrCreatePokemonTrainer, savePokemonTrainer } from './pokemon';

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

const VALID_METRICS = new Set<CommunityEventQuestMetric>([
  'always_ready',
  'pokemon_starter_chosen',
  'pokemon_pve_wins',
  'pokemon_caught_total',
  'pokemon_dex_unique',
  'pokemon_tower_best',
  'pokemon_tower_clears',
  'pokemon_pvp_wins',
  'pokemon_boss_defeats',
  'pokemon_eggs_hatched',
  'pokemon_raids_joined',
  'pokemon_daily_pve_wins',
  'pokemon_daily_catches',
  'pokemon_daily_tower_clears',
  'pokemon_daily_dispatches',
  'pokemon_daily_egg_hatches',
  'pokemon_weekly_pve_wins',
  'pokemon_weekly_tower_pvp',
  'pokemon_weekly_boss_raid',
  'garden_balance_vnd',
  'garden_restaurant_served',
]);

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
 * @brief Reads a player's live Trainer & Garden states cleanly without creating empty DB rows on read-only overview loads.
 */
async function readPlayerStatesSafe(
  db: D1Database,
  ownerId: string,
): Promise<{ trainer: PokemonTrainerState; garden: GardenState | null }> {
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

  return { trainer, garden };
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
    const progress = evaluateQuestMetricValue(q.metric, trainer, garden, nowMs);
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
 * @brief Lists all Community Events from D1 along with live quest progression, claim status, and wallet summary.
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

  // Disburse Pokémon rewards into pokemon_trainers D1 state
  const grantsPokemon = Boolean(
    targetReward.pokemonYen ||
      targetReward.towerTickets ||
      targetReward.pokemonBp ||
      targetReward.redBalls ||
      targetReward.ultraBalls ||
      targetReward.masterBalls ||
      (targetReward.pokemonItems && Object.keys(targetReward.pokemonItems).length > 0),
  );

  if (grantsPokemon) {
    const trainer = await loadOrCreatePokemonTrainer(
      db,
      player.ownerId,
      player.username,
      player.displayName,
    );
    const nextBagItems: Record<string, number> = { ...(trainer.bag.items ?? {}) };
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

    const updatedTrainer: PokemonTrainerState = {
      ...trainer,
      yen: (trainer.yen ?? 0) + (targetReward.pokemonYen ?? 0),
      battlePoints: (trainer.battlePoints ?? 0) + (targetReward.pokemonBp ?? 0),
      bag: {
        ...trainer.bag,
        redBall: (trainer.bag.redBall ?? 0) + (targetReward.redBalls ?? 0),
        masterBall: (trainer.bag.masterBall ?? 0) + (targetReward.masterBalls ?? 0),
        items: nextBagItems,
      },
    };
    await savePokemonTrainer(db, player.ownerId, player.username, player.displayName, updatedTrainer);
  }

  // Disburse Bistro/Garden VND rewards if present
  let nextGardenState: GardenState | undefined;
  if (targetReward.gardenVnd && targetReward.gardenVnd > 0) {
    const loadedGarden = await loadOrCreatePlayerGarden(
      db,
      player.ownerId,
      player.username,
      player.displayName,
      false,
      false,
    );
    const updatedGarden: GardenState = {
      ...loadedGarden.state,
      balanceVnd: (loadedGarden.state.balanceVnd ?? 0) + targetReward.gardenVnd,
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
