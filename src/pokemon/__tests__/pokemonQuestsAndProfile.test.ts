/**
 * @file src/pokemon/__tests__/pokemonQuestsAndProfile.test.ts
 * @brief Unit tests for Daily/Weekly Quests, Pokédex Completion Milestones, Career Stats, and MVP resolution.
 */

import { describe, expect, it } from 'vitest';
import type { PokemonWildEncounter } from '../../../shared/types';
import {
  applyPokemonActionPure,
  createInitialTrainerState,
  DEX_MILESTONES,
  getVnDateKey,
  getVnIsoWeekKey,
  normalizeTrainerState,
  resolveMvpAndTopTypes,
  syncQuestBoard,
} from '../pokemonEngine';

/**
 * @brief Creates a fresh trainer state with a starter Pokémon chosen.
 * @param starterId Starter species key.
 * @return Initialized trainer state.
 */
function makeReadyTrainer(starterId: 'charmander' | 'squirtle' | 'bulbasaur' = 'charmander') {
  const init = createInitialTrainerState();
  const res = applyPokemonActionPure(init, { type: 'choose_starter', starterId });
  expect(res.ok).toBe(true);
  return res.state;
}

/**
 * @brief Generates a weak Lv.1 wild encounter for deterministic quest progression tests.
 * @param isShiny Whether the encounter is Shiny.
 * @return Weak wild encounter fixture.
 */
function makeEasyWild(isShiny = false): PokemonWildEncounter {
  return {
    uid: 'wild-quest-1',
    dexId: 19,
    name: 'rattata',
    types: ['normal'],
    teraType: 'normal',
    level: 1,
    hp: 1,
    maxHp: 1,
    atk: 5,
    def: 5,
    spa: 5,
    spd: 5,
    spe: 1,
    baseStats: { hp: 30, atk: 56, def: 35, spa: 25, spd: 35, spe: 72 },
    moves: [
      { name: 'tackle', type: 'normal', category: 'physical', power: 20, accuracy: 100, pp: 35, maxPp: 35 },
    ],
    catchRate: 255,
    zoneId: 'route-1',
    isShiny,
  };
}

