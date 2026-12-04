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

/** @brief Live player progression metric evaluated against D1 Pokémon, Garden/Bistro, Mutant Garden, and Stock states. */
export type CommunityEventQuestMetric =
  | 'always_ready'
  | 'pokemon_starter_chosen'
  | 'pokemon_pve_wins'
  | 'pokemon_caught_total'
  | 'pokemon_dex_unique'
  | 'pokemon_shiny_caught'
  | 'pokemon_tower_best'
  | 'pokemon_tower_clears'
  | 'pokemon_pvp_wins'
  | 'pokemon_pvp_elo'
  | 'pokemon_boss_defeats'
  | 'pokemon_eggs_hatched'
  | 'pokemon_raids_joined'
  | 'pokemon_raid_damage'
  | 'pokemon_party_max_level'
  | 'pokemon_daily_pve_wins'
  | 'pokemon_daily_catches'
  | 'pokemon_daily_tower_clears'
  | 'pokemon_daily_dispatches'
  | 'pokemon_daily_egg_hatches'
  | 'pokemon_daily_raids'
  | 'pokemon_weekly_pve_wins'
  | 'pokemon_weekly_tower_pvp'
  | 'pokemon_weekly_boss_raid'
  | 'garden_balance_vnd'
  | 'garden_cycle'
  | 'garden_unlocked_plots'
  | 'garden_restaurant_served'
  | 'garden_restaurant_level'
  | 'garden_restaurant_revenue'
  | 'garden_restaurant_dishes'
  | 'garden_restaurant_streak'
  | 'garden_flowers_harvested'
  | 'garden_honey_collected'
  | 'mutant_coins'
  | 'mutant_level'
  | 'mutant_planted'
  | 'mutant_harvested'
  | 'mutant_earned'
  | 'mutant_discovered_effects'
  | 'mutant_hybrids_count'
  | 'mutant_daily_harvested'
  | 'stock_cash_vnd'
  | 'stock_positions_count'
  | 'stock_orders_count';

/** @brief Permanent Pokémon passive charm identifier unlockable via BP Shop or Events. */
export type CommunityEventCharmKey = 'shiny-charm' | 'exp-charm' | 'amulet-crown';

/** @brief Direct Pokémon instance specification granted by an Event or Admin reward. */
export interface CommunityEventPokemonGrant {
  /** National Pokédex ID (`1..1025`). */
  dexId: number;
  /** Canonical lowercase species slug. */
  name: string;
  /** Element types (`['electric']`, `['psychic']`, ...). */
  types: string[];
  /** Base stats spread for level scaling. */
  baseStats?: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  /** Optional starting combat moves (up to 4). */
  moves?: Array<{
    name: string;
    type: string;
    category: 'physical' | 'special' | 'status';
    power: number | null;
    accuracy: number | null;
    pp: number;
    maxPp: number;
  }>;
  /** Initial level (`1..200`, default `5`). */
  level?: number;
  /** Whether the granted Pokémon is ★ Shiny. */
  isShiny?: boolean;
}

/** @brief Computable status derived from enabled flag and UTC timestamps. */
export type CommunityEventStatus = 'active' | 'upcoming' | 'ended' | 'disabled';

