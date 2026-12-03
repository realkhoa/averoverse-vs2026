/**
 * @file src/bida/bidaPhysics.ts
 * @brief Deterministic fixed-timestep 2D billiards physics kernel for 8-Ball Pool and Carom Libre.
 * @details Grounded in fixed-dt sub-stepping (`dt = 1/120s`, adaptive substeps up to 4x) and
 *          elastic linear collision impulses (`j = -(1 + e) * (v_rel . n) / 2`) with positional
 *          overlap resolution so fast power-100 break shots never tunnel through balls or cushions.
 *          Also implements the AveroVerse signature P1-near-ball / P2-to-P1 cast vector mechanic.
 */

import type {
  BidaBallFrameEntry,
  BidaBallState,
  BidaGameMode,
  BidaPocket,
  BidaPoint,
  BidaShotInput,
  BidaSimulationOutcome,
} from '../../shared/bidaTypes';

/** @brief Normalized table width in physics units (2:1 regulation ratio). */
export const TABLE_W = 200;

/** @brief Normalized table height in physics units. */
export const TABLE_H = 100;

/** @brief Radius of every billiard ball in physics units. */
export const BALL_RADIUS = 3.2;

/** @brief Maximum allowed radial distance for Marker 1 (`P1`) around the active cue ball. */
export const MAX_P1_RADIUS = BALL_RADIUS * 5;

/** @brief Minimum separation required between Marker 1 (`P1`) and the active cue ball center. */
export const MIN_P1_RADIUS = 0.25;

/** @brief Minimum separation between Marker 2 (`P2`) and Marker 1 (`P1`) for a valid cast ray. */
export const MIN_P1_P2_SPAN = 0.5;

/** @brief Elastic restitution coefficient between two colliding billiard balls. */
export const BALL_RESTITUTION = 0.95;

/** @brief Elastic restitution coefficient when a ball rebounds off a table cushion. */
export const RAIL_RESTITUTION = 0.85;

/** @brief Constant sliding/rolling table cloth friction deceleration (units/s^2). */
export const CLOTH_DECEL = 42;

/** @brief Linear damping factor representing gentle cloth drag per second so fast breaks settle crisply. */
export const CLOTH_LINEAR_DRAG = 0.08;

/** @brief Velocity threshold below which rolling balls settle completely to rest. */
export const STOP_SPEED_EPS = 1.6;

/** @brief Minimum cue strike speed at power `1` (units/s). */
export const MIN_SHOT_SPEED = 38;

/** @brief Maximum cue strike speed at power `100` (units/s). */
export const MAX_SHOT_SPEED = 275;

/** @brief Primary fixed integration step duration in seconds (`120 Hz`). */
export const FIXED_DT = 1 / 120;

/** @brief Maximum simulated wall-clock duration guard (seconds) per shot. */
export const MAX_SHOT_DURATION_SEC = 10;

/** @brief Duration (milliseconds) represented by each captured playback keyframe (`frameStride = 4` at `120 Hz`). */
export const BIDA_KEYFRAME_MS = (4 / 120) * 1000;

/** @brief Six regulation funnel pockets positioned slightly inside the cloth corners & mid-rails. */
export const POOL_POCKETS: readonly BidaPocket[] = [
  { x: 3.0, y: 3.0, radius: 6.0, label: 'TL' },
  { x: 100.0, y: 2.2, radius: 5.8, label: 'TM' },
  { x: 197.0, y: 3.0, radius: 6.0, label: 'TR' },
  { x: 3.0, y: 97.0, radius: 6.0, label: 'BL' },
  { x: 100.0, y: 97.8, radius: 5.8, label: 'BM' },
  { x: 197.0, y: 97.0, radius: 6.0, label: 'BR' },
];

/**
 * @brief Clamps an arbitrary table coordinate safely within playable rail bounds.
 * @param point Unclamped candidate coordinate.
 * @param margin Optional inset from the outer cushion boundary (default `0`).
 * @return Clamped 2D point inside `[margin, TABLE_W - margin] x [margin, TABLE_H - margin]`.
 */
export function clampTablePoint(point: BidaPoint, margin = 0): BidaPoint {
  return {
    x: Math.max(margin, Math.min(TABLE_W - margin, point.x)),
    y: Math.max(margin, Math.min(TABLE_H - margin, point.y)),
  };
}

