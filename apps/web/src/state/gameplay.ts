/**
 * @file gameplay.ts
 * @brief Reactive state management for interactive 3D farm and restaurant gameplay.
 * @details Manages agricultural plots, crop growth cycles, harvesting, inventory, currency,
 * culinary recipes, and NPC dialogue interactions.
 */

import { create } from 'zustand';
import type { CropStage, CropType } from '../scene/models/modelFactory';

/**
 * @brief Representation of an individual agricultural plot in the 3D scene.
 */
export interface PlotState {
  /** Unique plot index (0 to 23). */
  readonly id: number;
  /** Row index in the grid (0 to 3). */
  readonly row: number;
  /** Column index in the grid (0 to 5). */
  readonly column: number;
  /** World X coordinate in Three.js units. */
  readonly x: number;
  /** World Z coordinate in Three.js units. */
  readonly z: number;
  /** Current crop species planted in this soil bed. */
  readonly crop: CropType;
  /** Vegetative growth stage. */
  readonly stage: CropStage;
  /** Whether the soil bed is currently watered. */
  readonly watered: boolean;
}

/**
 * @brief Ephemeral notification banner item.
 */
export interface GameNotification {
  /** Unique notification identifier. */
  readonly id: string;
  /** Display message text. */
  readonly text: string;
  /** Category badge style. */
  readonly kind: 'harvest' | 'cook' | 'water' | 'npc' | 'info';
  /** Creation epoch timestamp in milliseconds. */
  readonly timestamp: number;
}

/**
 * @brief Dialog speech bubble emitted by an NPC character.
 */
export interface SpeechBubble {
  /** Speaker display title. */
  readonly speaker: string;
  /** Dialogue text content. */
  readonly text: string;
  /** Expiration epoch timestamp. */
  readonly expiresAt: number;
}

/**
 * @brief Coin rewards for harvesting each crop species.
 */
export const CROP_HARVEST_REWARDS: Readonly<Record<CropType, number>> = {
  carrot: 15,
  tomato: 20,
  wheat: 18,
  pumpkin: 40,
  berry: 25,
};

/**
 * @brief Vietnamese display names for crops.
 */
export const CROP_NAMES: Readonly<Record<CropType, string>> = {
  carrot: 'Cà rốt',
  tomato: 'Cà chua',
  wheat: 'Lúa mì',
  pumpkin: 'Bí đỏ',
  berry: 'Dâu tây',
};

/**
 * @brief Initial plot setup: 6 columns x 4 rows = 24 plots.
 */
const COLUMNS = 6;
const ROWS = 4;
const SPACING = 1.35;
const DEFAULT_CROP_SEQUENCE: readonly CropType[] = [
  'carrot',
  'tomato',
  'wheat',
  'pumpkin',
  'berry',
  'carrot',
];

/**
 * @brief Generates the initial layout of 24 plots with varied growth stages.
 * @return Initial array of 24 plot states.
 */
export function createInitialPlots(): PlotState[] {
  const plots: PlotState[] = [];
  let id = 0;

  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const x = (column - (COLUMNS - 1) / 2) * SPACING;
      const z = (row - (ROWS - 1) / 2) * SPACING;

      // Rows 0 & 1: Mature harvestable crops
      // Row 2: Growing sprouts
      // Row 3: Fresh seedlings
      const stage: CropStage = row <= 1 ? 'mature' : row === 2 ? 'sprout' : 'seed';
      const crop = DEFAULT_CROP_SEQUENCE[column % DEFAULT_CROP_SEQUENCE.length] ?? 'carrot';

      plots.push({
        id,
        row,
        column,
        x,
        z,
        crop,
        stage,
        watered: row % 2 === 0,
      });

      id += 1;
    }
  }

  return plots;
}

/**
 * @brief Zustand gameplay state store interface.
 */
