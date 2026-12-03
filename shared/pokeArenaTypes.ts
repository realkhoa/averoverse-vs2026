/**
 * @file shared/pokeArenaTypes.ts
 * @brief Shared TypeScript contracts for PokeArena free-pick Teambuilder, Fairness Rules, Draft, and Simultaneous Battles.
 */

import type {
  PokemonBattleMove,
  PokemonOwnedInstance,
  PokemonSideEffects,
  PokemonStatSpread,
  PokemonStatStages,
  PokemonTerrain,
  PokemonVolatileState,
  PokemonWeather,
} from './types';

/** @brief Competitive power bracket assigned automatically across all 1,025 Pokémon. */
export type PokeArenaTier = 'UBER' | 'OU' | 'UU' | 'NU' | 'LC';

/** @brief Official ruleset regulation preset or full 1,025-Pokémon sandbox mode. */
export type PokeArenaRegulationId = 'reg_m_d' | 'custom';

/** @brief Arena session mode (Real-time online room, Solo vs AI, or Local 2-Player sandbox). */
export type PokeArenaPlayMode = 'online' | 'ai' | 'local2p';

/** @brief Draft & pick-order fairness structure. */
export type PokeArenaDraftMode =
  | 'blind_preset'
  | 'snake_draft'
  | 'alternating_draft'
  | 'shared_random_pool';

/** @brief Policy choosing which seat bans/picks first in draft modes. */
export type PokeArenaFirstPickPolicy = 'coin_flip' | 'seat1_first' | 'seat2_first';

/** @brief Tier fairness mode comparing both teams. */
export type PokeArenaTierRuleMode =
  | 'same_tier'
  | 'slot_parity'
  | 'bst_budget'
  | 'asymmetric_tier'
  | 'free_open';

/** @brief Allowed species bracket for single-tier rules (`STANDARD` = non-Legendary/Mythical). */
export type PokeArenaSameTierFilter = PokeArenaTier | 'STANDARD';

/**
 * @brief Complete symmetric & asymmetric fairness configuration governing teambuilding, drafting, and battle.
 */
export interface PokeArenaRuleConfig {
  /** Official tournament regulation (`'reg_m_d'`) or full 1,025-Pokémon `'custom'` sandbox. */
  regulation: PokeArenaRegulationId;
  /** Number of Pokémon per team (`6` standard or `3` fast match). */
  teamSize: 3 | 6;
  /** Series length (`1` = single match, `3` = Best-of-3 with first-pick auto-swap). */
  bestOf: 1 | 3;
  /** Default flat battle level (`50` VGC/Standard or `100` Singles). */
  levelCap: 50 | 100;
  /** Tier balancing policy between both teams. */
  tierMode: PokeArenaTierRuleMode;
  /** Target bracket when `tierMode === 'same_tier'`. */
  sameTier: PokeArenaSameTierFilter;
  /** Exact per-tier slot count quota when `tierMode === 'slot_parity'` (must sum to `teamSize`). */
  tierSlots: Record<PokeArenaTier, number>;
  /** Maximum cumulative Base Stat Total per team when `tierMode === 'bst_budget'`. */
  bstBudget: number;
  /** Seat 1 allowed bracket when `tierMode === 'asymmetric_tier'`. */
  seat1Tier: PokeArenaSameTierFilter;
  /** Seat 2 allowed bracket when `tierMode === 'asymmetric_tier'`. */
  seat2Tier: PokeArenaSameTierFilter;
  /** Auto-boost level for the lower-tier side when `tierMode === 'asymmetric_tier'`. */
  autoLevelHandicap: boolean;
  /** Mono-Type restriction: `'none'`, specific type slug (e.g. `'fire'`), or `'any_single'`. */
  monoType: string;
  /** Draft and pick sequence algorithm. */
  draftMode: PokeArenaDraftMode;
  /** Determines which seat holds first ban/pick priority. */
  firstPickPolicy: PokeArenaFirstPickPolicy;
  /** Number of bans granted to each seat before picks begin (`0..3`). */
  bansPerSide: 0 | 1 | 2 | 3;
  /** Whether both players may pick identical Pokémon species during draft modes. */
  allowMirrorPicks: boolean;
  /** Number of balanced candidates generated for `shared_random_pool` draft. */
  sharedPoolSize: number;
  /** Turn/pick timer limit in seconds (`0` disables timer; Reg M-D = `45`). */
  turnTimerSec: 0 | 30 | 45 | 60;
  /** Team Preview timer limit in seconds (`0` uses turn timer; Reg M-D = `90`). */
  previewTimerSec: 0 | 45 | 60 | 90;
  /** Per-player match bank clock in seconds (`0` disables; Reg M-D = `420` / 7 min). */
  playerTimerSec: 0 | 300 | 420 | 600;
  /** Total match duration limit in seconds (`0` disables; Reg M-D = `1200` / 20 min). */
  totalTimerSec: 0 | 900 | 1200 | 1800;
  /** Disallows duplicate Pokédex species within the same team. */
  speciesClause: boolean;
  /** Disallows duplicate Held Items within the same team. */
  itemClause: boolean;
  /** Limits at most one opponent Pokémon put to Sleep cleanly per team. */
  sleepClause: boolean;
  /** Reveals movesets, items, abilities, and Tera Types in Team Preview & Battle. */
  openTeamSheet: boolean;
  /** Enables Mega Evolution during battle when holding a matching Mega Stone. */
  allowMega: boolean;
  /** Enables once-per-game Terastallization during battle. */
  allowTera: boolean;
}

