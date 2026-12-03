/**
 * @file pokemonCompetitive.test.ts
 * @brief Unit tests for competitive battle mechanics, endgame Battle Tower, Hyper Training,
 *        Shiny Charm/Chain, Ranked PvP ELO, Favorite Lock, Trainer Achievements, and effect badges.
 */

import { describe, expect, it } from 'vitest';
import type { PokemonBattleMove, PokemonOwnedInstance, PokemonTrainerState, PokemonWildEncounter } from '../../../shared/types';
import {
  buildPokemonEffectBadges,
  buildTeamEffectBadges,
} from '../PokemonEffectBadges';
import {
  applyAutoHeldBerry,
  applyCompetitiveMoveEffect,
  applyDamageWithSubstitute,
  applyEntryHazards,
  applyVolatileEndOfTurn,
  buildBattleTowerEncounter,
  computePvpEloDelta,
  computeTrainerAchievements,
  createEmptySideEffects,
  createEmptyVolatileState,
  getBattleTowerFloorProfile,
  getEffectiveShinyRate,
  getHeldItemSpDefMultiplier,
  getHeldItemSpeedMultiplier,
  getPvpRankTier,
  getScreenDamageMultiplier,
  resolveVolatilePreMove,
  tickSideScreens,
  TOWER_FLOOR_BASE_YEN,
  TOWER_TICKET_BREAK_EVEN_FLOOR,
  TOWER_TICKET_ITEM_KEY,
  TOWER_TICKET_PRICE_YEN,
} from '../pokemonCompetitive';
import {
  applyPokemonActionPure,
  applyWildRarityBoost,
  computeBattleDamage,
  computeScaledStats,
  createInitialTrainerState,
  getBattleTypeMultiplier,
  getEffectiveSpeed,
  getWildRarityWorldMultipliers,
  getWorldTierIndex,
  normalizeTrainerState,
  RARITY_CONFIG,
  rollIvsForRarity,
  WORLD_BOSSES,
} from '../pokemonEngine';

/**
 * @brief Builds a clean test Trainer state with a chosen starter and optional partial overrides.
 * @param starterId Starter Pokémon ID to initialize party.
 * @param overrides Partial trainer state overrides for test setup.
 * @return Initialized `PokemonTrainerState`.
 */
function makeTrainer(
  starterId: 'bulbasaur' | 'charmander' | 'squirtle' | 'pikachu' | 'eevee' = 'charmander',
  overrides: Partial<PokemonTrainerState> = {},
): PokemonTrainerState {
  const base = applyPokemonActionPure(createInitialTrainerState(), {
    type: 'choose_starter',
    starterId,
  }).state;
  return { ...base, ...overrides };
}

/**
 * @brief Builds a deterministic high-level wild encounter fixture for combat tests.
 * @param overrides Partial encounter fields.
 * @return Complete `PokemonWildEncounter`.
 */
