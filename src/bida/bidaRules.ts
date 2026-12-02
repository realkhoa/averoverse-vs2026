/**
 * @file src/bida/bidaRules.ts
 * @brief Official rule engines and initial rack builders for ASCII 8-Ball Pool and Carom Libre (Bida Phăng).
 * @details Pure functions operating on {@link BidaMatchState} so Client Solo mode and Worker Durable Objects evaluate shots identically.
 */

import type {
  BidaBallGroup,
  BidaBallState,
  BidaCollabMode,
  BidaGameMode,
  BidaMatchState,
  BidaShotInput,
  BidaSimulationOutcome,
  PoolPlayerGroup,
} from '../../shared/bidaTypes';
import {
  BALL_RADIUS,
  findNearestValidCuePlacement,
  simulateShotDeterministic,
} from './bidaPhysics';

const STRIPE_ASCII_LABELS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const;

/**
 * @brief Returns the canonical single-character ASCII label rendered for a ball ID.
 * @param id Ball identifier (`0` Cue White, `1..15` Pool, `16` Libre Yellow, `17` Libre Red).
 * @return Single ASCII character string.
 */
export function getBallAsciiLabel(id: number): string {
  if (id === 0) return 'W';
  if (id === 16) return 'Y';
  if (id === 17) return 'R';
  if (id >= 1 && id <= 8) return String(id);
  if (id >= 9 && id <= 15) return STRIPE_ASCII_LABELS[id - 9] ?? 's';
  return 'o';
}

/**
 * @brief Determines the semantic {@link BidaBallGroup} for a Pool ball ID.
 * @param id Numeric ball ID (`0..15`).
 * @return Group classification.
 */
export function getPoolBallGroup(id: number): BidaBallGroup {
  if (id === 0) return 'cue';
  if (id === 8) return 'eight';
  if (id >= 1 && id <= 7) return 'solids';
  return 'stripes';
}

/**
 * @brief Builds a standard 16-ball 8-Ball Pool rack with apex ball `1`, center `8`, and opposite solid/stripe rear corners.
 * @return Ordered array of 16 {@link BidaBallState} objects.
 */
export function createInitialPoolBalls(): BidaBallState[] {
  const balls: BidaBallState[] = [
    {
      id: 0,
      asciiLabel: 'W',
      group: 'cue',
      x: 50,
      y: 50,
      vx: 0,
      vy: 0,
      potted: false,
    },
  ];

  // Standard 5-row triangle: row 2 center is 8, back corners are solid (7) and stripe (15)
  const rackIds: number[][] = [
    [1],
    [9, 2],
    [3, 8, 10],
    [11, 4, 12, 5],
    [6, 13, 14, 7, 15],
  ];

  const apexX = 142;
  const centerY = 50;
  const rowStepX = BALL_RADIUS * 2 * 0.88;
  const colStepY = BALL_RADIUS * 2 + 0.16;

  for (let rowIdx = 0; rowIdx < rackIds.length; rowIdx += 1) {
    const row = rackIds[rowIdx]!;
    const x = apexX + rowIdx * rowStepX;
    const startY = centerY - ((row.length - 1) * colStepY) / 2;
    for (let i = 0; i < row.length; i += 1) {
      const id = row[i]!;
      balls.push({
        id,
        asciiLabel: getBallAsciiLabel(id),
        group: getPoolBallGroup(id),
        x: Number(x.toFixed(2)),
        y: Number((startY + i * colStepY).toFixed(2)),
        vx: 0,
        vy: 0,
        potted: false,
      });
    }
  }

  return balls;
}

/**
 * @brief Builds the classic 3-ball Carom Libre (Bida Phăng) opening layout (`W`, `Y`, `R`).
 * @return Array of 3 {@link BidaBallState} objects.
 */