describe('pokemonQuests & Career Profile', () => {
  it('generates 4 daily and 3 weekly quests using UTC+7 calendar and ISO week boundaries', () => {
    const day1Utc = Date.UTC(2026, 4, 18, 16, 59, 0); // 2026-05-18 23:59 VN (Monday)
    const day2Utc = Date.UTC(2026, 4, 18, 17, 5, 0); // 2026-05-19 00:05 VN (Tuesday)
    const nextWeekUtc = Date.UTC(2026, 4, 25, 17, 5, 0); // 2026-05-26 VN (next ISO week)

    expect(getVnDateKey(day1Utc)).toBe('2026-05-18');
    expect(getVnDateKey(day2Utc)).toBe('2026-05-19');
    expect(getVnIsoWeekKey(day1Utc)).toBe(getVnIsoWeekKey(day2Utc));
    expect(getVnIsoWeekKey(nextWeekUtc)).not.toBe(getVnIsoWeekKey(day2Utc));

    const board1 = syncQuestBoard(undefined, day1Utc);
    expect(board1.items.filter((q) => q.period === 'daily')).toHaveLength(4);
    expect(board1.items.filter((q) => q.period === 'weekly')).toHaveLength(3);

    // Simulate partial completion on day 1
    board1.items[0]!.progress = 5;
    board1.items[0]!.claimed = true;
    const weeklyIdx = board1.items.findIndex((q) => q.period === 'weekly');
    board1.items[weeklyIdx]!.progress = 12;

    // Next day resets daily quests while keeping weekly progress
    const board2 = syncQuestBoard(board1, day2Utc);
    expect(board2.items[0]!.progress).toBe(0);
    expect(board2.items[0]!.claimed).toBe(false);
    expect(board2.items[weeklyIdx]!.progress).toBe(12);

    // Next week resets weekly quests too
    const board3 = syncQuestBoard(board2, nextWeekUtc);
    expect(board3.items[weeklyIdx]!.progress).toBe(0);
  });

  it('tracks PvE victory, capture, career stats, and allows claiming quest rewards once', () => {
    const nowMs = Date.UTC(2026, 4, 20, 6, 0, 0);
    let state = normalizeTrainerState(makeReadyTrainer('charmander'), nowMs);

    // Complete 5 PvE wins to finish Daily 'd-pve-win'
    for (let i = 0; i < 5; i += 1) {
      const started = applyPokemonActionPure(
        state,
        { type: 'start_pve', encounter: makeEasyWild(false) },
        () => 0.1,
        nowMs,
      );
      expect(started.ok).toBe(true);
      const won = applyPokemonActionPure(started.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.1, nowMs);
      expect(won.ok).toBe(true);
      state = won.state;
    }

    const pveQuest = state.questBoard?.items.find((q) => q.id === 'd-pve-win');
    expect(pveQuest?.progress).toBe(5);
    expect(pveQuest?.claimed).toBe(false);

    // Weekly PvE quest tracks too
    expect(state.questBoard?.items.find((q) => q.id === 'w-pve-25')?.progress).toBe(5);

    // Career stats & MVP Ace updated
    expect(state.careerStats?.totalPveWins).toBe(5);
    expect(state.careerStats?.winsByType?.fire).toBe(5);
    const { mvpMon, mvpWins, topTypes } = resolveMvpAndTopTypes(state);
    expect(mvpMon?.uid).toBe(state.party[0]!.uid);
    expect(mvpWins).toBe(5);
    expect(topTypes[0]?.type).toBe('fire');

    // Premature claim on incomplete quest fails
    const premature = applyPokemonActionPure(
      state,
      { type: 'claim_quest_reward', questId: 'd-catch-mon' },
      () => 0.5,
      nowMs,
    );
    expect(premature.ok).toBe(false);

    // Claim completed daily quest grants reward + items
    const yenBefore = state.yen;
    const claimed = applyPokemonActionPure(
      state,
      { type: 'claim_quest_reward', questId: 'd-pve-win' },
      () => 0.5,
      nowMs,
    );
    expect(claimed.ok).toBe(true);
    expect(claimed.state.yen).toBe(yenBefore + 3_500);
    expect(claimed.state.bag.items?.['ultra-ball']).toBe(2);

    // Duplicate claim blocked
    const dup = applyPokemonActionPure(
      claimed.state,
      { type: 'claim_quest_reward', questId: 'd-pve-win' },
      () => 0.5,
      nowMs,
    );
    expect(dup.ok).toBe(false);
  });

  it('tracks Shiny captures in careerStats and guards Pokédex milestone claims', () => {
    const state = makeReadyTrainer('squirtle');
    const shinyEnc = makeEasyWild(true);
    const started = applyPokemonActionPure(state, { type: 'start_pve', encounter: shinyEnc });
    const caught = applyPokemonActionPure(
      started.state,
      { type: 'pve_throw_ball', ballType: 'masterBall' },
      () => 0.1,
    );
    expect(caught.ok).toBe(true);
    expect(caught.state.careerStats?.totalCaught).toBe(1);
    expect(caught.state.careerStats?.totalShinyCaught).toBe(1);
    expect(caught.state.questBoard?.items.find((q) => q.id === 'd-catch-mon')?.progress).toBe(1);

    // Locked milestone below threshold
    const blocked = applyPokemonActionPure(caught.state, { type: 'claim_dex_milestone', threshold: 50 });
    expect(blocked.ok).toBe(false);

    // Grant 50+ unique dex IDs and claim milestone 50 + 800 (Master Ball test)
    const richDexState = {
      ...caught.state,
      caughtDexIds: Array.from({ length: 800 }, (_, i) => i + 1),
    };
    const claim50 = applyPokemonActionPure(richDexState, { type: 'claim_dex_milestone', threshold: 50 });
    expect(claim50.ok).toBe(true);
    expect(claim50.state.claimedDexMilestones).toContain(50);
    expect(claim50.state.bag.items?.['ultra-ball']).toBe(10);

    const mbBefore = claim50.state.bag.masterBall;
    const claim800 = applyPokemonActionPure(claim50.state, { type: 'claim_dex_milestone', threshold: 800 });
    expect(claim800.ok).toBe(true);
    expect(claim800.state.bag.masterBall).toBe(mbBefore + 2);
    expect(DEX_MILESTONES).toHaveLength(6);

    // Duplicate milestone claim blocked
    const dup800 = applyPokemonActionPure(claim800.state, { type: 'claim_dex_milestone', threshold: 800 });
    expect(dup800.ok).toBe(false);
  });
});
