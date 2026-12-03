/**
 * @file pokedexData.test.ts
 * @brief Unit tests for ASCII Pokédex data utilities, type effectiveness, and filtering.
 */

import { describe, expect, it } from 'vitest';
import {
  computeDefensiveTypeEffectiveness,
  computeOffensiveTypeEffectiveness,
  evaluateMoveAgainstBuild,
  fetchAllAbilities,
  fetchAllBerries,
  fetchAllItems,
  fetchAllMovesCatalog,
  fetchAllNatures,
  fetchPokedexDirectory,
  fetchPokemonDetail,
  filterPokedexList,
  flattenEvolutionChain,
  formatDexId,
  formatPokemonName,
  recommendPokemonBuild,
  getFallbackAsciiPortrait,
  getTypeMultiplier,
  STARTER_POKEDEX_LIST,
} from '../pokedexData';

describe('pokedexData', () => {
  it('formats dex IDs and hyphenated Pokémon names cleanly', () => {
    expect(formatDexId(25)).toBe('#0025');
    expect(formatDexId(1025)).toBe('#1025');
    expect(formatPokemonName('mr-mime')).toBe('Mr Mime');
    expect(formatPokemonName('pikachu')).toBe('Pikachu');
  });

  it('computes dual-type defensive effectiveness including 4x weaknesses and immunities', () => {
    const charizard = computeDefensiveTypeEffectiveness(['fire', 'flying']);
    expect(charizard.weak4x).toEqual(['rock']);
    expect(charizard.immune).toEqual(['ground']);
    expect(charizard.weak2x).toContain('water');
    expect(charizard.weak2x).toContain('electric');
    expect(charizard.resistQuarter).toContain('grass');
    expect(charizard.resistQuarter).toContain('bug');
  });

  it('filters Pokédex list by name, numeric ID, and type', () => {
    expect(filterPokedexList(STARTER_POKEDEX_LIST, 'pikachu')).toHaveLength(1);
    expect(filterPokedexList(STARTER_POKEDEX_LIST, '#0006')[0]?.name).toBe('charizard');
    const ghostOnly = filterPokedexList(STARTER_POKEDEX_LIST, '', 'ghost');
    expect(ghostOnly.map((p) => p.name)).toContain('gengar');
  });

  it('flattens recursive PokeAPI evolution chains and generates ASCII fallback portrait', () => {
    const chain = flattenEvolutionChain({
      species: { name: 'bulbasaur', url: 'https://pokeapi.co/api/v2/pokemon-species/1/' },
      evolves_to: [
        {
          species: { name: 'ivysaur', url: 'https://pokeapi.co/api/v2/pokemon-species/2/' },
          evolution_details: [{ min_level: 16 }],
          evolves_to: [
            {
              species: { name: 'venusaur', url: 'https://pokeapi.co/api/v2/pokemon-species/3/' },
              evolution_details: [{ min_level: 32 }],
              evolves_to: [],
            },
          ],
        },
      ],
    });
    expect(chain).toEqual([
      { id: 1, name: 'bulbasaur', trigger: undefined },
      { id: 2, name: 'ivysaur', trigger: 'Lv 16' },
      { id: 3, name: 'venusaur', trigger: 'Lv 32' },
    ]);

    const ascii = getFallbackAsciiPortrait(25, 'pikachu');
    expect(ascii).toContain('#0025 Pikachu');
  });

  it('loads all 1025 Pokémon and full details directly from static frontend JSON', async () => {
    const dir = await fetchPokedexDirectory();
    expect(dir.length).toBe(1025);
    expect(dir.every((p) => p.types.length >= 1)).toBe(true);

    const pikachu = await fetchPokemonDetail(25);
    expect(pikachu.name).toBe('pikachu');
    expect(pikachu.types).toEqual(['electric']);
    expect(pikachu.stats.length).toBe(6);
    expect(pikachu.abilities.length).toBeGreaterThanOrEqual(1);
    expect(pikachu.evolutions.length).toBeGreaterThanOrEqual(2);

    const last = await fetchPokemonDetail('pecharunt');
    expect(last.id).toBe(1025);

    // Hydrated skill metadata from movesStatic.json
    const damagingMove = pikachu.moves.find((m) => (m.power ?? 0) > 0);
    expect(damagingMove).toBeDefined();
    expect(damagingMove?.type).toBeTruthy();
    expect(damagingMove?.pp).toBeGreaterThan(0);
    expect(damagingMove?.effect).toBeTruthy();

    // 18x18 matrix multiplier & offensive coverage helpers
    expect(getTypeMultiplier('electric', ['water', 'flying'])).toBe(4);
    expect(getTypeMultiplier('electric', ['ground'])).toBe(0);
    const electricOff = computeOffensiveTypeEffectiveness('electric');
    expect(electricOff.super2x).toEqual(['water', 'flying']);
    expect(electricOff.immune0x).toEqual(['ground']);

    // Full PokeAPI static catalogs
    const [moves, abilities, items, natures, berries] = await Promise.all([
      fetchAllMovesCatalog(),
      fetchAllAbilities(),
      fetchAllItems(),
      fetchAllNatures(),
      fetchAllBerries(),
    ]);
    expect(moves.length).toBeGreaterThanOrEqual(900);
    expect(abilities.length).toBeGreaterThanOrEqual(300);
    expect(items.length).toBeGreaterThanOrEqual(2000);
    expect(natures.length).toBe(25);
    expect(berries.length).toBeGreaterThanOrEqual(64);
  });

  it('generates a complete competitive build guide (role, stats, nature, trait, items, 4 moves)', async () => {
    const charizard = await fetchPokemonDetail(6);
    const guide = recommendPokemonBuild(charizard);
    expect(guide.role).toContain('Special');
    expect(guide.natures.length).toBeGreaterThanOrEqual(2);
    expect(guide.bestTrait).not.toBeNull();
    expect(guide.heldItems.length).toBeGreaterThanOrEqual(1);
    expect(guide.moveset.length).toBe(4);
    expect(guide.moveset.some((m) => m.roleTag === 'STAB')).toBe(true);

    // Exact Suggested Build move resolves to 'core'
    const corePick = guide.moveset[0]!;
    const coreEval = evaluateMoveAgainstBuild(
      { name: corePick.name, type: corePick.type, category: corePick.category, power: corePick.power },
      guide,
      charizard.types,
    );
    expect(coreEval.tier).toBe('core');

    // Strong Special STAB Fire alternative not in top-4 still resolves to 'role', while off-stat weak physical move is 'none'
    const roleEval = evaluateMoveAgainstBuild(
      { name: 'custom-fire-blast-alt', type: 'fire', category: 'special', power: 95 },
      guide,
      charizard.types,
    );
    expect(roleEval.tier).toBe('role');
    expect(roleEval.roleTag).toBe('STAB');

    const offRoleEval = evaluateMoveAgainstBuild(
      { name: 'scratch', type: 'normal', category: 'physical', power: 40 },
      guide,
      charizard.types,
    );
    expect(offRoleEval.tier).toBe('none');
  });
});
