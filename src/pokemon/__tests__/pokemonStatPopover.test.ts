/**
 * @file src/pokemon/__tests__/pokemonStatPopover.test.ts
 * @brief Unit & SSR tests for Party Pokémon EV/IV Graph Popover calculations and UI rendering.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PokemonOwnedInstance } from '../../../shared/types';
import { UiModeProvider } from '../../utils/uiMode';
import {
  buildPokemonStatBreakdown,
  computeClampedPopoverPosition,
  computeRadarPolygonPoints,
  PokemonStatPopover,
} from '../PokemonStatPopover';

function makeSampleMon(overrides: Partial<PokemonOwnedInstance> = {}): PokemonOwnedInstance {
  return {
    uid: 'party-mon-1',
    dexId: 445,
    name: 'garchomp',
    types: ['dragon', 'ground'],
    teraType: 'ground',
    rarity: 'epic',
    nature: 'adamant',
    ability: 'rough-skin',
    level: 100,
    exp: 0,
    nextLevelExp: 50000,
    hp: 358,
    maxHp: 358,
    atk: 394,
    def: 226,
    spa: 176,
    spd: 206,
    spe: 303,
    baseStats: { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
    ivs: { hp: 31, atk: 31, def: 28, spa: 12, spd: 30, spe: 31 },
    evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
    moves: [
      { name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 },
    ],
    ...overrides,
  };
}

describe('PokemonStatPopover helpers & rendering', () => {
  it('computes accurate 6-stat EV/IV breakdowns, totals, and Nature modifiers', () => {
    const mon = makeSampleMon();
    const breakdown = buildPokemonStatBreakdown(mon);

    expect(breakdown.rows).toHaveLength(6);
    expect(breakdown.ivTotal).toBe(31 + 31 + 28 + 12 + 30 + 31);
    expect(breakdown.perfectIvCount).toBe(3);
    expect(breakdown.evTotal).toBe(508);
    expect(breakdown.evRemaining).toBe(2);
    expect(breakdown.bst).toBe(600);

    const atkRow = breakdown.rows.find((r) => r.key === 'atk')!;
    const spaRow = breakdown.rows.find((r) => r.key === 'spa')!;
    expect(atkRow.natureMult).toBe(1.1);
    expect(atkRow.iv).toBe(31);
    expect(atkRow.ev).toBe(252);
    expect(atkRow.evPct).toBe(100);
    expect(spaRow.natureMult).toBe(0.9);
  });

  it('maps 6-axis radar values onto clean hexagon vertices without overflowing bounds', () => {
    const { vertices, pointsAttr } = computeRadarPolygonPoints([31, 31, 0, 15.5, 31, 31], 31, 110, 96, 68, 0.05);
    expect(vertices).toHaveLength(6);
    expect(pointsAttr.split(' ')).toHaveLength(6);
    // HP axis points straight up (-90 deg): x == cx, y == cy - maxR
    expect(vertices[0]!.x).toBe(110);
    expect(vertices[0]!.y).toBe(28);
    // DEF at 0 stays inside minimal inner ring radius (<= 68 * 0.1)
    expect(Math.hypot(vertices[2]!.x - 110, vertices[2]!.y - 96)).toBeLessThan(10);
  });

  it('clamps popover coordinates inside narrow and edge-adjacent viewports', () => {
    const rightEdge = computeClampedPopoverPosition(
      { left: 950, top: 700, right: 1270, bottom: 780, width: 320, height: 80 },
      1280,
      800,
      356,
      480,
    );
    expect(rightEdge.left).toBeGreaterThanOrEqual(12);
    expect(rightEdge.left + 356).toBeLessThanOrEqual(1280 - 12);
    expect(rightEdge.top).toBeGreaterThanOrEqual(12);
    expect(rightEdge.top + 480).toBeLessThanOrEqual(800 - 12);
  });

  it('renders SVG Radar Graph in Normal Mode and pure-ASCII gauges without SVGs in Stealth Mode', () => {
    const mon = makeSampleMon();
    const normalHtml = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'normal',
        children: createElement(PokemonStatPopover, {
          mon,
          partyIndex: 0,
          levelCap: 150,
          isLead: true,
          swapPartySlot: null,
          onClose: () => undefined,
        }),
      }),
    );
    expect(normalHtml).toContain('<svg');
    expect(normalHtml).toContain('Garchomp');
    expect(normalHtml).toContain('IV 163/186');
    expect(normalHtml).toContain('EV 508/510');
    expect(normalHtml).toContain('MAX');

    const stealthHtml = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'stealth',
        children: createElement(PokemonStatPopover, {
          mon,
          partyIndex: 0,
          levelCap: 150,
          isLead: true,
          swapPartySlot: null,
          onClose: () => undefined,
        }),
      }),
    );
    expect(stealthHtml).not.toContain('<svg');
    expect(stealthHtml).toContain('// EV/IV RADAR');
    expect(stealthHtml).toContain('IV 163/186');
    expect(stealthHtml).toContain('EV 508/510');
  });

  it('renders PC Box inspection metadata and Swap/To-Party button when location is box', () => {
    const mon = makeSampleMon({ uid: 'box-mon-7', level: 160 });
    const html = renderToStaticMarkup(
      createElement(UiModeProvider, {
        initialMode: 'normal',
        children: createElement(PokemonStatPopover, {
          mon,
          location: 'box',
          boxIndex: 6,
          levelCap: 150,
          swapPartySlot: 1,
          moveToPartyLabel: 'Swap → #2',
          onMoveToParty: () => undefined,
          onInspectDex: () => undefined,
          onClose: () => undefined,
        }),
      }),
    );

    expect(html).toContain('PC #7');
    expect(html).toContain('Garchomp');
    expect(html).toContain('Swap → #2');
    expect(html).toContain('Pokédex');
    expect(html).not.toContain('Đặt Lead');
  });
});
