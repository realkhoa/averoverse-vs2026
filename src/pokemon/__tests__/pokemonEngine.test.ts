/**
 * @file pokemonEngine.test.ts
 * @brief Unit tests for Pokémon starter kit, PvE combat, catching, leveling/evolution, and shop actions.
 */

import { describe, expect, it } from 'vitest';
import type { PokemonWildEncounter } from '../../../shared/types';
import {
  applyPokemonActionPure,
  attemptCatchWildPokemon,
  computeBattleDamage,
  createInitialTrainerState,
  grantExpAndLevelUp,
} from '../pokemonEngine';

describe('pokemonEngine', () => {
  it('grants 5 Red Balls, 1 Master Ball, and 1 of 5 selectable starters', () => {
    const initial = createInitialTrainerState();
    expect(initial.starterChosen).toBe(false);

    const chosen = applyPokemonActionPure(initial, {
      type: 'choose_starter',
      starterId: 'charmander',
    });
    expect(chosen.ok).toBe(true);
    expect(chosen.state.starterChosen).toBe(true);
    expect(chosen.state.bag.redBall).toBe(5);
    expect(chosen.state.bag.masterBall).toBe(1);
    expect(chosen.state.party).toHaveLength(1);
    expect(chosen.state.party[0]?.name).toBe('charmander');
    expect(chosen.state.party[0]?.level).toBe(5);

    // Cannot choose starter twice
    const second = applyPokemonActionPure(chosen.state, {
      type: 'choose_starter',
      starterId: 'pikachu',
    });
    expect(second.ok).toBe(false);
  });

  it('catches wild Pokémon 100% with Master Ball and respects Red Ball catch math', () => {
    const encounter: PokemonWildEncounter = {
      uid: 'wild-150',
      dexId: 150,
      name: 'mewtwo',
      types: ['psychic'],
      level: 50,
      hp: 150,
      maxHp: 150,
      atk: 90,
      def: 80,
      spa: 120,
      spd: 80,
      spe: 110,
      baseStats: { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 },
      moves: [
        { name: 'psychic', type: 'psychic', category: 'special', power: 90, accuracy: 100, pp: 10, maxPp: 10 },
      ],
      catchRate: 30,
      zoneId: 'victory-road',
    };

    expect(attemptCatchWildPokemon(encounter, 'masterBall', () => 0.999).caught).toBe(true);
    expect(attemptCatchWildPokemon(encounter, 'redBall', () => 0.99).caught).toBe(false);

    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'pikachu',
    }).state;
    const battled = applyPokemonActionPure(start, { type: 'start_pve', encounter }).state;
    const caught = applyPokemonActionPure(battled, {
      type: 'pve_throw_ball',
      ballType: 'masterBall',
    });
    expect(caught.ok).toBe(true);
    expect(caught.state.bag.masterBall).toBe(0);
    expect(caught.state.party).toHaveLength(2);
    expect(caught.state.party[1]?.name).toBe('mewtwo');
    expect(caught.state.activeEncounter).toBeNull();
  });

  it('computes STAB/type-effective PvE battle damage and handles level-up evolution', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'squirtle',
    }).state;

    const dmgRes = computeBattleDamage(
      start.party[0]!,
      { types: ['fire'], def: 12, spd: 12 },
      start.party[0]!.moves[1]!, // water-gun (water, special, pwr 40)
      () => 0.5,
    );
    expect(dmgRes.hit).toBe(true);
    expect(dmgRes.stab).toBe(true);
    expect(dmgRes.effectiveness).toBe(2);
    expect(dmgRes.damage).toBeGreaterThan(0);

    // Squirtle evolves into Wartortle at Lv.16
    const evolved = grantExpAndLevelUp(start.party[0]!, 10_000);
    expect(evolved.mon.level).toBeGreaterThanOrEqual(16);
    expect(evolved.mon.name).toBe('wartortle');
    expect(evolved.mon.dexId).toBe(8);
  });
});
