/**
 * @file shared/bidaTypes.ts
 * @brief Shared TypeScript contracts for AveroVerse ASCII Billiards (8-Ball Pool & Carom Libre) and real-time Durable Object collaboration.
 */

/**
 * @brief Supported billiards rule variants.
 */
export type BidaGameMode = 'pool' | 'libre';

/**
 * @brief Supported collaboration session modes inside a Bida room.
 */
export type BidaCollabMode = 'solo' | 'coop' | 'pvp';

/**
 * @brief Logical classification of a billiard ball on the table.
 */
export type BidaBallGroup = 'cue' | 'cue2' | 'red' | 'solids' | 'stripes' | 'eight';

/**
 * @brief 2D coordinate vector on the normalized 200x100 table plane.
 */
export interface BidaPoint {
  /** Horizontal X coordinate in `[0, 200]`. */
  readonly x: number;
  /** Vertical Y coordinate in `[0, 100]`. */
  readonly y: number;
}

/**
 * @brief Snapshot of a single billiard ball's spatial position, velocity, and pocket status.
 */
export interface BidaBallState {
  /** Unique numeric ball identifier (`0` = primary white cue ball, `1..15` Pool, `16` = Libre yellow, `17` = Libre red). */
  readonly id: number;
  /** Single-character ASCII glyph rendered on the table (`W`, `Y`, `R`, `1..8`, `a..g`). */
  readonly asciiLabel: string;
  /** Semantic ball group determining legal targets and rules. */
  readonly group: BidaBallGroup;
  /** Current X coordinate in `[0, TABLE_W]`. */
  readonly x: number;
  /** Current Y coordinate in `[0, TABLE_H]`. */
  readonly y: number;
  /** Horizontal velocity component (table units/sec). */
  readonly vx: number;
  /** Vertical velocity component (table units/sec). */
  readonly vy: number;
  /** True once pocketed (Pool only; Libre never pockets balls). */
  readonly potted: boolean;
}

/**
 * @brief Position of a pocket funnel on an 8-Ball Pool table.
 */
export interface BidaPocket {
  /** Pocket center X coordinate. */
  readonly x: number;
  /** Pocket center Y coordinate. */
  readonly y: number;
  /** Capture radius in table units. */
  readonly radius: number;
  /** Human-readable pocket label (`TL`, `TM`, `TR`, `BL`, `BM`, `BR`). */
  readonly label: string;
}

/**
 * @brief Compact per-frame ball coordinates streamed in shot replays for synchronized client animation.
 */
export interface BidaBallFrameEntry {
  /** Ball identifier matching {@link BidaBallState.id}. */
  readonly id: number;
  /** Ball X coordinate at this frame timestamp. */
  readonly x: number;
  /** Ball Y coordinate at this frame timestamp. */
  readonly y: number;
  /** Whether the ball was potted by this frame timestamp. */
  readonly potted: boolean;
}

/**
 * @brief Input payload describing a shot triggered via `P1` (near cue ball), `P2`, cast direction `P2 -> P1`, and hold power `1..100`.
 */
export interface BidaShotInput {
  /** First marker placed near the active cue ball (clamped within `MAX_P1_RADIUS`). */
  readonly p1: BidaPoint;
  /** Second marker placed on the table; cast ray points from `p2` through `p1`. */
  readonly p2: BidaPoint;
  /** Hold-charged shot power clamped to integer `[1, 100]`. */
  readonly power: number;
  /** ID of the cue ball being struck (`0` for Pool or Libre Player 1, `16` for Libre Player 2). */
  readonly cueBallId: number;
}

/**
 * @brief Deterministic physics trace returned by simulating a single shot until rest.
 */
export interface BidaSimulationOutcome {
  /** Final settled ball states after friction stops all motion. */
  readonly finalBalls: BidaBallState[];
  /** Keyframe trajectory snapshots sampled for client animation playback. */
  readonly frames: BidaBallFrameEntry[][];
  /** ID of the first object ball struck by the active cue ball, or `null` if no contact occurred. */
  readonly firstCueHitBallId: number | null;
  /** Ordered distinct IDs of balls contacted directly by the active cue ball. */
  readonly cueHitBallIds: number[];
  /** Ordered IDs of balls potted during this shot (Pool only). */
  readonly pottedOrder: number[];
  /** Total number of rail bounces experienced by the active cue ball. */
  readonly railContacts: number;
  /** Total simulated shot duration in seconds. */
  readonly durationSec: number;
}

/**
 * @brief Assigned player group for an 8-Ball Pool match.
 */
export type PoolPlayerGroup = 'solids' | 'stripes' | null;

/**
 * @brief Live aiming & power-charge state broadcast over Collab WebSockets.
 */
export interface BidaAimDraft {
  /** Marker 1 near the active cue ball, or `null` if not placed yet. */
  readonly p1: BidaPoint | null;
  /** Marker 2 defining the cast tail (`P2 -> P1`), or `null` if not placed yet. */
  readonly p2: BidaPoint | null;
  /** Current hold-charge gauge value `[0, 100]`. */
  readonly power: number;
  /** True while a player is actively holding down the charge trigger. */
  readonly charging: boolean;
  /** Username or display label of the player updating this aim draft. */
  readonly actorLabel?: string;
}

/**
 * @brief Seated player slot inside a Bida room.
 */
