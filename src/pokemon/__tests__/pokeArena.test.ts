/**
 * @file src/pokemon/__tests__/pokeArena.test.ts
 * @brief Unit tests covering Regulation Set M-D, 1,025-Pokémon tier classification, fairness validators, draft sequences, presets, AI, Battle Bond, 1x Mega limit, and held items.
 */

import { describe, expect, it } from 'vitest';
import type { PokeArenaRuleConfig, PokeArenaSlotConfig, PokeArenaTeamPreset } from '../../../shared/pokeArenaTypes';
import {
  chooseAiBattleAction,
  createArenaBattleState,
  maskBattleForViewer,
  submitArenaBattleAction,
} from '../pokeArenaBattleEngine';
import {
  createDefaultSlotForEntry,
  ensureStarterPresets,
  exportPresetJson,
  generateFairTeamForRules,
  generateSharedDraftPool,
  getArenaHeldItemOptions,
  importPresetJson,
  loadArenaDexCatalog,
  pickAiDraftBan,
  pickAiDraftPick,
  resolveArenaMove,
} from '../pokeArenaBuilder';
import {
  isHeldItemEligibleInRegulation,
  isPokemonEligibleInRegulation,
  POKEARENA_REGULATIONS,
  REG_M_D_ELIGIBLE_DEX_IDS,
  REG_M_D_ELIGIBLE_HELD_ITEMS,
} from '../pokeArenaRegulations';
import {
  buildDraftSequence,
  classifyArenaTier,
  computeEffectiveLevelForSeat,
  DEFAULT_POKEARENA_RULES,
  normalizeArenaSlot,
  sanitizeRuleConfig,
  validateArenaTeam,
  validateSingleDraftPick,
} from '../pokeArenaTiers';

/**
 * @brief Builds a deterministic Mulberry32 pseudo-random generator for flake-free tests.
 * @param seed Integer seed.
 * @return PRNG function returning `[0, 1)`.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @brief Creates a customized rule config (defaults to `custom` sandbox unless `regulation` is specified).
 * @param overrides Partial rule fields.
 * @return Sanitized {@link PokeArenaRuleConfig}.
 */
function makeRules(overrides: Partial<PokeArenaRuleConfig>): PokeArenaRuleConfig {
  return sanitizeRuleConfig({
    ...DEFAULT_POKEARENA_RULES,
    regulation: overrides.regulation ?? 'custom',
    ...overrides,
    tierSlots: overrides.tierSlots ?? { ...DEFAULT_POKEARENA_RULES.tierSlots },
  });
}