/**
 * @brief Configurable competitive Pokémon build entry in a Teambuilder slot or saved Preset.
 */
export interface PokeArenaSlotConfig {
  uid: string;
  dexId: number;
  name: string;
  nickname?: string;
  types: string[];
  baseStats: PokemonStatSpread;
  bst: number;
  tier: PokeArenaTier;
  isFirstStage?: boolean;
  ability: string;
  nature: string;
  heldItem: string;
  teraType: string;
  ivs: PokemonStatSpread;
  evs: PokemonStatSpread;
  moves: PokemonBattleMove[];
  isShiny?: boolean;
}

/**
 * @brief Persisted user Team Preset saved in `localStorage` or shared via JSON.
 */
export interface PokeArenaTeamPreset {
  id: string;
  name: string;
  notes?: string;
  teamSize: 3 | 6;
  slots: PokeArenaSlotConfig[];
  updatedAtMs: number;
}

/**
 * @brief Single step inside the pre-game Draft sequence.
 */
export interface PokeArenaDraftStep {
  stepIndex: number;
  phase: 'ban' | 'pick';
  seat: 1 | 2;
}

/**
 * @brief Live Ban/Pick Draft state synchronized between both players and spectators.
 */
export interface PokeArenaDraftState {
  firstPickSeat: 1 | 2;
  coinFlipWinner: 1 | 2 | null;
  sequence: PokeArenaDraftStep[];
  stepCursor: number;
  bans: number[];
  banDetails: Array<{ seat: 1 | 2; dexId: number; name: string }>;
  seat1Picks: PokeArenaSlotConfig[];
  seat2Picks: PokeArenaSlotConfig[];
  seat1Ready: boolean;
  seat2Ready: boolean;
  sharedPoolSlots?: PokeArenaSlotConfig[];
}

/**
 * @brief Player command submitted for Team Preview or Simultaneous Battle Turn resolution.
 */
export type PokeArenaBattleAction =
  | { type: 'lead'; partyIndex: number }
  | { type: 'move'; moveIndex: number; useMega?: boolean; useTera?: boolean }
  | { type: 'switch'; partyIndex: number }
  | { type: 'forfeit' };

/**
 * @brief Per-side authoritative combat state for a single battle game.
 */
export interface PokeArenaFighterState {
  seat: 1 | 2;
  ownerId: string;
  displayName: string;
  effectiveLevel: number;
  party: PokemonOwnedInstance[];
  activeIndex: number;
  leadChosen: boolean;
  needsForcedSwitch: boolean;
  megaUsed: boolean;
  megaUid: string | null;
  battleBondUsed?: boolean;
  remainingPlayerTimeMs?: number;
  teraUsed: boolean;
  teraUid: string | null;
  teraType: string | null;
  stages: PokemonStatStages;
  side: PokemonSideEffects;
  volatile: PokemonVolatileState;
  protectedThisTurn: boolean;
  pendingAction: PokeArenaBattleAction | null;
}