export function createInitialLibreBalls(): BidaBallState[] {
  return [
    {
      id: 0,
      asciiLabel: 'W',
      group: 'cue',
      x: 50,
      y: 34,
      vx: 0,
      vy: 0,
      potted: false,
    },
    {
      id: 16,
      asciiLabel: 'Y',
      group: 'cue2',
      x: 50,
      y: 66,
      vx: 0,
      vy: 0,
      potted: false,
    },
    {
      id: 17,
      asciiLabel: 'R',
      group: 'red',
      x: 150,
      y: 50,
      vx: 0,
      vy: 0,
      potted: false,
    },
  ];
}

/**
 * @brief Initializes a complete match state for either 8-Ball Pool or Carom Libre.
 * @param mode Billiards ruleset (`pool` or `libre`).
 * @param collabMode Session mode (`solo`, `coop`, or `pvp`).
 * @param libreTargetScore Winning target score for Libre (default `15`).
 * @return Ready-to-play {@link BidaMatchState}.
 */
export function createInitialBidaMatch(
  mode: BidaGameMode,
  collabMode: BidaCollabMode = 'solo',
  libreTargetScore = 15,
): BidaMatchState {
  const safeTarget = Math.max(3, Math.min(100, Math.round(libreTargetScore)));
  const openingLabel =
    mode === 'pool'
      ? '8-Ball Pool rack ready. Seat 1 breaks with White (W).'
      : `Carom Libre ready (Target ${safeTarget} pts). Seat 1 aims with White (W).`;

  return {
    mode,
    collabMode,
    balls: mode === 'pool' ? createInitialPoolBalls() : createInitialLibreBalls(),
    activeSeat: 1,
    activeCueBallId: 0,
    seat1Score: 0,
    seat2Score: 0,
    seat1Run: 0,
    seat2Run: 0,
    highRun: 0,
    libreTargetScore: safeTarget,
    seat1PoolGroup: null,
    seat2PoolGroup: null,
    needsCuePlacement: false,
    shotCount: 0,
    status: 'playing',
    winnerSeat: null,
    lastEvent: openingLabel,
    logs: [openingLabel],
  };
}

/**
 * @brief Repositions the active cue ball when Ball-in-Hand placement is active after a Pool foul.
 * @param match Current match state.
 * @param x Desired placement X coordinate.
 * @param y Desired placement Y coordinate.
 * @return Updated match state with relocated cue ball and cleared `needsCuePlacement`.
 */
export function applyPlaceCueBall(match: BidaMatchState, x: number, y: number): BidaMatchState {
  if (match.mode !== 'pool' || match.status !== 'playing') {
    return match;
  }
  const safe = findNearestValidCuePlacement({ x, y }, match.balls, 0);
  const nextBalls = match.balls.map((b) =>
    b.id === 0 ? { ...b, x: safe.x, y: safe.y, vx: 0, vy: 0, potted: false } : b,
  );
  const msg = `Seat ${match.activeSeat} placed White (W) at (${safe.x.toFixed(1)}, ${safe.y.toFixed(1)}).`;
  return {
    ...match,
    balls: nextBalls,
    needsCuePlacement: false,
    lastEvent: msg,
    logs: [...match.logs.slice(-29), msg],
  };
}

/**
 * @brief Applies an 8-Ball Pool ruleset evaluation onto a settled simulation outcome.
 * @param match Pre-shot match state.
 * @param outcome Physics simulation result.
 * @param shot Shot parameters including power.
 * @return Next authoritative {@link BidaMatchState}.
 */