describe('PokeArena Regulation Set M-D (Official Pokémon Champions Rules)', () => {
  it('enforces the exact 254 eligible species, 178 items, new Mega Stones, Battle Bond Greninja, and official timers', async () => {
    expect(REG_M_D_ELIGIBLE_DEX_IDS.size).toBe(254);
    expect(REG_M_D_ELIGIBLE_HELD_ITEMS.size).toBe(178);
    expect(POKEARENA_REGULATIONS.reg_m_d.sourceUrl).toBe('https://news.pokemon-home.com/en/page/878.html');

    // Official default configuration matches Regulation Set M-D
    expect(DEFAULT_POKEARENA_RULES.regulation).toBe('reg_m_d');
    expect(DEFAULT_POKEARENA_RULES.turnTimerSec).toBe(45);
    expect(DEFAULT_POKEARENA_RULES.previewTimerSec).toBe(90);
    expect(DEFAULT_POKEARENA_RULES.playerTimerSec).toBe(420);
    expect(DEFAULT_POKEARENA_RULES.totalTimerSec).toBe(1200);
    expect(DEFAULT_POKEARENA_RULES.itemClause).toBe(true);
    expect(DEFAULT_POKEARENA_RULES.allowMega).toBe(true);
    expect(DEFAULT_POKEARENA_RULES.allowTera).toBe(false);

    // Eligibility checks
    expect(isPokemonEligibleInRegulation(485, 'reg_m_d')).toBe(true); // Heatran
    expect(isPokemonEligibleInRegulation(977, 'reg_m_d')).toBe(true); // Dondozo
    expect(isPokemonEligibleInRegulation(978, 'reg_m_d')).toBe(true); // Tatsugiri
    expect(isPokemonEligibleInRegulation(380, 'reg_m_d')).toBe(true); // Latias
    expect(isPokemonEligibleInRegulation(381, 'reg_m_d')).toBe(true); // Latios
    expect(isPokemonEligibleInRegulation(658, 'reg_m_d')).toBe(true); // Greninja
    expect(isPokemonEligibleInRegulation(150, 'reg_m_d')).toBe(false); // Mewtwo excluded in Reg M-D
    expect(isPokemonEligibleInRegulation(150, 'custom')).toBe(true);

    expect(isHeldItemEligibleInRegulation('heatranite', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('tatsugirinite', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('latiasite', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('latiosite', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('flame-orb', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('toxic-orb', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('iron-ball', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('leek', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('stick', 'reg_m_d')).toBe(true);
    expect(isHeldItemEligibleInRegulation('booster-energy', 'reg_m_d')).toBe(false);

    const regItems = getArenaHeldItemOptions(DEFAULT_POKEARENA_RULES);
    expect(regItems).toHaveLength(178);

    const catalog = await loadArenaDexCatalog();
    const byId = new Map(catalog.map((e) => [e.id, e]));

    // Greninja supports Battle Bond in Reg M-D
    const greninja = byId.get(658)!;
    expect(greninja.abilities.some((a) => a.name === 'battle-bond')).toBe(true);

    // Starter Reg M-D Champions preset validates 100%
    const starters = ensureStarterPresets(catalog);
    const mdPreset = starters.find((p) => p.id === 'starter-reg-m-d');
    expect(mdPreset).toBeDefined();
    expect(mdPreset!.slots).toHaveLength(6);
    expect(validateArenaTeam(mdPreset!.slots, DEFAULT_POKEARENA_RULES, 1).valid).toBe(true);

    // Rejects Mewtwo or ineligible held item or stick+leek alias duplicate in Reg M-D
    const mewtwo = createDefaultSlotForEntry(byId.get(150)!, { uid: 'illegal-mewtwo' });
    expect(
      validateArenaTeam([mewtwo, ...mdPreset!.slots.slice(1)], DEFAULT_POKEARENA_RULES, 1).valid,
    ).toBe(false);

    const badItemTeam = mdPreset!.slots.map((s, idx) =>
      idx === 0 ? { ...s, heldItem: 'booster-energy' } : s,
    );
    expect(validateArenaTeam(badItemTeam, DEFAULT_POKEARENA_RULES, 1).valid).toBe(false);

    const aliasDupTeam = mdPreset!.slots.map((s, idx) =>
      idx === 0 ? { ...s, heldItem: 'stick' } : idx === 1 ? { ...s, heldItem: 'leek' } : s,
    );
    expect(validateArenaTeam(aliasDupTeam, DEFAULT_POKEARENA_RULES, 1).valid).toBe(false);
  });

  it('enforces single Mega Evolution per battle, Battle Bond +1 ATK/SPA/SPE on KO, Flame/Toxic Orb, and Iron Ball speed halving', async () => {
    const catalog = await loadArenaDexCatalog();
    const byId = new Map(catalog.map((e) => [e.id, e]));
    const rules = DEFAULT_POKEARENA_RULES;

    const charizardSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(6)!, { uid: 'zard-mega', regulation: 'reg_m_d' }),
      heldItem: 'charizardite-x',
      moves: [resolveArenaMove('flare-blitz'), resolveArenaMove('dragon-claw')],
    };
    const heatranSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(485)!, { uid: 'heatran-mega', regulation: 'reg_m_d' }),
      heldItem: 'heatranite',
      moves: [resolveArenaMove('magma-storm'), resolveArenaMove('flash-cannon')],
    };
    const greninjaSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(658)!, { uid: 'gren-bb', regulation: 'reg_m_d' }),
      ability: 'battle-bond',
      heldItem: 'focus-sash',
      evs: { hp: 0, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
      moves: [resolveArenaMove('hydro-pump'), resolveArenaMove('dark-pulse')],
    };
    const machampSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(68)!, { uid: 'champ-orb', regulation: 'reg_m_d' }),
      heldItem: 'flame-orb',
      moves: [resolveArenaMove('close-combat')],
    };
    const gliscorSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(472)!, { uid: 'glisc-orb', regulation: 'reg_m_d' }),
      ability: 'hyper-cutter',
      heldItem: 'toxic-orb',
      types: ['normal'], // normal non-poison/steel to ensure Toxic Orb poisons cleanly
      moves: [resolveArenaMove('earthquake')],
    };
    const pikachuFast: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(25)!, { uid: 'pika-a', regulation: 'reg_m_d' }),
      heldItem: 'light-ball',
      moves: [resolveArenaMove('tackle')],
      evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 252 },
    };
    const pikachuIronBall: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(25)!, { uid: 'pika-iron', regulation: 'reg_m_d' }),
      heldItem: 'iron-ball',
      moves: [resolveArenaMove('tackle')],
      evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 252 },
    };
    const karpWeak1: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(129)!, { uid: 'magi-1' }),
      heldItem: 'oran-berry',
      moves: [resolveArenaMove('splash')],
    };

    // 1. Only ONE Mega Evolution per battle per side
    let megaBattle = createArenaBattleState({
      rules: { ...rules, teamSize: 3 },
      seat1OwnerId: 's1',
      seat1DisplayName: 'Trainer 1',
      seat1Slots: [charizardSlot, heatranSlot, greninjaSlot],
      seat2OwnerId: 's2',
      seat2DisplayName: 'Trainer 2',
      seat2Slots: [machampSlot, gliscorSlot, pikachuIronBall],
    });
    megaBattle = submitArenaBattleAction(megaBattle, 1, { type: 'lead', partyIndex: 0 }, rules).state;
    megaBattle = submitArenaBattleAction(megaBattle, 2, { type: 'lead', partyIndex: 0 }, rules).state;

    // Charizard Mega Evolves cleanly on Turn 1; Machamp triggers Flame Orb at EOT
    megaBattle = submitArenaBattleAction(
      megaBattle,
      1,
      { type: 'move', moveIndex: 1, useMega: true },
      rules,
      () => 0.99,
    ).state;
    megaBattle = submitArenaBattleAction(
      megaBattle,
      2,
      { type: 'move', moveIndex: 0 },
      rules,
      () => 0.99,
    ).state;
    expect(megaBattle.p1.megaUsed).toBe(true);
    expect(megaBattle.p1.party[0]?.isMega).toBe(true);
    expect(megaBattle.p2.party[0]?.status).toBe('burn');

    // Switch Heatran in and try a second Mega Evolution -> blocked because megaUsed is already true!
    if (megaBattle.phase === 'battle' && !megaBattle.p1.needsForcedSwitch && !megaBattle.p2.needsForcedSwitch) {
      megaBattle = submitArenaBattleAction(megaBattle, 1, { type: 'switch', partyIndex: 1 }, rules).state;
      megaBattle = submitArenaBattleAction(megaBattle, 2, { type: 'switch', partyIndex: 1 }, rules).state;
      megaBattle = submitArenaBattleAction(
        megaBattle,
        1,
        { type: 'move', moveIndex: 0, useMega: true },
        rules,
        () => 0.99,
      ).state;
      megaBattle = submitArenaBattleAction(
        megaBattle,
        2,
        { type: 'move', moveIndex: 0 },
        rules,
        () => 0.99,
      ).state;
      expect(megaBattle.p1.party[1]?.isMega).toBeFalsy();
      expect(megaBattle.p2.party[1]?.status).toBe('toxic');
    }

    // 2. Battle Bond triggers +1 ATK/SPA/SPE once on KO + Iron Ball slows equal Pikachu
    const tinyKarp: PokeArenaSlotConfig = {
      ...karpWeak1,
      baseStats: { hp: 5, atk: 5, def: 5, spa: 5, spd: 5, spe: 5 },
    };
    let bbBattle = createArenaBattleState({
      rules: makeRules({ regulation: 'custom', teamSize: 3 }),
      seat1OwnerId: 's1',
      seat1DisplayName: 'GrenUser',
      seat1Slots: [greninjaSlot, pikachuFast, charizardSlot],
      seat2OwnerId: 's2',
      seat2DisplayName: 'Target',
      seat2Slots: [tinyKarp, pikachuIronBall, karpWeak1],
    });
    bbBattle = submitArenaBattleAction(bbBattle, 1, { type: 'lead', partyIndex: 0 }, rules).state;
    bbBattle = submitArenaBattleAction(bbBattle, 2, { type: 'lead', partyIndex: 0 }, rules).state;
    bbBattle = submitArenaBattleAction(bbBattle, 1, { type: 'move', moveIndex: 0 }, rules, () => 0.5).state;
    bbBattle = submitArenaBattleAction(bbBattle, 2, { type: 'move', moveIndex: 0 }, rules, () => 0.5).state;
    expect(bbBattle.p1.battleBondUsed).toBe(true);
    expect(bbBattle.p1.stages.atk).toBe(1);
    expect(bbBattle.p1.stages.spa).toBe(1);
    expect(bbBattle.p1.stages.spe).toBe(1);

    // Iron Ball Pikachu (halved speed) moves AFTER normal Pikachu even when RNG favors P2 on tie
    let ironBattle = createArenaBattleState({
      rules: makeRules({ regulation: 'custom', teamSize: 3 }),
      seat1OwnerId: 's1',
      seat1DisplayName: 'FastPika',
      seat1Slots: [pikachuFast, charizardSlot, heatranSlot],
      seat2OwnerId: 's2',
      seat2DisplayName: 'IronPika',
      seat2Slots: [pikachuIronBall, charizardSlot, heatranSlot],
    });
    ironBattle = submitArenaBattleAction(ironBattle, 1, { type: 'lead', partyIndex: 0 }, rules).state;
    ironBattle = submitArenaBattleAction(ironBattle, 2, { type: 'lead', partyIndex: 0 }, rules).state;
    ironBattle = submitArenaBattleAction(ironBattle, 1, { type: 'move', moveIndex: 0 }, rules, () => 0.99).state;
    ironBattle = submitArenaBattleAction(ironBattle, 2, { type: 'move', moveIndex: 0 }, rules, () => 0.99).state;
    const ironLogs = ironBattle.logs.slice(0, 5).join('\n');
    const fastPos = ironLogs.indexOf('FastPika');
    const slowPos = ironLogs.indexOf('IronPika');
    expect(fastPos).toBeGreaterThan(-1);
    expect(slowPos).toBeGreaterThan(-1);
    expect(slowPos).toBeLessThan(fastPos); // slowPos closer to front because IronPika attacked second
  });
});

