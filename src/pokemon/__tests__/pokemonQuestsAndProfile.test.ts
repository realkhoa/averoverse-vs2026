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

  it('runs multi-Pokémon Offline Mirror PvP with STRICT 0 ELO change, 5/day capped BP rewards, and PvP Season claim guards', () => {
    const nowMs = Date.UTC(2026, 4, 20, 6, 0, 0);
    let challenger = normalizeTrainerState(makeReadyTrainer('charmander'), nowMs);
    challenger.pvpElo = 1350;
    challenger.pvpWins = 4;
    challenger.pvpLosses = 2;
    challenger.party[0]!.level = 12;
    challenger.party[0]!.atk = 80;
    challenger.party[0]!.spa = 80;
    challenger.party[0]!.spe = 90;
    challenger.party[0]!.moves = [
      { name: 'flamethrower', type: 'fire', category: 'special', power: 95, accuracy: 100, pp: 15, maxPp: 15 },
    ];

    // Opponent has 2 weak Lv.1 Pokémon to verify bossQueue progression + strict 0 ELO invariant
    const oppBase = makeReadyTrainer('squirtle');
    const oppMon1 = { ...oppBase.party[0]!, uid: 'opp-m1', level: 1, hp: 1, maxHp: 1, spd: 5, spe: 5 };
    const oppMon2 = { ...oppBase.party[0]!, uid: 'opp-m2', name: 'pikachu', dexId: 25, types: ['electric'], level: 1, hp: 1, maxHp: 1, spd: 5, spe: 5 };

    const started = applyPokemonActionPure(
      challenger,
      {
        type: 'start_mirror_pvp',
        targetOwnerId: 'opp-owner-1',
        targetDisplayName: 'Rival Blue',
        opponentParty: [oppMon1, oppMon2],
      },
      () => 0.1,
      nowMs,
    );
    expect(started.ok).toBe(true);
    expect(started.state.activeEncounter?.isMirrorPvp).toBe(true);
    expect(started.state.activeEncounter?.bossPartyTotal).toBe(2);

    // Throwing PokéBall at Mirror trainer's Pokémon must be blocked
    const ballBlocked = applyPokemonActionPure(started.state, { type: 'pve_throw_ball', ballType: 'masterBall' }, () => 0.1, nowMs);
    expect(ballBlocked.ok).toBe(false);

    // KO #1 advances queue to oppMon2 cleanly
    const ko1 = applyPokemonActionPure(started.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.1, nowMs);
    expect(ko1.ok).toBe(true);
    expect(ko1.state.activeEncounter?.isMirrorPvp).toBe(true);
    expect(ko1.state.activeEncounter?.bossPartyIndex).toBe(2);

    // KO #2 finishes match -> STRICT 0 ELO change, +2 BP within daily cap, +totalMirrorWins
    const yenBefore = ko1.state.yen;
    const bpBefore = ko1.state.battlePoints ?? 0;
    const ko2 = applyPokemonActionPure(ko1.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.1, nowMs);
    expect(ko2.ok).toBe(true);
    expect(ko2.state.activeEncounter).toBeNull();
    expect(ko2.state.pvpElo).toBe(1350);
    expect(ko2.state.pvpWins).toBe(4);
    expect(ko2.state.pvpLosses).toBe(2);
    expect(ko2.state.battlePoints).toBe(bpBefore + 2);
    expect(ko2.state.yen).toBeGreaterThanOrEqual(yenBefore + 3_000);
    expect(ko2.state.careerStats?.totalMirrorWins).toBe(1);
    expect(ko2.state.dailyMirrorRewardCount).toBe(1);

    // Verify daily 5/day cap drops BP gain to 0 on 6th fight while preserving strict 0 ELO
    challenger = { ...ko2.state, dailyMirrorRewardCount: 5 };
    const start6 = applyPokemonActionPure(
      challenger,
      { type: 'start_mirror_pvp', targetOwnerId: 'opp-owner-2', opponentParty: [oppMon1] },
      () => 0.1,
      nowMs,
    ).state;
    const win6 = applyPokemonActionPure(start6, { type: 'pve_fight', moveIndex: 0 }, () => 0.1, nowMs).state;
    expect(win6.battlePoints).toBe(challenger.battlePoints);
    expect(win6.pvpElo).toBe(1350);

    // Online PvP Season Reward requires >=3 Online PvP games and prevents double claim in same month
    const noGames = makeReadyTrainer('bulbasaur');
    noGames.pvpElo = 1500;
    const deniedSeason = applyPokemonActionPure(noGames, { type: 'claim_pvp_season_reward' }, () => 0.5, nowMs);
    expect(deniedSeason.ok).toBe(false);

    challenger.pvpSeasonGames = 4;
    challenger.pvpSeasonPeakElo = 1450; // Platinum -> Tera Prism + 35 BP + 80,000 Yen
    const yenBeforeSeason = challenger.yen;
    const bpBeforeSeason = challenger.battlePoints ?? 0;
    const claimedSeason = applyPokemonActionPure(challenger, { type: 'claim_pvp_season_reward' }, () => 0.5, nowMs);
    expect(claimedSeason.ok).toBe(true);
    expect(claimedSeason.state.yen).toBe(yenBeforeSeason + 80_000);
    expect(claimedSeason.state.battlePoints).toBe(bpBeforeSeason + 35);
    expect(claimedSeason.state.bag.items?.['tera-prism']).toBe(1);

    const dupSeason = applyPokemonActionPure(claimedSeason.state, { type: 'claim_pvp_season_reward' }, () => 0.5, nowMs);
    expect(dupSeason.ok).toBe(false);
  });
});