/**
 * @brief Constrains Marker 1 (`P1`) so it always stays close to the active cue ball center.
 * @details Preserves exact pointer angles around the cue ball while enforcing
 *          `MIN_P1_RADIUS <= dist(p1, cue) <= MAX_P1_RADIUS`, allowing rail-adjacent anchors outside cushions.
 * @param candidate Raw click or pointer coordinate (inside or outside the table).
 * @param cueBall Active cue ball state (or center coordinate).
 * @return Constrained `P1` coordinate inside the near-ball ring.
 */
export function clampPointNearCueBall(
  candidate: BidaPoint,
  cueBall: Pick<BidaPoint, 'x' | 'y'>,
): BidaPoint {
  const rawX = Number.isFinite(candidate.x) ? candidate.x : cueBall.x;
  const rawY = Number.isFinite(candidate.y) ? candidate.y : cueBall.y;
  const dx = rawX - cueBall.x;
  const dy = rawY - cueBall.y;
  const dist = Math.hypot(dx, dy);

  if (dist < MIN_P1_RADIUS) {
    return { x: Number((cueBall.x + BALL_RADIUS).toFixed(2)), y: Number(cueBall.y.toFixed(2)) };
  }
  if (dist <= MAX_P1_RADIUS) {
    return { x: Number(rawX.toFixed(2)), y: Number(rawY.toFixed(2)) };
  }
  const scale = MAX_P1_RADIUS / dist;
  return {
    x: Number((cueBall.x + dx * scale).toFixed(2)),
    y: Number((cueBall.y + dy * scale).toFixed(2)),
  };
}

/**
 * @brief Computes the unit direction vector cast FROM Marker 2 (`P2`) TOWARD Marker 1 (`P1`).
 * @param p1 First anchor point placed near the cue ball.
 * @param p2 Second anchor point acting as the cue tail / cast origin.
 * @return Normalized `{ x, y }` direction vector pointing `P2 -> P1`, or `null` if points coincide.
 */
export function computeCastVector(p1: BidaPoint, p2: BidaPoint): BidaPoint | null {
  const dx = p1.x - p2.x;
  const dy = p1.y - p2.y;
  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist) || dist < MIN_P1_P2_SPAN) {
    return null;
  }
  return {
    x: dx / dist,
    y: dy / dist,
  };
}

/**
 * @brief Converts integer hold power `[1, 100]` to initial cue ball launch speed using a progressive curve.
 * @details A `1.15` power curve preserves crisp short-range touch for low power (`1..30`) while
 *          giving smooth mid-range table coverage and high-velocity break energy at `85..100`.
 * @param power Hold-charged power percentage in `[1, 100]`.
 * @return Initial linear speed in table units/second.
 */
export function computeCueSpeed(power: number): number {
  const clampedPower = Math.max(1, Math.min(100, Math.round(power)));
  const ratio = (clampedPower - 1) / 99;
  const curved = Math.pow(ratio, 1.15);
  return MIN_SHOT_SPEED + curved * (MAX_SHOT_SPEED - MIN_SHOT_SPEED);
}

/**
 * @brief Checks whether a candidate ball placement is free of cushions and overlapping balls.
 * @param x Proposed cue ball X coordinate.
 * @param y Proposed cue ball Y coordinate.
 * @param balls Existing balls on the table.
 * @param ignoreBallId ID of the cue ball being repositioned (ignored in overlap test).
 * @return True if placement is legal on the cloth.
 */
export function isValidCuePlacement(
  x: number,
  y: number,
  balls: readonly BidaBallState[],
  ignoreBallId: number,
): boolean {
  if (x < BALL_RADIUS || x > TABLE_W - BALL_RADIUS || y < BALL_RADIUS || y > TABLE_H - BALL_RADIUS) {
    return false;
  }
  const minCenterDist = BALL_RADIUS * 2 + 0.15;
  for (const ball of balls) {
    if (ball.potted || ball.id === ignoreBallId) continue;
    if (Math.hypot(ball.x - x, ball.y - y) < minCenterDist) {
      return false;
    }
  }
  return true;
}

/**
 * @brief Clamps and nudges a clicked placement coordinate so Ball-in-Hand placement never overlaps another ball.
 * @param candidate Desired placement coordinate.
 * @param balls Current balls on the table.
 * @param cueBallId Cue ball ID being placed (`0`).
 * @return Nearest valid placement coordinate on the table.
 */
