/**
 * @file src/events/__tests__/events.test.ts
 * @brief Unit tests for Community Event reward sanitization, formatting, UTC+7 repeat cycles, live daily/weekly/lifetime quest metrics, and schedule statuses.
 */

import { describe, expect, it } from 'vitest';
import { createInitialGardenState } from '../../garden/gardenEngine';
import { createInitialMutantGarden } from '../../mutant/mutantEngine';
import { createInitialTrainerState } from '../../pokemon/pokemonEngine';
import { syncQuestBoard } from '../../pokemon/pokemonQuests';
import {
  TOWER_CONQUEST_EVENT_ID,
  buildScopedClaimKey,
  buildTowerConquestEndlessMilestone,
  buildTowerConquestFirst100Quests,
  computeEventCycleKey,
  computeNextEventResetIso,
  evaluateQuestMetricValue,
  expandTowerConquestQuests,
  formatRewardParts,
  hasAnyReward,
  resolveEventStatus,
  sanitizeEventReward,
} from '../eventHelpers';

describe('Community Event Helpers', () => {
  it('sanitizes negative/fractional rewards and formats human-readable reward labels', () => {
    const clean = sanitizeEventReward({
      pokemonYen: 100_000.8,
      towerTickets: 1,
      pokemonBp: -10,
      ultraBalls: 5,
      masterBalls: 0,
      gardenVnd: 25_000,
      pokemonItems: { ' Life-Orb ': 2, invalid: 0 },
    });

    expect(clean).toEqual({
      pokemonYen: 100_000,
      towerTickets: 1,
      ultraBalls: 5,
      gardenVnd: 25_000,
      pokemonItems: { 'life-orb': 2 },
    });
    expect(hasAnyReward(clean)).toBe(true);
    expect(hasAnyReward({})).toBe(false);

    const parts = formatRewardParts({ ...clean, pokemonItems: { 'life-orb': 2, 'gold-bottle-cap': 1 } });
    expect(parts).toContain('+100,000 ¥');
    expect(parts).toContain('+1 Vé Leo Tháp');
    expect(parts).toContain('+5 Ultra Ball');
    expect(parts).toContain('+25,000đ VNĐ Nông trại');
    expect(parts).toContain('+2x Life Orb');
    expect(parts).toContain('+1x Gold Bottle Cap');
  });

  it('computes UTC+7 cycle keys, next reset boundaries, and cycle-scoped claim keys cleanly', () => {
    const vnMorningMs = Date.parse('2026-12-03T09:00:00+07:00');
    expect(computeEventCycleKey('once', vnMorningMs)).toBe('once');
    expect(computeEventCycleKey('daily', vnMorningMs)).toBe('daily:2026-12-03');
    expect(computeEventCycleKey('weekly', vnMorningMs)).toBe('weekly:2026-W49');
    expect(computeEventCycleKey('monthly', vnMorningMs)).toBe('monthly:2026-12');

    expect(computeNextEventResetIso('once', vnMorningMs)).toBeNull();
    expect(computeNextEventResetIso('daily', vnMorningMs)).toBe(
      new Date('2026-12-04T00:00:00+07:00').toISOString(),
    );
    // Dec 3, 2026 is Thursday -> next Monday is Dec 7, 2026 00:00+07:00
    expect(computeNextEventResetIso('weekly', vnMorningMs)).toBe(
      new Date('2026-12-07T00:00:00+07:00').toISOString(),
    );
    expect(computeNextEventResetIso('monthly', vnMorningMs)).toBe(
      new Date('2027-01-01T00:00:00+07:00').toISOString(),
    );

    expect(buildScopedClaimKey('direct', 'once')).toBe('direct');
    expect(buildScopedClaimKey('direct', 'daily:2026-12-03')).toBe('direct@daily:2026-12-03');
  });

  it('evaluates live lifetime, daily, and weekly Pokémon & Garden quest metrics accurately', () => {
    const day1Ms = Date.parse('2026-12-03T10:00:00+07:00');
    const day2Ms = Date.parse('2026-12-04T10:00:00+07:00');

    const trainer = createInitialTrainerState();
    trainer.starterChosen = true;
    trainer.pveWins = 12;
    trainer.caughtDexIds = [1, 4, 7, 25];
    trainer.battleTowerBest = 8;
    trainer.defeatedBossZones = ['route-1'];
    trainer.dailyDispatchDate = '2026-12-03';
    trainer.dailyDispatchCount = 3;
    trainer.dailyEggHatchDate = '2026-12-03';
    trainer.dailyEggHatchCount = 2;
    trainer.questBoard = syncQuestBoard(undefined, day1Ms);
    trainer.questBoard.items = trainer.questBoard.items.map((q) => {
      if (q.id === 'd-pve-win') return { ...q, progress: 4 };
      if (q.id === 'd-catch-mon') return { ...q, progress: 2 };
      if (q.id === 'd-tower-clear') return { ...q, progress: 3 };
      if (q.id === 'w-pve-25') return { ...q, progress: 11 };
      return q;
    });
    trainer.careerStats = {
      ...trainer.careerStats,
      totalCaught: 6,
      totalTowerClears: 8,
      totalEggsHatched: 2,
      totalRaidsJoined: 1,
    };
    const garden = createInitialGardenState();
    garden.balanceVnd = 75_000;

    expect(evaluateQuestMetricValue('always_ready', trainer, garden, day1Ms)).toBe(1);
    expect(evaluateQuestMetricValue('pokemon_starter_chosen', trainer, garden, day1Ms)).toBe(1);
    expect(evaluateQuestMetricValue('pokemon_pve_wins', trainer, garden, day1Ms)).toBe(12);
    expect(evaluateQuestMetricValue('pokemon_caught_total', trainer, garden, day1Ms)).toBe(6);
    expect(evaluateQuestMetricValue('pokemon_dex_unique', trainer, garden, day1Ms)).toBe(4);
    expect(evaluateQuestMetricValue('pokemon_tower_best', trainer, garden, day1Ms)).toBe(8);
    expect(evaluateQuestMetricValue('pokemon_daily_pve_wins', trainer, garden, day1Ms)).toBe(4);
    expect(evaluateQuestMetricValue('pokemon_daily_catches', trainer, garden, day1Ms)).toBe(2);
    expect(evaluateQuestMetricValue('pokemon_daily_tower_clears', trainer, garden, day1Ms)).toBe(3);
    expect(evaluateQuestMetricValue('pokemon_daily_dispatches', trainer, garden, day1Ms)).toBe(3);
    expect(evaluateQuestMetricValue('pokemon_daily_egg_hatches', trainer, garden, day1Ms)).toBe(2);
    expect(evaluateQuestMetricValue('pokemon_weekly_pve_wins', trainer, garden, day1Ms)).toBe(11);
    expect(evaluateQuestMetricValue('garden_balance_vnd', trainer, garden, day1Ms)).toBe(75_000);

    // On Day 2 (00:00 VN reset), stale daily progress evaluates to 0 while weekly still retains progress
    expect(evaluateQuestMetricValue('pokemon_daily_pve_wins', trainer, garden, day2Ms)).toBe(0);
    expect(evaluateQuestMetricValue('pokemon_daily_dispatches', trainer, garden, day2Ms)).toBe(0);
    expect(evaluateQuestMetricValue('pokemon_weekly_pve_wins', trainer, garden, day2Ms)).toBe(11);
  });

  it('resolves active, upcoming, ended, and disabled schedule states', () => {
    const now = Date.parse('2026-12-03T10:00:00Z');
    expect(resolveEventStatus({ enabled: false }, now)).toBe('disabled');
    expect(resolveEventStatus({ enabled: true, startsAt: null, endsAt: null }, now)).toBe('active');
    expect(
      resolveEventStatus({ enabled: true, startsAt: '2026-12-04T00:00:00Z', endsAt: null }, now),
    ).toBe('upcoming');
    expect(
      resolveEventStatus({ enabled: true, startsAt: null, endsAt: '2026-12-02T23:59:59Z' }, now),
    ).toBe('ended');
    expect(
      resolveEventStatus(
        {
          enabled: true,
          startsAt: '2026-12-01T00:00:00Z',
          endsAt: '2026-12-10T00:00:00Z',
        },
        now,
      ),
    ).toBe('active');
  });

  it('builds 21 diverse Tower Conquest milestones for Floors 1-100 and scales Yen + BP + Tickets + Master Balls endlessly past 100', () => {
    expect(TOWER_CONQUEST_EVENT_ID).toBe('tower-conquest');

    const first100 = buildTowerConquestFirst100Quests();
    expect(first100).toHaveLength(21);
    expect(first100[0]?.target).toBe(1);
    expect(first100[first100.length - 1]?.target).toBe(100);

    // Every multiple of 10 in 1..100 grants +1 Tower Ticket; every multiple of 50 grants +1 Master Ball
    for (const q of first100) {
      if (q.target % 10 === 0) {
        expect(q.reward.towerTickets).toBe(1);
      }
      if (q.target % 50 === 0) {
        expect(q.reward.masterBalls).toBe(1);
      }
    }

    // 100+ endless milestones give strictly Yen + BP + 1 Tower Ticket (+1 Master Ball every 50 floors)
    const f110 = buildTowerConquestEndlessMilestone(110);
    expect(f110.id).toBe('q-tower-f110');
    expect(f110.target).toBe(110);
    expect(f110.reward).toEqual({
      pokemonYen: 45_000,
      pokemonBp: 11,
      towerTickets: 1,
    });

    const f150 = buildTowerConquestEndlessMilestone(150);
    expect(f150.id).toBe('q-tower-f150');
    expect(f150.target).toBe(150);
    expect(f150.reward).toEqual({
      pokemonYen: 65_000,
      pokemonBp: 15,
      towerTickets: 1,
      masterBalls: 1,
    });

    const expanded0 = expandTowerConquestQuests(first100, 0, new Set());
    expect(expanded0[0]?.target).toBe(1);
    expect(expanded0[expanded0.length - 1]?.target).toBe(200);

    const expandedHigh = expandTowerConquestQuests(first100, 260, new Set());
    expect(expandedHigh[expandedHigh.length - 1]?.target).toBe(350);
    expect(expandedHigh.some((q) => q.id === 'q-tower-f300' && q.reward.masterBalls === 1)).toBe(true);
  });

  it('sanitizes, formats, and evaluates cross-game rewards and metrics across Pokémon, Garden/Bistro, Mutant Garden, and Stock', () => {
    const nowMs = Date.parse('2026-12-03T11:00:00Z');
    const clean = sanitizeEventReward({
      greatBalls: 4,
      pokemonPotions: 2,
      pokemonBerries: { 'pomeg-berry': 3 },
      pokemonUnlockCharms: ['exp-charm', 'amulet-crown'],
      pokemonGrants: [
        {
          dexId: 25,
          name: 'Pikachu',
          types: ['Electric'],
          level: 15,
          isShiny: true,
        },
      ],
      gardenInventory: { baseFertilizer: 5, seed_rice: 10 },
      bistroGachaTickets: 2,
      bistroXp: 120,
      flowerSeeds: { rose: 3 },
      flowerBundles: { sunflower: 2 },
      mutantCoins: 8_000,
      mutantSeeds: { carrot: 5 },
      mutantSupplies: { compost: 2 },
      mutantTools: { autoWater: 1 },
      stockCashVnd: 2_500_000,
    });

    expect(hasAnyReward(clean)).toBe(true);
    expect(clean.greatBalls).toBe(4);
    expect(clean.pokemonBerries).toEqual({ 'pomeg-berry': 3 });
    expect(clean.pokemonUnlockCharms).toEqual(['exp-charm', 'amulet-crown']);
    expect(clean.pokemonGrants?.[0]).toMatchObject({
      dexId: 25,
      name: 'pikachu',
      types: ['electric'],
      level: 15,
      isShiny: true,
    });
    expect(clean.gardenInventory).toEqual({ baseFertilizer: 5, seed_rice: 10 });
    expect(clean.bistroGachaTickets).toBe(2);
    expect(clean.mutantCoins).toBe(8_000);
    expect(clean.stockCashVnd).toBe(2_500_000);

    const formatted = formatRewardParts(clean);
    expect(formatted).toContain('+4 Great Ball');
    expect(formatted).toContain('+2 Potion');
    expect(formatted).toContain('+3x pomeg-berry');
    expect(formatted).toContain('+★ PIKACHU Lv.15');
    expect(formatted).toContain('+700,000đ Quỹ Nhân Sự Bistro');
    expect(formatted).toContain('+8,000 Coin Đột Biến');
    expect(formatted).toContain('+2,500,000đ VNĐ Chứng khoán');

    const trainer = createInitialTrainerState();
    trainer.pvpElo = 1350;
    trainer.party = [
      { dexId: 25, name: 'pikachu', types: ['electric'], level: 68 } as unknown as typeof trainer.party[number],
    ];
    trainer.careerStats = { ...trainer.careerStats, totalShinyCaught: 3, totalRaidDamage: 125_000 };

    const garden = createInitialGardenState();
    garden.cycle = 14;
    garden.unlockedAnnualPlots = 18;
    if (garden.restaurant) {
      garden.restaurant = {
        ...garden.restaurant,
        level: 4,
        totalRevenueVnd: 950_000,
        bestServiceStreak: 9,
      };
    }
    if (garden.flowerBackyard) {
      garden.flowerBackyard = {
        ...garden.flowerBackyard,
        totalFlowersHarvested: 22,
        totalHoneyCollected: 7,
      };
    }

    const mutant = createInitialMutantGarden('tester-1', nowMs);
    const mutantPopulated = {
      ...mutant,
      coins: 55_000,
      farmingLevel: 6,
      discoveredEffects: ['golden', 'rainbow'] as typeof mutant.discoveredEffects,
      stats: { ...mutant.stats, planted: 30, harvested: 24, earned: 90_000 },
      dailyQuests: { dayKey: '2026-12-03', harvested: 8, seedMakerQueued: 0, mutationsGained: 1, claimed: [] },
    };

    const stock = {
      ownerId: 'tester-1',
      cashVnd: 12_000_000,
      positions: [{ symbol: 'FPT', qty: 100, avgCost: 110 }],
      orders: [{ id: 'o1', symbol: 'FPT', side: 'buy' as const, qty: 100, price: 110, totalVnd: 11_000_000, createdAt: '' }],
      updatedAt: '',
    };

    expect(evaluateQuestMetricValue('pokemon_shiny_caught', trainer, garden, nowMs)).toBe(3);
    expect(evaluateQuestMetricValue('pokemon_pvp_elo', trainer, garden, nowMs)).toBe(1350);
    expect(evaluateQuestMetricValue('pokemon_raid_damage', trainer, garden, nowMs)).toBe(125_000);
    expect(evaluateQuestMetricValue('pokemon_party_max_level', trainer, garden, nowMs)).toBe(68);
    expect(evaluateQuestMetricValue('garden_cycle', trainer, garden, nowMs)).toBe(14);
    expect(evaluateQuestMetricValue('garden_unlocked_plots', trainer, garden, nowMs)).toBe(18);
    expect(evaluateQuestMetricValue('garden_restaurant_level', trainer, garden, nowMs)).toBe(4);
    expect(evaluateQuestMetricValue('garden_flowers_harvested', trainer, garden, nowMs)).toBe(22);
    expect(evaluateQuestMetricValue('garden_honey_collected', trainer, garden, nowMs)).toBe(7);
    expect(evaluateQuestMetricValue('mutant_coins', trainer, garden, nowMs, mutantPopulated, stock)).toBe(55_000);
    expect(evaluateQuestMetricValue('mutant_level', trainer, garden, nowMs, mutantPopulated, stock)).toBe(6);
    expect(evaluateQuestMetricValue('mutant_harvested', trainer, garden, nowMs, mutantPopulated, stock)).toBe(24);
    expect(evaluateQuestMetricValue('mutant_discovered_effects', trainer, garden, nowMs, mutantPopulated, stock)).toBe(2);
    expect(evaluateQuestMetricValue('mutant_daily_harvested', trainer, garden, nowMs, mutantPopulated, stock)).toBe(8);
    expect(evaluateQuestMetricValue('stock_cash_vnd', trainer, garden, nowMs, mutantPopulated, stock)).toBe(12_000_000);
    expect(evaluateQuestMetricValue('stock_positions_count', trainer, garden, nowMs, mutantPopulated, stock)).toBe(1);
    expect(evaluateQuestMetricValue('stock_orders_count', trainer, garden, nowMs, mutantPopulated, stock)).toBe(1);
  });
});
