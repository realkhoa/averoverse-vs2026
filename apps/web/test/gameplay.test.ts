/**
 * @file gameplay.test.ts
 * @brief Unit tests for interactive farm & restaurant gameplay state.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  CROP_HARVEST_REWARDS,
  CROP_NAMES,
  createInitialPlots,
  useGameplayStore,
} from '../src/state/gameplay';

describe('Gameplay State & Mechanics', () => {
  beforeEach(() => {
    useGameplayStore.getState().resetGameplay();
  });

  describe('createInitialPlots', () => {
    it('generates exactly 24 plots spanning 4 rows and 6 columns', () => {
      const plots = createInitialPlots();
      expect(plots).toHaveLength(24);
      expect(plots[0]?.id).toBe(0);
      expect(plots[23]?.id).toBe(23);

      const rows = new Set(plots.map((p) => p.row));
      const cols = new Set(plots.map((p) => p.column));
      expect(rows.size).toBe(4);
      expect(cols.size).toBe(6);
    });

    it('distributes stages with mature crops in top rows and seedlings in bottom rows', () => {
      const plots = createInitialPlots();
      const maturePlots = plots.filter((p) => p.stage === 'mature');
      const sproutPlots = plots.filter((p) => p.stage === 'sprout');
      const seedPlots = plots.filter((p) => p.stage === 'seed');

      expect(maturePlots.length).toBe(12); // Rows 0 and 1 (2 * 6)
      expect(sproutPlots.length).toBe(6); // Row 2 (1 * 6)
      expect(seedPlots.length).toBe(6); // Row 3 (1 * 6)
    });
  });

  describe('interactPlot', () => {
    it('harvests a mature crop, awards coins and adds produce to inventory', () => {
      const initialCoins = useGameplayStore.getState().coins;
      const initialInventory = { ...useGameplayStore.getState().inventory };

      // Plot 0 is in row 0, which is mature
      const plot0 = useGameplayStore.getState().plots[0];
      expect(plot0?.stage).toBe('mature');
      const crop = plot0?.crop ?? 'carrot';

      const result = useGameplayStore.getState().interactPlot(0);
      expect(result).not.toBeNull();
      expect(result?.action).toBe('harvest');
      expect(result?.crop).toBe(crop);
      expect(result?.coinsGained).toBe(CROP_HARVEST_REWARDS[crop]);

      const state = useGameplayStore.getState();
      expect(state.coins).toBe(initialCoins + CROP_HARVEST_REWARDS[crop]);
      expect(state.inventory[crop]).toBe((initialInventory[crop] ?? 0) + 1);

      // Plot should now be reset to seed
      const updatedPlot0 = state.plots[0];
      expect(updatedPlot0?.stage).toBe('seed');
    });

    it('waters a sprout to advance it to mature', () => {
      // Plot 12 is in row 2 (sprout)
      const plot12 = useGameplayStore.getState().plots[12];
      expect(plot12?.stage).toBe('sprout');

      const result = useGameplayStore.getState().interactPlot(12);
      expect(result?.action).toBe('water');

      const updatedPlot12 = useGameplayStore.getState().plots[12];
      expect(updatedPlot12?.stage).toBe('mature');
      expect(updatedPlot12?.watered).toBe(true);
    });

    it('waters a seed to advance it to sprout', () => {
      // Plot 18 is in row 3 (seed)
      const plot18 = useGameplayStore.getState().plots[18];
      expect(plot18?.stage).toBe('seed');

      const result = useGameplayStore.getState().interactPlot(18);
      expect(result?.action).toBe('water');

      const updatedPlot18 = useGameplayStore.getState().plots[18];
      expect(updatedPlot18?.stage).toBe('sprout');
      expect(updatedPlot18?.watered).toBe(true);
    });

    it('returns null for non-existent plot id', () => {
      const result = useGameplayStore.getState().interactPlot(999);
      expect(result).toBeNull();
    });
  });

  describe('harvestAll & waterAll', () => {
    it('harvests all mature crops in one go', () => {
      const initialCoins = useGameplayStore.getState().coins;
      const result = useGameplayStore.getState().harvestAll();

      expect(result.count).toBe(12);
      expect(result.coinsGained).toBeGreaterThan(0);
      expect(useGameplayStore.getState().coins).toBe(initialCoins + result.coinsGained);

      // After harvestAll, all previously mature plots are now seed
      const state = useGameplayStore.getState();
      const remainingMature = state.plots.filter((p) => p.stage === 'mature');
      expect(remainingMature.length).toBe(0);
    });

    it('waters all growing plants to accelerate growth', () => {
      const result = useGameplayStore.getState().waterAll();
      expect(result.count).toBe(12); // 6 sprouts + 6 seeds

      const state = useGameplayStore.getState();
      // Previously 6 sprouts became mature (total 12 + 6 = 18 mature)
      const maturePlots = state.plots.filter((p) => p.stage === 'mature');
      expect(maturePlots.length).toBe(18);
    });
  });

  describe('cookDish at the Restaurant', () => {
    it('cooks a pumpkin berry pie when ingredients are available', () => {
      const initialCoins = useGameplayStore.getState().coins;
      const initialDishes = useGameplayStore.getState().dishesCooked;

      const result = useGameplayStore.getState().cookDish();
      expect(result.success).toBe(true);
      expect(result.dishName).toBe('Bánh Bí Đỏ Dâu Rừng');
      expect(result.coinsEarned).toBe(100);

      const state = useGameplayStore.getState();
      expect(state.coins).toBe(initialCoins + 100);
      expect(state.dishesCooked).toBe(initialDishes + 1);
    });

    it('cooks vegetable soup when pumpkin pie ingredients are exhausted', () => {
      // First cook consumes pumpkin (had 1) and berry (had 2)
      useGameplayStore.getState().cookDish();

      // Second cook should use carrot + tomato + wheat
      const result = useGameplayStore.getState().cookDish();
      expect(result.success).toBe(true);
      expect(result.dishName).toBe('Súp Rau Củ Nông Trại');
      expect(result.coinsEarned).toBe(75);
    });

    it('reports failure when insufficient vegetables exist', () => {
      // Cook pumpkin pie (1x)
      useGameplayStore.getState().cookDish();
      // Cook vegetable soup (3x) to exhaust all 3 tomatoes
      useGameplayStore.getState().cookDish();
      useGameplayStore.getState().cookDish();
      useGameplayStore.getState().cookDish();

      // Next attempt fails because tomatoes are exhausted
      const result = useGameplayStore.getState().cookDish();
      expect(result.success).toBe(false);
      expect(result.reason).toContain('Thiếu');
    });
  });

  describe('Prop & NPC Interactions', () => {
    it('interacts with the ancient well', () => {
      useGameplayStore.getState().interactWell();
      const state = useGameplayStore.getState();
      expect(state.speechBubble?.speaker).toBe('Giếng Cổ');
      expect(state.notifications[0]?.kind).toBe('water');
    });

    it('interacts with the wooden barrel and finds coins', () => {
      const coinsBefore = useGameplayStore.getState().coins;
      useGameplayStore.getState().interactBarrel();
      expect(useGameplayStore.getState().coins).toBe(coinsBefore + 10);
    });

    it('interacts with the scarecrow', () => {
      useGameplayStore.getState().interactScarecrow();
      const state = useGameplayStore.getState();
      expect(state.speechBubble?.speaker).toBe('Bù Nhìn Rơm');
    });

    it('interacts with characters across different roles', () => {
      const roles = ['farmer', 'chef', 'waiter', 'customer'] as const;
      for (const role of roles) {
        useGameplayStore.getState().interactCharacter(role);
        const bubble = useGameplayStore.getState().speechBubble;
        expect(bubble).not.toBeNull();
        expect(bubble?.text.length).toBeGreaterThan(5);
      }
    });

    it('adds and dismisses notifications', () => {
      useGameplayStore.getState().addNotification('Thông báo thử nghiệm', 'info');
      let state = useGameplayStore.getState();
      expect(state.notifications[0]?.text).toBe('Thông báo thử nghiệm');

      const id = state.notifications[0]?.id ?? '';
      useGameplayStore.getState().dismissNotification(id);
      state = useGameplayStore.getState();
      expect(state.notifications.some((n) => n.id === id)).toBe(false);
    });
  });

  describe('Crop metadata mappings', () => {
    it('has rewards and names defined for all crops', () => {
      const crops = ['carrot', 'tomato', 'wheat', 'pumpkin', 'berry'] as const;
      for (const crop of crops) {
        expect(CROP_HARVEST_REWARDS[crop]).toBeGreaterThan(0);
        expect(CROP_NAMES[crop].length).toBeGreaterThan(0);
      }
    });
  });
});
