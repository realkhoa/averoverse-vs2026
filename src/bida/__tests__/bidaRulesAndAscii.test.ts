/**
 * @file src/bida/__tests__/bidaRulesAndAscii.test.ts
 * @brief Unit tests covering 8-Ball Pool rules, Carom Libre rules, P1/P2 cast line ASCII rendering, and coordinate mapping.
 */

import { describe, expect, it } from 'vitest';
import {
  ASCII_TOTAL_COLS,
  ASCII_TOTAL_ROWS,
  buildAsciiTableGrid,
  pickDirectionalAsciiGlyph,
  relativePointerToTablePoint,
  renderAsciiTableText,
  tablePointToGridCell,
} from '../bidaAsciiRenderer';
import {
  applyPlaceCueBall,
  applyShotToMatch,
  createInitialBidaMatch,
} from '../bidaRules';
import type { BidaBallState } from '../../../shared/bidaTypes';

describe('bidaRules', () => {
  it('initializes 16 Pool balls and 3 Carom Libre balls cleanly', () => {
    const pool = createInitialBidaMatch('pool', 'pvp');
    expect(pool.balls).toHaveLength(16);
    expect(pool.balls.find((b) => b.id === 8)?.group).toBe('eight');

    const libre = createInitialBidaMatch('libre', 'pvp', 15);
    expect(libre.balls).toHaveLength(3);
    expect(libre.balls.map((b) => b.asciiLabel)).toEqual(['W', 'Y', 'R']);
  });

  it('triggers foul & Ball-in-Hand when cue ball contacts nothing or scratches in Pool', () => {
    const base = createInitialBidaMatch('pool', 'pvp');
    // Aim backward away from rack so zero balls are hit -> Foul + Turn Switch + Ball-in-Hand
    const { nextMatch } = applyShotToMatch(base, {
      cueBallId: 0,
      p1: { x: 46, y: 50 },
      p2: { x: 60, y: 50 },
      power: 25,
    });

    expect(nextMatch.needsCuePlacement).toBe(true);
    expect(nextMatch.activeSeat).toBe(2);
    expect(nextMatch.lastEvent).toContain('FOUL');

    const placed = applyPlaceCueBall(nextMatch, 60, 40);
    expect(placed.needsCuePlacement).toBe(false);
    expect(placed.balls.find((b) => b.id === 0)?.x).toBeCloseTo(60, 1);
  });

  it('awards Carom Libre +1 point and streak continuation only when cue ball contacts both other balls', () => {
    const customLibre = {
      ...createInitialBidaMatch('libre', 'pvp', 5),
      balls: [
        { id: 0, asciiLabel: 'W', group: 'cue', x: 50, y: 50, vx: 0, vy: 0, potted: false },
        { id: 16, asciiLabel: 'Y', group: 'cue2', x: 80, y: 50, vx: 0, vy: 0, potted: false },
        { id: 17, asciiLabel: 'R', group: 'red', x: 110, y: 50, vx: 0, vy: 0, potted: false },
      ] satisfies BidaBallState[],
    };

    // W moving +X strikes off-center Y(80, 53) and caroms along the 90-degree tangent into R(81, 38)
    const caromLayout = {
      ...customLibre,
      balls: [
        { id: 0, asciiLabel: 'W', group: 'cue', x: 50, y: 50, vx: 0, vy: 0, potted: false },
        { id: 16, asciiLabel: 'Y', group: 'cue2', x: 80, y: 53, vx: 0, vy: 0, potted: false },
        { id: 17, asciiLabel: 'R', group: 'red', x: 81, y: 38, vx: 0, vy: 0, potted: false },
      ] satisfies BidaBallState[],
    };

    const { nextMatch } = applyShotToMatch(caromLayout, {
      cueBallId: 0,
      p1: { x: 55, y: 50 },
      p2: { x: 35, y: 50 },
      power: 75,
    });

    expect(nextMatch.seat1Score).toBe(1);
    expect(nextMatch.seat1Run).toBe(1);
    expect(nextMatch.activeSeat).toBe(1);
    expect(nextMatch.activeCueBallId).toBe(0);
  });
});

describe('bidaAsciiRenderer', () => {
  it('renders regulation 82x27 ASCII table with Pool pockets or Libre diamonds and P2->P1 cast line', () => {
    const pool = createInitialBidaMatch('pool');
    const text = renderAsciiTableText({
      mode: 'pool',
      balls: pool.balls,
      cueBallId: 0,
      p1: { x: 55, y: 50 },
      p2: { x: 30, y: 50 },
      showP1Zone: true,
    });

    const lines = text.split('\n');
    expect(lines).toHaveLength(ASCII_TOTAL_ROWS);
    expect(lines[0]).toHaveLength(ASCII_TOTAL_COLS);
    expect(lines[0]).toContain('O');
    expect(text).toContain('W');
    expect(text).toContain('8');
    expect(text).toContain(':');
    expect(text).toContain('-');
    expect(text).toContain('2');
    expect(text).toContain('1');

    const libre = createInitialBidaMatch('libre');
    const libreText = renderAsciiTableText({
      mode: 'libre',
      balls: libre.balls,
      cueBallId: 0,
      p1: null,
      p2: null,
    });
    expect(libreText).toContain('W');
    expect(libreText).toContain('Y');
    expect(libreText).toContain('R');
    expect(libreText.split('\n')[0]).not.toContain('O');
  });

  it('maps pointer proportions and directional glyphs consistently', () => {
    const centerPt = relativePointerToTablePoint(0.5, 0.5);
    expect(centerPt.x).toBeCloseTo(100, 0);
    expect(centerPt.y).toBeCloseTo(50, 0);

    const cell = tablePointToGridCell(centerPt);
    expect(cell.col).toBeGreaterThanOrEqual(40);
    expect(cell.col).toBeLessThanOrEqual(42);
    expect(cell.row).toBe(13);

    expect(pickDirectionalAsciiGlyph({ x: 1, y: 0 })).toBe('-');
    expect(pickDirectionalAsciiGlyph({ x: 0, y: 1 })).toBe('|');
    expect(pickDirectionalAsciiGlyph({ x: 1, y: -0.5 })).toBe('/');
    expect(pickDirectionalAsciiGlyph({ x: 1, y: 0.5 })).toBe('\\');

    const grid = buildAsciiTableGrid({
      mode: 'pool',
      balls: [],
      cueBallId: 0,
      p1: { x: 80, y: 50 },
      p2: { x: 40, y: 50 },
    });
    expect(grid[0]![0]!.kind).toBe('pocket');
  });
});