function evaluatePoolShot(
  match: BidaMatchState,
  outcome: BidaSimulationOutcome,
  shot: BidaShotInput,
): BidaMatchState {
  const shooter = match.activeSeat;
  const otherSeat: 1 | 2 = shooter === 1 ? 2 : 1;
  const myGroup: PoolPlayerGroup = shooter === 1 ? match.seat1PoolGroup : match.seat2PoolGroup;

  const remainingOwnBefore = myGroup
    ? match.balls.filter((b) => !b.potted && b.group === myGroup).length
    : 7;

  const cueScratch = outcome.pottedOrder.includes(0);
  const eightPotted = outcome.pottedOrder.includes(8);
  const firstHitBall =
    outcome.firstCueHitBallId !== null
      ? match.balls.find((b) => b.id === outcome.firstCueHitBallId) ?? null
      : null;

  let foulReason: string | null = null;
  if (cueScratch) {
    foulReason = 'Scratch (cue ball pocketed)';
  } else if (!firstHitBall) {
    foulReason = 'No object ball contacted';
  } else if (myGroup !== null) {
    if (remainingOwnBefore > 0 && firstHitBall.group !== myGroup) {
      foulReason = `Hit ${firstHitBall.group} (#${firstHitBall.id}) before ${myGroup}`;
    } else if (remainingOwnBefore === 0 && firstHitBall.id !== 8) {
      foulReason = `Must contact 8-ball before #${firstHitBall.id}`;
    }
  } else if (firstHitBall.id === 8 && match.shotCount > 0) {
    foulReason = 'Contacted 8-ball on an open table';
  }

  let nextSeat1Group = match.seat1PoolGroup;
  let nextSeat2Group = match.seat2PoolGroup;
  const isFoul = foulReason !== null;

  if (!isFoul && myGroup === null) {
    const firstValidObjId = outcome.pottedOrder.find((id) => id !== 0 && id !== 8);
    if (firstValidObjId !== undefined) {
      const assigned = getPoolBallGroup(firstValidObjId) as 'solids' | 'stripes';
      if (match.collabMode === 'pvp') {
        if (shooter === 1) {
          nextSeat1Group = assigned;
          nextSeat2Group = assigned === 'solids' ? 'stripes' : 'solids';
        } else {
          nextSeat2Group = assigned;
          nextSeat1Group = assigned === 'solids' ? 'stripes' : 'solids';
        }
      } else {
        // In Solo/Co-op, keep open-table or assign solids/stripes cleanly only to track target clear
        nextSeat1Group = null;
        nextSeat2Group = null;
      }
    }
  }

  const effectiveGroupAfter: PoolPlayerGroup =
    shooter === 1 ? nextSeat1Group : nextSeat2Group;

  // Count potted object balls (excluding cue & 8-ball)
  const pottedObjectIds = outcome.pottedOrder.filter((id) => id !== 0 && id !== 8);
  const solidsPotted = pottedObjectIds.filter((id) => id >= 1 && id <= 7).length;
  const stripesPotted = pottedObjectIds.filter((id) => id >= 9 && id <= 15).length;

  let nextSeat1Score = match.seat1Score;
  let nextSeat2Score = match.seat2Score;
  if (match.collabMode === 'pvp') {
    nextSeat1Score += nextSeat1Group === 'stripes' ? stripesPotted : solidsPotted;
    nextSeat2Score += nextSeat2Group === 'solids' ? solidsPotted : stripesPotted;
  } else {
    nextSeat1Score += pottedObjectIds.length;
  }

  // Restore cue ball if scratched so it never disappears permanently
  let nextBalls = outcome.finalBalls;
  if (cueScratch) {
    const respawn = findNearestValidCuePlacement({ x: 50, y: 50 }, nextBalls, 0);
    nextBalls = nextBalls.map((b) =>
      b.id === 0 ? { ...b, x: respawn.x, y: respawn.y, vx: 0, vy: 0, potted: false } : b,
    );
  }

  const nextShotCount = match.shotCount + 1;

  // Resolve 8-ball end condition
  if (eightPotted) {
    const remainingTotalNonEight = match.balls.filter(
      (b) => !b.potted && b.id !== 0 && b.id !== 8,
    ).length;
    const clearedTarget =
      match.collabMode === 'pvp'
        ? myGroup !== null && remainingOwnBefore === 0
        : remainingTotalNonEight === 0;
    const legalWin = !isFoul && clearedTarget;

    let winnerSeat: 0 | 1 | 2 | null = null;
    let summary: string;
    if (legalWin) {
      winnerSeat = match.collabMode === 'pvp' ? shooter : 0;
      summary =
        match.collabMode === 'pvp'
          ? `WIN: Seat ${shooter} sank the 8-ball legally (Pwr ${shot.power})!`
          : `RACK CLEARED! Team sank the 8-ball cleanly in ${nextShotCount} shots!`;
    } else {
      winnerSeat = match.collabMode === 'pvp' ? otherSeat : null;
      const reasonText = foulReason ? foulReason : '8-ball pocketed too early';
      summary =
        match.collabMode === 'pvp'
          ? `LOSS: Seat ${shooter} pocketed 8-ball illegally (${reasonText}). Seat ${otherSeat} wins!`
          : `GAME OVER: 8-ball pocketed illegally (${reasonText}).`;
    }

    return {
      ...match,
      balls: nextBalls,
      seat1Score: nextSeat1Score,
      seat2Score: nextSeat2Score,
      seat1PoolGroup: nextSeat1Group,
      seat2PoolGroup: nextSeat2Group,
      needsCuePlacement: false,
      shotCount: nextShotCount,
      status: 'finished',
      winnerSeat,
      lastEvent: summary,
      logs: [...match.logs.slice(-29), summary],
    };
  }

  // Decide turn continuation
  const pottedOwnTarget = pottedObjectIds.some((id) => {
    const grp = getPoolBallGroup(id);
    return effectiveGroupAfter === null || grp === effectiveGroupAfter;
  });
  const keepTurn = !isFoul && pottedOwnTarget;
  const nextActiveSeat: 1 | 2 =
    match.collabMode === 'solo'
      ? 1
      : keepTurn
        ? shooter
        : otherSeat;

  const pottedLabels = pottedObjectIds.map(getBallAsciiLabel).join(',');
  let summary: string;
  if (isFoul) {
    summary = `FOUL (${foulReason}) by Seat ${shooter} @ Pwr ${shot.power} -> Ball-in-Hand for Seat ${nextActiveSeat}.`;
  } else if (pottedObjectIds.length > 0) {
    summary = `Seat ${shooter} @ Pwr ${shot.power} potted [${pottedLabels}]${keepTurn ? ' -> continues' : ` -> Seat ${nextActiveSeat}'s turn`}.`;
  } else {
    summary = `Seat ${shooter} @ Pwr ${shot.power} (hit #${firstHitBall?.asciiLabel ?? '-'}, rails:${outcome.railContacts})${match.collabMode === 'solo' ? '.' : ` -> Seat ${nextActiveSeat}'s turn.`}`;
  }

  return {
    ...match,
    balls: nextBalls,
    activeSeat: nextActiveSeat,
    activeCueBallId: 0,
    seat1Score: nextSeat1Score,
    seat2Score: nextSeat2Score,
    seat1PoolGroup: nextSeat1Group,
    seat2PoolGroup: nextSeat2Group,
    needsCuePlacement: isFoul,
    shotCount: nextShotCount,
    lastEvent: summary,
    logs: [...match.logs.slice(-29), summary],
  };
}