describe('PokeArena 1,025 Catalog & Custom Tier Fairness', () => {
  it('loads all 1,025 Pokédex species and distributes them cleanly across UBER/OU/UU/NU/LC', async () => {
    const catalog = await loadArenaDexCatalog();
    expect(catalog).toHaveLength(1025);

    const counts = { UBER: 0, OU: 0, UU: 0, NU: 0, LC: 0 };
    for (const entry of catalog) {
      expect(entry.types.length).toBeGreaterThan(0);
      expect(entry.bst).toBeGreaterThan(0);
      expect(entry.learnsetMoveNames.length).toBeGreaterThan(0);
      counts[entry.tier] += 1;
    }

    expect(counts.UBER + counts.OU + counts.UU + counts.NU + counts.LC).toBe(1025);
    expect(counts).toEqual({ UBER: 84, OU: 137, UU: 300, NU: 170, LC: 334 });

    expect(classifyArenaTier(150, 680, false)).toBe('UBER'); // Mewtwo
    expect(classifyArenaTier(445, 600, false)).toBe('UBER'); // Garchomp BST >= 600
    expect(classifyArenaTier(94, 500, false)).toBe('UU'); // Gengar BST 500
    expect(classifyArenaTier(133, 325, true)).toBe('LC'); // Eevee first stage
    expect(classifyArenaTier(83, 377, false)).toBe('NU'); // Farfetch'd non-first-stage < 450
  });

  it('validates same_tier, slot_parity, bst_budget, asymmetric_tier, monoType, and clauses accurately', async () => {
    const catalog = await loadArenaDexCatalog();
    const byId = new Map(catalog.map((e) => [e.id, e]));
    const rng = createSeededRng(42);

    // 1. Same Tier (OU)
    const ouRules = makeRules({ regulation: 'custom', tierMode: 'same_tier', sameTier: 'OU', teamSize: 6 });
    const ouTeam = generateFairTeamForRules(catalog, ouRules, 1, new Set(), rng);
    expect(ouTeam).toHaveLength(6);
    expect(validateArenaTeam(ouTeam, ouRules, 1).valid).toBe(true);

    // Injecting an UBER legendary into a STANDARD/OU room fails validation
    const mewtwo = createDefaultSlotForEntry(byId.get(150)!, { uid: 'test-mewtwo' });
    const illegalOu = [mewtwo, ...ouTeam.slice(1)];
    const standardRules = makeRules({ regulation: 'custom', tierMode: 'same_tier', sameTier: 'STANDARD', teamSize: 6 });
    expect(validateArenaTeam(illegalOu, standardRules, 1).valid).toBe(false);

    // 2. Slot Parity (symmetric tier counts)
    const parityRules = makeRules({
      regulation: 'custom',
      tierMode: 'slot_parity',
      teamSize: 6,
      tierSlots: { UBER: 1, OU: 2, UU: 2, NU: 1, LC: 0 },
    });
    const parityTeam = generateFairTeamForRules(catalog, parityRules, 2, new Set(), createSeededRng(7));
    const parityCheck = validateArenaTeam(parityTeam, parityRules, 2);
    expect(parityCheck.valid).toBe(true);
    expect(parityCheck.tierCounts).toEqual({ UBER: 1, OU: 2, UU: 2, NU: 1, LC: 0 });

    // 3. BST Budget (max 2400 across 6 slots)
    const budgetRules = makeRules({ regulation: 'custom', tierMode: 'bst_budget', teamSize: 6, bstBudget: 2400 });
    const budgetTeam = generateFairTeamForRules(catalog, budgetRules, 1, new Set(), createSeededRng(99));
    const budgetCheck = validateArenaTeam(budgetTeam, budgetRules, 1);
    expect(budgetCheck.valid).toBe(true);
    expect(budgetCheck.totalBst).toBeLessThanOrEqual(2400);

    // Exceeding BST budget fails
    const uberRules = makeRules({ regulation: 'custom', tierMode: 'same_tier', sameTier: 'UBER', teamSize: 6 });
    const uberTeam = generateFairTeamForRules(catalog, uberRules, 1, new Set(), createSeededRng(101));
    expect(validateArenaTeam(uberTeam, budgetRules, 1).valid).toBe(false);

    // 4. Asymmetric Tier + Auto Level Handicap
    const asymRules = makeRules({
      regulation: 'custom',
      tierMode: 'asymmetric_tier',
      seat1Tier: 'UBER',
      seat2Tier: 'UU',
      levelCap: 50,
      autoLevelHandicap: true,
    });
    expect(computeEffectiveLevelForSeat(asymRules, 1)).toBe(50);
    expect(computeEffectiveLevelForSeat(asymRules, 2)).toBe(66); // +8 * (rank 5 - rank 3)

    // 5. Mono-Type, Species Clause, Item Clause, and EV cap
    const monoFireRules = makeRules({
      regulation: 'custom',
      tierMode: 'free_open',
      teamSize: 3,
      monoType: 'fire',
      speciesClause: true,
      itemClause: true,
    });
    const fireTeam = generateFairTeamForRules(catalog, monoFireRules, 1, new Set(), createSeededRng(55));
    expect(fireTeam).toHaveLength(3);
    expect(validateArenaTeam(fireTeam, monoFireRules, 1).valid).toBe(true);
    for (const s of fireTeam) {
      expect(s.types).toContain('fire');
    }

    const dupItemTeam: PokeArenaSlotConfig[] = fireTeam.map((s) => ({ ...s, heldItem: 'leftovers' }));
    expect(validateArenaTeam(dupItemTeam, monoFireRules, 1).valid).toBe(false);

    const dupSpeciesTeam: PokeArenaSlotConfig[] = [
      fireTeam[0]!,
      { ...fireTeam[0]!, uid: 'dup-species', heldItem: 'life-orb' },
      fireTeam[2]!,
    ];
    expect(validateArenaTeam(dupSpeciesTeam, monoFireRules, 1).valid).toBe(false);

    const overEvTeam: PokeArenaSlotConfig[] = [
      { ...fireTeam[0]!, evs: { hp: 252, atk: 252, def: 252, spa: 0, spd: 0, spe: 0 } },
      ...fireTeam.slice(1),
    ];
    expect(validateArenaTeam(overEvTeam, monoFireRules, 1).valid).toBe(false);
  });

  it('builds Snake Draft 1-2-2-2-2-2-1 with Bans and enforces validateSingleDraftPick', async () => {
    const catalog = await loadArenaDexCatalog();
    const draftRules = makeRules({
      regulation: 'custom',
      teamSize: 6,
      draftMode: 'snake_draft',
      bansPerSide: 1,
      allowMirrorPicks: false,
      tierMode: 'slot_parity',
      tierSlots: { UBER: 1, OU: 2, UU: 2, NU: 1, LC: 0 },
    });

    const seq = buildDraftSequence(draftRules, 1);
    expect(seq).toHaveLength(14);
    expect(seq.slice(0, 2).map((s) => `${s.phase}:${s.seat}`)).toEqual(['ban:1', 'ban:2']);
    expect(seq.slice(2).map((s) => `${s.phase}:${s.seat}`)).toEqual([
      'pick:1',
      'pick:2',
      'pick:2',
      'pick:1',
      'pick:1',
      'pick:2',
      'pick:2',
      'pick:1',
      'pick:1',
      'pick:2',
      'pick:2',
      'pick:1',
    ]);

    const altRules = makeRules({ regulation: 'custom', teamSize: 3, draftMode: 'alternating_draft', bansPerSide: 0 });
    expect(buildDraftSequence(altRules, 2).map((s) => s.seat)).toEqual([2, 1, 2, 1, 2, 1]);

    // Shared Pool + AI Draft picks obey quotas, bans, and uniqueness
    const pool = generateSharedDraftPool(catalog, { ...draftRules, sharedPoolSize: 24 }, createSeededRng(33));
    expect(pool.length).toBeGreaterThanOrEqual(14);
    const poolIds = new Set(pool.map((p) => p.dexId));

    const ban = pickAiDraftBan(catalog, draftRules, [], pool, createSeededRng(12));
    expect(ban).not.toBeNull();

    const s1Pick = pickAiDraftPick(catalog, draftRules, 1, [], [], ban ? [ban.dexId] : [], pool, createSeededRng(15));
    expect(s1Pick).not.toBeNull();
    expect(
      validateSingleDraftPick(s1Pick!, [], draftRules, 1, [], ban ? [ban.dexId] : [], poolIds).ok,
    ).toBe(true);

    // Mirror pick rejected when allowMirrorPicks is false
    expect(
      validateSingleDraftPick(s1Pick!, [], draftRules, 2, [s1Pick!], ban ? [ban.dexId] : [], poolIds).ok,
    ).toBe(false);
  });

  it('round-trips saved Team Presets via JSON import/export', async () => {
    const catalog = await loadArenaDexCatalog();
    const rules = makeRules({ regulation: 'custom', teamSize: 3, tierMode: 'free_open' });
    const slots = generateFairTeamForRules(catalog, rules, 1, new Set(), createSeededRng(88));
    const preset: PokeArenaTeamPreset = {
      id: 'preset-test-1',
      name: 'Rain Hyper Offense',
      notes: 'Unit test preset',
      teamSize: 3,
      slots,
      updatedAtMs: 1700000000000,
    };

    const json = exportPresetJson(preset);
    const restored = importPresetJson(json);
    expect(restored.name).toBe('Rain Hyper Offense');
    expect(restored.notes).toBe('Unit test preset');
    expect(restored.teamSize).toBe(3);
    expect(restored.slots.map((s) => s.dexId)).toEqual(slots.map((s) => s.dexId));
    expect(() => importPresetJson('{"bad":true}')).toThrow();
  });
});