/**
 * @brief Multi-game reward bundle claimable from direct event gifts, quests, bonuses, or Admin direct grants.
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
  /** Great Balls added to `bag.greatBall`. */
  greatBalls?: number;
  /** Ultra Balls added to `bag.items['ultra-ball']`. */
  ultraBalls?: number;
  /** Master Balls added to `bag.masterBall`. */
  masterBalls?: number;
  /** Standard Potions added to `bag.potion`. */
  pokemonPotions?: number;
  /** Super Potions added to `bag.superPotion`. */
  pokemonSuperPotions?: number;
  /** Revives added to `bag.revive`. */
  pokemonRevives?: number;
  /** Extra PokéMart / held / BP items keyed by canonical slug (`bag.items`). */
  pokemonItems?: Record<string, number>;
  /** Pokémon Berries added to `bag.berries` keyed by slug. */
  pokemonBerries?: Record<string, number>;
  /** Permanent passive charms unlocked directly (`hasShinyCharm`, `hasExpCharm`, `hasAmuletCrown`). */
  pokemonUnlockCharms?: CommunityEventCharmKey[];
  /** Specific Pokémon granted directly into party/box and registered in Pokédex. */
  pokemonGrants?: CommunityEventPokemonGrant[];
  /** Bistro / Garden VND currency added to `GardenState.balanceVnd`. */
  gardenVnd?: number;
  /** Garden seed/fertilizer/attachment/material items added to `GardenState.inventory`. */
  gardenInventory?: Record<string, number>;
  /** @deprecated Legacy D1 reward field; automatically converted to +350,000đ/ticket into `gardenVnd`. */
  bistroGachaTickets?: number;
  /** Bistro XP boost added to `GardenState.restaurant.xp`. */
  bistroXp?: number;
  /** Flower Backyard seed packets added to `flowerBackyard.seedPackets`. */
  flowerSeeds?: Record<string, number>;
  /** Flower Backyard harvested bundles added to `flowerBackyard.flowerBundles`. */
  flowerBundles?: Record<string, number>;
  /** Mutant Garden coins added to `MutantGardenState.coins`. */
  mutantCoins?: number;
  /** Mutant Garden seeds/trees added to `MutantGardenState.bag.seeds`. */
  mutantSeeds?: Record<string, number>;
  /** Mutant Garden fertilizers/sprays added to `MutantGardenState.bag.supplies`. */
  mutantSupplies?: Record<string, number>;
  /** Mutant Garden rare hand tools added to `MutantGardenState.bag.tools`. */
  mutantTools?: Record<string, number>;
  /** Stock Market Paper Trading cash (VNĐ) added to `stock_portfolios.cash_vnd` (authenticated accounts). */
  stockCashVnd?: number;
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
    mutantCoins: number;
    stockCashVnd: number;
  };
  serverNowMs: number;
}

/** @brief Single catalog item option returned by `GET /api/events/catalog`. */
export interface EventCatalogItemOption {
  key: string;
  label: string;
  category: string;
}

/** @brief Grouped quest metric descriptor returned by `GET /api/events/catalog`. */
export interface EventCatalogMetricOption {
  key: CommunityEventQuestMetric;
  label: string;
  group: 'pokemon' | 'pokemon_recurring' | 'garden' | 'mutant' | 'stock';
}

/** @brief Complete live cross-game item, seed, charm, species, and metric registry (`GET /api/events/catalog`). */
export interface EventCatalogResponse {
  questMetrics: EventCatalogMetricOption[];
  pokemonItems: EventCatalogItemOption[];
  pokemonBerries: EventCatalogItemOption[];
  pokemonCharms: Array<{ key: CommunityEventCharmKey; label: string }>;
  pokemonStarterTemplates: CommunityEventPokemonGrant[];
  gardenItems: EventCatalogItemOption[];
  flowerSeeds: EventCatalogItemOption[];
  flowerBundles: EventCatalogItemOption[];
  mutantSeeds: EventCatalogItemOption[];
  mutantSupplies: EventCatalogItemOption[];
  mutantTools: EventCatalogItemOption[];
}

/** @brief Cross-game player inspection snapshot returned by `GET /api/events/admin/player`. */
export interface AdminPlayerInspectResponse {
  ok: boolean;
  player?: {
    ownerId: string;
    username: string;
    displayName: string;
    isAuthenticated: boolean;
    pokemon: {
      yen: number;
      battlePoints: number;
      towerTickets: number;
      battleTowerBest: number;
      pveWins: number;
      pvpWins: number;
      dexCount: number;
      partyCount: number;
      boxCount: number;
      hasShinyCharm: boolean;
      hasExpCharm: boolean;
      hasAmuletCrown: boolean;
    };
    garden: {
      balanceVnd: number;
      cycle: number;
      restaurantLevel: number;
      restaurantServed: number;
      staffCount: number;
      flowersHarvested: number;
    };
    mutant: {
      coins: number;
      farmingLevel: number;
      planted: number;
      harvested: number;
      discoveredEffects: number;
    };
    stock: {
      cashVnd: number;
      positionsCount: number;
      ordersCount: number;
    } | null;
  };
  error?: string;
}

/** @brief Admin direct reward grant request submitted to `POST /api/events/admin/grant`. */
export interface AdminDirectGrantRequest {
  target: string;
  reward: CommunityEventReward;
  note?: string;
}

/** @brief Admin direct reward grant response returned by `POST /api/events/admin/grant`. */
export interface AdminDirectGrantResponse {
  ok: boolean;
  message: string;
  reward: CommunityEventReward | null;
  player?: AdminPlayerInspectResponse['player'];
  error?: string;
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
