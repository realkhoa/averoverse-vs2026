/**
 * @file src/pokemon/__tests__/pokemonCombatMechanics.test.ts
 * @brief Unit tests for specialized PokéBalls, Terastal mechanics, EV reset, nicknames, Radar, QoL Auto-Heal, Tower Auto-Climb, and combat comparator metrics.
 */

import { describe, expect, it } from 'vitest';
import type { PokemonWildEncounter } from '../../../shared/types';
import {
  applyPokemonActionPure,
  attemptCatchWildPokemon,
  computeBattleDamage,
  computeContextualCatchMultiplier,
  createInitialTrainerState,
  EV_REDUCING_BERRIES,
  MAX_AUTO_CLIMB_FLOORS,
  pickWeightedWildIds,
  resolveTerastalModifiers,
  rollInitialTeraType,
  sanitizePokemonNickname,
  suggestOptimalCatchBalls,
  summarizePokemonCombatMetrics,
  TERA_ORB_ITEM_KEY,
  TERA_ORB_PRICE_YEN,
  TERA_TYPES,
} from '../pokemonEngine';
import { TOWER_TICKET_ITEM_KEY } from '../pokemonCompetitive';

/**
 * @brief Builds a deterministic wild encounter fixture for capture and battle mechanics tests.
 * @param overrides Partial overrides merged onto the base wild encounter.
 * @return Complete `PokemonWildEncounter` instance.
 */
function makeWildEncounter(overrides: Partial<PokemonWildEncounter> = {}): PokemonWildEncounter {
  return {
    uid: 'wild-test-1',
    dexId: 25,
    name: 'pikachu',
    types: ['electric'],
    teraType: 'electric',
    level: 10,
    hp: 30,
    maxHp: 30,
    atk: 25,
    def: 20,
    spa: 25,
    spd: 22,
    spe: 35,
    baseStats: { hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90 },
    moves: [
      {
        name: 'thunderbolt',
        type: 'electric',
        category: 'special',
        power: 90,
        accuracy: 100,
        pp: 15,
        maxPp: 15,
      },
    ],
    catchRate: 190,
    zoneId: 'route-1',
    ...overrides,
  };
}

/**
 * @brief Creates a ready trainer state with a starter chosen at Lv.5.
 * @param starterId Starter identifier (`'charmander'`, `'squirtle'`, etc.).
 * @return Hydrated initial `PokemonTrainerState`.
 */
function makeTrainerWithStarter(starterId: 'charmander' | 'squirtle' | 'bulbasaur' = 'charmander') {
  const init = createInitialTrainerState();
  const res = applyPokemonActionPure(init, { type: 'choose_starter', starterId });
  expect(res.ok).toBe(true);
  return res.state;
}

