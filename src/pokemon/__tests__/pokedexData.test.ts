/**
 * @file pokedexData.test.ts
 * @brief Unit tests for ASCII Pokédex data utilities, type effectiveness, and filtering.
 */

import { describe, expect, it } from 'vitest';
import {
  computeDefensiveTypeEffectiveness,
  fetchPokedexDirectory,
  fetchPokemonDetail,
  filterPokedexList,
  flattenEvolutionChain,
  formatDexId,
  formatPokemonName,
  getFallbackAsciiPortrait,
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
  });
});
