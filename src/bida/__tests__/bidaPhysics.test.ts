/**
 * @file src/bida/__tests__/bidaPhysics.test.ts
 * @brief Unit tests for AveroVerse 2D deterministic billiards physics, P1-near-ball clamping, and P2->P1 cast ray direction.
 */

import { describe, expect, it } from 'vitest';
import type { BidaBallState } from '../../../shared/bidaTypes';
import {
  BALL_RADIUS,
  clampPointNearCueBall,
  computeCastVector,
  computeCueSpeed,
  MAX_P1_RADIUS,
  simulateShotDeterministic,
  TABLE_H,
  TABLE_W,
} from '../bidaPhysics';

describe('bidaPhysics', () => {
  it('anchors P1 within MAX_P1_RADIUS of the active cue ball', () => {
    const cue = { x: 50, y: 50 };

    // Inside ring stays exact
    const near = clampPointNearCueBall({ x: 56, y: 54 }, cue);
    expect(near).toEqual({ x: 56, y: 54 });

    // Far point gets clamped along the exact vector onto the MAX_P1_RADIUS ring
    const far = clampPointNearCueBall({ x: 150, y: 50 }, cue);
    expect(far.x).toBeCloseTo(50 + MAX_P1_RADIUS, 3);
    expect(far.y).toBeCloseTo(50, 3);

    // Near a cushion, P1 still anchors onto the MAX_P1_RADIUS ring even outside the table border
    const railCue = { x: 4, y: 50 };
    const outsideP1 = clampPointNearCueBall({ x: -30, y: 50 }, railCue);
    expect(outsideP1.x).toBeCloseTo(4 - MAX_P1_RADIUS, 3);
    expect(outsideP1.y).toBeCloseTo(50, 3);
  });

  it('casts velocity vector strictly FROM P2 TOWARD P1 (normalize(P1 - P2))', () => {
    // Player places P1 right in front of cue ball at (54, 50) and P2 behind at (30, 50)
    const dirRight = computeCastVector({ x: 54, y: 50 }, { x: 30, y: 50 });
    expect(dirRight).not.toBeNull();
    expect(dirRight!.x).toBeCloseTo(1, 5);
    expect(dirRight!.y).toBeCloseTo(0, 5);

    // Player places P1 above cue ball at (50, 45) and P2 below at (50, 75) -> shoots UP (-Y)
    const dirUp = computeCastVector({ x: 50, y: 45 }, { x: 50, y: 75 });
    expect(dirUp).not.toBeNull();
    expect(dirUp!.x).toBeCloseTo(0, 5);
    expect(dirUp!.y).toBeCloseTo(-1, 5);

    // Coincident P1 & P2 rejected cleanly
    expect(computeCastVector({ x: 50, y: 50 }, { x: 50.1, y: 50.1 })).toBeNull();
  });

  it('scales cue speed monotonically from power 1 to 100', () => {
    const s1 = computeCueSpeed(1);
    const s50 = computeCueSpeed(50);
    const s100 = computeCueSpeed(100);
    expect(s1).toBeGreaterThan(0);
    expect(s50).toBeGreaterThan(s1);
    expect(s100).toBeGreaterThan(s50);
  });

  it('resolves elastic head-on collision and sinks object ball into Pool corner pocket at power 100 without tunneling', () => {
    const balls: BidaBallState[] = [
      { id: 0, asciiLabel: 'W', group: 'cue', x: 140, y: 40, vx: 0, vy: 0, potted: false },
      { id: 1, asciiLabel: '1', group: 'solids', x: 170, y: 20, vx: 0, vy: 0, potted: false },
    ];
    // Aim directly from W(140,40) through ball 1(170,20) toward top-right corner pocket (197,3):
    // Vector W -> 1 is (+30, -20). Set P1 near W along (+3, -2) and P2 behind W along (-15, +10).
    const outcome = simulateShotDeterministic(balls, 'pool', {
      cueBallId: 0,
      p1: { x: 143, y: 38 },
      p2: { x: 125, y: 50 },
      power: 100,
    });

    expect(outcome.firstCueHitBallId).toBe(1);
    expect(outcome.cueHitBallIds).toContain(1);
    expect(outcome.pottedOrder).toContain(1);
    expect(outcome.durationSec).toBeLessThanOrEqual(4.0);

    for (const b of outcome.finalBalls) {
      if (!b.potted) {
        expect(b.x).toBeGreaterThanOrEqual(BALL_RADIUS - 0.01);
        expect(b.x).toBeLessThanOrEqual(TABLE_W - BALL_RADIUS + 0.01);
        expect(b.y).toBeGreaterThanOrEqual(BALL_RADIUS - 0.01);
        expect(b.y).toBeLessThanOrEqual(TABLE_H - BALL_RADIUS + 0.01);
      }
      expect(b.vx).toBe(0);
      expect(b.vy).toBe(0);
    }
  });

  it('never pockets balls in Carom Libre mode and records cushion rebounds', () => {
    const balls: BidaBallState[] = [
      { id: 0, asciiLabel: 'W', group: 'cue', x: 50, y: 50, vx: 0, vy: 0, potted: false },
      { id: 16, asciiLabel: 'Y', group: 'cue2', x: 180, y: 80, vx: 0, vy: 0, potted: false },
      { id: 17, asciiLabel: 'R', group: 'red', x: 150, y: 20, vx: 0, vy: 0, potted: false },
    ];
    const outcome = simulateShotDeterministic(balls, 'libre', {
      cueBallId: 0,
      p1: { x: 52, y: 42 },
      p2: { x: 46, y: 66 },
      power: 90,
    });

    expect(outcome.pottedOrder).toEqual([]);
    expect(outcome.finalBalls.every((b) => !b.potted)).toBe(true);
    expect(outcome.railContacts).toBeGreaterThan(0);
  });

  it('settles a full 16-ball power-100 Pool break shot completely in realistic time', () => {
    const rackBalls: BidaBallState[] = [
      { id: 0, asciiLabel: 'W', group: 'cue', x: 50, y: 50, vx: 0, vy: 0, potted: false },
      { id: 1, asciiLabel: '1', group: 'solids', x: 142, y: 50, vx: 0, vy: 0, potted: false },
      { id: 2, asciiLabel: '2', group: 'solids', x: 147.6, y: 46.7, vx: 0, vy: 0, potted: false },
      { id: 9, asciiLabel: 'a', group: 'stripes', x: 147.6, y: 53.3, vx: 0, vy: 0, potted: false },
      { id: 3, asciiLabel: '3', group: 'solids', x: 153.2, y: 43.4, vx: 0, vy: 0, potted: false },
      { id: 8, asciiLabel: '8', group: 'eight', x: 153.2, y: 50, vx: 0, vy: 0, potted: false },
      { id: 10, asciiLabel: 'b', group: 'stripes', x: 153.2, y: 56.6, vx: 0, vy: 0, potted: false },
    ];
    const outcome = simulateShotDeterministic(rackBalls, 'pool', {
      cueBallId: 0,
      p1: { x: 56, y: 50 },
      p2: { x: 30, y: 50 },
      power: 100,
    });

    expect(outcome.firstCueHitBallId).toBe(1);
    expect(outcome.durationSec).toBeLessThanOrEqual(6.5);
    expect(outcome.frames.length).toBeLessThanOrEqual(200);
    expect(outcome.finalBalls.every((b) => b.vx === 0 && b.vy === 0)).toBe(true);
  });

  it('glides smoothly across the table at medium power and carries multi-rail rebounds at high power', () => {
    const startBalls: BidaBallState[] = [
      { id: 0, asciiLabel: 'W', group: 'cue', x: 20, y: 50, vx: 0, vy: 0, potted: false },
    ];

    const medium = simulateShotDeterministic(startBalls, 'libre', {
      cueBallId: 0,
      p1: { x: 25, y: 50 },
      p2: { x: 10, y: 50 },
      power: 50,
    });
    let mediumDist = 0;
    for (let i = 1; i < medium.frames.length; i += 1) {
      const prevCue = medium.frames[i - 1]!.find((b) => b.id === 0)!;
      const curCue = medium.frames[i]!.find((b) => b.id === 0)!;
      mediumDist += Math.hypot(curCue.x - prevCue.x, curCue.y - prevCue.y);
    }
    expect(mediumDist).toBeGreaterThanOrEqual(170);
    expect(medium.railContacts).toBeGreaterThanOrEqual(1);
    expect(medium.finalBalls[0]!.vx).toBe(0);
    expect(medium.finalBalls[0]!.vy).toBe(0);

    const strong = simulateShotDeterministic(startBalls, 'libre', {
      cueBallId: 0,
      p1: { x: 25, y: 50 },
      p2: { x: 10, y: 50 },
      power: 100,
    });
    expect(strong.railContacts).toBeGreaterThanOrEqual(2);
    expect(strong.durationSec).toBeLessThanOrEqual(6.5);
    expect(strong.finalBalls[0]!.vx).toBe(0);
    expect(strong.finalBalls[0]!.vy).toBe(0);
  });

  it('fires accurately along P2->P1 when P2 is placed outside table boundaries', () => {
    const balls: BidaBallState[] = [
      { id: 0, asciiLabel: 'W', group: 'cue', x: 20, y: 50, vx: 0, vy: 0, potted: false },
    ];
    const outcome = simulateShotDeterministic(balls, 'libre', {
      cueBallId: 0,
      p1: { x: 25, y: 50 },
      p2: { x: -45, y: 50 },
      power: 30,
    });
    expect(outcome.finalBalls[0]!.x).toBeGreaterThan(20);
    expect(outcome.finalBalls[0]!.y).toBeCloseTo(50, 3);
    expect(outcome.finalBalls[0]!.vx).toBe(0);
    expect(outcome.finalBalls[0]!.vy).toBe(0);
  });
});