describe('pokemonCombatMechanics & Phase 1 engine', () => {
  it('computes specialized contextual catch multipliers across ball types and battle states', () => {
    const mon = makeWildEncounter({
      dexId: 130,
      name: 'gyarados',
      types: ['water', 'flying'],
      zoneId: 'cerulean-bay',
      level: 25,
      baseStats: { hp: 95, atk: 125, def: 79, spa: 60, spd: 100, spe: 81 },
    });

    expect(computeContextualCatchMultiplier(mon, 'quick-ball', { battleTurn: 1 }).mult).toBe(5.0);
    expect(computeContextualCatchMultiplier(mon, 'quick-ball', { battleTurn: 2 }).mult).toBe(1.0);

    expect(computeContextualCatchMultiplier(mon, 'timer-ball', { battleTurn: 1 }).mult).toBe(1.0);
    expect(computeContextualCatchMultiplier(mon, 'timer-ball', { battleTurn: 11 }).mult).toBe(4.0);
    expect(computeContextualCatchMultiplier(mon, 'timer-ball', { battleTurn: 30 }).mult).toBe(4.0);

    // 20:00 UTC+7 = 13:00 UTC -> night boost active even in daylight zones
    const nightUtcMs = Date.UTC(2026, 0, 1, 13, 0, 0);
    // 12:00 UTC+7 = 05:00 UTC -> daytime outside cave zones
    const noonUtcMs = Date.UTC(2026, 0, 1, 5, 0, 0);
    expect(computeContextualCatchMultiplier(mon, 'dusk-ball', { nowMs: nightUtcMs }).mult).toBe(3.5);
    expect(computeContextualCatchMultiplier(mon, 'dusk-ball', { nowMs: noonUtcMs }).mult).toBe(1.0);
    const caveMon = makeWildEncounter({ zoneId: 'mt-silver' });
    expect(computeContextualCatchMultiplier(caveMon, 'dusk-ball', { nowMs: noonUtcMs }).mult).toBe(3.5);

    expect(computeContextualCatchMultiplier(mon, 'repeat-ball', { caughtDexIds: [130] }).mult).toBe(3.5);
    expect(computeContextualCatchMultiplier(mon, 'repeat-ball', { caughtDexIds: [25] }).mult).toBe(1.0);

    expect(computeContextualCatchMultiplier(mon, 'net-ball').mult).toBe(3.0);
    expect(computeContextualCatchMultiplier(makeWildEncounter({ types: ['fire'] }), 'net-ball').mult).toBe(1.0);

    expect(computeContextualCatchMultiplier(makeWildEncounter({ level: 5 }), 'nest-ball').mult).toBeGreaterThan(3.0);
    expect(computeContextualCatchMultiplier(makeWildEncounter({ level: 50 }), 'nest-ball').mult).toBe(1.0);

    const fastMon = makeWildEncounter({
      baseStats: { hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 115 },
    });
    expect(computeContextualCatchMultiplier(fastMon, 'fast-ball').mult).toBe(4.0);
    expect(computeContextualCatchMultiplier(mon, 'fast-ball').mult).toBe(1.0);

    const sleepingMon = makeWildEncounter({ status: 'sleep' });
    expect(computeContextualCatchMultiplier(sleepingMon, 'dream-ball').mult).toBe(4.0);
    expect(computeContextualCatchMultiplier(mon, 'dream-ball').mult).toBe(1.0);

    const nihilego = makeWildEncounter({ dexId: 793, zoneId: 'ultra-space' });
    expect(computeContextualCatchMultiplier(nihilego, 'beast-ball').mult).toBe(5.0);
    expect(computeContextualCatchMultiplier(mon, 'beast-ball').mult).toBe(0.5);

    const quickCatch = attemptCatchWildPokemon(
      makeWildEncounter({ catchRate: 60 }),
      'quick-ball',
      () => 0.99,
      { battleTurn: 1 },
    );
    const redCatch = attemptCatchWildPokemon(
      makeWildEncounter({ catchRate: 60 }),
      'redBall',
      () => 0.99,
      { battleTurn: 1 },
    );
    expect(quickCatch.probability).toBeGreaterThan(redCatch.probability);
  });

  it('heals caught Pokémon HP, status, and move PP completely when caught with Heal Ball', () => {
    const state = makeTrainerWithStarter('charmander');
    state.party[0]!.level = 10;
    state.bag.items = { ...(state.bag.items ?? {}), 'heal-ball': 2 };

    const injuredWild = makeWildEncounter({
      hp: 3,
      maxHp: 30,
      status: 'paralysis',
      statusTurns: 2,
      catchRate: 255,
      moves: [
        {
          name: 'thunderbolt',
          type: 'electric',
          category: 'special',
          power: 90,
          accuracy: 100,
          pp: 1,
          maxPp: 15,
        },
      ],
    });
    const started = applyPokemonActionPure(state, { type: 'start_pve', encounter: injuredWild });
    expect(started.ok).toBe(true);

    const caught = applyPokemonActionPure(
      started.state,
      { type: 'pve_throw_ball', ballType: 'heal-ball' },
      () => 0.01,
    );
    expect(caught.ok).toBe(true);
    const added = caught.state.party[caught.state.party.length - 1]!;
    expect(added.hp).toBe(added.maxHp);
    expect(added.status).toBeNull();
    expect(added.moves[0]!.pp).toBe(added.moves[0]!.maxPp);
  });

  it('enforces Terastal STAB boost, defensive type override, 1/battle guard, and Tera Prism reassignment', () => {
    const modSame = resolveTerastalModifiers({
      attackerTypes: ['fire'],
      attackerTerastallized: true,
      attackerTeraType: 'fire',
      defenderTypes: ['grass'],
      effectiveMoveType: 'fire',
    });
    expect(modSame.stabMult).toBe(2.0);
    expect(modSame.defenderTypes).toEqual(['grass']);

    const modAdapt = resolveTerastalModifiers({
      attackerTypes: ['water'],
      attackerTerastallized: true,
      attackerTeraType: 'water',
      attackerAbilityStabMult: 2.0,
      defenderTypes: ['ground'],
      defenderTerastallized: true,
      defenderTeraType: 'dragon',
      effectiveMoveType: 'water',
    });
    expect(modAdapt.stabMult).toBe(2.25);
    expect(modAdapt.defenderTypes).toEqual(['dragon']);

    const baseState = makeTrainerWithStarter('charmander');
    baseState.party[0]!.teraType = 'water';
    baseState.party[0]!.moves = [
      {
        name: 'water-pulse',
        type: 'water',
        category: 'special',
        power: 60,
        accuracy: 100,
        pp: 20,
        maxPp: 20,
      },
    ];
    baseState.bag.items = { ...(baseState.bag.items ?? {}), 'tera-prism': 1 };

    const changed = applyPokemonActionPure(baseState, {
      type: 'change_tera_type',
      partyIndex: 0,
      teraType: 'steel',
    });
    expect(changed.ok).toBe(true);
    expect(changed.state.party[0]!.teraType).toBe('steel');
    expect(changed.state.bag.items?.['tera-prism']).toBe(0);

    // Confirm Tera Steel turns attacker immune to Poison moves during PvE
    const wildPoison = makeWildEncounter({
      dexId: 24,
      name: 'arbok',
      types: ['poison'],
      moves: [
        {
          name: 'sludge-bomb',
          type: 'poison',
          category: 'special',
          power: 90,
          accuracy: 100,
          pp: 10,
          maxPp: 10,
        },
      ],
    });
    const battle = applyPokemonActionPure(changed.state, { type: 'start_pve', encounter: wildPoison }).state;

    // Terastal must be blocked when player has no Tera Orb (cannot be triggered for free)
    const freeTeraAttempt = applyPokemonActionPure(battle, { type: 'pve_terastallize' });
    expect(freeTeraAttempt.ok).toBe(false);
    expect(freeTeraAttempt.state.battleField?.playerTerastallized).toBeFalsy();

    // Buying 1x Tera Orb via PokéMart (10,000 ¥) or BP Shop (3 BP) unlocks Terastal activation and consumes 1 orb
    const richBattle = {
      ...battle,
      yen: TERA_ORB_PRICE_YEN,
      battlePoints: 3,
    };
    const boughtOrb = applyPokemonActionPure(richBattle, {
      type: 'buy_item',
      itemId: TERA_ORB_ITEM_KEY,
      qty: 1,
    });
    expect(boughtOrb.ok).toBe(true);
    expect(boughtOrb.state.yen).toBe(0);
    expect(boughtOrb.state.bag.items?.[TERA_ORB_ITEM_KEY]).toBe(1);

    const boughtBpOrb = applyPokemonActionPure(boughtOrb.state, {
      type: 'buy_bp_item',
      itemKey: TERA_ORB_ITEM_KEY,
      qty: 1,
    });
    expect(boughtBpOrb.ok).toBe(true);
    expect(boughtBpOrb.state.battlePoints).toBe(0);
    expect(boughtBpOrb.state.bag.items?.[TERA_ORB_ITEM_KEY]).toBe(2);

    const teraOn = applyPokemonActionPure(boughtBpOrb.state, { type: 'pve_terastallize' });
    expect(teraOn.ok).toBe(true);
    expect(teraOn.state.battleField?.playerTerastallized).toBe(true);
    expect(teraOn.state.battleField?.playerTeraType).toBe('steel');
    expect(teraOn.state.bag.items?.[TERA_ORB_ITEM_KEY]).toBe(1);

    // Second Terastal in same battle must fail and must NOT consume an extra Tera Orb
    const teraTwice = applyPokemonActionPure(teraOn.state, { type: 'pve_terastallize' });
    expect(teraTwice.ok).toBe(false);
    expect(teraTwice.state.bag.items?.[TERA_ORB_ITEM_KEY]).toBe(1);

    // Poison attack vs Terastallized Steel player deals 0 damage
    const immuneDmg = computeBattleDamage(
      teraOn.state.activeEncounter!,
      { ...teraOn.state.party[0]!, isTerastallized: true, teraType: 'steel' },
      teraOn.state.activeEncounter!.moves[0]!,
      () => 0.5,
    );
    expect(immuneDmg.effectiveness).toBe(0);
    expect(immuneDmg.damage).toBe(0);

    // End-to-end PvE turn also respects Terastal Steel Poison immunity (player takes 0 dmg)
    const afterFight = applyPokemonActionPure(teraOn.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);
    expect(afterFight.ok).toBe(true);
    expect(afterFight.state.party[0]!.hp).toBe(afterFight.state.party[0]!.maxHp);

    expect(TERA_TYPES).toContain(rollInitialTeraType(['dragon'], () => 0.99));
  });

  it('reduces individual EVs via berries and clears all EVs via Fresh-Start Mochi', () => {
    const state = makeTrainerWithStarter('squirtle');
    state.party[0]!.evs = { hp: 25, atk: 252, def: 10, spa: 0, spd: 8, spe: 215 };
    state.bag.berries = { ...(state.bag.berries ?? {}), 'pomeg-berry': 1 };
    state.bag.items = { ...(state.bag.items ?? {}), 'fresh-start-mochi': 1 };

    // Pomeg berry carries healHp in raw JSON too, so ensure EV reduction executes cleanly first
    const berryRes = applyPokemonActionPure(state, {
      type: 'use_bag_item',
      itemKey: 'pomeg-berry',
      partyIndex: 0,
    });
    expect(berryRes.ok).toBe(true);
    expect(berryRes.state.party[0]!.evs?.hp).toBe(15);
    expect(Object.keys(EV_REDUCING_BERRIES)).toHaveLength(6);

    const mochiRes = applyPokemonActionPure(berryRes.state, {
      type: 'reset_pokemon_evs',
      partyIndex: 0,
    });
    expect(mochiRes.ok).toBe(true);
    expect(mochiRes.state.party[0]!.evs).toEqual({
      hp: 0,
      atk: 0,
      def: 0,
      spa: 0,
      spd: 0,
      spe: 0,
    });
    expect(mochiRes.state.bag.items?.['fresh-start-mochi']).toBe(0);
  });

  it('sanitizes and updates custom Pokémon nicknames while supporting blank clear', () => {
    expect(sanitizePokemonNickname('  <Ignis> "Rex" \\ 1234567890  ')).toBe('Ignis Rex 12345678');

    const state = makeTrainerWithStarter('charmander');
    const renamed = applyPokemonActionPure(state, {
      type: 'rename_pokemon',
      partyIndex: 0,
      nickname: '  Flameo  ',
    });
    expect(renamed.ok).toBe(true);
    expect(renamed.state.party[0]!.nickname).toBe('Flameo');

    const cleared = applyPokemonActionPure(renamed.state, {
      type: 'rename_pokemon',
      partyIndex: 0,
      nickname: '   ',
    });
    expect(cleared.ok).toBe(true);
    expect(cleared.state.party[0]!.nickname).toBeUndefined();
  });

  it('activates Poké Radar / Shiny Lure, boosts target odds, and supports Auto-Heal QoL after PvE win', () => {
    const state = makeTrainerWithStarter('charmander');
    state.bag.items = { ...(state.bag.items ?? {}), 'poke-radar': 1 };
    state.party[0]!.level = 12;
    state.party[0]!.atk = 65;
    state.party[0]!.spa = 65;
    state.party[0]!.spe = 65;
    state.party[0]!.hp = 15;
    state.party[0]!.maxHp = 40;
    state.party[0]!.status = 'burn';

    const radarOn = applyPokemonActionPure(state, {
      type: 'activate_radar',
      itemKey: 'poke-radar',
      dexId: 25,
      pokemonName: 'pikachu',
      zoneId: 'route-1',
    });
    expect(radarOn.ok).toBe(true);
    expect(radarOn.state.activeRadar?.dexId).toBe(25);
    expect(radarOn.state.activeRadar?.remainingUses).toBe(10);
    expect(radarOn.state.bag.items?.['poke-radar']).toBe(0);

    // Weighted pool picks boosted target with significantly higher frequency
    const pool = [
      { id: 16, rarity: 'common' as const },
      { id: 19, rarity: 'common' as const },
      { id: 25, rarity: 'common' as const },
    ];
    let pikachuHits = 0;
    let seed = 0;
    for (let i = 0; i < 60; i += 1) {
      const picked = pickWeightedWildIds(
        pool,
        1,
        new Set(['common']),
        () => {
          seed = (seed + 0.173) % 1;
          return seed;
        },
        1,
        { dexId: 25, bonusMult: 8 },
      );
      if (picked[0] === 25) pikachuHits += 1;
    }
    expect(pikachuHits).toBeGreaterThan(35);

    const qolOn = applyPokemonActionPure(radarOn.state, {
      type: 'toggle_qol_setting',
      key: 'autoHealAfterPve',
      value: true,
    });
    expect(qolOn.ok).toBe(true);
    expect(qolOn.state.qolSettings?.autoHealAfterPve).toBe(true);

    const weakWild = makeWildEncounter({ level: 1, hp: 1, maxHp: 1, spe: 5 });
    const started = applyPokemonActionPure(qolOn.state, { type: 'start_pve', encounter: weakWild }).state;
    // Radar decrements on start_pve in matching zone
    expect(started.activeRadar?.remainingUses).toBe(9);

    const won = applyPokemonActionPure(started, { type: 'pve_fight', moveIndex: 0 }, () => 0.1);
    expect(won.ok).toBe(true);
    expect(won.state.activeEncounter).toBeNull();
    // Auto-Heal consumes a bag Potion when lead HP < 65% after PvE victory
    expect(won.state.party[0]!.hp).toBe(won.state.party[0]!.maxHp);
    expect(won.state.bag.potion).toBe(1);
  });

  it('auto-climbs previously cleared Battle Tower floors with Ticket check and strict 1 BP/floor', () => {
    const state = makeTrainerWithStarter('charmander');
    state.defeatedBossZones = [
      'route-1',
      'viridian-forest',
      'cerulean-bay',
      'mt-silver',
      'victory-road',
      'sinnoh-peak',
    ];
    // Give Charizard-tier base stats so grantExpAndLevelUp after F1 preserves strong Lv.120 combat power
    state.party[0]!.name = 'charizard';
    state.party[0]!.dexId = 6;
    state.party[0]!.types = ['fire', 'flying'];
    state.party[0]!.baseStats = { hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100 };
    state.party[0]!.ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    state.party[0]!.evs = { hp: 252, atk: 0, def: 0, spa: 252, spd: 0, spe: 6 };
    state.party[0]!.level = 120;
    state.party[0]!.hp = 480;
    state.party[0]!.maxHp = 480;
    state.party[0]!.atk = 280;
    state.party[0]!.def = 240;
    state.party[0]!.spa = 380;
    state.party[0]!.spd = 260;
    state.party[0]!.spe = 350;
    state.party[0]!.moves = [
      {
        name: 'flamethrower',
        type: 'fire',
        category: 'special',
        power: 95,
        accuracy: 100,
        pp: 15,
        maxPp: 15,
      },
      {
        name: 'dragon-pulse',
        type: 'dragon',
        category: 'special',
        power: 85,
        accuracy: 100,
        pp: 15,
        maxPp: 15,
      },
    ];
    state.battleTowerBest = 6;
    state.battleTowerStreak = 0;
    state.battlePoints = 10;

    // Missing ticket at streak F0 must fail
    const noTicket = applyPokemonActionPure(state, { type: 'auto_climb_tower', maxFloors: 4 });
    expect(noTicket.ok).toBe(false);

    state.bag.items = { ...(state.bag.items ?? {}), [TOWER_TICKET_ITEM_KEY]: 1 };
    const swept = applyPokemonActionPure(state, { type: 'auto_climb_tower', maxFloors: MAX_AUTO_CLIMB_FLOORS }, () => 0.5);
    expect(swept.ok).toBe(true);
    // Clamped to personalBest (F6) and grants strictly 1 BP/floor
    expect(swept.state.battleTowerStreak).toBe(6);
    expect(swept.state.battleTowerBest).toBe(6);
    expect(swept.state.battlePoints).toBe(16);
    expect(swept.state.bag.items?.[TOWER_TICKET_ITEM_KEY]).toBe(0);
  });

  it('computes accurate side-by-side comparison summaries for Party/Box Pokemon', () => {
    const state = makeTrainerWithStarter('bulbasaur');
    state.party[0]!.nickname = 'Sprout';
    state.party[0]!.ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    state.party[0]!.evs = { hp: 252, atk: 0, def: 0, spa: 252, spd: 0, spe: 6 };
    const summary = summarizePokemonCombatMetrics(state.party[0]!);
    expect(summary.displayName).toContain('Sprout');
    expect(summary.ivTotal).toBe(186);
    expect(summary.evTotal).toBe(510);
    expect(summary.estimatedDpsPower).toBeGreaterThan(0);
  });

  it('suggests economical and contextual PokéBalls with blinking highlights without wasting Master Balls', () => {
    const cheapBag = [
      { key: 'redBall', name: 'Red Ball', qty: 10, buyYen: 200, fallbackMult: 1.0 },
      { key: 'greatBall', name: 'Great Ball', qty: 5, buyYen: 600, fallbackMult: 1.5 },
      { key: 'ultra-ball', name: 'Ultra Ball', qty: 4, buyYen: 1200, fallbackMult: 2.0 },
      { key: 'masterBall', name: 'Master Ball', qty: 2, buyYen: Number.MAX_SAFE_INTEGER, fallbackMult: 255 },
    ];

    // 1. Bosses are uncatchable -> zero suggestions/blinking
    const bossSug = suggestOptimalCatchBalls(
      makeWildEncounter({ isBoss: true }),
      cheapBag,
      { battleTurn: 1 },
    );
    expect(bossSug.bestKey).toBeNull();
    expect(bossSug.blinkingKeys).toEqual([]);

    // 2. Weakened common target where Red Ball already hits cap (~95%) -> recommends cheapest Red Ball, keeps Master Ball dark
    const commonWeakSug = suggestOptimalCatchBalls(
      makeWildEncounter({ catchRate: 255, hp: 20, maxHp: 100, rarity: 'common' }),
      cheapBag,
      { battleTurn: 2 },
    );
    expect(commonWeakSug.bestKey).toBe('redBall');
    expect(commonWeakSug.blinkingKeys).toContain('redBall');
    expect(commonWeakSug.blinkingKeys).not.toContain('masterBall');
    expect(commonWeakSug.blinkingKeys).not.toContain('ultra-ball');

    // 3. Turn 1 hard-to-catch Water Pokémon with Quick Ball & Net Ball -> Quick Ball leads and blinks!
    const bagWithSpecials = [
      ...cheapBag,
      { key: 'quick-ball', name: 'Quick Ball', qty: 3, buyYen: 2000, fallbackMult: 3.0 },
      { key: 'net-ball', name: 'Net Ball', qty: 3, buyYen: 1000, fallbackMult: 1.8 },
    ];
    const laprasTurn1 = makeWildEncounter({
      dexId: 131,
      types: ['water', 'ice'],
      catchRate: 45,
      hp: 100,
      maxHp: 100,
      rarity: 'rare',
    });
    const turn1Sug = suggestOptimalCatchBalls(laprasTurn1, bagWithSpecials, { battleTurn: 1 });
    expect(turn1Sug.bestKey).toBe('quick-ball');
    expect(turn1Sug.blinkingKeys).toContain('quick-ball');
    expect(turn1Sug.blinkingKeys).not.toContain('redBall');

    // Turn 2 chipped Lapras -> Net Ball (×3.0 Water/Bug) wins over Quick Ball & blinks
    const turn2Sug = suggestOptimalCatchBalls(
      { ...laprasTurn1, hp: 15 },
      bagWithSpecials,
      { battleTurn: 2 },
    );
    expect(turn2Sug.bestKey).toBe('net-ball');
    expect(turn2Sug.blinkingKeys).toContain('net-ball');

    // 4. Shiny/Legendary at full HP where regular balls have <35% odds -> highlights Master Ball
    const rayquaza = makeWildEncounter({
      dexId: 384,
      types: ['dragon', 'flying'],
      catchRate: 25,
      hp: 300,
      maxHp: 300,
      rarity: 'legendary',
      isShiny: true,
    });
    const legWithMaster = suggestOptimalCatchBalls(rayquaza, cheapBag, { battleTurn: 3 });
    expect(legWithMaster.bestKey).toBe('masterBall');
    expect(legWithMaster.blinkingKeys).toEqual(['masterBall']);

    // Without Master Ball on full-HP Legendary -> advises weakening HP first and does not blink poor 8% balls
    const legNoMaster = suggestOptimalCatchBalls(
      rayquaza,
      cheapBag.filter((b) => b.key !== 'masterBall'),
      { battleTurn: 3 },
    );
    expect(legNoMaster.shouldWeakenFirst).toBe(true);
    expect(legNoMaster.blinkingKeys).toEqual([]);

    // 5. Wild Mythical catch rate is heavily nerfed for non-Master balls while Master Ball remains 100%
    const mythicalFull = makeWildEncounter({
      dexId: 151,
      name: 'mew',
      types: ['psychic'],
      rarity: 'mythical',
      catchRate: 8,
      hp: 400,
      maxHp: 400,
    });
    const mythRedFull = attemptCatchWildPokemon(mythicalFull, 'redBall', () => 0.99, { battleTurn: 2 });
    const mythUltraFull = attemptCatchWildPokemon(mythicalFull, 'ultra-ball', () => 0.99, { battleTurn: 2 });
    expect(mythRedFull.probability).toBeLessThanOrEqual(0.02);
    expect(mythUltraFull.probability).toBeLessThanOrEqual(0.03);

    const mythUltraLow = attemptCatchWildPokemon(
      { ...mythicalFull, hp: 1 },
      'ultra-ball',
      () => 0.99,
      { battleTurn: 5 },
    );
    expect(mythUltraLow.probability).toBeLessThan(0.1);
    const mythMaster = attemptCatchWildPokemon(mythicalFull, 'masterBall', () => 0.99);
    expect(mythMaster.probability).toBe(1);
    expect(mythMaster.caught).toBe(true);
  });
});
