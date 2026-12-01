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

  it('shares PvE victory EXP with all alive party members, not just the active lead', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;

    // Add a second alive party member via Master Ball catch
    const weakTarget: PokemonWildEncounter = {
      uid: 'wild-10',
      dexId: 10,
      name: 'caterpie',
      types: ['bug'],
      level: 4,
      hp: 15,
      maxHp: 15,
      atk: 6,
      def: 6,
      spa: 6,
      spd: 6,
      spe: 5,
      baseStats: { hp: 45, atk: 30, def: 35, spa: 20, spd: 20, spe: 45 },
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      catchRate: 255,
      zoneId: 'route-1',
    };
    const caught = applyPokemonActionPure(
      applyPokemonActionPure(start, { type: 'start_pve', encounter: weakTarget }).state,
      { type: 'pve_throw_ball', ballType: 'masterBall' },
    ).state;
    expect(caught.party).toHaveLength(2);

    // Defeat a 1-HP wild Pokémon with lead Charmander
    const oneHpEnemy: PokemonWildEncounter = {
      ...weakTarget,
      uid: 'wild-10-b',
      level: 10,
      hp: 1,
      maxHp: 30,
    };
    const inFight = applyPokemonActionPure(caught, { type: 'start_pve', encounter: oneHpEnemy }).state;
    const won = applyPokemonActionPure(inFight, { type: 'pve_fight', moveIndex: 1 }, () => 0.5);
    expect(won.ok).toBe(true);
    expect(won.state.activeEncounter).toBeNull();
    // Lead gets 120 EXP and benched Caterpie also gets 60 EXP
    expect(won.state.party[0]!.exp).toBe(120);
    expect(won.state.party[1]!.exp).toBe(60);
  });
});