describe('PokeArena Simultaneous Battle Engine', () => {
  it('resolves secret Team Preview leads, priority turn order, sleepClause, forced switch, AI actions, and viewer masking', async () => {
    const catalog = await loadArenaDexCatalog();
    const byId = new Map(catalog.map((e) => [e.id, e]));

    const pikachuSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(25)!, { uid: 'p1-pika' }),
      heldItem: 'focus-sash',
      moves: [resolveArenaMove('quick-attack'), resolveArenaMove('thunderbolt')],
      evs: { hp: 0, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
    };
    const parasectSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(47)!, { uid: 'p1-para' }),
      heldItem: 'leftovers',
      moves: [resolveArenaMove('spore'), resolveArenaMove('x-scissor')],
    };
    const jolteonSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(135)!, { uid: 'p2-jolt' }),
      heldItem: 'life-orb',
      moves: [resolveArenaMove('thunderbolt'), resolveArenaMove('shadow-ball')],
      evs: { hp: 0, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
    };
    const magikarpSlot: PokeArenaSlotConfig = {
      ...createDefaultSlotForEntry(byId.get(129)!, { uid: 'p2-karp' }),
      heldItem: 'sitrus-berry',
      moves: [resolveArenaMove('splash')],
    };

    const rules = makeRules({
      regulation: 'custom',
      teamSize: 3,
      levelCap: 50,
      tierMode: 'free_open',
      sleepClause: true,
      openTeamSheet: false,
      allowMega: true,
      allowTera: true,
    });

    const snorlaxSlot = {
      ...createDefaultSlotForEntry(byId.get(143)!, { uid: 'p1-snorlax' }),
      heldItem: 'choice-band',
      moves: [resolveArenaMove('body-slam'), resolveArenaMove('earthquake')],
    };
    const blastoiseSlot = {
      ...createDefaultSlotForEntry(byId.get(9)!, { uid: 'p2-blastoise' }),
      heldItem: 'rocky-helmet',
      moves: [resolveArenaMove('surf'), resolveArenaMove('ice-beam')],
    };

    // Equal stats check on normalizeArenaSlot without PvE rarity bias
    const normA = normalizeArenaSlot(pikachuSlot, 50, 'eq-a');
    const normB = normalizeArenaSlot(pikachuSlot, 50, 'eq-b');
    expect(normA.maxHp).toBe(normB.maxHp);
    expect(normA.atk).toBe(normB.atk);
    expect(normA.spe).toBe(normB.spe);

    let battle = createArenaBattleState({
      rules,
      seat1OwnerId: 'u1',
      seat1DisplayName: 'Red',
      seat1Slots: [pikachuSlot, parasectSlot, snorlaxSlot],
      seat2OwnerId: 'u2',
      seat2DisplayName: 'Blue',
      seat2Slots: [jolteonSlot, magikarpSlot, blastoiseSlot],
    });
    expect(battle.phase).toBe('preview');

    // Seat 1 submits secret Lead; Closed Team Sheet viewer masking hides pendingAction & moves
    const lead1Res = submitArenaBattleAction(battle, 1, { type: 'lead', partyIndex: 0 }, rules);
    expect(lead1Res.accepted).toBe(true);
    battle = lead1Res.state;
    expect(battle.phase).toBe('preview');

    const maskedForSeat2 = maskBattleForViewer(battle, 2, false);
    expect(maskedForSeat2.p1.pendingAction).toEqual({ type: 'lead', partyIndex: -1 });
    expect(maskedForSeat2.p1.party[0]?.moves).toEqual([]);
    expect(maskedForSeat2.p1.party[0]?.heldItem).toBeUndefined();

    const openForSeat2 = maskBattleForViewer(battle, 2, true);
    expect(openForSeat2.p1.party[0]?.moves.length).toBeGreaterThan(0);

    // Seat 2 picks Lead -> Battle begins on Turn 1
    battle = submitArenaBattleAction(battle, 2, { type: 'lead', partyIndex: 0 }, rules).state;
    expect(battle.phase).toBe('battle');
    expect(battle.turn).toBe(1);

    // Quick Attack (Priority +1 on Pikachu) acts BEFORE faster base Speed Jolteon
    const dmgRng = createSeededRng(5);
    battle = submitArenaBattleAction(battle, 1, { type: 'move', moveIndex: 0 }, rules, dmgRng).state;
    battle = submitArenaBattleAction(battle, 2, { type: 'move', moveIndex: 0 }, rules, dmgRng).state;
    const turnOneSummary = battle.logs.slice(0, 6).join('\n');
    const pikaMovePos = turnOneSummary.indexOf('PIKACHU dùng quick-attack');
    const joltMovePos = turnOneSummary.indexOf('JOLTEON dùng thunderbolt');
    expect(pikaMovePos).toBeGreaterThan(-1);
    expect(joltMovePos).toBeGreaterThan(-1);
    expect(joltMovePos).toBeLessThan(pikaMovePos);

    // Switch to Parasect & put Jolteon to sleep, then switch opponent to Magikarp and verify Sleep Clause blocks second sleep
    battle = submitArenaBattleAction(battle, 1, { type: 'switch', partyIndex: 1 }, rules).state;
    battle = submitArenaBattleAction(battle, 2, { type: 'move', moveIndex: 0 }, rules, () => 0.99).state;
    battle = submitArenaBattleAction(battle, 1, { type: 'move', moveIndex: 0 }, rules, () => 0.99).state;
    battle = submitArenaBattleAction(battle, 2, { type: 'move', moveIndex: 1 }, rules, () => 0.99).state;
    expect(battle.p2.party[0]?.status).toBe('sleep');

    battle = submitArenaBattleAction(battle, 2, { type: 'switch', partyIndex: 1 }, rules).state;
    battle = submitArenaBattleAction(battle, 1, { type: 'move', moveIndex: 0 }, rules, () => 0.99).state;
    expect(battle.p2.party[1]?.status ?? 'none').toBe('none');
    expect(battle.logs.some((l) => l.includes('Sleep Clause'))).toBe(true);

    // Verify AI action selector and Forfeit finishing condition cleanly
    const aiCmd = chooseAiBattleAction(battle, 2, rules, createSeededRng(10));
    expect(['move', 'switch']).toContain(aiCmd.type);

    const finished = submitArenaBattleAction(battle, 2, { type: 'forfeit' }, rules).state;
    expect(finished.phase).toBe('finished');
    expect(finished.winnerSeat).toBe(1);
  });
});