export interface GameplayState {
  /** Player coin currency balance. */
  readonly coins: number;
  /** Inventory counts for harvested produce. */
  readonly inventory: Readonly<Record<CropType, number>>;
  /** Total count of dishes cooked in the restaurant. */
  readonly dishesCooked: number;
  /** All 24 interactive soil plots. */
  readonly plots: readonly PlotState[];
  /** Currently hovered plot id, or null if none. */
  readonly hoveredPlotId: number | null;
  /** Currently selected plot id, or null if none. */
  readonly selectedPlotId: number | null;
  /** Active speech bubble from an NPC, or null. */
  readonly speechBubble: SpeechBubble | null;
  /** Active notifications list. */
  readonly notifications: readonly GameNotification[];

  /** Set hovered plot. */
  setHoveredPlot: (id: number | null) => void;
  /** Select plot. */
  setSelectedPlot: (id: number | null) => void;
  /** Interact directly with a specific plot (harvest, water, or plant). */
  interactPlot: (
    id: number,
  ) => { action: 'harvest' | 'water' | 'plant'; crop: CropType; coinsGained: number } | null;
  /** Harvest all mature crops across all plots simultaneously. */
  harvestAll: () => { count: number; coinsGained: number };
  /** Water all dry seeds and sprouts, advancing them to next stage. */
  waterAll: () => { count: number };
  /** Cook a dish at the restaurant kitchen using harvested crops. */
  cookDish: () => { success: boolean; dishName: string; coinsEarned: number; reason?: string };
  /** Interact with the water well prop. */
  interactWell: () => void;
  /** Interact with the harvest crate prop. */
  interactCrate: () => void;
  /** Interact with the wooden barrel prop. */
  interactBarrel: () => void;
  /** Interact with the scarecrow prop. */
  interactScarecrow: () => void;
  /** Interact with an NPC character. */
  interactCharacter: (role: 'farmer' | 'chef' | 'waiter' | 'customer') => void;
  /** Push a transient notification. */
  addNotification: (text: string, kind: GameNotification['kind']) => void;
  /** Dismiss an expired notification. */
  dismissNotification: (id: string) => void;
  /** Clear expired speech bubble. */
  clearSpeechBubble: () => void;
  /** Reset entire gameplay state to defaults. */
  resetGameplay: () => void;
}

const INITIAL_INVENTORY: Readonly<Record<CropType, number>> = {
  carrot: 5,
  tomato: 3,
  wheat: 4,
  pumpkin: 1,
  berry: 2,
};

/**
 * @brief Global reactive gameplay store.
 */
