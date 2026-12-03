/**
 * @file shared/eventTypes.ts
 * @brief Shared TypeScript contracts for database-backed Community Events, Quests, Gift Claims, and Admin Management.
 */

/** @brief High-level event classification tag displayed on event cards. */
export type CommunityEventCategory = 'gift' | 'quest' | 'hybrid' | 'tournament';

/** @brief Visual accent banner tone matching DaisyUI semantic palette. */
export type CommunityEventBannerTone = 'primary' | 'warning' | 'success' | 'info' | 'secondary';

/** @brief Repeat cadence controlling how often an event's direct gift & quests reset (UTC+7). */
export type CommunityEventRepeatCycle = 'once' | 'daily' | 'weekly' | 'monthly';

/** @brief Live player progression metric evaluated against D1 Pokémon / Garden states. */
export type CommunityEventQuestMetric =
  | 'always_ready'
  | 'pokemon_starter_chosen'
  | 'pokemon_pve_wins'
  | 'pokemon_caught_total'
  | 'pokemon_dex_unique'
  | 'pokemon_tower_best'
  | 'pokemon_tower_clears'
  | 'pokemon_pvp_wins'
  | 'pokemon_boss_defeats'
  | 'pokemon_eggs_hatched'
  | 'pokemon_raids_joined'
  | 'pokemon_daily_pve_wins'
  | 'pokemon_daily_catches'
  | 'pokemon_daily_tower_clears'
  | 'pokemon_daily_dispatches'
  | 'pokemon_daily_egg_hatches'
  | 'pokemon_weekly_pve_wins'
  | 'pokemon_weekly_tower_pvp'
  | 'pokemon_weekly_boss_raid'
  | 'garden_balance_vnd'
  | 'garden_restaurant_served';

/** @brief Computable status derived from enabled flag and UTC timestamps. */
export type CommunityEventStatus = 'active' | 'upcoming' | 'ended' | 'disabled';

/**
 * @brief Multi-game reward bundle claimable from direct event gifts, individual quests, or completion bonuses.
 */
export interface CommunityEventReward {
  /** Pokémon Pokédollar (¥) reward. */
  pokemonYen?: number;
  /** Battle Tower entry tickets (`tower-ticket` item). */
  towerTickets?: number;
  /** Battle Points (`battlePoints`). */
  pokemonBp?: number;
  /** Classic Poké Balls added to `bag.redBall`. */
  redBalls?: number;
  /** Ultra Balls added to `bag.items['ultra-ball']`. */
  ultraBalls?: number;
  /** Master Balls added to `bag.masterBall`. */
  masterBalls?: number;
  /** Optional extra PokéMart / held items keyed by canonical slug. */
  pokemonItems?: Record<string, number>;
  /** Bistro / Garden VND currency added to `GardenState.balanceVnd`. */
  gardenVnd?: number;
}

/**
 * @brief Definition of one trackable quest inside an Event stored in `community_events.quests_json`.
 */
export interface CommunityEventQuestSpec {
  id: string;
  title: string;
  description?: string;
  metric: CommunityEventQuestMetric;
  target: number;
  reward: CommunityEventReward;
}

/**
 * @brief Hydrated quest status returned per viewer combining event spec with live progress & D1 claim state.
 */
export interface CommunityEventQuestView extends CommunityEventQuestSpec {
  progress: number;
  completed: boolean;
  claimed: boolean;
  canClaim: boolean;
}

/**
 * @brief Full hydrated Event item displayed inside the Events tab.
 */
export interface CommunityEventView {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: CommunityEventCategory;
  badgeText: string;
  bannerTone: CommunityEventBannerTone;
  repeatCycle: CommunityEventRepeatCycle;
  cycleKey: string;
  nextResetAt: string | null;
  enabled: boolean;
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  requireAuth: boolean;
  status: CommunityEventStatus;
  directReward: CommunityEventReward | null;
  directClaimed: boolean;
  canClaimDirect: boolean;
  quests: CommunityEventQuestView[];
  completionBonus: CommunityEventReward | null;
  bonusClaimed: boolean;
  canClaimBonus: boolean;
  totalClaims: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * @brief Payload returned by `GET /api/events` and `POST /api/events/claim`.
 */
export interface CommunityEventsOverviewResponse {
  events: CommunityEventView[];
  isAdmin: boolean;
  playerSummary: {
    ownerId: string;
    username: string;
    displayName: string;
    isAuthenticated: boolean;
    pokemonYen: number;
    towerTickets: number;
    pokemonBp: number;
    gardenVnd: number;
  };
  serverNowMs: number;
}

/**
 * @brief Admin create/upsert request submitted to `POST /api/events/admin/save`.
 */
export interface CommunityEventAdminSaveRequest {
  id?: string;
  slug?: string;
  title: string;
  subtitle?: string;
  description: string;
  category: CommunityEventCategory;
  badgeText?: string;
  bannerTone?: CommunityEventBannerTone;
  repeatCycle?: CommunityEventRepeatCycle;
  enabled?: boolean;
  sortOrder?: number;
  startsAt?: string | null;
  endsAt?: string | null;
  requireAuth?: boolean;
  directReward?: CommunityEventReward | null;
  quests?: CommunityEventQuestSpec[];
  completionBonus?: CommunityEventReward | null;
}

/**
 * @brief Claim request submitted to `POST /api/events/claim`.
 */
export interface CommunityEventClaimRequest {
  eventId: string;
  claimKey: 'direct' | 'bonus' | `quest:${string}`;
  guestId?: string;
}

/**
 * @brief Claim execution response from `POST /api/events/claim`.
 */
export interface CommunityEventClaimResponse {
  ok: boolean;
  message: string;
  reward: CommunityEventReward | null;
  overview: CommunityEventsOverviewResponse;
  error?: string;
}
