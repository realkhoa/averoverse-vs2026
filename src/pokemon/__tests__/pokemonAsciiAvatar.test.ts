/**
 * @file pokemonAsciiAvatar.test.ts
 * @brief Unit tests for Pokémon ASCII avatar 3-second hover image reveal and popover placement.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPokemonImageCandidates,
  computePopoverPosition,
  createHoverRevealController,
  HOVER_REVEAL_DELAY_MS,
  POPOVER_HEIGHT_PX,
  POPOVER_WIDTH_PX,
} from '../PokemonAsciiAvatar';

describe('PokemonAsciiAvatar helpers', () => {
  it('uses a default hover reveal delay of 3000ms', () => {
    expect(HOVER_REVEAL_DELAY_MS).toBe(3000);
  });

  describe('buildPokemonImageCandidates', () => {
    it('builds standard ordered artwork and sprite candidates without duplicates', () => {
      const spriteFallback =
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png';
      expect(buildPokemonImageCandidates(25, false, spriteFallback)).toEqual([
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png',
        spriteFallback,
      ]);

      const customFallback = 'https://cdn.example.com/custom-pikachu.png';
      expect(buildPokemonImageCandidates(25, false, customFallback)).toEqual([
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png',
        customFallback,
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png',
      ]);
    });

    it('prioritizes shiny artwork and sprites when isShiny is true', () => {
      const candidates = buildPokemonImageCandidates(6, true, 'https://cdn.example.com/charizard.png');
      expect(candidates).toEqual([
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/6.png',
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png',
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/shiny/6.png',
        'https://cdn.example.com/charizard.png',
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/6.png',
      ]);
    });

    it('clamps invalid or fractional dex IDs cleanly to positive integers', () => {
      expect(buildPokemonImageCandidates(0)).toEqual([
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1.png',
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/1.png',
      ]);
      expect(buildPokemonImageCandidates(-12)).toEqual([
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1.png',
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/1.png',
      ]);
      expect(buildPokemonImageCandidates(Number.NaN)).toEqual([
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1.png',
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/1.png',
      ]);
      expect(buildPokemonImageCandidates(133.9)).toEqual([
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/133.png',
        'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/133.png',
      ]);
    });
  });

  describe('computePopoverPosition', () => {
    const viewport = { width: 1024, height: 768 };

    it('centers horizontally above the anchor when sufficient top space exists', () => {
      const pos = computePopoverPosition(
        { top: 300, bottom: 380, left: 400, right: 520, width: 120, height: 80 },
        viewport,
      );
      expect(pos).toEqual({
        top: 300 - POPOVER_HEIGHT_PX - 8,
        left: 400 + (120 - POPOVER_WIDTH_PX) / 2,
      });
    });

    it('flips below the anchor when too close to the top viewport edge', () => {
      const pos = computePopoverPosition(
        { top: 20, bottom: 100, left: 400, right: 520, width: 120, height: 80 },
        viewport,
      );
      expect(pos).toEqual({
        top: 108,
        left: 400 + (120 - POPOVER_WIDTH_PX) / 2,
      });
    });

    it('clamps horizontally inside left and right viewport margins', () => {
      const nearLeft = computePopoverPosition(
        { top: 250, bottom: 330, left: 2, right: 42, width: 40, height: 80 },
        viewport,
      );
      expect(nearLeft.left).toBe(8);

      const nearRight = computePopoverPosition(
        { top: 250, bottom: 330, left: 990, right: 1020, width: 30, height: 80 },
        viewport,
      );
      expect(nearRight.left).toBe(viewport.width - POPOVER_WIDTH_PX - 8);
    });
  });

  describe('createHoverRevealController', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('waits the full 3000ms before revealing the popover', () => {
      const updates: boolean[] = [];
      const controller = createHoverRevealController(HOVER_REVEAL_DELAY_MS, (visible) => {
        updates.push(visible);
      });

      controller.enter();
      vi.advanceTimersByTime(2999);
      expect(updates).toEqual([]);

      vi.advanceTimersByTime(1);
      expect(updates).toEqual([true]);

      controller.leave();
      expect(updates).toEqual([true, false]);
    });

    it('cancels the timer when leaving before 3000ms elapses', () => {
      const updates: boolean[] = [];
      const controller = createHoverRevealController(HOVER_REVEAL_DELAY_MS, (visible) => {
        updates.push(visible);
      });

      controller.enter();
      vi.advanceTimersByTime(2500);
      controller.leave();
      expect(updates).toEqual([false]);

      vi.advanceTimersByTime(2000);
      expect(updates).toEqual([false]);
    });

    it('clears pending timers and hides on reset and dispose', () => {
      const updates: boolean[] = [];
      const controller = createHoverRevealController(HOVER_REVEAL_DELAY_MS, (visible) => {
        updates.push(visible);
      });

      controller.enter();
      vi.advanceTimersByTime(1500);
      controller.reset();
      expect(updates).toEqual([false]);

      vi.advanceTimersByTime(3000);
      expect(updates).toEqual([false]);

      controller.enter();
      vi.advanceTimersByTime(3000);
      expect(updates).toEqual([false, true]);

      controller.dispose();
      expect(updates).toEqual([false, true, false]);
    });
  });
});