export interface BidaSeatPlayer {
  /** Seat index (`1` or `2`). */
  readonly seat: 1 | 2;
  /** Connection or authenticated owner ID. */
  readonly ownerId: string;
  /** Short username handle. */
  readonly username: string;
  /** Display name rendered in room roster. */
  readonly displayName: string;
  /** True when signed in with an AveroVerse D1 account. */
  readonly isAuthenticated: boolean;
}

/**
 * @brief Connected spectator or room participant presence metadata.
 */
export interface BidaRoomParticipant {
  /** WebSocket client connection ID. */
  readonly clientId: string;
  /** Seat (`1` | `2`) or `'spectator'`/`'coop'` role label. */
  readonly role: 'seat1' | 'seat2' | 'coop' | 'spectator';
  /** Short username handle. */
  readonly username: string;
  /** Display name shown in the online list. */
  readonly displayName: string;
}

/**
 * @brief Authoritative match & table state shared across Solo local engine and Durable Object Collab rooms.
 */
export interface BidaMatchState {
  /** Selected billiards mode (`pool` = 8-Ball, `libre` = Carom/Phăng). */
  readonly mode: BidaGameMode;
  /** Collaboration session mode (`solo`, `coop`, or `pvp`). */
  readonly collabMode: BidaCollabMode;
  /** Active ball array rendered on the table. */
  readonly balls: BidaBallState[];
  /** Active seat index taking the current shot (`1` or `2`). */
  readonly activeSeat: 1 | 2;
  /** Active cue ball ID for the current turn (`0` = `W` White, `16` = `Y` Yellow). */
  readonly activeCueBallId: number;
  /** Seat 1 score (balls pocketed in Co-op/Pool or Carom points in Libre). */
  readonly seat1Score: number;
  /** Seat 2 score. */
  readonly seat2Score: number;
  /** Seat 1 current consecutive Carom streak (`Libre` mode). */
  readonly seat1Run: number;
  /** Seat 2 current consecutive Carom streak (`Libre` mode). */
  readonly seat2Run: number;
  /** Best consecutive Carom streak recorded in the match. */
  readonly highRun: number;
  /** Target winning score in Libre mode (default `15`). */
  readonly libreTargetScore: number;
  /** Assigned 8-Ball group for Seat 1 (`solids` | `stripes` | `null`). */
  readonly seat1PoolGroup: PoolPlayerGroup;
  /** Assigned 8-Ball group for Seat 2. */
  readonly seat2PoolGroup: PoolPlayerGroup;
  /** True after a Pool scratch/foul until the incoming player places the cue ball. */
  readonly needsCuePlacement: boolean;
  /** Total shots taken in the current rack/game. */
  readonly shotCount: number;
  /** Match lifecycle status. */
  readonly status: 'playing' | 'finished';
  /** Winning seat (`1` | `2`) or `0` for Co-op team victory, `null` while playing. */
  readonly winnerSeat: 0 | 1 | 2 | null;
  /** Summary of the last turn outcome. */
  readonly lastEvent: string;
  /** Chronological ASCII play-by-play log lines (most recent last). */
  readonly logs: string[];
}

/**
 * @brief Complete synchronized Collab room snapshot emitted by `BidaRoomDO`.
 */
export interface BidaRoomSnapshot {
  /** Normalized room slug (`3..24` uppercase/alphanumeric chars). */
  readonly roomId: string;
  /** Match gameplay and table state. */
  readonly match: BidaMatchState;
  /** Live shared aim markers and power gauge state. */
  readonly aimDraft: BidaAimDraft;
  /** Seat 1 player if occupied. */
  readonly seat1: BidaSeatPlayer | null;
  /** Seat 2 player if occupied. */
  readonly seat2: BidaSeatPlayer | null;
  /** Active connected participants (Co-op players & spectators). */
  readonly participants: BidaRoomParticipant[];
  /** Recent room chat/system messages. */
  readonly chatMessages: ReadonlyArray<{
    readonly id: string;
    readonly sender: string;
    readonly text: string;
    readonly timestamp: string;
  }>;
}

/**
 * @brief Client-to-server WebSocket frames sent to `BidaRoomDO`.
 */
export type BidaClientMessage =
  | { type: 'bida_aim_preview'; aim: BidaAimDraft }
  | { type: 'bida_place_cue'; x: number; y: number }
  | { type: 'bida_shoot'; shot: BidaShotInput }
  | { type: 'bida_join_seat'; seat: 1 | 2 | 'coop' | 'spectator' }
  | { type: 'bida_reset'; mode: BidaGameMode; collabMode: BidaCollabMode; libreTargetScore?: number }
  | { type: 'bida_chat'; text: string };

/**
 * @brief Server-to-client WebSocket events broadcast by `BidaRoomDO`.
 */
export type BidaServerEvent =
  | { type: 'bida_room_sync'; room: BidaRoomSnapshot; clientRole: BidaRoomParticipant['role'] }
  | { type: 'bida_aim_broadcast'; aim: BidaAimDraft }
  | {
      type: 'bida_shot_result';
      shot: BidaShotInput;
      frames: BidaBallFrameEntry[][];
      room: BidaRoomSnapshot;
    }
  | {
      type: 'bida_chat_msg';
      message: { id: string; sender: string; text: string; timestamp: string };
    }
  | { type: 'bida_error'; error: string };