/**
 * @brief Applies Carom Libre (Bida Phăng) scoring rules onto a settled simulation outcome.
 * @param match Pre-shot match state.
 * @param outcome Physics simulation result.
 * @param shot Shot parameters including power and cue ball ID.
 * @return Next authoritative {@link BidaMatchState}.
 */
function evaluateLibreShot(
  match: BidaMatchState,
  outcome: BidaSimulationOutcome,
  shot: BidaShotInput,
): BidaMatchState {
  const shooter = match.activeSeat;
  const otherSeat: 1 | 2 = shooter === 1 ? 2 : 1;
  const scoredCarom = outcome.cueHitBallIds.length >= 2;
  const nextShotCount = match.shotCount + 1;

  let nextS1 = match.seat1Score;
  let nextS2 = match.seat2Score;
  let nextRun1 = match.seat1Run;
  let nextRun2 = match.seat2Run;

  if (scoredCarom) {
    if (shooter === 1 || match.collabMode !== 'pvp') {
      nextS1 += 1;
      nextRun1 += 1;
    } else {
      nextS2 += 1;
      nextRun2 += 1;
    }
  } else {
    if (shooter === 1 || match.collabMode !== 'pvp') {
      nextRun1 = 0;
    } else {
      nextRun2 = 0;
    }
  }

  const nextHighRun = Math.max(match.highRun, nextRun1, nextRun2);
  const currentScore = shooter === 1 || match.collabMode !== 'pvp' ? nextS1 : nextS2;
  const won = scoredCarom && currentScore >= match.libreTargetScore;

  const nextActiveSeat: 1 | 2 =
    match.collabMode === 'solo'
      ? 1
      : scoredCarom
        ? shooter
        : otherSeat;
  const nextCueBallId =
    match.collabMode === 'pvp'
      ? nextActiveSeat === 1
        ? 0
        : 16
      : 0;

  const hitLabels = outcome.cueHitBallIds.map(getBallAsciiLabel).join('+');
  const summary = won
    ? `CAROM WIN! ${match.collabMode === 'pvp' ? `Seat ${shooter}` : 'Team'} reached ${currentScore}/${match.libreTargetScore} pts (High Run ${nextHighRun})!`
    : scoredCarom
      ? `CAROM +1! [${hitLabels}] (rails:${outcome.railContacts}, Pwr ${shot.power}) | Run: ${shooter === 1 || match.collabMode !== 'pvp' ? nextRun1 : nextRun2}`
      : `Miss [${hitLabels || 'none'}] (rails:${outcome.railContacts}, Pwr ${shot.power})${match.collabMode === 'solo' ? '.' : ` -> Seat ${nextActiveSeat}'s turn.`}`;

  return {
    ...match,
    balls: outcome.finalBalls,
    activeSeat: nextActiveSeat,
    activeCueBallId: nextCueBallId,
    seat1Score: nextS1,
    seat2Score: nextS2,
    seat1Run: nextRun1,
    seat2Run: nextRun2,
    highRun: nextHighRun,
    needsCuePlacement: false,
    shotCount: nextShotCount,
    status: won ? 'finished' : 'playing',
    winnerSeat: won ? (match.collabMode === 'pvp' ? shooter : 0) : null,
    lastEvent: summary,
    logs: [...match.logs.slice(-29), summary],
  };
}

