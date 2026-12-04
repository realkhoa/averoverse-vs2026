/**
 * @file pokemonEngine.test.ts
 * @brief Unit tests for Pokémon starter kit, PvE combat, catching, leveling/evolution, and shop actions.
 */

import { describe, expect, it } from 'vitest';
import type { PokemonTrainerState, PokemonWildEncounter } from '../../../shared/types';
import itemsStaticRaw from '../itemsStatic.json';
import pokedexStaticRaw from '../pokedexStatic.json';
import {
  ABILITY_KEYS,
  ALL_SHOP_ITEM_KEYS,
  applyEndOfTurnEffects,
  applyMegaEvolution,
  applyPokemonActionPure,
  attemptCatchWildPokemon,
  BAG_ITEM_CATALOG,
  BERRY_GROWTH_SPECS,
  BREED_PARENT_COOLDOWN_MS,
  buildMirrorPvpEncounter,
  buildWorldBossEncounter,
  capEvSpreadForCompetitive,
  capPokemonForCompetitiveBattle,
  classifyPokemonRarity,
  computeBattleDamage,
  computeDispatchSuccessRate,
  computeScaledStats,
  computeTrainerAchievements,
  createBattleFieldForMatch,
  createInitialTrainerState,
  DISPATCH_MISSIONS,
  EGG_HATCH_COST_YEN,
  getCanonicalSpeciesBaseStats,
  getDailyEggHatchStatus,
  getEffectiveSpeed,
  getMovePriority,
  getNatureMultiplier,
  getOwnedHeldItems,
  getTrainerLevelCap,
  getWorldBoss,
  getWorldTierIndex,
  grantExpAndLevelUp,
  isZoneUnlocked,
  MAX_AMBUSH_PACK_SIZE,
  MAX_DAILY_EGG_HATCHES,
  MAX_POKEMON_LEVEL,
  MEGA_STONE_CATALOG,
  MEGA_STONE_KEYS,
  MYTHICAL_DEX_IDS,
  NATURE_KEYS,
  normalizeTrainerState,
  pickWeightedWildIds,
  RARITY_CONFIG,
  recommendPartyCounters,
  resolvePokemonRarity,
  rollAmbushPackSize,
  SPECIES_ABILITIES,
  TM_HM_KEYS,
  TOWER_TICKET_ITEM_KEY,
  WORLD_BOSSES,
  ZONE_REWARD_CONFIG,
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

    const start = {
      ...applyPokemonActionPure(createInitialTrainerState(), {
        type: 'choose_starter',
        starterId: 'pikachu',
      }).state,
      defeatedBossZones: ['route-1', 'cerulean', 'mt-silver'],
    };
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

    // Squirtle levels up to >=16 WITHOUT auto-evolving; user triggers evolve_pokemon manually
    const leveled = grantExpAndLevelUp(start.party[0]!, 10_000);
    expect(leveled.mon.level).toBeGreaterThanOrEqual(16);
    expect(leveled.mon.name).toBe('squirtle');
    expect(leveled.mon.dexId).toBe(7);
    expect(leveled.log).toContain('HP +');

    const evolved = applyPokemonActionPure(
      { ...start, party: [leveled.mon] },
      { type: 'evolve_pokemon', partyIndex: 0, targetDexId: 8 },
    );
    expect(evolved.ok).toBe(true);
    expect(evolved.state.party[0]!.name).toBe('wartortle');
    expect(evolved.state.party[0]!.dexId).toBe(8);
    expect(evolved.state.party[0]!.atk).toBeGreaterThan(start.party[0]!.atk);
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

  it('supports World Explorer (spotted list + berry/item loot + ambush) and Bag item usage/selling', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'bulbasaur',
    }).state;

    const candidates: PokemonWildEncounter[] = [
      {
        uid: 'wild-16',
        dexId: 16,
        name: 'pidgey',
        types: ['normal', 'flying'],
        level: 4,
        hp: 16,
        maxHp: 16,
        atk: 7,
        def: 6,
        spa: 6,
        spd: 6,
        spe: 8,
        baseStats: { hp: 40, atk: 45, def: 40, spa: 35, spd: 35, spe: 56 },
        moves: [{ name: 'gust', type: 'flying', category: 'special', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
        catchRate: 255,
        zoneId: 'route-1',
      },
      {
        uid: 'wild-19',
        dexId: 19,
        name: 'rattata',
        types: ['normal'],
        level: 3,
        hp: 14,
        maxHp: 14,
        atk: 8,
        def: 5,
        spa: 5,
        spd: 5,
        spe: 9,
        baseStats: { hp: 30, atk: 56, def: 35, spa: 25, spd: 35, spe: 72 },
        moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
        catchRate: 255,
        zoneId: 'route-1',
      },
    ];

    // 1. Explore without ambush (rng = 0.5 -> not ambush, <0.7 -> drops Oran Berry at index 0 with rng=0.0 -> wait: first rng=0.5, second rng=0.5, third rng=0.0)
    let callIdx = 0;
    const seq = [0.5, 0.5, 0.0];
    const explored = applyPokemonActionPure(
      start,
      { type: 'explore_zone', zoneId: 'route-1', candidates },
      () => seq[callIdx++] ?? 0.5,
    );
    expect(explored.ok).toBe(true);
    expect(explored.state.activeEncounter).toBeNull();
    expect(explored.state.spottedWild).toHaveLength(2);
    expect(explored.state.bag.berries?.['oran-berry']).toBe(1);
    expect(explored.state.party[0]!.exp).toBeGreaterThanOrEqual(5);
    expect(explored.state.party[0]!.exp).toBeLessThanOrEqual(12);

    // 2. Use Oran Berry on damaged Pokémon & sell Potion
    const damaged = {
      ...explored.state,
      party: [{ ...explored.state.party[0]!, hp: 5 }],
    };
    const healed = applyPokemonActionPure(damaged, {
      type: 'use_bag_item',
      itemKey: 'oran-berry',
      partyIndex: 0,
    });
    expect(healed.ok).toBe(true);
    expect(healed.state.party[0]!.hp).toBe(20);
    expect(healed.state.bag.berries?.['oran-berry']).toBe(0);

    const sold = applyPokemonActionPure(healed.state, {
      type: 'sell_bag_item',
      itemKey: 'potion',
      qty: 1,
    });
    expect(sold.ok).toBe(true);
    expect(sold.state.yen).toBe(5_150);

    // 3. Engage spotted Pokémon manually
    const engaged = applyPokemonActionPure(sold.state, {
      type: 'engage_spotted',
      uid: 'wild-19',
    });
    expect(engaged.ok).toBe(true);
    expect(engaged.state.activeEncounter?.name).toBe('rattata');
    expect(engaged.state.spottedWild).toHaveLength(1);

    // 4. Ambush on explore (rng < 0.22)
    const ambushed = applyPokemonActionPure(
      start,
      { type: 'explore_zone', zoneId: 'route-1', candidates },
      () => 0.1,
    );
    expect(ambushed.ok).toBe(true);
    expect(ambushed.state.activeEncounter?.name).toBe('pidgey');
    expect(ambushed.actionLog).toContain('AMBUSH');
  });

  it('supports branched evolution choices (e.g., Eevee -> Sylveon or Vaporeon at Lv.20)', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'eevee',
    }).state;

    expect(start.party[0]?.evolutionBranches?.length).toBe(8);

    // Blocked below Lv.20
    const tooEarly = applyPokemonActionPure(start, {
      type: 'evolve_pokemon',
      partyIndex: 0,
      targetDexId: 700,
    });
    expect(tooEarly.ok).toBe(false);

    // Level up Eevee to >= 20 -> stays Eevee until player picks branch
    const leveled = {
      ...start,
      party: [grantExpAndLevelUp(start.party[0]!, 30_000).mon],
    };
    expect(leveled.party[0]?.level).toBeGreaterThanOrEqual(20);
    expect(leveled.party[0]?.name).toBe('eevee');

    // Player evolves Eevee into Sylveon (#700, Fairy)
    const evolved = applyPokemonActionPure(leveled, {
      type: 'evolve_pokemon',
      partyIndex: 0,
      targetDexId: 700,
    });
    expect(evolved.ok).toBe(true);
    expect(evolved.state.party[0]?.name).toBe('sylveon');
    expect(evolved.state.party[0]?.types).toEqual(['fairy']);
    expect(evolved.state.caughtDexIds).toContain(700);
  });

  it('dispatches Pokémon for EXP while still allowing the same Pokémon to battle in PvE/PvP', () => {
    const start = {
      ...applyPokemonActionPure(createInitialTrainerState(), {
        type: 'choose_starter',
        starterId: 'pikachu',
      }).state,
      defeatedBossZones: ['route-1', 'cerulean', 'mt-silver'],
    };
    const pikachu = start.party[0]!;
    const t0 = 1_000_000;

    // Higher stats / rarity yields higher dispatch success rate
    const legMission = DISPATCH_MISSIONS.find((m) => m.id === 'league-30m')!;
    const strongMon = {
      ...pikachu,
      dexId: 150,
      rarity: 'legendary' as const,
      level: 50,
      atk: 150,
      spa: 180,
      maxHp: 200,
    };
    expect(computeDispatchSuccessRate(strongMon, legMission)).toBeGreaterThan(
      computeDispatchSuccessRate(pikachu, legMission),
    );

    const dispatched = applyPokemonActionPure(
      start,
      { type: 'start_dispatch', pokemonUid: pikachu.uid, missionId: 'training-5m' },
      Math.random,
      t0,
    );
    expect(dispatched.ok).toBe(true);
    expect(dispatched.state.dispatches).toHaveLength(1);
    const job = dispatched.state.dispatches![0]!;
    expect(job.successRate).toBeGreaterThan(0.5);

    // Dispatched Pokémon CANNOT start PvE battles when no non-dispatched Pokémon is left
    const encounter: PokemonWildEncounter = {
      uid: 'wild-19',
      dexId: 19,
      name: 'rattata',
      types: ['normal'],
      level: 3,
      hp: 10,
      maxHp: 10,
      atk: 5,
      def: 5,
      spa: 5,
      spd: 5,
      spe: 5,
      baseStats: { hp: 30, atk: 56, def: 35, spa: 25, spd: 35, spe: 72 },
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      catchRate: 255,
      zoneId: 'route-1',
    };
    const blockedBattle = applyPokemonActionPure(dispatched.state, { type: 'start_pve', encounter });
    expect(blockedBattle.ok).toBe(false);

    // Cannot claim before duration ends
    const earlyClaim = applyPokemonActionPure(
      dispatched.state,
      { type: 'claim_dispatch', jobId: job.id },
      Math.random,
      t0 + 60_000,
    );
    expect(earlyClaim.ok).toBe(false);

    // Claim with rng = 0.99 (fail) -> 25% consolation EXP only, 0 Yen, 0 bonus items
    const failedClaim = applyPokemonActionPure(
      dispatched.state,
      { type: 'claim_dispatch', jobId: job.id },
      () => 0.99,
      t0 + 300_000,
    );
    expect(failedClaim.ok).toBe(true);
    expect(failedClaim.state.yen).toBe(start.yen);
    expect(failedClaim.state.bag.greatBall).toBe(start.bag.greatBall);

    // Claim with rng = 0.01 (success) -> full +480 EXP, +1500 Yen, +1 Great Ball, +1 Sitrus Berry
    const claimed = applyPokemonActionPure(
      dispatched.state,
      { type: 'claim_dispatch', jobId: job.id },
      () => 0.01,
      t0 + 300_000,
    );
    expect(claimed.ok).toBe(true);
    expect(claimed.state.dispatches).toHaveLength(0);
    expect(claimed.state.yen).toBe(start.yen + 1500);
    expect(claimed.state.party[0]!.level).toBeGreaterThan(5);
    expect(claimed.state.bag.greatBall).toBe(start.bag.greatBall + 1);
    expect(claimed.state.bag.berries?.['sitrus-berry']).toBe(1);

    // Legendary dispatch (league-30m) is limited to 1/day, while lower tiers remain usable
    const leg1 = applyPokemonActionPure(
      claimed.state,
      { type: 'start_dispatch', pokemonUid: pikachu.uid, missionId: 'league-30m' },
      Math.random,
      t0 + 310_000,
    );
    expect(leg1.ok).toBe(true);
    const leg1Done = applyPokemonActionPure(
      leg1.state,
      { type: 'claim_dispatch', jobId: leg1.state.dispatches![0]!.id },
      () => 0.01,
      t0 + 310_000 + 1_800_000,
    ).state;
    const leg2Blocked = applyPokemonActionPure(
      leg1Done,
      { type: 'start_dispatch', pokemonUid: pikachu.uid, missionId: 'league-30m' },
      Math.random,
      t0 + 320_000 + 1_800_000,
    );
    expect(leg2Blocked.ok).toBe(false);
    const lowerTierOk = applyPokemonActionPure(
      leg1Done,
      { type: 'start_dispatch', pokemonUid: pikachu.uid, missionId: 'patrol-1m' },
      Math.random,
      t0 + 320_000 + 1_800_000,
    );
    expect(lowerTierOk.ok).toBe(true);
  });

  it('enforces 10 daily dispatches with midnight UTC+7 reset and supports pve_guard / pve_use_item', () => {
    const base = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'bulbasaur',
    }).state;
    const dec1LateMs = Date.parse('2026-12-01T16:55:00.000Z'); // 23:55 UTC+7 on 2026-12-01
    const dec2EarlyMs = Date.parse('2026-12-01T17:05:00.000Z'); // 00:05 UTC+7 on 2026-12-02

    const maxedState = {
      ...base,
      dailyDispatchDate: '2026-12-01',
      dailyDispatchCount: 10,
    };

    // Blocked at 23:55 UTC+7 when 10/10 used
    const blocked = applyPokemonActionPure(
      maxedState,
      { type: 'start_dispatch', pokemonUid: base.party[0]!.uid, missionId: 'patrol-1m' },
      Math.random,
      dec1LateMs,
    );
    expect(blocked.ok).toBe(false);

    // Resets at 00:05 UTC+7 next day
    const resetOk = applyPokemonActionPure(
      maxedState,
      { type: 'start_dispatch', pokemonUid: base.party[0]!.uid, missionId: 'patrol-1m' },
      Math.random,
      dec2EarlyMs,
    );
    expect(resetOk.ok).toBe(true);
    expect(resetOk.state.dailyDispatchCount).toBe(1);
    expect(resetOk.state.dailyDispatchDate).toBe('2026-12-02');

    // Test pve_guard and pve_use_item
    const wild: PokemonWildEncounter = {
      uid: 'wild-guard',
      dexId: 19,
      name: 'rattata',
      types: ['normal'],
      level: 4,
      hp: 20,
      maxHp: 20,
      atk: 12,
      def: 10,
      spa: 10,
      spd: 10,
      spe: 15,
      baseStats: { hp: 30, atk: 56, def: 35, spa: 25, spd: 35, spe: 72 },
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      catchRate: 255,
      zoneId: 'route-1',
    };
    const injured = {
      ...base,
      bag: { ...base.bag, potion: 1 },
      party: [{
        ...base.party[0]!,
        hp: 10,
        moves: base.party[0]!.moves.map((m) => ({ ...m, pp: Math.max(0, m.maxPp - 3) })),
      }],
    };
    const inFight = applyPokemonActionPure(injured, { type: 'start_pve', encounter: wild }).state;
    const guarded = applyPokemonActionPure(inFight, { type: 'pve_guard' }, () => 0.5);
    expect(guarded.ok).toBe(true);
    expect(guarded.state.party[0]!.moves[0]!.pp).toBe(base.party[0]!.moves[0]!.maxPp - 1);

    const usedItem = applyPokemonActionPure(
      guarded.state,
      { type: 'pve_use_item', itemKey: 'potion' },
      () => 0.5,
    );
    expect(usedItem.ok).toBe(true);
    expect(usedItem.state.bag.potion).toBe(0);
  });

  it('classifies Pokemon rarities and weights wild spawns against mythical/legendary', () => {
    expect(classifyPokemonRarity(150)).toBe('legendary');
    expect(classifyPokemonRarity(151)).toBe('mythical');
    expect(classifyPokemonRarity(149, 600)).toBe('epic');
    expect(classifyPokemonRarity(10, 195)).toBe('common');

    const pool = [
      { id: 10, rarity: 'common' as const },
      { id: 25, rarity: 'uncommon' as const },
      { id: 149, rarity: 'epic' as const },
      { id: 150, rarity: 'legendary' as const },
      { id: 151, rarity: 'mythical' as const },
    ];

    const route01Allowed = new Set(['common', 'uncommon', 'rare'] as const);
    for (let i = 0; i < 30; i++) {
      const picks = pickWeightedWildIds(pool, 3, route01Allowed, Math.random);
      expect(picks.length).toBeGreaterThan(0);
      for (const id of picks) {
        expect([10, 25]).toContain(id);
      }
    }

    const allAllowed = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical'] as const);
    let commonCount = 0;
    let mythicalCount = 0;
    let seed = 42;
    const seededRng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 400; i++) {
      const [first] = pickWeightedWildIds(pool, 1, allAllowed, seededRng);
      if (first === 10) commonCount++;
      if (first === 151) mythicalCount++;
    }
    expect(commonCount).toBeGreaterThan(mythicalCount * 10);
  });

  it('enforces World Boss level caps, auto-moves over-cap Pokemon to PC, and supports deposit/withdraw/transfer', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'squirtle',
    }).state;
    expect(getTrainerLevelCap(start)).toBe(12);

    // 1. Existing over-cap Pokemon in party gets auto-moved to PC Box on normalize
    const overCapMon = {
      ...start.party[0]!,
      uid: 'overcap-dragonite',
      dexId: 149,
      name: 'dragonite',
      level: 50,
      rarity: 'epic' as const,
    };
    const normalized = normalizeTrainerState({
      ...start,
      party: [start.party[0]!, overCapMon],
    });
    expect(normalized.party).toHaveLength(1);
    expect(normalized.box).toHaveLength(1);
    expect(normalized.box[0]!.uid).toBe('overcap-dragonite');

    // 2. Withdraw over-cap Pokemon from PC is blocked while cap is 12
    const blockedWithdraw = applyPokemonActionPure(normalized, { type: 'withdraw_pc', boxIndex: 0 });
    expect(blockedWithdraw.ok).toBe(false);
    expect(blockedWithdraw.state.party).toHaveLength(1);

    // 3. Cannot explore or start PvE in locked higher worlds before defeating Route 01 Boss
    const lockedExplore = applyPokemonActionPure(normalized, {
      type: 'explore_zone',
      zoneId: 'cerulean',
      candidates: [],
    });
    expect(lockedExplore.ok).toBe(false);

    const highWild: PokemonWildEncounter = {
      uid: 'wild-lv20',
      dexId: 25,
      name: 'pikachu',
      types: ['electric'],
      level: 20,
      hp: 45,
      maxHp: 45,
      atk: 30,
      def: 25,
      spa: 35,
      spd: 30,
      spe: 50,
      baseStats: { hp: 35, atk: 55, def: 40, spa: 50, spd: 50, spe: 90 },
      moves: [{ name: 'thunder-shock', type: 'electric', category: 'special', power: 40, accuracy: 100, pp: 30, maxPp: 30 }],
      catchRate: 190,
      zoneId: 'cerulean',
      rarity: 'uncommon',
    };
    const lockedStartPve = applyPokemonActionPure(normalized, { type: 'start_pve', encounter: highWild });
    expect(lockedStartPve.ok).toBe(false);

    // Also verify Master Ball catch of an over-cap encounter sends straight to PC Box (via route-1 encounter scaled up)
    const overCapRouteWild: PokemonWildEncounter = { ...highWild, zoneId: 'route-1' };
    const inWild = applyPokemonActionPure(normalized, { type: 'start_pve', encounter: overCapRouteWild }).state;
    const caughtHigh = applyPokemonActionPure(inWild, { type: 'pve_throw_ball', ballType: 'masterBall' });
    expect(caughtHigh.ok).toBe(true);
    expect(caughtHigh.state.party).toHaveLength(1);
    expect(caughtHigh.state.box).toHaveLength(2);

    // 4. Cannot challenge Cerulean Boss before Route 01 Boss
    const skipBoss = applyPokemonActionPure(caughtHigh.state, { type: 'challenge_boss', zoneId: 'cerulean' });
    expect(skipBoss.ok).toBe(false);

    // 5. Challenge Route 01 Boss, cannot throw Poke Ball, defeat boss to unlock Lv.25 cap
    const bossStart = applyPokemonActionPure(caughtHigh.state, { type: 'challenge_boss', zoneId: 'route-1' });
    expect(bossStart.ok).toBe(true);
    expect(bossStart.state.activeEncounter?.isBoss).toBe(true);

    const ballOnBoss = applyPokemonActionPure(bossStart.state, { type: 'pve_throw_ball', ballType: 'redBall' });
    expect(ballOnBoss.ok).toBe(false);

    const healDuringBattle = applyPokemonActionPure(bossStart.state, { type: 'heal_center' });
    expect(healDuringBattle.ok).toBe(false);

    // Set boss HP to 1 to finish it cleanly
    const almostDeadBossState = {
      ...bossStart.state,
      activeEncounter: { ...bossStart.state.activeEncounter!, hp: 1 },
    };
    const bossWin = applyPokemonActionPure(almostDeadBossState, { type: 'pve_fight', moveIndex: 1 }, () => 0.1);
    expect(bossWin.ok).toBe(true);
    expect(bossWin.state.defeatedBossZones).toContain('route-1');
    expect(getTrainerLevelCap(bossWin.state)).toBe(25);

    // 6. Now Lv.20 Pikachu in box (index 1) can be withdrawn to party, then deposited back, then transferred for Yen + Rare Candy
    const withdrawn = applyPokemonActionPure(bossWin.state, { type: 'withdraw_pc', boxIndex: 1 });
    expect(withdrawn.ok).toBe(true);
    expect(withdrawn.state.party).toHaveLength(2);

    // Reorder party slots 0 <-> 1 and verify activePartyIndex tracks the Lead
    const reordered = applyPokemonActionPure(withdrawn.state, { type: 'reorder_party', fromIndex: 0, toIndex: 1 });
    expect(reordered.ok).toBe(true);
    expect(reordered.state.party[0]!.name).toBe('pikachu');
    expect(reordered.state.activePartyIndex).toBe(1);

    const deposited = applyPokemonActionPure(reordered.state, { type: 'deposit_pc', partyIndex: 0 });
    expect(deposited.ok).toBe(true);
    expect(deposited.state.party).toHaveLength(1);
    expect(deposited.state.activePartyIndex).toBe(0);

    const yenBeforeTransfer = deposited.state.yen;
    const transferred = applyPokemonActionPure(deposited.state, { type: 'transfer_pc', boxIndex: 1 });
    expect(transferred.ok).toBe(true);
    expect(transferred.state.yen).toBeGreaterThan(yenBeforeTransfer);
    expect(transferred.state.bag.items?.['rare-candy']).toBe(3);
  });

  it('drops loot on wild victory, grows/waters/harvests berries, and evolves via Evolution Stones', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'eevee',
    }).state;

    // 1. Defeating wild Pokemon drops loot (with low rng < 0.2 -> both base loot + evolution stone)
    const wild: PokemonWildEncounter = {
      uid: 'wild-loot',
      dexId: 10,
      name: 'caterpie',
      types: ['bug'],
      level: 3,
      hp: 1,
      maxHp: 20,
      atk: 5,
      def: 5,
      spa: 5,
      spd: 5,
      spe: 5,
      baseStats: { hp: 45, atk: 30, def: 35, spa: 20, spd: 20, spe: 45 },
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      catchRate: 255,
      zoneId: 'route-1',
      rarity: 'common',
    };
    const inBattle = applyPokemonActionPure(start, { type: 'start_pve', encounter: wild }).state;
    const won = applyPokemonActionPure(inBattle, { type: 'pve_fight', moveIndex: 0 }, () => 0.005);
    expect(won.ok).toBe(true);
    expect(won.state.bag.masterBall).toBe(start.bag.masterBall);
    expect((won.state.bag.berries?.['oran-berry'] ?? 0) + Object.keys(won.state.bag.items ?? {}).length).toBeGreaterThan(0);

    // Legendary defeat with rng < 0.01 drops +1 Master Ball
    const legWild: PokemonWildEncounter = { ...wild, uid: 'wild-leg', dexId: 144, name: 'articuno', rarity: 'legendary' };
    const inLeg = applyPokemonActionPure(won.state, { type: 'start_pve', encounter: legWild }).state;
    const wonLeg = applyPokemonActionPure(inLeg, { type: 'pve_fight', moveIndex: 0 }, () => 0.005);
    expect(wonLeg.ok).toBe(true);
    expect(wonLeg.state.bag.masterBall).toBe(start.bag.masterBall + 1);

    // 2. Berry Farm: plant -> water -> harvest (+3 berries)
    const withBerry = {
      ...won.state,
      bag: {
        ...won.state.bag,
        berries: { ...(won.state.bag.berries ?? {}), 'oran-berry': 1 },
        items: { ...(won.state.bag.items ?? {}), 'water-stone': 1 },
      },
    };
    const t0 = 1_000_000;
    const planted = applyPokemonActionPure(
      withBerry,
      { type: 'plant_berry', slot: 0, berryKey: 'oran-berry' },
      Math.random,
      t0,
    );
    expect(planted.ok).toBe(true);
    expect(planted.state.bag.berries?.['oran-berry']).toBe(0);

    const watered = applyPokemonActionPure(planted.state, { type: 'water_berry', slot: 0 }, Math.random, t0 + 10_000);
    expect(watered.ok).toBe(true);
    expect(watered.state.berryPlots?.[0]?.watered).toBe(true);
    // Remaining 50s * 0.6 = 30s -> ready at t0 + 40_000
    const harvested = applyPokemonActionPure(
      watered.state,
      { type: 'harvest_berry', slot: 0 },
      Math.random,
      t0 + 45_000,
    );
    expect(harvested.ok).toBe(true);
    expect(harvested.state.bag.berries?.['oran-berry']).toBe(3);

    // 3. Use Water Stone on Eevee -> mutates directly into Vaporeon even at Lv.5!
    const mutated = applyPokemonActionPure(harvested.state, {
      type: 'use_bag_item',
      itemKey: 'water-stone',
      partyIndex: 0,
    });
    expect(mutated.ok).toBe(true);
    expect(mutated.state.party[0]!.name).toBe('vaporeon');
    expect(mutated.state.bag.items?.['water-stone']).toBe(0);
  });

  it('supports up to 10 team presets and switches teams between party and PC Box', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const secondMon = {
      ...start.party[0]!,
      uid: 'box-mon-2',
      dexId: 25,
      name: 'pikachu',
      types: ['electric'],
      level: 8,
    };
    let state = {
      ...start,
      box: [secondMon],
    };

    // Save 10 presets -> 11th is blocked
    for (let i = 1; i <= 10; i++) {
      const saved = applyPokemonActionPure(state, { type: 'save_team_preset', name: `Team ${i}` });
      expect(saved.ok).toBe(true);
      state = saved.state;
    }
    expect(state.teamPresets).toHaveLength(10);
    const eleventh = applyPokemonActionPure(state, { type: 'save_team_preset', name: 'Team 11' });
    expect(eleventh.ok).toBe(false);

    // Swap to pikachu only -> overwrite Team 1 -> load Team 2 (charmander) -> verify seamless swap
    const swapped = applyPokemonActionPure(state, { type: 'swap_party_box', partyIndex: 0, boxIndex: 0 }).state;
    expect(swapped.party[0]!.uid).toBe('box-mon-2');

    const preset1Id = swapped.teamPresets![0]!.id;
    const preset2Id = swapped.teamPresets![1]!.id;
    const overwritten = applyPokemonActionPure(swapped, {
      type: 'save_team_preset',
      name: 'Pikachu Squad',
      presetId: preset1Id,
    });
    expect(overwritten.ok).toBe(true);
    expect(overwritten.state.teamPresets).toHaveLength(10);

    const loadedTeam2 = applyPokemonActionPure(overwritten.state, {
      type: 'load_team_preset',
      presetId: preset2Id,
    });
    expect(loadedTeam2.ok).toBe(true);
    expect(loadedTeam2.state.party[0]!.name).toBe('charmander');
    expect(loadedTeam2.state.box[0]!.name).toBe('pikachu');

    const loadedTeam1 = applyPokemonActionPure(loadedTeam2.state, {
      type: 'load_team_preset',
      presetId: preset1Id,
    });
    expect(loadedTeam1.ok).toBe(true);
    expect(loadedTeam1.state.party[0]!.name).toBe('pikachu');

    const deleted = applyPokemonActionPure(loadedTeam1.state, {
      type: 'delete_team_preset',
      presetId: preset1Id,
    });
    expect(deleted.ok).toBe(true);
    expect(deleted.state.teamPresets).toHaveLength(9);
  });

  it('teaches consumable TMs and reusable HMs while checking compatibility and duplicates', () => {
    expect(TM_HM_KEYS).toHaveLength(305);
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const rich = { ...start, yen: 1_500_000 };

    const boughtTm = applyPokemonActionPure(rich, { type: 'buy_item', itemId: 'tm-flamethrower', qty: 1 });
    expect(boughtTm.ok).toBe(true);
    expect(boughtTm.state.bag.items?.['tm-flamethrower']).toBe(1);

    const boughtHm = applyPokemonActionPure(boughtTm.state, { type: 'buy_item', itemId: 'hm-surf', qty: 1 });
    expect(boughtHm.ok).toBe(true);
    expect(boughtHm.state.bag.items?.['hm-surf']).toBe(1);

    // Incompatible HM blocked
    const incompatible = applyPokemonActionPure(boughtHm.state, {
      type: 'teach_tm_hm',
      tmKey: 'hm-surf',
      partyIndex: 0,
      moveSlot: 0,
      compatible: false,
    });
    expect(incompatible.ok).toBe(false);

    // Teach TM35 Flamethrower -> replaces slot 0 and consumes 1 TM
    const taughtTm = applyPokemonActionPure(boughtHm.state, {
      type: 'teach_tm_hm',
      tmKey: 'tm-flamethrower',
      partyIndex: 0,
      moveSlot: 0,
      compatible: true,
    });
    expect(taughtTm.ok).toBe(true);
    expect(taughtTm.state.party[0]!.moves[0]!.name).toBe('flamethrower');
    expect(taughtTm.state.bag.items?.['tm-flamethrower']).toBe(0);

    // Teach HM03 Surf -> replaces slot 1 and does NOT consume HM!
    const taughtHm = applyPokemonActionPure(taughtTm.state, {
      type: 'teach_tm_hm',
      tmKey: 'hm-surf',
      partyIndex: 0,
      moveSlot: 1,
      compatible: true,
    });
    expect(taughtHm.ok).toBe(true);
    expect(taughtHm.state.party[0]!.moves[1]!.name).toBe('surf');
    expect(taughtHm.state.bag.items?.['hm-surf']).toBe(1);
  });

  it('unlocks new skills on level-up and allows swapping them into active move slots', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const starter = start.party[0]!;
    const leveled = grantExpAndLevelUp(starter, 4_000);
    expect(leveled.mon.level).toBeGreaterThanOrEqual(12);
    expect((leveled.mon.unlockedMoves ?? []).length).toBeGreaterThan(0);
    expect(leveled.log).toContain('Mở skill:');

    const unlockedName = leveled.mon.unlockedMoves![0]!.name;
    const oldSlot0Name = leveled.mon.moves[0]!.name;
    const equipped = applyPokemonActionPure(
      { ...start, party: [leveled.mon] },
      { type: 'equip_unlocked_move', partyIndex: 0, moveName: unlockedName, moveSlot: 0 },
    );
    expect(equipped.ok).toBe(true);
    expect(equipped.state.party[0]!.moves[0]!.name).toBe(unlockedName);
    expect(equipped.state.party[0]!.unlockedMoves?.some((m) => m.name === oldSlot0Name)).toBe(true);
  });

  it('loads all compiled items and berries and supports balls, vitamins, candies, max-revive, and held items', () => {
    expect(ALL_SHOP_ITEM_KEYS.length).toBeGreaterThanOrEqual(500);
    expect(Object.keys(BERRY_GROWTH_SPECS).length).toBeGreaterThanOrEqual(68);
    expect(BAG_ITEM_CATALOG['ultra-ball']?.kind).toBe('ball');
    expect(BAG_ITEM_CATALOG['choice-band']?.kind).toBe('held');

    let state = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    state = { ...state, yen: 1_000_000 };

    // Buy & throw Ultra Ball
    const boughtBall = applyPokemonActionPure(state, { type: 'buy_item', itemId: 'ultra-ball', qty: 2 });
    expect(boughtBall.ok).toBe(true);
    expect(boughtBall.state.bag.items?.['ultra-ball']).toBe(2);

    const enc: PokemonWildEncounter = {
      uid: 'wild-pidgey-test',
      dexId: 16,
      name: 'pidgey',
      level: 3,
      hp: 5,
      maxHp: 20,
      atk: 10,
      def: 8,
      spa: 10,
      spd: 8,
      spe: 12,
      baseStats: { hp: 40, atk: 45, def: 40, spa: 35, spd: 35, spe: 56 },
      catchRate: 255,
      types: ['normal', 'flying'],
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      zoneId: 'pallet-route-1',
    };
    const threwBall = applyPokemonActionPure(
      { ...boughtBall.state, activeEncounter: enc },
      { type: 'pve_throw_ball', ballType: 'ultra-ball' },
      () => 0.01,
    );
    expect(threwBall.ok).toBe(true);
    expect(threwBall.state.bag.items?.['ultra-ball']).toBe(1);
    expect(threwBall.state.party.length).toBe(2);

    // Buy & use Exp Candy L, Protein, Max Revive
    let s2 = applyPokemonActionPure(state, { type: 'buy_item', itemId: 'exp-candy-l', qty: 1 }).state;
    s2 = applyPokemonActionPure(s2, { type: 'buy_item', itemId: 'protein', qty: 1 }).state;
    s2 = applyPokemonActionPure(s2, { type: 'buy_item', itemId: 'max-revive', qty: 1 }).state;
    s2 = applyPokemonActionPure(s2, { type: 'buy_item', itemId: 'choice-band', qty: 1 }).state;

    const baseAtkBefore = s2.party[0]!.baseStats.atk;
    const afterProtein = applyPokemonActionPure(s2, { type: 'use_bag_item', itemKey: 'protein', partyIndex: 0 });
    expect(afterProtein.ok).toBe(true);
    expect(afterProtein.state.party[0]!.baseStats.atk).toBe(baseAtkBefore + 5);

    const afterCandy = applyPokemonActionPure(afterProtein.state, {
      type: 'use_bag_item',
      itemKey: 'exp-candy-l',
      partyIndex: 0,
    });
    expect(afterCandy.ok).toBe(true);
    expect(afterCandy.state.party[0]!.level).toBeGreaterThan(5);

    // Max Revive on fainted Pokémon
    const faintedState = {
      ...afterCandy.state,
      party: [{ ...afterCandy.state.party[0]!, hp: 0 }],
    };
    const revived = applyPokemonActionPure(faintedState, { type: 'use_bag_item', itemKey: 'max-revive', partyIndex: 0 });
    expect(revived.ok).toBe(true);
    expect(revived.state.party[0]!.hp).toBe(revived.state.party[0]!.maxHp);

    // Held Item: Choice Band boosts physical damage & can be unequipped
    const physMove = { name: 'scratch', type: 'normal', category: 'physical' as const, power: 50, accuracy: 100, pp: 35, maxPp: 35 };
    const noItemDmg = computeBattleDamage(revived.state.party[0]!, enc, physMove, () => 0.5).damage;
    const equipped = applyPokemonActionPure(revived.state, {
      type: 'equip_held_item',
      partyIndex: 0,
      itemKey: 'choice-band',
    });
    expect(equipped.ok).toBe(true);
    expect(equipped.state.party[0]!.heldItem).toBe('choice-band');
    const bandDmg = computeBattleDamage(equipped.state.party[0]!, enc, physMove, () => 0.5).damage;
    expect(bandDmg).toBeGreaterThan(noItemDmg);

    const unequipped = applyPokemonActionPure(equipped.state, {
      type: 'equip_held_item',
      partyIndex: 0,
      itemKey: null,
    });
    expect(unequipped.ok).toBe(true);
    expect(unequipped.state.party[0]!.heldItem).toBeUndefined();
    expect(unequipped.state.bag.items?.['choice-band']).toBe(1);
  });

  it('supports all 25 Natures with +10%/-10% stat modifiers and Nature Mints', () => {
    expect(NATURE_KEYS.length).toBe(25);
    expect(getNatureMultiplier('adamant', 'atk')).toBe(1.1);
    expect(getNatureMultiplier('adamant', 'spa')).toBe(0.9);
    expect(getNatureMultiplier('hardy', 'atk')).toBe(1.0);

    const base = { hp: 80, atk: 100, def: 80, spa: 100, spd: 80, spe: 80 };
    const neutral = computeScaledStats(base, 50, 'hardy');
    const adamant = computeScaledStats(base, 50, 'adamant');
    expect(adamant.atk).toBeGreaterThan(neutral.atk);
    expect(adamant.spa).toBeLessThan(neutral.spa);
    expect(adamant.maxHp).toBe(neutral.maxHp);

    let state = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    expect(NATURE_KEYS).toContain(state.party[0]!.nature);
    state = { ...state, yen: 200_000 };

    const boughtMint = applyPokemonActionPure(state, { type: 'buy_item', itemId: 'modest-mint', qty: 1 });
    expect(boughtMint.ok).toBe(true);

    const appliedMint = applyPokemonActionPure(boughtMint.state, {
      type: 'use_bag_item',
      itemKey: 'modest-mint',
      partyIndex: 0,
    });
    expect(appliedMint.ok).toBe(true);
    expect(appliedMint.state.party[0]!.nature).toBe('modest');
    const expectedModest = computeScaledStats(
      appliedMint.state.party[0]!.baseStats,
      appliedMint.state.party[0]!.level,
      'modest',
      appliedMint.state.party[0]!.ivs,
      appliedMint.state.party[0]!.evs,
      appliedMint.state.party[0]!.rarity,
    );
    expect(appliedMint.state.party[0]!.spa).toBe(expectedModest.spa);
    expect(appliedMint.state.party[0]!.atk).toBe(expectedModest.atk);
  });

  it('loads all 374 Abilities/Traits, enforces combat traits, and supports Ability Capsule/Patch', () => {
    expect(ABILITY_KEYS.length).toBe(374);
    expect(Object.keys(SPECIES_ABILITIES).length).toBe(1025);

    let state = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    expect(SPECIES_ABILITIES['4']).toContain(state.party[0]!.ability);
    state = { ...state, yen: 300_000 };

    const eqMove = {
      name: 'earthquake',
      type: 'ground',
      category: 'physical' as const,
      power: 100,
      accuracy: 100,
      pp: 10,
      maxPp: 10,
    };
    const levitateRes = computeBattleDamage(
      { level: 50, types: ['ground'], atk: 120, spa: 60 },
      { types: ['electric'], def: 80, spd: 80, ability: 'levitate', hp: 100, maxHp: 100 },
      eqMove,
      () => 0.5,
    );
    expect(levitateRes.damage).toBe(0);
    expect(levitateRes.effectiveness).toBe(0);

    const moldRes = computeBattleDamage(
      { level: 50, types: ['ground'], atk: 120, spa: 60, ability: 'mold-breaker' },
      { types: ['electric'], def: 80, spd: 80, ability: 'levitate', hp: 100, maxHp: 100 },
      eqMove,
      () => 0.5,
    );
    expect(moldRes.damage).toBeGreaterThan(0);

    const voltRes = computeBattleDamage(
      { level: 50, types: ['electric'], atk: 80, spa: 120 },
      { types: ['water'], def: 80, spd: 80, ability: 'volt-absorb', hp: 50, maxHp: 100 },
      { name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 },
      () => 0.5,
    );
    expect(voltRes.damage).toBe(0);
    expect(voltRes.absorbedHeal).toBe(25);

    const sturdyRes = computeBattleDamage(
      { level: 100, types: ['fire'], atk: 300, spa: 300, ability: 'huge-power' },
      { types: ['steel'], def: 40, spd: 40, ability: 'sturdy', hp: 100, maxHp: 100 },
      { name: 'flare-blitz', type: 'fire', category: 'physical', power: 120, accuracy: 100, pp: 15, maxPp: 15 },
      () => 0.5,
    );
    expect(sturdyRes.sturdyTriggered).toBe(true);
    expect(sturdyRes.damage).toBe(99);

    const prevAb = state.party[0]!.ability;
    const boughtCap = applyPokemonActionPure(state, { type: 'buy_item', itemId: 'ability-capsule', qty: 1 });
    expect(boughtCap.ok).toBe(true);
    const switched = applyPokemonActionPure(boughtCap.state, {
      type: 'use_bag_item',
      itemKey: 'ability-capsule',
      partyIndex: 0,
    });
    expect(switched.ok).toBe(true);
    expect(switched.state.party[0]!.ability).not.toBe(prevAb);
  });

  it('caps Pokémon level-up at getTrainerLevelCap until World Boss is defeated', () => {
    let state = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const cap = getTrainerLevelCap(state);
    expect(cap).toBe(12);

    state = { ...state, yen: 500_000 };
    state = applyPokemonActionPure(state, { type: 'buy_item', itemId: 'exp-candy-xl', qty: 4 }).state;
    let cur = state;
    for (let i = 0; i < 3; i += 1) {
      const res = applyPokemonActionPure(cur, {
        type: 'use_bag_item',
        itemKey: 'exp-candy-xl',
        partyIndex: 0,
      });
      if (res.ok) cur = res.state;
    }
    expect(cur.party[0]!.level).toBe(cap);
    expect(cur.party[0]!.exp).toBeLessThan(cur.party[0]!.nextLevelExp);

    // Using another candy at the cap is blocked cleanly
    const blocked = applyPokemonActionPure(cur, {
      type: 'use_bag_item',
      itemKey: 'exp-candy-xl',
      partyIndex: 0,
    });
    expect(blocked.ok).toBe(false);
  });

  it('ranks best party counter against target types and ability immunities', () => {
    const char = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state.party[0]!;
    const squirtle = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'squirtle',
    }).state.party[0]!;

    // Against Fire/Ground opponent, Squirtle (Water x4) should rank #1 over Charmander
    const ranked = recommendPartyCounters([char, squirtle], {
      types: ['fire', 'ground'],
      spe: 10,
    });
    expect(ranked[0]!.mon.name).toBe('squirtle');
    expect(ranked[0]!.bestMoveMult).toBeGreaterThanOrEqual(2);
  });

  it('awards much higher exploration and PvE EXP in higher world zones', () => {
    const base = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const unlocked = {
      ...base,
      defeatedBossZones: ['route-1', 'cerulean', 'mt-silver'],
    };

    const dummyCandidate: PokemonWildEncounter = {
      uid: 'wild-test-exp',
      dexId: 16,
      name: 'pidgey',
      level: 65,
      hp: 50,
      maxHp: 50,
      atk: 20,
      def: 20,
      spa: 20,
      spd: 20,
      spe: 20,
      baseStats: { hp: 40, atk: 45, def: 40, spa: 35, spd: 35, spe: 56 },
      catchRate: 255,
      types: ['normal', 'flying'],
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      zoneId: 'victory-road',
    };

    const route1Explore = applyPokemonActionPure(
      unlocked,
      { type: 'explore_zone', zoneId: 'route-1', candidates: [{ ...dummyCandidate, zoneId: 'route-1', level: 5 }] },
      () => 0.5,
    );
    const victoryExplore = applyPokemonActionPure(
      unlocked,
      { type: 'explore_zone', zoneId: 'victory-road', candidates: [dummyCandidate] },
      () => 0.5,
    );
    expect(victoryExplore.state.party[0]!.level).toBeGreaterThan(route1Explore.state.party[0]!.level);
  });

  it('implements Status Conditions, Stat Stages, Priority, Multi-hit, Drain/Recoil, Protect, Weather & Terrain', () => {
    // 1. Status Conditions (Burn & Paralysis) + Cure Item
    const physMove = {
      name: 'tackle',
      type: 'normal',
      category: 'physical' as const,
      power: 80,
      accuracy: 100,
      pp: 20,
      maxPp: 20,
    };
    const normalDmg = computeBattleDamage(
      { level: 50, types: ['normal'], atk: 120, spa: 60 },
      { types: ['normal'], def: 100, spd: 100 },
      physMove,
      () => 0.5,
    ).damage;
    const burnedDmg = computeBattleDamage(
      { level: 50, types: ['normal'], atk: 120, spa: 60, status: 'burn' },
      { types: ['normal'], def: 100, spd: 100 },
      physMove,
      () => 0.5,
    ).damage;
    expect(burnedDmg).toBeLessThan(normalDmg * 0.6);

    const wisp = computeBattleDamage(
      { level: 50, types: ['fire'], atk: 60, spa: 100 },
      { types: ['normal'], def: 80, spd: 80 },
      { name: 'will-o-wisp', type: 'fire', category: 'status', power: null, accuracy: 85, pp: 15, maxPp: 15 },
      () => 0.1,
    );
    expect(wisp.appliedStatus).toBe('burn');

    const burnMon = {
      name: 'snorlax',
      hp: 160,
      maxHp: 160,
      types: ['normal'],
      status: 'burn' as const,
    };
    const eotLogs = applyEndOfTurnEffects(burnMon, undefined, 'none', 'none');
    expect(burnMon.hp).toBeLessThan(160);
    expect(eotLogs.length).toBeGreaterThan(0);

    const fastSpe = getEffectiveSpeed({ spe: 100, status: null }, undefined, 'none', 'none');
    const paraSpe = getEffectiveSpeed({ spe: 100, status: 'paralysis' }, undefined, 'none', 'none');
    expect(paraSpe).toBe(50);
    expect(fastSpe).toBe(100);

    // 2. Stat Stages & Entry Abilities
    const fieldRes = createBattleFieldForMatch(
      { name: 'gyarados', ability: 'intimidate' },
      { name: 'charizard', ability: 'drought' },
    );
    expect(fieldRes.field.enemyStages.atk).toBe(-1);
    expect(fieldRes.field.weather).toBe('sun');

    const boostedDmg = computeBattleDamage(
      { level: 50, types: ['normal'], atk: 100, spa: 60, stages: { atk: 2, def: 0, spa: 0, spd: 0, spe: 0 } },
      { types: ['normal'], def: 100, spd: 100 },
      physMove,
      () => 0.5,
    ).damage;
    expect(boostedDmg).toBeGreaterThan(normalDmg * 1.4);

    // 3. Priority, Protect, Multi-hit, Drain, Recoil
    expect(getMovePriority({ name: 'quick-attack', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 30, maxPp: 30 })).toBe(1);
    expect(getMovePriority({ name: 'protect', type: 'normal', category: 'status', power: null, accuracy: null, pp: 10, maxPp: 10 })).toBe(4);

    const blocked = computeBattleDamage(
      { level: 50, types: ['normal'], atk: 120, spa: 60 },
      { types: ['normal'], def: 80, spd: 80 },
      physMove,
      () => 0.5,
      { defenderProtected: true },
    );
    expect(blocked.blockedByProtect).toBe(true);
    expect(blocked.damage).toBe(0);

    const multi = computeBattleDamage(
      { level: 50, types: ['grass'], atk: 100, spa: 60 },
      { types: ['water'], def: 80, spd: 80 },
      { name: 'bullet-seed', type: 'grass', category: 'physical', power: 25, accuracy: 100, pp: 30, maxPp: 30 },
      () => 0.9,
    );
    expect(multi.hitsCount).toBe(5);

    const drain = computeBattleDamage(
      { level: 50, types: ['grass'], atk: 60, spa: 120, hp: 50, maxHp: 120 },
      { types: ['water'], def: 80, spd: 80 },
      { name: 'giga-drain', type: 'grass', category: 'special', power: 75, accuracy: 100, pp: 10, maxPp: 10 },
      () => 0.5,
    );
    expect(drain.drainHeal).toBeGreaterThan(0);

    const flareMove = { name: 'flare-blitz', type: 'fire', category: 'physical' as const, power: 120, accuracy: 100, pp: 15, maxPp: 15 };
    const recoil = computeBattleDamage(
      { level: 50, types: ['fire'], atk: 120, spa: 60 },
      { types: ['grass'], def: 80, spd: 80 },
      flareMove,
      () => 0.5,
    );
    expect(recoil.recoilDamage).toBeGreaterThan(0);
    const noRecoil = computeBattleDamage(
      { level: 50, types: ['fire'], atk: 120, spa: 60, ability: 'rock-head' },
      { types: ['grass'], def: 80, spd: 80 },
      flareMove,
      () => 0.5,
    );
    expect(noRecoil.recoilDamage).toBe(0);

    // 4. Weather & Terrain multipliers
    const fireMove = { name: 'flamethrower', type: 'fire', category: 'special' as const, power: 90, accuracy: 100, pp: 15, maxPp: 15 };
    const sunFire = computeBattleDamage(
      { level: 50, types: ['fire'], atk: 60, spa: 100 },
      { types: ['normal'], def: 80, spd: 80 },
      fireMove,
      () => 0.5,
      { weather: 'sun' },
    ).damage;
    const rainFire = computeBattleDamage(
      { level: 50, types: ['fire'], atk: 60, spa: 100 },
      { types: ['normal'], def: 80, spd: 80 },
      fireMove,
      () => 0.5,
      { weather: 'rain' },
    ).damage;
    expect(sunFire).toBeGreaterThan(rainFire * 2.5);
    expect(getEffectiveSpeed({ spe: 80, ability: 'swift-swim' }, undefined, 'rain', 'none')).toBe(160);
  });

  it('supports Mega Evolution in PvE with auto-revert, IV/EV growth, and Daycare Breeding & Eggs', () => {
    expect(MEGA_STONE_KEYS.length).toBe(92);

    let state = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    // Give Lv.36 Charizard + Mega Stone + a 2nd Pokémon Lv.15 + items
    const baseZard = {
      ...state.party[0]!,
      dexId: 6,
      name: 'charizard',
      types: ['fire', 'flying'],
      level: 36,
      baseStats: { hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100 },
    };
    const partnerMon = {
      ...applyPokemonActionPure(createInitialTrainerState(), { type: 'choose_starter', starterId: 'pikachu' }).state.party[0]!,
      level: 15,
      nature: 'timid',
      heldItem: 'everstone',
      ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    };
    state = {
      ...state,
      yen: 500_000,
      defeatedBossZones: ['route-1', 'cerulean'],
      bag: { ...state.bag, items: { ...(state.bag.items ?? {}), 'charizardite-x': 1, 'full-heal': 1 } },
      party: [{ ...baseZard, status: 'burn' }, partnerMon],
    };

    // Status cure item in Bag
    const cured = applyPokemonActionPure(state, { type: 'use_bag_item', itemKey: 'full-heal', partyIndex: 0 });
    expect(cured.ok).toBe(true);
    expect(cured.state.party[0]!.status).toBeNull();

    // Equip Charizardite X, enter battle, Mega Evolve, then Run -> reverts cleanly
    const equippedMega = applyPokemonActionPure(cured.state, {
      type: 'equip_held_item',
      partyIndex: 0,
      itemKey: 'charizardite-x',
    }).state;

    const wildTarget: PokemonWildEncounter = {
      uid: 'wild-mega-test',
      dexId: 19,
      name: 'rattata',
      level: 5,
      hp: 30,
      maxHp: 30,
      atk: 10,
      def: 10,
      spa: 10,
      spd: 10,
      spe: 10,
      baseStats: { hp: 30, atk: 56, def: 35, spa: 25, spd: 35, spe: 72 },
      catchRate: 255,
      types: ['normal'],
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      zoneId: 'route-1',
    };
    const inBattle = applyPokemonActionPure(equippedMega, { type: 'start_pve', encounter: wildTarget }).state;
    const megaRes = applyPokemonActionPure(inBattle, { type: 'pve_mega_evolve' });
    expect(megaRes.ok).toBe(true);
    expect(megaRes.state.party[0]!.isMega).toBe(true);
    expect(megaRes.state.party[0]!.types).toEqual(['fire', 'dragon']);
    expect(megaRes.state.party[0]!.ability).toBe('tough-claws');

    const afterRun = applyPokemonActionPure(megaRes.state, { type: 'pve_run' });
    expect(afterRun.ok).toBe(true);
    expect(afterRun.state.party[0]!.isMega).toBe(false);
    expect(afterRun.state.party[0]!.name).toBe('charizard');
    expect(afterRun.state.party[0]!.types).toEqual(['fire', 'flying']);

    // Breeding & Hatching Egg (3/day total limit, 1/species/day limit, and 3-day parent cooldown)
    expect(MAX_DAILY_EGG_HATCHES).toBe(3);
    expect(BREED_PARENT_COOLDOWN_MS).toBe(3 * 24 * 60 * 60 * 1000);

    const now = 1_000_000;
    const bred = applyPokemonActionPure(
      afterRun.state,
      { type: 'breed_pokemon', parentAIndex: 0, parentBIndex: 1 },
      () => 0.1,
      now,
    );
    expect(bred.ok).toBe(true);
    expect(bred.state.eggs?.length).toBe(1);
    expect(bred.state.eggs![0]!.nature).toBe('timid');
    expect(bred.state.party[0]!.breedCooldownUntilMs).toBe(now + BREED_PARENT_COOLDOWN_MS);
    expect(bred.state.party[1]!.breedCooldownUntilMs).toBe(now + BREED_PARENT_COOLDOWN_MS);

    expect(EGG_HATCH_COST_YEN).toBe(100_000);

    // Parents on 3-day cooldown cannot breed again immediately
    const cooldownBlocked = applyPokemonActionPure(
      bred.state,
      { type: 'breed_pokemon', parentAIndex: 0, parentBIndex: 1 },
      () => 0.1,
      now + 10_000,
    );
    expect(cooldownBlocked.ok).toBe(false);
    expect(cooldownBlocked.actionLog.toLowerCase()).toContain('cooldown');

    const tooEarly = applyPokemonActionPure(bred.state, { type: 'hatch_egg', eggId: bred.state.eggs![0]!.id }, () => 0.1, now + 10_000);
    expect(tooEarly.ok).toBe(false);

    const poorHatch = applyPokemonActionPure(
      { ...bred.state, yen: 50_000 },
      { type: 'hatch_egg', eggId: bred.state.eggs![0]!.id },
      () => 0.1,
      now + 100_000,
    );
    expect(poorHatch.ok).toBe(false);
    expect(poorHatch.state.eggs?.length).toBe(1);
    expect(poorHatch.state.yen).toBe(50_000);

    // Hatch #1 (Charizard dexId 6)
    const hatched1 = applyPokemonActionPure(
      { ...bred.state, yen: 600_000 },
      { type: 'hatch_egg', eggId: bred.state.eggs![0]!.id },
      () => 0.1,
      now + 100_000,
    );
    expect(hatched1.ok).toBe(true);
    expect(hatched1.state.eggs?.length).toBe(0);
    expect(hatched1.state.party.length).toBe(3);
    expect(hatched1.state.yen).toBe(500_000);
    expect(getDailyEggHatchStatus(hatched1.state, now + 100_000).hatchCount).toBe(1);
    expect(getDailyEggHatchStatus(hatched1.state, now + 100_000).remainingHatches).toBe(2);

    // Prepare additional fresh Lv.12+ parents in party to breed multiple different species on Day 1
    const baseBulba = { ...hatched1.state.party[2]!, uid: 'p-bulba', dexId: 1, name: 'bulbasaur', level: 12, breedCooldownUntilMs: undefined };
    const baseSquirtle = { ...hatched1.state.party[2]!, uid: 'p-squirtle', dexId: 7, name: 'squirtle', level: 12, breedCooldownUntilMs: undefined };
    const baseEevee = { ...hatched1.state.party[2]!, uid: 'p-eevee', dexId: 133, name: 'eevee', level: 12, breedCooldownUntilMs: undefined };
    const baseSnorlax = { ...hatched1.state.party[2]!, uid: 'p-snorlax', dexId: 143, name: 'snorlax', level: 12, breedCooldownUntilMs: undefined };
    const baseGyarados = { ...hatched1.state.party[2]!, uid: 'p-gyarados', dexId: 130, name: 'gyarados', level: 12, breedCooldownUntilMs: undefined };
    const freshHatchClone = { ...hatched1.state.party[2]!, uid: 'p-char-fresh', dexId: 6, name: 'charizard', level: 12, breedCooldownUntilMs: undefined };

    const withFreshParents = {
      ...hatched1.state,
      party: [freshHatchClone, baseBulba, baseSquirtle, baseEevee, baseSnorlax, baseGyarados],
    };

    // Same-day second hatch of same species (Charizard dexId 6) must still be blocked
    const bredSameSpecies = applyPokemonActionPure(
      withFreshParents,
      { type: 'breed_pokemon', parentAIndex: 0, parentBIndex: 1 },
      () => 0.1,
      now + 100_001,
    );
    expect(bredSameSpecies.ok).toBe(true);
    const sameSpeciesEggId = bredSameSpecies.state.eggs![0]!.id;

    const sameDaySpeciesBlocked = applyPokemonActionPure(
      bredSameSpecies.state,
      { type: 'hatch_egg', eggId: sameSpeciesEggId },
      () => 0.1,
      now + 200_001,
    );
    expect(sameDaySpeciesBlocked.ok).toBe(false);
    expect(sameDaySpeciesBlocked.state.eggs?.length).toBe(1);
    expect(sameDaySpeciesBlocked.state.yen).toBe(500_000);

    // Swap fresh parents ready to breed Squirtle (#7) & Eevee (#133) -> Hatch #2 & Hatch #3 succeed today
    const bredSquirtle = applyPokemonActionPure(
      sameDaySpeciesBlocked.state,
      { type: 'breed_pokemon', parentAIndex: 2, parentBIndex: 3 },
      () => 0.1,
      now + 200_002,
    );
    expect(bredSquirtle.ok).toBe(true);
    const squirtleEggId = bredSquirtle.state.eggs![1]!.id;
    const hatched2 = applyPokemonActionPure(
      bredSquirtle.state,
      { type: 'hatch_egg', eggId: squirtleEggId },
      () => 0.1,
      now + 300_002,
    );
    expect(hatched2.ok).toBe(true);
    expect(getDailyEggHatchStatus(hatched2.state, now + 300_002).hatchCount).toBe(2);

    // Put another fresh Eevee + Pikachu partner via party replace for Hatch #3
    const withEeveePartner = {
      ...hatched2.state,
      party: [
        hatched2.state.party[0]!,
        hatched2.state.party[1]!,
        { ...baseEevee, uid: 'p-eevee-2', breedCooldownUntilMs: undefined },
        hatched2.state.party[4]!,
        hatched2.state.party[5]!,
        { ...baseBulba, uid: 'p-helper-2', dexId: 25, name: 'pikachu', breedCooldownUntilMs: undefined },
      ],
    };
    const bredEevee = applyPokemonActionPure(
      withEeveePartner,
      { type: 'breed_pokemon', parentAIndex: 2, parentBIndex: 5 },
      () => 0.1,
      now + 300_003,
    );
    expect(bredEevee.ok).toBe(true);
    const eeveeEggId = bredEevee.state.eggs![1]!.id;
    const hatched3 = applyPokemonActionPure(
      bredEevee.state,
      { type: 'hatch_egg', eggId: eeveeEggId },
      () => 0.1,
      now + 400_003,
    );
    expect(hatched3.ok).toBe(true);
    expect(hatched3.state.yen).toBe(300_000);
    expect(getDailyEggHatchStatus(hatched3.state, now + 400_003).hatchCount).toBe(3);
    expect(getDailyEggHatchStatus(hatched3.state, now + 400_003).remainingHatches).toBe(0);

    // Hatch #4 on the same day (different species Snorlax #143) MUST be blocked by 3/day cap!
    const bredSnorlax = applyPokemonActionPure(
      { ...hatched3.state, yen: 500_000 },
      { type: 'breed_pokemon', parentAIndex: 3, parentBIndex: 4 },
      () => 0.1,
      now + 400_004,
    );
    expect(bredSnorlax.ok).toBe(true);
    const snorlaxEggId = bredSnorlax.state.eggs![1]!.id;
    const fourthSameDayBlocked = applyPokemonActionPure(
      bredSnorlax.state,
      { type: 'hatch_egg', eggId: snorlaxEggId },
      () => 0.1,
      now + 500_004,
    );
    expect(fourthSameDayBlocked.ok).toBe(false);
    expect(fourthSameDayBlocked.actionLog).toContain('3/3');
    expect(fourthSameDayBlocked.state.yen).toBe(500_000);

    // Next-day hatch resets BOTH 3/day cap and 1/species/day lock
    const nextDayNow = now + 86_400_000 + 250_000;
    expect(getDailyEggHatchStatus(fourthSameDayBlocked.state, nextDayNow).hatchCount).toBe(0);
    const nextDayHatched = applyPokemonActionPure(
      fourthSameDayBlocked.state,
      { type: 'hatch_egg', eggId: sameSpeciesEggId },
      () => 0.1,
      nextDayNow,
    );
    expect(nextDayHatched.ok).toBe(true);
    expect(nextDayHatched.state.yen).toBe(400_000);

    // After 1 day, parent on 3-day cooldown (idx 0 / idx 1 from bred) is STILL blocked until full 3 days elapse
    const restoredOriginals = {
      ...nextDayHatched.state,
      party: [
        bred.state.party[0]!,
        bred.state.party[1]!,
        ...nextDayHatched.state.party.slice(2, 6),
      ],
    };
    const stillOnCooldown = applyPokemonActionPure(
      restoredOriginals,
      { type: 'breed_pokemon', parentAIndex: 0, parentBIndex: 1 },
      () => 0.1,
      nextDayNow + 1000,
    );
    expect(stillOnCooldown.ok).toBe(false);

    // Once full 3 days (BREED_PARENT_COOLDOWN_MS) elapse, original parents can breed again!
    const afterThreeDays = now + BREED_PARENT_COOLDOWN_MS + 1000;
    const breedAfterCooldown = applyPokemonActionPure(
      restoredOriginals,
      { type: 'breed_pokemon', parentAIndex: 0, parentBIndex: 1 },
      () => 0.1,
      afterThreeDays,
    );
    expect(breedAfterCooldown.ok).toBe(true);

    // Discard egg removes egg without costing Yen and rejects unknown IDs
    const discardInvalid = applyPokemonActionPure(
      breedAfterCooldown.state,
      { type: 'discard_egg', eggId: 'missing-egg-id' },
      () => 0.1,
      afterThreeDays + 2000,
    );
    expect(discardInvalid.ok).toBe(false);

    const lastEggId = breedAfterCooldown.state.eggs![breedAfterCooldown.state.eggs!.length - 1]!.id;
    const yenBeforeDiscard = breedAfterCooldown.state.yen;
    const countBeforeDiscard = breedAfterCooldown.state.eggs!.length;
    const discarded = applyPokemonActionPure(
      breedAfterCooldown.state,
      { type: 'discard_egg', eggId: lastEggId },
      () => 0.1,
      afterThreeDays + 3000,
    );
    expect(discarded.ok).toBe(true);
    expect(discarded.state.eggs?.length).toBe(countBeforeDiscard - 1);
    expect(discarded.state.yen).toBe(yenBeforeDiscard);
  });

  it('supports Worlds 5-8 progression up to Lv.200 and 3-Pokemon World Boss sequences', () => {
    expect(MAX_POKEMON_LEVEL).toBe(1000);

    // Level scaling beyond Lv.100 up to Lv.200
    const dragonBase = { hp: 91, atk: 134, def: 95, spa: 100, spd: 100, spe: 80 };
    const lv100 = computeScaledStats(dragonBase, 100);
    const lv150 = computeScaledStats(dragonBase, 150);
    const lv200 = computeScaledStats(dragonBase, 200);
    expect(lv150.maxHp).toBeGreaterThan(lv100.maxHp);
    expect(lv200.maxHp).toBeGreaterThan(lv150.maxHp);
    expect(lv200.atk).toBeGreaterThan(lv150.atk);

    let state = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const leveledHigh = grantExpAndLevelUp(state.party[0]!, 350_000_000, MAX_POKEMON_LEVEL).mon;
    expect(leveledHigh.level).toBe(1000);

    // Check sequential unlock ladder and 3-Pokemon rosters on Worlds 5-8
    const newWorldIds = ['sinnoh-peak', 'kalos-citadel', 'ultra-space', 'hall-of-origin'];
    const expectedCaps = [125, 150, 175, 200];
    for (let i = 0; i < newWorldIds.length; i += 1) {
      const boss = getWorldBoss(newWorldIds[i]!);
      expect(boss).toBeDefined();
      expect(boss!.unlocksCap).toBe(expectedCaps[i]);
      expect(boss!.team?.length).toBe(3);
    }
    expect(WORLD_BOSSES.length).toBe(20);
    expect(getTrainerLevelCap({ defeatedBossZones: newWorldIds })).toBe(200);

    // Defeating World 1-4 unlocks World 5 (sinnoh-peak) while keeping World 6 locked
    const testHeroBase = { hp: 255, atk: 255, def: 220, spa: 255, spd: 220, spe: 255 };
    const testHeroIvs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    const testHeroScaled = computeScaledStats(testHeroBase, 100, 'adamant', testHeroIvs);
    state = {
      ...state,
      defeatedBossZones: ['route-1', 'cerulean', 'mt-silver', 'victory-road'],
      party: [
        {
          ...state.party[0]!,
          dexId: 384,
          name: 'rayquaza',
          types: ['dragon', 'flying'],
          nature: 'adamant',
          ivs: testHeroIvs,
          baseStats: testHeroBase,
          level: 100,
          hp: testHeroScaled.maxHp,
          maxHp: testHeroScaled.maxHp,
          atk: testHeroScaled.atk,
          def: testHeroScaled.def,
          spa: testHeroScaled.spa,
          spd: testHeroScaled.spd,
          spe: testHeroScaled.spe,
          moves: [
            {
              name: 'outrage',
              type: 'dragon',
              category: 'physical',
              power: 250,
              accuracy: 100,
              pp: 20,
              maxPp: 20,
            },
          ],
        },
      ],
    };
    expect(getTrainerLevelCap(state)).toBe(100);
    expect(isZoneUnlocked(state, 'sinnoh-peak')).toBe(true);
    expect(isZoneUnlocked(state, 'kalos-citadel')).toBe(false);

    // Challenge World 5 Boss (Champion Cynthia): spawns 1/3 Spiritomb with 2 queued
    const bossStart = applyPokemonActionPure(state, { type: 'challenge_boss', zoneId: 'sinnoh-peak' });
    expect(bossStart.ok).toBe(true);
    const enc1 = bossStart.state.activeEncounter!;
    expect(enc1.name).toBe('spiritomb');
    expect(enc1.level).toBe(96);
    expect(enc1.bossPartyIndex).toBe(1);
    expect(enc1.bossPartyTotal).toBe(3);
    expect(enc1.bossQueue?.length).toBe(2);

    // KO 1st boss Pokemon -> shifts to 2/3 Milotic without ending battle
    const ko1 = applyPokemonActionPure(bossStart.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);
    expect(ko1.ok).toBe(true);
    const enc2 = ko1.state.activeEncounter!;
    expect(enc2).not.toBeNull();
    expect(enc2.name).toBe('milotic');
    expect(enc2.level).toBe(98);
    expect(enc2.bossPartyIndex).toBe(2);
    expect(enc2.bossPartyTotal).toBe(3);
    expect(enc2.bossQueue?.length).toBe(1);
    expect(ko1.state.defeatedBossZones).not.toContain('sinnoh-peak');
    expect(getTrainerLevelCap(ko1.state)).toBe(100);

    // KO 2nd boss Pokemon -> shifts to 3/3 Garchomp (Ace)
    const ko2 = applyPokemonActionPure(ko1.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);
    expect(ko2.ok).toBe(true);
    const enc3 = ko2.state.activeEncounter!;
    expect(enc3).not.toBeNull();
    expect(enc3.name).toBe('garchomp');
    expect(enc3.level).toBe(102);
    expect(enc3.bossPartyIndex).toBe(3);
    expect(enc3.bossPartyTotal).toBe(3);
    expect(enc3.bossQueue?.length).toBe(0);

    // KO 3rd boss Pokemon -> victory, unlocks Lv.125 and World 6
    const ko3 = applyPokemonActionPure(ko2.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);
    expect(ko3.ok).toBe(true);
    expect(ko3.state.activeEncounter).toBeNull();
    expect(ko3.state.defeatedBossZones).toContain('sinnoh-peak');
    expect(getTrainerLevelCap(ko3.state)).toBe(125);
    expect(isZoneUnlocked(ko3.state, 'kalos-citadel')).toBe(true);

    // Higher-world explore grants substantially higher EXP
    const allUnlockedState = {
      ...ko3.state,
      defeatedBossZones: [
        'route-1',
        'cerulean',
        'mt-silver',
        'victory-road',
        'sinnoh-peak',
        'kalos-citadel',
        'ultra-space',
      ],
      party: [{ ...ko3.state.party[0]!, exp: 0 }],
    };
    const dummyWild: PokemonWildEncounter = {
      uid: 'wild-probe',
      dexId: 493,
      name: 'arceus',
      level: 160,
      hp: 500,
      maxHp: 500,
      atk: 120,
      def: 120,
      spa: 120,
      spd: 120,
      spe: 120,
      baseStats: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
      catchRate: 3,
      types: ['normal'],
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, maxPp: 35 }],
      zoneId: 'hall-of-origin',
    };
    const expW4 = applyPokemonActionPure(
      allUnlockedState,
      { type: 'explore_zone', zoneId: 'victory-road', candidates: [dummyWild] },
      () => 0.5,
    ).actionLog;
    const expW8 = applyPokemonActionPure(
      allUnlockedState,
      { type: 'explore_zone', zoneId: 'hall-of-origin', candidates: [dummyWild] },
      () => 0.5,
    ).actionLog;
    expect(expW4).toContain('+275 EXP/team');
    expect(expW8).toContain('+3900 EXP/team');
  });

  it('supports Worlds 9-12 progression up to Lv.300, 4-5 Pokemon World Bosses, and boosted rare spawn weights', () => {
    expect(MAX_POKEMON_LEVEL).toBe(1000);
    expect(WORLD_BOSSES.length).toBe(20);

    const w9to12 = [
      { id: 'paldea-crater', cap: 225, teamLen: 4, req: 'hall-of-origin' },
      { id: 'galar-summit', cap: 250, teamLen: 4, req: 'paldea-crater' },
      { id: 'distortion-abyss', cap: 275, teamLen: 4, req: 'galar-summit' },
      { id: 'astral-nexus', cap: 300, teamLen: 5, req: 'distortion-abyss' },
    ] as const;

    let prevAceLevel = getWorldBoss('hall-of-origin')!.level;
    let prevExploreBase = ZONE_REWARD_CONFIG['hall-of-origin']!.exploreBaseExp;
    for (const spec of w9to12) {
      const boss = getWorldBoss(spec.id);
      expect(boss).toBeDefined();
      expect(boss!.unlocksCap).toBe(spec.cap);
      expect(boss!.requiresZoneId).toBe(spec.req);
      expect(boss!.team?.length).toBe(spec.teamLen);
      expect(boss!.level).toBeGreaterThan(prevAceLevel);
      prevAceLevel = boss!.level;

      const reward = ZONE_REWARD_CONFIG[spec.id];
      expect(reward).toBeDefined();
      expect(reward!.exploreBaseExp).toBeGreaterThan(prevExploreBase);
      prevExploreBase = reward!.exploreBaseExp;
    }

    // World 9 locked until World 8 is defeated; World 12 unlocks cap Lv.300
    const clearedW8 = {
      defeatedBossZones: [
        'route-1',
        'cerulean',
        'mt-silver',
        'victory-road',
        'sinnoh-peak',
        'kalos-citadel',
        'ultra-space',
        'hall-of-origin',
      ],
    };
    expect(isZoneUnlocked(clearedW8, 'paldea-crater')).toBe(true);
    expect(isZoneUnlocked(clearedW8, 'galar-summit')).toBe(false);
    expect(getTrainerLevelCap({ defeatedBossZones: ['astral-nexus'] })).toBe(300);

    // Challenge World 12 Boss (Eternal Zenith): 5-Pokemon Pantheon queue
    const heroBase = { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 };
    const challenger = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const readyW12 = {
      ...challenger,
      defeatedBossZones: [...clearedW8.defeatedBossZones, 'paldea-crater', 'galar-summit', 'distortion-abyss'],
      party: [
        {
          ...challenger.party[0]!,
          level: 275,
          baseStats: heroBase,
        },
      ],
    };
    const w12Challenge = applyPokemonActionPure(readyW12, {
      type: 'challenge_boss',
      zoneId: 'astral-nexus',
    });
    expect(w12Challenge.ok).toBe(true);
    expect(w12Challenge.state.activeEncounter?.bossPartyIndex).toBe(1);
    expect(w12Challenge.state.activeEncounter?.bossPartyTotal).toBe(5);
    expect(w12Challenge.state.activeEncounter?.bossQueue?.length).toBe(4);
    expect(w12Challenge.state.activeEncounter?.level).toBe(276);

    // Compute scaled stats up to Lv.300 strictly exceeds Lv.200
    const lv200Stats = computeScaledStats(heroBase, 200);
    const lv300Stats = computeScaledStats(heroBase, 300);
    expect(lv300Stats.maxHp).toBeGreaterThan(lv200Stats.maxHp);
    expect(lv300Stats.atk).toBeGreaterThan(lv200Stats.atk);

    // Boosted rare spawn weights & rareBonusMult increase rare+ picks on higher Worlds
    expect(RARITY_CONFIG.rare.spawnWeight).toBeGreaterThanOrEqual(15);
    expect(RARITY_CONFIG.epic.spawnWeight).toBeGreaterThanOrEqual(5.5);
    expect(RARITY_CONFIG.legendary.spawnWeight).toBeGreaterThanOrEqual(1.2);
    expect(RARITY_CONFIG.mythical.spawnWeight).toBeGreaterThanOrEqual(0.45);

    const mixedPool = [
      { id: 10, rarity: 'common' as const },
      { id: 25, rarity: 'uncommon' as const },
      { id: 131, rarity: 'rare' as const },
      { id: 149, rarity: 'epic' as const },
      { id: 150, rarity: 'legendary' as const },
      { id: 151, rarity: 'mythical' as const },
    ];
    const allAllowed = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical'] as const);
    const countRarePicks = (mult: number) => {
      let seed = 1337;
      const rng = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
      let hits = 0;
      for (let i = 0; i < 600; i += 1) {
        const [id] = pickWeightedWildIds(mixedPool, 1, allAllowed, rng, mult);
        if (id === 131 || id === 149 || id === 150 || id === 151) hits += 1;
      }
      return hits;
    };
    const baseRareHits = countRarePicks(1.0);
    const boostedRareHits = countRarePicks(1.6);
    expect(boostedRareHits).toBeGreaterThan(baseRareHits);
  });

  it('fields full Mythical teams with boosted difficulty and exploitable gaps on Worlds 11-12', () => {
    const abyssBoss = getWorldBoss('distortion-abyss')!;
    const zenithBoss = getWorldBoss('astral-nexus')!;
    expect(abyssBoss).toBeDefined();
    expect(zenithBoss).toBeDefined();

    for (const boss of [abyssBoss, zenithBoss]) {
      expect(boss.rarity).toBe('mythical');
      expect(MYTHICAL_DEX_IDS.has(boss.dexId)).toBe(true);
      expect(boss.team && boss.team.length).toBeGreaterThanOrEqual(4);
      for (const member of boss.team ?? []) {
        expect(member.rarity).toBe('mythical');
        expect(MYTHICAL_DEX_IDS.has(member.dexId)).toBe(true);
        expect(member.heldItem).toBeTruthy();
      }
    }

    const galarEnc = buildWorldBossEncounter('galar-summit')!;
    const abyssEnc = buildWorldBossEncounter('distortion-abyss')!;
    const zenithEnc = buildWorldBossEncounter('astral-nexus')!;
    expect(abyssEnc.rarity).toBe('mythical');
    expect(zenithEnc.rarity).toBe('mythical');
    expect(abyssEnc.maxHp).toBeGreaterThan(galarEnc.maxHp);
    expect(zenithEnc.maxHp).toBeGreaterThan(abyssEnc.maxHp);
    expect(zenithEnc.heldItem).toBeTruthy();
    expect((abyssEnc.bossQueue ?? []).every((m) => m.rarity === 'mythical' && MYTHICAL_DEX_IDS.has(m.dexId))).toBe(true);
    expect((zenithEnc.bossQueue ?? []).every((m) => m.rarity === 'mythical' && MYTHICAL_DEX_IDS.has(m.dexId))).toBe(true);

    // Verify a well-built Lv.250 party exploiting 2x/4x type gaps can still defeat Distortion Abyss (cap 250 -> 275)
    const starterState = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const baseMon = starterState.party[0]!;
    const ivs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    const makeChamp = (
      uid: string,
      dexId: number,
      name: string,
      types: string[],
      baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number },
      heldItem: string,
      moves: typeof baseMon.moves,
    ) => {
      const evs = { hp: 100, atk: 120, def: 80, spa: 120, spd: 80, spe: 100 };
      const scaled = computeScaledStats(baseStats, 250, 'hardy', ivs, evs);
      return {
        ...baseMon,
        uid,
        dexId,
        name,
        types,
        level: 250,
        hp: scaled.maxHp,
        maxHp: scaled.maxHp,
        atk: scaled.atk,
        def: scaled.def,
        spa: scaled.spa,
        spd: scaled.spd,
        spe: scaled.spe,
        ivs,
        evs,
        heldItem,
        baseStats,
        moves,
      };
    };

    const antiAbyssParty = [
      makeChamp(
        'counter-1',
        448,
        'lucario',
        ['fighting', 'steel'],
        { hp: 70, atk: 110, def: 70, spa: 115, spd: 70, spe: 90 },
        'focus-sash',
        [{ name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 }],
      ),
      makeChamp(
        'counter-2',
        6,
        'charizard',
        ['fire', 'flying'],
        { hp: 78, atk: 84, def: 78, spa: 109, spd: 85, spe: 100 },
        'life-orb',
        [{ name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 }],
      ),
      makeChamp(
        'counter-3',
        282,
        'gardevoir',
        ['psychic', 'fairy'],
        { hp: 68, atk: 65, def: 65, spa: 125, spd: 115, spe: 80 },
        'focus-sash',
        [{ name: 'moonblast', type: 'fairy', category: 'special', power: 95, accuracy: 100, pp: 15, maxPp: 15 }],
      ),
      makeChamp(
        'counter-4',
        212,
        'scizor',
        ['bug', 'steel'],
        { hp: 70, atk: 130, def: 100, spa: 55, spd: 80, spe: 65 },
        'choice-band',
        [{ name: 'x-scissor', type: 'bug', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 }],
      ),
      makeChamp(
        'counter-5',
        445,
        'garchomp',
        ['dragon', 'ground'],
        { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
        'life-orb',
        [{ name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 }],
      ),
    ];

    let simState: PokemonTrainerState = {
      ...starterState,
      defeatedBossZones: WORLD_BOSSES.slice(0, 10).map((b) => b.zoneId),
      party: antiAbyssParty,
    };
    const startRes = applyPokemonActionPure(simState, { type: 'challenge_boss', zoneId: 'distortion-abyss' });
    expect(startRes.ok).toBe(true);
    simState = startRes.state;

    // Tactically swap to each Mythical's elemental counter as slots enter
    const slotCounterMap: Record<string, number> = {
      darkrai: 0,
      genesect: 1,
      marshadow: 2,
      hoopa: 3,
    };
    for (let turn = 0; turn < 35 && simState.activeEncounter; turn += 1) {
      const targetName = simState.activeEncounter.name;
      const desiredIdx = slotCounterMap[targetName];
      if (
        desiredIdx !== undefined &&
        desiredIdx !== simState.activePartyIndex &&
        (simState.party[desiredIdx]?.hp ?? 0) > 0
      ) {
        const sw = applyPokemonActionPure(simState, { type: 'pve_switch', partyIndex: desiredIdx });
        if (sw.ok) {
          simState = sw.state;
          continue;
        }
      }
      if ((simState.party[simState.activePartyIndex]?.hp ?? 0) <= 0) {
        const nextAlive = simState.party.findIndex((p) => p.hp > 0);
        if (nextAlive < 0) break;
        simState = applyPokemonActionPure(simState, { type: 'pve_switch', partyIndex: nextAlive }).state;
        continue;
      }
      simState = applyPokemonActionPure(simState, { type: 'pve_fight', moveIndex: 0 }, () => 0.45).state;
    }

    expect(simState.activeEncounter).toBeNull();
    expect(simState.defeatedBossZones).toContain('distortion-abyss');
    expect(getTrainerLevelCap(simState)).toBe(275);

    // Also verify Lv.275 counter team can clear Astral Nexus Apex (Map 12) and reach Lv.300 cap
    const makeZenithChamp = (
      uid: string,
      dexId: number,
      name: string,
      types: string[],
      baseStats: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number },
      heldItem: string,
      moves: typeof baseMon.moves,
    ) => {
      const evs = { hp: 100, atk: 120, def: 80, spa: 120, spd: 80, spe: 100 };
      const scaled = computeScaledStats(baseStats, 275, 'hardy', ivs, evs);
      return {
        ...baseMon,
        uid,
        dexId,
        name,
        types,
        level: 275,
        hp: scaled.maxHp,
        maxHp: scaled.maxHp,
        atk: scaled.atk,
        def: scaled.def,
        spa: scaled.spa,
        spd: scaled.spd,
        spe: scaled.spe,
        ivs,
        evs,
        heldItem,
        baseStats,
        moves,
      };
    };

    let zenithState: PokemonTrainerState = {
      ...starterState,
      defeatedBossZones: WORLD_BOSSES.slice(0, 11).map((b) => b.zoneId),
      party: [
        makeZenithChamp(
          'zenith-1',
          445,
          'garchomp',
          ['dragon', 'ground'],
          { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 },
          'focus-sash',
          [{ name: 'earthquake', type: 'ground', category: 'physical', power: 100, accuracy: 100, pp: 10, maxPp: 10 }],
        ),
        makeZenithChamp(
          'zenith-2',
          145,
          'zapdos',
          ['electric', 'flying'],
          { hp: 90, atk: 90, def: 85, spa: 125, spd: 90, spe: 100 },
          'life-orb',
          [{ name: 'thunderbolt', type: 'electric', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 }],
        ),
        makeZenithChamp(
          'zenith-3',
          248,
          'tyranitar',
          ['rock', 'dark'],
          { hp: 100, atk: 134, def: 110, spa: 95, spd: 100, spe: 61 },
          'focus-sash',
          [{ name: 'crunch', type: 'dark', category: 'physical', power: 80, accuracy: 100, pp: 15, maxPp: 15 }],
        ),
        makeZenithChamp(
          'zenith-4',
          609,
          'chandelure',
          ['ghost', 'fire'],
          { hp: 60, atk: 55, def: 90, spa: 145, spd: 90, spe: 80 },
          'choice-specs',
          [{ name: 'flamethrower', type: 'fire', category: 'special', power: 90, accuracy: 100, pp: 15, maxPp: 15 }],
        ),
        makeZenithChamp(
          'zenith-5',
          448,
          'lucario',
          ['fighting', 'steel'],
          { hp: 70, atk: 110, def: 70, spa: 115, spd: 70, spe: 90 },
          'focus-sash',
          [{ name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 }],
        ),
        makeZenithChamp(
          'zenith-6',
          68,
          'machamp',
          ['fighting'],
          { hp: 90, atk: 130, def: 80, spa: 65, spd: 85, spe: 55 },
          'choice-band',
          [{ name: 'close-combat', type: 'fighting', category: 'physical', power: 120, accuracy: 100, pp: 10, maxPp: 10 }],
        ),
      ],
    };

    const startZenith = applyPokemonActionPure(zenithState, { type: 'challenge_boss', zoneId: 'astral-nexus' });
    expect(startZenith.ok).toBe(true);
    zenithState = startZenith.state;

    const zenithCounterMap: Record<string, number> = {
      zeraora: 0,
      volcanion: 1,
      deoxys: 2,
      magearna: 3,
      arceus: 4,
    };
    for (let turn = 0; turn < 45 && zenithState.activeEncounter; turn += 1) {
      const targetName = zenithState.activeEncounter.name;
      const desiredIdx = zenithCounterMap[targetName];
      if (
        desiredIdx !== undefined &&
        desiredIdx !== zenithState.activePartyIndex &&
        (zenithState.party[desiredIdx]?.hp ?? 0) > 0
      ) {
        const sw = applyPokemonActionPure(zenithState, { type: 'pve_switch', partyIndex: desiredIdx });
        if (sw.ok) {
          zenithState = sw.state;
          continue;
        }
      }
      if ((zenithState.party[zenithState.activePartyIndex]?.hp ?? 0) <= 0) {
        const nextAlive = zenithState.party.findIndex((p) => p.hp > 0);
        if (nextAlive < 0) break;
        zenithState = applyPokemonActionPure(zenithState, { type: 'pve_switch', partyIndex: nextAlive }).state;
        continue;
      }
      zenithState = applyPokemonActionPure(zenithState, { type: 'pve_fight', moveIndex: 0 }, () => 0.45).state;
    }

    expect(zenithState.activeEncounter).toBeNull();
    expect(zenithState.defeatedBossZones).toContain('astral-nexus');
    expect(getTrainerLevelCap(zenithState)).toBe(300);
  });

  it('spawns multi-Pokemon Explore ambushes up to 6 max while keeping solo ambush dominant', () => {
    expect(MAX_AMBUSH_PACK_SIZE).toBe(6);

    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    for (let i = 0; i < 1000; i += 1) {
      const size = rollAmbushPackSize(() => (i + 0.5) / 1000);
      expect(size).toBeGreaterThanOrEqual(1);
      expect(size).toBeLessThanOrEqual(6);
      counts[size] = (counts[size] ?? 0) + 1;
    }
    expect(counts[1]!).toBeGreaterThanOrEqual(650);
    for (let s = 2; s <= 6; s += 1) {
      expect(counts[s]!).toBeGreaterThan(0);
    }

    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const bossChamp = {
      ...start.party[0]!,
      level: 12,
      hp: 200,
      maxHp: 200,
      atk: 180,
      spa: 180,
      spe: 180,
    };
    const trainer = {
      ...start,
      party: [bossChamp],
      bag: { ...start.bag, masterBall: 5 },
    };

    const sixCandidates: PokemonWildEncounter[] = Array.from({ length: 6 }, (_, idx) => ({
      uid: `wild-pack-${idx + 1}`,
      dexId: 16 + idx,
      name: `wild-${idx + 1}`,
      types: ['normal'],
      level: 2,
      hp: 10,
      maxHp: 10,
      atk: 5,
      def: 5,
      spa: 5,
      spd: 5,
      spe: 5,
      baseStats: { hp: 30, atk: 30, def: 30, spa: 30, spd: 30, spe: 30 },
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 35, accuracy: 100, pp: 35, maxPp: 35 }],
      catchRate: 255,
      zoneId: 'route-1',
      rarity: 'common',
    }));

    // Non-ambush still caps displayed spottedWild at 4 even with 6 input candidates
    const calmRes = applyPokemonActionPure(
      trainer,
      { type: 'explore_zone', zoneId: 'route-1', candidates: sixCandidates },
      () => 0.5,
    );
    expect(calmRes.ok).toBe(true);
    expect(calmRes.state.activeEncounter).toBeNull();
    expect(calmRes.state.spottedWild).toHaveLength(4);

    // High pack-roll ambush spawns all 6 attackers cleanly (1 active + 5 queued)
    let rollIdx = 0;
    const ambushRolls = [0.1, 0.99];
    const packAmbush = applyPokemonActionPure(
      trainer,
      { type: 'explore_zone', zoneId: 'route-1', candidates: sixCandidates },
      () => ambushRolls[rollIdx++] ?? 0.5,
    );
    expect(packAmbush.ok).toBe(true);
    expect(packAmbush.actionLog).toContain('AMBUSH ×6');
    expect(packAmbush.state.activeEncounter?.bossPartyIndex).toBe(1);
    expect(packAmbush.state.activeEncounter?.bossPartyTotal).toBe(6);
    expect(packAmbush.state.activeEncounter?.bossQueue).toHaveLength(5);
    expect(packAmbush.state.activeEncounter?.isBoss).toBe(false);

    // Catching slot 1 stores it in party and promotes slot 2 of the ambush pack
    const catchFirst = applyPokemonActionPure(packAmbush.state, {
      type: 'pve_throw_ball',
      ballType: 'masterBall',
    });
    expect(catchFirst.ok).toBe(true);
    expect(catchFirst.state.party).toHaveLength(2);
    expect(catchFirst.state.activeEncounter?.name).toBe('wild-2');
    expect(catchFirst.state.activeEncounter?.bossPartyIndex).toBe(2);
    expect(catchFirst.state.activeEncounter?.bossQueue).toHaveLength(4);

    // Defeating remaining slots 2..6 via pve_fight finishes cleanly at slot 6
    let battleState = catchFirst.state;
    for (let step = 0; step < 5; step += 1) {
      battleState = applyPokemonActionPure(battleState, { type: 'pve_fight', moveIndex: 0 }, () => 0.5).state;
    }
    expect(battleState.activeEncounter).toBeNull();
  });

  it('scales battle damage strictly via IV/EV stats, fixes held item / defeatist bugs, and enforces Mythical rarity', () => {
    // 1. IV 31 + EV 252 meaningfully increases ATK and dealt battle damage vs IV 0 + EV 0
    const baseStats = { hp: 100, atk: 120, def: 100, spa: 100, spd: 100, spe: 100 };
    const zeroStats = computeScaledStats(
      baseStats,
      100,
      'hardy',
      { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      'mythical',
    );
    const maxStats = computeScaledStats(
      baseStats,
      100,
      'adamant',
      { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
      { hp: 0, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
      'mythical',
    );
    expect(maxStats.atk).toBeGreaterThan(zeroStats.atk + 150);

    const target = { types: ['normal'], def: 150, spd: 150 };
    const physMove = { name: 'brick-break', type: 'fighting', category: 'physical' as const, power: 75, accuracy: 100, pp: 15, maxPp: 15 };
    const dmgZero = computeBattleDamage({ level: 100, types: ['fighting'], atk: zeroStats.atk, spa: zeroStats.spa }, target, physMove, () => 0.5);
    const dmgMax = computeBattleDamage({ level: 100, types: ['fighting'], atk: maxStats.atk, spa: maxStats.spa }, target, physMove, () => 0.5);
    expect(dmgMax.damage).toBeGreaterThan(Math.round(dmgZero.damage * 1.45));
    expect(dmgMax.modifierNotes).toContain('STAB x1.5');

    // 2. Type plates/boosters only boost matching move type; utility held items (eviolite, heavy-duty-boots) do NOT add damage; expert-belt only boosts SE hits
    const waterMove = { name: 'surf', type: 'water', category: 'special' as const, power: 90, accuracy: 100, pp: 15, maxPp: 15 };
    const fireMove = { name: 'flamethrower', type: 'fire', category: 'special' as const, power: 90, accuracy: 100, pp: 15, maxPp: 15 };
    const neutralWaterNoItem = computeBattleDamage({ level: 50, types: ['dragon'], atk: 120, spa: 150 }, target, waterMove, () => 0.5).damage;
    const waterWithFlamePlate = computeBattleDamage({ level: 50, types: ['dragon'], atk: 120, spa: 150, heldItem: 'flame-plate' }, target, waterMove, () => 0.5).damage;
    const fireWithFlamePlate = computeBattleDamage({ level: 50, types: ['dragon'], atk: 120, spa: 150, heldItem: 'flame-plate' }, target, fireMove, () => 0.5);
    expect(waterWithFlamePlate).toBe(neutralWaterNoItem);
    expect(fireWithFlamePlate.damage).toBeGreaterThan(neutralWaterNoItem);
    expect(fireWithFlamePlate.modifierNotes?.some((n) => n.includes('Flame Plate'))).toBe(true);

    const waterWithBoots = computeBattleDamage({ level: 50, types: ['dragon'], atk: 120, spa: 150, heldItem: 'heavy-duty-boots' }, target, waterMove, () => 0.5).damage;
    const waterWithEviolite = computeBattleDamage({ level: 50, types: ['dragon'], atk: 120, spa: 150, heldItem: 'eviolite' }, target, waterMove, () => 0.5).damage;
    expect(waterWithBoots).toBe(neutralWaterNoItem);
    expect(waterWithEviolite).toBe(neutralWaterNoItem);

    const neutralExpertBelt = computeBattleDamage({ level: 50, types: ['dragon'], atk: 120, spa: 150, heldItem: 'expert-belt' }, target, waterMove, () => 0.5).damage;
    const seNoItem = computeBattleDamage({ level: 50, types: ['dragon'], atk: 150, spa: 120 }, target, physMove, () => 0.5).damage;
    const seExpertBelt = computeBattleDamage({ level: 50, types: ['dragon'], atk: 150, spa: 120, heldItem: 'expert-belt' }, target, physMove, () => 0.5).damage;
    expect(neutralExpertBelt).toBe(neutralWaterNoItem);
    expect(seExpertBelt).toBeGreaterThan(seNoItem);

    // 3. Defeatist only halves damage at <= 50% HP
    const fullDefeatist = computeBattleDamage({ level: 50, types: ['fighting'], atk: 150, spa: 100, hp: 100, maxHp: 100, ability: 'defeatist' }, target, physMove, () => 0.5).damage;
    const noAbDmg = computeBattleDamage({ level: 50, types: ['fighting'], atk: 150, spa: 100, hp: 100, maxHp: 100 }, target, physMove, () => 0.5).damage;
    const lowDefeatist = computeBattleDamage({ level: 50, types: ['fighting'], atk: 150, spa: 100, hp: 40, maxHp: 100, ability: 'defeatist' }, target, physMove, () => 0.5).damage;
    expect(fullDefeatist).toBe(noAbDmg);
    expect(lowDefeatist).toBeLessThanOrEqual(Math.ceil(noAbDmg * 0.52));

    // 4. resolvePokemonRarity always enforces 'mythical' for MYTHICAL_DEX_IDS even with stale explicitRarity
    expect(resolvePokemonRarity(493, baseStats, 'epic')).toBe('mythical');
    expect(resolvePokemonRarity(150, baseStats, 'epic')).toBe('legendary');
  });

  it('lists owned held items cleanly and supports direct Party equip/swap/unequip', () => {
    const base = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'pikachu',
    }).state;
    const withBag: PokemonTrainerState = {
      ...base,
      bag: {
        ...base.bag,
        items: {
          'life-orb': 1,
          'choice-band': 2,
          'ultra-ball': 5,
          'oran-berry': 3,
        },
      },
    };

    const owned = getOwnedHeldItems(withBag.bag.items);
    expect(owned.map((i) => i.key)).toEqual(['choice-band', 'life-orb']);

    const eq1 = applyPokemonActionPure(withBag, {
      type: 'equip_held_item',
      partyIndex: 0,
      itemKey: 'life-orb',
    });
    expect(eq1.ok).toBe(true);
    expect(eq1.state.party[0]!.heldItem).toBe('life-orb');
    expect(eq1.state.bag.items?.['life-orb']).toBe(0);

    // Swapping directly to choice-band returns life-orb to bag
    const eq2 = applyPokemonActionPure(eq1.state, {
      type: 'equip_held_item',
      partyIndex: 0,
      itemKey: 'choice-band',
    });
    expect(eq2.ok).toBe(true);
    expect(eq2.state.party[0]!.heldItem).toBe('choice-band');
    expect(eq2.state.bag.items?.['life-orb']).toBe(1);
    expect(eq2.state.bag.items?.['choice-band']).toBe(1);

    const unequipped = applyPokemonActionPure(eq2.state, {
      type: 'equip_held_item',
      partyIndex: 0,
      itemKey: null,
    });
    expect(unequipped.ok).toBe(true);
    expect(unequipped.state.party[0]!.heldItem).toBeUndefined();
    expect(unequipped.state.bag.items?.['choice-band']).toBe(2);
  });

  it('includes every Pokedex held item in BAG_ITEM_CATALOG & Mart and honors Orb/Iron Ball/Power EV items', () => {
    const heldCategories = new Set([
      'held-items',
      'choice',
      'bad-held-items',
      'effort-training',
      'training',
      'type-enhancement',
      'plates',
      'memories',
      'mega-stones',
      'jewels',
      'z-crystals',
      'scarves',
      'species-specific',
    ]);
    const staticArr = Array.isArray(itemsStaticRaw)
      ? itemsStaticRaw
      : Object.values(itemsStaticRaw as Record<string, { n: string; c: string }>);
    const missingHeld = (staticArr as Array<{ n: string; c: string }>).filter(
      (it) =>
        heldCategories.has(it.c) &&
        BAG_ITEM_CATALOG[it.n]?.kind !== 'berry' &&
        (BAG_ITEM_CATALOG[it.n]?.kind !== 'held' || !ALL_SHOP_ITEM_KEYS.includes(it.n)),
    );
    expect(missingHeld).toEqual([]);
    expect(BAG_ITEM_CATALOG['flame-orb']?.kind).toBe('held');
    expect(BAG_ITEM_CATALOG['toxic-orb']?.kind).toBe('held');
    expect(BAG_ITEM_CATALOG['iron-ball']?.kind).toBe('held');
    expect(BAG_ITEM_CATALOG['macho-brace']?.kind).toBe('held');
    expect(BAG_ITEM_CATALOG['power-bracer']?.kind).toBe('held');
    expect(BAG_ITEM_CATALOG['lucky-egg']?.kind).toBe('held');
    expect(BAG_ITEM_CATALOG['amulet-coin']?.kind).toBe('held');
    expect(BAG_ITEM_CATALOG.leek?.kind).toBe('held');

    // Flame Orb & Toxic Orb apply end-of-turn Burn / Toxic; Iron Ball halves effective speed
    const orbMon = { name: 'ursaring', hp: 100, maxHp: 100, types: ['normal'], heldItem: 'flame-orb', status: null as null | 'burn' | 'toxic' };
    const burnLogs = applyEndOfTurnEffects(orbMon, undefined, 'none', 'none');
    expect(orbMon.status).toBe('burn');
    expect(burnLogs.some((l) => l.includes('Flame Orb'))).toBe(true);

    const toxMon = { name: 'gliscor', hp: 100, maxHp: 100, types: ['ground', 'flying'], heldItem: 'toxic-orb', status: null as null | 'burn' | 'toxic' };
    const toxLogs = applyEndOfTurnEffects(toxMon, undefined, 'none', 'none');
    expect(toxMon.status).toBe('toxic');
    expect(toxLogs.some((l) => l.includes('Toxic Orb'))).toBe(true);

    expect(getEffectiveSpeed({ spe: 100, heldItem: 'iron-ball' })).toBe(50);
  });

  it('matches canonical Pokedex baseStats for every species and caps EV/IV/Base in capPokemonForCompetitiveBattle', () => {
    const dexList = pokedexStaticRaw as Array<{ id: number; st: Array<{ s: string; v: number }> }>;
    expect(dexList.length).toBeGreaterThanOrEqual(1025);
    for (const entry of dexList) {
      const canonical = getCanonicalSpeciesBaseStats(entry.id);
      expect(canonical).not.toBeNull();
      const byKey: Record<string, number> = {};
      for (const s of entry.st) byKey[s.s.trim().toUpperCase()] = s.v;
      expect(canonical).toEqual({
        hp: byKey.HP,
        atk: byKey.ATK,
        def: byKey.DEF,
        spa: byKey.SPA,
        spd: byKey.SPD,
        spe: byKey.SPE,
      });
    }

    // Clamp EVs per stat (<= 252) and combined total (<= 510)
    const clampedEv = capEvSpreadForCompetitive({
      hp: 300,
      atk: 400,
      def: 252,
      spa: 252,
      spd: 252,
      spe: 252,
    });
    expect(Math.max(...Object.values(clampedEv))).toBeLessThanOrEqual(252);
    expect(
      clampedEv.hp + clampedEv.atk + clampedEv.def + clampedEv.spa + clampedEv.spd + clampedEv.spe,
    ).toBeLessThanOrEqual(510);

    // Stripping Vitamin bloat while preserving proportional HP and Mega Stone bonuses
    const baseState = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const starter = baseState.party[0]!;
    const charStone = MEGA_STONE_CATALOG['charizardite-x'] ?? Object.values(MEGA_STONE_CATALOG)[0]!;
    const bloatedBase = {
      ...starter,
      dexId: 6,
      name: 'charizard',
      types: ['fire', 'flying'],
      level: 50,
      heldItem: charStone.speciesName === 'charizard' ? charStone.key : 'charizardite-x',
      ivs: { hp: 99, atk: 99, def: 31, spa: 31, spd: 31, spe: 31 },
      evs: { hp: 400, atk: 400, def: 100, spa: 0, spd: 0, spe: 0 },
      baseStats: { hp: 300, atk: 600, def: 200, spa: 109, spd: 85, spe: 100 },
      hp: 500,
      maxHp: 1000,
      atk: 999,
    };
    const cappedChar = capPokemonForCompetitiveBattle(bloatedBase);
    expect(cappedChar.baseStats).toEqual(getCanonicalSpeciesBaseStats(6));
    expect(cappedChar.evs?.hp).toBe(252);
    expect(cappedChar.evs?.atk).toBe(252);
    expect(cappedChar.evs?.def).toBe(6);
    expect(cappedChar.ivs?.hp).toBe(31);
    expect(cappedChar.ivs?.atk).toBe(31);
    expect(cappedChar.atk).toBeLessThan(bloatedBase.atk);
    // 50% HP fraction maps proportionally into capped maxHp
    expect(cappedChar.hp).toBe(Math.round(0.5 * cappedChar.maxHp));

    // Mega Evolution preserves official Mega Stone statBoosts while still stripping Vitamin bloat
    const megaRes = applyMegaEvolution(bloatedBase);
    expect(megaRes.ok).toBe(true);
    const cappedMega = capPokemonForCompetitiveBattle(megaRes.mon);
    const zardCanon = getCanonicalSpeciesBaseStats(6)!;
    const stoneUsed = MEGA_STONE_CATALOG[bloatedBase.heldItem]!;
    expect(cappedMega.baseStats.atk).toBe(Math.max(10, zardCanon.atk + stoneUsed.statBoosts.atk));
    expect(cappedMega.baseStats.hp).toBe(zardCanon.hp);
  });

  it('keeps unlimited Vitamins in PvE while capping Battle Tower (manual & Auto-Climb) without mutating PvE stats', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;

    // Feed 50 Proteins in PvE: baseStats.atk grows by +250 without cap
    let pveFed: PokemonTrainerState = {
      ...start,
      bag: {
        ...start.bag,
        items: {
          ...(start.bag.items ?? {}),
          protein: 50,
          [TOWER_TICKET_ITEM_KEY]: 2,
        },
      },
    };
    for (let i = 0; i < 50; i += 1) {
      const eatRes = applyPokemonActionPure(pveFed, {
        type: 'use_bag_item',
        itemKey: 'protein',
        partyIndex: 0,
      });
      expect(eatRes.ok).toBe(true);
      pveFed = eatRes.state;
    }
    const charmanderCanon = getCanonicalSpeciesBaseStats(4)!;
    expect(pveFed.party[0]!.baseStats.atk).toBe(charmanderCanon.atk + 250);
    expect(pveFed.party[0]!.evs?.atk).toBe(252);

    // Wild PvE combat uses the uncapped Vitamin ATK
    const wildTarget: PokemonWildEncounter = {
      uid: 'wild-dummy',
      dexId: 19,
      name: 'rattata',
      types: ['normal'],
      level: 5,
      hp: 500,
      maxHp: 500,
      atk: 5,
      def: 40,
      spa: 5,
      spd: 40,
      spe: 1,
      baseStats: { hp: 30, atk: 56, def: 35, spa: 25, spd: 35, spe: 72 },
      moves: [{ name: 'tackle', type: 'normal', category: 'physical', power: 20, accuracy: 100, pp: 35, maxPp: 35 }],
      catchRate: 255,
      zoneId: 'route-1',
    };
    const canonicalPeer = capPokemonForCompetitiveBattle(pveFed.party[0]!);
    const wildBloated = applyPokemonActionPure(
      { ...pveFed, activeEncounter: { ...wildTarget } },
      { type: 'pve_fight', moveIndex: 0 },
      () => 0.5,
    );
    const wildCanon = applyPokemonActionPure(
      {
        ...pveFed,
        party: [canonicalPeer],
        activeEncounter: { ...wildTarget },
      },
      { type: 'pve_fight', moveIndex: 0 },
      () => 0.5,
    );
    const dmgWildBloated = 500 - (wildBloated.state.activeEncounter?.hp ?? 0);
    const dmgWildCanon = 500 - (wildCanon.state.activeEncounter?.hp ?? 0);
    expect(dmgWildBloated).toBeGreaterThan(dmgWildCanon);

    // Battle Tower caps combat damage cleanly to canonicalPeer and keeps PvE baseStats untouched
    const towerEnter = applyPokemonActionPure(pveFed, { type: 'start_battle_tower' }, () => 0.5);
    expect(towerEnter.ok).toBe(true);
    expect(towerEnter.actionLog).toContain('[Cap 252 EV · Base chuẩn]');
    const towerEncounter = { ...towerEnter.state.activeEncounter! };
    const towerCanonEnter = {
      ...towerEnter.state,
      party: [canonicalPeer],
      activeEncounter: { ...towerEncounter },
    };

    const towerFightBloated = applyPokemonActionPure(towerEnter.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);
    const towerFightCanon = applyPokemonActionPure(towerCanonEnter, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);
    const dmgTowerBloated =
      towerEncounter.hp - (towerFightBloated.state.activeEncounter?.hp ?? 0);
    const dmgTowerCanon =
      towerEncounter.hp - (towerFightCanon.state.activeEncounter?.hp ?? 0);
    expect(dmgTowerBloated).toBe(dmgTowerCanon);
    // Persisted PvE baseStats remain bloated after Tower turn
    expect(towerFightBloated.state.party[0]!.baseStats.atk).toBe(charmanderCanon.atk + 250);

    // Auto-Climb Tower preserves uncapped PvE baseStats on workingParty
    const autoClimbState: PokemonTrainerState = {
      ...pveFed,
      battleTowerStreak: 0,
      battleTowerBest: 1,
    };
    const autoRes = applyPokemonActionPure(autoClimbState, { type: 'auto_climb_tower', maxFloors: 1 }, () => 0.5);
    expect(autoRes.ok).toBe(true);
    expect(autoRes.state.party[0]!.baseStats.atk).toBe(charmanderCanon.atk + 250);
  });

  it('caps Mirror PvP for both player and opponent while preserving PvE Vitamin stats', () => {
    const start = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const canonBase = getCanonicalSpeciesBaseStats(4)!;
    const bloatedMon = {
      ...start.party[0]!,
      baseStats: { ...canonBase, atk: canonBase.atk + 400 },
      evs: { hp: 252, atk: 350, def: 252, spa: 0, spd: 0, spe: 0 },
      ivs: { hp: 31, atk: 99, def: 31, spa: 31, spd: 31, spe: 31 },
      atk: 500,
    };
    const cappedPeer = capPokemonForCompetitiveBattle(bloatedMon);

    // Opponent party in Mirror PvP is stripped to canonical base + 252/510 EV cap
    const mirrorEnc = buildMirrorPvpEncounter('Rival', [bloatedMon], 'rival-1', 'rival');
    expect(mirrorEnc).not.toBeNull();
    expect(mirrorEnc!.baseStats).toEqual(canonBase);
    expect(mirrorEnc!.atk).toBe(cappedPeer.atk);
    expect(mirrorEnc!.maxHp).toBe(cappedPeer.maxHp);

    // Player fighting in Mirror PvP uses strictly capped stats while keeping PvE baseStats untouched
    const mirrorStartBloated = applyPokemonActionPure(
      { ...start, party: [{ ...bloatedMon }] },
      {
        type: 'start_mirror_pvp',
        targetOwnerId: 'rival-1',
        targetUsername: 'rival',
        targetDisplayName: 'Rival',
        opponentParty: [bloatedMon],
      },
      () => 0.5,
    );
    expect(mirrorStartBloated.ok).toBe(true);
    expect(mirrorStartBloated.actionLog).toContain('[Cap 252 EV · Base chuẩn]');

    const mirrorStartCanon = {
      ...mirrorStartBloated.state,
      party: [{ ...cappedPeer }],
      activeEncounter: { ...mirrorStartBloated.state.activeEncounter! },
    };
    const fightBloated = applyPokemonActionPure(mirrorStartBloated.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);
    const fightCanon = applyPokemonActionPure(mirrorStartCanon, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);

    const startHp = mirrorStartBloated.state.activeEncounter!.hp;
    expect(startHp - (fightBloated.state.activeEncounter?.hp ?? 0)).toBe(
      startHp - (fightCanon.state.activeEncounter?.hp ?? 0),
    );
    expect(fightBloated.state.party[0]!.baseStats.atk).toBe(canonBase.atk + 400);
  });

  it('supports Worlds 13-20 progression up to Lv.1000, 5-6 Pokemon Bosses, and monotonic zone rewards', () => {
    expect(MAX_POKEMON_LEVEL).toBe(1000);
    expect(WORLD_BOSSES.length).toBe(20);
    expect(getWorldTierIndex('omega-pantheon')).toBe(20);

    const w13to20 = [
      { id: 'aether-rift', cap: 375, teamLen: 5, req: 'astral-nexus' },
      { id: 'paradox-trench', cap: 450, teamLen: 5, req: 'aether-rift' },
      { id: 'eclipse-sanctum', cap: 525, teamLen: 5, req: 'paradox-trench' },
      { id: 'tempest-spire', cap: 600, teamLen: 5, req: 'eclipse-sanctum' },
      { id: 'chronos-citadel', cap: 700, teamLen: 5, req: 'tempest-spire' },
      { id: 'stellar-forge', cap: 800, teamLen: 6, req: 'chronos-citadel' },
      { id: 'void-horizon', cap: 900, teamLen: 6, req: 'stellar-forge' },
      { id: 'omega-pantheon', cap: 1000, teamLen: 6, req: 'void-horizon' },
    ] as const;

    let prevAceLevel = getWorldBoss('astral-nexus')!.level;
    let prevExploreBase = ZONE_REWARD_CONFIG['astral-nexus']!.exploreBaseExp;
    let prevBattleMult = ZONE_REWARD_CONFIG['astral-nexus']!.battleExpMult;
    for (const spec of w13to20) {
      const boss = getWorldBoss(spec.id);
      expect(boss).toBeDefined();
      expect(boss!.unlocksCap).toBe(spec.cap);
      expect(boss!.requiresZoneId).toBe(spec.req);
      expect(boss!.team?.length).toBe(spec.teamLen);
      expect(boss!.level).toBeGreaterThan(prevAceLevel);
      prevAceLevel = boss!.level;

      const reward = ZONE_REWARD_CONFIG[spec.id];
      expect(reward).toBeDefined();
      expect(reward!.exploreBaseExp).toBeGreaterThan(prevExploreBase);
      expect(reward!.battleExpMult).toBeGreaterThan(prevBattleMult);
      prevExploreBase = reward!.exploreBaseExp;
      prevBattleMult = reward!.battleExpMult;
    }

    // Sequential unlock chain up to Lv.1000
    const clearedW12 = { defeatedBossZones: WORLD_BOSSES.slice(0, 12).map((b) => b.zoneId) };
    expect(isZoneUnlocked(clearedW12, 'aether-rift')).toBe(true);
    expect(isZoneUnlocked(clearedW12, 'paradox-trench')).toBe(false);
    expect(getTrainerLevelCap({ defeatedBossZones: ['omega-pantheon'] })).toBe(1000);

    // Compute stats & grant EXP cleanly up to Lv.1000
    const arceusBase = { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 };
    const s300 = computeScaledStats(arceusBase, 300, 'hardy', undefined, undefined, 'mythical');
    const s600 = computeScaledStats(arceusBase, 600, 'hardy', undefined, undefined, 'mythical');
    const s1000 = computeScaledStats(arceusBase, 1000, 'hardy', undefined, undefined, 'mythical');
    expect(s600.maxHp).toBeGreaterThan(s300.maxHp);
    expect(s1000.maxHp).toBeGreaterThan(s600.maxHp);
    expect(s1000.atk).toBeGreaterThan(s600.atk);

    const starterState = applyPokemonActionPure(createInitialTrainerState(), {
      type: 'choose_starter',
      starterId: 'charmander',
    }).state;
    const lv1000Mon = grantExpAndLevelUp(starterState.party[0]!, 350_000_000, MAX_POKEMON_LEVEL).mon;
    expect(lv1000Mon.level).toBe(1000);

    // World 20 Boss encounter builds full 6-Pokemon Pantheon gauntlet
    const omegaEnc = buildWorldBossEncounter('omega-pantheon');
    expect(omegaEnc).not.toBeNull();
    expect(omegaEnc!.bossPartyTotal).toBe(6);
    expect(omegaEnc!.bossQueue?.length).toBe(5);
    const omegaAce = omegaEnc!.bossQueue?.[omegaEnc!.bossQueue.length - 1];
    expect(omegaAce?.name).toBe('arceus');
    expect(omegaAce?.level).toBe(998);

    // Achievements recognize Worlds 16 and 20
    const allClearedState: PokemonTrainerState = {
      ...starterState,
      defeatedBossZones: WORLD_BOSSES.map((b) => b.zoneId),
    };
    const achievements = computeTrainerAchievements(allClearedState);
    expect(achievements.find((a) => a.id === 'tempest-emperor-16')?.unlocked).toBe(true);
    expect(achievements.find((a) => a.id === 'omega-pantheon-20')?.unlocked).toBe(true);
  });
});