function makeEncounter(overrides: Partial<PokemonWildEncounter> = {}): PokemonWildEncounter {
  return {
    uid: 'enc-test-1',
    dexId: 25,
    name: 'pikachu',
    types: ['electric'],
    level: 50,
    hp: 200,
    maxHp: 200,
    atk: 100,
    def: 80,
    spa: 100,
    spd: 90,
    spe: 110,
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

describe('pokemonCompetitive helpers & engine', () => {
  it('applies Stealth Rock, Spikes, Toxic Spikes, and Sticky Web respecting immunities & grounding', () => {
    const side = createEmptySideEffects();
    side.stealthRock = true;
    side.spikesLayers = 3;
    side.toxicSpikesLayers = 2;
    side.stickyWeb = true;

    // Grounded Fire/Fighting suffers 1x Rock (1/8), 3-layer Spikes (1/4), Badly Poisoned, -1 SPE
    const blaziken = {
      name: 'blaziken',
      types: ['fire', 'fighting'],
      hp: 160,
      maxHp: 160,
      status: null as PokemonOwnedInstance['status'],
      statusTurns: 0,
    };
    const blazikenStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    const groundedLogs = applyEntryHazards(blaziken, side, blazikenStages, getBattleTypeMultiplier);
    expect(blaziken.hp).toBe(160 - 20 - 40);
    expect(blaziken.status).toBe('toxic');
    expect(blazikenStages.spe).toBe(-1);
    expect(groundedLogs.length).toBeGreaterThanOrEqual(4);

    // Fire/Flying takes 4x Stealth Rock (50% HP) but ignores Spikes/Toxic Spikes/Sticky Web
    const charizard = {
      name: 'charizard',
      types: ['fire', 'flying'],
      hp: 200,
      maxHp: 200,
      status: null as PokemonOwnedInstance['status'],
      statusTurns: 0,
    };
    const charStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    applyEntryHazards(charizard, side, charStages, getBattleTypeMultiplier);
    expect(charizard.hp).toBe(100);
    expect(charizard.status).toBeNull();
    expect(charStages.spe).toBe(0);

    // Grounded Poison-type absorbs and removes Toxic Spikes without getting poisoned
    const gengar = {
      name: 'nidoking',
      types: ['poison', 'ground'],
      hp: 200,
      maxHp: 200,
      status: null as PokemonOwnedInstance['status'],
      statusTurns: 0,
    };
    const nidoStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    applyEntryHazards(gengar, side, nidoStages, getBattleTypeMultiplier);
    expect(side.toxicSpikesLayers).toBe(0);
    expect(gengar.status).toBeNull();
  });

  it('clears hazards with Rapid Spin / Defog and mitigates & shatters Screens', () => {
    const attackerSide = createEmptySideEffects();
    attackerSide.stealthRock = true;
    attackerSide.spikesLayers = 2;

    const defenderSide = createEmptySideEffects();
    defenderSide.reflectTurns = 5;
    defenderSide.lightScreenTurns = 5;
    defenderSide.stickyWeb = true;

    const attackerVol = createEmptyVolatileState();
    attackerVol.leechSeeded = true;
    const defenderVol = createEmptyVolatileState();
    const defenderStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

    // Rapid Spin clears user's own hazards & Leech Seed
    const rapidSpinLogs = applyCompetitiveMoveEffect({
      move: { name: 'rapid-spin', type: 'normal', category: 'physical', power: 50, accuracy: 100, pp: 40, maxPp: 40 },
      attacker: { name: 'starmie', hp: 150, maxHp: 150 },
      defender: { name: 'ferrothorn', hp: 150, maxHp: 150, types: ['grass', 'steel'] },
      attackerSide,
      defenderSide,
      attackerVolatile: attackerVol,
      defenderVolatile: defenderVol,
      defenderStages,
      weather: 'none',
      damageDealt: 10,
    });
    expect(attackerSide.stealthRock).toBe(false);
    expect(attackerSide.spikesLayers).toBe(0);
    expect(attackerVol.leechSeeded).toBe(false);
    expect(rapidSpinLogs.length).toBeGreaterThan(0);

    // Brick Break shatters Reflect/Light Screen/Aurora Veil on defender side
    expect(getScreenDamageMultiplier(defenderSide, 'physical', false)).toBe(0.5);
    expect(getScreenDamageMultiplier(defenderSide, 'physical', true)).toBe(1);
    applyCompetitiveMoveEffect({
      move: { name: 'brick-break', type: 'fighting', category: 'physical', power: 75, accuracy: 100, pp: 15, maxPp: 15 },
      attacker: { name: 'machamp', hp: 200, maxHp: 200 },
      defender: { name: 'alakazam', hp: 150, maxHp: 150, types: ['psychic'] },
      attackerSide,
      defenderSide,
      attackerVolatile: attackerVol,
      defenderVolatile: defenderVol,
      defenderStages,
      weather: 'none',
      damageDealt: 30,
    });
    expect(defenderSide.reflectTurns).toBe(0);
    expect(defenderSide.lightScreenTurns).toBe(0);
    expect(getScreenDamageMultiplier(defenderSide, 'special', false)).toBe(1);

    // Defog clears both sides' hazards and defender's screens
    attackerSide.spikesLayers = 1;
    defenderSide.auroraVeilTurns = 2;
    applyCompetitiveMoveEffect({
      move: { name: 'defog', type: 'flying', category: 'status', power: 0, accuracy: 100, pp: 15, maxPp: 15 },
      attacker: { name: 'corviknight', hp: 200, maxHp: 200 },
      defender: { name: 'ninetales-alola', hp: 150, maxHp: 150, types: ['ice', 'fairy'] },
      attackerSide,
      defenderSide,
      attackerVolatile: attackerVol,
      defenderVolatile: defenderVol,
      defenderStages,
      weather: 'snow',
      damageDealt: 0,
    });
    expect(attackerSide.spikesLayers).toBe(0);
    expect(defenderSide.stickyWeb).toBe(false);
    expect(defenderSide.auroraVeilTurns).toBe(0);

    const sideForTick = { ...createEmptySideEffects(), reflectTurns: 1, lightScreenTurns: 2 };
    const tickLogs = tickSideScreens(sideForTick, 'Bạn');
    expect(sideForTick.reflectTurns).toBe(0);
    expect(sideForTick.lightScreenTurns).toBe(1);
    expect(tickLogs.length).toBe(1);
  });

  it('enforces Volatile mechanics: Confusion self-hit, Taunt, Leech Seed, Substitute, and Choice lock', () => {
    const mon = { name: 'gengar', level: 50, atk: 65, def: 60, hp: 150, heldItem: 'choice-specs' };
    const vol = createEmptyVolatileState();
    const atkMove: PokemonBattleMove = {
      name: 'shadow-ball',
      type: 'ghost',
      category: 'special',
      power: 80,
      accuracy: 100,
      pp: 15,
      maxPp: 15,
    };
    const otherMove: PokemonBattleMove = {
      name: 'sludge-bomb',
      type: 'poison',
      category: 'special',
      power: 90,
      accuracy: 100,
      pp: 10,
      maxPp: 10,
    };
    const statusMove: PokemonBattleMove = {
      name: 'will-o-wisp',
      type: 'fire',
      category: 'status',
      power: 0,
      accuracy: 85,
      pp: 15,
      maxPp: 15,
    };

    // First move locks Choice item
    expect(resolveVolatilePreMove(mon, vol, atkMove, () => 0.99).canAct).toBe(true);
    expect(vol.choiceLockedMove).toBe('shadow-ball');
    // Different move rejected while Choice-locked
    expect(resolveVolatilePreMove(mon, vol, otherMove, () => 0.99).canAct).toBe(false);

    // Taunt blocks status move
    vol.choiceLockedMove = null;
    vol.tauntTurns = 2;
    expect(resolveVolatilePreMove({ ...mon, heldItem: undefined }, vol, statusMove, () => 0.99).canAct).toBe(false);

    // Confusion hits self when rng < 0.33
    vol.tauntTurns = 0;
    vol.confusedTurns = 2;
    const confusedMon = { ...mon, heldItem: undefined };
    const confusedHit = resolveVolatilePreMove(confusedMon, vol, atkMove, () => 0.1);
    expect(confusedHit.canAct).toBe(false);
    expect(confusedMon.hp).toBeLessThan(150);

    // Substitute absorbs damage unless bypassed by Infiltrator
    const subTarget = { name: 'breloom', hp: 160 };
    const subVol = { ...createEmptyVolatileState(), substituteHp: 40 };
    const subRes = applyDamageWithSubstitute({
      defender: subTarget,
      defenderVolatile: subVol,
      attackerAbility: 'technician',
      damage: 55,
    });
    expect(subRes.absorbedBySubstitute).toBe(true);
    expect(subRes.subBroken).toBe(true);
    expect(subVol.substituteHp).toBe(0);
    expect(subTarget.hp).toBe(160);

    // Leech Seed drains 1/8 HP and heals opponent (or damages Liquid Ooze)
    const seededMon = { name: 'snorlax', hp: 160, maxHp: 160, ability: 'thick-fat' };
    const leechUser = { name: 'venusaur', hp: 100, maxHp: 160 };
    const seededVol = { ...createEmptyVolatileState(), leechSeeded: true, tauntTurns: 1 };
    const endLogs = applyVolatileEndOfTurn(seededMon, leechUser, seededVol);
    expect(seededMon.hp).toBe(140);
    expect(leechUser.hp).toBe(120);
    expect(seededVol.tauntTurns).toBe(0);
    expect(endLogs.length).toBeGreaterThanOrEqual(2);
  });

  it('triggers held items (Choice Scarf speed, Assault Vest Sp.Def, Focus Sash, Life Orb, Rocky Helmet) and Auto-Berries', () => {
    expect(getHeldItemSpeedMultiplier('choice-scarf')).toBe(1.5);
    expect(getHeldItemSpDefMultiplier('assault-vest')).toBe(1.5);

    const starter = makeTrainer('pikachu').party[0]!;
    const fastMon: PokemonOwnedInstance = { ...starter, spe: 100, heldItem: 'choice-scarf' };
    expect(getEffectiveSpeed(fastMon, { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, 'none', 'none')).toBe(150);

    // Focus Sash lets full-HP defender survive lethal blow at 1 HP and Life Orb deals recoil
    const attacker = { ...starter, level: 80, atk: 300, spa: 300, maxHp: 200, hp: 200, heldItem: 'life-orb' };
    const defender = {
      name: 'weavile',
      types: ['dark', 'ice'],
      level: 50,
      hp: 120,
      maxHp: 120,
      atk: 120,
      def: 65,
      spa: 45,
      spd: 85,
      spe: 125,
      heldItem: 'focus-sash',
    };
    const closeCombat: PokemonBattleMove = {
      name: 'close-combat',
      type: 'fighting',
      category: 'physical',
      power: 120,
      accuracy: 100,
      pp: 5,
      maxPp: 5,
    };
    const dmgRes = computeBattleDamage(attacker, defender, closeCombat, () => 0.99, {});
    expect(dmgRes.focusSashTriggered).toBe(true);
    expect(dmgRes.damage).toBe(119);
    expect(dmgRes.lifeOrbRecoil).toBeGreaterThanOrEqual(1);

    // Rocky Helmet inflicts contact recoil on the attacker
    const helmetRes = computeBattleDamage(
      attacker,
      { ...defender, heldItem: 'rocky-helmet', hp: 300, maxHp: 300 },
      closeCombat,
      () => 0.99,
      {},
    );
    expect(helmetRes.contactRecoil).toBe(Math.floor(attacker.maxHp / 6));

    // Auto-consumed Lum Berry & Sitrus Berry
    const lumVol = createEmptyVolatileState();
    lumVol.confusedTurns = 2;
    const burntMon = {
      name: 'dragonite',
      hp: 150,
      maxHp: 150,
      heldItem: 'lum-berry',
      status: 'burn' as PokemonOwnedInstance['status'],
      statusTurns: 0,
    };
    const lumLogs = applyAutoHeldBerry(burntMon, lumVol);
    expect(burntMon.status).toBeNull();
    expect(lumVol.confusedTurns).toBe(0);
    expect(lumVol.berryConsumed).toBe(true);
    expect(lumLogs).toHaveLength(1);

    const sitrusVol = createEmptyVolatileState();
    const lowHpMon = { name: 'gyarados', hp: 80, maxHp: 200, heldItem: 'sitrus-berry', status: null };
    applyAutoHeldBerry(lowHpMon, sitrusVol);
    expect(lowHpMon.hp).toBe(130);
    expect(sitrusVol.berryConsumed).toBe(true);
  });

  it('supports Battle Tower progression, BP rewards/reset, PokéBall restriction, and BP Shop purchases', () => {
    const baseTowerTrainer = makeTrainer('charmander', {
      battlePoints: 200,
      defeatedBossZones: [
        'route-1',
        'viridian-forest',
        'mt-moon',
        'cerulean-cape',
        'rock-tunnel',
        'safari-zone',
        'power-plant',
        'victory-road',
      ],
    });
    const t: PokemonTrainerState = {
      ...baseTowerTrainer,
      bag: {
        ...baseTowerTrainer.bag,
        items: { ...(baseTowerTrainer.bag.items ?? {}), [TOWER_TICKET_ITEM_KEY]: 1 },
      },
    };
    t.party[0] = {
      ...t.party[0]!,
      name: 'charizard',
      dexId: 6,
      types: ['fire', 'flying'],
      level: 100,
      hp: 400,
      maxHp: 400,
      atk: 260,
      spa: 300,
      spe: 280,
      moves: [
        {
          name: 'flamethrower',
          type: 'fire',
          category: 'special',
          power: 95,
          accuracy: 100,
          pp: 15,
          maxPp: 15,
        },
      ],
    };

    const startTower = applyPokemonActionPure(t, { type: 'start_battle_tower' }, () => 0.5);
    expect(startTower.ok).toBe(true);
    expect(startTower.state.activeEncounter?.isTower).toBe(true);
    expect(startTower.state.activeEncounter?.towerFloor).toBe(1);
    expect(startTower.state.activeEncounter?.level).toBe(52);

    // Cannot throw PokéBalls in Battle Tower
    const ballAttempt = applyPokemonActionPure(startTower.state, { type: 'pve_throw_ball', ballType: 'masterBall' });
    expect(ballAttempt.ok).toBe(false);

    // Fleeing resets streak
    const withStreak = { ...startTower.state, battleTowerStreak: 4, battleTowerBest: 4 };
    const fled = applyPokemonActionPure(withStreak, { type: 'pve_run' });
    expect(fled.ok).toBe(true);
    expect(fled.state.battleTowerStreak).toBe(0);

    // Defeating a 1 HP Tower opponent awards BP and advances streak/best
    const oneHpTowerState: PokemonTrainerState = {
      ...startTower.state,
      activeEncounter: makeEncounter({ hp: 1, maxHp: 200, isTower: true, towerFloor: 1, level: 52 }),
    };
    const wonFloor = applyPokemonActionPure(oneHpTowerState, { type: 'pve_fight', moveIndex: 0 }, () => 0.99);
    expect(wonFloor.ok).toBe(true);
    expect(wonFloor.state.activeEncounter).toBeNull();
    expect(wonFloor.state.battleTowerStreak).toBe(1);
    expect(wonFloor.state.battleTowerBest).toBe(1);
    expect(wonFloor.state.battlePoints).toBeGreaterThan(200);

    // Build Battle Tower floor 10 directly
    const floor10 = buildBattleTowerEncounter(10, () => 0, (_b, lv) => ({
      maxHp: lv * 3,
      atk: lv * 2,
      def: lv * 2,
      spa: lv * 2,
      spd: lv * 2,
      spe: lv * 2,
    }));
    expect(floor10.isTower).toBe(true);
    expect(floor10.bossPartyTotal).toBe(3);
    expect(floor10.level).toBe(48 + 40 - 2);
    expect(floor10.bossQueue?.[1]?.level).toBe(48 + 40);

    // BP Shop purchases Shiny Charm (key unlock, cannot buy twice) & Bottle Cap
    const boughtCharm = applyPokemonActionPure(t, { type: 'buy_bp_item', itemKey: 'shiny-charm', qty: 1 });
    expect(boughtCharm.ok).toBe(true);
    expect(boughtCharm.state.hasShinyCharm).toBe(true);
    expect(boughtCharm.state.battlePoints).toBe(50);

    const dupCharm = applyPokemonActionPure(boughtCharm.state, { type: 'buy_bp_item', itemKey: 'shiny-charm', qty: 1 });
    expect(dupCharm.ok).toBe(false);

    const boughtCap = applyPokemonActionPure(boughtCharm.state, { type: 'buy_bp_item', itemKey: 'bottle-cap', qty: 1 });
    expect(boughtCap.ok).toBe(true);
    expect(boughtCap.state.bag.items?.['bottle-cap']).toBe(1);
  });

  it('performs Hyper Training (Bottle Cap & Gold Bottle Cap) and enforces Favorite Lock on Release', () => {
    const baseTrainer = makeTrainer('pikachu');
    const trainer: PokemonTrainerState = {
      ...baseTrainer,
      bag: {
        ...baseTrainer.bag,
        items: {
          ...(baseTrainer.bag.items ?? {}),
          'bottle-cap': 1,
          'gold-bottle-cap': 1,
        },
      },
    };
    trainer.party[0] = {
      ...trainer.party[0]!,
      ivs: { hp: 10, atk: 12, def: 8, spa: 15, spd: 11, spe: 20 },
    };

    const singleTrained = applyPokemonActionPure(trainer, {
      type: 'hyper_train',
      partyIndex: 0,
      stat: 'spa',
    });
    expect(singleTrained.ok).toBe(true);
    expect(singleTrained.state.party[0]?.ivs?.spa).toBe(31);
    expect(singleTrained.state.party[0]?.ivs?.atk).toBe(12);
    expect(singleTrained.state.bag.items?.['bottle-cap']).toBe(0);

    const goldTrained = applyPokemonActionPure(singleTrained.state, {
      type: 'hyper_train',
      partyIndex: 0,
      stat: 'all',
    });
    expect(goldTrained.ok).toBe(true);
    expect(goldTrained.state.party[0]?.ivs).toEqual({
      hp: 31,
      atk: 31,
      def: 31,
      spa: 31,
      spd: 31,
      spe: 31,
    });

    // Put a Pokémon in box and toggle favorite lock -> release blocked until unlocked
    const boxTrainer = makeTrainer('squirtle', {
      box: [goldTrained.state.party[0]!],
    });
    const locked = applyPokemonActionPure(boxTrainer, { type: 'toggle_favorite', location: 'box', index: 0 });
    expect(locked.ok).toBe(true);
    expect(locked.state.box[0]?.isFavorite).toBe(true);

    const blockedRelease = applyPokemonActionPure(locked.state, { type: 'transfer_pc', boxIndex: 0 });
    expect(blockedRelease.ok).toBe(false);
    expect(blockedRelease.state.box).toHaveLength(1);

    const unlocked = applyPokemonActionPure(locked.state, { type: 'toggle_favorite', location: 'box', index: 0 });
    expect(unlocked.state.box[0]?.isFavorite).toBe(false);
    const released = applyPokemonActionPure(unlocked.state, { type: 'transfer_pc', boxIndex: 0 });
    expect(released.ok).toBe(true);
    expect(released.state.box).toHaveLength(0);
  });

  it('computes Shiny Charm/Chain rates, PvP ELO/Rank Tiers, Achievements, and Effect Badges', () => {
    const chainState = makeTrainer('eevee', {
      hasShinyCharm: true,
      shinyChainDexId: 133,
      shinyChainCount: 50,
      defeatedBossZones: ['route-1', 'viridian-forest', 'mt-moon', 'cerulean-cape', 'rock-tunnel', 'safari-zone', 'power-plant', 'victory-road'],
      caughtDexIds: Array.from({ length: 50 }, (_, i) => i + 1),
      battleTowerBest: 12,
      pvpWins: 10,
    });
    chainState.party[0] = { ...chainState.party[0]!, isShiny: true };

    // Base 1/512 * 3 (Shiny Charm) * 4 (Chain >= 50) = 12/512
    expect(getEffectiveShinyRate(chainState, 133)).toBeCloseTo((12 / 512), 6);
    expect(getEffectiveShinyRate(chainState, 25)).toBeCloseTo((3 / 512), 6);

    // PvP ELO & Rank Tier
    const upset = computePvpEloDelta(1000, 1400);
    const routine = computePvpEloDelta(1400, 1000);
    expect(upset.delta).toBeGreaterThan(routine.delta);
    expect(upset.winnerNext).toBe(1000 + upset.delta);
    expect(getPvpRankTier(950).tier).toBe('Bronze');
    expect(getPvpRankTier(1100).tier).toBe('Silver');
    expect(getPvpRankTier(1250).tier).toBe('Gold');
    expect(getPvpRankTier(1450).tier).toBe('Platinum');
    expect(getPvpRankTier(1650).tier).toBe('Diamond');
    expect(getPvpRankTier(1850).tier).toBe('Master');

    // Trainer Achievements
    const achievements = computeTrainerAchievements(chainState);
    expect(achievements.length).toBeGreaterThanOrEqual(6);
    expect(achievements.filter((a) => a.unlocked).length).toBeGreaterThanOrEqual(5);

    // Effect badges for volatiles & side hazards/screens/Shiny Charm
    const pBadges = buildPokemonEffectBadges({
      dexId: 25,
      name: 'pikachu',
      volatile: {
        confusedTurns: 2,
        leechSeeded: true,
        substituteHp: 45,
        tauntTurns: 3,
        choiceLockedMove: 'thunderbolt',
        focusSashUsed: false,
        berryConsumed: false,
      },
    });
    const pIds = new Set(pBadges.map((b) => b.id));
    expect(pIds.has('vol-confused')).toBe(true);
    expect(pIds.has('vol-leech-seed')).toBe(true);
    expect(pIds.has('vol-substitute')).toBe(true);
    expect(pIds.has('vol-taunt')).toBe(true);
    expect(pIds.has('vol-choice-lock')).toBe(true);

    const tBadges = buildTeamEffectBadges({
      party: [],
      hasShinyCharm: true,
      side: {
        stealthRock: true,
        spikesLayers: 2,
        toxicSpikesLayers: 1,
        stickyWeb: true,
        reflectTurns: 4,
        lightScreenTurns: 3,
        auroraVeilTurns: 2,
      },
    });
    const tIds = new Set(tBadges.map((b) => b.id));
    expect(tIds.has('side-stealth-rock')).toBe(true);
    expect(tIds.has('side-spikes')).toBe(true);
    expect(tIds.has('side-toxic-spikes')).toBe(true);
    expect(tIds.has('side-sticky-web')).toBe(true);
    expect(tIds.has('side-reflect')).toBe(true);
    expect(tIds.has('side-light-screen')).toBe(true);
    expect(tIds.has('side-aurora-veil')).toBe(true);
    expect(tIds.has('team-shiny-charm')).toBe(true);
  });

  it('scales Infinite Battle Tower levels, stats, multi-Pokemon teams, and milestone drops without ceiling', () => {
    const f1 = getBattleTowerFloorProfile(1);
    const f5 = getBattleTowerFloorProfile(5);
    const f10 = getBattleTowerFloorProfile(10);
    const f25 = getBattleTowerFloorProfile(25);
    const f50 = getBattleTowerFloorProfile(50);
    const f100 = getBattleTowerFloorProfile(100);

    // Infinite uncapped level scaling (above old Lv.200 ceiling)
    expect(f1.enemyLevel).toBe(52);
    expect(f10.enemyLevel).toBe(88);
    expect(f50.enemyLevel).toBe(248);
    expect(f100.enemyLevel).toBe(448);
    expect(f50.enemyLevel).toBeGreaterThan(200);
    expect(f100.enemyLevel).toBeGreaterThan(f50.enemyLevel);

    // Strictly escalating multipliers & team sizes (1 -> 6)
    expect(f10.hpMultiplier).toBeGreaterThan(f1.hpMultiplier);
    expect(f50.statMultiplier).toBeGreaterThan(f25.statMultiplier);
    expect(f100.statMultiplier).toBeGreaterThan(f50.statMultiplier);
    expect(f1.teamSize).toBe(1);
    expect(f5.teamSize).toBe(2);
    expect(f10.teamSize).toBe(3);
    expect(f25.teamSize).toBe(4);
    expect(f50.teamSize).toBe(5);
    expect(f100.teamSize).toBe(6);
    expect(f10.bonusDrop).toBe('bottle-cap');
    expect(f25.bonusDrop).toBe('gold-bottle-cap');

    // Encounter builder constructs multi-Pokémon team and guarantees Legendary/Mythical ace on milestones
    const floor50Enc = buildBattleTowerEncounter(50, () => 0.1, (_b, lv) => ({
      maxHp: lv * 3,
      atk: lv * 2,
      def: lv * 2,
      spa: lv * 2,
      spd: lv * 2,
      spe: lv * 2,
    }));
    expect(floor50Enc.isTower).toBe(true);
    expect(floor50Enc.bossPartyTotal).toBe(5);
    expect(floor50Enc.bossQueue).toHaveLength(4);
    const floor50Ace = floor50Enc.bossQueue![floor50Enc.bossQueue!.length - 1]!;
    expect(floor50Ace.level).toBe(248);
    expect(['legendary', 'mythical']).toContain(floor50Ace.rarity);

    // Multi-Pokémon Tower floor combat progression & milestone Bottle Cap drop on F10
    const climber = makeTrainer('charmander', {
      battlePoints: 100,
      battleTowerStreak: 9,
      battleTowerBest: 9,
      defeatedBossZones: [
        'route-1',
        'viridian-forest',
        'mt-moon',
        'cerulean-cape',
        'rock-tunnel',
        'safari-zone',
        'power-plant',
        'victory-road',
      ],
    });
    climber.party[0] = {
      ...climber.party[0]!,
      name: 'charizard',
      dexId: 6,
      types: ['fire', 'flying'],
      level: 100,
      hp: 500,
      maxHp: 500,
      atk: 300,
      spa: 350,
      spe: 320,
      moves: [
        {
          name: 'flamethrower',
          type: 'fire',
          category: 'special',
          power: 95,
          accuracy: 100,
          pp: 15,
          maxPp: 15,
        },
      ],
    };

    const twoMonF10: PokemonWildEncounter = {
      ...makeEncounter({ hp: 1, maxHp: 200, isTower: true, towerFloor: 10, level: 86 }),
      bossPartyIndex: 1,
      bossPartyTotal: 2,
      bossTitle: 'Apex Tower F10',
      bossQueue: [
        makeEncounter({
          uid: 'tower-f10-ace',
          dexId: 150,
          name: 'mewtwo',
          types: ['psychic'],
          rarity: 'legendary',
          hp: 1,
          maxHp: 300,
          isTower: true,
          towerFloor: 10,
          level: 88,
        }),
      ],
    };
    const midState: PokemonTrainerState = {
      ...climber,
      activeEncounter: twoMonF10,
      battleField: {
        weather: 'none',
        weatherTurns: 0,
        terrain: 'none',
        terrainTurns: 0,
        playerProtected: false,
        enemyProtected: false,
        playerStages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        enemyStages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        playerSide: createEmptySideEffects(),
        enemySide: createEmptySideEffects(),
        playerVolatile: createEmptyVolatileState(),
        enemyVolatile: createEmptyVolatileState(),
      },
    };

    const koFirst = applyPokemonActionPure(midState, { type: 'pve_fight', moveIndex: 0 }, () => 0.99);
    expect(koFirst.ok).toBe(true);
    expect(koFirst.state.activeEncounter).not.toBeNull();
    expect(koFirst.state.activeEncounter?.name).toBe('mewtwo');
    expect(koFirst.state.activeEncounter?.bossPartyIndex).toBe(2);

    const koSecond = applyPokemonActionPure(koFirst.state, { type: 'pve_fight', moveIndex: 0 }, () => 0.99);
    expect(koSecond.ok).toBe(true);
    expect(koSecond.state.activeEncounter).toBeNull();
    expect(koSecond.state.battleTowerStreak).toBe(10);
    expect(koSecond.state.battleTowerBest).toBe(10);
    expect(koSecond.state.battlePoints).toBe(100 + f10.rewardBp);
    expect(koSecond.state.bag.items?.['bottle-cap']).toBe(1);
    expect(koSecond.state.towerLootLogs).toHaveLength(1);
    expect(koSecond.state.towerLootLogs?.[0]?.floor).toBe(10);
    expect(koSecond.state.towerLootLogs?.[0]?.items.some((i) => i.key === 'bottle-cap')).toBe(true);
  });

  it('records persistent Tower loot drops and towerLootLogs across normal, F10, and F25 milestone floors', () => {
    const hero = makeTrainer('charmander', {
      defeatedBossZones: [
        'route-1',
        'viridian-forest',
        'mt-moon',
        'cerulean-cape',
        'rock-tunnel',
        'safari-zone',
        'power-plant',
        'victory-road',
      ],
    });
    hero.party[0] = {
      ...hero.party[0]!,
      name: 'charizard',
      dexId: 6,
      types: ['fire', 'flying'],
      level: 100,
      hp: 600,
      maxHp: 600,
      atk: 350,
      spa: 350,
      spe: 350,
      moves: [
        {
          name: 'flamethrower',
          type: 'fire',
          category: 'special',
          power: 95,
          accuracy: 100,
          pp: 15,
          maxPp: 15,
        },
      ],
    };

    const mkField = () => ({
      weather: 'none' as const,
      weatherTurns: 0,
      terrain: 'none' as const,
      terrainTurns: 0,
      playerProtected: false,
      enemyProtected: false,
      playerStages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      enemyStages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      playerSide: createEmptySideEffects(),
      enemySide: createEmptySideEffects(),
      playerVolatile: createEmptyVolatileState(),
      enemyVolatile: createEmptyVolatileState(),
    });

    // Normal floor F1 with rng=0.2 (<0.4 -> rare-candy)
    const f1State: PokemonTrainerState = {
      ...hero,
      activeEncounter: makeEncounter({ hp: 1, maxHp: 200, isTower: true, towerFloor: 1, level: 52 }),
      battleField: mkField(),
    };
    const f1Win = applyPokemonActionPure(f1State, { type: 'pve_fight', moveIndex: 0 }, () => 0.2);
    expect(f1Win.ok).toBe(true);
    expect(f1Win.state.bag.items?.['rare-candy']).toBe(1);
    expect(f1Win.state.towerLootLogs?.[0]?.floor).toBe(1);
    expect(f1Win.state.towerLootLogs?.[0]?.items.find((i) => i.key === 'rare-candy')?.qty).toBe(1);
    expect(f1Win.state.logs[0]).toContain('Nhặt được');

    // Milestone F25 awards Gold Bottle Cap, Master Ball, Rare Candy x2+1, Stone/TM, and prepends log
    const existingLogs = Array.from({ length: 50 }, (_, idx) => ({
      floor: idx + 1,
      bp: 10,
      yen: 2500,
      exp: 1500,
      items: [{ key: 'nugget', name: 'Nugget', qty: 1 }],
      atMs: 1_700_000_000_000 + idx,
    }));
    const startMasterBalls = f1Win.state.bag.masterBall;
    const f25State: PokemonTrainerState = {
      ...f1Win.state,
      towerLootLogs: existingLogs,
      activeEncounter: makeEncounter({ hp: 1, maxHp: 300, isTower: true, towerFloor: 25, level: 148 }),
      battleField: mkField(),
    };
    const f25Win = applyPokemonActionPure(f25State, { type: 'pve_fight', moveIndex: 0 }, () => 0.2);
    expect(f25Win.ok).toBe(true);
    expect(f25Win.state.bag.items?.['gold-bottle-cap']).toBe(1);
    expect(f25Win.state.bag.masterBall).toBe(startMasterBalls + 1);
    expect(f25Win.state.towerLootLogs).toHaveLength(50);
    expect(f25Win.state.towerLootLogs?.[0]?.floor).toBe(25);
    const f25Keys = new Set(f25Win.state.towerLootLogs?.[0]?.items.map((i) => i.key));
    expect(f25Keys.has('gold-bottle-cap')).toBe(true);
    expect(f25Keys.has('master-ball')).toBe(true);
    expect(f25Keys.has('rare-candy')).toBe(true);
  });

  it('blocks PokéBall throws at 0 HP and auto-switches next eligible teammate (or wipes) on counter-attack faint', () => {
    const first = makeTrainer('charmander').party[0]!;
    const secondBase = makeTrainer('squirtle').party[0]!;
    const second: PokemonOwnedInstance = {
      ...secondBase,
      uid: 'teammate-2',
      hp: 80,
      maxHp: 80,
      level: 10,
    };
    const overCapThird: PokemonOwnedInstance = {
      ...makeTrainer('pikachu').party[0]!,
      uid: 'teammate-overcap',
      hp: 100,
      maxHp: 100,
      level: 99,
    };
    const strongWild = makeEncounter({
      dexId: 150,
      name: 'mewtwo',
      types: ['psychic'],
      level: 80,
      hp: 300,
      maxHp: 300,
      spa: 400,
      catchRate: 3,
      moves: [
        {
          name: 'psychic',
          type: 'psychic',
          category: 'special',
          power: 120,
          accuracy: 100,
          pp: 10,
          maxPp: 10,
        },
      ],
    });

    // 1. Pre-throw guard rejects throwing when active Pokémon already has 0 HP
    const faintedLeadState = makeTrainer('charmander', {
      party: [{ ...first, hp: 0 }, second],
      activePartyIndex: 0,
      activeEncounter: strongWild,
      bag: {
        redBall: 5,
        greatBall: 0,
        masterBall: 1,
        potion: 2,
        superPotion: 0,
        revive: 0,
        berries: {},
        items: {},
      },
    });
    const blockedThrow = applyPokemonActionPure(faintedLeadState, {
      type: 'pve_throw_ball',
      ballType: 'redBall',
    });
    expect(blockedThrow.ok).toBe(false);
    expect(blockedThrow.state.bag.redBall).toBe(5);

    // 2. Failed catch -> lethal counter-attack KOs slot 0 -> auto-switches to slot 1 & resets playerVolatile
    const trapBattleState = makeTrainer('charmander', {
      party: [{ ...first, hp: 5 }, second],
      activePartyIndex: 0,
      activeEncounter: strongWild,
      battleField: {
        weather: 'none',
        weatherTurns: 0,
        terrain: 'none',
        terrainTurns: 0,
        playerProtected: false,
        enemyProtected: false,
        playerStages: { atk: -2, def: 0, spa: 0, spd: 0, spe: 0 },
        enemyStages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        playerSide: createEmptySideEffects(),
        enemySide: createEmptySideEffects(),
        playerVolatile: { ...createEmptyVolatileState(), confusedTurns: 2 },
        enemyVolatile: createEmptyVolatileState(),
      },
    });
    const failAndSwitch = applyPokemonActionPure(
      trapBattleState,
      { type: 'pve_throw_ball', ballType: 'redBall' },
      () => 0.99,
    );
    expect(failAndSwitch.ok).toBe(true);
    expect(failAndSwitch.state.party[0]?.hp).toBe(0);
    expect(failAndSwitch.state.activePartyIndex).toBe(1);
    expect(failAndSwitch.state.activeEncounter).not.toBeNull();
    expect(failAndSwitch.state.battleField?.playerVolatile?.confusedTurns).toBe(0);
    expect(failAndSwitch.state.battleField?.playerStages?.atk).toBe(0);

    // 3. When only over-cap/dispatched teammates remain after fatal counter-attack, battle wipes cleanly
    const soloMegaState = makeTrainer('charmander', {
      party: [
        {
          ...first,
          hp: 5,
          isMega: true,
          megaBaseBackup: {
            name: first.name,
            types: [...first.types],
            baseStats: { ...first.baseStats },
            ability: first.ability ?? 'blaze',
          },
        },
        overCapThird,
      ],
      activePartyIndex: 0,
      activeEncounter: strongWild,
    });
    const soloWipe = applyPokemonActionPure(
      soloMegaState,
      { type: 'pve_throw_ball', ballType: 'redBall' },
      () => 0.99,
    );
    expect(soloWipe.ok).toBe(true);
    expect(soloWipe.state.activeEncounter).toBeNull();
    expect(soloWipe.state.battleField).toBeNull();
    expect(soloWipe.state.party[0]?.hp).toBe(0);
    expect(soloWipe.state.party[0]?.isMega).toBe(false);
  });

  it('reduces Battle Tower re-clear rewards to 1 BP without milestone rare drops after losing or fleeing', () => {
    const base = makeTrainer('charmander', {
      battlePoints: 50,
      yen: 10_000,
      battleTowerStreak: 9,
      battleTowerBest: 15,
      defeatedBossZones: [
        'route-1',
        'viridian-forest',
        'mt-moon',
        'cerulean-cape',
        'rock-tunnel',
        'safari-zone',
        'power-plant',
        'victory-road',
      ],
    });
    base.party[0] = {
      ...base.party[0]!,
      name: 'charizard',
      dexId: 6,
      types: ['fire', 'flying'],
      level: 100,
      hp: 500,
      maxHp: 500,
      atk: 350,
      spa: 350,
      spe: 350,
      moves: [
        {
          name: 'flamethrower',
          type: 'fire',
          category: 'special',
          power: 95,
          accuracy: 100,
          pp: 15,
          maxPp: 15,
        },
      ],
    };

    const mkTowerBattle = (floor: number): PokemonTrainerState => ({
      ...base,
      activeEncounter: makeEncounter({ hp: 1, maxHp: 300, isTower: true, towerFloor: floor, level: 48 + floor * 4 }),
      battleField: {
        weather: 'none',
        weatherTurns: 0,
        terrain: 'none',
        terrainTurns: 0,
        playerProtected: false,
        enemyProtected: false,
        playerStages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        enemyStages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        playerSide: createEmptySideEffects(),
        enemySide: createEmptySideEffects(),
        playerVolatile: createEmptyVolatileState(),
        enemyVolatile: createEmptyVolatileState(),
      },
    });

    // Re-clearing Floor 10 (10 <= best 15) awards ONLY +1 BP, 30% Yen, and NO Bottle Cap / Held Item
    const reClear = applyPokemonActionPure(mkTowerBattle(10), { type: 'pve_fight', moveIndex: 0 }, () => 0.95);
    expect(reClear.ok).toBe(true);
    expect(reClear.state.battlePoints).toBe(51);
    expect(reClear.state.yen).toBe(10_000 + Math.round(10 * 2_500 * 0.3));
    expect(reClear.state.battleTowerStreak).toBe(10);
    expect(reClear.state.battleTowerBest).toBe(15);
    expect(reClear.state.bag.items?.['bottle-cap']).toBeUndefined();
    expect(reClear.state.bag.items?.['gold-bottle-cap']).toBeUndefined();
    expect(reClear.state.bag.items?.['nugget']).toBe(1);
    expect(reClear.state.towerLootLogs?.[0]?.isFirstClear).toBe(false);
    expect(reClear.state.towerLootLogs?.[0]?.bp).toBe(1);

    // Clearing a new record Floor 16 (16 > best 15) restores full first-clear BP & full Yen
    const f16Profile = getBattleTowerFloorProfile(16);
    const firstClear = applyPokemonActionPure(mkTowerBattle(16), { type: 'pve_fight', moveIndex: 0 }, () => 0.2);
    expect(firstClear.ok).toBe(true);
    expect(firstClear.state.battlePoints).toBe(50 + f16Profile.rewardBp);
    expect(firstClear.state.yen).toBe(10_000 + 16 * 2_500);
    expect(firstClear.state.battleTowerBest).toBe(16);
    expect(firstClear.state.bag.items?.['rare-candy']).toBe(1);
    expect(firstClear.state.towerLootLogs?.[0]?.isFirstClear).toBe(true);
    expect(firstClear.state.towerLootLogs?.[0]?.bp).toBe(f16Profile.rewardBp);
  });

  it('requires a ¥525,000 Tower Ticket on Floor 1, keeps F2+ free in the same run, and breaks even in Yen at Floor 20', () => {
    // Exact PokéYen break-even check across Floors 1..20 (excluding item drops & BP)
    expect(TOWER_TICKET_BREAK_EVEN_FLOOR).toBe(20);
    expect(TOWER_TICKET_PRICE_YEN).toBe(525_000);
    const sumYen = (n: number) =>
      Array.from({ length: n }, (_, idx) => (idx + 1) * TOWER_FLOOR_BASE_YEN).reduce((a, b) => a + b, 0);
    expect(sumYen(19)).toBeLessThan(TOWER_TICKET_PRICE_YEN);
    expect(sumYen(20)).toBe(TOWER_TICKET_PRICE_YEN);
    expect(sumYen(21)).toBeGreaterThan(TOWER_TICKET_PRICE_YEN);

    const climber = makeTrainer('charmander', {
      yen: 600_000,
      defeatedBossZones: [
        'route-1',
        'viridian-forest',
        'mt-moon',
        'cerulean-cape',
        'rock-tunnel',
        'safari-zone',
        'power-plant',
        'victory-road',
      ],
    });
    climber.party[0] = {
      ...climber.party[0]!,
      name: 'charizard',
      dexId: 6,
      types: ['fire', 'flying'],
      level: 100,
      hp: 500,
      maxHp: 500,
      atk: 300,
      spa: 350,
      spe: 320,
      moves: [
        {
          name: 'flamethrower',
          type: 'fire',
          category: 'special',
          power: 95,
          accuracy: 100,
          pp: 15,
          maxPp: 15,
        },
      ],
    };

    // Blocked on Floor 1 without a Tower Ticket
    const blockedNoTicket = applyPokemonActionPure(climber, { type: 'start_battle_tower' }, () => 0.5);
    expect(blockedNoTicket.ok).toBe(false);

    // Purchase 1x Tower Ticket via PokéMart (`buy_item`)
    const bought = applyPokemonActionPure(climber, {
      type: 'buy_item',
      itemId: TOWER_TICKET_ITEM_KEY,
      qty: 1,
    });
    expect(bought.ok).toBe(true);
    expect(bought.state.yen).toBe(600_000 - TOWER_TICKET_PRICE_YEN);
    expect(bought.state.bag.items?.[TOWER_TICKET_ITEM_KEY]).toBe(1);

    // Starting Floor 1 consumes the 1 ticket
    const f1Start = applyPokemonActionPure(bought.state, { type: 'start_battle_tower' }, () => 0.5);
    expect(f1Start.ok).toBe(true);
    expect(f1Start.state.bag.items?.[TOWER_TICKET_ITEM_KEY]).toBe(0);
    expect(f1Start.state.activeEncounter?.towerFloor).toBe(1);

    // Win Floor 1 -> streak becomes 1 -> entering Floor 2 requires NO extra ticket
    const f1OneHp: PokemonTrainerState = {
      ...f1Start.state,
      activeEncounter: makeEncounter({ hp: 1, maxHp: 200, isTower: true, towerFloor: 1, level: 52 }),
    };
    const f1Win = applyPokemonActionPure(f1OneHp, { type: 'pve_fight', moveIndex: 0 }, () => 0.99);
    expect(f1Win.ok).toBe(true);
    expect(f1Win.state.battleTowerStreak).toBe(1);

    const f2Start = applyPokemonActionPure(f1Win.state, { type: 'start_battle_tower' }, () => 0.5);
    expect(f2Start.ok).toBe(true);
    expect(f2Start.state.activeEncounter?.towerFloor).toBe(2);
    expect(f2Start.state.bag.items?.[TOWER_TICKET_ITEM_KEY]).toBe(0);

    // Fleeing resets streak to 0 -> starting Floor 1 again requires a fresh ticket
    const fled = applyPokemonActionPure(f2Start.state, { type: 'pve_run' });
    expect(fled.ok).toBe(true);
    expect(fled.state.battleTowerStreak).toBe(0);
    const blockedRetry = applyPokemonActionPure(fled.state, { type: 'start_battle_tower' }, () => 0.5);
    expect(blockedRetry.ok).toBe(false);
  });
});

describe('Rare Pokémon Power & Wild Epic+ Aura', () => {
  it('enforces minimum IV floors per rarity tier in rollIvsForRarity', () => {
    const tiers: Array<'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythical'> = [
      'common',
      'uncommon',
      'rare',
      'epic',
      'legendary',
      'mythical',
    ];
    for (const tier of tiers) {
      const floor = RARITY_CONFIG[tier].ivFloor;
      const minRoll = rollIvsForRarity(tier, () => 0);
      const maxRoll = rollIvsForRarity(tier, () => 0.999999);
      for (const stat of ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const) {
        expect(minRoll[stat]).toBe(floor);
        expect(maxRoll[stat]).toBe(31);
      }
    }
    expect(RARITY_CONFIG.rare.ivFloor).toBeGreaterThanOrEqual(12);
    expect(RARITY_CONFIG.epic.ivFloor).toBeGreaterThanOrEqual(18);
    expect(RARITY_CONFIG.legendary.ivFloor).toBeGreaterThanOrEqual(24);
    expect(RARITY_CONFIG.mythical.ivFloor).toBeGreaterThanOrEqual(27);
  });

  it('scales owned stats strictly higher across rarity tiers while keeping no-rarity backwards compatible', () => {
    const base = { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 };
    const ivs = { hp: 20, atk: 20, def: 20, spa: 20, spd: 20, spe: 20 };
    const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

    const plain = computeScaledStats(base, 50, 'hardy', ivs, evs);
    const common = computeScaledStats(base, 50, 'hardy', ivs, evs, 'common');
    const uncommon = computeScaledStats(base, 50, 'hardy', ivs, evs, 'uncommon');
    const rare = computeScaledStats(base, 50, 'hardy', ivs, evs, 'rare');
    const epic = computeScaledStats(base, 50, 'hardy', ivs, evs, 'epic');
    const legendary = computeScaledStats(base, 50, 'hardy', ivs, evs, 'legendary');
    const mythical = computeScaledStats(base, 50, 'hardy', ivs, evs, 'mythical');

    expect(common).toEqual(plain);
    for (const stat of ['maxHp', 'atk', 'def', 'spa', 'spd', 'spe'] as const) {
      expect(common[stat]).toBeLessThan(uncommon[stat]);
      expect(uncommon[stat]).toBeLessThan(rare[stat]);
      expect(rare[stat]).toBeLessThan(epic[stat]);
      expect(epic[stat]).toBeLessThan(legendary[stat]);
      expect(legendary[stat]).toBeLessThan(mythical[stat]);
    }
  });

  it('empowers wild Epic+ encounters with idempotent aura boost and skips common..rare, bosses, and tower foes', () => {
    const base = { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 };
    const flatIvs = { hp: 5, atk: 5, def: 5, spa: 5, spd: 5, spe: 5 };

    const makeWildByRarity = (
      rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythical',
      extra: Partial<PokemonWildEncounter> = {},
    ): PokemonWildEncounter => {
      const scaled = computeScaledStats(base, 50, 'hardy', flatIvs);
      return makeEncounter({
        dexId: rarity === 'mythical' ? 151 : rarity === 'legendary' ? 150 : 149,
        name: `mon-${rarity}`,
        rarity,
        ivs: { ...flatIvs },
        hp: scaled.maxHp,
        maxHp: scaled.maxHp,
        atk: scaled.atk,
        def: scaled.def,
        spa: scaled.spa,
        spd: scaled.spd,
        spe: scaled.spe,
        baseStats: { ...base },
        ...extra,
      });
    };

    const rareWild = applyWildRarityBoost(makeWildByRarity('rare'));
    expect(rareWild.wildBoosted).toBeFalsy();
    expect(rareWild.maxHp).toBe(computeScaledStats(base, 50, 'hardy', flatIvs).maxHp);

    const epicWild = applyWildRarityBoost(makeWildByRarity('epic'));
    const legendaryWild = applyWildRarityBoost(makeWildByRarity('legendary'));
    const mythicalWild = applyWildRarityBoost(makeWildByRarity('mythical'));

    expect(epicWild.wildBoosted).toBe(true);
    expect(legendaryWild.wildBoosted).toBe(true);
    expect(mythicalWild.wildBoosted).toBe(true);

    const ownedLegendary = computeScaledStats(
      base,
      50,
      'hardy',
      legendaryWild.ivs,
      undefined,
      'legendary',
    );
    expect(legendaryWild.maxHp).toBeGreaterThan(ownedLegendary.maxHp);
    expect(legendaryWild.atk).toBeGreaterThan(ownedLegendary.atk);
    expect(legendaryWild.spe).toBeGreaterThan(ownedLegendary.spe);
    expect(epicWild.maxHp).toBeLessThan(legendaryWild.maxHp);
    expect(legendaryWild.maxHp).toBeLessThan(mythicalWild.maxHp);
    expect(epicWild.atk).toBeLessThan(legendaryWild.atk);
    expect(legendaryWild.atk).toBeLessThan(mythicalWild.atk);

    // Idempotent: second call and start_pve must not double-multiply stats
    const twice = applyWildRarityBoost(legendaryWild);
    expect(twice).toEqual(legendaryWild);

    const trainer = makeTrainer('charmander', {
      defeatedBossZones: ['route-1', 'cerulean', 'mt-silver', 'victory-road', 'johto-indigo'],
    });
    const started = applyPokemonActionPure(trainer, { type: 'start_pve', encounter: legendaryWild });
    expect(started.ok).toBe(true);
    expect(started.state.activeEncounter?.maxHp).toBe(legendaryWild.maxHp);
    expect(started.state.activeEncounter?.atk).toBe(legendaryWild.atk);

    // Boss and Battle Tower foes remain untouched by wild rarity aura
    const bossUntouched = applyWildRarityBoost(makeWildByRarity('mythical', { isBoss: true }));
    const towerUntouched = applyWildRarityBoost(makeWildByRarity('legendary', { isTower: true }));
    expect(bossUntouched.wildBoosted).toBeFalsy();
    expect(towerUntouched.wildBoosted).toBeFalsy();
  });

  it('converts caught Epic+ wild Pokémon cleanly to owned rarity power without leaking wild boss HP bloat', () => {
    const base = { hp: 106, atk: 110, def: 90, spa: 154, spd: 90, spe: 130 };
    const lowStats = computeScaledStats(base, 50, 'hardy');
    const rawWild: PokemonWildEncounter = makeEncounter({
      dexId: 150,
      name: 'mewtwo',
      types: ['psychic'],
      rarity: 'legendary',
      nature: 'hardy',
      level: 50,
      hp: lowStats.maxHp,
      maxHp: lowStats.maxHp,
      atk: lowStats.atk,
      def: lowStats.def,
      spa: lowStats.spa,
      spd: lowStats.spd,
      spe: lowStats.spe,
      baseStats: base,
      zoneId: 'route-1',
    });

    const boostedWild = applyWildRarityBoost(rawWild, () => 0.5);
    const start = makeTrainer('charmander', {
      defeatedBossZones: ['route-1', 'cerulean', 'mt-silver'],
    });
    const started = applyPokemonActionPure(start, { type: 'start_pve', encounter: boostedWild });
    expect(started.ok).toBe(true);
    expect(started.state.activeEncounter?.wildBoosted).toBe(true);

    const caught = applyPokemonActionPure(started.state, {
      type: 'pve_throw_ball',
      ballType: 'masterBall',
    });
    expect(caught.ok).toBe(true);
    const ownedMewtwo = caught.state.party[1]!;
    expect(ownedMewtwo).toBeDefined();
    expect(ownedMewtwo.rarity).toBe('legendary');

    const expectedOwned = computeScaledStats(
      base,
      50,
      'hardy',
      ownedMewtwo.ivs,
      ownedMewtwo.evs,
      'legendary',
    );
    expect(ownedMewtwo.maxHp).toBe(expectedOwned.maxHp);
    expect(ownedMewtwo.maxHp).toBeLessThan(boostedWild.maxHp);
    expect(ownedMewtwo.maxHp / boostedWild.maxHp).toBeGreaterThanOrEqual(0.7);
    expect(ownedMewtwo.spa / boostedWild.spa).toBeGreaterThanOrEqual(0.85);
    expect(ownedMewtwo.spa).toBe(expectedOwned.spa);
    expect(ownedMewtwo.ivs?.hp).toBeGreaterThanOrEqual(RARITY_CONFIG.legendary.ivFloor);
    expect(ownedMewtwo.ivs?.spa).toBeGreaterThanOrEqual(RARITY_CONFIG.legendary.ivFloor);

    // Even at World 12 (Astral Nexus), catching a boosted Mythical preserves healthy stat retention (>=72% ATK/SPA, >=55% HP)
    const w12RawMythic = makeEncounter({
      dexId: 151,
      name: 'mew',
      types: ['psychic'],
      rarity: 'mythical',
      nature: 'hardy',
      level: 280,
      hp: 800,
      maxHp: 800,
      atk: 650,
      def: 650,
      spa: 650,
      spd: 650,
      spe: 650,
      baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
      zoneId: 'astral-nexus',
    });
    const w12Wild = applyWildRarityBoost(w12RawMythic, () => 0.5);
    const w12Trainer = makeTrainer('charmander', {
      defeatedBossZones: WORLD_BOSSES.map((b) => b.zoneId),
    });
    const w12Started = applyPokemonActionPure(w12Trainer, { type: 'start_pve', encounter: w12Wild });
    const w12Caught = applyPokemonActionPure(w12Started.state, {
      type: 'pve_throw_ball',
      ballType: 'masterBall',
    });
    const caughtMew = w12Caught.state.party[1]!;
    expect(caughtMew.maxHp).toBeLessThan(w12Wild.maxHp);
    expect(w12Wild.maxHp).toBeGreaterThanOrEqual(caughtMew.maxHp * 3);
    expect(w12Wild.spa).toBeGreaterThanOrEqual(Math.floor(caughtMew.spa * 1.65));
    expect(caughtMew.spa).toBe(
      computeScaledStats(w12RawMythic.baseStats, 280, 'hardy', caughtMew.ivs, caughtMew.evs, 'mythical').spa,
    );
  });

  it('upgrades existing saved rare party & box Pokémon via normalizeTrainerState without reviving fainted ones', () => {
    const base = { hp: 100, atk: 120, def: 100, spa: 120, spd: 100, spe: 100 };
    const ivs = { hp: 20, atk: 20, def: 20, spa: 20, spd: 20, spe: 20 };
    const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    const legacyScaled = computeScaledStats(base, 50, 'hardy', ivs, evs);

    const savedEpic: PokemonOwnedInstance = {
      uid: 'saved-epic-1',
      dexId: 149,
      name: 'dragonite',
      types: ['dragon', 'flying'],
      rarity: 'epic',
      nature: 'hardy',
      ivs,
      evs,
      level: 50,
      exp: 0,
      nextLevelExp: 1000,
      hp: legacyScaled.maxHp,
      maxHp: legacyScaled.maxHp,
      atk: legacyScaled.atk,
      def: legacyScaled.def,
      spa: legacyScaled.spa,
      spd: legacyScaled.spd,
      spe: legacyScaled.spe,
      baseStats: base,
      moves: [],
    };
    const faintedLegendInBox: PokemonOwnedInstance = {
      ...savedEpic,
      uid: 'saved-legend-box',
      dexId: 150,
      name: 'mewtwo',
      types: ['psychic'],
      rarity: 'legendary',
      hp: 0,
    };

    const trainer = makeTrainer('charmander');
    const normalized = normalizeTrainerState({
      ...trainer,
      defeatedBossZones: ['route-1', 'cerulean', 'mt-silver'],
      party: [trainer.party[0]!, savedEpic],
      box: [faintedLegendInBox],
    });

    const upgradedEpic = normalized.party[1]!;
    const expectedEpic = computeScaledStats(base, 50, 'hardy', ivs, evs, 'epic');
    expect(upgradedEpic.maxHp).toBe(expectedEpic.maxHp);
    expect(upgradedEpic.hp).toBe(expectedEpic.maxHp);
    expect(upgradedEpic.atk).toBe(expectedEpic.atk);

    const upgradedFaintedBox = normalized.box[0]!;
    const expectedLegend = computeScaledStats(base, 50, 'hardy', ivs, evs, 'legendary');
    expect(upgradedFaintedBox.maxHp).toBe(expectedLegend.maxHp);
    expect(upgradedFaintedBox.hp).toBe(0);
  });

  it('uses smart best-expected-damage move selection AI for wild Epic+ encounters', () => {
    const bulba = makeTrainer('bulbasaur');
    const leadBulba = {
      ...bulba.party[0]!,
      hp: 999,
      maxHp: 999,
      def: 80,
      spd: 80,
      spe: 20,
    };
    const epicWild = applyWildRarityBoost(
      makeEncounter({
        dexId: 149,
        name: 'dragonite',
        types: ['dragon', 'flying'],
        rarity: 'epic',
        level: 30,
        hp: 300,
        maxHp: 300,
        atk: 120,
        def: 100,
        spa: 120,
        spd: 100,
        spe: 120,
        baseStats: { hp: 91, atk: 134, def: 95, spa: 100, spd: 100, spe: 80 },
        moves: [
          // Index 0: resisted electric move (rng() === 0 would pick this if AI were dumb random!)
          {
            name: 'thunder-shock',
            type: 'electric',
            category: 'special',
            power: 40,
            accuracy: 100,
            pp: 30,
            maxPp: 30,
          },
          // Index 1: super-effective fire move against Grass Bulbasaur
          {
            name: 'flamethrower',
            type: 'fire',
            category: 'special',
            power: 90,
            accuracy: 100,
            pp: 15,
            maxPp: 15,
          },
        ],
      }),
    );

    const state: PokemonTrainerState = {
      ...bulba,
      party: [leadBulba],
      activeEncounter: epicWild,
    };
    const turn = applyPokemonActionPure(state, { type: 'pve_fight', moveIndex: 0 }, () => 0);
    expect(turn.ok).toBe(true);
    const allLogs = turn.state.logs.join(' ').toLowerCase();
    expect(allLogs).toContain('flamethrower');
    expect(allLogs).not.toContain('thunder-shock');
  });

  it('scales wild Epic, Legendary, and Mythical buff multipliers progressively across Worlds 1-12', () => {
    expect(getWorldTierIndex('route-1')).toBe(1);
    expect(getWorldTierIndex('cerulean')).toBe(2);
    expect(getWorldTierIndex('hall-of-origin')).toBe(8);
    expect(getWorldTierIndex('astral-nexus')).toBe(12);
    expect(getWorldTierIndex('unknown-zone')).toBe(1);

    // Common/Uncommon/Rare remain unboosted (1.0x) regardless of World tier
    for (const flatTier of ['common', 'uncommon', 'rare'] as const) {
      expect(getWildRarityWorldMultipliers(flatTier, 'astral-nexus')).toEqual({
        worldTier: 12,
        hpMult: 1,
        statMult: 1,
        speMult: 1,
      });
    }

    // Epic, Legendary, Mythical multipliers strictly increase with each World and maintain tier ordering
    for (const tier of ['epic', 'legendary', 'mythical'] as const) {
      let prev = getWildRarityWorldMultipliers(tier, WORLD_BOSSES[0]!.zoneId);
      for (let i = 1; i < WORLD_BOSSES.length; i += 1) {
        const cur = getWildRarityWorldMultipliers(tier, WORLD_BOSSES[i]!.zoneId);
        expect(cur.worldTier).toBe(i + 1);
        expect(cur.hpMult).toBeGreaterThan(prev.hpMult);
        expect(cur.statMult).toBeGreaterThan(prev.statMult);
        expect(cur.speMult).toBeGreaterThan(prev.speMult);
        prev = cur;
      }
    }

    for (const boss of WORLD_BOSSES) {
      const epicM = getWildRarityWorldMultipliers('epic', boss.zoneId);
      const legM = getWildRarityWorldMultipliers('legendary', boss.zoneId);
      const mythM = getWildRarityWorldMultipliers('mythical', boss.zoneId);
      expect(epicM.hpMult).toBeLessThan(legM.hpMult);
      expect(legM.hpMult).toBeLessThan(mythM.hpMult);
      expect(epicM.statMult).toBeLessThan(legM.statMult);
      expect(legM.statMult).toBeLessThan(mythM.statMult);
      expect(epicM.speMult).toBeLessThan(legM.speMult);
      expect(legM.speMult).toBeLessThan(mythM.speMult);
    }

    // Actual encounter stats increase across Worlds for identical level & base stats
    const base = { hp: 100, atk: 110, def: 100, spa: 110, spd: 100, spe: 100 };
    const flatIvs = { hp: 28, atk: 28, def: 28, spa: 28, spd: 28, spe: 28 };
    const spawnInWorld = (rarity: 'epic' | 'legendary' | 'mythical', zoneId: string) => {
      const scaled = computeScaledStats(base, 100, 'hardy', flatIvs, undefined, rarity);
      return applyWildRarityBoost(
        makeEncounter({
          dexId: rarity === 'mythical' ? 151 : rarity === 'legendary' ? 150 : 149,
          name: `mon-${rarity}-${zoneId}`,
          rarity,
          zoneId,
          level: 100,
          ivs: { ...flatIvs },
          hp: scaled.maxHp,
          maxHp: scaled.maxHp,
          atk: scaled.atk,
          def: scaled.def,
          spa: scaled.spa,
          spd: scaled.spd,
          spe: scaled.spe,
          baseStats: { ...base },
        }),
      );
    };

    for (const rarity of ['epic', 'legendary', 'mythical'] as const) {
      const w1 = spawnInWorld(rarity, 'route-1');
      const w4 = spawnInWorld(rarity, 'victory-road');
      const w8 = spawnInWorld(rarity, 'hall-of-origin');
      const w12 = spawnInWorld(rarity, 'astral-nexus');

      expect(w4.maxHp).toBeGreaterThan(w1.maxHp);
      expect(w8.maxHp).toBeGreaterThan(w4.maxHp);
      expect(w12.maxHp).toBeGreaterThan(w8.maxHp);

      expect(w12.atk).toBeGreaterThan(w8.atk);
      expect(w8.atk).toBeGreaterThan(w4.atk);
      expect(w4.atk).toBeGreaterThan(w1.atk);

      expect(w12.spe).toBeGreaterThan(w8.spe);
      expect(w8.spe).toBeGreaterThan(w4.spe);
      expect(w4.spe).toBeGreaterThan(w1.spe);
    }

    // Start PvE log includes the World-scaled Aura info for unlocked World 12
    const allUnlocked = makeTrainer('charmander', {
      defeatedBossZones: WORLD_BOSSES.slice(0, 11).map((b) => b.zoneId),
    });
    const w12Mythic = spawnInWorld('mythical', 'astral-nexus');
    const started = applyPokemonActionPure(allUnlocked, { type: 'start_pve', encounter: w12Mythic });
    expect(started.ok).toBe(true);
    expect(started.actionLog).toContain('W12 MYTHICAL');
  });

  it('supports high-tier BP Shop items (Tower Ticket, Exp. Charm, Amulet Crown, Shiny Prism) and passive multipliers', () => {
    const base = makeTrainer('charmander', {
      battlePoints: 3000,
      yen: 0,
      defeatedBossZones: WORLD_BOSSES.slice(0, 11).map((b) => b.zoneId),
    });
    base.party[0] = { ...base.party[0]!, level: 50, isShiny: false };

    // Buy Tower Ticket (150 BP)
    const buyTicket = applyPokemonActionPure(base, {
      type: 'buy_bp_item',
      itemKey: 'tower-ticket',
      qty: 1,
    });
    expect(buyTicket.ok).toBe(true);
    expect(buyTicket.state.battlePoints).toBe(2850);
    expect(buyTicket.state.bag.items?.['tower-ticket']).toBe(1);

    // Buy permanent Exp. Charm (500 BP) & Amulet Crown (750 BP), and reject duplicates
    const buyExpCharm = applyPokemonActionPure(buyTicket.state, {
      type: 'buy_bp_item',
      itemKey: 'exp-charm',
      qty: 1,
    });
    expect(buyExpCharm.ok).toBe(true);
    expect(buyExpCharm.state.hasExpCharm).toBe(true);
    expect(buyExpCharm.state.battlePoints).toBe(2350);
    expect(
      applyPokemonActionPure(buyExpCharm.state, { type: 'buy_bp_item', itemKey: 'exp-charm', qty: 1 }).ok,
    ).toBe(false);

    const buyAmulet = applyPokemonActionPure(buyExpCharm.state, {
      type: 'buy_bp_item',
      itemKey: 'amulet-crown',
      qty: 1,
    });
    expect(buyAmulet.ok).toBe(true);
    expect(buyAmulet.state.hasAmuletCrown).toBe(true);
    expect(buyAmulet.state.battlePoints).toBe(1600);
    expect(
      applyPokemonActionPure(buyAmulet.state, { type: 'buy_bp_item', itemKey: 'amulet-crown', qty: 1 }).ok,
    ).toBe(false);

    // Buy Shiny Prism (1,500 BP) and convert party[0] to permanent ★ Shiny
    const buyPrism = applyPokemonActionPure(buyAmulet.state, {
      type: 'buy_bp_item',
      itemKey: 'shiny-prism',
      qty: 1,
    });
    expect(buyPrism.ok).toBe(true);
    expect(buyPrism.state.battlePoints).toBe(100);
    expect(buyPrism.state.bag.items?.['shiny-prism']).toBe(1);

    const usedPrism = applyPokemonActionPure(buyPrism.state, {
      type: 'use_shiny_prism',
      partyIndex: 0,
    });
    expect(usedPrism.ok).toBe(true);
    expect(usedPrism.state.party[0]?.isShiny).toBe(true);
    expect(usedPrism.state.bag.items?.['shiny-prism']).toBe(0);

    // Reusing on an already-Shiny Pokémon fails without side effects
    const dupShiny = applyPokemonActionPure(
      { ...usedPrism.state, bag: { ...usedPrism.state.bag, items: { 'shiny-prism': 1 } } },
      { type: 'use_shiny_prism', partyIndex: 0 },
    );
    expect(dupShiny.ok).toBe(false);

    // Exp. Charm (+50% EXP) & Amulet Crown (+35% Yen) apply cleanly on Battle Tower victory
    const towerReady: PokemonTrainerState = {
      ...usedPrism.state,
      yen: 0,
      activeEncounter: makeEncounter({ hp: 1, maxHp: 200, isTower: true, towerFloor: 1, level: 52 }),
    };
    const towerWin = applyPokemonActionPure(towerReady, { type: 'pve_fight', moveIndex: 0 }, () => 0.5);
    expect(towerWin.ok).toBe(true);
    // Floor 1 base Yen = 2,500 * 1.35 = 3,375; base EXP = 1,500 * 1.5 = 2,250
    expect(towerWin.state.yen).toBe(3375);
    expect(towerWin.state.towerLootLogs?.[0]?.exp).toBe(2250);
  });
});