/**
 * @brief Executes a shot deterministically on a {@link BidaMatchState} and returns the simulation trace + updated rules state.
 * @param match Current match state.
 * @param shot Shot anchors (`p1` near ball, `p2` tail) defining cast direction `P2 -> P1` and power `1..100`.
 * @return Object containing `{ outcome, nextMatch }`.
 * @throws Error if match already finished or cue ball requires placement first.
 */
export function applyShotToMatch(
  match: BidaMatchState,
  shot: BidaShotInput,
): { outcome: BidaSimulationOutcome; nextMatch: BidaMatchState } {
  if (match.status !== 'playing') {
    throw new Error('Match has already ended. Reset table to play again.');
  }
  if (match.needsCuePlacement) {
    throw new Error('Place the cue ball on the table (Ball-in-Hand) before aiming.');
  }

  const normalizedShot: BidaShotInput = {
    ...shot,
    cueBallId: match.activeCueBallId,
    power: Math.max(1, Math.min(100, Math.round(shot.power))),
  };
  const outcome = simulateShotDeterministic(match.balls, match.mode, normalizedShot);
  const nextMatch =
    match.mode === 'pool'
      ? evaluatePoolShot(match, outcome, normalizedShot)
      : evaluateLibreShot(match, outcome, normalizedShot);

  return { outcome, nextMatch };
}