export const useGameplayStore = create<GameplayState>((set, get) => ({
  coins: 100,
  inventory: INITIAL_INVENTORY,
  dishesCooked: 0,
  plots: createInitialPlots(),
  hoveredPlotId: null,
  selectedPlotId: null,
  speechBubble: null,
  notifications: [],

  setHoveredPlot: (hoveredPlotId) => set({ hoveredPlotId }),

  setSelectedPlot: (selectedPlotId) => set({ selectedPlotId }),

  interactPlot: (id) => {
    const { plots, coins, inventory } = get();
    const plot = plots.find((p) => p.id === id);
    if (!plot) return null;

    if (plot.stage === 'mature') {
      // Harvest mature crop
      const reward = CROP_HARVEST_REWARDS[plot.crop];
      const cropName = CROP_NAMES[plot.crop];
      const nextPlots = plots.map((p) =>
        p.id === id ? { ...p, stage: 'seed' as const, watered: false } : p,
      );
      const nextInventory = {
        ...inventory,
        [plot.crop]: (inventory[plot.crop] ?? 0) + 1,
      };

      set({
        plots: nextPlots,
        coins: coins + reward,
        inventory: nextInventory,
      });

      get().addNotification(`Đã thu hoạch ${cropName}! +${reward} Xu`, 'harvest');
      return { action: 'harvest', crop: plot.crop, coinsGained: reward };
    }

    if (plot.stage === 'sprout') {
      // Water sprout -> mature
      const cropName = CROP_NAMES[plot.crop];
      const nextPlots = plots.map((p) =>
        p.id === id ? { ...p, stage: 'mature' as const, watered: true } : p,
      );

      set({ plots: nextPlots });
      get().addNotification(`Đã tưới nước cho ${cropName}! Cây đã chín quả.`, 'water');
      return { action: 'water', crop: plot.crop, coinsGained: 0 };
    }

    // Seed -> sprout
    const cropName = CROP_NAMES[plot.crop];
    const nextPlots = plots.map((p) =>
      p.id === id ? { ...p, stage: 'sprout' as const, watered: true } : p,
    );

    set({ plots: nextPlots });
    get().addNotification(`Đã tưới nước cho hạt giống ${cropName}! Cây đã nảy mầm.`, 'water');
    return { action: 'water', crop: plot.crop, coinsGained: 0 };
  },

  harvestAll: () => {
    const { plots, coins, inventory } = get();
    let count = 0;
    let coinsGained = 0;
    const nextInventory = { ...inventory };

    const nextPlots = plots.map((plot) => {
      if (plot.stage === 'mature') {
        count += 1;
        const reward = CROP_HARVEST_REWARDS[plot.crop];
        coinsGained += reward;
        nextInventory[plot.crop] = (nextInventory[plot.crop] ?? 0) + 1;
        return { ...plot, stage: 'seed' as const, watered: false };
      }
      return plot;
    });

    if (count > 0) {
      set({
        plots: nextPlots,
        coins: coins + coinsGained,
        inventory: nextInventory,
      });
      get().addNotification(
        `Đại bội thu! Thu hoạch ${count} luống cây, nhận +${coinsGained} Xu.`,
        'harvest',
      );
    } else {
      get().addNotification('Chưa có cây nào chín để thu hoạch. Hãy tưới nước trước!', 'info');
    }

    return { count, coinsGained };
  },

  waterAll: () => {
    const { plots } = get();
    let count = 0;

    const nextPlots = plots.map((plot) => {
      if (plot.stage === 'seed') {
        count += 1;
        return { ...plot, stage: 'sprout' as const, watered: true };
      }
      if (plot.stage === 'sprout') {
        count += 1;
        return { ...plot, stage: 'mature' as const, watered: true };
      }
      return plot;
    });

    if (count > 0) {
      set({ plots: nextPlots });
      get().addNotification(
        `Đã tưới nước cho ${count} luống cây! Các cây đã lớn thêm 1 giai đoạn.`,
        'water',
      );
    } else {
      get().addNotification('Tất cả cây đã chín sẵn sàng để thu hoạch!', 'info');
    }

    return { count };
  },

  cookDish: () => {
    const { inventory, coins, dishesCooked } = get();

    // Recipe: 1 Tomato + 1 Carrot + 1 Wheat = "Súp Rau Củ Nông Trại" (awards 80 coins)
    // Or 1 Pumpkin + 1 Berry = "Bánh Bí Đỏ Dâu Rừng" (awards 100 coins)
    if ((inventory.pumpkin ?? 0) >= 1 && (inventory.berry ?? 0) >= 1) {
      const nextInventory = {
        ...inventory,
        pumpkin: (inventory.pumpkin ?? 0) - 1,
        berry: (inventory.berry ?? 0) - 1,
      };
      const coinsEarned = 100;
      set({
        inventory: nextInventory,
        coins: coins + coinsEarned,
        dishesCooked: dishesCooked + 1,
      });
      get().addNotification(
        `👨‍🍳 Bếp trưởng đã nướng "Bánh Bí Đỏ Dâu Rừng"! Bán được +${coinsEarned} Xu`,
        'cook',
      );
      return { success: true, dishName: 'Bánh Bí Đỏ Dâu Rừng', coinsEarned };
    }

    if (
      (inventory.carrot ?? 0) >= 1 &&
      (inventory.tomato ?? 0) >= 1 &&
      (inventory.wheat ?? 0) >= 1
    ) {
      const nextInventory = {
        ...inventory,
        carrot: (inventory.carrot ?? 0) - 1,
        tomato: (inventory.tomato ?? 0) - 1,
        wheat: (inventory.wheat ?? 0) - 1,
      };
      const coinsEarned = 75;
      set({
        inventory: nextInventory,
        coins: coins + coinsEarned,
        dishesCooked: dishesCooked + 1,
      });
      get().addNotification(
        `👨‍🍳 Bếp trưởng đã nấu "Súp Rau Củ Nông Trại"! Bán được +${coinsEarned} Xu`,
        'cook',
      );
      return { success: true, dishName: 'Súp Rau Củ Nông Trại', coinsEarned };
    }

    get().addNotification(
      'Không đủ nguyên liệu nấu ăn! Cần (1 Cà rốt + 1 Cà chua + 1 Lúa mì) hoặc (1 Bí đỏ + 1 Dâu tây).',
      'info',
    );
    return {
      success: false,
      dishName: '',
      coinsEarned: 0,
      reason: 'Thiếu nguyên liệu nông sản trong kho',
    };
  },

  interactWell: () => {
    get().addNotification(
      '🚰 Bạn vừa múc một xô nước trong lành từ giếng cổ! Nước đã sẵn sàng tưới.',
      'water',
    );
    set({
      speechBubble: {
        speaker: 'Giếng Cổ',
        text: 'Nước ngầm tự nhiên ngọt lành từ lòng đất AveroVerse.',
        expiresAt: Date.now() + 5000,
      },
    });
  },

  interactCrate: () => {
    const { inventory } = get();
    const summary = Object.entries(inventory)
      .map(([k, v]) => `${CROP_NAMES[k as CropType] ?? k}: ${v}`)
      .join(', ');
    get().addNotification(`📦 Kho nông sản hiện có: ${summary}`, 'info');
  },

  interactBarrel: () => {
    const { coins } = get();
    const bonus = 10;
    set({ coins: coins + bonus });
    get().addNotification(
      `🪵 Mở thùng gỗ ủ rượu hoa quả: Tìm thấy ${bonus} Xu vàng rơi bên trong!`,
      'harvest',
    );
  },

  interactScarecrow: () => {
    set({
      speechBubble: {
        speaker: 'Bù Nhìn Rơm',
        text: 'Vụ mùa năm nay bội thu quá! Lũ chim không dám đến gần đâu.',
        expiresAt: Date.now() + 5000,
      },
    });
    get().addNotification('🌾 Bù nhìn rơm vui vẻ vẫy tay chào bạn!', 'npc');
  },

  interactCharacter: (role) => {
    const DIALOGUES: Record<typeof role, { speaker: string; text: string }> = {
      farmer: {
        speaker: 'Bác Nông Dân',
        text: 'Đất phù sa ở đây tốt lắm! Nhớ tưới nước đều tay để cà rốt và bí đỏ mau lớn nhé!',
      },
      chef: {
        speaker: 'Bếp Trưởng Pierre',
        text: 'Đem thêm cà chua và bí đỏ vào đây! Tôi sẽ chế biến món súp nóng hổi phục vụ khách.',
      },
      waiter: {
        speaker: 'Bồi Bàn Alex',
        text: 'Bàn ngoài hiên đã dọn sạch sẽ, thực khách đang chờ thưởng thức món mới.',
      },
      customer: {
        speaker: 'Thực Khách Thân Thiết',
        text: 'Rau củ hái trực tiếp từ vườn ăn ngọt và thơm tuyệt vời!',
      },
    };

    const dialog = DIALOGUES[role];
    set({
      speechBubble: {
        speaker: dialog.speaker,
        text: dialog.text,
        expiresAt: Date.now() + 6000,
      },
    });
    get().addNotification(`💬 ${dialog.speaker}: "${dialog.text}"`, 'npc');
  },

  addNotification: (text, kind) => {
    const notif: GameNotification = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text,
      kind,
      timestamp: Date.now(),
    };
    set((state) => ({
      notifications: [notif, ...state.notifications].slice(0, 5),
    }));
  },

  dismissNotification: (id) => {
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    }));
  },

  clearSpeechBubble: () => set({ speechBubble: null }),

  resetGameplay: () =>
    set({
      coins: 100,
      inventory: INITIAL_INVENTORY,
      dishesCooked: 0,
      plots: createInitialPlots(),
      hoveredPlotId: null,
      selectedPlotId: null,
      speechBubble: null,
      notifications: [],
    }),
}));