export function findNearestValidCuePlacement(
  candidate: BidaPoint,
  balls: readonly BidaBallState[],
  cueBallId: number,
): BidaPoint {
  const base = clampTablePoint(candidate, BALL_RADIUS + 0.2);
  if (isValidCuePlacement(base.x, base.y, balls, cueBallId)) {
    return base;
  }
  for (let r = BALL_RADIUS; r <= 60; r += 2) {
    for (let deg = 0; deg < 360; deg += 30) {
      const rad = (deg * Math.PI) / 180;
      const test = clampTablePoint(
        { x: base.x + Math.cos(rad) * r, y: base.y + Math.sin(rad) * r },
        BALL_RADIUS + 0.2,
      );
      if (isValidCuePlacement(test.x, test.y, balls, cueBallId)) {
        return test;
      }
    }
  }
  return { x: 50, y: 50 };
}

interface MutableSimBall {
  id: number;
  asciiLabel: string;
  group: BidaBallState['group'];
  x: number;
  y: number;
  vx: number;
  vy: number;
  potted: boolean;
}

/**
 * @brief Runs a deterministic fixed-timestep 2D billiards simulation for a single shot until all balls rest.
 * @param initialBalls Starting ball snapshot array.
 * @param mode Table rule variant (`pool` checks 6 pockets; `libre` bounces purely off 4 cushions).
 * @param shot Shot anchors (`p1` near ball, `p2` tail) defining cast direction `P2 -> P1` and power `1..100`.
 * @return Full physics trace with final settled positions, sampled keyframes, contact order, and pocket order.
 * @throws Error when the cue ball is missing/potted or `P1` and `P2` are too close to form a valid cast direction.
 */
