/**
 * @file pokemonEffectBadges.test.ts
 * @brief Unit tests for Pokémon individual and team-wide effect badge builders.
 */

import { describe, expect, it } from 'vitest';
import type { PokemonOwnedInstance } from '../../../shared/types';
import {
  buildPokemonEffectBadges,
  buildTeamEffectBadges,
  formatCompactStatusIcon,
} from '../PokemonEffectBadges';
import { applyPokemonActionPure, createInitialTrainerState } from '../pokemonEngine';

describe('PokemonEffectBadges helpers', () => {
  it('formats compact status icons across all six status conditions', () => {
    expect(formatCompactStatusIcon('burn')).toBe('🔥BRN');
    expect(formatCompactStatusIcon('paralysis')).toBe('⚡PAR');
    expect(formatCompactStatusIcon('poison')).toBe('☠PSN');
    expect(formatCompactStatusIcon('toxic')).toBe('☣TOX');
    expect(formatCompactStatusIcon('sleep')).toBe('💤SLP');
    expect(formatCompactStatusIcon('freeze')).toBe('❄FRZ');
    expect(formatCompactStatusIcon(null)).toBeNull();
    expect(formatCompactStatusIcon(undefined)).toBeNull();
  });

  it('builds detailed individual badges for Mega, status, Protect, stages, synergy, item, dispatch, and cap', () => {
    const badges = buildPokemonEffectBadges({
      dexId: 6,
      name: 'charizard',
      isMega: true,
      status: 'sleep',
      statusTurns: 2,
      isProtected: true,
      stages: { atk: 2, def: -1, spa: 0, spd: 0, spe: 1 },
      ability: 'swift-swim',
      weather: 'rain',
      heldItem: 'charizardite-x',
      isDispatched: true,
      isOverCap: true,
      isFainted: true,
    });

    const byId = new Map(badges.map((b) => [b.id, b]));
    expect(byId.get('ko')?.label).toBe('💀 KO');
    expect(byId.get('mega')?.label).toBe('⚡ MEGA');
    expect(byId.get('status-slp')?.label).toBe('💤 SLP (2t)');
    expect(byId.get('protect')?.label).toBe('🛡 PROTECT');
    expect(byId.get('stage-atk')?.label).toBe('▲ ATK+2');
    expect(byId.get('stage-atk')?.title).toContain('2.00x');
    expect(byId.get('stage-def')?.label).toBe('▼ DEF-1');
    expect(byId.get('stage-def')?.title).toContain('0.67x');
    expect(byId.get('stage-spe')?.label).toBe('▲ SPE+1');
    expect(byId.get('speed-synergy')?.label).toBe('💨 x2 SPE');
    expect(byId.get('ability-swift-swim')?.label).toBe('✦ Swift Swim');
    expect(byId.get('held-charizardite-x')?.label).toContain('💎 ');
    expect(byId.get('held-charizardite-x')?.tone).toBe('purple');
    expect(byId.get('dispatched')?.label).toBe('🚀 DISPATCH');
    expect(byId.get('overcap')?.label).toBe('⚠ OVER CAP');

    const nonMatchingHeld = buildPokemonEffectBadges({
      dexId: 25,
      status: 'burn',
      heldItem: 'leftovers',
    });
    const heldMap = new Map(nonMatchingHeld.map((b) => [b.id, b]));
    expect(heldMap.get('status-burn')?.label).toBe('🔥 BRN');
    expect(heldMap.get('held-leftovers')?.label).toContain('🎒 ');
    expect(heldMap.get('held-leftovers')?.tone).toBe('neutral');
  });

  it('builds team-wide badges for battlefield Weather/Terrain, Flame Body, Mega Ready, Status, KO, Held, Dispatch, and Cap', () => {
    const starter = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state.party[0]!;

    const flameMon: PokemonOwnedInstance = {
      ...starter,
      uid: 'mon-flame',
      dexId: 6,
      name: 'charizard',
      ability: 'flame-body',
      heldItem: 'charizardite-x',
      status: 'burn',
      level: 36,
    };
    const faintedMon: PokemonOwnedInstance = {
      ...starter,
      uid: 'mon-ko',
      dexId: 25,
      name: 'pikachu',
      ability: 'static',
      heldItem: 'leftovers',
      hp: 0,
      isMega: true,
      level: 20,
    };

    const badges = buildTeamEffectBadges({
      party: [flameMon, faintedMon],
      weather: 'sun',
      weatherTurns: 4,
      terrain: 'electric',
      terrainTurns: 3,
      dispatchedUids: new Set(['mon-flame']),
      levelCap: 25,
    });

    const byId = new Map(badges.map((b) => [b.id, b]));
    expect(byId.get('weather-sun')?.label).toBe('☀ SUN (4t)');
    expect(byId.get('terrain-electric')?.label).toBe('⚡ E-TERRAIN (3t)');
    expect(byId.get('team-flame-body')?.label).toBe('🔥 Flame Body (-50% ấp trứng)');
    expect(byId.get('team-mega-active')?.label).toBe('⚡ Mega Active x1');
    expect(byId.get('team-mega-ready')?.label).toBe('💎 Mega Ready x1');
    expect(byId.get('team-status')?.label).toBe('⚠ 1 Status');
    expect(byId.get('team-ko')?.label).toBe('💀 1 KO');
    expect(byId.get('team-held')?.label).toBe('🎒 2 Held');
    expect(byId.get('team-dispatch')?.label).toBe('🚀 1 Dispatch');
    expect(byId.get('team-overcap')?.label).toBe('⚠ 1 Over Cap');
  });
});