/**
 * @brief Complete battle engine snapshot across `preview`, `battle`, and `finished` phases.
 */
export interface PokeArenaBattleState {
  phase: 'preview' | 'battle' | 'finished';
  turn: number;
  winnerSeat: 1 | 2 | null;
  startedAtMs?: number;
  turnStartedAtMs?: number;
  weather: PokemonWeather;
  weatherTurns: number;
  terrain: PokemonTerrain;
  terrainTurns: number;
  p1: PokeArenaFighterState;
  p2: PokeArenaFighterState;
  logs: string[];
}

/** @brief High-level lifecycle phase of a PokeArena room. */
export type PokeArenaRoomPhase = 'lobby' | 'draft' | 'battle' | 'match_over';

/**
 * @brief Connected trainer/spectator seat metadata in a live PokeArena room.
 */
export interface PokeArenaRoomParticipant {
  clientId: string;
  ownerId: string;
  displayName: string;
  role: 'seat1' | 'seat2' | 'spectator';
}

/**
 * @brief Seat reservation and readiness summary visible in the PokeArena room lobby.
 */
export interface PokeArenaSeatSummary {
  ownerId: string;
  displayName: string;
  teamCount: number;
  teamValid: boolean;
  teamErrors: string[];
  ready: boolean;
  wins: number;
}

/**
 * @brief Authoritative snapshot pushed by Worker DO to all connected room clients.
 */
export interface PokeArenaRoomSnapshot {
  roomId: string;
  phase: PokeArenaRoomPhase;
  gameNumber: number;
  firstPickSeat: 1 | 2;
  rules: PokeArenaRuleConfig;
  seat1: PokeArenaSeatSummary | null;
  seat2: PokeArenaSeatSummary | null;
  seat1Slots: PokeArenaSlotConfig[];
  seat2Slots: PokeArenaSlotConfig[];
  draft: PokeArenaDraftState | null;
  battle: PokeArenaBattleState | null;
  deadlineMs: number | null;
  serverNowMs: number;
  participants: PokeArenaRoomParticipant[];
  chatMessages: Array<{
    id: string;
    sender: string;
    text: string;
    timestamp: string;
  }>;
  lastEvent: string;
}

/**
 * @brief Inbound client WebSocket messages handled by `PokeArenaRoomHandler`.
 */
export type PokeArenaClientMessage =
  | { type: 'arena_join_seat'; seat: 1 | 2 | 'spectator' }
  | { type: 'arena_update_rules'; rules: PokeArenaRuleConfig }
  | { type: 'arena_submit_team'; slots: PokeArenaSlotConfig[] }
  | { type: 'arena_set_ready'; ready: boolean }
  | { type: 'arena_start'; sharedPoolSlots?: PokeArenaSlotConfig[] }
  | { type: 'arena_draft_ban'; dexId: number; name: string }
  | { type: 'arena_draft_pick'; slot: PokeArenaSlotConfig }
  | { type: 'arena_draft_update_slot'; index: number; slot: PokeArenaSlotConfig }
  | { type: 'arena_draft_ready'; ready: boolean }
  | { type: 'arena_battle_action'; action: PokeArenaBattleAction }
  | { type: 'arena_next_game'; sharedPoolSlots?: PokeArenaSlotConfig[] }
  | { type: 'arena_chat'; text: string }
  | { type: 'ping' };

/**
 * @brief Outbound WebSocket events pushed from `PokeArenaRoomHandler` to room participants.
 */
export type PokeArenaServerEvent =
  | {
      type: 'arena_room_sync';
      room: PokeArenaRoomSnapshot;
      clientRole: 'seat1' | 'seat2' | 'spectator';
      selfOwnerId: string;
    }
  | {
      type: 'arena_chat_msg';
      message: {
        id: string;
        sender: string;
        text: string;
        timestamp: string;
      };
    }
  | { type: 'arena_error'; error: string }
  | { type: 'arena_pong'; serverNowMs: number };