export function simulateShotDeterministic(
  initialBalls: readonly BidaBallState[],
  mode: BidaGameMode,
  shot: BidaShotInput,
): BidaSimulationOutcome {
  const dir = computeCastVector(shot.p1, shot.p2);
  if (!dir) {
    throw new Error('Invalid cast vector: P1 and P2 must be separated.');
  }

  const balls: MutableSimBall[] = initialBalls.map((b) => ({
    id: b.id,
    asciiLabel: b.asciiLabel,
    group: b.group,
    x: b.x,
    y: b.y,
    vx: 0,
    vy: 0,
    potted: b.potted,
  }));

  const cue = balls.find((b) => b.id === shot.cueBallId && !b.potted);
  if (!cue) {
    throw new Error(`Active cue ball #${shot.cueBallId} is unavailable on the table.`);
  }

  const speed = computeCueSpeed(shot.power);
  cue.vx = dir.x * speed;
  cue.vy = dir.y * speed;

  let firstCueHitBallId: number | null = null;
  const cueHitBallIds: number[] = [];
  const pottedOrder: number[] = [];
  let railContacts = 0;

  const frames: BidaBallFrameEntry[][] = [
    balls.map((b) => ({ id: b.id, x: b.x, y: b.y, potted: b.potted })),
  ];

  const maxSteps = Math.ceil(MAX_SHOT_DURATION_SEC / FIXED_DT);
  const frameStride = 4; // 120Hz / 4 = 30Hz keyframe capture

  let step = 0;
  for (; step < maxSteps; step += 1) {
    let maxSpeed = 0;
    for (const b of balls) {
      if (b.potted) continue;
      const s = Math.hypot(b.vx, b.vy);
      if (s > maxSpeed) maxSpeed = s;
    }

    if (maxSpeed === 0) break;

    const maxTravel = maxSpeed * FIXED_DT;
    const substeps = Math.min(6, Math.max(1, Math.ceil(maxTravel / (BALL_RADIUS * 0.35))));
    const subDt = FIXED_DT / substeps;

    for (let sub = 0; sub < substeps; sub += 1) {
      // 1. Advance positions & check Pool pocket captures before rail bounce
      for (const b of balls) {
        if (b.potted) continue;
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;

        if (mode === 'pool') {
          let sank = false;
          for (const pocket of POOL_POCKETS) {
            if (Math.hypot(b.x - pocket.x, b.y - pocket.y) <= pocket.radius) {
              b.potted = true;
              b.vx = 0;
              b.vy = 0;
              b.x = pocket.x;
              b.y = pocket.y;
              pottedOrder.push(b.id);
              sank = true;
              break;
            }
          }
          if (sank) continue;
        }

        // 2. Rail reflections
        let hitRail = false;
        if (b.x < BALL_RADIUS) {
          b.x = BALL_RADIUS;
          if (b.vx < 0) b.vx = -b.vx * RAIL_RESTITUTION;
          hitRail = true;
        } else if (b.x > TABLE_W - BALL_RADIUS) {
          b.x = TABLE_W - BALL_RADIUS;
          if (b.vx > 0) b.vx = -b.vx * RAIL_RESTITUTION;
          hitRail = true;
        }
        if (b.y < BALL_RADIUS) {
          b.y = BALL_RADIUS;
          if (b.vy < 0) b.vy = -b.vy * RAIL_RESTITUTION;
          hitRail = true;
        } else if (b.y > TABLE_H - BALL_RADIUS) {
          b.y = TABLE_H - BALL_RADIUS;
          if (b.vy > 0) b.vy = -b.vy * RAIL_RESTITUTION;
          hitRail = true;
        }
        if (hitRail && b.id === shot.cueBallId) {
          railContacts += 1;
        }
      }

      // 3. Pairwise elastic ball-ball collision detection & impulse response
      const minDist = BALL_RADIUS * 2;
      for (let i = 0; i < balls.length; i += 1) {
        const a = balls[i]!;
        if (a.potted) continue;
        for (let j = i + 1; j < balls.length; j += 1) {
          const b = balls[j]!;
          if (b.potted) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDist * minDist) continue;

          const dist = Math.sqrt(distSq);
          const nx = dist > 1e-6 ? dx / dist : 1;
          const ny = dist > 1e-6 ? dy / dist : 0;

          // Record first contact and distinct cue-ball hits for rule enforcement
          if (a.id === shot.cueBallId) {
            if (firstCueHitBallId === null) firstCueHitBallId = b.id;
            if (!cueHitBallIds.includes(b.id)) cueHitBallIds.push(b.id);
          } else if (b.id === shot.cueBallId) {
            if (firstCueHitBallId === null) firstCueHitBallId = a.id;
            if (!cueHitBallIds.includes(a.id)) cueHitBallIds.push(a.id);
          }

          // Separate overlapping spheres equally
          const overlap = minDist - dist;
          if (overlap > 0) {
            const half = overlap * 0.5;
            a.x -= nx * half;
            a.y -= ny * half;
            b.x += nx * half;
            b.y += ny * half;
          }

          // Relative velocity along contact normal
          const rvx = a.vx - b.vx;
          const rvy = a.vy - b.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal > 0) {
            const impulse = ((1 + BALL_RESTITUTION) * velAlongNormal) * 0.5;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;
          }
        }
      }

      // 4. Cloth sliding/rolling friction deceleration
      const dragFactor = Math.max(0, 1 - CLOTH_LINEAR_DRAG * subDt);
      for (const b of balls) {
        if (b.potted) continue;
        const speedNow = Math.hypot(b.vx, b.vy);
        if (speedNow <= STOP_SPEED_EPS) {
          b.vx = 0;
          b.vy = 0;
          continue;
        }
        const nextSpeed = Math.max(0, speedNow * dragFactor - CLOTH_DECEL * subDt);
        if (nextSpeed <= STOP_SPEED_EPS) {
          b.vx = 0;
          b.vy = 0;
        } else {
          const ratio = nextSpeed / speedNow;
          b.vx *= ratio;
          b.vy *= ratio;
        }
      }
    }

    if ((step + 1) % frameStride === 0) {
      frames.push(balls.map((b) => ({ id: b.id, x: b.x, y: b.y, potted: b.potted })));
    }
  }

  // Ensure exact final settled state is always appended as last playback frame
  const finalBalls: BidaBallState[] = balls.map((b) => ({
    id: b.id,
    asciiLabel: b.asciiLabel,
    group: b.group,
    x: Number(b.x.toFixed(3)),
    y: Number(b.y.toFixed(3)),
    vx: 0,
    vy: 0,
    potted: b.potted,
  }));
  frames.push(finalBalls.map((b) => ({ id: b.id, x: b.x, y: b.y, potted: b.potted })));

  return {
    finalBalls,
    frames,
    firstCueHitBallId,
    cueHitBallIds,
    pottedOrder,
    railContacts,
    durationSec: Number((step * FIXED_DT).toFixed(3)),
  };
}
